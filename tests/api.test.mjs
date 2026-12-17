import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';

function createMockD1() {
  const db = new DatabaseSync(':memory:');
  const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
  db.exec(schema);

  return {
    prepare(sql) {
      let params = [];
      const stmt = {
        bind(...args) {
          params = args;
          return stmt;
        },
        async all() {
          const results = db.prepare(sql).all(...params);
          return { results };
        },
        async first() {
          return db.prepare(sql).get(...params) || null;
        },
        async run() {
          const info = db.prepare(sql).run(...params);
          return { meta: { changes: Number(info.changes || 0) } };
        },
      };
      return stmt;
    },
  };
}

function makeEnv() {
  return {
    DB: createMockD1(),
    APP_PASSPHRASE: 'super-secret-passphrase',
    SESSION_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    API_KEY: 'shortcut-widget-api-key-9999',
  };
}

async function req(env, path, opts = {}) {
  const url = `https://chromo.example.workers.dev${path}`;
  const request = new Request(url, {
    method: opts.method || 'GET',
    headers: {
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return worker.fetch(request, env);
}

test('blocks all private endpoints without auth (zero data leak)', async () => {
  const env = makeEnv();
  for (const path of ['/api/transactions', '/api/graphs', '/api/widget', '/api/settings', '/api/export']) {
    const res = await req(env, path);
    assert.equal(res.status, 401, `Expected 401 on ${path}`);
  }
  const statusRes = await req(env, '/api/auth/status');
  assert.equal(statusRes.status, 200);
  assert.deepEqual(await statusRes.json(), { authenticated: false });
});

test('passphrase login sets HttpOnly Secure cookie and unlocks API', async () => {
  const env = makeEnv();

  const bad = await req(env, '/api/login', {
    method: 'POST',
    body: { passphrase: 'wrong' },
  });
  assert.equal(bad.status, 401);

  const ok = await req(env, '/api/login', {
    method: 'POST',
    body: { passphrase: env.APP_PASSPHRASE },
  });
  assert.equal(ok.status, 200);
  const setCookie = ok.headers.get('Set-Cookie') || '';
  assert.match(setCookie, /ct_session=v1\./);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Strict/);

  const cookiePair = setCookie.split(';')[0];
  const authStatus = await req(env, '/api/auth/status', {
    headers: { Cookie: cookiePair },
  });
  assert.deepEqual(await authStatus.json(), { authenticated: true });
});

test('My Own Spend checkbox, Money In/Out, PayLah!, and DBS Chromo cashback math', async () => {
  const env = makeEnv();
  const login = await req(env, '/api/login', {
    method: 'POST',
    body: { passphrase: env.APP_PASSPHRASE },
  });
  const cookie = login.headers.get('Set-Cookie').split(';')[0];
  const headers = { Cookie: cookie };

  // 1. DBS Chromo — My Own Spend checked (S$320, Dining)
  assert.equal(
    (
      await req(env, '/api/transactions', {
        method: 'POST',
        headers,
        body: {
          date: '2026-12-05',
          flow: 'out',
          amount: 320,
          merchant: 'Ramen & Izakaya',
          category: 'Dining',
          payment_method: 'DBS Chromo',
          is_own_spend: 1,
        },
      })
    ).status,
    201
  );

  // 2. DBS Chromo — My Own Spend unchecked (S$220, Online Shopping -> Card Only)
  const r2 = await req(env, '/api/transactions', {
    method: 'POST',
    headers,
    body: {
      date: '2026-12-10',
      flow: 'out',
      amount: 220,
      merchant: 'Shopee Group Order',
      category: 'Online Shopping',
      payment_method: 'DBS Chromo',
      is_own_spend: 0,
    },
  });
  assert.equal(r2.status, 201);
  const cardOnlyTx = (await r2.json()).transaction;

  // 3. PayLah! — Money Out (S$45, Badminton)
  assert.equal(
    (
      await req(env, '/api/transactions', {
        method: 'POST',
        headers,
        body: {
          date: '2026-12-12',
          flow: 'out',
          amount: 45,
          merchant: 'Badminton Court + Shuttles',
          category: 'Badminton',
          payment_method: 'PayLah!',
          is_own_spend: 1,
        },
      })
    ).status,
    201
  );

  // 4. Money In — Salary (S$4500) + BCRS (S$15) + Cashback (S$25 on DBS Chromo)
  for (const inc of [
    { amount: 4500, merchant: 'Dec Salary', category: 'Salary', payment_method: 'PayNow' },
    { amount: 15, merchant: 'BCRS Bottle Deposit', category: 'BCRS', payment_method: 'PayLah!' },
    { amount: 25, merchant: 'Chromo Cashback', category: 'Cashback', payment_method: 'DBS Chromo' },
  ]) {
    assert.equal(
      (
        await req(env, '/api/transactions', {
          method: 'POST',
          headers,
          body: { date: '2026-12-15', flow: 'in', ...inc },
        })
      ).status,
      201
    );
  }

  const data = await (await req(env, '/api/transactions?month=2026-12', { headers })).json();

  // Credit Card tab: only Money Out on DBS Chromo counts (320 + 220 = 540, NOT the +25 cashback!)
  assert.equal(data.summary.cardSpend, 540);
  assert.equal(data.summary.cardOwnSpend, 320);
  assert.equal(data.summary.cardOnlySpend, 220);
  assert.equal(data.summary.targetMet, true);
  assert.equal(data.summary.estimatedCashback, 27);

  // Actual Spend tab: 320 (DBS Chromo own) + 45 (PayLah! Badminton) = 365 (excludes S$220 unchecked card row)
  assert.equal(data.summary.actualSpend, 365);
  assert.equal(data.summary.moneyIn, 4540);
  assert.equal(data.summary.netCashflow, 4175);
  assert.deepEqual(data.summary.actualByMethod, [
    { method: 'DBS Chromo', total: 320 },
    { method: 'PayLah!', total: 45 },
  ]);

  // Tick "My Own Spend" on the S$220 card row -> immediately adds S$220 to Actual Spend
  const patchRes = await req(env, `/api/transactions/${cardOnlyTx.id}`, {
    method: 'PATCH',
    headers,
    body: { is_own_spend: 1 },
  });
  assert.equal(patchRes.status, 200);

  const afterTick = await (await req(env, '/api/transactions?month=2026-12', { headers })).json();
  assert.equal(afterTick.summary.cardOwnSpend, 540);
  assert.equal(afterTick.summary.cardOnlySpend, 0);
  assert.equal(afterTick.summary.actualSpend, 585);
});

test('API_KEY Bearer auth works for Shortcuts webhook & Scriptable widget', async () => {
  const env = makeEnv();
  const apiHeaders = { Authorization: `Bearer ${env.API_KEY}` };

  const postRes = await req(env, '/api/transactions', {
    method: 'POST',
    headers: apiHeaders,
    body: {
      date: '2026-12-17',
      amount: 'S$18.90',
      merchant: 'YA KUN KAYA TOAST',
      category: 'Food & Drink',
      payment_method: 'DBS Chromo',
    },
  });
  assert.equal(postRes.status, 201);
  const created = (await postRes.json()).transaction;
  assert.equal(created.amount, 18.9);
  assert.equal(created.category, 'Dining');
  assert.equal(created.flow, 'out');
  assert.equal(created.source, 'shortcut');

  const widgetRes = await req(env, '/api/widget?month=2026-12', { headers: apiHeaders });
  assert.equal(widgetRes.status, 200);
  const w = await widgetRes.json();
  assert.equal(w.cardSpend, 18.9);
  assert.equal(w.remaining, 481.1);
  assert.equal(w.actualSpend, 18.9);
  assert.equal(w.moneyIn, 0);

  const csvRes = await req(env, '/api/export?format=csv', { headers: apiHeaders });
  assert.equal(csvRes.status, 200);
  assert.match(await csvRes.text(), /YA KUN KAYA TOAST/);

  const backup = await (await req(env, '/api/export?format=json', { headers: apiHeaders })).json();
  const reimport = await req(env, '/api/import', {
    method: 'POST',
    headers: apiHeaders,
    body: backup,
  });
  assert.equal(reimport.status, 200);
  assert.equal((await reimport.json()).imported, 0);
});

test('/api/graphs returns accurate D, W, M, 6M, and Y buckets and category pies', async () => {
  const env = makeEnv();
  const headers = { Authorization: `Bearer ${env.API_KEY}` };

  const entries = [
    { date: '2026-12-17', flow: 'out', amount: 30, merchant: 'Lunch', category: 'Dining', payment_method: 'DBS Chromo', is_own_spend: 1 },
    { date: '2026-12-16', flow: 'out', amount: 120, merchant: 'Group Buy', category: 'Online Shopping', payment_method: 'DBS Chromo', is_own_spend: 0 },
    { date: '2026-12-15', flow: 'out', amount: 50, merchant: 'Badminton', category: 'Badminton', payment_method: 'PayLah!', is_own_spend: 1 },
    { date: '2026-12-15', flow: 'in', amount: 4000, merchant: 'Salary', category: 'Salary', payment_method: 'PayNow', is_own_spend: 1 },
    { date: '2026-08-10', flow: 'out', amount: 200, merchant: 'Aug Card', category: 'Gym', payment_method: 'DBS Chromo', is_own_spend: 1 },
    { date: '2026-02-14', flow: 'out', amount: 150, merchant: 'Feb Spend', category: 'Clothing', payment_method: 'PayNow', is_own_spend: 1 },
  ];
  for (const body of entries) {
    assert.equal((await req(env, '/api/transactions', { method: 'POST', headers, body })).status, 201);
  }

  const dRes = await (await req(env, '/api/graphs?range=D&month=2026-12', { headers })).json();
  assert.equal(dRes.buckets.length, 7);

  const wRes = await (await req(env, '/api/graphs?range=W&month=2026-12', { headers })).json();
  assert.equal(wRes.buckets.length, 8);

  const mRes = await (await req(env, '/api/graphs?range=M&month=2026-12', { headers })).json();
  assert.equal(mRes.buckets.length, 31);
  assert.equal(mRes.totals.actual, 80); // 30 + 50 (excludes 120 card-only and 4000 salary)
  assert.equal(mRes.totals.card, 150);  // 30 + 120
  assert.deepEqual(mRes.categories.actual, [
    { category: 'Badminton', total: 50 },
    { category: 'Dining', total: 30 },
  ]);

  const sixMRes = await (await req(env, '/api/graphs?range=6M&month=2026-12', { headers })).json();
  assert.equal(sixMRes.buckets.length, 6);
  assert.equal(sixMRes.totals.actual, 280); // 80 (Dec) + 200 (Aug)
  assert.equal(sixMRes.totals.card, 350);   // 150 (Dec) + 200 (Aug)

  const yRes = await (await req(env, '/api/graphs?range=Y&month=2026-12', { headers })).json();
  assert.equal(yRes.buckets.length, 12);
  assert.equal(yRes.totals.actual, 430); // 280 + 150 (Feb)
});

import {
  buildClearCookie,
  buildSessionCookie,
  checkLoginRateLimit,
  clearLoginFailures,
  createSessionToken,
  isAuthenticated,
  recordLoginFailure,
  safeEqual,
} from './auth.js';

const DEFAULT_SETTINGS = {
  card_name: 'DBS Chromo',
  currency: 'S$',
  monthly_target: 500,
  bonus_cap_spend: 750,
};

const CHROMO_BONUS_CATEGORIES = [
  'Dining',
  'Shopping',
  'Transport',
  'Entertainment',
  'Wellness',
  'Travel',
];

const EXPENSE_CATEGORIES = [
  ...CHROMO_BONUS_CATEGORIES,
  'Rent',
  'Telco',
  'Others',
];

const INCOME_CATEGORIES = [
  'Salary',
  'BCRS',
  'Cashback',
  'Transfer In',
  'Others',
];

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

export function getSgtDateString(now = new Date()) {
  const sgt = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return sgt.toISOString().slice(0, 10);
}

export function getSgtMonthString(now = new Date()) {
  return getSgtDateString(now).slice(0, 7);
}

export function getMostRecentStatementDate(todaySgt, statementDay = 14) {
  const [y, m, d] = todaySgt.split('-').map(Number);
  let targetY = y;
  let targetM = m;
  if (d < statementDay) {
    targetM -= 1;
    if (targetM === 0) {
      targetM = 12;
      targetY -= 1;
    }
  }
  return `${targetY}-${String(targetM).padStart(2, '0')}-${String(statementDay).padStart(2, '0')}`;
}

export function getRecentMonths(endMonth, count = 6) {
  const [yStr, mStr] = endMonth.split('-');
  let y = Number(yStr);
  let m = Number(mStr);
  const months = [];
  for (let i = 0; i < count; i++) {
    months.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return months;
}

function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatShortDay(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleString('en-SG', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function formatShortMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleString('en-SG', { month: 'short', timeZone: 'UTC' });
}

function getMondayOfWeek(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = (dt.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

function buildGraphPlan(range, anchorMonth, todaySgt) {
  const r = String(range || 'M').toUpperCase();
  const buckets = [];

  if (r === 'D') {
    // Last 7 days ending today (SGT)
    const endDate = todaySgt;
    const startDate = addDaysYmd(endDate, -6);
    for (let i = 0; i < 7; i++) {
      const ymd = addDaysYmd(startDate, i);
      buckets.push({
        key: ymd,
        label: ymd.slice(8),
        fullLabel: formatShortDay(ymd),
        actual: 0,
        card: 0,
      });
    }
    return {
      range: 'D',
      granularity: 'day',
      startDate,
      endDate,
      periodLabel: `Last 7 Days · ${formatShortDay(startDate)} – ${formatShortDay(endDate)}`,
      buckets,
    };
  }

  if (r === 'W') {
    // Last 8 weeks (Mon–Sun) ending current week
    const thisMon = getMondayOfWeek(todaySgt);
    const startDate = addDaysYmd(thisMon, -7 * 7);
    const endDate = addDaysYmd(thisMon, 6);
    for (let i = 0; i < 8; i++) {
      const wkStart = addDaysYmd(startDate, i * 7);
      const wkEnd = addDaysYmd(wkStart, 6);
      buckets.push({
        key: wkStart,
        label: formatShortDay(wkStart).replace(' ', '\n'),
        shortLabel: wkStart.slice(5),
        fullLabel: `${formatShortDay(wkStart)} – ${formatShortDay(wkEnd)}`,
        actual: 0,
        card: 0,
      });
    }
    return {
      range: 'W',
      granularity: 'week',
      startDate,
      endDate,
      periodLabel: `Last 8 Weeks · ${formatShortDay(startDate)} – ${formatShortDay(endDate)}`,
      buckets,
    };
  }

  if (r === '6M' || r === 'Y') {
    const count = r === '6M' ? 6 : 12;
    const months = getRecentMonths(anchorMonth, count);
    const startDate = `${months[0]}-01`;
    const [ey, em] = months[months.length - 1].split('-').map(Number);
    const lastDay = new Date(Date.UTC(ey, em, 0)).getUTCDate();
    const endDate = `${months[months.length - 1]}-${String(lastDay).padStart(2, '0')}`;
    for (const ym of months) {
      buckets.push({
        key: ym,
        label: formatShortMonth(ym),
        fullLabel: `${formatShortMonth(ym)} ${ym.slice(0, 4)}`,
        actual: 0,
        card: 0,
      });
    }
    return {
      range: r,
      granularity: 'month',
      startDate,
      endDate,
      periodLabel:
        r === '6M'
          ? `Last 6 Months · ${formatShortMonth(months[0])} – ${formatShortMonth(months[months.length - 1])} ${ey}`
          : `Last 12 Months · ${formatShortMonth(months[0])} ${months[0].slice(0, 4)} – ${formatShortMonth(months[months.length - 1])} ${ey}`,
      buckets,
    };
  }

  // Default 'M': Daily breakdown of the selected calendar month
  const [y, m] = anchorMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const startDate = `${anchorMonth}-01`;
  const endDate = `${anchorMonth}-${String(daysInMonth).padStart(2, '0')}`;
  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${anchorMonth}-${String(d).padStart(2, '0')}`;
    buckets.push({
      key: ymd,
      label: d === 1 || d % 5 === 0 || d === daysInMonth ? String(d) : '',
      fullLabel: formatShortDay(ymd),
      actual: 0,
      card: 0,
    });
  }
  return {
    range: 'M',
    granularity: 'day',
    startDate,
    endDate,
    periodLabel: `${formatShortMonth(anchorMonth)} ${y} (Daily)`,
    buckets,
  };
}

export function parseAmount(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : NaN;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[^0-9.-]/g, '');
    if (!cleaned) return NaN;
    const num = Number(cleaned);
    return Number.isFinite(num) ? Math.round(num * 100) / 100 : NaN;
  }
  return NaN;
}

export function normalizeDate(raw) {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.trim())) {
    return raw.trim().slice(0, 10);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = new Date(raw.trim());
    if (!Number.isNaN(parsed.getTime())) {
      return getSgtDateString(parsed);
    }
  }
  return getSgtDateString();
}

export function normalizeFlow(raw) {
  return String(raw || '').toLowerCase() === 'in' ? 'in' : 'out';
}

export function normalizeCategory(raw, flow = 'out') {
  if (typeof raw !== 'string' || !raw.trim()) return 'Others';
  const trimmed = raw.trim();
  const list = flow === 'in' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const exact = list.find((c) => c.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  if (flow === 'out') {
    if (/food|drink|cafe|coffee|restaurant/i.test(trimmed)) return 'Dining';
    if (/other$/i.test(trimmed)) return 'Others';
  } else {
    if (/other$/i.test(trimmed)) return 'Others';
  }
  return trimmed.slice(0, 40);
}

let schemaMigrated = false;

async function ensureSchema(db) {
  if (schemaMigrated) return;
  try {
    await db.prepare('ALTER TABLE transactions ADD COLUMN own_amount REAL DEFAULT NULL').run();
  } catch {
    // Column already exists
  }
  schemaMigrated = true;
}

export function getEffectiveOwnAmount(tx) {
  if (tx.flow === 'in') return 0;
  const amt = Math.max(0, Number(tx.amount) || 0);
  if (tx.own_amount !== null && tx.own_amount !== undefined && tx.own_amount !== '') {
    const n = Number(tx.own_amount);
    if (Number.isFinite(n)) {
      return Math.round(Math.max(0, Math.min(amt, n)) * 100) / 100;
    }
  }
  return Number(tx.is_own_spend) === 1 ? Math.round(amt * 100) / 100 : 0;
}

async function loadSettings(db) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  const map = { ...DEFAULT_SETTINGS };
  for (const row of results || []) {
    if (row.key === 'monthly_target' || row.key === 'bonus_cap_spend') {
      const n = Number(row.value);
      if (Number.isFinite(n) && n > 0) map[row.key] = n;
    } else if (row.value) {
      map[row.key] = row.value;
    }
  }
  return map;
}

function summarizeMonth(rows, settings) {
  const cardName = settings.card_name;
  let cardSpend = 0;
  let cardOwnSpend = 0;
  let cardOnlySpend = 0;
  let actualSpend = 0;
  let moneyIn = 0;
  let monthCashback = 0;

  const cardCatMap = {};
  const actualCatMap = {};
  const actualMethodMap = {};
  const incomeCatMap = {};

  for (const tx of rows) {
    const amt = Number(tx.amount) || 0;
    const flow = tx.flow === 'in' ? 'in' : 'out';
    const isCard = tx.payment_method === cardName;

    if (flow === 'in') {
      moneyIn += amt;
      if (tx.category === 'Cashback') monthCashback += amt;
      incomeCatMap[tx.category] = (incomeCatMap[tx.category] || 0) + amt;
      continue;
    }

    // Money Out
    const ownAmt = getEffectiveOwnAmount(tx);
    if (isCard) {
      cardSpend += amt;
      cardCatMap[tx.category] = (cardCatMap[tx.category] || 0) + amt;
      cardOwnSpend += ownAmt;
      cardOnlySpend += Math.max(0, amt - ownAmt);
    }

    if (ownAmt > 0) {
      actualSpend += ownAmt;
      actualCatMap[tx.category] = (actualCatMap[tx.category] || 0) + ownAmt;
      actualMethodMap[tx.payment_method] = (actualMethodMap[tx.payment_method] || 0) + ownAmt;
    }
  }

  const r2 = (n) => Math.round(n * 100) / 100;
  const target = settings.monthly_target;
  const capSpend = settings.bonus_cap_spend;

  const cardCategories = Object.entries(cardCatMap)
    .map(([category, total]) => ({ category, total: r2(total) }))
    .sort((a, b) => b.total - a.total);

  // DBS Chromo: 1% base on eligible local spend + 4% bonus on top 2 eligible categories (bonus capped at S$30/cat = S$750 spend) when S$500 min spend met; overall cap S$150/mo
  const bonusSet = new Set(CHROMO_BONUS_CATEGORIES);
  const top2 = cardCategories.filter((c) => bonusSet.has(c.category)).slice(0, 2);
  let estimatedCashback = cardSpend * 0.01;
  if (cardSpend >= target) {
    for (const item of top2) {
      const capped = Math.min(item.total, capSpend);
      estimatedCashback += capped * 0.04;
    }
  }
  estimatedCashback = Math.min(150, estimatedCashback);

  const actualCategories = Object.entries(actualCatMap)
    .map(([category, total]) => ({ category, total: r2(total) }))
    .sort((a, b) => b.total - a.total);

  const actualByMethod = Object.entries(actualMethodMap)
    .map(([method, total]) => ({ method, total: r2(total) }))
    .sort((a, b) => b.total - a.total);

  const incomeCategories = Object.entries(incomeCatMap)
    .map(([category, total]) => ({ category, total: r2(total) }))
    .sort((a, b) => b.total - a.total);

  return {
    cardSpend: r2(cardSpend),
    cardOwnSpend: r2(cardOwnSpend),
    cardOnlySpend: r2(cardOnlySpend),
    target: r2(target),
    remaining: r2(Math.max(0, target - cardSpend)),
    percent: target > 0 ? Math.min(100, Math.round((cardSpend / target) * 100)) : 0,
    targetMet: cardSpend >= target,
    estimatedCashback: r2(estimatedCashback),
    bonusCapSpend: r2(capSpend),
    topCardCategories: top2,
    cardCategories,
    actualSpend: r2(actualSpend),
    moneyIn: r2(moneyIn),
    monthCashback: r2(monthCashback),
    netCashflow: r2(moneyIn - actualSpend),
    actualCategories,
    actualByMethod,
    incomeCategories,
  };
}

function escapeCsv(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  const isHttps = url.protocol === 'https:';

  if (!env.APP_PASSPHRASE || !env.SESSION_SECRET) {
    return json(
      { error: 'Server secrets not configured. Set APP_PASSPHRASE and SESSION_SECRET.' },
      500
    );
  }

  // --- Public Auth Endpoints ---
  if (path === '/api/auth/status' && method === 'GET') {
    const auth = await isAuthenticated(request, env);
    return json({ authenticated: auth.ok });
  }

  if (path === '/api/login' && method === 'POST') {
    const clientKey = request.headers.get('CF-Connecting-IP') || 'local';
    const rate = checkLoginRateLimit(clientKey);
    if (!rate.allowed) {
      return json(
        { error: `Too many failed attempts. Try again in ${rate.retryAfterSeconds}s.` },
        429
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }

    const ok = await safeEqual(
      String(body?.passphrase || ''),
      env.APP_PASSPHRASE,
      env.SESSION_SECRET
    );
    if (!ok) {
      recordLoginFailure(clientKey);
      return json({ error: 'Incorrect passphrase' }, 401);
    }

    clearLoginFailures(clientKey);
    const token = await createSessionToken(env.SESSION_SECRET);
    return json({ ok: true }, 200, { 'Set-Cookie': buildSessionCookie(token, isHttps) });
  }

  if (path === '/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': buildClearCookie(isHttps) });
  }

  // --- Auth Gate ---
  const auth = await isAuthenticated(request, env);
  if (!auth.ok) {
    return json({ error: 'Unauthorized' }, 401);
  }

  await ensureSchema(env.DB);

  // --- Settings ---
  if (path === '/api/settings' && method === 'GET') {
    const settings = await loadSettings(env.DB);
    return json({ settings });
  }

  if (path === '/api/settings' && method === 'PUT') {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }

    const updates = [];
    if (typeof body.card_name === 'string' && body.card_name.trim()) {
      updates.push(['card_name', body.card_name.trim().slice(0, 40)]);
    }
    if (typeof body.currency === 'string' && body.currency.trim()) {
      updates.push(['currency', body.currency.trim().slice(0, 8)]);
    }
    if (body.monthly_target !== undefined) {
      const n = parseAmount(body.monthly_target);
      if (!Number.isFinite(n) || n <= 0) {
        return json({ error: 'monthly_target must be a positive number' }, 400);
      }
      updates.push(['monthly_target', String(n)]);
    }
    if (body.bonus_cap_spend !== undefined) {
      const n = parseAmount(body.bonus_cap_spend);
      if (!Number.isFinite(n) || n <= 0) {
        return json({ error: 'bonus_cap_spend must be a positive number' }, 400);
      }
      updates.push(['bonus_cap_spend', String(n)]);
    }

    for (const [k, v] of updates) {
      await env.DB.prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
        .bind(k, v)
        .run();
    }

    const settings = await loadSettings(env.DB);
    return json({ settings });
  }

  // --- Bank Balance Vault (Hidden Real Balance Checkpoint) ---
  if (path === '/api/balance' && (method === 'GET' || method === 'PUT')) {
    const todaySgt = getSgtDateString();
    const defaultPaidThrough = getMostRecentStatementDate(todaySgt, 14);

    if (method === 'PUT') {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body' }, 400);
      }

      const bankBal = parseAmount(body.bank_balance);
      if (!Number.isFinite(bankBal) || bankBal < 0) {
        return json({ error: 'Bank balance must be 0 or greater' }, 400);
      }
      const asOf = body.bank_as_of ? normalizeDate(body.bank_as_of) : todaySgt;
      const cardPaidThrough = body.card_paid_through
        ? normalizeDate(body.card_paid_through)
        : defaultPaidThrough;
      const savedAt = new Date().toISOString();

      for (const [k, v] of [
        ['bank_balance', String(bankBal)],
        ['bank_as_of', asOf],
        ['bank_saved_at', savedAt],
        ['card_paid_through', cardPaidThrough],
      ]) {
        await env.DB.prepare(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        )
          .bind(k, v)
          .run();
      }
    }

    const settings = await loadSettings(env.DB);
    const { results: rawSettings } = await env.DB.prepare(
      "SELECT key, value FROM settings WHERE key IN ('bank_balance', 'bank_as_of', 'bank_saved_at', 'card_paid_through')"
    ).all();
    const sMap = {};
    for (const r of rawSettings || []) sMap[r.key] = r.value;

    const asOf = sMap.bank_as_of || '';
    if (!asOf) {
      return json({
        configured: false,
        currency: settings.currency,
        cardName: settings.card_name,
        bankBalance: 0,
        asOf: todaySgt,
        cardPaidThrough: defaultPaidThrough,
        unpaidCardSpend: 0,
        nonCardSpendSince: 0,
        moneyInSince: 0,
        realBalance: 0,
      });
    }

    const bankBalance = Number(sMap.bank_balance) || 0;
    const savedAt = sMap.bank_saved_at || '';
    const cardPaidThrough = sMap.card_paid_through || defaultPaidThrough;
    const cardName = settings.card_name;

    // 1. Unpaid credit card own-spend: all DBS Chromo Money Out dated AFTER cardPaidThrough
    const { results: cardRows } = await env.DB.prepare(
      "SELECT flow, amount, is_own_spend, own_amount FROM transactions WHERE flow = 'out' AND payment_method = ? AND date > ?"
    )
      .bind(cardName, cardPaidThrough)
      .all();

    let unpaidCardSpend = 0;
    for (const tx of cardRows || []) {
      unpaidCardSpend += getEffectiveOwnAmount(tx);
    }

    // 2. New non-card spend & new Money In AFTER the bank checkpoint was saved
    //    (past non-card expenses & past income are already reflected in bankBalance!)
    const { results: afterRows } = await env.DB.prepare(
      `SELECT flow, amount, payment_method, is_own_spend, own_amount, date, created_at
       FROM transactions
       WHERE date > ? OR (date = ? AND created_at > ?)`
    )
      .bind(asOf, asOf, savedAt)
      .all();

    let nonCardSpendSince = 0;
    let moneyInSince = 0;
    for (const tx of afterRows || []) {
      if (tx.flow === 'in') {
        moneyInSince += Number(tx.amount) || 0;
      } else if (tx.payment_method !== cardName) {
        nonCardSpendSince += getEffectiveOwnAmount(tx);
      }
    }

    const r2 = (n) => Math.round(n * 100) / 100;
    const realBalance = r2(bankBalance + moneyInSince - nonCardSpendSince - unpaidCardSpend);

    return json({
      configured: true,
      currency: settings.currency,
      cardName,
      bankBalance: r2(bankBalance),
      asOf,
      cardPaidThrough,
      unpaidCardSpend: r2(unpaidCardSpend),
      nonCardSpendSince: r2(nonCardSpendSince),
      moneyInSince: r2(moneyInSince),
      realBalance,
    });
  }

  // --- Graphs Endpoint (D / W / M / 6M / Y) ---
  if (path === '/api/graphs' && method === 'GET') {
    const rangeParam = (url.searchParams.get('range') || 'M').toUpperCase();
    if (!['D', 'W', 'M', '6M', 'Y'].includes(rangeParam)) {
      return json({ error: 'Invalid range (expected D, W, M, 6M, or Y)' }, 400);
    }
    const anchorMonth = url.searchParams.get('month') || getSgtMonthString();
    if (!/^\d{4}-\d{2}$/.test(anchorMonth)) {
      return json({ error: 'Invalid month format (expected YYYY-MM)' }, 400);
    }

    const settings = await loadSettings(env.DB);
    const plan = buildGraphPlan(rangeParam, anchorMonth, getSgtDateString());
    const { results } = await env.DB.prepare(
      `SELECT date, month, amount, category, payment_method, is_own_spend, own_amount
       FROM transactions
       WHERE flow = 'out' AND date >= ? AND date <= ?
       ORDER BY date ASC`
    )
      .bind(plan.startDate, plan.endDate)
      .all();

    const bucketMap = new Map(plan.buckets.map((b) => [b.key, b]));
    const actualCatMap = {};
    const cardCatMap = {};
    const r2 = (n) => Math.round(n * 100) / 100;

    for (const tx of results || []) {
      const amt = Number(tx.amount) || 0;
      const isCard = tx.payment_method === settings.card_name;
      const ownAmt = getEffectiveOwnAmount(tx);

      let key;
      if (plan.granularity === 'day') key = tx.date;
      else if (plan.granularity === 'week') key = getMondayOfWeek(tx.date);
      else key = tx.month;

      const bucket = bucketMap.get(key);
      if (ownAmt > 0) {
        if (bucket) bucket.actual = r2(bucket.actual + ownAmt);
        actualCatMap[tx.category] = r2((actualCatMap[tx.category] || 0) + ownAmt);
      }
      if (isCard) {
        if (bucket) bucket.card = r2(bucket.card + amt);
        cardCatMap[tx.category] = r2((cardCatMap[tx.category] || 0) + amt);
      }
    }

    const actualTotal = r2(plan.buckets.reduce((s, b) => s + b.actual, 0));
    const cardTotal = r2(plan.buckets.reduce((s, b) => s + b.card, 0));
    const count = plan.buckets.length || 1;
    const actualPeak = plan.buckets.reduce(
      (best, b) => (b.actual > best.value ? { label: b.fullLabel, value: b.actual } : best),
      { label: '-', value: 0 }
    );
    const cardPeak = plan.buckets.reduce(
      (best, b) => (b.card > best.value ? { label: b.fullLabel, value: b.card } : best),
      { label: '-', value: 0 }
    );

    const sortCats = (map) =>
      Object.entries(map)
        .map(([category, total]) => ({ category, total: r2(total) }))
        .sort((a, b) => b.total - a.total);

    return json({
      range: plan.range,
      granularity: plan.granularity,
      periodLabel: plan.periodLabel,
      startDate: plan.startDate,
      endDate: plan.endDate,
      settings,
      buckets: plan.buckets,
      totals: {
        actual: actualTotal,
        card: cardTotal,
        actualAvg: r2(actualTotal / count),
        cardAvg: r2(cardTotal / count),
        actualPeak,
        cardPeak,
      },
      categories: {
        actual: sortCats(actualCatMap),
        card: sortCats(cardCatMap),
      },
    });
  }

  // --- Widget Summary Endpoint ---
  if (path === '/api/widget' && method === 'GET') {
    const month = url.searchParams.get('month') || getSgtMonthString();
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return json({ error: 'Invalid month format (expected YYYY-MM)' }, 400);
    }
    const settings = await loadSettings(env.DB);
    const { results } = await env.DB.prepare(
      'SELECT * FROM transactions WHERE month = ? ORDER BY date DESC, created_at DESC'
    )
      .bind(month)
      .all();

    const summary = summarizeMonth(results || [], settings);
    return json({
      month,
      cardName: settings.card_name,
      currency: settings.currency,
      ...summary,
    });
  }

  // --- Transactions List + Summary + 6-Month Trend ---
  if (path === '/api/transactions' && method === 'GET') {
    const month = url.searchParams.get('month') || getSgtMonthString();
    const settings = await loadSettings(env.DB);

    let transactions;
    if (month === 'all') {
      const { results } = await env.DB.prepare(
        'SELECT * FROM transactions ORDER BY date DESC, created_at DESC'
      ).all();
      transactions = results || [];
    } else {
      if (!/^\d{4}-\d{2}$/.test(month)) {
        return json({ error: 'Invalid month format (expected YYYY-MM or all)' }, 400);
      }
      const { results } = await env.DB.prepare(
        'SELECT * FROM transactions WHERE month = ? ORDER BY date DESC, created_at DESC'
      )
        .bind(month)
        .all();
      transactions = results || [];
    }

    const activeMonth = month === 'all' ? getSgtMonthString() : month;
    const recentMonths = getRecentMonths(activeMonth, 6);
    const placeholders = recentMonths.map(() => '?').join(', ');
    const { results: trendRows } = await env.DB.prepare(
      `SELECT month, flow, payment_method,
              SUM(amount) AS total,
              SUM(CASE
                WHEN flow = 'in' THEN 0
                WHEN own_amount IS NOT NULL THEN own_amount
                WHEN is_own_spend = 1 THEN amount
                ELSE 0
              END) AS own_total
       FROM transactions
       WHERE month IN (${placeholders})
       GROUP BY month, flow, payment_method`
    )
      .bind(...recentMonths)
      .all();

    const trendMap = {};
    for (const m of recentMonths) {
      trendMap[m] = { month: m, cardSpend: 0, actualSpend: 0, moneyIn: 0 };
    }
    for (const r of trendRows || []) {
      const slot = trendMap[r.month];
      if (!slot) continue;
      const amt = Number(r.total) || 0;
      const ownTotal = Number(r.own_total) || 0;
      if (r.flow === 'in') {
        slot.moneyIn = Math.round((slot.moneyIn + amt) * 100) / 100;
        continue;
      }
      if (r.payment_method === settings.card_name) {
        slot.cardSpend = Math.round((slot.cardSpend + amt) * 100) / 100;
      }
      if (ownTotal > 0) {
        slot.actualSpend = Math.round((slot.actualSpend + ownTotal) * 100) / 100;
      }
    }

    const allTimeCbRow = await env.DB.prepare(
      "SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE flow = 'in' AND category = 'Cashback'"
    ).first();
    const summary = summarizeMonth(transactions, settings);
    summary.allTimeCashback = Math.round((Number(allTimeCbRow?.total) || 0) * 100) / 100;

    return json({
      month,
      settings,
      summary,
      trends: recentMonths.map((m) => trendMap[m]),
      transactions,
    });
  }

  // --- Create Transaction ---
  if (path === '/api/transactions' && method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }

    const amount = parseAmount(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return json({ error: 'Amount must be a positive number' }, 400);
    }

    const settings = await loadSettings(env.DB);
    const id = crypto.randomUUID();
    const date = normalizeDate(body.date);
    const month = date.slice(0, 7);
    const flow = normalizeFlow(body.flow);
    const merchant =
      String(body.merchant || '').trim().slice(0, 120) ||
      (flow === 'in' ? 'Income' : 'Expense');
    const category = normalizeCategory(body.category, flow);
    const defaultMethod = flow === 'in' ? 'PayNow' : settings.card_name;
    const paymentMethod =
      String(body.payment_method || defaultMethod).trim().slice(0, 40) || defaultMethod;
    let ownAmount = null;
    let isOwnSpend = 1;
    if (flow === 'out') {
      if (body.own_amount !== undefined && body.own_amount !== null && body.own_amount !== '') {
        const parsedOwn = parseAmount(body.own_amount);
        if (!Number.isFinite(parsedOwn) || parsedOwn < 0) {
          return json({ error: 'My portion must be 0 or greater' }, 400);
        }
        if (parsedOwn > amount) {
          return json({ error: 'My portion cannot exceed total amount' }, 400);
        }
        ownAmount = parsedOwn;
        isOwnSpend = parsedOwn > 0 ? 1 : 0;
      } else {
        isOwnSpend = body.is_own_spend === undefined ? 1 : body.is_own_spend ? 1 : 0;
        ownAmount = isOwnSpend === 1 ? null : 0;
      }
    }
    const notes = String(body.notes || '').trim().slice(0, 300);
    const source =
      body.source === 'shortcut' || auth.mode === 'api_key' ? 'shortcut' : 'manual';
    const createdAt = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO transactions
       (id, date, month, flow, amount, merchant, category, payment_method, is_own_spend, own_amount, notes, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        date,
        month,
        flow,
        amount,
        merchant,
        category,
        paymentMethod,
        isOwnSpend,
        ownAmount,
        notes,
        source,
        createdAt
      )
      .run();

    return json(
      {
        transaction: {
          id,
          date,
          month,
          flow,
          amount,
          merchant,
          category,
          payment_method: paymentMethod,
          is_own_spend: isOwnSpend,
          own_amount: ownAmount,
          notes,
          source,
          created_at: createdAt,
        },
      },
      201
    );
  }

  // --- Update / Delete Single Transaction ---
  const txMatch = path.match(/^\/api\/transactions\/([a-zA-Z0-9-]+)$/);
  if (txMatch) {
    const id = txMatch[1];

    if (method === 'DELETE') {
      const res = await env.DB.prepare('DELETE FROM transactions WHERE id = ?')
        .bind(id)
        .run();
      if (!res.meta?.changes) {
        return json({ error: 'Transaction not found' }, 404);
      }
      return json({ ok: true, id });
    }

    if (method === 'PATCH') {
      const existing = await env.DB.prepare('SELECT * FROM transactions WHERE id = ?')
        .bind(id)
        .first();
      if (!existing) {
        return json({ error: 'Transaction not found' }, 404);
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body' }, 400);
      }

      const nextDate = body.date !== undefined ? normalizeDate(body.date) : existing.date;
      const nextMonth = nextDate.slice(0, 7);
      const nextFlow = body.flow !== undefined ? normalizeFlow(body.flow) : existing.flow;
      const nextAmount =
        body.amount !== undefined ? parseAmount(body.amount) : existing.amount;
      if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
        return json({ error: 'Amount must be a positive number' }, 400);
      }

      const nextMerchant =
        body.merchant !== undefined
          ? String(body.merchant).trim().slice(0, 120) ||
            (nextFlow === 'in' ? 'Income' : 'Expense')
          : existing.merchant;
      const nextCategory =
        body.category !== undefined
          ? normalizeCategory(body.category, nextFlow)
          : existing.category;
      const nextMethod =
        body.payment_method !== undefined
          ? String(body.payment_method).trim().slice(0, 40) || existing.payment_method
          : existing.payment_method;
      let nextOwnAmount = existing.own_amount ?? null;
      let nextIsOwn = existing.is_own_spend;
      if (nextFlow === 'in') {
        nextIsOwn = 1;
        nextOwnAmount = null;
      } else if (body.own_amount !== undefined) {
        if (body.own_amount === null || body.own_amount === '') {
          nextOwnAmount = null;
          nextIsOwn = body.is_own_spend !== undefined ? (body.is_own_spend ? 1 : 0) : 1;
        } else {
          const parsedOwn = parseAmount(body.own_amount);
          if (!Number.isFinite(parsedOwn) || parsedOwn < 0) {
            return json({ error: 'My portion must be 0 or greater' }, 400);
          }
          if (parsedOwn > nextAmount) {
            return json({ error: 'My portion cannot exceed total amount' }, 400);
          }
          nextOwnAmount = parsedOwn;
          nextIsOwn = parsedOwn > 0 ? 1 : 0;
        }
      } else if (body.is_own_spend !== undefined) {
        nextIsOwn = body.is_own_spend ? 1 : 0;
        nextOwnAmount = nextIsOwn === 1 ? null : 0;
      } else if (nextOwnAmount !== null && nextOwnAmount > nextAmount) {
        nextOwnAmount = nextAmount;
      }
      const nextNotes =
        body.notes !== undefined ? String(body.notes).trim().slice(0, 300) : existing.notes;

      await env.DB.prepare(
        `UPDATE transactions
         SET date = ?, month = ?, flow = ?, amount = ?, merchant = ?, category = ?,
             payment_method = ?, is_own_spend = ?, own_amount = ?, notes = ?
         WHERE id = ?`
      )
        .bind(
          nextDate,
          nextMonth,
          nextFlow,
          nextAmount,
          nextMerchant,
          nextCategory,
          nextMethod,
          nextIsOwn,
          nextOwnAmount,
          nextNotes,
          id
        )
        .run();

      return json({
        transaction: {
          ...existing,
          date: nextDate,
          month: nextMonth,
          flow: nextFlow,
          amount: nextAmount,
          merchant: nextMerchant,
          category: nextCategory,
          payment_method: nextMethod,
          is_own_spend: nextIsOwn,
          own_amount: nextOwnAmount,
          notes: nextNotes,
        },
      });
    }
  }

  // --- Backup Export ---
  if (path === '/api/export' && method === 'GET') {
    const format = (url.searchParams.get('format') || 'json').toLowerCase();
    const { results } = await env.DB.prepare(
      'SELECT * FROM transactions ORDER BY date DESC, created_at DESC'
    ).all();
    const rows = results || [];

    if (format === 'csv') {
      const headers = [
        'date',
        'month',
        'flow',
        'merchant',
        'category',
        'payment_method',
        'amount',
        'is_own_spend',
        'own_amount',
        'notes',
        'source',
      ];
      const lines = [
        headers.join(','),
        ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
      ];
      return new Response(lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="chromo-tracker-${getSgtDateString()}.csv"`,
          ...SECURITY_HEADERS,
        },
      });
    }

    const settings = await loadSettings(env.DB);
    return new Response(
      JSON.stringify(
        { exportedAt: new Date().toISOString(), settings, transactions: rows },
        null,
        2
      ),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="chromo-tracker-${getSgtDateString()}.json"`,
          ...SECURITY_HEADERS,
        },
      }
    );
  }

  // --- Backup Import ---
  if (path === '/api/import' && method === 'POST') {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }
    const items = Array.isArray(body?.transactions) ? body.transactions : [];
    if (!items.length) {
      return json({ error: 'No transactions array provided' }, 400);
    }

    let imported = 0;
    const settings = await loadSettings(env.DB);
    for (const item of items) {
      const amount = parseAmount(item.amount);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : crypto.randomUUID();
      const date = normalizeDate(item.date);
      const month = date.slice(0, 7);
      const flow = normalizeFlow(item.flow);
      const merchant = String(item.merchant || (flow === 'in' ? 'Income' : 'Expense'))
        .trim()
        .slice(0, 120);
      const category = normalizeCategory(item.category, flow);
      const paymentMethod = String(
        item.payment_method || (flow === 'in' ? 'PayNow' : settings.card_name)
      )
        .trim()
        .slice(0, 40);
      const parsedOwn =
        flow === 'out' && item.own_amount !== undefined && item.own_amount !== null && item.own_amount !== ''
          ? parseAmount(item.own_amount)
          : null;
      const ownAmount =
        parsedOwn !== null && Number.isFinite(parsedOwn)
          ? Math.max(0, Math.min(amount, parsedOwn))
          : null;
      const isOwn =
        flow === 'in'
          ? 1
          : ownAmount !== null
            ? ownAmount > 0
              ? 1
              : 0
            : item.is_own_spend === undefined
              ? 1
              : item.is_own_spend
                ? 1
                : 0;
      const notes = String(item.notes || '').trim().slice(0, 300);
      const createdAt =
        typeof item.created_at === 'string' && item.created_at
          ? item.created_at
          : new Date().toISOString();

      const res = await env.DB.prepare(
        `INSERT OR IGNORE INTO transactions
         (id, date, month, flow, amount, merchant, category, payment_method, is_own_spend, own_amount, notes, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'import', ?)`
      )
        .bind(
          id,
          date,
          month,
          flow,
          amount,
          merchant,
          category,
          paymentMethod,
          isOwn,
          ownAmount,
          notes,
          createdAt
        )
        .run();
      if (res.meta?.changes) imported += 1;
    }

    return json({ ok: true, imported });
  }

  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, url);
    }
    if (env.ASSETS) {
      const response = await env.ASSETS.fetch(request);
      const next = new Response(response.body, response);
      next.headers.set('X-Content-Type-Options', 'nosniff');
      next.headers.set('X-Frame-Options', 'DENY');
      next.headers.set('Referrer-Policy', 'no-referrer');
      return next;
    }
    return new Response('Not found', { status: 404 });
  },
};

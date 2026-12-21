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

const NON_BONUS_CATS = new Set(['Rent', 'Telco']);

const QUICK_MERCHANTS = [
  { name: 'Sukiya', category: 'Dining', icon: '🍛' },
  { name: 'Kopitiam', category: 'Dining', icon: '☕' },
  { name: 'Hawker', category: 'Dining', icon: '🍜' },
  { name: 'SMRT', category: 'Transport', icon: '🚇' },
  { name: 'Taobao', category: 'Shopping', icon: '📦' },
  { name: 'Shopee', category: 'Shopping', icon: '🛍️' },
  { name: 'NTUC', category: 'Wellness', icon: '🛒' },
  { name: 'Scarlett', category: 'Wellness', icon: '🧺' },
  { name: 'ActiveSG', category: 'Wellness', icon: '💪' },
  { name: 'Badminton', category: 'Entertainment', icon: '🏸', method: 'PayNow' },
];

const INCOME_CATEGORIES = [
  'Salary',
  'BCRS',
  'Cashback',
  'Transfer In',
  'Others',
];

const PAYMENT_METHODS = [
  'DBS Chromo',
  'PayLah!',
  'PayNow',
  'Debit',
  'Cash',
];

const CAT_COLORS = {
  Dining: '#0284c7',        // Johnny Sky Blue
  Shopping: '#ec4899',      // Tusk Pink
  Transport: '#2563eb',     // Denim Royal Blue
  Entertainment: '#8b5cf6', // JoJo Purple
  Wellness: '#10b981',      // Steel Ball Green
  Travel: '#eab308',        // Horseshoe Gold
  Rent: '#f43f5e',          // Coral Rose (non-bonus)
  Telco: '#f97316',         // Tangerine (non-bonus)
  Others: '#64748b',        // Steel Grey
};

const CAT_BADGES = {
  Dining: { icon: '🍜', bg: '#e0f2fe', fg: '#0369a1' },
  Shopping: { icon: '🛍️', bg: '#fce7f3', fg: '#be185d' },
  Transport: { icon: '🚇', bg: '#dbeafe', fg: '#1d4ed8' },
  Entertainment: { icon: '🎬', bg: '#ede9fe', fg: '#6d28d9' },
  Wellness: { icon: '💪', bg: '#d1fae5', fg: '#047857' },
  Travel: { icon: '✈️', bg: '#fef9c3', fg: '#a16207' },
  Rent: { icon: '🏠', bg: '#ffe4e6', fg: '#be123c' },
  Telco: { icon: '📱', bg: '#ffedd5', fg: '#c2410c' },
  Others: { icon: '⭐', bg: '#f1f5f9', fg: '#475569' },
  Salary: { icon: '💰', bg: '#d1fae5', fg: '#047857' },
  BCRS: { icon: '♻️', bg: '#ccfbf1', fg: '#0f766e' },
  Cashback: { icon: '✨', bg: '#fef9c3', fg: '#a16207' },
  'Transfer In': { icon: '💌', bg: '#fce7f3', fg: '#be185d' },
};

function getCatBadge(category) {
  return CAT_BADGES[category] || CAT_BADGES.Others;
}

const state = {
  activeTab: 'card',
  month: getSgtMonth(),
  settings: {
    card_name: 'DBS Chromo',
    currency: 'S$',
    monthly_target: 500,
    bonus_cap_spend: 750,
  },
  summary: null,
  transactions: [],
  cardFilter: 'all',
  cardSort: 'date',
  actualFlowFilter: 'all',
  actualSort: 'date',
  // Graphs state
  graphRange: 'M',
  graphMetric: 'actual', // 'actual' | 'card' | 'category'
  graphChartType: 'bar', // 'bar' | 'line'
  graphCatSource: 'actual', // 'actual' | 'card'
  graphData: null,
  graphSelectedIndex: null,
  // Modal state
  modalFlow: 'out',
  modalMethod: 'DBS Chromo',
  modalCategory: 'Dining',
  modalOwnMode: 'all', // 'all' | 'partial' | 'none'
};

const $ = (id) => document.getElementById(id);

function getSgtDate(d = new Date()) {
  const sgt = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  return sgt.toISOString().slice(0, 10);
}

function getSgtMonth(d = new Date()) {
  return getSgtDate(d).slice(0, 7);
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleString('en-SG', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function formatDisplayDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(ymd)) return ymd || '';
  const [y, m, d] = ymd.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function formatCentsValue(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 9);
  const cents = digits ? parseInt(digits, 10) : 0;
  return (cents / 100).toFixed(2);
}

function getEffectiveOwnAmount(tx) {
  if (tx.flow === 'in') return Number(tx.amount) || 0;
  const amt = Math.max(0, Number(tx.amount) || 0);
  if (tx.own_amount !== null && tx.own_amount !== undefined && tx.own_amount !== '') {
    const n = Number(tx.own_amount);
    if (Number.isFinite(n)) return Math.round(Math.max(0, Math.min(amt, n)) * 100) / 100;
  }
  return Number(tx.is_own_spend) === 1 ? Math.round(amt * 100) / 100 : 0;
}

function fmtMoney(n) {
  const cur = state.settings.currency || 'S$';
  return `${cur}${(Number(n) || 0).toFixed(2)}`;
}

function fmtCompact(n) {
  const cur = state.settings.currency || 'S$';
  const v = Number(n) || 0;
  if (v >= 1000) return `${cur}${(v / 1000).toFixed(1)}k`;
  return `${cur}${Math.round(v)}`;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2400);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/login') {
    showLogin();
    throw new Error('Session expired');
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function showLogin() {
  $('appView').classList.add('hidden');
  $('loginView').classList.remove('hidden');
  setTimeout(() => $('passphraseInput').focus(), 50);
}

function showApp() {
  $('loginView').classList.add('hidden');
  $('appView').classList.remove('hidden');
}

async function loadMonthData() {
  $('monthLabelBtn').textContent = formatMonthLabel(state.month);
  const data = await api(`/api/transactions?month=${encodeURIComponent(state.month)}`);
  state.settings = data.settings;
  state.summary = data.summary;
  state.transactions = data.transactions || [];
  renderCardTab();
  renderActualTab();
  if (state.activeTab === 'graphs') {
    await loadGraphData();
  }
}

async function loadGraphData() {
  const data = await api(
    `/api/graphs?range=${encodeURIComponent(state.graphRange)}&month=${encodeURIComponent(state.month)}`
  );
  state.graphData = data;
  state.graphSelectedIndex = null;
  renderGraphsTab();
}

function sortTransactions(list, sortBy, useOwnAmount = false) {
  const copy = [...list];
  if (sortBy === 'amount') {
    const getAmt = (t) => (useOwnAmount ? getEffectiveOwnAmount(t) : Number(t.amount));
    copy.sort((a, b) => getAmt(b) - getAmt(a));
  } else if (sortBy === 'category') {
    copy.sort((a, b) => a.category.localeCompare(b.category) || b.date.localeCompare(a.date));
  } else {
    copy.sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        (b.created_at || '').localeCompare(a.created_at || '')
    );
  }
  return copy;
}

// --- TAB 1: CREDIT CARD ---
function renderCardTab() {
  const s = state.summary;
  if (!s) return;
  const cardName = state.settings.card_name;

  $('cardNameTitle').textContent = `${cardName.toUpperCase()} · CALENDAR MONTH`;
  $('cardTotalDisplay').textContent = fmtMoney(s.cardSpend);
  $('targetStatusBadge').textContent = s.targetMet
    ? `★ TARGET HIT! ★`
    : `Target: ${state.settings.currency}${s.target}`;

  const fill = $('targetProgressFill');
  fill.style.width = `${s.percent}%`;
  fill.classList.toggle('met', s.targetMet);

  $('targetRemainingText').textContent = s.targetMet
    ? `★ Lesson 5 complete! 5% active on top 2 categories`
    : `${fmtMoney(s.remaining)} left to unlock 5% cashback`;
  $('estCashbackText').textContent = `Est. ${fmtMoney(s.estimatedCashback)}`;

  const todaySgt = getSgtDate();
  const curMonth = todaySgt.slice(0, 7);
  const [ty, tm, td] = todaySgt.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  const daysLeft = Math.max(0, daysInMonth - td);

  const countdownEl = $('monthCountdownText');
  if (state.month === curMonth) {
    countdownEl.textContent =
      daysLeft === 0 ? '⏳ Last day' : daysLeft === 1 ? '⏳ 1 day left' : `⏳ ${daysLeft} days left`;
    countdownEl.classList.remove('hidden');
  } else if (state.month < curMonth) {
    countdownEl.textContent = 'Month ended';
    countdownEl.classList.remove('hidden');
  } else {
    countdownEl.classList.add('hidden');
  }

  const showWarn = state.month === curMonth && !s.targetMet && td >= daysInMonth - 2;
  $('monthEndWarning').classList.toggle('hidden', !showWarn);

  $('cardOwnDisplay').textContent = fmtMoney(s.cardOwnSpend);
  $('cardOnlyDisplay').textContent = fmtMoney(s.cardOnlySpend);
  $('bonusCapLabel').textContent = `Cap ${state.settings.currency}${s.bonusCapSpend}/cat`;

  const topEl = $('topCategoriesList');
  if (!s.topCardCategories.length) {
    topEl.innerHTML = `<div class="muted small">Log ${escapeHtml(cardName)} expenses to track your top 2 bonus categories.</div>`;
  } else {
    topEl.innerHTML = s.topCardCategories
      .map((item, idx) => {
        const pct = Math.min(100, Math.round((item.total / s.bonusCapSpend) * 100));
        const estCb = Math.min(item.total, s.bonusCapSpend) * 0.05;
        return `
          <div class="cat-bar-row">
            <div class="cat-bar-head">
              <span><strong>#${idx + 1} ${escapeHtml(item.category)}</strong></span>
              <span>${fmtMoney(item.total)} / ${state.settings.currency}${s.bonusCapSpend} <span class="muted">(${fmtMoney(estCb)} cb)</span></span>
            </div>
            <div class="mini-track"><div class="mini-fill" style="width:${pct}%"></div></div>
          </div>
        `;
      })
      .join('');
  }

  let cardRows = state.transactions.filter(
    (t) => t.payment_method === cardName && t.flow !== 'in'
  );
  if (state.cardFilter === 'own') {
    cardRows = cardRows.filter((t) => getEffectiveOwnAmount(t) > 0);
  }
  cardRows = sortTransactions(cardRows, state.cardSort);

  const listEl = $('cardTxList');
  if (!cardRows.length) {
    listEl.innerHTML = `<div class="empty-state">No ${escapeHtml(cardName)} entries for this filter. Tap the star to add one.</div>`;
    return;
  }

  listEl.innerHTML = cardRows
    .map((tx) => {
      const amt = Number(tx.amount) || 0;
      const ownAmt = getEffectiveOwnAmount(tx);
      const isPartial = ownAmt > 0 && ownAmt < amt;
      const isFullOwn = ownAmt >= amt && amt > 0;
      const badge = getCatBadge(tx.category);
      const displayDate = formatDisplayDate(tx.date);

      const ownPill = isPartial
        ? `<button type="button" class="inline-own-check partial" data-action="edit">★ Own ${fmtMoney(ownAmt)}</button>`
        : `<label class="inline-own-check ${isFullOwn ? 'checked' : ''}">
             <input type="checkbox" data-action="toggle-own" ${isFullOwn ? 'checked' : ''} />
             <span>${isFullOwn ? '★ Own' : '☆ Not Own'}</span>
           </label>`;

      return `
        <div class="tx-item" data-id="${escapeHtml(tx.id)}">
          <div class="tx-icon-bubble" data-action="edit" style="background:${badge.bg}">${badge.icon}</div>
          <div class="tx-body" data-action="edit">
            <div class="tx-title">${escapeHtml(tx.merchant)}</div>
            <div class="tx-meta">
              <span class="tx-cat-pill" style="background:${badge.bg};color:${badge.fg}">${escapeHtml(tx.category)}</span>
              <span>${escapeHtml(displayDate)}</span>
              ${tx.notes ? `<span>· ${escapeHtml(tx.notes)}</span>` : ''}
            </div>
          </div>
          <div class="tx-right">
            <div class="tx-amount" data-action="edit">${fmtMoney(amt)}</div>
            ${ownPill}
          </div>
        </div>
      `;
    })
    .join('');
}

// --- TAB 2: ACTUAL SPENDING ---
function renderActualTab() {
  const s = state.summary;
  if (!s) return;

  $('actualTotalDisplay').textContent = fmtMoney(s.actualSpend);
  $('moneyInDisplay').textContent = `+${fmtMoney(s.moneyIn)}`;
  $('moneyOutDisplay').textContent = `-${fmtMoney(s.actualSpend)}`;

  const netSign = s.netCashflow >= 0 ? '+' : '-';
  const netBadge = $('netCashflowBadge');
  netBadge.textContent = `Net: ${netSign}${fmtMoney(Math.abs(s.netCashflow))}`;
  netBadge.classList.toggle('badge-muted', s.netCashflow < 0);

  const methodsEl = $('methodPillsRow');
  if (!s.actualByMethod.length) {
    methodsEl.innerHTML = `<span class="muted small">No personal expenses logged yet this month.</span>`;
  } else {
    methodsEl.innerHTML = s.actualByMethod
      .map(
        (m) =>
          `<span class="method-pill">${escapeHtml(m.method)}: <strong>${fmtMoney(m.total)}</strong></span>`
      )
      .join('');
  }

  let rows = state.transactions.filter(
    (t) => t.flow === 'in' || getEffectiveOwnAmount(t) > 0
  );
  const cbBar = $('cashbackSummaryBar');
  if (state.actualFlowFilter === 'out') {
    rows = rows.filter((t) => t.flow !== 'in');
    cbBar.classList.add('hidden');
  } else if (state.actualFlowFilter === 'in') {
    rows = rows.filter((t) => t.flow === 'in');
    cbBar.classList.add('hidden');
  } else if (state.actualFlowFilter === 'cashback') {
    rows = rows.filter((t) => t.flow === 'in' && t.category === 'Cashback');
    cbBar.innerHTML = `<span>✨ This Month: <strong>${fmtMoney(s.monthCashback)}</strong></span><span>All-Time: <strong class="emerald">${fmtMoney(s.allTimeCashback)}</strong></span>`;
    cbBar.classList.remove('hidden');
  } else {
    cbBar.classList.add('hidden');
  }

  rows = sortTransactions(rows, state.actualSort, true);
  const listEl = $('actualTxList');
  if (!rows.length) {
    listEl.innerHTML = `<div class="empty-state">No entries for this view.</div>`;
    return;
  }

  listEl.innerHTML = rows
    .map((tx) => {
      const isIn = tx.flow === 'in';
      const totalAmt = Number(tx.amount) || 0;
      const shownAmt = isIn ? totalAmt : getEffectiveOwnAmount(tx);
      const isPartial = !isIn && shownAmt < totalAmt;
      const badge = getCatBadge(tx.category);
      const displayDate = formatDisplayDate(tx.date);
      return `
        <div class="tx-item" data-id="${escapeHtml(tx.id)}">
          <div class="tx-icon-bubble" data-action="edit" style="background:${badge.bg}">${badge.icon}</div>
          <div class="tx-body" data-action="edit">
            <div class="tx-title">${escapeHtml(tx.merchant)}</div>
            <div class="tx-meta">
              <span class="tx-cat-pill" style="background:${badge.bg};color:${badge.fg}">${escapeHtml(tx.category)}</span>
              <span>${escapeHtml(tx.payment_method)}</span>
              ${isPartial ? `<span>· of ${fmtMoney(totalAmt)}</span>` : ''}
              <span>· ${escapeHtml(displayDate)}</span>
            </div>
          </div>
          <div class="tx-right">
            <div class="tx-amount ${isIn ? 'income' : ''}" data-action="edit">${isIn ? '+' : '-'}${fmtMoney(shownAmt)}</div>
          </div>
        </div>
      `;
    })
    .join('');
}

// --- TAB 3: GRAPHS ---
function renderGraphsTab() {
  const g = state.graphData;
  if (!g) return;

  document.querySelectorAll('#graphRangeRow .range-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.range === state.graphRange);
  });
  document.querySelectorAll('#graphMetricRow .metric-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.metric === state.graphMetric);
  });
  document.querySelectorAll('#chartTypeToggle .mini-seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.chartType === state.graphChartType);
  });
  document.querySelectorAll('#catSourceToggle .mini-seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.catSource === state.graphCatSource);
  });

  const isCategory = state.graphMetric === 'category';
  $('chartTypeToggle').classList.toggle('hidden', isCategory);
  $('catSourceToggle').classList.toggle('hidden', !isCategory);
  $('graphPeriodLabel').textContent = g.periodLabel.toUpperCase();

  if (isCategory) {
    const src = state.graphCatSource;
    const cats = g.categories[src] || [];
    const total = src === 'card' ? g.totals.card : g.totals.actual;
    $('graphBigTotal').textContent = fmtMoney(total);
    $('graphInspectText').textContent =
      src === 'card'
        ? `${state.settings.card_name} spending by category`
        : 'Actual personal spending by category';

    renderGraphPie($('graphCanvasWrap'), cats, total);

    $('graphStat1Label').textContent = 'Total';
    $('graphStat1Val').textContent = fmtMoney(total);
    $('graphStat2Label').textContent = 'Top Category';
    $('graphStat2Val').textContent = cats.length ? cats[0].category : '-';
    $('graphStat3Label').textContent = 'Categories';
    $('graphStat3Val').textContent = String(cats.length);
    return;
  }

  // Time-series Bar or Line graph (Actual Spend or Credit Card)
  const field = state.graphMetric === 'card' ? 'card' : 'actual';
  const total = field === 'card' ? g.totals.card : g.totals.actual;
  const avg = field === 'card' ? g.totals.cardAvg : g.totals.actualAvg;
  const peak = field === 'card' ? g.totals.cardPeak : g.totals.actualPeak;

  $('graphBigTotal').textContent = fmtMoney(total);

  if (state.graphSelectedIndex !== null && g.buckets[state.graphSelectedIndex]) {
    const sel = g.buckets[state.graphSelectedIndex];
    const selLabel = g.granularity === 'day' ? formatDisplayDate(sel.key) : sel.fullLabel;
    $('graphInspectText').textContent = `${selLabel}: ${fmtMoney(sel[field])}`;
  } else {
    $('graphInspectText').textContent = 'Tap any bar or point to inspect';
  }

  const unitLabel =
    g.granularity === 'day' ? 'Avg / Day' : g.granularity === 'week' ? 'Avg / Wk' : 'Avg / Mo';
  $('graphStat1Label').textContent = 'Total';
  $('graphStat1Val').textContent = fmtMoney(total);
  $('graphStat2Label').textContent = unitLabel;
  $('graphStat2Val').textContent = fmtMoney(avg);
  $('graphStat3Label').textContent = 'Peak';
  $('graphStat3Val').textContent = peak.value > 0 ? `${fmtCompact(peak.value)}` : '-';

  const showTarget = field === 'card' && g.granularity === 'month';
  const color = field === 'card' ? '#ec4899' : '#0284c7';
  if (state.graphChartType === 'line') {
    renderLineGraph($('graphCanvasWrap'), g.buckets, field, color, showTarget);
  } else {
    renderBarGraph($('graphCanvasWrap'), g.buckets, field, color, showTarget);
  }
}

function renderBarGraph(container, buckets, field, color, showTarget) {
  const values = buckets.map((b) => Number(b[field]) || 0);
  const target = state.settings.monthly_target;
  const maxVal = Math.max(...values, showTarget ? target : 0, 10);

  const w = 360;
  const h = 210;
  const padL = 44;
  const padR = 10;
  const padT = 18;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const step = plotW / buckets.length;
  const barW = Math.max(4, Math.min(26, step * 0.62));

  const gridLines = [0, 0.5, 1]
    .map((frac) => {
      const y = padT + plotH - frac * plotH;
      const val = maxVal * frac;
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#bfdbfe" stroke-width="1" />
        <text x="${padL - 6}" y="${y + 4}" text-anchor="end" fill="#4b6b94" font-size="10">${escapeHtml(fmtCompact(val))}</text>
      `;
    })
    .join('');

  let targetSvg = '';
  if (showTarget) {
    const ty = padT + plotH - (target / maxVal) * plotH;
    targetSvg = `
      <line x1="${padL}" y1="${ty}" x2="${w - padR}" y2="${ty}" stroke="#ca8a04" stroke-dasharray="4 4" stroke-width="1.3" opacity="0.9" />
      <text x="${w - padR}" y="${Math.max(12, ty - 4)}" text-anchor="end" fill="#a16207" font-size="10" font-weight="700">Target ${escapeHtml(state.settings.currency + target)}</text>
    `;
  }

  const barsSvg = buckets
    .map((b, i) => {
      const v = Number(b[field]) || 0;
      const bh = v > 0 ? Math.max(3, (v / maxVal) * plotH) : 2;
      const cx = padL + i * step + step / 2;
      const x = cx - barW / 2;
      const y = padT + plotH - bh;
      const selected = state.graphSelectedIndex === i;
      const opacity = state.graphSelectedIndex === null ? (v > 0 ? 0.92 : 0.25) : selected ? 1 : 0.35;
      const xLabel = b.shortLabel ? b.shortLabel : b.label;

      return `
        <g data-bucket-idx="${i}">
          <rect x="${padL + i * step}" y="${padT}" width="${step}" height="${plotH}" fill="transparent" class="graph-bar" />
          <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="${Math.min(5, barW / 2)}" fill="${selected ? '#1e3a8a' : color}" opacity="${opacity}" class="graph-bar" />
          ${
            xLabel
              ? `<text x="${cx}" y="${h - 9}" text-anchor="middle" fill="${selected ? '#0f2447' : '#4b6b94'}" font-size="${buckets.length > 12 ? 9.5 : 10.5}" font-weight="${selected ? '800' : '500'}">${escapeHtml(xLabel)}</text>`
              : ''
          }
        </g>
      `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="graph-svg" aria-label="Spending bar chart">
      ${gridLines}
      ${targetSvg}
      ${barsSvg}
    </svg>
  `;
}

function renderLineGraph(container, buckets, field, color, showTarget) {
  const values = buckets.map((b) => Number(b[field]) || 0);
  const target = state.settings.monthly_target;
  const maxVal = Math.max(...values, showTarget ? target : 0, 10);

  const w = 360;
  const h = 210;
  const padL = 44;
  const padR = 14;
  const padT = 18;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const step = buckets.length > 1 ? plotW / (buckets.length - 1) : 0;

  const gridLines = [0, 0.5, 1]
    .map((frac) => {
      const y = padT + plotH - frac * plotH;
      const val = maxVal * frac;
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#bfdbfe" stroke-width="1" />
        <text x="${padL - 6}" y="${y + 4}" text-anchor="end" fill="#4b6b94" font-size="10">${escapeHtml(fmtCompact(val))}</text>
      `;
    })
    .join('');

  let targetSvg = '';
  if (showTarget) {
    const ty = padT + plotH - (target / maxVal) * plotH;
    targetSvg = `
      <line x1="${padL}" y1="${ty}" x2="${w - padR}" y2="${ty}" stroke="#ca8a04" stroke-dasharray="4 4" stroke-width="1.3" opacity="0.9" />
      <text x="${w - padR}" y="${Math.max(12, ty - 4)}" text-anchor="end" fill="#a16207" font-size="10" font-weight="700">Target ${escapeHtml(state.settings.currency + target)}</text>
    `;
  }

  const pts = buckets.map((b, i) => {
    const v = Number(b[field]) || 0;
    const x = buckets.length > 1 ? padL + i * step : padL + plotW / 2;
    const y = padT + plotH - (v / maxVal) * plotH;
    return { x, y, v, b, i };
  });

  const polyPoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPoints = `${pts[0].x.toFixed(1)},${padT + plotH} ${polyPoints} ${pts[pts.length - 1].x.toFixed(1)},${padT + plotH}`;

  const dotsSvg = pts
    .map((p) => {
      const selected = state.graphSelectedIndex === p.i;
      const xLabel = p.b.shortLabel ? p.b.shortLabel : p.b.label;
      const hitW = Math.max(10, plotW / buckets.length);
      return `
        <g data-bucket-idx="${p.i}">
          <rect x="${p.x - hitW / 2}" y="${padT}" width="${hitW}" height="${plotH}" fill="transparent" class="graph-dot" />
          ${
            selected
              ? `<line x1="${p.x}" y1="${padT}" x2="${p.x}" y2="${padT + plotH}" stroke="#1e3a8a" stroke-dasharray="2 2" stroke-width="1" opacity="0.6" />`
              : ''
          }
          <circle cx="${p.x}" cy="${p.y}" r="${selected ? 5.5 : buckets.length > 15 ? 2.8 : 4}" fill="${selected ? '#1e3a8a' : color}" stroke="#ffffff" stroke-width="1.5" class="graph-dot" />
          ${
            xLabel
              ? `<text x="${p.x}" y="${h - 9}" text-anchor="middle" fill="${selected ? '#0f2447' : '#4b6b94'}" font-size="${buckets.length > 12 ? 9.5 : 10.5}" font-weight="${selected ? '800' : '500'}">${escapeHtml(xLabel)}</text>`
              : ''
          }
        </g>
      `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="graph-svg" aria-label="Spending line chart">
      <defs>
        <linearGradient id="lineAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.32" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${targetSvg}
      <polygon points="${areaPoints}" fill="url(#lineAreaGrad)" />
      <polyline points="${polyPoints}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
      ${dotsSvg}
    </svg>
  `;
}

function renderGraphPie(container, categories, total) {
  if (!categories.length || total <= 0) {
    container.innerHTML = `<div class="empty-state">No spending recorded in this period.</div>`;
    return;
  }

  const size = 190;
  const r = 68;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  const slices = categories
    .map((c) => {
      const frac = c.total / total;
      const dash = frac * circumference;
      const color = CAT_COLORS[c.category] || '#64748b';
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="28"
        stroke-dasharray="${dash} ${circumference - dash}" stroke-dashoffset="${-offset}"
        transform="rotate(-90 ${cx} ${cy})" />`;
      offset += dash;
      return seg;
    })
    .join('');

  const legend = categories
    .map((c) => {
      const pct = Math.round((c.total / total) * 100);
      const color = CAT_COLORS[c.category] || '#64748b';
      return `
        <div class="legend-item">
          <span class="legend-left">
            <span class="swatch" style="background:${color}"></span>
            <span>${escapeHtml(c.category)}</span>
          </span>
          <span><strong>${fmtMoney(c.total)}</strong> <span class="muted small">${pct}%</span></span>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="pie-wrap">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-label="Category pie chart">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e0f2fe" stroke-width="28" />
        ${slices}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="#4b6b94" font-size="11" font-weight="600">Total</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="#0f2447" font-size="14" font-weight="800">${escapeHtml(fmtMoney(total))}</text>
      </svg>
      <div class="pie-legend">${legend}</div>
    </div>
  `;
}

// --- Modal helpers ---
function renderModalControls() {
  const isIn = state.modalFlow === 'in';
  const cats = isIn ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  if (!cats.includes(state.modalCategory)) {
    state.modalCategory = cats[0];
  }

  document.querySelectorAll('#flowSegmented .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.flow === state.modalFlow);
  });

  $('methodFieldLabel').textContent = isIn ? 'Account / Received Into' : 'Payment Method';
  $('merchantLabel').textContent = isIn ? 'Source / Label' : 'Merchant / Label';
  $('merchantInput').placeholder = isIn
    ? 'e.g. Monthly Salary, BCRS, Cashback'
    : 'e.g. Sukiya, Shopee, SMRT';

  const methods = [
    state.settings.card_name,
    ...PAYMENT_METHODS.filter((m) => m !== 'DBS Chromo' && m !== state.settings.card_name),
  ];

  $('methodChipGroup').innerHTML = methods
    .map(
      (m) =>
        `<button type="button" class="chip ${state.modalMethod === m ? 'active' : ''}" data-method="${escapeHtml(m)}">${escapeHtml(m)}</button>`
    )
    .join('');

  $('categoryChipGroup').innerHTML = cats
    .map((c) => {
      const nonBonus = !isIn && NON_BONUS_CATS.has(c) ? 'chip-nonbonus' : '';
      return `<button type="button" class="chip ${nonBonus} ${state.modalCategory === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`;
    })
    .join('');

  $('merchantQuickWrap').classList.toggle('hidden', isIn);
  if (!isIn) {
    const curVal = $('merchantInput').value.trim().toLowerCase();
    $('merchantQuickGroup').innerHTML = QUICK_MERCHANTS.map(
      (qm) =>
        `<button type="button" class="chip ${curVal === qm.name.toLowerCase() ? 'active' : ''}" data-qm-name="${escapeHtml(qm.name)}" data-qm-cat="${escapeHtml(qm.category)}" data-qm-method="${escapeHtml(qm.method || '')}">${qm.icon} ${escapeHtml(qm.name)}</button>`
    ).join('');
  }

  const showOwnSplit = !isIn && state.modalMethod === state.settings.card_name;
  $('ownSplitSection').classList.toggle('hidden', !showOwnSplit);
  if (showOwnSplit) {
    document.querySelectorAll('#ownModeSegmented .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ownMode === state.modalOwnMode);
    });
    $('ownPortionWrap').classList.toggle('hidden', state.modalOwnMode !== 'partial');
  }
}

function syncDateDisplay() {
  $('dateDisplayText').textContent = formatDisplayDate($('dateInput').value);
}

function openAddModal(tx = null) {
  const cur = state.settings.currency || 'S$';
  $('modalCurrencyPrefix').textContent = cur;
  $('portionCurrencyPrefix').textContent = cur;
  if (tx) {
    $('txModalTitle').textContent = 'Edit Entry';
    $('txIdInput').value = tx.id;
    const totalAmt = Number(tx.amount) || 0;
    const ownAmt = getEffectiveOwnAmount(tx);
    $('amountInput').value = totalAmt.toFixed(2);
    $('merchantInput').value = tx.merchant || '';
    $('dateInput').value = tx.date || getSgtDate();
    $('notesInput').value = tx.notes || '';
    state.modalFlow = tx.flow === 'in' ? 'in' : 'out';
    state.modalMethod = tx.payment_method;
    state.modalCategory = tx.category;
    if (ownAmt <= 0) {
      state.modalOwnMode = 'none';
      $('ownAmountInput').value = '0.00';
    } else if (ownAmt < totalAmt) {
      state.modalOwnMode = 'partial';
      $('ownAmountInput').value = ownAmt.toFixed(2);
    } else {
      state.modalOwnMode = 'all';
      $('ownAmountInput').value = '0.00';
    }
    $('deleteTxBtn').classList.remove('hidden');
  } else {
    $('txModalTitle').textContent = 'Quick Add';
    $('txIdInput').value = '';
    $('amountInput').value = '0.00';
    $('ownAmountInput').value = '0.00';
    $('merchantInput').value = '';
    $('dateInput').value = getSgtDate();
    $('notesInput').value = '';
    state.modalFlow = 'out';
    state.modalMethod = state.activeTab === 'card' ? state.settings.card_name : state.modalMethod;
    state.modalCategory = 'Dining';
    state.modalOwnMode = 'all';
    $('deleteTxBtn').classList.add('hidden');
  }

  syncDateDisplay();
  renderModalControls();
  $('txModal').classList.remove('hidden');
  if (!tx) {
    setTimeout(() => {
      const inp = $('amountInput');
      inp.focus();
      const len = inp.value.length;
      inp.setSelectionRange(len, len);
    }, 80);
  }
}

function closeTxModal() {
  $('txModal').classList.add('hidden');
}

function renderLeaderboardModal() {
  const s = state.summary;
  if (!s) return;

  const cap = s.bonusCapSpend || 750;
  const cur = state.settings.currency || 'S$';
  const totalsByCat = new Map((s.cardCategories || []).map((c) => [c.category, Number(c.total) || 0]));

  const rankedBonus = CHROMO_BONUS_CATEGORIES.map((cat) => ({
    category: cat,
    total: totalsByCat.get(cat) || 0,
  })).sort((a, b) => b.total - a.total);

  const secondTotal = rankedBonus[1]?.total || 0;

  $('leaderboardSubtext').textContent = s.targetMet
    ? `${formatMonthLabel(state.month)} · Top 2 earn 5% cashback (up to ${cur}${cap}/cat)`
    : `${formatMonthLabel(state.month)} · Spend ${fmtMoney(s.remaining)} more to unlock 5% on your top 2`;

  $('leaderboardList').innerHTML = rankedBonus
    .map((item, idx) => {
      const rank = idx + 1;
      const isTop2 = idx < 2 && item.total > 0;
      const pct = Math.min(100, Math.round((item.total / cap) * 100));
      const badge = getCatBadge(item.category);
      const color = CAT_COLORS[item.category] || '#0284c7';

      const estCb =
        isTop2 && s.targetMet
          ? Math.min(item.total, cap) * 0.05 + Math.max(0, item.total - cap) * 0.01
          : item.total * 0.01;

      let tagHtml = `<span class="lb-tag lb-tag-base">1% Base</span>`;
      if (isTop2 && s.targetMet) {
        tagHtml = `<span class="lb-tag lb-tag-bonus">★ 5% Active</span>`;
      } else if (isTop2) {
        tagHtml = `<span class="lb-tag lb-tag-pending">Top ${rank} · 5% at ${cur}${s.target}</span>`;
      }

      let rightHint = `Est. ${fmtMoney(estCb)} cb`;
      if (!isTop2 && secondTotal > 0) {
        const diff = Math.max(0.01, secondTotal - item.total + 0.01);
        rightHint = `${fmtMoney(diff)} behind #2`;
      } else if (item.total >= cap && isTop2) {
        rightHint = `Cap maxed · ${fmtMoney(estCb)} cb`;
      }

      return `
        <div class="lb-row ${isTop2 ? 'lb-top' : ''}">
          <div class="lb-head">
            <div class="lb-left">
              <span class="lb-rank">#${rank}</span>
              <span class="lb-name">${badge.icon} ${escapeHtml(item.category)}</span>
            </div>
            ${tagHtml}
          </div>
          <div class="mini-track">
            <div class="mini-fill" style="width:${pct}%;background:${color}"></div>
          </div>
          <div class="lb-meta">
            <span><strong>${fmtMoney(item.total)}</strong> / ${cur}${cap} (${pct}%)</span>
            <span>${rightHint}</span>
          </div>
        </div>
      `;
    })
    .join('');

  // Show any non-bonus categories charged on the card (Rent, Telco, Others)
  const bonusSet = new Set(CHROMO_BONUS_CATEGORIES);
  const nonBonus = (s.cardCategories || []).filter((c) => !bonusSet.has(c.category) && c.total > 0);
  const nbWrap = $('leaderboardNonBonusWrap');
  if (nonBonus.length) {
    nbWrap.classList.remove('hidden');
    $('leaderboardNonBonusList').innerHTML = nonBonus
      .map((item) => {
        const badge = getCatBadge(item.category);
        return `
          <div class="lb-row lb-nonbonus">
            <div class="lb-head">
              <span class="lb-name">${badge.icon} ${escapeHtml(item.category)}</span>
              <strong>${fmtMoney(item.total)}</strong>
            </div>
          </div>
        `;
      })
      .join('');
  } else {
    nbWrap.classList.add('hidden');
  }
}

function syncBankDateDisplays() {
  $('bankAsOfDisplay').textContent = formatDisplayDate($('bankAsOfInput').value);
  $('cardPaidThroughDisplay').textContent = formatDisplayDate($('cardPaidThroughInput').value);
}

function renderBalanceSheet(data) {
  const cur = data.currency || state.settings.currency || 'S$';
  $('vaultCurrencyPrefix').textContent = cur;

  if (data.configured) {
    $('balanceSummaryView').classList.remove('hidden');
    $('balanceForm').classList.add('hidden');
    const sign = data.realBalance < 0 ? '-' : '';
    $('vaultRealBalance').textContent = `${sign}${fmtMoney(Math.abs(data.realBalance))}`;
    $('vaultAsOfSub').textContent = `Bank synced on ${formatDisplayDate(data.asOf)}`;
    $('vaultStartBal').textContent = fmtMoney(data.bankBalance);
    $('vaultUnpaidCardLabel').textContent = `Unpaid ${data.cardName || 'Card'} (after ${formatDisplayDate(data.cardPaidThrough)})`;
    $('vaultUnpaidCardVal').textContent = `-${fmtMoney(data.unpaidCardSpend)}`;
    $('vaultNonCardSpend').textContent = `-${fmtMoney(data.nonCardSpendSince)}`;
    $('vaultMoneyIn').textContent = `+${fmtMoney(data.moneyInSince)}`;

    $('bankBalanceInput').value = Number(data.bankBalance).toFixed(2);
    $('bankAsOfInput').value = data.asOf;
    $('cardPaidThroughInput').value = data.cardPaidThrough;
  } else {
    $('balanceSummaryView').classList.add('hidden');
    $('balanceForm').classList.remove('hidden');
    $('bankBalanceInput').value = '0.00';
    $('bankAsOfInput').value = data.asOf || getSgtDate();
    $('cardPaidThroughInput').value = data.cardPaidThrough || getSgtDate();
  }
  syncBankDateDisplays();
}

async function openBalanceModal() {
  $('balanceModal').classList.remove('hidden');
  try {
    const data = await api('/api/balance');
    renderBalanceSheet(data);
  } catch (err) {
    showToast(err.message);
  }
}

function closeBalanceModal() {
  $('balanceModal').classList.add('hidden');
}

function openLeaderboardModal() {
  renderLeaderboardModal();
  $('leaderboardModal').classList.remove('hidden');
}

function closeLeaderboardModal() {
  $('leaderboardModal').classList.add('hidden');
}

function openInfoModal() {
  $('infoModal').classList.remove('hidden');
}

function closeInfoModal() {
  $('infoModal').classList.add('hidden');
}

function openSettingsModal() {
  $('settingCardName').value = state.settings.card_name;
  $('settingTarget').value = state.settings.monthly_target;
  $('settingCap').value = state.settings.bonus_cap_spend;
  $('settingsModal').classList.remove('hidden');
}

function closeSettingsModal() {
  $('settingsModal').classList.add('hidden');
}

async function switchTab(tab) {
  state.activeTab = tab;
  $('cardTab').classList.toggle('hidden', tab !== 'card');
  $('actualTab').classList.toggle('hidden', tab !== 'actual');
  $('graphsTab').classList.toggle('hidden', tab !== 'graphs');
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  if (tab === 'graphs') {
    await loadGraphData();
  }
}

// --- Event Wiring ---
function wireEvents() {
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('loginError').classList.add('hidden');
    $('loginBtn').disabled = true;
    try {
      await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({ passphrase: $('passphraseInput').value }),
      });
      $('passphraseInput').value = '';
      showApp();
      await loadMonthData();
      checkQuickAddParam();
    } catch (err) {
      $('loginError').textContent = err.message;
      $('loginError').classList.remove('hidden');
    } finally {
      $('loginBtn').disabled = false;
    }
  });

  $('prevMonthBtn').addEventListener('click', () => {
    state.month = shiftMonth(state.month, -1);
    loadMonthData();
  });

  $('nextMonthBtn').addEventListener('click', () => {
    state.month = shiftMonth(state.month, 1);
    loadMonthData();
  });

  $('monthLabelBtn').addEventListener('click', () => {
    state.month = getSgtMonth();
    loadMonthData();
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  $('fabAddBtn').addEventListener('click', () => openAddModal());
  $('closeTxModalBtn').addEventListener('click', closeTxModal);
  $('txModal').addEventListener('click', (e) => {
    if (e.target === $('txModal')) closeTxModal();
  });

  $('balanceBtn').addEventListener('click', openBalanceModal);
  $('closeBalanceBtn').addEventListener('click', closeBalanceModal);
  $('balanceModal').addEventListener('click', (e) => {
    if (e.target === $('balanceModal')) closeBalanceModal();
  });
  $('toggleEditBalanceBtn').addEventListener('click', () => {
    $('balanceForm').classList.toggle('hidden');
    if (!$('balanceForm').classList.contains('hidden')) {
      setTimeout(() => $('bankBalanceInput').focus(), 40);
    }
  });
  $('bankAsOfInput').addEventListener('change', syncBankDateDisplays);
  $('bankAsOfInput').addEventListener('input', syncBankDateDisplays);
  $('bankAsOfInput').addEventListener('click', () => {
    if (typeof $('bankAsOfInput').showPicker === 'function') {
      try { $('bankAsOfInput').showPicker(); } catch {}
    }
  });
  $('cardPaidThroughInput').addEventListener('change', syncBankDateDisplays);
  $('cardPaidThroughInput').addEventListener('input', syncBankDateDisplays);
  $('cardPaidThroughInput').addEventListener('click', () => {
    if (typeof $('cardPaidThroughInput').showPicker === 'function') {
      try { $('cardPaidThroughInput').showPicker(); } catch {}
    }
  });
  $('balanceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('saveBalanceBtn').disabled = true;
    try {
      const data = await api('/api/balance', {
        method: 'PUT',
        body: JSON.stringify({
          bank_balance: $('bankBalanceInput').value.trim(),
          bank_as_of: $('bankAsOfInput').value,
          card_paid_through: $('cardPaidThroughInput').value,
        }),
      });
      renderBalanceSheet(data);
      showToast('Bank balance updated');
    } catch (err) {
      showToast(err.message);
    } finally {
      $('saveBalanceBtn').disabled = false;
    }
  });

  $('openLeaderboardBtn').addEventListener('click', openLeaderboardModal);
  $('closeLeaderboardBtn').addEventListener('click', closeLeaderboardModal);
  $('leaderboardModal').addEventListener('click', (e) => {
    if (e.target === $('leaderboardModal')) closeLeaderboardModal();
  });

  $('infoBtn').addEventListener('click', openInfoModal);
  $('closeInfoBtn').addEventListener('click', closeInfoModal);
  $('infoModal').addEventListener('click', (e) => {
    if (e.target === $('infoModal')) closeInfoModal();
  });

  $('settingsBtn').addEventListener('click', openSettingsModal);
  $('closeSettingsBtn').addEventListener('click', closeSettingsModal);
  $('settingsModal').addEventListener('click', (e) => {
    if (e.target === $('settingsModal')) closeSettingsModal();
  });

  // Card tab filters & sort
  $('cardFilterRow').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    state.cardFilter = btn.dataset.filter;
    document.querySelectorAll('#cardFilterRow .chip').forEach((c) => {
      c.classList.toggle('active', c === btn);
    });
    renderCardTab();
  });

  $('cardSortSelect').addEventListener('change', (e) => {
    state.cardSort = e.target.value;
    renderCardTab();
  });

  // Actual tab filters & sort
  $('actualFlowRow').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    state.actualFlowFilter = btn.dataset.flow;
    document.querySelectorAll('#actualFlowRow .chip').forEach((c) => {
      c.classList.toggle('active', c === btn);
    });
    renderActualTab();
  });

  $('actualSortSelect').addEventListener('change', (e) => {
    state.actualSort = e.target.value;
    renderActualTab();
  });

  // Graphs tab controls
  $('graphRangeRow').addEventListener('click', (e) => {
    const btn = e.target.closest('.range-btn');
    if (!btn) return;
    state.graphRange = btn.dataset.range;
    loadGraphData();
  });

  $('graphMetricRow').addEventListener('click', (e) => {
    const btn = e.target.closest('.metric-btn');
    if (!btn) return;
    state.graphMetric = btn.dataset.metric;
    state.graphSelectedIndex = null;
    renderGraphsTab();
  });

  $('chartTypeToggle').addEventListener('click', (e) => {
    const btn = e.target.closest('.mini-seg-btn');
    if (!btn) return;
    state.graphChartType = btn.dataset.chartType;
    renderGraphsTab();
  });

  $('catSourceToggle').addEventListener('click', (e) => {
    const btn = e.target.closest('.mini-seg-btn');
    if (!btn) return;
    state.graphCatSource = btn.dataset.catSource;
    renderGraphsTab();
  });

  $('graphCanvasWrap').addEventListener('click', (e) => {
    const g = e.target.closest('[data-bucket-idx]');
    if (!g) return;
    const idx = Number(g.dataset.bucketIdx);
    state.graphSelectedIndex = state.graphSelectedIndex === idx ? null : idx;
    renderGraphsTab();
  });

  // Card tab inline checkbox
  $('cardTxList').addEventListener('change', async (e) => {
    if (e.target.dataset.action !== 'toggle-own') return;
    const card = e.target.closest('.tx-item');
    if (!card) return;
    const id = card.dataset.id;
    const nextOwn = e.target.checked ? 1 : 0;
    try {
      await api(`/api/transactions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_own_spend: nextOwn }),
      });
      await loadMonthData();
      showToast(nextOwn ? 'Added to Actual Spending' : 'Excluded from Actual Spending');
    } catch (err) {
      showToast(err.message);
      await loadMonthData();
    }
  });

  const handleEditClick = (e) => {
    const main = e.target.closest('[data-action="edit"]');
    if (!main) return;
    const card = main.closest('.tx-item');
    if (!card) return;
    const tx = state.transactions.find((t) => t.id === card.dataset.id);
    if (tx) openAddModal(tx);
  };

  $('cardTxList').addEventListener('click', handleEditClick);
  $('actualTxList').addEventListener('click', handleEditClick);

  // Modal selectors
  $('flowSegmented').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    state.modalFlow = btn.dataset.flow;
    if (state.modalFlow === 'in' && state.modalMethod === state.settings.card_name) {
      state.modalMethod = 'PayNow';
    }
    renderModalControls();
  });

  $('methodChipGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    state.modalMethod = btn.dataset.method;
    renderModalControls();
  });

  $('categoryChipGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    state.modalCategory = btn.dataset.cat;
    renderModalControls();
  });

  $('merchantQuickGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    $('merchantInput').value = btn.dataset.qmName;
    state.modalCategory = btn.dataset.qmCat;
    if (btn.dataset.qmMethod) {
      state.modalMethod = btn.dataset.qmMethod;
    }
    renderModalControls();
  });

  $('merchantInput').addEventListener('input', () => {
    const curVal = $('merchantInput').value.trim().toLowerCase();
    document.querySelectorAll('#merchantQuickGroup .chip').forEach((btn) => {
      btn.classList.toggle('active', curVal === (btn.dataset.qmName || '').toLowerCase());
    });
  });

  $('dateInput').addEventListener('change', syncDateDisplay);
  $('dateInput').addEventListener('input', syncDateDisplay);
  $('dateInput').addEventListener('click', () => {
    if (typeof $('dateInput').showPicker === 'function') {
      try { $('dateInput').showPicker(); } catch {}
    }
  });

  $('ownModeSegmented').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    state.modalOwnMode = btn.dataset.ownMode;
    renderModalControls();
    if (state.modalOwnMode === 'partial') {
      setTimeout(() => {
        const ownInp = $('ownAmountInput');
        ownInp.focus();
        const len = ownInp.value.length;
        ownInp.setSelectionRange(len, len);
      }, 40);
    }
  });

  // ATM-style cents-first amount input (always 2 decimal places)
  const wireCentsInput = (el) => {
    el.addEventListener('input', () => {
      el.value = formatCentsValue(el.value);
      const len = el.value.length;
      el.setSelectionRange(len, len);
    });
    el.addEventListener('focus', () => {
      if (!el.value) el.value = '0.00';
      requestAnimationFrame(() => {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      });
    });
  };
  wireCentsInput($('amountInput'));
  wireCentsInput($('ownAmountInput'));
  wireCentsInput($('bankBalanceInput'));

  // Save entry
  $('txForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('txIdInput').value.trim();
    const numericAmount = Number($('amountInput').value);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showToast('Enter an amount greater than 0');
      return;
    }
    const isCardOut =
      state.modalFlow === 'out' && state.modalMethod === state.settings.card_name;

    let isOwnSpend = 1;
    let ownAmount = null;
    if (isCardOut) {
      if (state.modalOwnMode === 'none') {
        isOwnSpend = 0;
        ownAmount = 0;
      } else if (state.modalOwnMode === 'partial') {
        const portion = Number($('ownAmountInput').value);
        if (!Number.isFinite(portion) || portion < 0) {
          showToast('Enter a valid portion');
          return;
        }
        if (portion > numericAmount) {
          showToast('My portion cannot exceed total');
          return;
        }
        ownAmount = portion;
        isOwnSpend = portion > 0 ? 1 : 0;
      } else {
        isOwnSpend = 1;
        ownAmount = null;
      }
    }

    const payload = {
      flow: state.modalFlow,
      amount: $('amountInput').value.trim(),
      merchant: $('merchantInput').value.trim() || state.modalCategory,
      date: $('dateInput').value,
      category: state.modalCategory,
      payment_method: state.modalMethod,
      is_own_spend: isOwnSpend,
      own_amount: ownAmount,
      notes: $('notesInput').value.trim(),
    };

    $('saveTxBtn').disabled = true;
    try {
      if (id) {
        await api(`/api/transactions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('Updated');
      } else {
        await api('/api/transactions', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Saved');
      }
      state.month = payload.date.slice(0, 7);
      closeTxModal();
      await loadMonthData();
    } catch (err) {
      showToast(err.message);
    } finally {
      $('saveTxBtn').disabled = false;
    }
  });

  $('deleteTxBtn').addEventListener('click', async () => {
    const id = $('txIdInput').value.trim();
    if (!id) return;
    try {
      await api(`/api/transactions/${id}`, { method: 'DELETE' });
      closeTxModal();
      await loadMonthData();
      showToast('Deleted');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Settings
  $('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          card_name: $('settingCardName').value.trim(),
          monthly_target: Number($('settingTarget').value),
          bonus_cap_spend: Number($('settingCap').value),
        }),
      });
      closeSettingsModal();
      await loadMonthData();
      showToast('Settings saved');
    } catch (err) {
      showToast(err.message);
    }
  });

  $('importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const res = await api('/api/import', {
        method: 'POST',
        body: JSON.stringify({ transactions: parsed.transactions || parsed }),
      });
      closeSettingsModal();
      await loadMonthData();
      showToast(`Imported ${res.imported} entries`);
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  });

  $('logoutBtn').addEventListener('click', async () => {
    await api('/api/logout', { method: 'POST' }).catch(() => {});
    closeSettingsModal();
    showLogin();
  });
}

function checkQuickAddParam() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('add') === '1') {
    openAddModal();
    history.replaceState({}, '', '/');
  }
}

async function init() {
  wireEvents();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  try {
    const status = await api('/api/auth/status');
    if (status.authenticated) {
      showApp();
      await loadMonthData();
      checkQuickAddParam();
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
}

init();

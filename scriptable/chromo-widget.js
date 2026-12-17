// iOS Scriptable Home Screen Widget for Chromo Spend Tracker
// Paste this into the free "Scriptable" app on iPhone, set BASE_URL and API_KEY below,
// then add a Small or Medium Scriptable widget to your Home Screen.

const BASE_URL = "https://chromo-tracker.YOUR-SUBDOMAIN.workers.dev";
const API_KEY = "YOUR_API_KEY_HERE";

async function fetchSummary() {
  const req = new Request(`${BASE_URL}/api/widget`);
  req.headers = { Authorization: `Bearer ${API_KEY}` };
  req.timeoutInterval = 10;
  return await req.loadJSON();
}

function drawProgressBar(percent, met) {
  const ctx = new DrawContext();
  ctx.size = new Size(260, 12);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  const bg = new Path();
  bg.addRoundedRect(new Rect(0, 0, 260, 12), 6, 6);
  ctx.addPath(bg);
  ctx.setFillColor(new Color("#dbeafe"));
  ctx.fillPath();

  const fillW = Math.max(8, Math.round((Math.min(100, percent) / 100) * 260));
  const fg = new Path();
  fg.addRoundedRect(new Rect(0, 0, fillW, 12), 6, 6);
  ctx.addPath(fg);
  ctx.setFillColor(new Color(met ? "#059669" : "#0284c7"));
  ctx.fillPath();

  return ctx.getImage();
}

async function createWidget() {
  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.colors = [new Color("#f0f9ff"), new Color("#e0f2fe")];
  grad.locations = [0, 1];
  w.backgroundGradient = grad;
  w.setPadding(14, 16, 14, 16);
  // Tapping the widget opens your PWA directly to the Quick Add sheet
  w.url = `${BASE_URL}/?add=1`;

  let data;
  try {
    data = await fetchSummary();
  } catch (err) {
    const t = w.addText("Chromo Tracker");
    t.textColor = Color.white();
    t.font = Font.boldSystemFont(14);
    w.addSpacer(6);
    const e = w.addText("Unable to load. Check URL / API_KEY.");
    e.textColor = new Color("#fb7185");
    e.font = Font.systemFont(11);
    return w;
  }

  const cur = data.currency || "S$";
  const topRow = w.addStack();
  topRow.centerAlignContent();
  const title = topRow.addText(`★ ${data.cardName || "DBS Chromo"} · ${data.month}`);
  title.textColor = new Color("#1e3a8a");
  title.font = Font.boldSystemFont(11);
  topRow.addSpacer();
  const addHint = topRow.addText("★ + Add");
  addHint.textColor = new Color("#ec4899");
  addHint.font = Font.boldSystemFont(11);

  w.addSpacer(6);

  const amt = w.addText(`${cur}${Number(data.cardSpend).toFixed(2)}`);
  amt.textColor = new Color("#0f2447");
  amt.font = Font.boldSystemFont(24);

  const sub = w.addText(
    data.targetMet
      ? `Target ${cur}${data.target} hit ✓ (Est. ${cur}${Number(data.estimatedCashback).toFixed(2)} cb)`
      : `${cur}${Number(data.remaining).toFixed(2)} left to hit ${cur}${data.target}`
  );
  sub.textColor = new Color(data.targetMet ? "#059669" : "#a16207");
  sub.font = Font.mediumSystemFont(11);

  w.addSpacer(8);
  const barImg = w.addImage(drawProgressBar(data.percent, data.targetMet));
  barImg.imageSize = new Size(260, 10);
  barImg.centerAlignImage();

  w.addSpacer(8);
  const foot = w.addStack();
  const actualTxt = foot.addText(`Out: ${cur}${Number(data.actualSpend).toFixed(2)}`);
  actualTxt.textColor = new Color("#0f2447");
  actualTxt.font = Font.mediumSystemFont(11);
  foot.addSpacer();
  const inTxt = foot.addText(`In: +${cur}${Number(data.moneyIn || 0).toFixed(2)}`);
  inTxt.textColor = new Color("#059669");
  inTxt.font = Font.semiboldSystemFont(11);

  return w;
}

const widget = await createWidget();
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();

// ---- Calendar tab: the trade ideas you track, one at a time, each in its own calendar.
// The bot has three versions of the same signals (backtest, paper, live) from the Trade Advisor's ledger.json, plus a
// Compare view that lines them up day by day and trade by trade, with the reasons they differ.
// A row = { date, ticker, dir, plan, entry, entryTime, exit, exitTime, why, pnl, ret, symbol, stop, target, qty }.
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ADV = "https://prezpunisher.github.io/trade-advisor/";
const get = url => fetch(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(url.split("/").pop() + " " + r.status); return r.json(); });
const memo = {}, once = (k, f) => memo[k] = memo[k] || f();
const tracking = () => once("tracking", () => get(ADV + "tracking.json"));
const cheap = () => once("cheap", () => get(ADV + "cheap.json"));
const ledger = () => once("ledger", () => get(ADV + "ledger.json"));
const status = () => once("status", () => get("../status.json"));
const noTrade = () => once("nt", () => get("../no_trade.json").then(d => new Set(d.tickers || [])).catch(() => new Set()));
const money = (v, d = 0) => (v < 0 ? "−$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v, d = 0) => (v > 0 ? "+" : "") + money(v, d);
const pct = v => v == null ? "—" : (v >= 0 ? "+" : "−") + Math.abs(Math.round(v * 1000) / 10) + "%";
const tone = v => v > 0 ? "pos" : v < 0 ? "neg" : "muted";
const PN = { "2v": "#2v", "5": "#5", "2w": "new in #2w", A3: "All 3", L: "L" };
const pn = p => PN[p] || "#" + p;
const LAYER = { backtest: { label: "Backtest", kind: "test", c: "var(--warn)" }, paper: { label: "Paper", kind: "paper", c: "var(--accent)" }, live: { label: "Live", kind: "real", c: "var(--pos)" } };
const exitText = e => [e.target ? `take +${Math.round(e.target * 100)}%` : null, e.stop ? `stop −${Math.round(e.stop * 100)}%` : "no stop", e.cut ? `out by ${e.cut.replace(/^14:/, "2:")} pm` : null].filter(Boolean).join(", ");
const cheapRow = (r, stop) => ({ date: r.date, ticker: r.ticker, dir: r.dir, plan: r.plan, entry: r.entry, entryTime: r.entry_time, exit: r.exit, exitTime: r.exit_time, why: r.why, pnl: r.pnl, symbol: r.symbol, stop, ret: r.ret, qty: r.qty });
const advRow = (r, plan) => ({ date: r.date, ticker: r.ticker, dir: r.dir, plan: r.plan, entry: r.entry, entryTime: r.entry_time, exit: r.exit, exitTime: r.exit_time, why: r.why, pnl: r.ret * 1000, ret: r.ret, symbol: r.symbol,
  stop: plan && plan.exit ? plan.exit.stop : null, target: plan && plan.exit ? plan.exit.target : null });
const fromLedger = (s, L) => { const x = s[L]; return { date: s.date, ticker: s.ticker, dir: s.dir, plan: s.plan, entry: x.entry, entryTime: x.entry_time, exit: x.exit, exitTime: x.exit_time,
  sellDate: x.sell_date, why: x.why, pnl: x.pnl, ret: x.ret, symbol: x.symbol, qty: x.qty, stop: 0.30, label: x.label, v: x.v, sig: s }; };

const zpaper = () => once("z2", () => get(ADV + "z2.json"));
const zdata = () => once("2z", () => Promise.all([get("2z.json"), zpaper().catch(() => ({ rows: [] }))]).then(([d, n]) => [...d.rows, ...n.rows.filter(r => r.src === "backtest" && r.date > d.to)]));
const zRow = r => ({ ...cheapRow(r, 0.30), drop: r.drop, or: r.or, news: r.news, sent: r.sent });
const zWhy = r => [r.drop.includes("news") ? `news was ${r.sent > 0 ? "positive, trade was a put" : "negative, trade was a call"}` : null, r.drop.includes("range") ? `tight opening range (${r.or.toFixed(2)} ATR)` : null].filter(Boolean).join(" + ");
const wdata = () => once("2w", () => get("2w.json"));
let zview = "kept", zfilter = "all", zall = [];
try { zview = localStorage.getItem("v2-z") || "kept"; } catch (e) {}
if (!["kept", "dropped", "both"].includes(zview)) zview = "kept";

const KEEP_ADV = ["2v", "2m", "5", "4", "2s"];   // the plans the bot trades, plus the strongest candidates (#2m = #2v, puts only with SPY under its 50-day average)
const TRACKERS = [
  { id: "bot", group: "The bot (#2v + #5)", name: "The bot: backtest · paper · live", layered: true,
    about: L => ({
      backtest: "The backtest's own signal finder (Massive candles) run forward over the same days as paper and live, booked exactly like backtest #10. Hypothetical.",
      paper: "The 8:45 signal job's #2v and #5 signals booked on real option prices under today's rules (v5), up to 5 a day. What the bot would have done with the money.",
      live: "What the bot really bought in Robinhood. Each trade is tagged with the rules it ran under (v1/v3: $0.25 contracts; v5: up to $10).",
      compare: "The same signals side by side. Each day shows backtest / paper / live; click it to see each trade in all three and why they differ." })[L] },
  { id: "bt10", group: "The bot (#2v + #5)", name: "Backtest #10: the live rules, Feb 2025 → today", kind: "test",
    about: () => "The bot's live rules replayed on past option prices: #2v and #5, up to 5 a day, $1,000 a trade in whole contracts (each up to $10), −30% stop, out by 2:50 pm. The 2-year test runs Feb 2025 – Nov 13, 2026; from Nov 14 the same backtest carries on each day after the close. Hypothetical.",
    load: () => cheap().then(d => [...(d.test.rows || []), ...((d.forward || {}).rows || [])].filter(r => r.bot).map(r => cheapRow(r, 0.30))) },
  { id: "2z", group: "The bot (#2v + #5)", name: "#2z backtest: #10 + two filters, Feb 2025 → today", kind: "test", z: true,
    about: () => ({ kept: "Backtest #10's trades, same prices and $1,000 sizing, minus the ones two filters skip: (1) news since the last close is against the trade, or (2) the 8:30–8:45 range is under 0.24 of the stock's usual daily range (ATR). Hypothetical; the bot does not use these filters.",
      dropped: "The trades #2z skipped, with what each one would have made. Red days are good here: losses #2z avoided. Green days are profits it missed.",
      both: "Each day's result with every trade (#10) and with the two filters (#2z). The month buttons show the difference: green means the filters helped." })[zview],
    load: () => zdata().then(d => d.map(zRow).filter(r => zview === "both" || (zview === "kept") === !r.drop.length)) },
  { id: "2zp", group: "The bot (#2v + #5)", name: "#2z paper test: new days since Dec 8, 2026", kind: "paper", zp: true,
    about: () => "The bot's 8:45 paper signals on days the filters had never seen. Totals count only the trades #2z would take; skipped ones stay in each day's list, marked dropped. $1,000 a trade, scored after the close. Watch only: the bot doesn't use it.",
    load: () => zpaper().then(d => d.rows.filter(r => r.src === "paper").map(r => ({ ...zRow(r), conf: r.conf }))) },
  { id: "2w", group: "The bot (#2v + #5)", name: "#2w backtest: the wider version, Feb 2025 → Dec 18, 2026", kind: "test", w: true,
    about: () => "Gap and go with the daily trend at any SPY direction or VIX level, plus #5, with the two #2z filters (news, opening range). Up to 5 trades and $5,000 a day, $1,000 a trade in whole contracts, −30% stop, out by 2:50 pm. Amounts include realistic buy/sell costs (half the bid-ask spread each way). Hypothetical; the bot doesn't use it. Trades marked “new in #2w” are ones today's rules wouldn't take.",
    load: () => wdata().then(d => d.rows.map(r => ({ ...cheapRow(r, 0.30), note: r.new }))) },
  { id: "watch", group: "Daybook", name: "Daybook watchlist picks", kind: "paper",
    about: () => "The 8:45 watchlist (up to 8 names lined up with their trend), each scored at 3:15 CT on its suggested contract: +3% target, −20% stop, else the close. Stocks you won't trade left out.",
    load: () => Promise.all([status(), noTrade()]).then(([s, nt]) => { const seen = new Set(), out = [];
      for (const run of s.runs) { if (!((run.kind === "review" || run.kind === "reminder") && run.scorecard && run.scorecard.length)) continue;
        const d = run.time.slice(0, 10); if (seen.has(d)) continue; seen.add(d);
        run.scorecard.filter(x => !nt.has(x.ticker)).forEach(x => out.push({ date: d, ticker: x.ticker, dir: x.direction, plan: "watch", entry: x.entry, entryTime: x.entry_time,
          exit: x.entry != null && x.result != null ? Math.round(x.entry * (1 + x.result) * 100) / 100 : null, exitTime: x.result === 0.03 ? x.hit3 : null, why: x.result === 0.03 ? "Hit +3%" : x.result <= -0.2 ? "Stop −20%" : "At the close",
          pnl: x.pnl || 0, ret: x.result, symbol: x.symbol, stop: 0.20, target: 0.03, label: x.label })); }
      return out; }) },
];
const history = () => once("history", () => get(ADV + "history.json"));
const planText = p => `${p.setup}${Object.keys(p.filters).length ? ": " + Object.values(p.filters).map(v => Array.isArray(v) ? "VIX " + v.map(x => x.replace(/^VIX /, "")).join(" or ") : v).join(" · ") : ", every gap (no filter)"}` +
  `${Object.values(p.put_filters || {}).map(v => " · puts only with " + v).join("")}. ` +
  `Exit: ${exitText(p.exit)}.`;
// Each Advisor plan twice, under the same rules: the backtest (Massive prices, the 2-year study's 21 stocks, carried on
// to the last finished day) and paper (each day's 8:45 signals across Daybook's whole list, Yahoo prices).
const advPlans = tracking().then(t => (t.plans || []).filter(p => KEEP_ADV.includes(p.id)).flatMap(p => [
  { id: "adv" + p.id, group: "Trade Advisor plans ($1,000 a trade, paper)", name: `${pn(p.id)} · ${p.setup}`, kind: "paper",
    about: () => `${planText(p)} Tracked on real option prices since Nov 4 across Daybook's daily stock list; stocks you won't trade left out.${["2v", "5"].includes(p.id) ? " The bot trades this plan." : p.put_filters ? " A candidate added Dec 31, 2026 to watch; the bot doesn't trade it." : " A candidate: strong on paper, not traded."}`,
    load: () => tracking().then(t => { const skip = new Set(t.no_trade || []); return t.rows.filter(r => r.plan === p.id && "ret" in r && !skip.has(r.ticker)).map(r => advRow(r, p)); }) },
  { id: "advbt" + p.id, group: "Trade Advisor plans ($1,000 a trade, backtest)", name: `${pn(p.id)} backtest · Feb 2025 → today`, kind: "test",
    about: () => `${planText(p)} The same rules replayed on real 1-minute option prices from Massive for the 21 stocks of the 2-year study, Feb 3, 2025 to the last finished trading day (extended each evening). Hypothetical.`,
    load: () => history().then(h => { const skip = new Set(h.no_trade || []); return h.rows.filter(r => r.plan === p.id && "ret" in r && !skip.has(r.ticker)).map(r => advRow(r, p)); }) },
]))
  .catch(() => []);

let all = [], current = null, layer = "compare", rows = [], sigs = [], led = null;
window.V2CalId = () => current && current.id;
try { layer = localStorage.getItem("v2-layer") || "compare"; } catch (e) {}

async function init() {
  all = [...TRACKERS, ...(await advPlans)];
  const groups = [...new Set(all.map(t => t.group))];
  $("tkPick").innerHTML = groups.map(g => `<optgroup label="${esc(g)}">${all.filter(t => t.group === g).map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</optgroup>`).join("");
  let start = "bot"; try { start = localStorage.getItem("v2-tracker") || "bot"; } catch (e) {}
  const fromHash = () => { const h = location.hash.slice(1).split("/"); return h[0] === "calendar" && all.some(t => t.id === h[1]) ? h[1] : null; };
  start = fromHash() || start;
  if (!all.some(t => t.id === start)) start = "bot";
  window.addEventListener("hashchange", () => { const h = fromHash(); if (h && h !== (current && current.id)) { $("tkPick").value = h; show(all.find(t => t.id === h)); } });
  $("tkZ").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; zview = b.dataset.v; try { localStorage.setItem("v2-z", zview); } catch (e) {} show(current); });
  $("tkPick").value = start;
  $("tkPick").onchange = () => { try { localStorage.setItem("v2-tracker", $("tkPick").value); } catch (e) {} show(all.find(t => t.id === $("tkPick").value)); };
  $("tkLayer").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; layer = b.dataset.v; try { localStorage.setItem("v2-layer", layer); } catch (e) {} show(current); });
  show(all.find(t => t.id === start));
}

function header(t, kindKey) {
  const K = { real: ["real", "Real money"], paper: ["paper", "Paper"], test: ["test", "Backtest"], compare: ["paper", "Compare"] }[kindKey];
  $("tkKind").className = "kind " + K[0]; $("tkKind").textContent = K[1];
  $("tkName").textContent = t.layered ? `The bot · ${layer === "compare" ? "backtest vs paper vs live" : LAYER[layer].label.toLowerCase()}` : t.name;
  $("tkAbout").textContent = t.about(layer);
  $("tkLayer").hidden = !t.layered; $("tkZ").hidden = !t.z; $("tkZx").hidden = !t.z && !t.zp; $("tkW").hidden = !t.w; if (!t.w) $("tkW").innerHTML = ""; if (!t.z) $("tkZx").innerHTML = "";
  $("tkZ").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === zview));
  $("tkLayer").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === layer));
}

const statBoxes = list => list.map(([k, v]) => `<div><small>${k}</small><b class="num">${v}</b></div>`).join("");
function stats(rs, dp) {
  const n = rs.length, net = rs.reduce((a, r) => a + r.pnl, 0), w = rs.filter(r => r.pnl > 0).length, l = rs.filter(r => r.pnl < 0).length;
  const ds = [...new Set(rs.map(r => r.date))].sort();
  return statBoxes([["Trades", n], ["Net", `<span class="${tone(net)}">${signed(net, dp)}</span>`], ["Won", w + l ? Math.round(w / (w + l) * 100) + "%" : "—"],
    ["Per trade", n ? `<span class="${tone(net)}">${signed(net / n, 2)}</span>` : "—"], ["Days", ds.length],
    ["Since", ds.length ? new Date(ds[0] + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"]]);
}
const byDay = rs => { const m = new Map(); rs.forEach(r => { const x = m.get(r.date) || { date: r.date, pnl: 0, n: 0 }; x.pnl += r.pnl; x.n++; m.set(r.date, x); }); return [...m.values()]; };

async function show(t) {
  current = t; $("tkCal")._cal = {};
  header(t, t.layered ? (layer === "compare" ? "compare" : LAYER[layer].kind) : t.kind);
  $("tkStats").innerHTML = ""; $("tkCal").innerHTML = `<div class="empty">Loading…</div>`;
  try {
    if (t.layered) { led = await ledger(); sigs = led.signals; }
    else rows = (await t.load()).filter(r => r.date).sort((a, b) => (a.entryTime || "").localeCompare(b.entryTime || ""));
  } catch (e) { $("tkCal").innerHTML = `<div class="empty">Couldn't load this tracker: ${esc(e.message)}</div>`; return; }
  if (current !== t) return;
  if (t.layered && layer === "compare") return showCompare();
  if (t.z) { zall = (await zdata()).map(zRow); if (current !== t) return; showZ(); }
  if (t.z && zview === "both") return showZBoth();
  if (t.zp) { const d = await zpaper(); if (current !== t) return; return showZPaper(d); }
  if (t.w) { const d = await wdata(); if (current !== t) return; showW(d); }
  if (t.layered) rows = sigs.filter(s => s[layer] && (layer === "live" || s[layer].bot)).map(s => fromLedger(s, layer));
  const dp = t.layered && layer === "live" ? 2 : 0;
  $("tkStats").innerHTML = stats(rows, dp) + (t.layered ? `<div class="tk-size">${layer === "live" ? "Live: what was really bought" : `Sized at $${(led.settings[layer + "_dollars"] || 1000).toLocaleString()} a trade (whole contracts)`}</div>` : "");
  V2Calendar($("tkCal"), { dp, days: byDay(rows), hint: "Click a shaded day to see its trades, then 📈 to see the option's price that day.", dayHtml: k => dayList(k, dp) });
}

function dayList(k, dp) {
  const rs = rows.filter(r => r.date === k); if (!rs.length) return "";
  const t = rs.reduce((a, r) => a + (current.zp && r.drop.length ? 0 : r.pnl), 0);
  return `<div class="tr"><b>${new Date(k + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" })}</b><b class="num ${tone(t)}">${signed(t, dp)}</b></div>` +
    rs.map(r => `<div class="tr tk-trade"><div><b>${esc(r.ticker)} ${r.dir === "CALLS" ? "▲ call" : "▼ put"}</b> <span class="plan">${esc(r.plan === "watch" ? "Watchlist" : pn(r.plan))}</span>${r.v ? ` <span class="plan">rules v${r.v}</span>` : ""}${r.note ? ` <span class="plan">${esc(r.note.replace(/^new: /, "today's rules skip: "))}</span>` : ""}${r.drop && r.drop.length ? ` <span class="plan ${r.pnl < 0 ? "zgood" : "zbad"}">dropped: ${esc(zWhy(r))}</span>` : ""}
      <small>${esc(r.label || r.symbol || "")}${r.qty ? ` · ${r.qty} contract${r.qty === 1 ? "" : "s"}` : ""} · bought ${r.entry != null ? "$" + r.entry.toFixed(2) : "—"}${r.entryTime ? " at " + esc(r.entryTime) : ""} · ${r.exit != null ? "out $" + r.exit.toFixed(2) + (r.exitTime ? " at " + esc(r.exitTime) : "") : "not closed"}${r.why ? " · " + esc(r.why) : ""}</small></div>
      <span style="display:flex;gap:10px;align-items:center"><span class="num ${tone(r.pnl)}" style="text-align:right">${signed(r.pnl, dp)}${r.ret != null ? `<small>${pct(r.ret)}</small>` : ""}</span>
      ${r.symbol && r.entry != null ? `<button class="chartbtn" data-i="${rows.indexOf(r)}" title="See the option's price through that day" aria-label="Option price chart">📈</button>` : ""}</span></div>`).join("");
}

// ---- #2z: what the two filters dropped, where the difference comes from, and what "worst drop" means
const zSum = rs => rs.reduce((a, r) => a + r.pnl, 0);
const zDate = (d, y) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", ...(y === false ? {} : { year: "numeric" }) });
function zRisk(rs) {
  const days = byDay(rs).sort((a, b) => a.date.localeCompare(b.date));
  let cum = 0, peak = 0, pk = days[0].date, dd = 0, from = "", to = ""; days.forEach(d => { cum += d.pnl; if (cum > peak) { peak = cum; pk = d.date; } if (peak - cum > dd) { dd = peak - cum; from = pk; to = d.date; } });
  const mon = new Map(); rs.forEach(r => mon.set(r.date.slice(0, 7), (mon.get(r.date.slice(0, 7)) || 0) + r.pnl));
  return { dd, from, to, day: days.reduce((a, d) => d.pnl < a.pnl ? d : a), mon: [...mon].reduce((a, m) => m[1] < a[1] ? m : a), tr: rs.reduce((a, r) => r.pnl < a.pnl ? r : a) };
}
function showZ() {
  const kept = zall.filter(r => !r.drop.length), out = zall.filter(r => r.drop.length), L = out.filter(r => r.pnl < 0), W = out.filter(r => r.pnl > 0), F = out.filter(r => r.pnl === 0);
  const a = zRisk(zall), b = zRisk(kept), yr = y => -zSum(out.filter(r => r.date.startsWith(y))), by = f => { const x = out.filter(f); return [x.length, -zSum(x)]; };
  const N = by(r => r.drop.join() === "news"), G = by(r => r.drop.join() === "range"), B = by(r => r.drop.length === 2);
  const risk = (lab, sub, f) => `<tr><td>${lab}<small>${sub}</small></td>${[a, b].map(x => { const [v, t] = f(x); return `<td class="num"><span class="neg">−${money(Math.abs(v))}</span><small>${t}</small></td>`; }).join("")}</tr>`;
  const mName = k => new Date(k + "-15T12:00:00").toLocaleDateString("en-US", { month: "short", year: "numeric" });
  $("tkZx").innerHTML = `<div class="zx"><section class="card2"><h2>Where the extra ${signed(-zSum(out))} comes from</h2><p>#2z adds no new trades. It skips ${out.length} of #10's ${zall.length}, and the losers it skips cost more than the winners it gives up.</p>
      <table><tr><td>#10, every trade<small>${zall.length} trades</small></td><td class="num">${signed(zSum(zall))}</td></tr>
      <tr><td>Losses avoided (good)<small>${L.length} losing trades skipped</small></td><td class="num pos">+${money(-zSum(L))}</td></tr>
      <tr><td>Profits missed (bad)<small>${W.length} winning trades skipped${F.length ? `; ${F.length} more broke even` : ""}</small></td><td class="num neg">−${money(zSum(W))}</td></tr>
      <tr class="sum"><td>#2z<small>${kept.length} trades</small></td><td class="num">${signed(zSum(kept))}</td></tr></table>
      <p style="margin-top:10px">By filter: news ${signed(N[1])} (${N[0]} trades), tight range ${signed(G[1])} (${G[0]}), both ${signed(B[1])} (${B[0]}).</p>
      <p><b>By year: 2025 ${signed(yr("2025"))}, 2026 ${signed(yr("2026"))}.</b> These filters were picked after looking at this same history, so treat the extra as a lead to test on new days, not a proven gain.</p></section>
    <section class="card2"><h2>What "worst drop" means</h2><p>It isn't one option or one day. It's the most the running total fell from a high point to a later low, across many trades. #10's took ${Math.round((new Date(a.to) - new Date(a.from)) / 864e5)} days: it peaked ${zDate(a.from)} and bottomed ${zDate(a.to)}.</p>
      <table><tr><th></th><th>#10</th><th>#2z</th></tr>
      ${risk("Worst drop", "peak to low, over weeks", x => [x.dd, `${zDate(x.from, false)} → ${zDate(x.to)}`])}
      ${risk("Worst month", "one calendar month", x => [x.mon[1], mName(x.mon[0])])}
      ${risk("Worst day", "every trade that day", x => [x.day.pnl, zDate(x.day.date)])}
      ${risk("Worst trade", "one position, about $1,000", x => [x.tr.pnl, `${esc(x.tr.ticker)} ${x.tr.dir === "CALLS" ? "call" : "put"}, ${zDate(x.tr.date)}`])}</table></section></div>
    <section class="card2 zlist"><h2>Every trade #2z dropped</h2><p>Biggest first. Good = a loser it skipped. Bad = a winner it missed.</p>
      <div class="seg" id="zSeg">${[["all", `All ${out.length}`], ["good", `Good drops ${L.length}`], ["bad", `Bad drops ${W.length}`]].map(([v, l]) => `<button data-z="${v}" class="${zfilter === v ? "on" : ""}">${l}</button>`).join("")}</div>
      ${(zfilter === "good" ? L : zfilter === "bad" ? W : out).slice().sort((x, y) => Math.abs(y.pnl) - Math.abs(x.pnl)).map(r => `<div class="tk-trade zrow"><div><b>${esc(r.ticker)} ${r.dir === "CALLS" ? "▲ call" : "▼ put"}</b> <span class="plan">${esc(pn(r.plan))}</span> <span class="plan ${r.pnl < 0 ? "zgood" : r.pnl > 0 ? "zbad" : ""}">${r.pnl < 0 ? "good drop" : r.pnl > 0 ? "bad drop" : "broke even"}</span>
        <small>${zDate(r.date)} · ${esc(zWhy(r))} · $${r.entry.toFixed(2)} → $${r.exit.toFixed(2)} · ${esc(r.why)}</small>${r.news ? `<small>“${esc(r.news[0])}”</small>` : ""}</div>
        <span style="display:flex;gap:10px;align-items:center"><span class="num ${tone(r.pnl)}">${signed(r.pnl)}</span><button class="chartbtn" data-zi="${zall.indexOf(r)}" title="See the option's price that day" aria-label="Option price chart">📈</button></span></div>`).join("")}</section>`;
}
// The paper test: what each version would have made on the same new signals
function showZPaper(d) {
  const kept = rows.filter(r => !r.drop.length), conf = rs => rs.filter(r => r.conf).map(r => ({ ...r, pnl: r.conf.pnl }));
  const V = [["#10: every trade", "what the bot's rules take today", rows], ["News filter only", "skips news against the trade", rows.filter(r => !r.drop.includes("news"))],
    ["Range filter only", "skips a tight 8:30–8:45 range", rows.filter(r => !r.drop.includes("range"))], ["#2z: both filters", "the version being tested", kept],
    ["#2z + wait for +15%", "buys only if the option is up 15% by 9:15: lower risk, fewer trades", conf(kept)]];
  const n = d.days.length, days = byDay(kept);
  rows.forEach(r => { if (r.drop.length && !days.some(x => x.date === r.date)) days.push({ date: r.date, pnl: null, n: 0, note: " · all dropped" }); });
  $("tkStats").innerHTML = stats(kept, 0) + `<div class="tk-size">${n} paper day${n === 1 ? "" : "s"} so far · ${rows.length} signal${rows.length === 1 ? "" : "s"}, ${rows.length - kept.length} dropped${d.pending.length ? ` · ${d.pending.length} waiting for prices or news, retried next run` : ""}. About 60 signals are needed before this says much.</div>`;
  V2Calendar($("tkCal"), { days, hint: rows.length ? "Click a shaded day to see its trades and what was dropped." : "No signals yet. Trades appear here after the close on days the bot's rules find one.", dayHtml: k => dayList(k, 0) });
  $("tkZx").innerHTML = `<section class="card2 zx" style="display:block"><h2>Scoreboard: same signals, five ways</h2><p>Compare profit and worst drop together. Worst drop is the most the running total fell from a high to a later low.</p>
    <div class="tbl"><table><tr><th>Version</th><th class="r">Trades</th><th class="r">Won</th><th class="r">Net</th><th class="r">Worst drop</th></tr>${V.map(([a, b, rs]) => { const net = zSum(rs), w = rs.filter(r => r.pnl > 0).length, dd = rs.length ? zRisk(rs).dd : 0;
      return `<tr><td>${a}<small>${b}</small></td><td class="num">${rs.length}</td><td class="num">${rs.length ? Math.round(w / rs.length * 100) + "%" : "—"}</td><td class="num"><span class="${tone(net)}">${rs.length ? signed(net) : "—"}</span></td><td class="num">${dd ? "−" + money(dd) : "—"}</td></tr>`; }).join("")}</table></div></section>`;
}
function showZBoth() {
  const kept = zall.filter(r => !r.drop.length), net = rs => zSum(rs), col = (n, c, rs) => `<div class="cmp-col" style="--c:${c}"><small>${n}</small><b class="num ${tone(net(rs))}">${signed(net(rs))}</b><span>${rs.length} trades · ${Math.round(rs.filter(r => r.pnl > 0).length / rs.filter(r => r.pnl !== 0).length * 100)}% won</span></div>`;
  $("tkStats").innerHTML = `<div class="cmp-row" style="grid-template-columns:repeat(2,minmax(0,1fr))">${col("#10, every trade", "var(--warn)", zall)}${col("#2z, filtered", "var(--accent)", kept)}</div>`;
  const days = new Map(); zall.forEach(r => { const x = days.get(r.date) || { date: r.date, pnl: null, n: 0, a: 0, b: null }; x.n++; x.a += r.pnl; if (!r.drop.length) x.b = (x.b || 0) + r.pnl; days.set(r.date, x); });
  const list = [...days.values()], short = v => { const r = Math.round(Math.abs(v)); return (v < 0 ? "−" : "") + (r >= 1000 ? (r / 1000).toFixed(1) + "K" : r); };
  const amt = v => v == null ? "—" : `<span class="full ${tone(v)}">${signed(v)}</span><span class="short ${tone(v)}">${short(v)}</span>`;
  V2Calendar($("tkCal"), { days: list, hint: "Click a day to see its trades and which ones #2z dropped.", dayHtml: k => dayList(k, 0),
    monthVal: k => list.filter(x => x.date.startsWith(k)).reduce((s, x) => s + (x.b || 0) - x.a, 0),
    monthHtml: k => { const xs = list.filter(x => x.date.startsWith(k)), A = xs.reduce((s, x) => s + x.a, 0), B = xs.reduce((s, x) => s + (x.b || 0), 0); return `<span style="color:var(--warn)">#10</span> <span class="${tone(A)}">${signed(A)}</span> · <span style="color:var(--accent)">#2z</span> <span class="${tone(B)}">${signed(B)}</span> · difference ${signed(B - A)}`; },
    cellHtml: d => { const x = days.get(d.date); return `<span class="cmp3"><i style="color:var(--warn)">10</i> ${amt(x.a)}</span><span class="cmp3"><i style="color:var(--accent)">2z</i> ${amt(x.b)}</span>`; } });
}
$("tkZx").addEventListener("click", e => {
  const f = e.target.closest("button[data-z]"), c = e.target.closest("button[data-zi]");
  if (f) { zfilter = f.dataset.z; showZ(); }
  if (c) openChart(zall[+c.dataset.zi], 0);
});

// ---- #2w: month by month. Two charts (profit, then trade count vs today's rules) and the same numbers as a table.
function showW(d) {
  const M = new Map(), mk = k => M.get(k) || M.set(k, { k, n: 0, w: 0, l: 0, wa: 0, la: 0, net: 0, days: new Set() }).get(k);
  Object.keys(d.trading_days).forEach(mk);
  rows.forEach(r => { const x = mk(r.date.slice(0, 7)); x.n++; x.net += r.pnl; x.days.add(r.date); if (r.pnl > 0) { x.w++; x.wa += r.pnl; } else if (r.pnl < 0) { x.l++; x.la += r.pnl; } });
  const ms = [...M.values()].sort((a, b) => a.k.localeCompare(b.k)), T = k => d.today[k] || { n: 0, pnl: 0 };
  const lab = (k, y) => new Date(k + "-15T12:00:00").toLocaleDateString("en-US", { month: "short", ...(y ? { year: "numeric" } : {}) });
  const W = 760, L = 44, R = 8, n = ms.length, bw = (W - L - R) / n, xs = i => L + i * bw;
  const nice = v => { const s = [500, 1000, 2000, 2500, 5000]; return s.find(x => x >= v / 4) || 5000; };
  const short = v => (v < 0 ? "−" : "") + "$" + (Math.abs(v) >= 1000 ? Math.abs(v) / 1000 + "K" : Math.abs(v));
  const bar = (x, y0, y1, w, c) => { const t = Math.min(y0, y1), h = Math.max(Math.abs(y1 - y0), 1.5), r = Math.min(4, w / 2, h), up = y1 <= y0;
    return up ? `<path d="M${x},${t + h}V${t + r}q0,-${r} ${r},-${r}H${x + w - r}q${r},0 ${r},${r}V${t + h}Z" fill="${c}"/>` : `<path d="M${x},${t}V${t + h - r}q0,${r} ${r},${r}H${x + w - r}q${r},0 ${r},-${r}V${t}Z" fill="${c}"/>`; };
  const xlab = H => ms.map((m, i) => (m.k.endsWith("-01") || i === 0 || m.k.endsWith("-07")) ? `<text x="${xs(i) + bw / 2}" y="${H - 4}" text-anchor="middle">${lab(m.k)}${m.k.endsWith("-01") || i === 0 ? " " + m.k.slice(2, 4).replace(/^/, "’") : ""}</text>` : "").join("");
  // profit chart
  const hi = Math.max(...ms.map(m => m.net), 0), lo = Math.min(...ms.map(m => m.net), 0), st = nice(hi - lo), top = Math.ceil(hi / st) * st, bot = Math.floor(lo / st) * st;
  const H1 = 220, y1 = v => 10 + (top - v) / (top - bot) * (H1 - 34), ticks1 = []; for (let v = bot; v <= top; v += st) ticks1.push(v);
  const svg1 = `<svg viewBox="0 0 ${W} ${H1}" role="img" aria-label="Net profit each month">${ticks1.map(v => `<line class="${v ? "grid" : "zero"}" x1="${L}" x2="${W - R}" y1="${y1(v)}" y2="${y1(v)}"/><text x="${L - 6}" y="${y1(v) + 3.5}" text-anchor="end">${short(v)}</text>`).join("")}
    ${ms.map((m, i) => bar(xs(i) + 2, y1(0), y1(m.net), bw - 4, m.net >= 0 ? "var(--pos)" : "var(--neg)")).join("")}${xlab(H1)}
    ${ms.map((m, i) => `<rect class="hit" data-m="${i}" x="${xs(i)}" y="0" width="${bw}" height="${H1 - 18}"/>`).join("")}</svg>`;
  // trades chart: #2w vs today's rules, side by side in each month
  const cmax = Math.ceil(Math.max(...ms.map(m => Math.max(m.n, T(m.k).n))) / 10) * 10, H2 = 180, y2 = v => 10 + (cmax - v) / cmax * (H2 - 34), hw = (bw - 6) / 2, ticks2 = []; for (let v = 0; v <= cmax; v += 10) ticks2.push(v);
  const svg2 = `<svg viewBox="0 0 ${W} ${H2}" role="img" aria-label="Trades each month, #2w and today's rules">${ticks2.map(v => `<line class="${v ? "grid" : "zero"}" x1="${L}" x2="${W - R}" y1="${y2(v)}" y2="${y2(v)}"/><text x="${L - 6}" y="${y2(v) + 3.5}" text-anchor="end">${v}</text>`).join("")}
    ${ms.map((m, i) => bar(xs(i) + 2, y2(0), y2(m.n), hw, "var(--accent)") + bar(xs(i) + 4 + hw, y2(0), y2(T(m.k).n), hw, "var(--warn)")).join("")}${xlab(H2)}
    ${ms.map((m, i) => `<rect class="hit" data-m="${i}" x="${xs(i)}" y="0" width="${bw}" height="${H2 - 18}"/>`).join("")}</svg>`;
  const sum = f => ms.reduce((a, m) => a + f(m), 0), tot = { n: sum(m => m.n), w: sum(m => m.w), l: sum(m => m.l), wa: sum(m => m.wa), la: sum(m => m.la), net: sum(m => m.net), days: sum(m => m.days.size) };
  const pos = ms.filter(m => m.net > 0).length, tn = sum(m => T(m.k).n), tnet = sum(m => T(m.k).pnl), td = Object.values(d.trading_days).reduce((a, b) => a + b, 0);
  const row = (name, m, t, cls = "") => `<tr class="${cls}"><td>${name}</td><td class="r">${m.n}</td><td class="r">${m.days.size ?? m.days} of ${m.td}</td><td class="r">${m.w} / ${m.l}</td><td class="r pos">${m.wa ? "+" + money(m.wa) : "—"}</td><td class="r neg">${m.la ? "−" + money(-m.la) : "—"}</td><td class="r"><b class="${tone(m.net)}">${m.n ? signed(m.net) : "—"}</b></td><td class="r muted">${t.n}</td><td class="r"><span class="${tone(t.pnl)}">${t.n ? signed(t.pnl) : "—"}</span></td></tr>`;
  let yr = "";
  const body = ms.map(m => { const y = m.k.slice(0, 4), h = y !== yr ? `<tr><td class="yr" colspan="9">${y}</td></tr>` : ""; yr = y; return h + row(lab(m.k), { ...m, td: d.trading_days[m.k] }, T(m.k)); }).join("");
  $("tkW").innerHTML = `<section class="card2 wm"><h2>Month by month</h2>
    <p>${tot.n} trades in ${ms.length} months: about ${Math.round(tot.n / ms.length)} a month, on ${tot.days} of ${td} trading days. ${pos} of ${ms.length} months made money; the worst was ${lab(ms.reduce((a, m) => m.net < a.net ? m : a).k, 1)} (${signed(Math.min(...ms.map(m => m.net)))}). December 2026 runs through Dec 18.</p>
    <h3>Net profit each month</h3><div class="chart" data-c="1">${svg1}<div class="tip"></div></div>
    <h3>Trades each month</h3><div class="key"><span><i style="background:var(--accent)"></i>#2w (wider)</span><span><i style="background:var(--warn)"></i>Today's rules (#2v + #5)</span></div><div class="chart" data-c="2">${svg2}<div class="tip"></div></div>
    <h3>The numbers</h3><p>Won / lost counts the trades that made or lost money; the dollar columns add up each side. Today's rules are booked the same way, for comparison.</p>
    <div class="tbl"><table><tr><th>Month</th><th class="r">Trades</th><th class="r">Days traded</th><th class="r">Won / lost</th><th class="r">$ won</th><th class="r">$ lost</th><th class="r">Net</th><th class="r">Today's rules: trades</th><th class="r">Net</th></tr>
    ${body}${row("Total", { ...tot, td }, { n: tn, pnl: tnet }, "sum")}</table></div></section>`;
  $("tkW").querySelectorAll(".chart").forEach(c => { const tip = c.querySelector(".tip"), svg = c.querySelector("svg");
    c.addEventListener("mousemove", e => { const h = e.target.closest(".hit"); if (!h) return tip.style.display = "none"; const m = ms[+h.dataset.m], t = T(m.k), b = c.getBoundingClientRect();
      tip.innerHTML = `<b>${lab(m.k, 1)}</b>` + (c.dataset.c === "1" ? `<span>Trades <b class="num">${m.n} (${m.w} won, ${m.l} lost)</b></span><span>Won <b class="num pos">+${money(m.wa)}</b></span><span>Lost <b class="num neg">−${money(-m.la)}</b></span><span>Net <b class="num ${tone(m.net)}">${signed(m.net)}</b></span>`
        : `<span>#2w <b class="num">${m.n} trades, ${m.days.size} days</b></span><span>Today's rules <b class="num">${t.n} trades</b></span><span>Trading days <b class="num">${d.trading_days[m.k]}</b></span>`);
      tip.style.display = "block"; const x = e.clientX - b.left, w = tip.offsetWidth; tip.style.left = Math.min(Math.max(x - w / 2, 0), b.width - w) + "px"; tip.style.top = (e.clientY - b.top + 14) + "px"; });
    c.addEventListener("mouseleave", () => tip.style.display = "none"); });
}

// ---- Compare: backtest vs paper vs live, same days, same signals
function showCompare() {
  const T = led.totals, m = led.matched, S = led.settings;
  const col = (L, x) => `<div class="cmp-col" style="--c:${LAYER[L].c}"><small>${LAYER[L].label}${L === "live" ? " (real)" : ` at $${(S[L + "_dollars"] || 1000).toLocaleString()}`}</small>
    <b class="num ${tone(x.pnl)}">${signed(x.pnl, L === "live" ? 2 : 0)}</b><span>${x.n} trades · ${x.win != null ? Math.round(x.win * 100) + "% won" : "—"} · avg ${pct(x.avg_ret)}</span></div>`;
  $("tkStats").innerHTML = `<div class="cmp-row">${col("backtest", T.backtest)}${col("paper", T.paper)}${col("live", T.live)}</div>` +
    `<div class="tk-size">Since ${new Date(led.from + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })} · the bot's trades only (up to 5 a day) · compare returns (%), not dollars, when the amounts differ.` +
    (m ? ` On the ${m.n} signal${m.n === 1 ? "" : "s"} live traded under today's rules: live averaged ${pct(m.live_avg_ret)} vs paper ${pct(m.paper_avg_ret)}.` : " Live hasn't traded under today's rules yet (paused until the account is funded).") + `</div>`;
  const days = new Map();
  sigs.forEach(s => { const x = days.get(s.date) || { date: s.date, n: 0, b: null, p: null, l: null };
    const add = (k, L) => { if (s[L] && (L === "live" || s[L].bot)) x[k] = (x[k] || 0) + s[L].pnl; };
    add("b", "backtest"); add("p", "paper"); add("l", "live"); x.n++; days.set(s.date, x); });
  const list = [...days.values()].map(x => ({ ...x, pnl: null }));          // three versions are compared, never added together
  const month = k => { const xs = list.filter(x => x.date.startsWith(k)), sum = f => xs.reduce((a, x) => a + (x[f] || 0), 0), has = f => xs.some(x => x[f] != null);
    return [["b", "Backtest", "var(--warn)", 0], ["p", "Paper", "var(--accent)", 0], ["l", "Live", "var(--pos)", 2]].map(([f, n, c, d]) => `<span style="color:${c}">${n}</span> ${has(f) ? `<span class="${tone(sum(f))}">${signed(sum(f), d)}</span>` : "—"}`).join(" · "); };
  const short = v => { const r = Math.round(Math.abs(v)); return (v < 0 ? "−" : "") + (r >= 1000 ? (r / 1000).toFixed(1) + "K" : r); };   // phones
  const amt = (v, d) => v == null ? "—" : `<span class="full">${signed(v, d)}</span><span class="short">${short(v)}</span>`;
  const cell = x => `<span class="cmp3"><i style="color:var(--warn)">B</i> ${amt(x.b, 0)}</span><span class="cmp3"><i style="color:var(--accent)">P</i> ${amt(x.p, 0)}</span><span class="cmp3"><i style="color:var(--pos)">L</i> ${amt(x.l, 2)}</span>`;
  V2Calendar($("tkCal"), { days: list, monthHtml: month, cellHtml: d => cell(days.get(d.date)), hint: "Click a day to see each signal in all three versions and why they differ.", dayHtml: k => compareDay(k) });
}

function compareDay(k) {
  const ss = sigs.filter(s => s.date === k); if (!ss.length) return "";
  const side = (s, L) => { const x = s[L];
    if (!x) return `<div class="cmp-cell none"><small>${LAYER[L].label}</small><span class="muted">no trade</span></div>`;
    const dim = L !== "live" && !x.bot;
    return `<div class="cmp-cell${dim ? " dim" : ""}" style="--c:${LAYER[L].c}"><small>${LAYER[L].label}${x.v && L === "live" ? ` · rules v${x.v}` : ""}${dim ? " · over the daily limit" : ""}</small>
      <b class="num ${tone(x.pnl)}">${signed(x.pnl, L === "live" ? 2 : 0)} <span class="muted">${pct(x.ret)}</span></b>
      <span>${esc(x.label || x.symbol)}${x.qty > 1 ? ` ×${x.qty}` : ""}</span><span>in $${x.entry.toFixed(2)} ${esc(x.entry_time || "")} · out $${x.exit.toFixed(2)} ${esc(x.exit_time || "")}</span><span class="muted">${esc(x.why || "")}</span>
      <button class="chartbtn" data-sig="${sigs.indexOf(s)}" data-layer="${L}" title="Option price that day, with all three versions' trades marked" aria-label="Option price chart">📈</button></div>`; };
  return `<div class="tr"><b>${new Date(k + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" })}</b><span class="muted">${ss.length} signal${ss.length === 1 ? "" : "s"}</span></div>` +
    ss.map(s => `<div class="cmp-sig"><div><b>${esc(s.ticker)} ${s.dir === "CALLS" ? "▲ call" : "▼ put"}</b> <span class="plan">${esc(pn(s.plan))}</span> <span class="plan">rules that day: v${s.rules ?? "—"}</span></div>
      <div class="cmp-grid">${side(s, "backtest")}${side(s, "paper")}${side(s, "live")}</div>
      ${s.reasons.length ? `<ul class="cmp-why">${s.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : `<div class="muted" style="font-size:12px">All three match.</div>`}</div>`).join("");
}

$("tkCal").addEventListener("click", e => {
  const b = e.target.closest("button.chartbtn"); if (!b) return;
  e.stopPropagation();
  if (b.dataset.sig != null) {                      // compare: chart this version's contract, mark every version that bought the same one
    const s = sigs[+b.dataset.sig], L = b.dataset.layer, x = s[L];
    const extra = Object.keys(LAYER).filter(o => o !== L && s[o] && s[o].symbol === x.symbol).map(o => ({ label: LAYER[o].label, c: LAYER[o].c, entry: s[o].entry, entryTime: s[o].entry_time, exit: s[o].exit, exitTime: s[o].exit_time }));
    return V2ShowChart({ title: `${s.ticker} ${s.dir === "CALLS" ? "call" : "put"} · ${s.date} · ${LAYER[L].label}${extra.length ? " (with " + extra.map(e => e.label.toLowerCase()).join(" and ") + ", same contract)" : ""}`,
      date: s.date, symbol: x.symbol, entry: x.entry, exit: x.exit, entryTime: x.entry_time, exitTime: x.exit_time, sellDate: x.sell_date, stop: 0.30, mark: LAYER[L], extra,
      facts: `<span>${esc(x.symbol)}</span><span><b>${x.qty} contract${x.qty === 1 ? "" : "s"}</b></span><span>${LAYER[L].label} bought <b>${esc(x.entry_time)} · $${x.entry.toFixed(2)}</b></span><span>Out <b>${esc(x.exit_time)} · $${x.exit.toFixed(2)}</b> (${esc(x.why)})</span><span class="${tone(x.pnl)}"><b>${signed(x.pnl, L === "live" ? 2 : 0)}</b></span>` +
        Object.keys(LAYER).filter(o => o !== L && s[o] && s[o].symbol !== x.symbol).map(o => `<span class="muted">${LAYER[o].label} used ${esc(s[o].symbol)} instead</span>`).join("") });
  }
  openChart(rows[+b.dataset.i], current.layered && layer === "live" ? 2 : 0);
}, true);
function openChart(r, dp) {
  V2ShowChart({ title: `${r.ticker} ${r.dir === "CALLS" ? "call" : "put"} · ${r.date} · ${current.layered ? "the bot (" + LAYER[layer].label.toLowerCase() + ")" : current.name}`, date: r.date, symbol: r.symbol, entry: r.entry, exit: r.exit,
    entryTime: r.entryTime, exitTime: r.exitTime, sellDate: r.sellDate, stop: r.stop, target: r.target,
    facts: `<span>${esc(r.symbol)}</span>${r.qty ? `<span><b>${r.qty} contract${r.qty === 1 ? "" : "s"}</b>${r.qty > 1 ? ` · $${Math.round(r.qty * r.entry * 100).toLocaleString()}` : ""}</span>` : ""}<span>Bought <b>${esc(r.entryTime || "—")} · $${r.entry.toFixed(2)}</b></span>${r.exit != null ? `<span>Out <b>${esc(r.exitTime || "—")} · $${r.exit.toFixed(2)}</b>${r.why ? ` (${esc(r.why)})` : ""}</span>` : ""}<span class="${tone(r.pnl)}"><b>${signed(r.pnl, dp)}</b></span>${r.drop && r.drop.length ? `<span class="muted">#2z dropped it: ${esc(zWhy(r))}</span>` : ""}` });
}

init();
})();

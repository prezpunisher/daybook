// ---- Calendar tab: every trade idea being tracked, one at a time, each in its own calendar.
// A tracker = { id, group, name, about, load() -> rows }. A row = { date, ticker, dir, plan, entry, entryTime, exit, exitTime,
// why, pnl, symbol, stop, target, sellDate }. Clicking a trade opens the option-price chart (V2ShowChart, the v1 popup).
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ADV = "https://prezpunisher.github.io/trade-advisor/";
const get = (url) => fetch(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(url.split("/").pop() + " " + r.status); return r.json(); });
const memo = {}, once = (k, f) => memo[k] = memo[k] || f();
const tracking = () => once("tracking", () => get(ADV + "tracking.json"));
const cheap = () => once("cheap", () => get(ADV + "cheap.json"));
const status = () => once("status", () => get("../status.json"));
const research = () => once("research", () => get("../research.json"));
const portfolio = () => once("portfolio", () => get("../portfolio.json"));
const noTrade = () => once("nt", () => get("../no_trade.json").then(d => new Set(d.tickers || [])).catch(() => new Set()));
const money = (v, d = 0) => (v < 0 ? "−$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v, d = 0) => (v > 0 ? "+" : "") + money(v, d);
const tone = v => v > 0 ? "pos" : v < 0 ? "neg" : "muted";
const occ = t => `${t.ticker}${t.expiry.slice(2, 4)}${t.expiry.slice(5, 7)}${t.expiry.slice(8, 10)}${t.type === "CALL" ? "C" : "P"}${String(Math.round(+t.strike * 1000)).padStart(8, "0")}`;
const PN = { "2v": "#2v", "5": "#5", A3: "All 3", L: "L" };
const pn = p => PN[p] || "#" + p;
const exitText = e => [e.target ? `take +${Math.round(e.target * 100)}%` : null, e.stop ? `stop −${Math.round(e.stop * 100)}%` : "no stop", e.cut ? `out by ${e.cut.replace(/^14:/, "2:").replace(/^12:/, "12:")} pm` : null].filter(Boolean).join(", ");
const cheapRow = (r, stop) => ({ date: r.date, ticker: r.ticker, dir: r.dir, plan: r.plan, entry: r.entry, entryTime: r.entry_time, exit: r.exit, exitTime: r.exit_time, why: r.why, pnl: r.pnl, symbol: r.symbol, stop, ret: r.ret });
const advRow = (r, plan) => ({ date: r.date, ticker: r.ticker, dir: r.dir, plan: r.plan, entry: r.entry, entryTime: r.entry_time, exit: r.exit, exitTime: r.exit_time, why: r.why, pnl: r.ret * 1000, ret: r.ret, symbol: r.symbol,
  stop: plan && plan.exit ? plan.exit.stop : null, target: plan && plan.exit ? plan.exit.target : null });

const TRACKERS = [
  { id: "real", group: "Real money", name: "The bot: real trades", kind: "real", dp: 2,
    about: "Trades the bot actually placed in the Robinhood account (live rules: #2v and #5, All 3 off). Results after the stop or the close; nothing else mixed in.",
    load: () => get("../live_trades.json").then(d => (d.trades || []).filter(t => t.pnl !== "").map(t => ({ date: t.date, ticker: t.ticker, dir: t.type === "CALL" ? "CALLS" : "PUTS", plan: t.plan,
      entry: +t.buy_price, entryTime: t.buy_time, exit: +t.sell_price, exitTime: t.sell_time, sellDate: t.sell_date, why: t.exit, pnl: +t.pnl, symbol: occ(t), stop: 0.30, label: `${t.strike} ${t.type.toLowerCase()} exp ${t.expiry}` }))) },
  { id: "paper", group: "Paper (real prices, not real money)", name: "The bot's rules on paper", kind: "paper",
    about: "What the bot would have done with the money: its live rules booked on real option prices each day since Nov 23, up to 5 a day. Days before Dec 7 were booked under the old $0.25 rules.",
    load: () => cheap().then(d => ((d.live || {}).rows || []).filter(r => r.bot).map(r => cheapRow(r, 0.30))) },
  { id: "watch", group: "Paper (real prices, not real money)", name: "Daybook watchlist picks", kind: "paper",
    about: "The 8:45 watchlist (up to 8 names lined up with their trend), each scored at 3:15 CT on its suggested contract: +3% target, −20% stop, else the close. Stocks you won't trade left out.",
    load: () => Promise.all([status(), noTrade()]).then(([s, nt]) => { const seen = new Set(), out = [];
      for (const run of s.runs) { if (!((run.kind === "review" || run.kind === "reminder") && run.scorecard && run.scorecard.length)) continue;
        const d = run.time.slice(0, 10); if (seen.has(d)) continue; seen.add(d);
        run.scorecard.filter(x => !nt.has(x.ticker)).forEach(x => out.push({ date: d, ticker: x.ticker, dir: x.direction, plan: "watch", entry: x.entry, entryTime: x.entry_time,
          exit: x.entry != null && x.result != null ? Math.round(x.entry * (1 + x.result) * 100) / 100 : null, exitTime: x.result === 0.03 ? x.hit3 : null, why: x.result === 0.03 ? "Hit +3%" : x.result <= -0.2 ? "Stop −20%" : "At the close",
          pnl: x.pnl || 0, ret: x.result, symbol: x.symbol, stop: 0.20, target: 0.03, label: x.label })); }
      return out; }) },
  { id: "small2", group: "Paper (real prices, not real money)", name: "Trade Advisor: small account, 2 a day", kind: "paper",
    about: "The Trade Advisor's small-account idea: two trades a day (the 8:45 pick and a later one), $1,000 each, tracked on real prices.",
    load: () => tracking().then(t => (t.small.picks || []).filter(r => "ret" in r).map(r => advRow(r, (t.plans || []).find(p => p.id === r.plan)))) },
  { id: "shadow", group: "Paper (real prices, not real money)", name: "Research: 15m EMA50 + MACD + CCI signals", kind: "paper",
    about: "Every 15-minute signal where the EMA50, MACD and CCI all agree (8:45 to 2:15), bought at the next candle and scored with +3% target / −20% stop. This is the 'All 3' idea's engine. Stocks you won't trade left out.",
    load: () => Promise.all([research(), noTrade()]).then(([r, nt]) => (r.shadow || []).filter(x => x.entry != null && x.result != null && !nt.has(x.ticker)).map(x => ({ date: x.date, ticker: x.ticker, dir: x.direction, plan: "15m",
      entry: x.entry, entryTime: x.entry_time, exit: Math.round(x.entry * (1 + x.result) * 100) / 100, exitTime: x.result === 0.03 ? x.hit3 : null, why: x.result === 0.03 ? "Hit +3%" : x.result <= -0.2 ? "Stop −20%" : "At the close",
      pnl: x.pnl || 0, ret: x.result, symbol: x.symbol, stop: 0.20, target: 0.03, label: x.label }))) },
  ...["A", "B", "C", "D"].map(a => ({ id: "pf" + a, group: "Paper (real prices, not real money)", name: `Portfolio ${a} ($1,000 account)`, kind: "paper",
    about: null, load: () => portfolio().then(p => { const acct = (p.accounts || []).find(x => x.id === a) || {}, run = ((p.modes.forward || {}).accounts || {})[a]?.["3|20|proxy"] || { trades: [] };
      TRACKERS.find(t => t.id === "pf" + a).about = `${acct.rule || ""} One $1,000 cash account with fees, +3% target / −20% stop, out by 2:50 pm. Forward paper trades since ${run.start || "Nov 10"}.`;
      return (run.trades || []).filter(t => t.st === "filled").map(t => { const [, d, sym] = t.id.split(":"), m = sym.match(/^([A-Z]+)\d{6}([CP])/);
        return { date: d, ticker: m ? m[1] : sym, dir: m && m[2] === "C" ? "CALLS" : "PUTS", plan: a, entry: t.bp, entryTime: t.bt, exit: t.xp, exitTime: t.xt, why: t.xr, pnl: t.net, ret: t.xp / t.bp - 1, symbol: sym, stop: 0.20, target: 0.03, qty: t.q }; }); }) })),
  { id: "bt10", group: "Backtest (past prices, hypothetical)", name: "Backtest #10: the live rules over 2 years", kind: "test",
    about: "The bot's live rules replayed on two years of past option prices: #2v and #5, up to 5 a day, up to $10 a contract, −30% stop, out by 2:50 pm. Hypothetical: nothing was traded or booked live.",
    load: () => cheap().then(d => (d.test.rows || []).filter(r => r.bot).map(r => cheapRow(r, 0.30))) },
];
// the Trade Advisor's tracked plans, one tracker each, described from their own definitions
const advPlans = tracking().then(t => (t.plans || []).map(p => ({ id: "adv" + p.id, group: "Trade Advisor plans (paper, $1,000 a trade)", name: `${pn(p.id)} · ${p.setup}`, kind: "paper",
  about: `${p.setup}${Object.keys(p.filters).length ? ": " + Object.values(p.filters).map(v => Array.isArray(v) ? "VIX " + v.map(x => x.replace(/^VIX /, "")).join(" or ") : v).join(" · ") : ", every gap (no filter)"}. ` +
    `Exit: ${exitText(p.exit)}. Tracked on real option prices since Nov 4, $1,000 a trade; stocks you won't trade left out.${["2v", "5"].includes(p.id) ? " The bot trades this plan." : ""}`,
  load: () => Promise.all([tracking()]).then(([t]) => { const skip = new Set(t.no_trade || []); return t.rows.filter(r => r.plan === p.id && "ret" in r && !skip.has(r.ticker)).map(r => advRow(r, p)); }) })))
  .catch(() => []);

let current = null, rows = [];
const KIND = { real: ["real", "Real money"], paper: ["paper", "Paper"], test: ["test", "Backtest"] };

async function init() {
  const all = [...TRACKERS.slice(0, 2), ...(await advPlans), ...TRACKERS.slice(2)];
  const groups = [...new Set(all.map(t => t.group))];
  $("tkPick").innerHTML = groups.map(g => `<optgroup label="${esc(g)}">${all.filter(t => t.group === g).map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</optgroup>`).join("");
  let start = "real"; try { start = localStorage.getItem("v2-tracker") || "real"; } catch (e) {}
  if (!all.some(t => t.id === start)) start = "real";
  $("tkPick").value = start;
  $("tkPick").onchange = () => { try { localStorage.setItem("v2-tracker", $("tkPick").value); } catch (e) {} show(all.find(t => t.id === $("tkPick").value)); };
  show(all.find(t => t.id === start));
}

async function show(t) {
  current = t; $("tkCal")._cal = {};
  $("tkKind").className = "kind " + KIND[t.kind][0]; $("tkKind").textContent = KIND[t.kind][1];
  $("tkName").textContent = t.name; $("tkAbout").textContent = t.about || "Loading…";
  $("tkStats").innerHTML = ""; $("tkCal").innerHTML = `<div class="empty">Loading…</div>`;
  try { rows = (await t.load()).filter(r => r.date).sort((a, b) => (a.entryTime || "").localeCompare(b.entryTime || "")); }
  catch (e) { $("tkCal").innerHTML = `<div class="empty">Couldn't load this tracker: ${esc(e.message)}</div>`; return; }
  if (current !== t) return;
  $("tkAbout").textContent = t.about || "";
  const dp = t.dp || 0, n = rows.length, net = rows.reduce((a, r) => a + r.pnl, 0), w = rows.filter(r => r.pnl > 0).length, l = rows.filter(r => r.pnl < 0).length;
  const days = new Map(); rows.forEach(r => { const x = days.get(r.date) || { date: r.date, pnl: 0, n: 0 }; x.pnl += r.pnl; x.n++; days.set(r.date, x); });
  const ds = [...days.keys()].sort();
  $("tkStats").innerHTML = [["Trades", n], ["Net", `<span class="${tone(net)}">${signed(net, dp)}</span>`], ["Won", w + l ? Math.round(w / (w + l) * 100) + "%" : "—"],
    ["Per trade", n ? `<span class="${tone(net)}">${signed(net / n, 2)}</span>` : "—"], ["Days", ds.length], ["Since", ds.length ? new Date(ds[0] + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"]]
    .map(([k, v]) => `<div><small>${k}</small><b class="num">${v}</b></div>`).join("");
  V2Calendar($("tkCal"), { title: "", dp, days: [...days.values()], hint: "Click a shaded day to see its trades, then 📈 to see the option's price that day.",
    dayHtml: k => dayList(k, dp) });
}

function dayList(k, dp) {
  const rs = rows.filter(r => r.date === k); if (!rs.length) return "";
  const t = rs.reduce((a, r) => a + r.pnl, 0);
  return `<div class="tr"><b>${new Date(k + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" })}</b><b class="num ${tone(t)}">${signed(t, dp)}</b></div>` +
    rs.map(r => `<div class="tr tk-trade"><div><b>${esc(r.ticker)} ${r.dir === "CALLS" ? "▲ call" : "▼ put"}</b> <span class="plan">${esc(r.plan === "watch" ? "Watchlist" : r.plan === "15m" ? "15m signal" : current.id.startsWith("pf") ? "Portfolio " + r.plan : pn(r.plan))}</span>
      <small>${esc(r.label || r.symbol || "")} · bought ${r.entry != null ? "$" + r.entry.toFixed(2) : "—"}${r.entryTime ? " at " + esc(r.entryTime) : ""} · ${r.exit != null ? "out $" + r.exit.toFixed(2) + (r.exitTime ? " at " + esc(r.exitTime) : "") : "not closed"}${r.why ? " · " + esc(r.why) : ""}</small></div>
      <span style="display:flex;gap:10px;align-items:center"><span class="num ${tone(r.pnl)}" style="text-align:right">${signed(r.pnl, dp)}${r.ret != null ? `<small>${r.ret >= 0 ? "+" : ""}${Math.round(r.ret * 100)}%</small>` : ""}</span>
      ${r.symbol && r.entry != null ? `<button class="chartbtn" data-i="${rows.indexOf(r)}" title="See the option's price through that day" aria-label="Option price chart">📈</button>` : ""}</span></div>`).join("");
}

$("tkCal").addEventListener("click", e => {
  const b = e.target.closest("button.chartbtn"); if (!b) return;
  e.stopPropagation();
  const r = rows[+b.dataset.i], dp = current.dp || 0;
  V2ShowChart({ title: `${r.ticker} ${r.dir === "CALLS" ? "call" : "put"} · ${r.date} · ${current.name}`, date: r.date, symbol: r.symbol, entry: r.entry, exit: r.exit,
    entryTime: r.entryTime, exitTime: r.exitTime, sellDate: r.sellDate, stop: r.stop, target: r.target,
    facts: `<span>${esc(r.symbol)}</span><span>Bought <b>${esc(r.entryTime || "—")} · $${r.entry.toFixed(2)}</b></span>${r.exit != null ? `<span>Out <b>${esc(r.exitTime || "—")} · $${r.exit.toFixed(2)}</b>${r.why ? ` (${esc(r.why)})` : ""}</span>` : ""}<span class="${tone(r.pnl)}"><b>${signed(r.pnl, dp)}</b></span>` });
}, true);

init();
})();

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
const PN = { "2v": "#2v", "5": "#5", A3: "All 3", L: "L" };
const pn = p => PN[p] || "#" + p;
const LAYER = { backtest: { label: "Backtest", kind: "test", c: "var(--warn)" }, paper: { label: "Paper", kind: "paper", c: "var(--accent)" }, live: { label: "Live", kind: "real", c: "var(--pos)" } };
const exitText = e => [e.target ? `take +${Math.round(e.target * 100)}%` : null, e.stop ? `stop −${Math.round(e.stop * 100)}%` : "no stop", e.cut ? `out by ${e.cut.replace(/^14:/, "2:")} pm` : null].filter(Boolean).join(", ");
const cheapRow = (r, stop) => ({ date: r.date, ticker: r.ticker, dir: r.dir, plan: r.plan, entry: r.entry, entryTime: r.entry_time, exit: r.exit, exitTime: r.exit_time, why: r.why, pnl: r.pnl, symbol: r.symbol, stop, ret: r.ret, qty: r.qty });
const advRow = (r, plan) => ({ date: r.date, ticker: r.ticker, dir: r.dir, plan: r.plan, entry: r.entry, entryTime: r.entry_time, exit: r.exit, exitTime: r.exit_time, why: r.why, pnl: r.ret * 1000, ret: r.ret, symbol: r.symbol,
  stop: plan && plan.exit ? plan.exit.stop : null, target: plan && plan.exit ? plan.exit.target : null });
const fromLedger = (s, L) => { const x = s[L]; return { date: s.date, ticker: s.ticker, dir: s.dir, plan: s.plan, entry: x.entry, entryTime: x.entry_time, exit: x.exit, exitTime: x.exit_time,
  sellDate: x.sell_date, why: x.why, pnl: x.pnl, ret: x.ret, symbol: x.symbol, qty: x.qty, stop: 0.30, label: x.label, v: x.v, sig: s }; };

const KEEP_ADV = ["2v", "5", "4", "2s"];         // the plans the bot trades, plus the two strongest candidates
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
const advPlans = tracking().then(t => (t.plans || []).filter(p => KEEP_ADV.includes(p.id)).map(p => ({ id: "adv" + p.id, group: "Trade Advisor plans ($1,000 a trade, paper)", name: `${pn(p.id)} · ${p.setup}`, kind: "paper",
  about: () => `${p.setup}${Object.keys(p.filters).length ? ": " + Object.values(p.filters).map(v => Array.isArray(v) ? "VIX " + v.map(x => x.replace(/^VIX /, "")).join(" or ") : v).join(" · ") : ", every gap (no filter)"}. ` +
    `Exit: ${exitText(p.exit)}. Tracked on real option prices since Nov 4; stocks you won't trade left out.${["2v", "5"].includes(p.id) ? " The bot trades this plan." : " A candidate: strong on paper, not traded."}`,
  load: () => tracking().then(t => { const skip = new Set(t.no_trade || []); return t.rows.filter(r => r.plan === p.id && "ret" in r && !skip.has(r.ticker)).map(r => advRow(r, p)); }) })))
  .catch(() => []);

let all = [], current = null, layer = "compare", rows = [], sigs = [], led = null;
try { layer = localStorage.getItem("v2-layer") || "compare"; } catch (e) {}

async function init() {
  all = [...TRACKERS, ...(await advPlans)];
  const groups = [...new Set(all.map(t => t.group))];
  $("tkPick").innerHTML = groups.map(g => `<optgroup label="${esc(g)}">${all.filter(t => t.group === g).map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</optgroup>`).join("");
  let start = "bot"; try { start = localStorage.getItem("v2-tracker") || "bot"; } catch (e) {}
  if (!all.some(t => t.id === start)) start = "bot";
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
  $("tkLayer").hidden = !t.layered;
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
  if (t.layered) rows = sigs.filter(s => s[layer] && (layer === "live" || s[layer].bot)).map(s => fromLedger(s, layer));
  const dp = t.layered && layer === "live" ? 2 : 0;
  $("tkStats").innerHTML = stats(rows, dp) + (t.layered ? `<div class="tk-size">${layer === "live" ? "Live: what was really bought" : `Sized at $${(led.settings[layer + "_dollars"] || 1000).toLocaleString()} a trade (whole contracts)`}</div>` : "");
  V2Calendar($("tkCal"), { dp, days: byDay(rows), hint: "Click a shaded day to see its trades, then 📈 to see the option's price that day.", dayHtml: k => dayList(k, dp) });
}

function dayList(k, dp) {
  const rs = rows.filter(r => r.date === k); if (!rs.length) return "";
  const t = rs.reduce((a, r) => a + r.pnl, 0);
  return `<div class="tr"><b>${new Date(k + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" })}</b><b class="num ${tone(t)}">${signed(t, dp)}</b></div>` +
    rs.map(r => `<div class="tr tk-trade"><div><b>${esc(r.ticker)} ${r.dir === "CALLS" ? "▲ call" : "▼ put"}</b> <span class="plan">${esc(r.plan === "watch" ? "Watchlist" : pn(r.plan))}</span>${r.v ? ` <span class="plan">rules v${r.v}</span>` : ""}
      <small>${esc(r.label || r.symbol || "")}${r.qty ? ` · ${r.qty} contract${r.qty === 1 ? "" : "s"}` : ""} · bought ${r.entry != null ? "$" + r.entry.toFixed(2) : "—"}${r.entryTime ? " at " + esc(r.entryTime) : ""} · ${r.exit != null ? "out $" + r.exit.toFixed(2) + (r.exitTime ? " at " + esc(r.exitTime) : "") : "not closed"}${r.why ? " · " + esc(r.why) : ""}</small></div>
      <span style="display:flex;gap:10px;align-items:center"><span class="num ${tone(r.pnl)}" style="text-align:right">${signed(r.pnl, dp)}${r.ret != null ? `<small>${pct(r.ret)}</small>` : ""}</span>
      ${r.symbol && r.entry != null ? `<button class="chartbtn" data-i="${rows.indexOf(r)}" title="See the option's price through that day" aria-label="Option price chart">📈</button>` : ""}</span></div>`).join("");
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
  const r = rows[+b.dataset.i], dp = current.layered && layer === "live" ? 2 : 0;
  V2ShowChart({ title: `${r.ticker} ${r.dir === "CALLS" ? "call" : "put"} · ${r.date} · ${current.layered ? "the bot (" + LAYER[layer].label.toLowerCase() + ")" : current.name}`, date: r.date, symbol: r.symbol, entry: r.entry, exit: r.exit,
    entryTime: r.entryTime, exitTime: r.exitTime, sellDate: r.sellDate, stop: r.stop, target: r.target,
    facts: `<span>${esc(r.symbol)}</span>${r.qty ? `<span><b>${r.qty} contract${r.qty === 1 ? "" : "s"}</b>${r.qty > 1 ? ` · $${Math.round(r.qty * r.entry * 100).toLocaleString()}` : ""}</span>` : ""}<span>Bought <b>${esc(r.entryTime || "—")} · $${r.entry.toFixed(2)}</b></span>${r.exit != null ? `<span>Out <b>${esc(r.exitTime || "—")} · $${r.exit.toFixed(2)}</b>${r.why ? ` (${esc(r.why)})` : ""}</span>` : ""}<span class="${tone(r.pnl)}"><b>${signed(r.pnl, dp)}</b></span>` });
}, true);

init();
})();

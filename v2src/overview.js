// ---- Overview: one set of metrics over any of the five trade sources, read live from the same files the old pages use.
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ADV = "https://prezpunisher.github.io/trade-advisor/";
const money = (v, d = 0) => (v < 0 ? "−$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v, d = 0) => (v > 0 ? "+" : "") + money(v, d);
const tone = v => v > 0 ? "pos" : v < 0 ? "neg" : "muted";
const day = s => new Date(s + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const shortDay = s => new Date(s + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const PLAN = { A3: "All 3", L: "Later", picks: "Watchlist" };
const planName = p => PLAN[p] || "#" + p;

// Every source becomes rows of { date, plan, ticker, dir, entry, exit, pnl, why }.
const SOURCES = {
  real: { label: "Real bot trades", kind: ["real", "Real money"], note: "Fills in the Robinhood bot account. Nothing else is mixed in.", dp: 2,
    load: () => fetch("../live_trades.json?t=" + Date.now(), { cache: "no-store" }).then(r => r.json()).then(d => (d.trades || [])
      .filter(t => t.pnl !== "").map(t => ({ date: t.sell_date || t.date, plan: t.plan, ticker: t.ticker, dir: t.type === "CALL" ? "CALLS" : "PUTS",
        entry: +t.buy_price, exit: +t.sell_price, pnl: +t.pnl, why: t.exit, sub: `${t.strike} ${t.type.toLowerCase()}`, detail: `${t.strike} ${t.type.toLowerCase()} exp ${t.expiry} · bought $${t.buy_price} at ${t.buy_time} · sold $${t.sell_price} at ${t.sell_time}` }))) },
  adv: { label: "Trade Advisor tracking", kind: ["paper", "Paper"], note: "Every plan the Trade Advisor tracks on real option prices, $1,000 a trade (stocks you won't trade left out).",
    load: () => fetch(ADV + "tracking.json?t=" + Date.now(), { cache: "no-store" }).then(r => r.json()).then(t => { const skip = new Set(t.no_trade || []); return t.rows.filter(r => "ret" in r && !skip.has(r.ticker))
      .map(r => ({ date: r.date, plan: r.plan, ticker: r.ticker, dir: r.dir, entry: r.entry, exit: r.exit, pnl: r.ret * 1000, why: r.why, ret: r.ret, detail: `${r.symbol || ""} · bought $${r.entry.toFixed(2)} at ${r.entry_time} · sold $${r.exit.toFixed(2)} at ${r.exit_time}` })); }) },
  paper: { label: "Small account paper", kind: ["paper", "Paper"], note: "The bot's live rules on real option prices, booked each day since Nov 23: what it would have done with the money.",
    load: () => cheap().then(d => ((d.live || {}).rows || []).map(rowOf)) },
  test: { label: "Small account 2-year test", kind: ["test", "Backtest"], note: "The live rules replayed on two years of past option prices (backtest #10). Hypothetical: no money and no live booking.",
    load: () => cheap().then(d => (d.test.rows || []).map(rowOf)) },
  picks: { label: "Daybook watchlist picks", kind: ["paper", "Scored"], note: "The morning watchlist, scored at 3:15 CT (stocks you won't trade left out).",
    load: () => Promise.all([fetch("../status.json?t=" + Date.now(), { cache: "no-store" }).then(r => r.json()),
      fetch("../no_trade.json?t=" + Date.now(), { cache: "no-store" }).then(r => r.ok ? r.json() : { tickers: [] }).catch(() => ({ tickers: [] }))]).then(([s, nt]) => {
      const skip = new Set(nt.tickers || []), seen = new Set(), out = [];
      for (const run of s.runs) {
        if (!((run.kind === "review" || run.kind === "reminder") && run.scorecard && run.scorecard.length)) continue;
        const d = run.time.slice(0, 10); if (seen.has(d)) continue; seen.add(d);
        run.scorecard.filter(x => !skip.has(x.ticker)).forEach(x => out.push({ date: d, plan: "picks", ticker: x.ticker, dir: x.direction,
          entry: x.entry, exit: x.entry != null && x.result != null ? x.entry * (1 + x.result) : null, pnl: x.pnl || 0, why: x.label }));
      }
      return out;
    }) },
};
let cheapP = null;
const cheap = () => cheapP = cheapP || fetch(ADV + "cheap.json?t=" + Date.now(), { cache: "no-store" }).then(r => r.json());
const rowOf = r => ({ date: r.date, plan: r.plan, ticker: r.ticker, dir: r.dir, entry: r.entry, exit: r.exit, pnl: r.pnl, why: r.why, bot: !!r.bot, ret: r.ret, detail: `${r.symbol || ""} · bought $${(+r.entry).toFixed(2)} at ${r.entry_time} · sold $${(+r.exit).toFixed(2)} at ${r.exit_time}` });
const cache = {};

// ---- the metrics (also used by the migration test)
function metrics(rows) {
  const n = rows.length, wins = rows.filter(r => r.pnl > 0), losses = rows.filter(r => r.pnl < 0);
  const gw = wins.reduce((a, r) => a + r.pnl, 0), gl = -losses.reduce((a, r) => a + r.pnl, 0), net = gw - gl;
  const byDay = new Map(); rows.forEach(r => { const x = byDay.get(r.date) || { date: r.date, pnl: 0, n: 0, w: 0 }; x.pnl += r.pnl; x.n++; x.w += r.pnl > 0; byDay.set(r.date, x); });
  const days = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  let cum = 0, peak = 0, peakDay = null, dd = 0, ddDay = null, ddFrom = null; const curve = [];
  days.forEach(d => { cum += d.pnl; curve.push({ ...d, cum });
    if (cum > peak) { peak = cum; peakDay = d.date; }
    if (peak - cum > dd) { dd = peak - cum; ddDay = d.date; ddFrom = peakDay; } });
  const low = curve.find(c => c.date === ddDay);
  const recovered = low ? cum - low.cum : 0;
  const best = days.reduce((a, d) => !a || d.pnl > a.pnl ? d : a, null), worst = days.reduce((a, d) => !a || d.pnl < a.pnl ? d : a, null);
  return { n, wins: wins.length, losses: losses.length, flat: n - wins.length - losses.length, net, gw, gl,
    win: wins.length + losses.length ? wins.length / (wins.length + losses.length) : 0,
    pf: gl ? gw / gl : gw ? Infinity : 0, exp: n ? net / n : 0,
    avgW: wins.length ? gw / wins.length : 0, avgL: losses.length ? -gl / losses.length : 0,
    days, curve, best, worst, dd, ddDay, ddFrom, recovered, greenDays: days.filter(d => d.pnl > 0).length };
}
window.V2Metrics = metrics; window.V2Sources = SOURCES;

// ---- state
let src = "real", plan = "auto", range = "all", calMonth = null, calSel = null;
const rangeRows = rows => {
  if (range === "all" || !rows.length) return rows;
  const last = rows.reduce((a, r) => r.date > a ? r.date : a, "");
  let from;
  if (range === "ytd") from = last.slice(0, 4) + "-01-01";
  else { const d = new Date(last + "T12:00:00"); d.setDate(d.getDate() - (+range - 1)); from = d.toISOString().slice(0, 10); }
  return rows.filter(r => r.date >= from);
};

async function render() {
  const S = SOURCES[src];
  $("ovSub").textContent = S.note;
  $("ovKind").className = "kind " + S.kind[0]; $("ovKind").textContent = S.kind[1];
  $("ovSrc").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.v === src));
  let all;
  try { all = cache[src] = cache[src] || await S.load(); }
  catch (e) { $("ovKpis").innerHTML = `<div class="kpi"><div class="lab">Couldn't load</div><div class="v">—</div><div class="foot">${esc(S.label)}: ${esc(e.message)}</div></div>`; return; }
  const plans = [...new Set(all.map(r => r.plan))].sort(), hasBot = all.some(r => r.bot);
  if (plan === "auto") plan = hasBot ? "bot" : "all";
  $("ovPlan").innerHTML = (hasBot ? `<option value="bot"${plan === "bot" ? " selected" : ""}>The bot's trades (up to 5 a day)</option>` : "") + `<option value="all"${plan === "all" ? " selected" : ""}>Every signal, all plans</option>` + plans.map(p => `<option value="${esc(p)}"${p === plan ? " selected" : ""}>${esc(planName(p))}</option>`).join("");
  $("ovPlan").hidden = plans.length < 2;
  if (plan !== "all" && plan !== "bot" && !plans.includes(plan)) plan = "all";
  const rows = rangeRows(all.filter(r => plan === "all" || (plan === "bot" ? r.bot : r.plan === plan)));
  const m = metrics(rows), dp = S.dp || 0;
  kpis(m, dp); perf(m, dp); byGroup(rows, dp); drawdown(m, dp); calendar(m, dp, rows); daily(m, dp); trades(rows, dp);
}

function kpis(m, dp) {
  const pfPos = Math.max(0, Math.min(100, (Math.min(m.pf, 3) / 3) * 100));
  const tot = Math.abs(m.avgW) + Math.abs(m.avgL) || 1;
  const ring = (w) => { const r = 22, c = 2 * Math.PI * r; return `<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--neg)" stroke-width="7"/><circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--pos)" stroke-width="7" stroke-dasharray="${w * c} ${c}" transform="rotate(-90 28 28)" stroke-linecap="round"/></svg>`; };
  $("ovKpis").innerHTML = [
    `<div class="lab">Net P&amp;L</div><div class="v num ${tone(m.net)}">${signed(m.net, dp)}</div><div class="foot">${m.n} trades · ${m.days.length} trading days</div>`,
    `<div class="lab">Win rate</div><div class="row"><div class="v num">${m.n ? Math.round(m.win * 1000) / 10 + "%" : "—"}</div>${m.n ? ring(m.win) : ""}</div><div class="foot"><span class="pos">${m.wins} wins</span> / <span class="neg">${m.losses} losses</span>${m.flat ? ` / ${m.flat} flat` : ""}</div>`,
    `<div class="lab">Profit factor</div><div class="row"><div class="v num ${m.pf >= 1 ? "pos" : "neg"}">${m.pf === Infinity ? "∞" : m.pf.toFixed(2)}</div><div class="gauge"><i style="left:${pfPos}%;background:${m.pf >= 1 ? "var(--pos)" : "var(--neg)"}"></i></div></div><div class="foot">${m.pf >= 1 ? "Above" : "Below"} the 1.0 break-even line · wins ${money(m.gw, dp)} / losses ${money(m.gl, dp)}</div>`,
    `<div class="lab">Expectancy</div><div class="v num ${tone(m.exp)}">${signed(m.exp, 2)}</div><div class="foot">Expected per trade</div>`,
    `<div class="lab">Avg win / loss</div><div class="v num"><span class="pos">${signed(m.avgW, dp)}</span> / <span class="neg">${money(m.avgL, dp)}</span></div><div class="bars2"><i style="width:${Math.abs(m.avgW) / tot * 100}%;background:var(--pos)"></i><i style="width:${Math.abs(m.avgL) / tot * 100}%;background:var(--neg)"></i></div><div class="foot">Average winner / loser</div>`,
  ].map(h => `<div class="kpi">${h}</div>`).join("");
}

// generic SVG line/area chart with hover
function lineChart(el, pts, { base = 0, color, area = true, marks = [], fmt = v => money(v), label = p => p.x, tipText }) {
  const W = 720, H = 260, L = 58, R = 14, T = 14, B = 28;
  if (!pts.length) { el.innerHTML = `<div class="empty">No trades in this range.</div>`; return; }
  const P = pts.length === 1 ? [{ ...pts[0], x: "", y: base, start: true }, ...pts] : pts;
  let lo = Math.min(base, ...P.map(p => p.y)), hi = Math.max(base, ...P.map(p => p.y)); const pad = (hi - lo) * .1 || 10; lo -= pad; hi += pad;
  const rr = (hi - lo) / 4, p10 = 10 ** Math.floor(Math.log10(rr)), mm = rr / p10, step = (mm <= 1 ? 1 : mm <= 2 ? 2 : mm <= 5 ? 5 : 10) * p10;
  const ticks = []; for (let v = Math.floor(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(v);
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks.at(-1));
  const X = i => L + i / Math.max(P.length - 1, 1) * (W - L - R), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const line = P.map((p, i) => `${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ");
  const col = color || (P.at(-1).y >= base ? "var(--accent)" : "var(--neg)");
  const every = Math.max(1, Math.ceil(P.length / 8));
  const short = v => Math.abs(v) >= 1000 ? (v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1) + "K" : Math.round(v * 100) / 100;
  const gid = "g" + Math.random().toString(36).slice(2, 7);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img"><defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".3"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" ${Math.abs(v - base) < 1e-9 ? 'stroke-dasharray="6 5" stroke-width="1.4" style="stroke:var(--fg-3)"' : 'stroke-dasharray="2 5"'}/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v < 0 ? "−" : ""}$${short(Math.abs(v))}</text>`).join("")}
    ${area ? `<polygon points="${X(0)},${Y(base)} ${line} ${X(P.length - 1)},${Y(base)}" fill="url(#${gid})"/>` : ""}
    <polyline points="${line}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    ${P.map((p, i) => (i % every === 0 || i === P.length - 1) && !p.start ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(label(p))}</text>` : "").join("")}
    ${marks.map(k => { const i = P.findIndex(p => p.key === k.key); return i < 0 ? "" : `<circle cx="${X(i)}" cy="${Y(P[i].y)}" r="6" fill="var(--panel)" stroke="${k.color}" stroke-width="2.5"/>`; }).join("")}
    <circle cx="${X(P.length - 1)}" cy="${Y(P.at(-1).y)}" r="4.5" fill="${col}" stroke="var(--panel)" stroke-width="2"/>
    <line class="cx" y1="${T}" y2="${H - B}" stroke="var(--fg-2)" opacity="0"/><circle class="cd" r="4" fill="${col}" opacity="0"/>
    <rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/></svg><div class="tip"></div>`;
  const svg = el.querySelector("svg"), cx = el.querySelector(".cx"), cd = el.querySelector(".cd"), tip = el.querySelector(".tip");
  const show = e => {
    const r = svg.getBoundingClientRect(), sx = (e.clientX - r.left) / r.width * W;
    let i = Math.max(0, Math.min(P.length - 1, Math.round((sx - L) / (W - L - R) * (P.length - 1)))); if (P[i].start) i = 1;
    cx.setAttribute("x1", X(i)); cx.setAttribute("x2", X(i)); cx.setAttribute("opacity", ".4");
    cd.setAttribute("cx", X(i)); cd.setAttribute("cy", Y(P[i].y)); cd.setAttribute("opacity", "1");
    tip.innerHTML = tipText(P[i]);
    const px = X(i) / W * r.width, py = Y(P[i].y) / H * r.height;
    tip.style.left = Math.min(r.width - tip.offsetWidth, Math.max(0, px + 12)) + "px"; tip.style.top = Math.max(0, py - 60) + "px"; tip.style.opacity = 1;
  };
  svg.querySelector(".hit").addEventListener("pointermove", show);
  svg.querySelector(".hit").addEventListener("pointerdown", show);
  svg.querySelector(".hit").addEventListener("pointerleave", () => { cx.setAttribute("opacity", "0"); cd.setAttribute("opacity", "0"); tip.style.opacity = 0; });
}

function perf(m, dp) {
  const pts = m.curve.map(c => ({ key: c.date, x: shortDay(c.date), y: c.cum, d: c }));
  lineChart($("ovPerf"), pts, { marks: [m.best && { key: m.best.date, color: "var(--pos)" }, m.worst && m.worst.pnl < 0 && { key: m.worst.date, color: "var(--neg)" }].filter(Boolean),
    tipText: p => `${esc(day(p.d.date))} · ${p.d.n} trade${p.d.n === 1 ? "" : "s"} · <span class="${tone(p.d.pnl)}">${signed(p.d.pnl, dp)}</span><b class="num">Running total ${signed(p.y, dp)}</b>` });
  $("ovSide").innerHTML = `<div class="muted" style="font-size:12.5px">${m.days.length ? shortDay(m.days[0].date) + " – " + shortDay(m.days.at(-1).date) : "No trades"}</div>
    <div class="big num ${tone(m.net)}">${signed(m.net, dp)}</div>
    <div class="s"><span>Best day</span><b class="pos num">${m.best ? signed(m.best.pnl, dp) : "—"}<small>${m.best ? day(m.best.date) : ""}</small></b></div>
    <div class="s"><span>Worst day</span><b class="${m.worst && m.worst.pnl < 0 ? "neg" : ""} num">${m.worst ? signed(m.worst.pnl, dp) : "—"}<small>${m.worst ? day(m.worst.date) : ""}</small></b></div>
    <div class="s"><span>Trades</span><b class="num">${m.n}</b></div>
    <div class="s"><span>Green days</span><b class="num">${m.greenDays} of ${m.days.length}</b></div>
    <div class="s"><span>Largest dip</span><b class="neg num">${m.dd ? "−" + money(m.dd, dp) : "—"}<small>${m.ddDay ? "trough " + day(m.ddDay) : ""}</small></b></div>`;
}

function hbars(el, groups, dp) {
  const max = Math.max(1, ...groups.map(g => Math.abs(g.pnl)));
  el.innerHTML = groups.length ? groups.map(g => `<div class="r"><span title="${esc(g.title || g.name)}">${esc(g.name)}</span><span class="t"><i style="${g.pnl >= 0 ? "left:50%" : "right:50%"};width:${Math.abs(g.pnl) / max * 50}%;background:${g.pnl >= 0 ? "var(--pos)" : "var(--neg)"}"></i></span><span class="num ${tone(g.pnl)}" style="text-align:right">${signed(g.pnl, dp)}<small class="muted" style="display:block;font-size:11px">${g.n} · ${Math.round(g.win * 100)}% won</small></span></div>`).join("") : `<div class="empty">No trades in this range.</div>`;
}
function groupBy(rows, key) {
  const g = new Map(); rows.forEach(r => { const k = key(r), x = g.get(k) || { name: k, pnl: 0, n: 0, w: 0 }; x.pnl += r.pnl; x.n++; x.w += r.pnl > 0; g.set(k, x); });
  return [...g.values()].map(x => ({ ...x, win: x.w / x.n }));
}
function byGroup(rows, dp) {
  hbars($("ovPlans"), groupBy(rows, r => planName(r.plan)).sort((a, b) => b.pnl - a.pnl), dp);
  const t = groupBy(rows, r => r.ticker).sort((a, b) => b.pnl - a.pnl);
  hbars($("ovTickers"), t.length > 10 ? [...t.slice(0, 5), ...t.slice(-5)] : t, dp);
}

function drawdown(m, dp) {
  let peak = 0; const pts = m.curve.map(c => { peak = Math.max(peak, c.cum); return { key: c.date, x: shortDay(c.date), y: c.cum - peak, d: c, peak }; });
  lineChart($("ovDD"), pts, { color: "var(--neg)", tipText: p => `${esc(day(p.d.date))}<b class="num">${p.y < 0 ? money(p.y, dp) + " below the high" : "At a new high"}</b>` });
  const below = m.curve.length && m.curve.at(-1).cum < Math.max(0, ...m.curve.map(c => c.cum));
  $("ovDDStats").innerHTML = `<div><small>Biggest drop</small><b class="neg num">${m.dd ? "−" + money(m.dd, dp) : "—"}</b><span>${m.ddDay ? shortDay(m.ddFrom || m.days[0].date) + " → " + shortDay(m.ddDay) : "No drop"}</span></div>
    <div><small>Recovered since</small><b class="${m.recovered > 0 ? "pos" : "muted"} num">${m.ddDay ? signed(m.recovered, dp) : "—"}</b><span>${m.ddDay ? (below ? "Still below the high" : "Back above the high") : ""}</span></div>
    <div><small>Worst day</small><b class="neg num">${m.worst && m.worst.pnl < 0 ? money(m.worst.pnl, dp) : "—"}</b><span>${m.worst && m.worst.pnl < 0 ? day(m.worst.date) : ""}</span></div>`;
}

function calendar(m, dp, rows) {
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const byD = new Map(m.days.map(d => [d.date, d]));
  const months = [...new Set(m.days.map(d => d.date.slice(0, 7)))].sort();
  if (!calMonth || !months.includes(calMonth)) calMonth = months.at(-1) || new Date().toISOString().slice(0, 7);
  const [y, mo] = calMonth.split("-").map(Number), first = new Date(y, mo - 1, 1), start = new Date(first); start.setDate(1 - first.getDay());
  const mTot = k => m.days.filter(d => d.date.startsWith(k)).reduce((a, d) => a + d.pnl, 0);
  const years = [...new Set(months.map(k => k.slice(0, 4)))];
  $("ovYears").innerHTML = years.length > 1 ? years.map(v => `<button data-y="${v}" class="${+v === y ? "on" : ""}">${v}</button>`).join("") : "";
  $("ovMons").innerHTML = months.length > 1 ? MON.map((n, i) => { const k = `${y}-${String(i + 1).padStart(2, "0")}`, has = months.includes(k), t = has ? mTot(k) : 0;
    return `<button data-m="${k}" class="${k === calMonth ? "on" : ""}" ${has ? "" : "disabled"}>${n}<b class="num ${has ? tone(t) : "muted"}">${has ? signed(t, 0) : "—"}</b></button>`; }).join("") : "";
  $("ovCalTitle").textContent = first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const inMonth = m.days.filter(d => d.date.startsWith(calMonth)), tot = inMonth.reduce((a, d) => a + d.pnl, 0), nT = inMonth.reduce((a, d) => a + d.n, 0);
  $("ovCalSub").innerHTML = `<span class="${tone(tot)}">${signed(tot, dp)}</span> · ${nT} trade${nT === 1 ? "" : "s"} · ${inMonth.filter(d => d.pnl > 0).length} of ${inMonth.length} days up`;
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  let html = `<thead><tr>${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => `<th>${d}</th>`).join("")}<th>Week</th></tr></thead><tbody>`;
  const cur = new Date(start);
  for (let w = 0; w < 6; w++) {
    if (w > 0 && cur.getMonth() !== mo - 1 && cur > first) break;
    let wp = 0, wn = 0; html += "<tr>";
    for (let i = 0; i < 7; i++) {
      const k = iso(cur), x = byD.get(k), out = cur.getMonth() !== mo - 1;
      if (x && !out) { wp += x.pnl; wn += x.n; }
      html += `<td class="${out ? "out" : ""} ${x && !out ? "has " + (x.pnl > 0 ? "g" : x.pnl < 0 ? "r" : "") + (k === calSel ? " sel" : "") : ""}" ${x && !out ? `data-d="${k}" tabindex="0"` : ""}><span class="d">${cur.getDate()}</span>${x && !out ? `<b class="num ${tone(x.pnl)}">${signed(x.pnl, dp)}</b><small>${x.n} trade${x.n === 1 ? "" : "s"}</small>` : ""}</td>`;
      cur.setDate(cur.getDate() + 1);
    }
    html += `<td class="wk ${wn ? (wp > 0 ? "g" : wp < 0 ? "r" : "") : ""}"><span class="d">Week ${w + 1}</span>${wn ? `<b class="num ${tone(wp)}">${signed(wp, dp)}</b><small>${wn} trade${wn === 1 ? "" : "s"}</small>` : ""}</td></tr>`;
  }
  $("ovCal").innerHTML = html + "</tbody>";
  const dayRows = calSel ? rows.filter(r => r.date === calSel) : [];
  $("ovDay").innerHTML = dayRows.length ? `<div class="tr"><b>${esc(day(calSel))}</b><b class="num ${tone(dayRows.reduce((a, r) => a + r.pnl, 0))}">${signed(dayRows.reduce((a, r) => a + r.pnl, 0), dp)}</b></div>` +
    dayRows.map(r => `<div class="tr"><div><b>${r.bot && plan !== "bot" ? "★ " : ""}${esc(r.ticker)} ${r.dir === "CALLS" ? "▲ call" : "▼ put"}</b> <span class="plan">${esc(planName(r.plan))}</span><small>${esc(r.detail || "")}${r.why ? " · " + esc(r.why) : ""}</small></div><span class="num ${tone(r.pnl)}" style="text-align:right">${signed(r.pnl, dp)}${r.ret != null ? `<small>${r.ret >= 0 ? "+" : ""}${Math.round(r.ret * 100)}%</small>` : ""}</span></div>`).join("")
    : `<span class="muted">Click a shaded day to see its trades.</span>`;
  const go = k => { calMonth = k; calendar(m, dp, rows); };
  const i = months.indexOf(calMonth);
  $("ovCalPrev").disabled = i <= 0; $("ovCalNext").disabled = i < 0 || i >= months.length - 1;
  $("ovCalPrev").onclick = () => { if (i > 0) go(months[i - 1]); };
  $("ovCalNext").onclick = () => { if (i < months.length - 1) go(months[i + 1]); };
  $("ovYears").onclick = e => { const b = e.target.closest("button"); if (!b) return; const ms = months.filter(k => k.startsWith(b.dataset.y)); go(ms.includes(b.dataset.y + calMonth.slice(4)) ? b.dataset.y + calMonth.slice(4) : ms.at(-1)); };
  $("ovMons").onclick = e => { const b = e.target.closest("button"); if (b && !b.disabled) go(b.dataset.m); };
  $("ovCal").onclick = e => { const c = e.target.closest("td[data-d]"); if (c) { calSel = c.dataset.d; calendar(m, dp, rows); } };
  $("ovCal").onkeydown = e => { const c = e.target.closest("td[data-d]"); if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); calSel = c.dataset.d; calendar(m, dp, rows); } };
}

function daily(m, dp) {
  const el = $("ovDaily"), D = m.days;
  if (!D.length) { el.innerHTML = `<div class="empty">No trades in this range.</div>`; return; }
  const W = 720, H = 220, L = 58, R = 14, T = 12, B = 26, max = Math.max(1, ...D.map(d => Math.abs(d.pnl)));
  const Y = v => T + (max - v) / (2 * max) * (H - T - B), bw = Math.max(2, Math.min(26, (W - L - R) / D.length * .7));
  const X = i => L + (i + .5) / D.length * (W - L - R), every = Math.max(1, Math.ceil(D.length / 8));
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img"><line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--fg-3)"/>
    <text x="${L - 8}" y="${Y(max) + 4}" text-anchor="end">${money(max, 0)}</text><text x="${L - 8}" y="${Y(-max) + 4}" text-anchor="end">−${money(max, 0)}</text><text x="${L - 8}" y="${Y(0) + 4}" text-anchor="end">$0</text>
    ${D.map((d, i) => `<rect data-i="${i}" x="${X(i) - bw / 2}" y="${Math.min(Y(0), Y(d.pnl))}" width="${bw}" height="${Math.max(1, Math.abs(Y(d.pnl) - Y(0)))}" rx="2" fill="${d.pnl >= 0 ? "var(--pos)" : "var(--neg)"}"/>`).join("")}
    ${D.map((d, i) => i % every === 0 ? `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${shortDay(d.date)}</text>` : "").join("")}
    <rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/></svg><div class="tip"></div>`;
  const svg = el.querySelector("svg"), tip = el.querySelector(".tip");
  const show = e => { const r = svg.getBoundingClientRect(), sx = (e.clientX - r.left) / r.width * W, i = Math.max(0, Math.min(D.length - 1, Math.floor((sx - L) / (W - L - R) * D.length))), d = D[i];
    tip.innerHTML = `${esc(day(d.date))}<b class="num ${tone(d.pnl)}">${signed(d.pnl, dp)}</b>${d.n} trade${d.n === 1 ? "" : "s"}, ${d.w} won`;
    tip.style.left = Math.min(r.width - tip.offsetWidth, Math.max(0, X(i) / W * r.width + 10)) + "px"; tip.style.top = "6px"; tip.style.opacity = 1; };
  svg.querySelector(".hit").addEventListener("pointermove", show); svg.querySelector(".hit").addEventListener("pointerdown", show);
  svg.querySelector(".hit").addEventListener("pointerleave", () => tip.style.opacity = 0);
}

function trades(rows, dp) {
  const list = rows.slice().sort((a, b) => b.date.localeCompare(a.date));
  $("ovTradesSub").textContent = list.length ? `Latest ${Math.min(12, list.length)} of ${list.length}` : "";
  $("ovTrades").innerHTML = list.length ? `<table><thead><tr><th>Symbol</th><th>Day</th><th>Plan</th><th class="r">Entry</th><th class="r">Exit</th><th class="r">P&amp;L</th></tr></thead><tbody>${list.slice(0, 12).map(r => `<tr>
    <td><b>${esc(r.ticker)}</b> <span class="${r.dir === "CALLS" ? "pos" : "neg"}">${r.dir === "CALLS" ? "▲" : "▼"}</span><small class="muted" style="display:block;font-size:11px">${esc(r.sub || r.why || "")}</small></td>
    <td class="num">${shortDay(r.date)}</td><td><span class="plan">${esc(planName(r.plan))}</span></td>
    <td class="r num">${r.entry != null ? "$" + r.entry.toFixed(2) : "—"}</td><td class="r num">${r.exit != null ? "$" + r.exit.toFixed(2) : "—"}</td>
    <td class="r"><span class="chip ${r.pnl >= 0 ? "g" : "r"} num">${signed(r.pnl, dp)}</span></td></tr>`).join("")}</tbody></table>` : `<div class="empty">No trades in this range.</div>`;
}

const pick = v => { if (!SOURCES[v] || v === src) return; src = v; plan = "auto"; calMonth = null; calSel = null; render(); };
$("ovSrc").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { history.replaceState(null, "", "#overview/" + b.dataset.v); pick(b.dataset.v); } });
const fromHash = () => { const [t, v] = (location.hash || "").slice(1).split("/"); if (t === "overview" && v) pick(v); };
window.addEventListener("hashchange", fromHash);
$("ovPlan").onchange = e => { plan = e.target.value; calMonth = null; calSel = null; render(); };
$("ovRange").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; range = b.dataset.v; calMonth = null;
  $("ovRange").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); render(); });
window.addEventListener("v2-theme", () => render());
{ const [t, v] = (location.hash || "").slice(1).split("/"); if (t === "overview" && SOURCES[v]) src = v; }
render();
})();

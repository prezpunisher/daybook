// ---- Leaderboard: every plan side by side, measured the same way ($ per $1,000 traded, from each trade's return),
// with how much evidence stands behind each one and whether it's holding up lately.
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ADV = "https://prezpunisher.github.io/trade-advisor/";
const get = url => fetch(url + "?t=" + Date.now(), { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(url.split("/").pop() + " " + r.status); return r.json(); });
const money = v => (v < 0 ? "−$" : "$") + Math.abs(Math.round(v)).toLocaleString("en-US");
const signed = v => (v > 0 ? "+" : "") + money(v);
const tone = v => v > 0 ? "pos" : v < 0 ? "neg" : "muted";
const MIN_N = 30;                                     // fewer trades than this: shown, but not ranked
const PN = { "2v": "#2v", "5": "#5", A3: "All 3", L: "L" };
const KEEP = ["2v", "2m", "5", "4", "2s"];

function measure(rets, dates) {
  const n = rets.length; if (!n) return null;
  const gw = rets.filter(r => r > 0).reduce((a, r) => a + r, 0), gl = -rets.filter(r => r < 0).reduce((a, r) => a + r, 0);
  let cum = 0, peak = 0, dd = 0, run = 0, streak = 0;
  rets.forEach(r => { cum += r * 1000; peak = Math.max(peak, cum); dd = Math.max(dd, peak - cum); run = r <= 0 ? run + 1 : 0; streak = Math.max(streak, run); });
  const last = dates.reduce((a, d) => d > a ? d : a, ""), cut = new Date(last + "T12:00:00"); cut.setDate(cut.getDate() - 29);
  const c = cut.toISOString().slice(0, 10), recent = rets.filter((r, i) => dates[i] >= c), older = rets.filter((r, i) => dates[i] < c);
  const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length * 1000 : null;
  const weeks = new Map(); rets.forEach((r, i) => { const d = new Date(dates[i] + "T12:00:00"); d.setDate(d.getDate() - d.getDay()); const k = d.toISOString().slice(0, 10); weeks.set(k, (weeks.get(k) || 0) + r); });
  return { n, win: rets.filter(r => r > 0).length / n, pf: gl ? gw / gl : Infinity, exp: avg(rets), net: cum, dd, streak, recentN: recent.length, recentExp: avg(recent), olderExp: avg(older),
    weeksUp: [...weeks.values()].filter(v => v > 0).length, weeks: weeks.size, first: dates.reduce((a, d) => !a || d < a ? d : a, ""), last };
}
function trend(m) {
  if (m.recentN < 5 || m.olderExp == null) return ["—", "muted", "Not enough recent trades to tell"];
  const d = m.recentExp - m.olderExp;
  if (m.recentExp < 0 && m.olderExp > 0) return ["Fading", "neg", `Last 30 days ${signed(m.recentExp)} a trade vs ${signed(m.olderExp)} before`];
  if (d < -50) return ["Weaker", "warn", `Last 30 days ${signed(m.recentExp)} a trade vs ${signed(m.olderExp)} before`];
  if (d > 50) return ["Stronger", "pos", `Last 30 days ${signed(m.recentExp)} a trade vs ${signed(m.olderExp)} before`];
  return ["Steady", "muted", `Last 30 days ${signed(m.recentExp)} a trade vs ${signed(m.olderExp)} before`];
}

let list = [], sortKey = "exp", asc = false;
async function init() {
  const [t, c, l] = await Promise.all([get(ADV + "tracking.json"), get(ADV + "cheap.json"), get(ADV + "ledger.json").catch(() => null)]);
  const skip = new Set(t.no_trade || []);
  list = (t.plans || []).map(p => { const rs = t.rows.filter(r => r.plan === p.id && "ret" in r && !skip.has(r.ticker)).sort((a, b) => a.date.localeCompare(b.date));
    return { id: p.id, name: `${PN[p.id] || "#" + p.id} · ${p.setup}`, group: "Trade Advisor plan · paper since Nov 4",
      about: (Object.values(p.filters).map(v => Array.isArray(v) ? "VIX " + v.map(x => x.replace(/^VIX /, "")).join("/") : v).join(" · ") || "every gap") +
        Object.values(p.put_filters || {}).map(v => " · puts only with " + v).join("") +
        ` · ${p.exit.target ? "+" + Math.round(p.exit.target * 100) + "% / " : ""}${p.exit.stop ? "−" + Math.round(p.exit.stop * 100) + "%" : "no stop"}`,
      status: ["2v", "5"].includes(p.id) ? "Bot trades it" : KEEP.includes(p.id) ? "Candidate" : "Retired from the menus",
      m: measure(rs.map(r => r.ret), rs.map(r => r.date)) }; }).filter(x => x.m);
  const ref = [];
  const bt = [...(c.test.rows || []), ...((c.forward || {}).rows || [])].filter(r => r.bot); if (bt.length) ref.push({ id: "bt10", name: "The bot · backtest #10 (Feb 2025 → today)", group: "Reference", about: "#2v + #5, up to 5 a day, $1,000 a trade · the 2-year test, carried on daily since Nov 14", status: "Backtest", m: measure(bt.map(r => r.ret), bt.map(r => r.date)) });
  if (l) for (const [L, lab] of [["backtest", "backtest run forward"], ["paper", "paper (rules v5)"], ["live", "live (real)"]]) {
    const xs = l.signals.filter(s => s[L] && (L === "live" || s[L].bot) && s[L].ret != null);
    if (xs.length) ref.push({ id: "bot-" + L, name: `The bot · ${lab}`, group: "Reference", about: `Since ${l.from}, the same days for all three`, status: L === "live" ? "Real money" : L === "paper" ? "Paper" : "Backtest", m: measure(xs.map(s => s[L].ret), xs.map(s => s.date)) });
  }
  list.ref = ref;
  draw();
}
const COLS = [["name", "Plan"], ["n", "Trades"], ["win", "Won"], ["pf", "Profit factor"], ["exp", "Per $1,000 trade"], ["net", "Net per $1,000"], ["dd", "Worst drop"], ["streak", "Losing streak"], ["weeks", "Weeks up"], ["trend", "Lately"]];
function row(x, rank) {
  const m = x.m, [tw, tc, tt] = trend(m);
  return `<tr class="${m.n < MIN_N ? "small" : ""}"><td><b>${rank ? rank + ". " : ""}${esc(x.name)}</b> <span class="plan">${esc(x.status)}</span>${m.n < MIN_N ? ` <span class="plan warnchip">only ${m.n} trades</span>` : ""}<small>${esc(x.about)}</small></td>
    <td class="r num">${m.n}</td><td class="r num">${Math.round(m.win * 100)}%</td><td class="r num ${m.pf >= 1 ? "pos" : "neg"}">${m.pf === Infinity ? "∞" : m.pf.toFixed(2)}</td>
    <td class="r num ${tone(m.exp)}">${signed(m.exp)}</td><td class="r num ${tone(m.net)}">${signed(m.net)}</td><td class="r num neg">${m.dd ? "−" + money(m.dd) : "—"}</td>
    <td class="r num">${m.streak}</td><td class="r num">${m.weeksUp} of ${m.weeks}</td><td><span class="${tc}" title="${esc(tt)}">${tw}</span></td></tr>`;
}
function draw() {
  const key = x => sortKey === "name" ? x.name : sortKey === "trend" ? (x.m.recentExp ?? -1e9) - (x.m.olderExp ?? 0) : sortKey === "weeks" ? x.m.weeksUp / (x.m.weeks || 1) : x.m[sortKey];
  const sorted = list.slice().sort((a, b) => { const A = key(a), B = key(b); return (A < B ? -1 : A > B ? 1 : 0) * (asc ? 1 : -1); });
  const ranked = sorted.filter(x => x.m.n >= MIN_N), small = sorted.filter(x => x.m.n < MIN_N);
  const head = `<thead><tr>${COLS.map(([k, l]) => `<th class="${k === "name" || k === "trend" ? "" : "r"}"><button data-k="${k}" class="sortbtn${k === sortKey ? " on" : ""}">${l}${k === sortKey ? (asc ? " ↑" : " ↓") : ""}</button></th>`).join("")}</tr></thead>`;
  $("lbTable").innerHTML = head + `<tbody>${ranked.map((x, i) => row(x, i + 1)).join("")}${small.length ? `<tr><td colspan="10" class="lb-sep">Fewer than ${MIN_N} trades: not ranked yet</td></tr>` + small.map(x => row(x)).join("") : ""}</tbody>`;
  $("lbRef").innerHTML = head.replace(/data-k="[a-z]+" class="sortbtn[^"]*"/g, 'disabled class="sortbtn"') + `<tbody>${list.ref.map(x => row(x)).join("")}</tbody>`;
}
$("lbTable").addEventListener("click", e => { const b = e.target.closest("button.sortbtn"); if (!b || !b.dataset.k) return; if (sortKey === b.dataset.k) asc = !asc; else { sortKey = b.dataset.k; asc = b.dataset.k === "name"; } draw(); });
init().catch(e => { $("lbTable").innerHTML = `<tr><td class="empty">Couldn't load: ${esc(e.message)}</td></tr>`; });
})();

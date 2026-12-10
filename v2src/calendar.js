// ---- V2Calendar: one month-grid calendar used by the Overview, the Small account (real trades) and Daybook's Past days.
// V2Calendar(host, { days, dp, onDay, dayHtml, hint, title })
//   days:    [{ date: "YYYY-MM-DD", pnl: number|null, n: number, note?: string }]  (pnl null = no result yet)
//   onDay:   optional callback(date) when a day is clicked
//   dayHtml: optional (date) => html listing that day's trades, shown under the grid
//   monthHtml: optional (YYYY-MM) => html for the month line (Compare: three separate totals, never added together)
//   cellHtml: optional (day) => html for a day cell, in place of its total (the Compare view's three numbers)
//   monthVal: optional (YYYY-MM) => number for the month buttons, in place of the days' total
// Month and selected day are kept on the host element, so re-rendering with new data keeps your place.
window.V2Calendar = function (host, o) {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dp = o.dp || 0, money = v => (v < 0 ? "−$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const signed = v => (v > 0 ? "+" : "") + money(v), cellAmt = v => (v > 0 ? `<span class="plus">+</span>` : "") + money(v), tone = v => v > 0 ? "pos" : v < 0 ? "neg" : "muted";
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const st = host._cal = host._cal || {};
  if (o.selected !== undefined) st.sel = o.selected;
  const byD = new Map(o.days.map(d => [d.date, d]));
  const months = [...new Set(o.days.map(d => d.date.slice(0, 7)))].sort();
  if (!st.month || !months.includes(st.month)) st.month = (st.sel && months.includes(st.sel.slice(0, 7))) ? st.sel.slice(0, 7) : months.at(-1) || new Date().toISOString().slice(0, 7);
  const scored = d => d.pnl != null;
  const mTot = k => o.monthVal ? o.monthVal(k) : o.days.filter(d => d.date.startsWith(k) && scored(d)).reduce((a, d) => a + d.pnl, 0);

  const draw = () => {
    const [y, mo] = st.month.split("-").map(Number), first = new Date(y, mo - 1, 1), start = new Date(first); start.setDate(1 - first.getDay());
    const years = [...new Set(months.map(k => k.slice(0, 4)))];
    const inM = o.days.filter(d => d.date.startsWith(st.month)), sc = inM.filter(scored), tot = sc.reduce((a, d) => a + d.pnl, 0), nT = inM.reduce((a, d) => a + d.n, 0);
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    let grid = `<thead><tr>${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => `<th>${d}</th>`).join("")}<th>Week</th></tr></thead><tbody>`;
    const cur = new Date(start);
    for (let w = 0; w < 6; w++) {
      if (w > 0 && cur.getMonth() !== mo - 1 && cur > first) break;
      let wp = 0, wn = 0, ws = 0; grid += "<tr>";
      for (let i = 0; i < 7; i++) {
        const k = iso(cur), x = byD.get(k), out = cur.getMonth() !== mo - 1, has = x && !out;
        if (has) { wn += x.n; if (scored(x)) { wp += x.pnl; ws++; } }
        const cls = has ? "has " + (scored(x) ? (x.pnl > 0 ? "g" : x.pnl < 0 ? "r" : "") : "") + (k === st.sel ? " sel" : "") : "";
        grid += `<td class="${out ? "out" : ""} ${cls}" ${has ? `data-d="${k}" tabindex="0"` : ""}><span class="d">${cur.getDate()}</span>${has ? (o.cellHtml ? o.cellHtml(x) : (scored(x) ? `<b class="num ${tone(x.pnl)}">${cellAmt(x.pnl)}</b>` : "") + `<small>${esc(x.note || `${x.n} trade${x.n === 1 ? "" : "s"}`)}</small>`) : ""}</td>`;
        cur.setDate(cur.getDate() + 1);
      }
      grid += `<td class="wk ${ws ? (wp > 0 ? "g" : wp < 0 ? "r" : "") : ""}"><span class="d">Week ${w + 1}</span>${ws ? `<b class="num ${tone(wp)}">${signed(wp)}</b><small>${wn} trade${wn === 1 ? "" : "s"}</small>` : ""}</td></tr>`;
    }
    const i = months.indexOf(st.month);
    host.innerHTML = `<div class="hd"><div>${o.title ? `<h2>${o.title}</h2>` : ""}<p>${o.monthHtml ? o.monthHtml(st.month) : `${sc.length ? `<span class="${tone(tot)}">${signed(tot)}</span> · ` : ""}${nT} trade${nT === 1 ? "" : "s"} · ${sc.filter(d => d.pnl > 0).length} of ${sc.length} days up`}</p></div>
      <div class="calnav"><button data-nav="-1" aria-label="Previous month" ${i <= 0 ? "disabled" : ""}>‹</button><b>${first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</b><button data-nav="1" aria-label="Next month" ${i < 0 || i >= months.length - 1 ? "disabled" : ""}>›</button></div></div>
      ${years.length > 1 ? `<div class="yrs">${years.map(v => `<button data-y="${v}" class="${+v === y ? "on" : ""}">${v}</button>`).join("")}</div>` : ""}
      ${months.length > 1 ? `<div class="mons2">${MON.map((n, j) => { const k = `${y}-${String(j + 1).padStart(2, "0")}`, has = months.includes(k), t = mTot(k);
        return `<button data-m="${k}" class="${k === st.month ? "on" : ""}" ${has ? "" : "disabled"}>${n}<b class="num ${has ? tone(t) : "muted"}">${has ? signed(t) : "—"}</b></button>`; }).join("")}</div>` : ""}
      <div class="tbl"><table class="v2cal">${grid}</tbody></table></div>
      ${o.dayHtml ? `<div class="dlist2">${(st.sel && o.dayHtml(st.sel)) || `<span class="muted">${esc(o.hint || "Click a shaded day to see its trades.")}</span>`}</div>` : ""}`;
  };
  const pickDay = k => { st.sel = k; if (o.onDay) o.onDay(k); draw(); };
  host.onclick = e => {
    const b = e.target.closest("button"), c = e.target.closest("td[data-d]");
    if (b && b.dataset.nav) { const i = months.indexOf(st.month) + +b.dataset.nav; if (months[i]) { st.month = months[i]; draw(); } }
    else if (b && b.dataset.y) { const ms = months.filter(k => k.startsWith(b.dataset.y)); st.month = ms.includes(b.dataset.y + st.month.slice(4)) ? b.dataset.y + st.month.slice(4) : ms.at(-1); draw(); }
    else if (b && b.dataset.m && !b.disabled) { st.month = b.dataset.m; draw(); }
    else if (c) pickDay(c.dataset.d);
  };
  host.onkeydown = e => { const c = e.target.closest("td[data-d]"); if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); pickDay(c.dataset.d); } };
  draw();
};

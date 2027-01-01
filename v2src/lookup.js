// ---- Lookup: any stock, any day in the last 2 years, fetched live from Massive with the user's own key.
// The key is stored only in this browser, encrypted with a passphrase (PBKDF2-SHA256 600k + AES-GCM, non-extractable
// CryptoKey). Unlocked, it lives only in this closure's memory, is sent only to api.massive.com in an Authorization
// header (never in a URL), and is never written to the page, the console or any file. The page's CSP blocks
// connections to any other host.
(() => {
  const root = document.getElementById("view-lk");
  if (!root) return;
  const $ = id => document.getElementById("lk-" + id);
  const API = "https://api.massive.com";
  const STORE = "v2-lookup-key";
  const ADVROOT = "https://prezpunisher.github.io/trade-advisor/";
  const DEFAULT_TICKERS = ["AAPL", "AMD", "HOOD", "INTC", "IWM", "META", "MSFT", "MSTR", "NFLX", "NOW", "ORCL", "PLTR", "QQQ", "SPY", "TSM", "WMT", "NVDA", "AMZN", "GOOGL", "TSLA", "AVGO", "JPM", "MRVL", "CRWV", "NBIS"];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = v => v == null || !isFinite(v) ? "—" : "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (v, d = 2) => v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + (v * 100).toFixed(d) + "%";
  const cls = v => v > 0 ? "pos" : v < 0 ? "neg" : "";
  const bigNum = v => v == null ? "—" : v >= 1e9 ? (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? (v / 1e3).toFixed(0) + "K" : String(Math.round(v));

  // ------------------------------------------------------------------ the key (memory only once unlocked)
  let apiKey = null;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u8 => btoa(String.fromCharCode(...u8));
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const stored = () => { try { const v = JSON.parse(localStorage.getItem(STORE) || "null"); return v && v.ct ? v : null; } catch (e) { return null; } };
  async function derive(pass, salt, iterations) {
    const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function saveKey(key, pass) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iterations = 600000;
    const k = await derive(pass, salt, iterations);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, enc.encode(key)));
    localStorage.setItem(STORE, JSON.stringify({ v: 1, iterations, salt: b64(salt), iv: b64(iv), ct: b64(ct) }));
  }
  async function unlockKey(pass) {
    const s = stored(); if (!s) throw new Error("no saved key");
    const k = await derive(pass, unb64(s.salt), s.iterations || 600000);
    return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(s.iv) }, k, unb64(s.ct)));
  }

  async function api(path, key = apiKey) {
    if (!key) throw new Error("locked");
    const res = await fetch(API + path, { headers: { Authorization: "Bearer " + key }, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
    if (res.status === 401) throw new Error("Massive didn't accept the key.");
    if (res.status === 403) throw new Error("That data isn't included in your Massive plan.");
    if (res.status === 429) throw new Error("Massive says too many requests. Wait a few seconds and search again.");
    if (!res.ok) throw new Error("Massive answered " + res.status + ".");
    return res.json();
  }

  // ------------------------------------------------------------------ time helpers (display in Central time)
  const CTF = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const ctOf = ms => { const p = Object.fromEntries(CTF.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, m: (+p.hour % 24) * 60 + +p.minute }; };
  const hm = m => { const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, "0"); return `${(h + 11) % 12 + 1}:${mm} ${h < 12 ? "am" : "pm"}`; };
  const REG_OPEN = 510, REG_CLOSE = 900;                  // 8:30 am – 3:00 pm CT
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const weekday = d => new Date(d + "T12:00:00Z").getUTCDay();
  const todayCT = () => ctOf(Date.now()).date;
  const niceDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const parseClock = t => { if (!t) return null; const m = String(t).match(/(\d{1,2}):(\d{2})/); if (!m) return null;
    let h = +m[1]; if (/pm/i.test(t) && h < 12) h += 12; else if (!/am|pm/i.test(t) && h < 7) h += 12; return h * 60 + +m[2]; };

  // ------------------------------------------------------------------ Daybook's own records (public files, loaded once)
  let records = null;
  const getJSON = u => fetch(u, { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null);
  async function loadRecords() {
    if (records) return records;
    const [status, live, cheap, tracking] = await Promise.all([getJSON("../status.json"), getJSON("../live_trades.json"),
      getJSON(ADVROOT + "cheap.json"), getJSON(ADVROOT + "tracking.json")]);
    records = { status, live, cheap, tracking };
    return records;
  }
  function eventsFor(t, d) {
    const out = [], r = records || {};
    const C = { real: "var(--accent)", paper: "var(--teal)", test: "var(--fg-2)", pick: "var(--warn)", adv: "var(--accent-2)" };
    let vix = null;
    for (const run of (r.status && r.status.runs) || []) {
      if (!run.time) continue;
      const at = ctOf(Date.parse(run.time)); if (at.date !== d) continue;
      if (run.vix != null && vix == null) vix = run.vix;
      if (run.kind !== "watchlist") continue;
      for (const p of run.picks || []) if (p.ticker === t)
        out.push({ m: at.m, c: C.pick, src: "Daybook pick", side: p.direction === "PUTS" ? "down" : "up", stock: p.price,
          text: `Daybook watchlist: ${p.direction === "PUTS" ? "puts" : "calls"} · ${p.contract || p.symbol || ""}` });
    }
    for (const x of (r.live && r.live.trades) || []) {
      if (x.ticker !== t) continue;
      const opt = `${x.type === "PUT" ? "put" : "call"} ${x.strike} exp ${x.expiry}`;
      if (x.date === d) out.push({ m: parseClock(x.buy_time), c: C.real, src: "Bot (real)", side: "buy",
        text: `Bot bought ${x.qty} × ${opt} at $${x.buy_price}${x.plan ? " · plan " + x.plan : ""}` });
      if ((x.sell_date || x.date) === d && x.sell_time) out.push({ m: parseClock(x.sell_time), c: C.real, src: "Bot (real)", side: "sell",
        text: `Bot sold at $${x.sell_price} · ${x.exit || ""} · P&L $${x.pnl}` });
    }
    const rowsOf = (rows, src, c) => { for (const x of rows || []) { if (x.ticker !== t || x.date !== d) continue;
      const what = `${src}${x.plan ? " · plan " + x.plan : ""}${x.bot ? " · bot's pick" : ""}`;
      const opt = x.symbol ? x.symbol : (x.dir || "").toLowerCase();
      if (x.entry_time) out.push({ m: parseClock(x.entry_time), c, src, side: "buy", text: `${what}: bought ${opt} at $${(+x.entry).toFixed(2)}` });
      if (x.exit_time) out.push({ m: parseClock(x.exit_time), c, src, side: "sell",
        text: `${what}: sold at $${(+x.exit).toFixed(2)} · ${x.why || ""} · ${x.pnl != null ? "P&L $" + Math.round(x.pnl) : pct(x.ret)}` }); } };
    rowsOf(r.cheap && r.cheap.live && r.cheap.live.rows, "Bot paper", C.paper);
    rowsOf(r.cheap && r.cheap.test && r.cheap.test.rows, "Bot backtest", C.test);
    for (const x of (r.tracking && r.tracking.rows) || []) {
      if (x.ticker !== t || x.date !== d) continue;
      const m = parseClock(x.signal || x.entry_time); if (m == null) continue;
      out.push({ m, c: C.adv, src: "Advisor", side: x.dir === "PUTS" ? "down" : "up",
        text: `Advisor plan ${x.plan} signal: ${(x.dir || "").toLowerCase()}${x.gap != null ? ` · gap ${x.gap.toFixed(1)}%` : ""}${x.no_data ? " · no option price" : ""}` });
    }
    return { events: out.filter(e => e.m != null).sort((a, b) => a.m - b.m), vix };
  }

  // ------------------------------------------------------------------ indicators
  const ema = (vals, n) => { const k = 2 / (n + 1); let e = null; return vals.map(v => (e = e == null ? v : v * k + e * (1 - k))); };
  function aggregate(bars, tf) {
    if (tf === 1) return bars.slice();
    const out = [];
    for (const b of bars) {
      const key = Math.floor((b.m - REG_OPEN) / tf);
      const last = out[out.length - 1];
      if (last && last.key === key) { last.h = Math.max(last.h, b.h); last.l = Math.min(last.l, b.l); last.c = b.c; last.v += b.v; last.pv += b.pv; last.t2 = b.t; }
      else out.push({ key, t: b.t, t2: b.t, m: REG_OPEN + key * tf, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, pv: b.pv });
    }
    return out;
  }

  // ------------------------------------------------------------------ state + search
  let S = null, tf = 5, ext = true, busy = 0;
  const msg = (html, kind = "") => { $("msg").innerHTML = html; $("msg").className = "lk-msg " + kind; $("msg").hidden = !html; };

  async function search(t, d, push = true) {
    t = (t || "").trim().toUpperCase(); d = (d || "").trim();
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(t)) return msg("Type a ticker like NVDA.", "warn");
    if (!/^\d{4}-\d\d-\d\d$/.test(d)) return msg("Pick a date.", "warn");
    if (d > todayCT()) return msg("That date hasn't happened yet.", "warn");
    if (d < addDays(todayCT(), -731)) return msg("Your Massive plan covers about the last 2 years. Pick a later date.", "warn");
    $("ticker").value = t; $("date").value = d;
    if (push) history.replaceState(null, "", `#lookup/${encodeURIComponent(t)}/${d}`);
    if (!apiKey) { showKeyPanel(); return msg("Unlock your Massive key first.", "warn"); }
    const my = ++busy;
    msg("Loading " + esc(t) + " for " + esc(niceDate(d)) + "…");
    $("out").hidden = true;
    try {
      const T = encodeURIComponent(t);
      const [mins, days, m15, news, info] = await Promise.all([
        api(`/v2/aggs/ticker/${T}/range/1/minute/${d}/${d}?adjusted=true&sort=asc&limit=50000`),
        api(`/v2/aggs/ticker/${T}/range/1/day/${addDays(d, -120)}/${d}?adjusted=true&sort=asc&limit=500`),
        api(`/v2/aggs/ticker/${T}/range/15/minute/${addDays(d, -14)}/${d}?adjusted=true&sort=asc&limit=50000`),
        api(`/v2/reference/news?ticker=${T}&published_utc.gte=${addDays(d, -1)}T21:00:00Z&published_utc.lte=${addDays(d, 1)}T02:00:00Z&order=asc&sort=published_utc&limit=50`).catch(() => null),
        api(`/v3/reference/tickers/${T}`).catch(() => null),
        loadRecords()]);
      if (my !== busy) return;
      const bars = (mins.results || []).map(b => { const c = ctOf(b.t); return { t: b.t, date: c.date, m: c.m, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0, pv: (b.vw || (b.h + b.l + b.c) / 3) * (b.v || 0) }; })
        .filter(b => b.date === d && b.m >= 180 && b.m < 1140);           // 3 am – 7 pm CT (drops overnight-session trades)
      const daily = (days.results || []).map(b => ({ date: ctOf(b.t + 12 * 3600e3).date, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }));
      if (!bars.some(b => b.m >= REG_OPEN && b.m < REG_CLOSE)) {
        const before = daily.filter(x => x.date < d).pop();
        msg(`No trading on ${esc(niceDate(d))}${weekday(d) % 6 === 0 ? " (weekend)" : " (market holiday or no trades)"}.` +
          (before ? ` <button class="lk-link" data-go="${esc(before.date)}">Go to ${esc(niceDate(before.date))}</button>` : ""), "warn");
        return;
      }
      S = build(t, d, bars, daily, m15.results || [], (news && news.results) || [], info && info.results);
      msg("");
      render();
    } catch (e) {
      if (my !== busy) return;
      msg(esc(e.message || "Something went wrong."), "neg");
    }
  }

  function build(t, d, bars, daily, m15, news, info) {
    const reg = bars.filter(b => b.m >= REG_OPEN && b.m < REG_CLOSE);
    const pre = bars.filter(b => b.m < REG_OPEN), post = bars.filter(b => b.m >= REG_CLOSE);
    const dayBar = daily.find(x => x.date === d), prior = daily.filter(x => x.date < d);
    const prev = prior[prior.length - 1];
    const O = dayBar ? dayBar.o : reg[0].o, C = dayBar ? dayBar.c : reg[reg.length - 1].c;
    const H = Math.max(...reg.map(b => b.h)), L = Math.min(...reg.map(b => b.l));
    const V = dayBar ? dayBar.v : reg.reduce((a, b) => a + b.v, 0);
    const hiBar = reg.reduce((a, b) => b.h > a.h ? b : a), loBar = reg.reduce((a, b) => b.l < a.l ? b : a);
    // 14-day ATR and 20/50-day averages from the days before
    const tr = prior.slice(-15).map((x, i, a) => i ? Math.max(x.h - x.l, Math.abs(x.h - a[i - 1].c), Math.abs(x.l - a[i - 1].c)) : null).filter(v => v != null);
    const atr = tr.length ? tr.reduce((a, b) => a + b, 0) / tr.length : null;
    const sma = n => prior.length >= n ? prior.slice(-n).reduce((a, x) => a + x.c, 0) / n : null;
    const s20 = sma(20), s50 = sma(50);
    const avgVol = prior.length >= 20 ? prior.slice(-20).reduce((a, x) => a + x.v, 0) / 20 : null;
    // the first 30 minutes
    const at30 = reg.filter(b => b.m < REG_OPEN + 30).pop();
    const first30 = at30 ? at30.c / O - 1 : null;
    const oc = C / O - 1, gap = prev ? O / prev.c - 1 : null, chg = prev ? C / prev.c - 1 : null;
    const pos = H > L ? (C - L) / (H - L) : 0.5;
    let label;
    if (Math.abs(oc) < 0.003 && (!atr || (H - L) < 0.8 * atr)) label = "Quiet range day";
    else if (oc > 0 && pos > 0.75 && (first30 ?? 0) >= 0) label = "Trend day up";
    else if (oc < 0 && pos < 0.25 && (first30 ?? 0) <= 0) label = "Trend day down";
    else if ((first30 ?? 0) < 0 && oc > 0) label = "Reversal up (sold early, bought later)";
    else if ((first30 ?? 0) > 0 && oc < 0) label = "Reversal down (bought early, sold later)";
    else label = oc > 0 ? "Up day, choppy" : "Down day, choppy";
    let gapNote = null;
    if (gap != null && Math.abs(gap) >= 0.002) gapNote = gap > 0 ? (L <= prev.c ? "gap up, filled" : "gap up, held") : (H >= prev.c ? "gap down, filled" : "gap down, held");
    // VWAP from the regular open
    let cpv = 0, cv = 0;
    const vwapByT = new Map();
    for (const b of reg) { cpv += b.pv; cv += b.v; vwapByT.set(b.t, cv ? cpv / cv : b.c); }
    const vwapClose = cv ? cpv / cv : null;
    // Daybook's 15m EMA50 (regular-hours candles)
    const r15 = m15.map(b => ({ ...ctOf(b.t), t: b.t, c: b.c })).filter(b => b.m >= REG_OPEN && b.m < REG_CLOSE);
    const e50 = ema(r15.map(b => b.c), 50);
    const ema15 = r15.map((b, i) => ({ date: b.date, m: b.m + 15, v: e50[i], c: b.c, warm: i >= 49 })).filter(x => x.date === d);
    const first15 = ema15.find(x => x.m === REG_OPEN + 15);
    const newsRows = news.map(n => {
      const ins = (n.insights || []).find(i => i.ticker === t);
      return { at: Date.parse(n.published_utc), title: n.title, url: n.article_url, pub: n.publisher && n.publisher.name,
        sentiment: ins && ins.sentiment, why: ins && ins.sentiment_reasoning };
    }).filter(n => n.title);
    const rec = eventsFor(t, d);
    return { t, d, bars, reg, pre, post, prev, O, H, L, C, V, hiBar, loBar, atr, s20, s50, avgVol, first30, oc, gap, chg, pos, label, gapNote,
      vwapByT, vwapClose, ema15, first15, news: newsRows, name: info && info.name, events: rec.events, vix: rec.vix };
  }

  // ------------------------------------------------------------------ render
  const tile = (k, v, c = "", sub = "") => `<div class="lk-tile"><div class="k">${esc(k)}</div><div class="v ${c}">${v}</div>${sub ? `<div class="s">${sub}</div>` : ""}</div>`;
  function render() {
    if (!S) return;
    const s = S;
    $("out").hidden = false;
    $("title").innerHTML = `${esc(s.name || s.t)} <span class="muted">· ${esc(s.t)}</span>`;
    $("when").textContent = niceDate(s.d);
    const preLast = s.pre.length ? s.pre[s.pre.length - 1] : null, postLast = s.post.length ? s.post[s.post.length - 1] : null;
    $("tiles").innerHTML = [
      tile("Open", money(s.O), "", s.gap != null ? `<span class="${cls(s.gap)}">${pct(s.gap)}</span> gap${s.gapNote ? " · " + esc(s.gapNote) : ""}` : ""),
      tile("High", money(s.H), "", "at " + hm(s.hiBar.m)),
      tile("Low", money(s.L), "", "at " + hm(s.loBar.m)),
      tile("Close", money(s.C), cls(s.chg), s.chg != null ? `<span class="${cls(s.chg)}">${pct(s.chg)}</span> vs prior close ${money(s.prev.c)}` : ""),
      tile("Volume", bigNum(s.V), "", s.avgVol ? `${(s.V / s.avgVol).toFixed(1)}× the 20-day average` : ""),
    ].join("");
    const rangeVs = s.atr ? (s.H - s.L) / s.atr : null;
    const trend = s.s20 && s.s50 ? (s.prev.c > s.s20 && s.prev.c > s.s50 ? "Above its 20- and 50-day averages" : s.prev.c < s.s20 && s.prev.c < s.s50 ? "Below its 20- and 50-day averages" : "Between its 20- and 50-day averages") : "Not enough history";
    const f15 = s.first15 && s.first15.warm ? (s.first15.c > s.first15.v ? "Above" : "Below") + ` (${money(s.first15.c)} vs ${money(s.first15.v)})` : "—";
    $("analysis").innerHTML = [
      ["What kind of day", `<b>${esc(s.label)}</b>`],
      ["Open to close", `<span class="${cls(s.oc)}">${pct(s.oc)}</span>`],
      ["First 30 minutes", s.first30 == null ? "—" : `<span class="${cls(s.first30)}">${pct(s.first30)}</span> (8:30–9:00)`],
      ["Day's range", `${money(s.H - s.L)}${rangeVs ? ` · ${rangeVs.toFixed(1)}× a normal day` : ""}`],
      ["Close within the range", `${Math.round(s.pos * 100)}% of the way up`],
      ["Close vs VWAP", s.vwapClose ? `${s.C >= s.vwapClose ? "Above" : "Below"} (VWAP ${money(s.vwapClose)})` : "—"],
      ["15m EMA50 at 8:45", f15],
      ["Daily trend going in", esc(trend)],
      ["Premarket", preLast ? `last ${money(preLast.c)}${s.prev ? ` · <span class="${cls(preLast.c / s.prev.c - 1)}">${pct(preLast.c / s.prev.c - 1)}</span>` : ""} · range ${money(Math.min(...s.pre.map(b => b.l)))}–${money(Math.max(...s.pre.map(b => b.h)))}` : "no trades"],
      ["After hours", postLast ? `last ${money(postLast.c)} · <span class="${cls(postLast.c / s.C - 1)}">${pct(postLast.c / s.C - 1)}</span> from the close` : "no trades"],
      ["VIX that morning", s.vix != null ? `${s.vix} <span class="muted">(recorded by Daybook)</span>` : `<span class="muted">not recorded that day</span>`],
    ].map(([k, v]) => `<div class="row"><span>${esc(k)}</span><span>${v}</span></div>`).join("");
    // Daybook events
    $("events").innerHTML = s.events.length
      ? s.events.map((e, i) => `<li><span class="num">${i + 1}</span><span class="dot" style="background:${e.c}"></span><span class="tm">${hm(e.m)}</span><span>${esc(e.text)}</span></li>`).join("")
      : `<li class="muted">Daybook, the bot and the Advisor had nothing on ${esc(s.t)} this day.</li>`;
    // news
    $("news").innerHTML = s.news.length ? s.news.map(n => {
      const c = ctOf(n.at), day = c.date === s.d ? "" : (c.date < s.d ? "day before, " : "next day, ");
      const safe = /^https:\/\//i.test(n.url || "") ? n.url : null;
      const sent = n.sentiment ? `<span class="lk-sent ${n.sentiment === "positive" ? "pos" : n.sentiment === "negative" ? "neg" : "muted"}" title="${esc(n.why || "")}">${esc(n.sentiment)}</span>` : "";
      return `<li><span class="tm">${esc(day)}${hm(c.m)}</span><span>${safe ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>` : esc(n.title)}
        <span class="muted"> · ${esc(n.pub || "")}</span> ${sent}</span></li>`; }).join("")
      : `<li class="muted">No news for ${esc(s.t)} from the evening before through this day.</li>`;
    draw();
  }

  // ------------------------------------------------------------------ chart (canvas, no outside code)
  let geo = null;
  function draw() {
    if (!S) return;
    const cv = $("chart"), box = cv.parentElement, css = getComputedStyle(root);
    const col = n => css.getPropertyValue(n).trim() || "#888";
    const W = box.clientWidth, Hh = window.innerWidth < 700 ? 320 : 430, dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = Hh * dpr; cv.style.height = Hh + "px";
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh);
    const src = ext ? S.bars : S.reg;
    const bars = aggregate(src, tf);
    if (!bars.length) return;
    const padR = 64, padT = 10, axisH = 20, volH = Math.round((Hh - axisH) * 0.2), priceH = Hh - axisH - volH - padT - 6;
    const n = bars.length, step = (W - padR - 8) / n, x = i => 4 + step * (i + 0.5);
    // lines on this timeframe
    let cpv = 0, cvv = 0;
    const vw = bars.map(b => { if (b.m < REG_OPEN || b.m >= REG_CLOSE) return null; cpv += b.pv; cvv += b.v; return cvv ? cpv / cvv : null; });
    const e20 = ema(bars.map(b => b.c), 20);
    const e50 = bars.map(b => { let v = null; for (const e of S.ema15) if (e.warm && e.m <= b.m + tf) v = e.v; return b.m >= REG_OPEN && b.m < REG_CLOSE ? v : null; });
    let lo = Math.min(...bars.map(b => b.l)), hi = Math.max(...bars.map(b => b.h));
    const pad = (hi - lo) * 0.06 || hi * 0.01; lo -= pad; hi += pad;
    const y = v => padT + (hi - v) / (hi - lo) * priceH;
    const vMax = Math.max(...bars.map(b => b.v)) || 1, vTop = padT + priceH + 6;
    // session shading
    g.fillStyle = col("--line"); g.globalAlpha = 0.45;
    bars.forEach((b, i) => { if (b.m < REG_OPEN || b.m >= REG_CLOSE) g.fillRect(x(i) - step / 2, padT, step + 0.5, priceH + volH + 6); });
    g.globalAlpha = 1;
    // grid + price axis
    g.strokeStyle = col("--line"); g.fillStyle = col("--fg-3"); g.lineWidth = 1; g.font = "11px Inter, system-ui, sans-serif"; g.textBaseline = "middle";
    const ticks = 5, raw = (hi - lo) / ticks, mag = Math.pow(10, Math.floor(Math.log10(raw))), nice = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw) || raw;
    for (let v = Math.ceil(lo / nice) * nice; v <= hi; v += nice) { const yy = Math.round(y(v)) + 0.5; g.beginPath(); g.moveTo(0, yy); g.lineTo(W - padR, yy); g.stroke(); g.fillText(v.toFixed(nice < 1 ? 2 : nice < 10 ? 1 : 0), W - padR + 6, yy); }
    // prior close
    if (S.prev && S.prev.c > lo && S.prev.c < hi) { g.setLineDash([4, 4]); g.strokeStyle = col("--fg-3"); g.beginPath(); g.moveTo(0, y(S.prev.c)); g.lineTo(W - padR, y(S.prev.c)); g.stroke(); g.setLineDash([]); }
    // time axis: every hour
    g.textBaseline = "alphabetic"; g.textAlign = "center";
    let lastH = null;
    bars.forEach((b, i) => { const h = Math.floor(b.m / 60); if (b.m % 60 < tf && h !== lastH && x(i) > 18 && x(i) < W - padR - 10 && (step > 3 || h % 2 === 0)) { lastH = h; g.fillText(hm(h * 60).replace(":00", ""), x(i), Hh - 5); } });
    g.textAlign = "left";
    // volume
    bars.forEach((b, i) => { g.fillStyle = b.c >= b.o ? col("--pos") : col("--neg"); g.globalAlpha = 0.35;
      const hh = b.v / vMax * volH; g.fillRect(x(i) - Math.max(step * 0.35, 0.5), vTop + volH - hh, Math.max(step * 0.7, 1), hh); });
    g.globalAlpha = 1;
    // candles
    const bw = Math.max(Math.min(step * 0.7, 14), 1);
    bars.forEach((b, i) => { const up = b.c >= b.o; g.strokeStyle = g.fillStyle = up ? col("--pos") : col("--neg");
      const xx = Math.round(x(i)) + 0.5; g.beginPath(); g.moveTo(xx, y(b.h)); g.lineTo(xx, y(b.l)); g.stroke();
      const top = y(Math.max(b.o, b.c)), hh = Math.max(Math.abs(y(b.o) - y(b.c)), 1); g.fillRect(x(i) - bw / 2, top, bw, hh); });
    // lines
    const line = (vals, c, w = 2, dash = []) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); let on = false;
      vals.forEach((v, i) => { if (v == null) { on = false; return; } const yy = y(v); if (on) g.lineTo(x(i), yy); else { g.moveTo(x(i), yy); on = true; } }); g.stroke(); g.setLineDash([]); g.lineWidth = 1; };
    g.save(); g.beginPath(); g.rect(0, padT, W - padR, priceH); g.clip();       // lines that leave the price range stop at its edge
    if ($("showVwap").checked) line(vw, col("--warn"));
    if ($("showE20").checked) line(e20, col("--accent-2"), 1.5);
    if ($("showE50").checked) line(e50, col("--accent"), 2, [6, 3]);
    g.restore();
    // Daybook markers
    const idxOf = m => { let k = -1; bars.forEach((b, i) => { if (b.m <= m) k = i; }); return k; };
    S.events.forEach((e, i) => { const k = idxOf(e.m); if (k < 0) return; const b = bars[k];
      const upMark = e.side === "buy" || e.side === "up", yy = upMark ? y(b.l) + 14 : y(b.h) - 14, xx = x(k);
      const c = e.c.startsWith("var(") ? col(e.c.slice(4, -1)) : e.c;
      g.fillStyle = c; g.strokeStyle = col("--bg"); g.lineWidth = 2; g.beginPath();
      if (upMark) { g.moveTo(xx, yy - 7); g.lineTo(xx - 6, yy + 4); g.lineTo(xx + 6, yy + 4); } else { g.moveTo(xx, yy + 7); g.lineTo(xx - 6, yy - 4); g.lineTo(xx + 6, yy - 4); }
      g.closePath(); g.stroke(); g.fill(); g.lineWidth = 1;
      g.fillStyle = col("--fg"); g.font = "600 10px Inter, system-ui, sans-serif"; g.textAlign = "center"; g.fillText(String(i + 1), xx, upMark ? yy + 16 : yy - 10); g.textAlign = "left"; g.font = "11px Inter, system-ui, sans-serif"; });
    geo = { bars, step, x, W, padR, padT, priceH, vw, e20, e50, Hh };
  }
  function hover(ev) {
    if (!geo || !S) return;
    const cv = $("chart"), r = cv.getBoundingClientRect(), px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
    const i = Math.max(0, Math.min(geo.bars.length - 1, Math.floor((px - 4) / geo.step)));
    const b = geo.bars[i], tip = $("tip"), cross = $("cross");
    cross.hidden = false; cross.style.left = geo.x(i) + "px"; cross.style.height = (geo.Hh - 20) + "px";
    const chg = S.prev ? b.c / S.prev.c - 1 : null;
    const sess = b.m < REG_OPEN ? "premarket" : b.m >= REG_CLOSE ? "after hours" : "";
    tip.innerHTML = `<b>${hm(b.m)}${tf > 1 ? "–" + hm(b.m + tf) : ""}</b> ${sess ? `<span class="muted">${sess}</span>` : ""}<br>
      O ${b.o.toFixed(2)} · H ${b.h.toFixed(2)} · L ${b.l.toFixed(2)} · C ${b.c.toFixed(2)}<br>
      Vol ${bigNum(b.v)}${chg != null ? ` · <span class="${cls(chg)}">${pct(chg)}</span> vs prior close` : ""}
      ${geo.vw[i] ? `<br><span class="muted">VWAP ${geo.vw[i].toFixed(2)}</span>` : ""}${geo.e50[i] ? ` <span class="muted">· 15m EMA50 ${geo.e50[i].toFixed(2)}</span>` : ""}`;
    tip.hidden = false;
    const tw = tip.offsetWidth, left = geo.x(i) + 14 + tw > r.width ? geo.x(i) - 14 - tw : geo.x(i) + 14;
    tip.style.left = Math.max(0, left) + "px"; tip.style.top = "8px";
  }
  function unhover() { $("tip").hidden = true; $("cross").hidden = true; }

  // ------------------------------------------------------------------ key panel
  function showKeyPanel() {
    const has = !!stored();
    $("keyNew").hidden = has; $("keyUnlock").hidden = !has || !!apiKey; $("keyOn").hidden = !apiKey;
    $("keyPanel").hidden = false;
    $("keyState").innerHTML = apiKey ? `<span class="pos">● Unlocked</span> for this visit` : has ? `<span class="warn">● Locked</span>` : `<span class="muted">● No key saved</span>`;
  }
  async function onSave(e) {
    e.preventDefault();
    const key = $("keyIn").value.trim(), p1 = $("pass1").value, p2 = $("pass2").value;
    if (!key) return keyMsg("Paste your Massive key.");
    if (p1.length < 8) return keyMsg("Use a passphrase of at least 8 characters.");
    if (p1 !== p2) return keyMsg("The two passphrases don't match.");
    keyMsg("Checking the key with Massive…", "");
    try { await api("/v3/reference/tickers/AAPL", key); } catch (err) { return keyMsg(err.message); }
    await saveKey(key, p1);
    apiKey = key;
    $("keyIn").value = $("pass1").value = $("pass2").value = "";
    keyMsg(""); showKeyPanel(); fromHash(true);
  }
  async function onUnlock(e) {
    e.preventDefault();
    const p = $("pass").value;
    keyMsg("Unlocking…", "");
    try { apiKey = await unlockKey(p); } catch (err) { apiKey = null; return keyMsg("Wrong passphrase."); }
    finally { $("pass").value = ""; }
    keyMsg(""); showKeyPanel(); fromHash(true);
  }
  function keyMsg(t, c = "neg") { $("keyMsg").textContent = t; $("keyMsg").className = "lk-keymsg " + c; }

  // ------------------------------------------------------------------ wiring
  function fromHash(run) {
    const h = (location.hash || "").slice(1).split("/");
    if (h[0] !== "lookup") return;
    const t = decodeURIComponent(h[1] || ""), d = h[2] || "";
    if (t) $("ticker").value = t.toUpperCase();
    if (d) $("date").value = d;
    if (run && t && d && apiKey && !(S && S.t === t.toUpperCase() && S.d === d)) search(t, d, false);
  }
  const shiftDay = async dir => {
    let d = $("date").value || todayCT();
    for (let i = 0; i < 7; i++) { d = addDays(d, dir); if (weekday(d) % 6 !== 0) break; }
    if (dir > 0 && d > todayCT()) return;
    search($("ticker").value, d);
  };
  $("date").max = todayCT(); $("date").min = addDays(todayCT(), -731);
  if (!$("date").value) { let d = todayCT(); while (weekday(d) % 6 === 0) d = addDays(d, -1); $("date").value = d; }
  $("form").addEventListener("submit", e => { e.preventDefault(); search($("ticker").value, $("date").value); });
  $("prev").onclick = () => shiftDay(-1); $("next").onclick = () => shiftDay(1);
  $("msg").addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) search($("ticker").value, b.dataset.go); });
  $("tfs").addEventListener("click", e => { const b = e.target.closest("button[data-tf]"); if (!b) return; tf = +b.dataset.tf;
    $("tfs").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); draw(); });
  $("ext").onchange = () => { ext = $("ext").checked; draw(); };
  ["showVwap", "showE20", "showE50"].forEach(id => $(id).onchange = draw);
  const cv = $("chart");
  cv.addEventListener("mousemove", hover); cv.addEventListener("mouseleave", unhover);
  cv.addEventListener("touchstart", hover, { passive: true }); cv.addEventListener("touchmove", hover, { passive: true }); cv.addEventListener("touchend", unhover);
  window.addEventListener("resize", () => { clearTimeout(draw.t); draw.t = setTimeout(draw, 120); });
  window.addEventListener("v2-theme", () => setTimeout(draw, 0));
  $("keyNew").addEventListener("submit", onSave);
  $("keyUnlock").addEventListener("submit", onUnlock);
  $("lock").onclick = () => { apiKey = null; showKeyPanel(); };
  $("forget").onclick = () => { if (!confirmForget()) return; try { localStorage.removeItem(STORE); } catch (e) {} apiKey = null; showKeyPanel(); };
  function confirmForget() {               // two-step button instead of a browser dialog
    const b = $("forget"); if (b.dataset.armed) { delete b.dataset.armed; b.textContent = "Forget key"; return true; }
    b.dataset.armed = "1"; b.textContent = "Click again to forget it"; setTimeout(() => { delete b.dataset.armed; b.textContent = "Forget key"; }, 4000); return false; }
  $("keyToggle").onclick = () => { const p = $("keyPanel"); p.hidden = !p.hidden; if (!p.hidden) showKeyPanel(); };
  // quick picks: the stocks the bot watches (strategy.json), else a default list
  (async () => { const st = await getJSON("https://raw.githubusercontent.com/prezpunisher/trade-advisor/main/strategy.json");
    const list = [...new Set([...(st && st.tickers) || DEFAULT_TICKERS, "NVDA", "AMZN", "GOOGL", "TSLA"])].slice(0, 25);
    $("picks").innerHTML = list.map(t => `<button type="button" data-t="${esc(t)}">${esc(t)}</button>`).join(""); })();
  $("picks").addEventListener("click", e => { const b = e.target.closest("button[data-t]"); if (b) search(b.dataset.t, $("date").value); });
  // the canvas has no width while its tab is hidden: redraw when the tab opens
  window.addEventListener("hashchange", () => { fromHash(true); if (!root.hidden) setTimeout(draw, 0); });
  showKeyPanel();
  fromHash(false);
})();

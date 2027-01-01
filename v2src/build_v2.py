"""Builds daybook/docs/v2/index.html: the new app shell + Overview, with the Daybook and Small account pages ported in
unchanged (same JS, same numbers), their element ids prefixed and their CSS scoped to their tab.

  python3 v2src/build_v2.py   -> writes docs/v2/index.html (rerun after editing index.html, small.html or anything in v2src/)
"""
import pathlib, re

DOCS = pathlib.Path(__file__).resolve().parent.parent / "docs"
HERE = pathlib.Path(__file__).resolve().parent


def between(s, a, b, start=0):
    i = s.index(a, start) + len(a)
    return s[i:s.index(b, i)]


def scope_css(css, scope, prefix=None):
    """Prefix every selector with `scope`; drop token blocks (:root, theme) and global element rules."""
    out, i, n = [], 0, len(css)
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    while i < n:
        j = css.find("{", i)
        if j < 0:
            break
        sel = css[i:j].strip()
        depth, k = 1, j + 1
        while depth and k < n:
            depth += {"{": 1, "}": -1}.get(css[k], 0)
            k += 1
        body = css[j + 1:k - 1]
        i = k
        if sel.startswith("@media"):
            if "prefers-color-scheme" in sel:
                continue                                    # old theme tokens: replaced by the new design's
            inner = scope_css(body, scope, prefix)
            if inner.strip():
                out.append(f"{sel} {{\n{inner}\n}}")
            continue
        if sel.startswith("@"):
            out.append(f"{sel} {{{body}}}")
            continue
        parts = []
        for s in sel.split(","):
            s = s.strip()
            if not s or s.startswith(":root") or s in ("*", "html", "body") or s.startswith("body"):
                continue
            s = re.sub(r"^main\b", "", s).strip()
            if prefix:
                s = re.sub(r"#([A-Za-z][\w-]*)", lambda m: f"#{prefix}-{m.group(1)}", s)
                if re.match(rf"#{prefix}-(chartModal|modal|tip)\b", s):  # popups live outside the tab, unscoped
                    parts.append(s); continue
            parts.append(f"{scope} {s}".strip() if s else scope)
        if parts:
            out.append(f"{', '.join(parts)} {{{body}}}")
    return "\n".join(out)


def port(file, prefix, drop_links=(), subs=()):
    src = (file if isinstance(file, pathlib.Path) else DOCS / file).read_text()
    css = between(src, "<style>", "</style>")
    html = between(src, "<main>", "</main>")
    after_main = src[src.index("</main>") + 7: src.index('<script src="ui.js">')]
    js = between(src, '<script src="ui.js"></script>\n<script>', "</script>")
    for pat in drop_links:
        html = re.sub(pat, "", html, flags=re.S)
    for pat, rep in subs:
        assert re.search(pat, html, flags=re.S), pat
        html = re.sub(pat, lambda m: rep, html, count=1, flags=re.S)
    html = html + after_main
    ids = set(re.findall(r'id="([A-Za-z0-9_-]+)"', html)) | set(re.findall(r'id="([A-Za-z0-9_-]+)"', js))
    html = re.sub(r'id="([A-Za-z0-9_-]+)"', lambda m: f'id="{prefix}-{m.group(1)}"', html)
    html = re.sub(r'aria-labelledby="([A-Za-z0-9_-]+)"', lambda m: f'aria-labelledby="{prefix}-{m.group(1)}"', html)
    # JS: the page's own $ helper, getElementById, #id selectors and id attributes inside its templates
    js = js.replace('const $ = id => document.getElementById(id);', f'const $ = id => document.getElementById("{prefix}-" + id);')
    js = re.sub(r'document\.getElementById\("([A-Za-z0-9_-]+)"\)', lambda m: f'document.getElementById("{prefix}-{m.group(1)}")', js)
    js = re.sub(r'(querySelector(?:All)?\(")#([A-Za-z0-9_-]+)', lambda m: f'{m.group(1)}#{prefix}-{m.group(2)}', js)
    js = re.sub(r'id="([A-Za-z0-9_-]+)"', lambda m: f'id="{prefix}-{m.group(1)}"' if m.group(1) in ids else m.group(0), js)
    js = re.sub(r'e\.target\.id === "([A-Za-z0-9_-]+)"', lambda m: f'e.target.id === "{prefix}-{m.group(1)}"', js)
    # data files live one folder up
    js = re.sub(r'fetch\("((?:status|no_trade|live_trades|research|portfolio|cci_2y)\.json)', r'fetch("../\1', js)
    js = js.replace('href="small.html"', 'href="#small"').replace('href="./"', 'href="#daybook"')
    return scope_css(css, f"#view-{prefix}", prefix), html, f"(() => {{\n{js}\n}})();"


db_css, db_html, db_js = port("index.html", "db", drop_links=[
    r'\s*<a class="btn" href="(research|portfolio|small|config)\.html">[^<]*</a>',
    r'\s*<a class="btn" href="https://prezpunisher\.github\.io/trade-advisor/"[^>]*>[^<]*</a>'])
# Small account = only what the bot really did: the live rules, its real trades and their calendar.
# Paper tracking and the 2-year test move, unchanged, to the "Paper & backtest" tab (same script, same numbers).
sm_css, sm_html, sm_js = port("small.html", "sm", drop_links=[
    r'\s*<a class="btn" href="(config|index)\.html">[^<]*</a>'],
    subs=[(r'<h2>Calendar <span class="meta">.*?</section>\s*',
           '<h2>Calendar <span class="meta">real trades only · click a day for its trades</span></h2>\n  <section class="card2" id="smCalHost"></section>\n\n  '),
          (r'<p class="sub">1 contract each.*?</p>',
           '<p class="sub">Only trades the bot actually placed in the Robinhood account. Paper tracking and the 2-year backtest are on <a href="#paper">Paper &amp; backtest</a>.</p>'),
          (r'<ol class="rules">.*?</ol>', '<ol class="rules" id="smRules"><li class="muted">Loading the live rules…</li></ol>'),
          (r'with the plan behind each · paper results are above', 'with the plan behind each')])
sm_js = sm_js.replace('calendar([...(t.rows || []).map(r => ({ ...r, src: "test" })), ...(live.rows || []).map(r => ({ ...r, src: "tracking" }))]);',
                      "/* the old calendar mixed paper and backtest; the tab now has a real-trades calendar */")
assert "/* the old calendar mixed" in sm_js
sm_css = sm_css.replace("#view-sm", ":is(#view-sm, #view-pb)")
# cut the paper sections out of the Small account tab
a = sm_html.index('<h2 id="sm-hLive">'); b = sm_html.index('<h2 id="sm-hReal">')
tracking, sm_html = sm_html[a:b], sm_html[:a] + sm_html[b:]
a = sm_html.index('<h2 id="sm-hRows">'); b = sm_html.index('<div id="sm-chartModal"')
paper_rest, sm_html = sm_html[a:b], sm_html[:a] + sm_html[b:]
# the option-price popup: out of the tab (so every tab can open it), reads both price folders, draws a target line
a = sm_html.index('<div id="sm-chartModal"'); modal, sm_html = sm_html[a:], sm_html[:a]
FETCH = 'try { cbCache[x.date] = cbCache[x.date] || await fetch(CBARS + x.date + ".json", { cache: "no-store" }).then(r => r.ok ? r.json() : {}); }'
assert FETCH in sm_js
sm_js = sm_js.replace(FETCH, 'try { cbCache[x.date] = cbCache[x.date] || await Promise.all([CBARS, CBARS.replace("cbars/", "bars/")].map(u => fetch(u + x.date + ".json", { cache: "no-store" }).then(r => r.ok ? r.json() : {}).catch(() => ({})))).then(([a, b]) => ({ ...b, ...a })); }')
STOP = 'if (x.stop != null) lines.push({ v: x.entry * (1 - x.stop), c: "var(--neg)", l: "Stop" });'
assert STOP in sm_js
sm_js = sm_js.replace(STOP, STOP + '\n  if (x.target != null) lines.push({ v: x.entry * (1 + x.target), c: "var(--pos)", l: "Target" });')
sm_js = sm_js.replace("async function showChart(x) {", "window.V2ShowChart = x => showChart(x);\nasync function showChart(x) {", 1)
# the Compare view marks every version (backtest, paper, live) that bought the same contract
DOTS = '${dot(toMin(x.entryTime), x.entry, "var(--text-primary)")}'
assert DOTS in sm_js
sm_js = sm_js.replace(DOTS, '${dot(toMin(x.entryTime), x.entry, x.mark ? x.mark.c : "var(--text-primary)")}${(x.extra || []).map(e => dot(toMin(e.entryTime), e.entry, e.c) + dot(toMin(e.exitTime), e.exit, e.c)).join("")}')
LEG = '`<span>● bought · ● sold${sameDay ? "" : " (sold on a later day, not on this chart)"}</span>'
assert LEG in sm_js
sm_js = sm_js.replace(LEG, '(x.mark ? [{ label: x.mark.label, c: x.mark.c }, ...(x.extra || [])].map(e => `<span style="color:${e.c}">● ${e.label}</span>`).join("") : "") + ' + LEG)
pb_html = ('<header><div><h1>Paper &amp; backtest</h1><p class="sub">Not real money. The bot\'s live rules on real option prices: paper tracking booked each day '
           'since Nov 23, and the same rules replayed over two years (backtest #10). What the bot really traded is on <a href="#small">Small account</a>.</p></div></header>\n  '
           + tracking + paper_rest)

# Daybook: Past days gets its own calendar (clicking a day picks it, same as the day buttons)
db_html = db_html.replace('<div id="db-days"></div>', '<section class="card2" id="db-daysCal"></section>\n  <div id="db-days"></div>', 1)
HOOK = 'UI.wire($("days"), "days");'
assert db_js.count(HOOK) == 1
db_js = db_js.replace(HOOK, HOOK + """
  V2Calendar($("daysCal"), { title: "Calendar", selected: pickedDay, onDay: d => { pickedDay = d; render(lastStatus); },
    days: infos.map(i => ({ date: i.d, pnl: i.s ? i.pnl : null, n: i.s ? i.kept.length : (i.w ? (i.w.picks || []).length : 0),
      note: i.s ? `${i.won}/${i.kept.length} won` : "not scored yet" })) });""")

# ---- stage 2: the Trade Advisor (from its own repo; its data files load from its site) and Automated Config
ADVROOT = "https://prezpunisher.github.io/trade-advisor/"
ta_css, ta_html, ta_js = port(DOCS.parent.parent / "trade-advisor" / "docs" / "index.html", "ta", drop_links=[
    r'\s*<a href="https://prezpunisher\.github\.io/daybook/"[^>]*>[^<]*</a>'])
QS = 'const $ = s => document.querySelector(s);'
assert QS in ta_js
ta_js = ta_js.replace(QS, 'const $ = s => document.querySelector(s.replace(/#([A-Za-z][\\w-]*)/g, "#ta-$1"));\nconst ADVROOT = "' + ADVROOT + '";')
ta_js = re.sub(r'fetch\((?=["`](?!https?:))', 'fetch(ADVROOT + ', ta_js)
ta_js = ta_js.replace("fetch(file,", "fetch(ADVROOT + file,")
assert not re.search(r'fetch\(["`](?!https?:)', ta_js)
a = ta_html.index('<div id="ta-modal"'); ta_pop, ta_html = ta_html[a:], ta_html[:a]
ta_css += "\n/* retired from the app: the 2-a-day small account and Better plans (their data stays) */\n#view-ta #ta-smallCard, #view-ta #ta-plansCard { display: none !important; }"
cf_css, cf_html, cf_js = port("config.html", "cf", drop_links=[r'\s*<div class="actions" style="margin:0"><a class="btn" href="small\.html">.*?</div>'])

shell = (HERE / "shell.html").read_text()
out = (shell.replace("/*__PORTED_CSS__*/", db_css + "\n" + sm_css + "\n" + ta_css + "\n" + cf_css)
            .replace("<!--__VIEW_DB__-->", db_html)
            .replace("<!--__VIEW_SM__-->", sm_html)
            .replace("<!--__VIEW_PB__-->", pb_html)
            .replace("<!--__VIEW_TA__-->", ta_html)
            .replace("<!--__VIEW_CF__-->", cf_html)
            .replace("<!--__VIEW_LK__-->", (HERE / "lookup.html").read_text())
            .replace("/*__LOOKUP_CSS__*/", (HERE / "lookup.css").read_text())
            .replace("/*__LOOKUP_JS__*/", (HERE / "lookup.js").read_text())
            .replace("<!--__MODAL__-->", modal + "\n" + ta_pop)
            .replace("/*__TRACKERS_JS__*/", (HERE / "trackers.js").read_text())
            .replace("/*__LEADERBOARD_JS__*/", (HERE / "leaderboard.js").read_text())
            .replace("/*__CALENDAR_JS__*/", (HERE / "calendar.js").read_text())
            .replace("/*__PORTED_JS__*/", db_js + "\n\n" + sm_js + "\n\n" + ta_js + "\n\n" + cf_js)
            .replace("/*__OVERVIEW_JS__*/", (HERE / "overview.js").read_text()))
(DOCS / "v2").mkdir(exist_ok=True)
(DOCS / "v2" / "index.html").write_text(out)
print("wrote", DOCS / "v2" / "index.html", len(out), "bytes")

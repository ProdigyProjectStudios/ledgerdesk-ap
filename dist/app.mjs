import {
  followNavigation,
  installWorkspaceMotion,
  prefersReducedMotion,
} from "./motion.mjs";
import {
  createIndex,
  answer,
  quality,
  vendorRows,
  matchState,
  counts,
  currency,
  CLASSES,
  STAGES,
  normalize,
} from "./agent.mjs";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  drawer = $("#drawer");
const navigation = document.querySelector('nav[aria-label="Workspace"]');
installWorkspaceMotion(main, navigation);
const paths = {
  spark:
    '<path d="M12 3c1 5 3 7 8 8-5 1-7 3-8 8-1-5-3-7-8-8 5-1 7-3 8-8Z"/><path d="m19 3 .7 2.3L22 6l-2.3.7L19 9l-.7-2.3L16 6l2.3-.7z"/>',
  download: '<path d="M12 3v11m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',

  desk: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 9v12"/>',
  files: '<path d="M4 5h6l2 3h8v11H4z"/><path d="M6 3h6l2 3"/>',
  flag: '<path d="M5 21V4m0 1c5-5 9 4 15-1v11c-6 5-10-4-15 1"/>',
  bars: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 16v-4m5 4V7m5 9v-6"/>',
  database:
    '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v13c0 4 16 4 16 0V5M4 11c0 4 16 4 16 0"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  chat: '<path d="M20 13a4 4 0 0 1-4 4H9l-5 4V7a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4z"/><path d="M8 8h8M8 12h5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  clip: '<path d="m8 12 6-6a4 4 0 0 1 6 6L10 22a6 6 0 0 1-8-8L13 3m-7 13 9-9"/>',
  pulse: '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
};
const icon = (k) =>
  '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">' +
  (paths[k] || "") +
  "</svg>";
document
  .querySelectorAll("[data-icon]")
  .forEach((e) => (e.innerHTML = icon(e.dataset.icon)));
const e = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
const fmt = (v) => Number(v).toLocaleString("en-GB");
const short = (d) =>
  d
    ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })
    : "No date";
const tag = (s) =>
  '<span class="tag ' +
  (s === "Final notice" || s === "unreadable"
    ? "final"
    : s === "Escalation" ||
        /uncertain|missing|partial|unlocated|unsupported|not processed/i.test(s)
      ? "warn"
      : s === "Located" || s === "read" || s === "Invoice"
        ? "good"
        : s === "Statement"
          ? "blue"
          : "") +
  '">' +
  e(s) +
  "</span>";
const btn = (label, action, value, cls = "plain") =>
  '<button type="button" class="' +
  cls +
  '" data-' +
  action +
  '="' +
  e(value) +
  '">' +
  label +
  "</button>";
const t = (heads, rows) =>
  rows.length
    ? '<div class="table-wrap"><table><thead><tr>' +
      heads.map((h) => '<th scope="col">' + e(h) + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows
        .map(
          (r, i) =>
            `<tr style="--order:${Math.min(i, 8)}">` +
            r.map((x) => "<td>" + x + "</td>").join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table></div>"
    : '<div class="empty">No matching records.</div>';
const names = {
  desk: "Investigation desk",
  evidence: "Evidence index",
  review: "Review queue",
  quality: "Quality report",
};
let index,
  view = "desk",
  current = null,
  history = [],
  context = {},
  page = 0,
  filter = "",
  category = "",
  drawerTrail = [],
  example = false;
const limit = 22;
function pageHead(title, sub) {
  return (
    '<div class="page-head"><div><h1>' +
    e(title) +
    "</h1><p>" +
    e(sub) +
    '</p></div><span class="date-chip">' +
    icon("calendar") +
    e(
      short(index.db.messages[0].date) +
        " – " +
        short(index.db.messages.at(-1).date) +
        " " +
        index.db.messages.at(-1).date.slice(0, 4),
    ) +
    "</span></div>"
  );
}
function head(title, sub, action = "") {
  return (
    '<div class="section-head"><div><h2>' +
    e(title) +
    "</h2>" +
    (sub ? "<p>" + e(sub) + "</p>" : "") +
    "</div>" +
    action +
    "</div>"
  );
}
function metric(label, val, glyph, to, series) {
  const peak = Math.max(1, ...series);
  const bars = series
    .map((n) => '<i style="--level:' + (n / peak).toFixed(3) + '"></i>')
    .join("");
  return `<button class="metric" data-go="${e(to)}"><span class="m-label"><span class="tile">${icon(glyph)}</span>${e(label)}</span><b>${fmt(val)}</b><span class="microchart" aria-hidden="true">${bars}</span></button>`;
}
function vendorTable(groups) {
  return t(
    ["Vendor", "Highest stage", "Chases"],
    groups.map((g) => {
      const initials = g.vendor
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w.charAt(0))
        .join("")
        .toUpperCase();
      const tone =
        [...g.vendor].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 5;
      const identity = `<span aria-hidden="true" class="monogram tone-${tone}">${e(initials)}</span><span>${e(g.vendor)}</span>`;
      return [
        btn(identity, "vendor", g.vendor, "plain vendor-name"),
        tag(g.stage),
        '<span class="num">' + fmt(g.count) + "</span>",
      ];
    }),
  );
}
function messageTable(ms) {
  return t(
    ["Message", "Classification", "Received"],
    ms.map((m) => [
      btn(
        '<span class="record">' +
          e(m.subject || "(no subject)") +
          "<small>" +
          e(m.vendor) +
          "</small></span>",
        "source",
        m.id,
      ),
      tag(m.type),
      short(m.date),
    ]),
  );
}
function chaseTable(ms) {
  return t(
    ["Chase evidence", "Invoice evidence", "Date"],
    ms.map((m) => [
      btn(
        '<span class="record">' +
          e(m.vendor) +
          "<small>" +
          e(m.subject) +
          "</small></span>",
        "source",
        m.id,
      ),
      tag(matchState(m)),
      short(m.date),
    ]),
  );
}
function documents(ds) {
  return t(
    ["Attachment", "Read status", "Type"],
    ds.map((d) => [
      btn(
        '<span class="record">' +
          e(d.name) +
          "<small>" +
          e(d.id) +
          "</small></span>",
        "source",
        d.id,
      ),
      tag(d.status),
      e(d.type),
    ]),
  );
}
function referenceTable(rows) {
  return t(
    ["Vendor / reference", "Chase", "Invoice source"],
    rows.map(({ m, x }) => [
      e(m.vendor) + '<small class="record code">' + e(x.ref) + "</small>",
      btn(e(short(m.date)), "source", m.id),
      x.m ? btn(e(x.timing || "Located"), "source", x.f || x.m) : tag(x.state),
    ]),
  );
}
function invoiceTable(rows) {
  return t(
    ["Invoice", "Total", "Due"],
    rows.map((r) => [
      btn(
        '<span class="record">' +
          e(r.f.number || "Unresolved number") +
          "<small>" +
          e(r.m.vendor) +
          "</small></span>",
        "source",
        r.doc || r.m.id,
      ),
      e(currency(r.f)),
      e(r.f.due || "—"),
    ]),
  );
}
function prompt(q, display = q) {
  return btn(e(display), "ask", q, "prompt");
}
function composer() {
  const located = index.db.messages
    .flatMap((m) => m.matches || [])
    .filter((x) => x.state === "Located");
  const trace = located.find((x) => x.ref === "INV00394331") || located[0];
  return `<section class="hero" aria-labelledby="ask-heading"><div aria-hidden="true" class="hero-art"></div><div class="hero-content">
    <h2 id="ask-heading">Ask the <em>inbox.</em></h2>
    <form class="composer" id="ask-form">${icon("spark")}<input id="question" aria-label="Ask a question about the inbox" maxlength="500" placeholder="Ask about a vendor, invoice or payment…" required autocomplete="off"><button class="primary" type="submit">Ask</button></form>
    <div class="prompts">${prompt("Which vendors sent final notices?", "Final notices")}${prompt("Which chases are missing invoice evidence?", "Unmatched chases")}${trace ? prompt("Trace invoice " + trace.ref, "Trace an invoice") : prompt("Show the largest invoices", "Largest invoices")}</div>
  </div></section>`;
}
function renderAnswer() {
  if (!current) return "";
  const a = current.result,
    slice = a.rows.slice(0, 10);
  let table =
    a.kind === "references"
      ? referenceTable(slice)
      : a.kind === "vendors"
        ? vendorTable(slice)
        : a.kind === "documents"
          ? documents(slice)
          : a.kind === "invoices"
            ? invoiceTable(slice)
            : a.rows.length &&
                a.rows.every((m) => m.type === "Payment reminder")
              ? chaseTable(slice)
              : slice.length
                ? messageTable(slice)
                : "";
  let timeline = "";
  if (a.trail?.length) {
    timeline =
      '<div class="case-trail">' +
      a.trail
        .map(
          (m) =>
            '<button data-source="' +
            e(m.id) +
            '"><span class="mini">' +
            e(short(m.date)) +
            "</span>" +
            tag(m.stage) +
            "<strong>" +
            e(m.subject) +
            '</strong><span class="trail-quote">' +
            e(m.quote) +
            '</span><span class="code">' +
            e(m.id) +
            "</span></button>",
        )
        .join("") +
      "</div>";
  }
  return (
    '<section class="card answer" aria-live="polite"><div class="answer-body"><div class="line-between"><div class="asked">You asked · ' +
    e(current.query) +
    "</div>" +
    '<button class="close" data-clear="1" aria-label="Clear conversation">' +
    icon("close") +
    "</button>" +
    "</div><h2>" +
    e(a.title) +
    "</h2><p>" +
    e(a.body) +
    "</p>" +
    timeline +
    (a.kind === "quality"
      ? btn("Open quality report", "go", "quality", "secondary spaced")
      : "") +
    "</div>" +
    table +
    (a.rows.length > 10
      ? '<div class="foot">Showing 10 of ' +
        fmt(a.total) +
        " results. " +
        btn("Explore results", "expand", "1") +
        "</div>"
      : "") +
    (history.length > 1
      ? '<div class="foot history">' +
        history
          .slice(-5, -1)
          .map((h, i) =>
            btn(e(h.query), "previous", history.indexOf(h), "chip"),
          )
          .join("") +
        "</div>"
      : "") +
    "</section>"
  );
}
function desk() {
  const ms = index.db.messages,
    g = index.groups,
    recent = [...ms]
      .reverse()
      .filter(
        (m) =>
          m.direct &&
          m.type === "Payment reminder" &&
          ["Final notice", "Escalation"].includes(m.stage),
      );
  const day = counts(
      ms
        .filter((m) => m.type === "Payment reminder" && m.direct)
        .map((m) => m.date),
    ),
    peak = Math.max(1, ...Object.values(day));
  const start = new Date(ms[0].date + "T00:00:00Z"),
    end = new Date(ms.at(-1).date + "T00:00:00Z"),
    bars = [];
  const dailyMetrics = new Map();
  for (const m of ms) {
    const entry = dailyMetrics.get(m.date) || {
      messages: 0,
      files: 0,
      vendors: new Set(),
    };
    entry.messages++;
    entry.files += m.files.length;
    if (
      m.direct &&
      m.type === "Payment reminder" &&
      m.vendor !== "Unresolved vendor"
    )
      entry.vendors.add(m.vendor);
    dailyMetrics.set(m.date, entry);
  }
  const series = [[], [], []];
  for (let x = +start; x <= +end; x += 86400000) {
    const iso = new Date(x).toISOString().slice(0, 10),
      v = day[iso] || 0;
    const dayTotals = dailyMetrics.get(iso);
    series[0].push(dayTotals?.messages || 0);
    series[1].push(dayTotals?.files || 0);
    series[2].push(dayTotals?.vendors.size || 0);
    bars.push(
      '<span title="' +
        iso +
        " · " +
        v +
        ' chases" style="height:' +
        Math.max(2, (100 * v) / peak) +
        '%"></span>',
    );
  }
  return (
    pageHead(
      names.desk,
      "Trace vendor chases back to the invoices behind them.",
    ) +
    composer() +
    renderAnswer() +
    '<div class="metrics">' +
    metric("Indexed messages", ms.length, "mail", "evidence", series[0]) +
    metric(
      "Attachment references",
      index.docs.length,
      "clip",
      "attachments",
      series[1],
    ) +
    metric("Vendors chasing payment", g.length, "pulse", "vendors", series[2]) +
    "</div>" +
    '<div class="columns"><section class="card">' +
    head(
      "Vendor watchlist",
      "Direct chases, ranked by the highest stage reached.",
      btn("View all", "go", "vendors", "link-btn"),
    ) +
    vendorTable(g.slice(0, 6)) +
    '<div class="activity-note"><div class="line-between"><b>Chase activity</b><span>Daily messages</span></div><div class="activity" role="img" aria-label="Daily direct payment chase volume. Peak ' +
    peak +
    ' messages.">' +
    bars.join("") +
    '</div><div class="line-between"><span>' +
    short(ms[0].date) +
    "</span><span>" +
    short(ms.at(-1).date) +
    '</span></div></div></section><section class="card">' +
    head("Recent escalations", "Latest notices from vendors.") +
    '<div class="feed">' +
    recent
      .slice(0, 4)
      .map(
        (m) =>
          '<button data-source="' +
          e(m.id) +
          '"><span class="line-between">' +
          tag(m.stage) +
          '<span class="mini">' +
          short(m.date) +
          '</span></span><span class="feed-title">' +
          e(m.vendor) +
          '</span><span class="mini">' +
          e(m.subject.slice(0, 85)) +
          "</span></button>",
      )
      .join("") +
    '</div></section></div><section class="card spaced">' +
    head(
      "Invoice reconciliation",
      "Inspect a chase and its supporting invoice side by side.",
      btn(
        "Check coverage",
        "ask",
        "What is the invoice match rate?",
        "link-btn",
      ),
    ) +
    "</section>"
  );
}
function reviewTable(ms) {
  return t(
    ["Message", "Review reason", "Date"],
    ms.map((m) => [
      btn(
        '<span class="record">' +
          e(m.subject || m.id) +
          "<small>" +
          e(m.vendor) +
          "</small></span>",
        "source",
        m.id,
      ),
      e(m.issues.join(" · ")),
      short(m.date),
    ]),
  );
}
// The distribution describes the whole view. Search and category filters act on the table below.
function distribution(base, review, docs, vendors) {
  const entries = Object.entries(
    counts(
      base.flatMap((row) =>
        review
          ? row.issues
          : [docs ? row.status : vendors ? row.stage : row.type],
      ),
    ),
  ).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return "";
  const title = review
    ? "Review flag occurrences"
    : docs
      ? "Attachment read status"
      : vendors
        ? "Highest chase stage"
        : "Message classifications";
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  const strip = entries
    .map(
      ([key, n], i) =>
        `<i class="hue-${i % 6}" style="flex:${n};--order:${Math.min(i, 8)}" title="${e(key)} · ${fmt(n)}"></i>`,
    )
    .join("");
  const legend = entries
    .slice(0, 4)
    .map(
      ([key, n], i) =>
        `<button class="dist-key hue-${i % 6}" data-slice="${e(key)}" aria-pressed="${category === key}"><i aria-hidden="true"></i>${e(key)} <b>${fmt(n)}</b></button>`,
    )
    .join("");
  return `<section class="distribution" aria-label="${e(title)}"><div class="dist-label">${e(title)}<span>${fmt(total)} total</span></div><div class="dist-strip" aria-hidden="true">${strip}</div><div class="dist-legend">${legend}</div></section>`;
}
function evidence() {
  const review = view === "review",
    vs = view === "vendors",
    docs = view === "attachments";
  const title = vs
    ? "Vendor watchlist"
    : docs
      ? "Attachment index"
      : names[view];
  const base = vs
    ? index.groups
    : docs
      ? index.docs
      : review
        ? [...index.db.messages].reverse().filter((m) => m.issues.length)
        : [...index.db.messages].reverse();
  const categories = vs
    ? STAGES
    : docs
      ? Object.keys(counts(index.docs.map((d) => d.status))).sort()
      : review
        ? [...new Set(base.flatMap((m) => m.issues))].sort()
        : CLASSES;
  const rows = base.filter(
    (m) =>
      (!filter ||
        normalize(
          [m.vendor, m.subject, m.name, m.id, ...(m.refs || [])].join(" "),
        ).includes(normalize(filter))) &&
      (!category ||
        (vs
          ? m.stage === category
          : docs
            ? m.status === category
            : review
              ? m.issues.includes(category)
              : m.type === category)),
  );
  const pages = Math.max(1, Math.ceil(rows.length / limit));
  page = Math.min(page, pages - 1);
  const sample = rows.slice(page * limit, (page + 1) * limit);
  return (
    pageHead(
      title,
      vs
        ? "Inspect each vendor’s payment chase history."
        : docs
          ? "Every file reference and its extraction outcome."
          : review
            ? "Inspect missing evidence and uncertain classifications."
            : "Search source messages by vendor, subject, invoice reference, or ID.",
    ) +
    distribution(base, review, docs, vs) +
    '<div class="toolbar"><input id="filter" placeholder="Search ' +
    (vs ? "vendors" : docs ? "attachments" : "messages") +
    '…" aria-label="Search records" value="' +
    e(filter) +
    '"><select id="category" aria-label="Filter records"><option value="">' +
    (review
      ? "All review reasons"
      : vs
        ? "All stages"
        : docs
          ? "All read statuses"
          : "All classifications") +
    "</option>" +
    categories
      .map(
        (c) =>
          "<option " +
          (c === category ? "selected" : "") +
          ">" +
          e(c) +
          "</option>",
      )
      .join("") +
    "</select>" +
    (!vs && !review
      ? btn(
          docs ? "Browse messages" : "Browse attachments",
          "go",
          docs ? "evidence" : "attachments",
          "secondary",
        )
      : "") +
    '</div><section class="card">' +
    head(
      fmt(rows.length) +
        " " +
        (vs ? "vendors" : docs ? "references" : "messages"),
      "",
    ) +
    (vs
      ? vendorTable(sample)
      : docs
        ? documents(sample)
        : review
          ? reviewTable(sample)
          : messageTable(sample)) +
    '<div class="pager"><span>Page ' +
    (page + 1) +
    " of " +
    pages +
    '</span><button data-page="-1" ' +
    (!page ? "disabled" : "") +
    '>Previous</button><button data-page="1" ' +
    (page + 1 >= pages ? "disabled" : "") +
    ">Next</button></div></section>"
  );
}
function qualityView() {
  const q = quality(index),
    ds = index.docs,
    total = ds.length,
    missing = q.statuses.missing || 0,
    scored = q.n ? Math.round((100 * q.correct) / q.n) : null,
    bench = index.db.fieldsEval;
  return (
    pageHead(
      "Quality report",
      "Measured performance, document coverage, and known gaps.",
    ) +
    '<div class="report-grid"><section class="card">' +
    head(
      "Message classification",
      "Independent assistant-labelled reference sample",
    ) +
    '<div class="pad"><div class="score-summary"><div class="big">' +
    (scored == null ? "—" : scored + "%") +
    "</div>" +
    (scored == null
      ? ""
      : `<span class="score-dial" style="--score:${scored}%" aria-hidden="true"></span>`) +
    "</div><p>" +
    q.correct +
    " of " +
    q.n +
    " message labels agree. Small classes carry more uncertainty.</p></div>" +
    t(
      ["Class", "Correct / actual", "Precision"],
      q.classes.map((c) => [
        e(c.k),
        c.hit + " / " + c.n,
        c.p ? Math.round((100 * c.hit) / c.p) + "%" : "—",
      ]),
    ) +
    '</section><section class="card">' +
    head("Attachment coverage", "Every SQL reference receives an outcome") +
    '<div class="pad"><div class="big">' +
    fmt(total - missing) +
    ' <small class="mini">files supplied</small></div>' +
    Object.entries(q.statuses)
      .sort((a, b) => b[1] - a[1])
      .map(
        ([s, n]) =>
          '<div class="bar-row"><span>' +
          e(s) +
          '</span><span class="bar"><i style="width:' +
          (100 * n) / total +
          '%"></i></span>' +
          btn(fmt(n), "status", s) +
          "</div>",
      )
      .join("") +
    '<p class="spaced">Partial extraction can mean a page or character limit was reached. Missing means the database references a file absent from the supplied archive.</p></div></section><section class="card">' +
    head("Invoice field checks", "Document-level evaluation") +
    '<div class="pad">' +
    (bench
      ? '<div class="big">' +
        bench.correct +
        " / " +
        bench.n +
        "</div><p>" +
        e(bench.description) +
        "</p>"
      : "<p>Field-level accuracy has not been measured for this snapshot. Each extracted value carries its source cue.</p>") +
    '</div></section><section class="card">' +
    head(
      "Model and operating cost",
      "Local processing and read-only query tools",
    ) +
    '<div class="pad"><p>' +
    fmt(index.db.model.seeds) +
    " signal-labelled examples trained a TF-IDF logistic regression fallback. " +
    fmt(index.db.model.inferred) +
    ' ambiguous messages went through the fallback. Low-confidence decisions enter the review queue.</p><p class="spaced">PDF, spreadsheet, and OCR extraction run locally. Chat queries incur no model API fees. Compute and hosting costs depend on your deployment.</p></div></section></div>' +
    (q.errors.length
      ? '<section class="card spaced">' +
        head(
          "Disagreements to inspect",
          "Reference label compared with the model’s decision.",
        ) +
        t(
          ["Source", "Reference", "Predicted"],
          q.errors.map(([id, a, b]) => [
            btn(e(index.byId[id]?.subject || id), "source", id),
            e(a),
            e(b),
          ]),
        ) +
        "</section>"
      : "")
  );
}
function render(motion = "still") {
  main.dataset.view = view;
  main.dataset.motion = motion;
  $("#top-view").textContent =
    names[view] ||
    { vendors: "Vendor watchlist", attachments: "Attachment index" }[view];
  document.querySelectorAll("nav button").forEach((b) => {
    const active =
      b.dataset.view ===
      (view === "vendors"
        ? "desk"
        : view === "attachments"
          ? "evidence"
          : view);
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  followNavigation(navigation);
  main.innerHTML =
    (example
      ? '<div class="muted-box" style="margin-bottom:15px">Sample workspace · fictional records. Import the assessment snapshot for full coverage.</div>'
      : "") +
    (view === "desk"
      ? desk()
      : view === "quality"
        ? qualityView()
        : evidence());
}
function fields(f) {
  if (!f) return "";
  const values = [
    ["Number", f.number],
    ["Invoice date", f.date],
    ["Due date", f.due],
    ["Total", f.total == null ? null : currency(f)],
    ["Vendor on file", f.vendor],
  ];
  return (
    '<dl class="field-grid">' +
    values
      .map(
        ([k, v]) =>
          "<dt>" + e(k) + "</dt><dd>" + e(v ?? "Unresolved") + "</dd>",
      )
      .join("") +
    "</dl>" +
    Object.entries(f.evidence || {})
      .map(
        ([k, v]) =>
          '<div class="evidence-lines"><b>' +
          e(k) +
          "</b> · " +
          e(v) +
          "</div>",
      )
      .join("")
  );
}
function file(d, open) {
  return (
    '<details class="file" ' +
    (open ? "open" : "") +
    "><summary>" +
    e(d.name) +
    " &nbsp;" +
    tag(d.status) +
    '</summary><div class="doc-why">' +
    e(d.type) +
    " · " +
    e(d.why) +
    " · " +
    e(d.method || "No reader") +
    " · " +
    e(d.id) +
    "</div>" +
    (d.reason ? '<p class="asset-note">' + e(d.reason) + "</p>" : "") +
    (d.invoices?.length
      ? d.invoices
          .map(
            (f, i) =>
              "<section><b>Invoice " +
              (i + 1) +
              "</b>" +
              fields(f) +
              "</section>",
          )
          .join("")
      : fields(d.fields)) +
    "</details>"
  );
}
function showSource(id, push = true) {
  const doc = index.db.docs[id],
    m = index.byId[doc?.m || id];
  if (!m) return;
  if (push) {
    if (!drawer.open) drawerTrail = [];
    drawerTrail.push(id);
  }
  const siblings = index.db.messages
    .filter((x) => x.thread === m.thread && x.id !== m.id)
    .slice(-10);
  $("#drawer-content").innerHTML =
    '<div class="drawer-head"><span>' +
    icon("files") +
    " &nbsp; Source evidence</span><span>" +
    (drawerTrail.length > 1
      ? btn("Back", "back", "1", "secondary") + " "
      : "") +
    '<button class="close" data-dismiss="1" aria-label="Close source panel">' +
    icon("close") +
    "</button>" +
    '</span></div><div class="drawer-main"><div class="tag-list">' +
    tag(m.type) +
    (m.stage ? tag(m.stage) : "") +
    '</div><h2 id="drawer-title">' +
    e(m.subject || "(no subject)") +
    '</h2><div class="mini">' +
    e(m.vendor) +
    " · " +
    e(m.date) +
    ' · <span class="code">' +
    e(m.id) +
    "</span></div><section><h3>Message evidence</h3><blockquote>" +
    e(m.quote || "No readable message body was supplied.") +
    '</blockquote><p class="asset-note">Classification basis · ' +
    e(m.why) +
    "</p></section>" +
    (m.type === "Payment reminder"
      ? '<section><h3>Invoice reconciliation</h3><div class="muted-box">' +
        (m.matches?.length
          ? m.matches
              .map(
                (x) =>
                  '<div class="line-between"><span>' +
                  e(x.ref) +
                  "</span>" +
                  (x.m
                    ? btn(
                        e(x.state) + " · " + e(x.timing || "inspect source"),
                        "source",
                        x.f || x.m,
                      )
                    : tag(x.state)) +
                  "</div>",
              )
              .join("")
          : "No explicit invoice reference was extracted. The invoice’s presence is unresolved.") +
        "</div></section>"
      : "") +
    (m.fields
      ? "<section><h3>Fields from the message</h3>" +
        fields(m.fields) +
        "</section>"
      : "") +
    (m.files.length
      ? "<section><h3>Attachments (" +
        m.files.length +
        ")</h3>" +
        m.files.map((f) => file(index.db.docs[f], f === id)).join("") +
        "</section>"
      : "") +
    (m.issues.length
      ? '<section><h3>Review flags</h3><div class="tag-list">' +
        m.issues.map(tag).join("") +
        "</div></section>"
      : "") +
    (siblings.length
      ? "<section><h3>Related thread messages</h3>" +
        siblings
          .map(
            (s) =>
              "<div>" +
              btn(e(s.date + " · " + s.subject), "source", s.id) +
              "</div>",
          )
          .join("") +
        "</section>"
      : "") +
    "</div>";
  if (!drawer.open) drawer.showModal();
  drawer.scrollTop = 0;
  if (doc)
    drawer.querySelector("details[open]")?.scrollIntoView({ block: "nearest" });
}
function navigate(v, selectedCategory = "") {
  view = v;
  filter = "";
  category = selectedCategory;
  page = 0;
  render("scene");
  window.scrollTo(0, 0);
}
function ask(q) {
  if (!q.trim()) return;
  const result = answer(index, q, context);
  context = result.context || {};
  current = { query: q, result };
  history.push(current);
  if (history.length > 18) history.shift();
  view = "desk";
  render("answer");
  $(".answer")?.scrollIntoView({
    behavior: prefersReducedMotion() ? "instant" : "smooth",
    block: "nearest",
  });
  if (result.open) showSource(result.open);
}
document.addEventListener("submit", (ev) => {
  if (ev.target.id === "ask-form") {
    ev.preventDefault();
    ask($("#question").value);
  }
});
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("button");
  if (!b || !index) return;
  const a = b.dataset;
  if (a.view || a.go) navigate(a.view || a.go);
  else if (a.vendor) {
    if (drawer.open) drawer.close();
    ask("Show the payment chase history for " + a.vendor);
  } else if (a.ask) ask(a.ask);
  else if (a.source) showSource(a.source);
  else if (a.dismiss) drawer.close();
  else if (a.back) {
    drawerTrail.pop();
    showSource(drawerTrail.at(-1), false);
  } else if (a.status) {
    navigate("attachments", a.status);
  } else if (a.slice) {
    category = category === a.slice ? "" : a.slice;
    page = 0;
    render("results");
    [...main.querySelectorAll("[data-slice]")]
      .find((key) => key.dataset.slice === a.slice)
      ?.focus({ preventScroll: true });
  } else if (a.clear) {
    current = null;
    context = {};
    history = [];
    render();
  } else if (a.previous !== undefined) {
    current = history[Number(a.previous)];
    context = current.result.context;
    render("answer");
  } else if (a.page) {
    page += Number(a.page);
    render("results");
  } else if (a.expand) {
    const { rows, kind } = current.result;
    $("#drawer-content").innerHTML =
      '<div class="drawer-head"><h2 id="drawer-title">' +
      e(current.result.title) +
      "</h2>" +
      '<button class="close" data-dismiss="1" aria-label="Close source panel">' +
      icon("close") +
      "</button>" +
      '</div><div class="pad"><p class="mini">Top ' +
      rows.length +
      " returned results</p></div>" +
      (kind === "references"
        ? referenceTable(rows)
        : kind === "vendors"
          ? vendorTable(rows)
          : kind === "documents"
            ? documents(rows)
            : kind === "invoices"
              ? invoiceTable(rows)
              : messageTable(rows));
    drawerTrail = [];
    drawer.showModal();
  }
});
drawer.addEventListener("click", (ev) => {
  if (ev.target === drawer) {
    const r = drawer.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right) drawer.close();
  }
});
document.addEventListener("input", (ev) => {
  if (ev.target.id === "filter") {
    filter = ev.target.value;
    page = 0;
    render();
    const f = $("#filter");
    f.focus();
    f.setSelectionRange(filter.length, filter.length);
  }
});
document.addEventListener("change", (ev) => {
  if (ev.target.id === "category") {
    category = ev.target.value;
    page = 0;
    render("results");
    $("#category").focus({ preventScroll: true });
  }
});
try {
  let db;
  const r = await fetch("./corpus.json.gz");
  if (r.ok && !r.headers.get("content-type")?.includes("text/html")) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes[0] === 31 && bytes[1] === 139)
      db = await new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).json();
    else db = JSON.parse(new TextDecoder().decode(bytes));
  } else if (
    r.status === 404 ||
    r.headers.get("content-type")?.includes("text/html")
  ) {
    const demo = await fetch("./sample.json");
    if (!demo.ok) throw new Error("Snapshot unavailable");
    db = await demo.json();
    example = true;
  } else throw new Error("Source index returned HTTP " + r.status);
  if (!db.messages?.length)
    throw new Error("The evidence index contains no messages");
  index = createIndex(db);
  fetch("./ledgerdesk-source.zip", { method: "HEAD" })
    .then((r) => {
      if (r.ok && !r.headers.get("content-type")?.includes("text/html"))
        $("#source-download").hidden = false;
    })
    .catch(() => {});
  $("#rail-date").textContent =
    short(db.messages[0].date) +
    " – " +
    short(db.messages.at(-1).date) +
    " " +
    db.messages.at(-1).date.slice(0, 4);
  render("scene");
} catch (err) {
  main.innerHTML =
    '<div class="card pad"><h2>Could not open the evidence index</h2><p>' +
    e(err.message) +
    '</p><button class="secondary spaced" id="retry">Retry</button></div>';
  $("#retry").onclick = () => location.reload();
}

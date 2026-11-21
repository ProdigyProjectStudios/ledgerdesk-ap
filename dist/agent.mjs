// Query tools operate solely on the indexed snapshot. An answer always carries its source IDs.
export const CLASSES = [
  "Invoice",
  "Statement",
  "Payment reminder",
  "Remittance",
  "Other",
];
export const STAGES = ["Final notice", "Escalation", "Reminder"];
const stop = new Set(
  "who what which when where how the is are a an about show me of in for to my each some please that and did us our list give get can you does many by have has with invoice invoices vendor vendors message messages inbox email emails payment payments find from was were on this these it them those all much their any tell do".split(
    " ",
  ),
);
export const normalize = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const tokens = (s) =>
  normalize(s)
    .split(" ")
    .filter((w) => w && !stop.has(w));
const counts = (rows) => {
  const result = {};
  for (const key of rows) result[key] = (result[key] || 0) + 1;
  return result;
};
const number = (n) => n.toLocaleString("en-GB");
const currency = (f) =>
  f?.total == null
    ? "Unknown amount"
    : f.currency
      ? new Intl.NumberFormat("en-GB", {
          style: "currency",
          currency: f.currency,
        }).format(f.total)
      : number(f.total) + " (currency unknown)";
export { currency, counts };
const rank = (s) => ({ "Final notice": 3, Escalation: 2, Reminder: 1 })[s] || 0;
const directChase = (m) => m.type === "Payment reminder" && m.direct;
export const matchState = (m) => {
  if (!m.matches?.length) return "No reference";
  const found = m.matches.filter((x) => x.state === "Located").length;
  return found === m.matches.length
    ? "Located"
    : found
      ? "Partial match"
      : m.matches.some((x) => x.state === "Vendor conflict")
        ? "Vendor conflict"
        : "No source located";
};
export function vendorRows(messages) {
  const groups = new Map();
  for (const m of messages.filter(directChase)) {
    if (m.vendor === "Unresolved vendor") continue;
    const g = groups.get(m.vendor) || {
      vendor: m.vendor,
      stage: "Reminder",
      count: 0,
      located: 0,
      open: 0,
      latest: "",
      id: m.id,
    };
    g.count++;
    if (
      rank(m.stage) > rank(g.stage) ||
      (rank(m.stage) === rank(g.stage) && m.date >= g.latest)
    ) {
      g.stage = m.stage;
      g.id = m.id;
    }
    g.latest = g.latest > m.date ? g.latest : m.date;
    if (matchState(m) === "Located") g.located++;
    else g.open++;
    groups.set(m.vendor, g);
  }
  return [...groups.values()].sort(
    (a, b) =>
      rank(b.stage) - rank(a.stage) ||
      b.count - a.count ||
      a.vendor.localeCompare(b.vendor),
  );
}
function documentRows(m, db) {
  const found = m.files
    .map((id) => db.docs[id])
    .filter((d) => d?.type === "Invoice");
  if (found.length)
    return found.flatMap((d) =>
      (d.invoices || [d.fields || {}]).map((f) => ({ m, f, doc: d.id })),
    );
  return m.type === "Invoice" ? [{ m, f: m.fields || {}, doc: null }] : [];
}
export function createIndex(db) {
  const byId = Object.fromEntries(db.messages.map((m) => [m.id, m]));
  const vendors = [...new Set(db.messages.map((m) => m.vendor))].filter(
    (x) => x !== "Unresolved vendor",
  );
  const aliases = vendors
    .map((v) => [normalize(v), v])
    .sort((a, b) => b[0].length - a[0].length);
  for (const [s, v] of [
    ["fpl", "Florida Power & Light"],
    ["jetty", "Jetty Extracts"],
    ["claybourneco", "Claybourne"],
    ["ci distribution", "Claybourne"],
    ["punch", "Punch Distribution"],
    ["mammoth", "Mammoth Distribution"],
  ]) {
    if (vendors.includes(v)) aliases.push([s, v]);
  }
  const docs = Object.values(db.docs);
  const invoices = db.messages.flatMap((m) => documentRows(m, db));
  const records = new Map(),
    freqs = new Map();
  for (const m of db.messages) {
    const text = [
      m.subject,
      m.subject,
      m.vendor,
      m.vendor,
      m.quote,
      ...m.refs,
      ...m.files.map((f) => db.docs[f]?.name || ""),
    ].join(" ");
    const terms = counts(tokens(text));
    records.set(m.id, terms);
    for (const t of Object.keys(terms)) freqs.set(t, (freqs.get(t) || 0) + 1);
  }
  let semantic = null;
  if (db.semantic) {
    const s = db.semantic,
      bytes = (x) =>
        new Int8Array(Uint8Array.from(atob(x), (c) => c.charCodeAt(0)).buffer);
    semantic = {
      dim: s.dim,
      docs: bytes(s.docs),
      terms: bytes(s.terms),
      idf: s.idf,
      words: new Map(s.words.map((w, i) => [w, i])),
      indices: new Map(db.messages.map((m, i) => [m.id, i])),
    };
  }
  return {
    db,
    byId,
    docs,
    aliases,
    invoices,
    records,
    freqs,
    semantic,
    groups: vendorRows(db.messages),
  };
}
export function quality(index) {
  const rows = index.db.eval || [];
  const correct = rows.filter(([, a, b]) => a === b).length;
  return {
    correct,
    n: rows.length,
    classes: CLASSES.map((k) => {
      const actual = rows.filter((r) => r[1] === k),
        predicted = rows.filter((r) => r[2] === k);
      return {
        k,
        n: actual.length,
        p: predicted.length,
        hit: actual.filter((r) => r[2] === k).length,
      };
    }),
    statuses: counts(index.docs.map((d) => d.status)),
    categories: counts(index.db.messages.map((m) => m.type)),
    errors: rows.filter(([, a, b]) => a !== b),
  };
}
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
function dates(query) {
  const found = [];
  for (const m of query.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g))
    found.push([m.index, m[1]]);
  for (const m of query.matchAll(
    /\b(?:(\d{1,2})(?:st|nd|rd|th)?\s+)?(aug(?:ust)?|sep(?:t(?:ember)?)?|sept(?:ember)?|oct(?:ober)?|nov(?:ember)?)(?:\s+(\d{1,2})(?:st|nd|rd|th)?\b)?/gi,
  )) {
    const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1,
      day = m[1] || m[3];
    if (day)
      found.push([
        m.index,
        "2026-" + String(month).padStart(2, "0") + "-" + day.padStart(2, "0"),
      ]);
    else if (month)
      found.push([m.index, "2026-" + String(month).padStart(2, "0")]);
  }
  found.sort((a, b) => a[0] - b[0]);
  if (!found.length) return null;
  const lo = found[0][1],
    hi = found.at(-1)[1],
    prefix = query.slice(0, found[0][0]);
  if (/before\s*$/i.test(prefix)) return (d) => d < lo;
  if (/after\s*$/i.test(prefix)) return (d) => d.slice(0, lo.length) > lo;
  if (/since|from/i.test(prefix) && found.length === 1) return (d) => d >= lo;
  if (/until|through|on or before/i.test(prefix) && found.length === 1)
    return (d) => d.slice(0, hi.length) <= hi;
  return (d) => d >= lo && d.slice(0, hi.length) <= hi;
}
function lookup(index, query, pool) {
  const words = tokens(query),
    sem = index.semantic;
  const vector = new Float64Array(sem?.dim || 0);
  if (sem) {
    for (const word of words) {
      const token = sem.words.get(word);
      if (token === undefined) continue;
      for (let j = 0; j < sem.dim; j++)
        vector[j] += sem.idf[token] * sem.terms[token * sem.dim + j];
    }
  }
  const magnitude = Math.hypot(...vector);
  return pool
    .map((m) => {
      const terms = index.records.get(m.id);
      let score = 0;
      for (const t of words)
        if (terms[t])
          score +=
            Math.log(1 + index.db.messages.length / (1 + index.freqs.get(t))) *
            (1 + Math.log(terms[t]));
      if (magnitude) {
        const offset = sem.indices.get(m.id) * sem.dim;
        let dot = 0;
        for (let j = 0; j < sem.dim; j++)
          dot += sem.docs[offset + j] * vector[j];
        const similarity = dot / (127 * magnitude);
        if (similarity > 0.48 || score > 0)
          score += 4 * Math.max(0, similarity);
      }
      return [m, score];
    })
    .filter((x) => x[1] > 0)
    .sort((a, b) => b[1] - a[1] || b[0].date.localeCompare(a[0].date))
    .map((x) => x[0]);
}
function dedupeInvoices(rows) {
  const result = new Map();
  for (const r of rows) {
    const key =
      r.f.number && r.m.vendor !== "Unresolved vendor"
        ? [r.m.vendor, normalize(r.f.number), r.f.currency, r.f.total].join("|")
        : r.doc || r.m.id;
    if (!result.has(key)) result.set(key, r);
  }
  return [...result.values()];
}
export function answer(index, question, prior = {}) {
  const q = question.trim(),
    n = normalize(q),
    padded = " " + n + " ";
  const all = index.db.messages,
    latest = [...all].reverse();
  let vendor = index.aliases.find(
    ([a]) => a.length > 1 && padded.includes(" " + a + " "),
  )?.[1];
  const follow =
    /\b(they|them|their|those|that vendor|that invoice|same vendor|what about|and which|its|it|that one|tell me more|how much was|when was)\b/i.test(
      q,
    );
  if (!vendor && follow) vendor = prior.vendor;
  const date = dates(q);
  let pool = latest.filter(
    (m) => (!vendor || m.vendor === vendor) && (!date || date(m.date)),
  );
  const suffix = vendor ? " for " + vendor : "";
  const ctx = { vendor };
  const result = (title, body, rows = [], kind = "messages", extra = {}) => ({
    title,
    body,
    rows: rows.slice(0, 100),
    total: rows.length,
    kind,
    context: ctx,
    ...extra,
  });
  const exact = q.match(/\b(?:msg|fil)_[a-z0-9]+\b/i);
  if (exact) {
    const id = exact[0].toLowerCase(),
      m = index.byId[id] || index.byId[index.db.docs[id]?.m];
    return m
      ? result(
          m.subject,
          m.why + ". Open the source for extracted fields and attachments.",
          [m],
          "messages",
          { context: { vendor: m.vendor }, open: id },
        )
      : result(
          "Source ID not found",
          "This source ID does not occur in the indexed snapshot.",
        );
  }
  if (
    /accuracy|accurate|quality|reliable|precision|recall|evaluat|how sure|ground truth|confidence|tested/i.test(
      q,
    )
  ) {
    const v = quality(index);
    return result(
      "Classification quality",
      v.n
        ? number(v.correct) +
            " of " +
            v.n +
            " independently assistant-labelled messages matched (" +
            Math.round((100 * v.correct) / v.n) +
            "%). This measures message classification. Extraction and invoice matching have separate coverage and checks."
        : "No labelled evaluation sample was loaded.",
      v.errors.map((r) => index.byId[r[0]]).filter(Boolean),
      "quality",
    );
  }
  if (
    /model|how (does|do) (this|you|it) work|cost to|run cost|privacy/i.test(q)
  )
    return result(
      "How answers are produced",
      "Document headings and message signals provide first-pass labels. A local TF-IDF logistic regression model classifies ambiguous messages. Read-only query tools count, rank and retrieve sources from the resulting index. Questions incur zero external model calls.",
    );
  const requestedRef =
    (q.match(
      /\b(?:INV[-_#]?\d{3,}|(?:PO|CA|EAZ)[-_]?\d{4,}|[A-Z]{2,8}\d{4,}|\d{5,})\b/i,
    ) || [])[0] ||
    (follow && !index.aliases.some(([a]) => padded.includes(" " + a + " "))
      ? prior.ref
      : null);
  if (requestedRef) {
    const target = normalize(requestedRef).replaceAll(" ", "");
    const eq = (s) => normalize(s).replaceAll(" ", "") === target;
    const rows = pool.filter(
      (m) =>
        m.refs.some(eq) ||
        eq(m.fields?.number) ||
        m.files.some((f) =>
          (index.db.docs[f]?.invoices || [index.db.docs[f]?.fields]).some((r) =>
            eq(r?.number),
          ),
        ) ||
        m.subject.toUpperCase().includes(requestedRef.toUpperCase()),
    );
    const inv = rows
      .flatMap((m) => documentRows(m, index.db))
      .filter((r) => eq(r.f.number));
    const chaseRows = rows
      .filter(directChase)
      .sort((a, b) => a.date.localeCompare(b.date));
    const states = rows.flatMap((m) =>
      (m.matches || []).filter((x) => eq(x.ref)).map((x) => x.state),
    );
    return result(
      "Reference " + requestedRef.toUpperCase(),
      number(rows.length) +
        " matching messages. " +
        (inv.length
          ? "An invoice source carries this exact number."
          : states.includes("Located")
            ? "A vendor-matched invoice source was located."
            : "An original invoice with that extracted number has not been verified.") +
        (inv.length && inv[0].f.total != null
          ? " The extracted invoice total is " +
            currency(inv[0].f) +
            (inv[0].f.due ? ", due " + inv[0].f.due : "") +
            "."
          : "") +
        (chaseRows.length
          ? " Direct vendor correspondence runs from " +
            chaseRows[0].date +
            " to " +
            chaseRows.at(-1).date +
            "; the highest stage is " +
            STAGES.find((s) =>
              chaseRows.some((m) => m.stage === s),
            ).toLowerCase() +
            "."
          : ""),
      rows,
      "messages",
      {
        trail: chaseRows.slice(0, 4),
        context: {
          ref: requestedRef,
          vendor: vendor || chaseRows[0]?.vendor || rows[0]?.vendor,
        },
      },
    );
  }
  if (
    /attachment|unreadable|unsupported|scan(?:ned)?|ocr|missing file|files? (?:failed|missing)/i.test(
      q,
    ) &&
    !/invoice.*(?:missing|locat)|which vendors/.test(n)
  ) {
    let ds =
      vendor || date
        ? pool.flatMap((m) => m.files.map((id) => index.db.docs[id]))
        : index.docs;
    let label = "";
    if (/missing|absent|not supplied/i.test(q)) label = "missing";
    else if (/unreadable|failed/i.test(q)) label = "unreadable";
    else if (/unsupported/i.test(q)) label = "unsupported";
    else if (/partial/i.test(q)) label = "partial";
    if (label) ds = ds.filter((d) => d.status === label);
    else if (/ocr/i.test(q)) ds = ds.filter((d) => /ocr/i.test(d.method));
    const states = counts(ds.map((d) => d.status));
    return result(
      number(ds.length) + " attachment references" + suffix,
      Object.entries(states)
        .map(([k, v]) => number(v) + " " + k)
        .join(" · ") +
        (ds.length
          ? ". Each entry links to its parent email."
          : "No files meet these filters."),
      ds,
      "documents",
    );
  }
  if (
    /review queue|need.{0,10}review|exception|uncertain|incomplete|what went wrong|flagged/i.test(
      q,
    )
  ) {
    const rows = pool.filter((m) => m.issues.length);
    return result(
      "Review queue" + suffix,
      number(rows.length) +
        " messages have at least one review flag. Missing evidence and uncertain labels stay visible.",
      rows,
    );
  }
  if (
    /match rate|coverage of (?:chased|invoice)|reconciliation coverage|how many (?:distinct |unique )?(?:invoice )?references|list (?:the )?(?:unmatched|matched) (?:invoice )?references/i.test(
      q,
    )
  ) {
    const single = new Map();
    let noRef = 0;
    for (const m of pool.filter(directChase)) {
      if (!m.matches?.length) noRef++;
      for (const x of m.matches || []) {
        const key = m.vendor + "|" + normalize(x.ref);
        const prior = single.get(key);
        if (!prior || x.state === "Located") single.set(key, { m, x });
      }
    }
    const allRefs = [...single.values()],
      hits = allRefs.filter((r) => r.x.state === "Located").length;
    let rows = allRefs;
    if (/unmatched/i.test(q))
      rows = rows.filter((r) => r.x.state !== "Located");
    else if (/list (?:the )?matched/i.test(q))
      rows = rows.filter((r) => r.x.state === "Located");
    rows.sort(
      (a, b) =>
        a.m.vendor.localeCompare(b.m.vendor) || a.x.ref.localeCompare(b.x.ref),
    );
    return result(
      "Invoice reconciliation coverage" + suffix,
      number(hits) +
        " of " +
        number(allRefs.length) +
        " distinct vendor and invoice references were located in invoice evidence. " +
        number(noRef) +
        " direct chase messages have no extracted reference and are outside that denominator.",
      rows,
      "references",
    );
  }
  const progression =
    /how (?:far|did|has)|(?:chase|payment) history|timeline|progression|highest stage|how serious/i.test(
      q,
    );
  const stage = /final|disconnect|legal notice|collections/i.test(q)
    ? "Final notice"
    : !progression && /escalat|second notice/i.test(q)
      ? "Escalation"
      : null;
  const unresolved =
    /miss(?:ing)?|unmatched|unresolved|not (?:in|found|located)|couldn.t find|cannot find|without (?:a |an )?(?:source|invoice)|no (?:original|source)/i.test(
      q,
    );
  const matched =
    /locat|match|actually in|do we have|found|original|trace|reconcil/i.test(q);
  if (
    stage ||
    progression ||
    unresolved ||
    matched ||
    /chas(?:e|ing)|remind|overdue|past due|pursu|follow[ -]?up|pressing|urgent|triage|at risk|collect(?:ion|ing)|owed|outstanding/i.test(
      q,
    )
  ) {
    let rows = pool.filter(directChase);
    if (stage) rows = rows.filter((m) => m.stage === stage);
    if (unresolved) rows = rows.filter((m) => matchState(m) !== "Located");
    if (
      !unresolved &&
      /(?:only (?:the )?(?:matched|located)|successfully (?:matched|located)|(?:have|with) (?:a |an )?(?:matched|located) invoice|(?:which|show|trace).*(?:matched|located|actually in the inbox))/i.test(
        q,
      )
    )
      rows = rows.filter((m) =>
        ["Located", "Partial match"].includes(matchState(m)),
      );
    const groups = vendorRows(rows),
      states = counts(rows.map(matchState));
    if (/most|frequent|volume|count/i.test(q))
      groups.sort((a, b) => b.count - a.count || rank(b.stage) - rank(a.stage));
    let body =
      number(rows.length) +
      " direct vendor chase messages" +
      suffix +
      (date ? " in the requested period" : "") +
      ". " +
      number(states.Located || 0) +
      " fully matched, " +
      number(states["Partial match"] || 0) +
      " partially matched, " +
      number(
        (states["No source located"] || 0) + (states["Vendor conflict"] || 0),
      ) +
      " with unverified references, and " +
      number(states["No reference"] || 0) +
      " without a reference. An unlocated source is inconclusive about whether the invoice was received or paid.";
    let trail = [];
    if (vendor && rows.length) {
      trail = [...STAGES]
        .reverse()
        .map((s) => [...rows].reverse().find((m) => m.stage === s))
        .filter(Boolean)
        .sort((a, b) => a.date.localeCompare(b.date));
      const high = STAGES.find((s) => rows.some((m) => m.stage === s));
      body = vendor + " reached " + high.toLowerCase() + ". " + body;
    }
    if (
      !vendor &&
      !unresolved &&
      !matched &&
      (!stage || /vendor|who|supplier/i.test(q))
    )
      return result(
        stage ? stage + " by vendor" : "Vendors chasing payment",
        body,
        groups,
        "vendors",
        { total: groups.length },
      );
    return result(
      stage
        ? stage + " evidence" + suffix
        : unresolved
          ? "Chases needing invoice evidence" + suffix
          : "Payment chase evidence" + suffix,
      body,
      rows,
      "messages",
      { trail },
    );
  }
  if (
    /(?:how much|total balance|balance owed|paid in full|still owe|still unpaid|have we paid|has been paid)/i.test(
      q,
    ) &&
    !/invoice total|total invoice/i.test(q)
  ) {
    const rows = pool.filter((m) => m.type === "Remittance" || directChase(m));
    return result(
      "Payment status needs ledger evidence",
      "This inbox records claims and remittances. A confirmed open balance requires payment allocations or a ledger. Here are the relevant notices and payment confirmations" +
        suffix +
        ".",
      rows,
    );
  }
  const category =
    /remitt|payments? (?:received|made|confirmed)|receipts?|proof of payment|paid/i.test(
      q,
    )
      ? "Remittance"
      : /statement/i.test(q)
        ? "Statement"
        : /invoice|largest|highest|expensive|total amount|due date/i.test(q)
          ? "Invoice"
          : null;
  if (
    category === "Invoice" &&
    /largest|biggest|highest|most expensive|amounts?|value|totals?|due date|how much/i.test(
      q,
    )
  ) {
    const chosen = new Set(pool.map((m) => m.id));
    let inv = dedupeInvoices(index.invoices.filter((r) => chosen.has(r.m.id)));
    if (/due date/.test(n)) inv = inv.filter((r) => r.f.due);
    else inv = inv.filter((r) => r.f.total != null);
    const ccys = new Set(inv.map((r) => r.f.currency).filter(Boolean));
    let ccy = (q.toUpperCase().match(/\b(?:USD|EUR|CAD|GBP)\b/) || [])[0];
    if (!ccy && !/due date/.test(n) && ccys.has("USD")) ccy = "USD";
    if (ccy) inv = inv.filter((r) => r.f.currency === ccy);
    inv.sort((a, b) =>
      /due date/.test(n)
        ? String(a.f.due).localeCompare(String(b.f.due))
        : b.f.total - a.f.total,
    );
    return result(
      /due date/.test(n)
        ? "Extracted due dates" + suffix
        : "Extracted invoice amounts" + suffix,
      number(inv.length) +
        " indexed invoice records" +
        (ccy ? " in " + ccy : "") +
        ". Repeated records with identical vendor, reference, currency and total are grouped. Values represent document totals, not outstanding balances.",
      inv,
      "invoices",
    );
  }
  if (category) {
    const rows = pool.filter((m) => m.type === category);
    return result(
      category + " messages" + suffix,
      number(rows.length) +
        " messages classified as " +
        category.toLowerCase() +
        (date ? " in the requested period" : "") +
        ".",
      rows,
    );
  }
  if (vendor)
    return result(
      vendor + " · evidence timeline",
      number(pool.length) +
        " messages across " +
        Object.entries(counts(pool.map((m) => m.type)))
          .map(([k, v]) => v + " " + k.toLowerCase())
          .join(", ") +
        ".",
      pool,
    );
  if (
    /summary|summar|overview|breakdown|how many|distribution|classif|volume|count|categories|types of/i.test(
      q,
    )
  ) {
    return result(
      "Inbox breakdown",
      number(pool.length) +
        " messages. " +
        Object.entries(counts(pool.map((m) => m.type)))
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => k + " " + number(v))
          .join(" · ") +
        ".",
      pool,
      "breakdown",
    );
  }
  const found = lookup(index, q, pool);
  return result(
    found.length ? "Matching source evidence" : "No matching evidence",
    found.length
      ? "I found " +
          number(found.length) +
          " possible source messages ranked by keyword and latent-semantic similarity. Open a result to verify the detail you asked about."
      : "Try a vendor, invoice reference, document type, escalation stage, or a question about data quality.",
    found,
  );
}

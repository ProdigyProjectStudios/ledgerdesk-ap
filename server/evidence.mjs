// Bounded, read-only evidence tools.
//
// Every tool delegates to the deterministic query engine the browser already used
// (dist/agent.mjs). The model chooses *which* question to ask the engine; the
// engine computes the counts, amounts, dates and invoice matches. Nothing here
// writes, sends, pays or reaches the network.
import { answer } from "../dist/agent.mjs";

// One question per tool, phrased so the existing router selects the intended
// deterministic operation. These phrasings are covered by tests/agent.test.mjs.
const QUESTIONS = {
  find_invoice_evidence: (a) => `Trace invoice ${a.reference}`,
  vendor_chase_history: (a) => `Show payment chase history for ${a.vendor}`,
  list_chases: (a) => {
    const stage = a.stage ? a.stage.toLowerCase() : null;
    const scope = a.vendor ? ` for ${a.vendor}` : "";
    if (a.evidence === "unlocated")
      return `Which chases are missing invoice evidence${scope}?`;
    if (a.evidence === "located")
      return `Which chases have a located invoice${scope}?`;
    if (stage)
      return a.vendor
        ? `Show ${stage}${scope}`
        : `Which vendors sent ${stage}s?`;
    return a.vendor
      ? `Show payment chase history for ${a.vendor}`
      : "Which vendors are chasing payment?";
  },
  list_attachments: (a) => {
    if (a.status === "missing") return "Which attachments are missing?";
    if (a.status === "unreadable") return "Which attachments are unreadable?";
    if (a.status === "partial") return "Which attachments are partial?";
    if (a.status === "unsupported") return "Which attachments are unsupported?";
    if (a.status === "read") return "Which attachments were read?";
    return "Show every attachment reference";
  },
  review_queue: () => "Show the review queue",
  classification_quality: () =>
    "Show classification accuracy and explain its limitations",
  reconciliation_coverage: (a) =>
    a.filter === "unmatched"
      ? "List the unmatched invoice references"
      : a.filter === "matched"
        ? "List the matched invoice references"
        : "What is the invoice match rate?",
  invoice_amounts: (a) =>
    a.due_dates ? "Show invoice due dates" : "Show the largest invoices",
  inbox_breakdown: (a) =>
    a.vendor
      ? `Give me a summary breakdown for ${a.vendor}`
      : "Give me a summary breakdown of the inbox",
  search_evidence: (a) => String(a.query || ""),
};

const TOOL_NAMES = Object.keys(QUESTIONS);

export const TOOL_SPECS = [
  {
    type: "function",
    function: {
      name: "find_invoice_evidence",
      description:
        "Trace one invoice reference across the snapshot. Returns the matching messages, whether an invoice document carries that exact extracted number, the extracted total and due date, and the dated run of direct vendor chases. Use for 'trace invoice X' and for follow-ups such as 'what was its due date'.",
      parameters: {
        type: "object",
        properties: {
          reference: {
            type: "string",
            description:
              "The invoice reference exactly as it appears, for example INV-1042 or INV00394331.",
          },
        },
        required: ["reference"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "vendor_chase_history",
      description:
        "Full payment chase history for one vendor, with the highest stage reached and the dated evidence. A vendor history covers every obligation that vendor chased, not one debt.",
      parameters: {
        type: "object",
        properties: {
          vendor: {
            type: "string",
            description: "Vendor name as recorded in the snapshot.",
          },
        },
        required: ["vendor"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_chases",
      description:
        "Direct vendor payment chases, optionally narrowed by stage, vendor or whether invoice evidence was located. Reminders, escalations and final notices stay distinct. Without a vendor this returns one row per vendor; with a vendor it returns the individual chase messages.",
      parameters: {
        type: "object",
        properties: {
          stage: {
            type: "string",
            enum: ["Reminder", "Escalation", "Final notice"],
            description: "Chase stage to filter on.",
          },
          vendor: { type: "string", description: "Restrict to one vendor." },
          evidence: {
            type: "string",
            enum: ["located", "unlocated"],
            description:
              "located = an invoice source was matched; unlocated = reference missing, conflicting or with no source found.",
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_attachments",
      description:
        "Attachment references and their reader outcome. 'missing' means the database references a file absent from the supplied archive; 'partial' or 'unreadable' describe the document reader, not the correctness of any field.",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["missing", "partial", "unreadable", "unsupported", "read"],
            description: "Reader status to filter on. Omit for every reference.",
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "review_queue",
      description:
        "Messages carrying at least one review flag: missing evidence, uncertain classification or an unresolved reference.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "classification_quality",
      description:
        "Measured message-classification agreement against the independently labelled sample, with its denominator, class breakdown and disagreements. This is not a corpus-wide or human-adjudicated accuracy figure.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "reconciliation_coverage",
      description:
        "Invoice reconciliation coverage: how many distinct vendor-and-reference pairs were located in invoice evidence, out of the direct chase references, and how many chases carry no extracted reference.",
      parameters: {
        type: "object",
        properties: {
          filter: {
            type: "string",
            enum: ["matched", "unmatched"],
            description: "List only located, or only unlocated, references.",
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "invoice_amounts",
      description:
        "Indexed invoice records with extracted document totals or extracted due dates. These are document values, not outstanding balances.",
      parameters: {
        type: "object",
        properties: {
          due_dates: {
            type: "boolean",
            description: "Return extracted due dates instead of amounts.",
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "inbox_breakdown",
      description:
        "Message classification breakdown for the whole snapshot, or the evidence timeline for a single vendor.",
      parameters: {
        type: "object",
        properties: {
          vendor: { type: "string", description: "Restrict the breakdown to one vendor." },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_evidence",
      description:
        "Ranked source-message retrieval for anything the other tools do not cover. Returns candidate messages by weighted lexical and latent-semantic similarity. Candidates are not proof that a financial claim is true.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "The retrieval query." },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
];

export function toolNames() {
  return [...TOOL_NAMES];
}

// A source row is clickable in the browser only if it maps to an id the evidence
// drawer accepts: a message id or an attachment id. These rules mirror the
// existing table renderers in dist/app.mjs.
function sourcesFor(result) {
  const out = [];
  const seen = new Set();
  const add = (id, label, detail) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({ id, label, detail });
  };
  for (const row of result.rows || []) {
    if (result.kind === "documents") {
      add(row.id, row.name, row.status);
    } else if (result.kind === "invoices") {
      const m = row.m || {};
      add(
        row.doc || m.id,
        m.subject || m.id,
        [m.vendor, row.f?.number, row.f?.due].filter(Boolean).join(" · "),
      );
    } else if (result.kind === "references") {
      const m = row.m || {};
      const x = row.x || {};
      add(m.id, m.subject || m.id, [m.vendor, x.ref, x.state].filter(Boolean).join(" · "));
    } else if (result.kind === "vendors") {
      add(row.id, row.vendor, [row.stage, `${row.count} chases`].filter(Boolean).join(" · "));
    } else {
      add(row.id, row.subject || row.vendor || row.id, [row.vendor, row.date].filter(Boolean).join(" · "));
    }
  }
  return out.slice(0, 24);
}

function digest(result, rows = 6) {
  const head = {
    tool_title: result.title,
    tool_body: result.body,
    total_rows: result.total,
    row_kind: result.kind,
  };
  const sample = (result.rows || []).slice(0, rows).map((row) => {
    if (result.kind === "documents")
      return { id: row.id, name: row.name, status: row.status, method: row.method };
    if (result.kind === "invoices")
      return {
        message_id: row.m?.id,
        subject: row.m?.subject,
        vendor: row.m?.vendor,
        number: row.f?.number,
        issue_date: row.f?.date,
        due_date: row.f?.due,
        total: row.f?.total,
        currency: row.f?.currency,
      };
    if (result.kind === "references")
      return {
        message_id: row.m?.id,
        vendor: row.m?.vendor,
        reference: row.x?.ref,
        state: row.x?.state,
      };
    if (result.kind === "vendors")
      return {
        vendor: row.vendor,
        highest_stage: row.stage,
        chases: row.count,
        located: row.located,
        unlocated: row.open,
        latest: row.latest,
      };
    if (result.kind === "quality")
      return { message_id: row.id, subject: row.subject };
    return {
      message_id: row.id,
      date: row.date,
      vendor: row.vendor,
      subject: row.subject,
      classification: row.type,
      stage: row.stage,
      quote: row.quote,
    };
  });
  return { ...head, rows: sample };
}

export function runTool(index, name, args) {
  const build = QUESTIONS[name];
  if (!build) throw new Error(`Unknown evidence tool: ${name}`);
  const question = build(args && typeof args === "object" ? args : {});
  if (!question.trim()) throw new Error("The evidence tool needs a non-empty question");
  const result = answer(index, question, {});
  return {
    tool: name,
    question,
    result,
    digest: digest(result),
    sources: sourcesFor(result),
  };
}

// Payload sent to the browser so it can reuse the existing table renderers.
export function clientPayload(call) {
  const r = call.result;
  return {
    tool: call.tool,
    title: r.title,
    body: r.body,
    kind: r.kind,
    total: r.total,
    rows: (r.rows || []).slice(0, 100),
    trail: r.trail || [],
    sources: call.sources,
  };
}

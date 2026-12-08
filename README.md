<div align="center">

**ACCOUNTS PAYABLE · DOCUMENT EVIDENCE · READ-ONLY AI**

# LedgerDesk AP

### Follow the correspondence. Inspect the evidence.

[Architecture](docs/architecture.md) · [Reviewer guide](docs/reviewer-guide.md) · [Evaluation methodology](evaluation/README.md) · [Walkthrough](WALKTHROUGH.md)

</div>

A financial investigation workspace for examining vendor correspondence, invoice documents and reconciliation exceptions. Its fictional sample shows how structured evidence, source links and bounded read-only tools can support an analyst's investigation. The repository and any real financial inputs remain private pending publication clearance.

| **01 / INGEST** | **02 / RECONCILE** | **03 / INVESTIGATE** |
| :--- | :--- | :--- |
| Read messages and documents locally, with explicit extraction limits. | Connect vendor and invoice references while retaining uncertainty. | Explore records and inspect evidence alongside AI-generated prose. |

[Open the hosted demo](https://ledgerdesk.digitalprodigy.dev) · [Read the evidence design](docs/architecture.md#evidence-preparation) · [Inspect the agent boundaries](AGENT.md)

---

# LedgerDesk AP — Evidence-Grounded Financial Intelligence

**Trace financial correspondence to the evidence behind it.**

[Architecture](docs/architecture.md) · [Local demo guide](docs/reviewer-guide.md) · [Evaluation methodology](evaluation/README.md) · [Walkthrough](WALKTHROUGH.md)

![LedgerDesk evidence flow](docs/evidence-flow.svg)

A standalone accounts-payable investigation project that links correspondence, invoices, document evidence and reconciliation exceptions. It uses local ingestion and a bounded read-only AI tool layer. This is an engineering demonstration, not a deployed accounting system or commissioned client product.

The committed example is fictional. Real financial datasets must remain access-controlled and must not be published without authorization.

## Implemented capabilities

| Capability | What the operator can inspect |
| --- | --- |
| Inbox investigation | Message types, vendor histories and separate reminder, escalation and final-notice stages. |
| Invoice evidence | Reference, issuer, dates, currency and amount, with source cues and links back to the message. |
| Reconciliation | Vendor-and-reference matching, dated evidence and explicit unlocated or conflicting references. |
| Exceptions | Missing archive files, partial reads, damaged or protected documents and uncertain classifications. |
| Conversational queries | A server-side model chooses bounded read-only evidence tools; the browser renders the tool output verbatim next to the prose answer. |
| Quality | Sample sizes, metric definitions, reference labels and recorded disagreements; no claim of corpus-wide accuracy. |

## Run in one minute

Node 20+ and a modern browser are sufficient for the bundled fictional example. The repository has no npm dependencies. Clone the repository if you have access, then run:

```sh
git clone https://github.com/ProdigyProjectStudios/ledgerdesk-ap.git
cd ledgerdesk-ap
PORT=8000 node server/index.mjs
```

Open http://localhost:8000. In sample mode, try **Trace invoice INV-1042** and then **What was its due date?** Repository checkouts start with the six-message fictional example.

The sample validates the interface and representative query paths. It does not reproduce a separately fitted full-corpus model or private holdout measurements. See [local sample expectations](docs/reviewer-guide.md).

### Serving the evidence views without the AI layer

The evidence index, review queue and quality report are static views and work from any static host:

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

In that mode the Ask panel reports the model as unavailable and produces no answer; it never falls back to an ungrounded response. Use the Node server for conversational questions.

## Build the real index

Place an authorized SQL dump and attachment ZIP outside this repository. Allow several GB of working disk space. The full OCR pass uses the local Tesseract executable and its English language data. Three CPU workers are the default. Without Tesseract, affected pages receive an explicit extraction warning.

```sh
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
mkdir -p private
python pipeline/attachments.py /path/to/attachments.zip private/attachments.jsonl --ocr
python pipeline/build.py /path/to/ap_inbox.sql --cache private/attachments.jsonl
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

The builder streams the Front PostgreSQL COPY records as data. It does not execute the SQL or need a database server. It joins attachment IDs to ZIP members, preserves the originating message and records missing file references. Readers use bounded PDF text extraction, English OCR, Office and text parsing. SHA-256 reuse avoids repeated OCR of identical files. The published index contains derived records and short evidence spans. Raw files and credentials stay out of Git. The derived index still contains confidential financial information and needs access-controlled hosting.

## Agent design

1. **Classify.** Explicit headings, message language and attachment evidence supply initial labels. A local TF-IDF logistic regression learns from signal-labelled messages in the snapshot and classifies the remaining messages. Low-confidence cases enter review. Its probability is a routing heuristic, not a measured probability of correctness.
2. **Extract.** Layout-aware readers capture invoice reference, issuer, issue date, due date, currency and amount. Each field includes its source cue. Repeated invoice headers can split a PDF packet into separate invoice records. A blank field means the extractor could not establish it. The US corpus uses month/day/year and treats an unqualified dollar sign as USD.
3. **Reconcile.** Direct incoming vendor chases are distinguished from forwarded copies and AP replies. Match a normalized invoice reference and a resolved vendor to an invoice document or invoice-classified message. Each link identifies the source, whether it came earlier or later, or whether it rode on the chase. A number found under a different vendor is a conflict. Account-level notices can legitimately have no invoice reference. Sender-domain and alias resolution can miss a vendor that uses an intermediary.
4. **Answer.** The server-side AI layer chooses among bounded, read-only evidence tools for counts, timelines, invoice references, document values, coverage and exceptions. Each tool delegates to the deterministic query engine, and the browser renders the returned records, totals and source links verbatim. Out-of-pattern questions retrieve passages with weighted lexical search and a 48-dimensional latent-semantic model fitted to the inbox. A follow-up can retain the vendor or invoice reference. The model writes prose over the tool output; it cannot read the inbox itself and it never supplies a count, amount, date or match of its own. It does not consult a live accounting ledger.
5. **Inspect.** Open a source to inspect the message, its attachments, field cues, linked invoice and thread. The Quality report shows the independent reference scores and the disagreements.

The agent's operating instructions are in [AGENT.md](AGENT.md). The query tools are in [dist/agent.mjs](dist/agent.mjs). [The evaluation protocol](evaluation/README.md) describes sampling and metric definitions. [The walkthrough](WALKTHROUGH.md) demonstrates fictional evidence and uncertainty.

## Evaluation and cost

Source tests exercise query behavior, citations, uncertainty, document readers and bounded tools using fictional and generated fixtures. Historical holdout protocols and results remain restricted; they are not public benchmarks. No corpus-wide or human-adjudicated accuracy is claimed.

Ingestion stays local and makes **zero model API calls**. Conversational answers are the only inference spend: one bounded loop per question, capped at four model rounds, eight tool calls and 1,400 completion tokens, with a small tool digest rather than the raw corpus in context. Attempted questions are logged with their tool names, source count, token count and latency; message content is not logged. Costs come from one-time CPU/OCR, storage, hosting and that per-question inference. The evidence index, review queue and quality report are computed in the browser and cost nothing to view. Browser recipients can inspect their authorized dataset. Rebuild the snapshot when source files change.

## Verify

Run from the repository root after installing `requirements.txt`. GitHub Actions runs the same source tests against the fictional sample and generated document fixtures; it does not receive the private financial corpus.


```sh
node --test tests/agent.test.mjs tests/tools.test.mjs
python -m unittest discover -s tests -p 'test_*.py'
python evaluation/score_fields.py private/attachments.jsonl
```

The corpus integration test runs when the real snapshot is present. Use Node 20 or newer. The tests cover source citations, matching and abstention, follow-ups, missing files, repeated data, damaged files, a multi-invoice packet, and the evidence-tool layer that feeds the model. The tools suite runs without a model credential: it exercises the deterministic half of every answer, so CI covers what the model is allowed to cite. A live model call is verifiable on demand at `/api/ledgerdesk/probe`. `server/index.mjs` serves `dist/` and the AI endpoints, so a checkout runs as one process with no build step.


## Repository map

| Location | Responsibility |
| --- | --- |
| `dist/` | Authored, buildless browser application, query engine, styles and fictional sample. These are source files despite the directory name. |
| `server/` | Node server: static hosting for `dist/`, the read-only evidence tools and the workspace AI conversation layer. No npm dependencies. |
| `pipeline/` | Offline SQL/ZIP ingestion, document readers, field extraction, classification, reconciliation and retrieval fitting. |
| `evaluation/` | Reference-label protocol, fingerprinted invoice labels and scoring script. |
| `tests/` | Query/evidence checks, evidence-tool checks and generated-PDF regression fixtures. |
| `AGENT.md` | Operating rules and boundaries for AP investigation. |
| `docs/` | Local demonstration guide, architecture and presentation assets. |

## Design decisions and limits

- **Grounded generation:** one model writes the conversational prose, and every figure in it must come from an evidence tool result. The model cannot read the inbox, and the interface shows the tool records beside the prose so an operator can check a claim against its source. Ingestion and the evidence views stay local and make no model calls.
- **Bounded and read-only:** the tool loop is capped in rounds, calls, rows and tokens, and it has no mail, payment, shell or arbitrary network tool. Message and attachment text is treated as untrusted data, never as instructions.
- **Inspectable evidence:** structured records drive counts, fields and matches. Retrieval results are evidence candidates, not proof that a financial claim is true.
- **Fixed snapshot:** new mail requires rebuilding the index. No live mailbox, accounting ledger, payment action or production finance integration is connected.
- **Human review:** aliases, novel layouts, weak labels and ambiguous correspondence can fail. Scores are scoped to the documented samples; invoice linking has no independent accuracy estimate.
- **Restricted financial data:** the derived corpus still contains financial information. Protect hosted data at the hosting layer; this repository remains private pending publication clearance. Details: [data handling](docs/architecture.md#data-handling).

Built by **Aaron Archer** · [Digital Prodigy](https://digitalprodigy.dev)

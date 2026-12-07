# Architecture

Ledgerdesk separates offline evidence preparation from read-only browser investigation. There is no live accounting integration, and ingestion makes no model calls. Conversational answers run through a server-side AI layer whose only capability is a fixed set of read-only evidence tools.

## Evidence preparation

```mermaid
flowchart TD
  SQL["SQL snapshot"] --> JOIN["Classify and reconcile"]
  ZIP["Attachment ZIP"] --> READ["Document readers and OCR"]
  READ --> JOIN
  JOIN --> INDEX["Compressed evidence index"]
  INDEX --> UI["Browser investigation workspace"]
  UI --> SOURCE["Source evidence and exceptions"]
  UI -->|"question"| TOOLS["Server: bounded read-only evidence tools"]
  TOOLS --> MODEL["Managed model writes the prose"]
  TOOLS --> SOURCE
  MODEL --> UI
```

| Component | Implementation | Output |
| --- | --- | --- |
| Message intake | `pipeline/sources.py` streams PostgreSQL COPY records without executing SQL. | Message identity, sender, direction and content. |
| Attachment intake | `pipeline/attachments.py` reads ZIP members; PyMuPDF, Office/text readers and bounded English Tesseract OCR. | Text, source ID, SHA-256, reader status and explicit limitations. |
| Fields | `pipeline/invoice_fields.py` uses document cues and repeated invoice headers. | Invoice records and field evidence; missing values remain blank. |
| Classification | `pipeline/classify.py` applies explicit signals plus TF-IDF/logistic regression fitted on weak labels. | Message type, stage and routing confidence. |
| Reconciliation | `pipeline/build.py` joins vendor identity and normalized references and preserves evidence timing. | Located/unlocated/conflicting references and document links. |
| Semantic fitting | `pipeline/semantic.py` fits TF-IDF and up to 48 SVD dimensions on the inbox. | Compact quantized vectors for local retrieval. |
| Workspace | `dist/app.mjs`, `dist/agent.mjs` and `dist/motion.mjs`. | Read-only queries, results, source drawers and quality views. |
| Server | `server/index.mjs` | Static hosting for `dist/`, the health, dataset and conversation endpoints, and an optional access-token gate over every data endpoint. The evidence index is streamed from GET /api/ledgerdesk/dataset at runtime rather than hosted as a file. |
| Evidence tools | `server/evidence.mjs` | Ten bounded read-only tools, each a canonical question to `answer()`, with a capped digest and openable source ids. |
| Conversation | `server/chat.mjs` | The model loop: capped rounds, calls, rows and completion tokens; returns prose plus the tool records that ground it. |

## Query execution

The browser loads `corpus.json.gz`, decompresses it if necessary and creates local indexes. If the corpus is absent or resolves to an HTML page, it loads `sample.json` and labels sample mode. Other HTTP errors stop loading and expose a retry action.

`answer()` routes supported questions to structured operations for counts, vendors, dates, invoice traces, documents, exceptions and quality. It carries vendor/reference context into supported follow-ups. Questions outside those patterns retrieve candidate messages using weighted lexical and latent-semantic similarity. Answers expose source records; retrieval does not establish a verified invoice match.

## Conversation layer

A question from the Ask panel is a `POST` to `/ledgerdesk-api/chat`. The server sends the model a system prompt, at most six previous turns and the question. The model cannot read the inbox; it may only call ten read-only tools, and each tool is a fixed canonical question handed to `answer()`. The tool returns a bounded digest — six rows by default, a 14,000-character context budget overall — plus source ids the browser can open. Counts, amounts, dates, stages and invoice matches in the answer therefore come from the evidence index; the model contributes wording and interpretation.

The loop is capped at four model rounds, eight tool calls, three tool calls per round and 1,400 completion tokens. There is no client-side rule-based fallback: if inference fails, the interface reports the failure and produces no answer. The browser receives both the prose and the tool payloads, and renders the payloads with the same table renderers and evidence drawer used elsewhere, so every figure in a conversational answer can be checked against the record it came from. `/ledgerdesk-api/probe` makes one minimal model call so an operator can verify the credential and endpoint on demand, and `/ledgerdesk-api/health` reports the resolved endpoint, dataset mode and the configured limits.

## Models and costs

- Classification uses local statistical learning; its weak labels and fitted probabilities are not ground-truth accuracy.
- Retrieval uses a fitted latent-semantic model, not an external embedding API.
- Extraction and matching use explicit rules and document cues.
- Ingestion makes zero model API calls. Conversational answers are the only inference spend, and each question is bounded by the round, call, row and token caps above. CPU/OCR, storage and hosting still have costs.
- The model writes prose over tool output. It is not asked to compute, and the records behind every figure are displayed beside it.
- New messages or files require rebuilding and republishing the private index.

## Data handling

The raw SQL, ZIP and derived `dist/corpus.json.gz` are excluded from Git. A fictional sample is committed. Evaluation files contain identifiers, labels and normalized-value fingerprints; they are restricted verification artifacts and must not be included in a public release without clearance.

Authorized browser users receive the derived snapshot and can inspect its contents. Static application code cannot enforce authorization itself: hosting must protect the page **and its data/assets**. Keep access to real data restricted. Do not commit raw inputs, generated financial snapshots, credentials or private source archives.

The agent has no email-sending, payment, shell or network-action tool. Email text and attachment contents are treated as evidence. A payment reminder, an invoice, and the absence of an invoice do not establish a settled or outstanding ledger balance.

A conversational question sends a bounded digest of matching records to the managed model, so a derived subset of the snapshot leaves the deployment boundary for that request. The digest holds extracted fields and short evidence spans, not raw attachments, and the conversation is not persisted server-side. Ingested text is treated as data, not instruction. Set `LEDGERDESK_ACCESS_TOKEN` to require a token for both the page and the data endpoints when hosting a real snapshot, and prefer a deployment that keeps the model endpoint inside a controlled environment.

## Validation boundaries

The JavaScript suite checks query routing, citations, filters, follow-ups and abstention using the fictional sample. A second suite checks the evidence-tool layer that the model is allowed to call, including digest bounds and whether every source chip maps to an id the evidence drawer accepts. Neither suite needs a model credential, so CI cannot see what the model says; a live model call is verifiable on demand at `/ledgerdesk-api/probe`. The Python suite creates PDFs/ZIPs to exercise repeated invoice headers, duplicate content and visible corrupt-file errors. The full-corpus JavaScript test runs only when the private index is available; source-only CI explicitly skips it.

The reported classification and invoice-field measurements are separately sampled, assistant-reviewed holdouts. See [evaluation](../evaluation/README.md) for the denominators and selection protocol. No corpus-wide, human-adjudicated accuracy or independently measured chase-link precision is claimed.

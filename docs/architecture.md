# Architecture

Ledgerdesk separates offline evidence preparation from read-only browser investigation. There is no generative LLM, per-question provider request or live accounting integration.

## Evidence preparation

```mermaid
flowchart TD
  SQL["SQL snapshot"] --> JOIN["Classify and reconcile"]
  ZIP["Attachment ZIP"] --> READ["Document readers and OCR"]
  READ --> JOIN
  JOIN --> INDEX["Compressed evidence index"]
  INDEX --> UI["Browser investigation workspace"]
  UI --> SOURCE["Source evidence and exceptions"]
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

## Query execution

The browser loads `corpus.json.gz`, decompresses it if necessary and creates local indexes. If the corpus is absent or resolves to an HTML page, it loads `sample.json` and labels sample mode. Other HTTP errors stop loading and expose a retry action.

`answer()` routes supported questions to structured operations for counts, vendors, dates, invoice traces, documents, exceptions and quality. It carries vendor/reference context into supported follow-ups. Questions outside those patterns retrieve candidate messages using weighted lexical and latent-semantic similarity. Answers expose source records; retrieval does not establish a verified invoice match.

## Models and costs

- Classification uses local statistical learning; its weak labels and fitted probabilities are not ground-truth accuracy.
- Retrieval uses a fitted latent-semantic model, not an external embedding API.
- Extraction and matching use explicit rules and document cues.
- Ingestion and queries make zero model API calls. CPU/OCR, storage and hosting still have costs.
- New messages or files require rebuilding and republishing the private index.

## Data handling

The raw SQL, ZIP and derived `dist/corpus.json.gz` are excluded from Git. A fictional sample is committed. Evaluation files contain identifiers, labels and normalized-value fingerprints; they remain part of this private assessment repository.

Authorized browser users receive the derived snapshot and can inspect its contents. Static application code cannot enforce authorization itself: hosting must protect the page **and its data/assets**. Keep review access restricted. Do not commit raw inputs, generated financial snapshots, credentials or private source archives.

The agent has no email-sending, payment, shell or network-action tool. Email text and attachment contents are treated as evidence. A payment reminder, an invoice, and the absence of an invoice do not establish a settled or outstanding ledger balance.

## Validation boundaries

The JavaScript suite checks query routing, citations, filters, follow-ups and abstention using the fictional sample. The Python suite creates PDFs/ZIPs to exercise repeated invoice headers, duplicate content and visible corrupt-file errors. The full-corpus JavaScript test runs only when the private index is available; source-only CI explicitly skips it.

The reported classification and invoice-field measurements are separately sampled, assistant-reviewed holdouts. See [evaluation](../evaluation/README.md) for the denominators and selection protocol. No corpus-wide, human-adjudicated accuracy or independently measured chase-link precision is claimed.

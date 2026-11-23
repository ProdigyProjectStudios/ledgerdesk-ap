# Ledgerdesk AP

**From a payment chase to the evidence behind it.**

[Review workspace](https://ledgerdesk-ap-review.claritysystemsstudio.chatgpt.site) · [Reviewer guide](docs/reviewer-guide.md) · [Architecture](docs/architecture.md) · [Evaluation](evaluation/README.md) · [Five-minute walkthrough](WALKTHROUGH.md)

![Ledgerdesk evidence flow](docs/evidence-flow.svg)

> Private HQ assessment by **Aaron Archer · Digital Prodigy**. The repository includes a fictional sample; the full financial snapshot is available only in the access-controlled review workspace. No API keys or raw assessment files are required to try the sample.

An evidence-backed accounts payable investigation desk. Ask which vendors chased payment, trace a reference to the original invoice, or open the review queue to see exactly what the agent could not verify.

Reviewers can open the [hosted assessment workspace](https://ledgerdesk-ap-review.claritysystemsstudio.chatgpt.site) using the email address on their invitation. The hosted sidebar includes a source download.

## What to review

| Capability | What a reviewer can inspect |
| --- | --- |
| Inbox investigation | Message types, vendor histories and separate reminder, escalation and final-notice stages. |
| Invoice evidence | Reference, issuer, dates, currency and amount, with source cues and links back to the message. |
| Reconciliation | Vendor-and-reference matching, dated evidence and explicit unlocated or conflicting references. |
| Exceptions | Missing archive files, partial reads, damaged or protected documents and uncertain classifications. |
| Conversational queries | Read-only query routing, follow-up context and lexical/latent-semantic retrieval with source results. |
| Quality | Sample sizes, metric definitions, reference labels and recorded disagreements; no claim of corpus-wide accuracy. |

## Run in one minute

Python 3.11+ and a modern browser are sufficient for the bundled fictional example. No API keys are required. Clone this private repository using an authorized GitHub account, then run:

```sh
git clone https://github.com/ProdigyProjectStudios/ledgerdesk-ap.git
cd ledgerdesk-ap
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://localhost:8000. In sample mode, try **Trace invoice INV-1042** and then **What was its due date?** The private hosted version uses the complete assessment snapshot. Repository checkouts start with the six-message fictional example.

The sample validates the interface and representative query paths. It does not reproduce the full assessment counts, fitted semantic model or holdout scores. See [review access and sample expectations](docs/reviewer-guide.md).

## Build the real index

Place the provided SQL dump and ZIP outside this repository. Allow several GB of working disk space. The full OCR pass uses the local Tesseract executable and its English language data. Three CPU workers are the default. Without Tesseract, affected pages receive an explicit extraction warning.

```sh
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
mkdir -p private
python pipeline/attachments.py /path/to/attachments.zip private/attachments.jsonl --ocr
python pipeline/build.py /path/to/ap_inbox_candidate.sql --cache private/attachments.jsonl
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

The builder streams the Front PostgreSQL COPY records as data. It does not execute the SQL or need a database server. It joins attachment IDs to ZIP members, preserves the originating message and records missing file references. Readers use bounded PDF text extraction, English OCR, Office and text parsing. SHA-256 reuse avoids repeated OCR of identical files. The published index contains derived records and short evidence spans. Raw files and credentials stay out of Git. The derived index still contains confidential financial information and needs access-controlled hosting.

## Agent design

1. **Classify.** Explicit headings, message language and attachment evidence supply initial labels. A local TF-IDF logistic regression learns from signal-labelled messages in the snapshot and classifies the remaining messages. Low-confidence cases enter review. Its probability is a routing heuristic, not a measured probability of correctness.
2. **Extract.** Layout-aware readers capture invoice reference, issuer, issue date, due date, currency and amount. Each field includes its source cue. Repeated invoice headers can split a PDF packet into separate invoice records. A blank field means the extractor could not establish it. The US corpus uses month/day/year and treats an unqualified dollar sign as USD.
3. **Reconcile.** Direct incoming vendor chases are distinguished from forwarded copies and AP replies. Match a normalized invoice reference and a resolved vendor to an invoice document or invoice-classified message. Each link identifies the source, whether it came earlier or later, or whether it rode on the chase. A number found under a different vendor is a conflict. Account-level notices can legitimately have no invoice reference. Sender-domain and alias resolution can miss a vendor that uses an intermediary.
4. **Answer.** The browser selects read-only query tools for counts, timelines, invoice references, document values, coverage and exceptions. Out-of-pattern questions retrieve passages with weighted lexical search and a 48-dimensional latent-semantic model fitted to the inbox. A follow-up can retain the vendor or invoice reference. The interface displays the sources behind the answer. It does not consult a live accounting ledger.
5. **Inspect.** Open a source to inspect the message, its attachments, field cues, linked invoice and thread. The Quality report shows the independent reference scores and the disagreements.

The agent's operating instructions are in [AGENT.md](AGENT.md). The query tools are in [dist/agent.mjs](dist/agent.mjs). [The evaluation protocol](evaluation/README.md) describes sampling and metric definitions. [The interview guide](WALKTHROUGH.md) includes a verified case, a counterexample and the trade-offs to discuss.

## Snapshot and cost

The assessment contains 5,705 messages and 9,903 unique attachment references. The ZIP supplies 8,554 files. The final OCR pass marked 8,115 read, 428 partial and 11 unreadable. Of the 1,349 absent references, 1,267 were marked inline and 82 were non-inline. A “read” status describes the document reader. It does not certify every extracted field.

Message classification matched 53 of 60 independently assistant-labelled messages (88.3%). On a separate 15-document readable-PDF holdout, the parser recovered 15 of 15 totals, 14 of 15 invoice numbers, and 69 of 78 present fields. It returned 71 values, of which 69 were correct. The holdouts do not establish human-adjudicated or corpus-wide accuracy. Chase linking and stage assignment have behavioural checks but no independently measured accuracy rate.

The ingestion and query paths use **zero model API calls**. Costs come from one-time CPU/OCR, storage and hosting. The browser loads the compressed snapshot once and runs queries locally. There are no per-question inference charges. Browser recipients can inspect their authorized dataset. Rebuild the snapshot when source files change.

## Verify

Run from the repository root after installing `requirements.txt`. GitHub Actions runs the same source tests against the fictional sample and generated document fixtures; it does not receive the private financial corpus.


```sh
node --test tests/agent.test.mjs
python -m unittest discover -s tests -p 'test_*.py'
python evaluation/score_fields.py private/attachments.jsonl
```

The corpus integration test runs when the real snapshot is present. Use Node 20 or newer. The tests cover source citations, matching and abstention, follow-ups, missing files, repeated data, damaged files, and a multi-invoice packet. The app is buildless and can be served by any static host with access control. Serve JavaScript modules with a JavaScript MIME type.


## Repository map

| Location | Responsibility |
| --- | --- |
| `dist/` | Authored, buildless browser application, query engine, styles and fictional sample. These are source files despite the directory name. |
| `pipeline/` | Offline SQL/ZIP ingestion, document readers, field extraction, classification, reconciliation and retrieval fitting. |
| `evaluation/` | Reference-label protocol, fingerprinted invoice labels and scoring script. |
| `tests/` | Query/evidence checks and generated-PDF regression fixtures. |
| `AGENT.md` | Operating rules and boundaries for AP investigation. |
| `docs/` | Reviewer entry points, architecture and presentation assets. |

## Design decisions and limits

- **Local inference:** TF-IDF/logistic regression and latent-semantic retrieval keep per-query model API cost at zero. This is a constrained investigation agent, with no generative LLM or external tool execution.
- **Inspectable evidence:** structured records drive counts, fields and matches. Retrieval results are evidence candidates, not proof that a financial claim is true.
- **Fixed snapshot:** new mail requires rebuilding the index. No live mailbox, accounting ledger, payment action or production finance integration is connected.
- **Human review:** aliases, novel layouts, weak labels and ambiguous correspondence can fail. Scores are scoped to the documented samples; invoice linking has no independent accuracy estimate.
- **Private assessment:** the derived corpus still contains financial information. Keep the repo private and protect hosted data at the hosting layer. Details: [data handling](docs/architecture.md#data-handling).

Built by **Aaron Archer** · [Digital Prodigy](https://digitalprodigy.dev)

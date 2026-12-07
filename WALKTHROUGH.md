# LedgerDesk AP — local walkthrough

Start the local server using the root README. The bundled six-message fictional dataset is sufficient to inspect the core evidence views.

1. Ask **Trace invoice INV-1042** and open the invoice and its evidence. Follow with **What was its due date?** to inspect retained context.
2. Ask **Which vendors sent final notices?** Distinguish vendor-level correspondence from a verified invoice reference.
3. Ask **Which attachments are missing?** Inspect the exception records. An absent attachment or unverified reference is not a financial balance.
4. Open the quality view. Distinguish document-reader coverage, classification and field extraction from verified reconciliation. The fictional sample is not a corpus accuracy benchmark.
5. With a configured model, ask a conversational question and inspect the bounded tool results alongside the prose. Without a model, the interface reports unavailability instead of fabricating a response.

## Technical landmarks

| Responsibility | Implementation |
| --- | --- |
| Stream SQL records as data | `pipeline/sources.py` |
| PDF, OCR, Office and ZIP handling | `pipeline/attachments.py` |
| Invoice field extraction | `pipeline/invoice_fields.py` |
| Classification and matching | `pipeline/classify.py`, `pipeline/build.py` |
| Local retrieval | `pipeline/semantic.py`, `dist/agent.mjs` |
| Bounded conversational tools | `server/evidence.mjs`, `server/chat.mjs` |
| Verification | `tests/`, `evaluation/` |

The application is read-only and has no live accounting, payment or email-sending integration.

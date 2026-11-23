# Five minutes with Ledgerdesk

## 1. Start with a decision

Ask **Which vendors sent final notices?** The watchlist groups direct vendor correspondence, shows the highest stage and links each vendor to dated evidence. The 5,705 count includes forwards and replies. The watchlist applies a narrower definition of a chase.

## 2. Trace one invoice end to end

Ask **Trace invoice INV00394331**. The Leafly invoice shows **$350.00**. The September 6 email says the invoice is 15 days past due; the September 21 email says 30 days. Open a chase and select **Located**. The linked PDF carries that same invoice reference. Show the issue date, due date, total and source cues. The PDF is attachment `fil_4xykrjh0` on source message `msg_2qrvgz2s`. A later account-level collections email is a different level of evidence.

Ask **What was its due date?** to demonstrate a follow-up against the same reference. Ask **Show payment chase history for Leafly** to widen the scope to the vendor. The case cards now cover correspondence about several obligations.

## 3. Show where the system abstains

Ask **Did FPL send a final notice?** Open source `msg_2qugsxjo`. It requests **$66,279.00 by October 2** and warns about disconnection. This establishes an account-level collection notice. No invoice reference is verified, so the drawer leaves the invoice link unresolved. This is a good example of why a text match on a vendor name is insufficient evidence.

Ask **Open fil_4y4ncmhg**. The spreadsheet is present but password-protected. Contrast its reader status with **Which attachments are missing?** where the database lists files that never arrived in the supplied ZIP.

## 4. Explain the model and the evaluation

The pipeline uses local OCR, document layouts, message signals, a small fitted classifier and latent-semantic retrieval. A count, match or invoice amount comes from the evidence index. This lets a reviewer challenge an answer and inspect its source.

Ask a conversational question and watch what happens: the model chooses read-only evidence tools, and the records it used appear beneath the answer with the same table and source drawer the rest of the workspace uses. The model writes the prose; it cannot read the inbox and it supplies no count or amount of its own. When the tools do not establish something, the answer says so rather than filling the gap. The bounded loop of four model rounds and 1,400 completion tokens is the only inference spend in the project; ingestion stays local.

Open **Quality report**. Show an actual disagreement. Explain that 53/60 is message-label agreement with an independently assistant-reviewed sample; the invoice-field holdout uses different records and a different metric. Parsing, classification and reconciliation can fail independently. Human adjudication and sampled invoice-link precision would be the next measurements before deploying to finance operations.

## Technical landmarks

| Question | Source |
| --- | --- |
| How does the dump become messages? | `pipeline/sources.py` |
| What happens to scans and damaged files? | `pipeline/attachments.py` |
| Where are invoice fields and multi-invoice packets handled? | `pipeline/invoice_fields.py` |
| Which examples train the fallback? | `pipeline/classify.py`, `pipeline/build.py` |
| How does a free-form question retrieve evidence? | `pipeline/semantic.py`, `dist/agent.mjs` |
| How was quality checked? | `evaluation/README.md`, `tests/` |

# Restricted evaluation methodology

> Historical verification evidence: this document and its reference CSVs describe a restricted dataset. Retain them privately for reproducibility; do not include them in a public release without authorization. The fictional sample and generated fixtures support source-only verification.

The primary sample contains 60 of the 5,705 source messages. A separate AI reviewer read each message's subject, body, direction and attachment filenames and assigned one primary class before seeing the application's predictions. These are provisional reference labels. Vendor or human adjudication would strengthen them.

## Reproduce the sample

Use every row in `frontapp.frontapp_messages`, including inbound, outbound, and forwarded mail. For each row compute SHA-256 of the UTF-8 string `ledgerdesk-eval-v1:` followed by the PostgreSQL message `id` in its lowercase UUID form. Sort ascending by digest bytes and take the first 60. The row order in `reference.csv` follows that order. Join on `id` or the corresponding `frontapp_message_id`.

## Label decisions

- **Invoice** covers sending, forwarding or linking an invoice, including a shipping email that explicitly provides an invoice with the manifest. A first request to pay accompanies many new invoices.
- **Payment reminder** means the message follows up on a specific balance, upcoming due date or overdue payment. This includes an instruction to prepare a quantified outstanding payment for delivery. Generic payment terms or a conditional warning that applies to all recipients do not by themselves establish a chase.
- **Statement** covers an account summary as the primary item.
- **Remittance** covers advice, confirmation or acknowledgement of a payment.
- **Other** covers operational correspondence, requests for additional information and messages without sufficient evidence of a more specific purpose.

Read the newest author's action first. For a simple forward, inspect the forwarded material and attachments. A shipping message with no readable body and an ambiguous attachment name receives Other. Mixed-purpose messages can reasonably draw different labels. Each item gets one label to make the metric interpretable.

## Report scope

Report correct predictions divided by all 60 sampled messages. Count a missing prediction as incorrect. The sample contains 44 invoices, seven reminders, five other messages, two statements and two remittances. An always-invoice baseline scores 44/60 (73.3%). Per-class support is thin. Report the denominator with any class-level results.

The message classifier fits weak labels on this same inbox. The independent sample measures agreement on this snapshot. It does not estimate out-of-sample generalization to another organization.

The five separately chosen examples in `challenge.csv` exercise rare or ambiguous cases. Report these cases separately from the random sample. Both files contain message identifiers and labels. This evaluation measures message type. Field extraction accuracy, document classification, escalation and cross-message invoice linking require separate reference labels.

## Invoice fields

An independent document reading pass annotated six fields per invoice. The date is the issue date. An order date, tax date, or departure date alone leaves the issue date empty. The due date is an explicit calendar date. The issuer can be the issuing distributor, or the brand contact shown on a Nabis invoice. This dataset uses US dollar conventions. For invoices showing only a payable balance and no indicated paid amount, the payable balance is the amount reported, with its source cue preserved.

The first reading of 15 invoice-named PDFs identified incorrect or missing fields. Those documents became the regression set after changes to the parser. A **disjoint second sample of 15 PDFs** is the field holdout. The field extractor was frozen before reading these 15 documents. One AI reviewer supplied the labels independently of extractor output. The sample covers readable PDFs with invoice-like names, including shipping manifest names. It does not estimate performance on scans, spreadsheets, all document types or a new vendor's format.

| Holdout field | Correct values returned | Values in documents | Correctly left empty |
| --- | ---: | ---: | ---: |
| Invoice number | 14 | 15 | 0 |
| Issue date | 6 | 8 | 7 |
| Due date | 7 | 10 | 5 |
| Total | 15 | 15 | 0 |
| Issuer | 13 | 15 | 0 |
| Currency | 14 | 15 | 0 |

The parser returned 69 valid values out of 71 returned (97.2% precision) and recovered 69 of 78 values present (88.5% recall). Across 90 decisions including 12 correctly empty fields, 81 were correct. These measures describe this small sample and its layouts.

To reproduce the score, run from the project root:

```sh
python evaluation/score_fields.py /path/to/attachments.jsonl
python evaluation/score_fields.py /path/to/attachments.jsonl --reference evaluation/invoice_regression.csv
```

Each reference row stores only an attachment ID and SHA-256 fingerprints of normalized labels. Empty reference fields indicate abstentions. Scoring compares lowercase alphanumeric text and totals rounded to cents. This ignores punctuation and case in issuer names and identifiers. Monetary digits, date components and reference digits must match.

To reproduce selection, sort ZIP member paths ascending by the digest bytes of SHA-256 over a UTF-8 prefix plus the full ZIP member path. Select PDFs with at least 100 alphanumeric/underscore characters after extracting their sorted-layout text with PyMuPDF. Exclude repeated identical rendered texts. The first sample uses prefix `ledgerdesk-fields-v1:` and names containing “invoice”. The holdout uses `ledgerdesk-field-holdout-v2:`, excludes first-sample rendered text, and accepts original filenames matching the case-insensitive regex `invoice|^x-\d+|^\d{5,8}\.pdf$|^\d{7}_.*_eaze-`. Take the first 15 in each group. The regression set labels the first invoice for multi-invoice packets. Holdout scoring covers one invoice per selected document.

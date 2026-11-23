# Reviewing Ledgerdesk AP

## Choose an entry point

| Entry point | Dataset | Requirements |
| --- | --- | --- |
| [Hosted assessment](https://ledgerdesk-ap-review.claritysystemsstudio.chatgpt.site) | Complete assessment snapshot | Use the email address invited to the workspace. |
| Local repository | Six-message fictional sample | Authorized GitHub access, Node 20+ or Python 3.11+, modern browser. |
| Locally rebuilt index | Complete supplied SQL and attachment ZIP | Private source files, Python dependencies, optional Tesseract OCR; see the root README. |

The repository has two local serving modes. `node server/index.mjs` serves the evidence views **and** the conversational AI layer. A static host (`python -m http.server --directory dist`) serves the evidence views only; the Ask panel then reports the model as unavailable and produces no answer rather than an ungrounded one.

The repository and hosted workspace have separate access controls. A GitHub invitation does not grant hosted access, and a hosted invitation does not grant GitHub access. Reviewers requested by HQ: `kgimma` and `Stefan2142`.

## First three minutes

1. Start the local server using the root README, or open the hosted assessment workspace.
2. In local sample mode, ask **Trace invoice INV-1042**, then **What was its due date?** Inspect the original message and document evidence.
3. Ask **Which vendors sent final notices?** Open a result and distinguish an account notice from a verified invoice reference.
4. Ask **Which attachments are missing?** Inspect why the agent leaves missing evidence unresolved.
5. Open the quality report and distinguish reader coverage, message-label agreement and invoice-field quality.

For the complete assessment, use the source-specific examples in [WALKTHROUGH.md](../WALKTHROUGH.md). Those IDs belong to the private corpus and are not expected to resolve in the fictional sample.

## Technical reading order

1. [Architecture](architecture.md): data flow, local models and query boundaries.
2. [AGENT.md](../AGENT.md): operating rules and evidence discipline.
3. [Evaluation protocol](../evaluation/README.md): sampling, denominators and limitations.
4. [Query engine](../dist/agent.mjs): structured tools, follow-ups and retrieval.
5. [Pipeline](../pipeline/build.py): classification, field extraction and reconciliation.
6. [Tests](../tests/): evidence behavior and generated-document reader fixtures.

## Submission requested by HQ

Email **all meeting participants in a new email** with the hosted agent URL and GitHub repository URL. Share private GitHub access with `kgimma` and `Stefan2142`. Include enough context to find the operating instructions and run the project. A walkthrough video is optional. The meeting invitation says to avoid submitting materials by replying to the invitation because of its system limitations.

This document describes the requested handoff; it does not assert that emails were sent or access invitations accepted.

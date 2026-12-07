# Local demonstration guide

| Mode | Dataset | Runtime |
| --- | --- | --- |
| Local application | Bundled fictional sample | Node 20+ |
| Static evidence views | Bundled fictional sample | Python static server; no model answers |
| Authorized private dataset | Locally rebuilt index | Python dependencies, optional Tesseract OCR, Node server |

See the [README](../README.md) for commands and the [walkthrough](../WALKTHROUGH.md) for example questions. The browser renders the source records and tool payloads beside the generated prose. The static-only mode reports the model as unavailable.

## Technical reading order

- [Architecture](architecture.md)
- [Agent operating boundaries](../AGENT.md)
- [Evidence query engine](../dist/agent.mjs)
- [Document pipeline](../pipeline/build.py)
- [Source tests](../tests/)

Do not publish real inputs, derived evidence indexes or private evaluation records. The project is intended for technical inspection using fictional or otherwise authorized data.

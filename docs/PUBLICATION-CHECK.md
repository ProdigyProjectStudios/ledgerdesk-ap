# Publication gate — private working repository

**Do not change visibility yet.** This project contains a fictional sample and a separate set of historical restricted verification artifacts.

- The original raw SQL, attachment ZIP and derived corpus are excluded by .gitignore; verify all refs and history, not just HEAD.
- The four reference CSVs in evaluation contain source identifiers, labels or normalized field fingerprints. Retain them in restricted storage and exclude them from a clean public export unless rights are explicitly established.
- Historical commits contain private access details and source-specific walkthrough examples. Cleaning the current documents does not remove that history. Prefer a new clean-history public repository/export after rights clearance rather than changing the visibility of this repository.
- Review all source and assets for hardcoded credentials, private endpoints, real data, third-party rights and personally identifying information. Run a full-history secret scan and rotate any exposed credentials.
- Confirm ownership and permission to publish the implementation and assets. A portfolio use case does not establish those rights.
- Run Node tests, Python generated-document tests, and smoke-test the fictional sample before release. Do not copy the restricted corpus or private hosting configuration into a public demo.

Current changes remove recruitment-facing documentation and presentation labels; they do not claim a completed security audit or permission to publish.

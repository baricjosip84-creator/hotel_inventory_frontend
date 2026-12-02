# Inventory Batch 246 R4 — targeted DOM comparison (2026-12-02)

Current GitHub R3: 10/12 PASS, same failed TPROD-076 and TPROD-077. Cumulative confirmed tenant originals: 2,702/2,938 (91.97%).

R3 diagnostic counts (direct GitHub evidence):
- TPROD-076: `governanceHeading=0`, `governanceSection=0`, `governanceButtons=0`, `refreshGovernanceButton=0`, `reviewQueueHeading=0`.
- TPROD-077: `governanceHeading=0`, `reviewQueueHeading=0`, `reviewerGuidanceHeading=0`, `syntheticQueueItem=0`, `exportReviewButton=0`.

The expected governance control and review queue headings are absent from the live DOM in this run. The previously uploaded `src/pages/products/ProductCostGovernanceSummaryPanel.tsx` and `ProductCostGovernanceReviewPanel.tsx` sources contain those UI elements. It remains unverified whether this is a deployed-source mismatch, conditional mount, localization, or runtime issue.

One changed file in this ZIP:
- `playwright-inventory/scripts/prepare-batch-246-runtime.mjs`

This extends the R3 runtime overlay with read-only, scoped DOM summaries for the two failing tests, showing section headings, the closest section to the visible cost-basis text, button labels there, and whether fixture text is present. No assertions, test IDs, network fixtures, auth gates, original tests, or application code change. No user values/credentials, URLs, storage or screenshots are dumped. Same 12 tests run through BULK_SAFE_17, check-batch-246-executed remains strict fail-on-unresolved.

User actions: unzip into root of `hotel_inventory_frontend`, preserving folder path; replace existing .mjs; commit+push; after frontend deployment Ready run Inventory - original 9900 Playwright suite with Group BULK_SAFE_17 / Confirmation ORIGINALTESTS; upload resulting GitHub logs ZIP. Do not reapply B246 APPLICATION artifact and do not weaken failure checks.

Caution: This is a diagnostic next batch, NOT a proven fix. Do not claim new passes before a green original test run.

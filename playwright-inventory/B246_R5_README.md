# Inventory Playwright — Batch 246 R5, cost-governance fixture correction

## Result in latest real GitHub run (R4, logs_126964338773.zip)
- 10 of 12 selected original tests passed; the same TPROD-076 and TPROD-077 failed.
- GitHub read-only DOM diagnostic: governance headings, content sections, and even `.io-products-page` were absent after initial navigation. The failure is consistent with a React render crash or route fallback, **not** confirmed simply to be a missing UI button.
- Confirmed cumulative ledger: **2,702/2,938 tenant (91.97%)**, **2,702/9,900 original total (27.29%)**. No R5 PASS is claimed.

## Newly identified source-backed likely root cause
The original test fixture `playwright-inventory/tests/tenant/products/products.spec.ts` (restored from 230 FULL) provides the following *incomplete synthetic responses*:

1. `cost-governance-signoff-summary`: lacks `blockers`, `warnings`, `evidence_summary`; actual `ProductCostGovernanceAuditSignoffPanel.tsx` reads `.blockers.length`, `.warnings.length`, and `.evidence_summary.checklist_items` when that response finishes loading. These undefined fields can throw during React rendering.
2. `cost-governance-review-queue`: its one row lacks `evidence` (also `queue_type` and `owner_hint`). Actual `ProductCostGovernanceReviewPanel.tsx` calls `reviewQueueDisplayLabel(item.evidence)`, which calls `.includes('_')`; undefined evidence can throw during render.

When a response resolves after the Cost controls screen briefly appears, either exception can unmount the Products tree, explaining the R4 DOM observations. This is a **strong root-cause hypothesis from supplied source**, not yet verified by a browser error stack.

## Exactly one changed file
- `playwright-inventory/scripts/prepare-batch-246-runtime.mjs`

This file retains all previous B246 R4 exact-ID prep and source controls, but corrects ONLY those two incomplete synthetic API fixtures at runtime using exact-match source anchors and assertions. No original test ID, test body assertion, route/permission gate, application source, auth, or backend behavior is changed. Full previous R4 diagnostics remain available in console logs.

## User action
1. Extract this ZIP into the **root** of `hotel_inventory_frontend`, preserving the directory structure; replace the **one** `.mjs` file.
2. Commit and push that one file.
3. GitHub → Actions → **Inventory - original 9900 Playwright suite** → **Run workflow**. Group `BULK_SAFE_17`; confirmation `ORIGINALTESTS`.
4. Upload the resulting `logs_....zip` here.

No new frontend application deployment is required by this ZIP, since it modifies only the test runner preparation script. **Do not install the older B246-APPLICATION-CHANGED-FILES artifact.**

Expected: if fixture crashes were the sole cause, both originals should now be able to reach their unchanged assertions. They must pass in GitHub before ledger promotion.

# Inventory — B247 R5 permission-correct execution split

## Actual cause and source evidence

Latest GitHub log `logs_127060001541.zip`: 6/9 PASS; 3 FAIL (`TIU-032`, `TST-038`, `TST-039`). The original 234-case ledger itself marks these three `BLOCKED_CURRENT_ROLE_CAPABILITY` (not confirmed application defects). The browser source renders the Record usage tab only with inventory_usage.record OR inventory_usage.bulk_record, and the active Consume Stock action requires both stock.consume and inventory_usage.record. The production login under this workflow does not provide usable capability for these cases; therefore rerunning them under that account cannot establish the expected behavior.

This package changes **only execution routing and the ledger**: 6 permitted guarded-production cases, 228 requiring actual isolated tenant, including the 3 above. All 9,900 original tests, test bodies, expectations and network write guards remain unchanged.

## Result expectations (before isolated environment exists)

Confirmed from prior log: 2,710 / 2,938 PASS; 228 outstanding. R5 is **not another test PASS**. If the isolated environment remains unconfigured, all 228 are explicitly BLOCKED/NOT RUN and final job stays RED. The same 6 production cases may rerun and pass; do not count them twice.

## Isolated test environment

Requires an entirely separate frontend/backend/database with test-only data and a real tenant login entitled to `inventory_usage.record`, `inventory_usage.bulk_record`, `stock.consume`. Additionally, the other 225 scenarios require 88 distinct permission-specific user accounts and one synthetic-token scenario. Existing workflow requires environment variable `INVENTORY_DISPOSABLE_ORIGIN`, account-secret JSON `INVENTORY_DISPOSABLE_ROLE_ACCOUNTS`, and explicit `YES_DISPOSABLE` approval. Do not copy production credentials or use production databases.

## One apply step

Extract ZIP at root of `hotel_inventory_frontend`, preserving its folders. Commit and push changed files. For the existing Inventory - original 9900 Playwright suite run `BULK_SAFE_17` + `ORIGINALTESTS` after GitHub validation is green. No new checkbox. Test verdict can only change after live browser runs.

No synthetic privilege injection, no modified tests, no assertion weakening, no fake pass.

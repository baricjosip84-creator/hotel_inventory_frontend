# Inventory Management App — Batch 247: one consolidated tenant-closure run

Date: 2026-12-02. Based on the user-reported GREEN Batch 246 R6 workflow.

## Accurate status

- Original tenant test count: **2,938**, subset of the full **9,900** tests.
- Previously credited: **2,692** from confirmed prior log ledger plus **12** from user-reported GREEN R6 => **2,704/2,938 (92.04%)**. B247 cannot independently read R6's complete new log; the additional 12 are conditional on R6's green run actually being the guarded 12/12 job.
- Outstanding: **234 distinct original tenant IDs**; no old PASS is selected again.
- One single B247 execution attempts **nine guarded production IDs**, plus **225 strictly isolated-environment IDs** when the real disposable role accounts are configured.
- The 225 isolated IDs are **224 permission-role fixtures** and **one synthetic-JWT scenario**. These must not be executed against the live Vercel/Render environment with the normal admin account.

## Exactly how to run

1. Extract **INVENTORY_PLAYWRIGHT_BATCH_247_TENANT_CLOSURE_CHANGED_FILES_ONLY.zip** into the root of `hotel_inventory_frontend`, retaining folders and replacing only the matching paths. Commit and push all included changes. This includes three GitHub-generated current-source application fixes from the separately verified B246 artifact.
2. Confirm frontend Vercel deployment is **Ready** and GitHub frontend validation is green.
3. GitHub -> Actions -> **Inventory - original 9900 Playwright suite** -> **Run workflow**.
4. Choose group `BULK_SAFE_17`; set confirmation to `ORIGINALTESTS`; **tick the new `tenant_closure_247` checkbox**; click the green Run workflow button. Do **not** click Re-run jobs.
5. At completion, upload that run's **GitHub logs ZIP** here. Logs explicitly print the PASS, FAIL, SKIP and NOT RUN counts for both phases and the conditional tenant total.

## Important access prerequisite for all 234

The existing GitHub production E2E credentials can authenticate for the nine guard-protected scenarios; **these cannot substitute for isolated, permission-restricted role accounts**.

To really execute the other 225 tests, three GitHub settings must already exist in the existing **Production** environment (or be configured there):

- Repository/environment variable `INVENTORY_DISPOSABLE_ORIGIN`: exact URL origin of a separate isolated test frontend/backend, e.g. an approved disposable custom domain (never the live Vercel/Render origin).
- Repository/environment variable `INVENTORY_DISPOSABLE_APPROVED`: exactly `YES_DISPOSABLE` once the destination has been verified to contain no production data.
- Repository/environment secret `INVENTORY_DISPOSABLE_ROLE_ACCOUNTS_JSON`: a JSON object with `tenant: {email,password}` and `roles: {PW_GOVERNOR: {email,password}, ...}` providing all 88 distinct permission profiles listed in `playwright-inventory/B247_ROLE_REQUIREMENTS.csv`. Accounts must genuinely have those server-side permissions inside the **same isolated tenant**. Never invent credentials or spoof permission state.

No new workflows, tools, installations, fake PASS rows, or changes to original assertions were added. Only the original Sessions test's **import adapter** is swapped at CI runtime so production write protection applies to its actual test body; its assertion text is unchanged.

If the isolated role settings **do not exist**, the workflow safely executes the nine production-guarded original tests, records the other **225 as NOT RUN/BLOCKED**, and correctly stays **RED**. This is intentional; a successful CI build, mock, or static check cannot count as a real browser PASS. Setting up those real isolated accounts/environment is an external acceptance blocker, not fixable by editing test assertions.

## Application corrections included

These three files are copied verbatim from the B246 **GitHub-generated** current-source application fix artifact (commit `bea2fe3d549957b953173b6ff20b8a0692725f22`). Source and candidate SHA256 hashes are pinned in `B247_APPLICATION_FIX_PROVENANCE.json`:

- `src/pages/SessionsPage.tsx` — contextual logout warning for `TSES-039`.
- `src/pages/products/ProductPackagesPanel.tsx` — contextual package archive confirmation for `TPROD-034`. The source-before hash exactly matches the Products folder uploaded by the user.
- `src/pages/ShipmentsPage.tsx` — atomic shipment pagination reset for `TSH-069`.

The B246 generator's CI build and targeted checks passed at its candidate commit. This B247 package has passed **local static/script/source/manifest** checks, not an actual new production Playwright run. If any of these three production application files were independently edited after that candidate commit, reconcile that newer code rather than overwriting it blindly.

## Verification performed locally on B247

- 9,900 test declarations and 152 spec files still present in the recovered base source.
- Exact reconciliation: 2,692 previous ledger + 12 user-reported B246 R6 + 234 outstanding = 2,938, with zero duplicate IDs.
- Nine production candidates / 225 disposable-only cases; 224 original role-gate cases and one synthetic token; 88 role profiles enumerated.
- Existing GitHub workflow retained and YAML parsed. Group menu unchanged so existing strict historical checks are unaffected. B246 normal run still works when the new checkbox is off.
- `node --check` all three added scripts, TypeScript config syntax checked, and dry-run source validation PASS.
- Local simulated runner *control-flow* test ensured a missing isolated environment cannot produce false green. Simulated test results are **not actual browser results** and were **not** credited.
- App file SHA256s match the previously build-verified B246 artifact; source-before hash verified for ProductPackagesPanel against the user's uploaded folder.

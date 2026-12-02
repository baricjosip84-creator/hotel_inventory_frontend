B247 R2 — SINGLE WORKFLOW CORRECTION — December 2, 2026

Reason: Earlier B247 required a third checkbox, even when BULK_SAFE_17 and ORIGINALTESTS were correctly selected. Screenshot of run #89 shows the B246 fix job ran, meaning B247 closure did not activate in that run.

Changed file:
.github/workflows/inventory-original-suite.yml

Behavior after this change:
* Group BULK_SAFE_17 and confirmation ORIGINALTESTS automatically selects the B247 remaining-234 tenant closure.
* No extra checkbox.
* Legacy B246-only steps and b246-current-source-fix job skip.
* Existing B247 guarded runner preserves production read-only safeguards.
* If isolated tenant and role accounts aren't configured, 225 tests report BLOCKED: they do not pass automatically.

INSTRUCTIONS:
1. IMPORTANT: This ZIP is a surgical update to the earlier B247 ZIP. Apply original B247 ZIP FIRST (its runner/ledger must exist).
2. Replace .github/workflows/inventory-original-suite.yml with the file in this ZIP. Commit + push.
3. GitHub Actions -> Inventory - original 9900 Playwright suite -> Run workflow -> BULK_SAFE_17, ORIGINALTESTS. No third checkbox.
4. Upload the new GitHub logs ZIP.

VERIFICATION: YAML parsed; B247 branch selected on BULK_SAFE_17; old B246 job disabled; no tests or app code edited. Not a Playwright pass claim.

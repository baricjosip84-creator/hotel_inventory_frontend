# Inventory Management App — Batch 248 status (2026-12-03)

**Prior genuine tenant browser acceptance:** 2,710 / 2,938 = **92.24%**.
**Still not genuinely verified:** **228**.

## What B248 implements
- New dedicated GitHub Actions workflow runs the **228 remaining original browser/UI assertions** in one large batch.
- Uses the current repository's frontend only, launched on localhost inside a temporary GitHub Actions runner.
- Creates browser-only simulated role/session responses, so no additional permanent test environment, deployment, account or database is required.
- All real network API traffic is directed to a closed localhost port; no production writes can be made from this workflow.
- Changes to old test imports/session fixtures happen only inside the ephemeral runner, not in the repository; no test assertions weakened.
- Produces exact PASS/FAIL/NOT RUN for the simulated screen tests and uploads a report artifact.

## What it does *not* prove
- Backend authorization for 88 distinct permission profiles, authenticated sessions, or database persistence. Simulated UI PASS **does not** increase 2,710/2,938 genuine end-to-end pass.
- Source review cannot replace running Playwright. GitHub browser results are not yet available.

## Classification of the 228 cases
- 224: different real role/permission profiles required; some role calls are inside shared helpers rather than test bodies
- 3: current account lacks `inventory_usage.record`, `inventory_usage.bulk_record`, or `stock.consume` needed for the screen controls
- 1: a browser-only support-session token case

## Local verification performed
- 9,900 original test declarations preserved after temporary adaptation
- Exactly 228 remaining IDs selected from the B247 ledger across 37 spec files
- JavaScript parser PASS; TypeScript parser PASS; YAML parser PASS
- Strict two-loopback-ports configuration verified
- No application files or original source assertions included in ZIP

## What to do
Extract changed-files ZIP in frontend repository, commit/push. GitHub → Actions → **Inventory - B248 remaining 228 browser UI checks (mock identities)** → **Run workflow**. When done, share the artifact or logs ZIP.

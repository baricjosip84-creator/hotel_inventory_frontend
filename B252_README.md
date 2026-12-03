# Inventory Playwright — Batch 252 (3 December 2026)

## Confirmed B249 #3 error

The B249 run failed all three original UI tests after B251 resolved the earlier navigation-attention crash. Its current error is `Cannot read properties of undefined (reading 'name')`, pointing into Vite-transformed `AppLayout`. The uploaded current `src/layouts/AppLayout.tsx` shows `tenantSubscriptionAccess?.tenant.name` as well as unconditional `write_access.allowed` and `plan_limit_blocked_resources.length` access when subscription data resolves.

The existing B251 fake API returned `{}` for `GET /tenants/subscription-access`. The original tenant suite's established fixtures return the required `tenant`, `write_access`, `plan_usage`, `plan_limit_blocked_resources`, and `feature_entitlements`.

## Changed file

- `playwright-inventory/support/b248SimulatedSession.ts` only. Adds one **read-only, GitHub-local** response for `GET /tenants/subscription-access`, including required tenant/plan fields. It retains B251 dynamic operational attention, B250 permission routing, blocked external API port and no-unmocked-write policy.

No application files or original Playwright assertions are modified.

## Exact steps

1. Unzip at the root of `hotel_inventory_frontend`, retaining folders; replace one `.ts` file.
2. Commit/push to GitHub.
3. GitHub Actions → **Inventory - B249 3-case UI root cause (no production access)** → **Run workflow** → branch **main** → **Run workflow**.
4. Upload that NEW run's **Download log archive** ZIP.

**No production data access. No real tenant passes claimed.** Actual tenant E2E remains **2,710/2,938**, pending new proof. If the three checks fail for a different reason, use the new logs to address that cause rather than blindly altering the source.

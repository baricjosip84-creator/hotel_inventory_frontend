# Inventory Playwright — Batch 251, operational attention fixture correction

## GitHub evidence (Batch 250)
The new B249 three-case run (GitHub #47130356646) ran TAPE-013, TADM-021 and TUSR-042. All three failed with `TypeError: Cannot read properties of undefined (reading 'requires_attention')` in `src/layouts/AppLayout.tsx:252`. The synthetic token and `/permissions/me` permission data were present in the browser, so the shared block is the mock navigation attention response, not a proven real-app failure.

## Exact change
`playwright-inventory/support/b248SimulatedSession.ts` only. B250 supplied a partial hardcoded set of attention sections; B251 reads the current `type NavOperationalAttentionSummary` keys from the checked-out `src/layouts/AppLayout.tsx` and supplies all those sections as idle/non-actionable response fields. It fails loudly if the type is absent or unrecognized instead of silently reporting a green run. No original spec, assertion, app source, production URL or production data is changed.

## Do this
1. Extract the ZIP to the root of `hotel_inventory_frontend`, preserving paths; replace the one `.ts` file.
2. Commit/push the changed file.
3. GitHub Actions → **Inventory - B249 3-case UI root cause (no production access)** → Run workflow → main.
4. Upload that run's **Download log archive** ZIP, not the large artifact.

## Verification limits
Local checks validate the generated TypeScript syntax and that all typed sections are included. The full browser tests still require GitHub. Simulated-role UI passes do not certify real backend permissions. Real tenant status remains **2,710/2,938**, with 228 unverified.

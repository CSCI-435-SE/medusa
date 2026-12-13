---
"@medusajs/core-flows": patch
"@medusajs/types": patch
---

feat(core-flows,types): keep a cart's checkout hold in step with its items. Added items and raised quantities are held until the hold's current expiry, removed items and lowered quantities are released right away, and an added item or raised quantity that can't be held fails with an error naming it while the rest stays held. The cart's own held units now count as available to it when its items change

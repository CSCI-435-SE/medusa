---
"@medusajs/core-flows": patch
"@medusajs/medusa": patch
"@medusajs/types": patch
"@medusajs/inventory": patch
"@medusajs/store": patch
---

feat(core-flows,medusa,types,inventory,store): hold a cart's stock for a set time when the shopper starts paying. Holds are reservations with an `expires_at`, controlled by the new store settings `checkout_hold_enabled` (default off) and `checkout_hold_minutes` (default 15). Going back to the payment step restarts the timer up to one hour after the cart's first hold, placing the order turns the hold into the order's reservation, and expired holds are released before stock is checked and by a job every minute

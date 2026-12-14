---
"@medusajs/medusa": patch
"@medusajs/core-flows": patch
"@medusajs/types": patch
"@medusajs/js-sdk": patch
"@medusajs/dashboard": patch
---

feat(medusa,core-flows,types,js-sdk,dashboard): manage checkout holds from the admin

Store owners can turn checkout holds on and off and set the hold length (1 to 60 minutes) with the existing store update API and a new section on the store settings page. Turning holds off releases the active holds. The inventory item page lists its active holds (`GET /admin/inventory-items/:id/checkout-holds`) with a release action (`DELETE /admin/checkout-holds/:id`), and the location levels table has a new Held column.

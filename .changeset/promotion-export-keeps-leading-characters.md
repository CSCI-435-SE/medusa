---
"@medusajs/core-flows": patch
---

fix(core-flows): keep a leading -, =, + or @ in exported promotion codes

The promotion CSV export passed `preventCsvInjection` to json-2-csv, which left trims `=`, `+`, `-`, `@`, tab and carriage return from every string cell, so a promotion coded `-SALE` was exported as `SALE` and the file no longer imported back as the same promotion.

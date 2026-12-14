import { readFileSync } from "fs"
import { join } from "path"
import { describe, expect, it } from "vitest"

import en from "../en.json"

// AC 12: all new text is translatable. Every text in the checkout hold
// screens must come from an i18n key that exists in the English file, not
// from a hardcoded string.
const SRC = join(__dirname, "../../..")
const FILES = [
  "routes/store/store-detail/components/store-checkout-holds-section/store-checkout-holds-section.tsx",
  "routes/inventory/inventory-detail/components/inventory-item-checkout-holds.tsx",
  "routes/inventory/inventory-detail/components/location-levels-table/use-location-list-table-columns.tsx",
]

const lookup = (key: string) =>
  key
    .split(".")
    .reduce<any>((value, part) => (value ? value[part] : undefined), en)

describe("checkout hold translations", () => {
  const keys = FILES.flatMap((file) => {
    const source = readFileSync(join(SRC, file), "utf8")
    return Array.from(source.matchAll(/\bt\(\s*"([^"]+)"/g)).map((m) => m[1])
  })

  it("uses translation keys in the new screens", () => {
    expect(keys.length).toBeGreaterThan(20)
  })

  it.each(Array.from(new Set(keys)))("has an English text for %s", (key) => {
    expect(typeof lookup(key)).toBe("string")
    expect(lookup(key).length).toBeGreaterThan(0)
  })

  it("has every key the screens need under the checkout holds sections", () => {
    for (const key of [
      "store.checkoutHolds.header",
      "store.checkoutHolds.enabled",
      "store.checkoutHolds.minutes",
      "store.checkoutHolds.minutesError",
      "inventory.held",
      "inventory.checkoutHolds.header",
      "inventory.checkoutHolds.empty",
      "inventory.checkoutHolds.release",
      "inventory.checkoutHolds.releaseTitle",
    ]) {
      expect(typeof lookup(key), key).toBe("string")
    }
  })
})

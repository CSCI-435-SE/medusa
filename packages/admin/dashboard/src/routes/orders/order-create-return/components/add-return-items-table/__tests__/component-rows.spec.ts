import { describe, expect, it } from "vitest"

import { getReturnableQuantity } from "../../../../../../lib/rma"
import { getBundleComponentRows, parseComponentRowId } from "../component-rows"

/**
 * The Camera kit from the issue scenario: a $1,000 kit, two of them delivered.
 * Each kit holds one camera ($666.67 of the price), two lenses ($250.00) and
 * one bag ($83.33). `refund_share` is the share for every unit on the line, so
 * the per-unit refund is the share divided by `units`.
 */
const kit = {
  id: "ordli_kit",
  title: "Camera kit",
  metadata: {
    bundle: {
      components: [
        {
          variant_id: "variant_camera",
          title: "Camera body",
          quantity: 1,
          units: 2,
          refund_share: 1333.34,
        },
        {
          variant_id: "variant_lens",
          title: "Lens",
          quantity: 2,
          units: 4,
          refund_share: 1000.0,
        },
        {
          variant_id: "variant_bag",
          title: "Bag",
          quantity: 1,
          units: 2,
          refund_share: 166.66,
        },
      ],
    },
  },
  detail: {
    fulfilled_quantity: 2,
    delivered_quantity: 2,
    return_requested_quantity: 0,
    return_received_quantity: 0,
    return_dismissed_quantity: 0,
  },
} as any

describe("parseComponentRowId", () => {
  it("splits a component row id into its line and its component", () => {
    expect(parseComponentRowId("ordli_kit::variant_bag")).toEqual({
      item_id: "ordli_kit",
      component_variant_id: "variant_bag",
    })
  })

  it("leaves an ordinary line id alone", () => {
    expect(parseComponentRowId("ordli_shirt")).toEqual({
      item_id: "ordli_shirt",
    })
  })
})

describe("getBundleComponentRows", () => {
  it("makes one row per component, keyed by line and component (AC 13)", () => {
    const rows = getBundleComponentRows(kit, [])

    expect(rows.map((row) => row.id)).toEqual([
      "ordli_kit::variant_camera",
      "ordli_kit::variant_lens",
      "ordli_kit::variant_bag",
    ])
  })

  it("shows how many of each component are left (AC 1)", () => {
    // Two kits delivered: 2 cameras, 4 lenses, 2 bags.
    const rows = getBundleComponentRows(kit, [])

    expect(rows.map((row) => getReturnableQuantity(row))).toEqual([2, 4, 2])
  })

  it("prices a row at the component's share of the bundle, per unit", () => {
    // The bag is 166.66 across 2 units, so 83.33 each, and both are left.
    const bag = getBundleComponentRows(kit, [])[2]

    expect(bag.refundable_total).toBeCloseTo(166.66, 2)
  })

  it("takes already returned units off the quantity left", () => {
    const returns = [
      {
        id: "ret_1",
        items: [
          {
            item_id: "ordli_kit",
            quantity: 1,
            received_quantity: 0,
            metadata: { bundle_component: { variant_id: "variant_bag" } },
          },
        ],
      },
    ] as any

    const bag = getBundleComponentRows(kit, returns)[2]

    // One of the two bags is already on a return, so one is left and the row
    // is priced for that one.
    expect(getReturnableQuantity(bag)).toEqual(1)
    expect(bag.refundable_total).toBeCloseTo(83.33, 2)
  })

  it("still lists a component with nothing left, so it cannot be picked (AC 1)", () => {
    const returns = [
      {
        id: "ret_1",
        items: [
          {
            item_id: "ordli_kit",
            quantity: 2,
            received_quantity: 0,
            metadata: { bundle_component: { variant_id: "variant_bag" } },
          },
        ],
      },
    ] as any

    const rows = getBundleComponentRows(kit, returns)
    const bag = rows.find((row) => row.component_variant_id === "variant_bag")

    expect(bag).toBeDefined()
    expect(getReturnableQuantity(bag!)).toEqual(0)
  })

  it("is empty for a line that is not a bundle (AC 10)", () => {
    expect(
      getBundleComponentRows({ id: "ordli_shirt", metadata: null } as any, [])
    ).toEqual([])
  })
})

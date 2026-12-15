import { describe, expect, it } from "vitest"

import {
  findReturnItemAction,
  getReturnFormRows,
  returnRowKey,
} from "../return-rows"

/**
 * The Camera kit from the issue scenario. A single-item return leaves the
 * line's `return_requested_quantity` at 0 (#113), so the expected rows below
 * are worked out from the RETURN_ITEM actions the server writes, not from the
 * line's returned quantity.
 */
const componentAction = (
  id: string,
  variantId: string,
  quantity: number,
  extra: Record<string, unknown> = {}
) => ({
  id,
  action: "RETURN_ITEM",
  details: {
    reference_id: "ordli_kit",
    quantity,
    metadata: {
      bundle_component: { variant_id: variantId, title: variantId, amount: 1 },
    },
    ...extra,
  },
})

describe("returnRowKey", () => {
  it("tells two components of the same bundle line apart (AC 13)", () => {
    const bag = { item_id: "ordli_kit", component_variant_id: "variant_bag" }
    const lens = { item_id: "ordli_kit", component_variant_id: "variant_lens" }

    expect(returnRowKey(bag)).not.toEqual(returnRowKey(lens))
  })

  it("tells a component apart from the whole line", () => {
    expect(returnRowKey({ item_id: "ordli_kit" })).not.toEqual(
      returnRowKey({
        item_id: "ordli_kit",
        component_variant_id: "variant_bag",
      })
    )
  })
})

describe("getReturnFormRows", () => {
  it("makes a row for a component return the line's quantity does not show (AC 12)", () => {
    const rows = getReturnFormRows([
      {
        id: "ordli_kit",
        actions: [componentAction("act_bag", "variant_bag", 1)],
        detail: { return_requested_quantity: 0 },
      },
    ])

    expect(rows).toEqual([
      {
        item_id: "ordli_kit",
        component_variant_id: "variant_bag",
        quantity: 1,
        reason_id: null,
        note: null,
      },
    ])
  })

  it("keeps both components of one bundle line (AC 13)", () => {
    const rows = getReturnFormRows([
      {
        id: "ordli_kit",
        actions: [
          componentAction("act_bag", "variant_bag", 1),
          componentAction("act_lens", "variant_lens", 2),
        ],
        detail: { return_requested_quantity: 0 },
      },
    ])

    expect(rows.map((row) => row.component_variant_id)).toEqual([
      "variant_bag",
      "variant_lens",
    ])
    expect(rows.map((row) => row.quantity)).toEqual([1, 2])
  })

  it("carries each component's own reason and note (AC 14)", () => {
    const rows = getReturnFormRows([
      {
        id: "ordli_kit",
        actions: [
          {
            ...componentAction("act_bag", "variant_bag", 1, {
              reason_id: "rr_damaged",
            }),
            internal_note: "strap torn",
          },
        ],
        detail: { return_requested_quantity: 0 },
      },
    ])

    expect(rows[0].reason_id).toEqual("rr_damaged")
    expect(rows[0].note).toEqual("strap torn")
  })

  it("does not put a component's reason on the whole-line row", () => {
    // Both actions are RETURN_ITEM, so taking the first one would copy the
    // bag's reason onto the row returning the rest of the kit.
    const rows = getReturnFormRows([
      {
        id: "ordli_kit",
        actions: [
          {
            ...componentAction("act_bag", "variant_bag", 1, {
              reason_id: "rr_damaged",
            }),
            internal_note: "strap torn",
          },
          {
            id: "act_whole",
            action: "RETURN_ITEM",
            internal_note: "customer changed their mind",
            details: {
              reference_id: "ordli_kit",
              quantity: 1,
              reason_id: "rr_unwanted",
              metadata: null,
            },
          },
        ],
        detail: { return_requested_quantity: 1 },
      },
    ])

    const whole = rows.find((row) => !row.component_variant_id)

    expect(whole).toMatchObject({
      quantity: 1,
      reason_id: "rr_unwanted",
      note: "customer changed their mind",
    })
  })

  it("still makes one row for an ordinary line returned whole (AC 10)", () => {
    const rows = getReturnFormRows([
      {
        id: "ordli_shirt",
        actions: [
          {
            id: "act_shirt",
            action: "RETURN_ITEM",
            details: { reference_id: "ordli_shirt", quantity: 2 },
          },
        ],
        detail: { return_requested_quantity: 2 },
      },
    ])

    expect(rows).toEqual([
      {
        item_id: "ordli_shirt",
        component_variant_id: null,
        quantity: 2,
        reason_id: null,
        note: null,
      },
    ])
  })

  it("makes no row for a line that is not being returned", () => {
    expect(
      getReturnFormRows([
        {
          id: "ordli_shirt",
          actions: [],
          detail: { return_requested_quantity: 0 },
        },
      ])
    ).toEqual([])
  })
})

describe("findReturnItemAction", () => {
  const kit = {
    id: "ordli_kit",
    actions: [
      componentAction("act_bag", "variant_bag", 1),
      componentAction("act_lens", "variant_lens", 2),
      {
        id: "act_whole",
        action: "RETURN_ITEM",
        details: { reference_id: "ordli_kit", quantity: 1, metadata: null },
      },
    ],
    detail: { return_requested_quantity: 1 },
  } as any

  it("finds the action for the component the row is for (AC 13)", () => {
    expect(findReturnItemAction(kit, "variant_lens")?.id).toEqual("act_lens")
  })

  it("does not return the first component's action for another component", () => {
    expect(findReturnItemAction(kit, "variant_bag")?.id).toEqual("act_bag")
  })

  it("finds the whole-line action, not a component's", () => {
    expect(findReturnItemAction(kit, null)?.id).toEqual("act_whole")
  })

  it("is undefined for a component that is not on the return", () => {
    expect(findReturnItemAction(kit, "variant_camera")).toBeUndefined()
  })
})

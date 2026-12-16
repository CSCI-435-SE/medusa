import { describe, expect, it } from "vitest"

import {
  findReturnItemAction,
  getReturnFormRows,
  getReturnTotal,
  getRowSync,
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

describe("getReturnTotal", () => {
  // AC 12. The Camera kit is $1,000 split 666.67 / 250.00 / 83.33 between the
  // camera, the lens and the bag. The expected totals below are those shares
  // added to what the preview reports, not what the form currently displays.
  const kitWithComponents = (amounts: number[]) =>
    ({
      id: "ordli_kit",
      actions: amounts.map((_amount, i) =>
        componentAction(`act_${i}`, `variant_${i}`, 1, {})
      ),
      detail: { return_requested_quantity: 0 },
    } as any)

  const withAmounts = (amounts: number[]) => {
    const line = kitWithComponents(amounts)

    line.actions.forEach((action: any, i: number) => {
      action.details.metadata.bundle_component.amount = amounts[i]
    })

    return line
  }

  it("adds the components' refunds to a total that leaves them out", () => {
    // A return of only the bag: the preview reports 0 because the line's
    // returned quantity never moved, so the total is the bag's share alone.
    expect(
      getReturnTotal({ return_requested_total: 0 }, [withAmounts([83.33])])
    ).toBeCloseTo(83.33, 2)
  })

  it("adds them on top of a whole-line return in the same request", () => {
    // A shirt returned whole for 20.00, plus the bag at 83.33.
    expect(
      getReturnTotal({ return_requested_total: 20.0 }, [withAmounts([83.33])])
    ).toBeCloseTo(103.33, 2)
  })

  it("adds up several components of one bundle", () => {
    expect(
      getReturnTotal({ return_requested_total: 0 }, [
        withAmounts([83.33, 250.0]),
      ])
    ).toBeCloseTo(333.33, 2)
  })

  it("is the preview's own total when no bundle component is returned", () => {
    expect(
      getReturnTotal({ return_requested_total: 42.5 }, [
        { id: "ordli_shirt", actions: [], detail: {} } as any,
      ])
    ).toEqual(42.5)
  })
})

describe("getRowSync", () => {
  const row = (over: Record<string, unknown> = {}) =>
    ({
      item_id: "ordli_kit",
      component_variant_id: "variant_bag",
      quantity: 1,
      reason_id: null,
      note: null,
      ...over,
    } as any)

  it("takes a changed quantity from the preview", () => {
    expect(
      getRowSync(row({ quantity: 1 }), row({ quantity: 3 }))
    ).toMatchObject({ quantity: 3 })
  })

  it("keeps a note the admin has typed but the preview has not caught up with", () => {
    const typed = row({ note: "strap torn", reason_id: "rr_damaged" })

    // The preview still has no note. Syncing must not revert what was typed.
    expect(getRowSync(typed, row({ note: null, reason_id: null }))).toBeNull()
  })

  it("keeps the typed note even when the quantity does change", () => {
    const typed = row({ quantity: 1, note: "strap torn" })
    const synced = getRowSync(typed, row({ quantity: 2, note: null }))

    expect(synced).toMatchObject({ quantity: 2, note: "strap torn" })
  })

  it("does nothing when the row already matches", () => {
    expect(getRowSync(row(), row())).toBeNull()
  })
})

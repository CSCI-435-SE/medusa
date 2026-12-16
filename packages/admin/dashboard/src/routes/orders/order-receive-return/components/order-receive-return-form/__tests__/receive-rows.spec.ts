import { describe, expect, it } from "vitest"

import {
  buildReceiveItemPayload,
  findReceiveAction,
  getReceiveRows,
} from "../receive-rows"

/**
 * A return holding the bag and the lens of one Camera kit, plus a shirt from
 * an ordinary line. Both bundle items sit on the same order line, which is
 * why the form cannot take one row per line (AC 7).
 */
const orderLines = new Map<string, any>([
  [
    "ordli_kit",
    { id: "ordli_kit", title: "Camera kit", product_title: "Camera gear" },
  ],
  [
    "ordli_shirt",
    { id: "ordli_shirt", title: "Shirt", product_title: "Clothing" },
  ],
])

const returnItems = [
  {
    id: "retitem_lens",
    item_id: "ordli_kit",
    quantity: 2,
    metadata: {
      bundle_component: { variant_id: "variant_lens", title: "Lens" },
    },
  },
  {
    id: "retitem_bag",
    item_id: "ordli_kit",
    quantity: 1,
    metadata: { bundle_component: { variant_id: "variant_bag", title: "Bag" } },
  },
  { id: "retitem_shirt", item_id: "ordli_shirt", quantity: 1, metadata: null },
] as any

describe("getReceiveRows", () => {
  it("makes a row for each item of a bundle, not one for the line (AC 7)", () => {
    const rows = getReceiveRows(returnItems, orderLines)

    expect(rows.filter((row) => row.item_id === "ordli_kit")).toHaveLength(2)
  })

  it("names each row by its item, with the bundle underneath (AC 7)", () => {
    const rows = getReceiveRows(returnItems, orderLines)
    const bag = rows.find((row) => row.component_variant_id === "variant_bag")

    expect(bag?.title).toEqual("Bag")
    expect(bag?.subtitle).toEqual("Camera kit")
  })

  it("carries how many were sent, which is what can be received", () => {
    const rows = getReceiveRows(returnItems, orderLines)
    const lens = rows.find((row) => row.component_variant_id === "variant_lens")

    expect(lens?.requested_quantity).toEqual(2)
  })

  it("leaves an ordinary line as one row with its own title (AC 10)", () => {
    const rows = getReceiveRows(returnItems, orderLines)
    const shirt = rows.find((row) => row.item_id === "ordli_shirt")

    expect(shirt?.component_variant_id).toBeNull()
    expect(shirt?.title).toEqual("Shirt")
    expect(shirt?.subtitle).toEqual("Clothing")
  })

  it("orders rows by line and then by item, so the list does not move", () => {
    // The form addresses its fields by index, so two renders have to agree.
    const once = getReceiveRows(returnItems, orderLines)
    const again = getReceiveRows([...returnItems].reverse(), orderLines)

    expect(again.map((row) => row.title)).toEqual(once.map((row) => row.title))
  })
})

describe("findReceiveAction", () => {
  const kit = {
    id: "ordli_kit",
    actions: [
      {
        id: "act_receive_lens",
        action: "RECEIVE_RETURN_ITEM",
        details: {
          quantity: 2,
          metadata: { bundle_component: { variant_id: "variant_lens" } },
        },
      },
      {
        id: "act_receive_bag",
        action: "RECEIVE_RETURN_ITEM",
        details: {
          quantity: 1,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
        },
      },
      {
        id: "act_damage_bag",
        action: "RECEIVE_DAMAGED_RETURN_ITEM",
        details: {
          quantity: 1,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
        },
      },
    ],
  } as any

  it("finds the receive action for the item the row is for (AC 8)", () => {
    expect(
      findReceiveAction(kit, "RECEIVE_RETURN_ITEM", "variant_bag")?.id
    ).toEqual("act_receive_bag")
  })

  it("does not return another item's action", () => {
    expect(
      findReceiveAction(kit, "RECEIVE_RETURN_ITEM", "variant_lens")?.id
    ).toEqual("act_receive_lens")
  })

  it("tells receiving apart from marking damaged (AC 8)", () => {
    expect(
      findReceiveAction(kit, "RECEIVE_DAMAGED_RETURN_ITEM", "variant_bag")?.id
    ).toEqual("act_damage_bag")
  })

  it("does not match a component's action when the row is a whole line", () => {
    expect(findReceiveAction(kit, "RECEIVE_RETURN_ITEM", null)).toBeUndefined()
  })
})

describe("buildReceiveItemPayload", () => {
  it("names the item being received, so only it is restocked (AC 8)", () => {
    expect(
      buildReceiveItemPayload(
        { item_id: "ordli_kit", component_variant_id: "variant_bag" },
        1
      )
    ).toEqual({
      id: "ordli_kit",
      quantity: 1,
      component_variant_id: "variant_bag",
    })
  })

  it("leaves the field out for an ordinary line, not null (AC 10)", () => {
    const payload = buildReceiveItemPayload(
      { item_id: "ordli_shirt", component_variant_id: null },
      2
    )

    expect(payload).toEqual({ id: "ordli_shirt", quantity: 2 })
    expect("component_variant_id" in payload).toBe(false)
  })
})

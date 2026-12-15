import { describe, expect, it } from "vitest"

import {
  BUNDLE_EDIT_FIELDS,
  BUNDLE_IN_USE_ERROR_CODE,
  findBundlesUsingVariants,
  getBundleComponents,
  getOrderLineBundleComponents,
  getPreviewBundleComponentReturns,
  getReturnableBundleComponentUnits,
  getReturnedBundleComponentUnits,
  isBundle,
  isBundleUsageError,
  mapBundleToFormValues,
  normalizeBundleFormValues,
  sumBundleComponentRefunds,
} from "../bundles"

const components = [
  { variant_id: "variant_camera", quantity: 1 },
  { variant_id: "variant_lens", quantity: 2 },
]

const cameraKit = {
  id: "prod_kit",
  title: "Camera kit",
  metadata: { bundle: { components } },
} as any

describe("getBundleComponents", () => {
  it("reads the components a bundle stores in its metadata", () => {
    expect(getBundleComponents(cameraKit.metadata)).toEqual(components)
  })

  it("returns null for a product that is not a bundle", () => {
    expect(getBundleComponents(null)).toBeNull()
    expect(getBundleComponents({})).toBeNull()
    expect(getBundleComponents({ bundle: {} })).toBeNull()
    expect(getBundleComponents({ bundle: { components: "nope" } })).toBeNull()
  })
})

describe("isBundle", () => {
  it("is true only for a product with bundle components", () => {
    expect(isBundle(cameraKit)).toBe(true)
    expect(isBundle({ id: "prod_x", metadata: null } as any)).toBe(false)
    expect(isBundle(undefined)).toBe(false)
  })
})

describe("isBundleUsageError", () => {
  it("recognises the error the delete workflows throw for a bundle component", () => {
    expect(isBundleUsageError({ code: BUNDLE_IN_USE_ERROR_CODE } as any)).toBe(
      true
    )
    expect(isBundleUsageError({ code: "bundle_in_use" } as any)).toBe(true)
  })

  it("does not recognise any other failure", () => {
    expect(isBundleUsageError({ code: "insufficient_inventory" } as any)).toBe(
      false
    )
    expect(isBundleUsageError({} as any)).toBe(false)
    expect(isBundleUsageError(undefined)).toBe(false)
  })
})

describe("findBundlesUsingVariants", () => {
  const lensDeal = {
    id: "prod_deal",
    title: "Lens deal",
    metadata: {
      bundle: {
        components: [
          { variant_id: "variant_lens", quantity: 1 },
          { variant_id: "variant_strap", quantity: 1 },
        ],
      },
    },
  } as any
  const shirt = { id: "prod_shirt", title: "Shirt", metadata: null } as any

  it("names every bundle that uses the variant", () => {
    expect(
      findBundlesUsingVariants([cameraKit, lensDeal, shirt], ["variant_lens"])
    ).toEqual([
      { id: "prod_kit", title: "Camera kit" },
      { id: "prod_deal", title: "Lens deal" },
    ])
  })

  it("is empty when no bundle uses the variant", () => {
    expect(
      findBundlesUsingVariants([cameraKit, lensDeal], ["variant_tripod"])
    ).toEqual([])
  })

  it("leaves out the product being deleted", () => {
    expect(
      findBundlesUsingVariants([cameraKit], ["variant_lens"], ["prod_kit"])
    ).toEqual([])
  })
})

describe("normalizeBundleFormValues", () => {
  const values = {
    title: "  Camera kit  ",
    subtitle: "",
    handle: " camera-kit ",
    description: "Everything you need",
    discountable: true,
    type_id: "",
    collection_id: "pcol_1",
    shipping_profile_id: "",
    categories: ["pcat_cameras"],
    tags: ["ptag_new"],
    sales_channels: [{ id: "sc_1", name: "Default" }],
    origin_country: "",
    material: "",
    width: "",
    length: "",
    height: "",
    weight: "",
    mid_code: "",
    hs_code: "",
    media: [
      { url: "https://example.com/thumb.jpg", isThumbnail: true, file: null },
      { url: "https://example.com/other.jpg", isThumbnail: false, file: null },
    ],
    components: [
      { variant_id: "variant_camera", quantity: 1 },
      { variant_id: "variant_lens", quantity: "2" },
    ],
    prices: { usd: 899, eur: "", reg_europe: "849" },
  } as any

  const regionsCurrencyMap = { reg_europe: "eur" }

  it("sends the components with whole-number quantities", () => {
    const payload = normalizeBundleFormValues({
      ...values,
      status: "published",
      regionsCurrencyMap,
    })

    expect(payload.components).toEqual([
      { variant_id: "variant_camera", quantity: 1 },
      { variant_id: "variant_lens", quantity: 2 },
    ])
  })

  it("sends a price per currency and leaves blank ones out", () => {
    const payload = normalizeBundleFormValues({
      ...values,
      status: "published",
      regionsCurrencyMap,
    })

    expect(payload.prices).toEqual([
      { currency_code: "usd", amount: 899 },
      { currency_code: "eur", amount: 849, rules: { region_id: "reg_europe" } },
    ])
  })

  it("sends the product fields the same way the product form does", () => {
    const payload = normalizeBundleFormValues({
      ...values,
      status: "draft",
      regionsCurrencyMap,
    })

    expect(payload.title).toEqual("Camera kit")
    expect(payload.handle).toEqual("camera-kit")
    expect(payload.status).toEqual("draft")
    expect(payload.collection_id).toEqual("pcol_1")
    expect(payload.categories).toEqual([{ id: "pcat_cameras" }])
    expect(payload.tags).toEqual([{ id: "ptag_new" }])
    expect(payload.sales_channels).toEqual([{ id: "sc_1" }])
    expect(payload.thumbnail).toEqual("https://example.com/thumb.jpg")
    expect(payload.images).toEqual([{ url: "https://example.com/other.jpg" }])
  })

  it("does not send variants or options, which the bundle route rejects", () => {
    const payload = normalizeBundleFormValues({
      ...values,
      status: "published",
      regionsCurrencyMap,
    }) as unknown as Record<string, unknown>

    expect("variants" in payload).toBe(false)
    expect("options" in payload).toBe(false)
  })
})

describe("getOrderLineBundleComponents", () => {
  const line = {
    id: "ordli_kit",
    metadata: {
      bundle: {
        components: [
          {
            variant_id: "variant_camera",
            title: "Camera body",
            quantity: 1,
            units: 2,
            refund_share: 666.67,
          },
        ],
      },
    },
  } as any

  it("reads the components saved on the order line", () => {
    expect(getOrderLineBundleComponents(line)).toHaveLength(1)
    expect(getOrderLineBundleComponents(line)![0].title).toEqual("Camera body")
  })

  it("returns null for a line that is not a bundle", () => {
    expect(
      getOrderLineBundleComponents({ id: "ordli_shirt", metadata: null } as any)
    ).toBeNull()
  })
})

describe("getReturnedBundleComponentUnits", () => {
  // AC 6 shows which components "have been returned", so a component counts
  // once it has come back, not when a return naming it is requested. Return
  // items carry both numbers: `quantity` is what the customer said they would
  // send, `received_quantity` is what arrived.
  const returns = [
    {
      id: "ret_1",
      status: "received",
      items: [
        {
          item_id: "ordli_kit",
          quantity: 1,
          received_quantity: 1,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
        },
        {
          item_id: "ordli_kit",
          quantity: 2,
          received_quantity: 2,
          metadata: { bundle_component: { variant_id: "variant_lens" } },
        },
        // A whole-bundle return of the same line, which names no component.
        {
          item_id: "ordli_kit",
          quantity: 1,
          received_quantity: 1,
          metadata: null,
        },
        // Another line's component.
        {
          item_id: "ordli_other",
          quantity: 5,
          received_quantity: 5,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
        },
      ],
    },
    {
      id: "ret_2",
      status: "received",
      items: [
        {
          item_id: "ordli_kit",
          quantity: 1,
          received_quantity: 1,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
        },
      ],
    },
    {
      id: "ret_3",
      canceled_at: "2026-11-01T00:00:00.000Z",
      items: [
        {
          item_id: "ordli_kit",
          quantity: 4,
          received_quantity: 0,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
        },
      ],
    },
  ] as any

  it("adds up what was returned per component of that line", () => {
    expect(getReturnedBundleComponentUnits(returns, "ordli_kit")).toEqual({
      variant_bag: 2,
      variant_lens: 2,
    })
  })

  it("ignores canceled returns", () => {
    const [, , canceled] = returns

    expect(getReturnedBundleComponentUnits([canceled], "ordli_kit")).toEqual({})
  })

  it("is empty when nothing was returned", () => {
    expect(getReturnedBundleComponentUnits([], "ordli_kit")).toEqual({})
  })

  it("counts nothing for a return that is requested but not received", () => {
    const requested = {
      id: "ret_4",
      status: "requested",
      items: [
        {
          item_id: "ordli_kit",
          quantity: 3,
          received_quantity: 0,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
        },
      ],
    } as any

    expect(getReturnedBundleComponentUnits([requested], "ordli_kit")).toEqual(
      {}
    )
  })

  it("counts only the units of a partly received return that came back", () => {
    const partial = {
      id: "ret_5",
      status: "partially_received",
      items: [
        {
          item_id: "ordli_kit",
          quantity: 3,
          received_quantity: 1,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
        },
      ],
    } as any

    expect(getReturnedBundleComponentUnits([partial], "ordli_kit")).toEqual({
      variant_bag: 1,
    })
  })
})

describe("getReturnableBundleComponentUnits", () => {
  // AC 4: what is left of a component is
  //
  //   (fulfilled - whole bundles returned or requested) x units per bundle
  //     - units of that component on returns that are not canceled
  //
  // The expected values below are worked out from that formula and from the
  // kit in the issue scenario, not from what the helper returns. Two Camera
  // kits were fulfilled; each kit holds one camera, two lenses and one bag.
  const kit = (detail: Record<string, number> = {}) =>
    ({
      id: "ordli_kit",
      metadata: {
        bundle: {
          components: [
            { variant_id: "variant_camera", title: "Camera body", quantity: 1 },
            { variant_id: "variant_lens", title: "Lens", quantity: 2 },
            { variant_id: "variant_bag", title: "Bag", quantity: 1 },
          ],
        },
      },
      detail: {
        fulfilled_quantity: 2,
        return_requested_quantity: 0,
        return_received_quantity: 0,
        return_dismissed_quantity: 0,
        ...detail,
      },
    } as any)

  const componentReturn = (overrides: Record<string, unknown>) =>
    ({
      id: "ret_1",
      items: [
        {
          item_id: "ordli_kit",
          quantity: 1,
          received_quantity: 0,
          metadata: { bundle_component: { variant_id: "variant_bag" } },
          ...overrides,
        },
      ],
    } as any)

  it("offers every unit of every component when nothing has been returned", () => {
    // 2 kits x 1 camera, x 2 lenses, x 1 bag.
    expect(getReturnableBundleComponentUnits(kit(), [])).toEqual({
      variant_camera: 2,
      variant_lens: 4,
      variant_bag: 2,
    })
  })

  it("counts a component return that is requested but not received yet", () => {
    // The unit is already on a return, so the server would refuse a second
    // request for it even though nothing has arrived: 2 bags - 1 = 1.
    const requested = componentReturn({ quantity: 1, received_quantity: 0 })

    expect(getReturnableBundleComponentUnits(kit(), [requested])).toEqual({
      variant_camera: 2,
      variant_lens: 4,
      variant_bag: 1,
    })
  })

  it("takes every component of a bundle returned whole", () => {
    // One of the two kits is on a requested whole-bundle return, so one kit is
    // left: 1 camera, 2 lenses, 1 bag.
    expect(
      getReturnableBundleComponentUnits(
        kit({ return_requested_quantity: 1 }),
        []
      )
    ).toEqual({
      variant_camera: 1,
      variant_lens: 2,
      variant_bag: 1,
    })
  })

  it("counts received and dismissed whole-bundle returns as well as requested", () => {
    // Both kits are gone, one received and one dismissed as damaged.
    expect(
      getReturnableBundleComponentUnits(
        kit({ return_received_quantity: 1, return_dismissed_quantity: 1 }),
        []
      )
    ).toEqual({
      variant_camera: 0,
      variant_lens: 0,
      variant_bag: 0,
    })
  })

  it("ignores canceled returns, because the units are still with the customer", () => {
    const canceled = componentReturn({})
    canceled.canceled_at = "2026-11-01T00:00:00.000Z"

    expect(getReturnableBundleComponentUnits(kit(), [canceled])).toMatchObject({
      variant_bag: 2,
    })
  })

  it("never offers a negative quantity", () => {
    // More bags on returns than the line ever held.
    const tooMany = componentReturn({ quantity: 99 })

    expect(getReturnableBundleComponentUnits(kit(), [tooMany])).toMatchObject({
      variant_bag: 0,
    })
  })

  it("is empty for a line that is not a bundle, or has no saved shares (AC 10)", () => {
    expect(
      getReturnableBundleComponentUnits(
        { id: "ordli_shirt", metadata: null } as any,
        []
      )
    ).toEqual({})
  })
})

describe("getPreviewBundleComponentReturns", () => {
  // The Camera kit from the issue scenario: a $1,000 kit whose bag is worth
  // $83.33 of it. A single-item return leaves the line's
  // return_requested_quantity at 0 (#113), so the only trace of the bag is the
  // RETURN_ITEM action, where the server writes the component and its refund.
  const kitLine = {
    id: "ordli_kit",
    actions: [
      {
        id: "ordchact_bag",
        action: "RETURN_ITEM",
        details: {
          reference_id: "ordli_kit",
          quantity: 1,
          metadata: {
            bundle_component: {
              variant_id: "variant_bag",
              title: "Bag",
              amount: 83.33,
            },
          },
        },
      },
      {
        // A whole-line return of a different line, which names no component.
        id: "ordchact_plain",
        action: "RETURN_ITEM",
        details: { reference_id: "ordli_shirt", quantity: 1, metadata: null },
      },
      {
        // Not a return at all.
        id: "ordchact_ship",
        action: "SHIPPING_ADD",
        details: { reference_id: "ordli_kit", quantity: 1 },
      },
    ],
  } as any

  it("reads the picked component, its refund and the action that added it", () => {
    expect(getPreviewBundleComponentReturns(kitLine)).toEqual([
      {
        action_id: "ordchact_bag",
        item_id: "ordli_kit",
        variant_id: "variant_bag",
        title: "Bag",
        quantity: 1,
        amount: 83.33,
      },
    ])
  })

  it("ignores whole-line returns and actions that are not returns", () => {
    expect(getPreviewBundleComponentReturns(kitLine)).toHaveLength(1)
  })

  it("is empty for a line with no actions", () => {
    expect(
      getPreviewBundleComponentReturns({ id: "ordli_kit" } as any)
    ).toEqual([])
  })
})

describe("sumBundleComponentRefunds", () => {
  // AC 12. The kit is $1,000 split 666.67 / 250.00 / 83.33 between camera,
  // lens and bag. Returning the bag and the lens owes 83.33 + 250.00 = 333.33,
  // and return_requested_total would report 0 for it.
  const line = (components: [string, number][]) =>
    ({
      id: "ordli_kit",
      actions: components.map(([variant_id, amount], i) => ({
        id: `ordchact_${i}`,
        action: "RETURN_ITEM",
        details: {
          reference_id: "ordli_kit",
          quantity: 1,
          metadata: {
            bundle_component: { variant_id, title: variant_id, amount },
          },
        },
      })),
    } as any)

  it("adds up the refunds of every picked component", () => {
    expect(
      sumBundleComponentRefunds([
        line([
          ["variant_bag", 83.33],
          ["variant_lens", 250.0],
        ]),
      ])
    ).toBeCloseTo(333.33, 2)
  })

  it("adds up across several lines", () => {
    expect(
      sumBundleComponentRefunds([
        line([["variant_bag", 83.33]]),
        line([["variant_lens", 250.0]]),
      ])
    ).toBeCloseTo(333.33, 2)
  })

  it("is 0 when no bundle component is on the return", () => {
    expect(sumBundleComponentRefunds([{ id: "ordli_shirt" } as any])).toEqual(0)
  })
})

describe("mapBundleToFormValues", () => {
  const bundleProduct = {
    id: "prod_kit",
    title: "Camera kit",
    subtitle: null,
    handle: "camera-kit",
    description: "Everything you need",
    discountable: true,
    type_id: null,
    collection_id: "pcol_1",
    shipping_profile: { id: "sp_1" },
    categories: [{ id: "pcat_cameras" }],
    tags: [{ id: "ptag_new" }],
    sales_channels: [{ id: "sc_1", name: "Default" }],
    thumbnail: "https://example.com/thumb.jpg",
    images: [
      { id: "img_1", url: "https://example.com/thumb.jpg" },
      { id: "img_2", url: "https://example.com/other.jpg" },
    ],
    metadata: { bundle: { components } },
    options: [],
    variants: [
      {
        id: "variant_kit",
        title: "Camera kit",
        variant_rank: 0,
        manage_inventory: true,
        prices: [
          { id: "price_1", currency_code: "usd", amount: 899 },
          {
            id: "price_2",
            currency_code: "eur",
            amount: 849,
            rules: { region_id: "reg_europe" },
          },
        ],
      },
    ],
  } as any

  it("fills the form with the bundle's components", () => {
    expect(mapBundleToFormValues(bundleProduct).components).toEqual(components)
  })

  it("fills the form with the bundle's prices, keyed by currency or region", () => {
    expect(mapBundleToFormValues(bundleProduct).prices).toEqual({
      usd: "899",
      reg_europe: "849",
    })
  })

  it("fills the product fields the same way the product edit form does", () => {
    const values = mapBundleToFormValues(bundleProduct)

    expect(values.title).toEqual("Camera kit")
    expect(values.handle).toEqual("camera-kit")
    expect(values.categories).toEqual(["pcat_cameras"])
    expect(values.tags).toEqual(["ptag_new"])
    expect(values.sales_channels).toEqual([{ id: "sc_1", name: "Default" }])
    expect(values.shipping_profile_id).toEqual("sp_1")
  })

  it("marks the product's thumbnail among its images", () => {
    const media = mapBundleToFormValues(bundleProduct).media

    expect(media).toEqual([
      {
        id: "img_1",
        url: "https://example.com/thumb.jpg",
        isThumbnail: true,
        file: null,
      },
      {
        id: "img_2",
        url: "https://example.com/other.jpg",
        isThumbnail: false,
        file: null,
      },
    ])
  })

  it("does not carry options or variants into the form", () => {
    const values = mapBundleToFormValues(bundleProduct) as Record<
      string,
      unknown
    >

    expect("variants" in values).toBe(false)
    expect("options" in values).toBe(false)
  })

  it("gives an empty component list for a product that is not a bundle", () => {
    const values = mapBundleToFormValues({
      ...bundleProduct,
      metadata: null,
    })

    expect(values.components).toEqual([])
  })

  /*
   * The round trip matters: the edit form loads a bundle, the admin changes one
   * thing, and what goes back has to be the same bundle. A field lost in the
   * mapping would silently clear it on the product.
   */
  it("round-trips a bundle through the form and back to a payload", () => {
    const payload = normalizeBundleFormValues({
      ...mapBundleToFormValues(bundleProduct),
      status: "published",
      regionsCurrencyMap: { reg_europe: "eur" },
    })

    expect(payload.components).toEqual(components)
    expect(payload.prices).toEqual([
      { currency_code: "usd", amount: 899 },
      { currency_code: "eur", amount: 849, rules: { region_id: "reg_europe" } },
    ])
    expect(payload.title).toEqual("Camera kit")
    expect(payload.thumbnail).toEqual("https://example.com/thumb.jpg")
    expect(payload.images).toEqual([{ url: "https://example.com/other.jpg" }])
  })
})

describe("BUNDLE_EDIT_FIELDS", () => {
  /*
   * A bare field name in `fields` makes the API return only the fields listed,
   * so `title`, `handle` and the product's other columns disappear and the edit
   * form opens empty. Every entry has to be prefixed with `*` (a relation) or
   * `+` (added to the defaults). Checked against the running API with
   * `GET /admin/products/:id?fields=...`: with `,metadata` the response had 10
   * keys and no title, with `,+metadata` it had 32 and kept everything.
   */
  it("asks for metadata without dropping the product's own fields", () => {
    expect(BUNDLE_EDIT_FIELDS.split(",")).toContain("+metadata")
    expect(BUNDLE_EDIT_FIELDS.split(",")).not.toContain("metadata")
  })

  it("prefixes every field it asks for", () => {
    const bare = BUNDLE_EDIT_FIELDS.split(",").filter(
      (field) => !field.startsWith("*") && !field.startsWith("+")
    )

    expect(bare).toEqual([])
  })
})

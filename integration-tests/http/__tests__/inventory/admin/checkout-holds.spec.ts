import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  adminHeaders,
  createAdminUser,
  generatePublishableKey,
  generateStoreHeaders,
} from "../../../../helpers/create-admin-user"

jest.setTimeout(200000)

const MINUTE = 60 * 1000

/**
 * Integration tests for issue #132 "Admin screens for checkout stock holds",
 * the admin API part (acceptance criteria 1 to 6). Each `describe` is named
 * after the acceptance criterion (AC) it covers. The hold settings are read
 * and changed through the admin API here, unlike the #130 and #131 tests,
 * which use the store module directly.
 */
medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer, api }) => {
    let storeHeaders
    let shippingProfile
    let salesChannel
    let stockLocation
    let region
    let shippingOption
    let storeId: string
    let publishableKeyId: string

    let seq = 0

    const createStockItem = async (stocked: number) => {
      seq++
      const inventoryItem = (
        await api.post(
          "/admin/inventory-items",
          { sku: `stock-${seq}` },
          adminHeaders
        )
      ).data.inventory_item

      await api.post(
        `/admin/inventory-items/${inventoryItem.id}/location-levels`,
        { location_id: stockLocation.id, stocked_quantity: stocked },
        adminHeaders
      )

      return inventoryItem
    }

    // A product whose variant uses `stocked` units of a new stock item, or
    // one unit of each of `inventory_item_ids` when given (an inventory kit)
    const createProduct = async (
      stocked: number,
      {
        allow_backorder = false,
        manage_inventory = true,
        required_quantity = 1,
        sales_channel_ids = [] as string[],
        inventory_item_ids = [] as string[],
      } = {}
    ) => {
      const inventoryItem = inventory_item_ids.length
        ? undefined
        : await createStockItem(stocked)
      seq++

      const product = (
        await api.post(
          "/admin/products",
          {
            title: `Shoes ${seq}`,
            status: ProductStatus.PUBLISHED,
            shipping_profile_id: shippingProfile.id,
            sales_channels: [salesChannel.id, ...sales_channel_ids].map(
              (id) => ({ id })
            ),
            options: [{ title: "Size", values: ["42"] }],
            variants: [
              {
                title: "42",
                options: { Size: "42" },
                manage_inventory,
                allow_backorder,
                inventory_items: inventoryItem
                  ? [{ inventory_item_id: inventoryItem.id, required_quantity }]
                  : inventory_item_ids.map((inventory_item_id) => ({
                      inventory_item_id,
                      required_quantity: 1,
                    })),
                prices: [{ currency_code: "usd", amount: 100 }],
              },
            ],
          },
          adminHeaders
        )
      ).data.product

      return { product, variant: product.variants[0], inventoryItem }
    }

    const createCart = async (
      variantId: string,
      quantity = 1,
      otherItems: { variant_id: string; quantity: number }[] = []
    ) => {
      const cart = (
        await api.post(
          "/store/carts",
          {
            email: "shopper@example.com",
            currency_code: "usd",
            sales_channel_id: salesChannel.id,
            region_id: region.id,
            shipping_address: {
              address_1: "1 Main St",
              city: "SF",
              country_code: "us",
              province: "CA",
              postal_code: "94016",
            },
            items: [{ variant_id: variantId, quantity }, ...otherItems],
          },
          storeHeaders
        )
      ).data.cart

      await api.post(
        `/store/carts/${cart.id}/shipping-methods`,
        { option_id: shippingOption.id },
        storeHeaders
      )

      const paymentCollection = (
        await api.post(
          "/store/payment-collections",
          { cart_id: cart.id },
          storeHeaders
        )
      ).data.payment_collection

      return { ...cart, payment_collection_id: paymentCollection.id }
    }

    // Starting to pay is what holds the cart's stock
    const startPaying = (cart) =>
      api
        .post(
          `/store/payment-collections/${cart.payment_collection_id}/payment-sessions`,
          { provider_id: "pp_system_default" },
          storeHeaders
        )
        .catch((error) => error.response)

    const completeCart = async (cartId: string) =>
      (await api.post(`/store/carts/${cartId}/complete`, {}, storeHeaders)).data

    const getHolds = async (cart) =>
      getContainer()
        .resolve(Modules.INVENTORY)
        .listReservationItems({
          line_item_id: cart.items.map((item) => item.id),
        })

    const getLevel = async (inventoryItemId: string) =>
      (
        await api.get(
          `/admin/inventory-items/${inventoryItemId}/location-levels`,
          adminHeaders
        )
      ).data.inventory_levels.find(
        (level) => level.location_id === stockLocation.id
      )

    const setStock = async (inventoryItemId: string, stocked: number) =>
      api.post(
        `/admin/inventory-items/${inventoryItemId}/location-levels/${stockLocation.id}`,
        { stocked_quantity: stocked },
        adminHeaders
      )

    const setHoldSettings = async (settings: {
      checkout_hold_enabled?: boolean
      checkout_hold_minutes?: number
    }) => getContainer().resolve(Modules.STORE).updateStores(storeId, settings)

    // Moves a cart's holds back in time, as if `minutes` had passed
    const moveHoldsBack = async (cart, minutes: number) => {
      const ids = cart.items.map((item) => item.id)
      await dbConnection.raw(
        `update reservation_item
           set created_at = created_at - make_interval(mins => ?),
               expires_at = expires_at - make_interval(mins => ?)
         where line_item_id = any(?)`,
        [minutes, minutes, ids]
      )
    }

    beforeAll(async () => {
      const container = getContainer()
      await createAdminUser(dbConnection, adminHeaders, container)

      const publishableKey = await generatePublishableKey(container)
      publishableKeyId = publishableKey.id
      storeHeaders = generateStoreHeaders({ publishableKey })

      const [store] = await container.resolve(Modules.STORE).listStores()
      storeId = store.id

      shippingProfile = (
        await api.post(
          "/admin/shipping-profiles",
          { name: "default", type: "default" },
          adminHeaders
        )
      ).data.shipping_profile

      region = (
        await api.post(
          "/admin/regions",
          { name: "US", currency_code: "usd", countries: ["us"] },
          adminHeaders
        )
      ).data.region

      salesChannel = (
        await api.post(
          "/admin/sales-channels",
          { name: "Webshop" },
          adminHeaders
        )
      ).data.sales_channel

      await api.post(
        `/admin/api-keys/${publishableKey.id}/sales-channels`,
        { add: [salesChannel.id] },
        adminHeaders
      )

      stockLocation = (
        await api.post(
          "/admin/stock-locations",
          { name: "Warehouse" },
          adminHeaders
        )
      ).data.stock_location

      await api.post(
        `/admin/stock-locations/${stockLocation.id}/sales-channels`,
        { add: [salesChannel.id] },
        adminHeaders
      )

      const fulfillmentSets = (
        await api.post(
          `/admin/stock-locations/${stockLocation.id}/fulfillment-sets?fields=*fulfillment_sets`,
          { name: "Hold-fulfillment", type: "shipping" },
          adminHeaders
        )
      ).data.stock_location.fulfillment_sets

      const fulfillmentSet = (
        await api.post(
          `/admin/fulfillment-sets/${fulfillmentSets[0].id}/service-zones`,
          {
            name: "Zone",
            geo_zones: [{ type: "country", country_code: "us" }],
          },
          adminHeaders
        )
      ).data.fulfillment_set

      await api.post(
        `/admin/stock-locations/${stockLocation.id}/fulfillment-providers`,
        { add: ["manual_test-provider"] },
        adminHeaders
      )

      shippingOption = (
        await api.post(
          "/admin/shipping-options",
          {
            name: "Shipping",
            service_zone_id: fulfillmentSet.service_zones[0].id,
            shipping_profile_id: shippingProfile.id,
            provider_id: "manual_test-provider",
            price_type: "flat",
            type: { label: "Std", description: "Std", code: "std" },
            prices: [{ currency_code: "usd", amount: 0 }],
            rules: [],
          },
          adminHeaders
        )
      ).data.shipping_option
    })

    beforeEach(async () => {
      await setHoldSettings({
        checkout_hold_enabled: true,
        checkout_hold_minutes: 15,
      })
    })

    // Helpers for the admin hold routes. Errors are returned, not thrown, so
    // tests can assert on the status and message.
    const settle = (request: Promise<any>) =>
      request.catch((error) => error.response)

    const getSettings = async () => {
      const { store } = (
        await api.get(`/admin/stores/${storeId}`, adminHeaders)
      ).data
      return {
        checkout_hold_enabled: store.checkout_hold_enabled,
        checkout_hold_minutes: store.checkout_hold_minutes,
      }
    }

    const updateSettings = (body: Record<string, unknown>) =>
      settle(api.post(`/admin/stores/${storeId}`, body, adminHeaders))

    const listHolds = (inventoryItemId: string) =>
      settle(
        api.get(
          `/admin/inventory-items/${inventoryItemId}/checkout-holds`,
          adminHeaders
        )
      )

    const releaseHold = (holdId: string) =>
      settle(api.delete(`/admin/checkout-holds/${holdId}`, adminHeaders))

    // A shopper whose cart is holding `quantity` units of a fresh item
    const holdingCart = async (stocked: number, quantity = 1) => {
      const shoes = await createProduct(stocked)
      const cart = await createCart(shoes.variant.id, quantity)
      expect((await startPaying(cart)).status).toEqual(200)
      const [hold] = await getHolds(cart)
      return { ...shoes, cart, hold }
    }

    describe("AC 1: read and update the hold settings", () => {
      it("returns the settings when the store is read", async () => {
        expect(await getSettings()).toEqual({
          checkout_hold_enabled: true,
          checkout_hold_minutes: 15,
        })
      })

      it("saves the on/off setting and the hold length", async () => {
        const response = await updateSettings({
          checkout_hold_enabled: false,
          checkout_hold_minutes: 30,
        })

        expect(response.status).toEqual(200)
        expect(response.data.store).toEqual(
          expect.objectContaining({
            checkout_hold_enabled: false,
            checkout_hold_minutes: 30,
          })
        )
        expect(await getSettings()).toEqual({
          checkout_hold_enabled: false,
          checkout_hold_minutes: 30,
        })
      })

      it("changes one setting without touching the other", async () => {
        await updateSettings({ checkout_hold_minutes: 45 })

        expect(await getSettings()).toEqual({
          checkout_hold_enabled: true,
          checkout_hold_minutes: 45,
        })
      })

      it("uses the saved hold length for new holds", async () => {
        await updateSettings({ checkout_hold_minutes: 5 })

        const { hold } = await holdingCart(1)

        const minutesLeft =
          (new Date(hold.expires_at).getTime() - Date.now()) / MINUTE
        expect(minutesLeft).toBeGreaterThan(4)
        expect(minutesLeft).toBeLessThanOrEqual(5)
      })
    })

    describe("AC 2: invalid hold lengths are rejected and nothing is saved", () => {
      it.each([
        ["zero", 0],
        ["negative", -5],
        ["above the limit", 61],
        ["not a whole number", 1.5],
        ["text", "15"],
        ["null", null],
      ])("rejects a hold length that is %s", async (_, minutes) => {
        const response = await updateSettings({
          checkout_hold_enabled: false,
          checkout_hold_minutes: minutes,
        })

        expect(response.status).toEqual(400)
        // Nothing was saved, not even the valid on/off change in the request
        expect(await getSettings()).toEqual({
          checkout_hold_enabled: true,
          checkout_hold_minutes: 15,
        })
      })

      it.each([1, 60])("accepts the limit of %s minutes", async (minutes) => {
        const response = await updateSettings({
          checkout_hold_minutes: minutes,
        })

        expect(response.status).toEqual(200)
        expect((await getSettings()).checkout_hold_minutes).toEqual(minutes)
      })
    })

    describe("AC 3: list the active holds of an inventory item", () => {
      it("shows the cart, quantity, stock location and expiry of each hold", async () => {
        const { inventoryItem, cart, hold } = await holdingCart(5, 2)

        const response = await listHolds(inventoryItem.id)

        expect(response.status).toEqual(200)
        expect(response.data.count).toEqual(1)
        expect(response.data.checkout_holds).toEqual([
          {
            id: hold.id,
            inventory_item_id: inventoryItem.id,
            cart_id: cart.id,
            line_item_id: cart.items[0].id,
            location_id: stockLocation.id,
            quantity: 2,
            expires_at: expect.any(String),
          },
        ])

        const minutesLeft =
          (new Date(response.data.checkout_holds[0].expires_at).getTime() -
            Date.now()) /
          MINUTE
        expect(minutesLeft).toBeGreaterThan(14)
        expect(minutesLeft).toBeLessThanOrEqual(15)
      })

      it("lists the holds of several carts, soonest to expire first", async () => {
        const shoes = await createProduct(5)
        const first = await createCart(shoes.variant.id, 1)
        const second = await createCart(shoes.variant.id, 2)
        await startPaying(first)
        await startPaying(second)
        // The first cart's hold now ends sooner than the second one's
        await moveHoldsBack(first, 5)

        const { checkout_holds } = (await listHolds(shoes.inventoryItem.id))
          .data

        expect(checkout_holds.map((hold) => hold.cart_id)).toEqual([
          first.id,
          second.id,
        ])
      })

      it("doesn't list expired holds, even before the cleanup has run", async () => {
        const { inventoryItem, cart } = await holdingCart(1)
        await moveHoldsBack(cart, 20)

        const response = await listHolds(inventoryItem.id)

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({ checkout_holds: [], count: 0 })
      })

      it("only lists holds on the requested inventory item", async () => {
        const first = await holdingCart(1)
        const second = await holdingCart(1)

        const { checkout_holds } = (await listHolds(first.inventoryItem.id))
          .data

        expect(checkout_holds.map((hold) => hold.id)).toEqual([first.hold.id])
        expect(checkout_holds.map((hold) => hold.id)).not.toContain(
          second.hold.id
        )
      })

      it("doesn't list reservations that came from placed orders", async () => {
        const { inventoryItem, cart } = await holdingCart(1)
        expect((await completeCart(cart.id)).type).toEqual("order")

        const response = await listHolds(inventoryItem.id)

        expect(response.data).toEqual({ checkout_holds: [], count: 0 })
      })

      it("returns an empty list for an item without holds", async () => {
        const inventoryItem = await createStockItem(3)

        expect((await listHolds(inventoryItem.id)).data).toEqual({
          checkout_holds: [],
          count: 0,
        })
      })

      it("returns not found for an inventory item that doesn't exist", async () => {
        expect((await listHolds("iitem_missing")).status).toEqual(404)
      })
    })

    describe("AC 4: release a hold by its ID", () => {
      it("answers with the released hold's ID", async () => {
        const { hold } = await holdingCart(1)

        const response = await releaseHold(hold.id)

        expect(response.status).toEqual(200)
        expect(response.data).toEqual({
          id: hold.id,
          object: "checkout_hold",
          deleted: true,
        })
      })

      it("frees its units right away, and removes it from the list", async () => {
        const { inventoryItem, hold } = await holdingCart(3, 2)
        expect((await getLevel(inventoryItem.id)).reserved_quantity).toEqual(2)

        await releaseHold(hold.id)

        expect((await getLevel(inventoryItem.id)).reserved_quantity).toEqual(0)
        expect((await listHolds(inventoryItem.id)).data.count).toEqual(0)
      })

      it("lets another shopper hold and buy the units", async () => {
        // Both carts are made while the unit is free, since a cart can't be
        // created for stock that is already held.
        const shoes = await createProduct(1)
        const first = await createCart(shoes.variant.id)
        const other = await createCart(shoes.variant.id)
        expect((await startPaying(first)).status).toEqual(200)
        const [hold] = await getHolds(first)

        // Blocked while the first cart holds the last unit
        expect((await startPaying(other)).status).not.toEqual(200)

        await releaseHold(hold.id)

        expect((await startPaying(other)).status).toEqual(200)
        expect((await completeCart(other.id)).type).toEqual("order")
      })

      it("leaves the cart like one whose hold expired: it can still be placed if the stock is there", async () => {
        const { inventoryItem, cart, hold } = await holdingCart(1)

        await releaseHold(hold.id)
        expect(await getHolds(cart)).toHaveLength(0)

        const result = await completeCart(cart.id)

        expect(result.type).toEqual("order")
        expect((await getLevel(inventoryItem.id)).reserved_quantity).toEqual(1)
      })

      it("leaves the cart like one whose hold expired: it fails if someone else bought the stock", async () => {
        const shoes = await holdingCart(1)
        await releaseHold(shoes.hold.id)

        const other = await createCart(shoes.variant.id)
        await startPaying(other)
        expect((await completeCart(other.id)).type).toEqual("order")

        const result = await completeCart(shoes.cart.id)

        expect(result.type).toEqual("cart")
        expect(result.error.message).toEqual(
          `${shoes.product.title} is out of stock.`
        )
      })

      it("lets the shopper get a new hold by going back to the payment step", async () => {
        const { inventoryItem, cart, hold } = await holdingCart(2)
        await releaseHold(hold.id)

        expect((await startPaying(cart)).status).toEqual(200)

        const newHolds = await getHolds(cart)
        expect(newHolds).toHaveLength(1)
        expect(newHolds[0].id).not.toEqual(hold.id)
        expect((await listHolds(inventoryItem.id)).data.count).toEqual(1)
      })

      it("only releases the hold it was asked to", async () => {
        const shoes = await createProduct(5)
        const first = await createCart(shoes.variant.id, 1)
        const second = await createCart(shoes.variant.id, 2)
        await startPaying(first)
        await startPaying(second)
        const [firstHold] = await getHolds(first)

        await releaseHold(firstHold.id)

        const { checkout_holds } = (await listHolds(shoes.inventoryItem.id))
          .data
        expect(checkout_holds.map((hold) => hold.cart_id)).toEqual([second.id])
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(2)
      })
    })

    describe("AC 5: releasing something that isn't an active hold", () => {
      it("returns not found for a hold that doesn't exist", async () => {
        const response = await releaseHold("resitem_missing")

        expect(response.status).toEqual(404)
        expect(response.data.message).toContain("resitem_missing")
      })

      it("returns not found for an expired hold, and changes nothing", async () => {
        const { inventoryItem, cart, hold } = await holdingCart(1)
        await moveHoldsBack(cart, 20)

        const response = await releaseHold(hold.id)

        expect(response.status).toEqual(404)
        // The expired row is left for the cleanup, exactly as it was
        expect(await getHolds(cart)).toHaveLength(1)
        expect((await getLevel(inventoryItem.id)).reserved_quantity).toEqual(1)
      })

      it("returns not found for a hold that was already released", async () => {
        const { inventoryItem, hold } = await holdingCart(2)
        expect((await releaseHold(hold.id)).status).toEqual(200)

        const response = await releaseHold(hold.id)

        expect(response.status).toEqual(404)
        // Units aren't given back twice
        expect((await getLevel(inventoryItem.id)).reserved_quantity).toEqual(0)
      })

      it("returns not found for a hold that became an order reservation, and changes nothing", async () => {
        const { inventoryItem, cart, hold } = await holdingCart(1)
        const result = await completeCart(cart.id)
        expect(result.type).toEqual("order")

        const [reservation] = await getContainer()
          .resolve(Modules.INVENTORY)
          .listReservationItems({ line_item_id: result.order.items[0].id })

        // Neither the old hold ID nor the order's reservation can be released
        expect((await releaseHold(hold.id)).status).toEqual(404)
        expect((await releaseHold(reservation.id)).status).toEqual(404)

        const [stillThere] = await getContainer()
          .resolve(Modules.INVENTORY)
          .listReservationItems({ id: reservation.id })
        expect(stillThere).toBeDefined()
        expect((await getLevel(inventoryItem.id)).reserved_quantity).toEqual(1)
      })
    })

    describe("AC 6: only authenticated admins can use these routes", () => {
      it("rejects unauthenticated requests to read and update settings", async () => {
        expect(
          (await settle(api.get(`/admin/stores/${storeId}`))).status
        ).toEqual(401)
        expect(
          (
            await settle(
              api.post(`/admin/stores/${storeId}`, { checkout_hold_minutes: 5 })
            )
          ).status
        ).toEqual(401)
        expect((await getSettings()).checkout_hold_minutes).toEqual(15)
      })

      it("rejects unauthenticated requests to list holds", async () => {
        const { inventoryItem } = await holdingCart(1)

        expect(
          (
            await settle(
              api.get(
                `/admin/inventory-items/${inventoryItem.id}/checkout-holds`
              )
            )
          ).status
        ).toEqual(401)
      })

      it("rejects unauthenticated requests to release a hold, and keeps the hold", async () => {
        const { cart, hold } = await holdingCart(1)

        expect(
          (await settle(api.delete(`/admin/checkout-holds/${hold.id}`))).status
        ).toEqual(401)
        expect(await getHolds(cart)).toHaveLength(1)
      })

      it("rejects store API credentials on the admin routes", async () => {
        const { inventoryItem, cart, hold } = await holdingCart(1)

        const responses = await Promise.all([
          settle(api.get(`/admin/stores/${storeId}`, storeHeaders)),
          settle(
            api.post(
              `/admin/stores/${storeId}`,
              { checkout_hold_minutes: 5 },
              storeHeaders
            )
          ),
          settle(
            api.get(
              `/admin/inventory-items/${inventoryItem.id}/checkout-holds`,
              storeHeaders
            )
          ),
          settle(api.delete(`/admin/checkout-holds/${hold.id}`, storeHeaders)),
        ])

        expect(responses.map((response) => response.status)).toEqual([
          401, 401, 401, 401,
        ])
        expect(await getHolds(cart)).toHaveLength(1)
      })

      it("has no hold routes in the store API", async () => {
        const { inventoryItem, hold } = await holdingCart(1)

        const responses = await Promise.all([
          settle(
            api.get(
              `/store/inventory-items/${inventoryItem.id}/checkout-holds`,
              storeHeaders
            )
          ),
          settle(api.delete(`/store/checkout-holds/${hold.id}`, storeHeaders)),
        ])

        expect(responses.map((response) => response.status)).toEqual([404, 404])
      })
    })

    describe("Turning holds off releases the active holds right away", () => {
      it("releases every active hold, and keeps order reservations", async () => {
        const placed = await holdingCart(1)
        expect((await completeCart(placed.cart.id)).type).toEqual("order")
        const first = await holdingCart(2)
        const second = await holdingCart(2, 2)

        const response = await updateSettings({ checkout_hold_enabled: false })

        expect(response.status).toEqual(200)
        expect(await getHolds(first.cart)).toHaveLength(0)
        expect(await getHolds(second.cart)).toHaveLength(0)
        expect(
          (await getLevel(first.inventoryItem.id)).reserved_quantity
        ).toEqual(0)
        expect(
          (await getLevel(second.inventoryItem.id)).reserved_quantity
        ).toEqual(0)
        expect((await listHolds(first.inventoryItem.id)).data.count).toEqual(0)
        // The order's reservation isn't a hold, so it stays
        expect(
          (await getLevel(placed.inventoryItem.id)).reserved_quantity
        ).toEqual(1)
      })

      it("keeps the holds when only the hold length changes", async () => {
        const { cart } = await holdingCart(1)

        await updateSettings({ checkout_hold_minutes: 30 })

        expect(await getHolds(cart)).toHaveLength(1)
      })

      it("keeps the holds when holds are turned on", async () => {
        const { cart } = await holdingCart(1)

        await updateSettings({ checkout_hold_enabled: true })

        expect(await getHolds(cart)).toHaveLength(1)
      })
    })
  },
})

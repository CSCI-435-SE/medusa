import { releaseExpiredCheckoutHolds } from "@medusajs/core-flows"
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
 * Integration tests for issue #130 "Hold stock for shoppers when they start
 * paying" (part 1 of #100). Each `describe` is named after the acceptance
 * criterion (AC) it covers. Until #132 adds the admin API, the hold settings
 * are changed through the store module.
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

    let seq = 0

    const createProduct = async (
      stocked: number,
      { allow_backorder = false } = {}
    ) => {
      seq++
      const inventoryItem = (
        await api.post(
          "/admin/inventory-items",
          { sku: `shoes-${seq}` },
          adminHeaders
        )
      ).data.inventory_item

      await api.post(
        `/admin/inventory-items/${inventoryItem.id}/location-levels`,
        { location_id: stockLocation.id, stocked_quantity: stocked },
        adminHeaders
      )

      const product = (
        await api.post(
          "/admin/products",
          {
            title: `Shoes ${seq}`,
            status: ProductStatus.PUBLISHED,
            shipping_profile_id: shippingProfile.id,
            sales_channels: [{ id: salesChannel.id }],
            options: [{ title: "Size", values: ["42"] }],
            variants: [
              {
                title: "42",
                options: { Size: "42" },
                manage_inventory: true,
                allow_backorder,
                inventory_items: [
                  { inventory_item_id: inventoryItem.id, required_quantity: 1 },
                ],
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

    describe("AC 1, 11: settings default to off and 15 minutes", () => {
      it("starts with holds off and a 15 minute hold length", async () => {
        const storeModule = getContainer().resolve(Modules.STORE)
        const { id } = await storeModule.createStores({ name: "New store" })
        const store = await storeModule.retrieveStore(id)

        expect(store.checkout_hold_enabled).toEqual(false)
        expect(store.checkout_hold_minutes).toEqual(15)
      })

      it("holds nothing when holds are off", async () => {
        await setHoldSettings({ checkout_hold_enabled: false })
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)

        const response = await startPaying(cart)

        expect(response.status).toEqual(200)
        expect(await getHolds(cart)).toHaveLength(0)
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(0)
      })
    })

    describe("AC 2, 3: starting to pay holds the cart's stock", () => {
      it("holds the items for the store's hold length and blocks other shoppers", async () => {
        await setHoldSettings({ checkout_hold_minutes: 10 })
        const shoes = await createProduct(1)
        const first = await createCart(shoes.variant.id)
        const second = await createCart(shoes.variant.id)

        const before = Date.now()
        expect((await startPaying(first)).status).toEqual(200)

        const [hold] = await getHolds(first)
        expect(hold.quantity).toEqual(1)
        expect(hold.location_id).toEqual(stockLocation.id)
        const expiresIn = new Date(hold.expires_at!).getTime() - before
        expect(expiresIn).toBeGreaterThan(9 * MINUTE)
        expect(expiresIn).toBeLessThanOrEqual(10 * MINUTE + 5000)

        expect(
          (await getLevel(shoes.inventoryItem.id)).available_quantity
        ).toEqual(0)

        const blocked = await startPaying(second)
        expect(blocked.status).toEqual(400)
        expect(blocked.data.message).toEqual(
          `${shoes.product.title} is out of stock.`
        )
      })

      it("holds variants that allow backorders without checking stock", async () => {
        const shoes = await createProduct(0, { allow_backorder: true })
        const cart = await createCart(shoes.variant.id)

        expect((await startPaying(cart)).status).toEqual(200)
        expect(await getHolds(cart)).toHaveLength(1)
      })
    })

    describe("AC 4: not enough stock when payment starts", () => {
      it("holds nothing, doesn't start the payment, and names the item", async () => {
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)
        await setStock(shoes.inventoryItem.id, 0)

        const response = await startPaying(cart)

        expect(response.status).toEqual(400)
        expect(response.data.message).toEqual(
          `${shoes.product.title} is out of stock.`
        )
        expect(await getHolds(cart)).toHaveLength(0)

        const sessions = await getContainer()
          .resolve(Modules.PAYMENT)
          .listPaymentSessions({
            payment_collection_id: cart.payment_collection_id,
          })
        expect(sessions).toHaveLength(0)
      })

      it("holds none of the cart's items when only one is short", async () => {
        const shoes = await createProduct(5)
        const socks = await createProduct(1)
        const cart = await createCart(shoes.variant.id, 1, [
          { variant_id: socks.variant.id, quantity: 1 },
        ])
        await setStock(socks.inventoryItem.id, 0)

        const response = await startPaying(cart)

        expect(response.status).toEqual(400)
        expect(response.data.message).toEqual(
          `${socks.product.title} is out of stock.`
        )
        expect(await getHolds(cart)).toHaveLength(0)
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(0)
      })

      it("keeps the cart's current hold if holding again fails", async () => {
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)
        await startPaying(cart)
        const [hold] = await getHolds(cart)

        // Stock is counted down below what's held, so holding again can't fit
        await setStock(shoes.inventoryItem.id, 0)
        const response = await startPaying(cart)

        expect(response.status).toEqual(400)
        expect((await getHolds(cart)).map((h) => h.id)).toEqual([hold.id])
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(1)
      })
    })

    describe("AC 5: two shoppers holding the last unit at the same moment", () => {
      it("lets exactly one hold it", async () => {
        const shoes = await createProduct(1)
        const first = await createCart(shoes.variant.id)
        const second = await createCart(shoes.variant.id)

        const responses = await Promise.all([
          startPaying(first),
          startPaying(second),
        ])

        expect(responses.map((r) => r.status).sort()).toEqual([200, 400])
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(1)
      })

      it("holds a cart only once when it starts paying twice at the same moment", async () => {
        const shoes = await createProduct(5)
        const cart = await createCart(shoes.variant.id)

        await Promise.all([startPaying(cart), startPaying(cart)])

        expect(await getHolds(cart)).toHaveLength(1)
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(1)
      })
    })

    describe("AC 6: going back to the payment step", () => {
      it("restarts the timer without holding the units twice", async () => {
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)
        await startPaying(cart)
        await moveHoldsBack(cart, 10)

        expect((await startPaying(cart)).status).toEqual(200)

        const [hold] = await getHolds(cart)
        expect(
          new Date(hold.expires_at!).getTime() - Date.now()
        ).toBeGreaterThan(14 * MINUTE)
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(1)
      })

      it("never holds past one hour after the cart's first hold", async () => {
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)
        await startPaying(cart)
        await moveHoldsBack(cart, 50)

        await startPaying(cart)
        const [hold] = await getHolds(cart)
        const expiresIn = new Date(hold.expires_at!).getTime() - Date.now()
        expect(expiresIn).toBeLessThanOrEqual(10 * MINUTE)
        expect(expiresIn).toBeGreaterThan(9 * MINUTE)

        // The first hold is kept as a released row, so the hour still counts
        // from it after the hold expires and is cleaned up.
        await moveHoldsBack(cart, 20)
        await releaseExpiredCheckoutHolds(getContainer())

        expect((await startPaying(cart)).status).toEqual(200)
        expect(await getHolds(cart)).toHaveLength(0)
      })
    })

    describe("AC 6: once the cart's hour is used up", () => {
      it("starts the payment without a hold, and the order is still checked at placement", async () => {
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)
        await startPaying(cart)
        await moveHoldsBack(cart, 61)

        expect((await startPaying(cart)).status).toEqual(200)

        const activeHolds = (await getHolds(cart)).filter(
          (hold) => new Date(hold.expires_at!).getTime() > Date.now()
        )
        expect(activeHolds).toHaveLength(0)

        // Without a hold, the order goes through if the stock is still there
        const result = await completeCart(cart.id)
        expect(result.type).toEqual("order")
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(1)
      })
    })

    describe("AC 7: placing the order", () => {
      it("turns the hold into the order's reservation", async () => {
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)
        await startPaying(cart)

        const result = await completeCart(cart.id)

        expect(result.type).toEqual("order")
        expect(await getHolds(cart)).toHaveLength(0)

        const level = await getLevel(shoes.inventoryItem.id)
        expect(level.reserved_quantity).toEqual(1)

        const [reservation] = await getContainer()
          .resolve(Modules.INVENTORY)
          .listReservationItems({ line_item_id: result.order.items[0].id })
        expect(reservation.expires_at).toBeNull()
      })
    })

    describe("AC 8, 9: placing the order after the hold expired", () => {
      it("places the order if the stock is still there", async () => {
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)
        await startPaying(cart)
        await moveHoldsBack(cart, 20)

        const result = await completeCart(cart.id)

        expect(result.type).toEqual("order")
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(1)
      })

      it("fails and names the item if someone else bought the stock", async () => {
        const shoes = await createProduct(1)
        const first = await createCart(shoes.variant.id)
        await startPaying(first)
        await moveHoldsBack(first, 20)

        const second = await createCart(shoes.variant.id)
        expect((await startPaying(second)).status).toEqual(200)
        expect((await completeCart(second.id)).type).toEqual("order")

        const result = await completeCart(first.id)

        expect(result.type).toEqual("cart")
        expect(result.error.message).toEqual(
          `${shoes.product.title} is out of stock.`
        )
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(1)

        const [session] = await getContainer()
          .resolve(Modules.PAYMENT)
          .listPaymentSessions(
            { payment_collection_id: first.payment_collection_id },
            { relations: ["payment"] }
          )
        expect(session.payment ?? null).toBeNull()
      })
    })

    describe("AC 10: expired holds", () => {
      it("stop blocking other shoppers before cleanup runs", async () => {
        const shoes = await createProduct(1)
        const first = await createCart(shoes.variant.id)
        await startPaying(first)
        await moveHoldsBack(first, 20)

        const second = await createCart(shoes.variant.id)
        expect((await startPaying(second)).status).toEqual(200)
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(1)
      })

      it("are removed by the cleanup", async () => {
        const shoes = await createProduct(1)
        const cart = await createCart(shoes.variant.id)
        await startPaying(cart)
        await moveHoldsBack(cart, 20)

        await releaseExpiredCheckoutHolds(getContainer())

        expect(await getHolds(cart)).toHaveLength(0)
        expect(
          (await getLevel(shoes.inventoryItem.id)).reserved_quantity
        ).toEqual(0)
      })
    })
  },
})

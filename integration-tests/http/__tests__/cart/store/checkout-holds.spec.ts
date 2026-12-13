import {
  isActiveHold,
  listCartCheckoutHolds,
  releaseExpiredCheckoutHolds,
} from "@medusajs/core-flows"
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
 * Integration tests for issues #130 "Hold stock for shoppers when they start
 * paying" and #131 "Keep checkout holds in step with cart changes" (parts 1
 * and 2 of #100). Each `describe` is named after the acceptance criterion (AC)
 * it covers; #131's are prefixed with the issue number. Until #132 adds the
 * admin API, the hold settings are changed through the store module.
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

    describe("#131: holds follow cart changes", () => {
      // A cart's live holds, including holds on items removed from it
      const activeHolds = async (cartId: string) =>
        (await listCartCheckoutHolds(getContainer(), cartId)).filter((hold) =>
          isActiveHold(hold)
        )

      const heldOf = async (cartId: string, inventoryItemId: string) =>
        (await activeHolds(cartId))
          .filter((hold) => hold.inventory_item_id === inventoryItemId)
          .reduce((sum, hold) => sum + Number(hold.quantity), 0)

      const getCart = async (cartId: string) =>
        (await api.get(`/store/carts/${cartId}`, storeHeaders)).data.cart

      const lineOf = (cart, variantId: string) =>
        cart.items.find((item) => item.variant_id === variantId)

      const addItem = (cartId: string, variantId: string, quantity = 1) =>
        api
          .post(
            `/store/carts/${cartId}/line-items`,
            { variant_id: variantId, quantity },
            storeHeaders
          )
          .catch((error) => error.response)

      const updateItem = (cartId: string, lineId: string, quantity: number) =>
        api
          .post(
            `/store/carts/${cartId}/line-items/${lineId}`,
            { quantity },
            storeHeaders
          )
          .catch((error) => error.response)

      const removeItem = (cartId: string, lineId: string) =>
        api
          .delete(`/store/carts/${cartId}/line-items/${lineId}`, storeHeaders)
          .catch((error) => error.response)

      // A cart that has started paying for `quantity` shoes out of `stock`
      const createHeldCart = async (stock: number, quantity = 1) => {
        const shoes = await createProduct(stock)
        const cart = await createCart(shoes.variant.id, quantity)
        expect((await startPaying(cart)).status).toEqual(200)
        const [hold] = await activeHolds(cart.id)
        return { shoes, cart, expiresAt: new Date(hold.expires_at!).getTime() }
      }

      const expectExpiry = async (cartId: string, expiresAt: number) => {
        for (const hold of await activeHolds(cartId)) {
          expect(new Date(hold.expires_at!).getTime()).toEqual(expiresAt)
        }
      }

      describe("#131 AC 1: adding items or raising a quantity grows the hold", () => {
        it("holds a newly added item until the hold's current expiry", async () => {
          const { cart, expiresAt } = await createHeldCart(5)
          const socks = await createProduct(5)

          expect((await addItem(cart.id, socks.variant.id)).status).toEqual(200)

          expect(await heldOf(cart.id, socks.inventoryItem.id)).toEqual(1)
          expect(
            (await getLevel(socks.inventoryItem.id)).reserved_quantity
          ).toEqual(1)
          await expectExpiry(cart.id, expiresAt)
        })

        it("raises the hold when a quantity goes up", async () => {
          const { shoes, cart, expiresAt } = await createHeldCart(5)

          const response = await updateItem(cart.id, cart.items[0].id, 3)

          expect(response.status).toEqual(200)
          expect(await heldOf(cart.id, shoes.inventoryItem.id)).toEqual(3)
          await expectExpiry(cart.id, expiresAt)
        })

        it("raises the hold when the same item is added again", async () => {
          const { shoes, cart } = await createHeldCart(5)

          expect((await addItem(cart.id, shoes.variant.id, 2)).status).toEqual(
            200
          )

          expect(
            lineOf(await getCart(cart.id), shoes.variant.id).quantity
          ).toEqual(3)
          expect(await heldOf(cart.id, shoes.inventoryItem.id)).toEqual(3)
        })

        it("counts the cart's own hold as available when raising a quantity", async () => {
          // 2 in stock and 1 held by this cart: the cart can still take both
          const { shoes, cart } = await createHeldCart(2)

          const response = await updateItem(cart.id, cart.items[0].id, 2)

          expect(response.status).toEqual(200)
          expect(await heldOf(cart.id, shoes.inventoryItem.id)).toEqual(2)
          expect(
            (await getLevel(shoes.inventoryItem.id)).available_quantity
          ).toEqual(0)
        })

        it("holds an added item that allows backorders without checking stock", async () => {
          const { cart } = await createHeldCart(5)
          const preorder = await createProduct(0, { allow_backorder: true })

          expect((await addItem(cart.id, preorder.variant.id)).status).toEqual(
            200
          )
          expect(await heldOf(cart.id, preorder.inventoryItem.id)).toEqual(1)
        })
      })

      describe("#131 AC 2: removing items or lowering a quantity releases units right away", () => {
        it("releases a removed item and leaves the rest of the hold as it was", async () => {
          const { shoes, cart } = await createHeldCart(5)
          const socks = await createProduct(5)
          await addItem(cart.id, socks.variant.id)
          const [shoesHold] = (await activeHolds(cart.id)).filter(
            (hold) => hold.inventory_item_id === shoes.inventoryItem.id
          )

          const socksLine = lineOf(await getCart(cart.id), socks.variant.id)
          expect((await removeItem(cart.id, socksLine.id)).status).toEqual(200)

          expect(
            (await getLevel(socks.inventoryItem.id)).reserved_quantity
          ).toEqual(0)
          const [remaining] = await activeHolds(cart.id)
          expect(remaining.id).toEqual(shoesHold.id)
        })

        it("releases units when a quantity goes down", async () => {
          const { shoes, cart } = await createHeldCart(5, 3)

          expect(
            (await updateItem(cart.id, cart.items[0].id, 1)).status
          ).toEqual(200)

          expect(await heldOf(cart.id, shoes.inventoryItem.id)).toEqual(1)
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(1)
        })

        it("releases an item whose quantity is set to 0", async () => {
          const { shoes, cart } = await createHeldCart(5, 2)

          expect(
            (await updateItem(cart.id, cart.items[0].id, 0)).status
          ).toEqual(200)

          expect(await activeHolds(cart.id)).toHaveLength(0)
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(0)
        })

        it("still lowers a quantity after the stock was counted down below what's held", async () => {
          const { shoes, cart } = await createHeldCart(3, 3)
          await setStock(shoes.inventoryItem.id, 0)

          const response = await updateItem(cart.id, cart.items[0].id, 1)

          // The line can't be held any more, so it's left unheld and checked
          // when the order is placed
          expect(response.status).toEqual(200)
          expect(
            lineOf(await getCart(cart.id), shoes.variant.id).quantity
          ).toEqual(1)
          expect(await heldOf(cart.id, shoes.inventoryItem.id)).toEqual(0)
        })

        it("still removes an item after the stock was counted down", async () => {
          const { shoes, cart } = await createHeldCart(2, 2)
          await setStock(shoes.inventoryItem.id, 0)

          expect((await removeItem(cart.id, cart.items[0].id)).status).toEqual(
            200
          )
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(0)
        })
      })

      describe("#131 AC 3: an added item or raised quantity that can't be held", () => {
        it("rejects an out-of-stock item, names it, and keeps the rest held", async () => {
          const { shoes, cart, expiresAt } = await createHeldCart(5)
          const [before] = await activeHolds(cart.id)
          const socks = await createProduct(0)

          const response = await addItem(cart.id, socks.variant.id)

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            `${socks.product.title} is out of stock.`
          )
          expect(
            lineOf(await getCart(cart.id), socks.variant.id)
          ).toBeUndefined()
          const [after] = await activeHolds(cart.id)
          expect(after.id).toEqual(before.id)
          expect(await heldOf(cart.id, shoes.inventoryItem.id)).toEqual(1)
          await expectExpiry(cart.id, expiresAt)
        })

        it("rejects raising a quantity past the stock and keeps the hold", async () => {
          const { shoes, cart } = await createHeldCart(2)

          const response = await updateItem(cart.id, cart.items[0].id, 3)

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            `${shoes.product.title} is out of stock.`
          )
          expect(
            lineOf(await getCart(cart.id), shoes.variant.id).quantity
          ).toEqual(1)
          expect(await heldOf(cart.id, shoes.inventoryItem.id)).toEqual(1)
        })
      })

      describe("#131 AC 4: two carts competing for the same extra units", () => {
        it("gives the last unit to exactly one cart and leaves the other as it was", async () => {
          // 3 in stock, each cart holds 1, and both try to take the last one
          const shoes = await createProduct(3)
          const first = await createCart(shoes.variant.id)
          const second = await createCart(shoes.variant.id)
          await startPaying(first)
          await startPaying(second)

          const responses = await Promise.all([
            updateItem(first.id, first.items[0].id, 2),
            updateItem(second.id, second.items[0].id, 2),
          ])

          expect(responses.map((r) => r.status).sort()).toEqual([200, 400])
          const quantities = [
            await heldOf(first.id, shoes.inventoryItem.id),
            await heldOf(second.id, shoes.inventoryItem.id),
          ].sort()
          expect(quantities).toEqual([1, 2])
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(3)
        })
      })

      describe("#131 AC 5, 6: carts without an active hold", () => {
        it("doesn't hold a cart that hasn't started paying", async () => {
          const shoes = await createProduct(5)
          const cart = await createCart(shoes.variant.id)

          await addItem(cart.id, shoes.variant.id)

          expect(
            await listCartCheckoutHolds(getContainer(), cart.id)
          ).toHaveLength(0)
        })

        it("doesn't renew an expired hold when the cart changes", async () => {
          const { shoes, cart } = await createHeldCart(5)
          await moveHoldsBack(cart, 20)

          expect(
            (await updateItem(cart.id, cart.items[0].id, 2)).status
          ).toEqual(200)

          expect(await activeHolds(cart.id)).toHaveLength(0)
          await releaseExpiredCheckoutHolds(getContainer())
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(0)
        })

        it("holds nothing when holds are off", async () => {
          await setHoldSettings({ checkout_hold_enabled: false })
          const shoes = await createProduct(5)
          const cart = await createCart(shoes.variant.id)
          await startPaying(cart)

          await addItem(cart.id, shoes.variant.id)

          expect(
            await listCartCheckoutHolds(getContainer(), cart.id)
          ).toHaveLength(0)
        })
      })

      describe("#131: other kinds of items", () => {
        it("holds every unit a variant uses", async () => {
          const { cart } = await createHeldCart(5)
          // Each pair of these uses 2 units of stock
          const pairs = await createProduct(10, { required_quantity: 2 })

          expect((await addItem(cart.id, pairs.variant.id, 2)).status).toEqual(
            200
          )
          expect(await heldOf(cart.id, pairs.inventoryItem.id)).toEqual(4)

          const line = lineOf(await getCart(cart.id), pairs.variant.id)
          expect((await updateItem(cart.id, line.id, 1)).status).toEqual(200)
          expect(await heldOf(cart.id, pairs.inventoryItem.id)).toEqual(2)
        })

        it("holds each part of an item made of several stock items", async () => {
          const { cart } = await createHeldCart(5)
          const frame = await createStockItem(5)
          const wheels = await createStockItem(5)
          const bike = await createProduct(0, {
            inventory_item_ids: [frame.id, wheels.id],
          })

          expect((await addItem(cart.id, bike.variant.id, 2)).status).toEqual(
            200
          )
          expect(await heldOf(cart.id, frame.id)).toEqual(2)
          expect(await heldOf(cart.id, wheels.id)).toEqual(2)

          const line = lineOf(await getCart(cart.id), bike.variant.id)
          expect((await updateItem(cart.id, line.id, 1)).status).toEqual(200)
          expect(await heldOf(cart.id, frame.id)).toEqual(1)
          expect(await heldOf(cart.id, wheels.id)).toEqual(1)
        })

        it("rejects raising an item when one of its parts is short, and keeps the hold", async () => {
          const frame = await createStockItem(5)
          const wheels = await createStockItem(1)
          const bike = await createProduct(0, {
            inventory_item_ids: [frame.id, wheels.id],
          })
          const cart = await createCart(bike.variant.id)
          expect((await startPaying(cart)).status).toEqual(200)

          const response = await updateItem(cart.id, cart.items[0].id, 2)

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            `${bike.product.title} is out of stock.`
          )
          expect(await heldOf(cart.id, frame.id)).toEqual(1)
          expect(await heldOf(cart.id, wheels.id)).toEqual(1)
        })

        it("rejects a new item that needs stock the cart already holds for another item", async () => {
          // Two products share one stock item with a single unit, held by the first
          const shared = await createStockItem(1)
          const shoes = await createProduct(0, {
            inventory_item_ids: [shared.id],
          })
          const sameShoesBoxed = await createProduct(0, {
            inventory_item_ids: [shared.id],
          })
          const cart = await createCart(shoes.variant.id)
          expect((await startPaying(cart)).status).toEqual(200)

          const response = await addItem(cart.id, sameShoesBoxed.variant.id)

          expect(response.status).toEqual(400)
          expect(response.data.message).toEqual(
            `${sameShoesBoxed.product.title} is out of stock.`
          )
          expect(
            lineOf(await getCart(cart.id), sameShoesBoxed.variant.id)
          ).toBeUndefined()
          expect(await heldOf(cart.id, shared.id)).toEqual(1)
        })

        it("adds an item that doesn't track inventory without holding it", async () => {
          const { cart } = await createHeldCart(5)
          const giftCard = await createProduct(0, { manage_inventory: false })

          expect((await addItem(cart.id, giftCard.variant.id)).status).toEqual(
            200
          )
          expect(await heldOf(cart.id, giftCard.inventoryItem.id)).toEqual(0)
          expect(await activeHolds(cart.id)).toHaveLength(1)
        })
      })

      describe("#131: changing the cart's sales channel", () => {
        let outlet
        let outletLocation

        // The database is restored before every test, so this can't be a beforeAll
        beforeEach(async () => {
          outlet = (
            await api.post(
              "/admin/sales-channels",
              { name: "Outlet" },
              adminHeaders
            )
          ).data.sales_channel

          await api.post(
            `/admin/api-keys/${publishableKeyId}/sales-channels`,
            { add: [outlet.id] },
            adminHeaders
          )

          outletLocation = (
            await api.post(
              "/admin/stock-locations",
              { name: "Outlet warehouse" },
              adminHeaders
            )
          ).data.stock_location

          await api.post(
            `/admin/stock-locations/${outletLocation.id}/sales-channels`,
            { add: [outlet.id] },
            adminHeaders
          )
        })

        const stockAtOutlet = (inventoryItemId: string, stocked: number) =>
          api.post(
            `/admin/inventory-items/${inventoryItemId}/location-levels`,
            { location_id: outletLocation.id, stocked_quantity: stocked },
            adminHeaders
          )

        const moveToOutlet = (cartId: string) =>
          api
            .post(
              `/store/carts/${cartId}`,
              { sales_channel_id: outlet.id },
              storeHeaders
            )
            .catch((error) => error.response)

        const createOutletProduct = () =>
          createProduct(5, { sales_channel_ids: [outlet.id] })

        const holdCart = async (shoes) => {
          const cart = await createCart(shoes.variant.id)
          expect((await startPaying(cart)).status).toEqual(200)
          return cart
        }

        it("moves the hold to the new channel's warehouse when it has the stock", async () => {
          const shoes = await createOutletProduct()
          await stockAtOutlet(shoes.inventoryItem.id, 5)
          const cart = await holdCart(shoes)

          expect((await moveToOutlet(cart.id)).status).toEqual(200)

          const [hold] = await activeHolds(cart.id)
          expect(hold.location_id).toEqual(outletLocation.id)
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(0)
        })

        it("releases the hold when the new channel's warehouse is out of stock", async () => {
          const shoes = await createOutletProduct()
          await stockAtOutlet(shoes.inventoryItem.id, 0)
          const cart = await holdCart(shoes)

          expect((await moveToOutlet(cart.id)).status).toEqual(200)

          expect(await activeHolds(cart.id)).toHaveLength(0)
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(0)
        })

        it("releases the hold when the new channel has no stock record for the item", async () => {
          const shoes = await createOutletProduct()
          const cart = await holdCart(shoes)

          expect((await moveToOutlet(cart.id)).status).toEqual(200)

          expect(await activeHolds(cart.id)).toHaveLength(0)
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(0)
        })
      })

      describe("#131: other cart changes", () => {
        it("leaves the hold as it was when the cart changes but its items don't", async () => {
          const { cart, expiresAt } = await createHeldCart(5)
          const [before] = await activeHolds(cart.id)

          await api.post(
            `/store/carts/${cart.id}`,
            { email: "other@example.com" },
            storeHeaders
          )

          const [after] = await activeHolds(cart.id)
          expect(after.id).toEqual(before.id)
          await expectExpiry(cart.id, expiresAt)
        })

        it("places the order with the cart's changed quantities, reserving each unit once", async () => {
          const { shoes, cart } = await createHeldCart(5)
          const socks = await createProduct(5)
          await addItem(cart.id, socks.variant.id)
          await updateItem(cart.id, cart.items[0].id, 2)
          // Changing the cart drops its payment session, so the shopper pays again
          await startPaying(cart)

          const result = await completeCart(cart.id)

          expect(result.type).toEqual("order")
          expect(await activeHolds(cart.id)).toHaveLength(0)
          expect(
            (await getLevel(shoes.inventoryItem.id)).reserved_quantity
          ).toEqual(2)
          expect(
            (await getLevel(socks.inventoryItem.id)).reserved_quantity
          ).toEqual(1)
        })
      })
    })
  },
})

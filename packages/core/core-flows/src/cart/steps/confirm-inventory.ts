import type {
  BigNumberInput,
  IInventoryService,
} from "@medusajs/framework/types"
import { MathBN, Modules, promiseAll } from "@medusajs/framework/utils"
import { StepResponse, createStep } from "@medusajs/framework/workflows-sdk"
import {
  isActiveHold,
  listCartCheckoutHolds,
  releaseExpiredCheckoutHolds,
} from "../utils/checkout-holds"
import { buildInsufficientInventoryError } from "../utils/insufficient-inventory-error"

/**
 * The details of the cart items to confirm their inventory availability.
 */
export interface ConfirmVariantInventoryStepInput {
  /**
   * The items to confirm inventory for.
   */
  items: {
    /**
     * The ID of the inventory item associated with the line item's variant.
     */
    inventory_item_id: string
    /**
     * The ID of the line item's variant. It's used to name the out-of-stock
     * product in the error message.
     */
    variant_id?: string
    /**
     * The number of units a single quantity is equivalent to. For example, if a customer orders one quantity of the variant, Medusa checks the availability of the quantity multiplied by the
     * value set for `required_quantity`. When the customer orders the quantity, Medusa reserves the ordered quantity multiplied by the value set for `required_quantity`.
     */
    required_quantity: number
    /**
     * Whether the variant can be ordered even if it's out of stock. If a variant has this enabled, the step doesn't throw an error.
     */
    allow_backorder: boolean
    /**
     * The quantity in the cart.
     */
    quantity: BigNumberInput
    /**
     * The ID of the stock locations that the inventory quantity is available in.
     */
    location_ids: string[]
  }[]
  /**
   * The ID of the cart the items are in. If the cart has a checkout hold,
   * its held units count as available to it.
   */
  cart_id?: string
}

export const confirmInventoryStepId = "confirm-inventory-step"
/**
 * This step validates that items in the cart have sufficient inventory quantity.
 * If an item doesn't have sufficient inventory, an error is thrown.
 *
 * @example
 * confirmInventoryStep({
 *   items: [
 *     {
 *       inventory_item_id: "iitem_123",
 *       required_quantity: 1,
 *       allow_backorder: false,
 *       quantity: 1,
 *       location_ids: ["sloc_123"]
 *     }
 *   ]
 * })
 */
export const confirmInventoryStep = createStep(
  confirmInventoryStepId,
  async (data: ConfirmVariantInventoryStepInput, { container }) => {
    if (!data.items?.length) {
      return new StepResponse([], [])
    }

    const inventoryService = container.resolve<IInventoryService>(
      Modules.INVENTORY
    )

    await releaseExpiredCheckoutHolds(
      container,
      data.items
        .filter((item) => !item.allow_backorder)
        .map((item) => item.inventory_item_id)
    )

    // The cart's own held units are available to it, so a held cart can still
    // raise a quantity up to what's in stock.
    const heldByInventoryItem = new Map<string, BigNumberInput>()
    if (data.cart_id) {
      const holds = await listCartCheckoutHolds(container, data.cart_id)
      for (const hold of holds.filter((hold) => isActiveHold(hold))) {
        heldByInventoryItem.set(
          hold.inventory_item_id,
          MathBN.add(
            heldByInventoryItem.get(hold.inventory_item_id) ?? 0,
            hold.quantity
          )
        )
      }
    }

    // TODO: Should be bulk
    const promises = data.items.map(async (item) => {
      if (item.allow_backorder) {
        return true
      }

      const itemQuantity = MathBN.sub(
        MathBN.mult(item.quantity, item.required_quantity),
        heldByInventoryItem.get(item.inventory_item_id) ?? 0
      )

      // Already covered by the cart's hold, even if stock was counted down since
      if (MathBN.lte(itemQuantity, 0)) {
        return true
      }

      return await inventoryService.confirmInventory(
        item.inventory_item_id,
        item.location_ids,
        itemQuantity
      )
    })

    const inventoryCoverage = await promiseAll(promises)

    const shortItems = data.items.filter((_, i) => !inventoryCoverage[i])
    if (shortItems.length) {
      throw await buildInsufficientInventoryError(container, shortItems)
    }

    return new StepResponse(null)
  }
)

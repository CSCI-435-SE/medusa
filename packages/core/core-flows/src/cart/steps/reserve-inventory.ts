import { MathBN, MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type {
  BigNumberInput,
  ReservationItemDTO,
} from "@medusajs/framework/types"
import {
  buildInsufficientInventoryError,
  findShortReservationItems,
} from "../utils/insufficient-inventory-error"
import { releaseExpiredCheckoutHolds } from "../utils/checkout-holds"

/**
 * The details of the items and their quantity to reserve.
 */
export interface ReserveVariantInventoryStepInput {
  items: {
    /**
     * The ID for the line item.
     */
    id?: string

    /**
     * The ID of the inventory item to reserve quantities from.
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
     * Whether the variant can be ordered even if it's out of stock.
     */
    allow_backorder: boolean

    /**
     * The quantity to reserve.
     */
    quantity: BigNumberInput

    /**
     * The IDs of stock locations to reserve the item's quantity in.
     */
    location_ids: string[]
  }[]

  /**
   * When the created reservations stop holding stock. Set it to create
   * checkout holds instead of permanent reservations.
   */
  expires_at?: Date

  /**
   * The IDs of reservations, such as a cart's checkout holds, to release in
   * the same lock before reserving. Their units become available to the new
   * reservations, so the same units are never reserved twice. If reserving
   * fails, they're kept.
   */
  release_reservation_ids?: string[]
}

export const reserveInventoryStepId = "reserve-inventory-step"
/**
 * This step reserves the quantity of line items from the associated
 * variant's inventory.
 *
 * @example
 * const data = reserveInventoryStep({
 *   "items": [{
 *     "inventory_item_id": "iitem_123",
 *     "required_quantity": 1,
 *     "allow_backorder": false,
 *     "quantity": 1,
 *     "location_ids": [
 *       "sloc_123"
 *     ]
 *   }]
 * })
 */
export const reserveInventoryStep = createStep(
  reserveInventoryStepId,
  async (data: ReserveVariantInventoryStepInput, { container }) => {
    if (!data.items.length && !data.release_reservation_ids?.length) {
      return new StepResponse([], {
        reservations: [],
        released: [],
        inventoryItemIds: [],
      })
    }

    const inventoryService = container.resolve(Modules.INVENTORY)
    const locking = container.resolve(Modules.LOCKING)

    await releaseExpiredCheckoutHolds(
      container,
      data.items.map((item) => item.inventory_item_id)
    )

    // Listed after expired holds are released, so only live ones are kept
    const released = data.release_reservation_ids?.length
      ? await inventoryService.listReservationItems(
          { id: data.release_reservation_ids },
          { select: ["id", "inventory_item_id"], take: null }
        )
      : []
    const releasedIds = released.map((r) => r.id)

    const inventoryItemIds: string[] = released.map((r) => r.inventory_item_id)

    const items = data.items.map((item) => {
      inventoryItemIds.push(item.inventory_item_id)

      return {
        line_item_id: item.id,
        inventory_item_id: item.inventory_item_id,
        quantity: MathBN.mult(item.required_quantity, item.quantity),
        allow_backorder: item.allow_backorder,
        location_id: item.location_ids[0],
        expires_at: data.expires_at,
      }
    })

    const lockingKeys = Array.from(new Set(inventoryItemIds))

    let reservations: ReservationItemDTO[]
    try {
      reservations = await locking.execute(lockingKeys, async () => {
        if (releasedIds.length) {
          await inventoryService.softDeleteReservationItems(releasedIds)
        }

        try {
          return items.length
            ? await inventoryService.createReservationItems(items)
            : []
        } catch (error) {
          if (releasedIds.length) {
            await inventoryService.restoreReservationItems(releasedIds)
          }
          throw error
        }
      })
    } catch (error) {
      if (error?.code !== MedusaError.Codes.INSUFFICIENT_INVENTORY) {
        throw error
      }

      // Replace the inventory module's message (which only has an inventory
      // item ID) with one that names the out-of-stock products.
      const shortItems = await findShortReservationItems(
        container,
        items.map((item, i) => ({
          ...item,
          variant_id: data.items[i].variant_id,
        }))
      )
      if (!shortItems.length) {
        throw error
      }
      throw await buildInsufficientInventoryError(container, shortItems)
    }

    return new StepResponse(reservations, {
      reservations: reservations.map((r) => r.id),
      released: releasedIds,
      inventoryItemIds,
    })
  },
  async (data, { container }) => {
    if (!data?.reservations?.length && !data?.released?.length) {
      return
    }

    const inventoryService = container.resolve(Modules.INVENTORY)
    const locking = container.resolve(Modules.LOCKING)

    const inventoryItemIds = data.inventoryItemIds
    const lockingKeys = Array.from(new Set(inventoryItemIds))

    await locking.execute(lockingKeys, async () => {
      if (data.reservations.length) {
        await inventoryService.deleteReservationItems(data.reservations)
      }
      if (data.released?.length) {
        await inventoryService.restoreReservationItems(data.released)
      }
    })

    return new StepResponse()
  }
)

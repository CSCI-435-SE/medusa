import type {
  BigNumberInput,
  ReservationItemDTO,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MathBN,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  cartFieldsForCheckoutHold,
  isActiveHold,
  listCartCheckoutHolds,
  prepareCartHoldItems,
  releaseExpiredCheckoutHolds,
} from "../utils/checkout-holds"
import { buildInsufficientInventoryError } from "../utils/insufficient-inventory-error"

/**
 * The cart whose checkout hold to update.
 */
export interface SyncCartHoldsStepInput {
  /**
   * The ID of the cart.
   */
  cart_id: string
}

type HoldItem = ReturnType<typeof prepareCartHoldItems>[number]

const holdQuantity = (item: HoldItem) =>
  MathBN.mult(item.required_quantity, item.quantity)

const totalQuantity = (quantities: BigNumberInput[]) =>
  quantities.reduce<BigNumberInput>((sum, q) => MathBN.add(sum, q), 0)

/**
 * Whether a line item's holds already match what it needs: the same
 * quantity of each inventory item, at one of the locations it can use.
 */
function isSameHold(holds: ReservationItemDTO[], wanted: HoldItem[]) {
  return (
    holds.length === wanted.length &&
    wanted.every((item) =>
      holds.some(
        (hold) =>
          hold.inventory_item_id === item.inventory_item_id &&
          MathBN.eq(hold.quantity, holdQuantity(item)) &&
          item.location_ids.includes(hold.location_id)
      )
    )
  )
}

function groupByLineItem<T>(list: T[], lineItemId: (value: T) => string) {
  const groups = new Map<string, T[]>()
  for (const value of list) {
    const id = lineItemId(value)
    groups.set(id, [...(groups.get(id) ?? []), value])
  }
  return groups
}

export const syncCartHoldsStepId = "sync-cart-holds"
/**
 * This step updates a cart's checkout hold to match its items after the cart
 * changes. Removed items and lowered quantities are released, and added items
 * and raised quantities are held until the hold's current expiry, so the
 * timer keeps running. Carts without an active hold are left alone.
 *
 * Only the line items that changed are touched. If an added item or a raised
 * quantity can't be held, nothing changes and the step throws an error naming
 * the unavailable items. A line that didn't grow but no longer fits (for
 * example, after the stock was counted down or the cart moved to a sales
 * channel without stock for it) is left unheld instead, and its stock is
 * checked when the order is placed.
 *
 * @example
 * syncCartHoldsStep({ cart_id: "cart_123" })
 */
export const syncCartHoldsStep = createStep(
  syncCartHoldsStepId,
  async (data: SyncCartHoldsStepInput, { container }) => {
    const unchanged = new StepResponse(void 0, {
      created: [] as string[],
      released: [] as string[],
      inventoryItemIds: [] as string[],
    })

    // Expired holds are left to the cleanup, so an undo never restores one
    const holds = (await listCartCheckoutHolds(container, data.cart_id)).filter(
      (hold) => isActiveHold(hold)
    )
    if (!holds.length) {
      return unchanged
    }
    const expiresAt = new Date(holds[0].expires_at!)

    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const {
      data: [cart],
    } = await query.graph({
      entity: "cart",
      fields: cartFieldsForCheckoutHold,
      filters: { id: data.cart_id },
    })

    // Worked out per line, so an item that can no longer be stocked from the
    // cart's sales channel is left unheld instead of failing the cart change
    const wanted = ((cart.items ?? []) as any[]).flatMap((item): HoldItem[] => {
      try {
        return prepareCartHoldItems({ ...cart, items: [item] })
      } catch (error) {
        if (error?.type !== MedusaError.Types.INVALID_DATA) {
          throw error
        }
        return []
      }
    })
    const holdsByLine = groupByLineItem(holds, (hold) => hold.line_item_id!)
    const wantedByLine = groupByLineItem(wanted, (item) => item.id!)

    const changedLines = Array.from(
      new Set([...holdsByLine.keys(), ...wantedByLine.keys()])
    ).filter(
      (id) => !isSameHold(holdsByLine.get(id) ?? [], wantedByLine.get(id) ?? [])
    )
    if (!changedLines.length) {
      return unchanged
    }

    const inventoryItemIds = Array.from(
      new Set(
        changedLines.flatMap((id) =>
          [...(holdsByLine.get(id) ?? []), ...(wantedByLine.get(id) ?? [])].map(
            (value) => value.inventory_item_id
          )
        )
      )
    )

    await releaseExpiredCheckoutHolds(container, inventoryItemIds)

    const inventoryService = container.resolve(Modules.INVENTORY)
    const locking = container.resolve(Modules.LOCKING)

    const created: string[] = []
    const released: string[] = []
    const undo = async () => {
      if (created.length) {
        await inventoryService.deleteReservationItems(created)
      }
      if (released.length) {
        await inventoryService.restoreReservationItems(released)
      }
    }

    const shortItems = await locking.execute(inventoryItemIds, async () => {
      const short: HoldItem[] = []

      try {
        for (const lineId of changedLines) {
          const current = holdsByLine.get(lineId) ?? []
          const next = wantedByLine.get(lineId) ?? []

          if (current.length) {
            const ids = current.map((hold) => hold.id)
            await inventoryService.softDeleteReservationItems(ids)
            released.push(...ids)
          }

          if (!next.length) {
            continue
          }

          try {
            const reservations = await inventoryService.createReservationItems(
              next.map((item) => ({
                line_item_id: lineId,
                inventory_item_id: item.inventory_item_id,
                quantity: holdQuantity(item),
                allow_backorder: item.allow_backorder,
                // Keep the stock where it was held when that location still works
                location_id:
                  current.find((hold) =>
                    item.location_ids.includes(hold.location_id)
                  )?.location_id ?? item.location_ids[0],
                expires_at: expiresAt,
              }))
            )
            created.push(...reservations.map((r) => r.id))
          } catch (error) {
            if (error?.code !== MedusaError.Codes.INSUFFICIENT_INVENTORY) {
              throw error
            }

            const grew = MathBN.gt(
              totalQuantity(next.map(holdQuantity)),
              totalQuantity(current.map((hold) => hold.quantity))
            )
            if (grew) {
              short.push(...next)
            }
          }
        }
      } catch (error) {
        await undo()
        throw error
      }

      if (short.length) {
        await undo()
      }
      return short
    })

    if (shortItems.length) {
      throw await buildInsufficientInventoryError(container, shortItems)
    }

    return new StepResponse(void 0, { created, released, inventoryItemIds })
  },
  async (data, { container }) => {
    if (!data?.created.length && !data?.released.length) {
      return
    }

    const inventoryService = container.resolve(Modules.INVENTORY)
    const locking = container.resolve(Modules.LOCKING)

    await locking.execute(data.inventoryItemIds, async () => {
      if (data.created.length) {
        await inventoryService.deleteReservationItems(data.created)
      }
      if (data.released.length) {
        await inventoryService.restoreReservationItems(data.released)
      }
    })
  }
)

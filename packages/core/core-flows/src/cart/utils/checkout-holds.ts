import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

/**
 * The longest a cart can keep its stock held, in minutes, counted from the
 * cart's first hold. Going back to the payment step never extends past it.
 */
export const CHECKOUT_HOLD_MAX_MINUTES = 60

/**
 * Releases checkout holds that have expired, so their units are available
 * again. Run it before checking or reserving stock so an expired hold never
 * blocks another shopper, even if the scheduled cleanup hasn't run yet.
 *
 * @param container - The Medusa container.
 * @param inventoryItemIds - Only release holds on these inventory items. If
 * omitted, every expired hold is released.
 */
export async function releaseExpiredCheckoutHolds(
  container: MedusaContainer,
  inventoryItemIds?: string[]
): Promise<void> {
  if (inventoryItemIds && !inventoryItemIds.length) {
    return
  }

  const inventoryService = container.resolve(Modules.INVENTORY)
  const locking = container.resolve(Modules.LOCKING)

  const expired = await inventoryService.listReservationItems(
    {
      expires_at: { $lt: new Date() },
      ...(inventoryItemIds && { inventory_item_id: inventoryItemIds }),
    },
    { select: ["id", "inventory_item_id"], take: null }
  )

  if (!expired.length) {
    return
  }

  // Same lock keys as reserving, so stock counters aren't updated concurrently
  const lockingKeys = Array.from(
    new Set(expired.map((hold) => hold.inventory_item_id))
  )

  await locking.execute(lockingKeys, async () => {
    // Already-released holds are skipped by the module, so a hold released
    // by another run since it was listed isn't subtracted twice.
    await inventoryService.softDeleteReservationItems(
      expired.map((hold) => hold.id)
    )
  })
}

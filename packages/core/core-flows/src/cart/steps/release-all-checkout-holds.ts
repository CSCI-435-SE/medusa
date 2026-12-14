import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

export const releaseAllCheckoutHoldsStepId = "release-all-checkout-holds"
/**
 * This step releases every checkout hold, so their units are available to
 * other shoppers again. It's used when a store turns checkout holds off.
 * Permanent reservations (the ones without an expiry) are never touched.
 *
 * It returns the IDs of the released holds. If a later step fails, they are
 * restored.
 *
 * @example
 * const releasedIds = releaseAllCheckoutHoldsStep()
 */
export const releaseAllCheckoutHoldsStep = createStep(
  releaseAllCheckoutHoldsStepId,
  async (_: void, { container }) => {
    const inventoryService = container.resolve(Modules.INVENTORY)
    const locking = container.resolve(Modules.LOCKING)

    // Active holds only: a reservation with an expiry that is still in the
    // future. Expired ones are left to the cleanup, and soft-deleted ones
    // aren't listed, so a rollback never brings back a dead row.
    const holds = await inventoryService.listReservationItems(
      { expires_at: { $gt: new Date() } },
      { select: ["id", "inventory_item_id"], take: null }
    )

    if (!holds.length) {
      // Nothing to restore either; the compensation skips an empty list
      return new StepResponse([] as string[], { ids: [], lockingKeys: [] })
    }

    const ids = holds.map((hold) => hold.id)
    // Same lock keys as reserving, so stock counters aren't updated twice
    const lockingKeys = Array.from(
      new Set(holds.map((hold) => hold.inventory_item_id))
    )

    await locking.execute(lockingKeys, async () => {
      await inventoryService.softDeleteReservationItems(ids)
    })

    // The released IDs are returned so the caller can emit the deleted events
    return new StepResponse(ids, { ids, lockingKeys })
  },
  async (released, { container }) => {
    if (!released?.ids.length) {
      return
    }

    const inventoryService = container.resolve(Modules.INVENTORY)
    const locking = container.resolve(Modules.LOCKING)

    await locking.execute(released.lockingKeys, async () => {
      await inventoryService.restoreReservationItems(released.ids)
    })
  }
)

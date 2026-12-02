import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { CHECKOUT_HOLD_MAX_MINUTES } from "../utils/checkout-holds"

/**
 * The details of the cart to prepare a checkout hold for.
 */
export interface PrepareCheckoutHoldStepInput {
  /**
   * The IDs of the cart's line items.
   */
  line_item_ids: string[]
  /**
   * How many minutes a hold lasts, from the store's settings.
   */
  hold_minutes: number
}

/**
 * When the cart's new hold expires, and which of its holds it replaces.
 */
export interface PrepareCheckoutHoldStepOutput {
  /**
   * When the new hold expires, or `null` if the cart has used up its hour
   * and can't be held again.
   */
  expires_at: Date | null
  /**
   * The IDs of the cart's current holds, which the new hold replaces.
   */
  release_reservation_ids: string[]
}

const MINUTE = 60 * 1000

/**
 * Works out the expiry of a cart's checkout hold. Each hold lasts the store's
 * hold length, but never past one hour after the cart's first hold, so going
 * back to the payment step restarts the timer only within that hour.
 */
export function getCheckoutHoldExpiry(
  holdCreatedAt: (string | Date)[],
  holdMinutes: number,
  now: Date
): Date | null {
  const firstHoldAt = holdCreatedAt.length
    ? Math.min(...holdCreatedAt.map((date) => new Date(date).getTime()))
    : now.getTime()

  const capAt = firstHoldAt + CHECKOUT_HOLD_MAX_MINUTES * MINUTE
  if (now.getTime() >= capAt) {
    return null
  }

  return new Date(Math.min(now.getTime() + holdMinutes * MINUTE, capAt))
}

export const prepareCheckoutHoldStepId = "prepare-checkout-hold"
/**
 * This step works out when a cart's new checkout hold expires and which of
 * the cart's current holds it replaces.
 *
 * Checkout holds are the only reservations linked to cart line items, so a
 * cart's holds are found by its line item IDs. Released holds are kept as
 * deleted rows, so the cart's first hold is still known after it's released.
 *
 * @example
 * const hold = prepareCheckoutHoldStep({
 *   line_item_ids: ["cali_123"],
 *   hold_minutes: 15,
 * })
 */
export const prepareCheckoutHoldStep = createStep(
  prepareCheckoutHoldStepId,
  async (data: PrepareCheckoutHoldStepInput, { container }) => {
    if (!data.line_item_ids.length) {
      return new StepResponse<PrepareCheckoutHoldStepOutput>({
        expires_at: null,
        release_reservation_ids: [],
      })
    }

    const inventoryService = container.resolve(Modules.INVENTORY)

    const holds = await inventoryService.listReservationItems(
      { line_item_id: data.line_item_ids },
      {
        select: ["id", "created_at", "deleted_at"],
        withDeleted: true,
        take: null,
      }
    )

    return new StepResponse<PrepareCheckoutHoldStepOutput>({
      expires_at: getCheckoutHoldExpiry(
        holds.map((hold) => hold.created_at),
        data.hold_minutes,
        new Date()
      ),
      release_reservation_ids: holds
        .filter((hold) => !hold.deleted_at)
        .map((hold) => hold.id),
    })
  }
)

import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * The checkout hold to release.
 */
export interface ValidateCheckoutHoldReleaseStepInput {
  /**
   * The ID of the hold, which is the ID of its reservation item.
   */
  id: string
}

export const validateCheckoutHoldReleaseStepId =
  "validate-checkout-hold-release"
/**
 * This step checks that an ID belongs to an active checkout hold. It throws
 * a not found error when there is nothing to release: the ID doesn't exist,
 * the hold already expired, or it was already released or turned into an
 * order reservation (those have no expiry or are deleted).
 *
 * @example
 * validateCheckoutHoldReleaseStep({ id: "resitem_123" })
 */
export const validateCheckoutHoldReleaseStep = createStep(
  validateCheckoutHoldReleaseStepId,
  async (input: ValidateCheckoutHoldReleaseStepInput, { container }) => {
    const inventoryService = container.resolve(Modules.INVENTORY)

    // Soft-deleted reservations (released or converted) aren't listed
    const [hold] = await inventoryService.listReservationItems(
      { id: input.id },
      { select: ["id", "expires_at"] }
    )

    const isActive =
      !!hold?.expires_at && new Date(hold.expires_at).getTime() > Date.now()

    if (!isActive) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Checkout hold with id: ${input.id} was not found`
      )
    }

    return new StepResponse(void 0)
  }
)

import { ReservationItemWorkflowEvents } from "@medusajs/framework/utils"
import {
  createWorkflow,
  transform,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "../../common"
import { deleteReservationsStep } from "../../reservation/steps/delete-reservations"
import { validateCheckoutHoldReleaseStep } from "../steps/validate-checkout-hold-release"

/**
 * The checkout hold to release.
 */
export interface ReleaseCheckoutHoldWorkflowInput {
  /**
   * The ID of the hold, which is the ID of its reservation item.
   */
  id: string
}

export const releaseCheckoutHoldWorkflowId = "release-checkout-hold"
/**
 * This workflow releases a checkout hold by hand, so its units are available
 * to other shoppers right away. The cart then behaves like a cart whose hold
 * expired. It's used by the admin API.
 *
 * It throws a not found error, and changes nothing, if the hold doesn't
 * exist, has expired, or was already released or turned into an order
 * reservation.
 *
 * @example
 * const { result } = await releaseCheckoutHoldWorkflow(container)
 * .run({
 *   input: {
 *     id: "resitem_123",
 *   }
 * })
 *
 * @summary
 *
 * Release a checkout hold.
 */
export const releaseCheckoutHoldWorkflow = createWorkflow(
  releaseCheckoutHoldWorkflowId,
  (input: WorkflowData<ReleaseCheckoutHoldWorkflowInput>) => {
    // Fails with a not found error unless the hold is still active
    validateCheckoutHoldReleaseStep({ id: input.id })

    // The delete step and the event take lists, so wrap the single ID
    const ids = transform({ input }, ({ input }) => [input.id])
    const events = transform({ input }, ({ input }) => [{ id: input.id }])

    // Same locking and rollback as deleting any reservation
    deleteReservationsStep(ids)

    emitEventStep({
      eventName: ReservationItemWorkflowEvents.DELETED,
      data: events,
    })

    return new WorkflowResponse(void 0)
  }
)

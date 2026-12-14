import { releaseCheckoutHoldWorkflow } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"

/**
 * Releases a checkout hold by its ID. Its units are available to other
 * shoppers right away. Responds with a not found error, and changes nothing,
 * if the hold doesn't exist, has expired, or was already released or turned
 * into an order reservation.
 */
export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminCheckoutHoldDeleteResponse>
) => {
  const { id } = req.params

  await releaseCheckoutHoldWorkflow(req.scope).run({
    input: { id },
  })

  res.status(200).json({
    id,
    object: "checkout_hold",
    deleted: true,
  })
}

import { listInventoryItemCheckoutHolds } from "@medusajs/core-flows"
import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { HttpTypes } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

/**
 * Lists the active checkout holds on an inventory item: the cart, quantity,
 * stock location and expiry of each. Expired holds aren't listed.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<HttpTypes.AdminCheckoutHoldListResponse>
) => {
  const { id } = req.params

  // Throws a not found error for an unknown inventory item
  await req.scope.resolve(Modules.INVENTORY).retrieveInventoryItem(id, {
    select: ["id"],
  })

  const holds = await listInventoryItemCheckoutHolds(req.scope, id)

  res.status(200).json({
    checkout_holds: holds.map((hold) => ({
      ...hold,
      // Typed as a string in the response, so convert explicitly
      expires_at: new Date(hold.expires_at).toISOString(),
    })),
    count: holds.length,
  })
}

import { MiddlewareRoute } from "@medusajs/framework/http"
import { PolicyOperation } from "@medusajs/framework/utils"
import { Entities } from "../reservations/query-config"

// These routes sit under /admin, so they need an authenticated admin. The
// store API has no hold routes at all.
export const adminCheckoutHoldRoutesMiddlewares: MiddlewareRoute[] = [
  {
    method: ["DELETE"],
    matcher: "/admin/checkout-holds/:id",
    middlewares: [],
    policies: [
      {
        // A hold is a reservation item with an expiry, so releasing one needs
        // the same permission as deleting a reservation. Roles are granted
        // access per registered resource, so a new resource name here would
        // lock out roles that can delete reservations.
        resource: Entities.reservation_item,
        operation: PolicyOperation.delete,
      },
    ],
  },
]

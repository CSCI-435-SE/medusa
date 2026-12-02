import { releaseExpiredCheckoutHolds } from "@medusajs/core-flows"
import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

/**
 * Releases checkout holds that have expired, so their units show as
 * available again. Checking or reserving stock also releases expired holds
 * first, so this only keeps the stock levels the APIs return up to date.
 */
export default async function releaseExpiredCheckoutHoldsJob(
  container: MedusaContainer
) {
  if (!container.hasRegistration(Modules.INVENTORY)) {
    return
  }

  await releaseExpiredCheckoutHolds(container)
}

export const config = {
  name: "release-expired-checkout-holds",
  schedule: "* * * * *",
}

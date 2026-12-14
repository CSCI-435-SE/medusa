import { HttpTypes } from "@medusajs/types"
import { Client } from "../client.js"
import { ClientHeaders } from "../types.js"

class CheckoutHold {
  /**
   * @ignore
   */
  private client: Client
  /**
   * @ignore
   */
  constructor(client: Client) {
    this.client = client
  }

  /**
   * This method releases a checkout hold by its ID, so its units are available
   * to other shoppers right away. It sends a request to the
   * Release Checkout Hold API route.
   *
   * @param id - The ID of the hold to release.
   * @param headers - Headers to pass in the request.
   * @returns The details of the released hold.
   *
   * @example
   * sdk.admin.checkoutHold.release("resitem_123")
   * .then(({ deleted }) => {
   *   console.log(deleted)
   * })
   */
  async release(id: string, headers?: ClientHeaders) {
    return await this.client.fetch<HttpTypes.AdminCheckoutHoldDeleteResponse>(
      `/admin/checkout-holds/${id}`,
      {
        method: "DELETE",
        headers,
      }
    )
  }
}

export default CheckoutHold

import {
  createWorkflow,
  transform,
  when,
  WorkflowData,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "../../common"
import { acquireLockStep } from "../../locking/steps/acquire-lock"
import { releaseLockStep } from "../../locking/steps/release-lock"
import { prepareCheckoutHoldStep } from "../steps/prepare-checkout-hold"
import { reserveInventoryStep } from "../steps/reserve-inventory"
import {
  prepareConfirmInventoryInput,
  requiredVariantFieldsForInventoryConfirmation,
} from "../utils/prepare-confirm-inventory-input"

/**
 * The details of the cart to hold stock for.
 */
export interface HoldCartInventoryWorkflowInput {
  /**
   * The ID of the cart.
   */
  cart_id: string
  /**
   * How many minutes the hold lasts, from the store's settings.
   */
  hold_minutes: number
}

export const holdCartInventoryWorkflowId = "hold-cart-inventory"
/**
 * This workflow holds the stock of a cart's items for a set time while the
 * shopper pays, so other shoppers can't buy it. It replaces any holds the
 * cart already has and restarts the timer, up to one hour after the cart's
 * first hold. It's used by the {@link createPaymentSessionsWorkflow} when the
 * store has checkout holds turned on.
 *
 * Items are chosen the same way as when the cart is completed: only variants
 * with managed inventory are held, and variants that allow backorders skip
 * the stock check. If any item doesn't have enough stock, nothing is held and
 * the workflow throws an error naming the unavailable items.
 *
 * @example
 * const { result } = await holdCartInventoryWorkflow(container)
 * .run({
 *   input: {
 *     cart_id: "cart_123",
 *     hold_minutes: 15,
 *   }
 * })
 *
 * @summary
 *
 * Hold a cart's stock while the shopper pays.
 */
export const holdCartInventoryWorkflow = createWorkflow(
  holdCartInventoryWorkflowId,
  (input: WorkflowData<HoldCartInventoryWorkflowInput>) => {
    // Same lock as cart completion, so a hold can't change while the order is
    // placed. This always runs as a sub-workflow, where locks are skipped by default.
    acquireLockStep({
      key: input.cart_id,
      timeout: 30,
      ttl: 120,
      executeOnSubWorkflow: true,
    })

    const { data: cart } = useQueryGraphStep({
      entity: "cart",
      fields: [
        "id",
        "completed_at",
        "sales_channel_id",
        "items.id",
        "items.variant_id",
        "items.quantity",
        "items.variant.id",
        ...requiredVariantFieldsForInventoryConfirmation.map(
          (field) => `items.variant.${field}`
        ),
      ],
      filters: { id: input.cart_id },
      options: { isList: false, throwIfKeyNotFound: true },
    }).config({ name: "get-cart-to-hold" })

    const lineItemIds = transform({ cart }, ({ cart }) =>
      cart.completed_at ? [] : (cart.items ?? []).map((item) => item.id)
    )

    const hold = prepareCheckoutHoldStep({
      line_item_ids: lineItemIds,
      hold_minutes: input.hold_minutes,
    })

    when("hold-cart-items", { hold }, ({ hold }) => {
      return !!hold.expires_at
    }).then(() => {
      const { items } = transform({ cart }, ({ cart }) => {
        const variants: Record<string, any> = {}
        for (const item of cart.items ?? []) {
          if (item.variant) {
            variants[item.variant.id] = item.variant
          }
        }

        return prepareConfirmInventoryInput({
          input: {
            sales_channel_id: cart.sales_channel_id,
            variants: Object.values(variants),
            items: (cart.items ?? []).map((item) => ({
              id: item.id,
              variant_id: item.variant_id,
              quantity: item.quantity,
            })),
          },
        })
      })

      reserveInventoryStep({
        items,
        expires_at: hold.expires_at!,
        release_reservation_ids: hold.release_reservation_ids,
      }).config({ name: "hold-cart-items-step" })
    })

    releaseLockStep({
      key: input.cart_id,
      executeOnSubWorkflow: true,
    })

    return new WorkflowResponse(void 0)
  }
)

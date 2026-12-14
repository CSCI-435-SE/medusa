import type { StoreDTO, StoreWorkflow } from "@medusajs/framework/types"
import {
  WorkflowData,
  WorkflowResponse,
  createWorkflow,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk"
import { ReservationItemWorkflowEvents } from "@medusajs/framework/utils"
import { emitEventStep } from "../../common"
import { updateStoresStep } from "../steps"
import { updatePricePreferencesAsArrayStep } from "../../pricing"
import { releaseAllCheckoutHoldsStep } from "../../cart/steps/release-all-checkout-holds"

/**
 * The updated stores.
 */
export type UpdateStoresWorkflowOutput = StoreDTO[]

export const updateStoresWorkflowId = "update-stores"
/**
 * This workflow updates stores matching the specified filters. It's used by the
 * [Update Store Admin API Route](https://docs.medusajs.com/api/admin#stores_poststoresid).
 *
 * You can use this workflow within your customizations or your own custom workflows, allowing you to
 * update stores within your custom flows.
 *
 * @example
 * const { result } = await updateStoresWorkflow(container)
 * .run({
 *   input: {
 *     selector: {
 *       id: "store_123"
 *     },
 *     update: {
 *       name: "Acme"
 *     }
 *   }
 * })
 *
 * @summary
 *
 * Update stores.
 */
export const updateStoresWorkflow = createWorkflow(
  updateStoresWorkflowId,
  (
    input: WorkflowData<StoreWorkflow.UpdateStoreWorkflowInput>
  ): WorkflowResponse<UpdateStoresWorkflowOutput> => {
    const normalizedInput = transform({ input }, (data) => {
      if (!data.input.update.supported_currencies?.length) {
        return data.input
      }

      return {
        selector: data.input.selector,
        update: {
          ...data.input.update,
          supported_currencies: data.input.update.supported_currencies.map(
            (currency) => {
              return {
                currency_code: currency.currency_code,
                is_default: currency.is_default,
              }
            }
          ),
        },
      }
    })

    const stores = updateStoresStep(normalizedInput)

    when({ input }, (data) => {
      return !!data.input.update.supported_currencies?.length
    }).then(() => {
      const upsertPricePreferences = transform({ input }, (data) => {
        return data.input.update.supported_currencies!.map((currency) => {
          return {
            attribute: "currency_code",
            value: currency.currency_code,
            is_tax_inclusive: currency.is_tax_inclusive,
          }
        })
      })

      updatePricePreferencesAsArrayStep(upsertPricePreferences)
    })

    // Turning checkout holds off releases the active ones right away, instead
    // of leaving them to expire. Runs after the store is updated, and is
    // rolled back with it if anything fails.
    when({ input }, (data) => {
      return data.input.update.checkout_hold_enabled === false
    }).then(() => {
      const releasedHoldIds = releaseAllCheckoutHoldsStep()

      // Same event as releasing a hold one at a time, so subscribers and
      // indexes see both paths
      const releasedHoldEvents = transform({ releasedHoldIds }, (data) =>
        (data.releasedHoldIds as string[]).map((id) => ({ id }))
      )
      emitEventStep({
        eventName: ReservationItemWorkflowEvents.DELETED,
        data: releasedHoldEvents,
      })
    })

    return new WorkflowResponse(stores)
  }
)

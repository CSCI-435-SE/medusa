import { AdminOrderLineItem, AdminReturn } from "@medusajs/types"

import {
  getOrderLineBundleComponents,
  getReturnableBundleComponentUnits,
} from "../../../../products/common/bundles"

/**
 * The rows a bundle line expands into in the add items table (issue #133,
 * AC 1).
 *
 * A component is shown as a row of the same shape as an order line, so the
 * table's existing columns render it unchanged. Two fields carry the meaning:
 *
 * - `id` is the line and the component together, which is what lets the bag and
 *   the lens of one kit be picked at the same time (AC 13). `getRowId` has no
 *   access to a row's parent, so the key has to live on the row itself.
 * - `detail.delivered_quantity` is set to what is left of the component, with
 *   the returned quantities at 0, so `getReturnableQuantity` reports that
 *   number without needing a second code path for components.
 */

/** A component row in the add items table. */
export type BundleComponentRow = AdminOrderLineItem & {
  /** The bundle line this component belongs to. */
  parent_item_id: string
  /** The component's variant, sent to the API as `component_variant_id`. */
  component_variant_id: string
}

/** Splits a row id made by {@link getBundleComponentRows} back into its parts. */
export const parseComponentRowId = (
  id: string
): { item_id: string; component_variant_id?: string } => {
  const separator = id.indexOf("::")

  if (separator === -1) {
    return { item_id: id }
  }

  return {
    item_id: id.slice(0, separator),
    component_variant_id: id.slice(separator + 2),
  }
}

/**
 * The component rows of one order line, or an empty list when the line is not
 * a bundle or was ordered before component shares were saved (AC 10).
 *
 * Components with nothing left to return are included, so the admin can see
 * why they cannot be picked rather than wondering where they went (AC 1). The
 * table refuses to select them because their returnable quantity is 0.
 */
export const getBundleComponentRows = (
  item: AdminOrderLineItem,
  returns: AdminReturn[] = []
): BundleComponentRow[] => {
  const components = getOrderLineBundleComponents(item)

  if (!components?.length) {
    return []
  }

  const left = getReturnableBundleComponentUnits(item as any, returns as any)

  return components.map((component) => {
    const remaining = left[component.variant_id] ?? 0
    const units = Number(component.units ?? 0)
    const perUnitRefund = units
      ? Number(component.refund_share ?? 0) / units
      : 0

    return {
      ...item,
      id: `${item.id}::${component.variant_id}`,
      parent_item_id: item.id,
      component_variant_id: component.variant_id,
      title: component.title || component.variant_id,
      subtitle: item.title,
      quantity: remaining,
      refundable_total: perUnitRefund * remaining,
      detail: {
        ...item.detail,
        quantity: remaining,
        delivered_quantity: remaining,
        return_requested_quantity: 0,
        return_received_quantity: 0,
        return_dismissed_quantity: 0,
      },
    } as BundleComponentRow
  })
}

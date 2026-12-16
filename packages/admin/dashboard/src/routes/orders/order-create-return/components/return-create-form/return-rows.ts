import {
  BUNDLE_COMPONENT_METADATA_KEY,
  getPreviewBundleComponentReturns,
  sumBundleComponentRefunds,
} from "../../../../products/common/bundles"

/**
 * Deriving the return form's rows from the order preview (issue #133).
 *
 * The form used to hold one row per order line, found by `item_id`, and took
 * the row's quantity from the line's `return_requested_quantity`. Neither holds
 * once a single component of a bundle can be returned:
 *
 * - A component return deliberately leaves `return_requested_quantity` alone
 *   (#113), so a row driven by it would never appear and would be removed again
 *   on the next render. Component rows come from the line's RETURN_ITEM actions
 *   instead, where the server records the component (AC 12).
 * - A bundle line can hold more than one row at once, the bag and the lens of
 *   the same kit, so a row is identified by line and component together rather
 *   than by line alone (AC 13).
 */

/** One row of the return form. A row with no component returns the whole line. */
export type ReturnFormRow = {
  item_id: string
  component_variant_id?: string | null
  quantity: number
  reason_id?: string | null
  note?: string | null
}

type PreviewAction = {
  id?: string
  action?: string
  internal_note?: string | null
  details?: {
    reference_id?: string
    quantity?: number
    reason_id?: string | null
    metadata?: Record<string, unknown> | null
  } | null
}

type PreviewLine = {
  id: string
  actions?: PreviewAction[] | null
  detail?: { return_requested_quantity?: number | null } | null
}

/**
 * Identifies a row. Two components of one bundle line share an `item_id`, so
 * the component has to be part of the key or the second one cannot be added.
 */
export const returnRowKey = (row: {
  item_id: string
  component_variant_id?: string | null
}): string => `${row.item_id}::${row.component_variant_id ?? ""}`

/** True for the RETURN_ITEM action of a whole line, not one of its components. */
export const isWholeLineReturn = (action: PreviewAction): boolean =>
  action.action === "RETURN_ITEM" &&
  !action.details?.metadata?.[BUNDLE_COMPONENT_METADATA_KEY]

/**
 * The rows the form should hold for the given preview lines, in the order they
 * should appear: each line's returned components first, then the line itself if
 * part of it is being returned whole.
 */
export const getReturnFormRows = (
  previewItems: PreviewLine[]
): ReturnFormRow[] => {
  const rows: ReturnFormRow[] = []

  for (const item of previewItems) {
    const actionsById = new Map(
      (item.actions ?? []).map((action) => [action.id, action])
    )

    for (const component of getPreviewBundleComponentReturns(item)) {
      const action = actionsById.get(component.action_id)

      rows.push({
        item_id: item.id,
        component_variant_id: component.variant_id,
        quantity: component.quantity,
        reason_id: action?.details?.reason_id ?? null,
        note: action?.internal_note ?? null,
      })
    }

    const wholeQuantity = Number(item.detail?.return_requested_quantity ?? 0)

    if (!wholeQuantity) {
      continue
    }

    // Deliberately not the first RETURN_ITEM action: on a bundle line the
    // component actions are RETURN_ITEM too, and taking one of those would put
    // a component's reason and note on the whole-line row.
    const action = (item.actions ?? []).find(isWholeLineReturn)

    rows.push({
      item_id: item.id,
      component_variant_id: null,
      quantity: wholeQuantity,
      reason_id: action?.details?.reason_id ?? null,
      note: action?.internal_note ?? null,
    })
  }

  return rows
}

/**
 * The RETURN_ITEM action behind one row, which is what removing or updating
 * the row has to act on (issue #133, AC 13).
 *
 * A bundle line can carry several RETURN_ITEM actions at once, one per
 * returned component plus one for the rest of the line, so taking the first
 * one would remove or re-quantify whichever component happened to come first.
 * A component row matches on its variant; a whole-line row matches the action
 * that names no component.
 */
export const findReturnItemAction = (
  previewItem: PreviewLine | undefined,
  componentVariantId?: string | null
): PreviewAction | undefined => {
  if (!previewItem) {
    return undefined
  }

  if (!componentVariantId) {
    return (previewItem.actions ?? []).find(isWholeLineReturn)
  }

  return (previewItem.actions ?? []).find((action) => {
    if (action.action !== "RETURN_ITEM") {
      return false
    }

    const component = action.details?.metadata?.[
      BUNDLE_COMPONENT_METADATA_KEY
    ] as { variant_id?: string } | undefined

    return component?.variant_id === componentVariantId
  })
}

/**
 * What the return is worth, for the total shown above the footer (issue #133,
 * AC 12).
 *
 * `return_requested_total` is worked out from each line's
 * `return_requested_quantity`, which a single-item return deliberately does
 * not move (#113). A return holding only bundle components would therefore
 * report 0, so their refunds are added on top.
 */
export const getReturnTotal = (
  preview: { return_requested_total?: number | null } | undefined,
  previewItems: PreviewLine[]
): number =>
  Number(preview?.return_requested_total ?? 0) +
  sumBundleComponentRefunds(previewItems)

/**
 * What to write back to a row the form already holds, or null to leave it
 * alone (issue #133).
 *
 * Only the quantity is taken from the preview. The reason and the note are
 * typed by the admin and are sent to the server as they are edited, so the
 * preview can lag behind what is on screen; copying it back over them would
 * wipe a note the moment it was typed. They are read from the preview once,
 * when the row is first added.
 */
export const getRowSync = (
  current: ReturnFormRow,
  fromPreview: ReturnFormRow
): ReturnFormRow | null =>
  current.quantity === fromPreview.quantity
    ? null
    : { ...current, quantity: fromPreview.quantity }

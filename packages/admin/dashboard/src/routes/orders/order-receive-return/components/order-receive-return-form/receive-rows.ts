import { BUNDLE_COMPONENT_METADATA_KEY } from "../../../../products/common/bundles"

/**
 * Deriving the receive form's rows from the return (issue #133, AC 7).
 *
 * The form used to hold one row per order line, taken from the preview. A
 * return can now hold more than one thing from the same line, the bag and the
 * lens of one Camera kit, and each of them is received or dismissed on its
 * own. Rows therefore come from the return's items, each of which names its
 * component in `metadata.bundle_component` (#113), and a row is identified by
 * line and component together.
 */

type ReturnItem = {
  id?: string
  item_id: string
  quantity: number
  received_quantity?: number | null
  metadata?: Record<string, unknown> | null
}

type PreviewAction = {
  id?: string
  action?: string
  details?: {
    reference_id?: string
    quantity?: number
    metadata?: Record<string, unknown> | null
  } | null
}

type PreviewLine = {
  id: string
  actions?: PreviewAction[] | null
}

type OrderLine = {
  id: string
  title?: string | null
  product_title?: string | null
  thumbnail?: string | null
}

/** One row of the receive form. */
export type ReceiveRow = {
  item_id: string
  /** Set when the row receives one component of a bundle line. */
  component_variant_id?: string | null
  /** What the row is called: the component, or the line when it is not one. */
  title: string
  /** Shown under the title: the bundle a component came from. */
  subtitle?: string | null
  thumbnail?: string | null
  /** How many the customer said they would send, which is the ceiling. */
  requested_quantity: number
}

/** Reads the component a return item or an action names, if any. */
const readComponent = (
  metadata?: Record<string, unknown> | null
): { variant_id?: string; title?: string } | undefined =>
  metadata?.[BUNDLE_COMPONENT_METADATA_KEY] as
    | { variant_id?: string; title?: string }
    | undefined

/**
 * The rows the receive form should hold, one per thing on the return.
 *
 * Ordered by line and then by component so the list is stable between renders,
 * which the form relies on because its fields are addressed by index.
 */
export const getReceiveRows = (
  returnItems: ReturnItem[],
  orderLines: Map<string, OrderLine>
): ReceiveRow[] =>
  [...returnItems]
    .sort((a, b) => {
      const byLine = a.item_id.localeCompare(b.item_id)

      if (byLine !== 0) {
        return byLine
      }

      return (readComponent(a.metadata)?.variant_id ?? "").localeCompare(
        readComponent(b.metadata)?.variant_id ?? ""
      )
    })
    .map((returnItem) => {
      const component = readComponent(returnItem.metadata)
      const line = orderLines.get(returnItem.item_id)

      return {
        item_id: returnItem.item_id,
        component_variant_id: component?.variant_id ?? null,
        title: component?.variant_id
          ? component.title || component.variant_id
          : line?.title || returnItem.item_id,
        subtitle: component?.variant_id
          ? line?.title
          : line?.product_title ?? null,
        thumbnail: line?.thumbnail ?? null,
        requested_quantity: Number(returnItem.quantity ?? 0),
      }
    })

/**
 * The receive or dismiss action behind one row (AC 7, AC 8).
 *
 * A bundle line can carry one of each per component at the same time, so
 * taking the line's first action would receive or damage the wrong item.
 */
export const findReceiveAction = (
  previewItem: PreviewLine | undefined,
  actionType: "RECEIVE_RETURN_ITEM" | "RECEIVE_DAMAGED_RETURN_ITEM",
  componentVariantId?: string | null
): PreviewAction | undefined =>
  (previewItem?.actions ?? []).find((action) => {
    if (action.action !== actionType) {
      return false
    }

    return (
      (readComponent(action.details?.metadata)?.variant_id ?? null) ===
      (componentVariantId ?? null)
    )
  })

/**
 * The payload for receiving or dismissing one row (issue #133, AC 8).
 *
 * `component_variant_id` is left out entirely for an ordinary line rather than
 * sent as null, so the request is byte for byte what it was before this change
 * for every order that holds no bundle (AC 10).
 */
export const buildReceiveItemPayload = (
  row: Pick<ReceiveRow, "item_id" | "component_variant_id">,
  quantity: number
): { id: string; quantity: number; component_variant_id?: string } => ({
  id: row.item_id,
  quantity,
  ...(row.component_variant_id
    ? { component_variant_id: row.component_variant_id }
    : {}),
})

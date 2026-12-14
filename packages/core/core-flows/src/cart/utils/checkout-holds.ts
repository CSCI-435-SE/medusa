import type {
  MedusaContainer,
  ReservationItemDTO,
} from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  ConfirmInventoryItem,
  prepareConfirmInventoryInput,
  requiredVariantFieldsForInventoryConfirmation,
} from "./prepare-confirm-inventory-input"

/**
 * The longest a cart can keep its stock held, in minutes, counted from the
 * cart's first hold. Going back to the payment step never extends past it.
 */
export const CHECKOUT_HOLD_MAX_MINUTES = 60

/**
 * Releases checkout holds that have expired, so their units are available
 * again. Run it before checking or reserving stock so an expired hold never
 * blocks another shopper, even if the scheduled cleanup hasn't run yet.
 *
 * @param container - The Medusa container.
 * @param inventoryItemIds - Only release holds on these inventory items. If
 * omitted, every expired hold is released.
 */
export async function releaseExpiredCheckoutHolds(
  container: MedusaContainer,
  inventoryItemIds?: string[]
): Promise<void> {
  if (inventoryItemIds && !inventoryItemIds.length) {
    return
  }

  const inventoryService = container.resolve(Modules.INVENTORY)
  const locking = container.resolve(Modules.LOCKING)

  const expired = await inventoryService.listReservationItems(
    {
      expires_at: { $lt: new Date() },
      ...(inventoryItemIds && { inventory_item_id: inventoryItemIds }),
    },
    { select: ["id", "inventory_item_id"], take: null }
  )

  if (!expired.length) {
    return
  }

  // Same lock keys as reserving, so stock counters aren't updated concurrently
  const lockingKeys = Array.from(
    new Set(expired.map((hold) => hold.inventory_item_id))
  )

  await locking.execute(lockingKeys, async () => {
    // Already-released holds are skipped by the module, so a hold released
    // by another run since it was listed isn't subtracted twice.
    await inventoryService.softDeleteReservationItems(
      expired.map((hold) => hold.id)
    )
  })
}

/**
 * The cart fields needed to work out which of its items to hold.
 */
export const cartFieldsForCheckoutHold = [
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
]

/**
 * Lists the inventory to hold for a cart's items, chosen the same way as when
 * the cart is completed. Each item's `id` is its line item's ID.
 *
 * @param cart - The cart, queried with {@link cartFieldsForCheckoutHold}.
 */
export function prepareCartHoldItems(cart: any): ConfirmInventoryItem[] {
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
  }).items
}

/**
 * Lists a cart's live checkout holds, including holds on line items that
 * have since been removed from the cart.
 */
export async function listCartCheckoutHolds(
  container: MedusaContainer,
  cartId: string
): Promise<ReservationItemDTO[]> {
  // Removed line items are soft-deleted, so their holds can still be found
  const lineItems = await container
    .resolve(Modules.CART)
    .listLineItems(
      { cart_id: cartId },
      { select: ["id"], withDeleted: true, take: null }
    )

  if (!lineItems.length) {
    return []
  }

  return await container
    .resolve(Modules.INVENTORY)
    .listReservationItems(
      { line_item_id: lineItems.map((item) => item.id) },
      { take: null }
    )
}

/**
 * Whether a checkout hold still reserves its stock.
 */
export function isActiveHold(hold: ReservationItemDTO, now = Date.now()) {
  return !!hold.expires_at && new Date(hold.expires_at).getTime() > now
}

/**
 * A live checkout hold as shown to admins: which cart holds how many units
 * of an inventory item, where, and until when.
 */
export interface CheckoutHoldDetails {
  /**
   * The ID of the hold, which is the ID of its reservation item.
   */
  id: string
  /**
   * The ID of the held inventory item.
   */
  inventory_item_id: string
  /**
   * The ID of the cart that holds the stock.
   */
  cart_id: string | null
  /**
   * The ID of the cart's line item the hold was made for.
   */
  line_item_id: string | null
  /**
   * The ID of the stock location the units are held at.
   */
  location_id: string
  /**
   * The number of units held.
   */
  quantity: number
  /**
   * When the hold stops holding stock.
   */
  expires_at: Date | string
}

/**
 * Lists the active checkout holds on an inventory item, soonest to expire
 * first. Holds that have expired are left out even if the scheduled cleanup
 * hasn't released them yet, and holds that were released or turned into order
 * reservations are gone (soft-deleted or no longer have an expiry), so they
 * are never listed.
 *
 * @param container - The Medusa container.
 * @param inventoryItemId - The ID of the inventory item.
 */
export async function listInventoryItemCheckoutHolds(
  container: MedusaContainer,
  inventoryItemId: string
): Promise<CheckoutHoldDetails[]> {
  const inventoryService = container.resolve(Modules.INVENTORY)

  // `$gt` an expiry date means only holds (permanent reservations have a null
  // expiry) that are still in the future. Soft-deleted rows are excluded by
  // default.
  const holds = await inventoryService.listReservationItems(
    {
      inventory_item_id: inventoryItemId,
      expires_at: { $gt: new Date() },
    },
    { order: { expires_at: "ASC" }, take: null }
  )

  if (!holds.length) {
    return []
  }

  // A hold only knows its line item, so find each line item's cart. Removed
  // line items are soft-deleted but their holds can still live on.
  const lineItemIds = Array.from(
    new Set(holds.map((hold) => hold.line_item_id).filter(Boolean) as string[])
  )
  const lineItems = lineItemIds.length
    ? await container
        .resolve(Modules.CART)
        .listLineItems(
          { id: lineItemIds },
          { select: ["id", "cart_id"], withDeleted: true, take: null }
        )
    : []
  const cartIdByLineItem = new Map(
    lineItems.map((lineItem) => [lineItem.id, lineItem.cart_id])
  )

  return holds.map((hold) => ({
    id: hold.id,
    inventory_item_id: hold.inventory_item_id,
    cart_id: hold.line_item_id
      ? cartIdByLineItem.get(hold.line_item_id) ?? null
      : null,
    line_item_id: hold.line_item_id ?? null,
    location_id: hold.location_id,
    quantity: Number(hold.quantity),
    expires_at: hold.expires_at as Date | string,
  }))
}

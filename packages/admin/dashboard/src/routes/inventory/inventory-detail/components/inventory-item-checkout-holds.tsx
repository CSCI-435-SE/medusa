import { HttpTypes } from "@medusajs/types"
import {
  Button,
  Container,
  Heading,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import {
  useInventoryItemCheckoutHolds,
  useReleaseCheckoutHold,
} from "../../../../hooks/api/inventory"
import { useStockLocations } from "../../../../hooks/api/stock-locations"
import { useDate } from "../../../../hooks/use-date"

type InventoryItemCheckoutHoldsSectionProps = {
  inventoryItem: HttpTypes.AdminInventoryItemResponse["inventory_item"]
}

/**
 * Lists the active checkout holds on an inventory item (cart, quantity,
 * stock location, expiry) with a release action on each. Releasing asks for
 * confirmation first, and the list and stock numbers refresh afterwards.
 */
export const InventoryItemCheckoutHoldsSection = ({
  inventoryItem,
}: InventoryItemCheckoutHoldsSectionProps) => {
  const { t } = useTranslation()
  const prompt = usePrompt()
  const { getFullDate } = useDate()

  const { checkout_holds, isPending, isError } = useInventoryItemCheckoutHolds(
    inventoryItem.id
  )

  // Hold rows only have a location ID, so look the names up in one request
  const locationIds = Array.from(
    new Set((checkout_holds ?? []).map((hold) => hold.location_id))
  )
  const { stock_locations } = useStockLocations(
    { id: locationIds, fields: "id,name" },
    { enabled: locationIds.length > 0 }
  )
  const locationNames = new Map(
    (stock_locations ?? []).map((location) => [location.id, location.name])
  )

  const { mutateAsync: release, isPending: isReleasing } =
    useReleaseCheckoutHold(inventoryItem.id)

  const handleRelease = async (holdId: string) => {
    // Nothing is released unless the owner confirms
    const confirmed = await prompt({
      title: t("inventory.checkoutHolds.releaseTitle"),
      description: t("inventory.checkoutHolds.releaseDescription"),
      confirmText: t("inventory.checkoutHolds.release"),
      cancelText: t("actions.cancel"),
    })

    if (!confirmed) {
      return
    }

    try {
      await release(holdId)
      toast.success(t("inventory.checkoutHolds.releaseSuccess"))
    } catch (e) {
      // The hook has already refetched the list, so a hold that expired or
      // was released elsewhere disappears from it.
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("inventory.checkoutHolds.header")}</Heading>
        <Text className="text-ui-fg-subtle" size="small">
          {t("inventory.checkoutHolds.hint")}
        </Text>
      </div>

      {isError ? (
        <Text className="text-ui-fg-subtle px-6 py-4" size="small">
          {t("inventory.checkoutHolds.loadError")}
        </Text>
      ) : !isPending && !checkout_holds?.length ? (
        <Text className="text-ui-fg-subtle px-6 py-8 text-center" size="small">
          {t("inventory.checkoutHolds.empty")}
        </Text>
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>
                {t("inventory.checkoutHolds.cart")}
              </Table.HeaderCell>
              <Table.HeaderCell>
                {t("inventory.checkoutHolds.quantity")}
              </Table.HeaderCell>
              <Table.HeaderCell>
                {t("inventory.checkoutHolds.location")}
              </Table.HeaderCell>
              <Table.HeaderCell>
                {t("inventory.checkoutHolds.expiresAt")}
              </Table.HeaderCell>
              <Table.HeaderCell />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {(checkout_holds ?? []).map((hold) => (
              <Table.Row key={hold.id}>
                <Table.Cell>{hold.cart_id ?? "-"}</Table.Cell>
                <Table.Cell>{hold.quantity}</Table.Cell>
                <Table.Cell>
                  {locationNames.get(hold.location_id) ?? hold.location_id}
                </Table.Cell>
                <Table.Cell>
                  {getFullDate({ date: hold.expires_at, includeTime: true })}
                </Table.Cell>
                <Table.Cell className="text-right">
                  {/* A real button, so it's reachable and usable by keyboard */}
                  <Button
                    size="small"
                    variant="secondary"
                    disabled={isReleasing}
                    onClick={() => handleRelease(hold.id)}
                  >
                    {t("inventory.checkoutHolds.release")}
                  </Button>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </Container>
  )
}

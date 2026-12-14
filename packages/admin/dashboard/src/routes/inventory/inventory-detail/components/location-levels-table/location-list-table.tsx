import { useMemo } from "react"
import { DataTable } from "../../../../../components/data-table"
import {
  useInventoryItemCheckoutHolds,
  useInventoryItemLevels,
} from "../../../../../hooks/api/inventory"
import { useLocationListTableColumns } from "./use-location-list-table-columns"
import { useLocationLevelTableQuery } from "./use-location-list-table-query"

const PAGE_SIZE = 20
const PREFIX = "invlvl"

export const ItemLocationListTable = ({
  inventory_item_id,
}: {
  inventory_item_id: string
}) => {
  const searchParams = useLocationLevelTableQuery({
    pageSize: PAGE_SIZE,
    prefix: PREFIX,
  })

  const {
    inventory_levels,
    count,
    isPending: isLoading,
    isError,
    error,
  } = useInventoryItemLevels(inventory_item_id, {
    ...searchParams,
    fields: "+stock_locations.id,+stock_locations.name",
  })

  // Sum the active holds per location for the Held column
  const { checkout_holds } = useInventoryItemCheckoutHolds(inventory_item_id)
  const heldByLocation = useMemo(() => {
    const held: Record<string, number> = {}
    for (const hold of checkout_holds ?? []) {
      held[hold.location_id] = (held[hold.location_id] ?? 0) + hold.quantity
    }
    return held
  }, [checkout_holds])

  const columns = useLocationListTableColumns(heldByLocation)

  if (isError) {
    throw error
  }

  return (
    <DataTable
      data={inventory_levels ?? []}
      columns={columns}
      rowCount={count}
      pageSize={PAGE_SIZE}
      getRowId={(row) => row.id}
      isLoading={isLoading}
      prefix={PREFIX}
      layout="fill"
      enableSearch={false}
    />
  )
}

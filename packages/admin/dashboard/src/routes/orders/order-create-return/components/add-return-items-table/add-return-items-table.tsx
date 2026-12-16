import { OnChangeFn, RowSelectionState } from "@tanstack/react-table"
import { useMemo, useState } from "react"

import {
  AdminOrderLineItem,
  AdminReturn,
  DateComparisonOperator,
  NumericalComparisonOperator,
} from "@medusajs/types"

import { useTranslation } from "react-i18next"
import { _DataTable } from "../../../../../components/table/data-table"
import { useDataTable } from "../../../../../hooks/use-data-table"
import { getStylizedAmount } from "../../../../../lib/money-amount-helpers"
import { getReturnableQuantity } from "../../../../../lib/rma"
import { getBundleComponentRows } from "./component-rows"
import { useReturnItemTableColumns } from "./use-return-item-table-columns"
import { useReturnItemTableFilters } from "./use-return-item-table-filters"
import { useReturnItemTableQuery } from "./use-return-item-table-query"

const PAGE_SIZE = 50
const PREFIX = "rit"

type AddReturnItemsTableProps = {
  onSelectionChange: (ids: string[]) => void
  selectedItems: string[]
  items: AdminOrderLineItem[]
  currencyCode: string
  /** The order's returns, used to work out what is left of each component. */
  returns?: AdminReturn[]
}

export const AddReturnItemsTable = ({
  onSelectionChange,
  selectedItems,
  items,
  currencyCode,
  returns,
}: AddReturnItemsTableProps) => {
  const { t } = useTranslation()

  const [rowSelection, setRowSelection] = useState<RowSelectionState>(
    selectedItems.reduce((acc, id) => {
      acc[id] = true
      return acc
    }, {} as RowSelectionState)
  )

  const alreadyAdded = useMemo(() => new Set(selectedItems), [selectedItems])

  const updater: OnChangeFn<RowSelectionState> = (fn) => {
    const newState: RowSelectionState =
      typeof fn === "function" ? fn(rowSelection) : fn

    setRowSelection(newState)
    onSelectionChange(
      Object.keys(newState).filter((id) => !alreadyAdded.has(id))
    )
  }

  const { searchParams, raw } = useReturnItemTableQuery({
    pageSize: PAGE_SIZE,
    prefix: PREFIX,
  })

  const queriedItems = useMemo(() => {
    const {
      order,
      offset,
      limit,
      q,
      created_at,
      updated_at,
      refundable_amount,
      returnable_quantity,
    } = searchParams

    let results: AdminOrderLineItem[] = items

    if (q) {
      results = results.filter((i) => {
        return (
          i.product_title?.toLowerCase().includes(q.toLowerCase()) ||
          i.variant_title?.toLowerCase().includes(q.toLowerCase()) ||
          i.variant_sku?.toLowerCase().includes(q.toLowerCase())
        )
      })
    }

    if (order) {
      const direction = order[0] === "-" ? "desc" : "asc"
      const field = order.replace("-", "")

      results = sortItems(results, field, direction)
    }

    if (created_at) {
      results = filterByDate(results, created_at, "created_at")
    }

    if (updated_at) {
      results = filterByDate(results, updated_at, "updated_at")
    }

    if (returnable_quantity) {
      results = filterByNumber(
        results,
        returnable_quantity,
        "returnable_quantity",
        currencyCode
      )
    }

    if (refundable_amount) {
      results = filterByNumber(
        results,
        refundable_amount,
        "refundable_amount",
        currencyCode
      )
    }

    return results.slice(offset, offset + limit)
  }, [items, currencyCode, searchParams])

  /**
   * A bundle line expands into one row per component (issue #133, AC 1). The
   * rows are built here rather than in `getSubRows` so the table is handed the
   * same array on every render instead of a new one each time.
   */
  const rows = useMemo(() => {
    return queriedItems.map((item) => {
      const components = getBundleComponentRows(item, returns ?? [])

      return components.length ? { ...item, subRows: components } : item
    })
  }, [queriedItems, returns])

  const columns = useReturnItemTableColumns(currencyCode)
  const filters = useReturnItemTableFilters()

  const { table } = useDataTable({
    data: rows as AdminOrderLineItem[],
    columns: columns,
    count: queriedItems.length,
    enablePagination: true,
    enableExpandableRows: true,
    /**
     * Returning a whole bundle and returning its items are separate choices
     * (issue #133, AC 2), so picking the kit must not also tick the bag and
     * the lens. TanStack would otherwise select every sub-row with its parent
     * and the request would hold both.
     */
    enableSubRowSelection: false,
    // A component row's id already holds its line and its variant, which is
    // what lets two components of one bundle be picked at once (AC 13).
    getRowId: (row) => row.id,
    getSubRows: (row) =>
      (row as { subRows?: AdminOrderLineItem[] }).subRows ?? [],
    pageSize: PAGE_SIZE,
    enableRowSelection: (row) => {
      return (
        getReturnableQuantity(row.original) > 0 &&
        !alreadyAdded.has(row.original.id)
      )
    },
    rowSelection: {
      state: rowSelection,
      updater,
    },
  })

  return (
    <div className="flex size-full flex-col overflow-hidden">
      <_DataTable
        table={table}
        columns={columns}
        pageSize={PAGE_SIZE}
        count={queriedItems.length}
        filters={filters}
        pagination
        layout="fill"
        search
        orderBy={[
          { key: "product_title", label: t("fields.product") },
          { key: "variant_title", label: t("fields.variant") },
          { key: "sku", label: t("fields.sku") },
          {
            key: "returnable_quantity",
            label: t("orders.fields.returnableQuantity"),
          },
          {
            key: "refundable_amount",
            label: t("orders.fields.refundableAmount"),
          },
        ]}
        prefix={PREFIX}
        queryObject={raw}
      />
    </div>
  )
}

const sortItems = (
  items: AdminOrderLineItem[],
  field: string,
  direction: "asc" | "desc"
) => {
  return items.sort((a, b) => {
    let aValue: any
    let bValue: any

    if (field === "product_title") {
      aValue = a.product_title
      bValue = b.product_title
    } else if (field === "variant_title") {
      aValue = a.variant_title
      bValue = b.variant_title
    } else if (field === "sku") {
      aValue = a.variant_sku
      bValue = b.variant_sku
      // Couldn't find any reference to these fields in
      // the codebase, but to not introduce breaking changes,
      // will cast it as any.
    } else if (field === "returnable_quantity") {
      aValue = a.quantity - ((a as any).returned_quantity || 0)
      bValue = b.quantity - ((b as any).returned_quantity || 0)
    } else if (field === "refundable_amount") {
      aValue = (a as any).refundable || 0
      bValue = (b as any).refundable || 0
    }

    if (aValue < bValue) {
      return direction === "asc" ? -1 : 1
    }
    if (aValue > bValue) {
      return direction === "asc" ? 1 : -1
    }
    return 0
  })
}

const filterByDate = (
  items: AdminOrderLineItem[],
  date: DateComparisonOperator,
  field: "created_at" | "updated_at"
) => {
  const { gt, gte, lt, lte } = date

  return items.filter((i) => {
    const itemDate = new Date(i[field])
    let isValid = true

    if (gt) {
      isValid = isValid && itemDate > new Date(gt)
    }

    if (gte) {
      isValid = isValid && itemDate >= new Date(gte)
    }

    if (lt) {
      isValid = isValid && itemDate < new Date(lt)
    }

    if (lte) {
      isValid = isValid && itemDate <= new Date(lte)
    }

    return isValid
  })
}

const defaultOperators = {
  eq: undefined,
  gt: undefined,
  gte: undefined,
  lt: undefined,
  lte: undefined,
}

const filterByNumber = (
  items: AdminOrderLineItem[],
  value: NumericalComparisonOperator | number,
  field: "returnable_quantity" | "refundable_amount",
  currency_code: string
) => {
  const { eq, gt, lt, gte, lte } =
    typeof value === "object"
      ? { ...defaultOperators, ...value }
      : { ...defaultOperators, eq: value }

  return items.filter((i) => {
    // Similar to sorting, these fields don't exist in the codebase, but to not
    // introduce breaking changes, will cast it as any.
    const returnableQuantity = i.quantity - ((i as any).returned_quantity || 0)
    const refundableAmount = getStylizedAmount(
      (i as any).refundable || 0,
      currency_code
    )

    const itemValue =
      field === "returnable_quantity" ? returnableQuantity : refundableAmount

    if (eq) {
      return itemValue === eq
    }

    let isValid = true

    if (gt) {
      isValid = isValid && Number(itemValue) > gt
    }

    if (gte) {
      isValid = isValid && Number(itemValue) >= gte
    }

    if (lt) {
      isValid = isValid && Number(itemValue) < lt
    }

    if (lte) {
      isValid = isValid && Number(itemValue) <= lte
    }

    return isValid
  })
}

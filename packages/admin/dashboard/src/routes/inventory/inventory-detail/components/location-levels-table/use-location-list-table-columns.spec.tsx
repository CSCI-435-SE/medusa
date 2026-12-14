// @vitest-environment jsdom
import { cleanup, render, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

// The API hooks pull in the SDK client, which reads these globals at load.
vi.hoisted(() => {
  const g = global as any
  g.__BACKEND_URL__ = "http://localhost:9000"
  g.__AUTH_TYPE__ = "session"
  g.__JWT_TOKEN_STORAGE_KEY__ = ""
})

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }))

vi.mock("@medusajs/ui", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePrompt: () => vi.fn(),
}))

import { useLocationListTableColumns } from "./use-location-list-table-columns"

afterEach(() => {
  cleanup()
})

const level = (location_id: string, overrides = {}) =>
  ({
    id: `ilev_${location_id}`,
    location_id,
    inventory_item_id: "iitem_1",
    stocked_quantity: 10,
    reserved_quantity: 3,
    available_quantity: 7,
    ...overrides,
  } as any)

const columnsFor = (held: Record<string, number>) =>
  renderHook(() => useLocationListTableColumns(held)).result.current as any[]

const headerOf = (column: any) =>
  typeof column.header === "function" ? column.header({}) : column.header

const cellText = (column: any, row: any, value?: unknown) => {
  const { container } = render(
    column.cell({ row: { original: row }, getValue: () => value })
  )
  return container.textContent
}

describe("AC 11: held units in the item's stock numbers", () => {
  it("adds a Held column between Reserved and In stock", () => {
    const columns = columnsFor({})
    const headers = columns.map(headerOf)

    expect(headers.slice(1, 5)).toEqual([
      "inventory.reserved",
      "inventory.held",
      "fields.inStock",
      "inventory.available",
    ])
  })

  it("shows the units held at each location", () => {
    const columns = columnsFor({ sloc_1: 2, sloc_2: 5 })
    const held = columns.find((column) => column.id === "held")

    expect(cellText(held, level("sloc_1"))).toEqual("2")
    expect(cellText(held, level("sloc_2"))).toEqual("5")
  })

  it("shows 0 for a location without holds", () => {
    const columns = columnsFor({ sloc_1: 2 })
    const held = columns.find((column) => column.id === "held")

    expect(cellText(held, level("sloc_other"))).toEqual("0")
  })

  it("keeps showing held units as unavailable, like reserved units", () => {
    // Held units are part of the reserved quantity, so the API's available
    // quantity (stocked minus reserved) already excludes them; the columns
    // show those numbers as they are.
    const columns = columnsFor({ sloc_1: 2 })
    const reserved = columns.find((c) => c.accessorKey === "reserved_quantity")
    const available = columns.find(
      (c) => c.accessorKey === "available_quantity"
    )

    expect(cellText(reserved, level("sloc_1"), 3)).toEqual("3")
    expect(cellText(available, level("sloc_1"), 7)).toEqual("7")
  })
})

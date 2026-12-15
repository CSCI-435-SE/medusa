// @vitest-environment jsdom
import { cleanup, render, renderHook, screen } from "@testing-library/react"
import { ReactNode } from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"

import en from "../../../i18n/translations/en.json"
import { useProductTableQuery } from "../query/use-product-table-query"
import { useProductTableColumns } from "./use-product-table-columns"

// Look keys up in the real English translations so the assertions check the
// text a user actually sees.
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const value = key.split(".").reduce<any>((node, part) => node?.[part], en)
      return typeof value === "string" ? value : key
    },
  }),
}))

// @medusajs/icons nests its own React 19 while the dashboard renders with
// React 18, so a real icon throws "Objects are not valid as a React child"
// (issue #98). Every icon the package exports is replaced with an empty one.
vi.mock("@medusajs/icons", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return Object.fromEntries(
    Object.keys(actual).map((name) => [name, () => null])
  )
})

afterEach(() => {
  cleanup()
})

const product = (metadata?: Record<string, unknown> | null) => ({
  id: "prod_1",
  title: "Camera kit",
  thumbnail: null,
  ...(metadata !== undefined && { metadata }),
})

// The title column is what all 13 tables built on this hook render.
const renderTitleCell = (row: Record<string, unknown>) => {
  const { result } = renderHook(() => useProductTableColumns())
  const column = result.current.find((c) => c.id === "product") as any
  return render(<>{column.cell({ row: { original: row } })}</>)
}

describe("useProductTableColumns title column (issue #145)", () => {
  it("AC2: shows a Bundle badge next to the title of a bundle product", () => {
    renderTitleCell(
      product({
        bundle: { components: [{ variant_id: "variant_1", quantity: 2 }] },
      })
    )

    expect(screen.getByText("Camera kit")).toBeTruthy()
    expect(screen.getByText("Bundle")).toBeTruthy()
  })

  it.each([
    ["no metadata", undefined],
    ["metadata set to null", null],
    ["bundle set to null", { bundle: null }],
    ['bundle set to the string "true"', { bundle: "true" }],
    ["a bundle object with no components array", { bundle: {} }],
  ])("AC3: shows no badge and doesn't error for %s", (_, metadata) => {
    renderTitleCell(product(metadata as Record<string, unknown> | null))

    expect(screen.getByText("Camera kit")).toBeTruthy()
    expect(screen.queryByText("Bundle")).toBeNull()
  })
})

describe("useProductTableQuery (issue #145)", () => {
  it("AC4: the shared field list used by 12 tables requests metadata", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter>{children}</MemoryRouter>
    )
    const { result } = renderHook(() => useProductTableQuery({}), { wrapper })

    expect(result.current.searchParams.fields?.split(",")).toContain("metadata")
  })
})

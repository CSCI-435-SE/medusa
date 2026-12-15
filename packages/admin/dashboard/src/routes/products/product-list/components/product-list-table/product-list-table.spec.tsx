// @vitest-environment jsdom
import { HttpTypes } from "@medusajs/types"
import { TooltipProvider } from "@medusajs/ui"
import { cleanup, render, renderHook, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ReactNode } from "react"
import {
  MemoryRouter,
  RouterProvider,
  createMemoryRouter,
} from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"

import en from "../../../../../i18n/translations/en.json"

// The list table pulls in the SDK client through the product hooks, which
// reads these bare globals at module load time (see edit-product-form.spec.tsx).
vi.hoisted(() => {
  const g = global as any
  g.__BACKEND_URL__ = "http://localhost:9000"
  g.__AUTH_TYPE__ = "session"
  g.__JWT_TOKEN_STORAGE_KEY__ = ""
})

import { useProducts } from "../../../../../hooks/api/products"
import { useProductTableQuery } from "../../../../../hooks/table/query/use-product-table-query"
import { ProductActions, ProductListTable } from "./product-list-table"

// Only the delete mutation is used by the row actions, and it is not exercised.
vi.mock("../../../../../hooks/api/products", () => ({
  useDeleteProduct: () => ({ mutateAsync: vi.fn() }),
  useProducts: vi.fn(),
}))

// The filters load product types, tags and sales channels; none are under test.
vi.mock("../../../../../hooks/table/filters/use-product-table-filters", () => ({
  useProductTableFilters: () => [],
}))

// Renders each row's product cell, which is all the bundle badge tests need,
// instead of the full data table with its toolbar, search and pagination.
vi.mock("../../../../../components/table/data-table", () => ({
  _DataTable: ({ table }: any) => (
    <div>
      {table.getRowModel().rows.map((row: any) => {
        const cell = row
          .getVisibleCells()
          .find((c: any) => c.column.id === "product")
        return (
          <div key={row.id}>
            {cell.column.columnDef.cell(cell.getContext())}
          </div>
        )
      })}
    </div>
  ),
}))

vi.mock("../../../../../providers/feature-flag-provider", () => ({
  useFeatureFlag: () => false,
}))

// Icons rendered under Radix Slot/asChild triggers break in jsdom (see
// edit-product-form.spec.tsx), so the icons this render uses are stubbed with
// empty elements. (Do not use a catch-all Proxy here: answering `then` with a
// function makes the module look like a promise and the import never resolves.)
vi.mock("@medusajs/icons", () => {
  const Icon = () => <span />
  return {
    GlobeEurope: Icon,
    PencilSquare: Icon,
    SquareTwoStack: Icon,
    Trash: Icon,
    EllipsisHorizontal: Icon,
    InformationCircleSolid: Icon,
    TrianglesMini: Icon,
    Check: Icon,
    XMark: Icon,
    ExclamationCircleSolid: Icon,
    Photo: Icon,
  }
})

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const labels: Record<string, string> = {
        "actions.edit": "Edit",
        "actions.duplicate": "Duplicate",
        "actions.delete": "Delete",
      }
      if (labels[key]) {
        return labels[key]
      }
      // Anything else comes from the real English translations.
      const value = key.split(".").reduce<any>((node, part) => node?.[part], en)
      return typeof value === "string" ? value : key
    },
  }),
}))

afterEach(() => {
  cleanup()
})

const product = {
  id: "prod_1",
  title: "Classic Tee",
  handle: "classic-tee",
} as unknown as HttpTypes.AdminProduct

const renderRowActions = () => {
  const router = createMemoryRouter(
    [
      {
        path: "/products",
        element: (
          <TooltipProvider delayDuration={0}>
            <ProductActions product={product} />
          </TooltipProvider>
        ),
      },
    ],
    { initialEntries: ["/products"] }
  )

  render(<RouterProvider router={router} />)
}

describe("Product list row actions menu", () => {
  it("has a Duplicate action that links to the duplicate route", async () => {
    const user = userEvent.setup()
    renderRowActions()

    // The row actions menu trigger is the only button rendered.
    await user.click(screen.getByRole("button"))

    const duplicate = (await screen.findByText("Duplicate")).closest("a")

    expect(duplicate?.getAttribute("href")).toEqual(
      "/products/prod_1/duplicate"
    )
  })
})

// The feature flag is mocked off above, so this is the main list without
// view_configurations.
describe("main product list with the flag off (issue #145)", () => {
  const bundle = {
    id: "prod_bundle",
    title: "Camera kit",
    thumbnail: null,
    metadata: {
      bundle: { components: [{ variant_id: "variant_1", quantity: 2 }] },
    },
  }

  const renderList = () => {
    vi.mocked(useProducts).mockReturnValue({
      products: [bundle],
      count: 1,
      isLoading: false,
      isError: false,
      error: null,
    } as any)

    const router = createMemoryRouter(
      [{ path: "/products", element: <ProductListTable /> }],
      { initialEntries: ["/products"] }
    )
    render(<RouterProvider router={router} />)
  }

  it("AC5: shows the Bundle badge through the shared product column", () => {
    renderList()

    expect(screen.getByText("Camera kit")).toBeTruthy()
    expect(screen.getByText("Bundle")).toBeTruthy()
  })

  it("AC5: requests the shared field list without adding its own metadata", () => {
    renderList()

    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter>{children}</MemoryRouter>
    )
    const { result } = renderHook(
      () => useProductTableQuery({ pageSize: 20 }),
      { wrapper }
    )
    const [query] = vi.mocked(useProducts).mock.calls.at(-1)!

    expect(query?.fields).toEqual(result.current.searchParams.fields)
  })
})

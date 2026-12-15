// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useProducts } from "../../../../../hooks/api"
import { ProductOptionProductSection } from "./product-option-product-section"

vi.mock("../../../../../hooks/api", () => ({
  useProducts: vi.fn(() => ({ products: [], count: 0, isLoading: false })),
}))

// Only the request is under test, so the table itself isn't rendered.
vi.mock("../../../../../components/data-table", () => ({
  DataTable: () => null,
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

afterEach(() => {
  cleanup()
})

describe("product option detail products table (issue #145)", () => {
  // This table sets its own field list instead of the shared one, so it has
  // to ask for metadata itself.
  it("AC4: requests metadata in its own field list", () => {
    render(
      <MemoryRouter>
        <ProductOptionProductSection productOptionId="opt_1" />
      </MemoryRouter>
    )

    const [query] = vi.mocked(useProducts).mock.calls[0]

    expect(query?.fields?.split(",")).toContain("metadata")
  })
})

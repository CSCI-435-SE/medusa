// @vitest-environment jsdom
import { renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { useProducts } from "../../../../../hooks/api/products"
import { createProductTableAdapter } from "./product-table-adapter"

vi.mock("../../../../../hooks/api/products", () => ({
  useProducts: vi.fn(() => ({ products: [], count: 0 })),
}))

// The columns' fields as the configurable table builds them from the settings
// module's column definitions: the Product column asks for these only.
const COLUMN_FIELDS = "title,thumbnail,handle,status"

const requestFor = (fields: string) => {
  vi.mocked(useProducts).mockClear()
  renderHook(() => createProductTableAdapter().useData(fields, { limit: 20 }))
  return vi.mocked(useProducts).mock.calls[0]
}

describe("configurable product table adapter (issue #145)", () => {
  it("AC4: requests metadata in addition to the columns' fields", () => {
    const [query] = requestFor(COLUMN_FIELDS)

    expect(query?.fields?.split(",")).toEqual([
      ...COLUMN_FIELDS.split(","),
      "metadata",
    ])
  })

  it("leaves an empty field list alone, so the backend's defaults apply", () => {
    const [query] = requestFor("")

    expect(query?.fields).toEqual("")
  })

  // The adapter keeps the previous page on screen while the next one loads,
  // but only when the request's fields haven't changed. Comparing against the
  // fields actually sent keeps that working now that metadata is added.
  it("still keeps the previous page when the fields haven't changed", () => {
    const [query, options] = requestFor(COLUMN_FIELDS)
    const previous = { products: [{ id: "prod_1" }] }

    const kept = (options as any).placeholderData(previous, [
      "products",
      { query },
    ])

    expect(kept).toBe(previous)
  })
})

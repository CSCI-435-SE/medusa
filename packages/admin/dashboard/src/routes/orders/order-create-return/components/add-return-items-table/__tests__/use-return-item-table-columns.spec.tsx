// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { useReturnItemTableColumns } from "../use-return-item-table-columns"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

/**
 * Stubbed for the same reason as the other render tests here: the real
 * `@medusajs/icons` nests react@19 while react-dom@18 stays hoisted, so its
 * elements throw "Objects are not valid as a React child" (#98).
 */
vi.mock("@medusajs/icons", () => {
  const Stub = () => <div />

  return new Proxy({} as Record<string, unknown>, {
    get: (_target, prop) =>
      prop === "then" || prop === "__esModule" ? undefined : Stub,
    has: () => true,
  })
})

afterEach(() => {
  cleanup()
})

/** The product column's cell, rendered against a stand-in table row. */
const renderProductCell = (row: Record<string, unknown>) => {
  const { result } = renderHook(() => useReturnItemTableColumns("usd"))
  const column: any = result.current.find((c: any) => c.id === "product")

  return render(<>{column.cell({ row })}</>)
}

const bundleRow = (isExpanded: boolean, toggle = () => {}) => ({
  original: { thumbnail: null, product_title: "Camera kit" },
  getCanExpand: () => true,
  getIsExpanded: () => isExpanded,
  toggleExpanded: toggle,
})

const plainRow = () => ({
  original: { thumbnail: null, product_title: "Shirt" },
  getCanExpand: () => false,
  getIsExpanded: () => false,
  toggleExpanded: () => {},
})

describe("the product cell of the add return items table", () => {
  it("gives a bundle line a control to open it (AC 1)", () => {
    renderProductCell(bundleRow(false))

    const toggle = screen.getByRole("button", { name: "actions.expand" })

    expect(toggle).toBeDefined()
    expect(toggle.getAttribute("aria-expanded")).toEqual("false")
  })

  it("opens the line when the control is used", async () => {
    const toggleExpanded = vi.fn()
    renderProductCell(bundleRow(false, toggleExpanded))

    await userEvent.click(
      screen.getByRole("button", { name: "actions.expand" })
    )

    expect(toggleExpanded).toHaveBeenCalledOnce()
  })

  it("shows the line as open once it is", () => {
    renderProductCell(bundleRow(true))

    expect(
      screen
        .getByRole("button", { name: "actions.expand" })
        .getAttribute("aria-expanded")
    ).toEqual("true")
  })

  it("gives a line with nothing inside it no control (AC 10)", () => {
    renderProductCell(plainRow())

    expect(screen.queryByRole("button")).toBeNull()
  })
})

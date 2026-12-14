// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// The API hooks pull in the SDK client, which reads these globals at load.
vi.hoisted(() => {
  const g = global as any
  g.__BACKEND_URL__ = "http://localhost:9000"
  g.__AUTH_TYPE__ = "session"
  g.__JWT_TOKEN_STORAGE_KEY__ = ""
})

const mocks = vi.hoisted(() => ({
  useInventoryItemCheckoutHolds: vi.fn(),
  release: vi.fn(),
  prompt: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock("../../../../hooks/api/inventory", () => ({
  useInventoryItemCheckoutHolds: mocks.useInventoryItemCheckoutHolds,
  useReleaseCheckoutHold: () => ({
    mutateAsync: mocks.release,
    isPending: false,
  }),
}))

vi.mock("../../../../hooks/api/stock-locations", () => ({
  useStockLocations: () => ({
    stock_locations: [
      { id: "sloc_1", name: "Warehouse" },
      { id: "sloc_2", name: "Store front" },
    ],
  }),
}))

vi.mock("../../../../hooks/use-date", () => ({
  useDate: () => ({
    getFullDate: ({ date }: { date: string }) => `on ${date}`,
  }),
}))

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("@medusajs/ui", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  toast: mocks.toast,
  usePrompt: () => mocks.prompt,
}))

import { InventoryItemCheckoutHoldsSection } from "./inventory-item-checkout-holds"

const item = { id: "iitem_1" } as any

const holds = [
  {
    id: "resitem_1",
    inventory_item_id: "iitem_1",
    cart_id: "cart_aaa",
    line_item_id: "item_1",
    location_id: "sloc_1",
    quantity: 2,
    expires_at: "2026-12-14T10:09:00.000Z",
  },
  {
    id: "resitem_2",
    inventory_item_id: "iitem_1",
    cart_id: "cart_bbb",
    line_item_id: "item_2",
    location_id: "sloc_2",
    quantity: 5,
    expires_at: "2026-12-14T10:30:00.000Z",
  },
]

const withHolds = (checkout_holds: unknown[], extra = {}) =>
  mocks.useInventoryItemCheckoutHolds.mockReturnValue({
    checkout_holds,
    count: checkout_holds.length,
    isPending: false,
    isError: false,
    ...extra,
  })

beforeEach(() => {
  Object.values(mocks).forEach((mock: any) => {
    if (typeof mock.mockReset === "function") {
      mock.mockReset()
    }
  })
  mocks.toast.success.mockReset()
  mocks.toast.error.mockReset()
})

afterEach(() => {
  cleanup()
})

describe("AC 9: the item's active holds", () => {
  it("lists each hold's cart, quantity, stock location and expiry", () => {
    withHolds(holds)
    render(<InventoryItemCheckoutHoldsSection inventoryItem={item} />)

    const rows = screen.getAllByRole("row").slice(1) // without the header row
    expect(rows).toHaveLength(2)

    const first = within(rows[0])
    expect(first.getByText("cart_aaa")).toBeTruthy()
    expect(first.getByText("2")).toBeTruthy()
    expect(first.getByText("Warehouse")).toBeTruthy()
    expect(first.getByText("on 2026-12-14T10:09:00.000Z")).toBeTruthy()

    const second = within(rows[1])
    expect(second.getByText("cart_bbb")).toBeTruthy()
    expect(second.getByText("5")).toBeTruthy()
    expect(second.getByText("Store front")).toBeTruthy()
  })

  it("shows the column headings", () => {
    withHolds(holds)
    render(<InventoryItemCheckoutHoldsSection inventoryItem={item} />)

    for (const key of ["cart", "quantity", "location", "expiresAt"]) {
      expect(screen.getByText(`inventory.checkoutHolds.${key}`)).toBeTruthy()
    }
  })

  it("shows an empty state when there are no holds", () => {
    withHolds([])
    render(<InventoryItemCheckoutHoldsSection inventoryItem={item} />)

    expect(screen.getByText("inventory.checkoutHolds.empty")).toBeTruthy()
    expect(screen.queryByRole("table")).toBeNull()
  })

  it("asks for the holds of this inventory item", () => {
    withHolds([])
    render(<InventoryItemCheckoutHoldsSection inventoryItem={item} />)

    expect(mocks.useInventoryItemCheckoutHolds).toHaveBeenCalledWith("iitem_1")
  })
})

describe("AC 10: releasing a hold", () => {
  const clickRelease = async (user, row = 0) => {
    const rows = screen.getAllByRole("row").slice(1)
    await user.click(
      within(rows[row]).getByRole("button", {
        name: "inventory.checkoutHolds.release",
      })
    )
  }

  it("asks for confirmation, then releases that hold and shows a success toast", async () => {
    const user = userEvent.setup()
    withHolds(holds)
    mocks.prompt.mockResolvedValue(true)
    mocks.release.mockResolvedValue({})
    render(<InventoryItemCheckoutHoldsSection inventoryItem={item} />)

    await clickRelease(user, 1)

    await waitFor(() => expect(mocks.release).toHaveBeenCalledWith("resitem_2"))
    expect(mocks.prompt).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "inventory.checkoutHolds.releaseTitle",
        description: "inventory.checkoutHolds.releaseDescription",
      })
    )
    expect(mocks.toast.success).toHaveBeenCalledWith(
      "inventory.checkoutHolds.releaseSuccess"
    )
  })

  it("releases nothing when the confirmation is cancelled", async () => {
    const user = userEvent.setup()
    withHolds(holds)
    mocks.prompt.mockResolvedValue(false)
    render(<InventoryItemCheckoutHoldsSection inventoryItem={item} />)

    await clickRelease(user)

    await waitFor(() => expect(mocks.prompt).toHaveBeenCalled())
    expect(mocks.release).not.toHaveBeenCalled()
    expect(mocks.toast.success).not.toHaveBeenCalled()
    expect(mocks.toast.error).not.toHaveBeenCalled()
  })

  it("shows an error toast when releasing fails", async () => {
    const user = userEvent.setup()
    withHolds(holds)
    mocks.prompt.mockResolvedValue(true)
    mocks.release.mockRejectedValue(new Error("Checkout hold was not found"))
    render(<InventoryItemCheckoutHoldsSection inventoryItem={item} />)

    await clickRelease(user)

    await waitFor(() =>
      expect(mocks.toast.error).toHaveBeenCalledWith(
        "Checkout hold was not found"
      )
    )
    expect(mocks.toast.success).not.toHaveBeenCalled()
  })
})

describe("AC 12: keyboard access", () => {
  it("releases a hold using only the keyboard", async () => {
    const user = userEvent.setup()
    withHolds([holds[0]])
    mocks.prompt.mockResolvedValue(true)
    mocks.release.mockResolvedValue({})
    render(<InventoryItemCheckoutHoldsSection inventoryItem={item} />)

    await user.tab()
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "inventory.checkoutHolds.release" })
    )
    await user.keyboard("{Enter}")

    await waitFor(() => expect(mocks.release).toHaveBeenCalledWith("resitem_1"))
  })
})

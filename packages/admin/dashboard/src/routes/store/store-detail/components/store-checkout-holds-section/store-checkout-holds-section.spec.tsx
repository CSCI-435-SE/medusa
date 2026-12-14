// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// The API hooks pull in the SDK client, which reads these globals at load.
vi.hoisted(() => {
  const g = global as any
  g.__BACKEND_URL__ = "http://localhost:9000"
  g.__AUTH_TYPE__ = "session"
  g.__JWT_TOKEN_STORAGE_KEY__ = ""
  // Radix's Switch measures itself with ResizeObserver, which jsdom lacks
  g.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})

const { mutateAsync, toast } = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock("../../../../../hooks/api/store", () => ({
  useUpdateStore: () => ({ mutateAsync, isPending: false }),
}))

// Icons (the error hint's, for one) don't render in jsdom, so they are stubbed
// the same way as in inventory-list-table.spec.tsx.
vi.mock("@medusajs/icons", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return Object.fromEntries(
    Object.keys(actual).map((name) => [name, () => <svg />])
  )
})

// Labels render as their translation keys, so tests read like the i18n file
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock("@medusajs/ui", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  toast,
}))

import { StoreCheckoutHoldsSection } from "./store-checkout-holds-section"

const store = (overrides = {}) =>
  ({
    id: "store_1",
    checkout_hold_enabled: false,
    checkout_hold_minutes: 15,
    ...overrides,
  } as any)

const minutesInput = () =>
  screen.getByLabelText("store.checkoutHolds.minutes") as HTMLInputElement
const holdSwitch = () => screen.getByRole("switch")
const saveButton = () => screen.getByRole("button", { name: "actions.save" })

beforeEach(() => {
  mutateAsync.mockReset()
  toast.success.mockReset()
  toast.error.mockReset()
})

afterEach(() => {
  cleanup()
})

describe("AC 7: the checkout holds section on the store settings page", () => {
  it("shows the section with the current values", () => {
    render(
      <StoreCheckoutHoldsSection
        store={store({
          checkout_hold_enabled: true,
          checkout_hold_minutes: 25,
        })}
      />
    )

    expect(screen.getByText("store.checkoutHolds.header")).toBeTruthy()
    expect(holdSwitch().getAttribute("aria-checked")).toEqual("true")
    expect(minutesInput().value).toEqual("25")
  })

  it("shows holds as off with the default 15 minutes", () => {
    render(<StoreCheckoutHoldsSection store={store()} />)

    expect(holdSwitch().getAttribute("aria-checked")).toEqual("false")
    expect(minutesInput().value).toEqual("15")
  })

  it("saves a turned-on switch and keeps the 15 minute default", async () => {
    const user = userEvent.setup()
    mutateAsync.mockResolvedValue({})
    render(<StoreCheckoutHoldsSection store={store()} />)

    await user.click(holdSwitch())
    await user.click(saveButton())

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        checkout_hold_enabled: true,
        checkout_hold_minutes: 15,
      })
    )
    expect(toast.success).toHaveBeenCalledWith(
      "store.checkoutHolds.saveSuccess"
    )
  })

  it("saves a new hold length as a number", async () => {
    const user = userEvent.setup()
    mutateAsync.mockResolvedValue({})
    render(<StoreCheckoutHoldsSection store={store()} />)

    await user.clear(minutesInput())
    await user.type(minutesInput(), "30")
    await user.click(saveButton())

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        checkout_hold_enabled: false,
        checkout_hold_minutes: 30,
      })
    )
  })

  it("has nothing to save until something changes", () => {
    render(<StoreCheckoutHoldsSection store={store()} />)

    expect((saveButton() as HTMLButtonElement).disabled).toBe(true)
  })
})

describe("AC 8: validation and failed saves", () => {
  it.each(["0", "61", "1.5", "-3", "abc", ""])(
    "shows a validation message and can't save %j minutes",
    async (value) => {
      const user = userEvent.setup()
      render(<StoreCheckoutHoldsSection store={store()} />)

      await user.clear(minutesInput())
      if (value) {
        await user.type(minutesInput(), value)
      }

      await waitFor(() =>
        expect(
          screen.getByText("store.checkoutHolds.minutesError")
        ).toBeTruthy()
      )
      expect((saveButton() as HTMLButtonElement).disabled).toBe(true)

      await user.click(saveButton())
      expect(mutateAsync).not.toHaveBeenCalled()
    }
  )

  it.each(["1", "60"])("accepts the limit of %s minutes", async (value) => {
    const user = userEvent.setup()
    render(<StoreCheckoutHoldsSection store={store()} />)

    await user.clear(minutesInput())
    await user.type(minutesInput(), value)

    await waitFor(() =>
      expect((saveButton() as HTMLButtonElement).disabled).toBe(false)
    )
    expect(screen.queryByText("store.checkoutHolds.minutesError")).toBeNull()
  })

  it("shows an error toast and keeps the entered values when saving fails", async () => {
    const user = userEvent.setup()
    mutateAsync.mockRejectedValue(new Error("Could not save"))
    render(<StoreCheckoutHoldsSection store={store()} />)

    await user.click(holdSwitch())
    await user.clear(minutesInput())
    await user.type(minutesInput(), "40")
    await user.click(saveButton())

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Could not save")
    )
    expect(toast.success).not.toHaveBeenCalled()
    // What the owner entered is still there, and can be saved again
    expect(holdSwitch().getAttribute("aria-checked")).toEqual("true")
    expect(minutesInput().value).toEqual("40")
    expect((saveButton() as HTMLButtonElement).disabled).toBe(false)
  })
})

describe("AC 12: keyboard access", () => {
  it("reaches the switch, the input and Save with Tab, and toggles with Space", async () => {
    const user = userEvent.setup()
    mutateAsync.mockResolvedValue({})
    render(<StoreCheckoutHoldsSection store={store()} />)

    await user.tab()
    expect(document.activeElement).toBe(holdSwitch())
    await user.keyboard(" ")
    expect(holdSwitch().getAttribute("aria-checked")).toEqual("true")

    await user.tab()
    expect(document.activeElement).toBe(minutesInput())

    await user.tab()
    expect(document.activeElement).toBe(saveButton())
    await user.keyboard("{Enter}")

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  })
})

// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { useForm } from "react-hook-form"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Form } from "../../../../../../components/common/form"
import { ReturnItem } from "../return-item"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

/**
 * Every icon is stubbed rather than listed, because the real package cannot
 * render here: `@medusajs/icons` nests react@19 while react-dom@18 stays
 * hoisted, so its elements hit "Objects are not valid as a React child". That
 * is the upstream version conflict tracked in #98, not anything this test does.
 */
vi.mock("@medusajs/icons", () => {
  const Stub = () => <div />

  return new Proxy({} as Record<string, unknown>, {
    get: (_target, prop) =>
      prop === "then" || prop === "__esModule" ? undefined : Stub,
    has: () => true,
  })
})

vi.mock("../../../../../../hooks/api/return-reasons", () => ({
  useReturnReasons: () => ({ return_reasons: [] }),
}))

afterEach(() => {
  cleanup()
})

/**
 * The Camera kit from the issue scenario: a $1,000 kit whose bag is worth
 * $83.33 of it. The line's own `return_requested_total` stays 0 for a
 * single-item return (#113), which is why AC 3's amount cannot come from it.
 */
const kitLine = {
  id: "ordli_kit",
  title: "Camera kit",
  product_title: "Camera gear",
  variant_sku: "KIT-1",
  thumbnail: null,
  quantity: 2,
} as any

const previewItem = {
  id: "ordli_kit",
  return_requested_total: 0,
} as any

const Harness = ({ component }: { component?: any }) => {
  const form = useForm({
    defaultValues: {
      items: [
        { item_id: "ordli_kit", quantity: 1, component_variant_id: null },
      ],
    },
  })

  return (
    <Form {...form}>
      <ReturnItem
        item={kitLine}
        previewItem={previewItem}
        currencyCode="usd"
        form={form}
        index={0}
        component={component}
        onRemove={() => {}}
        onUpdate={() => {}}
      />
    </Form>
  )
}

describe("ReturnItem, returning one item of a bundle", () => {
  it("names the item, with the bundle underneath it (AC 3)", () => {
    render(<Harness component={{ title: "Bag", amount: 83.33, max: 2 }} />)

    expect(screen.getByText("Bag")).toBeDefined()
    expect(screen.getByText("Camera kit")).toBeDefined()
  })

  it("shows the item's own refund, not the line's total (AC 3)", () => {
    render(<Harness component={{ title: "Bag", amount: 83.33, max: 2 }} />)

    // The line's return_requested_total is 0, so $83.33 can only come from the
    // component's saved share.
    expect(screen.getByText(/83\.33/)).toBeDefined()
    expect(screen.queryByText(/\$0\.00/)).toBeNull()
  })

  it("will not let more than what is left be returned (AC 4)", () => {
    render(<Harness component={{ title: "Bag", amount: 83.33, max: 2 }} />)

    expect(screen.getByRole("spinbutton").getAttribute("max")).toEqual("2")
  })

  it("falls back to the line's title and total when the row is not a component (AC 10)", () => {
    render(<Harness component={undefined} />)

    expect(screen.getByText(/Camera kit/)).toBeDefined()
    expect(screen.getByText("Camera gear")).toBeDefined()
    expect(screen.getByText("(KIT-1)")).toBeDefined()
    expect(screen.getByRole("spinbutton").getAttribute("max")).toEqual("2")
  })
})

describe("changing how many of a bundle item are returned (AC 6)", () => {
  it("does not let the quantity be edited in place", () => {
    render(<Harness component={{ title: "Bag", amount: 83.33, max: 2 }} />)

    expect(screen.getByRole("spinbutton").hasAttribute("readonly")).toBe(true)
  })

  it("says how to change it instead", () => {
    render(<Harness component={{ title: "Bag", amount: 83.33, max: 2 }} />)

    expect(
      screen.getByText("orders.returns.bundleItemQuantityHint")
    ).toBeDefined()
  })

  it("leaves an ordinary line's quantity editable", () => {
    render(<Harness component={undefined} />)

    expect(screen.getByRole("spinbutton").hasAttribute("readonly")).toBe(false)
    expect(
      screen.queryByText("orders.returns.bundleItemQuantityHint")
    ).toBeNull()
  })
})

import { AdminUpdateStore } from "../validators"

// AC 2 of issue #132: a hold length that isn't a whole number from 1 to 60 is
// rejected by the update validator, so the update workflow never runs and
// nothing is saved.
describe("AdminUpdateStore checkout hold settings", () => {
  it.each([1, 15, 59, 60])("accepts a hold length of %s minutes", (minutes) => {
    const result = AdminUpdateStore.safeParse({
      checkout_hold_minutes: minutes,
    })

    expect(result.success).toBe(true)
  })

  it.each([0, -1, 61, 100, 1.5, 59.9, "15", null, NaN, Infinity])(
    "rejects a hold length of %p",
    (minutes) => {
      const result = AdminUpdateStore.safeParse({
        checkout_hold_minutes: minutes,
      })

      expect(result.success).toBe(false)
    }
  )

  it.each([true, false])("accepts checkout_hold_enabled = %s", (enabled) => {
    expect(
      AdminUpdateStore.safeParse({ checkout_hold_enabled: enabled }).success
    ).toBe(true)
  })

  it.each(["true", 1, null])(
    "rejects checkout_hold_enabled = %p",
    (enabled) => {
      expect(
        AdminUpdateStore.safeParse({ checkout_hold_enabled: enabled }).success
      ).toBe(false)
    }
  )

  it("lets either setting be left out", () => {
    expect(AdminUpdateStore.safeParse({}).success).toBe(true)
    expect(
      AdminUpdateStore.safeParse({ checkout_hold_enabled: true }).success
    ).toBe(true)
  })

  it("rejects the whole update when the hold length is invalid", () => {
    const result = AdminUpdateStore.safeParse({
      name: "My store",
      checkout_hold_enabled: false,
      checkout_hold_minutes: 90,
    })

    expect(result.success).toBe(false)
  })
})

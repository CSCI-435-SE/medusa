import { AdminStore } from "@medusajs/types"
import {
  Button,
  Container,
  Heading,
  Input,
  Switch,
  Text,
  toast,
} from "@medusajs/ui"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"

import { Form } from "../../../../../components/common/form"
import { useUpdateStore } from "../../../../../hooks/api/store"

type StoreCheckoutHoldsSectionProps = {
  store: AdminStore
}

// The longest and shortest hold the API accepts, in minutes
export const MIN_HOLD_MINUTES = 1
export const MAX_HOLD_MINUTES = 60

type CheckoutHoldsFormValues = {
  checkout_hold_enabled: boolean
  // Kept as text, see isValidHoldMinutes
  checkout_hold_minutes: string
}

/**
 * Whether a typed value is a whole number from 1 to 60. The input is kept as
 * text so half-typed or invalid values (like "1.5") can be shown and
 * rejected instead of being silently rounded.
 */
export const isValidHoldMinutes = (value: string) => {
  if (!/^\d+$/.test(value.trim())) {
    return false
  }

  const minutes = Number(value)
  return minutes >= MIN_HOLD_MINUTES && minutes <= MAX_HOLD_MINUTES
}

/**
 * The store settings section for checkout holds: an on/off switch and the
 * hold length in minutes, saved through the store update API.
 */
export const StoreCheckoutHoldsSection = ({
  store,
}: StoreCheckoutHoldsSectionProps) => {
  const { t } = useTranslation()

  const form = useForm<CheckoutHoldsFormValues>({
    defaultValues: {
      checkout_hold_enabled: store.checkout_hold_enabled,
      checkout_hold_minutes: String(store.checkout_hold_minutes),
    },
    // Validate as the owner types, so Save is disabled on invalid values
    mode: "onChange",
  })

  const { mutateAsync, isPending } = useUpdateStore(store.id)

  // Save is only possible for a valid length. Checked on the typed value
  // itself, so it is right after every keystroke.
  const typedMinutes = form.watch("checkout_hold_minutes")

  const handleSubmit = form.handleSubmit(async (values) => {
    try {
      await mutateAsync({
        checkout_hold_enabled: values.checkout_hold_enabled,
        checkout_hold_minutes: Number(values.checkout_hold_minutes),
      })

      // The saved values become the new baseline, so Save disables again
      form.reset(values)
      toast.success(t("store.checkoutHolds.saveSuccess"))
    } catch (e) {
      // Not reset: what the owner typed stays in the form for another try
      toast.error(e instanceof Error ? e.message : String(e))
    }
  })

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading>{t("store.checkoutHolds.header")}</Heading>
        <Text className="text-ui-fg-subtle" size="small">
          {t("store.checkoutHolds.hint")}
        </Text>
      </div>
      <Form {...form}>
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-y-6 px-6 py-4"
        >
          <Form.Field
            control={form.control}
            name="checkout_hold_enabled"
            render={({ field: { value, onChange, ...field } }) => (
              <Form.Item>
                <div className="flex items-start justify-between">
                  <Form.Label>{t("store.checkoutHolds.enabled")}</Form.Label>
                  <Form.Control>
                    <Switch
                      dir="ltr"
                      className="rtl:rotate-180"
                      {...field}
                      checked={value}
                      onCheckedChange={onChange}
                    />
                  </Form.Control>
                </div>
                <Form.Hint>{t("store.checkoutHolds.enabledHint")}</Form.Hint>
              </Form.Item>
            )}
          />
          <Form.Field
            control={form.control}
            name="checkout_hold_minutes"
            // The API rejects anything but a whole number from 1 to 60, so the
            // form does too, with a translated message
            rules={{
              validate: (value) =>
                isValidHoldMinutes(value) ||
                t("store.checkoutHolds.minutesError"),
            }}
            render={({ field }) => (
              <Form.Item>
                <Form.Label>{t("store.checkoutHolds.minutes")}</Form.Label>
                <Form.Control>
                  <Input {...field} type="number" inputMode="numeric" />
                </Form.Control>
                <Form.Hint>{t("store.checkoutHolds.minutesHint")}</Form.Hint>
                <Form.ErrorMessage />
              </Form.Item>
            )}
          />
          <div className="flex justify-end">
            <Button
              size="small"
              type="submit"
              isLoading={isPending}
              disabled={
                !isValidHoldMinutes(typedMinutes) || !form.formState.isDirty
              }
            >
              {t("actions.save")}
            </Button>
          </div>
        </form>
      </Form>
    </Container>
  )
}

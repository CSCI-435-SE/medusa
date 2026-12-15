import { useMemo, useState } from "react"
import { HeartBroken } from "@medusajs/icons"
import type { FieldValues, Control } from "react-hook-form"
import { useTranslation } from "react-i18next"

import { AdminOrderLinePreview } from "@medusajs/types"
import { Button, Input, Popover, toast } from "@medusajs/ui"

import { Form } from "../../../../../components/common/form"
import { findReceiveAction } from "./receive-rows"
import {
  useAddDismissItems,
  useRemoveDismissItem,
  useUpdateDismissItem,
} from "../../../../../hooks/api/returns"

// Simpler type of `UseFormReturn` as it causes type check slowness
export type DismissedQuantityForm = {
  control: Control<FieldValues>
  setValue: (
    name: `items.${number}.dismissed_quantity`,
    value: number | null | undefined,
    options?: {
      shouldTouch?: boolean
      shouldDirty?: boolean
    }
  ) => void
}

type DismissedQuantityProps = {
  returnId: string
  orderId: string
  index: number
  item: AdminOrderLinePreview
  form: DismissedQuantityForm
  /**
   * Set when the row is one component of a bundle line (issue #133). A line
   * can carry a damaged action per component at once, so the action and the
   * ceiling both have to be the row's own rather than the line's.
   */
  componentVariantId?: string | null
  /** The most that can be marked damaged: what this row was sent back as. */
  maxQuantity?: number
}

function DismissedQuantity({
  form,
  item,
  index,
  returnId,
  orderId,
  componentVariantId,
  maxQuantity,
}: DismissedQuantityProps) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)

  const { mutateAsync: addDismissedItems } = useAddDismissItems(
    returnId,
    orderId
  )

  const { mutateAsync: updateDismissedItems } = useUpdateDismissItem(
    returnId,
    orderId
  )

  const { mutateAsync: removeDismissedItems } = useRemoveDismissItem(
    returnId,
    orderId
  )

  // quantities only for this return
  const [dismissedQuantity] = useMemo(() => {
    const dismissedAction = findReceiveAction(
      item as any,
      "RECEIVE_DAMAGED_RETURN_ITEM",
      componentVariantId
    )

    return [dismissedAction?.details?.quantity as number]
  }, [item, componentVariantId])

  const onDismissedQuantityChanged = async (value: number | null) => {
    // TODO: if out of bounds prevent sending and notify user

    const action = findReceiveAction(
      item as any,
      "RECEIVE_DAMAGED_RETURN_ITEM",
      componentVariantId
    )

    if (typeof value === "number" && value < 0) {
      form.setValue(`items.${index}.dismissed_quantity`, dismissedQuantity, {
        shouldTouch: true,
        shouldDirty: true,
      })

      toast.error(t("orders.returns.receive.toast.errorNegativeValue"))

      return
    }

    /**
     * The ceiling. For a component row the line's own received quantity counts
     * every item of the bundle, so the row's own sent quantity is used.
     */
    const ceiling =
      typeof maxQuantity === "number"
        ? maxQuantity
        : item.quantity - item.detail.return_received_quantity // total received quantity across multiple returns

    if (typeof value === "number" && value > ceiling) {
      form.setValue(`items.${index}.dismissed_quantity`, dismissedQuantity, {
        shouldTouch: true,
        shouldDirty: true,
      })

      toast.error(t("orders.returns.receive.toast.errorLargeDamagedValue"))

      return
    }

    try {
      if (value) {
        if (!action) {
          await addDismissedItems({
            items: [
              {
                id: item.id,
                quantity: value,
                ...(componentVariantId
                  ? { component_variant_id: componentVariantId }
                  : {}),
              },
            ],
          })
        } else if (action.id) {
          await updateDismissedItems({ actionId: action.id, quantity: value })
        }
      } else {
        if (action?.id) {
          // remove damaged item if value is unset and it was added before
          await removeDismissedItems(action.id)
        }
      }
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : t("errorBoundary.defaultTitle")
      )
    }
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger asChild>
        <Button className="flex gap-2 px-2" variant="secondary" type="button">
          <div>
            <HeartBroken />
          </div>
          {!!dismissedQuantity && <span>{dismissedQuantity}</span>}
        </Button>
      </Popover.Trigger>
      <Popover.Content align="center">
        <div className="flex flex-col p-2">
          <span className="txt-small text-ui-fg-subtle mb-2 font-medium">
            {t("orders.returns.receive.writeOffInputLabel")}
          </span>
          <Form.Field
            control={form.control}
            name={`items.${index}.dismissed_quantity`}
            render={({ field: { onChange, value, ...field } }) => {
              return (
                <Form.Item className="w-full">
                  <Form.Control>
                    <Input
                      min={0}
                      max={item.quantity}
                      type="number"
                      value={value}
                      className="bg-ui-bg-field-component text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      onChange={(e) => {
                        const value =
                          e.target.value === ""
                            ? null
                            : parseFloat(e.target.value)

                        onChange(value)
                      }}
                      {...field}
                      onBlur={() => {
                        field.onBlur()
                        onDismissedQuantityChanged(value)
                      }}
                    />
                  </Form.Control>
                </Form.Item>
              )
            }}
          />
        </div>
      </Popover.Content>
    </Popover>
  )
}

export default DismissedQuantity

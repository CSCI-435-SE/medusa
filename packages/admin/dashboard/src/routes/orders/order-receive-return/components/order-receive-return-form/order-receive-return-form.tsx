import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowRight } from "@medusajs/icons"
import {
  AdminOrder,
  AdminOrderLineItem,
  AdminOrderPreview,
  AdminReturn,
} from "@medusajs/types"
import { Alert, Button, Input, Switch, Text, toast } from "@medusajs/ui"
import { useEffect, useMemo } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import * as zod from "zod"

import { Form } from "../../../../../components/common/form"
import { Thumbnail } from "../../../../../components/common/thumbnail"
import { RouteDrawer, useRouteModal } from "../../../../../components/modals"
import { KeyboundForm } from "../../../../../components/utilities/keybound-form"
import { useStockLocation } from "../../../../../hooks/api"
import {
  useAddReceiveItems,
  useCancelReceiveReturn,
  useConfirmReturnReceive,
  useRemoveReceiveItems,
  useUpdateReceiveItem,
} from "../../../../../hooks/api/returns"
import { getStylizedAmount } from "../../../../../lib/money-amount-helpers"
import { ReceiveReturnSchema } from "./constants"
import DismissedQuantity, { DismissedQuantityForm } from "./dismissed-quantity"
import { findReceiveAction, getReceiveRows } from "./receive-rows"

type OrderAllocateItemsFormProps = {
  order: AdminOrder
  preview: AdminOrderPreview
  orderReturn: AdminReturn
}

export function OrderReceiveReturnForm({
  order,
  preview,
  orderReturn,
}: OrderAllocateItemsFormProps) {
  const { t } = useTranslation()
  const { handleSuccess } = useRouteModal()

  /**
   * Items on the preview order that are part of the return we are receiving currently.
   */
  const previewItems = useMemo(() => {
    const idsMap: Record<string, boolean> = {}

    orderReturn.items.forEach((i) => (idsMap[i.item_id] = true))

    return preview.items.filter((i) => idsMap[i.id])
  }, [preview.items, orderReturn])

  const previewItemsMap = useMemo(
    () => new Map(previewItems.map((i) => [i.id, i])),
    [previewItems]
  )

  /**
   * One row per thing on the return (issue #133, AC 7). A return can hold the
   * bag and the lens of the same Camera kit, so rows come from the return's
   * items rather than from the preview's lines, which would collapse both into
   * one row for the kit.
   */
  const rows = useMemo(
    () =>
      getReceiveRows(
        orderReturn.items as any,
        new Map((order.items ?? []).map((i) => [i.id, i])) as any
      ),
    [orderReturn.items, order.items]
  )

  const { mutateAsync: confirmReturnReceive } = useConfirmReturnReceive(
    orderReturn.id,
    order.id
  )

  const { mutateAsync: cancelReceiveReturn } = useCancelReceiveReturn(
    orderReturn.id,
    order.id
  )

  const { mutateAsync: addReceiveItems } = useAddReceiveItems(
    orderReturn.id,
    order.id
  )
  const { mutateAsync: updateReceiveItem } = useUpdateReceiveItem(
    orderReturn.id,
    order.id
  )
  const { mutateAsync: removeReceiveItem } = useRemoveReceiveItems(
    orderReturn.id,
    order.id
  )

  const { stock_location } = useStockLocation(
    orderReturn.location_id ?? "",
    undefined,
    {
      enabled: !!orderReturn.location_id,
    }
  )

  const itemsMap = useMemo(() => {
    const ret: Record<string, AdminOrderLineItem> = {}
    order.items.forEach((i) => (ret[i.id] = i))
    return ret
  }, [order.items])

  const form = useForm<zod.infer<typeof ReceiveReturnSchema>>({
    defaultValues: {
      items: rows.map((row) => ({
        item_id: row.item_id,
        component_variant_id: row.component_variant_id,
      })),
      send_notification: false,
    },
    resolver: zodResolver(ReceiveReturnSchema),
  })

  useEffect(() => {
    rows.forEach((row, index) => {
      const previewItem = previewItemsMap.get(row.item_id) as any
      const receivedAction = findReceiveAction(
        previewItem,
        "RECEIVE_RETURN_ITEM",
        row.component_variant_id
      )
      const dismissedAction = findReceiveAction(
        previewItem,
        "RECEIVE_DAMAGED_RETURN_ITEM",
        row.component_variant_id
      )

      form.setValue(
        `items.${index}.quantity`,
        receivedAction?.details?.quantity as number,
        { shouldTouch: true, shouldDirty: true }
      )
      form.setValue(
        `items.${index}.dismissed_quantity`,
        dismissedAction?.details?.quantity as number,
        { shouldTouch: true, shouldDirty: true }
      )
    })
  }, [rows, previewItemsMap])

  /**
   * HANDLERS
   */

  const handleSubmit = form.handleSubmit(async (data) => {
    try {
      await confirmReturnReceive({ no_notification: !data.send_notification })

      handleSuccess(`/orders/${order.id}`)

      toast.success(t("general.success"), {
        description: t("orders.returns.receive.toast.success"),
      })
    } catch (e: unknown) {
      toast.error(t("general.error"), {
        description:
          e instanceof Error ? e.message : t("errorBoundary.defaultTitle"),
      })
    }
  })

  const handleQuantityChange = async (
    row: {
      item_id: string
      component_variant_id?: string | null
      requested_quantity: number
    },
    value: number | null,
    index: number
  ) => {
    const item = previewItemsMap.get(row.item_id)
    const action = findReceiveAction(
      item as any,
      "RECEIVE_RETURN_ITEM",
      row.component_variant_id
    )

    /**
     * What to put back in the field when the typed value is refused. For a
     * component row the line's own `return_received_quantity` counts every
     * item of the bundle, so the row's own action is the only right answer.
     */
    const receivedForRow = Number(action?.details?.quantity ?? 0)

    if (typeof value === "number" && value < 0) {
      form.setValue(`items.${index}.quantity`, receivedForRow, {
        shouldTouch: true,
        shouldDirty: true,
      })

      toast.error(t("orders.returns.receive.toast.errorNegativeValue"))

      return
    }

    if (typeof value === "number" && value > row.requested_quantity) {
      // reset value in the form and notify the user to be aware that we didn't chang anything

      form.setValue(`items.${index}.quantity`, receivedForRow, {
        shouldTouch: true,
        shouldDirty: true,
      })

      toast.error(t("orders.returns.receive.toast.errorLargeValue"))

      return
    }

    try {
      if (action?.id) {
        if (value === null || value === 0) {
          await removeReceiveItem(action.id)

          return
        }

        await updateReceiveItem({ actionId: action.id, quantity: value })
      } else {
        if (
          typeof value === "number" &&
          value > 0 &&
          value <= row.requested_quantity
        ) {
          await addReceiveItems({
            items: [
              {
                id: row.item_id,
                quantity: value,
                ...(row.component_variant_id
                  ? { component_variant_id: row.component_variant_id }
                  : {}),
              },
            ],
          })
        }
      }
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : t("errorBoundary.defaultTitle")
      )
    }
  }

  const onFormClose = async (isSubmitSuccessful: boolean) => {
    try {
      if (!isSubmitSuccessful) {
        await cancelReceiveReturn()
      }
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : t("errorBoundary.defaultTitle")
      )
    }
  }

  return (
    <RouteDrawer.Form form={form} onClose={onFormClose}>
      <KeyboundForm
        onSubmit={handleSubmit}
        className="flex size-full flex-col overflow-hidden"
      >
        <RouteDrawer.Body className="flex size-full flex-col overflow-auto">
          <div className="flex justify-between">
            <div>
              {stock_location && (
                <div className="flex items-center gap-2">
                  <ArrowRight className="text-ui-fg-subtle" />{" "}
                  <span className="text-ui-fg-base txt-small font-medium">
                    {stock_location.name}
                  </span>
                </div>
              )}
            </div>
            <span className="text-ui-fg-muted txt-small text-right">
              {t("orders.returns.receive.itemsLabel")}
            </span>
          </div>
          {rows.map((row, ind) => {
            const originalItem = itemsMap[row.item_id]
            const previewItem = previewItemsMap.get(row.item_id)

            return (
              <div
                key={`${row.item_id}::${row.component_variant_id ?? ""}`}
                className="bg-ui-bg-subtle shadow-elevation-card-rest mt-2 rounded-xl"
              >
                <div className="flex flex-col items-center gap-x-2 gap-y-2 p-3 text-sm md:flex-row">
                  <div className="flex flex-1 items-center gap-x-3">
                    <Text size="small" className="text-ui-fg-subtle">
                      {row.requested_quantity}x
                    </Text>

                    <Thumbnail src={row.thumbnail} />
                    <div className="flex flex-col">
                      <div>
                        <Text className="txt-small" as="span" weight="plus">
                          {row.title}{" "}
                        </Text>
                        {!row.component_variant_id &&
                          originalItem?.variant_sku && (
                            <span>({originalItem.variant_sku})</span>
                          )}
                      </div>
                      <Text as="div" className="text-ui-fg-subtle txt-small">
                        {row.subtitle}
                      </Text>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-row items-center gap-2">
                    <DismissedQuantity
                      form={form as unknown as DismissedQuantityForm}
                      item={previewItem as any}
                      componentVariantId={row.component_variant_id}
                      maxQuantity={row.requested_quantity}
                      index={ind}
                      returnId={orderReturn.id}
                      orderId={order.id}
                    />
                    <Form.Field
                      control={form.control}
                      name={`items.${ind}.quantity`}
                      render={({ field: { onChange, value, ...field } }) => {
                        return (
                          <Form.Item className="w-full">
                            <Form.Control>
                              <Input
                                min={0}
                                max={row.requested_quantity}
                                type="number"
                                value={value ?? 0}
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
                                  handleQuantityChange(row, value ?? null, ind)
                                }}
                              />
                            </Form.Control>
                          </Form.Item>
                        )
                      }}
                    />
                  </div>
                </div>
              </div>
            )
          })}

          {/* TOTALS*/}

          <div className="my-6 border-b border-t border-dashed py-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="txt-small text-ui-fg-subtle">
                {t("fields.total")}
              </span>
              <span className="txt-small text-ui-fg-subtle">
                {getStylizedAmount(preview.total, order.currency_code)}
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-dotted pt-4">
              <span className="txt-small font-medium">
                {t("orders.returns.outstandingAmount")}
              </span>
              <span className="txt-small font-medium">
                {getStylizedAmount(
                  preview.summary.pending_difference || 0,
                  order.currency_code
                )}
              </span>
            </div>
          </div>

          <Alert className="rounded-xl" variant="warning">
            {t("orders.returns.receive.inventoryWarning")}
          </Alert>

          <div className="bg-ui-bg-subtle shadow-elevation-card-rest my-2 rounded-xl p-3">
            <Form.Field
              control={form.control}
              name="send_notification"
              render={({ field: { onChange, value, ...field } }) => {
                return (
                  <Form.Item>
                    <div className="flex items-center gap-3">
                      <Form.Control>
                        <Switch
                          dir="ltr"
                          className="mt-1 self-start rtl:rotate-180"
                          checked={!!value}
                          onCheckedChange={onChange}
                          {...field}
                        />
                      </Form.Control>
                      <div className="flex flex-col">
                        <Form.Label>
                          {t("orders.returns.sendNotification")}
                        </Form.Label>
                        <Form.Hint className="!mt-1">
                          {t("orders.returns.receive.sendNotificationHint")}
                        </Form.Hint>
                      </div>
                    </div>
                    <Form.ErrorMessage />
                  </Form.Item>
                )
              }}
            />
          </div>
        </RouteDrawer.Body>
        <RouteDrawer.Footer className="overflow-hidden">
          <div className="flex items-center gap-x-2">
            <RouteDrawer.Close asChild>
              <Button size="small" variant="secondary">
                {t("actions.cancel")}
              </Button>
            </RouteDrawer.Close>
            <Button size="small" type="submit" isLoading={false}>
              {t("actions.save")}
            </Button>
          </div>
        </RouteDrawer.Footer>
      </KeyboundForm>
    </RouteDrawer.Form>
  )
}

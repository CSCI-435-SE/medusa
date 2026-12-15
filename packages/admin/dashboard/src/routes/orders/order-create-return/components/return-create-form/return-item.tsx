import { useTranslation } from "react-i18next"

import { IconButton, Input, Text } from "@medusajs/ui"
import { UseFormReturn } from "react-hook-form"
import {
  HttpTypes,
  AdminOrderLineItem,
  AdminOrderLinePreview,
} from "@medusajs/types"
import { ChatBubble, DocumentText, XCircle, XMark } from "@medusajs/icons"

import { Thumbnail } from "../../../../../components/common/thumbnail"
import { MoneyAmountCell } from "../../../../../components/table/table-cells/common/money-amount-cell"
import { Form } from "../../../../../components/common/form"
import {
  Action,
  ActionMenu,
} from "../../../../../components/common/action-menu"
import { Combobox } from "../../../../../components/inputs/combobox"
import { useReturnReasons } from "../../../../../hooks/api/return-reasons"

type OrderEditItemProps = {
  item: AdminOrderLineItem
  previewItem: AdminOrderLinePreview
  currencyCode: string
  index: number

  onRemove: () => void
  onUpdate: (payload: HttpTypes.AdminUpdateReturnItems) => void

  form: UseFormReturn<any>

  /**
   * Set when the row returns one component of a bundle line rather than the
   * whole line (issue #133). The line's own returned total and quantity do not
   * describe a component, so its name, refund and ceiling come from here.
   */
  component?: {
    title: string
    /** The component's share of the bundle price, for this row's quantity. */
    amount: number
    /** The most that can be returned: what is left plus this row's own units. */
    max: number
  }
}

function ReturnItem({
  item,
  previewItem,
  currencyCode,
  form,
  onRemove,
  onUpdate,
  index,
  component,
}: OrderEditItemProps) {
  const { t } = useTranslation()

  const { return_reasons = [] } = useReturnReasons({ fields: "+label" })

  const formItem = form.watch(`items.${index}`)

  const showReturnReason = typeof formItem.reason_id === "string"
  const showNote = typeof formItem.note === "string"

  return (
    <div className="bg-ui-bg-subtle shadow-elevation-card-rest my-2 rounded-xl ">
      <div className="flex flex-col items-center gap-x-2 gap-y-2 border-b p-3 text-sm md:flex-row">
        <div className="flex flex-1 items-center gap-x-3">
          <Thumbnail src={item.thumbnail} />
          <div className="flex flex-col">
            <div>
              <Text className="txt-small" as="span" weight="plus">
                {component ? component.title : item.title}{" "}
              </Text>
              {!component && item.variant_sku && (
                <span>({item.variant_sku})</span>
              )}
            </div>
            <Text as="div" className="text-ui-fg-subtle txt-small">
              {component ? item.title : item.product_title}
            </Text>
          </div>
        </div>

        <div className="flex flex-1 justify-between">
          <div className="flex flex-grow items-center gap-2">
            <Form.Field
              control={form.control}
              name={`items.${index}.quantity`}
              render={({ field }) => {
                return (
                  <Form.Item>
                    <Form.Control>
                      <Input
                        className="bg-ui-bg-base txt-small w-[67px] rounded-lg"
                        min={1}
                        max={component ? component.max : item.quantity}
                        type="number"
                        /**
                         * A picked bundle item's quantity cannot be edited in
                         * place: `AdminUpdateReturnItems` takes no
                         * `component_variant_id`, so the update would be
                         * applied without knowing which item it is for
                         * (issue #133, AC 6).
                         */
                        readOnly={!!component}
                        {...field}
                        onChange={(e) => {
                          if (component) {
                            return
                          }

                          const val = e.target.value
                          const payload = val === "" ? null : Number(val)

                          field.onChange(payload)

                          if (payload) {
                            // todo: move on blur
                            onUpdate({ quantity: payload })
                          }
                        }}
                      />
                    </Form.Control>
                    {component && (
                      <Form.Hint className="!mt-1">
                        {t("orders.returns.bundleItemQuantityHint")}
                      </Form.Hint>
                    )}
                    <Form.ErrorMessage />
                  </Form.Item>
                )
              }}
            />
            <Text className="txt-small text-ui-fg-subtle">
              {t("fields.qty")}
            </Text>
          </div>

          <div className="text-ui-fg-subtle txt-small mr-2 flex flex-shrink-0">
            <MoneyAmountCell
              currencyCode={currencyCode}
              amount={
                component
                  ? component.amount
                  : previewItem.return_requested_total
              }
            />
          </div>

          <ActionMenu
            groups={[
              {
                actions: [
                  !showReturnReason && {
                    label: t("actions.addReason"),
                    onClick: () =>
                      form.setValue(`items.${index}.reason_id`, ""),
                    icon: <ChatBubble />,
                  },
                  !showNote && {
                    label: t("actions.addNote"),
                    onClick: () => form.setValue(`items.${index}.note`, ""),
                    icon: <DocumentText />,
                  },
                  {
                    label: t("actions.remove"),
                    onClick: onRemove,
                    icon: <XCircle />,
                  },
                ].filter(Boolean) as Action[],
              },
            ]}
          />
        </div>
      </div>
      <>
        {/* REASON*/}
        {showReturnReason && (
          <div className="grid grid-cols-1 gap-2 p-3 md:grid-cols-2">
            <div>
              <Form.Label>{t("orders.returns.reason")}</Form.Label>
              <Form.Hint className="!mt-1">
                {t("orders.returns.reasonHint")}
              </Form.Hint>
            </div>

            <div className="flex items-center gap-1">
              <div className="flex-grow">
                <Form.Field
                  control={form.control}
                  name={`items.${index}.reason_id`}
                  render={({ field: { ref, value, onChange, ...field } }) => {
                    return (
                      <Form.Item>
                        <Form.Control>
                          <Combobox
                            className="bg-ui-bg-field-component hover:bg-ui-bg-field-component-hover"
                            value={value}
                            onChange={(v) => {
                              onUpdate({ reason_id: v })
                              onChange(v)
                            }}
                            {...field}
                            options={return_reasons.map((reason) => ({
                              label: reason.label,
                              value: reason.id,
                            }))}
                          />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
              </div>
              <IconButton
                type="button"
                className="flex-shrink"
                variant="transparent"
                onClick={() => {
                  onUpdate({ reason_id: null })
                  form.setValue(`items.${index}.reason_id`, null)
                }}
              >
                <XMark className="text-ui-fg-muted" />
              </IconButton>
            </div>
          </div>
        )}

        {/* NOTE*/}
        {showNote && (
          <div className="grid grid-cols-1 gap-2 p-3 md:grid-cols-2">
            <div>
              <Form.Label>{t("orders.returns.note")}</Form.Label>
              <Form.Hint className="!mt-1">
                {t("orders.returns.noteHint")}
              </Form.Hint>
            </div>

            <div className="flex items-center gap-1">
              <div className="flex-grow">
                <Form.Field
                  control={form.control}
                  name={`items.${index}.note`}
                  render={({ field: { ref, onChange, ...field } }) => {
                    return (
                      <Form.Item>
                        <Form.Control>
                          <Input
                            onChange={onChange}
                            {...field}
                            onBlur={() =>
                              onUpdate({ internal_note: field.value })
                            }
                            className="bg-ui-bg-field-component hover:bg-ui-bg-field-component-hover"
                          />
                        </Form.Control>
                        <Form.ErrorMessage />
                      </Form.Item>
                    )
                  }}
                />
              </div>
              <IconButton
                type="button"
                className="flex-shrink"
                variant="transparent"
                onClick={() => {
                  form.setValue(`items.${index}.note`, {
                    shouldDirty: true,
                    shouldTouch: true,
                  })
                  onUpdate({ internal_note: null })
                }}
              >
                <XMark className="text-ui-fg-muted" />
              </IconButton>
            </div>
          </div>
        )}
      </>
    </div>
  )
}

export { ReturnItem }

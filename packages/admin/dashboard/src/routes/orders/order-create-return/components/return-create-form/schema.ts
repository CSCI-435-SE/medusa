import { z } from "zod"

export const ReturnCreateSchema = z.object({
  items: z.array(
    z.object({
      item_id: z.string(),
      quantity: z.number(),
      reason_id: z.string().optional().nullable(),
      note: z.string().optional().nullable(),
      /**
       * Set when the row returns one component of a bundle line rather than
       * the whole line (issue #133). Rows are identified by item and component
       * together, so two components of one bundle can be on the same return.
       */
      component_variant_id: z.string().optional().nullable(),
    })
  ),
  location_id: z.string().optional(),
  option_id: z.string(),
  send_notification: z.boolean().optional(),
  // TODO: implement this
  receive_now: z.boolean().optional(),
})

export type ReturnCreateSchemaType = z.infer<typeof ReturnCreateSchema>

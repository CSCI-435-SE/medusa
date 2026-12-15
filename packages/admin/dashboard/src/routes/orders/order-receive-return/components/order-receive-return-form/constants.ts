import { z } from "zod"

export const ReceiveReturnSchema = z.object({
  items: z.array(
    z.object({
      quantity: z.number().nullish(),
      dismissed_quantity: z.number().nullish(),
      item_id: z.string(),
      /**
       * Set when the row receives one component of a bundle line rather than
       * the whole line (issue #133).
       */
      component_variant_id: z.string().nullish(),
    })
  ),
  send_notification: z.boolean().optional(),
})

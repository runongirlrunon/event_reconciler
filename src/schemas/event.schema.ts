import { z } from 'zod'

export const EventStatusSchema = z.enum(['PENDING', 'RECONCILED', 'FAILED', 'SKIPPED'])

export const CreateEventSchema = z.object({
  externalId: z.string(),
  source: z.string(),
  type: z.string(),
  payload: z.record(z.any()),
})

export type CreateEventInput = z.infer<typeof CreateEventSchema>

export const EventResponseSchema = CreateEventSchema.extend({
  id: z.string(),
  status: EventStatusSchema,
  reconciledAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

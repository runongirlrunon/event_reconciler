import { z } from 'zod'

export const SeveritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
export const TransactionStatusSchema = z.enum(['PENDING', 'RECONCILED', 'FLAGGED'])
export const RunStatusSchema = z.enum(['RUNNING', 'COMPLETED', 'FAILED'])

export const CreateExternalEventSchema = z.object({
  externalId: z.string(),
  source: z.string(),
  type: z.string(),
  payload: z.record(z.any()),
})

export type CreateExternalEventInput = z.infer<typeof CreateExternalEventSchema>

export const CreateTransactionSchema = z.object({
  externalEventId: z.string().uuid(),
  amount: z.number(),
  currency: z.string().length(3),
  timestamp: z.string().datetime(),
})

export type CreateTransactionInput = z.infer<typeof CreateTransactionSchema>

export const CreateDiscrepancySchema = z.object({
  runId: z.string().uuid(),
  transactionId: z.string().uuid().optional(),
  type: z.string(),
  description: z.string(),
  severity: SeveritySchema.default('MEDIUM'),
})

export type CreateDiscrepancyInput = z.infer<typeof CreateDiscrepancySchema>

export const CreateReconciliationRunSchema = z.object({}) // Typically just started without input

export type CreateReconciliationRunInput = z.infer<typeof CreateReconciliationRunSchema>

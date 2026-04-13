import { z } from 'zod'

export const SeveritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
export const TransactionStatusSchema = z.enum(['PENDING', 'RECONCILED', 'FLAGGED'])
export const RunStatusSchema = z.enum(['RUNNING', 'COMPLETED', 'FAILED'])

export const CreateExternalEventSchema = z.object({
  externalId: z.string().describe('Unique identifier from the external provider'),
  source: z.string().describe('Name of the provider, e.g., STRIPE, PAYPAL'),
  type: z.string().describe('Type of the event, e.g., CHARGE.SUCCEEDED'),
  payload: z.record(z.any()).describe('Raw JSON payload from the provider'),
})

export type CreateExternalEventInput = z.infer<typeof CreateExternalEventSchema>

// Provider-specific payload schemas (example definitions)
export const StripePayloadSchema = z.object({
  amount: z.number(),
  currency: z.string(),
  created: z.number(),
  reference: z.string().optional(),
})

export const PayPalPayloadSchema = z.object({
  total_amount: z.string(),
  currency_code: z.string(),
  transaction_time: z.string(),
  reference: z.string().optional(),
})

export const IngestEventSchema = z.object({
  externalId: z.string(),
  source: z.enum(['STRIPE', 'PAYPAL', 'INTERNAL']),
  type: z.string(),
  payload: z.any(),
})

export type IngestEventInput = z.infer<typeof IngestEventSchema>

export const ReconcileParamsSchema = z.object({
  reference: z.string().describe('Common reference to match transactions (e.g., internal order ID)'),
})

export type ReconcileParamsInput = z.infer<typeof ReconcileParamsSchema>

export const CreateTransactionSchema = z.object({
  externalEventId: z.string().uuid(),
  amount: z.number(),
  currency: z.string().length(3),
  timestamp: z.string().datetime(),
  reference: z.string().optional(),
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

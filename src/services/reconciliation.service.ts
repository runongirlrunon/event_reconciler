import prisma from '../lib/prisma'
import { 
  CreateExternalEventInput, 
  CreateTransactionInput, 
  CreateDiscrepancyInput,
  IngestEventInput,
  StripePayloadSchema,
  PayPalPayloadSchema
} from '../schemas/reconciliation.schema'

export class ReconciliationService {
  /**
   * Idempotent ingestion of source events.
   * Persists raw payload and creates a normalized transaction record.
   */
  async ingestEvent(data: IngestEventInput) {
    // Check for existing event to ensure idempotency
    const existingEvent = await prisma.externalEvent.findUnique({
      where: { externalId: data.externalId },
      include: { transaction: true }
    })

    if (existingEvent) {
      return { 
        event: existingEvent, 
        transaction: existingEvent.transaction, 
        isDuplicate: true 
      }
    }

    // Normalize payload based on source
    const normalized = this.normalize(data.source, data.payload)

    // Atomic transaction for external event and its normalized transaction
    const result = await prisma.$transaction(async (tx) => {
      const event = await tx.externalEvent.create({
        data: {
          externalId: data.externalId,
          source: data.source,
          type: data.type,
          payload: data.payload,
        }
      })

      const transaction = await tx.transaction.create({
        data: {
          externalEventId: event.id,
          amount: normalized.amount,
          currency: normalized.currency,
          timestamp: normalized.timestamp,
        }
      })

      return { event, transaction }
    })

    return { ...result, isDuplicate: false }
  }

  private normalize(source: string, payload: any) {
    switch (source) {
      case 'STRIPE': {
        const data = StripePayloadSchema.parse(payload)
        return {
          amount: data.amount,
          currency: data.currency,
          timestamp: new Date(data.created * 1000), // Stripe unix timestamp is in seconds
        }
      }
      case 'PAYPAL': {
        const data = PayPalPayloadSchema.parse(payload)
        return {
          amount: parseFloat(data.total_amount),
          currency: data.currency_code,
          timestamp: new Date(data.transaction_time),
        }
      }
      default:
        // Assume internal schema matches normalized if unknown source but valid through IngestEventSchema
        return {
          amount: payload.amount ?? 0,
          currency: payload.currency ?? 'USD',
          timestamp: payload.timestamp ? new Date(payload.timestamp) : new Date(),
        }
    }
  }

  /**
   * Records a raw external event. 
   * Traceability: This is the immutable source of truth for incoming data.
   */
  async ingestExternalEvent(data: CreateExternalEventInput) {
    return prisma.externalEvent.create({
      data,
    })
  }

  /**
   * Normalizes an external event into a transaction record.
   * Traceability: Links back to the original external event.
   */
  async createTransaction(data: CreateTransactionInput) {
    return prisma.transaction.create({
      data: {
        externalEventId: data.externalEventId,
        amount: data.amount,
        currency: data.currency,
        timestamp: new Date(data.timestamp),
      },
    })
  }

  /**
   * Starts a new reconciliation run.
   */
  async startReconciliationRun() {
    return prisma.reconciliationRun.create({
      data: {
        status: 'RUNNING',
      },
    })
  }

  /**
   * Completes a reconciliation run.
   */
  async completeReconciliationRun(id: string, status: 'COMPLETED' | 'FAILED' = 'COMPLETED') {
    return prisma.reconciliationRun.update({
      where: { id },
      data: {
        status,
        completedAt: new Date(),
      },
    })
  }

  /**
   * Records a discrepancy found during a run.
   * Traceability: Linked to both the run and (optionally) the affected transaction.
   */
  async recordDiscrepancy(data: CreateDiscrepancyInput) {
    return prisma.discrepancy.create({
      data: {
        runId: data.runId,
        transactionId: data.transactionId,
        type: data.type,
        description: data.description,
        severity: data.severity,
      },
    })
  }

  /**
   * Marks a transaction as reconciled.
   * History: Transaction status is updated, but the record itself remains.
   */
  async markTransactionReconciled(id: string) {
    return prisma.transaction.update({
      where: { id },
      data: {
        status: 'RECONCILED',
      },
    })
  }
}

export const reconciliationService = new ReconciliationService()

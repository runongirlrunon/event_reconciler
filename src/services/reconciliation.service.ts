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
          reference: normalized.reference,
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
          reference: data.reference,
        }
      }
      case 'PAYPAL': {
        const data = PayPalPayloadSchema.parse(payload)
        return {
          amount: parseFloat(data.total_amount),
          currency: data.currency_code,
          timestamp: new Date(data.transaction_time),
          reference: data.reference,
        }
      }
      default:
        // Assume internal schema matches normalized if unknown source but valid through IngestEventSchema
        return {
          amount: payload.amount ?? 0,
          currency: payload.currency ?? 'USD',
          timestamp: payload.timestamp ? new Date(payload.timestamp) : new Date(),
          reference: payload.reference,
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
        reference: data.reference,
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

  /**
   * Main reconciliation job logic.
   * Compares transactions with the same reference across providers.
   */
  async runReconciliation(reference: string) {
    const run = await this.startReconciliationRun()

    try {
      // Fetch all transactions with this reference
      const transactions = await prisma.transaction.findMany({
        where: { reference },
        include: { externalEvent: true }
      })

      if (transactions.length === 0) {
        await this.recordDiscrepancy({
          runId: run.id,
          type: 'MISSING_TRANSACTION',
          description: `No transactions found for reference: ${reference}`,
          severity: 'HIGH'
        })
        return await this.completeReconciliationRun(run.id, 'COMPLETED')
      }

      // Logic: In a simple two-way reconciliation (e.g., INTERNAL vs STRIPE/PAYPAL), 
      // we expect exactly one record from each source for a given reference.
      const sources = new Set(transactions.map(t => t.externalEvent.source))
      
      // 1. Check for duplicates (multiple records from same source)
      for (const source of sources) {
        const sourceTransactions = transactions.filter(t => t.externalEvent.source === source)
        if (sourceTransactions.length > 1) {
          for (const t of sourceTransactions) {
            await this.recordDiscrepancy({
              runId: run.id,
              transactionId: t.id,
              type: 'DUPLICATE_TRANSACTION',
              description: `Multiple transactions found for source ${source} and reference ${reference}`,
              severity: 'MEDIUM'
            })
            await prisma.transaction.update({
              where: { id: t.id },
              data: { status: 'FLAGGED' }
            })
          }
        }
      }

      // 2. Check for missing providers (if we expect e.g. INTERNAL and one external)
      if (sources.size < 2) {
        await this.recordDiscrepancy({
          runId: run.id,
          type: 'MISSING_PROVIDER_RECORD',
          description: `Only records from ${Array.from(sources).join(', ')} found for reference ${reference}`,
          severity: 'MEDIUM'
        })
      }

      // 3. Amount Mismatch (compare all pairs if they exist)
      // For this simplified logic, we'll just check if all amounts match.
      const firstAmount = transactions[0].amount.toNumber()
      const firstCurrency = transactions[0].currency
      
      let mismatchFound = false
      for (const t of transactions) {
        if (t.amount.toNumber() !== firstAmount || t.currency !== firstCurrency) {
          mismatchFound = true
          break
        }
      }

      if (mismatchFound) {
        await this.recordDiscrepancy({
          runId: run.id,
          type: 'AMOUNT_MISMATCH',
          description: `Amount or currency mismatch for reference ${reference}`,
          severity: 'HIGH'
        })
        for (const t of transactions) {
          await prisma.transaction.update({
            where: { id: t.id },
            data: { status: 'FLAGGED' }
          })
        }
      } else if (sources.size >= 2) {
        // If everything matches and we have at least 2 sources, mark as reconciled
        for (const t of transactions) {
          if (t.status === 'PENDING') {
            await this.markTransactionReconciled(t.id)
          }
        }
      }

      return await this.completeReconciliationRun(run.id, 'COMPLETED')
    } catch (error) {
      console.error('Reconciliation run failed:', error)
      return await this.completeReconciliationRun(run.id, 'FAILED')
    }
  }
}

export const reconciliationService = new ReconciliationService()

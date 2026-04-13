import prisma from '../lib/prisma'
import { 
  CreateExternalEventInput, 
  CreateTransactionInput, 
  CreateDiscrepancyInput 
} from '../schemas/reconciliation.schema'

export class ReconciliationService {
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

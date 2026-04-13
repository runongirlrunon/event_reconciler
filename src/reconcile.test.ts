import { describe, it, expect } from 'vitest'
import fastify from './app'
import prisma from './lib/prisma'

describe('Reconciliation Job', () => {
  it('should reconcile matching INTERNAL and STRIPE records', async () => {
    const reference = 'order_123'

    // 1. Ingest Internal record
    await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId: 'int_123',
        source: 'INTERNAL',
        type: 'ORDER.CREATED',
        payload: { amount: 100, currency: 'USD', timestamp: new Date().toISOString(), reference }
      }
    })

    // 2. Ingest Stripe record
    await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId: 'evt_stripe_123',
        source: 'STRIPE',
        type: 'charge.succeeded',
        payload: { amount: 100, currency: 'USD', created: Math.floor(Date.now() / 1000), reference }
      }
    })

    // 3. Run Reconciliation
    const response = await fastify.inject({
      method: 'POST',
      url: '/api/reconcile',
      payload: { reference }
    })

    expect(response.statusCode).toBe(200)
    const runId = response.json().data.id

    // 4. Verify no discrepancies and transactions marked as RECONCILED
    const discrepancies = await prisma.discrepancy.findMany({ where: { runId } })
    expect(discrepancies.length).toBe(0)

    const transactions = await prisma.transaction.findMany({ where: { reference } })
    expect(transactions.length).toBe(2)
    transactions.forEach(t => expect(t.status).toBe('RECONCILED'))
  })

  it('should record AMOUNT_MISMATCH discrepancy', async () => {
    const reference = 'order_456'

    // 1. Ingest Internal record (100 USD)
    await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId: 'int_456',
        source: 'INTERNAL',
        type: 'ORDER.CREATED',
        payload: { amount: 100, currency: 'USD', timestamp: new Date().toISOString(), reference }
      }
    })

    // 2. Ingest PayPal record (90 USD)
    await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId: 'pp_456',
        source: 'PAYPAL',
        type: 'PAYMENT.COMPLETED',
        payload: { total_amount: '90.00', currency_code: 'USD', transaction_time: new Date().toISOString(), reference }
      }
    })

    // 3. Run Reconciliation
    const response = await fastify.inject({
      method: 'POST',
      url: '/api/reconcile',
      payload: { reference }
    })

    const runId = response.json().data.id

    // 4. Verify discrepancy recorded and transactions FLAGGED
    const discrepancies = await prisma.discrepancy.findMany({ where: { runId } })
    expect(discrepancies.some(d => d.type === 'AMOUNT_MISMATCH')).toBe(true)

    const transactions = await prisma.transaction.findMany({ where: { reference } })
    transactions.forEach(t => expect(t.status).toBe('FLAGGED'))
  })

  it('should record MISSING_PROVIDER_RECORD discrepancy', async () => {
    const reference = 'order_789'

    // 1. Ingest only Internal record
    await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId: 'int_789',
        source: 'INTERNAL',
        type: 'ORDER.CREATED',
        payload: { amount: 100, currency: 'USD', timestamp: new Date().toISOString(), reference }
      }
    })

    // 2. Run Reconciliation
    const response = await fastify.inject({
      method: 'POST',
      url: '/api/reconcile',
      payload: { reference }
    })

    const runId = response.json().data.id

    // 3. Verify discrepancy recorded
    const discrepancies = await prisma.discrepancy.findMany({ where: { runId } })
    expect(discrepancies.some(d => d.type === 'MISSING_PROVIDER_RECORD')).toBe(true)
  })

  it('should record DUPLICATE_TRANSACTION discrepancy', async () => {
    const reference = 'order_dup'

    // 1. Ingest two Internal records for same reference (using different externalIds)
    await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId: 'int_dup_1',
        source: 'INTERNAL',
        type: 'ORDER.CREATED',
        payload: { amount: 100, currency: 'USD', timestamp: new Date().toISOString(), reference }
      }
    })
    await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId: 'int_dup_2',
        source: 'INTERNAL',
        type: 'ORDER.CREATED',
        payload: { amount: 100, currency: 'USD', timestamp: new Date().toISOString(), reference }
      }
    })

    // 2. Run Reconciliation
    const response = await fastify.inject({
      method: 'POST',
      url: '/api/reconcile',
      payload: { reference }
    })

    const runId = response.json().data.id

    // 3. Verify discrepancy recorded
    const discrepancies = await prisma.discrepancy.findMany({ where: { runId } })
    expect(discrepancies.some(d => d.type === 'DUPLICATE_TRANSACTION')).toBe(true)
  })
})

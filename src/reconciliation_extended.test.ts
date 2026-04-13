import { describe, it, expect } from 'vitest'
import fastify from './app'

describe('Ingestion & Reconciliation Extended Tests', () => {
  describe('Duplicate Ingestion (Idempotency)', () => {
    it('should return 200 OK for duplicate externalId and not create a new record', async () => {
      const payload = {
        externalId: 'ext-dup-1',
        source: 'STRIPE',
        type: 'charge.succeeded',
        payload: {
          amount: 5000,
          currency: 'usd',
          created: 1610000000,
          reference: 'ref-dup-1'
        }
      }

      // First ingestion
      const res1 = await fastify.inject({
        method: 'POST',
        url: '/api/ingest',
        body: payload
      })
      expect(res1.statusCode).toBe(201)
      expect(res1.json().data.isDuplicate).toBe(false)

      // Second ingestion (duplicate)
      const res2 = await fastify.inject({
        method: 'POST',
        url: '/api/ingest',
        body: payload
      })
      expect(res2.statusCode).toBe(200)
      expect(res2.json().data.isDuplicate).toBe(true)
      expect(res2.json().data.event.id).toBe(res1.json().data.event.id)
    })
  })

  describe('Out-of-Order Ingestion', () => {
    it('should correctly handle events arriving out of chronological order', async () => {
      const reference = 'ref-ooo-1'
      
      // Later event arrives first
      const laterEvent = {
        externalId: 'ext-ooo-later',
        source: 'STRIPE',
        type: 'charge.succeeded',
        payload: {
          amount: 1000,
          currency: 'usd',
          created: 1712950000, // Later time
          reference
        }
      }

      const earlierEvent = {
        externalId: 'ext-ooo-earlier',
        source: 'INTERNAL',
        type: 'order.created',
        payload: {
          amount: 1000,
          currency: 'USD',
          timestamp: '2024-04-12T10:00:00Z', // Earlier time
          reference
        }
      }

      await fastify.inject({
        method: 'POST',
        url: '/api/ingest',
        body: laterEvent
      })

      await fastify.inject({
        method: 'POST',
        url: '/api/ingest',
        body: earlierEvent
      })

      // Reconcile should still work regardless of ingestion order
      const reconcileRes = await fastify.inject({
        method: 'POST',
        url: '/api/reconcile',
        body: { reference }
      })

      expect(reconcileRes.statusCode).toBe(200)
      const data = reconcileRes.json().data
      // In this specific setup, matching means no discrepancies for MISSING or MISMATCH
      const hasDiscrepancy = data.discrepancies.some((d: any) => 
        ['AMOUNT_MISMATCH', 'MISSING_PROVIDER_RECORD'].includes(d.type)
      )
      expect(hasDiscrepancy).toBe(false)
    })
  })

  describe('Reconciliation Mismatch Detection', () => {
    it('should detect AMOUNT_MISMATCH when amounts differ between providers', async () => {
      const reference = 'ref-mismatch-1'
      
      // Internal says 100, Stripe says 110
      await fastify.inject({
        method: 'POST',
        url: '/api/ingest',
        body: {
          externalId: 'ext-int-1',
          source: 'INTERNAL',
          type: 'order.created',
          payload: { amount: 100, currency: 'USD', reference }
        }
      })

      await fastify.inject({
        method: 'POST',
        url: '/api/ingest',
        body: {
          externalId: 'ext-str-1',
          source: 'STRIPE',
          type: 'charge.succeeded',
          payload: { amount: 11000, currency: 'usd', created: 1712950000, reference } // Stripe 11000 = $110
        }
      })

      const reconcileRes = await fastify.inject({
        method: 'POST',
        url: '/api/reconcile',
        body: { reference }
      })

      const discrepancies = reconcileRes.json().data.discrepancies
      expect(discrepancies.some((d: any) => d.type === 'AMOUNT_MISMATCH')).toBe(true)
    })

    it('should detect MISSING_PROVIDER_RECORD when a provider record is absent', async () => {
      const reference = 'ref-missing-1'
      
      // Only Internal record exists
      await fastify.inject({
        method: 'POST',
        url: '/api/ingest',
        body: {
          externalId: 'ext-int-2',
          source: 'INTERNAL',
          type: 'order.created',
          payload: { amount: 100, currency: 'USD', reference }
        }
      })

      const reconcileRes = await fastify.inject({
        method: 'POST',
        url: '/api/reconcile',
        body: { reference }
      })

      const discrepancies = reconcileRes.json().data.discrepancies
      expect(discrepancies.some((d: any) => d.type === 'MISSING_PROVIDER_RECORD')).toBe(true)
    })
  })
})

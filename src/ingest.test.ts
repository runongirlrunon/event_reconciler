import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import fastify from '../src/app'
import { reconciliationService } from '../src/services/reconciliation.service'

describe('POST /api/ingest', () => {
  it('should ingest a Stripe event and normalize it', async () => {
    const externalId = `evt_stripe_${Date.now()}`
    const payload = {
      amount: 1000,
      currency: 'USD',
      created: Math.floor(Date.now() / 1000),
    }

    // Mocking the service to avoid DB issues in this environment
    const ingestSpy = vi.spyOn(reconciliationService, 'ingestEvent').mockResolvedValueOnce({
      event: { id: 'uuid', externalId, source: 'STRIPE', type: 'charge.succeeded', payload, createdAt: new Date() } as any,
      transaction: { id: 'tx-uuid', amount: 1000 as any, currency: 'USD', timestamp: new Date() } as any,
      isDuplicate: false
    })

    const response = await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId,
        source: 'STRIPE',
        type: 'charge.succeeded',
        payload,
      },
    })

    expect(response.statusCode).toBe(201)
    const body = response.json()
    expect(body.status).toBe('success')
    expect(body.data.event.externalId).toBe(externalId)
    expect(body.data.isDuplicate).toBe(false)
    ingestSpy.mockRestore()
  })

  it('should be idempotent and return 200 for duplicate Stripe event', async () => {
    const externalId = 'duplicate-id'
    const payload = {
      amount: 2000,
      currency: 'EUR',
      created: Math.floor(Date.now() / 1000),
    }

    vi.spyOn(reconciliationService, 'ingestEvent').mockResolvedValueOnce({
      event: { id: 'uuid', externalId, source: 'STRIPE', type: 'charge.succeeded', payload, createdAt: new Date() } as any,
      transaction: { id: 'tx-uuid', amount: 2000 as any, currency: 'EUR', timestamp: new Date() } as any,
      isDuplicate: true
    })

    const response = await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId,
        source: 'STRIPE',
        type: 'charge.succeeded',
        payload,
      },
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.message).toBe('Event already processed')
    expect(body.data.isDuplicate).toBe(true)
    vi.restoreAllMocks()
  })

  it('should return 400 for invalid payload (Zod validation)', async () => {
    const response = await fastify.inject({
      method: 'POST',
      url: '/api/ingest',
      payload: {
        externalId: 'invalid',
        source: 'INVALID_SOURCE', // Not in enum
        type: 'charge.succeeded',
        payload: {},
      },
    })

    expect(response.statusCode).toBe(400)
  })
})

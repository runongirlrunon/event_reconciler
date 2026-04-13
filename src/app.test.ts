import { describe, it, expect } from 'vitest'
import fastify from '../src/app'

describe('GET /health', () => {
  it('should return status ok', async () => {
    const response = await fastify.inject({
      method: 'GET',
      url: '/health',
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ status: 'ok' })
  })
})

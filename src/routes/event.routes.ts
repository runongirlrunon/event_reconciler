import { FastifyInstance, FastifyPluginOptions } from 'fastify'
import { eventService } from '../services/event.service'
import { CreateEventSchema, CreateEventInput } from '../schemas/event.schema'

export default async function eventRoutes(fastify: FastifyInstance, options: FastifyPluginOptions) {
  fastify.post<{ Body: CreateEventInput }>(
    '/',
    {
      schema: {
        body: CreateEventSchema,
      },
    },
    async (request, reply) => {
      const event = await eventService.createEvent(request.body)
      return reply.code(201).send(event)
    }
  )

  fastify.get('/', async (request, reply) => {
    const events = await eventService.listEvents()
    return events
  })

  fastify.get<{ Params: { externalId: string } }>(
    '/external/:externalId',
    async (request, reply) => {
      const event = await eventService.getEventByExternalId(request.params.externalId)
      if (!event) {
        return reply.code(404).send({ message: 'Event not found' })
      }
      return event
    }
  )

  fastify.post<{ Params: { id: string } }>(
    '/:id/reconcile',
    async (request, reply) => {
      try {
        const event = await eventService.reconcileEvent(request.params.id)
        return event
      } catch (error) {
        return reply.code(404).send({ message: 'Event not found or reconciliation failed' })
      }
    }
  )
}

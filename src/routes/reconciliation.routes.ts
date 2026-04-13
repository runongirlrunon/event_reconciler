import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { IngestEventSchema, ReconcileParamsSchema } from '../schemas/reconciliation.schema'
import { reconciliationService } from '../services/reconciliation.service'

export const reconciliationRoutes: FastifyPluginAsyncZod = async (fastify) => {
  fastify.post(
    '/ingest',
    {
      schema: {
        body: IngestEventSchema,
      },
    },
    async (request, reply) => {
      const result = await reconciliationService.ingestEvent(request.body)
      
      if (result.isDuplicate) {
        return reply.status(200).send({
          status: 'success',
          message: 'Event already processed',
          data: result,
        })
      }

      return reply.status(201).send({
        status: 'success',
        message: 'Event ingested successfully',
        data: result,
      })
    }
  )

  fastify.post(
    '/reconcile',
    {
      schema: {
        body: ReconcileParamsSchema,
      },
    },
    async (request, reply) => {
      const result = await reconciliationService.runReconciliation(request.body.reference)
      
      return reply.status(200).send({
        status: 'success',
        message: 'Reconciliation run completed',
        data: result,
      })
    }
  )
}

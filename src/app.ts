import Fastify from 'fastify'
import eventRoutes from './routes/event.routes'
import { validatorCompiler, serializerCompiler } from 'fastify-type-provider-zod'

const fastify = Fastify({
  logger: true,
})

fastify.setValidatorCompiler(validatorCompiler)
fastify.setSerializerCompiler(serializerCompiler)

fastify.register(eventRoutes, { prefix: '/api/events' })

fastify.get('/health', async () => {
  return { status: 'ok' }
})

const start = async () => {
  try {
    await fastify.listen({ port: 3000, host: '0.0.0.0' })
  } catch (err) {
    fastify.log.error(err)
    process.exit(1)
  }
}

if (require.main === module) {
  start()
}

export default fastify

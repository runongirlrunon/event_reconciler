import Fastify from 'fastify'
import { 
  validatorCompiler, 
  serializerCompiler, 
  ZodTypeProvider, 
  jsonSchemaTransform 
} from 'fastify-type-provider-zod'
import { reconciliationRoutes } from './routes/reconciliation.routes'

const fastify = Fastify({
  logger: true,
})

fastify.setValidatorCompiler(validatorCompiler)
fastify.setSerializerCompiler(serializerCompiler)

const app = fastify.withTypeProvider<ZodTypeProvider>()

app.register(reconciliationRoutes, { prefix: '/api' })

app.get('/health', async () => {
  return { status: 'ok' }
})

const start = async () => {
  try {
    await app.listen({ port: 3000, host: '0.0.0.0' })
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}

if (require.main === module) {
  start()
}

export default app

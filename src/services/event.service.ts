import prisma from '../lib/prisma'
import { CreateEventInput } from '../schemas/event.schema'

export class EventService {
  async createEvent(data: CreateEventInput) {
    return prisma.event.create({
      data: {
        externalId: data.externalId,
        source: data.source,
        type: data.type,
        payload: data.payload,
      },
    })
  }

  async getEventByExternalId(externalId: string) {
    return prisma.event.findUnique({
      where: { externalId },
    })
  }

  async listEvents() {
    return prisma.event.findMany({
      orderBy: { createdAt: 'desc' },
    })
  }

  async reconcileEvent(id: string) {
    // In a real application, here would be some business logic to reconcile.
    // For this example, we just update status and timestamp.
    return prisma.event.update({
      where: { id },
      data: {
        status: 'RECONCILED',
        reconciledAt: new Date(),
      },
    })
  }
}

export const eventService = new EventService()

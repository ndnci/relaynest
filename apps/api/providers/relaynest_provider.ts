import type { ApplicationService } from '@adonisjs/core/types'
import type { Principal, PermissionEvaluator } from '@relaynest/core'

declare module '@adonisjs/core/http' {
  interface HttpContext {
    principal: Principal | null
    permissions: PermissionEvaluator
    actorLabel?: string
  }
}

/** Application-level wiring: closes BullMQ connections on shutdown. */
export default class RelaynestProvider {
  constructor(protected app: ApplicationService) {}

  async shutdown() {
    const { closeQueues } = await import('#services/queue')
    await closeQueues()
  }
}

import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'
import { Worker, type Job } from 'bullmq'
import { DateTime } from 'luxon'
import { setTimeout as delay } from 'node:timers/promises'
import { backoffDelay } from '@relaynest/core'

/**
 * Dedicated background worker process (`node ace relaynest:worker`).
 * Runs the BullMQ processors, the repeatable maintenance schedule and the
 * queue pollers (Amazon SES via SQS). Deployed as its own container.
 */
export default class RelaynestWorker extends BaseCommand {
  static commandName = 'relaynest:worker'
  static description = 'Start the Relaynest background worker'
  static options: CommandOptions = { startApp: true, staysAlive: true }

  #workers: Worker[] = []
  #stopping = false
  #abort = new AbortController()
  #timers: NodeJS.Timeout[] = []

  async run() {
    const { getQueue, redisConnection, QUEUES } = await import('#services/queue')
    const { default: inbound } = await import('#services/inbound_service')
    const { default: outbound, forwardInbound } = await import('#services/outbound_service')
    const { default: domains } = await import('#services/domains_service')
    const { default: providers } = await import('#services/providers_service')
    const { default: retention } = await import('#services/retention_service')
    const { default: mailboxes } = await import('#services/mailboxes_service')
    const { default: identities } = await import('#services/identities_service')
    const { default: Domain } = await import('#models/domain')
    const { default: Message } = await import('#models/message')
    const { default: Mailbox } = await import('#models/mailbox')
    const { default: ProviderConnection } = await import('#models/provider_connection')
    const { default: redis } = await import('@adonisjs/redis/services/main')
    const logger = this.logger

    const settings = {
      backoffStrategy: (attemptsMade: number) => backoffDelay(attemptsMade, 2000, 30 * 60 * 1000),
    }
    const connection = redisConnection()
    const make = (
      name: keyof typeof QUEUES,
      processor: (job: Job) => Promise<unknown>,
      concurrency: number
    ) => {
      const worker = new Worker(QUEUES[name], processor, {
        connection,
        concurrency,
        settings,
        autorun: true,
      })
      worker.on('failed', (job, error) =>
        logger.warning(
          `[${name}] job ${job?.name}#${job?.id} failed (attempt ${job?.attemptsMade}): ${error.message}`
        )
      )
      worker.on('error', (error) => logger.error(`[${name}] worker error: ${error.message}`))
      this.#workers.push(worker)
    }

    make('inbound', async (job) => inbound.process(job.data.eventId), 5)
    make(
      'outbound',
      async (job) => {
        if (job.name === 'forward-inbound')
          return forwardInbound(job.data.eventId, job.data.forwardTo, job.data.recipient)
        return outbound.deliver(job.data.messageId, job.attemptsMade + 1, job.opts.attempts ?? 8)
      },
      10
    )
    make(
      'maintenance',
      async (job) => {
        switch (job.name) {
          case 'sweep': {
            const events = await inbound.sweep()
            const stale = await Message.query()
              .where('direction', 'outbound')
              .where((q) => {
                q.where('status', 'queued').where(
                  'updated_at',
                  '<',
                  DateTime.now().minus({ minutes: 5 }).toSQL()!
                )
                q.orWhere((s) =>
                  s
                    .where('status', 'scheduled')
                    .where('scheduled_at', '<=', DateTime.now().toSQL()!)
                )
                q.orWhere((s) =>
                  s
                    .where('status', 'sending')
                    .where('updated_at', '<', DateTime.now().minus({ minutes: 15 }).toSQL()!)
                )
              })
              .limit(500)
            for (const m of stale)
              await getQueue('outbound').add(
                'send',
                { messageId: m.id },
                { jobId: `send-${m.id}-${m.retryCount}-${Date.now()}` }
              )
            const expiredAliases = await identities.expireAliases()
            return { events, outbound: stale.length, expiredAliases }
          }
          case 'dns-check': {
            const pending = await Domain.query()
              .whereNot('status', 'verified')
              .orWhere('last_checked_at', '<', DateTime.now().minus({ hours: 12 }).toSQL()!)
              .limit(100)
            for (const d of pending)
              await domains
                .check(d)
                .catch((e: Error) => logger.warning(`dns check ${d.name}: ${e.message}`))
            return { checked: pending.length }
          }
          case 'provider-health': {
            const all = await ProviderConnection.all()
            for (const c of all) await providers.test(c)
            return { checked: all.length }
          }
          case 'retention':
            return retention.run()
          case 'imap-sync': {
            const targets = job.data.mailboxId
              ? await Mailbox.query().where('id', job.data.mailboxId)
              : await Mailbox.query().where('backend', 'external').whereNotNull('mailboxProviderId')
            let imported = 0
            for (const m of targets) {
              const c = await ProviderConnection.find(m.mailboxProviderId!)
              if (c?.providerKey !== 'generic-imap') continue
              imported += (
                await mailboxes.sync(m).catch((e: Error) => ({ imported: 0, error: e.message }))
              ).imported
            }
            return { imported }
          }
        }
      },
      2
    )

    const maintenance = getQueue('maintenance')
    await maintenance.upsertJobScheduler('sweep', { every: 60_000 }, { name: 'sweep' })
    await maintenance.upsertJobScheduler('dns-check', { every: 15 * 60_000 }, { name: 'dns-check' })
    await maintenance.upsertJobScheduler(
      'provider-health',
      { every: 10 * 60_000 },
      { name: 'provider-health' }
    )
    await maintenance.upsertJobScheduler(
      'retention',
      { pattern: '0 3 * * *' },
      { name: 'retention' }
    )
    await maintenance.upsertJobScheduler(
      'imap-sync',
      { every: 5 * 60_000 },
      { name: 'imap-sync', data: {} }
    )

    const startedAt = new Date().toISOString()
    const beat = () => {
      void import('node:fs/promises')
        .then((fs) => fs.writeFile('/tmp/relaynest-worker-heartbeat', new Date().toISOString()))
        .catch(() => undefined)
      return redis
        .set(
          'relaynest:worker:heartbeat',
          JSON.stringify({
            pid: process.pid,
            startedAt,
            at: new Date().toISOString(),
            queues: Object.keys(QUEUES),
          }),
          'EX',
          60
        )
        .catch(() => undefined)
    }
    await beat()
    this.#timers.push(setInterval(beat, 15_000))

    void this.#pollQueues(inbound, ProviderConnection, providers)
    logger.info('Relaynest worker started')

    const shutdown = async () => {
      if (this.#stopping) return
      this.#stopping = true
      logger.info('Stopping worker…')
      this.#timers.forEach(clearInterval)
      this.#abort.abort()
      await Promise.all(this.#workers.map((w) => w.close()))
      await this.terminate()
      // Workers and connections are closed; do not wait for an in-flight SQS long poll
      // (unacknowledged queue items are redelivered).
      process.exit(0)
    }
    process.once('SIGTERM', shutdown)
    process.once('SIGINT', shutdown)
  }

  /** Waits, but returns immediately when the worker is stopping. */
  #sleep(ms: number) {
    return delay(ms, undefined, { signal: this.#abort.signal }).catch(() => undefined)
  }

  /** Long-polls queue-based receivers (SES/SQS) and persists events before acknowledging them. */
  async #pollQueues(
    inbound: typeof import('#services/inbound_service').default,
    ProviderConnection: typeof import('#models/provider_connection').default,
    providers: typeof import('#services/providers_service').default
  ) {
    while (!this.#stopping) {
      const connections = await ProviderConnection.query()
        .where('kind', 'email')
        .where('providerKey', 'aws-ses')
        .catch(() => [])
      const active = []
      for (const c of connections) {
        try {
          const provider = await providers.emailInstance(c)
          if (provider.receiving?.mode === 'queue' && provider.receiving.receiveQueueBatch)
            active.push({ c, receiving: provider.receiving })
        } catch {
          // invalid configuration: surfaced by health checks
        }
      }
      if (active.length === 0) {
        await this.#sleep(30_000)
        continue
      }
      await Promise.all(
        active.map(async ({ c, receiving }) => {
          try {
            const batch = await receiving.receiveQueueBatch!()
            for (const item of batch) {
              await inbound
                .handleQueueItem(c, item)
                .catch((e: Error) =>
                  this.logger.error(
                    `queue item from ${c.name} not persisted (will be redelivered): ${e.message}`
                  )
                )
            }
          } catch (error) {
            this.logger.warning(`SQS polling for ${c.name} failed: ${(error as Error).message}`)
            await this.#sleep(15_000)
          }
        })
      )
    }
  }
}

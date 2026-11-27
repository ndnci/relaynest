import env from '#start/env'
import { Queue, type ConnectionOptions, type JobsOptions } from 'bullmq'

export const QUEUES = {
  inbound: 'relaynest-inbound',
  outbound: 'relaynest-outbound',
  events: 'relaynest-events',
  maintenance: 'relaynest-maintenance',
} as const
export type QueueName = keyof typeof QUEUES

export function redisConnection(): ConnectionOptions {
  return {
    host: env.get('REDIS_HOST'),
    port: env.get('REDIS_PORT'),
    password: env.get('REDIS_PASSWORD')?.release() || undefined,
    db: env.get('REDIS_DB', 0),
    maxRetriesPerRequest: null,
    enableOfflineQueue: false,
  }
}

/** Retries use exponential backoff; BullMQ adds jitter via the custom strategy in the worker. */
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 8,
  backoff: { type: 'jittered' },
  removeOnComplete: { age: 24 * 3600, count: 5000 },
  removeOnFail: { age: 14 * 24 * 3600 },
}

const queues = new Map<QueueName, Queue>()

export function getQueue(name: QueueName): Queue {
  let queue = queues.get(name)
  if (!queue) {
    queue = new Queue(QUEUES[name], {
      connection: redisConnection(),
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    })
    queue.on('error', () => {
      // Connection errors are surfaced through health checks; durable state lives in PostgreSQL.
    })
    queues.set(name, queue)
  }
  return queue
}

/**
 * Enqueues a job. Returns false instead of throwing when Redis is unavailable:
 * callers persist state in PostgreSQL first, and the maintenance sweeper
 * re-enqueues anything left pending.
 */
export async function enqueue(
  name: QueueName,
  jobName: string,
  data: Record<string, unknown>,
  options: JobsOptions = {}
): Promise<boolean> {
  try {
    await getQueue(name).add(jobName, data, options)
    return true
  } catch {
    return false
  }
}

export async function closeQueues() {
  await Promise.all([...queues.values()].map((q) => q.close().catch(() => undefined)))
  queues.clear()
}

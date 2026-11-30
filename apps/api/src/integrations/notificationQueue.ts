import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../lib/logger';
import { query } from '../db/pool';

let redisConn: IORedis | null = null;
let workflowQueue: Queue | null = null;

function getQueue(): Queue | null {
  if (process.env.NODE_ENV === 'test') return null;
  if (!workflowQueue) {
    try {
      redisConn = new IORedis(env.redisUrl, {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
      });
      redisConn.on('error', (err) => {
        logger.warn({ err: err.message }, 'Redis queue connection warning');
      });
      workflowQueue = new Queue('insurecore-workflow', {
        connection: redisConn,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 200,
          removeOnFail: false,
        },
      });
    } catch (err) {
      logger.warn({ err }, 'BullMQ queue initialization degraded');
      return null;
    }
  }
  return workflowQueue;
}

export async function enqueueWorkflowJob(
  jobName: string,
  payload: Record<string, unknown>,
  jobId?: string
): Promise<void> {
  const q = getQueue();
  if (!q) return;
  try {
    await q.add(jobName, payload, jobId ? { jobId } : undefined);
  } catch (err) {
    logger.error({ err, jobName }, 'Failed to enqueue BullMQ job; persisting to failed_jobs table');
    await query(
      `INSERT INTO failed_jobs (queue_name, job_id, job_name, payload, error_message, attempts_made, status)
       VALUES ('insurecore-workflow', $1, $2, $3::jsonb, $4, 0, 'DEAD_LETTER')`,
      [
        jobId ?? `fallback-${Date.now()}`,
        jobName,
        JSON.stringify(payload),
        err instanceof Error ? err.message : 'Queue unavailable',
      ]
    ).catch(() => undefined);
  }
}

export async function closeQueueConnections(): Promise<void> {
  if (workflowQueue) await workflowQueue.close().catch(() => undefined);
  if (redisConn) await redisConn.quit().catch(() => undefined);
}

import http from 'node:http';
import { Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import nodemailer from 'nodemailer';
import { Pool } from 'pg';
import pino from 'pino';

const logger = pino({ base: { service: 'insurecore-worker' } });
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6389';
const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://insurecore_app:change_me_local_pg_password_2026@localhost:5442/insurecore';
const healthPort = Number(process.env.WORKER_HEALTH_PORT ?? 4100);

const pool = new Pool({ connectionString: databaseUrl, max: 5 });
const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });

const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? 'localhost',
  port: Number(process.env.SMTP_PORT ?? 1035),
  secure: false,
});

async function processJob(job: Job): Promise<void> {
  const data = (job.data ?? {}) as Record<string, unknown>;
  logger.info({ jobId: job.id, jobName: job.name }, 'Processing background job');

  if (data.simulateFailure === true) {
    throw new Error('Simulated worker failure for Assessment 15 incident drill');
  }

  if (job.name === 'send-notification') {
    const email = String(data.email ?? 'policyholder@synthetic.insurecore.test');
    const subject = String(data.subject ?? 'InsureCore Policy & Claims Update');
    const message = String(data.message ?? 'Your insurance record has been updated.');
    const correlationId = String(data.correlationId ?? 'worker');

    try {
      await mailer.sendMail({
        from: process.env.SMTP_FROM ?? 'notifications@insurecore.local',
        to: email,
        subject,
        text: message,
      });
    } catch (err) {
      logger.warn({ err, email }, 'Mailpit SMTP unreachable; logging sandbox email to DB');
    }

    await pool.query(
      `INSERT INTO notification_logs (channel, recipient, template, subject, payload, status, correlation_id)
       VALUES ('EMAIL', $1, $2, $3, $4::jsonb, 'SENT', $5)`,
      [email, String(data.template ?? 'GENERIC'), subject, JSON.stringify(data), correlationId]
    );

    if (typeof data.phone === 'string' && data.phone.length > 0) {
      await pool.query(
        `INSERT INTO notification_logs (channel, recipient, template, subject, payload, status, correlation_id)
         VALUES ('SMS', $1, $2, $3, $4::jsonb, 'SENT_SANDBOX', $5)`,
        [data.phone, String(data.template ?? 'GENERIC'), subject, JSON.stringify(data), correlationId]
      );
    }
    return;
  }

  if (job.name === 'scan-document') {
    const documentId = String(data.documentId ?? '');
    if (documentId) {
      await pool.query(
        `UPDATE claim_documents SET scan_status = 'CLEAN' WHERE id = $1 AND scan_status = 'PENDING'`,
        [documentId]
      );
    }
    return;
  }

  logger.info({ jobName: job.name }, 'No-op workflow job completed');
}

const worker = new Worker('insurecore-workflow', processJob, {
  connection,
  concurrency: 4,
});

worker.on('failed', async (job, err) => {
  logger.error({ jobId: job?.id, jobName: job?.name, err: err.message }, 'Job failed');
  if (job && job.attemptsMade >= (job.opts.attempts ?? 3)) {
    await pool
      .query(
        `INSERT INTO failed_jobs (queue_name, job_id, job_name, payload, error_message, attempts_made, status)
         VALUES ('insurecore-workflow', $1, $2, $3::jsonb, $4, $5, 'DEAD_LETTER')`,
        [
          String(job.id ?? 'unknown'),
          job.name,
          JSON.stringify(job.data ?? {}),
          err.message,
          job.attemptsMade,
        ]
      )
      .catch((dbErr) => logger.error({ dbErr }, 'Could not persist dead-letter job'));
  }
});

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'insurecore-worker' }));
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(healthPort, () => {
  logger.info({ healthPort }, 'InsureCore worker started');
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutting down worker gracefully');
  await worker.close();
  await connection.quit();
  await pool.end();
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

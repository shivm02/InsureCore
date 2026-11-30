import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { env } from '../config/env';

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export interface AuditEntry {
  correlationId: string;
  actorId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: unknown;
  afterState?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeAuditLog(
  executor: PoolClient | Pool,
  entry: AuditEntry
): Promise<void> {
  await executor.query(
    `INSERT INTO audit_logs (
       correlation_id, actor_id, actor_role, action,
       entity_type, entity_id, before_state, after_state, ip_address, user_agent
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)`,
    [
      entry.correlationId,
      entry.actorId ?? null,
      entry.actorRole,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.beforeState !== undefined ? JSON.stringify(entry.beforeState) : null,
      entry.afterState !== undefined ? JSON.stringify(entry.afterState) : null,
      entry.ipAddress ?? null,
      entry.userAgent ? entry.userAgent.slice(0, 250) : null,
    ]
  );
}

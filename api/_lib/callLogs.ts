import { getRawSql } from './db.js';

let callTableReady = false;

export async function ensureCallLogsTable(): Promise<void> {
  if (callTableReady) return;
  const sql = getRawSql();
  await sql`
    CREATE TABLE IF NOT EXISTS call_logs (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      conv_id     UUID,
      caller_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      callee_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      call_type   TEXT NOT NULL CHECK (call_type IN ('voice', 'video')),
      status      TEXT NOT NULL CHECK (status IN ('completed', 'missed', 'declined', 'busy', 'no-answer', 'cancelled')),
      duration    INT NOT NULL DEFAULT 0,
      started_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at    TIMESTAMPTZ
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS cl_caller_idx ON call_logs (caller_id, started_at DESC)`.catch(() => {});
  await sql`CREATE INDEX IF NOT EXISTS cl_callee_idx ON call_logs (callee_id, started_at DESC)`.catch(() => {});
  callTableReady = true;
}

export const CALL_MSG_PREFIX = '__NNP_CALL__:';

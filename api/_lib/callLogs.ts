let callTableReady = false;

export async function ensureCallLogsTable(): Promise<void> {
  // Tables/indexes already exist in Neon Postgres; skip DDL on hot path for speed
  if (callTableReady) return;
  callTableReady = true;
}

export const CALL_MSG_PREFIX = '__NNP_CALL__:';

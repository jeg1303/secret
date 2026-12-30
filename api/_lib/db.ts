/**
 * Neon-backed database client.
 *
 * Exposes getDB() with the same .from(table).select/insert/update/delete
 * chained API the Supabase client provided. No handler needs to change.
 */

import postgres from 'postgres';

const DATABASE_URL = process.env.DATABASE_URL!;
if (!DATABASE_URL) console.error('[db] DATABASE_URL is not set');

let _sql: postgres.Sql | null = null;
function getSql(): postgres.Sql {
  if (!_sql) _sql = postgres(DATABASE_URL, { ssl: 'require', max: 10 });
  return _sql;
}

/**
 * Strips Supabase PostgREST join/alias syntax from a column list.
 * e.g. "*, reply_to:reply_to_id(id, content)" → "*"
 *      "id, name, profile:profiles(avatar)" → "id, name"
 */
function stripJoins(columns: string): string {
  if (columns === '*') return '*';
  return columns
    .split(',')
    .map((c) => c.trim())
    .filter((c) => !c.includes('(') && !c.includes(':') || c === '*')
    .join(', ')
    .trim() || '*';
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface DbResult<T> {
  data: T | null;
  error: { message: string } | null;
}

type WhereClause =
  | { type: 'eq';    col: string; val: unknown }
  | { type: 'ilike'; col: string; val: string  }
  | { type: 'in';    col: string; vals: unknown[] }
  | { type: 'or';    raw: string }   // raw PostgREST-style OR string

// ── Query builder ─────────────────────────────────────────────────────────────

class QueryBuilder<T = Record<string, unknown>> {
  private _table      = '';
  private _op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private _columns    = '*';
  private _returning  = '*';
  private _wheres: WhereClause[] = [];
  private _insertData: Record<string, unknown> | null = null;
  private _updateData: Record<string, unknown> | null = null;
  private _orderCol: string | null = null;
  private _orderAsc   = true;
  private _limitVal: number | null = null;
  private _rangeFrom: number | null = null;
  private _rangeTo:   number | null = null;
  private _single     = false;
  private _maybeSingle = false;

  constructor(table: string) { this._table = table; }

  // ── operation setters ──────────────────────────────────────────────────────

  select(columns = '*', _opts?: unknown): this {
    if (this._op === 'insert' || this._op === 'update') {
      this._returning = stripJoins(columns);
    } else {
      this._op = 'select';
      this._columns = stripJoins(columns);
    }
    return this;
  }

  insert(data: Record<string, unknown>): this {
    this._op = 'insert';
    this._insertData = data;
    return this;
  }

  update(data: Record<string, unknown>): this {
    this._op = 'update';
    this._updateData = data;
    return this;
  }

  delete(): this { this._op = 'delete'; return this; }

  // ── filter methods ─────────────────────────────────────────────────────────

  eq(col: string, val: unknown): this {
    this._wheres.push({ type: 'eq', col, val });
    return this;
  }

  in(col: string, vals: unknown[]): this {
    this._wheres.push({ type: 'in', col, vals });
    return this;
  }

  ilike(col: string, val: string): this {
    this._wheres.push({ type: 'ilike', col, val });
    return this;
  }

  /**
   * Accepts the PostgREST OR string format used by all handlers, e.g.:
   *   "participant_a.eq.UUID,participant_b.eq.UUID"
   *   "and(from_id.eq.X,to_id.eq.Y),and(from_id.eq.Y,to_id.eq.X)"
   */
  or(raw: string): this {
    this._wheres.push({ type: 'or', raw });
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }): this {
    this._orderCol = col;
    this._orderAsc = opts?.ascending !== false;
    return this;
  }

  limit(n: number): this { this._limitVal = n; return this; }

  range(from: number, to: number): this {
    this._rangeFrom = from;
    this._rangeTo   = to;
    return this;
  }

  // ── terminal methods ───────────────────────────────────────────────────────

  single(): Promise<DbResult<T>> {
    this._single = true;
    return this._run() as Promise<DbResult<T>>;
  }

  maybeSingle(): Promise<DbResult<T | null>> {
    this._maybeSingle = true;
    return this._run() as Promise<DbResult<T | null>>;
  }

  // Makes the builder thenable so handlers can do: const { data } = await db.from(...)
  then<R>(
    resolve: (v: DbResult<T[]>) => R,
    reject?: (e: unknown) => R,
  ): Promise<R> {
    return (this._run() as Promise<DbResult<T[]>>).then(resolve, reject);
  }

  // ── SQL execution ──────────────────────────────────────────────────────────

  private async _run(): Promise<DbResult<unknown>> {
    const sql = getSql();
    try {
      let rows: T[] = [];
      let count: number | null = null;

      switch (this._op) {
        case 'select': {
          const result = await this._select(sql);
          rows  = result.rows;
          count = result.count;
          break;
        }
        case 'insert': rows = await this._insert(sql); break;
        case 'update': rows = await this._update(sql); break;
        case 'delete': await this._delete(sql);        break;
      }

      if (this._single) {
        if (!rows.length) return { data: null, error: { message: 'No rows found' } };
        return { data: rows[0], error: null };
      }
      if (this._maybeSingle) {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null, count } as DbResult<unknown> & { count: number | null };

    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[db] ${this._op} ${this._table}:`, msg);
      return { data: null, error: { message: msg } };
    }
  }

  private async _select(sql: postgres.Sql): Promise<{ rows: T[]; count: number | null }> {
    const cols  = sql.unsafe(this._columns === '*' ? '*' : this._columns);
    const where = this._where(sql);
    const order = this._orderCol
      ? sql`ORDER BY ${sql(this._orderCol)} ${this._orderAsc ? sql`ASC` : sql`DESC`}`
      : sql``;

    // Use LIMIT/OFFSET for range or plain limit
    let pagination = sql``;
    if (this._rangeFrom !== null && this._rangeTo !== null) {
      const limit  = this._rangeTo - this._rangeFrom + 1;
      const offset = this._rangeFrom;
      pagination = sql`LIMIT ${limit} OFFSET ${offset}`;
    } else if (this._limitVal != null) {
      pagination = sql`LIMIT ${this._limitVal}`;
    }

    // Get total count when range is used (mimics Supabase count:'exact')
    let count: number | null = null;
    if (this._rangeFrom !== null) {
      const countResult = where
        ? await sql`SELECT COUNT(*)::int AS n FROM ${sql(this._table)} WHERE ${where}`
        : await sql`SELECT COUNT(*)::int AS n FROM ${sql(this._table)}`;
      count = countResult[0]?.n ?? null;
    }

    const rows = where
      ? await sql<T[]>`SELECT ${cols} FROM ${sql(this._table)} WHERE ${where} ${order} ${pagination}`
      : await sql<T[]>`SELECT ${cols} FROM ${sql(this._table)} ${order} ${pagination}`;

    return { rows, count };
  }

  private async _insert(sql: postgres.Sql): Promise<T[]> {
    const ret = sql.unsafe(this._returning === '*' ? '*' : this._returning);
    return sql<T[]>`INSERT INTO ${sql(this._table)} ${sql(this._insertData!)} RETURNING ${ret}`;
  }

  private async _update(sql: postgres.Sql): Promise<T[]> {
    const where = this._where(sql);
    const ret   = sql.unsafe(this._returning === '*' ? '*' : this._returning);
    // If select() was chained after update(), return rows; otherwise fire-and-forget
    if (this._returning !== '*' || this._single || this._maybeSingle) {
      return where
        ? sql<T[]>`UPDATE ${sql(this._table)} SET ${sql(this._updateData!)} WHERE ${where} RETURNING ${ret}`
        : sql<T[]>`UPDATE ${sql(this._table)} SET ${sql(this._updateData!)} RETURNING ${ret}`;
    }
    if (where) {
      await sql`UPDATE ${sql(this._table)} SET ${sql(this._updateData!)} WHERE ${where}`;
    } else {
      await sql`UPDATE ${sql(this._table)} SET ${sql(this._updateData!)}`;
    }
    return [];
  }

  private async _delete(sql: postgres.Sql): Promise<void> {
    const where = this._where(sql);
    if (where) {
      await sql`DELETE FROM ${sql(this._table)} WHERE ${where}`;
    } else {
      await sql`DELETE FROM ${sql(this._table)}`;
    }
  }

  // ── WHERE clause builder ───────────────────────────────────────────────────

  private _where(sql: postgres.Sql): postgres.PendingQuery<postgres.Row[]> | null {
    const parts: postgres.PendingQuery<postgres.Row[]>[] = [];

    for (const w of this._wheres) {
      if (w.type === 'eq') {
        parts.push(sql`${sql(w.col)} = ${w.val}`);
      } else if (w.type === 'ilike') {
        parts.push(sql`${sql(w.col)} ILIKE ${w.val}`);
      } else if (w.type === 'in') {
        if (!w.vals.length) {
          parts.push(sql`FALSE`);
        } else {
          parts.push(sql`${sql(w.col)} = ANY(${w.vals})`);
        }
      } else if (w.type === 'or') {
        parts.push(this._parseOr(sql, w.raw));
      }
    }

    if (!parts.length) return null;
    let result = parts[0];
    for (let i = 1; i < parts.length; i++) result = sql`${result} AND ${parts[i]}`;
    return result;
  }

  /**
   * Parses PostgREST OR strings into SQL fragments.
   *
   * Handles two forms:
   *   Simple:   "col.op.val,col2.op.val2"
   *   Compound: "and(col.op.val,col.op.val),and(col.op.val,col.op.val)"
   */
  private _parseOr(
    sql: postgres.Sql,
    raw: string,
  ): postgres.PendingQuery<postgres.Row[]> {

    // ── compound: and(...),and(...) ────────────────────────────────────────
    if (raw.includes('and(')) {
      const groups = raw.match(/and\(([^)]+)\)/g) ?? [];
      const groupClauses = groups.map((g) => {
        const inner = g.slice(4, -1); // strip "and(" and ")"
        const terms = inner.split(',').map((t) => this._parseTerm(sql, t.trim()));
        return this._joinAnd(sql, terms);
      });
      return this._joinOr(sql, groupClauses);
    }

    // ── simple: col.eq.val,col2.eq.val2 ───────────────────────────────────
    const terms = raw.split(',').map((t) => this._parseTerm(sql, t.trim()));
    return this._joinOr(sql, terms);
  }

  private _parseTerm(
    sql: postgres.Sql,
    term: string,
  ): postgres.PendingQuery<postgres.Row[]> {
    // Format: col.op.val  (val may contain dots, so split on first two only)
    const dot1 = term.indexOf('.');
    const dot2 = term.indexOf('.', dot1 + 1);
    const col = term.slice(0, dot1);
    const op  = term.slice(dot1 + 1, dot2);
    const val = term.slice(dot2 + 1);

    switch (op) {
      case 'eq':   return sql`${sql(col)} = ${val}`;
      case 'neq':  return sql`${sql(col)} != ${val}`;
      case 'ilike':return sql`${sql(col)} ILIKE ${val}`;
      case 'like': return sql`${sql(col)} LIKE ${val}`;
      case 'gt':   return sql`${sql(col)} > ${val}`;
      case 'gte':  return sql`${sql(col)} >= ${val}`;
      case 'lt':   return sql`${sql(col)} < ${val}`;
      case 'lte':  return sql`${sql(col)} <= ${val}`;
      default:     return sql`${sql(col)} = ${val}`;
    }
  }

  private _joinAnd(
    sql: postgres.Sql,
    parts: postgres.PendingQuery<postgres.Row[]>[],
  ): postgres.PendingQuery<postgres.Row[]> {
    let r = parts[0];
    for (let i = 1; i < parts.length; i++) r = sql`${r} AND ${parts[i]}`;
    return r;
  }

  private _joinOr(
    sql: postgres.Sql,
    parts: postgres.PendingQuery<postgres.Row[]>[],
  ): postgres.PendingQuery<postgres.Row[]> {
    if (parts.length === 1) return parts[0];
    let r = parts[0];
    for (let i = 1; i < parts.length; i++) r = sql`${r} OR ${parts[i]}`;
    return sql`(${r})`;
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

interface DbClient {
  from<T = Record<string, unknown>>(table: string): QueryBuilder<T>;
}

let _client: DbClient | null = null;

export function getDB(): DbClient {
  if (!_client) {
    _client = { from: <T>(table: string) => new QueryBuilder<T>(table) };
  }
  return _client;
}

/**
 * Neon-backed database client.
 * Exposes getDB() with a Supabase-compatible chained query API.
 */

import postgres from 'postgres';

const DATABASE_URL = process.env.DATABASE_URL!;
if (!DATABASE_URL) console.error('[db] DATABASE_URL is not set');

let _sql: postgres.Sql | null = null;
function getSql(): postgres.Sql {
  if (!_sql) _sql = postgres(DATABASE_URL, { ssl: 'require', max: 10 });
  return _sql;
}

/** Strip Supabase join syntax: "*, reply_to:reply_to_id(id)" → "*" */
function stripJoins(columns: string): string {
  if (columns === '*') return '*';
  const parts = columns
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c === '*' || (!c.includes('(') && !c.includes(':')));
  return parts.length ? parts.join(', ') : '*';
}

// ── Result type ───────────────────────────────────────────────────────────────

export interface DbResult<T> {
  data: T | null;
  error: { message: string } | null;
  count?: number | null;
}

type WhereClause =
  | { type: 'eq' | 'neq'; col: string; val: unknown }
  | { type: 'ilike';        col: string; val: string }
  | { type: 'in';           col: string; vals: unknown[] }
  | { type: 'or';           raw: string };

// ── Query builder ─────────────────────────────────────────────────────────────

class QueryBuilder<T extends Record<string, unknown> = Record<string, unknown>> {
  private _table      = '';
  private _op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private _columns    = '*';
  private _returning  = '*';
  private _wheres: WhereClause[] = [];
  private _insertData: Record<string, unknown> | Record<string, unknown>[] | null = null;
  private _updateData: Record<string, unknown> | null = null;
  private _orderCol: string | null = null;
  private _orderAsc   = true;
  private _limitVal: number | null = null;
  private _rangeFrom: number | null = null;
  private _rangeTo:   number | null = null;
  private _single      = false;
  private _maybeSingle = false;

  constructor(table: string) { this._table = table; }

  // ── operations ─────────────────────────────────────────────────────────────

  select(columns = '*', _opts?: unknown): this {
    if (this._op === 'insert' || this._op === 'update') {
      this._returning = stripJoins(columns);
    } else {
      this._op = 'select';
      this._columns = stripJoins(columns);
    }
    return this;
  }

  insert(data: Record<string, unknown> | Record<string, unknown>[]): this {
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

  // ── filters ────────────────────────────────────────────────────────────────

  eq(col: string, val: unknown): this {
    this._wheres.push({ type: 'eq', col, val });
    return this;
  }

  neq(col: string, val: unknown): this {
    this._wheres.push({ type: 'neq', col, val });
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

  // ── terminals ──────────────────────────────────────────────────────────────

  single(): Promise<DbResult<T>> {
    this._single = true;
    return this._run() as Promise<DbResult<T>>;
  }

  maybeSingle(): Promise<DbResult<T | null>> {
    this._maybeSingle = true;
    return this._run() as Promise<DbResult<T | null>>;
  }

  then<R>(
    resolve: (v: DbResult<T[]>) => R,
    reject?: (e: unknown) => R,
  ): Promise<R> {
    return (this._run() as Promise<DbResult<T[]>>).then(resolve, reject);
  }

  // ── execution ──────────────────────────────────────────────────────────────

  private async _run(): Promise<DbResult<unknown>> {
    const sql = getSql();
    try {
      let rows: Record<string, unknown>[] = [];
      let count: number | null = null;

      if (this._op === 'select') {
        const r = await this._execSelect(sql);
        rows  = r.rows;
        count = r.count;
      } else if (this._op === 'insert') {
        rows = await this._execInsert(sql);
      } else if (this._op === 'update') {
        rows = await this._execUpdate(sql);
      } else {
        await this._execDelete(sql);
      }

      if (this._single) {
        if (!rows.length) return { data: null, error: { message: 'No rows found' } };
        return { data: rows[0] as T, error: null };
      }
      if (this._maybeSingle) {
        return { data: (rows[0] ?? null) as T | null, error: null };
      }
      return { data: rows as T[], error: null, count };

    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[db] ${this._op} ${this._table}:`, msg);
      return { data: null, error: { message: msg } };
    }
  }

  private async _execSelect(
    sql: postgres.Sql,
  ): Promise<{ rows: Record<string, unknown>[]; count: number | null }> {
    const cols  = sql.unsafe(this._columns === '*' ? '*' : this._columns);
    const where = this._buildWhere(sql);
    const order = this._orderCol
      ? sql`ORDER BY ${sql(this._orderCol)} ${this._orderAsc ? sql`ASC` : sql`DESC`}`
      : sql``;

    let pagination = sql``;
    if (this._rangeFrom !== null && this._rangeTo !== null) {
      const lim = this._rangeTo - this._rangeFrom + 1;
      const off = this._rangeFrom;
      pagination = sql`LIMIT ${lim} OFFSET ${off}`;
    } else if (this._limitVal != null) {
      pagination = sql`LIMIT ${this._limitVal}`;
    }

    let count: number | null = null;
    if (this._rangeFrom !== null) {
      const cr = where
        ? await sql`SELECT COUNT(*)::int AS n FROM ${sql(this._table)} WHERE ${where}`
        : await sql`SELECT COUNT(*)::int AS n FROM ${sql(this._table)}`;
      count = (cr[0]?.n as number) ?? null;
    }

    const rows = where
      ? await sql`SELECT ${cols} FROM ${sql(this._table)} WHERE ${where} ${order} ${pagination}`
      : await sql`SELECT ${cols} FROM ${sql(this._table)} ${order} ${pagination}`;

    return { rows: rows as Record<string, unknown>[], count };
  }

  private async _execInsert(sql: postgres.Sql): Promise<Record<string, unknown>[]> {
    const ret  = sql.unsafe(this._returning === '*' ? '*' : this._returning);
    const data = this._insertData!;
    // Support both single object and array
    if (Array.isArray(data)) {
      if (data.length === 0) return [];
      const rows = await sql`INSERT INTO ${sql(this._table)} ${sql(data)} RETURNING ${ret}`;
      return rows as Record<string, unknown>[];
    }
    const rows = await sql`INSERT INTO ${sql(this._table)} ${sql(data)} RETURNING ${ret}`;
    return rows as Record<string, unknown>[];
  }

  private async _execUpdate(sql: postgres.Sql): Promise<Record<string, unknown>[]> {
    const where = this._buildWhere(sql);
    const ret   = sql.unsafe(this._returning === '*' ? '*' : this._returning);
    const needReturn = this._returning !== '*' || this._single || this._maybeSingle;

    if (needReturn) {
      const rows = where
        ? await sql`UPDATE ${sql(this._table)} SET ${sql(this._updateData!)} WHERE ${where} RETURNING ${ret}`
        : await sql`UPDATE ${sql(this._table)} SET ${sql(this._updateData!)} RETURNING ${ret}`;
      return rows as Record<string, unknown>[];
    }
    if (where) {
      await sql`UPDATE ${sql(this._table)} SET ${sql(this._updateData!)} WHERE ${where}`;
    } else {
      await sql`UPDATE ${sql(this._table)} SET ${sql(this._updateData!)}`;
    }
    return [];
  }

  private async _execDelete(sql: postgres.Sql): Promise<void> {
    const where = this._buildWhere(sql);
    if (where) {
      await sql`DELETE FROM ${sql(this._table)} WHERE ${where}`;
    } else {
      await sql`DELETE FROM ${sql(this._table)}`;
    }
  }

  // ── WHERE builder ──────────────────────────────────────────────────────────

  private _buildWhere(sql: postgres.Sql): postgres.PendingQuery<postgres.Row[]> | null {
    const parts: postgres.PendingQuery<postgres.Row[]>[] = [];

    for (const w of this._wheres) {
      if (w.type === 'eq')    parts.push(sql`${sql(w.col)} = ${w.val as string}`);
      else if (w.type === 'neq')   parts.push(sql`${sql(w.col)} != ${w.val as string}`);
      else if (w.type === 'ilike') parts.push(sql`${sql(w.col)} ILIKE ${w.val}`);
      else if (w.type === 'in') {
        if (!w.vals.length) parts.push(sql`FALSE`);
        else                parts.push(sql`${sql(w.col)} = ANY(${w.vals as string[]})`);
      } else if (w.type === 'or') {
        parts.push(this._parseOr(sql, w.raw));
      }
    }

    if (!parts.length) return null;
    let result = parts[0];
    for (let i = 1; i < parts.length; i++) result = sql`${result} AND ${parts[i]}`;
    return result;
  }

  private _parseOr(sql: postgres.Sql, raw: string): postgres.PendingQuery<postgres.Row[]> {
    if (raw.includes('and(')) {
      const groups = raw.match(/and\(([^)]+)\)/g) ?? [];
      const clauses = groups.map((g) => {
        const terms = g.slice(4, -1).split(',').map((t) => this._parseTerm(sql, t.trim()));
        return this._joinAnd(sql, terms);
      });
      return this._joinOr(sql, clauses);
    }
    const terms = raw.split(',').map((t) => this._parseTerm(sql, t.trim()));
    return this._joinOr(sql, terms);
  }

  private _parseTerm(sql: postgres.Sql, term: string): postgres.PendingQuery<postgres.Row[]> {
    const d1  = term.indexOf('.');
    const d2  = term.indexOf('.', d1 + 1);
    const col = term.slice(0, d1);
    const op  = term.slice(d1 + 1, d2);
    const val = term.slice(d2 + 1);
    switch (op) {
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

  private _joinAnd(sql: postgres.Sql, parts: postgres.PendingQuery<postgres.Row[]>[]): postgres.PendingQuery<postgres.Row[]> {
    let r = parts[0];
    for (let i = 1; i < parts.length; i++) r = sql`${r} AND ${parts[i]}`;
    return r;
  }

  private _joinOr(sql: postgres.Sql, parts: postgres.PendingQuery<postgres.Row[]>[]): postgres.PendingQuery<postgres.Row[]> {
    if (parts.length === 1) return parts[0];
    let r = parts[0];
    for (let i = 1; i < parts.length; i++) r = sql`${r} OR ${parts[i]}`;
    return sql`(${r})`;
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

interface DbClient {
  from<T extends Record<string, unknown> = Record<string, unknown>>(table: string): QueryBuilder<T>;
}

let _client: DbClient | null = null;

export function getDB(): DbClient {
  if (!_client) {
    _client = { from: <T extends Record<string, unknown>>(table: string) => new QueryBuilder<T>(table) };
  }
  return _client;
}

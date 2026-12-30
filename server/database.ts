import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { isDate, STAGES, TARGETS, transition, TODAY, type Order, type History, type Stage } from './domain';

const require = createRequire(import.meta.url);
export class StoreError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
const columns = 'reference, email, service, receivedAt, stage, stageSince, neededBy, heldFrom, holdReason';
const placeholders = '?, ?, ?, ?, ?, ?, ?, ?, ?';
function normalizedStage(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase().replace(/[\s-]+/g, '_') : '';
}
export function parseOrder(value: unknown): Order {
  if (!value || typeof value !== 'object') throw new Error('Expected an order object.');
  const v = value as Record<string, unknown>;
  const reference = typeof v.reference === 'string' ? v.reference.trim().toUpperCase() : '';
  const email = typeof v.email === 'string' ? v.email.trim().toLowerCase() : '';
  const service = normalizedStage(v.service);
  const stage = normalizedStage(v.stage);
  const heldFrom = normalizedStage(v.heldFrom);
  const reason = typeof v.holdReason === 'string' ? v.holdReason.trim() : '';
  if (!/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(reference)) throw new Error('Invalid reference.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid email.');
  if (!(service in TARGETS) || ![...STAGES, 'ON_HOLD'].includes(stage)) throw new Error('Invalid service or stage.');
  if (!isDate(v.receivedAt) || !isDate(v.stageSince) || (v.neededBy != null && !isDate(v.neededBy))) throw new Error('Invalid date.');
  if (v.stageSince < v.receivedAt) throw new Error('Stage date precedes receipt.');
  if (stage === 'ON_HOLD' && (!STAGES.slice(0, 4).includes(heldFrom as Stage) || !reason || reason.length > 500))
    throw new Error('Held orders need a prior stage and reason.');
  return { reference, email, service: service as Order['service'], receivedAt: v.receivedAt,
    stage: stage as Order['stage'], stageSince: v.stageSince, neededBy: v.neededBy as string | null ?? null,
    heldFrom: stage === 'ON_HOLD' ? heldFrom as Stage : null, holdReason: stage === 'ON_HOLD' ? reason : null };
}
export class OrderStore {
  constructor(private db: Database, private file?: string) {}
  private rows<T>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const result: T[] = [];
      while (stmt.step()) result.push(stmt.getAsObject() as T);
      return result;
    } finally { stmt.free(); }
  }
  private persist() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const temp = this.file + '.tmp';
    const bytes = Buffer.from(this.db.export());
    writeFileSync(temp, bytes);
    // Windows cannot always replace an existing file with rename, and OneDrive can lock it.
    try { renameSync(temp, this.file); }
    catch {
      try { writeFileSync(this.file, bytes); }
      catch (error) {
        try { unlinkSync(temp); } catch { /* The temporary copy is cleaned up by the next save. */ }
        throw error;
      }
      try { unlinkSync(temp); } catch { /* The destination already has the saved bytes. */ }
    }
  }
  initialize() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS orders (
        reference TEXT PRIMARY KEY, email TEXT NOT NULL, service TEXT NOT NULL,
        receivedAt TEXT NOT NULL, stage TEXT NOT NULL, stageSince TEXT NOT NULL,
        neededBy TEXT, heldFrom TEXT, holdReason TEXT
      );
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL REFERENCES orders(reference),
        action TEXT NOT NULL, detail TEXT NOT NULL, actor TEXT NOT NULL, changedAt TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS history_reference ON history(reference);
    `);
  }
  seed(input: unknown): { inserted: number; skipped: string[] } {
    if (!Array.isArray(input)) throw new Error('Seed must be a JSON array.');
    const skipped: string[] = [];
    let inserted = 0;
    this.db.run('BEGIN');
    try {
      input.forEach((value, i) => {
        try {
          const o = parseOrder(value);
          if (this.get(o.reference)) throw new Error('Duplicate reference.');
          this.db.run(`INSERT INTO orders (${columns}) VALUES (${placeholders})`,
            [o.reference, o.email, o.service, o.receivedAt, o.stage, o.stageSince, o.neededBy, o.heldFrom, o.holdReason]);
          inserted++;
        } catch (error) { skipped.push(`Row ${i + 1}: ${(error as Error).message}`); }
      });
      this.db.run('COMMIT');
    } catch (error) { this.db.run('ROLLBACK'); throw error; }
    this.persist();
    return { inserted, skipped };
  }
  all(): Order[] { return this.rows<Order>(`SELECT ${columns} FROM orders ORDER BY reference`); }
  get(reference: string): Order | undefined {
    return this.rows<Order>(`SELECT ${columns} FROM orders WHERE reference = ?`, [reference])[0];
  }
  history(reference: string): History[] {
    return this.rows<History>('SELECT * FROM history WHERE reference = ? ORDER BY id DESC', [reference]);
  }
  change(reference: string, action: string, actor: unknown, reason?: string): Order {
    reference = reference.trim().toUpperCase();
    if (typeof actor !== 'string' || !actor.trim() || actor.trim().length > 80) throw new Error('Enter a name of 1–80 characters.');
    const previous = this.get(reference);
    if (!previous) throw new StoreError('Order not found.', 404);
    const { order, detail } = transition(previous, action, reason);
    order.stageSince = TODAY < order.receivedAt ? order.receivedAt : TODAY;
    this.db.run('BEGIN');
    let historyId = 0;
    try {
      this.db.run('UPDATE orders SET stage = ?, stageSince = ?, heldFrom = ?, holdReason = ? WHERE reference = ?',
        [order.stage, order.stageSince, order.heldFrom, order.holdReason, reference]);
      this.db.run('INSERT INTO history (reference, action, detail, actor, changedAt) VALUES (?, ?, ?, ?, ?)',
        [reference, action, detail, actor.trim(), new Date().toISOString()]);
      historyId = Number(this.rows<{ id: number }>('SELECT last_insert_rowid() AS id')[0]?.id || 0);
      this.db.run('COMMIT');
    } catch (error) { this.db.run('ROLLBACK'); throw error; }
    try { this.persist(); }
    catch (error) {
      // The file still has the previous order, so undo the memory change before reporting failure.
      this.db.run('BEGIN');
      try {
        this.db.run('UPDATE orders SET stage = ?, stageSince = ?, heldFrom = ?, holdReason = ? WHERE reference = ?',
          [previous.stage, previous.stageSince, previous.heldFrom, previous.holdReason, reference]);
        if (historyId) this.db.run('DELETE FROM history WHERE id = ?', [historyId]);
        this.db.run('COMMIT');
      } catch { this.db.run('ROLLBACK'); }
      throw error;
    }
    return order;
  }
  close() { this.db.close(); }
}
export async function openStore(file?: string): Promise<OrderStore> {
  const SQL = await initSqlJs({ locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm') });
  const db = new SQL.Database(file && existsSync(file) ? readFileSync(file) : undefined);
  const store = new OrderStore(db, file);
  store.initialize();
  return store;
}
export function loadSeed(store: OrderStore, path = resolve('data/orders.json')) {
  return store.seed(JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')));
}

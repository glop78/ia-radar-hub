import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '../../cloudflare/src/types';

interface Stmt {
  bind(...params: unknown[]): Stmt;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: true; meta: Record<string, unknown> }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: true; meta: { changes: number } }>;
}

/**
 * Adapte `node:sqlite` (SQLite réel, FTS5 inclus) à l'interface D1 utilisée par le worker.
 * Permet de tester les routes Hono contre la vraie migration 0001_init.sql et les vraies données.
 */
export function createD1(sqlite: DatabaseSync): D1Database {
  const makeStmt = (sql: string): Stmt => {
    let params: unknown[] = [];
    const stmt: Stmt = {
      bind(...p: unknown[]) {
        params = p;
        return stmt;
      },
      async all<T>() {
        const rows = sqlite.prepare(sql).all(...(params as never[]));
        return { results: rows as T[], success: true as const, meta: {} };
      },
      async first<T>() {
        const row = sqlite.prepare(sql).get(...(params as never[]));
        return (row ?? null) as T | null;
      },
      async run() {
        const info = sqlite.prepare(sql).run(...(params as never[]));
        return { success: true as const, meta: { changes: Number(info.changes ?? 0) } };
      },
    };
    return stmt;
  };

  const d1 = {
    prepare: (sql: string) => makeStmt(sql),
    batch: async (statements: Stmt[]) => {
      const out: Array<{ success: true; meta: { changes: number } }> = [];
      sqlite.exec('BEGIN');
      try {
        for (const s of statements) out.push(await s.run());
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
      return out;
    },
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    dump: async () => new ArrayBuffer(0),
  };
  return d1 as unknown as D1Database;
}

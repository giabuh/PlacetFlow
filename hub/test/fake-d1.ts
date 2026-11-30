// SPDX-License-Identifier: Apache-2.0
// The slice of the D1 API the hub uses, over node:sqlite, with the real migration applied.
import type { D1Database, D1PreparedStatement, D1Result } from '@cloudflare/workers-types'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readFileSync } from 'node:fs'

type FakeStatement = {
  bind: (...a: SQLInputValue[]) => FakeStatement
  first: () => Promise<Record<string, unknown> | null>
  all: () => Promise<{ results: Record<string, unknown>[] }>
  run: () => Promise<{ meta: { changes: number } }>
}

export function fakeD1(): D1Database {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'))
  const stmt = (sql: string, args: SQLInputValue[] = []): FakeStatement => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  })
  return {
    prepare: (sql: string) => stmt(sql),
    async batch(list: D1PreparedStatement[]) {
      db.exec('BEGIN')
      try { const out: D1Result<unknown>[] = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out } catch (e) { db.exec('ROLLBACK'); throw e }
    },
  } as unknown as D1Database
}

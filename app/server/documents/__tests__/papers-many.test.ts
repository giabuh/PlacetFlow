// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { papersOf } from '../papers.ts'

// The gateway refuses an address longer than 8 KB, and a refused read would show a revoked paper as one that still counts.
test('papersOf reads the papers of many requests without an address the gateway refuses', async () => {
  const pids = Array.from({ length: 450 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)
  const asked = (path: string, column: string) => new RegExp(column + '=in\\.\\(([^)]*)\\)').exec(path)![1]!.split(',')
  let longest = 0
  const gw = async (_token: string, path: string) => {
    longest = Math.max(longest, path.length)
    if (path.startsWith('/data/documents?')) return asked(path, 'process_instance_id').flatMap((pid) => [
      { id: 'd' + pid.slice(1), process_instance_id: pid, issued_at: '2026-12-01T00:00:00Z', replaces: null }])
    return asked(path, 'document_id').map((id) => ({ document_id: id, kind: 'thu-hoi', reason: 'Sai: nhầm tên', at: '2026-12-02T00:00:00Z' }))
  }
  const papers = await papersOf(gw as unknown as Parameters<typeof papersOf>[0], 'svc', pids)
  assert.ok(longest < 6000, `longest address: ${longest}`)
  assert.equal(papers.size, pids.length)
  assert.ok([...papers.values()].every((p) => p.length === 1 && p[0]!.revoked?.reason === 'Sai: nhầm tên'))
})

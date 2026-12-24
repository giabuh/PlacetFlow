// SPDX-License-Identifier: Apache-2.0
// The list of issued papers names what each was asked for, to whoever may read that in the case.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import type { DocumentsListResponse } from '../types.ts'
import { KEY, OPEN_DEF, RULED_DEF, SECRET, definitionOfPath, xmlOf } from '../../../test/support/read-rules.ts'

const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`
const row = (n: number) => ({ id: id(n), process_key: KEY, doc_type: KEY, issuer_group: 'nhom-kiem', status: 'hop-le', issued_at: '2026-12-01T00:00:00Z' })

async function titles(t: TestContext, { roles = ['nhom-kiem'], definition = OPEN_DEF, down = false } = {}) {
  const app = await buildApp({ logger: false, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async () => ({ username: 'an', roles, name: 'an', token: 'user' }) as AuthUser,
    gw: async (_t: string, path: string, opts: GwOptions = {}) => {
      if (opts.raw) return xmlOf(definitionOfPath(path), {})
      if (path.startsWith('/data/document_list')) return [row(1), row(2)]
      if (path.startsWith('/data/documents?')) return [1, 2].map((n) => ({ id: id(n), process_instance_id: 'p' + n }))
      if (path === '/workflow/query/historic-process-instances') {
        if (down) throw new Error('engine down')
        return { data: [1, 2].map((n) => ({ id: 'p' + n, processDefinitionId: definition, variables: [{ name: 'title', value: n === 1 ? SECRET : ' ' }, { name: 'initiator', value: 'nguoi-gui' }] })) }
      }
      if (path.startsWith('/workflow/repository/')) return { data: [] }
      return []
    } } as unknown as AppDeps)
  t.after(() => app.close())
  const res = await app.inject({ url: '/api/documents', headers: { authorization: 'Bearer x' } })
  assert.equal(res.statusCode, 200, res.body)
  return (res.json() as DocumentsListResponse).map((d) => d.title)
}

test('a paper carries the title of its request, for whoever may read it in the case', async (t) => {
  assert.deepEqual(await titles(t), [SECRET, null])
  assert.deepEqual(await titles(t, { definition: RULED_DEF }), [null, null], 'a step that may not read the title')
  assert.deepEqual(await titles(t, { definition: RULED_DEF, roles: ['ban-giam-doc'] }), [null, null], 'the leadership lists every paper, and still reads no hidden title')
  assert.deepEqual(await titles(t, { definition: RULED_DEF, roles: ['nhom-ky'] }), [SECRET, null])
})

test('the list still reads when the requests do not', async (t) => {
  assert.deepEqual(await titles(t, { down: true }), [null, null])
})

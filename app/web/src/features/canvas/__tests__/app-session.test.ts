// SPDX-License-Identifier: Apache-2.0
// What an administrator confirms is what is released, and a session finds its way back when another tab or a lost answer moved
// the application on. The server is a small model of routes.ts: save, impact and publish refuse another revision or base.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computed, shallowRef } from 'vue'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import { selectApp, type AppDraft } from '../../../../../server/studio/generic.ts'
import type { ApiOptions } from '../../../core/api.ts'
import { appClient } from '../model/app-release.ts'
import { useAppSession } from '../model/app-session.ts'
import { graphFromTemplate } from '../model/app-workspace.ts'
import { createGraphState } from '../model/graph-state.ts'

const ID = '0a1b2c3d-0000-4000-8000-000000000000'
type Body = { revision: number; base: number | null; scope: 'all' | 'page' | 'auto'; target: number; source: AppDraft; graph: AppDraft['graph']; slug: string; version: string }
type Release = { revision: number; scope: string; source: AppDraft }
const copy = <X>(x: X): X => JSON.parse(JSON.stringify(x))
const error = (message: string, status?: number) => Object.assign(new Error(message), { status })

function server() {
  const db = { revision: 0, active: null as number | null, source: null as AppDraft | null, releases: [] as Release[] }
  const calls: string[] = []
  let lose = ''
  let gate: Promise<void> | undefined
  const row = () => copy({ id: ID, revision: db.revision, active: db.active, source: db.source })
  const released = () => db.releases.find((r) => r.revision === db.active)?.source ?? null
  const api = async (path: string, options?: ApiOptions) => {
    const op = path.split('/')[4] ?? (options ? 'create' : 'open')
    const b = copy(options?.body ?? {}) as Body
    calls.push(op)
    if (op === 'open') return row()
    if (op === 'create') { db.revision = 1; db.source = { kind: 'app', graph: b.graph, slug: b.slug, version: b.version }; return row() }
    if (op === 'releases') return copy({ revision: db.revision, active: db.active, pending: null, releases: [...db.releases].reverse() })
    if (op === 'save') await gate
    if (b.revision !== db.revision || b.base !== db.active) throw error('Bản nháp đã thay đổi.', 409)
    if (op === 'impact' && JSON.stringify(b.source) !== JSON.stringify(db.source)) throw error('Nội dung khác bản nháp đã lưu.', 409)
    const act = () => {
      if (op === 'save') { db.source = b.source; db.revision++; return row() }
      if (op === 'rollback') { db.active = b.target; db.revision++; return { active: db.active, revision: db.revision } }
      const { source, scope } = selectApp(op === 'impact' ? b.source : db.source, released(), b.scope)
      if (op === 'impact') return { findings: [{ level: 'automatic', code: 'seen', message: source.graph.process.name }], blocked: false, active: db.active, scope, groups: {} }
      if (db.active === db.revision) throw error('Bản nháp đã thay đổi.', 409)
      db.releases.push({ revision: db.revision, scope, source: copy(source) })
      db.active = db.revision
      return { active: db.active }
    }
    const answer = act()
    if (lose === op) { lose = ''; throw error('Mất kết nối') }
    return copy(answer)
  }
  return { db, calls, api, lose: (op: string) => { lose = op }, hold: () => { let open = () => {}; gate = new Promise((resolve) => { open = resolve }); return () => { gate = undefined; open() } } }
}

function tab(on: ReturnType<typeof server>) {
  const store = createGraphState({ graph: graphFromTemplate(applicationTemplates.find((a) => a.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho']) })
  const state = shallowRef(store.get())
  store.onChange((now) => { state.value = now })
  const said: string[] = []
  const session = useAppSession({ client: appClient(on.api as never), graph: computed(() => state.value.graph), store, attached() {}, released(text) { said.push(text) },
    run: async (_label, work) => { await work() } })
  return { session, said, name: (value: string) => store.dispatch([{ op: 'setProcess', path: 'process.name', value }]), shown: () => session.report.value?.findings[0].message, now: () => state.value.graph.process.name,
    async open() { store.replace({ graph: await session.load(ID) }) } }
}
async function published() {
  const on = server()
  const a = tab(on)
  a.name('Bản A')
  await a.session.review()
  await a.session.publish()
  assert.equal(on.db.active, 1)
  return { on, a }
}

test('an edit made while the review saves is neither shown nor released', async () => {
  const on = server()
  const a = tab(on)
  a.name('Bản A')
  await a.session.save()
  a.name('Bản B')
  const open = on.hold()
  const reviewing = a.session.review()
  a.name('Bản C')
  open()
  await reviewing
  assert.equal(a.shown(), 'Bản B')
  await a.session.setScope('all')
  assert.equal(a.shown(), 'Bản B')
  await a.session.publish()
  assert.equal(on.db.releases[0].source.graph.process.name, 'Bản B')
  assert.deepEqual([a.now(), a.session.dirty.value], ['Bản C', true])
})

test('a save goes through after another tab published the same draft', async () => {
  const on = server()
  const a = tab(on)
  a.name('Bản A')
  await a.session.save()
  const b = tab(on)
  await b.open()
  await a.session.review()
  await a.session.publish()
  b.name('Việc của thẻ B')
  await b.session.save()
  assert.deepEqual([b.session.error.value, b.session.stale.value, b.session.dirty.value], ['', null, false])
  assert.deepEqual([on.db.revision, on.db.source!.graph.process.name], [2, 'Việc của thẻ B'])
})

test('a publication confirmed on an old release is checked again before anything is released', async () => {
  const { on, a } = await published()
  a.name('Bản mới')
  await a.session.review()
  on.db.releases.push({ revision: 2, scope: 'page', source: copy(on.db.releases[0].source) })
  on.db.active = 2
  await a.session.publish()
  assert.equal(on.db.releases.length, 2, 'nothing is released without a new confirmation')
  assert.equal(a.session.report.value!.active, 2)
  assert.match(a.session.dialogError.value, /vừa .*ở nơi khác/)
  await a.session.publish()
  assert.deepEqual([on.db.active, a.session.report.value, a.session.dialogError.value], [3, null, ''])
})

test('a publication whose answer was lost is recognised as done', async () => {
  const on = server()
  const a = tab(on)
  await a.session.review()
  on.lose('publish')
  await a.session.publish()
  assert.deepEqual([a.session.report.value, a.session.dialogError.value, a.said, on.db.releases.length], [null, '', ['Bản 1 đang được dùng.'], 1])
  a.name('Bản sau')
  await a.session.save()
  assert.deepEqual([a.session.error.value, on.db.revision], ['', 2])
})

test('a save whose answer was lost is not taken for the work of somebody else', async () => {
  const on = server()
  const a = tab(on)
  await a.session.save()
  a.name('Bản B')
  on.lose('save')
  await a.session.save()
  assert.deepEqual([a.session.stale.value, a.session.error.value, a.session.dirty.value, on.db.revision], [null, '', false, 2])
})

test('a return to an earlier release in another tab changes no draft, so nothing has to be chosen', async () => {
  const { on, a } = await published()
  a.name('Bản hai')
  await a.session.review()
  await a.session.publish()
  const b = tab(on)
  await b.open()
  await a.session.change('rollback', 1)
  b.name('Bản ba')
  await b.session.save()
  assert.deepEqual([b.session.stale.value, b.session.error.value, on.db.source!.graph.process.name], [null, '', 'Bản ba'])
  await b.session.openHistory()
  on.lose('rollback')
  await b.session.change('rollback', 2)
  assert.deepEqual([b.session.dialogError.value, on.db.active, b.said.at(-1)], ['', 2, 'Bản 2 đang được dùng.'])
})

test('a draft saved elsewhere still asks, also when the edits began on an older revision', async () => {
  const on = server()
  const a = tab(on)
  await a.session.save()
  const b = tab(on)
  await b.open()
  a.name('Của A')
  await a.session.save()
  b.name('Của B')
  await b.session.save()
  assert.equal(b.session.stale.value!.row.revision, 2)
  await b.session.keepMine()
  assert.equal(on.db.source!.graph.process.name, 'Của B')
  const c = tab(on)
  await c.open()
  c.session.rebase(1)
  c.name('Bản nháp cũ')
  await c.session.save()
  assert.equal(c.session.stale.value!.row.revision, 3)
  assert.equal(on.db.source!.graph.process.name, 'Của B')
})

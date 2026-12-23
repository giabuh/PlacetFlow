// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RUN } from '../../../core/run.ts'
import { apiError } from '../../../core/api-error.ts'
import { parseRoute } from '../../../core/router.ts'
import { toasts } from '../../../ui/toast.ts'
import { startFrom } from '../start.ts'

const field = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, type: 'string', required: false, readable: true, writable: true, ...over })
const FIELDS = [field('title', 'Tên'), field('ma', 'Mã khách'), field('hoTen', 'Họ tên'), field('loai', 'Loại', { type: 'enum', enumValues: [{ id: 'k1', name: 'Mới' }, { id: 'k2', name: 'Cũ' }] })]
const BOOK = { register: 'so-1', code: 'ma', fields: ['hoTen', 'loai'] }
type Body = { processId: string; code?: string; requestId?: string; values?: Record<string, unknown>; fields?: Record<string, unknown> }
type Reply = (path: string, body: Body) => unknown
// Each test uses its own process key: an unfinished form is kept for the whole browser tab.
async function open(key: string, reply: Reply = () => ({}), props: Record<string, unknown> = {}) {
  const sent: { path: string; body: Body }[] = []
  const went: string[] = []
  const typed: Record<string, string>[] = []
  const process = { id: key + ':1', key, name: 'Xuất kho', fields: FIELDS, steps: [], starters: [], description: '', department: '', document: null, congKhai: null }
  const mount = async () => {
    const m = await mountSfc('features/requests/NewRequest.vue', { processKey: key, processes: [process], loaded: true, busy: '', onValues: (v: Record<string, string>) => { typed.push(v) },
      callApi: async (path: string, o?: { body?: Body }) => { sent.push({ path, body: structuredClone(o?.body) as Body }); return reply(path, o?.body as Body) }, ...props,
      provide: { [NAVIGATE]: (name: string, params = {}) => { went.push(name + ' ' + JSON.stringify(params)) }, [REFRESH]: async () => {}, [RUN]: async (_: string, fn: () => unknown) => { try { await fn() } catch { /* App.vue shows it */ } } } })
    await m.settle()
    return m
  }
  return { mount, process, sent, went, typed }
}
type Page = Awaited<ReturnType<Awaited<ReturnType<typeof open>>['mount']>>
async function type(m: Page, id: string, value: string) {
  const el = m.need('f-' + id)
  el.value = value
  ;(el.props['onUpdate:modelValue'] as (v: string) => void)(value)
  await m.settle()
}
async function leave(m: Page, id: string) {
  const box = m.find((p) => p['data-field'] === id)!
  ;(box.props.onFocusout as () => void)()
  for (let i = 0; i < 4; i++) await m.settle()
}

test('an unfinished form is there again after leaving, and sending it again after a lost answer repeats the same request', async () => {
  let fail = true
  const { mount, sent } = await open('giu', (path) => { if (path === '/requests' && fail) throw apiError(502, { code: 'start-uncertain', message: 'Chưa rõ' }); return {} })
  const first = await mount()
  await type(first, 'hoTen', 'Lê An')
  await first.press('Gửi đề nghị')
  first.unmount()
  const again = await mount()
  assert.equal(again.need('f-hoTen').value, 'Lê An')
  fail = false
  await again.press('Gửi đề nghị')
  await again.settle()
  assert.match(sent[0]!.body.requestId!, /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  assert.equal(sent[1]!.body.requestId, sent[0]!.body.requestId)
  assert.ok(!again.need('f-hoTen').value, 'a form that was sent starts empty')
  await again.press('Gửi đề nghị')
  assert.notEqual(sent[2]!.body.requestId, sent[0]!.body.requestId)
  again.unmount()
})

test('a form whose first try was received with other values links to the list of the sender', async () => {
  let code = 'record-conflict'
  const { mount } = await open('da-nhan', (path) => { if (path === '/requests' && code) throw apiError(409, { code, message: 'Đã nhận' }); return {} })
  const m = await mount()
  const link = () => m.find((p) => p.href === '#/de-nghi')
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.ok(link())
  code = 'record-full'
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.ok(!link())
  m.unmount()
})

test('a form started from a record names it, stays editable, sends only its own fields and leads back', async () => {
  const { mount, process, sent, went } = await open('tu-ho-so')
  startFrom(process, { id: '7', title: 'Lô 7', values: { kh: 'Lê An', nhom: 'Cũ' } }, { hoTen: 'kh', loai: 'nhom' }, {}, parseRoute('#/ung-dung/nhap/ho-so/7'))
  const m = await mount()
  assert.ok(m.text.includes('Lô 7') && m.text.includes('Họ tên, Loại'))
  await type(m, 'hoTen', 'Lê Bình')
  await m.press('Quay lại')
  assert.deepEqual(went, ['appCase {"key":"nhap","id":"7"}'])
  await m.press('Gửi đề nghị')
  assert.deepEqual(sent.at(-1)!.body.values, { hoTen: 'Lê Bình', loai: 'k2' })
  m.unmount()
})

test('what is typed is told as it changes, for the page around the form', async () => {
  const { mount, typed } = await open('dang-go')
  const m = await mount()
  await type(m, 'hoTen', 'Lê')
  assert.equal(typed.at(-1)!.hoTen, 'Lê')
  m.unmount()
})

test('leaving the code field shows rows the register already has; one fills the form, or the person goes on', async () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({ code: 'KH-0' + (i + 1), fields: { hoTen: 'Người ' + (i + 1), loai: 'k2' } }))
  const { mount, sent, typed } = await open('so', (path) => path.endsWith('/match') ? rows : {}, { record: BOOK })
  const m = await mount()
  await leave(m, 'ma')
  assert.equal(sent.length, 0, 'nothing to ask about an empty code')
  await type(m, 'hoTen', 'Người')
  await type(m, 'ma', 'kh1')
  await leave(m, 'hoTen')
  assert.equal(sent.length, 0)
  await leave(m, 'ma')
  assert.deepEqual(sent[0], { path: '/registers/so-1/match', body: { processId: 'so:1', code: 'kh1', fields: { hoTen: 'Người' } } })
  assert.ok(m.text.includes('Đã có trong sổ') && m.text.includes('KH-05') && m.text.includes('Cũ') && !m.text.includes('KH-06'))
  await leave(m, 'ma')
  assert.equal(sent.length, 1, 'the same code is asked once')
  const row = m.find((p) => p['data-match'] === 'KH-02')!
  ;(row.props.onClick as () => void)()
  await m.settle()
  assert.deepEqual(typed.at(-1), { hoTen: 'Người 2', ma: 'KH-02', loai: 'k2' })
  assert.ok(!m.text.includes('Đã có trong sổ'))
  await type(m, 'ma', 'kh3')
  await leave(m, 'ma')
  await m.press('Đây là dòng mới')
  assert.equal(m.need('f-ma').value, 'kh3')
  assert.ok(!m.text.includes('Đã có trong sổ'))
  m.unmount()
})

test('a refused or unanswered look-up says nothing and never stops the form from being sent; a late answer is dropped', async () => {
  let answer = (_: unknown) => {}
  const { mount, sent } = await open('so-cham', (path) => { if (!path.endsWith('/match')) return {}; if (sent.length === 1) throw apiError(403, null); return new Promise((r) => { answer = r }) }, { record: BOOK })
  const m = await mount()
  await type(m, 'ma', 'a')
  await leave(m, 'ma')
  assert.ok(!m.text.includes('Đã có trong sổ'))
  await type(m, 'ma', 'b')
  await leave(m, 'ma')
  await m.press('Gửi đề nghị')
  assert.equal(sent.at(-1)!.path, '/requests')
  answer([{ code: 'B', fields: {} }])
  await m.settle()
  assert.ok(!m.text.includes('Đã có trong sổ'))
  m.unmount()
})

test('inside an application the form speaks of its own work, and leaves room for the floating assistant', async () => {
  const { mount } = await open('loi-rieng', () => ({}), { send: 'Xin nghỉ', subject: 'Đơn nghỉ' })
  const m = await mount()
  assert.ok(!m.text.includes('Gửi đề nghị'))
  await type(m, 'title', 'Việc nhà')
  await m.press('Xin nghỉ')
  await m.settle()
  assert.deepEqual([toasts.at(-1)!.title, toasts.at(-1)!.message], ['Đã gửi đơn nghỉ “Việc nhà”', 'Bạn theo dõi ở danh sách.'])
  m.unmount()
})

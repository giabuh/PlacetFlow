// SPDX-License-Identifier: Apache-2.0
// Two start forms at once, slow answers, and values that arrive for a form somebody is already filling.
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RUN } from '../../../core/run.ts'
import { apiError, noAnswer } from '../../../core/api-error.ts'
import { parseRoute } from '../../../core/router.ts'
import { draftOf, newDraft, startFrom } from '../start.ts'
import { forgetForms } from '../keep-forms.ts'

const process = (key: string) => ({ id: key + ':1', key, name: 'Phiếu ' + key, fields: [{ id: 'ten', name: 'Tên', type: 'string', required: false, readable: true, writable: true }], steps: [], starters: [], description: '', department: '', document: null, congKhai: null })
const [a, b] = [process('a'), process('b')]
beforeEach(() => forgetForms())
async function open(key: string, callApi: (path: string, o?: { body?: { requestId: string } }) => Promise<unknown> = async () => ({}), processes = [a, b]) {
  const went: string[] = [], errors: string[] = []
  // The check of the rules has tests of its own (new-request.test.ts).
  const send = async (path: string, o?: { body?: { requestId: string } }) => path === '/agent/preflight' ? null : callApi(path, o)
  const m = await mountSfc('features/requests/NewRequest.vue', { processKey: key, processes, loaded: true, busy: '', callApi: send,
    provide: { [NAVIGATE]: (name: string, params = {}) => { went.push(name + ' ' + JSON.stringify(params)) }, [REFRESH]: async () => {}, [RUN]: async (_: string, fn: () => unknown) => { try { await fn() } catch (e) { errors.push((e as Error).message) } } } })
  const settle = async () => { for (let i = 0; i < 6; i++) await m.settle() }
  await settle()
  return { m, went, errors, settle }
}
const back = parseRoute('#/ung-dung/nhap/ho-so/2')

test('an answer that comes after the form was left clears only the form that was sent, and moves nobody', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'A'
  newDraft(b)
  draftOf('b')!.values.ten = 'B đang gõ'
  const first = draftOf('a')!.requestId
  let answer = (_: unknown) => {}
  const { m, went, settle } = await open('a', () => new Promise((r) => { answer = r }))
  await m.press('Gửi đề nghị')
  m.unmount()
  const other = await open('b')
  answer({})
  await settle()
  assert.deepEqual([{ ...draftOf('a')!.values }, draftOf('a')!.requestId === first], [{}, false])
  assert.equal(other.m.need('f-ten').value, 'B đang gõ')
  assert.deepEqual(went, [])
  other.m.unmount()
})

test('a refusal that comes after the form was left names the form, and its values stay', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'A'
  let refuse = (_: unknown) => {}
  const { m, errors, settle } = await open('a', () => new Promise((_, no) => { refuse = no }))
  await m.press('Gửi đề nghị')
  m.unmount()
  refuse(apiError(409, { message: 'Đã đổi' }))
  await settle()
  assert.equal(draftOf('a')!.values.ten, 'A')
  assert.ok(errors[0]!.includes('Phiếu a') && errors[0]!.includes('Đã đổi'))
})

test('a start form that came back after a reload names the files to add again until they are there', async () => {
  const withFile = { ...a, key: 'tep', id: 'tep:1', fields: [...a.fields, { id: 'attachment', name: 'Báo giá', type: 'string', required: false, readable: true, writable: true }] }
  newDraft(withFile)
  draftOf('tep')!.again = ['attachment']
  const { m, settle } = await open('tep', undefined, [withFile])
  assert.match(m.text, /cần thêm lại: Báo giá\./)
  draftOf('tep')!.values.attachment = 'lan/x.pdf'
  await settle()
  assert.ok(!m.text.includes('cần thêm lại'))
  m.unmount()
})

test('a form with typed work asks whether to go on or to start from the record, and shows no form until then', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'Gõ rất dài'
  const lot = { id: '2', title: 'Lô 2', values: { x: 'Hai' } }
  startFrom(a, lot, { ten: 'x' }, {}, back)
  const { m, went, settle } = await open('a')
  assert.ok(!m.el('f-ten') && m.text.includes('đang có nội dung bạn điền dở'))
  await m.press('Tiếp tục nội dung đang điền')
  assert.equal(m.need('f-ten').value, 'Gõ rất dài')
  startFrom(a, lot, { ten: 'x' }, {}, back)
  await settle()
  await m.press('Quay lại')
  assert.deepEqual(went, ['appCase {"key":"nhap","id":"2"}'])
  assert.equal(draftOf('a')!.values.ten, 'Gõ rất dài')
  startFrom(a, lot, { ten: 'x' }, {}, back)
  await settle()
  await m.press('Tạo từ “Lô 2”')
  assert.equal(m.need('f-ten').value, 'Hai')
  m.unmount()
})

const refusedBy = (body: Record<string, unknown>) => {
  const ids: string[] = []
  let left = 1
  return { ids, api: async (path: string, o?: { body?: { requestId: string } }) => { if (path !== '/requests') return {}; ids.push(o!.body!.requestId); if (left-- > 0) throw apiError(409, { message: 'Đã nhận', ...body }); return {} } }
}
test('a corrected form whose first try was received opens that request, or goes as a new one with the values as they are', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'Đã sửa'
  const { ids, api } = refusedBy({ code: 'record-conflict', process_instance_id: 'pi-1' })
  const { m, went, settle } = await open('a', api)
  await m.press('Gửi đề nghị')
  await settle()
  assert.ok(m.text.includes('Lần gửi trước') && m.text.includes('chưa được gửi'))
  await m.press('Mở đề nghị đã gửi')
  assert.deepEqual(went, ['track {"id":"pi-1"}'])
  assert.equal(draftOf('a')!.values.ten, 'Đã sửa')
  await m.press('Gửi thành đề nghị mới')
  await settle()
  assert.equal(ids.length, 2)
  assert.notEqual(ids[1], ids[0])
  assert.equal(went.at(-1), 'mine {}')
  assert.deepEqual({ ...draftOf('a')!.values }, {})
  m.unmount()
})

test('a first try that is gone has nothing to open and lets the form go as a new one', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'Đã sửa'
  const { ids, api } = refusedBy({ code: 'record-gone' })
  const { m, settle } = await open('a', api)
  await m.press('Gửi đề nghị')
  await settle()
  assert.ok(m.text.includes('không còn trong danh sách') && !m.text.includes('Mở đề nghị đã gửi') && !m.text.includes('Kiểm tra lại'))
  await m.press('Gửi thành đề nghị mới')
  await settle()
  assert.notEqual(ids[1], ids[0])
  m.unmount()
})

// A first try of 10 whose answer was lost, corrected to 90: the server knows no case yet, and tells what became of it when asked.
async function unknown(states: Record<string, unknown>[]) {
  newDraft(a)
  draftOf('a')!.values.ten = '10 triệu'
  const sent: { id: string; ten: unknown }[] = [], asked: string[] = []
  const first = draftOf('a')!.requestId
  let held = true
  const page = await open('a', async (path, o) => {
    const body = o?.body as { requestId: string; values?: { ten?: string } }
    if (path === '/requests/sent') { asked.push(body.requestId); const s = states.shift(); held = s?.state !== 'none'; return s }
    if (path !== '/requests') return {}
    sent.push({ id: body.requestId, ten: body.values?.ten })
    if (sent.length === 1) throw apiError(502, { code: 'start-uncertain', message: 'Chưa rõ' })
    if (held && body.requestId === first) throw apiError(409, { code: 'record-conflict', message: 'Đợi ít phút' })
    return {}
  })
  const press = async (label: string) => { await page.m.press(label); await page.settle() }
  await press('Gửi đề nghị')
  draftOf('a')!.values.ten = '90 triệu'
  await press('Gửi đề nghị')
  assert.ok(page.m.text.includes('chưa rõ') && !page.m.text.includes('danh sách'), 'the list does not have it yet')
  return { ...page, press, sent, asked, first }
}

test('checking an unknown first try sends nothing; once it is known it can be opened', async () => {
  const { m, press, sent, asked, first, went } = await unknown([{ state: 'waiting' }, { state: 'received', process_instance_id: 'pi-1' }])
  await press('Kiểm tra lại')
  assert.ok(m.text.includes('Vẫn chưa rõ'))
  await press('Kiểm tra lại')
  assert.deepEqual([asked, sent.length], [[first, first], 2])
  assert.equal(draftOf('a')!.values.ten, '90 triệu')
  await press('Mở đề nghị đã gửi')
  assert.deepEqual(went, ['track {"id":"pi-1"}'])
  m.unmount()
})

test('sending as a new one checks the first try before, and does not send while it is unknown or when it became a request', async () => {
  const { m, press, sent } = await unknown([{ state: 'waiting' }, { state: 'received', process_instance_id: 'pi-1' }])
  await press('Gửi thành đề nghị mới')
  assert.ok(m.text.includes('Vẫn chưa rõ'))
  await press('Gửi thành đề nghị mới')
  assert.equal(sent.length, 2)
  assert.ok(m.text.includes('Lần gửi trước của biểu mẫu này đã được nhận') && m.text.includes('Mở đề nghị đã gửi'))
  await press('Gửi thành đề nghị mới')
  assert.equal(sent.length, 3, 'told about the first one, the person still wants another')
  assert.equal(sent[2]!.ten, '90 triệu')
  m.unmount()
})

test('a first try that never arrived holds nobody: a check says so and sends nothing, and the form goes under the id it let go', async () => {
  const one = await unknown([{ state: 'none' }])
  await one.press('Kiểm tra lại')
  assert.equal(one.sent.length, 2)
  assert.ok(one.m.text.includes('không được nhận'))
  await one.press('Gửi đề nghị')
  assert.deepEqual([one.sent[2]!.ten, one.sent[2]!.id === one.first], ['90 triệu', true])
  one.m.unmount()
  const two = await unknown([{ state: 'none' }])
  await two.press('Gửi thành đề nghị mới')
  assert.deepEqual([two.sent.length, two.sent[2]!.ten, two.sent[2]!.id === two.first], [3, '90 triệu', true])
  assert.equal(two.went.at(-1), 'mine {}')
  two.m.unmount()
})

test('after a month the server no longer knows a first try: the form asks, sends nothing and points to the list', async (t) => {
  const { m, press, sent, asked, first, went } = await unknown([{ state: 'none' }, { state: 'none' }, { state: 'received', process_instance_id: 'pi-1' }])
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 30 * 864e5 })
  await press('Gửi đề nghị')
  assert.deepEqual([asked, sent.length], [[first], 2])
  assert.ok(m.text.includes('không còn kiểm tra được') && !m.text.includes('không được nhận'))
  await press('Xem danh sách đã gửi')
  assert.deepEqual(went, ['mine {}'])
  await press('Gửi đề nghị')
  assert.equal(sent.length, 2, 'pressing on does not send either')
  await press('Gửi đề nghị')
  assert.ok(m.text.includes('Mở đề nghị đã gửi'), 'a line that is still there names its case')
  m.unmount()
})
test('after a month the person may still send the form as a new one, and that one is young again', async (t) => {
  const { m, press, sent, asked, first } = await unknown([{ state: 'none' }])
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 30 * 864e5 })
  await press('Gửi thành đề nghị mới')
  assert.equal(sent.length, 2, 'the list comes first')
  await press('Gửi thành đề nghị mới')
  assert.deepEqual([sent.length, sent[2]!.id === first, asked.length], [3, false, 1])
  m.unmount()
})

test('a send whose answer was lost says so beside the button, and one whose words did not change ends as sent once it is known', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'Một lần'
  const states = [{ state: 'waiting' }, { state: 'received', process_instance_id: 'pi-1' }]
  let sends = 0
  const { m, went, errors, settle } = await open('a', async (path) => {
    if (path === '/requests/sent') return states.shift()
    if (path === '/requests') { sends++; throw noAnswer(true) }
    return {}
  })
  const press = async (label: string) => { await m.press(label); await settle() }
  await press('Gửi đề nghị')
  assert.ok(m.text.includes('chưa rõ lần đó có được nhận không') && m.text.includes('Nội dung vẫn còn trong biểu mẫu') && !m.text.includes('chưa được gửi'))
  assert.ok(m.find((p) => p.role === 'alert'), 'announced')
  assert.deepEqual(errors, [], 'not said a second time above the page')
  await press('Kiểm tra lại')
  assert.ok(m.text.includes('Vẫn chưa rõ'))
  await press('Kiểm tra lại')
  assert.deepEqual([sends, went, { ...draftOf('a')!.values }], [1, ['track {"id":"pi-1"}'], {}])
  m.unmount()
})
test('any other refusal of the form shows beside the button, and goes when the person tries again', async () => {
  newDraft(a)
  draftOf('a')!.values.ten = 'A'
  let left = 1
  const { m, errors, settle } = await open('a', async (path) => { if (path === '/requests' && left-- > 0) throw apiError(400, { message: 'Số tiền quá lớn' }); return {} })
  await m.press('Gửi đề nghị')
  await settle()
  assert.ok(m.text.includes('Số tiền quá lớn') && !m.text.includes('Kiểm tra lại'))
  assert.deepEqual(errors, [])
  await m.press('Gửi đề nghị')
  await settle()
  assert.ok(!m.text.includes('Số tiền quá lớn'))
  m.unmount()
})
test('what is known about a lost send follows the values that may have arrived', async () => {
  const script = async (outcomes: (() => unknown)[]) => {
    newDraft(a)
    const page = await open('a', async (path) => path === '/requests/sent' ? { state: 'received', process_instance_id: 'pi-1' } : path === '/requests' ? outcomes.shift()!() : {})
    for (const [i] of [...outcomes].entries()) {
      draftOf('a')!.values.ten = 'Lần ' + i
      await page.m.press('Gửi đề nghị')
      await page.settle()
    }
    return page
  }
  const lost = () => { throw noAnswer(true) }
  const refused = await script([() => { throw apiError(400, { message: 'Sai' }) }, lost])
  assert.ok(!refused.m.text.includes('chưa được gửi'), 'the refused values hold nothing')
  await refused.m.press('Kiểm tra lại')
  await refused.settle()
  assert.deepEqual(refused.went, ['track {"id":"pi-1"}'])
  refused.m.unmount()
  const twice = await script([lost, lost])
  assert.ok(!twice.m.text.includes('chưa được gửi'), 'either of the two may have arrived')
  await twice.m.press('Kiểm tra lại')
  await twice.settle()
  assert.ok(twice.m.text.includes('Mở đề nghị đã gửi') && !twice.m.text.includes('chưa được gửi'))
  assert.deepEqual([twice.went, draftOf('a')!.values.ten], [[], 'Lần 1'])
  twice.m.unmount()
})

// SPDX-License-Identifier: Apache-2.0
// A process the canvas can only show is corrected in its file: checked first, sent only for the same process, and refusals stay in view.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, RELOAD, RUN } from '../../../core/run.ts'

const row = { key: 'cap-phat', name: 'Cấp phát', version: 3, deployedAt: '2026-10-01T00:00:00Z', running: 2, managers: [], hasSpec: false, health: null, refusals: ['Bước "Duyệt" có nhiều đường ra'], fixIn: 'file' }
const good = { ok: true, key: 'cap-phat', replaces: { version: 3, running: 2 }, warnings: [] as string[] }
async function mount(answers: Record<string, unknown>) {
  const sent: string[] = []
  const events: string[] = []
  const page = await mountSfc('features/workflow/FixFile.vue', { row, onSent: () => events.push('sent'), onClose: () => events.push('close'),
    read: async (path: string) => { sent.push(path); const a = answers[path]; if (a instanceof Error) throw a; return a },
    ask: async (path: string) => { sent.push(path); const a = answers[path]; if (a instanceof Error) throw a; return a } })
  const pick = async () => {
    const bytes = new TextEncoder().encode('<definitions/>')
    const file = { name: 'cap-phat.bpmn20.xml', size: bytes.length, arrayBuffer: async () => bytes.buffer }
    await (page.need('fix-file').props.onChange as (e: unknown) => Promise<void>)({ target: { files: [file], value: 'x' } })
    await page.settle()
  }
  const submit = async () => { await (page.find((p) => p.onSubmit)!.props.onSubmit as (e: unknown) => unknown)({ preventDefault() {} }); await page.settle() }
  const locked = () => !!page.find((p) => 'data-confirm' in p)!.props.disabled
  return { page, sent, events, pick, submit, locked }
}

test('a corrected file is checked, says what it replaces, and is then sent', async () => {
  const s = await mount({ '/admin/processes/preview': { ...good, warnings: ['Có mục sửa được sau khi duyệt'] }, '/admin/processes': {} })
  assert.match(s.page.text, /nhiều đường ra/)
  assert.match(s.page.text, /tệp BPMN/)
  assert.equal(s.locked(), true, 'nothing to send yet')
  await s.pick()
  assert.match(s.page.text, /thay bản 3\. 2 hồ sơ đang chạy tiếp tục theo bản cũ/)
  assert.match(s.page.text, /Có mục sửa được/)
  assert.deepEqual([s.locked(), s.sent], [false, ['/admin/processes/preview']])
  await s.submit()
  assert.deepEqual([s.sent.at(-1), s.events], ['/admin/processes', ['sent']])
})

test('a file still refused, one of another process and a failed call are told and cannot be sent', async () => {
  for (const [answer, says] of [[{ ok: false, problems: ['Bước "Duyệt" vẫn sai'], graph: null }, /vẫn sai/], [{ ...good, key: 'khac' }, /mã khac, không phải cap-phat/], [new Error('Mất kết nối'), /Mất kết nối/]] as const) {
    const s = await mount({ '/admin/processes/preview': answer })
    await s.pick()
    assert.match(s.page.text, says)
    assert.deepEqual([s.locked(), s.events], [true, []])
  }
})

test('when sending fails the dialog stays with the reason and the file', async () => {
  const s = await mount({ '/admin/processes/preview': good, '/admin/processes': new Error('Nền tảng từ chối') })
  await s.pick()
  await s.submit()
  assert.match(s.page.text, /Nền tảng từ chối/)
  assert.deepEqual([s.locked(), s.events], [false, []])
})

test('the administration page offers the file only when the server says the canvas cannot change it', async () => {
  const open = async (more: object) => {
    const page = await mountSfc('features/workflow/Admin.vue', { username: 'an', roles: [], callApi: async (path: string) => (path === '/admin/processes' ? [{ ...row, ...more }] : []),
      provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: () => {} } })
    await page.press('Xem điểm cần sửaCấp phát')
    return page.text
  }
  const inFile = await open({})
  assert.match(inFile, /Chọn tệp đã sửa/)
  assert.doesNotMatch(inFile, /Mở trên khung vẽ/)
  const drawn = await open({ fixIn: undefined })
  assert.match(drawn, /Mở trên khung vẽ/)
  assert.doesNotMatch(drawn, /Chọn tệp đã sửa/)
})

test('the present file is there for whoever no longer has it, and a failed download is told', async (t) => {
  const saved: string[] = []
  const kept = { document: globalThis.document, create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  t.after(() => { globalThis.document = kept.document; URL.createObjectURL = kept.create; URL.revokeObjectURL = kept.revoke })
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  const FILE = '/admin/processes/cap-phat/file'
  const s = await mount({ [FILE]: new Blob(['x']) })
  globalThis.document = { createElement: () => ({ click() { saved.push((this as unknown as { download: string }).download) } }) } as unknown as Document
  await s.page.press('Tải tệp hiện tại về')
  await s.page.settle()
  assert.deepEqual([s.sent, saved], [[FILE], ['cap-phat.zip']])
  globalThis.document = kept.document
  const failed = await mount({ [FILE]: new Error('Chưa đọc được đủ bảng quy tắc') })
  await failed.page.press('Tải tệp hiện tại về')
  await failed.page.settle()
  assert.match(failed.page.text, /Chưa đọc được đủ/)
})

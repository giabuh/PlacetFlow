// SPDX-License-Identifier: Apache-2.0
// The assistant's place (TroLy.vue) and its talk (TroChuyen.vue): beside the page or over it, one answer at a time, nothing asked or typed is lost.
// Where things stand on the screen is for docs/product-rediscovery/proof/assistant.mts.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc, type MountSfcOptions } from '../../../../dev/mount-sfc.mts'
import { ROUTE } from '../../../core/run.ts'
import { applyConfig } from '../../../core/terms.ts'
import { askAssistant, asked, assistantHere, openAssistant } from '../ask.ts'
import { readTalk, readTyped, writeTalk } from '../hoi-thoai.ts'
import { datTrang, roiTrang } from '../ngu-canh.ts'

const HS = { loai: 'ho-so', id: 'abc', ten: 'Sửa mái che' } as const
const answered = (text: string, more: object = {}) => ({ answer: { text, by: 'mau' }, citations: [], steps: [], ...more })

function browser(t: TestContext, { wide = true, phone = false } = {}) {
  const g = globalThis as unknown as Record<string, unknown>, held = new Map<string, string>(), heard = new Map<string, (e: unknown) => void>()
  const names = ['localStorage', 'addEventListener', 'removeEventListener', 'matchMedia', 'visualViewport']
  const before = names.map((n) => Object.getOwnPropertyDescriptor(g, n))
  const storage = { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => { held.set(k, v) }, removeItem: (k: string) => { held.delete(k) } }
  const set = (n: string, value: unknown) => Object.defineProperty(g, n, { value, configurable: true, writable: true })
  set('localStorage', storage)
  set('addEventListener', (n: string, f: (e: unknown) => void) => { heard.set(n, f) })
  set('removeEventListener', (n: string) => { heard.delete(n) })
  set('matchMedia', (q: string) => ({ matches: /min-width/.test(q) ? wide : phone, addEventListener() {}, removeEventListener() {} }))
  set('visualViewport', undefined)
  t.after(() => { asked.value = null; names.forEach((n, i) => before[i] ? Object.defineProperty(g, n, before[i]!) : delete g[n]) })
  return { storage, press: (e: object) => heard.get('keydown')?.({ preventDefault() {}, ...e }) }
}

// A server that answers when told to: each question waits as a pending one.
function server() {
  const asks: { body: { cau: string; trang?: string }; signal: AbortSignal; step: (s: object) => void; answer: (a: object) => void; fail: (message: string) => void }[] = []
  const openStream = async (_path: string, opts?: { body?: unknown; signal?: AbortSignal }) => new ReadableStream<Uint8Array>({
    start(c) {
      const send = (event: string, data: object) => c.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      opts!.signal!.addEventListener('abort', () => c.error(new DOMException('stopped', 'AbortError')))
      asks.push({ body: opts!.body as { cau: string }, signal: opts!.signal!, step: (s) => send('buoc', s), answer: (a) => { send('ket-qua', a); c.close() }, fail: (message) => { send('loi', { message }); c.close() } })
    },
  })
  return { asks, openStream }
}
// The panel and its talk are loaded when they are first needed, which takes as long as the machine needs.
const until = async (page: { settle: () => Promise<void> }, there: () => unknown) => { for (const end = Date.now() + 10_000; !there() && Date.now() < end;) await page.settle() }
const mount = async (file: string, props: object) => {
  const page = await mountSfc(`features/tro-ly/${file}.vue`, props as MountSfcOptions)
  const settle = async () => { for (let i = 0; i < 4; i++) await page.settle() }
  const type = async (text: string) => { (page.need('tro-ly-cau').props['onUpdate:modelValue'] as (v: string) => void)(text); await settle() }
  return { page, settle, type, ask: async (text: string) => { await type(text); await page.press('Gửi'); await settle() } }
}

test('an answer is a sentence with its sources folded and three things to go on with; only the open one offers them', async (t) => {
  browser(t)
  const nobody = await mount('TroChuyen', { openStream: server().openStream })
  assert.doesNotMatch(nobody.page.text, /ngân sách/i, 'nothing about budgets to who may not read one')
  nobody.page.unmount()
  const s = server(), { page, settle, ask } = await mount('TroChuyen', { openStream: s.openStream, nganSach: true })
  assert.match(page.text, /Tôi giúp được gì\?.*Soạn đề nghị.*Ngân sách phòng mình còn bao nhiêu\?.*Bạn làm được gì\?/)
  await ask('Ngân sách còn bao nhiêu?')
  assert.doesNotMatch(page.text, /Bạn làm được gì\?/, 'nothing else to press while it reads')
  s.asks[0]!.step({ ma: 'a', loai: 'ngan_sach', trangThai: 'dang', nhan: 'Ngân sách của Phòng Kho' })
  await settle()
  assert.match(page.text, /Đang xem ngân sách…/)
  s.asks[0]!.answer(answered('Còn 10 triệu.', { citations: [{ key: 'Budget:kho', kindLabel: 'Ngân sách', label: 'Kho 2026', open: true }], steps: [{ label: 'Xem ngân sách', count: 1 }] }))
  await settle()
  assert.match(page.text, /Còn 10 triệu\.Nguồn \(1\).*Đã tra cứu: Xem ngân sách \(1 kết quả\).*Bạn làm được gì\?/)
  assert.doesNotMatch(page.text, /Tôi giúp được gì|AI/)
  page.unmount()
})

test('without a model it says what it can do, and does not speak of AI', async (t) => {
  browser(t)
  t.after(() => applyConfig({ ai: true }))
  applyConfig({ ai: false })
  const { page } = await mount('TroChuyen', { nganSach: true })
  assert.match(page.text, /Tôi tra được ngân sách, chi tiêu, việc đang chờ bạn/)
  assert.doesNotMatch(page.text, /AI/)
  page.unmount()
})

test('Dừng ends the reading at once and asks nothing more; the question can be sent again from the page it was asked on', async (t) => {
  browser(t)
  datTrang(HS)
  const s = server(), { page, settle, ask, type } = await mount('TroChuyen', { openStream: s.openStream })
  await ask('Hồ sơ này có vượt ngân sách không?')
  await type('câu sau đang gõ')
  await page.press('Dừng')
  await settle()
  assert.ok(s.asks[0]!.signal.aborted)
  assert.match(page.text, /Hồ sơ này có vượt ngân sách không\?Câu này chưa được trả lời\./)
  roiTrang(HS)
  await page.press('Thử lại')
  await settle()
  assert.deepEqual(s.asks.map((a) => a.body), [s.asks[0]!.body, s.asks[0]!.body])
  assert.equal(s.asks[1]!.body.trang, 'ho-so')
  s.asks[1]!.answer(answered('Không vượt.'))
  await settle()
  assert.equal(page.text.split('Hồ sơ này có vượt').length, 2, 'the question stands once')
  assert.match(page.text, /Không vượt\./)
  assert.equal(page.need('tro-ly-cau').value, 'câu sau đang gõ')
  page.unmount()
})

test('a failure says why and offers the same question again; a choice keeps its short label and its whole question', async (t) => {
  browser(t)
  const s = server(), { page, settle, ask } = await mount('TroChuyen', { openStream: s.openStream })
  await ask('Ngân sách?')
  s.asks[0]!.answer(answered('Phòng nào?', { luaChon: [{ nhan: 'Phòng Kho', cau: 'Ngân sách Phòng Kho còn bao nhiêu?' }] }))
  await settle()
  await page.press('Phòng Kho')
  await settle()
  s.asks[1]!.fail('Trợ lý đang bận')
  await settle()
  assert.match(page.text, /Phòng KhoTrợ lý đang bận ?Thử lại/)
  await page.press('Thử lại')
  await settle()
  assert.deepEqual(s.asks[2]!.body, s.asks[1]!.body)
  assert.equal(s.asks[2]!.body.cau, 'Ngân sách Phòng Kho còn bao nhiêu?')
  s.asks[2]!.answer(answered('Còn 5 triệu.'))
  await settle()
  assert.doesNotMatch(page.text, /Trợ lý đang bận/)
  page.unmount()
})

test('a reload keeps the talk, the question cut off by it, and what was being typed', async (t) => {
  const { storage } = browser(t)
  const s = server(), first = await mount('TroChuyen', { openStream: s.openStream })
  await first.ask('Đã chi bao nhiêu?')
  await first.type('Còn quý trước')
  first.page.unmount()
  assert.ok(s.asks[0]!.signal.aborted)
  assert.deepEqual([readTalk(storage, undefined).length, readTyped(storage, undefined)], [1, 'Còn quý trước'])
  const { page } = await mount('TroChuyen', { openStream: s.openStream })
  assert.match(page.text, /Đã chi bao nhiêu\?Câu này chưa được trả lời\.Thử lại/)
  assert.equal(page.need('tro-ly-cau').value, 'Còn quý trước')
  page.unmount()
})

test('beside a draft the check of the amount is folded: one card in an answer', async (t) => {
  const { storage } = browser(t)
  const goiY = { muc: 'luu-y', ketLuan: 'Xem lại giá', chips: [{ ma: 'gia', muc: 'luu-y', nhan: 'Giá +13%', canCu: [] }], nganSach: { han: 10e6, daDung: 9e6, khoanNay: 2e6, con: -1e6 }, gia: null }
  const say = async (more: object) => {
    writeTalk(storage, undefined, [{ ai: false, text: 'Mua laptop' }, { ai: true, answer: answered('Gửi được.', { chi: { goiY }, ...more }) as never }])
    const { page } = await mount('TroChuyen', {})
    const text = page.text
    page.unmount()
    return text
  }
  assert.match(await say({}), /Gửi được\.GỢI Ý THEO QUY TẮC.*vượt 1 tr/)
  assert.match(await say({ deNghi: { key: 'mua', name: 'Mua sắm', values: {} } }), /Gửi được\..*Mở bản nháp.*1 điều đã kiểm tra.*GỢI Ý THEO QUY TẮC/)
})

test('it comes with the first opening; Ctrl+J opens and closes it', async (t) => {
  const { press } = browser(t)
  const told: string[] = []
  // Its two models are its own here: the stand-in parent gives none.
  const { page, settle } = await mount('TroLy', { 'onUpdate:open': (v: boolean) => told.push(`mở ${v}`), 'onUpdate:unread': (v: boolean) => told.push(`mới ${v}`) })
  assert.equal(page.el('tro-ly-cau'), null, 'not loaded yet')
  press({ key: 'j', ctrlKey: true, shiftKey: true })
  press({ key: 'j', ctrlKey: true })
  await until(page, () => page.el('tro-ly-cau'))
  assert.ok(page.el('tro-ly-cau'))
  assert.notEqual(page.need('tro-ly').style.display, 'none')
  press({ key: 'J', metaKey: true })
  await settle()
  assert.equal(page.need('tro-ly').style.display, 'none')
  assert.ok(page.el('tro-ly-cau'), 'the talk stays, so its answer arrives')
  assert.deepEqual(told, ['mở true', 'mở false'])
  page.unmount()
})

test('a question handed over by a page opens it once: typed in to be sent, or sent when it was tapped there', async (t) => {
  browser(t)
  const s = server(), { page, settle } = await mount('TroChuyen', { openStream: s.openStream })
  askAssistant('Vì sao hồ sơ kẹt?')
  await settle()
  assert.equal(page.need('tro-ly-cau').value, 'Vì sao hồ sơ kẹt?')
  assert.equal(s.asks.length, 0)
  askAssistant('Duyệt giúp', { gui: true })
  await settle()
  assert.equal(s.asks.length, 1)
  assert.equal(page.need('tro-ly-cau').value, 'Vì sao hồ sơ kẹt?', 'what was typed stays')
  page.unmount()
  const again = await mount('TroChuyen', { openStream: s.openStream })
  assert.equal(s.asks.length, 1, 'coming back to it asks nothing by itself')
  again.page.unmount()
})

for (const [name, wide, stays] of [['beside the page it stays when another page opens', true, true], ['over the page it leaves when another page opens', false, false]] as const) {
  test(name, async (t) => {
    browser(t, { wide })
    const route = ref({ name: 'home' })
    const { page, settle } = await mount('TroLy', { provide: { [ROUTE]: route } })
    const shown = () => page.need('tro-ly').style.display !== 'none'
    assert.equal(assistantHere.value, true)
    openAssistant()
    await until(page, shown)
    assert.ok(shown())
    const panel = page.need('tro-ly')
    assert.deepEqual([panel.props.role, panel.props['aria-modal']], wide ? ['complementary', undefined] : ['dialog', 'true'])
    route.value = { name: 'tasks' }
    await settle()
    assert.equal(shown(), stays)
    page.unmount()
    assert.equal(assistantHere.value, false)
  })
}

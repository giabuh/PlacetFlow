// SPDX-License-Identifier: Apache-2.0
// Văn bản đã cấp as the issuing group uses it: find a paper, revoke it knowing what that does, issue the right one again.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { RELOAD, RUN } from '../../../core/run.ts'
import { apiError } from '../../../core/api-error.ts'
import { docCode } from '../thu-hoi.ts'

type Paper = { id: string; status: string; [key: string]: unknown }
const paper = (n: number, over: Partial<Paper> = {}): Paper => ({ id: `0000${n}abc-0000-4000-8000-000000000000`, status: 'hop-le', doc_type_label: 'Giấy xác nhận ' + n, holder_id: '228060001' + n, full_name: 'Phạm Thu Hà', issued_at: '2026-12-01T03:00:00Z', expires_at: '2027-01-20T03:00:00Z',
  student_changed: false, can_revoke: true, can_reissue: false, ...over })
async function open(papers: Paper[], reply: (path: string, body?: unknown) => unknown = () => ({ ok: true })) {
  const page = await mountSfc('features/documents/Documents.vue', { provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) },
    callApi: async (path: string, options?: { body?: unknown }) => { const r = path === '/documents' ? structuredClone(papers) : reply(path, options?.body); if (r instanceof Error) throw r; return r } })
  await page.settle()
  return page
}
const type = async (page: Awaited<ReturnType<typeof open>>, id: string, text: string) => { (page.need(id).props['onUpdate:modelValue'] as (v: string) => void)(text); await page.settle() }
const seen = (page: Awaited<ReturnType<typeof open>>, papers: Paper[]) => papers.filter((p) => page.el('vb-' + p.id)).map((p) => p.doc_type_label)

test('a paper is found by the code on its row, by an older short code, by its holder, without accents', async () => {
  const papers = [paper(1), paper(2, { full_name: 'Đỗ Quang Huy' }), paper(3)]
  const page = await open(papers)
  assert.equal(docCode(papers[1]!.id, '2026-12-01'), 'VB-2026-00002ABC')
  assert.ok(page.text.includes('VB-2026-00002ABC'))
  for (const q of ['VB-2026-00002ABC', 'vb-2026-00002', 'VB202600002ABC', papers[1]!.id, papers[1]!.id.replaceAll('-', ''), `http://x/v/${papers[1]!.id}?moc=1.ab`, 'do quang', '2280600012']) {
    await type(page, 'tim-van-ban', q)
    assert.deepEqual(seen(page, papers), ['Giấy xác nhận 2'], q)
  }
  await type(page, 'tim-van-ban', 'không có')
  assert.match(page.text, /Không tìm thấy văn bản nào phù hợp/)
  await page.click('bo-loc')
  assert.equal(seen(page, papers).length, 3)
})

test('papers of one kind are told apart by what they were asked for, then code, person and date; no login', async () => {
  const same = { doc_type_label: 'Đề nghị mua sắm', holder_id: 'nv.mkt', full_name: 'Bùi Văn Tài' }
  const papers = [paper(1, { ...same, title: 'Thuê xe tải' }), paper(2, { ...same, title: 'Mua máy chiếu' }), paper(3, { ...same, title: null }), paper(4)]
  const page = await open(papers)
  assert.match(page.text, /Thuê xe tải.*VB-2026-00001ABC · Đề nghị mua sắm · Bùi Văn Tài · cấp 01\/12\/2026.*Mua máy chiếu.*Đề nghị mua sắm.*VB-2026-00003ABC · Bùi Văn Tài/)
  assert.doesNotMatch(page.text, /nv\.mkt/)
  assert.match(page.text, /2280600014/, 'the number of a student stays')
  await type(page, 'tim-van-ban', 'may chieu')
  assert.ok(page.el('vb-' + papers[1]!.id) && !page.el('vb-' + papers[0]!.id))
})

test('what is in order says nothing; a paper to look at again has its own chip and "Thu hồi" on the row', async () => {
  const papers = [paper(1), paper(2, { student_changed: true }), paper(3, { status: 'het-han' }), paper(4, { status: 'da-thu-hoi', can_revoke: false, revoked_at: '2026-12-05T03:00:00Z', revoked_by: 'cb.binh', revoked_by_name: 'Trần Thị Bình', revoke_reason: 'Cấp nhầm: ghi sai tên' })]
  const page = await open(papers)
  assert.equal(page.el('thu-hoi-' + papers[0]!.id), null)
  assert.ok(page.el('thu-hoi-' + papers[1]!.id))
  assert.match(page.text, /Trần Thị Bình/)
  assert.doesNotMatch(page.text, /cb\.binh/)
  await page.click('loc-xem-lai')
  assert.deepEqual(seen(page, papers), ['Giấy xác nhận 2'])
  assert.equal((await open([paper(1)])).el('loc-xem-lai'), null, 'no chip for nothing')
  // Somebody who may not revoke is not asked to.
  assert.equal((await open([paper(1, { student_changed: true, can_revoke: false })])).el('loc-xem-lai'), null)
})

test('revoking says what it does first; a wrong paper may then be issued again, and what stays wrong is said', async () => {
  const papers = [paper(1, { student_changed: true })], sent: unknown[] = []
  const page = await open(papers, (path, body) => {
    if (path.endsWith('/cap-lai')) return { fields: [], note: '' }
    sent.push(body)
    Object.assign(papers[0]!, { status: 'da-thu-hoi', can_revoke: false, can_reissue: true, revoked_at: '2026-12-24T03:00:00Z', revoke_reason: 'Thông tin trên văn bản sai: Sai lớp' })
    return { ok: true }
  })
  await page.click('thu-hoi-' + papers[0]!.id)
  assert.match(page.text, /Không thu hồi/, 'the way out does not read as cancelling the paper')
  assert.match(page.text, /Người quét mã QR trên giấy sẽ thấy “Đã thu hồi” ngay/)
  ;(page.find((p) => p.name === 'loai-thu-hoi' && p.value === 'Thông tin trên văn bản sai')!.props['onUpdate:modelValue'] as (v: string) => void)('Thông tin trên văn bản sai')
  await type(page, 'revoke-note', 'Sai lớp')
  const form = page.find((p) => p.role === 'alertdialog')!
  ;(form.props.onSubmit as (e: object) => void)({ preventDefault() {} })
  await page.settle(); await page.settle()
  assert.deepEqual(sent, [{ loai: 'Thông tin trên văn bản sai', ghiChu: 'Sai lớp' }])
  assert.match(page.text, /Đã thu hồi “Giấy xác nhận 1” của Phạm Thu Hà/)
  assert.equal(page.focused, 'van-ban-xong')
  assert.match(page.text, /Cấp lại sẽ in một bản mới với nội dung đã được duyệt\. Nếu chính nội dung đó sai/, 'said before the press')
  await page.click('cap-lai-ngay')
  await page.settle()
  assert.ok(page.el('ly-do-cap-lai'))
  assert.match(page.text, /bản cấp lại vẫn sai như bản cũ. Để có bản đúng, người gửi cần gửi đề nghị mới/)
})

test('the page says whose papers it lists, unless it lists all of them', async () => {
  assert.match((await open([paper(1)])).need('pham-vi').text, /Chỉ gồm văn bản nhóm bạn đã cấp và văn bản cấp cho bạn/)
  const all = await mountSfc('features/documents/Documents.vue', { all: true, provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) }, callApi: async () => [paper(1)] })
  await all.settle()
  assert.equal(all.el('pham-vi'), null)
})

test('a list that did not load is no empty list', async () => {
  const page = await mountSfc('features/documents/Documents.vue', { provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) }, callApi: async () => { throw apiError(502, { message: 'Nền tảng từ chối yêu cầu' }) } })
  await page.settle()
  assert.match(page.text, /Chưa tải được văn bản: Nền tảng từ chối yêu cầu/)
  assert.doesNotMatch(page.text, /Chưa có văn bản nào/)
  assert.match((await open([])).text, /Chưa có văn bản nào/)
})

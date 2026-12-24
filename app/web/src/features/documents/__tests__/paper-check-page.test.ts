// SPDX-License-Identifier: Apache-2.0
// The page behind the QR of a paper, with the server's answers played by the test.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { verify } from '../../../../dev/fixtures.ts'

const ID = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
const wait = () => new Promise((r) => setTimeout(r, 20))
const FILE = new File(['%PDF-1.7 the issued one'], 'giay.pdf')
const SHA = createHash('sha256').update('%PDF-1.7 the issued one').digest('hex')

async function open(t: TestContext, answers: (() => unknown)[], { path = `/v/${ID}`, memory }: { path?: string; memory?: string } = {}) {
  const asked: string[] = [], kept = new Map(memory ? [['placetflow.moc-so', memory]] : [])
  const saved = { window: globalThis.window, location: globalThis.location, fetch: globalThis.fetch }
  Object.assign(globalThis, {
    location: { pathname: path, search: '' },
    window: { addEventListener() {}, removeEventListener() {}, localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } },
    fetch: async (url: string) => {
      if (url === '/public/to-chuc') return Response.json({ orgName: 'Trường Đại học Mẫu', phone: '0236 3.841.000', terms: {}, mau: null })
      asked.push(url)
      const body = answers[Math.min(asked.length, answers.length) - 1]()
      return body instanceof Response ? body : Response.json(body)
    },
  })
  const page = await mountSfc('features/documents/PaperCheck.vue', {})
  await wait()
  t.after(() => { page.unmount(); Object.assign(globalThis, saved) })
  return { page, asked, kept }
}
const pick = async (page: Awaited<ReturnType<typeof open>>['page'], file: File) => {
  await (page.need('pdf').props.onChange as (e: unknown) => unknown)({ target: { files: [file] } })
  await wait()
}

test('a paper in force: whose it is, what to do, the code, and a file that turns out to be another one', async (t) => {
  const { page } = await open(t, [() => ({ ...verify('hop-le'), pdf_sha256: SHA })])
  for (const s of ['Trường Đại học Mẫu', 'Còn hiệu lực', 'so từng dòng', ID]) assert.ok(page.text.includes(s), s)
  await pick(page, new File(['last month'], 'scan.pdf'))
  assert.match(page.text, /scan\.pdf.*không phải bản đã cấp.*chọn nhầm tệp/)
  assert.doesNotMatch(page.text, /bị thay đổi|giả/)
  await pick(page, FILE)
  assert.match(page.text, /đúng là bản đã cấp/)
})

test('a revoked paper is not compared with a file', async (t) => {
  const { page } = await open(t, [() => ({ ...verify('da-thu-hoi'), replaced_by: ID })])
  assert.match(page.text, /Đã thu hồi.*Bản thay thế/)
  assert.equal(page.el('pdf'), null)
})

test('a check that failed says so in words and is tried again', async (t) => {
  const { page, asked } = await open(t, [() => { throw new TypeError('Failed to fetch') }, () => new Response('', { status: 429 }), () => verify('hop-le')])
  assert.match(page.text, /Chưa kết nối được/)
  assert.doesNotMatch(page.text, /Failed/)
  await page.press('Thử lại'); await wait()
  assert.match(page.text, /chờ một phút/)
  await page.press('Thử lại'); await wait()
  assert.match(page.text, /Còn hiệu lực/)
  assert.equal(asked.length, 3)
})

test('forgetting what this machine remembers takes two presses and checks again without it', async (t) => {
  const { page, asked, kept } = await open(t, [() => verify('khong-xac-minh', { khongKhop: ['nho'] }), () => verify('hop-le')], { memory: JSON.stringify({ seq: 150, hash: '3f9a1c2e' + '0'.repeat(24), at: '2026-11-05T07:20:00Z' }) })
  assert.match(asked[0], /nho=150\./)
  assert.match(page.text, /Chưa xác minh được/)
  await page.press('Quên mốc đã nhớ trên máy này')
  assert.equal(asked.length, 1)
  assert.match(kept.get('placetflow.moc-so')!, /150/, 'a mismatch never overwrites the memory')
  await page.press('Xóa mốc và kiểm tra lại'); await wait()
  assert.equal(asked[1].includes('nho='), false)
  assert.match(page.text, /Còn hiệu lực/)
})

test('a code that is not found stays in the box to be corrected; another paper starts with an empty one', async (t) => {
  const { page } = await open(t, [() => verify('khong-ton-tai')])
  assert.match(page.text, /Không tìm thấy.*Sửa lại mã/)
  assert.equal(page.need('paper-code').value, ID)
  assert.match(page.text, /hỏi đơn vị ghi trên giấy.*Điện thoại Trường Đại học Mẫu: 0236 3\.841\.000/)
  assert.equal(page.el('khong-hien'), null)
})

test('a paper in force says what the page does not show, and the name leads to the first page', async (t) => {
  const { page } = await open(t, [() => verify('hop-le')])
  assert.match(page.text, /không hiện số tiền và người duyệt.*so tệp PDF.*hỏi đơn vị cấp/)
  assert.equal(page.need('paper-code').value, '')
  assert.ok(page.find((p) => p.href === '/'))
  assert.ok(page.find((p) => p.href === 'tel:02363841000'))
  assert.match(page.text, /Trang này do Trường Đại học Mẫu vận hành.*Về trang đầu/)
})

test('without a code the page only asks for one', async (t) => {
  const { page, asked } = await open(t, [() => ({})], { path: '/v/' })
  assert.equal(asked.length, 0)
  assert.ok(page.el('paper-code'))
})

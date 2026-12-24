// SPDX-License-Identifier: Apache-2.0
// Putting a file in: three steps, the proposal already there, one send; and what happens when the file, the proposal or the answer fails.
import { test } from 'node:test'
import { register } from 'node:module'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE } from '../../../core/run.ts'
import { apiError, noAnswer } from '../../../core/api-error.ts'
import { REGISTRY } from './ban-do-fixtures.test.ts'

register('./api-feed-hook.mts', import.meta.url) // after mount-sfc's hook, so it answers first

const COLUMNS = [{ name: 'mst', label: 'MST', kieu: 'text' }, { name: 'stk', label: 'STK', kieu: 'text' }]
const KEY = 'kh' + 'oa'
const PROPOSAL = { thuc_the: 'Vendor', [KEY]: 'mst', khai_niem: { mst: 'Vendor.taxCode', stk: 'Vendor.bankAccount' }, don_vi: 'mh', ly_do: '', nguon: 'quy-tac', shapes: {}, problems: [] as string[] }
const STORED = { slug: 'ncc', view: 'ngoai_ncc', ten: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', soDong: 2, docLuc: '2026-11-01T00:00:00Z', dangKy: 'hoat-dong', laTruong: true, phuTrach: null, columns: COLUMNS, banGanDay: [] }
type Sent = [string, Record<string, unknown> | undefined]
async function mount(answers: Record<string, unknown>, props: Record<string, unknown> = {}, nguon: unknown[] = []) {
  const sent: Sent[] = [], went: string[] = []
  const all: Record<string, unknown> = { '/lien-thong/cua-toi': { nguon, donVi: [{ code: 'mh', name: 'Phòng Mua hàng' }], nhanSu: [], concepts: REGISTRY.concepts },
    '/lien-thong/tep/xem-truoc': { columns: COLUMNS, mau: [['0101', '190']], soDong: 2, khacBiet: null, cotDoi: null, problems: [] }, '/lien-thong/tep/goi-y': PROPOSAL, '/lien-thong/tep': { slug: 'a', view: 'ngoai_a', rows: 2, so: 1, khacBiet: { them: 2, bot: 0, sua: 0 }, dangKy: 'hoat-dong' }, ...answers }
  ;(globalThis as Record<string, unknown>).__api = async (path: string, o?: { body?: Record<string, unknown> }) => {
    sent.push([path, o?.body])
    const a = all[path]
    if (a instanceof Error) throw a
    if (a === undefined) throw new Error(`no answer for ${path}`)
    return structuredClone(a)
  }
  const page = await mountSfc('features/ekg/NapTep.vue', { ...props, provide: { [NAVIGATE]: (name: string) => went.push(name) } })
  const wait = async () => { for (let i = 0; i < 6; i++) await page.settle() }
  await wait()
  const choose = async (name: string, text = '\n\nMST,STK\n0101,190\n0102,191') => {
    const input = page.need('tep')
    ;(input.props.onChange as (e: unknown) => void)({ target: { files: [{ name, size: text.length, text: async () => text }], value: name } })
    await wait()
  }
  const click = async (id: string) => { await page.click(id); await wait() }
  return { page, sent, went, choose, click, wait, all }
}
const last = (sent: Sent[], path: string) => sent.filter(([p]) => p === path).at(-1)?.[1]

test('choose, check, agree: the proposal is there without asking, and one send carries the file and what it means', async () => {
  const { page, sent, went, choose, click } = await mount({})
  await choose('Nhà cung cấp 2026.csv')
  assert.equal(page.need('tep-ten').value, 'Nhà cung cấp 2026')
  await click('tiep')
  assert.match(page.text, /Mỗi dòng là một nhà cung cấp\./)
  assert.match(page.text, /“STK” là số tài khoản/)
  await click('gui-tep')
  const body = last(sent, '/lien-thong/tep')!
  assert.deepEqual([body.ten, body.don_vi], ['Nhà cung cấp 2026', 'mh'])
  assert.deepEqual([(body.dang_ky as Record<string, unknown>).thuc_the, (body.dang_ky as Record<string, unknown>).goc], ['Vendor', []], 'nothing is trusted over another department unless asked')
  assert.deepEqual(went, ['lienThong'])
})

test('another file takes its own name, until the person wrote one', async () => {
  const { page, choose, click } = await mount({})
  await choose('a.csv')
  await click('tep-ten').catch(() => {})
  await page.press('Chọn tệp khác')
  await choose('b.csv')
  assert.equal(page.need('tep-ten').value, 'b')
})

test('a row that cannot be used is named as it stands in the file, and stops the way on', async () => {
  const { page, choose } = await mount({ '/lien-thong/tep/xem-truoc': { columns: COLUMNS, mau: [], soDong: 2, khacBiet: { them: 0, bot: 0, sua: 1 }, cotDoi: null, problems: ['Dòng 3: cột “MST” trống nên không nhận ra được dòng này'] } }, { nguon: 'ncc' }, [STORED])
  await choose('a.csv')
  assert.match(page.text, /Dòng 5: cột “MST” trống/)
  assert.equal(page.need('gui-tep').props.disabled, true)
})

test('a file that cannot be read says why and the page stays at the first step', async () => {
  const { page, sent, choose } = await mount({})
  await choose('a.xls')
  assert.match(page.text, /không phải kiểu \.xlsx/)
  assert.ok(page.el('chon-tep'))
  assert.ok(!sent.some(([p]) => p.includes('xem-truoc')))
})

test('a first file is not compared with a version that never was', async () => {
  const { page, choose } = await mount({ '/lien-thong/tep/xem-truoc': { columns: COLUMNS, mau: [], soDong: 2, khacBiet: { them: 2, bot: 0, sua: 0 }, cotDoi: null, problems: [] } })
  await choose('a.csv')
  assert.match(page.text, /2 dòng/)
  assert.doesNotMatch(page.text, /bản trước/)
})

test('without a proposal the person picks the meaning; with rows it would refuse the form is open and the send is off', async () => {
  const none = await mount({ '/lien-thong/tep/goi-y': apiError(429, { message: 'Thử lại sau một phút.' }) })
  await none.choose('a.csv')
  await none.click('tiep')
  assert.match(none.page.text, /Chưa đọc được các cột giúp bạn: Thử lại sau một phút\./)
  assert.ok(none.page.el('lt-kind'))
  assert.equal(none.page.need('gui-tep').props.disabled, true)
  const bad = await mount({ '/lien-thong/tep/goi-y': { ...PROPOSAL, problems: ['Dòng 2: mã số thuế "1" phải có 10 hoặc 13 chữ số'] } })
  await bad.choose('a.csv')
  await bad.click('tiep')
  assert.match(bad.page.text, /Dòng 4: mã số thuế/)
  assert.ok(bad.page.el('lt-kind'))
  assert.equal(bad.page.need('gui-tep').props.disabled, true)
})

test('a new version needs two steps and no meaning', async () => {
  const { page, sent, went, choose, click } = await mount({ '/lien-thong/tep/xem-truoc': { columns: COLUMNS, mau: [], soDong: 2, khacBiet: { them: 1, bot: 0, sua: 2 }, cotDoi: null, problems: [] } }, { nguon: 'ncc' }, [STORED])
  assert.doesNotMatch(page.text, /nói về gì/)
  await choose('a.csv')
  assert.match(page.text, /Thêm 1, sửa 2 dòng so với bản trước/)
  await click('gui-tep')
  assert.deepEqual(Object.keys(last(sent, '/lien-thong/tep')!), ['slug', 'csv'])
  assert.deepEqual(went, ['lienThong'])
})

test('a stored file without its meaning starts at the last step', async () => {
  const { page, sent, went, click } = await mount({ '/admin/lien-thong/goi-y': PROPOSAL, '/admin/lien-thong/nguon': { id: 1, view: 'ngoai_ncc', state: 'hoat-dong' } }, { nguon: 'ncc' }, [{ ...STORED, dangKy: 'chua-dang-ky' }])
  assert.match(page.text, /Làm nốt: Nhà cung cấp/)
  assert.match(page.text, /Mỗi dòng là một nhà cung cấp/)
  await click('gui-tep')
  assert.equal(last(sent, '/admin/lien-thong/nguon')!.view, 'ngoai_ncc')
  assert.deepEqual(went, ['lienThong'])
})

test('a lost answer is asked about before anybody sends again', async () => {
  const { page, went, choose, click, wait, all } = await mount({ '/lien-thong/tep': noAnswer(true) })
  await choose('Kho.csv')
  await click('tiep')
  await click('gui-tep')
  assert.match(page.text, /chưa rõ hệ thống đã nhận hay chưa/)
  assert.equal(page.need('gui-tep').props.disabled, true)
  await page.press('Kiểm tra lại'); await wait()
  assert.match(page.text, /chưa tới\. Bạn có thể gửi lại/)
  assert.equal(page.need('gui-tep').props.disabled, false)
  await click('gui-tep')
  ;(all['/lien-thong/cua-toi'] as { nguon: unknown[] }).nguon = [{ ...STORED, ten: 'Kho' }]
  await page.press('Kiểm tra lại'); await wait()
  assert.deepEqual(went, ['lienThong'])
})

test('somebody who keeps no data, or not this file, is told so', async () => {
  const none = await mount({ '/lien-thong/cua-toi': { nguon: [], donVi: [], nhanSu: [], concepts: {} } })
  assert.match(none.page.text, /Bạn chưa giữ dữ liệu của phòng nào/)
  assert.match((await mount({}, { nguon: 'khac' })).page.text, /Bạn không giữ tệp này/)
  const failed = await mount({ '/lien-thong/cua-toi': new Error('Mất mạng') })
  assert.match(failed.page.text, /Mất mạng.*Thử lại/)
})

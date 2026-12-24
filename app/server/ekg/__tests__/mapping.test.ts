// SPDX-License-Identifier: Apache-2.0
// A source's mapping proposal: value shapes are counts and booleans (never values), the AI sees names, labels, types and
// shapes only, its answer is checked against the vocabulary, and column-name rules answer when the AI cannot.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { columnsOf, shapesOf, ruleProposal, checkProposal, createMapper } from '../mapping.ts'

const KHO = { view: 'kho_tai_san', nhan: 'Tài sản', phong_ban: 'Kho vận', cot: {
  ma_ts: { nhan: 'Mã tài sản', kieu: 'text', thu_tu: 1 }, ten: { nhan: 'Tên tài sản', kieu: 'text', thu_tu: 2 },
  ncc_ghi_tay: { nhan: 'Nhà cung cấp (ghi tay)', kieu: 'text', thu_tu: 3 }, ngay_mua: { nhan: 'Ngày mua', kieu: 'text', thu_tu: 4 },
  het_bao_hanh: { nhan: 'Hết bảo hành', kieu: 'text', thu_tu: 5 } } }
const ROWS = [
  { ma_ts: 'TS-001', ten: 'Máy in màu A3', ncc_ghi_tay: 'An Phat', ngay_mua: '2026-06-02', het_bao_hanh: '2028-06-02' },
  { ma_ts: 'TS-002', ten: 'Kệ kho 5 tầng', ncc_ghi_tay: 'Thiet bi An Phat', ngay_mua: '2026-06-09', het_bao_hanh: '2027-06-09' },
  { ma_ts: 'TS-003', ten: 'Bản quyền phần mềm thiết kế (12 tháng)', ncc_ghi_tay: 'Phan mem Van Khe', ngay_mua: '2025-11-25', het_bao_hanh: '2026-11-25' },
]
const UNITS = [{ ma_dv: 'kho', ten: 'Kho vận', nhom_truong: 'tp-kho' }, { ma_dv: 'mh', ten: 'Phòng Mua hàng', nhom_truong: 'tp-mh' }]
const COLUMNS = columnsOf(KHO.cot).map((c) => c.name)
const MAPPING = { ten: 'Asset.name', ncc_ghi_tay: 'Asset.vendorName', ngay_mua: 'Asset.purchasedAt', het_bao_hanh: 'Asset.expiresAt' }

test('value shapes describe a column without any of its values', () => {
  const s = shapesOf(ROWS, COLUMNS)
  assert.equal(s.ngay_mua.date, true)
  assert.equal(s.ten.accents, true)
  assert.equal(s.ncc_ghi_tay.accents, false)
  assert.equal(s.ma_ts.digits, null)
  assert.equal(s.ma_ts.distinct, 1)
  const all = JSON.stringify(s)
  for (const v of ['TS-001', 'An Phat', '2026', 'Máy in']) assert.equal(all.includes(v), false, v)
  const tax = shapesOf([{ mst: '9900100001' }, { mst: '0312-345-678' }, { mst: '' }], ['mst']).mst
  assert.deepEqual([tax.digits, tax.empty, tax.email], [{ min: 10, max: 10 }, 0.33, false])
})

test('column-name rules: Kho vận assets and a vendor list', () => {
  assert.deepEqual(ruleProposal(KHO, shapesOf(ROWS, COLUMNS)), { thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: MAPPING, don_vi: '',
    ly_do: 'Đề xuất theo tên cột.', nguon: 'quy-tac' })
  const mh = { view: 'mh_ncc', nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', cot: { ma_ncc: { thu_tu: 1 }, mst: { thu_tu: 2 }, ten: { thu_tu: 3 },
    sdt: { thu_tu: 4 }, email: { thu_tu: 5 }, stk: { thu_tu: 6 } } }
  assert.deepEqual(ruleProposal(mh, {}).khai_niem, { mst: 'Vendor.taxCode', ten: 'Vendor.name', sdt: 'Vendor.phone', email: 'Vendor.email', stk: 'Vendor.bankAccount' })
  assert.equal(ruleProposal(mh, {}).khoa, 'ma_ncc')
  const pay = { view: 'tt', nhan: 'Thanh toán', phong_ban: 'Kế toán', cot: { ma: { thu_tu: 1 }, ngay_thanh_toan: { thu_tu: 2 } } }
  assert.equal(Object.values(ruleProposal(pay, { ngay_thanh_toan: { date: true } }).khai_niem).includes('Asset.expiresAt'), false)
})

test('column-name rules read the headings people write in full, and never key a table by its running number', () => {
  const of = (...names: string[]) => ({ view: 'x', nhan: 'x', phong_ban: 'x', cot: Object.fromEntries(names.map((n, i) => [n, { thu_tu: i + 1 }])) })
  const vendors = ruleProposal(of('stt', 'ma_so_thue', 'ten_nha_cung_cap', 'so_tai_khoan', 'so_dien_thoai'), {})
  assert.deepEqual([vendors.thuc_the, vendors.khoa, vendors.khai_niem], ['Vendor', 'ma_so_thue',
    { ma_so_thue: 'Vendor.taxCode', ten_nha_cung_cap: 'Vendor.name', so_tai_khoan: 'Vendor.bankAccount', so_dien_thoai: 'Vendor.phone' }])
  assert.deepEqual(ruleProposal(of('ma_so_thue', 'nha_cung_cap'), {}).khai_niem, { ma_so_thue: 'Vendor.taxCode', nha_cung_cap: 'Vendor.name' })
  const things = ruleProposal(of('stt', 'ma_tb', 'ten_thiet_bi', 'ngay_kiem_dinh', 'gia_mua'), {})
  assert.deepEqual([things.thuc_the, things.khoa, things.khai_niem], ['Asset', 'ma_tb', { ten_thiet_bi: 'Asset.name' }])
  assert.deepEqual([['ma_hang', 'ten_hang', 'so_luong'], ['ten_khach_hang', 'dia_chi']].map((c) => ruleProposal(of(...c), {}).thuc_the), ['Asset', 'Vendor'], 'goods are no suppliers')
  assert.equal(ruleProposal(of('nhom', 'ma_hang', 'ten'), { nhom: { distinct: 0.2, empty: 0 }, ma_hang: { distinct: 1, empty: 0 } }).khoa, 'ma_hang', 'a key names one row')
})

test('an AI answer keeps only what the vocabulary, the columns and the units allow', () => {
  const ctx = { columns: COLUMNS, units: ['kho', 'mh'] }
  assert.deepEqual(checkProposal({ thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: { ...MAPPING, ma_ts: 'Vendor.taxCode', khong_co: 'Asset.name' }, don_vi: 'kho', ly_do: 'Cột ngày' }, ctx),
    { thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: MAPPING, don_vi: 'kho', ly_do: 'Cột ngày', nguon: 'ai' })
  assert.equal(checkProposal({ thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: MAPPING, don_vi: 'xyz' }, ctx)!.don_vi, '')
  assert.deepEqual(checkProposal({ thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: { ten: 'Asset.name', ncc_ghi_tay: 'Asset.name' } }, ctx)!.khai_niem, { ten: 'Asset.name' }, 'one column per concept')
  assert.equal(checkProposal({ thuc_the: 'Ship', khoa: 'ma_ts', khai_niem: {} }, ctx), null)
  assert.equal(checkProposal({ thuc_the: 'Asset', khoa: 'id', khai_niem: {} }, ctx), null)
})

test('the mapper asks the AI with names, labels, types and shapes only, and falls back to the rules', async () => {
  const seen: Array<{ messages: Array<{ role: string; content: string }>; tools: Array<{ function: { name: string } }> }> = []
  const reply = (args: Record<string, unknown>) => ({ tool_calls: [{ function: { name: 'propose_mapping', arguments: JSON.stringify(args) } }] })
  const ai = createMapper({ chat: async (messages, tools) => { seen.push({ messages, tools } as (typeof seen)[number]); return reply({ thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: MAPPING, don_vi: 'kho', ly_do: 'Tài sản có ngày hết bảo hành' }) } })
  const shapes = shapesOf(ROWS, COLUMNS)
  const got = await ai({ source: KHO, shapes, units: UNITS })
  assert.deepEqual([got.nguon, got.don_vi, got.khai_niem], ['ai', 'kho', MAPPING])
  const prompt = seen[0].messages.map((m) => m.content).join('\n')
  assert.match(prompt, /ncc_ghi_tay/)
  assert.match(prompt, /Hết bảo hành/)
  for (const v of ['TS-001', 'An Phat', 'Phan mem Van Khe', '2028-06-02']) assert.equal(prompt.includes(v), false, v)
  assert.equal(seen[0].tools[0].function.name, 'propose_mapping')

  const down = createMapper({ chat: async () => { throw new Error('down') }, log: { warn() {} } })
  assert.equal((await down({ source: KHO, shapes, units: UNITS })).nguon, 'quy-tac')
  const wrong = createMapper({ chat: async () => reply({ thuc_the: 'Ship', khoa: 'x', khai_niem: {} }), log: { warn() {} } })
  assert.equal((await wrong({ source: KHO, shapes, units: UNITS })).nguon, 'quy-tac')
})

test('a kind named like an Object.prototype member is no kind', () => {
  const ctx = { columns: COLUMNS, units: [] }
  for (const k of ['constructor', '__proto__', 'toString']) assert.equal(checkProposal({ thuc_the: k, khoa: 'ma_ts', khai_niem: { ten: `${k}.x` } }, ctx), null, k)
})

test('a text reply on Ollama is asked again with the mapping schema before falling back to rules', async (t) => {
  const prev = process.env.LLM_PROVIDER
  process.env.LLM_PROVIDER = 'ollama'
  const seen: Array<{ response_format?: { json_schema?: { name?: string } } }> = []
  t.mock.method(globalThis, 'fetch', async (_url: unknown, opts?: { body?: string }) => {
    seen.push(JSON.parse(opts!.body!))
    if (seen.length === 1) return Response.json({ choices: [{ message: { role: 'assistant', content: 'Đây là tài sản.' } }] })
    return Response.json({ choices: [{ message: { role: 'assistant', content: JSON.stringify({
      thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: MAPPING, don_vi: 'kho', ly_do: 'Tài sản',
    }) } }] })
  })
  try {
    const got = await createMapper()({ source: KHO, shapes: shapesOf(ROWS, COLUMNS), units: UNITS })
    assert.equal(got.nguon, 'ai')
    assert.equal(seen.length, 2)
    assert.equal(seen[1].response_format?.json_schema?.name, 'propose_mapping')
  } finally {
    if (prev === undefined) delete process.env.LLM_PROVIDER
    else process.env.LLM_PROVIDER = prev
  }
})

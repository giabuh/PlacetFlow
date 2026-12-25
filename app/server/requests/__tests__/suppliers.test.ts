// SPDX-License-Identifier: Apache-2.0
// Suppliers by name for the field of a start form (spec D61): what the search refuses, what it answers, and what the form learns of it.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp, type AppDeps } from '../../index.ts'
import { ENTERPRISE_SOURCES } from '../../../test/support/test-sources.ts'
import { reasonFields } from '../../workflow/rules.ts'

const read = (name: string) => readFileSync(new URL('../../../processes/doanh-nghiep/' + name, import.meta.url), 'utf8')
const PURCHASE = read('mua-sam.bpmn20.xml')
const text = (id: string, over = {}) => ({ id, name: id, type: 'string', writable: true, required: false, ...over })
const FORM = [text('title', { required: true }), text('mstNcc'), text('tenNcc'), text('maSv')]
const VENDORS = [['9900100003', 'Công ty CP Thiết bị An Phát (mẫu)'], ['9900100008', 'Công ty TNHH Văn phòng phẩm Đại Phát (mẫu)'], ['9900100001', 'Công ty TNHH Phần mềm Vân Khê (mẫu)'],
  ...Array.from({ length: 12 }, (_, i) => ['88001000' + (10 + i), 'Hộ kinh doanh ' + (i + 1)])].map(([mst, ten]) => ({ mst, ten, ma_ncc: 'NCC', stk: '1903 5555 0001' }))
const REGISTERED = [{ view: 'mh_ncc', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name', stk: 'Vendor.bankAccount' }, phong_ban: 'Phòng Mua hàng', ca_nhan: false }]

async function site(t: TestContext, over: { xml?: string; registered?: unknown[] | Error; group?: string; reasons?: string[]; form?: unknown[]; heads?: string[] } = {}) {
  const paths: string[] = []
  const app = await buildApp({ logger: false,
    verifyUser: async () => ({ username: 'nv.mkt', name: 'Lan', roles: ['nhan-vien', ...(over.heads?.includes('nv.mkt') ? ['tp-mkt'] : [])], token: 'user' }), bffToken: async () => 'svc',
    idp: async (path: string) => ({ status: 200, body: (path.startsWith('/roles/tp-mkt/') ? over.heads ?? [] : ['giamdoc']).map((username) => ({ username })) }),
    reviewContent: async () => ({ flag: false, reason: '' }),
    ekgSync: { run: async () => ({}), touch() {}, start() {} }, live: { publish() {} },
    gw: async (_: string | null, path: string, opts: { raw?: boolean } = {}) => {
      paths.push(path)
      const def = { id: 'mua-sam:1:1', key: 'mua-sam', name: 'Đề nghị mua sắm' }
      if (path.includes('/dmn-repository/decisions?')) return { data: [{ deploymentId: 'd1', resourceName: 'x.dmn' }] }
      if (path.includes('/dmn-repository/deployments/')) return read('mua-sam.dieu-kien.dmn')
      if (opts.raw) return over.xml ?? PURCHASE
      if (path.includes('/identitylinks')) return [{ type: 'candidate', group: over.group ?? 'nhan-vien' }]
      if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [def] }
      if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [def] }
      if (path.startsWith('/workflow/repository/process-definitions/')) return def
      if (path.startsWith('/workflow/form/form-data?')) return { formProperties: over.form ?? FORM }
      if (path.startsWith('/data/ekg_nguon?')) { if (over.registered instanceof Error) throw over.registered; return over.registered ?? REGISTERED }
      if (path.startsWith('/data/mh_ncc_mst?select=mst,ten&')) return VENDORS
      if (path.startsWith('/data/mh_ncc_mst?mst=eq.')) return []
      if (path.startsWith('/data/can_bo?')) return [{ ma_cb: 'nv.mkt', don_vi: 'mkt', nhom_truong_don_vi: 'tp-mkt' }]
      if (path.startsWith('/data/dinh_muc_con_lai?')) return []
      if (path === '/data/nguon_du_lieu') return Object.values(ENTERPRISE_SOURCES)
      if (path === '/data/rpc/mh_ncc_mst_loi') return null
      if (path === '/workflow-dmn/dmn-rule/execute') return { resultVariables: (over.reasons ?? []).map((value) => [{ name: 'reason', value }]) }
      if (path.startsWith('/data/cau_hinh?')) return []
      if (path === '/data/vai_tro?ma=eq.ban-giam-doc&select=ten') return [{ ten: 'Ban Giám đốc' }]
      if (path === '/data/vai_tro?select=ma,ten') return [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]
      throw new Error('unexpected ' + path)
    } } as unknown as AppDeps)
  t.after(() => app.close())
  const call = async (method: 'GET' | 'POST', url: string, payload?: object) => app.inject({ method, url, headers: { authorization: 'Bearer x' }, ...(payload && { payload }) })
  const find = (q: string, field = 'mstNcc', processId = 'mua-sam:1:1') => call('GET', '/api/requests/suppliers?' + new URLSearchParams({ processId, field, q }))
  return { find, call, paths }
}
const lookup = (spec: string) => PURCHASE.replace('mh_ncc_mst:mst=mstNcc', spec)
const listsRead = (paths: string[]) => paths.filter((p) => /^\/data\/(?!ekg_nguon|cau_hinh)/.test(p))

test('nobody searches anything but the supplier list of a field they may fill in', async (t) => {
  const refused = async (over: Parameters<typeof site>[1], field?: string) => {
    const { find, paths } = await site(t, over)
    const res = await find('an phat', field)
    assert.equal(res.statusCode, 404, res.body)
    assert.deepEqual(listsRead(paths), [], 'no list was read')
  }
  await refused({ group: 'ban-giam-doc' }) // a process of others
  await refused({}, 'title') // a field nothing is looked up for
  await refused({}, 'initiator') // the key of the staff list, and no field of the form
  await refused({}, 'khong-co')
  await refused({ xml: lookup('students:student_id=maSv') }, 'maSv') // a list of people
  await refused({ xml: lookup('can_bo:ma_cb=maSv') }, 'maSv')
  await refused({ registered: [] }) // not registered, or not confirmed yet
  await refused({ registered: [{ ...REGISTERED[0], ca_nhan: true }] }) // suppliers who are people
  await refused({ registered: [{ ...REGISTERED[0], khai_niem: { mst: 'Vendor.bankAccount', ten: 'Vendor.name' } }] }) // keyed by something else than the tax code
  await refused({ form: [text('title'), text('mstNcc', { writable: false })] })
})

test('suppliers are found by name or number, without marks and capitals, eight at most and nothing but the two', async (t) => {
  const { find } = await site(t)
  const names = async (q: string) => ((await find(q)).json() as { name: string }[]).map((s) => s.name)
  assert.deepEqual((await find('an phat')).json(), [{ number: '9900100003', name: 'Công ty CP Thiết bị An Phát (mẫu)' }])
  assert.deepEqual(await names('THIẾT BỊ phát'), ['Công ty CP Thiết bị An Phát (mẫu)'])
  assert.deepEqual(await names('9900 100 008'), ['Công ty TNHH Văn phòng phẩm Đại Phát (mẫu)'])
  assert.equal((await names('hộ kinh doanh')).length, 8)
  assert.deepEqual(await names('a'), [], 'one letter is no question yet')
  assert.deepEqual(await names('không có ai'), [])
})

test('the search is limited per person', async (t) => {
  const { find } = await site(t)
  let last = 200
  for (let i = 0; i < 61; i++) last = (await find('a')).statusCode
  assert.equal(last, 429)
})

test('the form says which field finds suppliers and where the name of an unlisted one goes; without the registrations it is a plain field', async (t) => {
  const fieldsOf = async (s: Awaited<ReturnType<typeof site>>) => (await s.call('GET', '/api/processes')).json()[0].fields as { id: string; supplier?: unknown }[]
  const fields = await fieldsOf(await site(t))
  assert.deepEqual(fields.filter((f) => f.supplier).map((f) => [f.id, f.supplier]), [['mstNcc', { department: 'Phòng Mua hàng', nameField: 'tenNcc' }]])
  const down = await fieldsOf(await site(t, { registered: new Error('down') }))
  assert.deepEqual([down.length, down.some((f) => f.supplier)], [4, false])
})

test('before sending, the catalog names who may be asked: the head of the own unit, a group by its name, nobody guessed', async (t) => {
  const steps = async (xml?: string) => (await (await site(t, { xml })).call('GET', '/api/processes')).json()[0].steps
  assert.deepEqual(await steps(), [{ id: 'tpReview', name: 'Trưởng phòng duyệt', state: 'maybe', who: 'Trưởng đơn vị của bạn', review: true }, { id: 'bgdReview', name: 'Ban Giám đốc duyệt', state: 'maybe', who: 'Ban Giám đốc', when: 'khi vượt phần ngân sách còn lại của đơn vị hoặc vượt ngưỡng Trưởng phòng được duyệt', review: true }, { id: 'issue', name: 'Cấp phiếu phê duyệt', state: 'next' }], 'the rule, and no figure of it')
  const other = await steps(PURCHASE.replaceAll('can_bo:ma_cb=initiator', 'can_bo:ma_cb=title').replaceAll('candidateGroups="ban-giam-doc"', 'candidateGroups="nhom-la"'))
  assert.deepEqual(other.map((s: { who?: string }) => s.who), [undefined, undefined, undefined])
})

test('a head who sends reads who decides instead of them; with a second head it stays with their unit', async (t) => {
  const who = async (heads: string[]) => (await (await site(t, { heads })).call('GET', '/api/processes')).json()[0].steps.map((s: { who?: string }) => s.who)
  assert.deepEqual(await who(['nv.mkt']), ['Ban Giám đốc', 'Ban Giám đốc', undefined])
  assert.deepEqual(await who(['nv.mkt', 'pho.mkt']), ['Trưởng đơn vị của bạn', 'Ban Giám đốc', undefined])
  assert.deepEqual(await who(['tp.mkt']), ['Trưởng đơn vị của bạn', 'Ban Giám đốc', undefined])
})

test('a purchase without a supplier passes the check of its form, and the reason names the field it is about', async (t) => {
  const missing = 'Nhà cung cấp chưa có trong danh sách của Phòng Mua hàng', budget = 'Đơn vị chưa có định mức ngân sách năm nay'
  const ask = async (reasons: string[]) => (await (await site(t, { reasons })).call('POST', '/api/agent/preflight', { processId: 'mua-sam:1:1', values: { title: 'Máy tính', tenNcc: 'Cửa hàng Minh' }, rulesOnly: true })).json()
  const one = await ask([missing])
  assert.deepEqual([one.missing, one.rule.reasons, one.about], [[], [missing], { [missing]: 'mstNcc' }])
  assert.doesNotMatch(one.nextSteps.join(' '), /đơn vị xử lý/i, 'an exact reason needs no general sentence')
  const two = await ask([missing, budget])
  assert.deepEqual(two.about, { [missing]: 'mstNcc' }, 'the budget is nothing the sender typed')
  assert.match(two.nextSteps.join(' '), /đơn vị xử lý/i)
})

test('a reason is about the field its row reads, itself, in the value it is compared with, or through a chain of look-ups', () => {
  const lookups = [{ name: 'cb', from: 'initiator' }, { name: 'dm', from: 'cb_don_vi' }, { name: 'hp', from: 'maHp' }, { name: 'bm', from: 'hp_bo_mon' }]
  const table = (rows: [string, string, string][]) => `<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"><decision><decisionTable>${rows.map(([v], i) => `<input id="i${i}"><inputExpression><text>${v}</text></inputExpression></input>`).join('')}${rows.map(([, test, reason], r) =>
    `<rule>${rows.map((_, i) => `<inputEntry><text>${i === r ? test : '-'}</text></inputEntry>`).join('')}<outputEntry><text>"${reason}"</text></outputEntry></rule>`).join('')}</decisionTable></decision></definitions>`
  assert.deepEqual(reasonFields(table([['soTien', '&gt; 5', 'lớn'], ['dm_con_lai', '&lt; soTien', 'vượt'], ['bm_found', '== false', 'bộ môn'], ['cb_found', '== false', 'nhân viên'], ['loai', '== "soTien"', 'loại']]), lookups, ['soTien', 'maHp', 'loai']),
    { lớn: 'soTien', vượt: 'soTien', 'bộ môn': 'maHp', loại: 'loai' })
})

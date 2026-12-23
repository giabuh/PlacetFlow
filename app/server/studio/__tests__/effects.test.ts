// SPDX-License-Identifier: Apache-2.0
// What an application does without asking, as the installer, the Hub and the publish report say it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { BranchNode, CanvasGraph, CanvasNode } from '../../canvas/types.ts'
import { effectsOf, reviewPackage } from '../effects.ts'
import { plugins, purchase, registers } from '../fixtures/purchase.ts'
import { pack, readPackage, type Package } from '../package.ts'
import { packages } from '../templates.ts'

const node = (kind: 'screening' | 'issue', name: string) => ({ ...purchase().nodes.find((n) => n.id === 'lookup1')!, id: kind + '1', name, kind }) as CanvasNode
const open = { ma: 'mua-hang', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }

test('an ordinary application names what it writes and what it sends out', () => {
  const p = pack(purchase(), { id: 'mua-hang', version: '1.0.0', registers, plugins }) as Package
  assert.deepEqual(reviewPackage(p).effects.map((e) => [e.code, e.ask, e.text]), [
    ['record', false, 'Mỗi hồ sơ được ghi vào sổ dữ liệu “Danh mục vật tư”.'],
    ['rejects', false, 'Bước “Kiểm tra mã số thuế” tự từ chối hồ sơ, không ai xem, khi tiện ích “mst-check” trả lời “invalid”.'],
    ['plugin', false, 'Bước “Kiểm tra mã số thuế” gửi dữ liệu của hồ sơ cho tiện ích “mst-check”. Tiện ích có thể gọi dịch vụ bên ngoài.'],
    ['writes', false, 'Bước “Ghi vào kho” thêm dòng vào “Nguồn dữ liệu 2”, ghi các cột ma_phieu, trang_thai, bo_phan.']])
  for (const x of packages) assert.deepEqual(reviewPackage(x).effects.filter((e) => e.code !== 'skips'), [])
})

test('public access and deletion have to be agreed to, and nothing else', () => {
  const g = purchase()
  Object.assign(g.process, { starters: null, congKhai: open, luuTru: 30 })
  g.nodes.push(node('screening', 'Xem trước'), node('issue', ''))
  const all = effectsOf(g, { record: 'đơn' })
  assert.deepEqual(all.filter((e) => e.ask).map((e) => e.text), ['Người ngoài tổ chức tạo được đơn mà không cần đăng nhập, từ 07:30 đến 17:00.', 'Đơn đã kết thúc bị xóa hẳn sau 30 ngày và không khôi phục được.'])
  assert.deepEqual(all.filter((e) => !e.ask).map((e) => e.code), ['open-start', 'record', 'rejects', 'plugin', 'writes', 'ai', 'issues'])
  // An empty list is written as no list at all.
  g.process.starters = []
  assert.ok(effectsOf(g).some((e) => e.code === 'open-start'))
  assert.equal(all.at(-1)!.text, 'Một bước tự cấp văn bản.')
})

test('the key of an effect moves only when the effect does', () => {
  const keys = (edit: (g: ReturnType<typeof purchase>) => void = () => {}) => { const g = purchase(); g.process.luuTru = 30; edit(g); return effectsOf(g).map((e) => e.key) }
  const changed = (edit: Parameters<typeof keys>[0]) => { const before = keys(); return keys(edit).filter((k) => !before.includes(k)).map((k) => JSON.parse(k)[0]) }
  assert.deepEqual(changed((g) => { for (const n of g.nodes) n.name += ' 2' }), [])
  assert.deepEqual(changed((g) => { for (const n of g.nodes) if (n.kind === 'write') n.props = Object.fromEntries(Object.entries(n.props).reverse()) as typeof n.props }), [])
  assert.deepEqual(changed((g) => { g.process.luuTru = 7 }), ['deletes'])
  assert.deepEqual(changed((g) => { for (const n of g.nodes) if (n.kind === 'write') n.props.fields.pop() }), ['writes'])
  assert.deepEqual(changed((g) => { for (const n of g.nodes) if (n.kind === 'plugin') n.props.major = 2 }), ['plugin'])
})

const timed = (duration: string, target: string, id = 'approval1') => {
  const g = purchase()
  g.nodes.find((n) => n.id === id)!.timer = { id: 'hen', duration, edge: 'qua' }
  g.edges.push({ id: 'qua', source: id, port: 'timer', target, label: '' })
  return g
}
const of = (g: CanvasGraph, code: string) => effectsOf(g).filter((e) => e.code === code)
const APPROVED = purchase().nodes.find((n) => n.kind === 'end' && n.props.outcome === 'approved')!.id
const REJECTED = purchase().nodes.find((n) => n.kind === 'end' && n.props.outcome === 'rejected')!.id

test('a time limit says how long and where to, and is agreed to when it replaces an approval', () => {
  const said = (g: CanvasGraph) => of(g, 'timer').map((e) => [e.ask, e.text])
  assert.deepEqual(said(timed('PT1M', 'staff1')), [[true, 'Bước “Duyệt mua”: sau 1 phút chưa ai xử lý thì tự chuyển tới bước “Nhận hàng”. Hồ sơ có thể tới “Đã mua” mà không ai duyệt.']])
  assert.match(of(timed('PT0S', APPROVED), 'timer')[0].text, /không chờ ai xử lý, tự chuyển ngay tới kết quả được duyệt “Đã mua”/)
  assert.match(of(timed('P1DT2H30M', APPROVED), 'timer')[0].text, /sau 1 ngày 2 giờ 30 phút/)
  assert.deepEqual(said(timed('PT1M', REJECTED)), [[false, 'Bước “Duyệt mua”: sau 1 phút chưa ai xử lý thì tự chuyển tới kết quả từ chối “Không mua”.']])
  // Back to the rule and the branch, so to the same approval: a person still decides.
  assert.equal(of(timed('PT1M', 'rule1'), 'timer')[0].ask, false)
  assert.equal(of(timed('PT1M', 'staff2', 'staff1'), 'timer')[0].ask, false)
  // Another approval on the way stops it, unless that one has a time limit past it as well.
  const two = timed('PT1M', 'approval2')
  two.nodes.push({ ...structuredClone(two.nodes.find((n) => n.id === 'approval1')!), id: 'approval2', name: 'Duyệt lần hai', timer: null })
  two.edges.push({ id: 'h1', source: 'approval2', port: 'duyet', target: 'staff1', label: '' })
  assert.equal(of(two, 'timer')[0].ask, false)
  two.nodes.at(-1)!.timer = { id: 'hen2', duration: 'PT5M', edge: 'h2' }
  two.edges.push({ id: 'h2', source: 'approval2', port: 'timer', target: APPROVED, label: '' })
  assert.deepEqual(of(two, 'timer').map((e) => e.ask), [true, true])
  // The key follows the time and the place, not the names.
  const key = (g: CanvasGraph) => of(g, 'timer')[0].key
  assert.equal(new Set([key(timed('PT1M', 'staff1')), key(timed('PT2M', 'staff1')), key(timed('PT1M', APPROVED))]).size, 3)
  const g = timed('PT1M', 'staff1')
  for (const n of g.nodes) n.name += ' mới'
  assert.equal(key(g), key(timed('PT1M', 'staff1')))
})

test('a path round the approval is named with its condition and has to be agreed to', () => {
  const g = purchase()
  const gw = g.nodes.find((n) => n.id === 'gw1') as BranchNode
  gw.props.rows = [{ id: 'r1', reason: '', when: [{ var: 'soTien', op: '<', value: 5000000 }, { var: 'ca', op: '==', value: 'trong' }] }]
  g.edges.find((e) => e.source === 'gw1' && e.port === 'r1')!.target = 'staff1'
  const [e, ...others] = of(g, 'skips')
  assert.deepEqual([e.ask, e.node, others.length], [true, 'gw1', 0])
  assert.equal(e.text, 'Bước “Cần giám đốc?” cho hồ sơ tới kết quả được duyệt mà không ai duyệt, khi “Số tiền” nhỏ hơn “5000000” và “Ca nhận hàng” là “Trong giờ”.')
  // Always: whatever the branch finds.
  const always = structuredClone(g)
  for (const x of always.edges) if (x.source === 'gw1') x.target = 'staff1'
  assert.match(of(always, 'skips')[0].text, /; khi không phải trường hợp “Số tiền” nhỏ hơn “5000000” và “Ca nhận hàng” là “Trong giờ”\.$/)
  // A rule table decides: it is named, and a change in it is a change of the effect.
  const table = structuredClone(g)
  ;(table.nodes.find((n) => n.id === 'gw1') as BranchNode).props.rows[0].when = [{ var: 'capDuyet', op: '==', value: 'canary-truong-phong' }]
  const byTable = of(table, 'skips')[0]
  assert.match(byTable.text, /theo bảng quy tắc “Cấp duyệt”/)
  table.tables[0].rows[0].cells[0] = '< 900000000'
  assert.notEqual(of(table, 'skips')[0].key, byTable.key)
  assert.match(byTable.text, /“Cấp duyệt” là “Trưởng phòng canary”/)
  const shared = pack(table, { id: 'mua-hang', version: '1.0.0', registers, plugins: [] }) as Package
  assert.doesNotMatch(reviewPackage(shared).effects.map((e) => e.text).join(), /nhom-\d/, 'a position is called by its name')
  // A process nobody approves has no approval to go round. One with a limit says which cases stay under it.
  assert.deepEqual(packages.flatMap((p) => of(p.graph, 'skips').map((e) => [p.id, e.text])), [['thiet-bi', 'Bước “Vượt hạn mức?” cho hồ sơ tới kết quả được duyệt mà không ai duyệt, khi không phải trường hợp “Chi phí dự kiến” lớn hơn “5000000”.']])
  const limit = structuredClone(packages.find((p) => of(p.graph, 'skips').length)!.graph), before = of(limit, 'skips')[0].key
  for (const n of limit.nodes) if (n.kind === 'branch') n.props.rows[0].when[0].value = 1
  assert.notEqual(of(limit, 'skips')[0].key, before, 'the cases left over follow the limit of the other way')
})

test('an answer other than approval that still ends approved is named', () => {
  const g = purchase()
  g.edges.find((e) => e.source === 'approval1' && e.port === 'tu-choi')!.target = 'staff1'
  assert.deepEqual(of(g, 'skips').map((e) => [e.ask, e.text]), [[true, 'Bước “Duyệt mua”: trả lời “Từ chối” vẫn đưa hồ sơ tới kết quả được duyệt.']])
  // With one way out, the branch behind it reads the answer.
  const one = purchase()
  const at = one.nodes.findIndex((n) => n.id === 'approval1'), { props, ...rest } = one.nodes[at]
  one.nodes[at] = { ...rest, kind: 'approvalTask', props, parts: {} } as CanvasNode
  one.edges = one.edges.filter((e) => e.source !== 'approval1')
  const branch = (rows: [string, string, string][], otherwise: string) => {
    const x = structuredClone(one)
    x.nodes.push({ ...structuredClone(x.nodes.find((n) => n.id === 'gw1')!), id: 'gw2', name: 'Kết quả', props: { rows: rows.map(([value], i) => ({ id: 'k' + i, reason: '', when: [{ var: 'decision', op: '==', value }] })), otherwise: true } } as CanvasNode)
    x.edges.push({ id: 'k', source: 'approval1', port: 'out', target: 'gw2', label: '' }, ...rows.map(([, target], i) => ({ id: 'ke' + i, source: 'gw2', port: 'k' + i, target, label: '' })), { id: 'ko', source: 'gw2', port: 'otherwise', target: otherwise, label: '' })
    return of(x, 'skips').map((e) => e.text)
  }
  assert.deepEqual(branch([['duyet', 'staff1', ''], ['bo-sung', 'revise1', '']], REJECTED), [])
  assert.deepEqual(branch([['tu-choi', REJECTED, ''], ['bo-sung', 'revise1', '']], 'staff1'), [])
  assert.match(branch([['bo-sung', 'revise1', '']], 'staff1').join(), /trả lời “Từ chối” vẫn/)
})

test('a customized page without a group of its own is open to everybody in the application', () => {
  const g = purchase()
  assert.deepEqual(of(g, 'open-page'), [])
  g.process.workspace!.pages[1].audience = []
  assert.deepEqual(of(g, 'open-page').map((e) => [e.ask, e.text]), [[false, 'Trang “Bảng kho” không giới hạn nhóm: mọi người mở được ứng dụng đều xem được.']])
})

test('the installer hears about every one of them for the largest file, in little time', () => {
  const g = purchase()
  for (let i = 0; i < 150; i++) {
    g.nodes.push({ ...structuredClone(g.nodes.find((n) => n.id === 'approval1')!), id: 'a' + i, name: 'Duyệt ' + i, parts: {}, timer: { id: 'h' + i, duration: 'PT1M', edge: 'ht' + i } } as CanvasNode)
    g.edges.push({ id: 'ht' + i, source: 'a' + i, port: 'timer', target: i ? 'a' + (i - 1) : APPROVED, label: '' }, { id: 'hd' + i, source: 'a' + i, port: 'tu-choi', target: 'staff1', label: '' })
  }
  const from = performance.now(), all = effectsOf(g)
  assert.equal(all.filter((e) => e.code === 'timer' && e.ask).length, 150)
  assert.ok(performance.now() - from < 500)
})

test('a link that looks like an application of this place is refused', () => {
  const p = pack(purchase(), { id: 'mua-hang', version: '1.0.0', registers, plugins }) as Package
  const r = readPackage(JSON.stringify(p).replaceAll('quy-trinh-1', 'pfapp-moi'))
  assert.match('problems' in r ? r.problems.join() : '', /thành phần cần có/)
})

// The maintenance template with every case sent to approval, and a time limit on the step before it.
const repair = (edit: (g: CanvasGraph) => void = () => {}) => {
  const g = structuredClone(packages.find((p) => p.id === 'thiet-bi')!.graph)
  g.nodes = g.nodes.filter((n) => n.id !== 'limit')
  g.edges = g.edges.filter((e) => e.source !== 'limit').map((e) => (e.target === 'limit' ? { ...e, target: 'approve' } : e))
  edit(g)
  return g
}
const limit = (g: CanvasGraph, id: string, target: string) => {
  g.nodes.find((n) => n.id === id)!.timer = { id: 'h-' + id, duration: 'PT1M', edge: 't-' + id }
  g.edges.push({ id: 't-' + id, source: id, port: 'timer', target, label: '' })
}
const link = (g: CanvasGraph, source: string, port: string, target: string) => g.edges.push({ id: source + port, source, port, target, label: '' })
const timers = (g: CanvasGraph) => of(g, 'timer').map((e) => [e.node, e.ask])

test('a time limit before the only approval that leads round it has to be agreed to', () => {
  const g = repair((x) => limit(x, 'inspect', 'accept'))
  assert.deepEqual(of(g, 'timer').map((e) => [e.ask, e.text]), [[true, 'Bước “Kiểm tra”: sau 1 phút chưa ai xử lý thì tự chuyển tới bước “Nghiệm thu”. Hồ sơ có thể tới “Đã sửa xong” mà không ai duyệt.']])
  assert.deepEqual(of(g, 'skips'), [], 'said once, where it happens')
  // On to the approval, or after it: a person decides, or has.
  assert.deepEqual(timers(repair((x) => limit(x, 'inspect', 'approve'))), [['inspect', false]])
  assert.deepEqual(timers(repair((x) => limit(x, 'repair', 'accept'))), [['repair', false]])
  // Two limits in a row, the second past the approval.
  assert.deepEqual(timers(repair((x) => { limit(x, 'inspect', 'approve'); limit(x, 'approve', 'repair') })), [['inspect', true], ['approve', true]])
  // The template itself lets small repairs round the approval. That is said at the branch, not again behind it.
  const small = structuredClone(packages.find((p) => p.id === 'thiet-bi')!.graph)
  limit(small, 'repair', 'accept')
  assert.deepEqual([timers(small), of(small, 'skips').length], [[['repair', false]], 1])
  // Without any approval there is none to go round.
  const plain = repair((x) => { x.edges = x.edges.filter((e) => e.source !== 'approve').map((e) => (e.target === 'approve' ? { ...e, target: 'repair' } : e)); x.nodes = x.nodes.filter((n) => n.id !== 'approve'); limit(x, 'inspect', 'accept') })
  assert.deepEqual(timers(plain), [['inspect', false]])
})

test('a case sent back is not approved, whatever happens to it then', () => {
  const back = (edit: (g: CanvasGraph) => void) => repair((g) => {
    const approve = g.nodes.find((n) => n.id === 'approve')!
    ;(approve.props as { decisions: string[] }).decisions.push('bo-sung')
    g.nodes.push({ ...structuredClone(g.nodes.find((n) => n.id === 'inspect')!), id: 'edit', name: 'Bổ sung', kind: 'revise', props: { fields: [] } } as CanvasNode)
    link(g, 'approve', 'bo-sung', 'edit')
    edit(g)
  })
  assert.deepEqual(effectsOf(back((g) => link(g, 'edit', 'out', 'approve'))).filter((e) => e.ask), [])
  // Its time limit leads past the approval.
  const late = back((g) => { link(g, 'edit', 'out', 'approve'); limit(g, 'edit', 'repair') })
  assert.deepEqual(effectsOf(late).filter((e) => e.ask).map((e) => [e.code, e.node]), [['timer', 'edit']])
  // So does a branch behind it.
  const round = back((g) => {
    g.nodes.push({ ...structuredClone(g.nodes.find((n) => n.id === 'edit')!), id: 'small', name: 'Nhỏ?', kind: 'branch', props: { rows: [{ id: 'r', reason: '', when: [{ var: 'cost', op: '<', value: 10 }] }], otherwise: true } } as CanvasNode)
    link(g, 'edit', 'out', 'small'); link(g, 'small', 'r', 'repair'); link(g, 'small', 'otherwise', 'approve')
  })
  assert.deepEqual(effectsOf(round).filter((e) => e.ask).map((e) => [e.code, e.node]), [['skips', 'small']])
})

test('a refusal nobody gave is named, also where the time runs out or a branch pretends to read an answer', () => {
  const g = repair((x) => {
    x.nodes.push({ ...structuredClone(x.nodes.find((n) => n.id === 'inspect')!), id: 'check', name: 'Lọc', kind: 'branch', props: { rows: [{ id: 'r', reason: '', when: [{ var: 'decision', op: '==', value: 'duyet' }] }], otherwise: true } } as CanvasNode)
    x.edges.find((e) => e.source === 'inspect')!.target = 'check'
    link(x, 'check', 'r', 'approve'); link(x, 'check', 'otherwise', REJECTED)
  })
  assert.deepEqual(of(g, 'rejects').map((e) => e.node), ['check'], 'nobody has answered before the first approval')
  // Behind an approval, only the amount decides here.
  const mixed = purchase()
  mixed.edges.find((e) => e.source === 'approval1' && e.port === 'duyet')!.target = 'big'
  mixed.nodes.push({ ...structuredClone(mixed.nodes.find((n) => n.id === 'gw1')!), id: 'big', name: 'Quá lớn?', props: { rows: [{ id: 'r', reason: '', when: [{ var: 'soTien', op: '>', value: 9 }] }, { id: 'd', reason: '', when: [{ var: 'decision', op: '==', value: 'duyet' }] }], otherwise: true } } as CanvasNode)
  link(mixed, 'big', 'r', REJECTED); link(mixed, 'big', 'd', 'staff1'); link(mixed, 'big', 'otherwise', REJECTED)
  assert.match(of(mixed, 'rejects').find((e) => e.node === 'big')!.text, /khi “Số tiền” lớn hơn “9”\.$/)
  // Said yes and refused all the same: named, in the words of the approval.
  mixed.edges.find((e) => e.source === 'big' && e.port === 'd')!.target = REJECTED
  assert.match(of(mixed, 'rejects').find((e) => e.node === 'big')!.text, /“Kết quả duyệt” là “Duyệt”/)
  // A time limit that reaches the refusal by automatic steps only.
  const slow = purchase()
  slow.nodes.push({ ...structuredClone(slow.nodes.find((n) => n.id === 'rule1')!), id: 'rule2', name: 'Tính lại' })
  link(slow, 'rule2', 'out', REJECTED); limit(slow, 'approval1', 'rule2')
  const [e] = of(slow, 'timer')
  assert.deepEqual([e.ask, e.text], [false, 'Bước “Duyệt mua”: sau 1 phút chưa ai xử lý thì tự chuyển tới bước “Tính lại”. Hồ sơ có thể tới “Không mua” mà không ai xem.'])
})

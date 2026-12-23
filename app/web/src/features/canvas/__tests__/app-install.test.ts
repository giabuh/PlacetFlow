// SPDX-License-Identifier: Apache-2.0
// Installing a shared application: reading the file, comparing it with what the organization has, and the draft.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crc32, deflateRawSync } from 'node:zlib'
import { checkGraphShape } from '../../../../../server/canvas/shape.ts'
import { pack, type Package } from '../../../../../server/studio/package.ts'
import { rekey } from '../../../../../server/studio/rekey.ts'
import { packages, templates } from '../../../../../server/studio/templates.ts'
import { studioKey } from '../../../../../server/studio/workspace.ts'
import { plugins, purchase, registers } from '../../../../../server/studio/fixtures/purchase.ts'
import valid from '../../../../../server/studio/enrollment/fixtures/valid.json' with { type: 'json' }
import { appFindings } from '../model/app-workspace.ts'
import { asApp } from '../model/app-release.ts'
import { compareRegister, draftOf, emptyChoices, leftOver, missingColumns, linksOf, pluginStates, readApplication, suggestedRole, type Choices, type InstallBook } from '../model/app-install.ts'
import type { CatalogPlugin } from '../model/types.ts'

const shared = pack(purchase(), { id: 'mua-hang', version: '1.0.0', registers, plugins }) as Package
const bytesFile = (name: string, content: string | Uint8Array) => { const b = typeof content === 'string' ? new TextEncoder().encode(content) : content; return { name, size: b.length, arrayBuffer: async () => new Uint8Array(b).buffer } }
// One compressed entry, as the Hub's download has.
function zipped(name: string, data: string) {
  const [n, plain] = [Buffer.from(name), Buffer.from(data)]
  const packed = deflateRawSync(plain)
  const head = Buffer.alloc(26)
  head.writeUInt16LE(20, 0); head.writeUInt16LE(8, 4)
  head.writeUInt32LE(crc32(plain), 10); head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(plain.length, 18); head.writeUInt16LE(n.length, 22)
  const local = Buffer.concat([Buffer.from('PK\x03\x04'), head, n, packed])
  const central = Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), head, Buffer.alloc(14), n])
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(local.length, 16)
  return bytesFile('goi.zip', new Uint8Array(Buffer.concat([local, central, end])))
}
const BOOK = '11111111-1111-4111-8111-111111111111'
const choices = (): Choices => ({ ...emptyChoices(shared), slots: Object.fromEntries(shared.slots.map((s) => [s.id, 'mot-nhom'])) })

test('the file from the Hub opens as a zip or as JSON, up to the size a package may have', async () => {
  const text = JSON.stringify(shared)
  assert.deepEqual(await readApplication(bytesFile('application.json', text)), JSON.parse(text))
  assert.deepEqual(await readApplication(zipped('application.json', text)), JSON.parse(text))
  // White space keeps the content valid and passes the 256 KB of a BPMN package.
  const big = text + ' '.repeat(500 * 1024 - text.length)
  assert.equal((await readApplication(zipped('application.json', big))).id, 'mua-hang')
  await assert.rejects(readApplication(zipped('application.json', text + ' '.repeat(600 * 1024))), /512 KB/)
})

test('an older application opens too, and any other file says why it cannot', async () => {
  assert.deepEqual((await readApplication(bytesFile('application.json', JSON.stringify(templates[1])))).slots.map((s) => s.name), ['Quản lý ứng dụng', 'Người tạo hồ sơ', 'Kiểm đếm', 'Cất hàng'])
  await assert.rejects(readApplication(bytesFile('application.json', JSON.stringify(valid))), /định dạng 1/)
  await assert.rejects(readApplication(bytesFile('application.json', JSON.stringify({ ...shared, format: 'placetflow-application/4' }))), /mới hơn/)
  await assert.rejects(readApplication(bytesFile('application.json', '{')), /JSON/)
  await assert.rejects(readApplication(bytesFile('quy-trinh.bpmn', 'x')), /application\.json/)
  await assert.rejects(readApplication(zipped('goi.json', '{}')), /goi\.json/)
})

test('a group is suggested only for the same name', () => {
  const roles = [{ ma: 'kho', ten: 'Cất hàng' }, { ma: 'kt', ten: 'Kế toán' }]
  assert.equal(suggestedRole('cất hàng', roles)?.ma, 'kho')
  assert.equal(suggestedRole('Nhận hàng', roles), undefined)
})

test('plugins are ready, missing or on another version', () => {
  const have = (version: string, operation?: string) => [{ id: 'mst-check', version, ...(operation && { operation }) }] as CatalogPlugin[]
  const state = (p: Package, list: CatalogPlugin[]) => pluginStates(p, list)[0].state
  assert.deepEqual([[], have('1.4.0'), have('1.10.0'), have('1.3.9'), have('2.0.0')].map((x) => state(shared, x)), ['missing', 'ready', 'ready', 'version', 'version'])
  const pinned = { ...shared, requirements: [{ id: 'mst-check', operation: 'tra', version: '1.4.0' }] }
  assert.deepEqual([have('1.4.0', 'tra'), have('1.5.0', 'tra'), have('1.4.0', 'khac')].map((x) => state(pinned, x)), ['ready', 'version', 'version'])
})

test('an existing register is compared column by column', () => {
  const book = (more: Partial<InstallBook> = {}): InstallBook => ({ id: BOOK, name: 'Vật tư', fields: registers[0].fields, parent: null, manage: true, ...more })
  const compare = (more?: Partial<InstallBook>) => compareRegister(shared, 'so-1', book(more))
  assert.deepEqual(compare(), { blocks: [], differs: [] })
  assert.match(compare({ manage: false }).blocks[0], /không quản lý/)
  assert.match(compare({ parent: BOOK }).blocks[0], /mã liên kết/)
  assert.match(compare({ fields: undefined }).blocks[0], /Chưa đọc được/)
  const swapped = compare({ fields: [...registers[0].fields].reverse() })
  assert.ok(swapped.blocks.length)
  assert.equal(swapped.differs[0], 'Cột 1 là “Đơn giá” (Số), gói cần “Tên vật tư” (Văn bản).')
  assert.match(compare({ fields: registers[0].fields.slice(0, 1) }).differs[0], /Thiếu cột 2/)
  // Another name for a column of the same type does not stop the application, but the person is told.
  assert.deepEqual(compare({ fields: [{ ...registers[0].fields[0], name: 'Hàng' }, registers[0].fields[1]] }), { blocks: [], differs: ['Cột 1 là “Hàng” (Văn bản), gói cần “Tên vật tư” (Văn bản).'] })
})

test('a data source without a needed column is told apart', () => {
  const [need] = linksOf(shared, 'source')
  assert.deepEqual(missingColumns(need, { view: 'nhan_su', cot: { ma_nv: {} } }), ['chuc_vu'])
})

test('the draft starts itself and leaves what was skipped to the Canvas', () => {
  const g = draftOf(shared, choices(), { 'so-1': BOOK })
  assert.deepEqual([g.process.key, g.process.keySource, g.process.managers], ['pfapp-moi', 'imported', ['mot-nhom']])
  const buttons = g.process.workspace!.pages[1].blocks.flatMap((b) => (b.type === 'tabs' ? b.children! : [b])).flatMap((b) => (b.action?.kind === 'start' ? [b.action.workflow] : []))
  assert.deepEqual(buttons, ['quy-trinh-1', 'pfapp-moi'])
  assert.deepEqual(g.process.workspace!.workflows, ['pfapp-moi'])
  assert.deepEqual(g.imports!.unresolved.map((u) => u.kind), ['source', 'source'])
  assert.deepEqual(appFindings(g).map((f) => f.code), ['app-workflow-missing'])
  assert.deepEqual(checkGraphShape(g).findings, [])
  const c = choices()
  assert.deepEqual(leftOver(shared, c, []).map((x) => x.what), ['Nguồn dữ liệu 1', 'Nguồn dữ liệu 2', 'Báo hỏng', 'mst-check', 'Kiểm tra mã số thuế'])
  c.sources = { nguon_1: 'nhan_su', nguon_2: 'kho' }
  c.workflows = { 'quy-trinh-1': 'bao-tri' }
  const full = draftOf(shared, c, { 'so-1': BOOK })
  assert.equal(full.imports, null)
  assert.deepEqual(appFindings(full), [])
})

test('a button that starts the same application follows every change of its key', () => {
  const started = (g: ReturnType<typeof draftOf>) => g.process.workspace!.pages.flatMap((p) => p.blocks).flatMap(function all(b): string[] { return [...(b.action?.kind === 'start' ? [b.action.workflow] : []), ...(b.children ?? []).flatMap(all)] })
  const draft = draftOf(shared, choices(), { 'so-1': BOOK })
  // A name that gives no key of its own, in another alphabet or empty of letters, changes nothing.
  for (const name of ['購買', '123', 'Mua sắm']) {
    const named = draftOf({ ...shared, graph: { ...shared.graph, process: { ...shared.graph.process, name } } }, choices(), { 'so-1': BOOK })
    assert.deepEqual([started(named), named.process.workspace!.workflows], [['quy-trinh-1', 'pfapp-moi'], ['pfapp-moi']], name)
  }
  // The Canvas puts its stand-in there, then the server the real key.
  const saved = rekey(asApp(draft), 'pfapp-0123456789abcdef', 'deployed')
  assert.deepEqual(started(saved), ['quy-trinh-1', 'pfapp-0123456789abcdef'])
  assert.deepEqual(saved.process.workspace!.workflows, ['pfapp-0123456789abcdef'])
  assert.deepEqual(started(draft), ['quy-trinh-1', 'pfapp-moi'])
})

test('a button to a real workflow keeps it when the application would get the same key', () => {
  const started = (g: ReturnType<typeof draftOf>) => g.process.workspace!.pages.flatMap((p) => p.blocks).flatMap(function all(b): string[] { return [...(b.action?.kind === 'start' ? [b.action.workflow] : []), ...(b.children ?? []).flatMap(all)] })
  const ID = '12345678-1234-4321-a000-000000000000', own = studioKey(ID)
  for (const key of [shared.id, 'bao-tri']) {
    const c = choices()
    c.workflows = { 'quy-trinh-1': key }
    // Every key it gets on the way: the installed draft, the stand-in that is sent, the one from its id.
    const saved = asApp(rekey(asApp(draftOf(shared, c, { 'so-1': BOOK })), own, 'deployed'), ID)
    assert.deepEqual([started(saved), saved.process.workspace!.workflows], [[key, own], [key, own]])
  }
})

test('a package without registers or links needs only groups', () => {
  for (const p of packages) {
    const c = emptyChoices(p)
    c.slots = Object.fromEntries(p.slots.map((s) => [s.id, 'mot-nhom']))
    assert.deepEqual([leftOver(p, c, []), appFindings(draftOf(p, c, {}))], [[], []])
    assert.throws(() => draftOf(p, emptyChoices(p), {}), /Hãy chọn/)
  }
})

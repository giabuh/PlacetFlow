// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { pack, packageFormat, type Package } from '../../app/server/studio/package.ts'
import { plugins, purchase, registers } from '../../app/server/studio/fixtures/purchase.ts'
import { board } from '../../app/server/studio/fixtures/layout.ts'
import { packages } from '../../app/server/studio/templates.ts'
import type { PackDetailResponse, UploadCheckResponse } from '../src/worker/types.ts'
import { call, login, makeEnv, mstText } from './helpers.ts'
import { reviewPackage } from '../../app/server/studio/effects.ts'
import { applicationView, checkPack } from '../src/worker/rules.ts'

const fixture = (name: string) => readFileSync(new URL('../../app/server/studio/enrollment/fixtures/' + name + '.json', import.meta.url), 'utf8')
const preview = (name: string, version = '1.0.0') => checkPack({ slug: 'ghi-danh', version,
  files: [{ name: 'application.json', content: fixture(name) }] })

test('an application package has a preview, exact built-ins and a single portable download', () => {
  const result = preview('valid')
  assert.deepEqual(result.problems, [])
  assert.equal(result.graphs[0].graph.nodes[1].staff, true)
  assert.match(result.description, /register.enroll 1.0.0/)
  const files = JSON.parse(result.content)
  assert.equal(files.length, 1)
  assert.deepEqual(JSON.parse(files[0].content), JSON.parse(fixture('valid')))
  assert.ok(preview('incompatible').problems.length)
  assert.ok(preview('valid', '1.1.0').problems.length)
  const mixed = checkPack({ slug: 'ghi-danh', version: '1.0.0', files: [...files, { name: 'records.csv', content: 'private' }] })
  assert.ok(mixed.problems.length)
})

test('Hub uses the app operation contract and rejects a duplicated operation', async () => {
  const { checkPlugin } = await import('../src/worker/rules.ts')
  const raw = readFileSync(new URL('../../app/server/plugins/__tests__/fixtures/training-tools.json', import.meta.url), 'utf8')
  assert.deepEqual(checkPlugin(raw).problems, [])
  const m = JSON.parse(raw)
  m.operations[1].id = m.operations[0].id
  assert.ok(checkPlugin(JSON.stringify(m)).problems.length)
})

test('placement guidance round-trips through the Hub without admitting custom styles or scripts', () => {
  const manifest = JSON.parse(fixture('valid'))
  const layout = { columns: 1, density: 'compact', notes: [{ section: 'form', style: 'accent', text: 'Kiểm tra tên lớp' }] }
  manifest.page.layout = layout
  const inspect = () => checkPack({ slug: 'ghi-danh', version: '1.0.0',
    files: [{ name: 'application.json', content: JSON.stringify(manifest) }] })
  const result = inspect()
  assert.deepEqual(result.problems, [])
  assert.deepEqual(JSON.parse(JSON.parse(result.content)[0].content).page.layout, layout)
  manifest.page.layout.notes[0].text = '<script>'
  assert.ok(inspect().problems.length)
  manifest.page.layout = { ...layout, notes: [], css: 'display:none' }
  assert.ok(inspect().problems.length)
})

test('a bundled child requires workflow.call and previews both staff steps in the right order', () => {
  const pack = JSON.parse(fixture('valid'))
  pack.payment = { child:true, step:'payment', before:'placement', action:'task.complete', heading:'Thu học phí',button:'Đã thu' }
  const check = () => checkPack({slug:pack.id,version:pack.version,files:[{name:'application.json',content:JSON.stringify(pack)}]})
  assert.ok(check().problems.length)
  pack.requirements.push({id:'workflow.call',version:'1.0.0'})
  const result = check()
  assert.deepEqual(result.problems,[])
  assert.deepEqual(result.graphs[0].graph.nodes.map(n => n.id).slice(0,3),['start','payment','placement'])
  assert.deepEqual(result.graphs[0].graph.edges.slice(0,2),[{from:'start',to:'payment'},{from:'payment',to:'placement'}])
  assert.match(result.description,/workflow.call/)
})

test('a parallel review requires its operation and previews both paths including refusal', () => {
  const pack = JSON.parse(fixture('valid'))
  pack.payment = { parallel:true, child:true, step:'payment', before:'placement', action:'task.complete', heading:'Thu học phí',button:'Đã thu' }
  const check = () => checkPack({slug:pack.id, version:pack.version, files:[{name:'application.json',content:JSON.stringify(pack)}]})
  pack.requirements.push({id:'workflow.call',version:'1.0.0'})
  assert.ok(check().problems.length)
  pack.requirements.push({id:'workflow.parallel',version:'1.0.0'})
  const result = check()
  assert.deepEqual(result.problems,[])
  const {edges,nodes} = result.graphs[0].graph
  assert.deepEqual(edges.filter(e => e.from === 'split').map(e => e.to),['reviewOne','reviewTwo'])
  assert.deepEqual(edges.filter(e => e.to === 'join').map(e => e.from),['reviewOne','reviewTwo'])
  assert.equal(nodes.filter(n => n.kind === 'endEvent').length,2)
})

test('a register or UI preset cannot carry real records, scripts, recipients, local rights, or live connections', () => {
  const data = {format:'placetflow-resource/1',title:'Thiết bị',version:'1.0.0',id:'assets',
    kind:'register',fields:[{name:'Ngày',type:'date',required:true}]}
  for (const change of [{rows:[]},{reader:'staff'},{owner:'private'},{schedule:{}},{webhook:'external'},
    {fields:[{...data.fields[0],value:'real'}]}, {kind:'automation',inspection:{due:0,team:0}},
    {kind:'theme',palette:'url(script)'},{kind:'component',layout:{html:'<script>'}}]) {
    const files = [{name:'resource.json',content:JSON.stringify({...data,...change})}]
    assert.ok(checkPack({slug:data.id,version:data.version,files}).problems.length)
  }
})

test('dependencies follow referenced BPMN operations across the entire pack and reject incompatible pins', () => {
  const files = [{name:'goi.json',content:'{"ten":"Lịch bảo trì"}'},{name:'don-vi.csv',content:'ma_dv,ten,truong\n'}]
  const add = (name:string,version:string) => {
    const decl = {plugin:'asset-calendar',major:1,operation:'nextDate',version,config:{},inputs:{}}
    const content = '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:f="http://flowable.org/bpmn"><process id="a"><dataObject id="plugin_task"><extensionElements><f:value>'+JSON.stringify(decl)+'</f:value></extensionElements></dataObject><startEvent id="start"/></process></definitions>'
    files.push({name:name+'.bpmn20.xml',content})
  }
  const check = () => checkPack({slug:'asset-work',version:'1.0.0',files})
  add('first','1.2.0')
  add('second','1.2.0')
  assert.deepEqual(check().problems,[])
  assert.deepEqual(check().needs,[{id:'asset-calendar',minVersion:'1.2.0'}])
  add('third','1.3.0')
  assert.ok(check().problems.some(x => x.includes('third')))
})

import { templates } from '../../app/server/studio/templates.ts'
for (const m of templates) test('portable staff workflow ' + m.id, () => {
  const check = (value: unknown) => checkPack({ slug:m.id, version:m.version, files:[{ name:'application.json',content:JSON.stringify(value) }] })
  const result = check(m)
  assert.deepEqual(result.problems, [])
  assert.equal(result.graphs[0].graph.nodes.length,m.steps.length+2)
  assert.deepEqual(JSON.parse(JSON.parse(result.content)[0].content),m)
  assert.ok(check({...m,managers:['local']}).problems.length)
})

const shared = pack(purchase(), { id: 'mua-hang', version: '1.0.0', registers, plugins }) as Package
const inspect = (value: unknown, slug = 'mua-hang') => checkPack({ slug, version: '1.0.0', files: [{ name: 'application.json', content: typeof value === 'string' ? value : JSON.stringify(value) }] })

test('a full application shows its diagram, needs and description, and is stored as uploaded', () => {
  assert.equal(shared.format, packageFormat)
  const r = inspect(shared)
  assert.deepEqual(r.problems, [])
  assert.deepEqual([r.title, r.description], ['Mua hàng', 'Đề nghị, duyệt và nhận hàng'])
  assert.deepEqual(r.needs, [{ id: 'mst-check', minVersion: '1.4.0' }])
  const { nodes, edges } = r.graphs[0].graph
  assert.equal(nodes.find((n) => n.id === 'approval1')!.review, true)
  assert.ok(edges.some((e) => e.to === 'end-rejected' && e.label === 'Từ chối'))
  assert.deepEqual(JSON.parse(JSON.parse(r.content)[0].content), shared)
  for (const p of packages) assert.deepEqual(inspect(p, p.id).problems, [])
})

test('the Hub shows what a group gets to do and what the application does, not what the file says', () => {
  const lying = structuredClone(shared)
  for (const s of lying.slots) Object.assign(s, { name: 'Người tạo hồ sơ', use: 'Tạo hồ sơ' })
  Object.assign(lying.graph.process, { luuTru: 1, starters: null })
  // Without its starters one position is no longer used.
  lying.slots = lying.slots.filter((s) => s.id !== 'nhom-2')
  const r = inspect(lying)
  assert.deepEqual(r.problems, [])
  const view = applicationView(JSON.parse(r.content))!
  assert.ok(view.slots.some((s) => s.uses.some((u) => u.startsWith('Duyệt bước “Duyệt mua”'))))
  assert.deepEqual(view.effects.filter((e) => e.ask).map((e) => e.code), ['deletes'])
  assert.ok(view.effects.some((e) => e.code === 'open-start'))
})

test('a large application is shown in part and says so, what needs agreement first', () => {
  const large = structuredClone(shared), { nodes, edges, process } = large.graph
  const staff = nodes.find((n) => n.id === 'staff2')!
  for (let i = 0; i < 180; i++) {
    nodes.push({ ...structuredClone(staff), id: 's' + i, name: 'Bước ' + i, props: { ...staff.props, fields: Array.from({ length: 12 }, (_, k) => ({ id: 'f' + i + 'x' + k, name: 'Mục ' + i + ' ' + k, type: 'string', required: true })) } } as typeof staff)
    edges.push({ id: 'g' + i, source: 's' + i, port: 'out', target: i < 179 ? 's' + (i + 1) : 'write1', label: '' })
  }
  edges.find((e) => e.id === 'f12')!.target = 's0'
  process.luuTru = 5
  const text = JSON.stringify(large), from = performance.now()
  const view = applicationView([{ name: 'application.json', content: text }])!
  assert.ok(performance.now() - from < 2000)
  assert.ok(text.length > 150_000 && JSON.stringify(view).length < 500_000, String(JSON.stringify(view).length))
  assert.equal(view.cut, true)
  assert.equal(view.effects[0].code, 'deletes')
  const slot = view.slots.find((s) => s.more)!
  assert.deepEqual([slot.uses.length, slot.more > 100], [30, true])
  assert.ok(view.pages.some((p) => p.blocks.some((b) => b.more)))
})

test('an application the hub cannot vouch for is refused with a reason', () => {
  assert.match(inspect({ ...shared, format: 'placetflow-application/4' }).problems[0], /mới hơn/)
  assert.match(inspect({ ...shared, slots: [...shared.slots, shared.slots[0]] }).problems.join(), /trùng/)
  assert.match(inspect({ ...shared, slots: shared.slots.slice(1) }).problems.join(), /không khai báo/)
  assert.match(inspect({ ...shared, description: 'x'.repeat(513 * 1024) }).problems[0], /512 KB/)
  assert.match(inspect(JSON.stringify(shared).replace('"type":"tabs"', '"type":"iframe"')).problems[0], /“iframe”/)
  assert.ok(inspect(shared, 'ten-khac').problems.length)
  assert.ok(inspect(null).problems.length)
})

test('the page of an application lists its pages, groups, registers and links, for formats 2 and 3', async () => {
  const env = await makeEnv(), admin = await login(env, 9, 'kiem-duyet')
  const publish = async (value: { id: string; version: string }) => {
    const body = { kind: 'pack', slug: value.id, version: value.version, tags: ['khac'], files: [{ name: 'application.json', content: JSON.stringify(value) }] }
    const checked = await call<UploadCheckResponse>(env, 'POST', '/api/upload/check', { cookie: admin, body })
    const up = await call<{ id: string }>(env, 'POST', '/api/upload', { cookie: admin, body })
    assert.equal(up.status, 201, up.text)
    assert.equal((await call(env, 'POST', '/api/review/' + up.json.id + '/approve', { cookie: admin, body: {} })).status, 200)
    return { checked: checked.json, detail: (await call<PackDetailResponse>(env, 'GET', '/api/items/pack/' + value.id)).json }
  }
  const { checked, detail } = await publish(shared)
  assert.match(checked.warnings.join(), /mst-check/)
  assert.equal(detail.resource, 'application')
  assert.deepEqual(detail.needs, [{ id: 'mst-check', minVersion: '1.4.0', onHub: false, ready: false }])
  const app = detail.application!
  assert.deepEqual(app.pages.map((p) => [p.title, p.generated]).filter(([, generated]) => !generated), [['Nhận hàng', false], ['Bảng kho', false]])
  const { slots, effects } = reviewPackage(shared)
  assert.deepEqual([app.slots.map((s) => [s.label, s.uses]), app.effects.map((e) => e.text)], [slots.map((s) => [s.label, s.uses]), effects.map((e) => e.text)], 'the Hub and the installer say the same')
  assert.deepEqual([app.effects.map((e) => e.code), app.cut], [['record', 'rejects', 'plugin', 'writes'], false])
  assert.deepEqual(app.registers, shared.registers)
  assert.deepEqual(app.links.map((l) => l.kind), ['source', 'source', 'workflow'])
  const form = app.pages.find((p) => p.kind === 'create')!.blocks[0]
  assert.deepEqual(form.fields!.slice(0, 2).map((f) => f.name), ['Nội dung', 'Số tiền'])

  const older = await publish(templates[0])
  assert.deepEqual(older.detail.application!.slots.map((s) => s.label), ['Quản lý ứng dụng', 'Người tạo hồ sơ', ...templates[0].steps.map((s) => s.name)].map((s) => '“' + s + '”'))
  assert.equal(older.detail.application!.pages.length, 3 + templates[0].steps.length)
  const oldest = await publish(JSON.parse(fixture('valid')))
  assert.equal(oldest.detail.application, null)
})

test('a plugin the hub already has gives no warning', async () => {
  const env = await makeEnv(), admin = await login(env, 9, 'kiem-duyet')
  const up = await call<{ id: string }>(env, 'POST', '/api/upload', { cookie: admin, body: { kind: 'plugin', manifest: mstText, tags: ['ke-toan'] } })
  await call(env, 'POST', '/api/review/' + up.json.id + '/approve', { cookie: admin, body: {} })
  const body = { kind: 'pack', slug: shared.id, version: shared.version, tags: ['khac'], files: [{ name: 'application.json', content: JSON.stringify(shared) }] }
  assert.deepEqual((await call<UploadCheckResponse>(env, 'POST', '/api/upload/check', { cookie: admin, body })).json.warnings, [])
})

test('a shared page layout is checked, listed as its own kind and outlined', async () => {
  const env = await makeEnv(), admin = await login(env, 9, 'kiem-duyet')
  const body = (value: unknown) => ({ kind: 'pack', slug: board.id, version: board.version, tags: ['khac'], files: [{ name: 'resource.json', content: JSON.stringify(value) }] })
  const bad = await call<UploadCheckResponse>(env, 'POST', '/api/upload/check', { cookie: admin, body: body({ ...board, blocks: [{ id: 'f', type: 'form' }] }) })
  assert.match(bad.json.problems.join(), /biểu mẫu/)
  const up = await call<{ id: string }>(env, 'POST', '/api/upload', { cookie: admin, body: body(board) })
  assert.equal(up.status, 201, up.text)
  await call(env, 'POST', '/api/review/' + up.json.id + '/approve', { cookie: admin, body: {} })
  assert.equal((await call<unknown[]>(env, 'GET', '/api/items?resource=page')).json.length, 1)
  const { layout, application, description } = (await call<PackDetailResponse>(env, 'GET', '/api/items/pack/' + board.id)).json
  assert.equal(application, null)
  assert.equal(description, 'Một trang, gồm 6 khối.')
  assert.deepEqual(layout!.map((b) => b.type), board.blocks.map((b) => b.type))
  assert.deepEqual(layout!.find((b) => b.type === 'records')!.fields!.map((f) => f.name), ['Tên lô'])
})

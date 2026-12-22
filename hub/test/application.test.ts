// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { checkPack } from '../src/worker/rules.ts'

const fixture = (name: string) => readFileSync(new URL('../../app/server/studio/fixtures/' + name + '.json', import.meta.url), 'utf8')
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

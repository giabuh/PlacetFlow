// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeTemplate,compare } from '../upgrade.ts'
import { registerTemplate } from '../../studio/resource.ts'

const fields = ['Mã nhóm','Ghi chú'].map(name=>({name,type:'text' as const,required:false}))
const base = registerTemplate({format:'placetflow-resource/1',kind:'register',title:'Máy',version:'1.9.0',id:'equipment',fields})
const local = {template:base,name:'Sổ của tôi',fields}
const incoming = {...base,title:'Máy mới',version:'1.10.0',fields:[fields[0],{...fields[1],name:'Ghi chú mới'}]}
test('only conflicting labels need decisions, previous values remain unchanged',()=>{
  assert.deepEqual(compare(local,incoming).entries.map(e=>e.conflict),[true,false,false])
  assert.throws(()=>mergeTemplate(local,incoming,{}),/xung đột/)
  const upgraded = mergeTemplate(local,incoming,{title:'local'})
  assert.equal(upgraded.name,local.name)
  assert.equal(upgraded.fields[1].name,'Ghi chú mới')
  assert.equal(local.fields[1].name,'Ghi chú')
  assert.equal(mergeTemplate(local,incoming,{title:'incoming'}).name,incoming.title)
})
test('columns the owner added stay behind those of the template, and a hidden one stays hidden',()=>{
  const own = {...local,fields:[{...fields[0],hidden:true},fields[1],{name:'Nơi đặt',type:'text' as const,required:false}]}
  assert.deepEqual(mergeTemplate(own,incoming,{title:'local'}).fields,[{...fields[0],hidden:true},{...fields[1],name:'Ghi chú mới'},own.fields[2]])
})
test('cross-package, downgrade, column moves, removed columns and changed types fail closed',()=>{
  for (const change of [{id:'other'},{version:'1.2.0'},{fields:[...fields].reverse()},{fields:[fields[0]]},
      {fields:[fields[0],{...fields[1],type:'date'}]}])
    assert.throws(()=>compare(local,{...incoming,...change}))
})

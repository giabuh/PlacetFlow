// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { columns, inspectionList } from '../inspection-list.ts'
import { definition, lifecycle } from '../model.ts'
import { inspectionInput, rule } from '../automation.ts'

const fields = definition({name:'Thiết bị',fields:[
  {name:'Đội',type:'text'},{name:'Hạn',type:'date'},{name:'Tình trạng',type:'lifecycle'},
]}).fields
const machine = (code:string, team:string, due:string, state:string=lifecycle.active) =>
  ({code,id:code,fields:[team,due,state],linked:null})
const rows = [
  machine('01','a','2027-01-01'),machine('02','b','2027-01-08'),machine('03','c','2027-01-01'),
  machine('04','b','2027-02-29'),machine('05','a','2027-01-01',lifecycle.pending),machine('06','b','2026-12-31'),
]
const sheet = {fields,rows,reader:'a',editor:'b'}
const refs = {team:0,due:1}
const day = '2027-01-01'
test('the preview names what each row would do, in the order of the register', () => {
  const snapshot = structuredClone(sheet)
  const actual = inspectionList(sheet,refs,day)
  assert.deepEqual(actual.results.map(r => r.status),['due','pending','unmatched','invalid','inactive','due'])
  assert.deepEqual(actual.ready.map(r => r.team),['a','b'])
  assert.deepEqual(actual.problems.map(r => r.code),['03','04'])
  assert.deepEqual(sheet,snapshot)
})
test('a team column reaches every group there is; one of text only the groups the register is shared with', () => {
  const typed = {...sheet,fields:[{...fields[0],type:'team' as const},...fields.slice(1)],reader:null,editor:null,teams:[{id:'a',name:'Đội A'},{id:'c',name:'Đội C'}]}
  assert.deepEqual(inspectionList(typed,refs,day).results.map(r => r.status),['due','pending','due','invalid','inactive','unmatched'])
})
test('iteration is bounded and only a date and a group can be chosen', () => {
  assert.deepEqual(inspectionList({...sheet,rows:[]},refs,day),{results:[],ready:[],problems:[]})
  assert.throws(() => inspectionList({...sheet,rows:Array(1001).fill(rows[0])},refs,day),/1.000/)
  for (const wrong of [{due:0,team:1},{due:4,team:0},{due:1,team:2}]) assert.throws(() => columns(fields,wrong))
  assert.throws(() => columns(fields.map(f => ({...f,hidden:true})),refs))
})
test('inspection connections require typed inputs, known dates and an explicit time zone', () => {
  const book = { ...sheet,id:'x',revision:1,owner:'x',parent:null,name:'Kiểm tra' }
  const settings = {...refs,data:false,workflow:false,api:null,webhook:null,plugin:null,schedule:{time:'08:00',zone:'Asia/Ho_Chi_Minh'}}
  assert.deepEqual(rule(book,settings),settings)
  for (const change of [{time:'25:01'},{zone:'Other/Clock'},{zone:'GMT+0700'}])
    assert.throws(() => rule(book,{...settings,schedule:{...settings.schedule,...change}}))
  assert.throws(() => inspectionInput({day,occurrence:'ok',actor:'other'}))
  assert.throws(() => inspectionInput({day:'0000-01-01',occurrence:'ok'}))
})

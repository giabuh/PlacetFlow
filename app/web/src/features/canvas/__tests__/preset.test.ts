// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkPreset,parsePreset } from '../model/preset.ts'

const preset = {format:'placetflow-resource/1',id:'minimal',version:'1.0.0',title:'Gọn',kind:'theme',palette:'blue'}
test('preset accepts only closed presentation data with bounded length',()=>{
  const validate = (x:object) => parsePreset(JSON.stringify({...preset,...x}))
  assert.deepEqual(validate({}),preset)
  for (const patch of [{palette:'url(https://example.org)'},{onClick:'code'},{token:'secret'},{html:'<img>'},
    {data:['record']},{roles:['admin']},{kind:'register'},{css:'display:none'}])
    assert.throws(()=>validate(patch))
  assert.throws(()=>parsePreset('à'.repeat(9000)),/16 KB/)
})
test('timeout terminates a stalled reader and it receives only the declaration',async()=>{
  const seen:string[] = []
  let stopped = false
  const reader = {postMessage:(s:string)=>seen.push(s),terminate:()=>{stopped=true},onerror:null,onmessage:null}
  const input = JSON.stringify(preset)
  await assert.rejects(checkPreset(input,()=>reader,10),/Hết thời gian/)
  assert.equal(stopped,true)
  assert.deepEqual(seen,[input])
})
test('invalid worker result is rechecked on the main thread',async()=>{
  const reader = {onerror:null,onmessage:null,terminate:()=>{},postMessage() {
    queueMicrotask(()=> (reader as unknown as Worker).onmessage?.({data:{...preset,records:[1]}} as MessageEvent))
  }}
  await assert.rejects(checkPreset(JSON.stringify(preset),()=>reader))
})

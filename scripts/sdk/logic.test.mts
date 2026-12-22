// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import test from 'node:test'
import { handle } from './logic.mts'
import plugin from './plugin.json' with { type:'json' }

const first = {jobId:'1',version:plugin.version,operation:'nextDate',config:{interval:1},inputs:{lastDate:'2028-02-28'}}
const second = {jobId:'2',version:plugin.version,operation:'classify',config:{},inputs:{deadline:'2028-02-29',asOf:'2028-02-29'}}
test('the declared examples and output ports agree with the real handlers', () => {
  assert.deepEqual(plugin.operations.map(op => op.id),[first.operation,second.operation])
  assert.deepEqual(handle(first),plugin.operations[0].tryResult)
  assert.deepEqual(handle(second),plugin.operations[1].tryResult)
  assert.deepEqual(handle({...second,inputs:{...second.inputs,asOf:'2028-02-28'}}),{port:'later',writes:{remaining:1}})
  assert.deepEqual(handle({...second,inputs:{...second.inputs,asOf:'2028-03-01'}}),{port:'due',writes:{remaining:-1}})
})
test('wrong pins and impossible dates fail without echoing inputs', () => {
  assert.throws(() => handle({...first,operation:'missing'}),/Unknown operation/)
  assert.throws(() => handle({...first,version:'1.0.1'}),/Unsupported version/)
  assert.throws(() => handle({...first,inputs:{lastDate:'2027-02-29'}}),/Invalid date/)
  assert.throws(() => handle({...first,inputs:{lastDate:'9999-12-31'}}),/out of range/)
  assert.throws(() => handle({...first,config:{interval:0}}),/3650/)
})

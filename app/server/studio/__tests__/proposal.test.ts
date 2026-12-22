// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import test from 'node:test'
import { suggest } from '../suggest.ts'
import { proposedPage } from '../proposal.ts'
import { example } from '../manifest.ts'
import { imported } from '../application.ts'

const suggestion = {heading:'Tên lớp',button:'Xác nhận',classLabel:'Lớp học',sessionsLabel:'Số buổi mỗi tuần',afterSubmit:'tasks' as const,explanation:'Quay về danh sách việc.'}
const reply = (args:Record<string,unknown>) => ({tool_calls:[{function:{name:'suggest_placement',arguments:JSON.stringify(args)}}]})
test('optional suggestions project only structural metadata and leave the draft untouched until acceptance',async()=>{
  const source = imported(example())
  source.graph.process.description = 'private notes 0900000000'
  source.graph.process.managers = ['secret-group']
  source.page.heading = 'Bản riêng'
  const original = structuredClone(source)
  const result = await suggest(async messages=>{
    assert.doesNotMatch(JSON.stringify(messages),/private|0900000000|secret-group|Bản riêng/)
    return reply(suggestion)
  },source,imported(example()),[],[],'explain')
  assert.ok(result.issues.length>0)
  assert.deepEqual(source,original)
  assert.equal(proposedPage(source,result.proposal).captions?.lop,'Lớp học')
  assert.deepEqual(source,original)
})
test('unavailable models and out-of-scope changes never become draft edits',async()=>{
  const draft = imported(example())
  for (const change of [{roles:['admin']},{button:'<script>'},{afterSubmit:'https://example.org'},{connection:'local'}]) {
    await assert.rejects(suggest(async()=>reply({...suggestion,...change}),draft,draft,[],[],'mobile'),{status:422})
  }
  await assert.rejects(suggest(async()=>{throw Error('down')},draft,draft,[],[],'mobile'),{status:503})
  assert.deepEqual(draft,imported(example()))
})

// SPDX-License-Identifier: Apache-2.0
import { readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
const dir = process.env.STUDIO_TEST_DIR
assert.ok(dir)
const read = name => readFileSync(dir+'/'+name,'utf8').trim()
const url = 'http://'+read('engine')+'/flowable-rest/service/runtime/tasks?size=1000'
const headers = { Authorization:'Basic '+Buffer.from('probe:'+read('pw')).toString('base64') }
for (let attempt=0; ; attempt++) {
  const response = await fetch(url,{headers,signal:AbortSignal.timeout(3000)}).catch(()=>undefined)
  if (response?.ok) {
    const {data,total} = await response.json()
    assert.ok(total>0)
    assert.equal(total,data.length)
    const tasks = data.map(({id,name,assignee,taskDefinitionKey,processDefinitionId,processInstanceId})=>
      ({id,name,assignee,taskDefinitionKey,processDefinitionId,processInstanceId})).sort((a,b)=>a.id.localeCompare(b.id))
    if (process.argv[2]==='save') writeFileSync(dir+'/tasks',JSON.stringify(tasks))
    else {
      assert.deepEqual(tasks,JSON.parse(read('tasks')))
      console.log('Restored engine returned the same',total,'outstanding tasks.')
    }
    break
  }
  if (attempt>=90) throw Error('Restored engine unavailable')
  await delay(1000)
}

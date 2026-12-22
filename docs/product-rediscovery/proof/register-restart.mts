// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { drainInspections } from '../../../app/server/registers/automation.ts'
const db = 'http://' + readFileSync(process.env.STUDIO_TEST_DIR + '/db','utf8').trim()
const ctx = {
  bffToken:async () => 'svc',
  gw:async (_,path,options) => {
    const response = await fetch(db + path.slice(5),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(options.body)})
    assert.equal(response.status,200)
    return response.json()
  },
}
const runs = await Promise.all([drainInspections(ctx),drainInspections(ctx)])
if (process.argv.includes('--recovered')) assert.equal(runs.flat().length,0)
assert.deepEqual(await drainInspections(ctx),[])
console.log('Concurrent consumers in fresh process completed',runs.flat().length,'occurrences.')

// SPDX-License-Identifier: Apache-2.0
// Create a portable worker without overwriting or merging an existing project.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const dir = process.argv[2]
if (!dir || process.argv.length !== 3) {
  console.error('Cách dùng: node scripts/plugin-sdk.mts <thư-mục-mới>')
  process.exit(2)
}
const files = ['contract.mts','plugin.json','logic.mts','logic.test.mts'].map(name =>
  [name,readFileSync(new URL('./sdk/'+name,import.meta.url),'utf8')] as const)
const worker = readFileSync(new URL('../plugins/mau-node/main.mts',import.meta.url),'utf8')
  .replace('../../app/server/plugins/types.ts','./contract.mts')
const connected = worker
  .replace("import { handle }", "import manifest from './plugin.json' with {type:'json'}\nimport { handle }")
  .replace("headers: { 'content-type':", "headers: { 'X-PlacetFlow-Version': manifest.version, 'content-type':")
if (!connected.includes('X-PlacetFlow-Version')) throw new Error('Check the worker header')
if (!worker.includes("from './contract.mts'")) throw new Error('Check the worker template import')
mkdirSync(dir)
for (const [name,content] of [...files,['main.mts',connected]]) {
  writeFileSync(resolve(dir,name),content,{flag:'wx'})
}
console.log(resolve(dir))

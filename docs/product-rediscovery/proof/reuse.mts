// Isolated compatibility probe. No listener, credentials, storage or production calls.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'

const root = resolve(process.argv[2], 'app')
const requireFromApp = createRequire(resolve(root, 'package.json'))
const Fastify = requireFromApp('fastify')
const { toVariables } = await import(pathToFileURL(resolve(root,'server/workflow/forms.ts')))
const { validateDraft } = await import(pathToFileURL(resolve(root,'server/requests/assistance.ts')))
const { manages } = await import(pathToFileURL(resolve(root,'server/workflow/ownership.ts')))

for (const [kind, key, privateField] of [
  ['enrollment','course','tuition'], ['acceptance','milestone','contractValue']
]) {
  test(kind, async t => {
    const app = Fastify()
    t.after(() => app.close())
    // Static test fixtures stand in for a verified identity and published definition.
    const fields = [{id:key, name:key, type:'string', required:true, writable:true},
      {id:privateField, name:privateField, type:'long', writable:false}]
    app.post('/preview', async (request, reply) => {
      try {
        return toVariables(fields, validateDraft(fields, request.body, false).values)
      } catch (error) {
        if (error && typeof error === 'object' && 'status' in error && error.status === 400) return reply.code(400).send({invalid:true})
        throw error
      }
    })
    const run = (payload: Record<string,unknown>) => app.inject({method:'POST',url:'/preview',payload})
    const valid = await run({[key]:'  A2 ', [privateField]:100, unknown:'extra'})
    assert.equal(valid.statusCode,200)
    assert.deepEqual(valid.json(),[{name:key,type:'string',value:'A2'}])
    assert.equal((await run({})).statusCode,400)
    const spaces = await run({[key]:'   '})
    assert.equal(spaces.statusCode,400)
    assert.equal(toVariables(fields,{[key]:'   '})[0].value,'')
    t.diagnostic('Whitespace-only required field HTTP ' + spaces.statusCode)
  })
}
test('existing workflow administration gate', () => {
  assert.equal(manages(['quan-tri-quy-trinh','ops'], ['ops']),true)
  assert.equal(manages(['quan-tri-quy-trinh'], ['ops']),false)
  assert.equal(manages(['ops'], ['ops']),false)
})

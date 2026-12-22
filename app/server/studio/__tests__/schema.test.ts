// SPDX-License-Identifier: Apache-2.0
// The published schemas and the readers must not drift apart: whatever a reader accepts passes its schema, and a schema refuses
// every change to the shape that the reader refuses.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pack, readPackage } from '../package.ts'
import { resource } from '../resource.ts'
import { applicationSchema, pageSchema } from '../schema.ts'
import { packages, templates } from '../templates.ts'
import { instantiate } from '../solution.ts'
import { plugins, purchase, registers } from '../fixtures/purchase.ts'
import { board } from '../fixtures/layout.ts'

// Fastify brings the validator. Following its own dependencies does not rely on where npm puts it.
const inner = createRequire(createRequire(import.meta.url).resolve('fastify'))
type Validate = ((v: unknown) => boolean) & { errors?: unknown }
const { default: Ajv } = createRequire(inner.resolve('@fastify/ajv-compiler'))('ajv/dist/2020.js') as { default: new (o: object) => { compile: (s: object) => Validate } }
const compile = (schema: object) => new Ajv({ strict: true, strictTypes: false, strictRequired: false }).compile(schema)

const docs = new URL('../../../../docs/', import.meta.url)
// The image build copies only app/, so docs/ is not there.
const noDocs = existsSync(docs) ? false : 'repo root is outside the Docker build context'
const file = (name: string) => JSON.parse(readFileSync(new URL(name, docs), 'utf8'))

test('the published schemas are the generated ones; run node scripts/sdk/schema.mts after a change', { skip: noDocs }, () => {
  assert.deepEqual(file('schema/application-v3.schema.json'), applicationSchema())
  assert.deepEqual(file('schema/page-layout.schema.json'), pageSchema())
})

const applications: unknown[] = [...packages, pack(purchase(), { id: 'mua-hang', version: '1.0.0', registers, plugins }),
  ...templates.map((m) => pack(instantiate(m, 'a', 'b', m.steps.map(() => 'c')), { id: m.id, version: m.version }))].map((p) => JSON.parse(JSON.stringify(p)))
const accepts = (v: unknown) => !('problems' in readPackage(v))
const isResource = (v: unknown) => { try { resource(v); return true } catch { return false } }

test('every shared application and page layout passes its schema', () => {
  const application = compile(applicationSchema()), page = compile(pageSchema())
  for (const p of applications) { assert.ok(accepts(p)); assert.ok(application(p), JSON.stringify(application.errors)) }
  assert.ok(isResource(board))
  assert.ok(page(board), JSON.stringify(page.errors))
})

test('the example of the guide passes both schemas', { skip: noDocs }, () => {
  assert.ok(compile(applicationSchema())(file('examples/nghi-phep/application.json')))
  assert.ok(compile(pageSchema())(file('examples/nghi-phep/resource.json')))
})

type Path = (string | number)[]
function* places(v: unknown, path: Path = []): Generator<[Path, unknown]> {
  yield [path, v]
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) yield* places(x, [...path, Array.isArray(v) ? Number(k) : k])
}
function changed(root: unknown, path: Path, edit: (holder: Record<string | number, unknown>, key: string | number) => void) {
  const copy = { root: structuredClone(root) } as Record<string | number, unknown>
  let at = copy
  for (const k of ['root', ...path].slice(0, -1)) at = at[k] as Record<string | number, unknown>
  edit(at, ['root', ...path].at(-1)!)
  return copy.root
}
// Free-form maps and values a schema leaves to the reader.
const OPEN = /(labels|config|inputs|columns|map|personal|congKhai|width)$/
for (const [what, samples, schema, reads] of [['application', [applications[2], applications[0]], applicationSchema(), accepts], ['page layout', [board], pageSchema(), isResource]] as [string, unknown[], object, (v: unknown) => boolean][])
  test('the ' + what + ' schema and reader agree on unknown keys, missing keys and wrong types', () => {
    const validate = compile(schema)
    let checked = 0
    for (const sample of samples) for (const [path, v] of places(sample)) {
      const at = path.join('.')
      const both = (next: unknown, note: string) => {
        checked++
        const [bySchema, byReader] = [validate(next), reads(next)]
        assert.ok(bySchema || !byReader, note + ' at ' + at + ': the reader accepts what the schema refuses')
        return [bySchema, byReader]
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && !OPEN.test(at)) {
        assert.deepEqual(both(changed(sample, path, (h, k) => { (h[k] as Record<string, unknown>).unknown = 1 }), 'unknown key'), [false, false], 'unknown key at ' + at)
        for (const k of Object.keys(v)) both(changed(sample, [...path, k], (h, key) => { delete h[key] }), 'missing ' + k)
      }
      if (path.length) assert.deepEqual(both(changed(sample, path, (h, k) => { h[k] = { wrong: true } }), 'wrong type'), [false, false], 'wrong type at ' + at)
    }
    assert.ok(checked > 50)
  })

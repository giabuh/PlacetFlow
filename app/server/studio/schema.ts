// SPDX-License-Identifier: Apache-2.0
// JSON Schemas of what an outside author writes, built from the same constants the readers use. An editor can check shape with
// them. The readers (readPackage, resource) also check references, privacy and that every page works.
// Written to docs/schema by scripts/sdk/schema.mts; schema.test.ts fails when a file no longer matches.
import { DECISION_ORDER, FILE_PART, IMPORTED_ID, ROW_ID } from '../canvas/model.ts'
import { DEVICE_KINDS } from '../canvas/shape.ts'
import { PLUGIN_ID, SEMVER } from '../plugins/manifest.ts'
import { types } from '../registers/model.ts'
import { MEANINGS } from '../workflow/meanings.ts'
import { NAME } from '../workflow/validate.ts'
import { palettes } from './presentation.ts'
import { packageFormat } from './package.ts'
import { resourceFormat, sharedPages } from './resource.ts'
import { blockTypes, conditionOps, containers, devices, LIMITS, pageKinds, scopes, tones, views, widths, type BlockType } from './workspace.ts'

type Schema = { [key: string]: unknown }
const ref = (name: string): Schema => ({ $ref: '#/$defs/' + name })
const text = (maxLength: number, more: Schema = {}): Schema => ({ type: 'string', maxLength, ...more })
const like = (re: RegExp, maxLength?: number): Schema => ({ type: 'string', pattern: re.source, ...(maxLength && { maxLength }) })
const list = (items: Schema, maxItems: number, more: Schema = {}): Schema => ({ type: 'array', items, maxItems, ...more })
const one = (values: readonly unknown[]): Schema => ({ enum: [...values] })
const maybe = (s: Schema): Schema => ({ anyOf: [s, { type: 'null' }] })
const obj = (need: Record<string, Schema>, may: Record<string, Schema> = {}): Schema =>
  ({ type: 'object', properties: { ...need, ...may }, required: Object.keys(need), additionalProperties: false })
const map = (values: Schema, maxProperties: number): Schema => ({ type: 'object', additionalProperties: values, maxProperties })
const bool: Schema = { type: 'boolean' }, number: Schema = { type: 'number' }, empty: Schema = { const: '' }

const slotId = like(/^[a-z0-9-]{1,64}$/), linkId = like(/^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$/), sourceId = like(/^[a-z][a-z0-9_]{0,62}$/)
const field = like(/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/), id = like(/^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/), code = like(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 40)
const version = like(/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/)
const name = like(NAME), element = like(IMPORTED_ID)

const rule = obj({}, { order: list(field, 100), hide: list(field, 100), labels: map(text(60, { minLength: 1 }), 100) })
const condition = obj({ field, op: one(conditionOps) }, { value: { type: ['string', 'number'] } })
const measure = obj({}, { sum: field, by: one(['stage', 'month', 'field']), field })
const block = (shared: boolean): Schema => {
  const kinds = blockTypes.filter((t) => !shared || t !== 'form')
  const action = { oneOf: [obj({ kind: { const: 'create' } }), obj({ kind: { const: 'page' }, page: shared ? one(sharedPages) : id }),
    ...(shared ? [] : [obj({ kind: { const: 'start' }, workflow: linkId, map: map(field, 40) })])] }
  const body = { id, title: text(60), text: text(2000), tone: one(tones), fields: ref('fields'), view: one(views), scope: one(scopes), measure,
    action, when: list(condition, 5), width: { type: 'object', properties: Object.fromEntries(devices.map((d) => [d, one(widths)])), additionalProperties: false },
    hideOn: list(one(devices), 2), ...(!shared && { stages: list(id, 40), register: linkId }) }
  const { id: own, ...may } = body
  const holds = (t: BlockType) => containers.includes(t)
  return { oneOf: [
    obj({ id: own, type: one(kinds.filter((t) => !holds(t))) }, may),
    obj({ id: own, type: one(kinds.filter(holds)), children: list(ref('block'), LIMITS.blocks) }, may),
  ] }
}

const fieldTypes = ['string', 'long', 'date', 'enum', 'file', ...DEVICE_KINDS]
const formField = (kinds: string[], start: boolean, sender: boolean): Schema => obj({ id: like(/^[a-zA-Z][a-zA-Z0-9_]*$/), name: text(200), type: one(kinds), required: bool }, {
  values: list(obj({ id: like(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/), name: text(200) }), 200, { minItems: 1 }), hint: text(200, { minLength: 1 }),
  ...(start && { meaning: one(MEANINGS), personal: { type: 'object' } }), ...(sender && { count: obj({ from: field, to: field }) }) })
const forms = (kinds: string[], start = false, sender = start) => list(formField(kinds, start, sender), 100)
const team = { groups: maybe(list(slotId, 20, { minItems: 1 })), groupFrom: maybe(name) }
const reads = list(name, 500)
const approval: [Record<string, Schema>, Record<string, Schema>] = [{ ...team, decisions: list(one(DECISION_ORDER), 3, { minItems: 1 }), exceptionNote: bool }, { confirm: one(['passkey', null]), reads }]
const value: Schema = { type: ['string', 'number', 'boolean'] }
const test = { oneOf: [obj({ var: name, op: one(['==', '!=', '<', '>', '<=', '>=']), value }), obj({ var: name, op: one(['==', '!=', '<', '>', '<=', '>=']), ref: name })] }
const nodes: Record<string, { props: Schema; parts?: Schema }> = {
  start: { props: obj({ fields: forms(fieldTypes, true) }) },
  lookup: { props: obj({}) },
  rule: { props: obj({ table: text(64) }) },
  branch: { props: obj({ rows: list(obj({ id: like(ROW_ID), when: list(test, 10, { minItems: 1 }), reason: text(2000) }), 50), otherwise: bool }),
    parts: obj({}, { dmn: obj({ task: element, table: text(64), flow: element }) }) },
  approval: { props: obj(...approval), parts: obj({ gateway: element, doneFlow: element }) },
  approvalTask: { props: obj(...approval) },
  staff: { props: obj({ ...team, fields: forms(fieldTypes.filter((t) => t !== 'file')) }, { dispatch: { const: true }, reads }) },
  revise: { props: obj({ fields: forms(fieldTypes, false, true) }) },
  screening: { props: obj({}) },
  issue: { props: obj({}), parts: obj({ gateway: element, toFlow: element }) },
  issueTask: { props: obj({}) },
  write: { props: obj({ view: text(63), op: one(['them', 'sua']), key: obj({ column: text(63), from: text(2000) }),
    fields: list(obj({ column: text(63), from: maybe(name), value: maybe(text(200)) }), 20) }) },
  plugin: { props: obj({ plugin: like(PLUGIN_ID, 29), major: { type: 'integer', minimum: 1 }, config: map({ type: 'integer', exclusiveMinimum: -1e6, exclusiveMaximum: 1e6 }, 20), inputs: map(text(2000), 20) },
    { operation: like(/^[a-zA-Z][a-zA-Z0-9]*$/, 40), version: like(SEMVER, 80) }), parts: obj({ gateway: element, toFlow: element, ports: list(text(40), 5) }) },
  end: { props: obj({ outcome: one(['approved', 'rejected']) }, { tell: list(slotId, 20, { minItems: 1 }) }) },
}
const point = obj({ x: number, y: number }), size = obj({ w: number, h: number })
const node = { oneOf: Object.entries(nodes).map(([kind, { props, parts }]) => obj({ id: element, kind: { const: kind }, name: text(200), position: point, size, doc: empty, props, parts: parts ?? obj({}),
  timer: maybe(obj({ id: element, duration: text(40), edge: maybe(text(2000)) })) })) }
const tableType = one(['string', 'number', 'boolean'])
const outputValue = { oneOf: [
  obj({ from: { const: 'custom' }, code: value }, { label: text(200) }), obj({ from: { const: 'group' }, code: slotId, label: text(200) }),
  obj({ from: { const: 'choice' }, code: text(64), field: text(2000), label: text(200) }), obj({ from: { const: 'data' }, var: name, label: text(200) })] }
const table = obj({ key: text(64), file: like(FILE_PART, 20), fileId: element, fileName: text(200), name: text(200), hit: one(['COLLECT', 'FIRST', 'UNIQUE']), role: one(['reasons', 'value', 'branch']),
  inputs: list(obj({ var: name, type: tableType, label: text(2000) }), 10),
  outputs: list(obj({ name, type: tableType, label: text(2000) }, { values: list(outputValue, 50) }), 50),
  rows: list(obj({ id: like(ROW_ID), cells: list(text(2000), 10), out: list(text(2000), 50), note: empty }), 200) })
const page = obj({ id, kind: one(pageKinds), title: text(60, { minLength: 1 }), audience: list(slotId, 20), nav: bool, blocks: list(ref('block'), LIMITS.blocks) }, { step: id })
const workspace = obj({ version: { const: 2 }, subject: text(60), create: text(60), open: one(['page', 'panel', 'dialog']), view: one(views), palette: one(palettes),
  pages: list(page, LIMITS.pages), registers: list(linkId, 10), workflows: list(linkId, 10) }, { record: obj({ register: linkId, code: field, columns: map(field, 20) }) })
const graph = obj({
  format: { const: 'placetflow-canvas/1' },
  process: obj({ key: code, keySource: { const: 'imported' }, name: text(200, { minLength: 1 }), description: text(300), department: empty, managers: list(slotId, 20), starters: maybe(list(slotId, 20)),
    licence: maybe(obj({ id: text(2000), copyright: list(text(200), 50) })), doc: empty }, { workspace: ref('workspace'), congKhai: { type: 'object' }, luuTru: { type: 'integer', minimum: 1, maximum: 3650 } }),
  layout: one(['di', 'auto']), viewOnly: { type: 'null' },
  lookups: list(obj({ order: { type: 'integer' }, name: like(/^[a-z]+$/), view: sourceId, column: text(2000), from: name }), 20),
  tables: list(ref('table'), 9),
  screening: maybe(obj({ criteria: list(text(2000), 50), normal: list(text(2000), 50), fields: list(name, 50), context: list(name, 50), attachment: bool })),
  document: maybe(obj({ template: maybe(text(2000)), ledger: maybe(obj({ amount: name, unit: name })) })),
  nodes: list(ref('node'), 200), edges: list(obj({ id: element, source: text(64), port: text(64), target: text(64), label: text(2000) }), 400),
  notes: { type: 'array', maxItems: 0 }, imports: { type: 'null' }, dropped: { type: 'array', maxItems: 0 },
}, { groups: list(obj({ id: text(80), name: text(200), nodes: list(element, 200, { minItems: 2 }), collapsed: bool, auto: bool }), 100), ungrouped: list(text(80), 100) })

const DRAFT = 'https://json-schema.org/draft/2020-12/schema'
export const applicationSchema = (): Schema => ({
  $schema: DRAFT, title: 'PlacetFlow application, format 3',
  ...obj({ format: { const: packageFormat }, id: code, version, name: text(200, { minLength: 1 }), description: text(300),
    slots: list(obj({ id: slotId, name: text(260, { minLength: 1 }), use: text(300, { minLength: 1 }) }), 60),
    registers: list(obj({ id: code, name: text(80, { minLength: 1 }), fields: list(obj({ name: text(60, { minLength: 1 }), type: one(Object.keys(types)), required: bool }), 20, { minItems: 1 }) }), 20),
    requirements: list({ oneOf: [obj({ id: like(/^[a-z0-9-]{1,40}$/), version: like(SEMVER) }, { operation: like(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/) }),
      obj({ id: sourceId, kind: { const: 'source' }, name: text(120, { minLength: 1 }), columns: list(sourceId, 100) }), obj({ id: linkId, kind: { const: 'workflow' }, name: text(120, { minLength: 1 }) })] }, 100),
    graph: ref('graph') }),
  $defs: { fields: rule, block: block(false), workspace, node, table, graph },
})
export const pageSchema = (): Schema => ({
  $schema: DRAFT, title: 'PlacetFlow page layout',
  ...obj({ format: { const: resourceFormat }, kind: { const: 'page' }, id: like(/^[a-z][a-z0-9-]{2,39}$/), version, title: text(60, { minLength: 1 }), use: one(['page', 'blocks']),
    blocks: list(ref('block'), LIMITS.blocks, { minItems: 1 }) }),
  $defs: { fields: rule, block: block(true) },
})

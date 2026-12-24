// SPDX-License-Identifier: Apache-2.0
import { isWorkspace } from '../studio/workspace.ts'
// The shape gate of the graph checks: the input contract every canvas route applies before it trusts a graph (spec 5.11).
import { KINDS, DECISION_ORDER, IMPORTED_ID, ROW_ID, FILE_PART, LICENCE_ID, FORMAT, NEW_ID, portsOf } from './model.ts'
import { NAME, DECISION_KEY } from '../workflow/validate.ts'
import { HINT_MAX, WRITE_FIELDS_MAX, DEVICE_KINDS } from '../workflow/bpmn.ts'
import { MEANINGS } from '../workflow/meanings.ts'
import { isCongKhai, isPersonal, int } from '../workflow/cong-khai.ts'
import { ID, ENUM_ID, LOOKUP_NAME, VIEW_OR_COLUMN, GROUP, KEY, CONTROL } from '../builder/spec.ts'
import { LIMITS } from '../builder/spec-normalize.ts'
import { CODE as CODE_RE } from './output-values.ts'
import { PLUGIN_ID, SEMVER } from '../plugins/manifest.ts'
import type { CanvasFinding, CanvasNode } from './types.ts'

type Obj = Record<string, unknown>

const MAX_FINDINGS = 20
// A source view or column a write block names (bpmn.ts WRITE_COLUMN).
const WRITE_NAME = /^[a-z][a-z0-9_]*$/
// A plugin's config, read and port ids (plugins/manifest.ts ITEM_ID).
const ITEM_ID = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/
const PLUGIN_VALUES_MAX = 20
const READS_MAX = 500
const MAX_DEPTH = 8
const MAX_STRING = 2000
const FIXED_OBJECTS = ['giaoDien', 'moTa', 'phongBan', 'quanLyNhom', 'screeningRule', 'screeningCriteria', 'screeningNormal', 'screeningFields',
  'screeningContext', 'screeningAttachment', 'documentTemplate', 'ledgerAmount', 'ledgerUnit', 'fieldMeanings', 'goiYMuc', 'taskFields', 'deviceFields', 'dateFields', 'countedFields', 'toldGroups', 'passkeySteps']
const TYPES3 = ['string', 'number', 'boolean']
const OPS = ['==', '!=', '<', '>', '<=', '>=']
// Fields filled from the phone (spec B §1): each is a string form property in the BPMN, told apart by the deviceFields data object.
export { DEVICE_KINDS }
const FIELD_TYPES = ['string', 'long', 'date', 'enum', 'file', ...DEVICE_KINDS]
const NO_FILE = ['string', 'long', 'date', 'enum', ...DEVICE_KINDS]
const KEYS: {
  graph: string[]
  process: string[]
  node: string[]
  table: string[]
  props: Record<string, string[]>
  parts: Record<string, string[]>
} = {
  graph: ['format', 'process', 'layout', 'viewOnly', 'lookups', 'tables', 'screening', 'document', 'nodes', 'edges', 'notes', 'imports', 'dropped'],
  process: ['key', 'keySource', 'name', 'description', 'department', 'managers', 'starters', 'licence', 'doc'],
  node: ['id', 'kind', 'name', 'position', 'size', 'doc', 'props', 'parts', 'timer'],
  table: ['key', 'file', 'fileId', 'fileName', 'name', 'hit', 'role', 'inputs', 'outputs', 'rows'],
  props: {
    start: ['fields'], lookup: [], rule: ['table'], branch: ['rows', 'otherwise'], approval: ['groups', 'groupFrom', 'decisions', 'exceptionNote'],
    approvalTask: ['groups', 'groupFrom', 'decisions', 'exceptionNote'], staff: ['groups', 'groupFrom', 'fields'], revise: ['fields'],
    screening: [], issue: [], issueTask: [], write: ['view', 'op', 'key', 'fields'], plugin: ['plugin', 'major', 'config', 'inputs'], end: ['outcome'],
  },
  parts: { approval: ['gateway', 'doneFlow'], issue: ['gateway', 'toFlow'], plugin: ['gateway', 'toFlow', 'ports'] },
}

const VIEW_KEYS = ['groups', 'ungrouped']
const GROUP_ID = /^(auto:)?[A-Za-z_][A-Za-z0-9_.-]{0,63}$/
const AUTO_KEY = /^auto:[A-Za-z_][A-Za-z0-9_.-]{0,63}$/

const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v))
const has = (o: object, k: string): boolean => Object.hasOwn(o, k)

class Stop extends Error {}

export function checkGraphShape(graph: unknown): { ok: boolean; findings: CanvasFinding[] } {
  const findings: CanvasFinding[] = []
  const run = (): void => {
    const tooDeep = deepPath(graph)
    if (tooDeep !== null) { findings.push(finding(tooDeep || 'graph', 'các phần lồng nhau quá sâu')); return }
    walk(graph, findings)
  }
  try { run() } catch (e) { if (!(e instanceof Stop)) throw e }
  return { ok: findings.length === 0, findings }
}

// The message names the step in words (never the JSON path); `jsonPath` stays a data field for tools, not for display.
const finding = (path: string, reason: string, node?: string, stepName?: string): CanvasFinding => ({
  severity: 'error', code: 'shape', jsonPath: path,
  message: `Bản thiết kế có chỗ chưa hợp lệ${node === undefined ? '' : stepName ? ` ở bước "${stepName}"` : ' ở một bước'}: ${reason}`,
  ...(node === undefined ? {} : { node }),
})

// Returns the path of the first value nested deeper than MAX_DEPTH levels below the root, or null. The page settings nest
// deeper by design: isWorkspace bounds their depth and size itself, and stops at the first value it does not know.
function deepPath(v: unknown, path = '', depth = 0): string | null {
  if (v === null || typeof v !== 'object' || path === 'process.workspace') return null
  if (depth > MAX_DEPTH) return path
  for (const [k, c] of Array.isArray(v) ? v.entries() : Object.entries(v)) {
    const p = deepPath(c, Array.isArray(v) ? `${path}[${k}]` : path === '' ? k as string : `${path}.${k}`, depth + 1)
    if (p !== null) return p
  }
  return null
}

function walk(g: unknown, findings: CanvasFinding[]): void {
  let nodeId: string | undefined
  const bad = (path: string, reason: string): void => {
    const step = Array.isArray((g as Obj | null | undefined)?.nodes) ? ((g as Obj).nodes as Obj[]).find((x) => x?.id === nodeId) : null
    findings.push(finding(path, reason, nodeId, typeof step?.name === 'string' ? step.name.trim() : ''))
    if (findings.length >= MAX_FINDINGS) throw new Stop()
  }
  // Exact key set: reports each missing and each extra key; returns false when v is not a plain object.
  const object = (v: unknown, path: string, keys: string[]): v is Obj => {
    if (!isObj(v)) { bad(path, 'sai kiểu dữ liệu'); return false }
    for (const k of keys) if (!has(v, k)) bad(`${path}.${k}`, 'thiếu thuộc tính')
    for (const k of Object.keys(v)) if (!keys.includes(k)) bad(`${path}.${k}`, 'thuộc tính không được hỗ trợ')
    return true
  }
  const list = (v: unknown, path: string, max: number, min = 0): v is unknown[] => {
    if (!Array.isArray(v)) { bad(path, 'sai kiểu dữ liệu'); return false }
    if (v.length > max) { bad(path, `quá nhiều mục (tối đa ${max})`); return false }
    if (v.length < min) { bad(path, 'sai kiểu dữ liệu'); return false }
    return true
  }
  const str = (v: unknown, path: string, { max = MAX_STRING, re, dollar = true }: { max?: number; re?: RegExp; dollar?: boolean } = {}): v is string => {
    if (typeof v !== 'string') { bad(path, 'sai kiểu dữ liệu'); return false }
    if (v.length > max) { bad(path, `quá dài (tối đa ${max} ký tự)`); return false }
    if (v !== v.normalize('NFC') || !v.isWellFormed() || CONTROL.test(v)) { bad(path, 'chứa ký tự điều khiển hoặc không chuẩn Unicode NFC'); return false }
    if (dollar && (v.includes('${') || v.includes('#{'))) { bad(path, 'không được chứa ${ hoặc #{'); return false }
    if (re && !re.test(v)) { bad(path, 'mã không hợp lệ'); return false }
    return true
  }
  const name = (v: unknown, path: string, max = 200): v is string => str(v, path, { max })
  const code = (v: unknown, path: string, re: RegExp, max?: number): v is string => str(v, path, { re, max })
  const bool = (v: unknown, path: string): void => { if (typeof v !== 'boolean') bad(path, 'sai kiểu dữ liệu') }
  const oneOf = (v: unknown, path: string, values: readonly string[]): void => {
    if (typeof v !== 'string') bad(path, 'sai kiểu dữ liệu')
    else if (!values.includes(v)) bad(path, 'giá trị không được hỗ trợ')
  }
  const nullable = (v: unknown, fn: () => void): void => { if (v !== null) fn() }
  const num = (v: unknown, path: string, positive?: boolean): void => {
    if (typeof v !== 'number') bad(path, 'sai kiểu dữ liệu')
    else if (!Number.isFinite(v) || Math.abs(v) > 1e6 || (positive && v <= 0)) bad(path, 'phải là số trong khoảng ±1000000')
  }
  const pair = (v: unknown, path: string, [a, b]: [string, string], positive?: boolean): void => { if (object(v, path, [a, b])) { num(v[a], `${path}.${a}`, positive); num(v[b], `${path}.${b}`, positive) } }
  const each = (v: unknown, path: string, max: number, fn: (x: unknown, p: string, i: number) => void, min?: number): void => { if (list(v, path, max, min)) v.forEach((x, i) => fn(x, `${path}[${i}]`, i)) }
  const groupCodes = (v: unknown, path: string, min?: number): void => each(v, path, 20, (c, p) => code(c, p, GROUP), min)
  const dupCheck = <T>(seen: Set<T>, id: T, path: string): void => { if (seen.has(id)) bad(path, `trùng mã "${id}"`); seen.add(id) }
  // An output's declared values (spec output-values): only on a value table; the entry shape depends on the output type.
  const outputValues = (c: Obj, role: unknown, vp: string): void => {
    if (role !== 'value') { bad(vp, 'chỉ dùng cho bảng quy tắc kiểu giá trị'); return }
    const seen = new Set<string | number>()
    const dup = (k: string | number, p: string): void => { if (seen.has(k)) bad(p, `trùng mã "${k}"`); seen.add(k) }
    const max = c.type === 'boolean' ? 2 : 50
    if (!list(c.values, vp, max)) return
    if (c.type === 'boolean') {
      const codes = c.values.map((v) => (v as Obj | null | undefined)?.code)
      if (c.values.length !== 2 || !codes.includes(true) || !codes.includes(false)) { bad(vp, 'phải có đúng hai giá trị đúng và sai'); return }
    }
    c.values.forEach((v, i) => {
      const p = `${vp}[${i}]`
      if (!isObj(v)) { bad(p, 'sai kiểu dữ liệu'); return }
      if (c.type === 'number' || c.type === 'boolean') {
        if (!object(v, p, ['from', 'code', ...(has(v, 'label') ? ['label'] : [])])) return
        if (v.from !== 'custom') bad(`${p}.from`, 'giá trị không được hỗ trợ')
        if (c.type === 'number') { if (typeof v.code !== 'number' || !Number.isFinite(v.code)) bad(`${p}.code`, 'sai kiểu dữ liệu'); else dup(v.code, `${p}.code`) }
        else if (typeof v.code !== 'boolean') bad(`${p}.code`, 'sai kiểu dữ liệu')
        if (has(v, 'label')) name(v.label, `${p}.label`)
        return
      }
      oneOf(v.from, `${p}.from`, ['group', 'choice', 'custom', 'data'])
      if (v.from === 'data') {
        if (object(v, p, ['from', 'var', 'label'])) { if (code(v.var, `${p}.var`, NAME)) dup(`data:${v.var}`, `${p}.var`); name(v.label, `${p}.label`) }
      } else if (v.from === 'choice') {
        if (object(v, p, ['from', 'code', 'field', 'label'])) { if (code(v.code, `${p}.code`, ENUM_ID, 64)) dup(v.code, `${p}.code`); code(v.field, `${p}.field`, ID); name(v.label, `${p}.label`) }
      } else if (v.from === 'group' || v.from === 'custom') {
        if (object(v, p, ['from', 'code', 'label'])) { if (code(v.code, `${p}.code`, v.from === 'group' ? GROUP : CODE_RE, 64)) dup(v.code, `${p}.code`); name(v.label, `${p}.label`) }
      }
    })
  }

  // Element ids with their paths, in contract order, for the global uniqueness pass.
  const elements: { id: string; path: string; node: string | undefined }[] = []
  const element = (v: unknown, path: string): void => { if (code(v, path, IMPORTED_ID)) elements.push({ id: v, path, node: nodeId }) }

  // groups and ungrouped are optional (spec 2026-11-11 nhom-khoi §1): a view only, absent from older graphs.
  if (!object(g, 'graph', [...KEYS.graph, ...(isObj(g) ? VIEW_KEYS.filter((k) => has(g, k)) : [])])) return
  if (has(g, 'format') && g.format !== FORMAT) bad('graph.format', typeof g.format !== 'string' ? 'sai kiểu dữ liệu' : 'giá trị không được hỗ trợ')

  // process
  const p = g.process
  if (object(p, 'process', [...KEYS.process, ...(isObj(p) ? ['congKhai', 'luuTru', 'workspace'].filter((k) => has(p, k)) : [])])) {
    if (has(p, 'congKhai') && !isCongKhai(p.congKhai)) bad('process.congKhai', 'sai kiểu dữ liệu')
    if (has(p, 'workspace') && !isWorkspace(p.workspace)) bad('process.workspace', 'Kiểm tra cấu hình trang làm việc')
    if (has(p, 'luuTru') && !int(p.luuTru, 1, 3650)) bad('process.luuTru', 'sai kiểu dữ liệu')
    oneOf(p.keySource, 'process.keySource', ['name', 'imported', 'deployed'])
    if (!(p.key === '' && p.keySource === 'name')) code(p.key, 'process.key', KEY)
    name(p.name, 'process.name')
    name(p.description, 'process.description', 300)
    name(p.department, 'process.department', 80)
    groupCodes(p.managers, 'process.managers')
    nullable(p.starters, () => groupCodes(p.starters, 'process.starters'))
    nullable(p.licence, () => {
      if (!object(p.licence, 'process.licence', ['id', 'copyright'])) return
      if (code(p.licence.id, 'process.licence.id', LICENCE_ID) && (p.licence.id.endsWith('-') || p.licence.id.includes('--'))) bad('process.licence.id', 'mã không hợp lệ')
      each(p.licence.copyright, 'process.licence.copyright', 50, (c, cp) => {
        if (str(c, cp, { max: 200 }) && (c.includes('--') || c.endsWith('-'))) bad(cp, 'mã không hợp lệ')
      })
    })
    str(p.doc, 'process.doc')
  }
  oneOf(g.layout, 'graph.layout', ['di', 'auto'])
  nullable(g.viewOnly, () => {
    if (object(g.viewOnly, 'graph.viewOnly', ['reasons'])) each(g.viewOnly.reasons, 'graph.viewOnly.reasons', 20, (r, rp) => str(r, rp))
  })

  // lookups
  const lookupNames = new Set<string>()
  const lookupOrders = new Set<number>()
  each(g.lookups, 'lookups', LIMITS.lookups, (l, lp) => {
    if (!object(l, lp, ['order', 'name', 'view', 'column', 'from'])) return
    if (!Number.isInteger(l.order) || Math.abs(l.order as number) > 1e6) bad(`${lp}.order`, 'sai kiểu dữ liệu')
    else dupCheck(lookupOrders, l.order as number, `${lp}.order`)
    if (code(l.name, `${lp}.name`, LOOKUP_NAME)) dupCheck(lookupNames, l.name, `${lp}.name`)
    code(l.view, `${lp}.view`, VIEW_OR_COLUMN)
    code(l.column, `${lp}.column`, VIEW_OR_COLUMN)
    code(l.from, `${lp}.from`, NAME)
  })

  // tables
  const tableKeys = new Set<string>()
  const outType = (v: unknown, path: string): void => oneOf(v, path, TYPES3)
  each(g.tables, 'tables', 9, (t, tp) => {
    if (!object(t, tp, KEYS.table)) return
    if (code(t.key, `${tp}.key`, DECISION_KEY, 64)) dupCheck(tableKeys, t.key, `${tp}.key`)
    code(t.file, `${tp}.file`, FILE_PART, 20)
    code(t.fileId, `${tp}.fileId`, IMPORTED_ID)
    name(t.fileName, `${tp}.fileName`)
    name(t.name, `${tp}.name`)
    oneOf(t.hit, `${tp}.hit`, ['COLLECT', 'FIRST', 'UNIQUE'])
    oneOf(t.role, `${tp}.role`, ['reasons', 'value', 'branch'])
    each(t.inputs, `${tp}.inputs`, 10, (c, cp) => {
      if (!object(c, cp, ['var', 'type', 'label'])) return
      code(c.var, `${cp}.var`, NAME); outType(c.type, `${cp}.type`); str(c.label, `${cp}.label`)
    })
    each(t.outputs, `${tp}.outputs`, 50, (c, cp) => {
      if (!object(c, cp, ['name', 'type', 'label', ...(isObj(c) && has(c, 'values') ? ['values'] : [])])) return
      code(c.name, `${cp}.name`, NAME); outType(c.type, `${cp}.type`); str(c.label, `${cp}.label`)
      if (has(c, 'values')) outputValues(c, t.role, `${cp}.values`)
    })
    each(t.rows, `${tp}.rows`, 200, (r, rp) => {
      if (!object(r, rp, ['id', 'cells', 'out', 'note'])) return
      code(r.id, `${rp}.id`, ROW_ID)
      each(r.cells, `${rp}.cells`, 10, (c, cp) => str(c, cp, { dollar: false }))
      each(r.out, `${rp}.out`, 50, (c, cp) => str(c, cp, { dollar: false }))
      if (Array.isArray(r.cells) && Array.isArray(t.inputs) && r.cells.length !== t.inputs.length) bad(`${rp}.cells`, 'số ô không khớp với số cột vào')
      if (Array.isArray(r.out) && Array.isArray(t.outputs) && r.out.length !== t.outputs.length) bad(`${rp}.out`, 'số ô không khớp với số cột ra')
      str(r.note, `${rp}.note`)
    })
  })

  // screening, document
  nullable(g.screening, () => {
    const s = g.screening
    if (!object(s, 'graph.screening', ['criteria', 'normal', 'fields', 'context', 'attachment'])) return
    each(s.criteria, 'graph.screening.criteria', 50, (c, cp) => str(c, cp))
    each(s.normal, 'graph.screening.normal', 50, (c, cp) => str(c, cp))
    each(s.fields, 'graph.screening.fields', 50, (c, cp) => code(c, cp, NAME))
    each(s.context, 'graph.screening.context', 50, (c, cp) => code(c, cp, NAME))
    bool(s.attachment, 'graph.screening.attachment')
  })
  nullable(g.document, () => {
    const d = g.document
    if (!object(d, 'graph.document', ['template', 'ledger'])) return
    nullable(d.template, () => str(d.template, 'graph.document.template'))
    nullable(d.ledger, () => {
      if (!object(d.ledger, 'graph.document.ledger', ['amount', 'unit'])) return
      code(d.ledger.amount, 'graph.document.ledger.amount', NAME)
      code(d.ledger.unit, 'graph.document.ledger.unit', NAME)
    })
  })

  // nodes
  const nodesOk = Array.isArray(g.nodes) && g.nodes.length <= 200
  const nodeIds = new Map<string, Obj>()
  const goodNodes = new Map<string, CanvasNode>()
  // `meaning` is optional and a start field's only (spec B9): what the knowledge graph reads the field as. sender: the form is the
  // sender's own, at the start or at a supplement, where a number may be counted from two dates.
  const field = (f: unknown, fp: string, types: string[], seen: Set<string>, start: boolean, sender: boolean): void => {
    const isEnum = isObj(f) && f.type === 'enum'
    const keys = ['id', 'name', 'type', 'required', ...(isEnum || (isObj(f) && has(f, 'values')) ? ['values'] : []), ...(isObj(f) && has(f, 'hint') ? ['hint'] : [])]
    if (!object(f, fp, [...keys, ...(start ? ['meaning', 'personal', 'count'] : sender ? ['count'] : []).filter((k) => has(f as object, k))])) return
    // The BPMN keeps a hint trimmed, one line: any other value would not read back the same.
    if (has(f, 'hint') && name(f.hint, `${fp}.hint`, HINT_MAX) && (!f.hint.trim() || f.hint !== f.hint.trim())) bad(`${fp}.hint`, 'không được để trống hay có khoảng trắng ở đầu, cuối')
    if (code(f.id, `${fp}.id`, ID)) dupCheck(seen, f.id, `${fp}.id`)
    name(f.name, `${fp}.name`)
    oneOf(f.type, `${fp}.type`, types)
    bool(f.required, `${fp}.required`)
    if (start && has(f, 'meaning')) oneOf(f.meaning, `${fp}.meaning`, MEANINGS)
    if (start && has(f, 'personal') && !isPersonal(f.personal)) bad(`${fp}.personal`, 'sai kiểu dữ liệu')
    if (sender && has(f, 'count') && object(f.count, `${fp}.count`, ['from', 'to'])) { code(f.count.from, `${fp}.count.from`, ID); code(f.count.to, `${fp}.count.to`, ID) }
    if (has(f, 'values') && !isEnum) bad(`${fp}.values`, 'thuộc tính không được hỗ trợ')
    else if (isEnum) {
      const ids = new Set<string>()
      each(f.values, `${fp}.values`, 200, (v, vp) => {
        if (!object(v, vp, ['id', 'name'])) return
        if (code(v.id, `${vp}.id`, ENUM_ID)) dupCheck(ids, v.id, `${vp}.id`)
        name(v.name, `${vp}.name`)
      }, 1)
    }
  }
  const fields = (v: unknown, fp: string, types: string[], start = false, sender = start): void => { const seen = new Set<string>(); each(v, fp, 100, (f, p) => field(f, p, types, seen, start, sender)) }
  const cond = (c: unknown, cp: string): void => {
    if (!isObj(c)) { bad(cp, 'sai kiểu dữ liệu'); return }
    const keys = ['var', 'op', has(c, 'ref') && !has(c, 'value') ? 'ref' : 'value']
    if (!object(c, cp, keys)) return
    code(c.var, `${cp}.var`, NAME)
    oneOf(c.op, `${cp}.op`, OPS)
    if (keys[2] === 'ref') code(c.ref, `${cp}.ref`, NAME)
    else if (typeof c.value === 'string') str(c.value, `${cp}.value`)
    else if (typeof c.value === 'number') { if (!Number.isFinite(c.value)) bad(`${cp}.value`, 'sai kiểu dữ liệu') }
    else if (typeof c.value !== 'boolean') bad(`${cp}.value`, 'sai kiểu dữ liệu')
  }
  const props = (n: Obj, pp: string): void => {
    const v = n.props
    // `confirm` is optional so a draft saved before it existed still opens; prepareGraph writes it back as null.
    const baseKeys = KEYS.props[n.kind as string]
    const keys = n.kind === 'plugin' && isObj(v) && (has(v, 'operation') || has(v, 'version')) ? [...baseKeys, 'operation', 'version'] : baseKeys
    const optional = (n.kind === 'approval' || n.kind === 'approvalTask') ? ['confirm', 'reads'] : n.kind === 'staff' ? ['dispatch', 'reads'] : n.kind === 'end' ? ['tell'] : []
    if (!object(v, pp, [...keys, ...optional.filter((k) => isObj(v) && has(v, k))])) return
    if (n.kind === 'end' && has(v, 'tell')) groupCodes(v.tell, `${pp}.tell`, 1)
    if (optional.length && has(v, 'reads')) {
      const seen = new Set<string>()
      each(v.reads, `${pp}.reads`, READS_MAX, (id, p) => { if (code(id, p, NAME)) dupCheck(seen, id, p) })
    }
    if (n.kind === 'staff' && has(v, 'dispatch') && v.dispatch !== true) bad(`${pp}.dispatch`, 'sai kiểu dữ liệu')
    const groups = (): void => {
      nullable(v.groups, () => groupCodes(v.groups, `${pp}.groups`, 1))
      nullable(v.groupFrom, () => code(v.groupFrom, `${pp}.groupFrom`, NAME))
    }
    if (n.kind === 'start') fields(v.fields, `${pp}.fields`, FIELD_TYPES, true)
    else if (n.kind === 'revise') fields(v.fields, `${pp}.fields`, FIELD_TYPES, false, true)
    else if (n.kind === 'staff') { groups(); fields(v.fields, `${pp}.fields`, NO_FILE) }
    else if (n.kind === 'rule') code(v.table, `${pp}.table`, DECISION_KEY, 64)
    else if (n.kind === 'end') oneOf(v.outcome, `${pp}.outcome`, ['approved', 'rejected'])
    else if (n.kind === 'write') {
      // Blank while being drawn; the structure check asks for what is missing.
      const col = (c: unknown, p: string): void => { if (c !== '') code(c, p, WRITE_NAME, 63) }
      col(v.view, `${pp}.view`)
      oneOf(v.op, `${pp}.op`, ['them', 'sua'])
      if (object(v.key, `${pp}.key`, ['column', 'from'])) { col(v.key.column, `${pp}.key.column`); if (v.key.from !== '') code(v.key.from, `${pp}.key.from`, NAME) }
      each(v.fields, `${pp}.fields`, WRITE_FIELDS_MAX, (f, fp) => {
        if (!object(f, fp, ['column', 'from', 'value'])) return
        col(f.column, `${fp}.column`)
        nullable(f.from, () => code(f.from, `${fp}.from`, NAME))
        nullable(f.value, () => str(f.value, `${fp}.value`, { max: 200 }))
      })
    }
    else if (n.kind === 'plugin') {
      // Its id becomes the plugin_<id> declaration and pl_<id>_<port> variables, so no "-" or ".".
      code(n.id, `${pp.replace(/\.props$/, "")}.id`, NEW_ID)
      code(v.plugin, `${pp}.plugin`, PLUGIN_ID, 29)
      if (has(v, 'operation')) {
        code(v.operation, `${pp}.operation`, ITEM_ID, 40)
        code(v.version, `${pp}.version`, SEMVER, 80)
      }
      if (!Number.isSafeInteger(v.major) || (v.major as number) < 1) bad(`${pp}.major`, 'phải là số nguyên dương')
      for (const k of ['config', 'inputs']) {
        if (!isObj(v[k])) { bad(`${pp}.${k}`, 'sai kiểu dữ liệu'); continue }
        if (Object.keys(v[k] as Obj).length > PLUGIN_VALUES_MAX) { bad(`${pp}.${k}`, `quá nhiều mục (tối đa ${PLUGIN_VALUES_MAX})`); continue }
        for (const [id, x] of Object.entries(v[k] as Obj)) {
          if (!ITEM_ID.test(id)) bad(`${pp}.${k}.${id}`, 'mã không hợp lệ')
          else if (typeof x === 'string') str(x, `${pp}.${k}.${id}`)
          else if (k === 'inputs' || !Number.isSafeInteger(x)) bad(`${pp}.${k}.${id}`, 'sai kiểu dữ liệu')
        }
      }
    } else if (n.kind === 'approval' || n.kind === 'approvalTask') {
      groups()
      bool(v.exceptionNote, `${pp}.exceptionNote`)
      if (has(v, 'confirm')) nullable(v.confirm, () => oneOf(v.confirm, `${pp}.confirm`, ['passkey']))
      if (list(v.decisions, `${pp}.decisions`, DECISION_ORDER.length, 1)) {
        const seen = new Set<string>()
        v.decisions.forEach((d, i) => {
          if (typeof d !== 'string') bad(`${pp}.decisions[${i}]`, 'sai kiểu dữ liệu')
          else if (!(DECISION_ORDER as string[]).includes(d)) bad(`${pp}.decisions[${i}]`, 'giá trị không được hỗ trợ')
          else dupCheck(seen, d, `${pp}.decisions[${i}]`)
        })
        const ordered = DECISION_ORDER.filter((d) => seen.has(d))
        if (seen.size === v.decisions.length && (!seen.has('duyet') || ordered.some((d, i) => d !== (v.decisions as unknown[])[i]))) {
          bad(`${pp}.decisions`, 'giá trị không được hỗ trợ')
        }
      }
    } else if (n.kind === 'branch') {
      bool(v.otherwise, `${pp}.otherwise`)
      const ids = new Set<string>()
      if (v.otherwise === true) ids.add('otherwise')
      if (n.timer !== null && n.timer !== undefined) ids.add('timer')
      each(v.rows, `${pp}.rows`, 50, (r, rp) => {
        if (!object(r, rp, ['id', 'when', 'reason'])) return
        if (code(r.id, `${rp}.id`, ROW_ID)) dupCheck(ids, r.id, `${rp}.id`)
        each(r.when, `${rp}.when`, 10, cond, 1)
        str(r.reason, `${rp}.reason`)
      })
    }
  }
  const parts = (n: Obj, pp: string): void => {
    const v = n.parts
    if (n.kind === 'branch') {
      if (!isObj(v)) { bad(pp, 'sai kiểu dữ liệu'); return }
      const keys = has(v, 'dmn') ? ['dmn'] : []
      if (!object(v, pp, keys)) return
      if (keys.length && object(v.dmn, `${pp}.dmn`, ['task', 'table', 'flow'])) {
        element(v.dmn.task, `${pp}.dmn.task`)
        code(v.dmn.table, `${pp}.dmn.table`, DECISION_KEY, 64)
        element(v.dmn.flow, `${pp}.dmn.flow`)
      }
    } else if (object(v, pp, KEYS.parts[n.kind as string] ?? [])) {
      for (const k of KEYS.parts[n.kind as string] ?? []) {
        if (n.kind === 'plugin' && k === 'ports') {
          const seen = new Set<string>()
          each(v.ports, `${pp}.ports`, 5, (p, ppp) => { if (code(p, ppp, ITEM_ID, 40)) dupCheck(seen, p, ppp) })
        } else element(v[k], `${pp}.${k}`)
      }
    }
  }
  each(g.nodes, 'nodes', 200, (n, np) => {
    nodeId = isObj(n) && typeof n.id === 'string' ? n.id : undefined
    const before = findings.length
    if (!object(n, np, KEYS.node)) { nodeId = undefined; return }
    if (typeof n.id === 'string') nodeIds.set(n.id, n)
    element(n.id, `${np}.id`)
    const kindOk = typeof n.kind === 'string' && (KINDS as string[]).includes(n.kind)
    oneOf(n.kind, `${np}.kind`, KINDS)
    name(n.name, `${np}.name`)
    pair(n.position, `${np}.position`, ['x', 'y'])
    pair(n.size, `${np}.size`, ['w', 'h'], true)
    str(n.doc, `${np}.doc`)
    if (kindOk) { props(n, `${np}.props`); parts(n, `${np}.parts`) }
    nullable(n.timer, () => {
      if (!object(n.timer, `${np}.timer`, ['id', 'duration', 'edge'])) return
      element(n.timer.id, `${np}.timer.id`)
      str(n.timer.duration, `${np}.timer.duration`, { max: 40 })
      nullable(n.timer.edge, () => str((n.timer as Obj).edge, `${np}.timer.edge`))
    })
    if (kindOk && findings.length === before) goodNodes.set(n.id as string, n as unknown as CanvasNode)
    nodeId = undefined
  })

  // edges
  const edgeById = new Map<string, Obj>()
  each(g.edges, 'edges', 400, (e, ep) => {
    if (!object(e, ep, ['id', 'source', 'port', 'target', 'label'])) return
    element(e.id, `${ep}.id`)
    if (typeof e.id === 'string') edgeById.set(e.id, e)
    for (const k of ['source', 'target']) {
      if (typeof e[k] !== 'string') bad(`${ep}.${k}`, 'sai kiểu dữ liệu')
      else if (nodesOk && !nodeIds.has(e[k] as string)) bad(`${ep}.${k}`, 'trỏ tới khối không có')
    }
    if (typeof e.port !== 'string') bad(`${ep}.port`, 'sai kiểu dữ liệu')
    else if (goodNodes.has(e.source as string) && !portsOf(goodNodes.get(e.source as string)!).includes(e.port)) bad(`${ep}.port`, 'đường ra không có trên khối này')
    str(e.label, `${ep}.label`)
  })
  // a timer port edge and the node's timer.edge must agree (timer without an edge is allowed)
  if (nodesOk) {
    (g.nodes as Obj[]).forEach((n, i) => {
      if (!goodNodes.has(n?.id as string) || n.timer === null) return
      const ids = (Array.isArray(g.edges) ? g.edges : []).filter((e): e is Obj => isObj(e) && e.source === n.id && e.port === 'timer').map((e) => e.id)
      if ((n.timer as Obj).edge !== null && !ids.includes((n.timer as Obj).edge)) { nodeId = n.id as string; bad(`nodes[${i}].timer.edge`, 'trỏ tới khối không có'); nodeId = undefined }
      else if ((n.timer as Obj).edge === null && ids.length) { nodeId = n.id as string; bad(`nodes[${i}].timer.edge`, 'trỏ tới khối không có'); nodeId = undefined }
    })
  }

  // notes
  each(g.notes, 'notes', 100, (n, np) => {
    if (!object(n, np, ['id', 'text', 'position', 'size', 'attachedTo', 'linkId'])) return
    element(n.id, `${np}.id`)
    str(n.text, `${np}.text`)
    pair(n.position, `${np}.position`, ['x', 'y'])
    pair(n.size, `${np}.size`, ['w', 'h'], true)
    if (n.attachedTo === null) { if (n.linkId !== null) bad(`${np}.linkId`, 'sai kiểu dữ liệu') }
    else {
      if (typeof n.attachedTo !== 'string') bad(`${np}.attachedTo`, 'sai kiểu dữ liệu')
      else if (nodesOk && !nodeIds.has(n.attachedTo)) bad(`${np}.attachedTo`, 'trỏ tới khối không có')
      element(n.linkId, `${np}.linkId`)
    }
  })

  // block groups: a view only, never written to the package
  if (has(g, 'groups')) {
    const ids = new Set<string>()
    each(g.groups, 'graph.groups', 100, (x, xp) => {
      if (!object(x, xp, ['id', 'name', 'nodes', 'collapsed', 'auto'])) return
      if (code(x.id, `${xp}.id`, GROUP_ID, 80)) dupCheck(ids, x.id, `${xp}.id`)
      name(x.name, `${xp}.name`)
      bool(x.collapsed, `${xp}.collapsed`)
      bool(x.auto, `${xp}.auto`)
      each(x.nodes, `${xp}.nodes`, 200, (id, p) => {
        if (typeof id !== 'string') bad(p, 'sai kiểu dữ liệu')
        else if (nodesOk && !nodeIds.has(id)) bad(p, 'trỏ tới khối không có')
      }, 2)
    })
  }
  if (has(g, 'ungrouped')) each(g.ungrouped, 'graph.ungrouped', 100, (k, kp) => code(k, kp, AUTO_KEY, 80))

  // imports, dropped
  nullable(g.imports, () => {
    if (!object(g.imports, 'graph.imports', ['unresolved'])) return
    each(g.imports.unresolved, 'graph.imports.unresolved', 100, (u, up) => {
      if (!object(u, up, ['id', 'kind', 'value', 'lookup', 'uses', 'mappedTo'])) return
      str(u.id, `${up}.id`)
      oneOf(u.kind, `${up}.kind`, ['group', 'source', 'column', 'template', 'key', 'managers'])
      str(u.value, `${up}.value`)
      nullable(u.lookup, () => str(u.lookup, `${up}.lookup`))
      if (u.mappedTo !== null) bad(`${up}.mappedTo`, 'giá trị không được hỗ trợ') // only the server sets it (spec 5.9)
      each(u.uses, `${up}.uses`, 200, (x, xp) => {
        if (!object(x, xp, ['node', 'path'])) return
        nullable(x.node, () => str(x.node, `${xp}.node`))
        str(x.path, `${xp}.path`)
      })
    })
  })
  each(g.dropped, 'dropped', 50, (d, dp) => str(d, dp))

  // uniqueness across every element id, the process key and the data-object names (what usedIds collects)
  const taken = new Set<string>(FIXED_OBJECTS)
  if (isObj(p) && typeof p.key === 'string' && p.key !== '') taken.add(p.key)
  if (Array.isArray(g.lookups)) {
    const ls = g.lookups.filter((l): l is Obj => isObj(l) && typeof l.order === 'number')
    ls.sort((a, b) => (a.order as number) - (b.order as number)).forEach((l, i) => taken.add(`lookup_${i + 1}_${l.name}`))
  }
  for (const { id, path, node } of elements) {
    nodeId = node
    dupCheck(taken, id, path)
  }
}

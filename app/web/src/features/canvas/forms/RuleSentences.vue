<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A decision table as rules in words, one line per part: Nếu [data] [compare] [value] và … thì [result] = [value]. Each edit is one setTable op built by tableFromRules. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import { T, t } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.ts'
import { comparable, rulesOf, tableFromRules } from '../model/sentences.ts'
import { OUTPUT_WORDS, UNNAMED_OUTPUT } from '../model/labels.ts'
import { roleChoices } from '../model/managers.ts'
import { cellOf, choicesFromCells, isChoiceOutput, usage, valueKey, valueLabel, valueOfCell } from '../model/output-values.ts'
import type { AvailableVar, CanvasGraph, CanvasOutputValue, CanvasTable, CanvasTableOutput, CanvasTableType, GraphOp, PlainRule, RuleCondition, RuleThenValue, StaffNode, StartNode } from '../model/types.ts'
import type { FocusableEl, FocusTarget, UiCatalog } from './form-props.ts'
import CondEditor from './CondEditor.vue'
import FreeTextTip from './FreeTextTip.vue'
import RemoveButton from './RemoveButton.vue'
import ValueListDialog from './ValueListDialog.vue'
import ValuePicker from './ValuePicker.vue'
import { renumber } from './table-vars.ts'

type OutLike = { name: string; label: string; type?: CanvasTableType; values?: CanvasOutputValue[] }
type CondEditorRef = { focus?: (part?: string) => void }
type ResolvedRuleTarget =
  | { kind: 'output-edit' | 'output-label'; outIdx: number; rowId?: undefined }
  | { kind: 'rest'; rowId: string; outIdx: number }
  | { kind: 'row-out'; rowId: string; outIdx: number }
  | { kind: 'row-cond'; rowId: string; condIdx: number; condPart: string }

const props = defineProps({
  table: { type: Object as PropType<CanvasTable>, required: true },
  vars: { type: Array as PropType<AvailableVar[]>, required: true },
  labelOf: { type: Function as PropType<((id: string) => string) | null>, default: null },
  graph: { type: Object as PropType<CanvasGraph | null>, default: null },
  catalog: { type: Object as PropType<UiCatalog | null>, default: null },
  focusTarget: { type: Object as PropType<FocusTarget | null>, default: null },
})
const emit = defineEmits(['ops'])
const TYPE_OPTIONS = [{ value: 'choice', label: 'Lựa chọn' }, { value: 'string', label: 'Chữ tự do' }, { value: 'number', label: 'Số' }, { value: 'boolean', label: 'Đúng/Sai' }]
const BOOL_OPTIONS = [{ value: '', label: 'Chọn…' }, { value: 'true', label: 'Có' }, { value: 'false', label: 'Không' }]
const BLANK: Record<string, string | number | boolean> = { string: '', number: 0, boolean: true }
const pick = computed(() => props.vars.filter(comparable))
const fixedOut = computed(() => props.table.role === 'reasons')
const rules = computed(() => rulesOf(props.table))
// The "Còn lại" card: a first-match value table ends with the rule that has no condition.
const hasRest = computed(() => !fixedOut.value && props.table.hit === 'FIRST')
const rest = computed(() => (hasRest.value && rules.value.length && !rules.value.at(-1)!.when.length ? rules.value.at(-1)! : null))
const main = computed(() => (rest.value ? rules.value.slice(0, -1) : rules.value))
const outs = computed((): OutLike[] => (fixedOut.value ? [{ name: 'reason', label: 'Lý do' }] : props.table.outputs))
const bad = ref('')
const empty = (v: RuleThenValue | undefined) => ['', '""'].includes(text(v))
// Results already typed for each output, offered as suggestions so the same spelling is reused.
const used = computed(() => Object.fromEntries(outs.value.map((o) => [o.name, [...new Set(rules.value.map((r) => r.then[o.name]).filter((v) => typeof v === 'string' && v) as string[])]])))
const restEmpty = computed(() => hasRest.value && outs.value.length > 0 && main.value.length > 0 && (rest.value ? outs.value.every((o) => empty(rest.value!.then[o.name])) : true))
const sentence = (w: string) => w.charAt(0).toUpperCase() + w.slice(1)
// An output's label; the ones the builder writes without one read their fixed word.
const outLabel = (o: OutLike) => (o.label?.trim() ? o.label : OUTPUT_WORDS[o.name as keyof typeof OUTPUT_WORDS] ?? '')
const put = (table: CanvasTable) => emit('ops', [{ op: 'setTable', key: table.key, path: '', value: table }])
const patch = (change: Partial<CanvasTable>) => put({ ...props.table, ...change })
const at = <T>(list: T[], i: number, change: Partial<T>): T[] => list.map((x, k) => (k === i ? { ...x, ...change } : x))
const text = (v: RuleThenValue | undefined): string => (v as { raw?: string })?.raw ?? v as string ?? ''

// Data-identity ref maps keyed strictly by rule.id (never array index or table title).
const cardRefs = new Map<string, HTMLElement>()
const condRefs = new Map<string, CondEditorRef>()
const outRefs = new Map<string, FocusableEl>()
const restOutRefs = new Map<number, FocusableEl>()
const outLabelRefs = new Map<number, HTMLInputElement>()
const outEditRefs = new Map<number, HTMLButtonElement>()
const restCardRef = ref<HTMLElement | null>(null)
const bindRef = <K, V>(map: Map<K, V>, key: K, el: unknown) => { if (el) map.set(key, el as V); else map.delete(key) }
const focusEl = (el: FocusableEl | undefined) => { el?.focus?.() ?? el?.$el?.focus?.() }

const resolvedTarget = computed((): ResolvedRuleTarget | null => {
  const target = props.focusTarget
  if (!target || target.focusPart === 'role' || target.focusPart === 'hit') return null
  if (target.tableKey && target.tableKey !== props.table.key) return null
  const { focusPart, rowId, varName } = target
  if (focusPart === 'output-edit' || focusPart === 'output-label') {
    const idx = varName ? props.table.outputs.findIndex((o) => o.name === varName) : -1
    return { kind: focusPart, outIdx: idx >= 0 ? idx : 0 }
  }
  const pickOutIdx = (rowIndex: number) => {
    if (varName) {
      const byVar = outs.value.findIndex((o) => o.name === varName)
      if (byVar >= 0) return byVar
    }
    const cells = rowIndex >= 0 ? (props.table.rows[rowIndex]?.out ?? []) : []
    const badChoice = outs.value.findIndex((o, i) => Array.isArray(o.values) && cells[i] && cells[i] !== '""' && valueOfCell(o, cells[i]) === null)
    return badChoice >= 0 ? badChoice : 0
  }
  if (focusPart === 'rest' || (rowId && rest.value?.id === rowId)) {
    const restRowIdx = rest.value ? rules.value.length - 1 : -1
    return { kind: 'rest', rowId: rest.value?.id ?? 'otherwise', outIdx: pickOutIdx(restRowIdx) }
  }
  let rule: PlainRule | null = null
  let ruleIdx = -1
  if (rowId) {
    ruleIdx = main.value.findIndex((r) => r.id === rowId)
    rule = ruleIdx >= 0 ? main.value[ruleIdx] : null
  } else if (varName) {
    ruleIdx = main.value.findIndex((r) => r.when.some((c) => c.var === varName || c.ref === varName))
    rule = ruleIdx >= 0 ? main.value[ruleIdx] : main.value[0] ?? null
    if (ruleIdx < 0 && rule) ruleIdx = 0
  }
  if (!rule) return null
  if (focusPart === 'out') {
    return { kind: 'row-out', rowId: rule.id, outIdx: pickOutIdx(ruleIdx) }
  }
  if (focusPart === 'cell') {
    const outIdx = varName ? outs.value.findIndex((o) => o.name === varName) : -1
    if (outIdx >= 0) return { kind: 'row-out', rowId: rule.id, outIdx }
    const condIdx = varName
      ? rule.when.findIndex((c) => c.var === varName || c.ref === varName)
      : rule.when.findIndex((c) => 'raw' in c)
    if (condIdx >= 0) return { kind: 'row-cond', rowId: rule.id, condIdx, condPart: 'raw' in rule.when[condIdx] ? 'raw' : 'value' }
    if (outs.value.length) return { kind: 'row-out', rowId: rule.id, outIdx: 0 }
  }
  if (focusPart === 'cond-value' || focusPart === 'cond-var') {
    let condIdx = varName ? rule.when.findIndex((c) => c.var === varName || c.ref === varName) : -1
    if (condIdx < 0 && rule.when.length) condIdx = 0
    if (condIdx >= 0) return { kind: 'row-cond', rowId: rule.id, condIdx, condPart: focusPart === 'cond-value' ? 'value' : 'var' }
  }
  if (rule.when.length) return { kind: 'row-cond', rowId: rule.id, condIdx: 0, condPart: 'var' }
  return { kind: 'row-out', rowId: rule.id, outIdx: pickOutIdx(ruleIdx) }
})

const isTargetRow = (id: string) => Boolean(resolvedTarget.value && resolvedTarget.value.rowId === id && resolvedTarget.value.kind !== 'rest')
const isTargetRest = computed(() => resolvedTarget.value?.kind === 'rest')
const condAutofocus = (rowId: string, k: number) => (resolvedTarget.value?.kind === 'row-cond' && resolvedTarget.value.rowId === rowId && resolvedTarget.value.condIdx === k ? resolvedTarget.value.condPart : '')
const outAutofocus = (rowId: string, k: number) => resolvedTarget.value?.kind === 'row-out' && resolvedTarget.value.rowId === rowId && resolvedTarget.value.outIdx === k
const restOutAutofocus = (k: number) => resolvedTarget.value?.kind === 'rest' && resolvedTarget.value.outIdx === k
const outEditAutofocus = (i: number) => resolvedTarget.value?.kind === 'output-edit' && resolvedTarget.value.outIdx === i
const outLabelAutofocus = (i: number) => resolvedTarget.value?.kind === 'output-label' && resolvedTarget.value.outIdx === i

async function applyFocus() {
  const target = resolvedTarget.value
  if (!target) return
  await nextTick()
  await nextTick()
  if (target.kind === 'output-edit') {
    const el = outEditRefs.get(target.outIdx) ?? outLabelRefs.get(target.outIdx)
    el?.scrollIntoView?.({ block: 'center' })
    focusEl(el)
    return
  }
  if (target.kind === 'output-label') {
    const el = outLabelRefs.get(target.outIdx)
    el?.scrollIntoView?.({ block: 'center' })
    focusEl(el)
    return
  }
  if (target.kind === 'rest') {
    restCardRef.value?.scrollIntoView?.({ block: 'center' })
    focusEl(restOutRefs.get(target.outIdx) ?? restOutRefs.get(0))
    return
  }
  cardRefs.get(target.rowId!)?.scrollIntoView?.({ block: 'center' })
  if (target.kind === 'row-cond') {
    condRefs.get(`${target.rowId}:${target.condIdx}`)?.focus?.(target.condPart)
    return
  }
  focusEl(outRefs.get(`${target.rowId}:${target.outIdx}`) ?? outRefs.get(`${target.rowId}:0`))
}
onMounted(applyFocus)
watch(() => props.focusTarget, applyFocus)

// One rule edit. A rule naming a variable twice is refused here, in words, instead of reaching the table.
function save(next: PlainRule[], base = props.table) {
  try {
    const kinds = Object.fromEntries(props.vars.map((v) => [v.id, v.kind]))
    const t = tableFromRules(base, next, kinds)
    bad.value = ''
    put({ ...t, rows: renumber(t.rows) })
  } catch (e) {
    bad.value = (e as Error).message
  }
}
const edit = (r: number, fn: (x: PlainRule) => PlainRule, base?: CanvasTable) => save(rules.value.map((x, k) => (k === r ? fn(x) : x)), base)
const free = (rule: PlainRule) => pick.value.find((v) => !rule.when.some((c) => c.var === v.id))
const addCond = (r: number) => edit(r, (x) => { const v = free(x)!; return { ...x, when: [...x.when, { var: v.id, op: '==', value: BLANK[v.kind] }] } })
const setCond = (r: number, k: number, next: RuleCondition) => edit(r, (x) => ({ ...x, when: x.when.map((c, j) => (j === k ? next : c)) }))
const blanks = () => Object.fromEntries(props.table.outputs.map((o) => [o.name, '']))
// A new rule goes before "Còn lại"; in a first-match table it starts with one condition so it is not itself the catch-all.
function addRule() {
  const v = pick.value[0]
  const made: PlainRule = { id: 'new', when: hasRest.value && v ? [{ var: v.id, op: '==', value: BLANK[v.kind] }] : [], then: blanks() }
  save(rest.value ? [...main.value, made, rest.value] : [...rules.value, made])
}
function move(r: number, step: number) {
  const list = [...main.value]
  ;[list[r], list[r + step]] = [list[r + step], list[r]]
  save(rest.value ? [...list, rest.value] : list)
}
// Typing in the "Còn lại" card makes the last rule; emptying every output removes it.
function setRest(o: OutLike, raw: RuleThenValue, base?: CanvasTable) {
  const then = { ...(rest.value?.then ?? blanks()), [o.name]: raw }
  const empty = Object.values(then).every((v) => ['', '""'].includes(text(v)))
  if (empty) { if (rest.value) save(main.value, base) } else save(rest.value ? [...main.value, { ...rest.value, then }] : [...rules.value, { id: 'new', when: [], then }], base)
}

function addOutput() {
  const taken = new Set(props.table.outputs.map((o) => o.name))
  let n = 1
  while (taken.has(`kq${n}`)) n++
  // The name is made up; the designer reads and edits the label.
  patch({ outputs: [...props.table.outputs, { name: `kq${n}`, type: 'string', label: `Kết quả ${props.table.outputs.length + 1}` }], rows: props.table.rows.map((r) => ({ ...r, out: [...r.out, ''] })) })
}
// ---- kinds and allowed values ----
const kindOf = (o: CanvasTableOutput) => (isChoiceOutput(o) ? 'choice' : o.type)
const listed = (o: OutLike): o is CanvasTableOutput & { values: CanvasOutputValue[] } => Array.isArray(o.values)
const roles = computed(() => roleChoices(props.catalog?.roles ?? []))
const fieldChoices = computed(() => (props.graph?.nodes ?? []).filter((n): n is StartNode | StaffNode => n.kind === 'start' || n.kind === 'staff').flatMap((n) => (n.props.fields ?? []).filter((f) => f.type === 'enum').flatMap((f) => (f.values ?? []).map((v) => ({ field: f.id, fieldLabel: f.name, code: v.id, label: v.name })))))
// Lookup columns the source lists in cot_nhom_duyet (the same test as the approver column picker).
const dataVars = computed(() => {
  const ok = new Set((props.graph?.lookups ?? []).flatMap((l) => (props.catalog?.sources!.find((s) => s.view === l.view)?.cot_nhom_duyet ?? []).map((c) => `${l.name}_${c}`)))
  return props.vars.filter((v) => ok.has(v.id)).map((v) => ({ var: v.id, label: props.labelOf?.(v.id) ?? v.label }))
})
const pickerOf = (o: OutLike) => ({ roles: o.type === 'string' ? roles.value : [], fieldChoices: o.type === 'string' ? fieldChoices.value : [], dataVars: o.type === 'string' ? dataVars.value : [] })
const cellAt = (r: number) => props.table.rows[r]?.out ?? []
const restCells = computed(() => (rest.value ? cellAt(rules.value.length - 1) : []))
const setOutput = (i: number, change: Partial<CanvasTableOutput>, drop: string[] = []) => patch({ outputs: props.table.outputs.map((o, k) => (k === i ? Object.fromEntries(Object.entries({ ...o, ...change }).filter(([key]) => !drop.includes(key))) as CanvasTableOutput : o)) })
const leaving = ref<{ i: number; kind: CanvasTableType } | null>(null)
const retype = (i: number, kind: CanvasTableType) => setOutput(i, { type: kind }, ['values'])
// One edit: set the output's list and rewrite its cells (and, for a text list, branch conditions) so they still match.
function rewriteColumn(i: number, outputPatch: Partial<CanvasTableOutput>, rows: string[], branchMap: Map<unknown, string | number | boolean>, drop: string[] = []) {
  const outputs = props.table.outputs.map((o, k) => (k === i ? Object.fromEntries(Object.entries({ ...o, ...outputPatch }).filter(([key]) => !drop.includes(key))) as CanvasTableOutput : o))
  const ops: GraphOp[] = [{ op: 'setTable', key: props.table.key, path: '', value: { ...props.table, outputs, rows: props.table.rows.map((r, n) => ({ ...r, out: r.out.map((c, k) => (k === i ? rows[n] : c)) })) } }]
  const name = props.table.outputs[i].name
  for (const n of props.graph?.nodes ?? []) {
    if (n.kind !== 'branch') continue
    let hit = false
    const next = n.props.rows.map((row) => ({ ...row, when: row.when.map((c) => {
      const to = c.var === name && (c.op === '==' || c.op === '!=') ? branchMap.get(c.value) : undefined
      if (to === undefined || to === c.value) return c
      hit = true
      return { ...c, value: to }
    }) }))
    if (hit) ops.push({ op: 'setProps', id: n.id, path: 'props.rows', value: next })
  }
  emit('ops', ops)
}
const NUM = /^-?\d+(\.\d+)?$/
// Lựa chọn from existing cells: the list is built from them and each cell is rewritten to its value.
// Numbers and Đúng/Sai cells are first read as text ("2", "Có"); a bare approval-group column becomes a data value (the cell stays).
function toChoice(i: number) {
  const o = props.table.outputs[i]
  const asText = (c: string) => (o.type === 'number' && NUM.test(c) ? JSON.stringify(String(Number(c))) : o.type === 'boolean' && (c === 'true' || c === 'false') ? JSON.stringify(c === 'true' ? 'Có' : 'Không') : c)
  const cells = props.table.rows.map((r) => r.out[i] ?? '')
  const conv = cells.map(asText)
  const probe = { ...props.table, rows: props.table.rows.map((r, n) => ({ ...r, out: r.out.map((c, k) => (k === i ? conv[n] : c)) })) }
  const { values, cellMap } = choicesFromCells(probe, i, roles.value) as { values: CanvasOutputValue[]; cellMap: Map<string, string> }
  if (o.type === 'string') for (const c of cells) { const d = dataVars.value.find((x) => x.var === c); if (d && !values.some((v) => v.from === 'data' && v.var === d.var)) values.push({ from: 'data', var: d.var, label: d.label }) }
  const plain = new Map<unknown, string | number | boolean>()
  cells.forEach((c, n) => { const to = cellMap.get(conv[n]); if (to) plain.set(o.type === 'number' ? Number(c) : o.type === 'boolean' ? c === 'true' : conv[n].slice(1, -1), JSON.parse(to)) })
  rewriteColumn(i, { type: 'string', values }, cells.map((c, n) => cellMap.get(conv[n]) ?? c), plain)
}
function setKind(i: number, kind: 'choice' | CanvasTableType) {
  const o = props.table.outputs[i]
  if (kindOf(o) === kind) return
  if (kind === 'choice') toChoice(i)
  else if (listed(o) && (isChoiceOutput(o) || o.values.length)) leaving.value = { i, kind }
  else retype(i, kind)
}
function leave() {
  const { i, kind } = leaving.value!
  leaving.value = null
  const o = props.table.outputs[i]
  if (kind !== 'string' || !isChoiceOutput(o)) return retype(i, kind)
  // Cells and branch conditions that held a listed value now read its visible name; data cells stay bare.
  const cell = new Map<string, string>(), name = new Map<unknown, string | number | boolean>()
  for (const v of o.values) if (v.from !== 'data') { const label = valueLabel(v, roles.value); cell.set(cellOf(v), JSON.stringify(label)); name.set(v.code, label) }
  rewriteColumn(i, { type: kind }, props.table.rows.map((r) => cell.get(r.out[i]) ?? r.out[i]), name, ['values'])
}
const editing = ref<number | null>(null)
const editOut = computed(() => (editing.value === null ? null : props.table.outputs[editing.value]))
const editUse = computed(() => (editOut.value && listed(editOut.value) && props.graph ? usage(props.graph, props.table, editOut.value) : new Map<string, number>()))
const names = (o: CanvasTableOutput & { values: CanvasOutputValue[] }) => o.values.map((v) => (typeof v.code === 'boolean' && !v.label ? (v.code ? 'Có' : 'Không') : valueLabel(v, roles.value))).join(o.type === 'boolean' ? ' / ' : ', ')
// A free-text column whose cells repeat a few short quoted values can become a Lựa chọn column.
const repeated = computed(() => props.table.outputs.map((_, i) => {
  const cells = new Set(props.table.rows.map((r) => /^"(.+)"$/.exec(r.out[i] ?? '')?.[1]).filter(Boolean) as string[])
  return cells.size >= 1 && cells.size <= 10 && [...cells].every((c) => c.length <= 40) ? cells.size : 0
}))
// Removing a data value also drops the input column it added, unless a condition or another data value still uses it.
function setValues(i: number | null, values: CanvasOutputValue[]) {
  const keep = new Set(props.table.outputs.flatMap((o, k) => (k === i ? values : o.values ?? []).filter((v) => v.from === 'data').map((v) => v.var)))
  const gone = props.table.inputs.map((x, c) => (!keep.has(x.var) && props.table.rows.every((r) => r.cells[c] === '-') && (props.table.outputs[i!].values ?? []).some((v) => v.from === 'data' && v.var === x.var) ? c : -1)).filter((c) => c >= 0)
  const outputs = props.table.outputs.map((o, k) => (k === i ? { ...o, values } : o))
  patch({ outputs, inputs: props.table.inputs.filter((_, c) => !gone.includes(c)), rows: props.table.rows.map((r) => ({ ...r, cells: r.cells.filter((_, c) => !gone.includes(c)) })) })
}
function toggleFixed(i: number, on: boolean) {
  if (!on) return setOutput(i, {}, ['values'])
  const num = (c: string | undefined) => /^-?\d+(\.\d+)?$/.test(c ?? '')
  const codes = [...new Set(props.table.rows.map((r) => r.out[i]).filter(num).map(Number))]
  if (codes.length > 50) { bad.value = 'Cột này có hơn 50 số khác nhau: không đổi được sang mức cố định.'; return }
  bad.value = ''
  rewriteColumn(i, { values: codes.map((code) => ({ from: 'custom', code, label: '' })) }, props.table.rows.map((r) => (num(r.out[i]) ? String(Number(r.out[i])) : r.out[i])), new Map())
}
const nameBoolean = (i: number) => { setOutput(i, { values: [{ from: 'custom', code: true, label: 'Có' }, { from: 'custom', code: false, label: 'Không' }] }); editing.value = i }
// Picking adds a new value to the column's list and writes the cell; a data value also adds its input column.
function pickCell(k: number, entry: CanvasOutputValue, r: number) {
  const o = props.table.outputs[k]
  if (o.type === 'boolean' && typeof entry.code !== 'boolean') return
  if (o.type === 'number' && typeof entry.code !== 'number') {
    if (!/^-?\d+([.,]\d+)?$/.test(entry.label!.trim())) { bad.value = 'Gõ một con số, ví dụ 2 hoặc 1,5.'; return }
    entry = { from: 'custom', code: Number(entry.label!.trim().replace(',', '.')), label: '' }
  }
  const have = o.values!.some((v) => valueKey(v) === valueKey(entry))
  if (!have && o.values!.length >= 50) { bad.value = 'Mỗi cột chỉ có tối đa 50 giá trị.'; return }
  let base = { ...props.table, outputs: at(props.table.outputs, k, { values: have ? o.values : [...o.values!, entry] }) }
  if (entry.from === 'data' && !base.inputs.some((x) => x.var === entry.var)) base = { ...base, inputs: [...base.inputs, { var: entry.var, type: 'string', label: entry.label as string }] }
  const raw: RuleThenValue = entry.from === 'data' ? { raw: entry.var } : String(entry.code) // a data value stays the bare variable name
  if (r < 0) setRest(o, raw, base)
  else edit(r, (x) => ({ ...x, then: { ...x.then, [o.name]: raw } }), base)
}

const dropOutput = (i: number) => patch({ outputs: props.table.outputs.filter((_, k) => k !== i), rows: props.table.rows.map((r) => ({ ...r, out: r.out.filter((_, k) => k !== i) })) })

// Scrolls to a rule's card and puts the cursor in its first control (the overview calls this).
function focusRule(i: number) {
  const isRest = rest.value && i === rules.value.length - 1
  const card = isRest ? 'i-q-rest' : `i-q${i}`
  const first = isRest ? 'i-q-rest-o0' : main.value[i]?.when.length ? `i-q${i}-c0-var` : `i-q${i}-o0`
  document.getElementById(card)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  document.getElementById(first)?.focus?.()
}
defineExpose({ focusRule })
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <section v-if="!fixedOut" class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Bảng này tính ra gì?</h3>
      <p class="text-small text-fog">Ví dụ: Cấp duyệt, Mức phụ cấp. Khối Rẽ nhánh hoặc Duyệt phía sau sẽ đọc giá trị này.</p>
      <div v-for="(o, i) in table.outputs" :key="i" class="flex min-w-0 flex-col gap-1">
       <div class="flex min-w-0 flex-nowrap items-center gap-2">
        <input :ref="(el) => bindRef(outLabelRefs, i, el)" :id="`i-qo${i}-label`" :data-autofocus="outLabelAutofocus(i) ? '' : undefined" maxlength="200" :aria-label="`Tên kết quả ${i + 1}`" :class="[control, 'min-w-0 flex-1']" :value="outLabel(o)" @change="patch({ outputs: at(table.outputs, i, { label: ($event.target as HTMLInputElement).value }) })" />
        <UiSelect :id="`i-qo${i}-type`" compact class="w-32 shrink-0" :aria-label="`Kiểu kết quả ${i + 1}`" :options="TYPE_OPTIONS" :model-value="kindOf(o)" @update:model-value="setKind(i, $event)" />
        <RemoveButton :id="`i-qo${i}-del`" :title="`Bỏ kết quả ${i + 1}`" :aria-label="`Bỏ kết quả ${i + 1}`" @click="dropOutput(i)" />
       </div>
       <p v-if="listed(o) && o.type !== 'boolean'" :id="`i-qo${i}-vals`" class="text-small text-fog">
         <template v-if="o.values.length">{{ o.values.length }} giá trị: {{ names(o) }} · <button :ref="(el) => bindRef(outEditRefs, i, el)" :id="`i-qo${i}-edit`" :data-autofocus="outEditAutofocus(i) ? '' : undefined" type="button" class="text-blue hover:underline" @click="editing = i">Sửa</button></template>
         <template v-else>Chưa có giá trị nào. Chọn hoặc gõ tên ở ô kết quả bên dưới, danh sách tự có.</template>
       </p>
       <p v-else-if="o.type === 'boolean'" :id="`i-qo${i}-vals`" class="text-small text-fog">
         Hiện là: {{ listed(o) ? names(o) : 'Có / Không' }} · <button :ref="(el) => bindRef(outEditRefs, i, el)" :id="listed(o) ? `i-qo${i}-edit` : `i-qo${i}-names`" :data-autofocus="outEditAutofocus(i) ? '' : undefined" type="button" class="text-blue hover:underline" @click="listed(o) ? (editing = i) : nameBoolean(i)">{{ listed(o) ? 'Sửa' : 'Đặt tên khác' }}</button>
       </p>
       <label v-if="o.type === 'number'" class="flex items-center gap-2 text-small"><input :id="`i-qo${i}-fixed`" type="checkbox" :checked="listed(o)" @change="toggleFixed(i, ($event.target as HTMLInputElement).checked)" />Chỉ cho chọn một số mức cố định</label>
       <p v-if="o.type === 'string' && !listed(o) && repeated[i]" class="text-small text-fog">Cột này chỉ có {{ repeated[i] }} giá trị lặp lại. <button :id="`i-qo${i}-convert`" type="button" class="text-blue hover:underline" @click="toChoice(i)">Đổi sang Lựa chọn</button> để không gõ sai?</p>
      </div>
      <div><UiButton id="i-qo-add" :disabled="table.outputs.length >= 50" @click="addOutput">Thêm kết quả</UiButton></div>
    </section>
    <slot name="after-outputs" />
    <p v-if="!vars.length" id="i-q-novars" role="note" class="rounded-card border border-amber bg-amber-tint p-2 text-body text-amber">
      Nối khối này vào luồng trước: kéo dây từ {{ T('nguoiGui') }} nộp {{ t('hoSo') }} (hoặc Tra dữ liệu) tới khối này để chọn dữ liệu.
    </p>
    <FreeTextTip id="i-q-tip" :vars="vars" />
    <section class="flex flex-col gap-3">
      <div v-for="(rule, r) in main" :id="`i-q${r}`" :key="rule.id" :ref="(el) => bindRef(cardRefs, rule.id, el)" :data-table-key="table.key" :data-row-id="rule.id"
        class="flex min-w-0 flex-col gap-2 rounded-card border p-3" :class="isTargetRow(rule.id) ? 'border-blue bg-blue-tint/40' : 'border-ash'">
        <div class="flex min-w-0 items-center gap-2">
          <span class="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-tint text-small font-semibold text-blue-deep">{{ r + 1 }}</span>
          <span class="min-w-0 flex-1 text-small font-semibold">Quy tắc {{ r + 1 }}</span>
          <UiButton :id="`i-q${r}-up`" size="sm" :disabled="r === 0" :aria-label="`Chuyển quy tắc ${r + 1} lên`" @click="move(r, -1)">↑</UiButton>
          <UiButton :id="`i-q${r}-down`" size="sm" :disabled="r >= main.length - 1" :aria-label="`Chuyển quy tắc ${r + 1} xuống`" @click="move(r, 1)">↓</UiButton>
          <RemoveButton :id="`i-q${r}-del`" :title="`Bỏ quy tắc ${r + 1}`" :aria-label="`Bỏ quy tắc ${r + 1}`" @click="save(rules.filter((_, j) => j !== r))" />
        </div>
        <p v-if="!rule.when.length" class="text-small font-semibold">Mọi trường hợp</p>
        <CondEditor v-for="(c, k) in rule.when" :ref="(el) => bindRef(condRefs, `${rule.id}:${k}`, el)" :id="`i-q${r}-c${k}`" :key="k" inline :autofocus-part="condAutofocus(rule.id, k)" :cond="c" :vars="vars" :pick="pick" :label-of="labelOf" @change="setCond(r, k, $event)">
          <template #before><span class="w-8 text-small font-semibold">{{ k === 0 ? 'Nếu' : 'và' }}</span></template>
          <template #after>
            <RemoveButton :id="`i-q${r}-c${k}-del`" :title="`Bỏ điều kiện ${k + 1}`" :aria-label="`Bỏ điều kiện ${k + 1} của quy tắc ${r + 1}`" @click="edit(r, (x) => ({ ...x, when: x.when.filter((_, j) => j !== k) }))" />
          </template>
        </CondEditor>
        <div><UiButton :id="`i-q${r}-c-add`" :disabled="!free(rule)" @click="addCond(r)">Thêm điều kiện</UiButton></div>
        <div v-for="(o, k) in outs" :key="k" class="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto">
          <span class="w-8 shrink-0 text-small font-semibold">{{ k === 0 ? 'thì' : '' }}</span>
          <label :for="`i-q${r}-o${k}`" class="shrink-0 whitespace-nowrap text-small">{{ outLabel(o) || UNNAMED_OUTPUT }} =</label>
          <ValuePicker v-if="listed(o)" :ref="(el) => bindRef(outRefs, `${rule.id}:${k}`, el)" :id="`i-q${r}-o${k}`" :autofocus="outAutofocus(rule.id, k)" class="min-w-32 flex-1" :output="o" v-bind="pickerOf(o)" :model-value="cellAt(r)[k] ?? ''" @pick="pickCell(k, $event, r)" />
          <UiSelect v-else-if="o.type === 'boolean'" :ref="(el) => bindRef(outRefs, `${rule.id}:${k}`, el)" :id="`i-q${r}-o${k}`" :autofocus="outAutofocus(rule.id, k)" compact class="min-w-32 flex-1" :options="BOOL_OPTIONS" :model-value="cellAt(r)[k] ?? ''" @update:model-value="edit(r, (x) => ({ ...x, then: { ...x.then, [o.name]: $event } }))" />
          <input v-else :ref="(el) => bindRef(outRefs, `${rule.id}:${k}`, el)" :id="`i-q${r}-o${k}`" :data-autofocus="outAutofocus(rule.id, k) ? '' : undefined" maxlength="2000" :list="`i-q-dl${k}`" :class="[control, 'min-w-32 flex-1 basis-32 shrink!']" :value="text(rule.then[o.name])" @change="edit(r, (x) => ({ ...x, then: { ...x.then, [o.name]: ($event.target as HTMLInputElement).value } }))" />
        </div>
        <p v-if="outs.length && outs.every((o) => empty(rule.then[o.name]))" :id="`i-q${r}-nores`" class="text-small text-amber">Chưa điền kết quả cho quy tắc này.</p>
      </div>
      <div v-if="hasRest" id="i-q-rest" ref="restCardRef" :data-table-key="table.key" :data-row-id="rest?.id || 'otherwise'"
        class="flex min-w-0 flex-col gap-2 rounded-card border border-dashed p-3" :class="isTargetRest ? 'border-blue bg-blue-tint/40' : 'border-ash bg-paper'">
        <p class="text-small font-semibold">Còn lại <span class="font-normal text-fog">— {{ t('hoSo') }} không khớp quy tắc nào ở trên</span></p>
        <p v-if="!outs.length" class="text-small text-fog">Thêm kết quả ở trên để đặt giá trị cho trường hợp này.</p>
        <div v-for="(o, k) in outs" :key="k" class="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto">
          <span class="w-8 shrink-0 text-small font-semibold">{{ k === 0 ? 'thì' : '' }}</span>
          <label :for="`i-q-rest-o${k}`" class="shrink-0 whitespace-nowrap text-small">{{ outLabel(o) || UNNAMED_OUTPUT }} =</label>
          <ValuePicker v-if="listed(o)" :ref="(el) => bindRef(restOutRefs, k, el)" :id="`i-q-rest-o${k}`" :autofocus="restOutAutofocus(k)" class="min-w-32 flex-1" :output="o" v-bind="pickerOf(o)" :model-value="restCells[k] ?? ''" @pick="pickCell(k, $event, -1)" />
          <UiSelect v-else-if="o.type === 'boolean'" :ref="(el) => bindRef(restOutRefs, k, el)" :id="`i-q-rest-o${k}`" :autofocus="restOutAutofocus(k)" compact class="min-w-32 flex-1" :options="BOOL_OPTIONS" :model-value="restCells[k] ?? ''" @update:model-value="setRest(o, $event)" />
          <input v-else :ref="(el) => bindRef(restOutRefs, k, el)" :id="`i-q-rest-o${k}`" :data-autofocus="restOutAutofocus(k) ? '' : undefined" maxlength="2000" :list="`i-q-dl${k}`" :class="[control, 'min-w-32 flex-1 basis-32 shrink!']" :value="text(rest?.then[o.name])" @change="setRest(o, ($event.target as HTMLInputElement).value)" />
        </div>
        <p v-if="restEmpty" id="i-q-rest-warn" class="text-small text-amber">{{ sentence(t('hoSo')) }} không khớp quy tắc nào sẽ không có kết quả.</p>
      </div>
      <datalist v-for="(o, k) in outs" :id="`i-q-dl${k}`" :key="o.name"><option v-for="v in used[o.name]" :key="v" :value="v" /></datalist>
      <p v-if="bad" id="i-q-error" role="alert" class="text-small text-red-deep">{{ bad }}</p>
      <ValueListDialog :open="editOut !== null" :output="editOut ?? { name: '', type: 'string', values: [] }" :usage="editUse" :roles="roles" @update="setValues(editing, $event)" @close="editing = null" />
      <UiDialog :open="leaving !== null" title="Bỏ danh sách giá trị?" description="Các ô đã điền giữ nguyên chữ, nhưng không còn chọn từ danh sách." confirm-label="Bỏ danh sách" @close="leaving = null" @confirm="leave" />
      <div><UiButton id="i-q-add" :disabled="table.rows.length >= 200 || (hasRest && !pick.length)" @click="addRule">+ Thêm quy tắc</UiButton></div>
    </section>
  </div>
</template>

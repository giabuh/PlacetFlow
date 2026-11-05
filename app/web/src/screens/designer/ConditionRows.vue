<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The conditions at `path` of the spec ("rules.0.when"), joined by "và". Every control is bound with :value and written on
     change, never per keystroke, so a thousands separator never reformats under the caret. No row is changed by being shown:
     a variable, an operator or a value no longer on offer stays listed. -->
<script setup>
import { computed } from 'vue'
import { control } from '../../ui/classes.js'
import UiButton from '../../ui/UiButton.vue'
import { OP_LABEL, addCondition, conditionOnVar, conditionWithRef, conditionWithValue, errorAt, errorsUnder, opsFor, removeCondition, setCondition, varChoices } from './form-state.js'
import { parseValue } from '../shared/values.js'

const props = defineProps({
  spec: { type: Object, required: true },
  path: { type: String, required: true },
  variables: { type: Array, required: true },
  errors: { type: Array, default: () => [] },
  prefix: { type: String, required: true },
})
const emit = defineEmits(['update'])
const GONE = '(không còn dùng được)'

const when = computed(() => props.path.split('.').reduce((n, p) => n?.[p], props.spec) ?? [])
const left = (cond) => props.variables.find((v) => v.id === cond.var)
const kindOf = (cond) => left(cond)?.kind ?? 'text'
const ops = (cond) => {
  const list = opsFor(kindOf(cond))
  return list.includes(cond.op) ? list : [...list, cond.op]
}
const isRef = (cond) => 'ref' in cond
const others = (cond) => props.variables.filter((v) => v.id !== cond.var && v.kind === kindOf(cond))
// A row already naming another item keeps the choice, also when no item of that kind is left to name.
const offersRef = (cond) => isRef(cond) || others(cond).length > 0
const refChoices = (cond) => varChoices(others(cond), [{ var: cond.ref }], 0)
const hasValues = (cond) => !!left(cond)?.values
// A value outside the list stays selected: a removed choice has no name and its id must not show; a source's value labels are
// not a closed list, so its value is still the value.
const outsideValue = (cond) => {
  const value = cond.value ?? ''
  if (value === '' || left(cond).values.some((v) => v.id === String(value))) return null
  return { id: String(value), name: left(cond).lookup ? String(value) : GONE }
}
const rowErrors = (j) => {
  const row = `${props.path}.${j}`
  return [errorAt(props.errors, row), ...errorsUnder(props.errors, row)].filter(Boolean)
}
// The mark goes on the control an error names. The right side is one control, whichever way it is set, and what names none of
// them (the row itself, or a part with no control) goes on the row's first.
const namesPart = (e, j, parts) => parts.some((part) => errorAt([e], `${props.path}.${j}.${part}`))
const OWN_PARTS = ['op', 'value', 'ref']
const inRow = (j) => props.errors.filter((e) => errorAt([e], `${props.path}.${j}`) || errorsUnder([e], `${props.path}.${j}`).length)
function invalid(j, parts) {
  const hit = inRow(j).some((e) => (parts ? namesPart(e, j, parts) : !namesPart(e, j, OWN_PARTS)))
  return hit ? { 'aria-invalid': 'true', 'aria-describedby': `${props.prefix}-${j}-errors` } : {}
}
const RIGHT = ['value', 'ref']
const OP = ['op']

const write = (j, next) => emit('update', setCondition(props.spec, props.path, j, next))
function onVar(j, cond, id) {
  const chosen = props.variables.find((v) => v.id === id)
  if (chosen) write(j, conditionOnVar(cond, chosen))
}
const onOp = (j, cond, op) => write(j, { ...cond, op })
const blankValue = (cond) => (kindOf(cond) === 'boolean' ? true : '')
const onSide = (j, cond, side) => write(j, side === 'ref' ? conditionWithRef(cond, '') : conditionWithValue(cond, blankValue(cond)))
const onRef = (j, cond, id) => write(j, conditionWithRef(cond, id))
const onBoolean = (j, cond, raw) => write(j, conditionWithValue(cond, raw === 'true'))
const onValue = (j, cond, raw) => write(j, conditionWithValue(cond, parseValue(kindOf(cond), raw)))
</script>

<template>
  <div class="flex flex-col gap-3">
    <template v-for="(cond, j) in when" :key="j">
      <p v-if="j > 0" class="text-small text-fog">và</p>
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <div class="min-w-0 flex-1 basis-40">
            <label :for="`${prefix}-${j}-var`" class="sr-only">Mục</label>
            <select :id="`${prefix}-${j}-var`" :value="cond.var" v-bind="invalid(j)" :class="control" @change="onVar(j, cond, $event.target.value)">
              <option value="" disabled>Chọn mục…</option>
              <option v-for="v in varChoices(variables, when, j)" :key="v.id" :value="v.id">{{ v.label }}</option>
            </select>
          </div>
          <div class="min-w-0 flex-1 basis-32">
            <label :for="`${prefix}-${j}-op`" class="sr-only">So sánh</label>
            <select :id="`${prefix}-${j}-op`" :value="cond.op" v-bind="invalid(j, OP)" :class="control" @change="onOp(j, cond, $event.target.value)">
              <option v-for="op in ops(cond)" :key="op" :value="op">{{ OP_LABEL[op] ?? op }}</option>
            </select>
          </div>
          <div v-if="offersRef(cond)" class="min-w-0 flex-1 basis-32">
            <label :for="`${prefix}-${j}-side`" class="sr-only">So với</label>
            <select :id="`${prefix}-${j}-side`" :value="isRef(cond) ? 'ref' : 'value'" :class="control" @change="onSide(j, cond, $event.target.value)">
              <option value="value">Giá trị</option>
              <option value="ref">Mục khác</option>
            </select>
          </div>
          <div class="min-w-0 flex-1 basis-40">
            <template v-if="isRef(cond)">
              <label :for="`${prefix}-${j}-ref`" class="sr-only">Mục khác</label>
              <select :id="`${prefix}-${j}-ref`" :value="cond.ref" v-bind="invalid(j, RIGHT)" :class="control" @change="onRef(j, cond, $event.target.value)">
                <option value="" disabled>Chọn mục…</option>
                <option v-for="v in refChoices(cond)" :key="v.id" :value="v.id">{{ v.label }}</option>
              </select>
            </template>
            <template v-else>
              <label :for="`${prefix}-${j}-value`" class="sr-only">Giá trị</label>
              <select v-if="kindOf(cond) === 'boolean'" :id="`${prefix}-${j}-value`" :value="String(cond.value)" v-bind="invalid(j, RIGHT)" :class="control" @change="onBoolean(j, cond, $event.target.value)">
                <option value="true">Có</option>
                <option value="false">Không</option>
              </select>
              <select v-else-if="hasValues(cond)" :id="`${prefix}-${j}-value`" :value="String(cond.value ?? '')" v-bind="invalid(j, RIGHT)" :class="control" @change="onValue(j, cond, $event.target.value)">
                <option value="" disabled>Chọn giá trị…</option>
                <option v-for="v in left(cond).values" :key="v.id" :value="v.id">{{ v.name }}</option>
                <option v-if="outsideValue(cond)" :value="outsideValue(cond).id">{{ outsideValue(cond).name }}</option>
              </select>
              <input v-else :id="`${prefix}-${j}-value`" type="text" :inputmode="kindOf(cond) === 'number' ? 'numeric' : undefined" :value="cond.value" v-bind="invalid(j, RIGHT)" :class="control" @change="onValue(j, cond, $event.target.value)" />
            </template>
          </div>
          <UiButton size="sm" :disabled="when.length === 1" @click="emit('update', removeCondition(spec, path, j))">Bỏ điều kiện</UiButton>
        </div>
        <div v-if="rowErrors(j).length" :id="`${prefix}-${j}-errors`">
          <p v-for="message in rowErrors(j)" :key="message" role="alert" class="text-small text-red-deep">{{ message }}</p>
        </div>
      </div>
    </template>
    <p v-if="errorAt(errors, path)" role="alert" class="text-small text-red-deep">{{ errorAt(errors, path) }}</p>
    <div><UiButton size="sm" @click="emit('update', addCondition(spec, path))">Thêm điều kiện</UiButton></div>
  </div>
</template>

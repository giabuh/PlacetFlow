<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Chạy thử" (§7.6, §9.3): typed values, or the person's own record, or for a non-personal source a real read by a typed key.
     A personal source has no key field at all. Failures stay in this panel, so the form above stays usable. `ask` does the call:
     web/src/api.js cannot load in a test, and this panel is rendered by one. -->
<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { t, T } from '../../terms.js'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiPanel from '../../ui/UiPanel.vue'
import { control } from '../../ui/classes.js'
import { sameWire, toWire } from './form-state.js'
import { defaultedLabels, emptyTry, groupLabel, missingValues, tryBody, tryInputs } from '../shared/session.js'

const props = defineProps({ spec: { type: Object, required: true }, catalog: { type: Object, required: true }, creating: Boolean, errorCount: { type: Number, default: 0 }, ask: Function })
// `result`: the answer shown here, for the diagram to walk ({ reasons, steps: [{ id, name, group }], defaulted }), or null
// when there is none (cleared, failed, or the spec changed under it).
const emit = defineEmits(['result'])

const state = ref(emptyTry())
const typedKeys = ref({})
const answer = shallowRef(null)
const failure = ref('')
const trying = ref(false)
const inputs = computed(() => tryInputs(props.spec, props.catalog, { initiator: T('nguoiGui'), found: 'có dữ liệu' }))
const hasOwnRecord = computed(() => inputs.value.lookups.some((l) => l.ownRecord))
const blocked = computed(() => props.errorCount > 0 || trying.value)
const defaulted = computed(() => (answer.value ? defaultedLabels(answer.value, inputs.value) : []))
const foundOf = (l) => state.value.found[l.name] ?? true
// A read of the person's own record replaces what is typed for that source, so those boxes would be read as if they counted.
const typedCounts = (l) => !(l.ownRecord && state.value.useOwnRecord)
const groupOf = (s) => groupLabel(s, props.catalog, 'không có trong danh mục')
const YES_NO = [{ id: 'true', name: 'Có' }, { id: 'false', name: 'Không' }]
const choicesOf = (input) => input.values ?? (input.kind === 'boolean' ? YES_NO : null)

// The answer spoke about the spec as it was. Asking the server to tidy the same text changes nothing, so that does not count.
watch(() => props.spec, (next, previous) => {
  if (!sameWire(next, previous)) answer.value = null
})
watch(answer, (a) => emit('result', a && { reasons: a.reasons, steps: a.steps.map((s) => ({ id: s.id, name: s.name, group: groupOf(s) })), defaulted: defaulted.value }))

async function call() {
  failure.value = ''
  answer.value = null
  const missing = missingValues(inputs.value, state.value)
  if (missing.length) {
    failure.value = `Hãy điền: ${missing.join(', ')}`
    return
  }
  trying.value = true
  try {
    const wireOf = () => toWire(props.spec, { creating: props.creating })
    const asked = wireOf()
    const reply = await props.ask(tryBody(asked, inputs.value, state.value))
    // Edited while the question was out: this answer is about text no longer on screen.
    if (sameWire(wireOf(), asked)) answer.value = reply
    else failure.value = 'Bản thiết kế vừa đổi. Hãy chạy thử lại.'
  } catch (e) {
    failure.value = e?.message || 'Lỗi không rõ'
  } finally {
    trying.value = false
  }
}
const typeKey = (name, text) => { typedKeys.value[name] = text }
// A key is read only from this button, once: a plain "Chạy thử" afterwards never reads it by surprise.
async function readReal(name) {
  const key = String(typedKeys.value[name] ?? '').trim()
  if (!key) {
    failure.value = 'Hãy điền: Mã để tra'
    return
  }
  state.value.readKeys[name] = key
  await call()
  delete state.value.readKeys[name]
}
</script>

<template>
  <UiPanel title="Chạy thử" :description="`Không gửi ${t('deNghi')} thật, AI không chạy.`">
    <div class="flex flex-col gap-4">
      <UiField v-for="f in inputs.fields" :id="`d-try-${f.id}`" :key="f.id" :label="f.label" required>
        <select v-if="choicesOf(f)" :id="`d-try-${f.id}`" v-model="state.values[f.id]" :class="control">
          <option :value="undefined">Chọn…</option>
          <option v-for="v in choicesOf(f)" :key="v.id" :value="v.id">{{ v.name }}</option>
        </select>
        <input v-else :id="`d-try-${f.id}`" v-model="state.values[f.id]" type="text" :class="control" />
      </UiField>

      <section v-for="l in inputs.lookups" :key="l.name" class="flex flex-col gap-3 rounded-card border border-ash p-4" :aria-label="l.label">
        <h4 class="text-body font-semibold">{{ l.label }}</h4>
        <template v-if="typedCounts(l)">
          <fieldset class="flex flex-col gap-2">
            <legend class="sr-only">{{ l.label }}</legend>
            <label class="flex items-center gap-2 text-body">
              <input type="radio" :name="`d-try-found-${l.name}`" :checked="foundOf(l)" @change="state.found[l.name] = true" />
              Tìm thấy
            </label>
            <label class="flex items-center gap-2 text-body">
              <input type="radio" :name="`d-try-found-${l.name}`" :checked="!foundOf(l)" @change="state.found[l.name] = false" />
              Không tìm thấy
            </label>
          </fieldset>
          <template v-if="foundOf(l)">
            <UiField v-for="(c, i) in l.columns" :id="`d-try-${c.id}`" :key="c.id" :label="c.label" :hint="i === 0 ? 'Để trống thì dùng giá trị mặc định.' : undefined">
              <select v-if="choicesOf(c)" :id="`d-try-${c.id}`" v-model="state.columns[c.id]" :class="control">
                <option :value="undefined">Chọn…</option>
                <option v-for="v in choicesOf(c)" :key="v.id" :value="v.id">{{ v.name }}</option>
              </select>
              <input v-else :id="`d-try-${c.id}`" v-model="state.columns[c.id]" type="text" :class="control" />
            </UiField>
          </template>
        </template>
        <template v-if="l.keyable">
          <UiField :id="`d-try-key-${l.name}`" label="Mã để tra">
            <input :id="`d-try-key-${l.name}`" type="text" :class="control" :value="typedKeys[l.name] ?? ''" @input="typeKey(l.name, $event.target.value)" />
          </UiField>
          <div><UiButton size="sm" :disabled="blocked" @click="readReal(l.name)">Đọc dữ liệu thật</UiButton></div>
        </template>
      </section>

      <div v-if="hasOwnRecord" class="flex flex-col gap-1.5">
        <label class="flex items-center gap-2 text-body">
          <input v-model="state.useOwnRecord" type="checkbox" />
          {{ `Dùng ${t('hoSo')} của tôi` }}
        </label>
        <small class="text-micro text-fog">Chỉ đọc đúng dữ liệu của chính bạn.</small>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <UiButton :disabled="blocked" @click="call">Chạy thử</UiButton>
        <p v-if="errorCount > 0" class="text-small text-fog">Sửa hết lỗi rồi mới chạy thử được.</p>
      </div>
      <UiAlert v-if="failure" tone="error">{{ failure }}</UiAlert>

      <div aria-live="polite" class="flex flex-col gap-2 text-body">
        <template v-if="answer">
          <template v-if="answer.reasons.length">
            <p>{{ `${T('nguoiDuyet')} sẽ thấy các lý do:` }}</p>
            <ul class="list-disc pl-5">
              <li v-for="r in answer.reasons" :key="r">{{ r }}</li>
            </ul>
          </template>
          <p v-else>Không có lý do nào được báo.</p>
          <p>Các bước sẽ đi qua:</p>
          <ol class="list-decimal pl-5">
            <li v-for="s in answer.steps" :key="s.id">{{ s.name }}<template v-if="groupOf(s)">: {{ groupOf(s) }}</template></li>
          </ol>
          <p v-if="defaulted.length">Dùng giá trị mặc định cho: {{ defaulted.join(', ') }}</p>
          <p class="text-small text-fog">Khi có dữ liệu mới lúc kiểm tra lại, đường đi có thể khác.</p>
        </template>
      </div>
    </div>
  </UiPanel>
</template>

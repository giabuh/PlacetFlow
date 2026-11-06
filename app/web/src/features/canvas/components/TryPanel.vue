<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Chạy thử" on the canvas (spec §8.3): a form over try-state.js. `ask` does the call (api.js cannot load in a test).
     A read key rides on one request only. An answer about a graph that changed meanwhile is dropped. -->
<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { t, T } from '../../../core/terms.js'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import UiPanel from '../../../ui/UiPanel.vue'
import { control } from '../../../ui/classes.js'
import { sameGraph } from '../model/graph-equal.js'
import { KIND_TITLE } from '../model/blocks.js'
import { defaultedLabels, emptyTry, lookedOf, missingValues, pathView, tryBody, tryInputs } from '../model/try-state.js'

const props = defineProps({
  graph: { type: Object, required: true },
  baseVersion: { type: Number, default: null },
  catalog: { type: Object, required: true },
  errorCount: { type: Number, default: 0 },
  ask: { type: Function, required: true },
})
// `result`: the answer shown here (null when cleared, failed or stale). `step`: the index of the step to light, or null.
const emit = defineEmits(['result', 'step'])

const state = ref(emptyTry())
const typedKeys = ref({})
const answer = shallowRef(null)
const asked = shallowRef(null)
const failure = ref('')
const findings = ref([])
const trying = ref(false)
const stepping = ref(false)
const at = ref(1)
const inputs = computed(() => tryInputs(props.graph, props.catalog))
const hasOwnRecord = computed(() => inputs.value.lookups.some((l) => l.ownRecord))
const blocked = computed(() => props.errorCount > 0 || trying.value)
const defaulted = computed(() => (answer.value ? defaultedLabels(answer.value, inputs.value) : []))
const steps = computed(() => (answer.value ? pathView(asked.value, answer.value).steps : []))
const outcomeLine = computed(() => {
  const a = answer.value
  if (!a) return ''
  if (a.outcome === 'stopped') return `Dừng ở bước "${nameOf(a.stoppedAt?.node)}": ${a.stoppedAt?.message ?? ''}`
  if (a.outcome === 'approved') return 'Kết quả: được duyệt'
  return a.outcome === 'rejected' ? 'Kết quả: bị từ chối' : ''
})
// A nameless block shows its kind's title; the stored graph is untouched.
const nameOf = (id) => {
  const n = asked.value?.nodes.find((x) => x.id === id)
  return n ? (n.name?.trim() ? n.name : KIND_TITLE[n.kind] ?? '') : ''
}
const foundOf = (l) => lookedOf(state.value, l.name).found
const typedCounts = (l) => !(l.ownRecord && state.value.useOwnRecord)
const YES_NO = [{ id: 'true', name: 'Có' }, { id: 'false', name: 'Không' }]
const choicesOf = (f) => f.values ?? (f.kind === 'boolean' ? YES_NO : null)
const DECISION = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }

const setValue = (id, v) => { state.value.values[id] = v }
const setLooked = (name, patch) => { state.value.looked[name] = { ...lookedOf(state.value, name), ...patch } }
const setColumn = (name, col, v) => setLooked(name, { columns: { ...lookedOf(state.value, name).columns, [col]: v } })
const setStaff = (id, f, v) => { state.value.staffValues[id] = { ...state.value.staffValues[id], [f]: v } }
const toggle = (list, id, on) => (on ? [...list, id] : list.filter((x) => x !== id))

watch(answer, (a) => {
  stepping.value = false
  at.value = 1
  emit('result', a)
})
watch(stepping, (on) => emit('step', on && steps.value.length ? at.value - 1 : null))
watch(at, (k) => { if (stepping.value) emit('step', k - 1) })
// A change to the design clears what was answered about the old one; a moved block does not count (sameGraph).
watch(() => props.graph, (next) => {
  if (asked.value && !sameGraph(next, asked.value)) answer.value = null
}, { deep: true })

async function call() {
  failure.value = ''
  findings.value = []
  answer.value = null
  const missing = missingValues(inputs.value, state.value)
  if (missing.length) {
    failure.value = `Hãy điền: ${missing.join(', ')}`
    return
  }
  trying.value = true
  try {
    const snapshot = JSON.parse(JSON.stringify(props.graph))
    const reply = await props.ask(tryBody(snapshot, props.baseVersion, inputs.value, state.value))
    // Edited while the question was out: this answer is about a design no longer on screen.
    if (sameGraph(snapshot, props.graph)) {
      asked.value = snapshot
      answer.value = reply
    } else failure.value = 'Bản thiết kế vừa đổi. Hãy chạy thử lại.'
  } catch (e) {
    failure.value = e?.message || 'Lỗi không rõ'
    findings.value = (e?.body?.findings ?? []).map((f) => f.message).filter(Boolean)
  } finally {
    trying.value = false
  }
}
// A key is read only from its own button, once: a plain "Chạy thử" afterwards never reads it by surprise.
async function readReal(name) {
  const key = String(typedKeys.value[name] ?? '').trim()
  if (!key) {
    findings.value = []
    failure.value = 'Hãy điền: Mã để tra'
    return
  }
  state.value.readKeys[name] = key
  try { await call() } finally { delete state.value.readKeys[name] }
}
</script>

<template>
  <UiPanel title="Chạy thử" :description="`Không gửi ${t('deNghi')} thật, AI không chạy.`">
    <div class="flex flex-col gap-4">
      <UiField v-for="f in inputs.fields" :id="`try-${f.id}`" :key="f.id" :label="f.label" :required="f.required">
        <select v-if="choicesOf(f)" :id="`try-${f.id}`" :class="control" @change="setValue(f.id, $event.target.value)">
          <option value="" :selected="!state.values[f.id]">Chọn…</option>
          <option v-for="v in choicesOf(f)" :key="v.id ?? v" :value="v.id ?? v" :selected="state.values[f.id] === (v.id ?? v)">{{ v.name ?? v }}</option>
        </select>
        <input v-else :id="`try-${f.id}`" type="text" :class="control" :value="state.values[f.id] ?? ''" @input="setValue(f.id, $event.target.value)" />
      </UiField>

      <section v-for="l in inputs.lookups" :key="l.name" class="flex flex-col gap-3 rounded-card border border-ash p-4" :aria-label="l.label">
        <h4 class="text-body font-semibold">{{ l.label }}</h4>
        <template v-if="typedCounts(l)">
          <fieldset class="flex flex-col gap-2">
            <legend class="sr-only">{{ l.label }}</legend>
            <label class="flex items-center gap-2 text-body">
              <input :id="`try-found-${l.name}`" type="radio" :name="`try-found-${l.name}`" :checked="foundOf(l)" @change="setLooked(l.name, { found: true })" />
              Tìm thấy
            </label>
            <label class="flex items-center gap-2 text-body">
              <input :id="`try-missing-${l.name}`" type="radio" :name="`try-found-${l.name}`" :checked="!foundOf(l)" @change="setLooked(l.name, { found: false })" />
              Không tìm thấy
            </label>
          </fieldset>
          <template v-if="foundOf(l)">
            <UiField v-for="(c, i) in l.columns" :id="`try-${l.name}-${c.id}`" :key="c.id" :label="c.label" :hint="i === 0 ? 'Để trống thì dùng giá trị mặc định.' : undefined">
              <input :id="`try-${l.name}-${c.id}`" type="text" :class="control" :value="lookedOf(state, l.name).columns[c.id] ?? ''" @input="setColumn(l.name, c.id, $event.target.value)" />
            </UiField>
          </template>
        </template>
        <template v-if="l.keyable">
          <UiField :id="`try-key-${l.name}`" label="Mã để tra">
            <input :id="`try-key-${l.name}`" type="text" :class="control" :value="typedKeys[l.name] ?? ''" @input="typedKeys[l.name] = $event.target.value" />
          </UiField>
          <div><UiButton :id="`try-read-${l.name}`" size="sm" :disabled="blocked" @click="readReal(l.name)">Đọc dữ liệu thật</UiButton></div>
        </template>
      </section>

      <div v-if="hasOwnRecord" class="flex flex-col gap-1.5">
        <label class="flex items-center gap-2 text-body">
          <input id="try-own" type="checkbox" :checked="state.useOwnRecord" @change="state.useOwnRecord = $event.target.checked" />
          {{ `Tra ${t('hoSo')} thật của chính tôi` }}
        </label>
        <small class="text-micro text-fog">Chỉ đọc đúng dữ liệu của chính bạn.</small>
      </div>

      <UiField v-for="a in inputs.approvals" :id="`try-choice-${a.id}`" :key="a.id" :label="a.name">
        <select :id="`try-choice-${a.id}`" :class="control" @change="state.choices[a.id] = $event.target.value">
          <option v-for="d in a.decisions" :key="d" :value="d" :selected="(state.choices[a.id] ?? 'duyet') === d">{{ DECISION[d] ?? d }}</option>
        </select>
      </UiField>

      <section v-for="s in inputs.staff" :key="s.id" class="flex flex-col gap-3" :aria-label="s.name">
        <h4 class="text-body font-semibold">{{ s.name }}</h4>
        <UiField v-for="f in s.fields" :id="`try-staff-${s.id}-${f.id}`" :key="f.id" :label="f.label" required>
          <select v-if="choicesOf(f)" :id="`try-staff-${s.id}-${f.id}`" :class="control" @change="setStaff(s.id, f.id, $event.target.value)">
            <option value="" :selected="!state.staffValues[s.id]?.[f.id]">Chọn…</option>
            <option v-for="v in choicesOf(f)" :key="v.id ?? v" :value="v.id ?? v" :selected="state.staffValues[s.id]?.[f.id] === (v.id ?? v)">{{ v.name ?? v }}</option>
          </select>
          <input v-else :id="`try-staff-${s.id}-${f.id}`" type="text" :class="control" :value="state.staffValues[s.id]?.[f.id] ?? ''" @input="setStaff(s.id, f.id, $event.target.value)" />
        </UiField>
      </section>

      <label v-for="n in inputs.timed" :key="n.id" class="flex items-center gap-2 text-body">
        <input :id="`try-timeout-${n.id}`" type="checkbox" :checked="state.timeouts.includes(n.id)" @change="state.timeouts = toggle(state.timeouts, n.id, $event.target.checked)" />
        {{ `Giả lập hết giờ: ${n.name}` }}
      </label>
      <label v-if="inputs.hasIssue" class="flex items-center gap-2 text-body">
        <input id="try-issue" type="checkbox" :checked="state.issueFails" @change="state.issueFails = $event.target.checked" />
        Giả lập cấp lỗi
      </label>

      <div class="flex flex-wrap items-center gap-3">
        <UiButton id="try-run" :disabled="blocked" @click="call">Chạy thử</UiButton>
        <p v-if="errorCount > 0" class="text-small text-fog">Sửa hết lỗi rồi mới chạy thử được.</p>
      </div>
      <UiAlert v-if="failure" tone="error">
        {{ failure }}
        <ul v-if="findings.length" class="list-disc pl-5"><li v-for="(m, i) in findings" :key="i">{{ m }}</li></ul>
      </UiAlert>

      <div aria-live="polite" class="flex flex-col gap-2 text-body">
        <template v-if="answer">
          <p class="font-semibold">{{ outcomeLine }}</p>
          <template v-if="answer.reasons?.length">
            <p>{{ `${T('nguoiDuyet')} sẽ thấy các lý do:` }}</p>
            <ul class="list-disc pl-5"><li v-for="(r, i) in answer.reasons" :key="i">{{ r }}</li></ul>
          </template>
          <p v-else>Không có lý do nào được báo.</p>
          <p v-if="defaulted.length">Dùng giá trị mặc định cho: {{ defaulted.join(', ') }}</p>
          <p>Các bước sẽ đi qua:</p>
          <ol class="list-decimal pl-5">
            <li v-for="(s, i) in steps" :key="i">{{ s.name?.trim() ? s.name : nameOf(s.node) }}<template v-if="s.portLabel"> → {{ s.portLabel }}</template><template v-if="s.why"> ({{ s.why }})</template></li>
          </ol>
          <label v-if="steps.length" class="flex items-center gap-2 text-body">
            <input id="try-stepping" type="checkbox" :checked="stepping" @change="stepping = $event.target.checked" />
            Từng bước
          </label>
          <div v-if="stepping" class="flex items-center gap-3">
            <UiButton id="try-prev" size="sm" :disabled="at <= 1" @click="at--">‹ Trước</UiButton>
            <span>{{ at }} / {{ steps.length }}</span>
            <UiButton id="try-next" size="sm" :disabled="at >= steps.length" @click="at++">Sau ›</UiButton>
          </div>
          <p class="text-small text-fog">Khi có dữ liệu mới lúc kiểm tra lại, đường đi có thể khác.</p>
        </template>
      </div>
    </div>
  </UiPanel>
</template>

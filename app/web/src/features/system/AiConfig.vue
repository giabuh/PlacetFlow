<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Mô hình AI" for quan-tri-he-thong: local (Ollama, default) / fallback / external (Claude). The Anthropic key is write-only:
     the server returns only its last 4 characters, and the field is cleared after a save (not after a test). Saving applies at once. -->
<script setup>
import { ref, computed, inject, watch, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { RUN, RELOAD } from '../../core/run.js'
import { toast } from '../../ui/toast.js'
import { dateTime } from '../../core/format.js'
import { input } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'

// `config` seeds the form (tests and the gallery); otherwise it is loaded from the BFF when the block opens.
const props = defineProps({ busy: String, config: { type: Object, default: null } })
const emit = defineEmits(['saved'])

const run = inject(RUN, (_label, fn) => fn())
const MODES = [
  { value: 'local', label: 'Chỉ AI trên máy chủ (Ollama)', hint: 'Mặc định. Không có dữ liệu nào rời máy chủ.' },
  { value: 'fallback', label: 'Dùng Claude khi Ollama lỗi', hint: 'Ollama làm chính; chỉ lượt gọi Ollama hỏng mới thử lại bằng Claude, kết quả có nhãn "Dùng AI ngoài".' },
  { value: 'external', label: 'Luôn dùng Claude', hint: 'Mọi lượt gọi AI đi thẳng tới Anthropic.' },
]

const conf = ref(props.config)
const loadError = ref('')
const error = ref('')
const probe = ref(null) // { ok, note } of the last "Gọi thử"
const working = ref(false)
const cheDo = ref('local')
const claudeModel = ref('claude-haiku-5-5')
const claudeEffort = ref('low')
const apiKey = ref('')

function fill(c) {
  conf.value = c
  cheDo.value = c.cheDo ?? 'local'
  claudeModel.value = c.claudeModel || 'claude-haiku-5-5'
  claudeEffort.value = c.claudeEffort || 'low'
  apiKey.value = ''
}
if (props.config) fill(props.config)

const load = () => run('Đang tải…', async () => {
  loadError.value = ''
  try { fill(await api('/admin/ai')) } catch (e) { loadError.value = e.message }
})

const external = computed(() => cheDo.value !== 'local')
const newKey = computed(() => apiKey.value.trim())
const keyOk = computed(() => !newKey.value || (/^[\x21-\x7e]{20,300}$/.test(newKey.value)))
const hasKey = computed(() => !!newKey.value || !!conf.value?.coKhoa)
const models = computed(() => (conf.value?.models ?? []).map((m) => ({ value: m, label: m })))
const efforts = computed(() => (conf.value?.efforts ?? []).map((m) => ({ value: m, label: m })))
const keyPlaceholder = computed(() => {
  const c = conf.value
  if (!c?.coKhoa) return 'Dán khóa API của Anthropic (sk-ant-…)'
  return c.nguonKhoa === 'env' ? `Đang dùng khóa trong .env …${c.khoaDuoi ?? ''}` : `Đã lưu khóa …${c.khoaDuoi ?? ''}`
})
const canRemove = computed(() => !!conf.value?.coKhoa && conf.value.nguonKhoa === 'giao-dien')
const missingKey = computed(() => external.value && !hasKey.value)
const locked = computed(() => !!props.busy || working.value || !conf.value)

async function act(fn) {
  error.value = ''
  working.value = true
  await run('Đang xử lý…', async () => {
    try { await fn() } catch (e) { error.value = e.message }
  })
  working.value = false
}

const save = (extra = {}) => act(async () => {
  const body = { cheDo: cheDo.value, claudeModel: claudeModel.value, claudeEffort: claudeEffort.value, ...extra }
  if (newKey.value && !extra.xoaKhoa) body.khoaApi = newKey.value
  fill(await api('/admin/ai', { method: 'PUT', body }))
  probe.value = null
  emit('saved')
  toast({ title: extra.xoaKhoa ? 'Đã xóa khóa' : 'Đã lưu cấu hình AI', message: 'Áp dụng ngay, không cần khởi động lại.' })
})
const removeKey = () => save({ xoaKhoa: true })
const test = () => act(async () => {
  const body = { claudeModel: claudeModel.value, ...(newKey.value && { khoaApi: newKey.value }) }
  probe.value = await api('/admin/ai/thu', { method: 'POST', body })
})

onMounted(() => { if (!props.config) load() })
watch(inject(RELOAD, ref(0)), () => { if (!props.config) load() })
</script>

<template>
  <UiPanel title="Mô hình AI" description="Chọn AI chạy trên máy chủ hay Claude. Lưu xong áp dụng ngay.">
    <template #actions>
      <UiBadge v-if="conf" :tone="conf.daLuu ? 'good' : 'neutral'">{{ conf.daLuu ? 'Đã lưu trên giao diện' : 'Đang theo .env' }}</UiBadge>
    </template>

    <UiAlert v-if="loadError" tone="error">{{ loadError }} <UiButton variant="link" @click="load">Thử lại</UiButton></UiAlert>
    <p v-else-if="!conf" class="text-small text-fog">Đang tải…</p>

    <form v-else class="flex flex-col gap-4" @submit.prevent="save()">
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-small font-semibold text-charcoal">Chế độ</legend>
        <label v-for="m in MODES" :key="m.value" :for="`ai-mode-${m.value}`"
          class="flex cursor-pointer items-start gap-2.5 rounded-card border border-ash px-3.5 py-2.5" :class="cheDo === m.value && 'border-blue bg-paper'">
          <input :id="`ai-mode-${m.value}`" v-model="cheDo" type="radio" name="ai-mode" :value="m.value" :disabled="locked" class="mt-1" />
          <span class="min-w-0"><span class="block text-body font-medium">{{ m.label }}</span><span class="block text-small text-fog">{{ m.hint }}</span></span>
        </label>
      </fieldset>

      <UiAlert v-if="conf.khoaHong" tone="error">Khóa đã lưu không đọc được (khóa mã hóa của máy chủ đã đổi), nhập lại khóa.</UiAlert>
      <UiAlert v-if="external" tone="wait">
        Nội dung của các lượt gọi AI (câu hỏi, dữ liệu, ngữ cảnh) sẽ được gửi tới Anthropic, ngoài máy chủ của bạn.
      </UiAlert>
      <UiAlert v-if="missingKey" tone="error">Cần khóa API của Anthropic để dùng AI ngoài.</UiAlert>

      <div class="grid gap-4 md:grid-cols-2">
        <UiField id="ai-model" label="Model Claude">
          <UiSelect id="ai-model" v-model="claudeModel" :options="models" :disabled="locked" />
        </UiField>
        <UiField id="ai-effort" label="Mức effort">
          <UiSelect id="ai-effort" v-model="claudeEffort" :options="efforts" :disabled="locked" />
        </UiField>
        <UiField id="ai-key" label="Khóa API Anthropic" wide :error="keyOk ? '' : 'Khóa dài 20–300 ký tự, chỉ gồm chữ, số và ký hiệu thường, không có khoảng trắng.'"
          hint="Chỉ ghi, không bao giờ hiện lại. Được mã hóa trước khi lưu; để trống thì giữ khóa hiện có." v-slot="{ attrs }">
          <input id="ai-key" v-model="apiKey" v-bind="attrs" :class="input" type="password" autocomplete="new-password" spellcheck="false"
            maxlength="300" :placeholder="keyPlaceholder" :disabled="locked" />
        </UiField>
        <UiField id="ai-ollama" label="Model Ollama (chỉ đọc)">
          <input id="ai-ollama" :class="input" :value="conf.ollamaModel" readonly />
        </UiField>
      </div>

      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <UiAlert v-if="probe" :tone="probe.ok ? 'info' : 'error'">{{ probe.note }}</UiAlert>

      <div class="flex flex-wrap items-center gap-2">
        <UiButton type="submit" variant="primary" :disabled="locked || !keyOk || missingKey">Lưu</UiButton>
        <UiButton variant="secondary" :disabled="locked || !keyOk || !hasKey" @click="test">Gọi thử</UiButton>
        <UiButton v-if="canRemove" variant="link-danger" :disabled="locked || external" @click="removeKey">Xóa khóa đã lưu</UiButton>
      </div>
      <p v-if="canRemove && external" class="text-micro text-fog">Muốn xóa khóa: chọn "Chỉ AI trên máy chủ (Ollama)" rồi bấm Xóa khóa đã lưu.</p>
      <p v-if="conf.capNhatLuc" class="text-micro text-fog">Cập nhật lần cuối {{ dateTime(conf.capNhatLuc) }}{{ conf.capNhatBoi ? ` bởi ${conf.capNhatBoi}` : '' }}.</p>
    </form>
  </UiPanel>
</template>

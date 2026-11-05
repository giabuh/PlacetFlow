<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Read-only preview of an uploaded package (the answer of POST /admin/processes/preview) in the six designer steps, shown
     before deploying. A refused package lists its problems instead and offers no deploy. -->
<script setup>
import { ref, computed } from 'vue'
import { t, T } from '../terms.js'
import { toneOf } from '../ui/status.js'
import UiFormSteps from '../ui/UiFormSteps.vue'
import UiPanel from '../ui/UiPanel.vue'
import UiAlert from '../ui/UiAlert.vue'
import UiBadge from '../ui/UiBadge.vue'
import UiButton from '../ui/UiButton.vue'
import FlowDiagram from '../ui/FlowDiagram.vue'

const props = defineProps({ result: { type: Object, required: true }, busy: Boolean })
const emit = defineEmits(['deploy', 'cancel'])

const STEPS = [['info', 'Thông tin chung'], ['fields', 'Mục cần điền'], ['lookups', 'Nguồn dữ liệu'], ['rules', 'Luật'], ['approvals', 'Cấp duyệt'], ['ai', `AI và ${t('vanBan')}`]]
const steps = STEPS.map(([id, name]) => ({ id, name }))
const current = ref('info')
const at = computed(() => STEPS.findIndex(([id]) => id === current.value))
const move = (d) => { current.value = STEPS[at.value + d][0] }
const KIND = { string: 'Chữ', long: 'Số', enum: 'Lựa chọn' }
const kindOf = (f) => (f.id === 'attachment' ? 'Tệp' : KIND[f.kind])

const s = computed(() => props.result.steps)
const labels = (list) => list.map((x) => x.label).join(', ')
const who = (a) => (a.kind === 'supplement' ? T('nguoiGui') : a.who?.groups ? a.who.groups.join(', ') : a.who ? `Cột ${a.who.column} của ${a.who.source}` : 'Không chọn trước')
</script>

<template>
  <div v-if="!result.ok" class="flex flex-col gap-4">
    <UiAlert tone="error">
      <p class="font-medium">Tệp chưa hợp lệ, chưa thể triển khai:</p>
      <ul class="mt-1 list-disc pl-5"><li v-for="p in result.problems" :key="p" class="wrap-anywhere">{{ p }}</li></ul>
    </UiAlert>
    <div v-if="result.graph" class="min-w-0"><FlowDiagram :graph="result.graph" direction="down" toggle /></div>
    <div><UiButton id="preview-cancel" @click="emit('cancel')">Chọn tệp khác</UiButton></div>
  </div>

  <div v-else class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-2">
      <UiBadge :tone="toneOf('deploy', result)">{{ result.replaces ? `Sẽ thay phiên bản ${result.replaces.version} · ${result.replaces.running} ${t('hoSo')} đang chạy giữ bản cũ` : `${T('quyTrinh')} mới` }}</UiBadge>
      <span class="min-w-0 text-small text-steel wrap-anywhere">{{ result.opensInDesigner ? 'Sau khi triển khai, mở được trong trình thiết kế để sửa.' : `Sau khi triển khai, ${t('quyTrinh')} này mở ở chế độ chỉ xem.` }}</span>
    </div>
    <p class="min-w-0 text-small text-steel wrap-anywhere">{{ result.opensInCanvas ? 'Mở được trên khung vẽ để sửa.' : `Khung vẽ chỉ mở ${t('quyTrinh')} này ở chế độ xem.` }}</p>
    <UiAlert v-if="result.warnings?.length">
      <p class="font-medium">Cần xem lại</p>
      <ul class="mt-1 list-disc pl-5"><li v-for="w in result.warnings" :key="w" class="wrap-anywhere">{{ w }}</li></ul>
    </UiAlert>
    <UiAlert v-if="result.specStripped" tone="error">Bản thiết kế trong tệp sẽ không được giữ: {{ result.specStripped }}.</UiAlert>
    <UiFormSteps :steps="steps" :current="current" @select="current = $event" />

    <div class="grid gap-4 md:grid-cols-3">
      <UiPanel :title="steps[at].name" class="md:col-span-2">
        <dl v-if="current === 'info'" class="flex flex-col gap-2">
          <div><dt class="text-small text-steel">Tên</dt><dd class="font-medium wrap-anywhere">{{ s.info.name }}</dd></div>
          <div><dt class="text-small text-steel">Khóa</dt><dd class="font-mono wrap-anywhere">{{ s.info.key }}</dd></div>
          <div v-if="s.info.description"><dt class="text-small text-steel">Mô tả</dt><dd class="wrap-anywhere">{{ s.info.description }}</dd></div>
          <div v-if="s.info.department"><dt class="text-small text-steel">{{ T('phongBan') }}</dt><dd class="wrap-anywhere">{{ s.info.department }}</dd></div>
          <div><dt class="text-small text-steel">Ai được gửi</dt><dd class="wrap-anywhere">{{ s.info.starters.length ? labels(s.info.starters) : 'Mọi người' }}</dd></div>
          <div><dt class="text-small text-steel">Ai được quản lý</dt><dd class="wrap-anywhere">{{ s.info.managers.length ? labels(s.info.managers) : 'Mọi quản trị' }}</dd></div>
        </dl>

        <ul v-else-if="current === 'fields'" class="flex flex-col gap-2">
          <li v-for="f in s.fields" :key="f.id" class="wrap-anywhere">
            <span class="font-medium">{{ f.label }}</span>
            <span class="text-small text-steel"> · {{ kindOf(f) }}{{ f.required ? ' · bắt buộc' : '' }}</span>
            <span v-if="f.options.length" class="block text-small text-steel">{{ labels(f.options) }}</span>
          </li>
        </ul>

        <ul v-else-if="current === 'lookups'" class="flex flex-col gap-2">
          <li v-if="!s.lookups.length">Không tra dữ liệu nào</li>
          <li v-for="l in s.lookups" :key="l.name" class="wrap-anywhere">
            <span class="font-medium">{{ l.source.label }}</span>
            <span class="block text-small text-steel">{{ l.source.department ? `${l.source.department} · ` : '' }}tra theo {{ l.column }} = {{ l.from }}</span>
          </li>
        </ul>

        <div v-else-if="current === 'rules'" class="flex flex-col gap-4">
          <p v-if="!s.rules.length">Không có bảng luật</p>
          <section v-for="r in s.rules" :key="r.key" class="flex min-w-0 flex-col gap-2">
            <h3 class="font-medium wrap-anywhere">{{ r.name }}</h3>
            <p v-if="r.picks" class="text-small text-steel">Quyết định: {{ r.picks }}</p>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-small">
                <thead><tr>
                  <th v-for="c in r.inputs" :key="c" class="border-b border-ash px-2 py-1 font-medium">{{ c }}</th>
                  <th v-for="c in r.outputs" :key="c" class="border-b border-ash bg-paper px-2 py-1 font-medium">{{ c }}</th>
                </tr></thead>
                <tbody><tr v-for="(row, i) in r.rows" :key="i">
                  <td v-for="(c, j) in row.when" :key="j" class="border-b border-ash px-2 py-1">{{ c }}</td>
                  <td v-for="(c, j) in row.then" :key="j" class="border-b border-ash bg-paper px-2 py-1">{{ c }}</td>
                </tr></tbody>
              </table>
            </div>
          </section>
        </div>

        <div v-else-if="current === 'approvals'" class="flex flex-col gap-4">
          <ol class="flex flex-col gap-3">
            <li v-for="a in s.approvals" :key="a.id" class="wrap-anywhere">
              <span class="font-medium">{{ a.name }}</span>
              <span class="text-small text-steel"> · {{ a.kind === 'review' ? 'Duyệt' : 'Bổ sung' }}</span>
              <span class="block text-small">Người phụ trách: {{ who(a) }}</span>
              <span v-if="a.decisions.length" class="block text-small">Quyết định: {{ a.decisions.join(', ') }}</span>
              <span v-for="w in a.when" :key="w" class="block text-small text-steel">Chỉ khi: {{ w }}</span>
            </li>
          </ol>
          <div v-if="s.timers.length"><p class="text-small text-steel">Hẹn giờ</p><ul><li v-for="x in s.timers" :key="x" class="wrap-anywhere">{{ x }}</li></ul></div>
        </div>

        <div v-else class="flex flex-col gap-3">
          <template v-if="s.ai">
            <p class="font-medium">AI kiểm tra {{ t('hoSo') }} trước khi {{ t('nguoiDuyet') }} xem</p>
            <div><p class="text-small text-steel">Tiêu chí</p><ol class="list-decimal pl-5"><li v-for="c in s.ai.criteria" :key="c" class="wrap-anywhere">{{ c }}</li></ol></div>
            <div v-if="s.ai.normal.length"><p class="text-small text-steel">Bình thường là</p><ul class="list-disc pl-5"><li v-for="c in s.ai.normal" :key="c" class="wrap-anywhere">{{ c }}</li></ul></div>
            <p v-if="s.ai.fields.length" class="wrap-anywhere"><span class="text-small text-steel">Mục đọc: </span>{{ s.ai.fields.join(', ') }}</p>
            <p v-if="s.ai.context.length" class="wrap-anywhere"><span class="text-small text-steel">Dữ liệu tra: </span>{{ s.ai.context.join(', ') }}</p>
            <p v-if="s.ai.attachment" class="wrap-anywhere">AI đọc cả tệp đính kèm</p>
          </template>
          <p v-else>AI không chạy với {{ t('quyTrinh') }} này</p>
          <p class="wrap-anywhere"><span class="text-small text-steel">Mẫu {{ t('vanBan') }}: </span>{{ s.document.template.label }}</p>
          <p class="wrap-anywhere">{{ s.document.ledger ? `Ghi sổ ngân sách: ${s.document.ledger.amount} · ${s.document.ledger.unit}` : 'Không ghi sổ ngân sách' }}</p>
        </div>

        <template #footer>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex gap-2">
              <UiButton id="preview-prev" :disabled="at === 0" @click="move(-1)">Bước trước</UiButton>
              <UiButton id="preview-next" :disabled="at === steps.length - 1" @click="move(1)">Bước sau</UiButton>
            </div>
            <div class="flex gap-2">
              <UiButton id="preview-cancel" @click="emit('cancel')">Hủy</UiButton>
              <UiButton id="preview-deploy" variant="primary" :disabled="busy" @click="emit('deploy')">Triển khai</UiButton>
            </div>
          </div>
        </template>
      </UiPanel>
      <div class="min-w-0"><FlowDiagram :graph="result.graph" direction="down" toggle /></div>
    </div>
  </div>
</template>

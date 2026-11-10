<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a confirmation of the knowledge graph asks (spec 2, C9), beside its form in place of the impact panel: the meaning
     of a department source's columns, the vendor a hand-typed name may be (the choice fills ungVien), or the values the
     departments record differently. Values are shown in full only here, to the head who must fix them. -->
<script setup>
import { computed } from 'vue'
import { t, T } from '../../core/terms.js'
import { KIND_TITLE, shapeText } from './lien-thong.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'

const props = defineProps({ proposal: Object, error: String, loading: Boolean, choice: String })
const emit = defineEmits(['update:choice'])
const title = computed(() => KIND_TITLE[props.proposal?.loai] ?? 'Nội dung cần xác nhận')
const cell = 'py-2 pr-3 align-top'
const head = 'py-2 pr-3 text-left text-micro font-semibold text-fog'
</script>

<template>
  <UiPanel :title="title" class="border-l-3 border-l-amber">
    <p v-if="loading" class="text-steel">Đang tải nội dung cần xác nhận…</p>
    <p v-else-if="error" class="text-steel">{{ error }}</p>
    <div v-else-if="proposal" class="flex flex-col gap-4">
      <UiAlert v-if="proposal.lanTruoc" tone="wait">{{ proposal.lanTruoc }}</UiAlert>

      <template v-if="proposal.loai === 'nguon'">
        <p class="wrap-anywhere">{{ proposal.nhan }} ({{ proposal.view }}) của {{ proposal.phong_ban }}: mỗi dòng là một {{ proposal.kindLabel }}; {{ t('donVi') }} sở hữu: {{ proposal.unitName }}.</p>
        <table class="w-full text-small">
          <thead><tr class="border-b border-ash"><th scope="col" :class="head">Cột</th><th scope="col" :class="head">Nghĩa</th><th scope="col" :class="head">Dạng giá trị</th></tr></thead>
          <tbody>
            <tr v-for="m in proposal.mapping" :key="m.column" class="border-b border-ash">
              <td :class="cell"><span class="block font-medium">{{ m.label }}</span><span class="block text-micro text-fog wrap-anywhere">{{ m.column }}</span></td>
              <td :class="cell">
                <span>{{ m.conceptLabel ?? 'Không dùng' }}</span>
                <span class="mt-1 flex flex-wrap gap-1.5">
                  <UiBadge v-if="m.key" tone="current">Khóa</UiBadge>
                  <UiBadge v-if="m.master" tone="good">Gốc</UiBadge>
                </span>
              </td>
              <td :class="cell" class="text-steel">{{ shapeText(m.shape) }}</td>
            </tr>
          </tbody>
        </table>
        <DauAi v-if="proposal.nguon === 'ai'" nhan="AI đề xuất nghĩa cột" />
        <small class="text-micro text-fog">{{ proposal.nguon === 'ai' ? 'AI đề xuất từ tên cột và dạng giá trị, không thấy giá trị nào' : 'Đề xuất theo tên cột' }}; quản trị hệ thống đã xem lại trước khi gửi.</small>
      </template>

      <template v-else-if="proposal.loai === 'gop'">
        <p class="wrap-anywhere">{{ proposal.subject.department }} ghi nhà cung cấp là “{{ proposal.subject.name }}” ({{ proposal.subject.id }}). Chọn đúng nhà cung cấp rồi quyết định “Đúng là nhà cung cấp này”, hoặc quyết định “Không phải”.</p>
        <fieldset class="flex flex-col gap-2">
          <legend class="sr-only">Nhà cung cấp được chọn</legend>
          <label v-for="c in proposal.candidates" :key="c.key" class="flex cursor-pointer gap-3 rounded-button border-2 p-3"
            :class="choice === c.key ? 'border-blue bg-blue-tint' : 'border-ash'">
            <input type="radio" name="ungVien" class="mt-1" :value="c.key" :checked="choice === c.key" @change="emit('update:choice', c.key)" />
            <span class="min-w-0">
              <span class="block font-medium wrap-anywhere">{{ c.label }}</span>
              <span class="block text-small text-steel">{{ c.reason }}</span>
              <span v-for="m in c.members" :key="`${m.view}:${m.id}`" class="block text-small text-fog wrap-anywhere">{{ m.department }} · {{ m.id }} · {{ m.name }}</span>
            </span>
          </label>
        </fieldset>
      </template>

      <template v-else-if="proposal.loai === 'xung-dot'">
        <p class="wrap-anywhere">{{ proposal.conceptLabel }} của {{ proposal.entityLabel }} không giống nhau giữa các {{ t('phongBan') }}. Sửa trong hệ thống của {{ t('phongBan') }} rồi quyết định “Đã sửa trong hệ thống của phòng”, hoặc ghi lý do nếu khác biệt là đúng.</p>
        <table class="w-full text-small">
          <thead><tr class="border-b border-ash"><th scope="col" :class="head">{{ T('phongBan') }}</th><th scope="col" :class="head">Mã</th><th scope="col" :class="head">{{ proposal.conceptLabel }}</th></tr></thead>
          <tbody>
            <tr v-for="m in proposal.members" :key="`${m.view}:${m.id}`" class="border-b border-ash">
              <td :class="cell">{{ m.department }} <UiBadge v-if="m.master" tone="good">Gốc</UiBadge></td>
              <td :class="cell">{{ m.id }}</td>
              <td :class="cell">
                <span class="block font-medium wrap-anywhere">{{ m.value }}</span>
                <span v-if="proposal.master && proposal.deviating?.view === m.view" class="block text-micro text-red">Lệch so với gốc</span>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </div>
  </UiPanel>
</template>

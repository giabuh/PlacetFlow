<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The registers this person may open. -->
<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import type { Notice } from '../../../../server/registers/automation.ts'
import type { Summary } from '../../../../server/registers/model.ts'
import { api } from '../../core/api.ts'
import { NAVIGATE, RELOAD } from '../../core/run.ts'
import { number } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { t } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import RegisterHub from './RegisterHub.vue'

const props = defineProps<{ admin: boolean; create: boolean; dues: Notice[] }>()
const navigate = inject(NAVIGATE)!
const reload = inject(RELOAD, undefined)
const books = ref<Summary[]>()
const failed = ref('')
async function load() {
  try { books.value = await api<Summary[]>('/registers'); failed.value = '' } catch (e) { failed.value = (e as Error).message }
}
onMounted(load)
if (reload) watch(reload, load)
const inUse = computed(() => books.value?.filter((b) => !b.retired) ?? [])
const retired = computed(() => books.value?.filter((b) => b.retired) ?? [])
const due = (b: Summary) => props.dues.filter((n) => n.book === b.id).length
const about = (b: Summary) => `${number(b.size ?? 0)} dòng · ${b.manage ? 'Bạn quản lý' : b.edit ? 'Bạn được sửa' : 'Bạn chỉ xem'}`
const hub = ref<InstanceType<typeof RegisterHub> | null>(null)
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader title="Sổ dữ liệu" description="Bảng thiết bị, tồn kho, hợp đồng: sửa từng dòng, nhắc khi đến ngày.">
      <template v-if="create && inUse.length" #actions><UiButton id="register-new" variant="primary" icon="plus" :href="routeOf('registerNew')">Tạo sổ</UiButton></template>
    </UiPageHeader>
    <UiAlert v-if="failed" tone="error">Chưa {{ books ? 'cập nhật' : 'tải' }} được các sổ: {{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-else-if="!books" role="status" class="text-steel">Đang tải các sổ…</p>
    <UiPanel v-if="inUse.length" flush>
      <ul class="divide-y divide-ash">
        <UiRow v-for="b in inUse" :key="b.id" :title="b.name" :meta="about(b)" :href="routeOf('register', { id: b.id })">
          <template v-if="due(b)" #status><UiBadge tone="wait">{{ due(b) }} dòng đến hạn</UiBadge></template>
        </UiRow>
      </ul>
    </UiPanel>
    <UiPanel v-else-if="books">
      <UiEmpty v-if="create" icon="table" title="Chưa có sổ nào" text="Sổ dữ liệu giữ những thứ bạn tra cứu và sửa từng dòng: thiết bị, tồn kho, hợp đồng. Đến ngày kiểm tra, sổ nhắc bạn.">
        <template #action><UiButton id="register-new" variant="primary" icon="plus" :href="routeOf('registerNew')">Tạo sổ từ bảng Excel</UiButton></template>
      </UiEmpty>
      <UiEmpty v-else icon="table" title="Chưa có sổ nào được chia sẻ với bạn" :text="`Khi chủ sổ cho nhóm của bạn xem hoặc sửa một sổ, sổ đó sẽ hiện ở đây. Cần một sổ mới, hãy hỏi trưởng ${t('donVi')} của bạn.`" />
    </UiPanel>
    <UiButton v-if="admin && books" id="register-template" variant="quiet" class="self-start" @click="hub?.pick()">Tạo sổ từ tệp mẫu có sẵn…</UiButton>
    <UiDisclosure v-if="retired.length" :summary="`Đã ngừng dùng (${retired.length})`" framed>
      <ul class="divide-y divide-ash"><UiRow v-for="b in retired" :key="b.id" class="px-0!" :title="b.name" :meta="`${number(b.size ?? 0)} dòng · Chỉ bạn thấy`" :href="routeOf('register', { id: b.id })" /></ul>
    </UiDisclosure>
    <RegisterHub v-if="admin" ref="hub" @created="(id) => navigate('register', { id })" />
  </div>
</template>

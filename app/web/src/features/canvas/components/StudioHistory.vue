<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref } from 'vue'
import { api } from '../../../core/api.ts'
import type { MigrationPreview } from '../../../../../server/studio/generic.ts'
import type { History } from '../../../../../server/studio/enrollment/selection.ts'
import type { Scope } from '../../../../../server/studio/generic.ts'
import UiButton from '../../../ui/UiButton.vue'

const props = defineProps<{ appId:string; history: History; groupName: (id: string) => string; labels: Record<Scope, string> }>()
defineEmits<{ change: [action: 'rollback' | 'recover' | 'cancel', target?: number] }>()
const confirm = ref<number | 'cancel'>()
const selected = ref<number>()
const loading = ref(false)
const error = ref('')
const report = ref<MigrationPreview>()
async function compare(target:number) {
  if (loading.value) return
  selected.value = target
  loading.value = true
  error.value = ''
  report.value = undefined
  const {revision,active} = props.history
  try {
    report.value = await api<MigrationPreview>('/admin/studio/'+props.appId+'/migration-preview',{
      method:'POST',body:{revision,base:active,target},
    })
  } catch(e) { error.value = (e as Error).message }
  finally { loading.value = false }
}
</script>

<template>
  <section aria-labelledby="studio-history-title" class="space-y-4">
    <div v-if="history.pending" class="space-y-3 rounded-card bg-paper p-4">
      <h4 class="text-title font-semibold">Bản {{ history.revision }} chưa kích hoạt</h4>
      <p>{{ labels[history.pending.scope] }}. Kiểm tra bản đã gửi để tiếp tục xuất bản. Bạn có thể hủy để mở lại bản nháp.</p>
      <div v-if="confirm !== 'cancel'" class="flex flex-wrap gap-3">
        <UiButton id="studio-recover" @click="$emit('change', 'recover')">Kiểm tra và kích hoạt</UiButton>
        <UiButton variant="quiet" @click="confirm = 'cancel'">Hủy lần xuất bản</UiButton>
      </div>
      <div v-else class="flex flex-wrap items-center gap-3">
        <span>Giữ nguyên bản đang dùng và bỏ lần gửi này?</span>
        <UiButton @click="confirm = undefined">Quay lại</UiButton>
        <UiButton @click="$emit('change', 'cancel')">Xác nhận hủy</UiButton>
      </div>
    </div>
    <div class="space-y-1">
      <h4 id="studio-history-title" class="text-title font-semibold">Phiên bản đã xuất</h4>
      <p class="text-body text-steel">{{ history.releases.length ? 'Đổi phiên bản sẽ áp dụng cả luồng, trang và phân quyền cho lần ghi danh mới. Liên kết cho khách sẽ đóng. Bản nháp và việc đang xử lý vẫn giữ nguyên.' : 'Chưa có phiên bản nào được sử dụng.' }}</p>
    </div>
    <ul class="divide-y divide-ash">
      <li v-for="item in history.releases" :key="item.revision" class="flex flex-wrap items-center gap-3 py-3">
        <div class="min-w-40 flex-1 wrap-anywhere">
          <p class="font-semibold tabular-nums">Bản {{ item.revision }} · {{ labels[item.scope] }}</p>
          <p class="text-small text-steel">{{ item.heading }} · {{ item.button }}</p>
          <p class="text-small text-steel">Điện thoại · {{ item.mobile.join(' → ') }}</p>
        </div>
        <span v-if="item.revision === history.active" class="font-semibold text-blue">Đang dùng</span>
        <template v-else-if="!history.pending">
          <UiButton :id="'studio-compare-' + item.revision" variant="quiet" :disabled="loading" @click="compare(item.revision)">So sánh việc đang mở</UiButton>
          <UiButton v-if="confirm !== item.revision" :id="'studio-restore-' + item.revision" @click="confirm = item.revision">Dùng bản {{ item.revision }}</UiButton>
          <div v-else class="flex w-full flex-wrap items-center gap-3">
            <div class="min-w-40 flex-1 wrap-anywhere text-small">
              <p>Quản lý · {{ groupName(item.groups.management) }}</p>
              <p>Ghi danh · {{ groupName(item.groups.intake) }}</p>
              <p v-if="item.reviewers">Xét duyệt song song · {{ item.reviewers.map(groupName).join(' và ') }}</p>
              <p v-if="item.groups.accounting">Thu học phí · {{ groupName(item.groups.accounting) }}</p>
              <p>Xếp lớp · {{ groupName(item.groups.placement) }}</p>
            </div>
            <UiButton variant="quiet" @click="confirm = undefined">Quay lại</UiButton>
            <UiButton id="studio-rollback" @click="$emit('change', 'rollback', item.revision)">Xác nhận dùng bản {{ item.revision }}</UiButton>
          </div>
          <div v-if="selected === item.revision" class="w-full space-y-2 bg-paper p-3 text-body" role="status">
            <p v-if="loading">Đang kiểm tra việc đang mở…</p>
            <p v-else-if="error" role="alert">{{ error }}</p>
            <template v-else-if="report">
              <p class="font-semibold">Bản {{ item.revision }} → bản {{ history.active }} · {{ report.total }} việc đang mở</p>
              <p v-for="row in report.rows" :key="row.name" class="wrap-anywhere">
                {{ row.count }} × {{ row.name }}<span v-if="row.target && row.name !== row.target"> → {{ row.target }}</span> · {{ row.reason || 'Giữ nguyên bước và nhóm xử lý' }}
              </p>
              <p v-if="report.blocked" class="font-medium">Không thể chuyển các việc này. Giữ nguyên bản {{ item.revision }} để xử lý tiếp.</p>
              <p v-else class="text-small text-steel">{{ report.total ? 'Các bước tương ứng với nhau. Chưa chuyển việc nào.' : 'Không có việc nào cần chuyển.' }}</p>
            </template>
          </div>
        </template>
      </li>
    </ul>
  </section>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed } from 'vue'
import type { Finding, Impact, Target } from '../../../../../server/studio/enrollment/impact.ts'
import UiButton from '../../../ui/UiButton.vue'

const props = defineProps<{
  report: Impact & { active: number | null }
  groups: Record<Finding['audience'], string>
}>()
defineEmits<{ focus: [Target] }>()
const names = { accounting: 'Thu học phí', intake: 'Ghi danh', placement: 'Xếp lớp', management: 'Quản lý' }
const levels = [
  { id: 'block', title: 'Cần sửa trước khi đưa vào sử dụng', color: 'text-red-deep' },
  { id: 'warning', title: 'Cần lưu ý', color: 'text-charcoal' },
  { id: 'automatic', title: 'Tự cập nhật', color: 'text-charcoal' },
  { id: 'preserved', title: 'Giữ tùy chỉnh', color: 'text-charcoal' },
] as const
const sections = computed(() => levels.map((level) => ({
  ...level, rows: props.report.findings.filter((f) => f.level === level.id),
})).filter((group) => group.rows.length))
function action({ target }: Finding) {
  if (target === 'payment-links') return 'Sửa liên kết'
  if (target === 'graph') return 'Về khung vẽ'
  if (target.startsWith('field-')) return 'Mở mục'
  if (target.startsWith('caption-')) return 'Mở nhãn'
  if (target === 'button') return 'Mở nút'
  if (['manager', 'starter', 'handler', 'accountant', 'local'].includes(target)) return 'Phân quyền'
  if (target === 'version' || target === 'slug') return 'Mở gói'
  return 'Mở trang'
}
</script>

<template>
  <section aria-labelledby="studio-result" class="space-y-5">
    <div class="space-y-1">
      <h4 id="studio-result" tabindex="-1" class="text-title font-semibold outline-none" role="status">
        {{ report.blocked ? 'Chưa đưa vào sử dụng được' : 'Có thể đưa vào sử dụng' }}
      </h4>
      <p class="text-body text-steel">{{ report.active ? 'So với bản ' + report.active + ' đang dùng.' : 'So với mẫu ghi danh ban đầu.' }}
        {{ report.findings.length ? 'Chọn một mục để kiểm tra hoặc chỉnh sửa.' : 'Không có thay đổi ảnh hưởng đến trang hoặc quyền sử dụng.' }}</p>
    </div>
    <div v-for="group in sections" :key="group.id" :data-impact="group.id">
      <h5 class="border-b border-ash pb-2 text-body font-semibold" :class="group.color">{{ group.title }} ({{ group.rows.length }})</h5>
      <ul class="divide-y divide-ash">
        <li v-for="(item, index) in group.rows" :key="index" class="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-body">
          <div class="w-48 shrink-0 wrap-anywhere">
            <p class="font-medium">{{ names[item.audience] }}</p>
            <p v-if="item.target !== 'payment-links'" class="text-small text-steel">{{ props.groups[item.audience] }}</p>
          </div>
          <span class="min-w-36 flex-1 wrap-anywhere">{{ item.message }}</span>
          <UiButton size="sm" variant="quiet" :data-target="item.target" :aria-label="action(item) + ' · ' + names[item.audience] + ' · ' + item.message"
            @click="$emit('focus', item.target)">{{ action(item) }}</UiButton>
        </li>
      </ul>
    </div>
  </section>
</template>

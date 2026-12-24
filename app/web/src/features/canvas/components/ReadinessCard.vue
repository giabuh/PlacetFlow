<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Is the organization ready for a process to run: units, heads, people without a unit, roles nobody holds. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { CanvasReadinessResponse, CanvasRole } from '../../../../../server/canvas/types.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiIcon from '../../../ui/UiIcon.vue'
import { t } from '../../../core/terms.ts'
import { pages } from '../../../layout/nav.ts'
import { defaultManager } from '../model/managers.ts'
import type { CanvasCatalog } from '../model/types.ts'

type ReadinessLine = { ok: boolean; text: string; go?: string; label?: string; aria?: string }

const props = defineProps({ data: Object as PropType<CanvasReadinessResponse | null>, catalog: { type: Object as PropType<CanvasCatalog>, default: () => ({ roles: [] }) }, userRoles: { type: Array as PropType<string[]>, default: () => [] } })
const emit = defineEmits(['go'])

const names = (list: CanvasRole[]) => list.slice(0, 3).map((x) => x.ten).join(', ') + (list.length > 3 ? ', …' : '')
// Each line: ok, text, and the page that fixes it. A roles problem is one line per role, at most 5.
const lines = computed(() => {
  const d = props.data
  if (!d) return []
  const out: ReadinessLine[] = []
  const people = `Mở ${pages().users.title}`
  const line = (ok: boolean, text: string, go?: string, label?: string, aria?: string) => out.push({ ok, text, go, label, aria })
  line(d.units > 0, d.units > 0 ? `Có ${d.units} ${t('donVi')}` : `Chưa có ${t('donVi')} nào`, 'users', people)
  const heads = d.unitsWithoutHead
  line(!heads.length, heads.length ? `${heads.length} ${t('donVi')} chưa có trưởng: ${names(heads)}` : `Mọi ${t('donVi')} đều có trưởng`, 'users', people)
  line(!d.usersWithoutUnit, d.usersWithoutUnit ? `${d.usersWithoutUnit} người dùng chưa thuộc ${t('donVi')} nào` : `Mọi người dùng đều thuộc một ${t('donVi')}`, 'users', people)
  if (d.rolesWithoutHolder.length) {
    for (const r of d.rolesWithoutHolder.slice(0, 5)) line(false, `Vai trò ${r.ten} chưa có ai giữ: không ai nhận được việc`, 'roles', 'Mở Vai trò', `Mở Vai trò ${r.ten}`)
  } else line(true, 'Mọi vai trò đều có người giữ')
  return out
})
const manager = computed(() => {
  const ma = props.data && defaultManager(props.data.myGroups, props.catalog.roles!)
  return ma && (props.catalog.roles!.find((r) => r.ma === ma)?.ten ?? ma)
})
</script>

<template>
  <section class="flex h-full flex-col gap-2 rounded-card border border-smoke bg-canvas p-4">
    <h3 class="text-title font-semibold">Tổ chức đã sẵn sàng chưa?</h3>
    <p v-if="!data" class="text-body text-slate">Chưa đọc được tình trạng tổ chức.</p>
    <template v-else>
      <p v-for="(l, i) in lines" :key="i" class="flex items-baseline gap-2 text-body">
        <UiIcon :name="l.ok ? 'check' : 'triangle-alert'" class="mt-0.5" :class="l.ok ? 'text-green' : 'text-amber'" />
        <span class="sr-only">{{ l.ok ? 'Đã sẵn sàng' : 'Chưa sẵn sàng' }}</span>
        <span class="min-w-0">
          {{ l.text }}
          <template v-if="!l.ok">
            <UiButton v-if="data.canManageOrg" :id="`go-${i}`" variant="quiet" :aria-label="l.aria" @click="emit('go', l.go)">{{ l.label }}</UiButton>
            <span v-else class="text-slate">Nhờ quản trị hệ thống</span>
          </template>
        </span>
      </p>
      <p class="mt-auto border-t border-ash pt-3 text-body text-slate">
        <template v-if="manager">Bạn thuộc nhóm {{ manager }}: {{ t('quyTrinh') }} mới sẽ do nhóm này quản lý.</template>
        <template v-else>Bạn chưa thuộc nhóm nào quản lý được {{ t('quyTrinh') }}. Hãy nhờ quản trị hệ thống thêm bạn vào một nhóm.</template>
      </p>
    </template>
  </section>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { controlled, lifecycle, showCell, type Entry, type Sheet } from '../../../../server/registers/model.ts'
import UiButton from '../../ui/UiButton.vue'
import { input } from '../../ui/classes.ts'
import { t } from '../../core/terms.ts'
import RelatedCases from './RelatedCases.vue'

const props = defineProps<{ sheet: Sheet; user: string }>()
const emit = defineEmits<{ edit: [row: Entry, column: number] }>()
const related = ref<Entry>()
const modes = ['Bảng', 'Kanban', 'Lịch', 'Thư viện']
const mode = ref(modes[0])
const query = ref('')
const dates = computed(() => props.sheet.fields.flatMap((f, i) => f.type === 'date' ? [i] : []))
const availableModes = computed(() => dates.value.length ? modes : modes.filter(m => m !== 'Lịch'))
const dateColumn = ref(dates.value[0])
const group = ref(Math.max(0, props.sheet.fields.findIndex(controlled)))
const codes = computed(() => new Map(props.sheet.links.map(l => [l.id, l.code])))
function editable(i: number, v: string | number) {
  const field = props.sheet.fields[i]
  if (field.type === 'lifecycle') return props.sheet.edit && (props.sheet.manage ? v === lifecycle.pending : v === lifecycle.active)
  return field.type === 'status' ? props.sheet.manage : props.sheet.edit
}
function action(i: number) {
  if (props.sheet.fields[i].type === 'lifecycle') return props.sheet.manage ? 'Xem yêu cầu' : 'Yêu cầu ngừng sử dụng'
}
const shown = (i: number, v: string | number) => v === '' ? '—' : showCell(props.sheet.fields[i], v)
const link = (r: Entry) => codes.value.get(r.linked ?? '') || 'Chưa có quyền xem'
const storageKey = 'register-filters/' + props.user + '/' + props.sheet.id
const saved = ref<string[]>([])
const notice = ref('')
try {
  const values = JSON.parse(localStorage.getItem(storageKey) || '[]')
  if (Array.isArray(values)) saved.value = values.filter(v => typeof v === 'string').slice(0, 10)
} catch { /* Private browsing may deny storage. */ }
function toggle() {
  const term = query.value.trim()
  if (!term) return
  const next = saved.value.includes(term) ? saved.value.filter(v => v !== term) : [term, ...saved.value].slice(0, 10)
  try { localStorage.setItem(storageKey, JSON.stringify(next)); saved.value = next; notice.value = '' }
  catch { notice.value = 'Không thể lưu bộ lọc trên thiết bị này.' }
}
const match = computed(() => {
  const term = query.value.trim().toLowerCase()
  return props.sheet.rows.filter(r => !term || [r.code, ...r.fields, ...r.fields.map((v, i) => shown(i, v)), codes.value.get(r.linked ?? '') ?? '']
    .some(v => String(v).toLowerCase().includes(term)))
})
const page = ref(0)
const limit = 50
watch([query, mode, group, dateColumn], () => { page.value = 0 })
watch(match, rows => { if (page.value * limit >= rows.length) page.value = 0 })
const visible = computed(() => {
  const rows = mode.value === 'Lịch' ? [...match.value].sort((a,b) =>
    String(a.fields[dateColumn.value] || 'Z').localeCompare(String(b.fields[dateColumn.value] || 'Z'))) : match.value
  return rows.slice(page.value * limit, (page.value + 1) * limit)
})
const groups = computed(() => {
  const result = new Map<string, Entry[]>()
  for (const r of visible.value) {
    const column = mode.value === 'Lịch' ? dateColumn.value : group.value
    const key = mode.value === 'Thư viện' ? '' : r.fields[column] === '' ? 'Chưa điền' : shown(column, r.fields[column])
    if (!result.has(key)) result.set(key, [])
    result.get(key)!.push(r)
  }
  return [...result]
})
</script>

<template>
  <section class="min-w-0 space-y-3">
    <div class="flex flex-wrap items-center gap-2">
      <input v-model="query" type="search" aria-label="Tìm trong sổ" placeholder="Tìm mã hoặc nội dung" maxlength="100" :class="input" class="max-w-xs placeholder:text-steel!">
      <UiButton v-if="query.trim()" size="sm" @click="toggle">{{ saved.includes(query.trim()) ? 'Bỏ bộ lọc đã lưu' : 'Lưu bộ lọc' }}</UiButton>
      <select v-if="saved.length" aria-label="Bộ lọc trên thiết bị này" :value="saved.includes(query) ? query : ''" :class="input" class="max-w-48" @change="query = ($event.target as HTMLSelectElement).value">
        <option value="">Tất cả các dòng</option><option v-for="s in saved" :key="s">{{ s }}</option>
      </select>
      <div class="flex max-w-full flex-wrap gap-1 sm:ml-auto" role="group" aria-label="Cách hiển thị">
        <button v-for="m in availableModes" :key="m" type="button" :aria-pressed="mode === m"
          class="cursor-pointer rounded-button px-3 py-2 text-body font-semibold hover:bg-paper disabled:cursor-default disabled:text-fog"
          :class="mode === m ? 'bg-blue-tint text-blue-deep' : 'text-steel'" @click="mode = m">{{ m }}</button>
      </div>
    </div>
    <p v-if="notice" role="alert">{{ notice }}</p>

    <label v-if="mode === 'Kanban'" class="flex flex-wrap items-center gap-2 text-body">Nhóm theo
      <select v-model="group" :class="input" class="max-w-xs"><option v-for="(f,i) in sheet.fields" :key="i" :value="i">{{ f.name }}</option></select>
    </label>
    <label v-if="mode === 'Lịch'" class="flex flex-wrap items-center gap-2 text-body">Lịch theo
      <select v-model="dateColumn" :class="input" class="max-w-xs"><option v-for="i in dates" :key="i" :value="i">{{ sheet.fields[i].name }}</option></select>
    </label>
    <div class="flex flex-wrap items-center gap-3 text-small text-steel">
      <span role="status">{{ match.length ? (page*limit+1) + '–' + (page*limit+visible.length) + ' / ' + match.length + ' dòng' : 'Không tìm thấy dòng nào.' }}</span>
      <UiButton v-if="query" variant="link" size="sm" @click="query = ''">Xóa bộ lọc</UiButton>
      <template v-if="match.length > limit">
        <UiButton size="sm" :disabled="!page" @click="page--">Trước</UiButton>
        <UiButton size="sm" :disabled="(page+1)*limit >= match.length" @click="page++">Sau</UiButton>
      </template>
      <span v-if="match.length">Chọn mã để xem {{ t('hoSo') }} liên quan.{{ sheet.edit ? ' Chọn một ô để sửa.' : '' }}</span>
    </div>
    <p v-if="visible.length && mode === 'Bảng'" class="text-small text-steel md:hidden">Vuốt ngang để xem thêm cột. Cột mã luôn ở bên trái.</p>
    <p v-if="mode === 'Kanban' && groups.length > 1" class="text-small text-steel md:hidden">Vuốt ngang để xem {{ groups.length }} nhóm.</p>
    <div v-if="mode === 'Bảng' && visible.length" tabindex="0" role="region" aria-label="Các dòng dữ liệu" class="overflow-x-auto rounded-card border border-ash bg-canvas">
      <table class="w-full text-left text-body" :aria-label="sheet.name">
        <thead class="bg-paper text-steel"><tr>
          <th class="sticky left-0 min-w-24 bg-paper p-3">Mã</th>
          <th v-if="sheet.parent" class="p-3">Mã liên kết</th>
          <th v-for="f in sheet.fields" :key="f.name" class="min-w-36 p-3 wrap-anywhere">{{ f.name }}</th>
        </tr></thead>
        <tbody><tr v-for="row in visible" :key="row.id" class="border-t border-ash">
          <th class="sticky left-0 min-w-24 max-w-40 bg-canvas font-semibold wrap-anywhere">
            <button type="button" class="w-full cursor-pointer p-3 text-left text-blue-deep hover:underline focus-visible:bg-blue-tint"
              :aria-label="row.code + ' · Xem ' + t('hoSo') + ' liên quan'" @click="related = row">{{ row.code }}</button>
          </th>
          <td v-if="sheet.parent" class="p-3 wrap-anywhere">{{ link(row) }}</td>
          <td v-for="(v,i) in row.fields" :key="i" class="max-w-xs wrap-anywhere">
            <button v-if="editable(i,v)" type="button" class="w-full cursor-pointer px-3 py-3 text-left hover:bg-blue-tint focus-visible:bg-blue-tint"
              :aria-label="row.code + ' · ' + sheet.fields[i].name + ' · ' + (v === '' ? 'Chưa điền' : shown(i, v)) + (action(i) ? ' · ' + action(i) : '')" @click="emit('edit',row,i)">{{ shown(i, v) }}<span v-if="action(i)" class="block text-small font-semibold text-blue-deep">{{ action(i) }}</span></button>
            <span v-else class="block p-3">{{ shown(i, v) }}</span>
          </td>
        </tr></tbody>
      </table>
    </div>
    <div v-else :class="mode === 'Kanban' ? 'flex snap-x gap-4 overflow-x-auto' : 'space-y-4'">
      <section v-for="[title,rows] in groups" :key="title" :class="mode === 'Kanban' && 'w-72 max-w-full shrink-0 snap-start'">
        <h3 v-if="title" class="mb-2 text-body font-semibold wrap-anywhere">{{ title }} · {{ rows.length }}</h3>
        <div class="grid gap-3" :class="mode !== 'Kanban' && 'sm:grid-cols-2 xl:grid-cols-3'">
          <article v-for="r in rows" :key="r.id" class="min-w-0 space-y-2 rounded-card border border-ash bg-canvas p-4 wrap-anywhere">
            <h4 class="font-semibold"><button type="button" class="max-w-full cursor-pointer text-left text-blue-deep hover:underline"
              :aria-label="r.code + ' · Xem ' + t('hoSo') + ' liên quan'" @click="related = r">{{ r.code }}</button></h4>
            <p v-if="sheet.parent" class="text-small">Mã liên kết · {{ link(r) }}</p>
            <dl><div v-for="(v,i) in r.fields" :key="i" class="grid grid-cols-2 items-center gap-2 border-t border-ash text-body">
              <dt class="py-2 text-steel">{{ sheet.fields[i].name }}</dt>
              <dd><button v-if="editable(i,v)" type="button" :aria-label="r.code + ' · ' + sheet.fields[i].name + ' · ' + shown(i, v) + (action(i) ? ' · ' + action(i) : '')"
                class="w-full cursor-pointer py-2 text-left hover:text-blue-deep hover:underline" @click="emit('edit',r,i)">{{ shown(i, v) }}<span v-if="action(i)" class="block text-small font-semibold text-blue-deep">{{ action(i) }}</span></button>
                <span v-else>{{ shown(i, v) }}</span></dd>
            </div></dl>
          </article>
        </div>
      </section>
    </div>
    <RelatedCases v-if="related" :book="sheet.id" :row="related" @close="related = undefined" />
  </section>
</template>

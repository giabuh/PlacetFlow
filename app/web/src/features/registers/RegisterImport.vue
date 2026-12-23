<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Many rows into a register that exists: paste, then check. Nothing is thrown away before it is in the register. -->
<script setup lang="ts">
import { computed, inject, nextTick, ref } from 'vue'
import { check, headers, namesIn, requiredHeaders, sheetOf, showCell, type Preview } from '../../../../server/registers/model.ts'
import { NAVIGATE } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { toast } from '../../ui/toast.ts'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiField from '../../ui/UiField.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiTable from '../../ui/UiTable.vue'
import PasteBox from './PasteBox.vue'
import RowCheck from './RowCheck.vue'
import { useBook } from './book.ts'
import { importOf, kept, type Kept } from './kept.ts'
import { toText } from './paste.ts'

const props = defineProps<{ id: string }>()
const navigate = inject(NAVIGATE)!
const { sheet, failed, gone, busy, load, send } = useBook(props.id)
const place = importOf(props.id)
const work = computed(() => kept.get(place) ?? {})
const put = (more: Kept) => { kept.set(place, { ...work.value, ...more }) }
const text = computed({ get: () => work.value.text ?? '', set: (v) => { put({ text: v }); error.value = '' } })
const error = ref('')

const found = computed<Preview | null>(() => (sheet.value && work.value.pasted ? check(sheet.value, work.value.pasted, work.value.columns) : null))
const good = computed(() => found.value?.rows.filter((r) => !r.errors.length) ?? [])
const bad = computed(() => (found.value?.rows.length ?? 0) - good.value.length)
const hints = computed(() => good.value.flatMap((r) => (r.hints ?? []).map((h) => `Dòng ${r.row}. ${h}`)))
const quoted = (list: string[]) => list.map((name) => `“${name}”`).join(', ')
const title = (at: number) => work.value.pasted?.titles[at] || `Cột ${at + 1}`

// The columns the sheet does not have by name. They stay on screen once the person pointed at one.
const asked = computed(() => { const s = sheet.value, p = work.value.pasted; return s && p ? check(s, p).columns.flatMap((at, i) => (at === null ? [i] : [])) : [] })
const missing = computed(() => (found.value ? asked.value.filter((i) => requiredHeaders(sheet.value!)[i] && found.value!.columns[i] === null) : []))
const free = (i: number) => work.value.pasted!.titles.flatMap((_, at) => (at === found.value!.columns[i] || !found.value!.columns.includes(at) ? [{ value: String(at), label: title(at) }] : []))
function point(i: number, at: string) {
  put({ columns: found.value!.columns.map((now, j) => (j === i ? (at === '' ? null : Number(at)) : now)), watch: {} })
}

const top = ref<InstanceType<typeof UiPageHeader> | null>(null)
const step = async () => { await nextTick(); globalThis.scrollTo?.(0, 0); top.value?.focus() }
function read() {
  try {
    const pasted = sheetOf(text.value, namesIn(sheet.value!))
    kept.set(place, { pasted, watch: {} })
    error.value = ''
    void step()
  } catch (e) { error.value = (e as Error).message }
}
function back() {
  kept.set(place, { text: toText(work.value.pasted!) })
  void step()
}
function fix(row: number, at: number, value: string) {
  const { pasted, watch = {} } = work.value
  const now = found.value!.rows.find((r) => r.row === row)!
  // Every row that is wrong now stays in sight: a code corrected here may also settle another row.
  const seen = Object.fromEntries(found.value!.rows.filter((r) => r.cells).map((r) => [r.row, [...new Set([...watch[r.row] ?? [], ...Object.keys(r.cells!).map(Number)])]]))
  put({ watch: { ...watch, ...seen, [row]: [...new Set([...watch[row] ?? [], ...Object.keys(now.cells ?? {}).map(Number), at])] },
    pasted: { ...pasted!, rows: pasted!.rows.map((r) => (r.row === row ? { ...r, cells: pasted!.titles.map((_, i) => (i === at ? value : r.cells[i] ?? '')) } : r)) } })
}
const names = computed(() => { const s = sheet.value, out: string[] = []; if (s && found.value) { const h = headers(s); found.value.columns.forEach((at, i) => { if (at !== null) out[at] = h[i]! }) } return out })
const teamPlaces = computed(() => { const s = sheet.value; if (!s || !found.value) return []; const of = [null, ...(s.parent ? [null] : []), ...s.fields.filter((f) => !f.hidden && f.type !== 'status' && f.type !== 'lifecycle')]; return found.value.columns.flatMap((at, i) => (at !== null && of[i]?.type === 'team' ? [at] : [])) })

const columns = computed(() => sheet.value ? [{ key: 'row', label: 'Dòng' }, { key: 'code', label: 'Mã', class: 'font-semibold wrap-anywhere' }, ...sheet.value.fields.flatMap((f, i) => (f.hidden || f.type === 'status' || f.type === 'lifecycle' ? [] : [{ key: 'c' + i, label: f.name, class: 'min-w-32 max-w-xs wrap-anywhere' }]))] : [])
const table = computed(() => good.value.map((r) => ({ id: r.row, row: r.row, code: r.data.code, ...Object.fromEntries(r.data.fields.map((v, i) => ['c' + i, v === '' ? '—' : showCell(sheet.value!.fields[i]!, v, sheet.value!.teams)])) })))
async function save() {
  const count = good.value.length, left = bad.value
  error.value = ''
  try {
    await send((now) => {
      const again = check(now, work.value.pasted!, work.value.columns).rows
      // What the person agreed to is this number of rows. Someone may have used one of the codes meanwhile.
      if (again.filter((r) => !r.errors.length).length !== count) throw new Error('Sổ vừa có thay đổi, nên một số dòng cần xem lại. Kiểm tra rồi bấm nhập lần nữa.')
      return { action: 'insert', text: toText(work.value.pasted!), columns: found.value!.columns, confirm: true, good: left > 0 }
    })
    kept.delete(place)
    toast({ title: `Đã nhập ${count} dòng vào ${sheet.value?.name}`, message: left ? `Bỏ ${left} dòng lỗi.` : '' })
    navigate('register', { id: props.id })
  } catch (e) { error.value = (e as Error).message }
}
const cancel = () => { kept.delete(place); navigate('register', { id: props.id }) }
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader ref="top" :title="found ? 'Kiểm tra trước khi nhập' : 'Nhập từ Excel'" :back="{ label: sheet?.name ?? 'Sổ dữ liệu', href: routeOf('register', { id }) }"
      :description="found ? '' : 'Cột được nhận theo tên, thứ tự nào cũng được.'" />
    <UiAlert v-if="failed && !gone" tone="error">Chưa tải được sổ: {{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-if="!sheet && !failed" role="status" class="text-steel">Đang tải sổ…</p>
    <UiPanel v-if="gone || (sheet && !sheet.edit)"><UiEmpty icon="lock" title="Bạn chưa nhập được vào sổ này" text="Chỉ chủ sổ và nhóm được sửa mới nhập được."><template #action><UiButton :href="routeOf('registers')">Về Sổ dữ liệu</UiButton></template></UiEmpty></UiPanel>

    <template v-else-if="sheet && !work.pasted">
      <UiPanel>
        <div class="flex flex-col gap-4">
          <p class="text-body wrap-anywhere">Sổ này có các cột: <b class="font-semibold">{{ headers(sheet).join(' · ') }}</b></p>
          <PasteBox v-model="text" :error="error" />
        </div>
      </UiPanel>
      <UiActionBar><UiButton @click="cancel">Hủy</UiButton><UiButton id="paste-next" variant="primary" :disabled="!text.trim()" @click="read">Tiếp tục</UiButton></UiActionBar>
    </template>

    <template v-else-if="sheet && found">
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <UiPanel v-if="asked.length" title="Ghép cột với bảng của bạn" :description="missing.length ? `Chưa thấy cột ${quoted(missing.map((i) => headers(sheet!)[i]!))} trong hàng đầu tiên. Chọn cột tương ứng.` : ''">
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <UiField v-for="i in asked" :id="'match-' + i" :key="i" :label="headers(sheet)[i]!" :required="requiredHeaders(sheet)[i]">
            <UiSelect :id="'match-' + i" :model-value="String(found.columns[i] ?? '')" :disabled="busy" :options="[{ value: '', label: requiredHeaders(sheet)[i] ? 'Chọn cột' : 'Không có, để trống' }, ...free(i)]" @update:model-value="point(i, String($event))" />
          </UiField>
        </div>
      </UiPanel>
      <template v-if="found.rows.length">
        <UiAlert v-if="hints.length" tone="wait"><p>Có {{ hints.length }} số cần xem lại trước khi nhập.</p><p v-for="h in hints.slice(0, 5)" :key="h">{{ h }}</p></UiAlert>
        <p v-if="found.ignored.length" class="text-body text-steel wrap-anywhere">Không nhập cột {{ quoted(found.ignored.map(title)) }} vì sổ không có cột này.</p>
        <RowCheck :rows="found.rows" :sheet="work.pasted!" :names="names" :team-places="teamPlaces" :teams="sheet.teams ?? []" :watched="work.watch ?? {}" :disabled="busy" @fix="fix" />
        <UiPanel v-if="good.length" id="good-rows" :title="`${good.length} dòng đúng`" flush><UiTable :columns="columns" :rows="table" /></UiPanel>
      </template>
      <UiActionBar>
        <template v-if="found.rows.length && bad" #info>{{ good.length ? `${bad} dòng lỗi sẽ không được nhập nếu bạn chưa sửa.` : 'Sửa ít nhất một dòng để nhập.' }}</template>
        <UiButton :disabled="busy" @click="back">Sửa bảng đã dán</UiButton>
        <UiButton id="import" variant="primary" :disabled="!good.length" :loading="busy" @click="save">{{ !good.length ? 'Nhập' : bad ? `Nhập ${good.length} dòng đúng, bỏ ${bad} dòng lỗi` : `Nhập ${good.length} dòng` }}</UiButton>
      </UiActionBar>
    </template>
  </div>
</template>

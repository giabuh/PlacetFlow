<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A new register: from a table in Excel, or empty. Paste, check the columns, give it a name. -->
<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref } from 'vue'
import { check, controlled, definition, sheetOf, showCell, teamsOf, types, type Summary } from '../../../../server/registers/model.ts'
import { api } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { NAVIGATE } from '../../core/run.ts'
import type { RoleCatalogItem } from '../../layout/nav.ts'
import { routeOf } from '../../core/router.ts'
import { t } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiField from '../../ui/UiField.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiSelect from '../../ui/UiSelect.vue'
import PasteBox from './PasteBox.vue'
import RowCheck from './RowCheck.vue'
import { importOf, kept, NEW, type Kept, type NewColumn } from './kept.ts'
import { build, guess, MAX_COLUMNS, PASTED_TYPES, toText } from './paste.ts'

const props = defineProps<{ admin: boolean; roles: RoleCatalogItem[] }>()
const navigate = inject(NAVIGATE)!
const teams = computed(() => teamsOf(props.roles))
const work = computed(() => kept.get(NEW) ?? {})
const put = (more: Kept) => { kept.set(NEW, { ...work.value, ...more }) }
const text = computed({ get: () => work.value.text ?? '', set: (v) => { put({ text: v }); error.value = '' } })
const error = ref('')
const busy = ref(false)
const tried = ref(false)
const books = ref<Summary[]>([])
onMounted(() => { if (props.admin) api<Summary[]>('/registers').then((list) => { books.value = list.filter((b) => b.manage && !b.retired) }, () => {}) })

const column = (name = '', type: NewColumn['type'] = 'text', required = false): NewColumn => ({ at: null, name, type, required, take: true })
const top = ref<InstanceType<typeof UiPageHeader> | null>(null)
const step = async () => { await nextTick(); globalThis.scrollTo?.(0, 0); top.value?.focus() }
function empty(name = '', columns = [column()]) {
  kept.set(NEW, { text: work.value.text, create: { name, parent: null, code: null, columns } })
  tried.value = false
  void step()
}
const equipment = () => empty('Thiết bị', [column('Tên thiết bị', 'text', true), column('Nhóm phụ trách', 'team'), column('Ngày kiểm tra', 'date'), column('Ghi chú'), column('Tình trạng', 'lifecycle')])
function read() {
  try {
    const pasted = sheetOf(text.value, [])
    kept.set(NEW, { pasted, watch: {}, create: guess(pasted, teams.value) })
    error.value = ''
    tried.value = false
    void step()
  } catch (e) { error.value = (e as Error).message }
}
function back() {
  const { pasted } = work.value
  kept.set(NEW, { text: pasted ? toText(pasted) : work.value.text ?? '' })
  error.value = ''
  void step()
}

const create = computed(() => work.value.create)
const change = (more: Partial<NonNullable<Kept['create']>>) => { put({ create: { ...create.value!, ...more } }); error.value = '' }
const alter = (i: number, more: Partial<NewColumn>) => change({ columns: create.value!.columns.map((c, j) => (j === i ? { ...c, ...more } : c)) })
const built = computed(() => (create.value ? build(create.value, work.value.pasted) : null))
const isCode = (c: NewColumn) => c.at !== null && c.at === create.value?.code
const samples = (c: NewColumn) => [...new Set(work.value.pasted!.rows.map((r) => r.cells[c.at!] ?? '').filter(Boolean))].slice(0, 3).join(' · ')
const typeOptions = (c: NewColumn) => (c.at === null ? Object.keys(types) as NewColumn['type'][] : PASTED_TYPES).map((value) => ({ value, label: types[value] }))
const codeOptions = computed(() => [...create.value!.columns.filter((c) => c.at !== null).map((c) => ({ value: String(c.at), label: work.value.pasted!.titles[c.at!] || c.name })), { value: '', label: 'Tự đánh số 1, 2, 3…' }])

const found = computed(() => {
  const b = built.value
  if (!b?.sheet) return null
  return check({ ...b.definition, rows: [], links: [], teams: teams.value }, b.sheet, b.places.map((_, i) => i))
})
// The cells in the places of the pasted sheet, where they are corrected.
const rows = computed(() => found.value?.rows.map((r) => (r.cells ? { ...r, cells: Object.fromEntries(Object.entries(r.cells).map(([at, e]) => [built.value!.places[Number(at)]!, e])) } : r)) ?? [])
const good = computed(() => rows.value.filter((r) => !r.errors.length).length)
const bad = computed(() => rows.value.length - good.value)
const hints = computed(() => rows.value.flatMap((r) => (r.hints ?? []).map((h) => `Dòng ${r.row}. ${h}`)))
const wrongIn = (c: NewColumn) => rows.value.filter((r) => r.cells?.[c.at ?? -2]).length
const names = computed(() => { const out: string[] = []; for (const c of create.value?.columns ?? []) if (c.at !== null) out[c.at] = isCode(c) ? 'Mã' : c.name; return out })
function fix(row: number, at: number, value: string) {
  const { pasted, watch = {} } = work.value
  const seen = Object.fromEntries(rows.value.filter((r) => r.cells).map((r) => [r.row, [...new Set([...watch[r.row] ?? [], ...Object.keys(r.cells!).map(Number)])]]))
  put({ watch: { ...watch, ...seen, [row]: [...new Set([...watch[row] ?? [], ...seen[row] ?? [], at])] },
    pasted: { ...pasted!, rows: pasted!.rows.map((r) => (r.row === row ? { ...r, cells: pasted!.titles.map((_, i) => (i === at ? value : r.cells[i] ?? '')) } : r)) } })
}

const nameError = (c: NewColumn, i: number) => {
  if (!tried.value || !c.take || isCode(c)) return ''
  const name = c.name.trim().toLowerCase()
  if (!name) return 'Đặt tên cho cột này.'
  if (['mã', 'mã liên kết'].includes(name)) return 'Tên này đã dành cho cột mã. Đặt tên khác.'
  return create.value!.columns.some((o, j) => j < i && o.take && !isCode(o) && o.name.trim().toLowerCase() === name) ? 'Tên này đã có ở cột khác.' : ''
}
const taken = computed(() => create.value?.columns.filter((c) => c.take && !isCode(c)).length ?? 0)
const problem = computed(() => {
  if (!create.value) return ''
  if (!taken.value) return 'Giữ lại ít nhất một cột ngoài cột mã.'
  if (taken.value > MAX_COLUMNS) return `Mỗi sổ có tối đa ${MAX_COLUMNS} cột. Bỏ bớt ${taken.value - MAX_COLUMNS} cột.`
  return create.value.columns.filter((c) => c.take && c.type === 'lifecycle').length > 1 ? 'Mỗi sổ chỉ có một cột Đang dùng / Ngừng dùng.' : ''
})
async function save() {
  tried.value = true
  error.value = ''
  const { definition: wanted, sheet } = built.value!
  const first = create.value!.columns.findIndex((c, i) => nameError(c, i))
  if (first >= 0 || !wanted.name) { await nextTick(); document.getElementById(first >= 0 ? 'column-' + first : 'book-name')?.focus(); return }
  if (problem.value) { error.value = problem.value; return }
  const count = good.value, left = bad.value
  busy.value = true
  try {
    definition(wanted) // the same check as the server's, before anything is made
    let book: Summary
    try { book = await api<Summary>('/registers', { method: 'POST', body: wanted }) } catch (e) {
      if (!isNoAnswer(e)) throw e
      // It may have been made: an empty register of that name that is new since this page opened is this one.
      const found = (await api<Summary[]>('/registers')).find((b) => b.manage && b.name === wanted.name && !b.size && !books.value.some((o) => o.id === b.id))
      if (!found) throw e
      book = found
    }
    if (sheet && count) {
      const text = toText(sheet)
      try { await api('/registers/' + book.id, { method: 'POST', body: { revision: book.revision, action: 'insert', text, confirm: true, good: left > 0 } }) } catch (e) {
        // The register is there without its rows: they wait in its import page.
        kept.set(importOf(book.id), { text })
        kept.delete(NEW)
        toast({ title: `Đã tạo sổ ${wanted.name}, nhưng chưa nhập được các dòng`, message: (e as Error).message, tone: 'bad' })
        return navigate('registerImport', { id: book.id })
      }
    }
    kept.delete(NEW)
    toast({ title: `Đã tạo sổ ${wanted.name}${count ? ` với ${count} dòng` : ''}`, message: 'Chỉ bạn thấy sổ này cho đến khi bạn chia sẻ.' })
    navigate('register', { id: book.id })
  } catch (e) { error.value = (e as ApiError).message } finally { busy.value = false }
}
const cancel = () => { kept.delete(NEW); navigate('registers') }
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader ref="top" :title="create ? 'Kiểm tra cột và đặt tên' : 'Tạo sổ từ bảng Excel'" :back="{ label: 'Sổ dữ liệu', href: routeOf('registers') }"
      :description="!create ? 'Dán bảng bạn đang dùng. Hệ thống nhận ra từng cột, bạn kiểm tra lại rồi đặt tên.' : ''" />
    <UiPanel v-if="!admin"><UiEmpty icon="lock" title="Tài khoản của bạn chưa tạo được sổ" :text="`Trưởng ${t('donVi')} của bạn, hoặc Quản trị ${t('quyTrinh')}, tạo được sổ và chia sẻ cho bạn.`" /></UiPanel>

    <template v-else-if="!create">
      <UiPanel><PasteBox v-model="text" :error="error" /></UiPanel>
      <UiPanel title="Chưa có bảng Excel?" tone="sunken">
        <div class="flex flex-wrap gap-2"><UiButton id="new-empty" @click="empty()">Tạo sổ trống</UiButton><UiButton id="new-equipment" @click="equipment">Dùng mẫu theo dõi thiết bị</UiButton></div>
      </UiPanel>
      <UiActionBar><UiButton @click="cancel">Hủy</UiButton><UiButton id="paste-next" variant="primary" :disabled="!text.trim()" @click="read">Tiếp tục</UiButton></UiActionBar>
    </template>

    <form v-else id="new-register" class="flex flex-col gap-5" novalidate @submit.prevent="save">
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <UiPanel>
        <UiField id="book-name" v-slot="{ attrs }" label="Tên sổ" required :error="tried && !create.name.trim() ? 'Đặt tên cho sổ, ví dụ Thiết bị.' : ''" class="max-w-xl">
          <input id="book-name" v-bind="attrs" :value="create.name" maxlength="80" :class="input" placeholder="Ví dụ: Thiết bị" @input="change({ name: ($event.target as HTMLInputElement).value })">
        </UiField>
      </UiPanel>
      <UiPanel title="Các cột" :description="work.pasted ? 'Mỗi dòng cần một mã riêng, không trùng. Loại của từng cột được đoán từ dữ liệu, bạn xem lại giúp.' : 'Cột Mã luôn có sẵn. Thêm những cột bạn muốn theo dõi.'" flush>
        <div v-if="work.pasted" class="border-b border-ash px-4.5 py-4">
          <UiField id="code-column" label="Cột dùng làm mã" class="max-w-sm" :hint="create.code === null ? 'Các dòng sẽ mang mã 1, 2, 3 theo thứ tự trong bảng.' : ''">
            <UiSelect id="code-column" :model-value="String(create.code ?? '')" :options="codeOptions" @update:model-value="change({ code: $event === '' ? null : Number($event) })" />
          </UiField>
        </div>
        <ul class="divide-y divide-ash">
          <template v-for="(c, i) in create.columns" :key="i">
            <li v-if="!isCode(c)" class="grid items-start gap-3 px-4.5 py-4 sm:grid-cols-2 lg:grid-cols-3">
              <UiField :id="'column-' + i" v-slot="{ attrs }" :label="c.at === null ? `Tên cột ${i + 1}` : 'Tên cột'" :error="nameError(c, i)">
                <input :id="'column-' + i" v-bind="attrs" :value="c.name" maxlength="60" :class="input" :disabled="!c.take" @input="alter(i, { name: ($event.target as HTMLInputElement).value })">
              </UiField>
              <UiField :id="'type-' + i" label="Loại" :error="c.take && wrongIn(c) ? `${wrongIn(c)} ô không đúng loại này.` : ''">
                <UiSelect :id="'type-' + i" :model-value="c.type" :options="typeOptions(c)" :disabled="!c.take" @update:model-value="alter(i, { type: $event as NewColumn['type'], required: false })" />
              </UiField>
              <div class="flex min-w-0 flex-col items-start gap-1.5 sm:max-lg:col-span-2 lg:pt-6">
                <p v-if="c.at !== null" class="max-w-full text-small text-steel wrap-anywhere">{{ samples(c) || 'Cột này trống' }}</p>
                <div class="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <label v-if="c.take && c.type !== 'status' && c.type !== 'lifecycle'" class="flex min-h-8 items-center gap-2 text-body"><input :checked="c.required" type="checkbox" @change="alter(i, { required: ($event.target as HTMLInputElement).checked })">Phải điền</label>
                  <label v-if="c.at !== null" class="flex min-h-8 items-center gap-2 text-body"><input :id="'take-' + i" :checked="!c.take" type="checkbox" @change="alter(i, { take: !($event.target as HTMLInputElement).checked })">Không lấy cột này</label>
                  <UiButton v-else-if="create.columns.length > 1" variant="quiet-danger" :aria-label="`Gỡ cột ${c.name || i + 1}`" @click="change({ columns: create.columns.filter((_, j) => j !== i) })">Gỡ cột</UiButton>
                </div>
              </div>
            </li>
          </template>
        </ul>
        <template v-if="!work.pasted" #footer><UiButton id="add-column" icon="plus" :disabled="create.columns.length >= MAX_COLUMNS" @click="change({ columns: [...create.columns, column()] })">Thêm cột</UiButton></template>
      </UiPanel>
      <UiDisclosure v-if="!work.pasted && books.length" summary="Mỗi dòng thuộc về một dòng của sổ khác" framed :open="!!create.parent">
        <UiField id="book-parent" label="Sổ được liên kết" hint="Ví dụ sổ Sửa chữa: mỗi lần sửa thuộc về một thiết bị trong sổ Thiết bị." class="max-w-xl">
          <UiSelect id="book-parent" :model-value="create.parent ?? ''" :options="[{ value: '', label: 'Không liên kết' }, ...books.map((b) => ({ value: b.id, label: b.name }))]" @update:model-value="change({ parent: String($event) || null })" />
        </UiField>
      </UiDisclosure>
      <UiAlert v-if="hints.length" tone="wait"><p>Có {{ hints.length }} số cần xem lại.</p><p v-for="h in hints.slice(0, 5)" :key="h">{{ h }}</p></UiAlert>
      <RowCheck v-if="work.pasted" :rows="rows" :sheet="work.pasted" :names="names" :team-places="create.columns.flatMap((c) => c.type === 'team' && c.at !== null && !isCode(c) ? [c.at] : [])" :teams="teams" :watched="work.watch ?? {}" :disabled="busy" @fix="fix" />
      <UiActionBar>
        <template v-if="problem || bad" #info>{{ problem || `${bad} dòng lỗi sẽ không được nhập nếu bạn chưa sửa.` }}</template>
        <UiButton :disabled="busy" @click="back">Quay lại</UiButton>
        <UiButton id="create-register" type="submit" form="new-register" variant="primary" :loading="busy">{{ good ? `Tạo sổ với ${good} dòng` : 'Tạo sổ' }}</UiButton>
      </UiActionBar>
    </form>
  </div>
</template>

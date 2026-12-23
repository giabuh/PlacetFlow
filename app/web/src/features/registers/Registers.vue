<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { api } from '../../core/api.ts'
import type { RoleCatalogItem } from '../../layout/nav.ts'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiSelect from '../../ui/UiSelect.vue'
import { input, textarea } from '../../ui/classes.ts'
import { controlled, lifecycle, headers, requiredHeaders, showCell, statusOptions, types, type Definition, type Entry, type Field, type Preview, type Sheet, type Summary } from '../../../../server/registers/model.ts'
import RegisterViews from './RegisterViews.vue'
import RegisterHub from './RegisterHub.vue'
import Inspection from './Inspection.vue'
import RegisterWorkflows from './RegisterWorkflows.vue'

defineProps<{ admin: boolean; roles: RoleCatalogItem[]; user: string }>()
const field = (name = '', type: Field['type'] = 'text', required = false): Field => ({ name, type, required })
const blank = (): Definition => ({ name: '', fields: [field()], parent: null })
const equipment = (): Definition => ({ name: 'Thiết bị', parent: null, fields: [
  field('Đội phụ trách', 'text', true), field('Ngày kiểm tra', 'date', true), field('Ghi chú'), field('Tình trạng', 'lifecycle'),
] })
const books = ref<Summary[]>([])
const sheet = ref<Sheet>()
const draft = ref(blank())
const busy = ref(false)
const error = ref('')
const message = ref('')
const modal = ref<'create' | 'import' | 'add' | 'edit' | 'share' | ''>('')
const text = ref('')
const paste = ref<HTMLTextAreaElement>()
const filePicker = ref<HTMLInputElement>()
const filename = ref('')
const check = ref<Preview>()
const preview = computed(() => check.value?.rows ?? [])
// The columns of the register that the sheet does not have by name, and the places in the sheet that nothing uses. The person
// points one at the other; that holds as long as the header line does.
const unmatched = ref<{ columns: number[]; places: number[] }>({ columns: [], places: [] })
const columns = ref<Preview['columns']>()
watch(() => text.value.split('\n', 1)[0], () => { unmatched.value = { columns: [], places: [] }; columns.value = undefined })
const place = (i: number) => (columns.value ?? check.value?.columns)?.[i] ?? null
const mustHave = (i: number) => requiredHeaders(sheet.value!)[i]
const sheetColumn = (at: number) => check.value?.titles[at] || 'Cột ' + (at + 1)
const quoted = (list: string[]) => list.map(name => '“' + name + '”').join(', ')
const missing = (required: boolean) => unmatched.value.columns.filter(i => place(i) === null && mustHave(i) === required).map(i => headers(sheet.value!)[i])
const offered = (i: number) => unmatched.value.places.filter(at => at === place(i) || !columns.value?.includes(at))
function point(i: number, at: string) {
  columns.value = check.value!.columns.map((_, j) => j === i ? at === '' ? null : Number(at) : place(j))
  check.value = { ...check.value!, rows: [] }
}
const single = ref<string[]>([])
const writable = computed(() => sheet.value?.fields.filter(f => !controlled(f)) ?? [])
function addRow() {
  const s = sheet.value!
  const csv = (row: string[]) => row.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')
  text.value = csv(headers(s)) + '\n' + csv(single.value)
  modal.value = 'import'
  write()
}
const doubtful = computed(() => preview.value.filter(r => r.hints).length)
const invalid = computed(() => preview.value.filter(r => r.errors.length).length)
const selected = ref<{ row: Entry; column: number; field: Field }>()
const value = ref('')
const reason = ref('')
const reader = ref<string | null>(null)
const editor = ref<string | null>(null)
const retiring = computed(() => selected.value?.field.type === 'lifecycle')
const retirementLabel = computed(() => !sheet.value?.manage ? 'Gửi yêu cầu ngừng sử dụng'
  : value.value === 'decline-retirement' ? 'Từ chối yêu cầu' : value.value === 'approve-retirement' ? 'Duyệt ngừng sử dụng' : 'Xác nhận quyết định')
const locked = computed(() => selected.value?.field.type === 'status')
const hint = computed(() => sheet.value ? headers(sheet.value).join('\t') : '')
const endpoint = (id: string) => '/registers/' + id
async function perform(fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = message.value = ''
  try { await fn() }
  catch (e) { error.value = (e as Error).message }
  finally { busy.value = false }
}
async function load(id?: string) {
  sheet.value = undefined
  books.value = await api<Summary[]>('/registers')
  const target = books.value.find(b => b.id === id) ?? books.value[0]
  if (target) sheet.value = await api<Sheet>(endpoint(target.id))
}
onMounted(() => perform(() => load()))
function open(mode: typeof modal.value) {
  error.value = message.value = ''
  modal.value = mode
  if (mode === 'create') draft.value = blank()
  if (mode === 'add' || mode === 'import') { filename.value = ''; text.value = ''; check.value = undefined }
  if (mode === 'add') single.value = headers(sheet.value!).map(() => '')
  if (mode === 'share') { reader.value = sheet.value?.reader ?? null; editor.value = sheet.value?.editor ?? null }
}
function edit(row: Entry, column: number) {
  const f = sheet.value!.fields[column]
  selected.value = { row, column, field: f }
  value.value = controlled(f) ? '' : f.type === 'number' ? showCell(f, row.fields[column]) : String(row.fields[column])
  reason.value = ''
  open('edit')
}
function create() {
  perform(async () => {
    const book = await api<Summary>('/registers', { method: 'POST', body: draft.value })
    open('')
    await load(book.id)
    message.value = 'Đã tạo sổ riêng. Bạn có thể nhập dữ liệu trước khi chia sẻ.'
  })
}
function write() {
  const s = sheet.value!
  const mode = modal.value
  if (mode === 'import' && invalid.value) {
    paste.value?.focus()
    paste.value?.scrollIntoView({ block: 'center' })
    return
  }
  const selection = selected.value
  const action = mode === 'import' ? preview.value.length ? 'insert' : 'preview'
    : mode === 'share' ? 'share' : retiring.value ? s.manage ? value.value : 'request-retirement' : locked.value ? 'confirm' : 'edit'
  if (!action) { error.value = 'Chọn quyết định trước khi xác nhận.'; return }
  const data = mode === 'import' ? { text: text.value, columns: columns.value, confirm: action === 'insert' }
    : mode === 'share' ? { reader: reader.value, editor: editor.value }
    : retiring.value ? { id: selection!.row.id, column: selection!.column, reason: reason.value, confirm: true }
    : { id: selection!.row.id, column: selection!.column, value: value.value, reason: reason.value, confirm: action === 'confirm' }
  perform(async () => {
    const result = await api<Preview>(endpoint(s.id), { method: 'POST', body: { revision: s.revision, action, ...data } })
    if (action === 'preview') {
      check.value = result
      if (!columns.value) unmatched.value = { columns: result.columns.flatMap((at, i) => at === null ? [i] : []), places: result.ignored }
      return
    }
    open('')
    try { sheet.value = await api<Sheet>(endpoint(s.id)) }
    catch { sheet.value = undefined; throw new Error('Đã lưu. Tải lại sổ để xem dữ liệu mới nhất.') }
    message.value = mode === 'import' ? 'Đã nhập ' + preview.value.length + ' dòng.' : mode === 'share' ? 'Đã cập nhật quyền truy cập.' : 'Đã lưu thay đổi.'
  })
}
async function fileInput(e: Event) {
  const picker = e.target as HTMLInputElement
  const file = picker.files?.[0]
  if (!file) return
  picker.value = ''
  filename.value = file.name
  await perform(async () => {
    check.value = undefined
    text.value = ''
    if (file.size > 1000000) throw new Error('Tệp vượt quá 1 MB.')
    text.value = await file.text()
  })
}
</script>

<template>
  <div class="min-w-0 space-y-4">
    <div v-if="books.length || error" class="flex flex-wrap items-center gap-2">
      <select v-if="books.length" aria-label="Sổ đang mở" :class="input" class="max-w-xs" :value="sheet?.id" :disabled="busy"
        @change="perform(() => load(($event.target as HTMLSelectElement).value))">
        <option v-for="b in books" :key="b.id" :value="b.id">{{ b.name }}</option>
      </select>
      <UiButton v-if="sheet?.edit" :variant="sheet.rows.length ? 'primary' : 'secondary'" :disabled="busy" @click="open('add')">Thêm dòng</UiButton>
      <UiButton v-if="sheet?.edit && sheet.rows.length" :disabled="busy" @click="open('import')">Nhập dữ liệu</UiButton>
      <UiButton variant="quiet" :disabled="busy" @click="perform(() => load(sheet?.id))">Tải lại sổ</UiButton>
    </div>
    <UiAlert v-if="error && !modal" tone="error" role="alert">{{ error }}</UiAlert>
    <p v-if="message" role="status" class="text-body text-steel">{{ message }}</p>
    <p v-if="busy && !sheet" role="status">Đang tải sổ…</p>
    <section v-else-if="!sheet && !error" class="space-y-4 rounded-card border border-ash bg-canvas p-6">
      <h2 class="text-title font-semibold">{{ admin ? 'Tạo sổ dữ liệu đầu tiên' : 'Bạn chưa được chia sẻ sổ nào' }}</h2>
      <p class="max-w-prose text-body text-steel">{{ admin ? 'Chọn các cột cần theo dõi, sau đó dán bảng tính hoặc nhập tệp CSV. Chỉ bạn thấy sổ cho đến khi phân quyền.' : 'Liên hệ quản trị viên để được cấp quyền xem hoặc sửa dữ liệu.' }}</p>
      <div v-if="admin" class="flex flex-wrap gap-2">
        <UiButton variant="primary" @click="open('create')">Tạo sổ</UiButton>
        <UiButton @click="open('create'); draft = equipment()">Dùng mẫu thiết bị</UiButton>
      </div>
    </section>
    <template v-if="sheet">
      <p class="text-small text-steel">{{ sheet.manage ? (sheet.reader || sheet.editor ? 'Đã chia sẻ' : 'Sổ riêng') : sheet.edit ? 'Được sửa' : 'Chỉ xem' }} · {{ sheet.rows.length }} dòng · {{ sheet.fields.length + 1 + Number(!!sheet.parent) }} cột</p>
      <Inspection @edit="edit" :key="sheet.id + sheet.revision" :sheet="sheet" />
      <RegisterViews v-if="sheet.rows.length" :key="sheet.id" :sheet="sheet" :user="user" @edit="edit" />
      <section v-else class="space-y-4 rounded-card border border-ash bg-canvas p-5">
        <h2 class="text-title font-semibold wrap-anywhere">{{ sheet.name }}</h2>
        <p class="text-body text-steel wrap-anywhere">{{ headers(sheet).join(' · ') }}</p>
        <p v-if="!sheet.edit">Sổ chưa có dữ liệu.</p>
        <UiButton v-else variant="primary" @click="open('import')">Nhập dữ liệu</UiButton>
      </section>
    </template>
    <div v-if="admin || sheet?.manage" class="flex flex-wrap items-center gap-3 border-t border-ash pt-3">
      <UiButton v-if="admin && books.length" :disabled="busy" @click="open('create')">Tạo sổ</UiButton>
      <UiButton v-if="sheet?.manage" :disabled="busy" @click="open('share')">Phân quyền</UiButton>
    </div>
    <RegisterHub v-if="admin" :sheet="sheet" :key="sheet?.id" @created="id => perform(() => load(id))" />
    <UiDialog v-if="modal === 'create'" open wide title="Tạo sổ dữ liệu" confirm-label="Tạo sổ riêng" :busy="busy" @close="open('')" @confirm="create">
      <UiAlert v-if="error" tone="error" role="alert">{{ error }}</UiAlert>
      <UiButton v-if="books.length && !draft.name && draft.fields.length === 1 && !draft.fields[0].name" variant="quiet" @click="draft = equipment()">Dùng mẫu thiết bị</UiButton>
      <UiField id="book-name" label="Tên sổ" required><input id="book-name" v-model="draft.name" required maxlength="80" :class="input"></UiField>
      <UiField v-if="books.some(b => b.manage)" id="book-parent" label="Liên kết mỗi dòng với">
        <select id="book-parent" v-model="draft.parent" :class="input">
          <option :value="null">Không liên kết</option>
          <option v-for="b in books.filter(x => x.manage)" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
      </UiField>
      <p class="text-body text-steel">Mỗi dòng có một mã riêng. {{ draft.parent ? 'Thêm mã liên kết để tra dòng trong sổ đã chọn.' : 'Dùng mã có sẵn như số thiết bị hoặc số hợp đồng.' }}</p>
      <div v-for="(f,i) in draft.fields" :key="i" class="grid items-end gap-2 border-t border-ash pt-3 sm:grid-cols-2">
        <UiField :id="'column-'+i" :label="'Tên cột ' + (i+1)" required><input :id="'column-'+i" v-model="f.name" :class="input" required maxlength="60"></UiField>
        <UiField :id="'type-'+i" label="Kiểu dữ liệu">
          <select :id="'type-'+i" v-model="f.type" :class="input"><option v-for="(label,kind) in types" :key="kind" :value="kind">{{ label }}</option></select>
        </UiField>
        <label v-if="!controlled(f)" class="flex items-center gap-2 text-body"><input v-model="f.required" type="checkbox"> Bắt buộc</label>
        <span v-else class="text-small text-steel">Chỉ chủ sổ được đổi trạng thái và phải ghi lý do.</span>
        <UiButton v-if="draft.fields.length > 1" variant="quiet-danger" class="justify-self-end" :aria-label="'Xóa cột ' + (i+1)" @click="draft.fields.splice(i,1)">Xóa cột</UiButton>
      </div>
      <UiButton :disabled="draft.fields.length >= 20" @click="draft.fields.push(field())">Thêm cột</UiButton>
    </UiDialog>
    <UiDialog v-if="modal === 'add' && sheet" open :title="'Thêm dòng vào ' + sheet.name" confirm-label="Xem trước" :busy="busy" @close="open('')" @confirm="addRow">
      <UiField id="row-code" label="Mã" required>
        <input id="row-code" v-model="single[0]" required maxlength="80" :class="input">
      </UiField>
      <UiField v-if="sheet.parent" id="row-link" label="Mã liên kết" required>
        <select id="row-link" v-model="single[1]" required :class="input">
          <option value="" disabled>{{ sheet.links.length ? 'Chọn mã' : 'Chưa có dòng được phép liên kết' }}</option>
          <option v-for="link in sheet.links" :key="link.id">{{ link.code }}</option>
        </select>
      </UiField>
      <UiField v-for="(f,i) in writable" :id="'row-field-' + i" :key="f.name" :label="f.name" :required="f.required">
        <input :id="'row-field-' + i" v-model="single[i + (sheet.parent ? 2 : 1)]" :type="f.type === 'number' ? 'text' : f.type" :inputmode="f.type === 'number' ? 'decimal' : undefined" :required="f.required" maxlength="500" :class="input">
      </UiField>
    </UiDialog>
    <UiDialog v-if="modal === 'import' && sheet" open wide :title="'Nhập dữ liệu vào ' + sheet.name" :busy="busy"
      :confirm-label="invalid ? 'Sửa dữ liệu' : preview.length ? 'Nhập ' + preview.length + ' dòng' : 'Xem trước'" :confirm-disabled="!text.trim()" @close="open('')" @confirm="write">
      <UiAlert v-if="error" tone="error" role="alert">{{ error }}</UiAlert>
      <fieldset :disabled="busy" class="min-w-0 space-y-3">
        <p class="text-body text-steel">Dán cả hàng tiêu đề từ Excel hoặc chọn tệp CSV. Mỗi lần nhập tối đa 500 dòng. Cột được nhận theo tên, thứ tự nào cũng được. Viết số như 1.200.000 hoặc 1,5 và ngày như 31/12/2026.</p>
        <p class="text-body font-semibold wrap-anywhere">{{ headers(sheet).join(' · ') }}</p>
        <div class="flex flex-wrap items-center gap-3">
          <input ref="filePicker" type="file" accept=".csv,.tsv,text/csv" hidden @change="fileInput">
          <UiButton size="sm" @click="filePicker?.click()">Chọn tệp CSV hoặc TSV</UiButton>
          <span v-if="filename" class="text-small text-steel wrap-anywhere">{{ filename }}</span>
          <UiButton v-if="!text" variant="quiet" @click="text = hint + '\n'">Chèn hàng tiêu đề</UiButton>
        </div>
        <UiField id="paste" label="Dán hoặc sửa dữ liệu tại đây">
          <textarea id="paste" ref="paste" v-model="text" :class="textarea" rows="4" spellcheck="false" @input="check = undefined; error = ''"></textarea>
        </UiField>
        <p v-if="text && !check" role="status" class="text-small text-steel">Đã nhận dữ liệu. Chọn “Xem trước” để kiểm tra từng dòng.</p>
      </fieldset>
      <template v-if="check">
        <UiAlert v-if="missing(true).length" tone="error">Không thấy cột {{ quoted(missing(true)) }} trong hàng đầu tiên của bảng. {{ check.columns.every(at => at === null)
          ? 'Nếu hàng đầu tiên chưa phải là tên cột, hãy thêm hàng tên cột ở trên cùng. Nếu đã là tên cột, chọn cột tương ứng ở dưới, rồi xem trước lại.'
          : unmatched.places.length ? 'Chọn cột tương ứng ở dưới, rồi xem trước lại.' : 'Thêm cột này vào bảng, rồi xem trước lại.' }}</UiAlert>
        <div v-if="unmatched.columns.length && unmatched.places.length" class="grid gap-3 sm:grid-cols-2">
          <UiField v-for="i in unmatched.columns" :id="'match-' + i" :key="i" :label="quoted([headers(sheet)[i]]) + ' lấy từ cột'" :required="mustHave(i)">
            <UiSelect :id="'match-' + i" :model-value="String(place(i) ?? '')" :required="mustHave(i)" :disabled="busy"
              :options="[{ value: '', label: mustHave(i) ? 'Chọn cột' : 'Không có, để trống' }, ...offered(i).map(at => ({ value: String(at), label: sheetColumn(at) }))]" @update:model-value="point(i, $event)" />
          </UiField>
        </div>
        <p v-else-if="preview.length && missing(false).length" class="text-body wrap-anywhere">Bảng không có cột {{ quoted(missing(false)) }} nên các ô đó để trống.</p>
        <p v-if="preview.length && check.ignored.length" class="text-body wrap-anywhere">Không nhập cột {{ quoted(check.ignored.map(sheetColumn)) }} vì sổ không có cột này.</p>
      </template>
      <template v-if="preview.length">
        <p role="status" class="text-body font-semibold" :class="!!invalid && 'text-red-deep'">{{ invalid ? invalid + ' dòng cần sửa. Chưa nhập dòng nào.' : preview.length + ' dòng hợp lệ. Kiểm tra trước khi nhập.' }}</p>
        <p v-if="invalid" class="text-body text-steel">Chọn “Sửa dữ liệu” để quay lại bảng nhập. Với mã trùng, đổi mã hoặc xóa dòng thừa. Sửa các ô báo lỗi rồi chọn “Xem trước” lần nữa.</p>
        <p v-if="doubtful" class="text-body text-amber">{{ doubtful }} dòng có số cần xem lại trước khi nhập. Xem ở cột Kiểm tra.</p>
        <div class="overflow-auto">
          <table class="w-full text-left text-small">
            <thead><tr><th class="p-2">Dòng</th><th class="p-2">Kiểm tra</th><th v-for="h in headers(sheet)" :key="h" class="p-2">{{ h }}</th></tr></thead>
            <tbody><tr v-for="r in preview" :key="r.row" class="border-t border-ash">
              <td class="p-2">{{ r.row }}</td><td class="min-w-32 p-2" :class="!!r.errors.length && 'text-red-deep'">{{ r.errors.join(' · ') || 'Hợp lệ' }}<p v-for="hint in r.hints" :key="hint" class="text-amber">{{ hint }}</p></td>
              <td class="p-2">{{ r.data.code }}</td><td v-if="sheet.parent" class="p-2">{{ sheet.links.find(l => l.id === r.data.linked)?.code }}</td>
              <template v-for="(v,i) in r.data.fields" :key="i"><td v-if="!controlled(sheet.fields[i])" class="p-2">{{ showCell(sheet.fields[i], v) }}</td></template>
            </tr></tbody>
          </table>
        </div>
      </template>
    </UiDialog>
    <UiDialog v-if="modal === 'edit' && selected" open :title="selected.row.code + ' · ' + selected.field.name"
      :confirm-label="retiring ? retirementLabel : locked ? 'Xác nhận thay đổi' : 'Lưu thay đổi'" :busy="busy" @close="open('')" @confirm="write">
      <UiAlert v-if="error" tone="error" role="alert">{{ error }}</UiAlert>
      <template v-if="retiring">
        <template v-if="sheet?.manage">
          <p class="wrap-anywhere">Lý do yêu cầu · {{ selected.row.retirement_reason }}</p>
          <UiField id="asset-decision" label="Quyết định" required>
            <select id="asset-decision" v-model="value" :class="input" required>
              <option value="" disabled>Chọn quyết định</option>
              <option value="approve-retirement">Duyệt ngừng sử dụng</option>
              <option value="decline-retirement">Từ chối và tiếp tục sử dụng</option>
            </select>
          </UiField>
          <p v-if="value === 'approve-retirement'" class="text-body text-steel">Sau khi duyệt, thiết bị vẫn nằm trong sổ và không thể chuyển về trạng thái đang sử dụng.</p>
        </template>
        <p v-else>Thiết bị sẽ chuyển sang “{{ lifecycle.pending }}”. Chủ sổ quyết định có ngừng sử dụng hay không.</p>
        <UiField id="asset-reason" :label="sheet?.manage ? 'Lý do quyết định' : 'Lý do ngừng sử dụng'" required>
          <input id="asset-reason" v-model="reason" required maxlength="250" :class="input">
        </UiField>
      </template>
      <template v-else-if="locked">
        <p>Hiện tại · {{ selected.row.fields[selected.column] }}</p>
        <UiField id="new-status" label="Trạng thái mới" required><select id="new-status" v-model="value" :class="input" required>
          <option value="" disabled>Chọn trạng thái</option>
          <option v-for="s in statusOptions.filter(s => s !== selected?.row.fields[selected.column])" :key="s">{{ s }}</option>
        </select></UiField>
        <UiField id="reason" label="Lý do thay đổi" required><input id="reason" v-model="reason" required maxlength="250" :class="input"></UiField>
      </template>
      <UiField v-else id="edit-value" :label="selected.field.name" :required="selected.field.required">
        <textarea v-if="selected.field.type === 'text'" id="edit-value" v-model="value" rows="3" maxlength="500" :class="textarea" :required="selected.field.required"></textarea>
        <input v-else id="edit-value" v-model="value" :class="input" :type="selected.field.type === 'number' ? 'text' : selected.field.type" :inputmode="selected.field.type === 'number' ? 'decimal' : undefined" maxlength="500" :required="selected.field.required">
      </UiField>
    </UiDialog>
    <UiDialog v-if="modal === 'share'" open title="Phân quyền cho sổ" confirm-label="Lưu quyền" :busy="busy" @close="open('')" @confirm="write">
      <UiAlert v-if="error" tone="error" role="alert">{{ error }}</UiAlert>
      <p class="text-body text-steel">Nhóm được sửa có thể nhập và cập nhật dữ liệu. Chỉ chủ sổ có thể đổi trạng thái có kiểm soát. Bỏ cả hai nhóm để chuyển về sổ riêng.</p>
      <UiField id="reader" label="Nhóm chỉ xem"><select id="reader" v-model="reader" :class="input">
        <option :value="null">Không cấp quyền</option><option v-for="r in roles" :key="r.ma" :value="r.ma">{{ r.ten || r.ma }}</option>
      </select></UiField>
      <UiField id="editor" label="Nhóm được sửa"><select id="editor" v-model="editor" :class="input">
        <option :value="null">Không cấp quyền</option><option v-for="r in roles" :key="r.ma" :value="r.ma">{{ r.ten || r.ma }}</option>
      </select></UiField>
      <RegisterWorkflows v-if="sheet" :book="sheet.id" />
    </UiDialog>
  </div>
</template>

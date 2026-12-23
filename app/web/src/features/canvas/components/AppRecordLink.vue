<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Lưu vào sổ dữ liệu": the register each case belongs to, the field that holds its code and what fills the other columns.
     A chosen register is only stored once its code is chosen, because a link without a code is not a valid draft; after that
     every control is one edit. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch, type PropType } from 'vue'
import { controlled } from '../../../../../server/registers/model.ts'
import { t, T } from '../../../core/terms.ts'
import { control } from '../../../ui/classes.ts'
import { plain } from '../../../ui/table.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { workspaceIn } from '../model/app-workspace.ts'
import { bookProblem, codeFields, columnRows, linkIssues, linkTo, MAX_REGISTERS, startFields, unlink, type LinkBook } from '../model/record-link.ts'
import type { CanvasGraph } from '../model/types.ts'
import type { LinkList } from './AppSettings.vue'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  registers: { type: Object as PropType<LinkList<LinkBook>>, required: true },
  readonly: Boolean,
})
const emit = defineEmits(['change', 'retry'])
const SEARCH_FROM = 7

const link = computed(() => workspaceIn(props.graph).record)
const known = computed(() => !props.registers.loading && !props.registers.error)
// The register chosen while its code is not.
const pending = ref('')
const picking = ref(false)
const query = ref('')
watch(link, () => { pending.value = '' })
const bookId = computed(() => pending.value || link.value?.register)
const book = computed(() => props.registers.items.find((b) => b.id === bookId.value))
const issues = computed(() => (pending.value ? { columns: {} } : linkIssues(props.graph, known.value ? book.value ?? null : undefined)))
const rows = computed(() => (book.value ? columnRows(props.graph, book.value, pending.value ? linkTo(props.graph, book.value, '').record!.columns : undefined) : []))
const controlledNames = computed(() => (book.value?.fields ?? []).filter(controlled).map((f) => f.name))
const masked = computed(() => startFields(props.graph).filter((f) => f.personal && f.required).map((f) => f.name || f.id))

const full = (b: LinkBook) => linkTo(props.graph, b, '').registers.length > MAX_REGISTERS
const why = (b: LinkBook) => bookProblem(b) || (full(b) ? `Ứng dụng đã liên kết ${MAX_REGISTERS} sổ. Bỏ bớt một sổ ở phần Sổ dữ liệu liên kết.` : '')
const found = computed(() => props.registers.items.filter((b) => plain(b.name).includes(plain(query.value.trim())))
  .map((b) => ({ ...b, why: why(b) })).sort((a, b) => Number(!!a.why) - Number(!!b.why)))

// What is stored stays readable when it no longer fits.
const withKept = (options: { id: string; name: string }[], value: string | undefined) => {
  const list = options.map((o) => ({ value: o.id, label: o.name }))
  if (!value || options.some((o) => o.id === value)) return list
  const name = startFields(props.graph).find((f) => f.id === value)?.name
  return [...list, { value, label: (name || value) + ' (không dùng được)', disabled: true }]
}
const codes = computed(() => codeFields(props.graph))
const code = computed(() => (pending.value ? '' : link.value?.code ?? ''))

const focus = async (id: string) => { await nextTick(); document.getElementById(id)?.focus() }
// The section is the last one of a long dialog; what a choice brings up would otherwise be below its edge.
const root = ref<HTMLElement | null>(null)
const toTop = () => nextTick(() => root.value?.scrollIntoView?.({ block: 'start' }))
function pick(b: LinkBook) {
  picking.value = false
  query.value = ''
  if (b.id === link.value?.register) pending.value = ''
  else if (link.value && codes.value.some((c) => c.id === code.value)) emit('change', linkTo(props.graph, b, code.value))
  else pending.value = b.id
  focus('record-code')
  toTop()
}
function startPicking() {
  picking.value = true
  focus(props.registers.items.length >= SEARCH_FROM ? 'record-search' : 'record-cancel')
  toTop()
}
function stopPicking() {
  picking.value = false
  query.value = ''
  focus('record-pick')
}
function setCode(id: string) {
  if (pending.value && book.value) emit('change', linkTo(props.graph, book.value, id))
  else if (link.value) emit('change', { record: { ...link.value, code: id } })
}
function setColumn(index: number, id: string) {
  const { [index]: _, ...columns } = link.value!.columns
  emit('change', { record: { ...link.value!, columns: id ? { ...columns, [index]: id } : columns } })
}
function remove() {
  if (pending.value) pending.value = ''
  else emit('change', unlink(props.graph))
  focus('record-pick')
}
</script>

<template>
  <section id="app-record" ref="root" tabindex="-1" aria-labelledby="record-title" class="flex min-w-0 flex-col gap-3 border-t border-ash pt-4 outline-none">
    <div>
      <h4 id="record-title" class="text-body font-semibold">Lưu {{ t('hoSo') }} vào sổ dữ liệu</h4>
      <p class="mt-1 text-small text-fog">Mỗi {{ t('hoSo') }} gắn với một dòng của sổ. Dòng đó vẫn còn sau khi {{ t('hoSo') }} kết thúc.</p>
    </div>

    <p v-if="registers.loading" class="text-small text-fog" role="status">Đang tải các sổ…</p>
    <UiAlert v-else-if="registers.error" tone="error">
      <p>Chưa tải được danh sách sổ: {{ registers.error }}.<template v-if="link"> Liên kết đang có vẫn được giữ.</template></p>
      <UiButton id="record-retry" class="mt-2" size="sm" @click="emit('retry')">Tải lại</UiButton>
    </UiAlert>

    <div v-if="picking" class="flex min-w-0 flex-col gap-2">
      <input v-if="registers.items.length >= SEARCH_FROM" id="record-search" type="search" :class="control" aria-label="Tìm sổ" placeholder="Tìm sổ" :value="query"
        @input="query = ($event.target as HTMLInputElement).value" @keydown.enter.prevent />
      <ul v-if="found.length" aria-label="Các sổ" class="max-h-72 overflow-y-auto rounded-input border border-smoke py-1">
        <li v-for="b in found" :key="b.id">
          <button :id="`record-book-${b.id}`" type="button" :disabled="!!b.why" class="flex w-full cursor-pointer flex-col gap-0.5 px-3 py-2 text-left enabled:hover:bg-paper disabled:cursor-not-allowed" @click="pick(b)">
            <span class="text-body wrap-anywhere" :class="b.why ? 'text-fog' : 'text-charcoal'">{{ b.name }}<template v-if="b.id === link?.register"> (đang dùng)</template></span>
            <span class="line-clamp-2 text-small text-fog wrap-anywhere">{{ b.why || `${b.fields.length} cột: ${b.fields.map((f) => f.name).join(', ')}` }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="text-small text-fog" role="status">Không có sổ nào khớp “{{ query.trim() }}”.</p>
      <UiButton id="record-cancel" size="sm" class="self-start" @click="stopPicking">Hủy chọn sổ</UiButton>
    </div>

    <template v-else-if="bookId">
      <div class="flex min-w-0 flex-col gap-1.5">
        <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <p class="min-w-0 text-body wrap-anywhere"><span class="text-fog">Sổ: </span><span class="font-medium">{{ book?.name ?? (known ? 'Không mở được' : 'Chưa đọc được tên') }}</span></p>
          <UiButton v-if="!readonly && known" id="record-pick" size="sm" :aria-describedby="issues.register ? 'record-register-error' : undefined" @click="startPicking">Đổi sổ</UiButton>
          <UiButton v-if="!readonly" id="record-remove" variant="link-danger" class="text-small" @click="remove">{{ pending ? 'Thôi liên kết' : 'Bỏ liên kết' }}</UiButton>
        </div>
        <p v-if="issues.register" id="record-register-error" class="text-small text-red-deep">{{ issues.register }}</p>
        <UiAlert v-else-if="book && !book.manage" tone="wait">Bạn không quản lý sổ này. Chủ sổ cần cho phép {{ t('quyTrinh') }} ghi đúng các cột bên dưới, nếu không bản mới sẽ bị từ chối khi {{ t('quyTrinh') }} được đưa vào dùng.</UiAlert>
      </div>

      <UiAlert v-if="pending && !codes.length" tone="wait">Biểu mẫu tạo mới chưa có mục chữ hoặc số nào bắt buộc để làm mã. Thêm một mục như vậy ở phần {{ T('quyTrinh') }} rồi quay lại đây.</UiAlert>
      <UiField v-else id="record-code" v-slot="{ attrs }" label="Mục chứa mã" required :error="issues.code"
        :hint="masked.length ? `Không dùng được mục được che khi lưu: ${masked.join(', ')}.` : 'Mỗi giá trị của mục này là một dòng trong sổ.'">
        <UiSelect id="record-code" v-bind="attrs" compact :invalid="!!issues.code" :disabled="readonly" placeholder="Chọn mục…" :options="withKept(codes, code)" :model-value="code" @update:model-value="setCode(String($event))" />
      </UiField>
      <p v-if="pending && codes.length" class="text-small text-slate" role="status">Chưa lưu. Chọn mục chứa mã để hoàn tất liên kết.</p>

      <template v-if="!pending">
        <div v-if="rows.length" class="grid min-w-0 items-start gap-x-7 gap-y-3 md:grid-cols-2" role="group" aria-label="Dữ liệu ghi vào các cột">
          <template v-for="r in rows" :key="r.index">
            <div v-if="r.stale" class="flex min-w-0 flex-col items-start gap-1.5">
              <p class="text-small font-medium wrap-anywhere">{{ r.name }}</p>
              <p class="text-small text-red-deep">{{ issues.columns[r.index] }}</p>
              <UiButton v-if="!readonly" :id="`record-drop-${r.index}`" size="sm" @click="setColumn(r.index, '')">Bỏ cột này</UiButton>
            </div>
            <UiField v-else :id="`record-column-${r.index}`" v-slot="{ attrs }" :label="`Cột “${r.name}”`" :required="r.required" :error="issues.columns[r.index]"
              :hint="r.options.length ? r.type : `${r.type}. Biểu mẫu tạo mới chưa có mục ${r.required ? 'bắt buộc ' : ''}nào hợp với cột này.`">
              <UiSelect :id="`record-column-${r.index}`" v-bind="attrs" compact :invalid="!!issues.columns[r.index]" :disabled="readonly || (!r.options.length && !r.value)" :placeholder="r.required ? 'Chọn mục…' : 'Không ghi'"
                :options="[...(r.required && !r.value ? [] : [{ value: '', label: 'Không ghi' }]), ...withKept(r.options, r.value)]" :model-value="r.value" @update:model-value="setColumn(r.index, String($event))" />
            </UiField>
          </template>
        </div>
        <p v-for="(message, index) in book ? {} : issues.columns" :key="index" class="text-small text-red-deep">Cột thứ {{ Number(index) + 1 }}: {{ message }}</p>
        <p v-if="controlledNames.length" class="text-small text-fog wrap-anywhere">Không ghi từ {{ t('hoSo') }}: {{ controlledNames.join(', ') }}. Các cột này chỉ đổi qua thao tác xác nhận trong sổ.</p>
      </template>

      <div class="rounded-button bg-paper px-3.5 py-3 text-small text-slate">
        <p class="font-medium text-charcoal">Khi có {{ t('hoSo') }} mới</p>
        <ul class="mt-1 list-disc pl-5">
          <li>Mỗi mã có một dòng. Gửi lại cùng mã không tạo dòng thứ hai.</li>
          <li>Giá trị đang có trong sổ không bị ghi đè.</li>
        </ul>
      </div>
    </template>

    <template v-else-if="known">
      <template v-if="!registers.items.length">
        <p class="text-small text-slate">Chưa có sổ dữ liệu nào. Tạo sổ ở <a id="record-new" href="#/so-du-lieu" target="_blank" rel="noopener" class="text-blue underline underline-offset-2">trang Sổ dữ liệu</a> (mở ở thẻ mới), rồi tải lại danh sách.</p>
        <UiButton id="record-retry" size="sm" class="self-start" @click="emit('retry')">Tải lại danh sách</UiButton>
      </template>
      <UiButton v-else-if="!readonly" id="record-pick" class="self-start" @click="startPicking">Chọn sổ</UiButton>
      <p v-else class="text-small text-slate">Chưa liên kết sổ nào.</p>
    </template>
  </section>
</template>

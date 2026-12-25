<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The sources of the organization, for the system administrator: each with what it is about and what can be done with it, the CSV links that
     are read by themselves, and the form that says what a source means (YNghiaCot.vue), proposed first and corrected by hand. The head of
     the unit that keeps the source confirms it before anybody sees it. -->
<script setup lang="ts">
import { ref, computed, inject, nextTick, type PropType } from 'vue'
import type { AdminLienThongNguonResponse, ColumnShapes, CsvAddResponse, CsvRefreshResponse, MappingGoiYResponse, NguonNgoaiListItem } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { shortDateTime, number } from '../../core/format.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import { config, t, T } from '../../core/terms.ts'
import { KEY, sourceState, formOf, formGap, type SourceForm, type SourceFormInput } from './ban-do.ts'
import YNghiaCot from './YNghiaCot.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiMenu from '../../ui/UiMenu.vue'
import UiRow from '../../ui/UiRow.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'

type RegistrySource = AdminLienThongNguonResponse['sources'][number]
type RegistryProp = Omit<AdminLienThongNguonResponse, 'tuDien' | 'links'> & { links?: NguonNgoaiListItem[] }
type CsvLinkDraft = { ten: string; phong_ban: string; url: string; token: string }
type MasterDraft = { source: RegistrySource; goc: string[] }

const props = defineProps({ records: Object as PropType<Record<string, number>>, registry: { type: Object as PropType<RegistryProp>, required: true }, busy: String, start: [Object, Boolean] as PropType<SourceFormInput | boolean | null> })
const emit = defineEmits(['changed'])
const run = inject(RUN)!

const unitName = (code: string | null | undefined) => props.registry.units.find((u) => u.code === code)?.name ?? code
const conceptLabel = (value: string) => props.registry.concepts[String(value).split('.')[0]]?.concepts.find((c) => c.value === value)?.label ?? value

// The meaning of each column on one line, the one that tells the rows apart first.
function columnsText(s: RegistrySource): string {
  const keyLabel = props.registry.candidates.find((c) => c.view === s.view)?.columns.find((c) => c.name === s[KEY])?.label
    ?? (s.khai_niem?.[s[KEY]] ? conceptLabel(s.khai_niem[s[KEY]]) : '')
  const others = Object.entries(s.khai_niem ?? {}).filter(([col]) => col !== s[KEY]).map(([, v]) => conceptLabel(v))
  return [...(keyLabel ? [keyLabel] : []), ...others].join(', ')
}
const metaOf = (s: RegistrySource) => [s.phong_ban, props.records?.[s.view] != null && `${number(props.records[s.view], 0)} dòng`, columnsText(s) && `Gồm: ${columnsText(s)}`].filter(Boolean).join(' · ')
const menu = (s: RegistrySource) => [...s.trang_thai === 'hoat-dong' ? [{ id: 'goc', label: 'Khi các phòng ghi khác nhau' }] : [], { id: 'bo', label: 'Ngừng dùng nguồn này', danger: true }]

// --- CSV links: added here, then registered like any catalog view ---
const adding = ref<CsvLinkDraft | null>(null) // { ten, phong_ban, url, token }
const addError = ref('')
const openAdd = () => { adding.value = { ten: '', phong_ban: '', url: '', token: '' }; addError.value = '' }
const addLink = () => run('Đang đọc link…', async () => {
  addError.value = ''
  let added: CsvAddResponse
  try {
    added = await api<CsvAddResponse>('/admin/lien-thong/csv', { method: 'POST', body: adding.value })
  } catch (e) {
    addError.value = (e as Error).message
    return
  }
  toast({ title: `Đã đọc ${number(added.rows, 0)} dòng của ${adding.value!.ten}`, message: 'Bấm “Dùng thêm một nguồn” và chọn nguồn này để cho biết từng cột ghi gì.' })
  adding.value = null
  emit('changed')
})
const refresh = (link: NguonNgoaiListItem) => run('Đang đọc lại…', async () => {
  const answer = await api<CsvRefreshResponse>(`/admin/lien-thong/csv/${encodeURIComponent(link.slug)}/lam-moi`, { method: 'POST', body: {} })
  toast(answer.error ? { title: `Không đọc được ${link.ten}`, message: `${answer.error}. Dữ liệu lần đọc trước được giữ nguyên.`, tone: 'bad' }
    : { title: `Đã đọc lại ${number(answer.rows, 0)} dòng của ${link.ten}` })
  emit('changed')
})

// --- register, or send a waiting or returned registration again ---
const form = ref<SourceForm | null>(null)
const resend = ref(false)
const shapes = ref<ColumnShapes>({})
const formError = ref('')
const candidate = computed(() => props.registry.candidates.find((c) => c.view === form.value?.view) ?? null)
const viewOptions = computed(() => [{ value: '', label: 'Chọn một nguồn', disabled: true }, ...props.registry.candidates.map((c) => ({ value: c.view, label: `${c.nhan} · ${c.phong_ban}${c.ca_nhan ? ' · dữ liệu cá nhân' : ''}` }))])
const unitOptions = computed(() => [{ value: '', label: `Chọn ${t('donVi')}`, disabled: true }, ...props.registry.units.map((u) => ({ value: u.code, label: `${u.name}${u.coTruong ? '' : ' (chưa có trưởng, chưa chọn được)'}`, disabled: !u.coTruong }))])
const gap = computed(() => (form.value ? formGap(form.value) : ''))

function openForm(source: SourceFormInput | null = null) {
  resend.value = !!source?.trang_thai
  form.value = formOf(source?.view ?? '', source)
  shapes.value = {}
  formError.value = ''
  nextTick(() => { const at = globalThis.document?.getElementById('form-nguon'); at?.scrollIntoView?.({ block: 'start' }); globalThis.document?.getElementById('lt-view')?.focus({ preventScroll: true }) })
}
// A source given as `start` opens the form on it at once, `true` an empty one (the page's tests; a screen opens it with a click).
if (props.start) openForm(props.start === true ? null : props.start)
const pick = (view: string) => { form.value = formOf(view, null); shapes.value = {}; formError.value = '' }
const patch = (fields: Partial<SourceForm>) => { form.value = { ...form.value!, ...fields } }

// The proposal fills the form; nothing is saved until the form is sent.
const propose = () => run('Đang đề xuất…', async () => {
  formError.value = ''
  try {
    const answer = await api<MappingGoiYResponse>('/admin/lien-thong/goi-y', { method: 'POST', body: { view: form.value!.view } })
    form.value = formOf(form.value!.view, answer)
    shapes.value = answer.shapes ?? {}
  } catch (e) {
    formError.value = (e as Error).message
  }
})

const send = () => run('Đang gửi…', async () => {
  formError.value = ''
  try {
    await api('/admin/lien-thong/nguon', { method: 'POST', body: form.value })
  } catch (e) {
    formError.value = (e as Error).message
    return
  }
  toast({ title: `Đã gửi ${unitName(form.value!.don_vi)} xác nhận`, message: 'Nguồn dùng được sau khi trưởng phòng xác nhận.' })
  form.value = null
  emit('changed')
})

// --- the master values of an active source (no confirmation: spec 2, C3) ---
const master = ref<MasterDraft | null>(null) // { source, goc }
const masterError = ref('')
const openMaster = (source: RegistrySource) => { master.value = { source, goc: [...(source.goc ?? [])] }; masterError.value = '' }
const toggleOwn = (value: string, on: boolean) => { master.value!.goc = on ? [...master.value!.goc, value] : master.value!.goc.filter((g) => g !== value) }
const saveMaster = () => run('Đang lưu…', async () => {
  masterError.value = ''
  try {
    await api(`/admin/lien-thong/nguon/${encodeURIComponent(master.value!.source.view)}`, { method: 'PATCH', body: { goc: master.value!.goc } })
  } catch (e) {
    masterError.value = (e as Error).message
    return
  }
  master.value = null
  toast({ title: 'Đã lưu' })
  emit('changed')
})

// --- undo a registration ---
const removing = ref<RegistrySource | null>(null)
const remove = () => run('Đang lưu…', async () => {
  const source = removing.value!
  try {
    await api(`/admin/lien-thong/nguon/${encodeURIComponent(source.view)}`, { method: 'DELETE' })
  } catch (e) {
    removing.value = null
    toast({ title: (e as Error).message, tone: 'bad' })
    return
  }
  removing.value = null
  toast({ title: `Đã ngừng dùng ${source.nhan}` })
  emit('changed')
})
</script>

<template>
  <UiPanel flush :title="`Nguồn đang dùng (${registry.sources.length})`">
    <template #actions>
      <UiButton :disabled="!!busy" @click="openAdd">Thêm từ link CSV</UiButton>
      <UiButton v-if="!form" id="them-nguon" variant="primary" icon="plus" :disabled="!!busy || !registry.candidates.length" @click="openForm()">Dùng thêm một nguồn</UiButton>
    </template>
    <p v-if="!registry.sources.length" class="px-4.5 py-6 text-fog">Chưa có nguồn nào.</p>
    <ul v-else class="divide-y divide-ash">
      <UiRow v-for="row in registry.sources" :key="row.view" :title="row.nhan" :meta="metaOf(row)">
        <template v-if="row.trang_thai !== 'hoat-dong'" #status><UiBadge :tone="sourceState(row).tone">{{ sourceState(row).label }}</UiBadge></template>
        <p v-if="row.goc?.length" class="mt-0.5 text-small text-fog">Lấy làm chuẩn khi ghi khác nhau: {{ row.goc.map(conceptLabel).join(', ') }}</p>
        <p v-if="row.returned" class="mt-1 text-small text-steel wrap-anywhere">{{ row.returned.by }}: {{ row.returned.note }}</p>
        <template #action>
          <UiButton v-if="row.trang_thai !== 'hoat-dong'" :disabled="!!busy || !!form" :aria-label="`Sửa và gửi lại ${row.nhan}`" @click="openForm(row)">Sửa và gửi lại</UiButton>
          <UiMenu :label="`Thao tác khác với ${row.nhan}`" :items="menu(row)" :disabled="!!busy || !!form" @pick="(id) => (id === 'goc' ? openMaster(row) : (removing = row))" />
        </template>
      </UiRow>
    </ul>
  </UiPanel>

  <UiPanel v-if="registry.links?.length" flush title="Link CSV" description="Tự đọc lại mỗi 30 phút.">
    <ul class="divide-y divide-ash">
      <UiRow v-for="row in registry.links" :key="row.slug" :title="row.ten" :meta="row.loi ? `${row.loi}. Đang dùng dữ liệu đọc lúc ${shortDateTime(row.docLuc)}.` : `${number(row.soDong ?? 0, 0)} dòng · đọc lúc ${shortDateTime(row.docLuc)}`">
        <template v-if="row.loi" #status><UiBadge tone="bad">Không đọc được từ {{ shortDateTime(row.loiLuc) }}</UiBadge></template>
        <p class="text-small text-fog wrap-anywhere">{{ row.url }}{{ row.coToken ? ' · có mã truy cập' : '' }}</p>
        <template #action><UiButton :disabled="!!busy" :aria-label="`Đọc lại ${row.ten}`" @click="refresh(row)">Đọc lại</UiButton></template>
      </UiRow>
    </ul>
  </UiPanel>

  <UiPanel v-if="form" id="form-nguon" class="scroll-mt-below-topbar" :title="resend ? `Sửa và gửi lại: ${candidate?.nhan ?? form.view}` : 'Dùng thêm một nguồn'"
    :description="`Trưởng ${t('donVi')} giữ dữ liệu đọc phần này rồi xác nhận hoặc trả lại.`">
    <div class="flex flex-col gap-4">
      <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
      <div class="flex flex-wrap items-end gap-3">
        <div class="min-w-0 flex-1">
          <UiField id="lt-view" label="Nguồn" required>
            <UiSelect id="lt-view" :model-value="form.view" :options="viewOptions" :disabled="resend || !!busy" required @update:model-value="pick" />
          </UiField>
        </div>
        <UiButton :disabled="!form.view || !!busy" @click="propose">{{ config.ai ? 'Điền giúp bằng AI' : 'Điền giúp theo tên cột' }}</UiButton>
      </div>
      <UiAlert v-if="form.ly_do" tone="info">{{ form.nguon === 'ai' ? `AI: ${form.ly_do}` : form.ly_do }} Hãy kiểm tra từng cột trước khi gửi.</UiAlert>
      <template v-if="candidate">
        <UiField id="lt-unit" :label="`${T('donVi')} giữ dữ liệu này`" required :hint="`Trưởng ${t('donVi')} này sẽ xác nhận.`">
          <UiSelect id="lt-unit" :model-value="form.don_vi" :options="unitOptions" required @update:model-value="(v) => patch({ don_vi: v })" />
        </UiField>
        <YNghiaCot v-model="form" :columns="candidate.columns" :concepts="registry.concepts" :shapes="shapes" :disabled="!!busy" />
      </template>
    </div>
    <template #footer>
      <small class="text-small text-fog">{{ gap }}</small>
      <div class="flex flex-wrap gap-2">
        <UiButton :disabled="!!busy" @click="form = null">Đóng</UiButton>
        <UiButton variant="primary" :disabled="!!gap || !!busy" @click="send">Gửi xác nhận</UiButton>
      </div>
    </template>
  </UiPanel>

  <UiDialog :open="!!master" :title="`Khi các phòng ghi khác ${master?.source.nhan ?? ''}`" confirm-label="Lưu" :busy="!!busy"
    description="Giá trị của nguồn này được coi là đúng ở những cột bạn chọn; phòng ghi khác sẽ được nhờ sửa." @close="master = null" @confirm="saveMaster">
    <div v-if="master" class="flex flex-col gap-3">
      <UiAlert v-if="masterError" tone="error">{{ masterError }}</UiAlert>
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-small font-semibold">Lấy nguồn này làm chuẩn cho</legend>
        <label v-for="v in Object.values(master.source.khai_niem ?? {})" :key="v" class="flex items-center gap-2">
          <input type="checkbox" :checked="master.goc.includes(v)" @change="toggleOwn(v, ($event.target as HTMLInputElement).checked)">
          {{ conceptLabel(v) }}
        </label>
      </fieldset>
    </div>
  </UiDialog>

  <UiDialog :open="!!adding" title="Thêm từ link CSV" confirm-label="Đọc và thêm" :busy="!!busy"
    :confirm-disabled="!adding?.ten.trim() || !adding?.phong_ban.trim() || !adding?.url.trim()"
    description="Link phải là HTTPS và đọc được từ Internet. Google Sheets: Tệp › Chia sẻ › Công bố lên web, chọn CSV; ai có link đó đều xem được, nên chỉ dùng cho dữ liệu không nhạy cảm."
    @close="adding = null" @confirm="addLink">
    <div v-if="adding" class="flex flex-col gap-3">
      <UiAlert v-if="addError" tone="error">{{ addError }}</UiAlert>
      <UiField id="csv-ten" label="Tên nguồn" required><input id="csv-ten" v-model="adding.ten" :class="input" maxlength="100" placeholder="Ví dụ: Danh sách xe"></UiField>
      <UiField id="csv-phong-ban" :label="T('phongBan')" required><input id="csv-phong-ban" v-model="adding.phong_ban" :class="input" maxlength="100" placeholder="Ví dụ: Đội xe"></UiField>
      <UiField id="csv-url" label="Link CSV" required><input id="csv-url" v-model="adding.url" :class="input" type="url" inputmode="url" placeholder="https://…"></UiField>
      <UiField id="csv-token" label="Mã truy cập" hint="Không bắt buộc. Gửi kèm dạng Authorization: Bearer; chỉ máy chủ giữ, không hiện lại ở đây."><input id="csv-token" v-model="adding.token" :class="input" type="password" autocomplete="off"></UiField>
    </div>
  </UiDialog>

  <UiDialog :open="!!removing" danger :title="`Ngừng dùng ${removing?.nhan ?? ''}?`" confirm-label="Ngừng dùng" :busy="!!busy"
    :description="`Các chỗ đã ghép và việc đang chờ của nguồn này bị xóa; dữ liệu của ${t('phongBan')} không đổi.`" @close="removing = null" @confirm="remove" />
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The system administrator's part of the integration map (spec 2, C3 and C9): the registered sources as a flat list, each
     opening to its column meanings and actions ("Sửa và gửi lại" for one waiting or returned, the master values of an active
     one, "Bỏ đăng ký"), the CSV links below it when there are any, and "Đăng ký nguồn":
     pick a catalog view, ask the AI, check each column's meaning, the key and the master values, pick the owner, and send it
     for the owner's head to confirm. Nothing reaches the graph before that confirmation. Above it, "Thêm nguồn từ link CSV"
     turns a CSV link into a catalog view (read now, then every 30 minutes), which is then registered like any other. -->
<script setup lang="ts">
import { ref, computed, inject, type PropType } from 'vue'
import type { AdminLienThongNguonResponse, ColumnShapes, CsvAddResponse, CsvRefreshResponse, MappingGoiYResponse, NguonNgoaiListItem } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { shortDateTime, number } from '../../core/format.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import { config, t, T } from '../../core/terms.ts'
import { KEY, sourceState, formOf, setKind, setMeaning, formGap, type SourceForm, type SourceFormInput } from './ban-do.ts'
import { shapeText } from './lien-thong.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiIcon from '../../ui/UiIcon.vue'

type RegistrySource = AdminLienThongNguonResponse['sources'][number]
type RegistryProp = Omit<AdminLienThongNguonResponse, 'tuDien' | 'links'> & { links?: NguonNgoaiListItem[] }
type CsvLinkDraft = { ten: string; phong_ban: string; url: string; token: string }
type MasterDraft = { source: RegistrySource; goc: string[] }

// `onlyForm`: the form alone, for a unit's head registering their own file (DuLieuPhong.vue).
const props = defineProps({ records: Object as PropType<Record<string, number>>, registry: { type: Object as PropType<RegistryProp>, required: true }, busy: String, start: [Object, Boolean] as PropType<SourceFormInput | boolean | null>, onlyForm: Boolean })
const emit = defineEmits(['changed', 'huy'])
const run = inject(RUN)!

const unitName = (code: string | null | undefined) => props.registry.units.find((u) => u.code === code)?.name ?? code
const conceptLabel = (value: string) => props.registry.concepts[String(value).split('.')[0]]?.concepts.find((c) => c.value === value)?.label ?? value

const opened = ref<string | null>(null)
const toggleRow = (view: string) => { opened.value = opened.value === view ? null : view }
// The meaning of each column on one line, the key first: "Mã tài sản (khóa) · Tên · Ngày mua".
function columnsText(s: RegistrySource): string {
  const keyLabel = props.registry.candidates.find((c) => c.view === s.view)?.columns.find((c) => c.name === s[KEY])?.label
    ?? (s.khai_niem?.[s[KEY]] ? conceptLabel(s.khai_niem[s[KEY]]) : '')
  const others = Object.entries(s.khai_niem ?? {}).filter(([col]) => col !== s[KEY]).map(([, v]) => conceptLabel(v))
  return [...(keyLabel ? [`${keyLabel} (khóa)`] : []), ...others].join(' · ')
}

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
  toast({ title: `Đã đọc ${number(added.rows, 0)} dòng của ${adding.value!.ten}`, message: 'Bấm "Đăng ký nguồn" và chọn nguồn này để gán nghĩa cho từng cột.' })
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
const meanings = computed(() => props.registry.concepts[form.value?.thuc_the as string]?.concepts ?? [])
const meaningOptions = computed(() => [{ value: '', label: 'Không dùng' }, ...meanings.value.map((c) => ({ value: c.value, label: c.label }))])
const viewOptions = computed(() => [{ value: '', label: 'Chọn nguồn trong danh mục dữ liệu', disabled: true }, ...props.registry.candidates.map((c) => ({ value: c.view, label: `${c.nhan} · ${c.phong_ban}${c.ca_nhan ? ' · dữ liệu cá nhân' : ''}` }))])
const kindOptions = computed(() => [{ value: '', label: 'Chọn loại', disabled: true }, ...Object.entries(props.registry.concepts).map(([kind, k]) => ({ value: kind, label: k.label }))])
const unitOptions = computed(() => [{ value: '', label: `Chọn ${t('donVi')}`, disabled: true }, ...props.registry.units.map((u) => ({ value: u.code, label: `${u.name}${u.coTruong ? '' : ' (chưa có trưởng)'}`, disabled: !u.coTruong }))])
const keyOptions = computed(() => [{ value: '', label: 'Chọn cột khóa', disabled: true }, ...(candidate.value?.columns ?? []).map((c) => ({ value: c.name, label: `${c.label} (${c.name})` }))])
const gap = computed(() => (form.value ? formGap(form.value) : ''))
const mappingColumns = [
  { key: 'label', label: 'Cột', primary: true },
  { key: 'meaning', label: 'Nghĩa' },
  { key: 'master', label: 'Nguồn gốc' },
  { key: 'shape', label: 'Dạng dữ liệu' },
]

function openForm(source: SourceFormInput | null = null) {
  resend.value = !!source?.trang_thai
  form.value = formOf(source?.view ?? '', source)
  shapes.value = {}
  formError.value = ''
}
// A source given as `start` opens the form on it at once, `true` an empty one (the page's tests; a screen opens it with a click).
if (props.start) openForm(props.start === true ? null : props.start)
const pick = (view: string) => { form.value = formOf(view, null); shapes.value = {}; formError.value = '' }
const patch = (fields: Partial<SourceForm>) => { form.value = { ...form.value!, ...fields } }
const toggleMaster = (value: string, on: boolean) => patch({ goc: on ? [...form.value!.goc, value] : form.value!.goc.filter((g) => g !== value) })

// The proposal fills the form; nothing is saved until "Gửi xác nhận".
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
  toast({ title: `Đã gửi ${unitName(form.value!.don_vi)} xác nhận`, message: 'Nguồn vào đồ thị tri thức sau khi được xác nhận.' })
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
  toast({ title: 'Đã lưu nguồn gốc' })
  emit('changed')
})

// --- undo a registration ---
const removing = ref<RegistrySource | null>(null)
const remove = () => run('Đang bỏ đăng ký…', async () => {
  const source = removing.value!
  try {
    await api(`/admin/lien-thong/nguon/${encodeURIComponent(source.view)}`, { method: 'DELETE' })
  } catch (e) {
    removing.value = null
    toast({ title: (e as Error).message, tone: 'bad' })
    return
  }
  removing.value = null
  toast({ title: `Đã bỏ đăng ký ${source.nhan}`, message: 'Bản đồ cập nhật sau lần đồng bộ tới.' })
  emit('changed')
})
</script>

<template>
  <template v-if="!onlyForm">
  <UiPanel flush :title="`Nguồn dữ liệu · ${registry.sources.length}`">
    <template #actions>
      <UiButton v-if="!form" variant="primary" :disabled="!!busy || !registry.candidates.length" @click="openForm()">Đăng ký nguồn</UiButton>
      <UiButton :disabled="!!busy" @click="openAdd">Thêm nguồn từ link CSV</UiButton>
    </template>
    <p v-if="!registry.sources.length" class="px-4.5 py-4 text-small text-fog">Chưa đăng ký nguồn nào.</p>
    <ul v-else class="divide-y divide-ash">
      <li v-for="row in registry.sources" :key="row.view">
        <button type="button" class="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4.5 py-3 text-left hover:bg-paper-soft"
          :aria-expanded="opened === row.view" :aria-controls="`dk-nguon-${row.view}`" @click="toggleRow(row.view)">
          <span class="min-w-0 font-medium">{{ row.nhan }}</span>
          <span class="min-w-0 text-small text-fog">{{ row.phong_ban }}</span>
          <UiBadge v-if="row.trang_thai !== 'hoat-dong'" :tone="sourceState(row).tone">{{ sourceState(row).label }}</UiBadge>
          <small v-if="row.returned" class="min-w-0 whitespace-normal text-micro text-steel">{{ row.returned.by }}: {{ row.returned.note }}</small>
          <UiBadge v-if="row.goc?.length" tone="current" :title="row.goc.map(conceptLabel).join(', ')">Gốc</UiBadge>
          <span class="ml-auto flex items-center gap-2 text-small text-steel">
            <span v-if="records?.[row.view] != null">{{ number(records[row.view], 0) }} bản ghi</span>
            <UiIcon name="chevron-right" class="transition-transform" :class="opened === row.view && 'rotate-90'" />
          </span>
        </button>
        <div v-show="opened === row.view" :id="`dk-nguon-${row.view}`" class="flex flex-col gap-3 px-4.5 pb-3.5">
          <p class="text-small text-steel">{{ columnsText(row) }}</p>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton v-if="row.trang_thai !== 'hoat-dong'" variant="quiet" :disabled="!!busy || !!form" :aria-label="`Sửa và gửi lại ${row.nhan}`" @click="openForm(row)">Sửa và gửi lại</UiButton>
            <UiButton v-else variant="quiet" :disabled="!!busy" :aria-label="`Đổi nguồn gốc của ${row.nhan}`" @click="openMaster(row)">Đổi nguồn gốc</UiButton>
            <UiButton variant="quiet-danger" :disabled="!!busy || !!form" :aria-label="`Bỏ đăng ký ${row.nhan}`" @click="removing = row">Bỏ đăng ký</UiButton>
          </div>
        </div>
      </li>
    </ul>
    <div v-if="registry.links?.length" class="border-t border-ash">
      <ul class="divide-y divide-ash">
        <li v-for="row in registry.links" :key="row.slug" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4.5 py-3">
          <span class="min-w-0 font-medium">{{ row.ten }}</span>
          <UiBadge v-if="row.loi" tone="bad">Lỗi {{ shortDateTime(row.loiLuc) }}</UiBadge>
          <UiBadge v-else tone="good">{{ number(row.soDong ?? 0, 0) }} dòng</UiBadge>
          <small v-if="row.loi" class="min-w-0 whitespace-normal text-micro text-steel">{{ row.loi }}. Đang dùng dữ liệu đọc lúc {{ shortDateTime(row.docLuc) }}.</small>
          <small v-else class="text-micro text-steel">Đọc lúc {{ shortDateTime(row.docLuc) }}</small>
          <small class="min-w-0 truncate text-micro text-steel" :title="row.url as string | undefined">{{ row.url }}{{ row.coToken ? ' · có token' : '' }}</small>
          <UiButton class="ml-auto" variant="quiet" :disabled="!!busy" :aria-label="`Đọc lại ${row.ten}`" @click="refresh(row)">Làm mới</UiButton>
        </li>
      </ul>
    </div>
  </UiPanel>
  </template>

  <UiPanel v-if="form" :title="resend ? `Sửa và gửi lại: ${candidate?.nhan ?? form.view}` : 'Đăng ký nguồn'"
    :description="`Trưởng ${t('donVi')} sở hữu đọc bảng này rồi xác nhận hoặc trả lại; chỉ tên cột và dạng dữ liệu được gửi, không có giá trị nào.`">
    <div class="flex flex-col gap-4">
      <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
      <div class="flex flex-wrap items-end gap-3">
        <div class="min-w-0 flex-1">
          <UiField id="lt-view" label="Nguồn" required>
            <UiSelect id="lt-view" :model-value="form.view" :options="viewOptions" :disabled="resend || !!busy" required @update:model-value="pick" />
          </UiField>
        </div>
        <UiButton :disabled="!form.view || !!busy" @click="propose">{{ config.ai.forms ? 'Đề xuất bằng AI' : 'Đề xuất theo tên cột' }}</UiButton>
      </div>
      <UiAlert v-if="form.ly_do" tone="info">{{ form.nguon === 'ai' ? `AI: ${form.ly_do}` : form.ly_do }} Hãy kiểm tra từng cột trước khi gửi.</UiAlert>
      <template v-if="candidate">
        <div class="grid gap-3 md:grid-cols-2">
          <UiField id="lt-kind" label="Loại thực thể" required>
            <UiSelect id="lt-kind" :model-value="form.thuc_the" :options="kindOptions" required @update:model-value="(v) => (form = setKind(form as SourceForm, v))" />
          </UiField>
          <UiField id="lt-unit" :label="`${T('donVi')} sở hữu`" required :hint="`Chỉ ${t('donVi')} có trưởng mới xác nhận được.`">
            <UiSelect id="lt-unit" :model-value="form.don_vi" :options="unitOptions" required @update:model-value="(v) => patch({ don_vi: v })" />
          </UiField>
        </div>
        <UiField id="lt-key" label="Cột khóa" required hint="Cột nhận diện mỗi bản ghi của nguồn.">
          <UiSelect id="lt-key" :model-value="form[KEY]" :options="keyOptions" required @update:model-value="(v) => patch({ [KEY]: v })" />
        </UiField>
        <UiTable :columns="mappingColumns" :rows="candidate.columns" row-key="name" :page-size="50" empty="Nguồn này chưa khai báo cột.">
          <template #cell-label="{ row }">
            <span class="font-medium">{{ row.label }}</span> <span class="font-mono text-micro text-fog">{{ row.name }}</span>
            <UiBadge v-if="form[KEY] === row.name" tone="current" class="ml-1">Khóa</UiBadge>
          </template>
          <template #cell-meaning="{ row }">
            <UiSelect :model-value="form.khai_niem[row.name] ?? ''" :options="meaningOptions" :disabled="!form.thuc_the" :aria-label="`Nghĩa của cột ${row.label}`"
              @update:model-value="(v) => (form = setMeaning(form as SourceForm, row.name, v))" />
          </template>
          <template #cell-master="{ row }">
            <input type="checkbox" :disabled="!form.khai_niem[row.name]" :checked="form.goc.includes(form.khai_niem[row.name])"
              :aria-label="`Nguồn này là gốc của cột ${row.label}`" @change="toggleMaster(form.khai_niem[row.name], ($event.target as HTMLInputElement).checked)" />
          </template>
          <template #cell-shape="{ row }">
            <span class="whitespace-normal text-steel">{{ shapes[row.name] ? shapeText(shapes[row.name]) : '—' }}</span>
          </template>
        </UiTable>
      </template>
    </div>
    <template #footer>
      <small class="text-micro text-fog">{{ gap }}</small>
      <div class="flex flex-wrap gap-2">
        <UiButton :disabled="!!busy" @click="form = null; emit('huy')">Hủy</UiButton>
        <UiButton variant="primary" :disabled="!!gap || !!busy" @click="send">Gửi xác nhận</UiButton>
      </div>
    </template>
  </UiPanel>

  <UiDialog :open="!!master" :title="`Nguồn gốc của ${master?.source.nhan ?? ''}`" confirm-label="Lưu" :busy="!!busy"
    description="Khi dữ liệu lệch giữa các nguồn, giá trị của nguồn gốc được coi là đúng. Đổi ở đây không cần xác nhận lại."
    @close="master = null" @confirm="saveMaster">
    <div v-if="master" class="flex flex-col gap-3">
      <UiAlert v-if="masterError" tone="error">{{ masterError }}</UiAlert>
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-small font-medium">Nguồn này là gốc của</legend>
        <label v-for="v in Object.values(master.source.khai_niem ?? {})" :key="v" class="flex items-center gap-2 text-body">
          <input type="checkbox" :checked="master.goc.includes(v)" @change="toggleOwn(v, ($event.target as HTMLInputElement).checked)" />
          {{ conceptLabel(v) }}
        </label>
      </fieldset>
    </div>
  </UiDialog>

  <UiDialog :open="!!adding" title="Thêm nguồn từ link CSV" confirm-label="Đọc và thêm" :busy="!!busy"
    :confirm-disabled="!adding?.ten.trim() || !adding?.phong_ban.trim() || !adding?.url.trim()"
    description="Link phải là HTTPS và đọc được từ Internet. Google Sheets: Tệp → Chia sẻ → Công bố lên web, chọn định dạng CSV; ai có link đó đều xem được, nên chỉ dùng cho dữ liệu không nhạy cảm."
    @close="adding = null" @confirm="addLink">
    <div v-if="adding" class="flex flex-col gap-3">
      <UiAlert v-if="addError" tone="error">{{ addError }}</UiAlert>
      <UiField id="csv-ten" label="Tên nguồn" required>
        <input id="csv-ten" v-model="adding.ten" :class="input" maxlength="100" placeholder="Ví dụ: Danh sách xe" />
      </UiField>
      <UiField id="csv-phong-ban" :label="T('phongBan')" required>
        <input id="csv-phong-ban" v-model="adding.phong_ban" :class="input" maxlength="100" placeholder="Ví dụ: Đội xe" />
      </UiField>
      <UiField id="csv-url" label="Link CSV" required>
        <input id="csv-url" v-model="adding.url" :class="input" type="url" inputmode="url" placeholder="https://…" />
      </UiField>
      <UiField id="csv-token" label="Token" hint="Không bắt buộc. Gửi kèm dạng Authorization: Bearer; chỉ máy chủ giữ, không hiện lại ở đây.">
        <input id="csv-token" v-model="adding.token" :class="input" type="password" autocomplete="off" />
      </UiField>
    </div>
  </UiDialog>

  <UiDialog :open="!!removing" danger :title="`Bỏ đăng ký ${removing?.nhan ?? ''}?`" confirm-label="Bỏ đăng ký" :busy="!!busy"
    :description="`Liên kết đã xác nhận, các đề xuất và việc đang mở của nguồn này bị xóa; dữ liệu của ${t('phongBan')} không đổi.`"
    @close="removing = null" @confirm="remove" />
</template>

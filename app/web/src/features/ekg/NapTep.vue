<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Putting a file of a unit in, one step after the other: choose it, see what was read, agree on what it is about. Nothing is stored before
     the last button. `nguon`: a new version of that file, which needs no third step; a file that was stored but whose meaning is still
     missing starts at the third. -->
<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref } from 'vue'
import type { LienThongCuaToiResponse, MappingGoiYResponse, RegisterNguonResponse, TepDuLieuResponse, TepGoiYResponse, TepPreviewResponse, TepUploadResponse } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { isNoAnswer } from '../../core/api-error.ts'
import { readTable } from '../../core/excel.ts'
import { number } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { NAVIGATE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiField from '../../ui/UiField.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiSelect from '../../ui/UiSelect.vue'
import { formGap, formOf, type SourceForm } from './ban-do.ts'
import { cellText, changeText, examplesOf, inFile, meaningOf, MAX_TEXT, TOO_LARGE, usesOf, type ColumnShapes } from './tep.ts'
import { sheetOf } from '../../../../server/registers/model.ts'
import { kept, NEW } from '../registers/kept.ts'
import { guess } from '../registers/paste.ts'
import YNghiaCot from './YNghiaCot.vue'

const props = defineProps<{ nguon?: string; taoSo?: boolean }>()
const navigate = inject(NAVIGATE)!
const back = { label: 'Dữ liệu của phòng', href: routeOf('lienThong') }

const mine = ref<LienThongCuaToiResponse | null>(null)
const failed = ref('')
const source = computed(() => mine.value?.nguon.find((n) => n.slug === props.nguon))
const finishing = computed(() => source.value?.dangKy === 'chua-dang-ky') // stored, its meaning not yet given
const step = ref<1 | 2 | 3>(1)
const names = computed(() => [...finishing.value ? [] : ['Chọn tệp', 'Kiểm tra'], ...props.nguon && !finishing.value ? [] : ['Tệp này nói về gì?']])
const at = computed(() => (finishing.value ? 1 : step.value))
const heading = ref<HTMLElement | null>(null)
async function go(to: 1 | 2 | 3) { step.value = to; await nextTick(); heading.value?.focus?.() }

async function load() {
  failed.value = ''
  try {
    mine.value = await api<LienThongCuaToiResponse>('/lien-thong/cua-toi')
    if (mine.value.donVi.length === 1) unit.value = mine.value.donVi[0]!.code
    if (finishing.value && source.value!.laTruong) { step.value = 3; await propose() }
  } catch (e) { failed.value = (e as Error).message }
}
onMounted(load)

const busy = ref('')
const problem = ref('')
const lost = ref(false) // whether the last send arrived is not known
async function work(label: string, fn: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = label
  problem.value = ''
  lost.value = false
  try { await fn() } catch (e) { problem.value = (e as Error).message } finally { busy.value = '' }
}

// 1. The file.
const picker = ref<HTMLInputElement | null>(null)
const over = ref(false)
const fileName = ref('')
const csv = ref('')
const rows = ref<number[]>([])
const preview = ref<TepPreviewResponse | null>(null)
const name = ref('')
const typed = ref(false)
const unit = ref('')
const units = computed(() => [{ value: '', label: `Chọn ${t('donVi')}`, disabled: true }, ...(mine.value?.donVi ?? []).map((u) => ({ value: u.code, label: u.name }))])
const take = (file: File | undefined) => file && work('Đang đọc tệp…', async () => {
  const table = await readTable(file)
  if (new Blob([table.text]).size > MAX_TEXT) throw new Error(TOO_LARGE)
  preview.value = await api<TepPreviewResponse>('/lien-thong/tep/xem-truoc', { method: 'POST', body: { slug: props.nguon, csv: table.text } })
  csv.value = table.text
  rows.value = table.rows
  fileName.value = file.name
  form.value = null
  if (!typed.value) name.value = file.name.replace(/\.[^.]+$/, '').slice(0, 100)
  await go(2)
})
function pick(e: Event) {
  const from = e.target as HTMLInputElement, file = from.files?.[0]
  from.value = '' // the same file, corrected, can be picked again
  take(file)
}

// 2. What was read.
const refused = computed(() => (preview.value?.problems ?? []).map((p) => inFile(p, rows.value)))
const missing = computed(() => (props.nguon ? '' : !name.value.trim() ? 'Hãy đặt tên cho dữ liệu này.' : !unit.value ? `Hãy chọn ${t('donVi')} giữ dữ liệu này.` : ''))
const told = ref(false)
async function next() {
  told.value = true
  if (missing.value) return
  await go(3)
  if (!form.value) await propose()
}

// 3. What it is about: the proposal is there already, the person agrees or corrects it.
const form = ref<SourceForm | null>(null)
const shapes = ref<ColumnShapes>({})
const editing = ref(false)
const wrong = ref<string[]>([]) // the rows this meaning would refuse
const columns = computed(() => (finishing.value ? source.value!.columns : preview.value?.columns ?? []))
const said = computed(() => (form.value ? meaningOf(form.value, columns.value, mine.value!.concepts) : null))
// What it will be used for, said before it is stored; the columns nothing reads are kept to be looked at, no more.
const uses = computed(() => usesOf(Object.values(form.value?.khai_niem ?? {})))
const idle = computed(() => (uses.value.length ? said.value?.unused ?? [] : columns.value.map((c) => c.label)))
const stored = ref<string[][]>([]) // of a file that is in already
const examples = computed(() => examplesOf(columns.value, finishing.value ? stored.value : preview.value?.mau ?? []))
// A list whose rows are corrected, counted or reminded of is a register: the same file, on its way there.
function toRegister() {
  problem.value = ''
  try {
    const pasted = sheetOf(csv.value, [])
    kept.set(NEW, { pasted, watch: {}, create: { ...guess(pasted, []), name: name.value.trim().slice(0, 80) } })
    navigate('registerNew')
  } catch { problem.value = 'Sổ dữ liệu nhận từ 1 đến 500 dòng mỗi lần. Hãy tạo sổ trống rồi nhập từng phần.' }
}
const owner = computed(() => source.value?.donVi ?? unit.value)
const noProposal = ref('')
async function propose() {
  await work('Đang xem các cột…', async () => {
    noProposal.value = ''
    wrong.value = []
    try {
      const answer = finishing.value
        ? await api<MappingGoiYResponse>('/admin/lien-thong/goi-y', { method: 'POST', body: { view: source.value!.view } })
        : await api<TepGoiYResponse>('/lien-thong/tep/goi-y', { method: 'POST', body: { ten: name.value.trim(), don_vi: unit.value, csv: csv.value } })
      if (finishing.value && source.value!.xemDuoc) stored.value = await api<TepDuLieuResponse>(`/lien-thong/tep/${encodeURIComponent(source.value!.slug)}/du-lieu`).then((r) => r.rows, () => [])
      form.value = { ...formOf(source.value?.view ?? '', answer), don_vi: owner.value }
      shapes.value = answer.shapes
      wrong.value = ((answer as Partial<TepGoiYResponse>).problems ?? []).map((p) => inFile(p, rows.value))
      editing.value = wrong.value.length > 0 || !!gap.value
    } catch (e) {
      noProposal.value = (e as Error).message
      form.value = { ...formOf(source.value?.view ?? '', null), don_vi: owner.value }
      editing.value = true
    }
  })
  await nextTick()
  heading.value?.focus?.()
}
async function edit() { editing.value = true; await nextTick(); document.getElementById('lt-kind')?.focus() }
const gap = computed(() => (form.value ? formGap({ ...form.value, view: form.value.view || 'moi' }) : ''))
function change(next: SourceForm) { form.value = next; wrong.value = [] }

const leave = (title: string, message = '', slug?: string) => { toast({ title, message }); if (slug) navigate('xemDuLieu', { slug }); else navigate('lienThong') }
// The page of its rows says for good who sees it and what it is used for.
const finish = (state: string | undefined, what: string, slug?: string) => (state === 'hoat-dong' ? leave(`Đã lưu ${what}`, uses.value.length ? 'Trang này ghi rõ dữ liệu được dùng vào việc gì.' : 'Bạn xem lại được ở đây bất cứ lúc nào.', slug)
  : state === 'cho-xac-nhan' ? leave(`Đã gửi ${what}`, `Trưởng ${t('donVi')} xác nhận xong là dùng được.`)
    : leave(`Đã lưu ${what}, còn một bước`, 'Bấm “Làm nốt” ở dòng của tệp.'))
const send = () => work('Đang lưu…', async () => {
  try {
    if (finishing.value) {
      const done = await api<RegisterNguonResponse>('/admin/lien-thong/nguon', { method: 'POST', body: form.value })
      return finish(done.state, source.value!.ten, source.value!.xemDuoc ? source.value!.slug : undefined)
    }
    const saved = await api<TepUploadResponse>('/lien-thong/tep', { method: 'POST',
      body: props.nguon ? { slug: props.nguon, csv: csv.value } : { ten: name.value.trim(), don_vi: unit.value, csv: csv.value, dang_ky: form.value } })
    if (props.nguon) return leave(`Đã cập nhật ${source.value!.ten}`, `${changeText(saved.khacBiet)}.`)
    finish(saved.dangKy, name.value.trim(), saved.slug)
  } catch (e) {
    lost.value = isNoAnswer(e)
    throw new Error(inFile((e as Error).message, finishing.value ? [] : rows.value))
  }
})
// The list says whether a send without an answer arrived.
const check = () => work('Đang kiểm tra…', async () => {
  const before = source.value
  const now = await api<LienThongCuaToiResponse>('/lien-thong/cua-toi').catch((e) => { lost.value = true; throw e })
  const found = now.nguon.find((n) => (props.nguon ? n.slug === props.nguon : n.ten === name.value.trim() && n.donVi === unit.value))
  if (found && (!before || found.dangKy !== before.dangKy || found.docLuc !== before.docLuc)) return leave(`${found.ten} đã được lưu`)
  problem.value = 'Lần gửi vừa rồi chưa tới. Bạn có thể gửi lại.'
})
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader :title="nguon ? (finishing ? 'Làm nốt: ' : 'Tải bản mới: ') + (source?.ten ?? '') : 'Tải tệp lên'" :back="back" />
    <UiAlert v-if="failed" tone="error">{{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-else-if="!mine" role="status" class="text-steel">Đang tải…</p>
    <UiPanel v-else-if="nguon ? !source || (finishing && !source.laTruong) : !mine.donVi.length">
      <UiEmpty icon="lock" :title="finishing ? 'Chờ trưởng phòng làm nốt' : nguon ? 'Bạn không giữ tệp này' : 'Bạn chưa giữ dữ liệu của phòng nào'"
        :text="finishing ? 'Chỉ trưởng phòng cho biết tệp nói về gì.' : `Trưởng ${t('donVi')} tải tệp lên, hoặc giao cho một người của ${t('donVi')}.`"><template #action><UiButton :href="back.href">Về Dữ liệu của phòng</UiButton></template></UiEmpty>
    </UiPanel>

    <template v-else>
      <ol v-if="names.length > 1" class="flex flex-wrap gap-x-5 gap-y-1.5 text-small" aria-label="Các bước">
        <li v-for="(n, i) in names" :key="n" class="flex items-center gap-2" :class="i + 1 === at ? 'font-semibold text-blue-deep' : i + 1 < at ? 'text-charcoal' : 'text-fog'" :aria-current="i + 1 === at ? 'step' : undefined">
          <span class="grid size-6 place-items-center rounded-pill border text-micro" :class="i + 1 === at ? 'border-blue bg-blue text-canvas' : i + 1 < at ? 'border-green text-green' : 'border-field'" aria-hidden="true"><UiIcon v-if="i + 1 < at" name="check" class="size-3.5" /><template v-else>{{ i + 1 }}</template></span>{{ n }}
        </li>
      </ol>

      <UiPanel v-if="step === 1">
        <div class="flex flex-col items-center gap-3 rounded-card border-2 border-dashed px-4 py-10 text-center" :class="over ? 'border-blue bg-blue-tint' : 'border-field bg-paper-soft'"
          @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="over = false; take($event.dataTransfer?.files?.[0])">
          <UiIcon name="upload" class="size-7 text-steel" />
          <h2 ref="heading" tabindex="-1" class="font-semibold text-charcoal focus:outline-none">{{ busy || 'Chọn tệp Excel hoặc CSV' }}</h2>
          <p class="max-w-md text-small text-fog">Đọc trang tính đầu tiên, hàng đầu là tên cột. Tối đa 5.000 dòng, 40 cột.</p>
          <input id="tep" ref="picker" type="file" accept=".xlsx,.xlsm,.csv" hidden @change="pick">
          <UiButton id="chon-tep" variant="primary" :loading="!!busy" @click="picker?.click()">Chọn tệp</UiButton>
          <p class="text-small text-fog max-md:hidden">hoặc kéo tệp thả vào đây</p>
        </div>
      </UiPanel>

      <template v-if="step === 2 && preview">
        <UiPanel>
          <div class="flex flex-col gap-4">
            <div>
              <h2 ref="heading" tabindex="-1" class="font-display text-title font-bold wrap-anywhere focus:outline-none">{{ fileName }}</h2>
              <p class="mt-1 text-small text-fog">{{ number(preview.soDong, 0) }} dòng, {{ preview.columns.length }} cột.{{ preview.khacBiet && nguon ? ` ${changeText(preview.khacBiet)} so với bản trước.` : '' }}</p>
            </div>
            <UiAlert v-if="refused.length" tone="error">
              <p class="font-semibold">Chưa dùng được tệp này. Sửa trong Excel, lưu lại rồi chọn tệp lần nữa.</p>
              <ul class="mt-1 flex list-disc flex-col gap-0.5 pl-5"><li v-for="(p, i) in refused.slice(0, 20)" :key="i">{{ p }}</li></ul>
              <p v-if="refused.length > 20" class="mt-1">Và {{ number(refused.length - 20) }} chỗ khác.</p>
            </UiAlert>
            <div v-if="nguon && preview.doi?.length" id="cho-sua">
              <p class="text-small font-semibold text-charcoal">{{ preview.doi.length < 5 ? 'Những chỗ được sửa' : 'Năm chỗ sửa đầu tiên' }}</p>
              <ul class="mt-1 flex list-disc flex-col gap-0.5 pl-5"><li v-for="(d, i) in preview.doi" :key="i" class="wrap-anywhere">{{ cellText(d) }}</li></ul>
            </div>
            <div v-if="!nguon" class="grid gap-4 md:grid-cols-2">
              <UiField id="tep-ten" v-slot="{ attrs }" label="Tên dữ liệu" required hint="Tên mọi người sẽ thấy, ví dụ: Nhà cung cấp." :error="told && !name.trim() ? 'Hãy đặt tên cho dữ liệu này.' : undefined">
                <input id="tep-ten" v-bind="attrs" v-model="name" :class="input" maxlength="100" @input="typed = true">
              </UiField>
              <UiField v-if="mine.donVi.length > 1" id="tep-don-vi" :label="`${T('donVi')} giữ dữ liệu này`" required :error="told && !unit ? `Hãy chọn ${t('donVi')}.` : undefined">
                <UiSelect id="tep-don-vi" v-model="unit" :options="units" required />
              </UiField>
            </div>
            <div>
              <p class="mb-1.5 text-small font-semibold text-charcoal">{{ preview.mau.length }} dòng đầu</p>
              <div class="overflow-x-auto rounded-card border border-ash" tabindex="0" role="region" aria-label="Những dòng đầu của tệp">
                <table class="w-full text-small">
                  <thead><tr class="border-b border-ash bg-paper-soft"><th v-for="c in preview.columns" :key="c.name" scope="col" class="px-3 py-2 text-left font-semibold whitespace-nowrap">{{ c.label }}</th></tr></thead>
                  <tbody><tr v-for="(r, i) in preview.mau" :key="i" class="border-b border-ash last:border-0"><td v-for="(v, j) in r" :key="j" class="px-3 py-2 whitespace-nowrap">{{ v }}</td></tr></tbody>
                </table>
              </div>
            </div>
          </div>
        </UiPanel>
      </template>

      <UiPanel v-if="step === 3">
        <p v-if="!form" role="status" class="text-steel">{{ busy || 'Đang xem các cột…' }}</p>
        <div v-else class="flex flex-col gap-4">
          <UiAlert v-if="noProposal" tone="wait">Chưa đọc được các cột giúp bạn: {{ noProposal }} Bạn có thể tự chọn ở dưới.<template #action><UiButton size="sm" :disabled="!!busy" @click="propose">Thử lại</UiButton></template></UiAlert>
          <template v-if="said && !noProposal">
            <div>
              <h2 ref="heading" tabindex="-1" class="font-display text-title font-bold focus:outline-none">{{ said.line || 'Chưa rõ mỗi dòng là gì' }}</h2>
              <p v-if="said.by" class="mt-1">{{ said.by }}</p>
            </div>
            <div v-if="!editing && said.used.length">
              <p>Hệ thống hiểu các cột:</p>
              <ul class="mt-1 flex list-disc flex-col gap-1 pl-5"><li v-for="x in said.used" :key="x" class="wrap-anywhere">{{ x }}</li></ul>
            </div>
            <p v-if="!editing && form.nguon === 'ai'" class="text-small text-fog">AI chỉ xem tên cột và dạng dữ liệu, không xem nội dung.</p>
          </template>
          <h2 v-else ref="heading" tabindex="-1" class="font-display text-title font-bold focus:outline-none">Tệp này nói về gì?</h2>
          <UiAlert v-if="wrong.length" tone="error">
            <p class="font-semibold">Có dòng chưa dùng được. Chọn lại nghĩa của cột, hoặc sửa trong Excel rồi chọn lại tệp.</p>
            <ul class="mt-1 flex list-disc flex-col gap-0.5 pl-5"><li v-for="(p, i) in wrong.slice(0, 10)" :key="i">{{ p }}</li></ul>
            <p v-if="wrong.length > 10" class="mt-1">Và {{ number(wrong.length - 10) }} chỗ khác.</p>
          </UiAlert>
          <YNghiaCot v-if="editing" :model-value="form" :columns="columns" :concepts="mine.concepts" :shapes="shapes" :examples="examples" file :disabled="!!busy" @update:model-value="change" />
          <div v-if="uses.length" id="dung-lam-gi">
            <p class="font-semibold text-charcoal">Sau khi lưu, dữ liệu này được dùng để làm gì</p>
            <ul class="mt-1 flex list-disc flex-col gap-1 pl-5"><li v-for="u in uses" :key="u">{{ u }}</li></ul>
          </div>
          <UiAlert v-if="form.thuc_the && idle.length" id="khong-dung" tone="wait">
            <p v-if="uses.length">Không ai khác thấy các cột {{ idle.map((c) => `“${c}”`).join(', ') }}: chưa việc nào dùng đến. Chỉ bạn và trưởng {{ t('donVi') }} xem lại được.</p>
            <p v-else>Tệp này được lưu để bạn và trưởng {{ t('donVi') }} xem lại. Không ai khác thấy, và chưa dùng để kiểm tra {{ t('deNghi') }} nào.</p>
            <p class="mt-1">Muốn sửa từng dòng, theo dõi số lượng, chia sẻ cho {{ t('nguoiDuyet') }} xem hay được nhắc ngày kiểm tra thì dùng Sổ dữ liệu.{{ taoSo ? '' : ` Trưởng ${t('donVi')} hoặc Quản trị ${t('quyTrinh')} tạo được sổ.` }}</p>
            <template v-if="taoSo && !finishing" #action><UiButton id="thanh-so" size="sm" :disabled="!!busy" @click="toRegister">Tạo sổ từ tệp này</UiButton></template>
          </UiAlert>
        </div>
      </UiPanel>

      <UiAlert v-if="problem" :tone="lost ? 'wait' : 'error'" role="alert">{{ problem }}<template v-if="lost" #action><UiButton size="sm" :disabled="!!busy" @click="check">Kiểm tra lại</UiButton></template></UiAlert>

      <UiActionBar v-if="step > 1 && !(step === 3 && !form)" label="Tải tệp lên">
        <template v-if="step === 3 && gap" #info>{{ gap }}</template>
        <template v-if="step === 2">
          <UiButton :disabled="!!busy" @click="go(1)">Chọn tệp khác</UiButton>
          <UiButton v-if="nguon" id="gui-tep" variant="primary" :loading="!!busy" :disabled="refused.length > 0 || lost" @click="send">Cập nhật dữ liệu</UiButton>
          <UiButton v-else id="tiep" variant="primary" :disabled="refused.length > 0 || !!busy" @click="next">Tiếp tục</UiButton>
        </template>
        <template v-else>
          <UiButton v-if="!finishing" :disabled="!!busy" @click="go(2)">Quay lại</UiButton>
          <UiButton v-if="!editing" id="sua-nghia" :disabled="!!busy" @click="edit">Sửa lại</UiButton>
          <UiButton id="gui-tep" variant="primary" :loading="!!busy" :disabled="!!gap || lost || wrong.length > 0" @click="send">{{ editing ? 'Lưu dữ liệu này' : 'Đúng rồi, lưu dữ liệu này' }}</UiButton>
        </template>
      </UiActionBar>
    </template>
  </div>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Settings of the selected block, or of the page when no block is selected. Which settings a block has comes from
     catalog.ts. A value leaves on change, never on every key, so one edit is one undo step. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { CanvasGraph, CanvasProcessResponse } from '../../../../server/canvas/types.ts'
import { contextOf, flowOf, type AppFinding, type AppFlow } from '../../../../server/studio/app.ts'
import { conditionOps, devices, scopes, views, widths, type Action, type Block, type Condition, type Device, type Measure, type Page, type Width } from '../../../../server/studio/workspace.ts'
import { api } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { input, textarea } from '../../ui/classes.ts'
import { dateError } from '../../ui/date.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDate from '../../ui/UiDate.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import { CASE, catalog, deviceName, kindName, titled, type Setting } from './catalog.ts'
import FieldList from './FieldList.vue'

type Change = Partial<Omit<Block, 'id' | 'type' | 'children'>>
const props = defineProps<{
  flow: AppFlow
  graph: CanvasGraph
  page: Page
  block: Block | null
  pages: Page[]
  roles: { ma: string; ten: string }[]
  registers: { id: string; name: string }[]
  workflows: { key: string; name: string; fields?: { id: string; name: string }[] }[]
  findings: AppFinding[]
  readonly: boolean
  removable: boolean
  customized: boolean
}>()
const emit = defineEmits<{ block: [change: Change]; page: [change: Partial<Pick<Page, 'title' | 'audience' | 'nav'>>]; remove: []; reset: []; share: [] }>()

const has = (s: Setting) => !!props.block && catalog()[props.block.type].settings.includes(s)
const step = computed(() => props.flow.steps.find((s) => s.id === props.page.step))
const context = computed(() => (props.page.kind === 'create' ? props.flow.start.fields : contextOf(props.flow, step.value?.id)))
const offered = computed(() => (props.block?.type !== 'form' ? context.value : props.page.kind === 'create' ? props.flow.start.fields : step.value?.fields ?? []))
const option = (f: { id: string; name: string }) => ({ value: f.id, label: f.name })
const fieldOptions = computed(() => context.value.map(option))
const numbers = computed(() => context.value.filter((f) => f.type === 'long').map(option))
// A stored value the lists no longer offer stays visible, marked, until someone changes it.
const withKept = (list: { value: string; label: string }[], kept?: string) =>
  (kept && !list.some((o) => o.value === kept) ? [...list, { value: kept, label: list.length ? 'Không còn dùng được' : 'Đang chọn, chưa đọc được tên' }] : list)
const kept = <X,>(list: X[]) => (list.length ? list : undefined)

const line = (s: string) => s.replace(/[\x00-\x1f\x7f]+/g, ' ').trim()
const prose = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ').trim()
// A refused text goes back to the kept one, which Vue does not redraw by itself.
async function text(event: Event, clean: (s: string) => string, send: (s: string) => void, now: () => string | undefined) {
  const box = event.target as HTMLInputElement
  send(clean(box.value))
  await nextTick()
  box.value = now() ?? ''
}
async function fields(rule: Block['fields'], renamed?: { id: string; box: HTMLInputElement }) {
  emit('block', { fields: rule })
  await nextTick()
  if (renamed) renamed.box.value = props.block?.fields?.labels?.[renamed.id] ?? offered.value.find((f) => f.id === renamed.id)?.name ?? ''
}
const toggled = <X,>(list: X[] | undefined, x: X, on: boolean) => [...(list ?? []).filter((y) => y !== x), ...(on ? [x] : [])]
const ticked = (e: Event) => (e.target as HTMLInputElement).checked

const VIEW = { list: 'Danh sách', table: 'Bảng', board: 'Bảng theo bước', calendar: 'Lịch', gallery: 'Lưới thẻ' }
const SCOPE = computed(() => ({ all: `Mọi ${t('hoSo')} được xem`, mine: 'Do người xem gửi', waiting: 'Đang chờ người xem', open: 'Đang xử lý', done: 'Đã kết thúc' }))
const TONE = [{ value: 'plain', label: 'Thường' }, { value: 'accent', label: 'Nổi bật' }, { value: 'quiet', label: 'Nền nhạt' }]
const WIDTH: Record<Width, string> = { 3: 'Một phần tư', 4: 'Một phần ba', 6: 'Một nửa', 8: 'Hai phần ba', 12: 'Cả hàng' }
const OP = { eq: 'bằng', ne: 'khác', gt: 'lớn hơn', lt: 'nhỏ hơn', filled: 'đã có giá trị', empty: 'còn trống' }
const DAY_OP: Partial<typeof OP> = { gt: 'sau ngày', lt: 'trước ngày' }

function measure(change: Partial<Measure>) {
  const next = { ...props.block?.measure, ...change }
  if (next.by !== 'field') delete next.field
  else next.field ??= context.value[0]?.id
  const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v))
  emit('block', { measure: Object.keys(clean).length ? clean : undefined })
}
const by = computed(() => [{ value: 'stage', label: 'Theo bước' }, { value: 'month', label: 'Theo tháng' },
  { value: 'field', label: 'Theo một mục', disabled: !context.value.length }])

const act = computed(() => props.block?.action)
const targets = computed(() => props.pages.filter((p) => ['home', 'create', 'custom'].includes(p.kind) && p.id !== props.page.id).map((p) => ({ value: p.id, label: p.title })))
const flows = computed(() => props.workflows.map((w) => ({ value: w.key, label: w.name })))
const KIND = computed(() => [{ value: 'create', label: `Tạo ${t('hoSo')} mới` }, { value: 'page', label: 'Mở một trang', disabled: !targets.value.length },
  { value: 'start', label: `Bắt đầu ${t('quyTrinh')} khác`, disabled: !flows.value.length }])
function setAction(kind: string) {
  const next: Action = kind === 'page' ? { kind, page: targets.value[0].value } : kind === 'start' ? { kind, workflow: flows.value[0].value, map: {} } : { kind: 'create' }
  emit('block', { action: next })
}
// What the other workflow asks for when it starts. Read once, the first time a button here points at it.
const started = computed(() => (act.value?.kind === 'start' && CASE.includes(props.page.kind) ? act.value.workflow : ''))
const forms = ref<Record<string, { id: string; name: string }[] | 'loading' | 'failed'>>({})
const startFields = computed(() => props.workflows.find((w) => w.key === started.value)?.fields ?? forms.value[started.value])
const PLAIN = ['string', 'long', 'date', 'enum'] // a file or a signature stays with the case it was given to
async function readForm(key: string) {
  forms.value[key] = 'loading'
  try {
    const { graph } = await api<CanvasProcessResponse>(`/admin/canvas/process/${encodeURIComponent(key)}`)
    forms.value[key] = flowOf(graph).start.fields.filter((f) => PLAIN.includes(f.type)).map(({ id, name }) => ({ id, name }))
  } catch { forms.value[key] = 'failed' }
}
watch(started, (key) => { if (key && !startFields.value) void readForm(key) }, { immediate: true })
const sources = computed(() => context.value.filter((f) => PLAIN.includes(f.type)).map(option))
function setMap(to: string, from: string) {
  if (act.value?.kind !== 'start') return
  const { [to]: _, ...rest } = act.value.map
  emit('block', { action: { ...act.value, map: from ? { ...rest, [to]: from } : rest } })
}

// A record carries the name of a choice, not its code, so that is what a condition compares with.
const choices = computed(() => new Map(props.graph.nodes.flatMap((n) => ('fields' in n.props ? n.props.fields : []) as { id: string; values?: { name: string }[] }[])
  .flatMap((f) => (f.values?.length ? [[f.id, f.values.map((v) => ({ value: v.name, label: v.name }))] as const] : []))))
const conditions = computed(() => props.block?.when ?? [])
const canCondition = computed(() => (CASE.includes(props.page.kind) && context.value.length > 0) || conditions.value.length > 0)
const setConditions = (list: Condition[]) => emit('block', { when: kept(list) })
const bare = (op: Condition['op']) => op === 'filled' || op === 'empty'
function condition(i: number, change: Partial<Condition>) {
  setConditions(conditions.value.map((c, k) => {
    if (k !== i) return c
    const { value, ...next } = { ...c, ...change }
    if (bare(next.op)) return next
    if (change.field) return { ...next, value: choices.value.get(change.field)?.[0].value ?? '' }
    return { ...next, value: value ?? choices.value.get(next.field)?.[0].value ?? '' }
  }))
}
const isDate = (field: string) => context.value.find((f) => f.id === field)?.type === 'date'
const typed = (field: string, s: string) => (s && context.value.find((f) => f.id === field)?.type === 'long' && Number.isFinite(Number(s)) ? Number(s) : s)

const setWidth = (d: Device, w: string | number) => {
  const { [d]: _, ...rest } = props.block?.width ?? {}
  const next = w ? { ...rest, [d]: Number(w) as Width } : rest
  emit('block', { width: Object.keys(next).length ? next : undefined })
}
const audience = computed(() => [...props.roles, ...props.page.audience.filter((ma) => !props.roles.some((r) => r.ma === ma)).map((ma) => ({ ma, ten: `${ma} (không còn)` }))])
const CHECK = 'flex min-h-8 items-center gap-2 text-small'
const HEAD = 'text-small font-semibold text-charcoal'
</script>

<template>
  <div class="flex flex-col gap-4 p-4">
    <UiAlert v-for="(f, i) in findings" :key="i" :tone="f.level === 'block' ? 'error' : 'wait'">{{ f.message }}</UiAlert>

    <fieldset v-if="!block" :disabled="readonly" class="flex min-w-0 flex-col gap-4">
      <UiField id="pb-page-title" label="Tên trang" :hint="kindName(page.kind)">
        <input id="pb-page-title" :key="page.id" :class="input" maxlength="60" :value="page.title" @change="text($event, line, (title) => emit('page', { title }), () => page.title)" />
      </UiField>
      <label v-if="page.kind === 'home' || page.kind === 'create' || page.kind === 'custom'" :class="CHECK">
        <input id="pb-page-nav" type="checkbox" :checked="page.nav" @change="emit('page', { nav: ticked($event) })" />Hiện trong thanh chuyển trang
      </label>
      <div role="group" aria-labelledby="pb-audience" class="flex flex-col gap-1">
        <p id="pb-audience" :class="HEAD">Nhóm thấy trang này</p>
        <p class="text-micro text-fog">{{ page.audience.length ? page.kind === 'custom' ? 'Chỉ các nhóm được chọn.' : 'Chỉ các nhóm được chọn. Người khác được dùng trang này sẽ thấy bản tự sinh.' : 'Chưa chọn nhóm nào: mọi người mở được ứng dụng đều thấy.' }} Lựa chọn này không cấp thêm quyền xem dữ liệu.</p>
        <label v-for="r in audience" :key="r.ma" :class="CHECK">
          <input :id="`pb-role-${r.ma}`" type="checkbox" :checked="page.audience.includes(r.ma)" :disabled="page.audience.length >= 20 && !page.audience.includes(r.ma)" @change="emit('page', { audience: toggled(page.audience, r.ma, ticked($event)) })" /><span class="min-w-0 wrap-anywhere">{{ r.ten }}</span>
        </label>
      </div>
      <div v-if="!readonly" class="border-t border-ash pt-4">
        <UiButton id="pb-share" size="sm" @click="emit('share')">Lưu trang làm mẫu</UiButton>
        <p class="mt-2 text-micro text-fog">Tải bố cục của trang thành một tệp để dùng lại ở ứng dụng khác.</p>
      </div>
      <div v-if="!readonly && (removable || customized)" class="border-t border-ash pt-4">
        <UiButton v-if="removable" id="pb-delete-page" variant="quiet-danger" @click="emit('remove')">Xóa trang này</UiButton>
        <template v-else>
          <UiButton id="pb-reset" size="sm" @click="emit('reset')">Dùng lại bản tự sinh</UiButton>
          <p class="mt-2 text-micro text-fog">Bỏ các chỉnh sửa của trang và để trang đi theo {{ t('quyTrinh') }}.</p>
        </template>
      </div>
    </fieldset>

    <fieldset v-else :key="block.id" :disabled="readonly" class="flex min-w-0 flex-col gap-4">
      <UiField v-if="has('title')" id="pb-title" :label="block.type === 'button' ? 'Chữ trên nút' : 'Tiêu đề'" :hint="titled(block.type) ? 'Để trống thì dùng tiêu đề có sẵn.' : undefined">
        <input id="pb-title" :class="input" maxlength="60" :value="block.title ?? ''" @change="text($event, line, (s) => emit('block', { title: s || undefined }), () => block?.title)" />
      </UiField>
      <UiField v-if="has('text')" id="pb-text" :label="block.type === 'text' ? 'Nội dung' : 'Mô tả'">
        <textarea id="pb-text" :class="textarea" rows="4" maxlength="2000" :value="block.text ?? ''" @change="text($event, prose, (s) => emit('block', { text: s || undefined }), () => block?.text)"></textarea>
      </UiField>
      <UiField v-if="has('view')" id="pb-view" label="Kiểu hiển thị">
        <UiSelect id="pb-view" :model-value="block.view ?? 'list'" :options="views.map((v) => ({ value: v, label: VIEW[v] }))" @update:model-value="emit('block', { view: $event })" />
      </UiField>
      <UiField v-if="has('scope')" id="pb-scope" :label="`${T('hoSo')} được đưa vào`">
        <UiSelect id="pb-scope" :model-value="block.scope ?? 'all'" :options="scopes.map((s) => ({ value: s, label: SCOPE[s] }))" @update:model-value="emit('block', { scope: $event })" />
      </UiField>
      <UiField v-if="has('register')" id="pb-register" label="Sổ dữ liệu" :hint="registers.length ? 'Chỉ người được xem sổ này mới thấy khối, người khác không thấy gì ở chỗ này. Quyền xem đặt ở trang Sổ dữ liệu.' : 'Chưa có sổ nào để chọn.'">
        <UiSelect id="pb-register" placeholder="Chọn sổ" :model-value="block.register ?? ''" :options="withKept(registers.map(option), block.register)" @update:model-value="emit('block', { register: $event })" />
      </UiField>
      <UiField v-if="has('by')" id="pb-by" label="So sánh">
        <UiSelect id="pb-by" :model-value="block.measure?.by ?? 'stage'" :options="by" @update:model-value="measure({ by: $event, field: undefined })" />
      </UiField>
      <UiField v-if="has('by') && block.measure?.by === 'field'" id="pb-by-field" label="Mục dùng để so sánh">
        <UiSelect id="pb-by-field" :model-value="block.measure.field ?? ''" :options="withKept(fieldOptions, block.measure.field)" @update:model-value="measure({ field: $event })" />
      </UiField>
      <UiField v-if="has('sum')" id="pb-sum" label="Con số" :hint="numbers.length ? undefined : 'Muốn cộng tổng, thêm một mục kiểu Số vào biểu mẫu.'">
        <UiSelect id="pb-sum" :model-value="block.measure?.sum ?? ''" :options="[{ value: '', label: block.type === 'stats' ? 'Đang chờ, đang làm, đã xong' : `Đếm số ${t('hoSo')}` }, ...withKept(numbers, block.measure?.sum).map((o) => ({ ...o, label: `Tổng ${o.label}` }))]" @update:model-value="measure({ sum: $event || undefined })" />
      </UiField>
      <div v-if="has('stages') && flow.steps.length" role="group" aria-labelledby="pb-stages" class="flex flex-col gap-1">
        <p id="pb-stages" :class="HEAD">Các bước được tính</p>
        <p class="text-micro text-fog">Không chọn bước nào nghĩa là tính mọi bước, kể cả bước thêm sau này.</p>
        <label v-for="s in flow.steps" :key="s.id" :class="CHECK">
          <input :id="`pb-stage-${s.id}`" type="checkbox" :checked="!!block.stages?.includes(s.id)" @change="emit('block', { stages: kept(toggled(block.stages, s.id, ticked($event))) })" /><span class="min-w-0 wrap-anywhere">{{ s.name }}</span>
        </label>
      </div>
      <template v-if="has('action')">
        <UiField id="pb-action" label="Khi bấm nút">
          <UiSelect id="pb-action" placeholder="Chọn thao tác" :model-value="act?.kind ?? ''" :options="KIND" @update:model-value="setAction" />
        </UiField>
        <UiField v-if="act?.kind === 'page'" id="pb-target" label="Trang sẽ mở">
          <UiSelect id="pb-target" :model-value="act.page" :options="withKept(targets, act.page)" @update:model-value="emit('block', { action: { kind: 'page', page: $event } })" />
        </UiField>
        <template v-if="act?.kind === 'start'">
          <UiField id="pb-workflow" :label="`${T('quyTrinh')} sẽ bắt đầu`">
            <UiSelect id="pb-workflow" :model-value="act.workflow" :options="withKept(flows, act.workflow)" @update:model-value="emit('block', { action: { kind: 'start', workflow: $event, map: {} } })" />
          </UiField>
          <div role="group" aria-labelledby="pb-map" class="flex flex-col gap-2">
            <p id="pb-map" :class="HEAD">Dữ liệu chuyển sang</p>
            <p v-if="!CASE.includes(page.kind)" class="text-micro text-fog">Chỉ chuyển được dữ liệu từ trang đang mở một {{ t('hoSo') }}.</p>
            <p v-else-if="startFields === 'loading'" class="text-micro text-fog">Đang đọc biểu mẫu của {{ t('quyTrinh') }} này…</p>
            <template v-else-if="startFields === 'failed'">
              <p class="text-micro text-fog">Chưa đọc được biểu mẫu của {{ t('quyTrinh') }} này, có thể vì nhóm khác quản lý. Các mục đã chọn trước đây vẫn được giữ.</p>
              <UiButton id="pb-map-retry" size="sm" class="self-start" @click="readForm(started)">Đọc lại</UiButton>
            </template>
            <UiField v-for="f in Array.isArray(startFields) ? startFields : []" :id="`pb-map-${f.id}`" :key="f.id" :label="f.name">
              <UiSelect :id="`pb-map-${f.id}`" :model-value="act.map[f.id] ?? ''" :options="[{ value: '', label: 'Để người dùng nhập' }, ...withKept(sources, act.map[f.id])]" @update:model-value="setMap(f.id, $event)" />
            </UiField>
          </div>
        </template>
      </template>
      <UiField v-if="has('tone')" id="pb-tone" label="Sắc thái">
        <UiSelect id="pb-tone" :model-value="block.tone ?? 'plain'" :options="TONE" @update:model-value="emit('block', { tone: $event === 'plain' ? undefined : $event })" />
      </UiField>
      <div v-if="has('fields')" class="flex flex-col gap-1">
        <p :class="HEAD">Các mục</p>
        <p class="text-micro text-fog">Mục thêm vào {{ t('quyTrinh') }} sau này sẽ tự xuất hiện ở đây.</p>
        <FieldList :offered="offered" :rule="block.fields" :form="block.type === 'form'" :readonly="readonly" @change="fields" />
      </div>

      <div v-if="canCondition" role="group" aria-labelledby="pb-when" class="flex flex-col gap-2 border-t border-ash pt-4 first:border-t-0 first:pt-0">
        <p id="pb-when" :class="HEAD">Chỉ hiện khi</p>
        <p class="text-micro text-fog">{{ conditions.length > 1 ? 'Mọi điều kiện đều phải đúng. ' : '' }}Điều kiện chỉ sắp xếp trang, không giữ bí mật dữ liệu.</p>
        <div v-for="(c, i) in conditions" :key="i" class="flex flex-col gap-1.5 rounded-md bg-paper-soft p-2">
          <UiSelect :id="`pb-when-${i}-field`" :aria-label="`Mục của điều kiện ${i + 1}`" :model-value="c.field" :options="withKept(fieldOptions, c.field)" @update:model-value="condition(i, { field: $event })" />
          <UiSelect :id="`pb-when-${i}-op`" :aria-label="`Cách so sánh của điều kiện ${i + 1}`" :model-value="c.op" :options="conditionOps.map((o) => ({ value: o, label: (isDate(c.field) && DAY_OP[o]) || OP[o] }))" @update:model-value="condition(i, { op: $event })" />
          <template v-if="!bare(c.op)">
            <UiSelect v-if="choices.has(c.field)" :id="`pb-when-${i}-value`" :aria-label="`Giá trị của điều kiện ${i + 1}`" :model-value="String(c.value)" :options="withKept(choices.get(c.field)!, String(c.value))" @update:model-value="condition(i, { value: $event })" />
            <template v-else-if="isDate(c.field)">
              <UiDate :id="`pb-when-${i}-value`" :aria-label="`Giá trị của điều kiện ${i + 1}`" :aria-describedby="dateError(String(c.value ?? '')) ? `pb-when-${i}-error` : undefined" :model-value="String(c.value ?? '')" @change="condition(i, { value: $event })" />
              <p v-if="dateError(String(c.value ?? ''))" :id="`pb-when-${i}-error`" class="text-small text-red-deep">{{ dateError(String(c.value ?? '')) }}</p>
            </template>
            <input v-else :id="`pb-when-${i}-value`" :aria-label="`Giá trị của điều kiện ${i + 1}`" :class="input" maxlength="200" type="text" :value="String(c.value ?? '')" @change="text($event, line, (s) => condition(i, { value: typed(c.field, s) }), () => String(conditions[i]?.value ?? ''))" />
          </template>
          <UiButton :id="`pb-when-${i}-del`" variant="quiet-danger" class="self-start text-small" @click="setConditions(conditions.filter((_, k) => k !== i))">Bỏ điều kiện</UiButton>
        </div>
        <UiButton v-if="conditions.length < 5 && context.length" id="pb-when-add" size="sm" class="self-start" @click="setConditions([...conditions, { field: context[0].id, op: 'filled' }])">Thêm điều kiện</UiButton>
      </div>

      <div role="group" aria-labelledby="pb-devices" class="flex flex-col gap-2 border-t border-ash pt-4 first:border-t-0 first:pt-0">
        <p id="pb-devices" :class="HEAD">Bề rộng trên từng thiết bị</p>
        <div v-for="d in devices" :key="d" class="grid grid-cols-2 items-center gap-x-2 gap-y-1">
          <span class="col-span-2 text-micro text-steel">{{ deviceName[d] }}</span>
          <UiSelect :id="`pb-width-${d}`" :aria-label="`Bề rộng trên ${deviceName[d]}`" :model-value="block.width?.[d] ?? ''" :options="[{ value: '', label: 'Tự động' }, ...widths.map((w) => ({ value: w, label: WIDTH[w] }))]" @update:model-value="setWidth(d, $event)" />
          <label :class="CHECK"><input :id="`pb-hide-${d}`" type="checkbox" :checked="!!block.hideOn?.includes(d)" :disabled="(block.hideOn?.length ?? 0) >= 2 && !block.hideOn?.includes(d)" @change="emit('block', { hideOn: kept(toggled(block.hideOn, d, ticked($event))) })" />Ẩn<span class="sr-only"> trên {{ deviceName[d] }}</span></label>
        </div>
      </div>
    </fieldset>
  </div>
</template>

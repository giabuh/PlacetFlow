<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Installs a shared application as a draft: choose the file, choose the groups, connect the data, review. Registers are only
     created by the last button, and one that was created is used again when a later part fails. Nothing is published here. -->
<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, type PropType } from 'vue'
import type { Package } from '../../../../../server/studio/package.ts'
import { reviewPackage } from '../../../../../server/studio/effects.ts'
import { types, type Field } from '../../../../../server/registers/model.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiBadge from '../../../ui/UiBadge.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import UiFormSteps from '../../../ui/UiFormSteps.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { input } from '../../../ui/classes.ts'
import { t } from '../../../core/terms.ts'
import GroupPicker from '../forms/GroupPicker.vue'
import { compareRegister, createdRegisters, draftOf, emptyChoices, leftOver, linksOf, missingColumns, NEW, pagesOf, pluginStates, readApplication, stepsOf, suggestedRole, type Choices, type InstallBook } from '../model/app-install.ts'
import { roleChoices } from '../model/managers.ts'
import type { PickedFile } from '../model/zip-read.ts'
import type { CanvasCatalogRole, CanvasCatalogSource, CatalogPlugin } from '../model/types.ts'

type Step = 'file' | 'groups' | 'links' | 'review'
const props = defineProps({
  roles: { type: Array as PropType<CanvasCatalogRole[]>, default: () => [] },
  registers: { type: Array as PropType<InstallBook[]>, default: () => [] },
  workflows: { type: Array as PropType<{ key: string; name: string }[]>, default: () => [] },
  plugins: { type: Array as PropType<CatalogPlugin[]>, default: () => [] },
  sources: { type: Array as PropType<CanvasCatalogSource[]>, default: () => [] },
  createRegister: { type: Function as PropType<(body: { name: string; fields: Field[] }) => Promise<InstallBook>>, required: true },
  inline: Boolean, // for a test, as in DeployDialog
})
const emit = defineEmits(['install', 'registers', 'earlier', 'close'])

const pkg = shallowRef<Package | null>(null)
const choices = ref<Choices>({ slots: {}, registers: {}, sources: {}, workflows: {} })
const names = ref<Record<string, string>>({})
const step = ref<Step>('file')
const errors = ref<string[]>([])
const busy = ref(false)
const dragging = ref(false)
const picker = ref<HTMLInputElement | null>(null)
const heading = ref<HTMLElement | null>(null)
const shared = ref('')
// Registers created here, also before the dialog was closed and opened again, as long as they are still in the list.
const created = ref<Record<string, InstallBook>>(Object.fromEntries(Object.entries(createdRegisters).filter(([, b]) => props.registers.some((x) => x.id === b.id))))
const agreed = ref<string[]>([])
let reading = 0

const roleList = computed(() => roleChoices(props.roles))
const roleName = (ma: string) => roleList.value.find((r) => r.ma === ma)?.ten ?? ''
const needs = (kind: 'source' | 'workflow') => (pkg.value ? linksOf(pkg.value, kind) : [])
const hasLinks = computed(() => !!pkg.value && (pkg.value.registers.length + needs('source').length + needs('workflow').length > 0))
const steps = computed(() => ([{ id: 'file', name: 'Chọn tệp' }, { id: 'groups', name: 'Nhóm' }, ...(hasLinks.value ? [{ id: 'links', name: 'Dữ liệu' }] : []), { id: 'review', name: 'Xem lại' }] as { id: Step; name: string }[]))
const at = computed(() => steps.value.findIndex((s) => s.id === step.value))
const states = computed(() => (pkg.value ? pluginStates(pkg.value, props.plugins) : []))
const review = computed(() => (pkg.value ? reviewPackage(pkg.value, { record: t('hoSo'), document: t('vanBan') }) : { slots: [], effects: [] }))
const toAgree = computed(() => review.value.effects.filter((e) => e.ask))
const does = computed(() => review.value.effects.filter((e) => !e.ask))
const createdKey = (id: string) => { const r = pkg.value!.registers.find((x) => x.id === id)!; return JSON.stringify([pkg.value!.id, id, r.fields]) }
const madeFor = (id: string) => created.value[createdKey(id)]
const books = computed(() => [...props.registers, ...Object.values(created.value).filter((b) => !props.registers.some((x) => x.id === b.id))])
const rows = computed(() => (pkg.value?.registers ?? []).map((r) => {
  const choice = choices.value.registers[r.id]
  const book = books.value.find((b) => b.id === choice)
  return { ...r, choice, made: madeFor(r.id), check: book ? compareRegister(pkg.value!, r.id, book) : null,
    options: [{ value: '', label: 'Chọn sổ…' }, { value: NEW, label: madeFor(r.id) ? 'Dùng sổ vừa tạo' : 'Tạo sổ mới' }, ...books.value.filter((b) => b.id !== madeFor(r.id)?.id).map((b) => ({ value: b.id, label: b.name }))] }
}))
const sourceRows = computed(() => needs('source').flatMap((n) => (n.kind === 'source' ? [n] : [])).map((need) => {
  const chosen = props.sources.find((s) => s.view === choices.value.sources[need.id])
  return { need, lacks: chosen ? missingColumns(need, chosen) : [] }
}))
const ready = computed((): Record<Step, boolean> => ({
  file: !!pkg.value,
  groups: !!pkg.value?.slots.every((s) => choices.value.slots[s.id]),
  links: rows.value.every((r) => (r.choice === NEW ? !!(r.made || names.value[r.id]?.trim()) : !!r.choice && !r.check?.blocks.length)),
  review: toAgree.value.every((e) => agreed.value.includes(e.key)),
}))
const reused = computed(() => rows.value.flatMap((r) => (r.made ? [r.made.name] : [])))
const allReady = computed(() => steps.value.every((s) => ready.value[s.id]))
const later = computed(() => (pkg.value ? leftOver(pkg.value, choices.value, props.plugins) : []))
const toCreate = computed(() => rows.value.filter((r) => r.choice === NEW && !r.made))
const list = (code: string) => (code ? [code] : [])

async function read(files: ArrayLike<PickedFile> | null | undefined) {
  if (!files?.length || busy.value) return
  const my = ++reading
  errors.value = files.length > 1 ? ['Chọn từng tệp một.'] : []
  if (errors.value.length) return
  busy.value = true
  try {
    const p = await readApplication(files[0])
    if (my !== reading) return
    pkg.value = p
    choices.value = emptyChoices(p)
    names.value = Object.fromEntries(p.registers.map((r) => [r.id, r.name]))
    shared.value = ''
    agreed.value = []
  } catch (e) {
    if (my !== reading) return
    pkg.value = null
    errors.value = (e as Error).message.split('\n')
    // Such a file opens elsewhere: the way there shows only to whoever needs it.
    if (errors.value.some((x) => x.includes('định dạng 1'))) emit('earlier')
  } finally { busy.value = false }
}
function pick(e: Event) {
  const el = e.target as HTMLInputElement
  read([...(el.files ?? [])])
  el.value = ''
}
function drop(e: DragEvent) {
  dragging.value = false
  read(e.dataTransfer?.files)
}
async function go(to: Step) {
  const target = steps.value.findIndex((s) => s.id === to)
  // Forward only through steps that are complete.
  if (busy.value || steps.value.slice(0, target).some((s) => !ready.value[s.id])) return
  errors.value = []
  step.value = to
  await nextTick()
  heading.value?.focus?.()
}
function fillEmpty() {
  for (const s of pkg.value!.slots) choices.value.slots[s.id] ||= shared.value
}
async function install() {
  const p = pkg.value!
  errors.value = []
  busy.value = true
  let making = ''
  try {
    const ids: Record<string, string> = {}
    for (const r of rows.value) {
      if (r.choice !== NEW) { ids[r.id] = r.choice; continue }
      let book = madeFor(r.id)
      if (!book) {
        making = names.value[r.id].trim()
        book = await props.createRegister({ name: making, fields: r.fields.map((f) => ({ ...f })) })
        making = ''
        created.value[createdKey(r.id)] = createdRegisters[createdKey(r.id)] = book
        emit('registers')
      }
      ids[r.id] = book.id
    }
    const draft = draftOf(p, JSON.parse(JSON.stringify(choices.value)), ids)
    for (const r of p.registers) delete createdRegisters[createdKey(r.id)]
    emit('install', draft)
  } catch (e) {
    const message = (e as Error).message || 'Lỗi không rõ'
    errors.value = [making ? `Chưa tạo được sổ “${making}”: ${message}` : message]
    // Without an answer from the server the register may exist. The list is read again so it can be chosen.
    if (making && !(e as { status?: number }).status) {
      errors.value.push('Máy chủ chưa trả lời nên sổ có thể đã được tạo. Quay lại bước Dữ liệu và xem danh sách sổ trước khi thử lại.')
      emit('registers')
    }
  } finally { busy.value = false }
}
const next = () => (step.value === 'review' ? install() : go(steps.value[at.value + 1].id))
const dialog = () => ({
  open: true, wide: true, title: 'Cài ứng dụng', busy: busy.value,
  confirmLabel: step.value !== 'review' ? 'Tiếp tục' : toCreate.value.length ? 'Tạo sổ và bản nháp' : 'Tạo bản nháp',
  confirmDisabled: step.value === 'review' ? !allReady.value : !ready.value[step.value],
  onClose: () => emit('close'), onConfirm: next,
})
const TONE = { ready: 'good', missing: 'wait', version: 'wait' }
const h = 'text-title font-semibold outline-none'
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <UiFormSteps v-if="pkg" :steps="steps" :current="step" @select="go($event as Step)" />
    <UiAlert v-if="errors.length" tone="error" role="alert"><p v-for="e in errors" :key="e" class="wrap-anywhere">{{ e }}</p></UiAlert>
    <UiAlert v-if="reused.length">Đã tạo sổ: {{ reused.join(', ') }}. Chọn “Dùng sổ vừa tạo” ở bước Dữ liệu để dùng tiếp, không tạo thêm sổ.</UiAlert>

    <section v-if="step === 'file'" class="flex min-w-0 flex-col gap-4">
      <p ref="heading" tabindex="-1" data-autofocus class="text-body text-slate outline-none">Chọn ứng dụng tải từ Hub hoặc do đồng nghiệp gửi. Bạn xem nội dung và chọn nhóm trước khi tạo bản nháp.</p>
      <input id="install-file" ref="picker" type="file" accept=".zip,.json" tabindex="-1" aria-hidden="true" class="sr-only" @change="pick" />
      <div class="flex flex-col items-center gap-2 rounded-button border border-dashed p-4 text-center text-small text-fog" :class="dragging ? 'border-blue bg-paper' : 'border-field'"
        @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="drop">
        <UiButton id="install-pick" :disabled="busy" @click="picker?.click()">{{ pkg ? 'Chọn tệp khác' : 'Chọn tệp' }}</UiButton>
        <span v-if="busy" role="status">Đang đọc tệp…</span>
        <span v-else>Tệp ZIP từ Hub hoặc application.json. Có thể kéo tệp vào đây.</span>
      </div>
      <div v-if="pkg" class="flex min-w-0 flex-col gap-3">
        <div>
          <h4 class="text-title font-semibold wrap-anywhere">{{ pkg.name }}</h4>
          <p class="text-small text-fog">{{ pkg.id }} · {{ pkg.version }}</p>
          <p v-if="pkg.description" class="mt-1 text-body wrap-anywhere">{{ pkg.description }}</p>
        </div>
        <dl class="grid gap-x-7 gap-y-3 text-body md:grid-cols-2">
          <div><dt class="font-medium">Các bước</dt><dd class="text-slate wrap-anywhere">{{ stepsOf(pkg).map((s) => s.name).join(', ') }}</dd></div>
          <div><dt class="font-medium">Các trang</dt><dd class="text-slate wrap-anywhere">{{ pagesOf(pkg).map((p) => p.title).join(', ') }}</dd></div>
          <div><dt class="font-medium">Nhóm cần chọn</dt><dd class="text-slate wrap-anywhere">{{ review.slots.map((s) => s.label).join(', ') }}</dd></div>
          <div v-if="pkg.registers.length"><dt class="font-medium">Sổ dữ liệu</dt><dd class="text-slate wrap-anywhere">{{ pkg.registers.map((r) => r.name).join(', ') }}</dd></div>
        </dl>
        <div v-if="states.length" class="flex flex-col gap-1.5">
          <h5 class="text-body font-medium">Tiện ích cần có</h5>
          <ul class="flex flex-col gap-1.5">
            <li v-for="s in states" :key="s.need.id + s.need.operation" class="flex flex-wrap items-center gap-2 text-body">
              <span class="wrap-anywhere">{{ [s.need.id, s.need.operation, s.need.version].filter(Boolean).join(' ') }}</span><UiBadge :tone="TONE[s.state]">{{ s.text }}</UiBadge>
            </li>
          </ul>
          <p v-if="states.some((s) => s.state !== 'ready')" class="text-small text-fog">Bạn vẫn tạo được bản nháp. Cài tiện ích trước khi đưa vào sử dụng.</p>
        </div>
      </div>
    </section>

    <section v-else-if="step === 'groups' && pkg" class="flex min-w-0 flex-col gap-4">
      <h4 ref="heading" tabindex="-1" :class="h">Chọn nhóm của bạn cho từng vị trí</h4>
      <p class="text-small text-slate">Tên trong ngoặc kép do người làm gói đặt. Dòng ngay dưới là việc nhóm được làm, đọc từ {{ t('quyTrinh') }}.</p>
      <UiAlert v-if="!roleList.length" tone="wait">Tổ chức chưa có nhóm nào để giao việc. Hãy tạo nhóm trước rồi cài lại.</UiAlert>
      <template v-else>
        <div v-if="pkg.slots.length > 1" class="flex flex-col gap-2 rounded-button bg-paper p-3">
          <GroupPicker single id-prefix="install-shared" legend="Cùng một nhóm" :choices="roleList" :model-value="list(shared)" @change="shared = $event[0] ?? ''" />
          <div><UiButton id="install-fill" size="sm" :disabled="!shared" @click="fillEmpty">Dùng cho các vị trí còn trống</UiButton></div>
        </div>
        <div class="grid min-w-0 items-start gap-x-7 gap-y-4 md:grid-cols-2">
          <div v-for="s in review.slots" :key="s.id" class="flex min-w-0 flex-col gap-1">
            <GroupPicker single :id-prefix="`install-slot-${s.id}`" :legend="s.label" :choices="roleList" :model-value="list(choices.slots[s.id])" @change="choices.slots[s.id] = $event[0] ?? ''" />
            <ul class="flex flex-col text-small text-slate"><li v-for="u in s.uses" :key="u" class="wrap-anywhere">{{ u }}</li></ul>
            <div v-if="!choices.slots[s.id] && suggestedRole(s.name, roleList)"><UiButton :id="`install-suggest-${s.id}`" size="sm" variant="quiet" @click="choices.slots[s.id] = suggestedRole(s.name, roleList)!.ma">Dùng nhóm cùng tên “{{ suggestedRole(s.name, roleList)!.ten }}”</UiButton></div>
          </div>
        </div>
      </template>
    </section>

    <section v-else-if="step === 'links' && pkg" class="flex min-w-0 flex-col gap-5">
      <h4 ref="heading" tabindex="-1" :class="h">Nối với dữ liệu của bạn</h4>
      <div v-for="r in rows" :key="r.id" class="flex min-w-0 flex-col gap-2">
        <UiField :id="`install-reg-${r.id}`" :label="`Sổ “${r.name}”`" :hint="r.fields.map((f) => `${f.name} (${types[f.type]})`).join(', ')">
          <UiSelect :id="`install-reg-${r.id}`" :options="r.options" :model-value="r.choice" @update:model-value="choices.registers[r.id] = String($event)" />
        </UiField>
        <UiField v-if="r.choice === NEW && !r.made" :id="`install-name-${r.id}`" label="Tên sổ mới">
          <input :id="`install-name-${r.id}`" v-model="names[r.id]" :class="input" maxlength="80" />
        </UiField>
        <UiAlert v-if="r.check?.blocks.length" tone="error">
          <p>Chưa dùng được sổ này:</p>
          <ul class="list-disc pl-5"><li v-for="b in [...r.check.blocks, ...r.check.differs]" :key="b">{{ b }}</li></ul>
        </UiAlert>
        <UiAlert v-else-if="r.check?.differs.length" tone="wait">
          <p>Sổ này khác mẫu của gói. Chỉ dùng khi các cột mang cùng ý nghĩa:</p>
          <ul class="list-disc pl-5"><li v-for="d in r.check.differs" :key="d">{{ d }}</li></ul>
        </UiAlert>
      </div>
      <div v-for="{ need, lacks } in sourceRows" :key="need.id" class="flex min-w-0 flex-col gap-2">
        <UiField :id="`install-source-${need.id}`" :label="need.name" :hint="`Cần các cột: ${need.columns.join(', ')}`">
          <UiSelect :id="`install-source-${need.id}`" :options="[{ value: '', label: 'Để sau' }, ...sources.map((s) => ({ value: s.view, label: s.nhan || s.view }))]"
            :model-value="choices.sources[need.id]" @update:model-value="choices.sources[need.id] = String($event)" />
        </UiField>
        <UiAlert v-if="lacks.length" tone="wait">Nguồn này thiếu cột {{ lacks.join(', ') }}. Khung vẽ sẽ báo để bạn chọn cột khác.</UiAlert>
      </div>
      <UiField v-for="n in needs('workflow')" :id="`install-flow-${n.id}`" :key="n.id" :label="`Nút “${n.name}” mở ${t('quyTrinh')} nào?`" hint="Thử nút sau khi tạo bản nháp để kiểm tra các mục được chuyển sang.">
        <UiSelect :id="`install-flow-${n.id}`" :options="[{ value: '', label: 'Để sau' }, ...workflows.map((w) => ({ value: w.key, label: w.name }))]"
          :model-value="choices.workflows[n.id]" @update:model-value="choices.workflows[n.id] = String($event)" />
      </UiField>
    </section>

    <section v-else-if="pkg" class="flex min-w-0 flex-col gap-4">
      <h4 ref="heading" tabindex="-1" :class="h">Kiểm tra trước khi tạo bản nháp</h4>
      <UiAlert v-if="toAgree.length" tone="wait">
        <p class="font-medium">Đánh dấu từng dòng để xác nhận bạn đồng ý:</p>
        <label v-for="(e, i) in toAgree" :key="e.key" class="mt-1.5 flex items-start gap-2 text-body">
          <input :id="`install-agree-${i}`" v-model="agreed" type="checkbox" class="mt-1 shrink-0" :value="e.key" /><span class="min-w-0 wrap-anywhere">{{ e.text }}</span>
        </label>
      </UiAlert>
      <dl class="grid gap-x-7 gap-y-3 text-body md:grid-cols-2">
        <div v-for="s in review.slots" :key="s.id"><dt class="font-medium wrap-anywhere">{{ roleName(choices.slots[s.id]) }}</dt><dd v-for="u in s.uses" :key="u" class="text-slate wrap-anywhere">{{ u }}</dd></div>
        <div v-for="r in rows" :key="r.id"><dt class="font-medium wrap-anywhere">Sổ “{{ r.name }}”</dt>
          <dd class="text-slate wrap-anywhere">{{ r.choice === NEW ? (r.made ? `Dùng sổ vừa tạo “${r.made.name}”` : `Tạo sổ mới “${names[r.id].trim()}”`) : `Dùng sổ “${books.find((b) => b.id === r.choice)?.name}”` }}</dd></div>
      </dl>
      <div v-if="does.length" class="flex flex-col gap-1.5">
        <h5 class="text-body font-medium">Khi chạy, ứng dụng này</h5>
        <ul class="list-disc pl-5 text-body"><li v-for="e in does" :key="e.key" class="wrap-anywhere">{{ e.text }}</li></ul>
      </div>
      <div v-if="later.length" class="flex flex-col gap-1.5">
        <h5 class="text-body font-medium">Làm tiếp trên khung vẽ</h5>
        <ul class="list-disc pl-5 text-body"><li v-for="x in later" :key="x.what + x.why" class="wrap-anywhere">{{ x.what }}: {{ x.why }}</li></ul>
      </div>
      <UiAlert>{{ toCreate.length ? 'Bấm nút bên dưới sẽ tạo sổ ở trên rồi mở bản nháp.' : 'Bấm nút bên dưới sẽ mở bản nháp trên khung vẽ.' }} Chưa có ai được cấp quyền và chưa có gì chạy cho tới khi bạn đưa vào sử dụng.</UiAlert>
    </section>

    <div v-if="at > 0"><UiButton id="install-back" variant="quiet" :disabled="busy" @click="go(steps[at - 1].id)">Quay lại</UiButton></div>
    <UiButton v-if="inline" id="install-next" :disabled="dialog().confirmDisabled || busy" @click="next">{{ dialog().confirmLabel }}</UiButton>
  </component>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Dùng mẫu trang": choose a file, see what the page contains, match its fields, add it as one edit. The file comes from
     somebody else, so everything in it is shown as text. -->
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import type { AppFlow } from '../../../../server/studio/app.ts'
import type { PageResource } from '../../../../server/studio/page-resource.ts'
import type { Block, Page, Workspace } from '../../../../server/studio/workspace.ts'
import { t } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import type { PickedFile } from '../canvas/model/zip-read.ts'
import { catalog } from './catalog.ts'
import { addLayout, fieldUses, firstMatches, matchOptions, readLayout, type Matches } from './layout-share.ts'

// page: the open one, where a group of blocks goes; null when nothing can be added to it.
const props = defineProps<{ flow: AppFlow; workspace: Workspace; page: Page | null }>()
const emit = defineEmits<{ add: [workspace: Workspace, page: string]; close: [] }>()
const item = shallowRef<PageResource | null>(null)
const matches = ref<Matches>({})
const error = ref('')
const busy = ref(false)
const dragging = ref(false)
const picker = ref<HTMLInputElement | null>(null)
let reading = 0

const where = computed(() => (item.value?.use === 'blocks' && props.page ? { kind: props.page.kind, step: props.page.step } : { kind: 'custom' as const, step: undefined }))
const uses = computed(() => (item.value ? fieldUses(item.value).map((u) => ({ ...u,
  options: [{ value: '', label: 'Bỏ mục này khỏi trang' }, ...matchOptions(u, props.flow, where.value.kind, where.value.step).map((f) => ({ value: f.id, label: f.name || f.id }))] })) : []))
const unmatched = computed(() => uses.value.filter((u) => !matches.value[u.id]).length)
const outline = computed(() => {
  const words = catalog()
  const rows = (blocks: Block[], depth: number): { id: string; depth: number; kind: string; title: string; text: string }[] =>
    blocks.flatMap((b) => [{ id: b.id, depth, kind: words[b.type].name, title: b.title ?? '', text: b.text ?? '' }, ...rows(b.children ?? [], depth + 1)])
  return rows(item.value?.blocks ?? [], 0)
})
const result = computed(() => (item.value ? addLayout(props.flow, props.workspace, item.value, matches.value, props.page?.id) : null))
const places = (names: string[]) => (names.length > 3 ? `${names.slice(0, 3).join(', ')} và ${names.length - 3} khối khác` : names.join(', '))

const hint = (u: typeof uses.value[number]) => [`Dùng ở: ${places(u.blocks)}.`,
  ...(u.hidden.length ? [`Mẫu ẩn mục này ở: ${places(u.hidden)}.`] : []),
  ...Object.entries(u.names).map(([name, blocks]) => `Mẫu đổi tên mục này thành “${name}” ở: ${places(blocks)}.`),
  ...(u.options.length > 1 ? [] : [u.type === 'number' ? 'Chưa có mục kiểu Số để ghép.' : 'Chưa có mục phù hợp để ghép.'])].join(' ')

async function read(files: ArrayLike<PickedFile> | null | undefined) {
  if (!files?.length) return
  const my = ++reading
  item.value = null
  error.value = files.length > 1 ? 'Chọn từng tệp một.' : ''
  if (error.value) return
  busy.value = true
  try {
    const got = await readLayout(files[0])
    if (my !== reading) return
    item.value = got
    matches.value = firstMatches(got, props.flow, where.value.kind, where.value.step)
  } catch (e) {
    if (my === reading) error.value = (e as Error).message || 'Chưa đọc được tệp này.'
  } finally { if (my === reading) busy.value = false }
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
const add = () => { if (result.value?.ok) emit('add', result.value.workspace, result.value.id) }
</script>

<template>
  <UiDialog open wide title="Dùng mẫu trang" :confirm-label="item?.use === 'blocks' ? 'Thêm khối vào trang' : 'Thêm trang'" :confirm-disabled="!result?.ok" @close="emit('close')" @confirm="add">
    <input id="pb-layout-file" ref="picker" type="file" accept=".json,.zip" tabindex="-1" aria-hidden="true" class="sr-only" @change="pick" />
    <div class="flex flex-col items-center gap-2 rounded-md border border-dashed p-4 text-center text-small text-steel" :class="dragging ? 'border-blue bg-blue-tint' : 'border-smoke'"
      @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="drop">
      <UiButton id="pb-layout-pick" data-autofocus @click="picker?.click()">{{ item ? 'Chọn tệp khác' : 'Chọn tệp' }}</UiButton>
      <span v-if="busy" role="status">Đang đọc tệp…</span>
      <span v-else>Tệp JSON hoặc ZIP của một mẫu trang. Có thể kéo tệp vào đây.</span>
    </div>
    <UiAlert v-if="error" id="pb-layout-error" tone="error"><p class="wrap-anywhere">{{ error }}</p></UiAlert>

    <template v-if="item">
      <div>
        <h4 class="text-body font-semibold wrap-anywhere">{{ item.title }}</h4>
        <p class="text-small text-steel wrap-anywhere">Phiên bản {{ item.version }}. {{ item.use === 'page' ? 'Thêm thành một trang mới.' : page ? `Thêm vào cuối trang “${page.title}”.` : 'Đây là một nhóm khối, cần mở một trang để thêm vào.' }}</p>
      </div>
      <UiAlert v-if="result && !result.ok" id="pb-layout-problem" tone="error"><p class="wrap-anywhere">{{ result.problem }}</p></UiAlert>
      <div class="grid min-w-0 items-start gap-x-7 gap-y-4 md:grid-cols-2">
        <section class="flex min-w-0 flex-col gap-2" aria-labelledby="pb-layout-has">
          <h5 id="pb-layout-has" class="text-small font-semibold text-charcoal">Có trong mẫu ({{ outline.length }} khối)</h5>
          <ul class="flex flex-col gap-1.5">
            <li v-for="b in outline" :key="b.id" class="min-w-0 text-small" :style="{ paddingLeft: `${b.depth * 16}px` }">
              <span class="font-medium text-charcoal">{{ b.kind }}</span><span v-if="b.title" class="wrap-anywhere text-slate">: {{ b.title }}</span>
              <p v-if="b.text" class="line-clamp-3 whitespace-pre-line text-steel wrap-anywhere">{{ b.text }}</p>
            </li>
          </ul>
        </section>
        <section class="flex min-w-0 flex-col gap-3" aria-labelledby="pb-layout-match">
          <div>
            <h5 id="pb-layout-match" class="text-small font-semibold text-charcoal">Ghép với mục của {{ t('quyTrinh') }} này</h5>
            <p class="mt-1 text-small text-steel">{{ uses.length ? 'Mục trùng mã đã được chọn sẵn, hãy kiểm tra lại.' : 'Mẫu này không dùng mục nào, thêm được ngay.' }}</p>
          </div>
          <UiField v-for="(u, i) in uses" :id="`pb-match-${i}`" :key="u.id" :label="u.label ? `${u.label} (${u.id})` : u.id"
            :hint="hint(u)" class="wrap-anywhere">
            <UiSelect :id="`pb-match-${i}`" :options="u.options" :model-value="matches[u.id] ?? ''" @update:model-value="matches = { ...matches, [u.id]: String($event) }" />
          </UiField>
        </section>
      </div>
      <UiAlert v-if="unmatched || (result?.ok && result.todo.length)" id="pb-layout-after">
        <p v-if="unmatched">{{ unmatched }} mục chưa ghép sẽ được bỏ khỏi các khối, cùng số liệu và điều kiện dựa vào mục đó.</p>
        <template v-if="result?.ok && result.todo.length">
          <p>Sau khi thêm, bạn cần làm trong trang:</p>
          <ul class="list-disc pl-5"><li v-for="x in result.todo" :key="x" class="wrap-anywhere">{{ x }}</li></ul>
        </template>
      </UiAlert>
    </template>
  </UiDialog>
</template>

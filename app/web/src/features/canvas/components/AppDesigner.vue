<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Giao diện": the application the open workflow becomes. It reads the Canvas's graph and answers with ops for it; it keeps no
     draft of its own. The page builder lists the pages, which are generated and which were customized; the bar above it holds the
     settings and what stops a deploy. -->
<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, ref, shallowRef, watch, type PropType } from 'vue'
import type { AdminProcessesResponse } from '../../../../../server/workflow/types.ts'
import type { Summary } from '../../../../../server/registers/model.ts'
import type { Workspace } from '../../../../../server/studio/workspace.ts'
import { api } from '../../../core/api.ts'
import { t, T } from '../../../core/terms.ts'
import PageLoading from '../../../layout/PageLoading.vue'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import { loadPageBuilder } from '../model/app-builder.ts'
import { appOf, repairOps, workspaceIn, workspaceOps, type PageRef } from '../model/app-workspace.ts'
import { isLinkFinding, issueCount, linkIssues, meansLink, type LinkBook } from '../model/record-link.ts'
import type { CanvasCatalogRole, CanvasGraph } from '../model/types.ts'
import AppRecordLink from './AppRecordLink.vue'
import AppSettings, { type LinkList } from './AppSettings.vue'

const PageBuilder = defineAsyncComponent({ loader: loadPageBuilder, loadingComponent: PageLoading, errorComponent: PageLoading })

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  roles: { type: Array as PropType<CanvasCatalogRole[]>, default: () => [] },
  focus: { type: Object as PropType<PageRef | null>, default: null },
  todo: { type: Number, default: 0 }, // errors left in the workflow itself
  readonly: Boolean,
  goal: { type: String, default: 'triển khai' },
})
const emit = defineEmits(['ops', 'todo'])
const app = computed(() => appOf(props.graph))
const workspace = computed(() => workspaceIn(props.graph))
const defaults = computed(() => ({ subject: props.graph.process.name, create: props.graph.nodes.find((n) => n.kind === 'start')?.name || `Ví dụ: Tạo ${t('hoSo')}` }))
// The register link has no page of its own: its findings are counted, and open, at its section in the settings.
const pageFindings = computed(() => app.value.findings.filter((f) => !isLinkFinding(f)))
const faulty = computed(() => app.value.pages.filter((p) => pageFindings.value.some((f) => f.page === p.id)))
const canRepair = computed(() => !props.readonly && app.value.findings.length > 0 && repairOps(props.graph).length > 0)

// The page builder opens this place each time a new one is given; after that it keeps its own.
const at = shallowRef<PageRef | undefined>(props.focus ?? undefined)
watch(() => props.focus, (f) => {
  if (!f) return
  at.value = f
  openLinkAt(f)
})
const openLinkAt = (f: PageRef) => { if (f.link || meansLink(app.value.findings, f)) openLink() }

const settings = ref(false)
const refused = ref('')
function change(patch: Partial<Workspace>) {
  const ops = workspaceOps(props.graph, patch)
  refused.value = ops ? '' : 'Chưa lưu được thay đổi này: nội dung quá dài hoặc có giá trị không hợp lệ.'
  if (ops?.length) emit('ops', ops)
}
const fix = () => { refused.value = ''; emit('ops', repairOps(props.graph)) }

const none = () => ({ items: [], error: '', loading: true })
const registers = shallowRef<LinkList<LinkBook>>(none())
const workflows = shallowRef<LinkList>(none())
async function read<X, Y>(into: { value: LinkList<Y> }, path: string, item: (x: X) => Y) {
  into.value = none()
  try {
    into.value = { items: (await api<X[]>(path)).map(item), error: '', loading: false }
  } catch (e) {
    into.value = { items: [], error: (e as Error).message || 'Lỗi không rõ', loading: false }
  }
}
const load = () => {
  void read<Summary, LinkBook>(registers, '/registers', (b) => b)
  void read<AdminProcessesResponse[number], LinkList['items'][number]>(workflows, '/admin/processes', (p) => ({ id: p.key, name: p.name ?? p.key }))
}
onMounted(() => { load(); if (props.focus) openLinkAt(props.focus) })
const linkFaults = computed(() => {
  const { items, loading, error } = registers.value
  return issueCount(linkIssues(props.graph, loading || error ? undefined : items.find((b) => b.id === workspace.value.record?.register) ?? null))
})
async function openLink() {
  settings.value = true
  await nextTick()
  // After the dialog has moved the focus to its first control.
  setTimeout(() => { const place = document.getElementById('app-record'); place?.focus(); place?.scrollIntoView({ block: 'start' }) })
}
const otherWorkflows = computed((): LinkList => ({ ...workflows.value, items: workflows.value.items.filter((x) => x.id !== props.graph.process.key) }))
const builderWorkflows = computed(() => otherWorkflows.value.items.map(({ id, name }) => ({ key: id, name })))
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
    <div class="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-ash bg-canvas px-3 py-2 text-small">
      <UiButton id="app-settings" size="sm" @click="settings = true">Thiết lập ứng dụng</UiButton>
      <div v-if="faulty.length || linkFaults" class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1" role="status">
        <span class="font-semibold text-red-deep">{{ pageFindings.length + linkFaults }} chỗ cần sửa trước khi {{ goal }}:</span>
        <button v-for="p in faulty" :id="`app-page-${p.id}`" :key="p.id" type="button" class="max-w-full cursor-pointer text-left text-red-deep underline underline-offset-2 wrap-anywhere" @click="at = { page: p.id }">{{ p.title }}</button>
        <button v-if="linkFaults" id="app-record-open" type="button" class="cursor-pointer text-left text-red-deep underline underline-offset-2" @click="openLink">Lưu vào sổ dữ liệu</button>
        <UiButton v-if="canRepair" id="app-repair" size="sm" :title="`Gỡ các liên kết tới bước hoặc mục không còn trong ${t('quyTrinh')}, giữ nguyên phần khác. Hoàn tác được.`" @click="fix">Sửa giúp</UiButton>
      </div>
      <p v-else class="min-w-0 text-slate">Trang bạn chưa sửa sẽ tự đổi khi {{ t('quyTrinh') }} đổi.</p>
      <UiButton v-if="todo" id="app-todo" class="ml-auto text-small!" variant="link" @click="emit('todo')">{{ `${T('quyTrinh')} còn ${todo} việc cần làm` }}</UiButton>
    </div>
    <UiAlert v-if="refused && !settings" tone="error">{{ refused }}</UiAlert>
    <PageBuilder class="min-h-0 flex-1" :graph="graph" :workspace="workspace" :roles="roles" :registers="registers.items" :workflows="builderWorkflows" :readonly="readonly" :focus="at"
      @update:workspace="change($event)" @repair="fix" />
    <AppSettings :open="settings" :workspace="workspace" :defaults="defaults" :registers="registers" :workflows="otherWorkflows" :error="refused" :readonly="readonly"
      @change="change" @retry="load" @close="(settings = false, refused = '')">
      <AppRecordLink :graph="graph" :registers="registers" :readonly="readonly" @change="change" @retry="load" />
    </AppSettings>
  </div>
</template>

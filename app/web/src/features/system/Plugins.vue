<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Extensions for quan-tri-he-thong, in one list: those in use, then those the connected catalogs offer. A link from the community
     hub (?plugin=) opens that one; it never adds anything by itself. -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CatalogListedEntry, CatalogSummary, PluginCatalogImportResponse, PluginCatalogRefreshResponse, PluginCatalogResponse, PluginInstallResponse, PluginListItem, PluginSecretResponse, PluginsListResponse } from '../../../../server/plugins/types.ts'
import { api } from '../../core/api.ts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../core/run.ts'
import type { ParsedRoute } from '../../core/router.ts'
import { shortDateTime } from '../../core/format.ts'
import { t } from '../../core/terms.ts'
import { pages } from '../../layout/nav.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import { installOutcome, installedState, linkedPlugin, twoLists, type AddFrom, type Installed } from './plugin-admin.ts'
import { filterEntries, trustLabel } from './plugin-catalog.ts'
import PluginAdd from './PluginAdd.vue'
import PluginRun, { type RunView } from './PluginRun.vue'
import PluginSheet from './PluginSheet.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'

defineProps<{ busy?: string }>()
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE, ref<ParsedRoute>({ name: 'plugins', params: {}, query: {} }))

const plugins = ref<PluginListItem[] | null>(null)
const entries = ref<CatalogListedEntry[]>([])
const catalogs = ref<CatalogSummary[] | null>(null)
const failed = ref('')
const catalogFailed = ref('')
const q = ref('')
const lists = computed(() => twoLists(plugins.value ?? [], entries.value))
const installed = computed(() => { const hit = new Set(filterEntries(lists.value.installed.map((p) => ({ id: p.id, title: p.manifest.title, author: p.manifest.author })), q.value).map((x) => x.id)); return lists.value.installed.filter((p) => hit.has(p.id)) })
const addable = computed(() => filterEntries(lists.value.addable, q.value))

const readInstalled = async () => {
  try { plugins.value = await api<PluginsListResponse>('/admin/plugins'); failed.value = '' } catch (e) { failed.value = (e as Error).message }
}
const take = (r: PluginCatalogResponse) => { entries.value = r.entries; catalogs.value = r.catalogs; catalogFailed.value = '' }
const readCatalog = async () => { try { take(await api<PluginCatalogResponse>('/admin/plugins/catalog')) } catch (e) { catalogFailed.value = (e as Error).message } }
// A slow catalog does not hold back what is installed.
const load = () => run('Đang tải…', async () => { await Promise.all([readInstalled(), readCatalog()]); openLinked() })
const refresh = () => run('Đang tải lại kho…', async () => {
  try {
    const r = await api<PluginCatalogRefreshResponse>('/admin/plugins/catalog/refresh', { method: 'POST' })
    take(r)
    const bad = r.results.filter((x) => !x.ok)
    toast(bad.length ? { title: 'Có kho chưa tải lại được', message: bad.map((x) => x.error).join('; '), tone: 'bad' } : { title: 'Đã tải lại kho' })
  } catch (e) { catalogFailed.value = (e as Error).message }
})

// --- a service that has just been started or switched on calls back within seconds: look again, quietly, for two minutes ---
const EVERY_MS = 5000
let looks = 0
let timer: ReturnType<typeof setTimeout> | undefined
function watchCallbacks() {
  clearTimeout(timer)
  looks = 24
  const next = () => { timer = setTimeout(async () => {
    if (!plugins.value?.some((p) => p.enabled && !p.connected) || --looks < 0) return
    try { plugins.value = await api<PluginsListResponse>('/admin/plugins') } catch { /* the next look may come through */ }
    if (mounted) next()
  }, EVERY_MS) }
  next()
}
let mounted = true
onBeforeUnmount(() => { mounted = false; clearTimeout(timer) })

// --- one of them open ---
const adding = ref<AddFrom | null>(null)
const running = ref<RunView | null>(null)
const keyError = ref('')
const missing = ref('')
const linked = computed(() => linkedPlugin(route.value.query))
const open = computed(() => lists.value.installed.find((p) => p.id === linked.value) ?? null)
const show = (id: string) => navigate('plugins', {}, { plugin: id })
const hide = () => navigate('plugins')
// The link names one that is not installed: its rights are shown, as if "Thêm" had been pressed.
function openLinked() {
  missing.value = ''
  if (!linked.value || !plugins.value || open.value || !catalogs.value) return
  const entry = lists.value.addable.find((e) => e.id === linked.value)
  if (entry) adding.value = { mode: 'catalog', entry }
  else { missing.value = linked.value; connect.value = true }
}
function closeAdd() { adding.value = null; if (linked.value && !open.value) hide() }

async function added(done: PluginInstallResponse) {
  const kind = installOutcome(done) === 'upgrade' ? 'upgrade' : 'new'
  adding.value = null
  hide()
  if (kind === 'upgrade' && !done.run?.docker && !done.replaceContainer) toast({ title: `Đã cập nhật ${done.plugin.manifest.title}`, message: 'Hãy chạy bản mới của dịch vụ trên máy chủ. Khóa đang dùng vẫn giữ nguyên.' })
  else running.value = { id: done.plugin.id, title: done.plugin.manifest.title, kind, clientId: done.clientId, secret: done.secret, run: done.run, replaceContainer: done.replaceContainer }
  await run('Đang tải…', async () => { await Promise.all([readInstalled(), readCatalog()]) })
  watchCallbacks()
}
const keyMade = (made: PluginSecretResponse, p: { id: string; title: string }, kind: 'new' | 'key') => { running.value = { ...p, kind, clientId: made.clientId, secret: made.secret, run: made.run }; watchCallbacks() }
const firstKey = () => run('Đang tạo khóa…', async () => {
  keyError.value = ''
  const { id, title } = running.value!
  try { keyMade(await api<PluginSecretResponse>(`/admin/plugins/${encodeURIComponent(id)}/secret`, { method: 'POST' }), { id, title }, 'new') } catch (e) { keyError.value = (e as Error).message }
})
function closeRun() { const id = running.value!.id; running.value = null; keyError.value = ''; nextTick(() => document.getElementById(`plugin-${id}`)?.focus()) }

// --- on and off ---
const stopping = ref<Installed | null>(null)
const toggleError = ref('')
const setOn = (p: Installed, on: boolean) => run('Đang lưu…', async () => {
  toggleError.value = ''
  try {
    await api(`/admin/plugins/${encodeURIComponent(p.id)}/${on ? 'enable' : 'disable'}`, { method: 'POST' })
    stopping.value = null
    toast({ title: `${on ? 'Đã bật' : 'Đã tắt'} ${p.manifest.title}` })
  } catch (e) {
    toggleError.value = (e as Error).message
    if (!stopping.value) toast({ title: `Chưa ${on ? 'bật' : 'tắt'} được ${p.manifest.title}`, message: toggleError.value, tone: 'bad' })
    return
  }
  await readInstalled()
  watchCallbacks()
})
const toggle = (p: Installed) => { toggleError.value = ''; if (p.enabled && p.usedBy.length) stopping.value = p; else setOn(p, !p.enabled) }

// --- a catalog as one file, for a server without the internet ---
const connect = ref(false)
const showConnect = () => { connect.value = true; nextTick(() => document.querySelector<HTMLElement>('#plugin-connect summary')?.focus()) }
const importError = ref('')
async function importBundle(e: Event) {
  const box = e.target as HTMLInputElement, file = box.files?.[0]
  if (!file) return
  await run('Đang nhập kho…', async () => {
    importError.value = ''
    let bundle: unknown
    try { bundle = JSON.parse(await file.text()) } catch { importError.value = `“${file.name}” không phải tệp kho tiện ích. Tệp đúng thường có tên bundle.json.`; return }
    try {
      const r = await api<PluginCatalogImportResponse>('/admin/plugins/catalog/import', { method: 'POST', body: bundle })
      toast({ title: `Đã nhập kho ${r.catalog.name}`, message: `${r.catalog.plugins} tiện ích` })
      await Promise.all([readInstalled(), readCatalog()])
    } catch (err) { importError.value = (err as Error).message }
  })
  box.value = ''
}
const OFFICIAL = 'PLUGIN_CATALOGS=https://raw.githubusercontent.com/giabuh/PlacetFlow/main/catalog/index.json\nPLUGIN_TRUSTED_KEYS=338724b62ee33b61:BDbgmpuswtIytOczFyIBGAW2mZNrLzY7diprrDb25c4='
async function copyLines() {
  try { await navigator.clipboard.writeText(OFFICIAL); toast({ title: 'Đã sao chép hai dòng' }) } catch { toast({ title: 'Không sao chép được', message: 'Hãy chọn hai dòng và sao chép bằng tay.', tone: 'bad' }) }
}

onMounted(load)
watch(inject(RELOAD)!, load)
watch(linked, (id, before) => { if (id && id !== before && !adding.value) openLinked() })
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader :title="pages().plugins.title" :description="pages().plugins.desc" />
    <input id="plugin-search" v-model="q" type="search" :class="[input, 'sm:w-75']" placeholder="Tìm tiện ích, không cần gõ dấu" aria-label="Tìm tiện ích" autocomplete="off" />
    <UiAlert v-if="missing" tone="wait">Chưa thấy tiện ích “{{ missing }}” trong kho nào đang nối. Xem Cách nối kho ở cuối trang.</UiAlert>

    <UiPanel title="Đang có" flush>
      <UiAlert v-if="failed" tone="error" class="m-4.5">Chưa tải được danh sách: {{ failed }}<template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template></UiAlert>
      <ul v-if="installed.length" class="divide-y divide-ash">
        <UiRow v-for="p in installed" :key="p.id">
          <template #title><button :id="`plugin-${p.id}`" type="button" class="min-w-0 cursor-pointer py-0.5 text-left font-semibold wrap-anywhere hover:text-blue hover:underline" @click="show(p.id)">{{ p.manifest.title }}</button></template>
          <template #status><UiBadge :tone="installedState(p)[0]">{{ installedState(p)[1] }}</UiBadge></template>
          <template #meta>{{ [p.manifest.description, p.usedBy.length ? `${p.usedBy.length} ${t('quyTrinh')} đang dùng` : `chưa có ${t('quyTrinh')} nào dùng`].filter(Boolean).join(' · ') }}</template>
          <template #action>
            <UiButton v-if="p.update" size="sm" :disabled="!!busy" :aria-label="`Cập nhật ${p.manifest.title} lên ${p.update.version}`" @click="adding = { mode: 'catalog', entry: p.update }">Cập nhật</UiButton>
            <UiButton v-else size="sm" :disabled="!!busy" :aria-label="`${p.enabled ? 'Tắt' : 'Bật'} ${p.manifest.title}`" @click="toggle(p)">{{ p.enabled ? 'Tắt' : 'Bật' }}</UiButton>
          </template>
        </UiRow>
      </ul>
      <p v-else-if="!failed" class="px-4.5 py-6 text-steel" :role="plugins ? undefined : 'status'">{{ !plugins ? 'Đang tải…' : q.trim() && plugins.length ? 'Không có tiện ích nào khớp.' : 'Chưa thêm tiện ích nào.' }}</p>
    </UiPanel>

    <UiPanel title="Có thể thêm" flush>
      <template v-if="catalogs?.length" #actions><UiButton id="catalog-refresh" size="sm" icon="refresh-cw" :disabled="!!busy" @click="refresh">Tải lại kho</UiButton></template>
      <UiAlert v-if="catalogFailed" tone="error" class="m-4.5">Chưa tải được kho: {{ catalogFailed }}<template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template></UiAlert>
      <UiAlert v-for="c in (catalogs ?? []).filter((x) => x.error)" :key="c.url" tone="wait" class="m-4.5">Kho {{ c.name || c.url }}: {{ c.error }}</UiAlert>
      <ul v-if="addable.length" class="divide-y divide-ash">
        <UiRow v-for="e in addable" :key="`${e.catalog.url} ${e.id}`">
          <template #title><span class="min-w-0 py-0.5 font-semibold wrap-anywhere">{{ e.title }}</span></template>
          <template #meta>{{ [e.description, e.author?.name, trustLabel(e.trust)].filter(Boolean).join(' · ') }}</template>
          <template #action><UiButton :id="`add-${e.id}`" size="sm" icon="plus" :disabled="!!busy" :aria-label="`Thêm ${e.title}`" @click="adding = { mode: 'catalog', entry: e }">Thêm</UiButton></template>
        </UiRow>
      </ul>
      <template v-else-if="!catalogFailed">
        <p v-if="!catalogs" role="status" class="px-4.5 py-6 text-steel">Đang tải…</p>
        <UiEmpty v-else-if="!catalogs.length" icon="puzzle" title="Máy chủ chưa nối với kho tiện ích nào" text="Kho tiện ích là nơi có sẵn các tiện ích để thêm bằng một lần bấm. Chưa nối thì mọi trang vẫn chạy như thường."><template #action><UiButton id="catalog-connect" @click="showConnect">Cách nối kho</UiButton></template></UiEmpty>
        <p v-else class="px-4.5 py-6 text-steel">{{ q.trim() && lists.addable.length ? 'Không có tiện ích nào khớp.' : 'Đã thêm hết các tiện ích trong kho.' }}</p>
      </template>
      <p v-if="catalogs?.some((c) => c.fetchedAt)" class="border-t border-ash px-4.5 py-3 text-small text-steel">Từ {{ catalogs.filter((c) => c.fetchedAt).map((c) => `${c.name || c.url} (tải lúc ${shortDateTime(c.fetchedAt)})`).join(', ') }}</p>
    </UiPanel>

    <UiDisclosure id="plugin-other" framed summary="Cách khác để thêm tiện ích">
      <div class="flex flex-col gap-3">
        <UiAlert v-if="importError" tone="error">{{ importError }}</UiAlert>
        <div class="flex flex-wrap gap-2">
          <UiButton id="plugin-from-url" :disabled="!!busy" @click="adding = { mode: 'url' }">Từ địa chỉ</UiButton>
          <UiButton id="plugin-from-file" :disabled="!!busy" @click="adding = { mode: 'file' }">Từ tệp plugin.json</UiButton>
          <label class="focus-frame inline-flex h-10 cursor-pointer items-center rounded-button border border-field bg-canvas px-4 text-body font-semibold text-charcoal hover:border-steel hover:bg-paper" :class="busy && 'pointer-events-none opacity-55'">Nhập cả kho từ tệp<input id="plugin-bundle" type="file" accept=".json,application/json" class="sr-only" :disabled="!!busy" @change="importBundle" /></label>
        </div>
        <p class="text-small text-steel">Nhập cả kho từ tệp dùng cho máy chủ không có internet.</p>
      </div>
    </UiDisclosure>
    <UiDisclosure id="plugin-connect" v-model:open="connect" framed summary="Cách nối kho">
      <div class="flex flex-col items-start gap-3 text-body">
        <p>Thêm hai dòng này vào tệp <code class="font-mono text-small">.env</code> trên máy chủ, rồi khởi động lại bằng <code class="font-mono text-small select-all">docker compose up -d app</code></p>
        <pre class="max-w-full overflow-x-auto rounded-input border border-ash bg-paper px-3.5 py-3 font-mono text-small select-all" tabindex="0">{{ OFFICIAL }}</pre>
        <UiButton size="sm" icon="copy" @click="copyLines">Sao chép hai dòng</UiButton>
        <p class="text-small text-steel">Đây là kho chính thức của PlacetFlow. Thêm kho khác: nối địa chỉ và khóa của kho đó vào cuối từng dòng, cách nhau bằng dấu phẩy.</p>
      </div>
    </UiDisclosure>
  </div>

  <PluginSheet v-if="open && !adding && !running" :it="open" :busy="busy" @close="hide" @toggle="toggle(open)" @update="adding = { mode: 'catalog', entry: open.update! }" @source="adding = { mode: 'catalog', entry: open.elsewhere! }"
    @key="keyMade($event, { id: open.id, title: open.manifest.title }, 'key')" @changed="readInstalled" @removed="hide(); load()" />
  <PluginAdd v-if="adding" :from="adding" :busy="busy" @close="closeAdd" @done="added" />
  <PluginRun v-if="running" :it="running" :connected="!!plugins?.find((p) => p.id === running!.id)?.connected" :error="keyError" :busy="busy" @close="closeRun" @key="firstKey" />
  <UiDialog :open="!!stopping" :title="`Tắt ${stopping?.manifest.title ?? ''}?`" :description="`Các ${t('quyTrinh')} sau sẽ dừng ở bước dùng tiện ích này cho đến khi bật lại.`" confirm-label="Tắt" :busy="!!busy" @close="stopping = null" @confirm="setOn(stopping!, false)">
    <UiAlert v-if="toggleError" tone="error">{{ toggleError }}</UiAlert>
    <ul class="list-disc pl-5 text-body"><li v-for="p in stopping?.usedBy" :key="p.key">{{ p.name || p.key }}</li></ul>
  </UiDialog>
</template>

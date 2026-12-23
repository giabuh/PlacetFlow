<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Plugin catalog tab: signed catalogs, install from a catalog or a URL, offline bundle. The server does every check; this page only shows its answers. -->
<script setup lang="ts">
import { ref, computed, inject, onMounted, nextTick, type PropType } from 'vue'
import type { CatalogListedEntry, CatalogSummary, PluginCatalogImportResponse, PluginCatalogRefreshResponse, PluginCatalogResponse, PluginInstallResponse, PluginManifest, PluginPreviewResponse, PluginUsedProcess, RunSnippetResult } from '../../../../server/plugins/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN } from '../../core/run.ts'
import { shortDateTime } from '../../core/format.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import { permissionLines, installState, installOutcome, deepLinkOf } from './plugin-admin.ts'
import { entryBadge, trustLabel, trustTone, actionOf, filterEntries, shortSha, sourceChanged, replaceContainerNote } from './plugin-catalog.ts'
import { t } from '../../core/terms.ts'

type FailureView = { message: string; code?: string; list: string[] }
type CatalogTarget = { mode: 'catalog'; entry: CatalogListedEntry }
type InstallTarget = CatalogTarget | { mode: 'url'; entry?: CatalogListedEntry }
type ValidPreview = PluginPreviewResponse & { manifest: PluginManifest; upgrade: NonNullable<PluginPreviewResponse['upgrade']> }
type InstallResultView = {
  id: string
  clientId: string
  secret?: string | null
  message?: string
  run?: RunSnippetResult & Record<string, string | null | undefined>
  upgrade: boolean
  replaceContainer?: true
}

const props = defineProps({ busy: String, focus: String as PropType<string | null> })
const emit = defineEmits(['changed'])
const run = inject(RUN)!

const entries = ref<CatalogListedEntry[]>([])
const catalogs = ref<CatalogSummary[]>([])
const loaded = ref(false)
const pageError = ref('')
const q = ref('')
const shown = computed(() => filterEntries(entries.value, q.value))

// Deep link (?plugin=): search by id so the entry is on page 1, ring it and scroll to it; never installs anything.
const missing = ref(false)
let focused = false
async function showFocus() {
  if (focused || !props.focus) return
  focused = true
  const l = deepLinkOf({ tab: 'catalog', plugin: props.focus }, entries.value.map((e) => e.id))
  missing.value = l.missing
  if (!l.plugin || l.missing) return
  q.value = l.plugin
  await nextTick()
  ;[...document.querySelectorAll<HTMLElement>('[data-plugin-entry]')].find((el) => el.dataset.pluginEntry === l.plugin && el.offsetParent)?.scrollIntoView({ block: 'center' })
}
const take = (r: PluginCatalogResponse) => { entries.value = r.entries; catalogs.value = r.catalogs; loaded.value = true; pageError.value = ''; showFocus() }
const load = () => run('Đang tải danh mục…', async () => {
  importError.value = ''
  try { take(await api<PluginCatalogResponse>('/admin/plugins/catalog')) } catch (e) { pageError.value = (e as Error).message }
})
const refresh = () => run('Đang làm mới danh mục…', async () => {
  importError.value = ''
  try {
    const r = await api<PluginCatalogRefreshResponse>('/admin/plugins/catalog/refresh', { method: 'POST' })
    take(r)
    const bad = (r.results ?? []).filter((x) => x.ok === false)
    toast(bad.length ? { title: 'Có danh mục chưa làm mới được', message: bad.map((x) => x.error).join('; '), tone: 'bad' } : { title: 'Đã làm mới danh mục' })
  } catch (e) { pageError.value = (e as Error).message }
})

const columns = [
  { key: 'title', label: 'Plugin', primary: true },
  { key: 'version', label: 'Phiên bản' },
  { key: 'author', label: 'Tác giả' },
  { key: 'trust', label: 'Độ tin cậy' },
  { key: 'state', label: 'Trạng thái' },
  { key: 'actions', label: 'Thao tác', actions: true },
]

const failure = (e: ApiError): FailureView => ({ message: e.message, code: e.body?.code, list: (e.body?.problems as string[] | undefined) ?? ((e.body?.usedBy as PluginUsedProcess[] | undefined) ?? []).map((p) => p.name || p.key) })

// --- install dialog: target is { mode: 'catalog', entry } or { mode: 'url' } ---
const target = ref<InstallTarget | null>(null)
const url = ref('')
const preview = ref<PluginPreviewResponse | null>(null)
const confirmUnsigned = ref(false)
const replaceSource = ref(false)
const installError = ref<FailureView | null>(null)
const state = computed(() => (preview.value ? installState(preview.value) : null))
const lines = computed(() => (state.value && state.value !== 'invalid' ? permissionLines(preview.value!.manifest!) : []))
const isUrl = computed(() => target.value?.mode === 'url')
const needsReplace = computed(() => (target.value?.entry && actionOf(target.value.entry) === 'thay-nguon') || sourceChanged(preview.value, installError.value))

function openCatalog(entry: CatalogListedEntry) { target.value = { mode: 'catalog', entry }; preview.value = null; installError.value = null; confirmUnsigned.value = false; replaceSource.value = false; previewNow() }
function openUrl() { target.value = { mode: 'url' }; url.value = ''; preview.value = null; installError.value = null; confirmUnsigned.value = false; replaceSource.value = false }
const closeInstall = () => { target.value = null }
const edited = () => { preview.value = null; installError.value = null; confirmUnsigned.value = false }

const idVersion = () => ({ id: target.value!.entry!.id, version: target.value!.entry!.version, catalog: target.value!.entry!.catalog.url })
const previewNow = () => run('Đang xem trước…', async () => {
  installError.value = null
  try {
    preview.value = isUrl.value
      ? await api<PluginPreviewResponse>('/admin/plugins/url/preview', { method: 'POST', body: { url: url.value.trim() } })
      : await api<PluginPreviewResponse>('/admin/plugins/catalog/preview', { method: 'POST', body: idVersion() })
  } catch (e) { installError.value = failure(e as ApiError) }
})

const result = ref<InstallResultView | null>(null) // { id, clientId, secret, message, run }
const doInstall = () => run('Đang cài…', async () => {
  installError.value = null
  try {
    const done = isUrl.value
      ? await api<PluginInstallResponse>('/admin/plugins/url/install', { method: 'POST', body: { url: url.value.trim(), confirmUnsigned: confirmUnsigned.value, ...(replaceSource.value ? { replaceSource: true } : {}) } })
      : await api<PluginInstallResponse>('/admin/plugins/catalog/install', { method: 'POST', body: { ...idVersion(), ...(replaceSource.value ? { replaceSource: true } : {}) } })
    target.value = null
    if (installOutcome(done) === 'upgrade') toast({ title: `Đã cập nhật ${done.plugin.id} lên ${done.plugin.version}`, message: 'Secret hiện tại vẫn dùng được.' })
    const upgrade = installOutcome(done) === 'upgrade'
    result.value = upgrade && !done.run?.docker && !done.replaceContainer ? null : { id: done.plugin.id, clientId: done.clientId, secret: done.secret, message: done.message, run: done.run, upgrade, replaceContainer: done.replaceContainer }
    emit('changed')
    await load()
  } catch (e) { installError.value = failure(e as ApiError) }
})
const onConfirm = () => (preview.value ? doInstall() : previewNow())

const confirmDisabled = computed(() => {
  if (isUrl.value && !url.value.trim()) return true
  if (!preview.value) return false
  return state.value === 'invalid' || (isUrl.value && !confirmUnsigned.value) || (needsReplace.value && !replaceSource.value)
})

// --- after install: secret once + run snippet, copy buttons ---
async function copy(text: string | null | undefined, what: string) {
  try { await navigator.clipboard.writeText(text!); toast({ title: `Đã sao chép ${what}` }) } catch {
    toast({ title: 'Không sao chép được', message: 'Hãy chọn nội dung và sao chép bằng tay.', tone: 'bad' })
  }
}

// --- offline bundle ---
const importError = ref('')
async function importBundle(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (!file) return
  importError.value = ''
  await run('Đang nhập gói…', async () => {
    let bundle: unknown
    try { bundle = JSON.parse(await file.text()) } catch { importError.value = 'Tệp không phải JSON hợp lệ. Hãy chọn đúng gói danh mục ngoại tuyến.'; return }
    try {
      const r = await api<PluginCatalogImportResponse>('/admin/plugins/catalog/import', { method: 'POST', body: bundle })
      toast({ title: 'Đã nhập gói ngoại tuyến', message: r.catalog?.name ? `Danh mục: ${r.catalog.name}` : undefined })
      take(await api<PluginCatalogResponse>('/admin/plugins/catalog'))
    } catch (err) { importError.value = (err as Error).message }
  })
}

onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="pageError" tone="error">
      <span>{{ pageError }}</span>
      <UiButton v-if="!loaded" variant="quiet" class="ml-2" :disabled="!!busy" @click="load">Thử lại</UiButton>
    </UiAlert>
    <UiAlert v-if="importError" tone="error">{{ importError }}</UiAlert>
    <UiAlert v-if="missing" tone="wait">Chưa thấy plugin <span class="font-mono">{{ focus }}</span> trong danh mục: kiểm tra PLUGIN_CATALOGS và PLUGIN_TRUSTED_KEYS trong .env</UiAlert>

    <UiPanel title="Danh mục plugin" description="Plugin đã được ký bởi nơi phát hành. Hệ thống kiểm chữ ký và mã sha256 trước khi cài." flush>
      <template #actions>
        <UiButton :disabled="!!busy" @click="refresh">Làm mới</UiButton>
        <UiButton :disabled="!!busy" @click="openUrl">Cài từ đường dẫn</UiButton>
        <label class="inline-flex h-10 cursor-pointer focus-frame items-center rounded-button border border-field bg-canvas px-4 text-body font-semibold text-charcoal hover:border-steel hover:bg-paper" :class="busy ? 'pointer-events-none opacity-50' : ''">
          Nhập gói ngoại tuyến
          <input type="file" accept=".json,application/json" class="sr-only" :disabled="!!busy" @change="importBundle" />
        </label>
      </template>
      <ul v-if="catalogs.length" class="flex flex-col gap-1 border-b border-ash px-4 py-3 text-small">
        <li v-for="c in catalogs" :key="c.url" class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span class="font-medium">{{ c.name || c.url }}</span>
          <span v-if="c.keyId" class="font-mono text-micro text-fog">khoá {{ c.keyId }}</span>
          <span class="text-fog">{{ c.fetchedAt ? `Tải lần cuối ${shortDateTime(c.fetchedAt)}` : 'Chưa tải được' }}</span>
          <UiBadge v-if="c.error" tone="bad">{{ c.error }}</UiBadge>
        </li>
      </ul>
      <div class="px-4 py-3">
        <UiField id="catalog-q" label="Tìm plugin" hint="Theo tên, mã hoặc tác giả; không cần gõ dấu.">
          <input id="catalog-q" v-model="q" type="search" :class="input" autocomplete="off" />
        </UiField>
      </div>
      <UiTable :columns="columns" :rows="shown" :row-key="(r) => `${r.catalog.url}|${r.id}|${r.version}`" :page-size="10"
        :empty="loaded ? (q.trim() ? 'Không có plugin nào khớp.' : 'Chưa có danh mục nào có plugin. Cấu hình PLUGIN_CATALOGS hoặc nhập gói ngoại tuyến.') : busy ? 'Đang tải…' : 'Không tải được danh mục.'">
        <template #cell-title="{ row }">
          <div :data-plugin-entry="row.id" class="rounded-input" :class="focus === row.id && !missing ? 'ring-2 ring-blue' : ''">
            <span class="font-medium">{{ row.title }}</span>
            <span class="block font-mono text-micro text-fog">{{ row.id }}</span>
            <span v-if="row.description" class="block text-small text-fog">{{ row.description }}</span>
          </div>
        </template>
        <template #cell-version="{ row }"><span class="font-mono">{{ row.version }}</span><span class="block text-micro text-fog">{{ row.license }}</span></template>
        <template #cell-author="{ row }">{{ row.author?.name }}</template>
        <template #cell-trust="{ row }"><UiBadge :tone="trustTone(row.trust)">{{ trustLabel(row.trust) }}</UiBadge></template>
        <template #cell-state="{ row }"><UiBadge :tone="entryBadge(row)[0]">{{ entryBadge(row)[1] }}</UiBadge></template>
        <template #cell-actions="{ row }">
          <UiButton v-if="actionOf(row) === 'cai'" variant="quiet" :disabled="!!busy" :aria-label="`Cài ${row.id}`" @click="openCatalog(row)">Cài</UiButton>
          <UiButton v-else-if="actionOf(row) === 'cap-nhat'" variant="quiet" :disabled="!!busy" :aria-label="`Cập nhật ${row.id} lên ${row.version}`" @click="openCatalog(row)">Cập nhật lên {{ row.version }}</UiButton>
          <UiButton v-else-if="actionOf(row) === 'thay-nguon'" variant="quiet" :disabled="!!busy" :aria-label="`Thay nguồn cài đặt của ${row.id}`" @click="openCatalog(row)">Thay nguồn</UiButton>
          <span v-else-if="actionOf(row) === 'thu-hoi'" class="text-small text-red-deep">Không cài được</span>
        </template>
      </UiTable>
    </UiPanel>
  </div>

  <UiDialog :open="!!target" wide :title="isUrl ? 'Cài từ đường dẫn' : `${(target as CatalogTarget | null)?.entry.title ?? ''}`"
    :confirm-label="preview ? (state === 'upgrade' || state === 'major-blocked' ? 'Cập nhật' : 'Cài') : 'Xem trước'"
    :confirm-disabled="confirmDisabled" :busy="!!busy" @close="closeInstall" @confirm="onConfirm">
    <div class="flex flex-col gap-3">
      <UiField v-if="isUrl" id="plugin-url" label="Địa chỉ bản kê khai plugin.json" required hint="Dạng https://… Tối đa 64 KB.">
        <input id="plugin-url" v-model="url" type="url" :class="input" autocomplete="off" spellcheck="false" @input="edited" />
      </UiField>

      <UiAlert v-if="installError" tone="error">
        <p>{{ installError.message }}</p>
        <ul v-if="installError.list.length" class="mt-1.5 list-disc pl-5">
          <li v-for="item in installError.list" :key="item">{{ item }}</li>
        </ul>
      </UiAlert>

      <UiAlert v-if="state === 'invalid'" tone="error">
        <p class="font-medium">Bản kê khai chưa hợp lệ:</p>
        <ul class="mt-1.5 list-disc pl-5">
          <li v-for="p in (preview as PluginPreviewResponse).problems" :key="p">{{ p }}</li>
        </ul>
      </UiAlert>
      <template v-else-if="state">
        <div class="rounded-card border border-ash px-3.5 py-3">
          <p class="flex flex-wrap items-center gap-2 font-medium">
            {{ (preview as ValidPreview).manifest.title }}
            <span class="font-mono text-small text-fog">{{ (preview as ValidPreview).manifest.id }}@{{ (preview as ValidPreview).manifest.version }}</span>
            <UiBadge :tone="state === 'new' ? 'good' : 'wait'">{{ state === 'new' ? 'Cài mới' : `Cập nhật từ ${(preview as ValidPreview).upgrade.from}` }}</UiBadge>
          </p>
          <p v-if="(preview as ValidPreview).manifest.description" class="mt-1 text-small text-fog">{{ (preview as ValidPreview).manifest.description }}</p>
          <p v-if="(preview as ValidPreview).catalog" class="mt-2 text-small text-fog">
            Danh mục <b>{{ ((preview as ValidPreview).catalog as NonNullable<PluginPreviewResponse['catalog']>).name }}</b> · khoá ký <span class="font-mono">{{ ((preview as ValidPreview).catalog as NonNullable<PluginPreviewResponse['catalog']>).keyId }}</span> · sha256 <span class="font-mono">{{ shortSha(((preview as ValidPreview).catalog as NonNullable<PluginPreviewResponse['catalog']>).sha256) }}</span>
          </p>
          <p class="mt-2.5 text-small font-semibold">Plugin này được phép:</p>
          <ul class="mt-1 list-disc pl-5 text-body">
            <li v-for="l in lines" :key="l">{{ l }}</li>
          </ul>
        </div>
        <UiAlert v-if="state === 'major-blocked'" tone="wait">
          Đây là phiên bản lớn mới. Nếu còn {{ t('quyTrinh') }} đang dùng phiên bản lớn cũ, việc cập nhật sẽ bị từ chối cho tới khi chúng được chuyển sang phiên bản mới.
        </UiAlert>
        <UiAlert v-for="w in (preview as PluginPreviewResponse).warnings ?? []" :key="w" tone="wait">{{ w }}</UiAlert>
        <label v-if="needsReplace" class="flex items-start gap-2 text-body">
          <input v-model="replaceSource" type="checkbox" class="mt-1 size-4" />
          <span>Thay nguồn cài đặt</span>
        </label>
        <label v-if="isUrl" class="flex items-start gap-2 text-body">
          <input v-model="confirmUnsigned" type="checkbox" class="mt-1 size-4" />
          <span>Tôi hiểu plugin này chưa được ký</span>
        </label>
      </template>
    </div>
  </UiDialog>

  <UiDialog :open="!!result" info persistent wide close-label="Đã lưu, đóng" :title="result?.upgrade ? 'Đã cập nhật plugin' : 'Đã cài plugin'" @close="result = null">
    <div v-if="result" class="flex flex-col gap-3">
      <p class="text-body">Plugin <span class="font-mono">{{ result.id }}</span> đăng nhập với client <span class="font-mono">{{ result.clientId }}</span>.</p>
      <template v-if="result.secret">
        <UiAlert tone="wait">Secret chỉ hiện một lần. Dán vào câu lệnh bên dưới thay cho chỗ giữ chỗ rồi lưu lại ngay.</UiAlert>
        <div class="flex flex-wrap items-center gap-2">
          <code class="min-w-0 grow rounded-input border border-smoke bg-paper px-3 py-2 font-mono text-small break-all select-all">{{ result.secret }}</code>
          <UiButton @click="copy(result.secret, 'secret')">Sao chép secret</UiButton>
        </div>
      </template>
      <UiAlert v-else-if="result.message" tone="info">{{ result.message }}</UiAlert>
      <UiAlert v-if="result.replaceContainer" tone="wait">{{ replaceContainerNote(!!result.run?.docker) }}</UiAlert>
      <UiAlert v-if="result.run?.note" tone="info">{{ result.run.note }}</UiAlert>
      <template v-for="[key, label] in [['docker', 'Lệnh docker run'], ['compose', 'Tệp docker compose']]" :key="key">
        <div v-if="result.run?.[key]">
          <div class="mb-1 flex items-center justify-between gap-2">
            <p class="text-small font-semibold">{{ label }}</p>
            <UiButton :aria-label="`Sao chép ${label}`" @click="copy(result.run[key], label)">Sao chép</UiButton>
          </div>
          <pre class="overflow-x-auto rounded-input border border-smoke bg-paper px-3 py-2 font-mono text-small">{{ result.run[key] }}</pre>
        </div>
      </template>
    </div>
  </UiDialog>
</template>

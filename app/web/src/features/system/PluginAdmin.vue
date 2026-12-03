<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Plugins for quan-tri-he-thong: install from plugin.json after a preview of what it may read and write, turn on or off, new secret. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted } from 'vue'
import type { PluginInstallResponse, PluginListItem, PluginManifest, PluginPreviewResponse, PluginSecretResponse, PluginsListResponse, PluginUsedProcess } from '../../../../server/plugins/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN, RELOAD, ROUTE } from '../../core/run.ts'
import { shortDateTime } from '../../core/format.ts'
import type { Tone } from '../../ui/status.ts'
import { toast } from '../../ui/toast.ts'
import { textarea } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import { permissionLines, installState, installOutcome, deepLinkOf } from './plugin-admin.ts'
import { sourceLabel, sourceChanged, replaceContainerNote, revokedRunsInfo, type RevokedRunsInfo } from './plugin-catalog.ts'
import PluginCatalog from './PluginCatalog.vue'
import { t, T } from '../../core/terms.ts'

type FailureView = { message: string; code?: string; list: string[] }
type SecretView = { id: string; clientId: string; secret?: string | null; message?: string }
type ConfirmAction = { kind: 'disable' | 'secret'; plugin: PluginListItem }
type ValidPreview = PluginPreviewResponse & { manifest: PluginManifest; upgrade: NonNullable<PluginPreviewResponse['upgrade']> }

defineProps({ busy: String })
const run = inject(RUN)!

const plugins = ref<PluginListItem[]>([])
const loaded = ref(false)
const OUTCOME: Record<string, [Tone, string]> = { done: ['good', 'Xong'], failed: ['bad', 'Lỗi'], rejected: ['wait', 'Bị từ chối'] }

const pageError = ref('')
const load = () => run('Đang tải…', async () => {
  try {
    plugins.value = await api<PluginsListResponse>('/admin/plugins')
    loaded.value = true
    pageError.value = ''
  } catch (e) {
    pageError.value = (e as Error).message
  }
})

const columns = [
  { key: 'title', label: 'Tên', primary: true },
  { key: 'version', label: 'Phiên bản' },
  { key: 'enabled', label: 'Trạng thái' },
  { key: 'used', label: `${T('quyTrinh')} đang dùng` },
  { key: 'last', label: 'Lần chạy gần nhất' },
  { key: 'actions', label: 'Thao tác', actions: true },
]

// What the BFF refused with, as the admin reads it: the message, and under it the problems (400) or the processes (409).
const failure = (e: ApiError): FailureView => ({ message: e.message, code: e.body?.code, list: (e.body?.problems as string[] | undefined) ?? ((e.body?.usedBy as PluginUsedProcess[] | undefined) ?? []).map((p) => p.name || p.key) })

// --- install ---
const installing = ref(false)
const text = ref('')
const preview = ref<PluginPreviewResponse | null>(null)
const installError = ref<FailureView | null>(null)
const replaceNotice = ref('') // after a fixed version replaced a revoked one: the container must be replaced by hand, then Bật
const replaceSource = ref(false)
const needsReplace = computed(() => sourceChanged(preview.value, installError.value))
const state = computed(() => (preview.value ? installState(preview.value) : null))
const lines = computed(() => (state.value && state.value !== 'invalid' ? permissionLines(preview.value!.manifest!) : []))

function openInstall() {
  text.value = ''
  preview.value = null
  installError.value = null
  installing.value = true
}
const edited = () => { preview.value = null; installError.value = null; replaceSource.value = false }

async function readFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  text.value = await file.text()
  edited()
}

function parsed() {
  try { return JSON.parse(text.value) } catch {
    installError.value = { message: 'Nội dung không phải JSON hợp lệ. Hãy dán nguyên tệp plugin.json.', list: [] }
    return undefined
  }
}

const confirmInstall = () => run('Đang xử lý…', async () => {
  const manifest = parsed()
  if (manifest === undefined) return
  installError.value = null
  try {
    if (!preview.value) {
      preview.value = await api<PluginPreviewResponse>('/admin/plugins/preview', { method: 'POST', body: { manifest } })
      return
    }
    const done = await api<PluginInstallResponse>('/admin/plugins', { method: 'POST', body: { manifest, ...(replaceSource.value ? { replaceSource: true } : {}) } })
    installing.value = false
    replaceNotice.value = done.replaceContainer ? `${done.plugin.id}: ${replaceContainerNote(false)}` : ''
    // An upgrade keeps the live secret: say so, never offer a new one here.
    if (installOutcome(done) === 'upgrade') toast({ title: `Đã cập nhật ${done.plugin.id} lên ${done.plugin.version}`, message: 'Secret hiện tại vẫn dùng được.' })
    else secretView.value = { id: done.plugin.id, clientId: done.clientId, secret: done.secret, message: done.message }
    await load()
  } catch (e) {
    installError.value = failure(e as ApiError)
  }
})

// --- secret, shown once ---
const secretView = ref<SecretView | null>(null)
const secretError = ref('')

const makeSecret = (id: string) => run('Đang tạo secret…', async () => {
  secretError.value = ''
  try {
    const done = await api<PluginSecretResponse>(`/admin/plugins/${encodeURIComponent(id)}/secret`, { method: 'POST' })
    secretView.value = { id, clientId: done.clientId, secret: done.secret }
  } catch (e) {
    secretError.value = (e as Error).message
  }
})

async function copySecret() {
  try {
    await navigator.clipboard.writeText(secretView.value!.secret!)
    toast({ title: 'Đã sao chép secret' })
  } catch {
    toast({ title: 'Không sao chép được', message: 'Hãy chọn secret và sao chép bằng tay.', tone: 'bad' })
  }
}
const closeSecret = () => { secretView.value = null; secretError.value = '' }

// --- enable, disable, new secret ---
const confirming = ref<ConfirmAction | null>(null) // { kind: 'disable' | 'secret', plugin }
const toggleError = ref('')

// A failure shows in the open confirm dialog, or (enable has none) as the page's error line.
const setEnabled = (p: PluginListItem, on: boolean) => run('Đang lưu…', async () => {
  toggleError.value = ''
  pageError.value = ''
  try {
    await api(`/admin/plugins/${encodeURIComponent(p.id)}/${on ? 'enable' : 'disable'}`, { method: 'POST' })
    confirming.value = null
    toast({ title: on ? 'Đã bật plugin' : 'Đã tắt plugin' })
    await load()
  } catch (e) {
    if (confirming.value) toggleError.value = (e as Error).message
    else pageError.value = `Không bật được ${p.id}: ${(e as Error).message}`
  }
})

// The confirm stays open until the new secret exists, so a failure is seen where the admin clicked.
const rotate = (p: PluginListItem) => run('Đang tạo secret…', async () => {
  toggleError.value = ''
  try {
    const done = await api<PluginSecretResponse>(`/admin/plugins/${encodeURIComponent(p.id)}/secret`, { method: 'POST' })
    confirming.value = null
    secretView.value = { id: p.id, clientId: done.clientId, secret: done.secret }
  } catch (e) {
    toggleError.value = (e as Error).message
  }
})

const confirmAction = () => (confirming.value!.kind === 'disable' ? setEnabled(confirming.value!.plugin, false) : rotate(confirming.value!.plugin))
const ask = (kind: 'disable' | 'secret', plugin: PluginListItem) => { toggleError.value = ''; confirming.value = { kind, plugin } }

// --- uninstall: the server refuses while enabled or in use (409 with the processes) and when Keycloak fails (502) ---
const removing = ref<PluginListItem | null>(null)
const removeError = ref<FailureView | null>(null)
const askRemove = (plugin: PluginListItem) => { removeError.value = null; removing.value = plugin }
const doRemove = () => run('Đang gỡ plugin…', async () => {
  removeError.value = null
  try {
    await api(`/admin/plugins/${encodeURIComponent(removing.value!.id)}`, { method: 'DELETE' })
    toast({ title: 'Đã gỡ plugin', message: 'Lịch sử chạy vẫn được giữ.' })
    removing.value = null
    await load()
  } catch (e) {
    removeError.value = failure(e as ApiError)
  }
})

const link = deepLinkOf(inject(ROUTE, null)?.value?.query, [])
const tab = ref(link.tab ?? 'installed')
const TABS = [{ id: 'installed', name: 'Đã cài' }, { id: 'catalog', name: 'Danh mục' }]

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div role="tablist" aria-label="Các mục plugin" class="mb-4 flex flex-wrap gap-2">
    <button v-for="x in TABS" :id="`plugin-tab-${x.id}`" :key="x.id" type="button" role="tab" :aria-selected="tab === x.id" :aria-controls="`plugin-panel-${x.id}`"
      class="h-10 cursor-pointer rounded-button border px-4 text-body font-semibold"
      :class="tab === x.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'" @click="tab = x.id">
      {{ x.name }}
    </button>
  </div>
  <div v-if="tab === 'catalog'" id="plugin-panel-catalog" role="tabpanel" aria-labelledby="plugin-tab-catalog">
    <PluginCatalog :busy="busy" :focus="link.plugin" @changed="load" />
  </div>
  <div id="plugin-panel-installed" role="tabpanel" aria-labelledby="plugin-tab-installed" :hidden="tab !== 'installed'" class="flex flex-col gap-4">
    <UiAlert v-if="pageError" tone="error">
      <span>{{ pageError }}</span>
      <UiButton v-if="!loaded" variant="link" class="ml-2" :disabled="!!busy" @click="load">Thử lại</UiButton>
    </UiAlert>
    <UiAlert v-if="replaceNotice" tone="wait">{{ replaceNotice }}</UiAlert>
    <UiPanel title="Plugin" :description="`Dịch vụ ngoài làm thêm một bước trong ${t('quyTrinh')}. Mỗi plugin chỉ đọc và ghi những dữ liệu nó khai báo.`" flush>
      <template #actions>
        <UiButton variant="primary" :disabled="!!busy" @click="openInstall">Cài plugin</UiButton>
      </template>
      <UiTable :columns="columns" :rows="plugins" :page-size="10" :empty="loaded ?  'Chưa cài plugin nào. Bấm “Cài plugin” để thêm từ tệp plugin.json.' : busy ? 'Đang tải…' : 'Không tải được danh sách plugin.'">
        <template #cell-title="{ row }">
          <span class="font-medium">{{ row.manifest?.title || row.id }}</span>
          <span class="block font-mono text-micro text-fog">{{ row.id }}</span>
        </template>
        <template #cell-version="{ row }"><span class="font-mono">{{ row.version }}</span></template>
        <template #cell-enabled="{ row }">
          <UiBadge :tone="row.enabled ? 'good' : 'neutral'">{{ row.enabled ? 'Đang bật' : 'Đang tắt' }}</UiBadge>
          <UiBadge class="ml-1.5">{{ sourceLabel(row.source) }}</UiBadge>
          <UiAlert v-if="row.disabled_reason && !row.enabled" tone="error" class="mt-1.5">{{ row.disabled_reason }}</UiAlert>
        </template>
        <template #cell-used="{ row }">{{ row.usedBy?.length ?? 0 }}</template>
        <template #cell-last="{ row }">
          <span v-if="row.runs?.length" class="flex flex-wrap items-center gap-2">
            <span>{{ shortDateTime(row.runs[0].at) }}</span>
            <UiBadge :tone="(OUTCOME[row.runs[0].outcome] ?? ['neutral'])[0]">{{ (OUTCOME[row.runs[0].outcome] ?? [0, row.runs[0].outcome])[1] }}</UiBadge>
          </span>
          <span v-else class="text-fog">Chưa chạy lần nào</span>
          <!-- The table cell does not wrap: the alert sets its own width so the request ids wrap instead of being cut off. -->
          <UiAlert v-if="revokedRunsInfo(row)" tone="error" class="mt-1.5 max-w-md whitespace-normal wrap-anywhere">
            <p class="font-medium">{{ (revokedRunsInfo(row) as RevokedRunsInfo).text }}</p>
            <p v-if="(revokedRunsInfo(row) as RevokedRunsInfo).ids" class="text-small">Mã {{ t('hoSo') }}: <span class="font-mono">{{ (revokedRunsInfo(row) as RevokedRunsInfo).ids }}</span></p>
          </UiAlert>
        </template>
        <template #cell-actions="{ row }">
          <UiButton v-if="row.enabled" variant="link" :disabled="!!busy" :aria-label="`Tắt ${row.id}`" @click="ask('disable', row)">Tắt</UiButton>
          <UiButton v-else variant="link" :disabled="!!busy" :aria-label="`Bật ${row.id}`" @click="setEnabled(row, true)">Bật</UiButton>
          <UiButton variant="link" :disabled="!!busy" :aria-label="`Cấp lại secret của ${row.id}`" @click="ask('secret', row)">Cấp lại secret</UiButton>
          <UiButton variant="link" :disabled="!!busy" :aria-label="`Gỡ ${row.id}`" @click="askRemove(row)">Gỡ</UiButton>
        </template>
      </UiTable>
    </UiPanel>
  </div>

  <UiDialog :open="installing" wide title="Cài plugin" :confirm-label="preview ? (state === 'upgrade' || state === 'major-blocked' ? 'Cập nhật' : 'Cài') : 'Xem trước'"
    :confirm-disabled="!text.trim() || state === 'invalid' || (needsReplace && !replaceSource)" :busy="!!busy" @close="installing = false" @confirm="confirmInstall">
    <div class="flex flex-col gap-3">
      <UiField id="plugin-json" label="Nội dung plugin.json" required hint="Dán nội dung hoặc chọn tệp bên dưới. Tối đa 64 KB.">
        <textarea id="plugin-json" v-model="text" :class="textarea" class="h-40 font-mono text-small" spellcheck="false" @input="edited"></textarea>
      </UiField>
      <UiField id="plugin-file" label="Hoặc chọn tệp">
        <input id="plugin-file" type="file" accept=".json,application/json" class="text-small" @change="readFile" />
      </UiField>

      <UiAlert v-if="installError" tone="error">
        <p>{{ installError.message }}</p>
        <ul v-if="installError.list.length" class="mt-1.5 list-disc pl-5">
          <li v-for="item in installError.list" :key="item">{{ item }}</li>
        </ul>
      </UiAlert>

      <label v-if="needsReplace" class="flex items-start gap-2 text-body">
        <input v-model="replaceSource" type="checkbox" class="mt-1 size-4" />
        <span>Thay nguồn cài đặt</span>
      </label>

      <UiAlert v-if="state === 'invalid'" tone="error">
        <p class="font-medium">Tệp chưa hợp lệ, cần sửa những điểm sau:</p>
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
          <p class="mt-2.5 text-small font-semibold">Plugin này được phép:</p>
          <ul class="mt-1 list-disc pl-5 text-body">
            <li v-for="l in lines" :key="l">{{ l }}</li>
          </ul>
        </div>
        <UiAlert v-if="state === 'major-blocked'" tone="wait">
          Đây là phiên bản lớn mới. Nếu còn {{ t('quyTrinh') }} đang dùng phiên bản lớn cũ, việc cập nhật sẽ bị từ chối cho tới khi chúng được chuyển sang phiên bản mới.
        </UiAlert>
        <UiAlert v-for="w in (preview as PluginPreviewResponse).warnings ?? []" :key="w" tone="wait">{{ w }}</UiAlert>
      </template>
    </div>
  </UiDialog>

  <UiDialog :open="!!secretView" info :persistent="!!secretView?.secret" :close-label="secretView?.secret ? 'Đã lưu, đóng' : 'Đóng'" title="Secret của plugin" @close="closeSecret">
    <div v-if="secretView" class="flex flex-col gap-3">
      <p class="text-body">Plugin <span class="font-mono">{{ secretView.id }}</span> đăng nhập với client <span class="font-mono">{{ secretView.clientId }}</span>.</p>
      <UiAlert v-if="secretError" tone="error">{{ secretError }}</UiAlert>
      <template v-if="secretView.secret">
        <UiAlert tone="wait">Secret chỉ hiện một lần. Lưu vào cấu hình của dịch vụ plugin ngay bây giờ.</UiAlert>
        <div class="flex flex-wrap items-center gap-2">
          <code class="min-w-0 grow rounded-input border border-smoke bg-paper px-3 py-2 font-mono text-small break-all select-all">{{ secretView.secret }}</code>
          <UiButton @click="copySecret">Sao chép</UiButton>
        </div>
      </template>
      <template v-else>
        <UiAlert tone="info">{{ secretView.message || 'Plugin chưa có secret.' }}</UiAlert>
        <div><UiButton :disabled="!!busy" @click="makeSecret(secretView.id)">Tạo secret</UiButton></div>
      </template>
    </div>
  </UiDialog>

  <UiDialog :open="!!removing" danger :busy="!!busy" confirm-label="Gỡ plugin" :confirm-disabled="!!removing?.enabled" :title="`Gỡ plugin ${removing?.id}?`"
    description="Plugin biến mất khỏi danh sách và client Keycloak của nó bị xóa. Lịch sử chạy vẫn được giữ; có thể cài lại sau."
    @close="removing = null" @confirm="doRemove">
    <UiAlert v-if="removeError" tone="error">
      <p>{{ removeError.message }}</p>
      <ul v-if="removeError.list.length" class="mt-1.5 list-disc pl-5">
        <li v-for="item in removeError.list" :key="item">{{ item }}</li>
      </ul>
    </UiAlert>
    <p v-if="removing?.enabled" class="text-body text-fog">Tắt plugin trước khi gỡ.</p>
  </UiDialog>

  <UiDialog :open="!!confirming" danger :busy="!!busy" :confirm-label="confirming?.kind === 'disable' ? 'Tắt plugin' : 'Cấp lại secret'"
    :title="confirming?.kind === 'disable' ? `Tắt plugin ${confirming.plugin.id}?` : `Cấp lại secret của ${confirming?.plugin.id}?`"
    :description="confirming?.kind === 'disable' ? (confirming.plugin.usedBy?.length ? `Các ${t('quyTrinh')} này sẽ dừng ở bước plugin cho tới khi bật lại.` : '') : 'Secret cũ ngừng dùng được ngay. Dịch vụ plugin phải nhận secret mới mới chạy tiếp được.'"
    @close="confirming = null" @confirm="confirmAction">
    <UiAlert v-if="toggleError" tone="error">{{ toggleError }}</UiAlert>
    <template v-if="confirming?.kind === 'disable'">
      <ul v-if="confirming.plugin.usedBy?.length" class="list-disc pl-5 text-body">
        <li v-for="p in confirming.plugin.usedBy" :key="p.key">{{ p.name || p.key }}</li>
      </ul>
      <p v-else class="text-body text-fog">Hiện chưa có {{ t('quyTrinh') }} nào đang dùng plugin này.</p>
    </template>
  </UiDialog>
</template>

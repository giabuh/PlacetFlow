<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Adding or updating an extension: what it may read, write and send is read first, then one press adds it. From a catalog, an
     address, or a plugin.json. The server checks everything again; this only shows its answers. -->
<script lang="ts">
import type { CatalogListedEntry } from '../../../../server/plugins/types.ts'

export type AddFrom = { mode: 'catalog'; entry: CatalogListedEntry } | { mode: 'url' } | { mode: 'file' }
</script>

<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import type { PluginInstallResponse, PluginPreviewResponse, PluginUsedProcess } from '../../../../server/plugins/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN } from '../../core/run.ts'
import { t } from '../../core/terms.ts'
import { input, textarea } from '../../ui/classes.ts'
import { installState, permissionGroups } from './plugin-admin.ts'
import { shortSha, sourceChanged, trustLabel } from './plugin-catalog.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiField from '../../ui/UiField.vue'

const props = defineProps<{ from: AddFrom; busy?: string }>()
const emit = defineEmits<{ close: []; done: [answer: PluginInstallResponse] }>()
const run = inject(RUN)!

const url = ref('')
const text = ref('')
const preview = ref<PluginPreviewResponse | null>(null)
const failure = ref<{ message: string; code?: string; list: string[] } | null>(null)
const confirmUnsigned = ref(false)
const replaceSource = ref(false)
const entry = computed(() => (props.from.mode === 'catalog' ? props.from.entry : null))
const state = computed(() => (preview.value ? installState(preview.value) : null))
const manifest = computed(() => (state.value && state.value !== 'invalid' ? preview.value!.manifest : null))
const needsReplace = computed(() => entry.value?.state === 'nguon-khac' || sourceChanged(preview.value, failure.value))
const updating = computed(() => state.value === 'upgrade' || state.value === 'major-blocked')
const name = computed(() => manifest.value?.title ?? entry.value?.title ?? '')
const title = computed(() => (name.value ? `${updating.value || entry.value?.state === 'co-ban-moi' ? 'Cập nhật' : 'Thêm'} tiện ích ${name.value}` : props.from.mode === 'url' ? 'Thêm từ địa chỉ' : 'Thêm từ tệp plugin.json'))
const blocked = computed(() => (props.from.mode === 'url' && !url.value.trim()) || (props.from.mode === 'file' && !text.value.trim()) || (entry.value !== null && !preview.value && !failure.value)
  || state.value === 'invalid' || (!!preview.value && ((props.from.mode === 'url' && !confirmUnsigned.value) || (needsReplace.value && !replaceSource.value))))

const edited = () => { preview.value = failure.value = null; confirmUnsigned.value = replaceSource.value = false }
async function readFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  text.value = await file.text()
  edited()
}
// What is asked of the server for each of the three ways: the path after /admin/plugins and the body.
function asked(): { path: string; body: Record<string, unknown> } | null {
  if (props.from.mode === 'catalog') { const { id, version, catalog } = props.from.entry; return { path: '/catalog', body: { id, version, catalog: catalog.url } } }
  if (props.from.mode === 'url') return { path: '/url', body: { url: url.value.trim() } }
  try { return { path: '', body: { manifest: JSON.parse(text.value) } } } catch { failure.value = { message: 'Đây không phải nội dung của một tệp plugin.json. Hãy chọn lại tệp hoặc dán nguyên nội dung.', list: [] }; return null }
}
const refused = (e: ApiError) => { failure.value = { message: e.message, code: e.body?.code, list: (e.body?.problems as string[] | undefined) ?? ((e.body?.usedBy as PluginUsedProcess[] | undefined) ?? []).map((p) => p.name || p.key) } }
const look = () => run('Đang xem quyền…', async () => {
  failure.value = null
  const a = asked()
  if (!a) return
  try { preview.value = await api<PluginPreviewResponse>(`/admin/plugins${a.path}/preview`, { method: 'POST', body: a.body }) } catch (e) { refused(e as ApiError) }
})
const add = () => run('Đang thêm…', async () => {
  failure.value = null
  const a = asked()
  if (!a) return
  const body = { ...a.body, ...(props.from.mode === 'url' && { confirmUnsigned: confirmUnsigned.value }), ...(replaceSource.value && { replaceSource: true }) }
  try { emit('done', await api<PluginInstallResponse>(`/admin/plugins${a.path && `${a.path}/install`}`, { method: 'POST', body })) } catch (e) { refused(e as ApiError) }
})
onMounted(() => { if (entry.value) look() })
</script>

<template>
  <UiDialog open wide :title="title" :confirm-label="!preview ? (entry && failure ? 'Thử lại' : 'Xem quyền') : updating ? 'Cập nhật' : 'Thêm'" :confirm-disabled="blocked" :busy="!!busy" @close="emit('close')" @confirm="preview ? add() : look()">
    <div class="flex flex-col gap-4">
      <UiField v-if="from.mode === 'url'" id="plugin-url" label="Địa chỉ của tệp plugin.json" required hint="Bắt đầu bằng https://">
        <input id="plugin-url" v-model="url" inputmode="url" :class="input" autocomplete="off" spellcheck="false" @input="edited" />
      </UiField>
      <template v-if="from.mode === 'file'">
        <UiField id="plugin-file" label="Tệp plugin.json"><input id="plugin-file" type="file" accept=".json,application/json" class="max-w-full text-body" @change="readFile" /></UiField>
        <UiField id="plugin-json" label="Hoặc dán nội dung tệp"><textarea id="plugin-json" v-model="text" :class="textarea" class="h-32 font-mono text-small" spellcheck="false" @input="edited"></textarea></UiField>
      </template>

      <UiAlert v-if="failure" tone="error">
        <p>{{ failure.message }}</p>
        <ul v-if="failure.list.length" class="mt-1.5 list-disc pl-5"><li v-for="x in failure.list" :key="x">{{ x }}</li></ul>
      </UiAlert>
      <p v-if="entry && !preview && !failure" role="status" class="text-steel">Đang xem quyền…</p>
      <UiAlert v-if="state === 'invalid'" tone="error">
        <p class="font-medium">Chưa thêm được tiện ích này:</p>
        <ul class="mt-1.5 list-disc pl-5"><li v-for="p in preview!.problems" :key="p">{{ p }}</li></ul>
      </UiAlert>

      <template v-if="manifest">
        <p v-if="manifest.description" class="text-body">{{ manifest.description }}</p>
        <section class="flex flex-col gap-2">
          <h3 class="font-semibold">Tiện ích này được phép</h3>
          <div v-for="g in permissionGroups(manifest)" :key="g.title">
            <p v-if="g.title" class="font-medium">{{ g.title }}</p>
            <ul class="list-disc pl-5 text-body"><li v-for="l in g.lines" :key="l">{{ l }}</li></ul>
          </div>
        </section>
        <UiAlert v-if="state === 'major-blocked'" tone="wait">Bản này thay đổi cách làm việc của tiện ích. Nếu còn {{ t('quyTrinh') }} đang dùng bản cũ thì chưa cập nhật được, và tên các {{ t('quyTrinh') }} đó sẽ hiện ở đây.</UiAlert>
        <UiAlert v-for="w in preview!.warnings" :key="w" tone="wait">{{ w }}</UiAlert>
        <label v-if="needsReplace" class="flex cursor-pointer items-start gap-2.5 text-body"><input id="plugin-replace" v-model="replaceSource" type="checkbox" class="mt-1 size-4 shrink-0" /><span>Từ nay lấy tiện ích này từ nguồn mới</span></label>
        <label v-if="from.mode === 'url'" class="flex cursor-pointer items-start gap-2.5 text-body"><input id="plugin-unsigned" v-model="confirmUnsigned" type="checkbox" class="mt-1 size-4 shrink-0" /><span>Tôi tin nơi phát hành tiện ích này</span></label>
        <UiDisclosure summary="Chi tiết kỹ thuật">
          <dl class="grid grid-cols-label-value gap-x-4 gap-y-1.5 text-small wrap-anywhere">
            <dt class="text-steel">Mã và phiên bản</dt><dd class="font-mono">{{ manifest.id }} {{ manifest.version }}<template v-if="preview!.upgrade"> (đang dùng {{ preview!.upgrade.from }})</template></dd>
            <template v-if="entry"><dt class="text-steel">Tác giả</dt><dd>{{ [entry.author?.name, trustLabel(entry.trust)].filter(Boolean).join(' · ') }}</dd></template>
            <dt class="text-steel">Giấy phép</dt><dd>{{ manifest.license }}</dd>
            <template v-if="preview!.catalog"><dt class="text-steel">Chữ ký</dt><dd>{{ preview!.catalog.name }}, khóa <span class="font-mono">{{ preview!.catalog.keyId }}</span>, sha256 <span class="font-mono">{{ shortSha(preview!.catalog.sha256) }}</span></dd></template>
          </dl>
        </UiDisclosure>
      </template>
    </div>
  </UiDialog>
</template>

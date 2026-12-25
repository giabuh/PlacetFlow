<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Văn bản đã cấp": one row per paper under what it was asked for, found by that, its kind, its holder or the code shown on the row. Holders see their own; the issuing
     group sees what it issued and may revoke. What is in order says nothing; a paper to look at again offers "Thu hồi" on its row. -->
<script setup lang="ts">
import { ref, computed, inject, nextTick, watch, onMounted, type PropType } from 'vue'
import type { DocumentListItem, DocumentsListResponse, ReissueDocumentResponse, ReissueField, ReissueFieldsResponse } from '../../../../server/documents/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { RUN, RELOAD, ROUTE } from '../../core/run.ts'
import { DOCUMENT_LABEL as STATUS, toneOf } from '../../ui/status.ts'
import { input } from '../../ui/classes.ts'
import { dateError } from '../../ui/date.ts'
import { filterRows, pageOf } from '../../ui/table.ts'
import { date, dateTime } from '../../core/format.ts'
import { LOAI_THU_HOI, docCode as codeFor } from './thu-hoi.ts'
import { paperId } from './paper-code.ts'
import BlockedTab from './BlockedTab.vue'
import { useOpenFile } from './open-file.ts'
import { pdfFilename, saveBlob } from './pdf.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDate from '../../ui/UiDate.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiFilterTabs from '../../ui/UiFilterTabs.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiMenu, { type MenuItem } from '../../ui/UiMenu.vue'
import UiPager from '../../ui/UiPager.vue'
import UiRow from '../../ui/UiRow.vue'

type DocItem = DocumentListItem & {
  full_name?: string | null
  holder_id?: string | null
  expires_at?: string | null
  revoked_at?: string | null
  revoked_by?: string | null
  revoked_by_name?: string | null
  revoke_reason?: string | null
  replaces?: string | null
  reissue_note?: string | null
  student_changed?: boolean
}
type ReissueFormField = ReissueField & { name: string }
type ReissueState = { doc: DocItem; fields: ReissueFormField[]; kept: string; values: Record<string, string | number>; note: string; error: string }
type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

// all: this person sees the papers of the whole organization.
const props = defineProps({ busy: String, all: Boolean, callApi: { type: Function as PropType<CallApi>, default: api } })
const run = inject(RUN)!
const route = inject(ROUTE, null)

const docs = ref<DocItem[]>([])
const loaded = ref(false)
const failed = ref('')
const statusFilter = ref('all')
const query = ref(route?.value?.query?.q ?? '')
if (route) watch(() => route.value.query?.q, (q) => {
  query.value = q ?? ''
  if (q) statusFilter.value = 'all'
})
const revoking = ref<DocItem | null>(null) // the document being revoked
const loai = ref('')
const ghiChu = ref('')
const revokeError = ref('')
const reissuing = ref<ReissueState | null>(null) // { doc, fields, values, note, error } of the document being re-issued
const byId = computed(() => new Map(docs.value.map((d) => [d.id, d])))
// "<kind>: <note>" as the server writes it; a reason from before the kinds is all note.
const reasonParts = (r: string | null | undefined) => {
  const k = LOAI_THU_HOI.find((x) => r === x || String(r ?? '').startsWith(`${x}: `))
  return k ? { kind: k, note: String(r).slice(k.length + 2) } : { kind: null, note: r ?? '' }
}
const codeOf = (id: string) => (byId.value.get(id) ? docCode(byId.value.get(id)!) : docCode({ id }))

const read = async () => { docs.value = await props.callApi<DocumentsListResponse>('/documents') as DocItem[]; loaded.value = true; failed.value = '' }
const load = () => run('Đang tải…', () => read().catch((e: Error) => { failed.value = e.message }))

const download = (d: DocItem) => run('Đang tải PDF…', async () => {
  saveBlob(await props.callApi<Blob>(`/documents/${d.id}/pdf`), pdfFilename(d.id, d.issued_at, d.status === 'da-thu-hoi'))
})

const { blocked, open } = useOpenFile()
const viewPdf = (d: DocItem) => run('Đang mở PDF…', () => open(d.id, pdfFilename(d.id, d.issued_at, d.status === 'da-thu-hoi'), () => props.callApi<Blob>(`/documents/${d.id}/pdf`)))

// What was just done, said above the list; after a wrong paper was revoked, with the way to the right one.
const said = ref<{ text: string; again?: DocItem } | null>(null)
async function say(text: string, again?: DocItem) {
  said.value = { text, again }
  await nextTick()
  globalThis.document?.getElementById?.('van-ban-xong')?.focus()
}

function startRevoke(d: DocItem) {
  revoking.value = d
  loai.value = ''
  ghiChu.value = ''
  revokeError.value = ''
}

const startReissue = (d: DocItem) => run('Đang mở…', async () => {
  const { fields, note: kept } = await props.callApi<ReissueFieldsResponse>(`/documents/${d.id}/cap-lai`) as { fields: ReissueFormField[]; note: string }
  reissuing.value = { doc: d, fields, kept, values: Object.fromEntries(fields.map((f) => [f.id, f.value as string | number ?? ''])), note: '', error: '' }
})

// The list after a change that is done: when it cannot be read again, the change still stands and the list says it is old.
const refreshed = () => read().catch((e: Error) => { failed.value = e.message })
const nameOf = (d: DocItem) => d.full_name || d.holder_id || t('nguoiNhan')
const paperName = (d: DocItem) => d.title || d.doc_type_label
const WRONG = LOAI_THU_HOI[1]!
// Revoked as wrong, and nothing in it may be corrected without a new approval: issuing it again prints the same mistake.
const sameMistake = computed(() => !!reissuing.value && !reissuing.value.fields.length && reasonParts(reissuing.value.doc.revoke_reason).kind === WRONG)

// As revoke: a refusal (the budget, a field) keeps the dialog open with what was typed.
async function reissue() {
  const r = reissuing.value!
  const wrong = r.fields.find((f) => f.type === 'date' && dateError(String(r.values[f.id])))
  if (wrong) return globalThis.document?.getElementById(`cap-lai-${wrong.id}`)?.focus()
  let made: string | null = null
  await run(`Đang cấp lại ${t('vanBan')}…`, async () => {
    r.error = ''
    try {
      made = (await props.callApi<ReissueDocumentResponse>(`/documents/${r.doc.id}/cap-lai`, { method: 'POST', body: { values: r.values, ghiChu: r.note } })).id
    } catch (e) {
      r.error = (e as Error).message
      return
    }
    await refreshed()
  })
  if (!made) return
  reissuing.value = null
  await say(`Đã cấp lại “${paperName(r.doc)}” cho ${nameOf(r.doc)}. Mã mới: ${codeOf(made)}.`)
}

// A failed revoke keeps the dialog open with the reason as typed and says why inside it. The dialog closes only
// after the run, once the row's buttons are enabled again, so focus can return to them.
async function revoke() {
  const d = revoking.value!
  let done = false
  await run('Đang thu hồi…', async () => {
    revokeError.value = ''
    try {
      await props.callApi(`/documents/${d.id}/revoke`, { method: 'POST', body: { loai: loai.value, ghiChu: ghiChu.value } })
    } catch (e) {
      revokeError.value = (e as Error).message
      return
    }
    done = true
    await refreshed()
  })
  if (!done) return
  revoking.value = null
  const now = byId.value.get(d.id)
  await say(`Đã thu hồi “${paperName(d)}” của ${nameOf(d)}. Người quét mã QR trên giấy sẽ thấy “Đã thu hồi”.`, loai.value === WRONG && now?.can_reissue ? now : undefined)
}

// The holder's data changed after the paper was issued: whoever may revoke it looks at it again.
const doubtful = (d: DocItem) => !!d.student_changed && d.can_revoke
const FILTERS: Record<string, (d: DocItem) => boolean> = { all: () => true, 'xem-lai': doubtful, 'hop-le': (d) => d.status === 'hop-le', 'het-han': (d) => d.status === 'het-han', 'da-thu-hoi': (d) => d.status === 'da-thu-hoi' }
const count = (id: string) => docs.value.filter(FILTERS[id]!).length
const chips = computed(() => [
  { id: 'all', label: 'Tất cả', count: docs.value.length },
  ...(count('xem-lai') || statusFilter.value === 'xem-lai' ? [{ id: 'xem-lai', label: 'Cần xem lại', count: count('xem-lai') }] : []),
  ...['hop-le', 'het-han', 'da-thu-hoi'].map((id) => ({ id, label: STATUS[id]!, count: count(id) })),
])

const docCode = (d: { id: string; issued_at?: string | null }) => codeFor(d.id, d.issued_at)
// The code as it is shown, with and without its dashes, and the whole id of the printed address.
const searchFields = (d: DocItem) => [d.title, d.doc_type_label, d.full_name, d.holder_id, docCode(d), docCode(d).replaceAll('-', ''), d.id]
const shown = computed(() => filterRows(docs.value.filter(FILTERS[statusFilter.value]!), paperId(query.value) ?? query.value, searchFields))
const SIZE = 20
const at = ref(1)
watch([statusFilter, query], () => { at.value = 1 })
const page = computed(() => pageOf(shown.value, at.value, SIZE))
const reset = () => { query.value = ''; statusFilter.value = 'all' }
// The number of a student tells two of one name apart; the login of a colleague tells nobody anything.
const facts = (d: DocItem) => [d.title && d.title !== d.doc_type_label && d.doc_type_label, d.full_name, (!d.full_name || /^\d+$/.test(d.holder_id ?? '')) && d.holder_id, `cấp ${date(d.issued_at)}`, date(d.expires_at) && `${d.status === 'het-han' ? 'hết hạn' : 'đến'} ${date(d.expires_at)}`].filter(Boolean).join(' · ')

type Act = 'tai' | 'kiem-tra' | 'cap-lai' | 'thu-hoi'
const acts = (d: DocItem): MenuItem<Act>[] => [
  { id: 'tai', label: d.status === 'da-thu-hoi' ? 'Tải bản đã thu hồi' : 'Tải về' }, { id: 'kiem-tra', label: 'Mở trang kiểm tra' },
  ...(d.can_reissue ? [{ id: 'cap-lai' as const, label: 'Cấp lại bản mới' }] : []), ...(d.can_revoke ? [{ id: 'thu-hoi' as const, label: 'Thu hồi', danger: true }] : []),
]
const act = (d: DocItem, id: Act) => { if (id === 'tai') download(d); else if (id === 'kiem-tra') window.open(`/v/${d.id}`, '_blank', 'noopener'); else if (id === 'cap-lai') startReissue(d); else startRevoke(d) }

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="failed" tone="error">
      <p>Chưa {{ loaded ? 'cập nhật' : 'tải' }} được {{ t('vanBan') }}: {{ failed }}</p>
      <template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template>
    </UiAlert>
    <UiAlert v-if="said" tone="good">
      <p id="van-ban-xong" tabindex="-1" class="focus:outline-none">{{ said.text }}</p>
      <p v-if="said.again">Cấp lại sẽ in một bản mới với nội dung đã được duyệt. Nếu chính nội dung đó sai, {{ t('nguoiGui') }} cần gửi {{ t('deNghi') }} mới.</p>
      <template v-if="said.again" #action><UiButton id="cap-lai-ngay" size="sm" :disabled="!!busy" @click="startReissue(said.again)">Cấp lại</UiButton></template>
    </UiAlert>

    <template v-if="docs.length">
      <p v-if="!all" id="pham-vi" class="text-small text-steel">Chỉ gồm {{ t('vanBan') }} nhóm bạn đã cấp và {{ t('vanBan') }} cấp cho bạn. Cần {{ t('vanBan') }} khác, hãy hỏi nhóm đã cấp hoặc Ban Giám đốc.</p>
      <label class="flex min-h-10 items-center gap-2 rounded-input border border-field bg-canvas px-3 focus-frame">
        <UiIcon name="search" class="text-steel" />
        <input id="tim-van-ban" v-model="query" type="search" :placeholder="`Tìm theo nội dung, tên người hoặc mã ${t('vanBan')}`" :aria-label="`Tìm ${t('vanBan')} theo nội dung, tên người hoặc mã`" class="min-w-0 flex-1 bg-transparent text-body caret-blue outline-none placeholder:text-steel pointer-coarse:text-title" />
      </label>
      <UiFilterTabs id="loc" v-model="statusFilter" :label="`Lọc ${t('vanBan')}`" :items="chips" />
    </template>

    <UiPanel v-if="loaded || !failed" id="van-ban" flush>
      <div v-if="!loaded" role="status" class="flex flex-col gap-3 p-4.5"><span class="sr-only">Đang tải…</span><div v-for="n in 4" :key="n" class="h-5 rounded-input bg-paper"></div></div>
      <template v-else-if="shown.length">
        <ul class="divide-y divide-ash">
          <UiRow v-for="d in page.rows" :id="`vb-${d.id}`" :key="d.id">
            <template #title><span class="min-w-0 font-semibold text-charcoal wrap-anywhere">{{ paperName(d) }}</span></template>
            <template v-if="d.status !== 'hop-le' || doubtful(d)" #status><UiBadge :tone="doubtful(d) ? 'wait' : toneOf('document', d.status)">{{ doubtful(d) ? 'Cần xem lại' : STATUS[d.status] ?? d.status }}</UiBadge></template>
            <template #meta><span class="font-mono text-micro text-steel">{{ docCode(d) }}</span> · <span :title="`Cấp lúc ${dateTime(d.issued_at)}`">{{ facts(d) }}</span></template>
            <p v-if="doubtful(d)" class="mt-1 text-small text-amber wrap-anywhere">{{ T('hoSo') }} của {{ t('nguoiNhan') }} đã thay đổi sau khi cấp, có thể không còn đủ điều kiện.</p>
            <p v-if="d.revoked_at" class="mt-1 text-small text-steel wrap-anywhere" data-thu-hoi>
              Thu hồi lúc {{ dateTime(d.revoked_at) }}<template v-if="d.revoked_by">, <span :title="d.revoked_by">{{ d.revoked_by_name || d.revoked_by }}</span></template>.
              {{ [reasonParts(d.revoke_reason).kind, reasonParts(d.revoke_reason).note].filter(Boolean).join(': ') }}
              <template v-if="d.replaced_by">Đã cấp lại: <a :href="`/v/${d.replaced_by}`" target="_blank" rel="noopener" class="font-mono text-blue-deep underline">{{ codeOf(d.replaced_by) }}</a></template>
            </p>
            <p v-if="d.replaces" class="mt-1 text-small text-steel wrap-anywhere" data-cap-lai>
              Cấp lại thay <a :href="`/v/${d.replaces}`" target="_blank" rel="noopener" class="font-mono text-blue-deep underline">{{ codeOf(d.replaces) }}</a><template v-if="d.reissue_note">: {{ d.reissue_note }}</template>
            </p>
            <BlockedTab v-if="blocked?.id === d.id" :url="blocked.url" class="mt-1" />
            <template #action>
              <UiButton v-if="doubtful(d)" :id="`thu-hoi-${d.id}`" size="sm" variant="quiet-danger" :disabled="!!busy" @click="startRevoke(d)">Thu hồi<span class="sr-only"> {{ docCode(d) }}</span></UiButton>
              <UiButton :id="`xem-${d.id}`" size="sm" :disabled="!!busy" @click="viewPdf(d)">Xem<span class="sr-only"> {{ docCode(d) }}</span></UiButton>
              <UiMenu :id="`them-${d.id}`" :label="`Thao tác khác với ${docCode(d)}`" :items="acts(d)" :disabled="!!busy" @pick="(id) => act(d, id)" />
            </template>
          </UiRow>
        </ul>
        <UiPager v-if="page.pages > 1" class="border-t border-ash" :model-value="page.page" :pages="page.pages" :note="`${page.from}–${page.to} trong ${page.total} ${t('vanBan')}`" @update:model-value="(n) => { at = n }" />
      </template>
      <UiEmpty v-else-if="docs.length" :title="`Không tìm thấy ${t('vanBan')} nào phù hợp.`"><template #action><UiButton id="bo-loc" @click="reset">Xem tất cả</UiButton></template></UiEmpty>
      <UiEmpty v-else icon="file-check-2" :title="`Chưa có ${t('vanBan')} nào.`" :text="`${T('vanBan')} hiện ở đây sau khi ${t('hoSo')} được duyệt và cấp.`" />
    </UiPanel>

    <UiDialog :open="!!revoking" danger :title="revoking ? `Thu hồi “${paperName(revoking)}” của ${nameOf(revoking)}?` : ''"
      description="Người quét mã QR trên giấy sẽ thấy “Đã thu hồi” ngay. Không hoàn tác được; muốn dùng tiếp thì phải cấp lại bản mới."
      confirm-label="Thu hồi" cancel-label="Không thu hồi" :confirm-disabled="!loai || !ghiChu.trim()" :busy="!!busy" @close="revoking = null" @confirm="revoke">
      <UiAlert v-if="revokeError" tone="error">{{ revokeError }}</UiAlert>
      <fieldset class="flex flex-col gap-1.5">
        <legend class="mb-1 text-small font-medium text-charcoal">Vì sao thu hồi? <span class="text-red" aria-label="bắt buộc">*</span> <span class="font-normal text-fog">(ai kiểm tra {{ t('vanBan') }} cũng thấy)</span></legend>
        <label v-for="k in LOAI_THU_HOI" :key="k" class="flex cursor-pointer items-center gap-2 text-body text-charcoal">
          <input v-model="loai" type="radio" name="loai-thu-hoi" :value="k" class="accent-blue" /> {{ k }}
        </label>
      </fieldset>
      <UiField id="revoke-note" label="Ghi rõ lý do" :hint="`${T('nguoiGui')} đọc được, trang kiểm tra không hiện.`" required>
        <input id="revoke-note" v-model="ghiChu" required maxlength="400" :class="input" />
      </UiField>
    </UiDialog>

    <UiDialog :open="!!reissuing" :title="`Cấp lại ${t('vanBan')}`"
      :description="reissuing ? `${paperName(reissuing.doc)}, ${codeOf(reissuing.doc.id)}. ${reissuing.fields.length ? 'Sửa chỗ sai rồi cấp.' : 'Cấp một bản mới cùng nội dung.'} Không cần duyệt lại.` : ''"
      :confirm-label="`Cấp lại ${t('vanBan')}`" :confirm-disabled="!reissuing?.note.trim()" :busy="!!busy" @close="reissuing = null" @confirm="reissue">
      <template v-if="reissuing">
        <UiAlert v-if="reissuing.error" tone="error">{{ reissuing.error }}</UiAlert>
        <UiAlert v-if="sameMistake" id="cap-lai-van-sai" tone="wait">Chỗ sai nằm trong phần đã được duyệt nên không sửa được ở đây: bản cấp lại vẫn sai như bản cũ. Để có bản đúng, {{ t('nguoiGui') }} cần gửi {{ t('deNghi') }} mới.</UiAlert>
        <UiField v-for="f in reissuing.fields" :id="`cap-lai-${f.id}`" :key="f.id" :label="f.name" :required="f.required">
          <select v-if="f.type === 'enum'" :id="`cap-lai-${f.id}`" v-model="reissuing.values[f.id]" :class="input">
            <option v-for="o in f.enumValues" :key="o.id" :value="o.id">{{ o.name }}</option>
          </select>
          <UiDate v-else-if="f.type === 'date'" :id="`cap-lai-${f.id}`" v-model="reissuing.values[f.id] as string" />
          <input v-else :id="`cap-lai-${f.id}`" v-model="reissuing.values[f.id]" :type="f.type === 'long' ? 'number' : 'text'" :class="input" />
        </UiField>
        <p v-if="reissuing.kept" class="text-small text-steel">{{ reissuing.kept }}</p>
        <!-- Not cap-lai-*: those ids are the form's own fields, and a form may have one named "note". -->
        <UiField id="ly-do-cap-lai" label="Lý do cấp lại (ghi vào sổ)" required>
          <input id="ly-do-cap-lai" v-model="reissuing.note" required maxlength="300" :class="input" />
        </UiField>
      </template>
    </UiDialog>
  </div>
</template>

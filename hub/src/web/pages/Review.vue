<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, nextTick, onMounted } from 'vue'
import UiAlert from '@core-ui/UiAlert.vue'
import UiButton from '@core-ui/UiButton.vue'
import UiDialog from '@core-ui/UiDialog.vue'
import UiDisclosure from '@core-ui/UiDisclosure.vue'
import UiEmpty from '@core-ui/UiEmpty.vue'
import UiField from '@core-ui/UiField.vue'
import UiFilterTabs from '@core-ui/UiFilterTabs.vue'
import UiPageHeader from '@core-ui/UiPageHeader.vue'
import { card, textarea } from '../../../../app/web/src/ui/classes.ts'
import { resources } from '../../resources.ts'
import { api } from '../lib/api.ts'
import { statusLabel } from '../lib/files.ts'
import PageState, { LOADING, OK, failed } from '../components/PageState.vue'
import SignIn from '../components/SignIn.vue'
import type { MeResponse, MyEntry, PackFile, ReviewAction, ReviewDetailResponse, ReviewQueueResponse } from '../../worker/types.ts'

type Detail = ReviewDetailResponse & Pick<MyEntry, 'author' | 'resource'>

const at = ref(LOADING)
const who = ref<'signedout' | 'stranger' | 'reviewer'>('signedout')
const queue = ref<ReviewQueueResponse>({ pending: [], decided: [] })
const tab = ref<'pending' | 'decided'>('pending')
const detail = ref<Detail | null>(null)
const detailError = ref('')
const heading = ref<HTMLElement | null>(null)
const notice = ref('') // result of the last action, shown above the list
const asked = ref<ReviewAction | 'resign' | ''>('')
const reason = ref('')
const busy = ref(false)
const error = ref('')

const loadQueue = async () => { queue.value = await api.get<ReviewQueueResponse>('/api/review') }
async function load() {
  at.value = LOADING
  try {
    const me = (await api.get<MeResponse>('/api/me')).user
    who.value = !me ? 'signedout' : me.maintainer ? 'reviewer' : 'stranger'
    if (who.value === 'reviewer') await loadQueue()
    at.value = OK
  } catch (e) { at.value = failed(e) }
}
onMounted(load)

async function select(row: MyEntry) {
  detailError.value = ''; detail.value = null
  // /api/review/:id knows neither the author's name nor the kind of template, so keep both from the list row.
  try { detail.value = { ...(await api.get<ReviewDetailResponse>('/api/review/' + encodeURIComponent(row.id))), author: row.author, resource: row.resource } } catch (e) { detailError.value = (e as Error).message }
  await nextTick()
  heading.value?.focus() // on a phone it stands below the list
}
const files = computed<PackFile[]>(() => {
  const d = detail.value
  if (!d?.content) return []
  if (d.kind === 'plugin') return [{ name: 'plugin.json', content: d.content }]
  try { return JSON.parse(d.content) } catch { return [] }
})
const name = computed(() => (detail.value ? `${detail.value.title || detail.value.slug} ${detail.value.version}` : ''))
const date = (s: string | null) => new Date(s!).toLocaleDateString('vi-VN')

const WORDS = {
  approve: { verb: 'Duyệt', done: 'Đã duyệt', what: 'Mẫu hiện trên kho cho mọi người. Tiện ích được ký vào danh mục mà PlacetFlow đọc.' },
  reject: { verb: 'Từ chối', done: 'Đã từ chối', what: 'Người đăng đọc được lý do này và có thể sửa rồi gửi lại.' },
  revoke: { verb: 'Thu hồi', done: 'Đã thu hồi', what: 'Mẫu rời khỏi kho. PlacetFlow đã cài tiện ích này sẽ tự tắt nó. Người đăng đọc được lý do này.' },
  resign: { verb: 'Ký lại', done: 'Đã ký lại danh mục', what: 'Kho ký lại danh mục tiện ích bằng khóa hiện tại và gia hạn ngày hết hạn.' },
}
const words = computed(() => WORDS[asked.value || 'resign'])
const needReason = computed(() => asked.value === 'reject' || asked.value === 'revoke')
const reasonOk = computed(() => !needReason.value || reason.value.trim().length >= 5)
function ask(what: ReviewAction | 'resign') { asked.value = what; reason.value = ''; error.value = '' }

async function confirm() {
  const what = asked.value, said = words.value.done + (what === 'resign' ? '.' : ` “${name.value}”.`)
  if (!what || !reasonOk.value) return
  busy.value = true; error.value = ''
  try {
    if (what === 'resign') await api.post('/api/review/resign')
    else await api.post(`/api/review/${encodeURIComponent(detail.value!.id)}/${what}`, needReason.value ? { reason: reason.value.trim() } : {})
    notice.value = said
    asked.value = ''
    if (what !== 'resign') detail.value = null
    await loadQueue().catch(() => { notice.value += ' Danh sách chưa tải lại được, hãy tải lại trang.' })
  } catch (e) {
    const message = (e as Error).message
    // Already decided by someone else, or saved but not re-signed: the queue changed, so reload it and close the dialog.
    if (message === 'Mục đã được xử lý' || message.startsWith('Đã lưu quyết định')) {
      notice.value = message; asked.value = ''; detail.value = null
      await loadQueue().catch(() => { /* the notice stays */ })
    } else error.value = message
  }
  busy.value = false
}
const list = computed(() => queue.value[tab.value])
const chips = computed(() => [{ id: 'pending' as const, label: 'Chờ duyệt', count: queue.value.pending.length }, { id: 'decided' as const, label: 'Đã xử lý' }])
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader title="Kiểm duyệt" description="Đọc mẫu người khác gửi trước khi mọi người thấy.">
      <template v-if="at.state === 'ok' && who === 'reviewer'" #actions><UiButton @click="ask('resign')">Ký lại danh mục</UiButton></template>
    </UiPageHeader>
    <PageState :at="at" @retry="load" />
    <template v-if="at.state === 'ok'">
      <SignIn v-if="who === 'signedout'" why="Đăng nhập để kiểm duyệt" />
      <UiEmpty v-else-if="who === 'stranger'" icon="lock" title="Trang này dành cho người kiểm duyệt" text="Tài khoản của bạn không có quyền kiểm duyệt của kho.">
        <template #action><UiButton href="/">Xem các mẫu</UiButton></template>
      </UiEmpty>

      <template v-else>
        <UiAlert v-if="notice">{{ notice }}</UiAlert>
        <div class="grid gap-5 lg:grid-cols-3 lg:items-start">
          <div class="flex min-w-0 flex-col gap-3">
            <UiFilterTabs v-model="tab" label="Danh sách" :items="chips" />
            <UiEmpty v-if="!list.length" :title="tab === 'pending' ? 'Không có mẫu nào chờ duyệt' : 'Chưa có mẫu nào được xử lý'" :class="card" />
            <ul v-else class="max-h-128 divide-y divide-ash overflow-y-auto" :class="card">
              <li v-for="e in list" :key="e.id">
                <button type="button" class="w-full cursor-pointer px-4 py-3 text-left focus-visible:-outline-offset-2" :class="detail?.id === e.id ? 'bg-blue-tint' : 'hover:bg-paper-soft'" :aria-current="detail?.id === e.id || undefined" @click="select(e)">
                  <span class="block font-semibold wrap-anywhere">{{ e.title || e.slug }}</span>
                  <span class="block text-small text-fog wrap-anywhere">{{ resources[e.resource] }} · {{ e.version }} · {{ e.author }} · {{ date(tab === 'pending' ? e.created_at : e.decided_at) }}{{ tab === 'decided' ? ' · ' + statusLabel(e.status).text : '' }}</span>
                </button>
              </li>
            </ul>
          </div>

          <section class="min-w-0 p-4.5 lg:col-span-2" :class="card" aria-label="Nội dung mẫu">
            <UiAlert v-if="detailError" tone="error">{{ detailError }}</UiAlert>
            <p v-else-if="!detail" class="text-fog">Chọn một mẫu trong danh sách để đọc.</p>
            <div v-else class="flex flex-col gap-4">
              <div>
                <h2 ref="heading" tabindex="-1" class="font-display text-heading font-bold wrap-anywhere focus:outline-none">{{ name }}</h2>
                <p class="text-small text-fog wrap-anywhere">{{ resources[detail.resource] }} · {{ detail.author }} · {{ statusLabel(detail.status).text }}{{ detail.reason ? ' · Lý do: ' + detail.reason : '' }}</p>
              </div>
              <p v-if="detail.description" class="wrap-anywhere">{{ detail.description }}</p>
              <UiAlert v-if="detail.problems.length" tone="error"><p v-for="p in detail.problems" :key="p">{{ p }}</p></UiAlert>
              <UiAlert v-else tone="good">Kiểm tra tự động không thấy lỗi. Bạn vẫn cần đọc nội dung.</UiAlert>
              <UiAlert v-if="detail.warnings.length" tone="wait"><p v-for="w in detail.warnings" :key="w">{{ w }}</p></UiAlert>
              <div>
                <h3 class="font-semibold">{{ files.length }} tệp</h3>
                <UiDisclosure v-for="f in files" :key="detail.id + f.name" :summary="f.name">
                  <pre tabindex="0" class="max-h-72 overflow-auto rounded-input border border-ash bg-paper-soft p-3 font-mono text-micro break-words whitespace-pre-wrap">{{ f.content }}</pre>
                </UiDisclosure>
              </div>
              <div v-if="detail.status === 'pending'" class="flex flex-wrap gap-2 border-t border-ash pt-4">
                <UiButton variant="primary" @click="ask('approve')">Duyệt</UiButton>
                <UiButton @click="ask('reject')">Từ chối</UiButton>
              </div>
              <div v-else-if="detail.status === 'approved'" class="border-t border-ash pt-4"><UiButton @click="ask('revoke')">Thu hồi</UiButton></div>
            </div>
          </section>
        </div>
      </template>
    </template>

    <UiDialog :open="!!asked" :danger="asked === 'revoke'" :title="asked === 'resign' ? 'Ký lại danh mục?' : `${words.verb} “${name}”?`" :description="words.what"
      :confirm-label="words.verb" :confirm-disabled="!reasonOk" :busy="busy" @close="asked = ''" @confirm="confirm">
      <UiField v-if="needReason" id="ly-do" label="Lý do" required hint="Từ 5 đến 500 ký tự.">
        <textarea id="ly-do" v-model="reason" rows="3" maxlength="500" :class="textarea"></textarea>
      </UiField>
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    </UiDialog>
  </div>
</template>

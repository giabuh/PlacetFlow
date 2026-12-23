<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import UiAlert from '@core-ui/UiAlert.vue'
import UiBadge from '@core-ui/UiBadge.vue'
import UiButton from '@core-ui/UiButton.vue'
import UiDialog from '@core-ui/UiDialog.vue'
import UiEmpty from '@core-ui/UiEmpty.vue'
import UiFilterTabs from '@core-ui/UiFilterTabs.vue'
import UiPageHeader from '@core-ui/UiPageHeader.vue'
import UiRow from '@core-ui/UiRow.vue'
import { card } from '../../../../app/web/src/ui/classes.ts'
import { resources } from '../../resources.ts'
import { api } from '../lib/api.ts'
import { statusLabel } from '../lib/files.ts'
import PageState, { LOADING, OK, failed } from '../components/PageState.vue'
import SignIn from '../components/SignIn.vue'
import type { MeResponse, MyEntry } from '../../worker/types.ts'

const at = ref(LOADING)
const signedOut = ref(false)
const rows = ref<MyEntry[]>([])
const filter = ref('')
const asked = ref<MyEntry | null>(null) // the entry the dialog asks about
const busy = ref(false)
const notice = ref<{ tone: string; text: string } | null>(null)

async function load() {
  at.value = LOADING
  try {
    signedOut.value = !(await api.get<MeResponse>('/api/me')).user
    if (!signedOut.value) rows.value = await api.get<MyEntry[]>('/api/me/entries')
    at.value = OK
  } catch (e) { at.value = failed(e) }
}
onMounted(load)

const name = (r: MyEntry) => r.title || r.slug
const viewLink = (r: MyEntry) => (r.kind === 'plugin' ? '/plugin/' : '/goi/') + encodeURIComponent(r.slug)
const againLink = (r: MyEntry) => '/dang-len?' + new URLSearchParams({ kind: r.kind, slug: r.slug })
const chips = computed(() => ['', 'pending', 'approved', 'rejected', 'revoked']
  .map((id) => ({ id, label: id ? statusLabel(id).text : 'Tất cả', count: rows.value.filter((r) => !id || r.status === id).length })).filter((c) => !c.id || c.count))
const visible = computed(() => rows.value.filter((r) => !filter.value || r.status === filter.value))

async function remove() {
  const r = asked.value!
  busy.value = true; notice.value = null
  try {
    await api.del('/api/me/entries/' + encodeURIComponent(r.id))
    rows.value = rows.value.filter((x) => x.id !== r.id)
    if (!visible.value.length) filter.value = ''
    notice.value = { tone: 'good', text: `Đã xóa “${name(r)}” phiên bản ${r.version}.` }
  } catch (e) {
    // Someone may have reviewed it meanwhile: show what is true now.
    notice.value = { tone: 'error', text: `Chưa xóa được “${name(r)}”: ${(e as Error).message}` }
    api.get<MyEntry[]>('/api/me/entries').then((now) => { rows.value = now }).catch(() => {})
  }
  busy.value = false; asked.value = null
}
const date = (s: string) => new Date(s).toLocaleDateString('vi-VN')
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader title="Mẫu của tôi" description="Những mẫu bạn đã gửi và kết quả kiểm duyệt.">
      <template v-if="rows.length" #actions><UiButton variant="primary" icon="plus" href="/dang-len">Đăng mẫu</UiButton></template>
    </UiPageHeader>
    <PageState :at="at" @retry="load" />
    <template v-if="at.state === 'ok'">
      <SignIn v-if="signedOut" why="Đăng nhập để xem mẫu bạn đã gửi" />
      <template v-else>
        <UiAlert v-if="notice" :tone="notice.tone">{{ notice.text }}<template #action><UiButton size="sm" variant="quiet" @click="notice = null">Đóng</UiButton></template></UiAlert>
        <UiEmpty v-if="!rows.length" icon="upload" title="Bạn chưa gửi mẫu nào" text="Quy trình, sổ hay tiện ích bạn đã làm có thể giúp nơi khác.">
          <template #action><UiButton variant="primary" href="/dang-len">Đăng mẫu</UiButton></template>
        </UiEmpty>
        <template v-else>
          <UiFilterTabs v-if="chips.length > 2" v-model="filter" label="Kết quả kiểm duyệt" :items="chips" />
          <ul class="divide-y divide-ash" :class="card">
            <UiRow v-for="r in visible" :key="r.id" :title="name(r)" :meta="`${resources[r.resource]} · phiên bản ${r.version} · gửi ngày ${date(r.created_at)}`">
              <template #status><UiBadge :tone="statusLabel(r.status).tone">{{ statusLabel(r.status).text }}</UiBadge></template>
              <p v-if="r.reason" class="mt-1 text-small wrap-anywhere">Lý do: {{ r.reason }}</p>
              <template #action>
                <UiButton v-if="r.status === 'approved'" size="sm" :href="viewLink(r)" :aria-label="`Xem ${name(r)}`">Xem</UiButton>
                <UiButton v-if="r.status === 'rejected'" size="sm" :href="againLink(r)" :aria-label="`Sửa và gửi lại ${name(r)}`">Sửa và gửi lại</UiButton>
                <UiButton v-if="r.status === 'pending' || r.status === 'rejected'" size="sm" variant="quiet-danger" :aria-label="`Xóa ${name(r)}`" @click="asked = r">Xóa</UiButton>
              </template>
            </UiRow>
          </ul>
        </template>
      </template>
    </template>

    <UiDialog :open="!!asked" danger :title="asked ? `Xóa “${name(asked)}”?` : ''" confirm-label="Xóa" :busy="busy" @close="asked = null" @confirm="remove"
      :description="asked?.status === 'pending' ? 'Mẫu rời khỏi hàng chờ kiểm duyệt và bị xóa hẳn khỏi kho.' : 'Mẫu và lý do từ chối bị xóa hẳn khỏi kho.'" />
  </div>
</template>

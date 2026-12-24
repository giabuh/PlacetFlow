<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One extension: what it may do, which processes use it, how its last runs went; a new key and removal at the end. -->
<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { PluginSecretResponse } from '../../../../server/plugins/types.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { shortDateTime } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import type { Tone } from '../../ui/status.ts'
import { toast } from '../../ui/toast.ts'
import { installedState, permissionGroups, type Installed } from './plugin-admin.ts'
import { revokedRunsInfo, sourceLabel } from './plugin-catalog.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiSheet from '../../ui/UiSheet.vue'

const props = defineProps<{ it: Installed; busy?: string }>()
const emit = defineEmits<{ close: []; toggle: []; update: []; source: []; key: [made: PluginSecretResponse]; removed: []; changed: [] }>()
const run = inject(RUN)!
const OUTCOME: Record<string, [Tone, string]> = { done: ['good', 'Xong'], failed: ['bad', 'Lỗi'], rejected: ['wait', 'Bị từ chối'] }
const state = computed(() => installedState(props.it))
const revoked = computed(() => revokedRunsInfo(props.it))

const asking = ref<'key' | 'remove' | null>(null)
const error = ref('')
const ask = (what: 'key' | 'remove') => { error.value = ''; asking.value = what }
const newKey = () => run('Đang tạo khóa…', async () => {
  error.value = ''
  try {
    const made = await api<PluginSecretResponse>(`/admin/plugins/${encodeURIComponent(props.it.id)}/secret`, { method: 'POST' })
    asking.value = null
    emit('key', made)
  } catch (e) { error.value = (e as Error).message }
})
// The server removes only what is off. If the second step fails the extension stays, switched off, and the message says so.
const remove = () => run('Đang gỡ…', async () => {
  error.value = ''
  const path = `/admin/plugins/${encodeURIComponent(props.it.id)}`
  let off = false
  try {
    if (props.it.enabled) { await api(`${path}/disable`, { method: 'POST' }); off = true }
    await api(path, { method: 'DELETE' })
    toast({ title: `Đã gỡ ${props.it.manifest.title}`, message: 'Lịch sử chạy vẫn được giữ.' })
    emit('removed')
  } catch (e) {
    error.value = `${off ? 'Đã tắt nhưng chưa gỡ được: ' : ''}${(e as Error).message}`
    emit('changed')
  }
})
</script>

<template>
  <UiSheet open full :title="it.manifest.title" :description="it.manifest.description" :busy="!!busy" @close="emit('close')">
    <div class="flex flex-wrap items-center gap-2">
      <UiBadge :tone="state[0]">{{ state[1] }}</UiBadge>
      <UiButton v-if="it.update" id="plugin-update" size="sm" variant="primary" :disabled="!!busy" @click="emit('update')">Cập nhật lên {{ it.update.version }}</UiButton>
      <UiButton id="plugin-toggle" size="sm" :disabled="!!busy" @click="emit('toggle')">{{ it.enabled ? 'Tắt' : 'Bật' }}</UiButton>
    </div>
    <UiAlert v-if="it.disabled_reason && !it.enabled" tone="error">{{ it.disabled_reason }}</UiAlert>
    <p v-else-if="it.enabled && !it.connected" class="text-body text-steel">Dịch vụ của tiện ích chưa gọi về trong hơn một phút. Kiểm tra trên máy chủ bằng lệnh <code class="font-mono text-small select-all">docker logs --tail 50 plugin-{{ it.id }}</code></p>
    <UiAlert v-if="revoked" tone="error"><p class="font-medium">{{ revoked.text }}</p><p v-if="revoked.ids" class="text-small wrap-anywhere">Mã {{ t('hoSo') }}: <span class="font-mono">{{ revoked.ids }}</span></p></UiAlert>

    <section class="flex flex-col gap-1.5">
      <h3 class="font-semibold">Tiện ích này được phép</h3>
      <div v-for="g in permissionGroups(it.manifest)" :key="g.title"><p v-if="g.title" class="font-medium">{{ g.title }}</p><ul class="list-disc pl-5 text-body"><li v-for="l in g.lines" :key="l">{{ l }}</li></ul></div>
    </section>
    <section class="flex flex-col gap-1.5">
      <h3 class="font-semibold">{{ T('quyTrinh') }} đang dùng</h3>
      <ul v-if="it.usedBy.length" class="list-disc pl-5 text-body"><li v-for="p in it.usedBy" :key="p.key" class="wrap-anywhere">{{ p.name || p.key }}</li></ul>
      <p v-else class="text-body text-steel">Chưa có {{ t('quyTrinh') }} nào dùng.</p>
    </section>
    <section class="flex flex-col gap-1.5">
      <h3 class="font-semibold">Lần chạy gần đây</h3>
      <ul v-if="it.runs.length" class="flex flex-col gap-1.5 text-body">
        <li v-for="(r, i) in it.runs.slice(0, 5)" :key="r.id ?? i" class="flex flex-wrap items-center gap-2"><UiBadge :tone="OUTCOME[r.outcome]?.[0]">{{ OUTCOME[r.outcome]?.[1] ?? r.outcome }}</UiBadge><span>{{ shortDateTime(r.at) }}</span><span v-if="r.message" class="text-small text-steel wrap-anywhere">{{ r.message }}</span></li>
      </ul>
      <p v-else class="text-body text-steel">Chưa chạy lần nào.</p>
    </section>
    <UiDisclosure summary="Chi tiết kỹ thuật">
      <dl class="grid grid-cols-label-value gap-x-4 gap-y-1.5 text-small wrap-anywhere">
        <dt class="text-steel">Mã và phiên bản</dt><dd class="font-mono">{{ it.id }} {{ it.version }}</dd>
        <dt class="text-steel">Thêm từ</dt><dd>{{ sourceLabel(it.source) }}<template v-if="it.source?.url">: {{ it.source.url }}</template></dd>
        <template v-if="it.source?.keyId"><dt class="text-steel">Khóa ký</dt><dd class="font-mono">{{ it.source.keyId }}</dd></template>
        <template v-if="it.manifest.author"><dt class="text-steel">Tác giả</dt><dd>{{ it.manifest.author.name }}</dd></template>
        <dt class="text-steel">Giấy phép</dt><dd>{{ it.manifest.license }}</dd>
      </dl>
      <UiButton v-if="it.elsewhere" class="mt-3" size="sm" wrap :disabled="!!busy" @click="emit('source')">Lấy từ {{ it.elsewhere.catalog.name }}</UiButton>
    </UiDisclosure>
    <template #footer>
      <UiButton id="plugin-remove" variant="quiet-danger" :disabled="!!busy" @click="ask('remove')">Gỡ</UiButton>
      <UiButton id="plugin-newkey" :disabled="!!busy" @click="ask('key')">Cấp lại khóa bí mật</UiButton>
    </template>
  </UiSheet>

  <UiDialog :open="asking === 'key'" :title="`Cấp lại khóa cho ${it.manifest.title}?`" description="Khóa đang dùng hết hiệu lực ngay. Dịch vụ của tiện ích dừng cho đến khi bạn chạy lại với khóa mới." confirm-label="Cấp lại khóa" :busy="!!busy" @close="asking = null" @confirm="newKey">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
  </UiDialog>
  <UiDialog v-if="it.usedBy.length" :open="asking === 'remove'" info :title="`Chưa gỡ được ${it.manifest.title}`" :description="`Các ${t('quyTrinh')} sau đang dùng tiện ích này. Bỏ bước đó khỏi ${t('quyTrinh')} trước rồi gỡ.`" @close="asking = null">
    <ul class="list-disc pl-5 text-body"><li v-for="p in it.usedBy" :key="p.key">{{ p.name || p.key }}</li></ul>
  </UiDialog>
  <UiDialog v-else :open="asking === 'remove'" danger :title="`Gỡ ${it.manifest.title}?`" description="Khóa của tiện ích bị hủy. Lịch sử chạy vẫn được giữ. Dịch vụ trên máy chủ bạn tự dừng." :confirm-label="it.enabled ? 'Tắt và gỡ' : 'Gỡ'" :busy="!!busy" @close="asking = null" @confirm="remove">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
  </UiDialog>
</template>

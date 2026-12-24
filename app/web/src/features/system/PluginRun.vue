<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- After an extension was added, updated or got a new key: the command that runs its service, with the key already in it, and
     whether the service has called back. The key is on this screen only and nowhere else. -->
<script lang="ts">
import type { RunSnippetResult } from '../../../../server/plugins/types.ts'

export type RunView = { id: string; title: string; kind: 'new' | 'upgrade' | 'key'; clientId: string; secret?: string | null; run?: RunSnippetResult; replaceContainer?: boolean }
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { replacing, withKey } from './plugin-admin.ts'
import { replaceContainerNote } from './plugin-catalog.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'

const props = defineProps<{ it: RunView; connected: boolean; error?: string; busy?: string }>()
const emit = defineEmits<{ close: []; key: [] }>()
const title = computed(() => ({ new: `Đã thêm tiện ích ${props.it.title}`, upgrade: `Đã cập nhật tiện ích ${props.it.title}`, key: `Khóa mới của ${props.it.title}` })[props.it.kind])
const command = computed(() => {
  const docker = withKey(props.it.run?.docker ?? '', props.it.secret)
  return docker && props.it.kind !== 'new' ? replacing(docker, props.it.clientId) : docker
})
const compose = computed(() => withKey(props.it.run?.compose ?? '', props.it.secret))
const lead = computed(() => (props.it.kind === 'new' ? 'Còn một bước: chạy dịch vụ của tiện ích trên máy chủ.' : props.it.kind === 'key' ? 'Khóa cũ không còn dùng được. Chạy lại dịch vụ với khóa mới.' : 'Dịch vụ đang chạy vẫn là bản cũ. Thay bằng bản mới trên máy chủ.'))
async function copy(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast({ title: done }) } catch { toast({ title: 'Không sao chép được', message: 'Hãy chọn nội dung và sao chép bằng tay.', tone: 'bad' }) }
}
</script>

<template>
  <UiDialog open info persistent wide close-label="Xong" close-id="plugin-run-done" :title="title" @close="emit('close')">
    <div class="flex flex-col gap-4">
      <template v-if="it.kind === 'new' && !it.secret">
        <UiAlert tone="wait">Chưa có khóa để dịch vụ của tiện ích kết nối.</UiAlert>
        <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
        <UiButton id="plugin-run-key" class="self-start" :disabled="!!busy" @click="emit('key')">Tạo khóa</UiButton>
      </template>
      <template v-else>
        <p class="text-body">{{ lead }}</p>
        <UiAlert v-if="it.replaceContainer" tone="wait">{{ replaceContainerNote(!!command) }}</UiAlert>
        <template v-if="command">
          <pre id="plugin-command" class="overflow-x-auto rounded-input border border-ash bg-paper px-3.5 py-3 font-mono text-small select-all" tabindex="0">{{ command }}</pre>
          <UiButton id="plugin-copy" icon="copy" class="self-start" data-autofocus @click="copy(command, 'Đã sao chép lệnh')">Sao chép lệnh</UiButton>
        </template>
        <p v-if="it.secret" class="text-small text-steel">{{ command ? 'Lệnh đã có sẵn khóa bí mật. ' : '' }}Khóa chỉ hiện lần này, hãy dùng trước khi đóng. Lỡ mất thì cấp lại khóa khác.</p>
        <p v-else-if="command" class="text-small text-steel">Thay chỗ <span class="font-mono">&lt;dán khóa bí mật&gt;</span> bằng khóa dịch vụ đang dùng. Không còn giữ khóa thì mở tiện ích và cấp lại.</p>
        <UiAlert v-if="it.run?.note" tone="info">{{ it.run.note }}</UiAlert>
        <div v-if="it.secret && !command" class="flex flex-wrap items-center gap-2">
          <code id="plugin-key" class="min-w-0 rounded-input border border-ash bg-paper px-3 py-2 font-mono text-small break-all select-all">{{ it.secret }}</code>
          <UiButton icon="copy" @click="copy(it.secret, 'Đã sao chép khóa')">Sao chép khóa</UiButton>
        </div>
        <UiDisclosure v-if="compose" summary="Dùng docker compose">
          <pre class="overflow-x-auto rounded-input border border-ash bg-paper px-3.5 py-3 font-mono text-small select-all" tabindex="0">{{ compose }}</pre>
          <UiButton class="mt-2" size="sm" icon="copy" @click="copy(compose, 'Đã sao chép')">Sao chép</UiButton>
        </UiDisclosure>
        <p v-if="it.kind === 'new'" id="plugin-waiting" role="status" class="flex items-start gap-2 font-medium" :class="connected ? 'text-green' : 'text-steel'">
          <UiIcon :name="connected ? 'circle-check' : 'clock'" class="mt-0.5" />
          <span v-if="connected">Đã kết nối. Dùng được khi vẽ {{ t('quyTrinh') }}.</span>
          <span v-else>Đang chờ dịch vụ kết nối. Bạn có thể đóng, trạng thái hiện trong danh sách.</span>
        </p>
      </template>
    </div>
  </UiDialog>
</template>

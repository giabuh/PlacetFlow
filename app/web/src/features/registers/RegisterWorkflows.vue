<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The processes this register is open to. Publishing opens it; the owner closes it here. Only the owner is shown this. -->
<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import type { OpenWorkflow } from '../../../../server/registers/routes.ts'
import { api } from '../../core/api.ts'
import { date } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps<{ book: string }>()
const list = ref<OpenWorkflow[]>()
const asking = ref('')
const busy = ref(false)
const error = ref('')
const done = ref('')
const section = ref<HTMLElement>()
const url = '/registers/' + props.book + '/workflows'
async function load() {
  error.value = ''
  try { list.value = await api<OpenWorkflow[]>(url) } catch (e) { error.value = (e as Error).message }
}
onMounted(load)
// The pressed button goes away each time, so focus moves to what replaced it.
async function focus(what: string) {
  await nextTick()
  section.value?.querySelector<HTMLElement>(what)?.focus()
}
function ask(key: string) { asking.value = key; done.value = ''; void focus('[data-keep]') }
function keep(at: number) { asking.value = ''; void focus('[data-close="' + at + '"]') }
async function withdraw(w: OpenWorkflow) {
  busy.value = true
  error.value = ''
  try {
    await api(url + '/' + encodeURIComponent(w.key), { method: 'DELETE' })
    list.value = list.value?.filter((x) => x.key !== w.key)
    asking.value = ''
    done.value = 'Đã ngừng cho phép “' + w.name + '”.'
    void focus('[data-done]')
  } catch (e) { error.value = (e as Error).message } finally { busy.value = false }
}
</script>

<template>
  <section ref="section" class="space-y-2 border-t border-ash pt-4" aria-labelledby="open-workflows">
    <h4 id="open-workflows" class="text-body font-semibold">{{ T('quyTrinh') }} được ghi vào sổ</h4>
    <UiAlert v-if="error" tone="error">
      <p>{{ error }}</p>
      <UiButton v-if="!list" variant="quiet" class="mt-1" @click="load">Thử lại</UiButton>
    </UiAlert>
    <p v-if="done" data-done tabindex="-1" role="status" class="text-body">{{ done }}</p>
    <p v-if="!list && !error" role="status" class="text-body text-steel">Đang tải…</p>
    <p v-else-if="list && !list.length" class="text-body text-steel">Chưa có {{ t('quyTrinh') }} nào. Khi bạn đưa vào sử dụng một {{ t('quyTrinh') }} lưu {{ t('hoSo') }} vào sổ này, {{ t('quyTrinh') }} đó sẽ hiện ở đây.</p>
    <ul v-else-if="list" class="divide-y divide-ash">
      <li v-for="(w,i) in list" :key="w.key" class="space-y-2 py-3 text-body wrap-anywhere">
        <div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <div class="min-w-0">
            <p class="font-semibold">{{ w.name }}</p>
            <p class="text-small text-steel">Ghi mã{{ w.columns.length ? ', ' + w.columns.join(', ') : '' }} · Từ {{ date(w.allowedAt) }}</p>
          </div>
          <UiButton v-if="asking !== w.key" :data-close="i" variant="quiet-danger" :disabled="busy" :aria-label="'Ngừng cho phép ' + w.name" @click="ask(w.key)">Ngừng cho phép</UiButton>
        </div>
        <div v-if="asking === w.key" class="space-y-2">
          <p>Sẽ không gửi được {{ t('hoSo') }} mới của {{ t('quyTrinh') }} này cho đến khi bạn đưa bản mới vào sử dụng. {{ T('hoSo') }} đang mở vẫn tiếp tục.</p>
          <div class="flex flex-wrap gap-2">
            <UiButton data-keep size="sm" :disabled="busy" @click="keep(i)">Giữ lại</UiButton>
            <UiButton size="sm" variant="danger" :disabled="busy" @click="withdraw(w)">Ngừng cho phép</UiButton>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

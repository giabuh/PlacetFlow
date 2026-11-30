<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed } from 'vue'
import { BASE_KEY, validBase, pluginLink, packLink } from '../lib/deeplink.ts'

const props = defineProps({ kind: { type: String, required: true }, id: { type: String, default: '' } })

const read = () => { try { return validBase(localStorage.getItem(BASE_KEY)) } catch { return null } }
const base = ref<string | undefined>(read() as string | undefined)
const editing = ref(!base.value)
const draft = ref('')
const error = ref('')

const href = computed(() => base.value && (props.kind === 'plugin' ? pluginLink(base.value, props.id) : packLink(base.value)))

function save() {
  const b = validBase(draft.value)
  if (!b) { error.value = 'Nhập địa chỉ đầy đủ bắt đầu bằng https:// (http:// chỉ dùng cho máy trong mạng nội bộ).'; return }
  try { localStorage.setItem(BASE_KEY, b) } catch { /* private mode: keep it for this page view only */ }
  base.value = b; error.value = ''; editing.value = false
}
function change() { draft.value = base.value ?? ''; editing.value = true }
</script>

<template>
  <div>
    <form v-if="editing" novalidate @submit.prevent="save">
      <label for="pf-base" class="mb-1 block text-small font-semibold">Địa chỉ PlacetFlow của bạn</label>
      <div class="flex gap-2">
        <input id="pf-base" v-model="draft" type="url" inputmode="url" autocomplete="off" placeholder="https://placetflow.congty.vn"
          :aria-invalid="!!error" aria-describedby="pf-base-err"
          class="min-w-0 flex-1 rounded-input border border-smoke bg-canvas px-3 py-2 text-body hover:border-smoke-hover" />
        <button type="submit" class="shrink-0 cursor-pointer rounded-button border border-smoke bg-canvas px-3 py-2 font-medium hover:bg-paper">Lưu</button>
      </div>
      <p id="pf-base-err" class="mt-1 text-small text-red" :class="{ hidden: !error }" role="alert">{{ error }}</p>
      <p class="mt-1 text-small text-fog">Địa chỉ chỉ được nhớ trong trình duyệt này, không gửi về kho.</p>
    </form>
    <template v-else>
      <a :href="href" target="_blank" rel="noopener"
        class="flex w-full items-center justify-center gap-1.5 rounded-button bg-blue px-3.5 py-2 font-semibold text-canvas shadow-press hover:bg-blue-deep hover:no-underline">
        Mở trong PlacetFlow của tôi
      </a>
      <p class="mt-1.5 truncate text-small text-fog" :title="base">{{ base }} · <button type="button" class="cursor-pointer text-blue hover:underline" @click="change">Đổi địa chỉ</button></p>
    </template>
  </div>
</template>

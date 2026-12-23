<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A button to one page of the visitor's own PlacetFlow. The hub does not know where that is, so it asks once. -->
<script setup lang="ts">
import { ref } from 'vue'
import UiButton from '@core-ui/UiButton.vue'
import UiField from '@core-ui/UiField.vue'
import { input } from '../../../../app/web/src/ui/classes.ts'
import { BASE_KEY, validBase } from '../lib/deeplink.ts'

defineProps<{ path: string; label: string; primary?: boolean }>()
const read = () => { try { return validBase(localStorage.getItem(BASE_KEY)) } catch { return null } }
const base = ref(read())
const editing = ref(!base.value)
const draft = ref('')
const error = ref('')

function save() {
  // People type the address the way they say it.
  const typed = draft.value.trim(), b = validBase(typed) ?? (typed.includes('.') && !typed.includes('://') ? validBase('https://' + typed) : null)
  if (!b) { error.value = 'Nhập địa chỉ bắt đầu bằng https://. Địa chỉ http:// chỉ dùng cho máy trong mạng nội bộ.'; return }
  try { localStorage.setItem(BASE_KEY, b) } catch { /* private mode: keep it for this page view only */ }
  base.value = b; error.value = ''; editing.value = false
}
function change() { draft.value = base.value ?? ''; editing.value = true }
</script>

<template>
  <form v-if="editing" novalidate class="flex flex-col gap-2" @submit.prevent="save">
    <UiField id="pf-base" v-slot="{ attrs }" label="Địa chỉ PlacetFlow của bạn" :error="error" hint="Chỉ nhớ trong trình duyệt này, không gửi về kho.">
      <input id="pf-base" v-model="draft" v-bind="attrs" type="url" inputmode="url" autocomplete="off" placeholder="https://placetflow.congty.vn" :class="input" />
    </UiField>
    <UiButton type="submit" class="self-start">Lưu địa chỉ</UiButton>
  </form>
  <div v-else class="flex flex-col items-start gap-1">
    <UiButton :variant="primary ? 'primary' : 'secondary'" icon="external-link" :href="base + path" target="_blank" rel="noopener">{{ label }}</UiButton>
    <p class="text-micro text-fog wrap-anywhere">{{ base }}</p>
    <UiButton variant="quiet" size="sm" @click="change">Đổi địa chỉ</UiButton>
  </div>
</template>

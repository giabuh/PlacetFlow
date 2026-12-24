<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Where a table from Excel comes in: pasted, or read from a CSV file. -->
<script setup lang="ts">
import { ref } from 'vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import { textarea } from '../../ui/classes.ts'

const text = defineModel<string>({ required: true })
defineProps<{ error?: string; hint?: string }>()
const picker = ref<HTMLInputElement>()
const name = ref('')
const refused = ref('')
async function pick(e: Event) {
  const from = e.target as HTMLInputElement, file = from.files?.[0]
  if (!file) return
  from.value = ''
  refused.value = name.value = ''
  if (/\.xlsx?$/i.test(file.name)) { refused.value = 'Chưa đọc được tệp Excel trực tiếp. Mở tệp, chọn cả bảng, bấm Ctrl C rồi dán vào ô dưới. Hoặc lưu tệp thành CSV.'; return }
  if (file.size > 1_000_000) { refused.value = 'Tệp lớn hơn 1 MB. Chia bảng thành các phần, mỗi phần tối đa 500 dòng.'; return }
  try { text.value = await file.text(); name.value = file.name } catch { refused.value = 'Không đọc được tệp này. Chọn lại tệp.' }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiField id="paste" v-slot="{ attrs }" label="Bảng của bạn" :hint="hint ?? 'Chép cả hàng tên cột. Mỗi lần tối đa 500 dòng.'" :error="error">
      <textarea id="paste" v-bind="attrs" v-model="text" :class="textarea" rows="10" spellcheck="false" placeholder="Chọn bảng trong Excel, bấm Ctrl C, rồi bấm Ctrl V vào đây"></textarea>
    </UiField>
    <UiAlert v-if="refused" tone="error">{{ refused }}</UiAlert>
    <div class="flex flex-wrap items-center gap-3">
      <input ref="picker" type="file" accept=".csv,.tsv,.txt,.xls,.xlsx,text/csv" hidden @change="pick">
      <UiButton icon="upload" @click="picker?.click()">Hoặc chọn tệp CSV</UiButton>
      <span v-if="name" class="text-small text-steel wrap-anywhere">{{ name }}</span>
    </div>
  </div>
</template>

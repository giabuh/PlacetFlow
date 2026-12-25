<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The code of a paper, typed or pasted: leads to the public page that checks it. The box wraps, so the whole code can be read against the
     paper on a phone. `typed`: the code that was not found, to be corrected and not typed again. -->
<script setup lang="ts">
import { ref, type PropType } from 'vue'
import { t } from '../../core/terms.ts'
import { textarea } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import { codeProblem, paperPath } from './paper-code.ts'

const props = defineProps({ id: { type: String, default: 'paper-code' }, typed: { type: String, default: '' }, open: { type: Function as PropType<(path: string) => void>, default: (path: string) => globalThis.location.assign(path) } })
const code = ref(props.typed)
const problem = ref('')
function check() {
  const path = paperPath(code.value)
  problem.value = path ? '' : codeProblem(code.value)
  if (path) props.open(path)
  else document.getElementById(props.id)?.focus()
}
</script>

<template>
  <form class="flex flex-col gap-2.5" novalidate @submit.prevent="check">
    <p>Cách dễ nhất là mở máy ảnh của điện thoại và quét mã QR trên giấy. Không quét được thì gõ dòng “Mã {{ t('vanBan') }}” in gần mã QR đó, gồm chữ và số. Mã ngắn bắt đầu bằng VB chưa đủ.</p>
    <UiField :id="id" v-slot="{ attrs }" :label="`Mã ${t('vanBan')}`" :error="problem">
      <div class="flex flex-col gap-2 sm:flex-row sm:items-start">
        <textarea :id="id" :value="code" rows="2" v-bind="attrs" :class="textarea" class="field-sizing-content min-h-10 min-w-0 resize-none font-mono break-all sm:flex-1" autocomplete="off" autocapitalize="off" spellcheck="false"
          @input="(code = ($event.target as HTMLTextAreaElement).value, problem = '')" @keydown.enter.prevent="check"></textarea>
        <UiButton type="submit" variant="primary">Kiểm tra</UiButton>
      </div>
    </UiField>
  </form>
</template>

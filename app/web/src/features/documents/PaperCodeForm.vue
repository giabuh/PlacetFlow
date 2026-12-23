<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The code of a paper, typed or pasted: leads to the public page that checks it. -->
<script setup lang="ts">
import { ref, type PropType } from 'vue'
import { t } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import { codeProblem, paperPath } from './paper-code.ts'

const props = defineProps({ id: { type: String, default: 'paper-code' }, open: { type: Function as PropType<(path: string) => void>, default: (path: string) => globalThis.location.assign(path) } })
const code = ref('')
const problem = ref('')
function check() {
  const path = paperPath(code.value)
  problem.value = path ? '' : codeProblem(code.value)
  if (path) props.open(path)
  else document.getElementById(props.id)?.focus()
}
</script>

<template>
  <form novalidate @submit.prevent="check">
    <UiField :id="id" v-slot="{ attrs }" :label="`Mã ${t('vanBan')}`" hint="Mã dài 36 ký tự in cạnh mã QR. Dán cả đường dẫn cũng được." :error="problem">
      <div class="flex gap-2">
        <input :id="id" :value="code" v-bind="attrs" :class="input" class="min-w-0" autocomplete="off" autocapitalize="off" spellcheck="false" @input="(code = ($event.target as HTMLInputElement).value, problem = '')" />
        <UiButton type="submit">Kiểm tra</UiButton>
      </div>
    </UiField>
  </form>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Xuất gói ứng dụng": one application.json another organization can install. Groups, registers and accounts of this one stay here. -->
<script setup lang="ts">
import { onMounted, ref, type PropType } from 'vue'
import { pack, type PackageRegister } from '../../../../../server/studio/package.ts'
import type { Summary } from '../../../../../server/registers/model.ts'
import { api } from '../../../core/api.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import { control } from '../../../ui/classes.ts'
import type { CanvasGraph } from '../model/types.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  slug: { type: String, required: true },
  version: { type: String, required: true },
  plugins: { type: Array as PropType<{ id: string; version: string }[]>, default: () => [] },
})
const emit = defineEmits(['close', 'meta'])
const id = ref(props.slug)
const number = ref(props.version)
const registers = ref<PackageRegister[]>([])
const loading = ref(true)
const problems = ref<string[]>([])
// Only an application that uses a register needs their columns; the package check says so when one is missing.
onMounted(async () => {
  try { registers.value = await api<Summary[]>('/registers') } catch { /* see above */ } finally { loading.value = false }
})
function save() {
  const made = pack(props.graph, { id: id.value.trim(), version: number.value.trim(), registers: registers.value.map(({ id, name, fields }) => ({ id, name, fields })), plugins: props.plugins })
  if ('problems' in made) { problems.value = made.problems; return }
  const link = document.createElement('a')
  link.download = 'application.json'
  link.href = URL.createObjectURL(new Blob([JSON.stringify(made, null, 2)], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  emit('meta', { slug: made.id, version: made.version })
  emit('close')
}
</script>

<template>
  <UiDialog open title="Xuất gói ứng dụng" confirm-label="Tải application.json" :confirm-disabled="loading" @close="emit('close')" @confirm="save">
    <p class="text-body text-slate">Gói gồm các bước, trang và cấu trúc sổ dữ liệu. Tên nhóm, dòng dữ liệu và tài khoản của tổ chức bạn không đi kèm; nơi cài đặt tự chọn nhóm của họ.</p>
    <UiAlert v-if="problems.length" tone="error">
      <p class="font-medium">Chưa xuất được gói:</p>
      <ul class="list-disc pl-5"><li v-for="p in problems" :key="p">{{ p }}</li></ul>
    </UiAlert>
    <UiField id="app-pack-id" label="Mã gói" hint="Chữ thường không dấu, số và gạch ngang.">
      <input id="app-pack-id" v-model="id" :class="control" maxlength="40" />
    </UiField>
    <UiField id="app-pack-version" label="Phiên bản" hint="Ba số, ví dụ 1.2.0. Tăng số khi chia sẻ bản mới.">
      <input id="app-pack-version" v-model="number" :class="control" maxlength="24" />
    </UiField>
  </UiDialog>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Xuất gói ứng dụng": one application.json another organization can install. Groups, registers and accounts of this one stay here.
     A name or a password typed into a label cannot be told from any other word, so the person reads the text before the file is made. -->
<script setup lang="ts">
import { computed, onMounted, ref, watch, type PropType } from 'vue'
import { pack, packageText, type Package, type PackageRegister } from '../../../../../server/studio/package.ts'
import type { Summary } from '../../../../../server/registers/model.ts'
import { api } from '../../../core/api.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import { input } from '../../../ui/classes.ts'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import type { CanvasGraph } from '../model/types.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  slug: { type: String, required: true },
  version: { type: String, required: true },
  plugins: { type: Array as PropType<{ id: string; version: string }[]>, default: () => [] },
  roles: { type: Array as PropType<{ ma: string }[]>, default: () => [] },
  inline: Boolean, // for a test, as in AppInstallDialog
})
const emit = defineEmits(['close', 'meta'])
const id = ref(props.slug)
const number = ref(props.version)
const registers = ref<PackageRegister[]>([])
const loading = ref(true)
const problems = ref<string[]>([])
const made = ref<Package | null>(null)
const content = computed(() => (made.value ? JSON.stringify(made.value, null, 2) : ''))
watch([id, number, () => props.graph], () => { made.value = null })
// Only an application that uses a register needs their columns; the package check says so when one is missing.
onMounted(async () => {
  try { const list = await api<Summary[]>('/registers'); if (Array.isArray(list)) registers.value = list } catch { /* see above */ } finally { loading.value = false }
})
function next() {
  if (made.value) return save(made.value)
  const result = pack(props.graph, { id: id.value.trim(), version: number.value.trim(), registers: registers.value.map(({ id, name, fields }) => ({ id, name, fields })), plugins: props.plugins, groups: props.roles.map((r) => r.ma) })
  problems.value = 'problems' in result ? result.problems : []
  if (!('problems' in result)) made.value = result
}
function save(made: Package) {
  const link = document.createElement('a')
  link.download = 'application.json'
  link.href = URL.createObjectURL(new Blob([content.value], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  emit('meta', { slug: made.id, version: made.version })
  emit('close')
}
const dialog = () => ({ open: true, title: 'Xuất gói ứng dụng', confirmLabel: made.value ? 'Tải application.json' : 'Xem nội dung gói', confirmDisabled: loading.value, onClose: () => emit('close'), onConfirm: next })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <p class="text-body text-slate">Gói gồm các bước, trang và cấu trúc sổ dữ liệu. Tên nhóm, dòng dữ liệu và tài khoản của tổ chức bạn không đi kèm; nơi cài đặt tự chọn nhóm của họ.</p>
    <UiAlert v-if="problems.length" tone="error">
      <p class="font-medium">Chưa xuất được gói:</p>
      <ul class="list-disc pl-5"><li v-for="p in problems" :key="p">{{ p }}</li></ul>
    </UiAlert>
    <UiField id="app-pack-id" label="Mã gói" hint="Chữ thường không dấu, số và gạch ngang.">
      <input id="app-pack-id" v-model="id" :class="input" maxlength="40" />
    </UiField>
    <UiField id="app-pack-version" label="Phiên bản" hint="Ba số, ví dụ 1.2.0. Tăng số khi chia sẻ bản mới.">
      <input id="app-pack-version" v-model="number" :class="input" maxlength="24" />
    </UiField>
    <section v-if="made" class="flex min-w-0 flex-col gap-2">
      <h4 class="text-body font-medium">Nơi cài đặt đọc được các chữ sau</h4>
      <p class="text-small text-slate">Kiểm tra không còn tên người, mật khẩu hoặc thông tin nội bộ, rồi mới tải.</p>
      <ul id="app-pack-text" tabindex="0" aria-label="Chữ trong gói" class="max-h-60 list-disc overflow-y-auto rounded-button border border-ash bg-paper py-2 pr-3 pl-7 text-body">
        <li v-for="x in packageText(made)" :key="x" class="wrap-anywhere">{{ x }}</li>
      </ul>
      <UiDisclosure summary="Toàn bộ tệp" class="min-w-0">
        <pre tabindex="0" class="mt-1.5 max-h-60 overflow-auto rounded-button border border-ash bg-paper p-3 whitespace-pre-wrap wrap-anywhere">{{ content }}</pre>
      </UiDisclosure>
    </section>
    <UiButton v-if="inline" id="app-pack-next" :disabled="loading" @click="next">{{ dialog().confirmLabel }}</UiButton>
  </component>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Who sees the register and who corrects it. Everybody else does not know it is there. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Sheet, Team } from '../../../../server/registers/model.ts'
import { t } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'
import RegisterWorkflows from './RegisterWorkflows.vue'
import type { Send } from './book.ts'

const props = defineProps<{ sheet: Sheet; teams: Team[]; send: Send; busy: boolean }>()
const emit = defineEmits<{ close: [] }>()
const reader = ref(props.sheet.reader ?? '')
const editor = ref(props.sheet.editor ?? '')
const error = ref('')
const options = computed(() => [{ value: '', label: 'Chỉ mình tôi' }, ...props.teams.filter((x) => !props.sheet.shareWith || props.sheet.shareWith.includes(x.id)).map((x) => ({ value: x.id, label: x.name }))])
const name = (id: string) => props.teams.find((x) => x.id === id)?.name ?? id
async function save() {
  error.value = ''
  try {
    await props.send(() => ({ action: 'share', reader: reader.value || null, editor: editor.value || null }))
    toast({ title: reader.value || editor.value ? `Đã chia sẻ ${props.sheet.name}` : `Chỉ còn bạn thấy ${props.sheet.name}` })
    emit('close')
  } catch (e) { error.value = (e as Error).message }
}
</script>

<template>
  <UiSheet open title="Chia sẻ" :description="sheet.name" :busy="busy" full @close="emit('close')" @submit="save">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <UiField id="reader" label="Ai được xem"><UiSelect id="reader" v-model="reader" :options="options" /></UiField>
    <UiField id="editor" label="Ai được sửa" hint="Nhóm này xem, thêm và sửa các dòng. Xóa dòng, đổi cột và đổi trạng thái vẫn chỉ mình bạn làm được."><UiSelect id="editor" v-model="editor" :options="options" /></UiField>
    <p class="rounded-md bg-paper px-3.5 py-2.5 text-body wrap-anywhere">{{ !reader && !editor ? 'Chỉ bạn thấy sổ này.' : [reader && reader !== editor && `Mọi người trong nhóm ${name(reader)} xem được.`, editor && `Mọi người trong nhóm ${name(editor)} xem và sửa được.`].filter(Boolean).join(' ') }}</p>
    <p v-if="sheet.shareWith" class="text-small text-steel wrap-anywhere">Bạn chia sẻ được trong nhóm mình phụ trách. Cần nhóm khác cùng dùng thì nhờ Quản trị {{ t('quyTrinh') }} tạo sổ.</p>
    <RegisterWorkflows :book="sheet.id" />
    <template #footer><UiButton :disabled="busy" @click="emit('close')">Hủy</UiButton><UiButton id="save-share" type="submit" variant="primary" :loading="busy">Lưu</UiButton></template>
  </UiSheet>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Lưu trang làm mẫu": the open page as a file somebody else can add to their application. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import { RESOURCE } from '../../../../server/studio/resource.ts'
import type { Page } from '../../../../server/studio/workspace.ts'
import { t } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import { slugOf } from '../canvas/model/app-release.ts'
import { layoutFrom } from './layout-share.ts'

const props = defineProps<{ page: Page; pages: Page[] }>()
const emit = defineEmits<{ close: [] }>()
const title = ref(props.page.title)
const id = ref(slugOf(props.page.title))
const version = ref('1.0.0')
const made = computed(() => layoutFrom(props.page, props.pages, { title: title.value, id: id.value.trim(), version: version.value.trim() }))
function save() {
  if (!made.value.item) return
  const link = document.createElement('a')
  link.download = RESOURCE
  link.href = URL.createObjectURL(new Blob([JSON.stringify(made.value.item, null, 2)], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  emit('close')
}
</script>

<template>
  <UiDialog open title="Lưu trang làm mẫu" :confirm-label="`Tải ${RESOURCE}`" :confirm-disabled="!made.item" @close="emit('close')" @confirm="save">
    <p class="text-body text-slate">Mẫu gồm các khối, tiêu đề, lời hướng dẫn và nhãn của trang. Hãy đọc lại các chữ đó trước khi gửi cho nơi khác.</p>
    <UiAlert v-if="made.item?.use === 'blocks'">Trang này gắn với một {{ t('hoSo') }} hoặc một bước, nên mẫu là một nhóm khối. Nơi nhận thêm nhóm khối vào trang cùng loại.</UiAlert>
    <UiAlert v-if="made.problems.length" id="pb-share-problems" tone="error"><ul class="flex flex-col gap-1"><li v-for="p in made.problems" :key="p" class="wrap-anywhere">{{ p }}</li></ul></UiAlert>
    <UiField id="pb-share-title" label="Tên mẫu"><input id="pb-share-title" v-model="title" :class="input" maxlength="60" /></UiField>
    <UiField id="pb-share-id" label="Mã mẫu" hint="Chữ thường không dấu, số và gạch ngang."><input id="pb-share-id" v-model="id" :class="input" maxlength="40" /></UiField>
    <UiField id="pb-share-version" label="Phiên bản" hint="Ba số, ví dụ 1.2.0. Tăng số khi chia sẻ bản mới."><input id="pb-share-version" v-model="version" :class="input" maxlength="20" /></UiField>
    <div v-if="made.left.length" class="text-small text-slate">
      <p class="font-semibold text-charcoal">Không đi kèm mẫu</p>
      <ul class="mt-1 list-disc pl-5"><li v-for="(x, i) in made.left" :key="i" class="wrap-anywhere">{{ x }}</li></ul>
    </div>
    <p class="text-small text-steel">Nhóm thấy trang và dữ liệu đã nhập không nằm trong mẫu.</p>
  </UiDialog>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The organization's name, its words and the national header. Only ban-giam-doc reaches this (App.vue, and the BFF again). -->
<script setup>
import { reactive, ref, inject, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { RUN } from '../../core/run.js'
import { DEFAULT_TERMS, config, applyConfig, capitalize, t } from '../../core/terms.js'
import { toast } from '../../ui/toast.js'
import { control } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
defineProps({ busy: String })
const run = inject(RUN)
const keys = Object.keys(DEFAULT_TERMS)
const form = reactive({ name: '', words: Object.fromEntries(keys.map((k) => [k, ''])), header: true })
const restoring = ref(false)
// A word equal to the default shows as empty, with the default as placeholder: it has not been changed.
function fill() {
  form.name = config.value.orgName
  for (const k of keys) form.words[k] = config.value.terms[k] === DEFAULT_TERMS[k] ? '' : config.value.terms[k]
  form.header = config.value.printNationalHeader
}

function saved(answer, title) {
  applyConfig(answer)
  fill()
  toast({ title })
}

const save = () => run('Đang lưu…', async () => {
  saved(await api('/admin/config', { method: 'PUT', body: { orgName: form.name, terms: form.words, printNationalHeader: form.header } }), 'Đã lưu cài đặt')
})

const restore = () => run('Đang khôi phục…', async () => {
  saved(await api('/admin/config', { method: 'PUT', body: { orgName: null, terms: {}, printNationalHeader: true } }), 'Đã khôi phục mặc định')
  restoring.value = false
})
// Read again: another administrator may have saved since this tab started.
onMounted(() => run('Đang tải…', async () => {
  applyConfig(await api('/config'))
  fill()
}))
fill()
</script>
<template>
  <form class="flex flex-col gap-4" @submit.prevent="save">
    <UiPanel title="Tổ chức" :description="`Thay đổi chỉ áp dụng cho ${t('vanBan')} cấp từ nay; ${t('vanBan')} đã cấp giữ nguyên.`">
      <div class="flex flex-col gap-4">
        <UiField id="settings-name" label="Tên tổ chức" required hint="Tối đa 100 ký tự; in trên giấy và trang kiểm tra công khai.">
          <input id="settings-name" v-model="form.name" :class="control" maxlength="100" required />
        </UiField>
        <label class="flex items-center gap-2.25">
          <input id="settings-header" v-model="form.header" type="checkbox" />
          <span>In quốc hiệu "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM" trên giấy</span>
        </label>
      </div>
    </UiPanel>
    <UiPanel title="Từ ngữ" description="Để trống thì dùng từ mặc định. Viết như giữa câu, ví dụ: phiếu yêu cầu. Từ do AI viết không đổi theo.">
      <div class="grid gap-4 md:grid-cols-2">
        <UiField v-for="k in keys" :id="`settings-word-${k}`" :key="k" :label="capitalize(DEFAULT_TERMS[k])">
          <input :id="`settings-word-${k}`" v-model="form.words[k]" :class="control" maxlength="40" :placeholder="DEFAULT_TERMS[k]" />
        </UiField>
      </div>
      <template #footer>
        <UiButton :disabled="!!busy" @click="restoring = true">Khôi phục mặc định</UiButton>
        <UiButton type="submit" variant="primary" :disabled="!!busy">Lưu cài đặt</UiButton>
      </template>
    </UiPanel>
  </form>
  <UiDialog :open="restoring" danger title="Khôi phục mặc định"
    description="Tên tổ chức trở về tên lúc cài đặt, các từ ngữ về mặc định và giấy in lại quốc hiệu." confirm-label="Khôi phục"
    :busy="!!busy" @close="restoring = false" @confirm="restore" />
</template>

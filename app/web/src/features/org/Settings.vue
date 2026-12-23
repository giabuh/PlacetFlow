<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The organization's name, its words and the national header. Only ban-giam-doc reaches this (App.vue, and the BFF again). -->
<script setup lang="ts">
import { reactive, ref, computed, inject, onMounted, type PropType } from 'vue'
import type { ConfigResponse } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { DEFAULT_TERMS, config, applyConfig, capitalize, t, type PartialOrgConfig, type TermKey } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import PackInstall from './PackInstall.vue'
import { kept } from './pack.ts'
const props = defineProps({ busy: String, roles: { type: Array as PropType<string[]>, default: () => [] } })
const emit = defineEmits(['installed'])
// A pack writes what each of these roles guards; the BFF checks again.
const PACK_ROLES = ['quan-tri-he-thong', 'ban-giam-doc', 'quan-tri-quy-trinh']
const canInstall = computed(() => PACK_ROLES.every((r) => props.roles.includes(r)))
const TABS = [{ id: 'org', name: 'Tổ chức và từ ngữ' }, { id: 'pack', name: 'Cài gói ngành' }]
const { tab } = kept
const run = inject(RUN)!
const keys = Object.keys(DEFAULT_TERMS) as TermKey[]
const form = reactive({ name: '', words: Object.fromEntries(keys.map((k) => [k, ''])) as Record<TermKey, string>, header: true })
const restoring = ref(false)
// A word equal to the default shows as empty, with the default as placeholder: it has not been changed.
function fill() {
  form.name = config.value.orgName
  for (const k of keys) form.words[k] = config.value.terms[k] === DEFAULT_TERMS[k] ? '' : config.value.terms[k]
  form.header = config.value.printNationalHeader
}

function saved(answer: PartialOrgConfig, title: string) {
  applyConfig(answer)
  fill()
  toast({ title })
}

const save = () => run('Đang lưu…', async () => {
  saved(await api<ConfigResponse>('/admin/config', { method: 'PUT', body: { orgName: form.name, terms: form.words, printNationalHeader: form.header } }), 'Đã lưu cài đặt')
})

const restore = () => run('Đang khôi phục…', async () => {
  saved(await api<ConfigResponse>('/admin/config', { method: 'PUT', body: { orgName: null, terms: {}, printNationalHeader: true } }), 'Đã khôi phục mặc định')
  restoring.value = false
})
// Read again: another administrator may have saved since this tab started.
const reread = async () => {
  applyConfig(await api<ConfigResponse>('/config'))
  fill()
}
onMounted(() => run('Đang tải…', reread))
fill()
</script>
<template>
  <div v-if="canInstall" role="tablist" aria-label="Các mục cài đặt" class="mb-4 flex flex-wrap gap-2">
    <button v-for="x in TABS" :id="`settings-tab-${x.id}`" :key="x.id" type="button" role="tab" :aria-selected="tab === x.id" :aria-controls="`settings-panel-${x.id}`"
      class="h-10 cursor-pointer rounded-button border px-4 text-body font-semibold"
      :class="tab === x.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'" @click="tab = x.id">
      {{ x.name }}
    </button>
  </div>
  <form id="settings-panel-org" :role="canInstall ? 'tabpanel' : undefined" :hidden="tab !== 'org'" class="flex flex-col gap-4" @submit.prevent="save">
    <UiPanel title="Tổ chức" :description="`Thay đổi chỉ áp dụng cho ${t('vanBan')} cấp từ nay; ${t('vanBan')} đã cấp giữ nguyên.`">
      <div class="flex flex-col gap-4">
        <UiField id="settings-name" label="Tên tổ chức" required hint="Tối đa 100 ký tự; in trên giấy và trang kiểm tra công khai.">
          <input id="settings-name" v-model="form.name" :class="input" maxlength="100" required />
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
          <input :id="`settings-word-${k}`" v-model="form.words[k]" :class="input" maxlength="40" :placeholder="DEFAULT_TERMS[k]" />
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
  <!-- Hidden, not removed: leaving the tab must not lose the first-time passwords on it. -->
  <div v-if="canInstall" id="settings-panel-pack" role="tabpanel" aria-labelledby="settings-tab-pack" :hidden="tab !== 'pack'">
    <PackInstall :busy="busy" @installed="reread(); emit('installed')" />
  </div>
</template>

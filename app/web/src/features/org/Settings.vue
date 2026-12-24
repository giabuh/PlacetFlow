<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The organization: its name, telephone, the national header, and what it calls things. For ban-giam-doc and
     quan-tri-he-thong (App.vue, and the BFF again). -->
<script lang="ts">
import { shallowRef } from 'vue'
import type { TermKey } from '../../core/terms.ts'

type OrgForm = { name: string; phone: string; header: boolean; words: Record<TermKey, string> }
// What was typed and not saved outlives a look at another page; signing out loads the app anew and it is gone.
const draft = shallowRef<OrgForm | null>(null)
</script>

<script setup lang="ts">
import { reactive, ref, computed, inject, nextTick, onBeforeUnmount, onMounted } from 'vue'
import type { ConfigResponse } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { DEFAULT_TERMS, config, applyConfig, capitalize, t } from '../../core/terms.ts'
import { pages } from '../../layout/nav.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiPanel from '../../ui/UiPanel.vue'

defineProps<{ busy?: string; setup?: boolean }>() // setup: may open the page that sets up from files
const run = inject(RUN)!
const keys = Object.keys(DEFAULT_TERMS) as TermKey[]
// Where each word is read, so that somebody sees what a change does before saving it.
const EXAMPLE: Record<TermKey, (w: string) => string> = {
  hoSo: (w) => `Theo dõi ${w}`, deNghi: (w) => `Tạo ${w}`, vanBan: (w) => `${capitalize(w)} đã cấp`, quyTrinh: (w) => `Quản lý ${w}`, nguoiGui: (w) => `Trả lại cho ${w}`, nguoiDuyet: (w) => `Chọn ${w}`,
  nguoiNhan: (w) => `Tên ${w}`, donVi: (w) => `Người và ${w}`, phongBan: (w) => `Dữ liệu của các ${w}`, hopViec: (w) => capitalize(w), phieu: (w) => `Lấy ${w}`, quay: (w) => `Mời đến ${w} 3`,
}
// A word equal to the default shows as empty, with the default as placeholder: it has not been changed.
const saved = (): OrgForm => ({ name: config.value.orgName, phone: config.value.phone, header: config.value.printNationalHeader,
  words: Object.fromEntries(keys.map((k) => [k, config.value.terms[k] === DEFAULT_TERMS[k] ? '' : config.value.terms[k]])) as OrgForm['words'] })
const form = reactive<OrgForm>(draft.value ?? saved())
const dirty = computed(() => JSON.stringify({ ...form }) !== JSON.stringify(saved()))
const back = () => { Object.assign(form, saved()); error.value = missing.value = '' }

const own = computed(() => keys.filter((k) => form.words[k].trim()))
const wording = ref(keys.some((k) => form.words[k] !== saved().words[k])) // the words are open to be changed
const plainWords = () => { for (const k of keys) form.words[k] = '' }

const error = ref('')
const missing = ref('')
function save() {
  missing.value = form.name.trim() ? '' : 'Nhập tên tổ chức.'
  if (missing.value) return nextTick(() => document.getElementById('settings-name')?.focus())
  return run('Đang lưu…', async () => {
    error.value = ''
    try {
      applyConfig(await api<ConfigResponse>('/admin/config', { method: 'PUT', body: { orgName: form.name, phone: form.phone, terms: form.words, printNationalHeader: form.header } }))
      back()
      wording.value = false
      toast({ title: 'Đã lưu, áp dụng ngay cho mọi người' })
    } catch (e) { error.value = (e as Error).message }
  })
}
// Read again: another administrator may have saved since this tab started. What is being typed stays.
onMounted(() => run('Đang tải…', async () => {
  const typed = dirty.value
  applyConfig(await api<ConfigResponse>('/config'))
  if (!typed) back()
}))
onBeforeUnmount(() => { draft.value = dirty.value ? JSON.parse(JSON.stringify(form)) as OrgForm : null })
</script>

<template>
  <form id="settings-form" class="flex max-w-page flex-col gap-5" novalidate @submit.prevent="save">
    <UiPanel title="Tên và liên hệ" :description="`Tên in trên ${t('vanBan')} và trang kiểm tra công khai. ${capitalize(t('vanBan'))} đã cấp giữ nguyên tên cũ.`">
      <div class="flex max-w-xl flex-col gap-4">
        <UiField id="settings-name" v-slot="{ attrs }" label="Tên tổ chức" required :error="missing"><input id="settings-name" v-bind="attrs" v-model="form.name" :class="input" maxlength="100" /></UiField>
        <UiField id="settings-phone" label="Số điện thoại" :hint="`Hiện cho người không có tài khoản: ở trang đầu, trang kiểm tra ${t('vanBan')} và biểu mẫu công khai. Để trống thì không hiện.`"><input id="settings-phone" v-model="form.phone" type="tel" :class="input" maxlength="30" /></UiField>
        <UiAlert v-if="!config.phone" id="settings-no-phone" tone="wait">Chưa có số điện thoại. Người không có tài khoản được nhắc hỏi tổ chức của bạn, nhưng không biết gọi số nào.</UiAlert>
        <label class="flex cursor-pointer items-start gap-2.5"><input id="settings-header" v-model="form.header" type="checkbox" class="mt-1 size-4 shrink-0" /><span>In quốc hiệu “CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM” trên giấy</span></label>
      </div>
    </UiPanel>

    <UiPanel title="Cách gọi" description="Đổi các từ dùng trên mọi trang cho quen với tổ chức của bạn. Từ do AI viết không đổi theo.">
      <template v-if="!wording" #actions><UiButton id="settings-wording" @click="wording = true">Đổi cách gọi</UiButton></template>
      <template v-if="!wording">
        <p v-if="!own.length" class="text-body">Đang dùng từ mặc định.</p>
        <dl v-else class="grid grid-cols-label-value gap-x-4 gap-y-1.5 text-body"><template v-for="k in own" :key="k"><dt class="text-steel">{{ capitalize(DEFAULT_TERMS[k]) }}</dt><dd class="font-semibold wrap-anywhere">{{ form.words[k] }}</dd></template></dl>
      </template>
      <div v-else class="flex flex-col gap-4">
        <div class="grid gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-3">
          <UiField v-for="k in keys" :id="`settings-word-${k}`" :key="k" :label="capitalize(DEFAULT_TERMS[k])" :hint="`Hiện ra: “${EXAMPLE[k](form.words[k].trim() || DEFAULT_TERMS[k])}”`">
            <input :id="`settings-word-${k}`" v-model="form.words[k]" :class="input" maxlength="40" :placeholder="DEFAULT_TERMS[k]" autocomplete="off" />
          </UiField>
        </div>
        <UiButton v-if="own.length" id="settings-plain" size="sm" class="self-start" @click="plainWords">Dùng lại từ mặc định</UiButton>
      </div>
    </UiPanel>

    <UiPanel v-if="setup" :title="pages().setup.title" :description="pages().setup.desc">
      <template #actions><UiButton id="settings-setup" :href="routeOf('setup')">Mở thiết lập</UiButton></template>
      <p class="text-small text-steel">Dùng khi mới cài đặt, hoặc khi cần thêm nhiều người một lúc.</p>
    </UiPanel>
  </form>
  <UiActionBar label="Lưu thay đổi">
    <template #info><UiAlert v-if="error" tone="error">{{ error }}</UiAlert><template v-else>{{ dirty ? 'Có thay đổi chưa lưu.' : 'Chưa có thay đổi nào để lưu.' }}</template></template>
    <UiButton v-if="dirty" id="settings-undo" :disabled="!!busy" @click="back">Bỏ thay đổi</UiButton>
    <UiButton id="settings-save" type="submit" form="settings-form" variant="primary" :disabled="!dirty" :loading="!!busy">Lưu</UiButton>
  </UiActionBar>
</template>

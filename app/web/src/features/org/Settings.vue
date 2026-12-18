<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- PlacetFlow Settings: Facebook/Sandbox channel & workspace focus toggle on top, pack installer 1-click shortcut, org name, and advanced national header/12-term editor collapsed by default. -->
<script setup lang="ts">
import { reactive, ref, computed, inject, onMounted, type PropType } from 'vue'
import type { ConfigResponse } from '../../../../server/org/types.ts'
import type { CauHinhResponse } from '../truyen-thong/truyen-thong.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { DEFAULT_TERMS, config, applyConfig, capitalize, t, type PartialOrgConfig, type TermKey } from '../../core/terms.ts'
import { fullErpMode, setFullErpMode } from '../../core/workspace-mode.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiDialog from '../../ui/UiDialog.vue'
import PackInstall from './PackInstall.vue'
import { kept } from './pack.ts'

const props = defineProps({ busy: String, roles: { type: Array as PropType<string[]>, default: () => [] } })
// A pack writes what each of these roles guards; the BFF checks again.
const PACK_ROLES = ['quan-tri-he-thong', 'ban-giam-doc', 'quan-tri-quy-trinh']
const canInstall = computed(() => PACK_ROLES.every((r) => props.roles.includes(r)))
const TABS = [{ id: 'org', name: 'Kênh & Cấu hình chung' }, { id: 'pack', name: 'Cài gói ngành (1-click)' }]
const { tab } = kept
const run = inject(RUN)!
const keys = Object.keys(DEFAULT_TERMS) as TermKey[]
const form = reactive({ name: '', words: Object.fromEntries(keys.map((k) => [k, ''])) as Record<TermKey, string>, header: true })
const restoring = ref(false)
const ttForm = reactive({ loaded: false, che_do: 'sandbox' as 'sandbox' | 'facebook', page_id: '', page_name: '', coToken: false })

function toggleFullErp() {
  const next = !fullErpMode.value
  setFullErpMode(next)
  toast({
    title: next
      ? 'Đã khôi phục đầy đủ mô-đun ERP & Quản trị lõi'
      : 'Đã chuyển về giao diện tập trung (Truyền thông AI & Vận hành chính)',
  })
}

async function loadTruyenThong() {
  try {
    const res = await api<CauHinhResponse>('/truyen-thong/cau-hinh')
    ttForm.che_do = res.cauHinh.che_do
    ttForm.page_id = res.cauHinh.page_id
    ttForm.page_name = res.cauHinh.page_name
    ttForm.coToken = res.coTokenFacebook
    ttForm.loaded = true
  } catch { ttForm.loaded = false }
}

const saveTruyenThong = () => run('Đang lưu chế độ truyền thông…', async () => {
  await api('/truyen-thong/cau-hinh', { method: 'PUT', body: { che_do: ttForm.che_do, page_id: ttForm.page_id, page_name: ttForm.page_name } })
  toast({ title: `Đã chuyển kênh truyền thông sang ${ttForm.che_do === 'facebook' ? 'Facebook thật' : 'Mô phỏng (Sandbox)'}` })
})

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
  await loadTruyenThong()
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
    <!-- 1. Priority top panel: Facebook / Sandbox Mode -->
    <UiPanel v-if="ttForm.loaded" title="Kênh Truyền thông AI & Facebook"
      description="Chuyển nhanh giữa đăng bài thật lên Fanpage (Graph API v21.0) và chế độ Mô phỏng (Sandbox) khi mạng hội trường không ổn định.">
      <template #actions>
        <UiBadge :tone="ttForm.che_do === 'facebook' ? 'good' : 'wait'">
          {{ ttForm.che_do === 'facebook' ? 'Facebook thật' : 'Mô phỏng (Sandbox)' }}
        </UiBadge>
      </template>
      <div class="flex flex-col gap-4">
        <div role="radiogroup" aria-label="Chế độ kênh truyền thông" class="flex flex-wrap gap-2">
          <UiButton :variant="ttForm.che_do === 'sandbox' ? 'primary' : 'secondary'" :disabled="!!busy" @click="ttForm.che_do = 'sandbox'">
            Mô phỏng (Sandbox)
          </UiButton>
          <UiButton :variant="ttForm.che_do === 'facebook' ? 'primary' : 'secondary'" :disabled="!!busy" @click="ttForm.che_do = 'facebook'">
            Facebook thật (Graph API)
          </UiButton>
        </div>
        <p v-if="ttForm.che_do === 'facebook' && !ttForm.coToken" class="text-small text-amber">
          Chưa phát hiện biến môi trường FB_PAGE_ACCESS_TOKEN trên máy chủ; khi đăng bài hệ thống sẽ tự dự phòng sang Sandbox.
        </p>
        <div class="grid gap-4 md:grid-cols-2">
          <UiField id="tt-page-name" label="Tên Fanpage hiển thị">
            <input id="tt-page-name" v-model="ttForm.page_name" :class="input" maxlength="120" placeholder="Ví dụ: EduFlow Academy" />
          </UiField>
          <UiField id="tt-page-id" label="Facebook Page ID">
            <input id="tt-page-id" v-model="ttForm.page_id" :class="input" maxlength="80" placeholder="Để trống nếu chạy Sandbox" />
          </UiField>
        </div>
      </div>
      <template #footer>
        <span class="text-micro text-fog">Thay đổi áp dụng ngay cho lượt đăng bài và đồng bộ kế tiếp.</span>
        <UiButton variant="primary" :disabled="!!busy" @click="saveTruyenThong">Lưu cấu hình kênh</UiButton>
      </template>
    </UiPanel>

    <!-- 2. Workspace Focus Toggle (Focused AI vs Full Core ERP) + 1-click Industry Pack shortcut -->
    <UiPanel title="Chế độ giao diện tập trung & Gói ngành"
      description="Tạm ẩn các mô-đun quản trị phụ để giao diện tập trung cho luồng tăng trưởng AI, luôn bật lại được bất kỳ lúc nào.">
      <template #actions>
        <UiBadge :tone="fullErpMode ? 'wait' : 'good'">
          {{ fullErpMode ? 'Đầy đủ quản trị lõi' : 'Giao diện tập trung' }}
        </UiBadge>
      </template>
      <div class="flex flex-col gap-3">
        <button id="settings-toggle-erp" type="button" role="switch" :aria-checked="fullErpMode"
          class="flex cursor-pointer items-center justify-between gap-4 rounded-card border p-3.5 text-left transition"
          :class="fullErpMode ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft hover:bg-canvas'"
          @click="toggleFullErp">
          <div class="min-w-0 flex-1">
            <p class="text-body font-semibold text-charcoal">Hiển thị đầy đủ mô-đun ERP &amp; Quản trị lõi</p>
            <p class="mt-0.5 text-small text-fog">
              Khôi phục toàn bộ thanh bên 15 mục (Vận hành, Vướng mắc, Người dùng, Plugin, Trạng thái lõi…), biểu mẫu Nghỉ phép/Tạm ứng, Định mức năm, Bản tin rủi ro và trợ lý hỏi đáp ngân sách.
            </p>
          </div>
          <span class="flex h-6 w-11 shrink-0 items-center rounded-pill p-0.5 transition"
            :class="fullErpMode ? 'bg-blue justify-end' : 'bg-smoke justify-start'">
            <span class="size-5 rounded-pill bg-canvas shadow-subtle" />
          </span>
        </button>

        <div v-if="canInstall" class="flex flex-wrap items-center justify-between gap-3 rounded-card border border-dashed border-ash bg-paper-soft px-4 py-3">
          <div class="min-w-0 flex-1">
            <p class="text-small font-semibold text-charcoal">Cài gói ngành 1-click</p>
            <p class="text-micro text-fog">Nạp nhanh dữ liệu mẫu, bộ phận và danh mục cho trung tâm đào tạo, doanh nghiệp hoặc tổ chức mới.</p>
          </div>
          <UiButton size="sm" variant="secondary" @click="tab = 'pack'">Mở cài gói ngành →</UiButton>
        </div>
      </div>
    </UiPanel>

    <!-- 3. Organization Display Name -->
    <UiPanel title="Thông tin tổ chức" :description="`Thay đổi chỉ áp dụng cho ${t('vanBan')} cấp từ nay; ${t('vanBan')} đã cấp giữ nguyên.`">
      <div class="flex flex-col gap-3">
        <UiField id="settings-name" label="Tên tổ chức" required hint="Tối đa 100 ký tự; hiển thị trên thanh bên, giấy in và trang kiểm tra công khai.">
          <input id="settings-name" v-model="form.name" :class="input" maxlength="100" required />
        </UiField>
      </div>
      <template #footer>
        <span class="text-micro text-fog">Đồng bộ ngay trên thanh bên và tiêu đề trang.</span>
        <UiButton type="submit" variant="primary" :disabled="!!busy">Lưu tên tổ chức</UiButton>
      </template>
    </UiPanel>

    <!-- 4. Advanced Collapsed by Default: National Header + 12 Terminology Fields -->
    <details id="settings-advanced" class="overflow-hidden rounded-card border border-ash bg-canvas shadow-subtle">
      <summary class="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-body font-semibold text-charcoal hover:bg-paper-soft">
        <div class="flex flex-col gap-0.5">
          <span>Nâng cao · Quốc hiệu &amp; Từ ngữ giao diện (12 mục)</span>
          <span class="text-micro font-normal text-fog">Đóng mặc định — mở khi cần bật quốc hiệu trên giấy in hoặc đổi từ ngữ chuyên ngành.</span>
        </div>
        <span class="rounded-pill border border-ash bg-paper px-2.5 py-0.5 text-micro font-semibold text-slate">Tùy chỉnh</span>
      </summary>
      <div class="flex flex-col gap-4 border-t border-ash px-5 py-4">
        <label class="flex items-center gap-2.25 text-small text-charcoal">
          <input id="settings-header" v-model="form.header" type="checkbox" />
          <span>In quốc hiệu "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM" trên giấy</span>
        </label>

        <div class="flex flex-col gap-3 border-t border-dashed border-ash pt-3.5">
          <p class="text-small text-fog">Để trống thì dùng từ mặc định. Viết như giữa câu, ví dụ: phiếu yêu cầu. Từ do AI viết không đổi theo.</p>
          <div class="grid gap-4 md:grid-cols-2">
            <UiField v-for="k in keys" :id="`settings-word-${k}`" :key="k" :label="capitalize(DEFAULT_TERMS[k])">
              <input :id="`settings-word-${k}`" v-model="form.words[k]" :class="input" maxlength="40" :placeholder="DEFAULT_TERMS[k]" />
            </UiField>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-end gap-2 border-t border-ash pt-3.5">
          <UiButton :disabled="!!busy" @click="restoring = true">Khôi phục mặc định</UiButton>
          <UiButton type="submit" variant="primary" :disabled="!!busy">Lưu cài đặt nâng cao</UiButton>
        </div>
      </div>
    </details>
  </form>

  <UiDialog :open="restoring" danger title="Khôi phục mặc định"
    description="Tên tổ chức trở về tên lúc cài đặt, các từ ngữ về mặc định và giấy in lại quốc hiệu." confirm-label="Khôi phục"
    :busy="!!busy" @close="restoring = false" @confirm="restore" />
  <!-- Hidden, not removed: leaving the tab must not lose the first-time passwords on it. -->
  <div v-if="canInstall" id="settings-panel-pack" role="tabpanel" aria-labelledby="settings-tab-pack" :hidden="tab !== 'pack'">
    <PackInstall :busy="busy" @installed="reread" />
  </div>
</template>

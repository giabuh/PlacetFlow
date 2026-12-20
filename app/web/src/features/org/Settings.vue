<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- PlacetFlow Settings: Kênh khách hàng AI module switch & auto-reply settings, org name, pack installer, and advanced header/12-term editor. -->
<script setup lang="ts">
import { reactive, ref, computed, inject, onMounted, type PropType } from 'vue'
import type { ConfigResponse } from '../../../../server/org/types.ts'
import type { RoleCatalogItem } from '../../layout/nav.ts'
import type { CauHinhResponse } from '../truyen-thong/truyen-thong.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { DEFAULT_TERMS, config, applyConfig, capitalize, t, type PartialOrgConfig, type TermKey } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import AgentSkillHub from '../truyen-thong/AgentSkillHub.vue'
import PackInstall from './PackInstall.vue'
import { kept } from './pack.ts'

type ApiCall = <T = unknown>(path: string, opts?: { method?: string; body?: unknown }) => Promise<T>

const props = defineProps({
  busy: String,
  roles: { type: Array as PropType<string[]>, default: () => [] },
  roleCatalog: { type: Array as PropType<RoleCatalogItem[] | null>, default: null },
  callApi: { type: Function as PropType<ApiCall>, default: api },
})
const emit = defineEmits<{ 'kenh-khach-changed': [enabled: boolean, quyTrinhKhach?: string] }>()

// A pack writes what each of these roles guards; the BFF checks again.
const PACK_ROLES = ['quan-tri-he-thong', 'ban-giam-doc', 'quan-tri-quy-trinh']
const canInstall = computed(() => PACK_ROLES.every((r) => props.roles.includes(r)))
const canOpenCanvas = computed(() => props.roles.includes('quan-tri-quy-trinh'))
const TABS = [{ id: 'org', name: 'Kênh & Cấu hình chung' }, { id: 'pack', name: 'Cài gói ngành (1-click)' }]
const { tab } = kept
const run = inject(RUN)!
const keys = Object.keys(DEFAULT_TERMS) as TermKey[]
const form = reactive({ name: '', words: Object.fromEntries(keys.map((k) => [k, ''])) as Record<TermKey, string>, header: true })
const restoring = ref(false)
const localRoles = ref<RoleCatalogItem[]>([])
const roleOptions = computed(() => (props.roleCatalog?.length ? props.roleCatalog : localRoles.value))

const ttCfg = ref<CauHinhResponse | null>(null)
const ttError = ref('')
const togglingKenh = ref(false)
const botOpen = ref(false)
const ttForm = reactive({
  loaded: false,
  bat_kenh_khach: false,
  nhom_tiep_khach: '',
  quy_trinh_khach: '',
  che_do: 'sandbox' as 'sandbox' | 'facebook',
  page_id: '',
  page_name: '',
  coToken: false,
})

const showNhomTiepKhach = computed(() =>
  !ttForm.bat_kenh_khach || ttForm.quy_trinh_khach === 'tiep-nhan-khach' || Boolean(ttError.value),
)
const nhomPlaceholder = computed(() => roleOptions.value[0]?.ma || 'tu-van-khach-hang')

function applyTruyenThong(res: CauHinhResponse) {
  ttCfg.value = res
  ttForm.bat_kenh_khach = res.cauHinh.bat_kenh_khach !== false
  ttForm.nhom_tiep_khach = res.cauHinh.nhom_tiep_khach ?? ''
  ttForm.quy_trinh_khach = res.cauHinh.quy_trinh_khach ?? ''
  ttForm.che_do = res.cauHinh.che_do
  ttForm.page_id = res.cauHinh.page_id
  ttForm.page_name = res.cauHinh.page_name
  ttForm.coToken = res.coTokenFacebook
  ttForm.loaded = true
  emit('kenh-khach-changed', ttForm.bat_kenh_khach, ttForm.quy_trinh_khach)
}

async function loadTruyenThong() {
  try {
    const res = await props.callApi<CauHinhResponse>('/truyen-thong/cau-hinh')
    applyTruyenThong(res)
  } catch {
    ttForm.loaded = false
  }
}

async function toggleKenhKhach() {
  if (togglingKenh.value || !ttCfg.value?.coQuyenCauHinh) return
  const next = !ttForm.bat_kenh_khach
  togglingKenh.value = true
  ttError.value = ''
  try {
    const body: Record<string, unknown> = { bat_kenh_khach: next }
    if (next) {
      const group = ttForm.nhom_tiep_khach.trim()
      if (group) body.nhom_tiep_khach = group
    }
    const updated = await props.callApi<{ cauHinh: CauHinhResponse['cauHinh'] }>('/truyen-thong/cau-hinh', { method: 'PUT', body })
    if (ttCfg.value && updated?.cauHinh) {
      applyTruyenThong({ ...ttCfg.value, cauHinh: updated.cauHinh })
    } else {
      await loadTruyenThong()
    }
    toast({ title: next ? 'Đã bật mô-đun Kênh khách hàng AI' : 'Đã tắt mô-đun Kênh khách hàng AI' })
  } catch (e) {
    ttError.value = (e as Error)?.message || 'Không đổi được trạng thái Kênh khách hàng AI.'
  } finally {
    togglingKenh.value = false
  }
}

const saveTruyenThong = () => run('Đang lưu cấu hình kênh…', async () => {
  if (!ttCfg.value?.coQuyenCauHinh) return
  ttError.value = ''
  try {
    const updated = await props.callApi<{ cauHinh: CauHinhResponse['cauHinh'] }>('/truyen-thong/cau-hinh', {
      method: 'PUT',
      body: {
        che_do: ttForm.che_do,
        page_id: ttForm.page_id,
        page_name: ttForm.page_name,
      },
    })
    if (ttCfg.value && updated?.cauHinh) {
      applyTruyenThong({ ...ttCfg.value, cauHinh: updated.cauHinh })
    }
    toast({ title: `Đã lưu cấu hình kênh (${ttForm.che_do === 'facebook' ? 'Facebook thật' : 'Mô phỏng (Sandbox)'})` })
  } catch (e) {
    ttError.value = (e as Error)?.message || 'Không lưu được cấu hình kênh.'
  }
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
  saved(await props.callApi<ConfigResponse>('/admin/config', { method: 'PUT', body: { orgName: form.name, terms: form.words, printNationalHeader: form.header } }), 'Đã lưu cài đặt')
})

const restore = () => run('Đang khôi phục…', async () => {
  saved(await props.callApi<ConfigResponse>('/admin/config', { method: 'PUT', body: { orgName: null, terms: {}, printNationalHeader: true } }), 'Đã khôi phục mặc định')
  restoring.value = false
})

// Read again: another administrator may have saved since this tab started.
const reread = async () => {
  applyConfig(await props.callApi<ConfigResponse>('/config'))
  fill()
  await Promise.all([
    loadTruyenThong(),
    props.roleCatalog?.length ? Promise.resolve() : props.callApi<RoleCatalogItem[]>('/roles').then((list) => { localRoles.value = list }, () => {}),
  ])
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

  <div id="settings-panel-org" :role="canInstall ? 'tabpanel' : undefined" :hidden="tab !== 'org'" class="flex flex-col gap-4">
    <!-- 1. Kênh khách hàng AI: module toggle, default group, Fanpage/Sandbox, and auto-reply settings -->
    <UiPanel v-if="ttForm.loaded" id="settings-kenh-khach" title="Kênh khách hàng AI"
      description="Bật để tiếp nhận tin nhắn Facebook hoặc Sandbox, trả lời tự động theo EKG, soi Quy chế và chuyển việc cho tư vấn viên khi cần.">
      <template #actions>
        <UiBadge :tone="ttForm.bat_kenh_khach ? 'good' : 'neutral'">
          {{ ttForm.bat_kenh_khach ? 'Đang bật' : 'Đang tắt' }}
        </UiBadge>
      </template>

      <div class="flex flex-col gap-4">
        <UiAlert v-if="ttError" tone="error">{{ ttError }}</UiAlert>

        <button id="settings-toggle-kenh-khach" type="button" role="switch" :aria-checked="ttForm.bat_kenh_khach"
          :disabled="!ttCfg?.coQuyenCauHinh || togglingKenh || !!busy"
          class="flex cursor-pointer items-center justify-between gap-4 rounded-card border p-3.5 text-left transition disabled:cursor-default disabled:opacity-60"
          :class="ttForm.bat_kenh_khach ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft hover:bg-canvas'"
          @click="toggleKenhKhach">
          <div class="min-w-0 flex-1">
            <p class="text-body font-semibold text-charcoal">Bật mô-đun Kênh khách hàng AI</p>
            <p class="mt-0.5 text-small text-fog">
              Khi tắt, mục Kênh khách hàng AI được ẩn khỏi thanh bên và webhook bỏ qua tin nhắn mới.
            </p>
          </div>
          <span class="flex h-6 w-11 shrink-0 items-center rounded-pill p-0.5 transition"
            :class="ttForm.bat_kenh_khach ? 'bg-blue justify-end' : 'bg-smoke justify-start'">
            <span class="size-5 rounded-pill bg-canvas shadow-subtle" />
          </span>
        </button>

        <div v-if="showNhomTiepKhach" class="rounded-card border border-ash bg-paper-soft p-3.5">
          <UiField id="tt-nhom-tiep-khach" label="Nhóm tiếp khách mặc định"
            :hint="ttForm.bat_kenh_khach ? 'Đang bật — đổi nhóm chia khách trong bảng luật trên khung vẽ.' : 'Mã nhóm (vai trò) nhận khách khi gói chưa khai báo mẫu tiếp nhận riêng.'">
            <input id="tt-nhom-tiep-khach" :value="ttForm.nhom_tiep_khach" list="settings-nhom-tiep-khach-list"
              :class="input" maxlength="40" :placeholder="nhomPlaceholder"
              :disabled="!ttCfg?.coQuyenCauHinh || ttForm.bat_kenh_khach || togglingKenh || !!busy"
              @input="ttForm.nhom_tiep_khach = ($event.target as HTMLInputElement).value" />
            <datalist id="settings-nhom-tiep-khach-list">
              <option v-for="r in roleOptions" :key="r.ma" :value="r.ma">{{ r.ten || r.ma }}</option>
            </datalist>
          </UiField>
        </div>

        <template v-if="ttForm.bat_kenh_khach">
          <div class="flex flex-col gap-4 border-t border-ash pt-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div role="radiogroup" aria-label="Chế độ kênh" class="flex flex-wrap gap-2">
                <UiButton :variant="ttForm.che_do === 'sandbox' ? 'primary' : 'secondary'"
                  :disabled="!ttCfg?.coQuyenCauHinh || !!busy" @click="ttForm.che_do = 'sandbox'">
                  Mô phỏng (Sandbox)
                </UiButton>
                <UiButton :variant="ttForm.che_do === 'facebook' ? 'primary' : 'secondary'"
                  :disabled="!ttCfg?.coQuyenCauHinh || !!busy" @click="ttForm.che_do = 'facebook'">
                  Facebook thật (Graph API)
                </UiButton>
              </div>
              <UiBadge :tone="ttForm.che_do === 'facebook' ? 'good' : 'wait'">
                {{ ttForm.che_do === 'facebook' ? 'Facebook thật' : 'Mô phỏng (Sandbox)' }}
              </UiBadge>
            </div>
            <p v-if="ttForm.che_do === 'facebook' && !ttForm.coToken" class="text-small text-amber">
              Chưa phát hiện biến môi trường FB_PAGE_ACCESS_TOKEN trên máy chủ; khi đăng bài hệ thống sẽ tự dự phòng sang Sandbox.
            </p>
            <div class="grid gap-4 md:grid-cols-2">
              <UiField id="tt-page-name" label="Tên Fanpage hiển thị">
                <input id="tt-page-name" v-model="ttForm.page_name" :class="input" maxlength="120"
                  :disabled="!ttCfg?.coQuyenCauHinh || !!busy" placeholder="Tên Fanpage của tổ chức" />
              </UiField>
              <UiField id="tt-page-id" label="Facebook Page ID">
                <input id="tt-page-id" v-model="ttForm.page_id" :class="input" maxlength="80"
                  :disabled="!ttCfg?.coQuyenCauHinh || !!busy" placeholder="Để trống nếu chạy Sandbox" />
              </UiField>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-micro text-fog">Thay đổi áp dụng ngay cho lượt đăng bài và đồng bộ kế tiếp.</span>
              <UiButton variant="primary" :disabled="!ttCfg?.coQuyenCauHinh || !!busy" @click="saveTruyenThong">Lưu cấu hình kênh</UiButton>
            </div>
          </div>

          <div class="flex flex-col gap-3 border-t border-ash pt-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <p class="text-body font-semibold text-charcoal">Cài đặt trả lời tự động &amp; Skill Facebook</p>
                <p class="text-micro text-fog">Giọng văn, đang gõ, poster, nút chọn nhanh, số tin nhớ, phút tự trả về, chăm sóc tự động và Skill Facebook.</p>
              </div>
              <UiButton id="settings-toggle-bot" size="sm" variant="secondary" :aria-expanded="botOpen"
                @click="botOpen = !botOpen">
                {{ botOpen ? 'Thu gọn cài đặt bot' : 'Cài đặt bot' }}
              </UiButton>
            </div>
            <AgentSkillHub v-if="botOpen && ttCfg" :cfg-data="ttCfg" :busy="busy" :can-open-canvas="canOpenCanvas"
              @refresh="loadTruyenThong" />
          </div>
        </template>
      </div>
    </UiPanel>

    <!-- 2. Organization Display Name & Advanced Terminology -->
    <form class="flex flex-col gap-4" @submit.prevent="save">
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
  </div>

  <UiDialog :open="restoring" danger title="Khôi phục mặc định"
    description="Tên tổ chức trở về tên lúc cài đặt, các từ ngữ về mặc định và giấy in lại quốc hiệu." confirm-label="Khôi phục"
    :busy="!!busy" @close="restoring = false" @confirm="restore" />
  <!-- Hidden, not removed: leaving the tab must not lose the first-time passwords on it. -->
  <div v-if="canInstall" id="settings-panel-pack" role="tabpanel" aria-labelledby="settings-tab-pack" :hidden="tab !== 'pack'">
    <PackInstall :busy="busy" @installed="reread" />
  </div>
</template>

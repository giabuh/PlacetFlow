<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Auto-reply settings (tone, typing, poster, quick replies, memory, timeout, nurture) and Facebook Skill library -->
<script setup lang="ts">
import { computed, inject, ref, watch, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { t } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { card, input, textarea } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import type { CauHinhResponse, TruyenThongSkillRow } from './truyen-thong.ts'

const props = defineProps({
  cfgData: { type: Object as PropType<CauHinhResponse | null>, default: null },
  busy: String,
  compact: { type: Boolean, default: false },
  canOpenCanvas: { type: Boolean, default: true },
})
const emit = defineEmits<{ refresh: []; openCanvas: [] }>()
const navigate = inject(NAVIGATE, null)

const savingCfg = ref(false)
const savingSkill = ref(false)
const hubError = ref('')

// Auto-reply controls
const giongVan = ref('')
const batTyping = ref(true)
const batGuiAnh = ref(true)
const batQuickReplies = ref(true)
const soTinNho = ref(8)
const phutTuTraVe = ref(30)
const batChamSoc = ref(true)

// Skill Modal Editor state (Facebook only; other platforms are hidden without deleting backend data)
const skillDialogOpen = ref(false)
const editingMa = ref('')
const skillMa = ref('')
const skillTen = ref('')
const skillMoTa = ref('')
const skillHuongDan = ref('')
const skillCauTruc = ref('')
const skillCta = ref('')
const skillDoDai = ref(1200)
const skillMacDinh = ref(false)

const facebookSkills = computed(() => (props.cfgData?.skills ?? []).filter((sk) => sk.nen_tang === 'facebook'))

function syncFromConfig(cfg: CauHinhResponse | null) {
  if (!cfg) return
  const c = cfg.cauHinh
  giongVan.value = c.giong_van ?? ''
  batTyping.value = c.bat_typing !== false
  batGuiAnh.value = c.bat_gui_anh_bot !== false
  batQuickReplies.value = c.bat_quick_replies !== false
  soTinNho.value = c.so_tin_nho ?? 8
  phutTuTraVe.value = c.phut_tu_tra_ve ?? 30
  batChamSoc.value = c.bat_cham_soc !== false
}
watch(() => props.cfgData, syncFromConfig, { immediate: true })

function shortSkillTitle(sk: TruyenThongSkillRow): string {
  const parts = sk.ten.split('·')
  return parts.length > 1 ? parts.slice(1).join('·').trim() : sk.ten
}

function openRoutingCanvas() {
  emit('openCanvas')
  if (!navigate) return
  const key = props.cfgData?.cauHinh.quy_trinh_khach?.trim()
  if (key) navigate('canvasOpen', { key })
  else navigate('canvas')
}

async function saveBotControls() {
  if (savingCfg.value) return
  savingCfg.value = true
  hubError.value = ''
  try {
    await api('/truyen-thong/cau-hinh', {
      method: 'PUT',
      body: {
        giong_van: giongVan.value.trim(),
        bat_typing: batTyping.value,
        bat_gui_anh_bot: batGuiAnh.value,
        bat_quick_replies: batQuickReplies.value,
        so_tin_nho: Number(soTinNho.value) || 0,
        phut_tu_tra_ve: Number(phutTuTraVe.value) || 30,
        bat_cham_soc: batChamSoc.value,
      },
    })
    toast({ title: 'Đã lưu cài đặt trả lời tự động' })
    emit('refresh')
  } catch (e) {
    hubError.value = (e as Error)?.message || 'Không lưu được cài đặt trả lời tự động.'
  } finally {
    savingCfg.value = false
  }
}

function openCreateSkill() {
  editingMa.value = ''
  skillMa.value = ''
  skillTen.value = ''
  skillMoTa.value = ''
  skillHuongDan.value = ''
  skillCauTruc.value = ''
  skillCta.value = ''
  skillDoDai.value = 1200
  skillMacDinh.value = false
  skillDialogOpen.value = true
}

function openEditSkill(sk: TruyenThongSkillRow) {
  editingMa.value = sk.ma
  skillMa.value = sk.ma
  skillTen.value = sk.ten
  skillMoTa.value = sk.mo_ta
  skillHuongDan.value = sk.huong_dan_ai
  skillCauTruc.value = sk.cau_truc
  skillCta.value = sk.cta_mac_dinh
  skillDoDai.value = sk.do_dai_toi_da
  skillMacDinh.value = sk.mac_dinh
  skillDialogOpen.value = true
}

async function saveSkill() {
  if (savingSkill.value || !skillMa.value.trim() || !skillTen.value.trim() || !skillHuongDan.value.trim()) return
  savingSkill.value = true
  hubError.value = ''
  try {
    await api('/truyen-thong/skills', {
      method: 'POST',
      body: {
        ma: skillMa.value.trim().toLowerCase(),
        ten: skillTen.value.trim(),
        nen_tang: 'facebook',
        mo_ta: skillMoTa.value.trim(),
        huong_dan_ai: skillHuongDan.value.trim(),
        cau_truc: skillCauTruc.value.trim(),
        cta_mac_dinh: skillCta.value.trim(),
        do_dai_toi_da: Number(skillDoDai.value) || 1200,
        mac_dinh: skillMacDinh.value,
      },
    })
    toast({ title: `Đã lưu Skill "${skillTen.value.trim()}"` })
    skillDialogOpen.value = false
    emit('refresh')
  } catch (e) {
    hubError.value = (e as Error)?.message || 'Không lưu được Skill Facebook.'
  } finally {
    savingSkill.value = false
  }
}

async function removeSkill(ma: string) {
  if (savingSkill.value) return
  savingSkill.value = true
  hubError.value = ''
  try {
    await api(`/truyen-thong/skills/${encodeURIComponent(ma)}`, { method: 'DELETE' })
    toast({ title: 'Đã gỡ Skill' })
    emit('refresh')
  } catch (e) {
    hubError.value = (e as Error)?.message || 'Không gỡ được Skill.'
  } finally {
    savingSkill.value = false
  }
}
</script>

<template>
  <div id="tt-agent-hub" class="flex flex-col gap-4">
    <UiAlert v-if="hubError" tone="error">{{ hubError }}</UiAlert>

    <!-- Section 1: Auto-reply Controls -->
    <section class="flex flex-col gap-4 p-5" :class="card">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <span class="flex size-9 items-center justify-center rounded-button bg-blue-tint text-blue">
            <TruyenThongIcon name="message-circle" size="sm" />
          </span>
          <div>
            <h3 class="text-title font-semibold text-charcoal">Cài đặt trả lời tự động</h3>
            <p class="text-micro text-fog">Giọng văn, trải nghiệm nhắn tin Messenger và lịch chăm sóc tự động</p>
          </div>
        </div>
        <UiButton v-if="cfgData?.coQuyenCauHinh" id="tt-save-bot-controls" variant="primary" size="sm"
          :disabled="savingCfg || !!busy" @click="saveBotControls">
          {{ savingCfg ? 'Đang lưu…' : 'Lưu cấu hình' }}
        </UiButton>
      </div>

      <label class="flex flex-col gap-1.5">
        <span class="text-micro font-semibold text-steel">Giọng văn trả lời tự động</span>
        <textarea id="tt-giong-van" v-model="giongVan" rows="2" maxlength="500" :class="textarea"
          :disabled="!cfgData?.coQuyenCauHinh"
          placeholder="Ví dụ: Lịch sự, rõ ràng, bám sát bảng giá và ưu đãi trong EKG." />
      </label>

      <!-- 3 Clean Visual Toggle Cards -->
      <div class="grid gap-3" :class="compact ? 'sm:grid-cols-2' : 'md:grid-cols-3'">
        <button type="button" role="switch" :aria-checked="batTyping" :disabled="!cfgData?.coQuyenCauHinh"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-card border p-3.5 text-left transition disabled:cursor-default disabled:opacity-60"
          :class="batTyping ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft hover:bg-canvas'"
          @click="batTyping = !batTyping">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-button bg-canvas text-blue">
              <TruyenThongIcon name="message-circle" size="sm" />
            </span>
            <div class="min-w-0">
              <p class="truncate text-small font-semibold text-charcoal">Hiệu ứng đang gõ</p>
              <p class="truncate text-micro text-fog">Hiện 3 chấm trên Messenger</p>
            </div>
          </div>
          <span class="flex h-5 w-9 shrink-0 items-center rounded-pill p-0.5 transition"
            :class="batTyping ? 'bg-blue justify-end' : 'bg-smoke justify-start'">
            <span class="size-4 rounded-pill bg-canvas shadow-subtle" />
          </span>
        </button>

        <button type="button" role="switch" :aria-checked="batGuiAnh" :disabled="!cfgData?.coQuyenCauHinh"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-card border p-3.5 text-left transition disabled:cursor-default disabled:opacity-60"
          :class="batGuiAnh ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft hover:bg-canvas'"
          @click="batGuiAnh = !batGuiAnh">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-button bg-canvas text-blue">
              <TruyenThongIcon name="image" size="sm" />
            </span>
            <div class="min-w-0">
              <p class="truncate text-small font-semibold text-charcoal">Gửi kèm poster</p>
              <p class="truncate text-micro text-fog">Đính ảnh khi báo giá</p>
            </div>
          </div>
          <span class="flex h-5 w-9 shrink-0 items-center rounded-pill p-0.5 transition"
            :class="batGuiAnh ? 'bg-blue justify-end' : 'bg-smoke justify-start'">
            <span class="size-4 rounded-pill bg-canvas shadow-subtle" />
          </span>
        </button>

        <button type="button" role="switch" :aria-checked="batQuickReplies" :disabled="!cfgData?.coQuyenCauHinh"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-card border p-3.5 text-left transition disabled:cursor-default disabled:opacity-60"
          :class="batQuickReplies ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft hover:bg-canvas'"
          @click="batQuickReplies = !batQuickReplies">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-button bg-canvas text-blue">
              <TruyenThongIcon name="messages-square" size="sm" />
            </span>
            <div class="min-w-0">
              <p class="truncate text-small font-semibold text-charcoal">Nút chọn nhanh</p>
              <p class="truncate text-micro text-fog">Gợi ý câu hỏi 1 chạm</p>
            </div>
          </div>
          <span class="flex h-5 w-9 shrink-0 items-center rounded-pill p-0.5 transition"
            :class="batQuickReplies ? 'bg-blue justify-end' : 'bg-smoke justify-start'">
            <span class="size-4 rounded-pill bg-canvas shadow-subtle" />
          </span>
        </button>
      </div>

      <!-- Memory, Timeout & Automatic Nurture -->
      <div class="grid gap-4 border-t border-ash pt-4 md:grid-cols-3">
        <div class="flex flex-col gap-2">
          <span class="text-micro font-semibold text-steel">Bộ nhớ hội thoại mỗi khách</span>
          <div class="flex flex-wrap gap-1.5">
            <button v-for="n in [0, 4, 8, 12]" :key="n" type="button" :disabled="!cfgData?.coQuyenCauHinh"
              class="cursor-pointer rounded-pill border px-3 py-1 text-micro font-semibold transition disabled:opacity-50"
              :class="soTinNho === n ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
              @click="soTinNho = n">
              {{ n === 0 ? 'Tắt' : `${n} lượt` }}
            </button>
          </div>
        </div>

        <label class="flex flex-col gap-1.5">
          <span class="text-micro font-semibold text-steel">Tự trả về trả lời tự động sau (phút im lặng)</span>
          <input id="tt-phut-tu-tra-ve" v-model.number="phutTuTraVe" type="number" min="5" max="720" :class="input"
            :disabled="!cfgData?.coQuyenCauHinh" />
        </label>

        <button type="button" role="switch" :aria-checked="batChamSoc" :disabled="!cfgData?.coQuyenCauHinh"
          class="flex cursor-pointer items-center justify-between gap-3 self-end rounded-card border p-3 text-left transition disabled:cursor-default disabled:opacity-60"
          :class="batChamSoc ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft hover:bg-canvas'"
          @click="batChamSoc = !batChamSoc">
          <span class="min-w-0">
            <span class="block truncate text-small font-semibold text-charcoal">Chăm sóc tự động</span>
            <span class="block truncate text-micro text-fog">Nhắc khách chưa chốt theo lịch</span>
          </span>
          <span class="flex h-5 w-9 shrink-0 items-center rounded-pill p-0.5 transition"
            :class="batChamSoc ? 'bg-blue justify-end' : 'bg-smoke justify-start'">
            <span class="size-4 rounded-pill bg-canvas shadow-subtle" />
          </span>
        </button>
      </div>

      <!-- Quiet routing note pointing to Canvas DMN rule table -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-ash pt-4">
        <p class="text-small text-fog">
          Chia khách theo bảng luật trên khung vẽ.
        </p>
        <UiButton v-if="canOpenCanvas" id="tt-open-canvas" size="sm" variant="secondary" @click="openRoutingCanvas">
          Mở khung vẽ {{ t('quyTrinh') }} nhận khách
        </UiButton>
      </div>
    </section>

    <!-- Section 2: Facebook Skill Library -->
    <section class="flex flex-col gap-3.5 p-5" :class="card">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <span class="flex size-9 items-center justify-center rounded-button bg-blue-tint text-blue">
            <TruyenThongIcon name="layers" size="sm" />
          </span>
          <div>
            <h3 class="text-title font-semibold text-charcoal">Skill Facebook</h3>
            <p class="text-micro text-fog">Phong cách, cấu trúc và giới hạn độ dài khi soạn bài trên Facebook</p>
          </div>
        </div>
        <UiButton v-if="cfgData?.coQuyenCauHinh" id="tt-add-skill" size="sm" variant="primary" @click="openCreateSkill">
          + Thêm Skill
        </UiButton>
      </div>

      <div v-if="facebookSkills.length" class="grid gap-3" :class="compact ? 'sm:grid-cols-2' : 'md:grid-cols-3'">
        <article v-for="sk in facebookSkills" :key="sk.ma"
          class="flex flex-col justify-between gap-3 rounded-card border border-ash bg-paper-soft p-4 transition hover:border-blue">
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-2">
              <UiBadge :tone="sk.mac_dinh ? 'good' : 'current'">Facebook</UiBadge>
              <span class="text-micro tabular-nums text-fog">≤ {{ sk.do_dai_toi_da }} ký tự</span>
            </div>
            <h4 class="text-body font-semibold text-charcoal">{{ shortSkillTitle(sk) }}</h4>
            <p class="line-clamp-2 text-small text-steel">{{ sk.mo_ta || sk.huong_dan_ai }}</p>
          </div>

          <div class="flex items-center justify-between gap-2 border-t border-ash pt-2.5">
            <span class="text-micro text-fog">{{ sk.mac_dinh ? 'Mặc định' : sk.ma }}</span>
            <div v-if="cfgData?.coQuyenCauHinh" class="flex items-center gap-1.5">
              <UiButton size="sm" @click="openEditSkill(sk)">Chỉnh sửa</UiButton>
              <UiButton v-if="!sk.mac_dinh" size="sm" variant="link" @click="removeSkill(sk.ma)">Gỡ</UiButton>
            </div>
          </div>
        </article>
      </div>
      <p v-else class="text-small text-fog">Chưa có Skill Facebook nào.</p>
    </section>

    <!-- Clean Modal Dialog for Creating / Editing a Facebook Skill -->
    <UiDialog :open="skillDialogOpen" wide :title="editingMa ? `Chỉnh sửa Skill: ${editingMa}` : 'Thêm Skill Facebook'"
      description="Thiết lập phong cách, cấu trúc và giới hạn độ dài khi soạn bài trên Facebook."
      confirm-label="Lưu Skill" :busy="savingSkill"
      :confirm-disabled="!skillMa.trim() || !skillTen.trim() || !skillHuongDan.trim()"
      @close="skillDialogOpen = false" @confirm="saveSkill">
      <div class="flex flex-col gap-3">
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="flex flex-col gap-1">
            <span class="text-micro font-medium text-steel">Mã Skill</span>
            <input v-model="skillMa" :class="input" :disabled="Boolean(editingMa)" placeholder="vd: facebook-tuyen-sinh" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-micro font-medium text-steel">Tên hiển thị</span>
            <input v-model="skillTen" :class="input" placeholder="vd: Facebook · Tuyển sinh" />
          </label>
        </div>

        <label class="flex flex-col gap-1">
          <span class="text-micro font-medium text-steel">Mô tả ngắn (hiển thị trên thẻ)</span>
          <input v-model="skillMoTa" :class="input" placeholder="1 câu ngắn tóm tắt mục đích của Skill này" />
        </label>

        <label class="flex flex-col gap-1">
          <span class="text-micro font-medium text-steel">Hướng dẫn viết bài</span>
          <textarea v-model="skillHuongDan" rows="4" :class="textarea"
            placeholder="Giọng văn, cách mở đầu, nhịp câu, quy tắc bám số liệu EKG…" />
        </label>

        <div class="grid gap-3 sm:grid-cols-2">
          <label class="flex flex-col gap-1">
            <span class="text-micro font-medium text-steel">Cấu trúc bài viết</span>
            <input v-model="skillCauTruc" :class="input" placeholder="Hook → 3 lợi ích → CTA" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-micro font-medium text-steel">CTA mặc định cuối bài</span>
            <input v-model="skillCta" :class="input" placeholder="Lời kêu gọi nhắn tin / đăng ký" />
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label class="inline-flex items-center gap-2 text-small text-steel">
            <span>Độ dài tối đa (ký tự):</span>
            <input v-model.number="skillDoDai" type="number" min="150" max="4000" :class="input" class="w-28" />
          </label>
          <label class="inline-flex cursor-pointer items-center gap-2 text-small text-charcoal">
            <input v-model="skillMacDinh" type="checkbox" />
            <span>Đặt làm Skill mặc định</span>
          </label>
        </div>
      </div>
    </UiDialog>
  </div>
</template>

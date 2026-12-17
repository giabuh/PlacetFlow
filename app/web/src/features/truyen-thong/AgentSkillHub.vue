<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Centralized AI Agent, Messenger Bot Controls, Consultant Routing & Platform Skill Library -->
<script setup lang="ts">
import { ref, watch, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { toast } from '../../ui/toast.ts'
import { card, input, textarea } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import {
  nenTangLabel,
  type CauHinhResponse,
  type CheDoChiaLead,
  type NenTangSkill,
  type NhanVienTuVanCfg,
  type TruyenThongSkillRow,
} from './truyen-thong.ts'

const props = defineProps({
  cfgData: { type: Object as PropType<CauHinhResponse | null>, default: null },
  busy: String,
})
const emit = defineEmits<{ refresh: [] }>()

const savingCfg = ref(false)
const savingSkill = ref(false)
const hubError = ref('')

// Bot & Lead Routing form state
const batTyping = ref(true)
const batGuiAnh = ref(true)
const batQuickReplies = ref(true)
const soTinNho = ref(8)
const cheDoChiaLead = ref<CheDoChiaLead>('can-bang')
const consultantsText = ref('')

// Skill Editor state
const editingMa = ref('')
const skillMa = ref('')
const skillTen = ref('')
const skillNenTang = ref<NenTangSkill>('facebook')
const skillMoTa = ref('')
const skillHuongDan = ref('')
const skillCauTruc = ref('')
const skillCta = ref('')
const skillDoDai = ref(1200)
const skillMacDinh = ref(false)

function syncFromConfig(cfg: CauHinhResponse | null) {
  if (!cfg) return
  const c = cfg.cauHinh
  batTyping.value = c.bat_typing !== false
  batGuiAnh.value = c.bat_gui_anh_bot !== false
  batQuickReplies.value = c.bat_quick_replies !== false
  soTinNho.value = c.so_tin_nho ?? 8
  cheDoChiaLead.value = c.che_do_chia_lead ?? 'can-bang'
  consultantsText.value = (c.danh_sach_tu_van ?? [])
    .map((x) => (x.chiNhanh ? `${x.username} | ${x.chiNhanh}` : x.username))
    .join('\n')
}
watch(() => props.cfgData, syncFromConfig, { immediate: true })

function parseConsultantsText(): NhanVienTuVanCfg[] {
  return consultantsText.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [u, branch] = line.split('|').map((s) => s.trim())
      return { username: u, ...(branch ? { chiNhanh: branch } : {}) }
    })
    .filter((x) => x.username)
}

async function saveBotControls() {
  if (savingCfg.value) return
  savingCfg.value = true
  hubError.value = ''
  try {
    await api('/truyen-thong/cau-hinh', {
      method: 'PUT',
      body: {
        bat_typing: batTyping.value,
        bat_gui_anh_bot: batGuiAnh.value,
        bat_quick_replies: batQuickReplies.value,
        so_tin_nho: Number(soTinNho.value) || 8,
        che_do_chia_lead: cheDoChiaLead.value,
        danh_sach_tu_van: parseConsultantsText(),
      },
    })
    toast({ title: 'Đã lưu cấu hình Agent, Bot & phân phối tư vấn viên' })
    emit('refresh')
  } catch (e) {
    hubError.value = (e as Error)?.message || 'Không lưu được cấu hình điều khiển Bot.'
  } finally {
    savingCfg.value = false
  }
}

function editSkill(sk: TruyenThongSkillRow) {
  editingMa.value = sk.ma
  skillMa.value = sk.ma
  skillTen.value = sk.ten
  skillNenTang.value = sk.nen_tang
  skillMoTa.value = sk.mo_ta
  skillHuongDan.value = sk.huong_dan_ai
  skillCauTruc.value = sk.cau_truc
  skillCta.value = sk.cta_mac_dinh
  skillDoDai.value = sk.do_dai_toi_da
  skillMacDinh.value = sk.mac_dinh
}

function resetSkillForm() {
  editingMa.value = ''
  skillMa.value = ''
  skillTen.value = ''
  skillNenTang.value = 'facebook'
  skillMoTa.value = ''
  skillHuongDan.value = ''
  skillCauTruc.value = ''
  skillCta.value = ''
  skillDoDai.value = 1200
  skillMacDinh.value = false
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
        nen_tang: skillNenTang.value,
        mo_ta: skillMoTa.value.trim(),
        huong_dan_ai: skillHuongDan.value.trim(),
        cau_truc: skillCauTruc.value.trim(),
        cta_mac_dinh: skillCta.value.trim(),
        do_dai_toi_da: Number(skillDoDai.value) || 1200,
        mac_dinh: skillMacDinh.value,
      },
    })
    toast({ title: `Đã lưu Skill "${skillTen.value.trim()}"` })
    resetSkillForm()
    emit('refresh')
  } catch (e) {
    hubError.value = (e as Error)?.message || 'Không lưu được Skill AI.'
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
    toast({ title: 'Đã gỡ Skill khỏi danh sách hoạt động' })
    if (editingMa.value === ma) resetSkillForm()
    emit('refresh')
  } catch (e) {
    hubError.value = (e as Error)?.message || 'Không gỡ được Skill.'
  } finally {
    savingSkill.value = false
  }
}
</script>

<template>
  <div id="tt-agent-hub" class="grid items-start gap-4 lg:grid-cols-12">
    <div v-if="hubError" class="lg:col-span-12">
      <UiAlert tone="error">{{ hubError }}</UiAlert>
    </div>

    <!-- Left: Messenger Bot & Smart Lead Routing Controls -->
    <section class="flex flex-col gap-3.5 p-4 lg:col-span-5" :class="card">
      <div class="flex items-center gap-2">
        <span class="flex size-8 items-center justify-center rounded-button bg-blue-tint text-blue">
          <TruyenThongIcon name="bot" size="sm" />
        </span>
        <div>
          <h2 class="text-title font-semibold text-charcoal">Điều khiển Bot &amp; Chia khách thông minh</h2>
          <p class="text-micro text-fog">Kiểm soát trải nghiệm Messenger, bộ nhớ hội thoại và cách phân bổ tư vấn</p>
        </div>
      </div>

      <div class="flex flex-col gap-2 rounded-button border border-ash bg-paper-soft p-3 text-small">
        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span>Hiện hiệu ứng đang gõ (typing_on) ngay khi nhận tin</span>
          <input v-model="batTyping" type="checkbox" :disabled="!cfgData?.coQuyenCauHinh" />
        </label>
        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span>Gửi kèm ảnh poster khi Bot tư vấn qua Messenger</span>
          <input v-model="batGuiAnh" type="checkbox" :disabled="!cfgData?.coQuyenCauHinh" />
        </label>
        <label class="flex cursor-pointer items-center justify-between gap-2">
          <span>Gửi bong bóng chọn nhanh (Quick Replies)</span>
          <input v-model="batQuickReplies" type="checkbox" :disabled="!cfgData?.coQuyenCauHinh" />
        </label>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="flex flex-col gap-1 text-small">
          <span class="text-micro font-medium text-fog">Số lượt tin ghi nhớ / khách</span>
          <input v-model.number="soTinNho" type="number" min="0" max="20" :class="input" :disabled="!cfgData?.coQuyenCauHinh" />
        </label>
        <label class="flex flex-col gap-1 text-small">
          <span class="text-micro font-medium text-fog">Chiến lược chia khách hàng</span>
          <select v-model="cheDoChiaLead" :class="input" :disabled="!cfgData?.coQuyenCauHinh">
            <option value="can-bang">Cân bằng tải + khớp chi nhánh</option>
            <option value="xoay-vong">Xoay vòng đều (Round-robin)</option>
            <option value="mac-dinh">Giao về tài khoản mặc định</option>
          </select>
        </label>
      </div>

      <label class="flex flex-col gap-1 text-small">
        <span class="text-micro font-medium text-fog">Danh sách tư vấn viên &amp; chi nhánh (mỗi dòng: username | Chi nhánh)</span>
        <textarea v-model="consultantsText" rows="4" :class="textarea" :disabled="!cfgData?.coQuyenCauHinh"
          placeholder="nv.tuvansinh | Quận 1&#10;nv.tuyensinh2 | Bình Thạnh" />
      </label>

      <div class="flex items-center justify-between gap-2 pt-1">
        <span class="text-micro text-fog">Mặc định hiện tại: {{ cfgData?.cauHinh.nguoi_nhan_mac_dinh || '—' }}</span>
        <UiButton v-if="cfgData?.coQuyenCauHinh" id="tt-save-bot-controls" variant="primary" size="sm"
          :disabled="savingCfg || !!busy" @click="saveBotControls">
          {{ savingCfg ? 'Đang lưu…' : 'Lưu điều khiển Bot' }}
        </UiButton>
      </div>
    </section>

    <!-- Right: Platform AI Skill Library -->
    <section class="flex flex-col gap-3.5 p-4 lg:col-span-7" :class="card">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="flex size-8 items-center justify-center rounded-button bg-blue-tint text-blue">
            <TruyenThongIcon name="layers" size="sm" />
          </span>
          <div>
            <h2 class="text-title font-semibold text-charcoal">Kho Skill AI theo nền tảng</h2>
            <p class="text-micro text-fog">Mỗi nền tảng giữ riêng phong cách, cấu trúc và độ dài; chọn nhanh khi soạn bài</p>
          </div>
        </div>
        <UiButton v-if="editingMa" size="sm" @click="resetSkillForm">Tạo Skill mới</UiButton>
      </div>

      <!-- Existing Skills -->
      <div class="grid gap-2.5 sm:grid-cols-2">
        <article v-for="sk in cfgData?.skills ?? []" :key="sk.ma"
          class="flex flex-col justify-between gap-2 rounded-card border border-ash bg-paper-soft p-3">
          <div class="flex flex-col gap-1">
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <span class="text-small font-semibold text-charcoal">{{ sk.ten }}</span>
              <UiBadge :tone="sk.mac_dinh ? 'good' : 'neutral'">{{ nenTangLabel(sk.nen_tang) }}</UiBadge>
            </div>
            <p v-if="sk.mo_ta" class="text-micro text-steel">{{ sk.mo_ta }}</p>
            <p v-if="sk.cau_truc" class="text-micro text-fog">Cấu trúc: {{ sk.cau_truc }}</p>
          </div>
          <div v-if="cfgData?.coQuyenCauHinh" class="flex items-center justify-end gap-2 pt-1">
            <UiButton size="sm" @click="editSkill(sk)">Chỉnh sửa</UiButton>
            <UiButton v-if="!sk.mac_dinh" size="sm" variant="link" @click="removeSkill(sk.ma)">Gỡ</UiButton>
          </div>
        </article>
      </div>

      <!-- Skill Editor Form -->
      <div v-if="cfgData?.coQuyenCauHinh" class="flex flex-col gap-2.5 rounded-card border border-ash bg-canvas p-3.5">
        <p class="text-small font-semibold text-charcoal">
          {{ editingMa ? `Chỉnh sửa Skill: ${editingMa}` : 'Thêm Skill mới cho nền tảng' }}
        </p>
        <div class="grid gap-2.5 sm:grid-cols-3">
          <input v-model="skillMa" :class="input" :disabled="Boolean(editingMa)" placeholder="Mã (vd: facebook-tuyen-sinh)" />
          <input v-model="skillTen" :class="input" placeholder="Tên hiển thị Skill" />
          <select v-model="skillNenTang" :class="input">
            <option value="facebook">Facebook</option>
            <option value="tiktok">TikTok</option>
            <option value="zalo">Zalo OA</option>
            <option value="instagram">Instagram</option>
            <option value="linkedin">LinkedIn</option>
          </select>
        </div>
        <textarea v-model="skillHuongDan" rows="3" :class="textarea"
          placeholder="Hướng dẫn chi tiết cho AI (phong cách, cách mở đầu, đối tượng mục tiêu, quy tắc bám số liệu EKG)…" />
        <div class="grid gap-2.5 sm:grid-cols-2">
          <input v-model="skillCauTruc" :class="input" placeholder="Cấu trúc (vd: Hook → 3 lợi ích → CTA)" />
          <input v-model="skillCta" :class="input" placeholder="CTA mặc định cuối bài" />
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-3 text-micro text-steel">
            <label class="inline-flex items-center gap-1.5">
              <span>Tối đa ký tự:</span>
              <input v-model.number="skillDoDai" type="number" min="150" max="4000" :class="input" class="w-24" />
            </label>
            <label class="inline-flex cursor-pointer items-center gap-1.5">
              <input v-model="skillMacDinh" type="checkbox" />
              <span>Đặt làm mặc định</span>
            </label>
          </div>
          <UiButton id="tt-save-skill" size="sm" variant="primary"
            :disabled="savingSkill || !skillMa.trim() || !skillTen.trim() || !skillHuongDan.trim() || !!busy"
            @click="saveSkill">
            {{ savingSkill ? 'Đang lưu…' : 'Lưu Skill' }}
          </UiButton>
        </div>
      </div>
    </section>
  </div>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Clean AI Agent, Messenger Bot Controls, Structured Consultant Chips & 3-column Platform Skill Library with Dialog Editor -->
<script setup lang="ts">
import { ref, watch, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { toast } from '../../ui/toast.ts'
import { card, input, textarea } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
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
  compact: { type: Boolean, default: false },
})
const emit = defineEmits<{ refresh: [] }>()

const savingCfg = ref(false)
const savingSkill = ref(false)
const hubError = ref('')

// Bot & Lead Routing state
const batTyping = ref(true)
const batGuiAnh = ref(true)
const batQuickReplies = ref(true)
const soTinNho = ref(8)
const cheDoChiaLead = ref<CheDoChiaLead>('can-bang')
const gioiHanKhach = ref(5)
const phutTuTraVe = ref(30)
const batChamSoc = ref(true)
const consultants = ref<NhanVienTuVanCfg[]>([])
const newUsername = ref('')
const newBranch = ref('')

// Skill Modal Editor state
const skillDialogOpen = ref(false)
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
  gioiHanKhach.value = c.gioi_han_khach ?? 5
  phutTuTraVe.value = c.phut_tu_tra_ve ?? 30
  batChamSoc.value = c.bat_cham_soc !== false
  consultants.value = (c.danh_sach_tu_van ?? []).map((x) => ({ ...x }))
}
watch(() => props.cfgData, syncFromConfig, { immediate: true })

function shortSkillTitle(sk: TruyenThongSkillRow): string {
  const parts = sk.ten.split('·')
  return parts.length > 1 ? parts.slice(1).join('·').trim() : sk.ten
}

function addConsultant() {
  const u = newUsername.value.trim()
  if (!u) return
  const branch = newBranch.value.trim()
  const exists = consultants.value.some((c) => c.username.toLowerCase() === u.toLowerCase())
  if (exists) {
    consultants.value = consultants.value.map((c) =>
      c.username.toLowerCase() === u.toLowerCase() ? { username: u, ...(branch ? { chiNhanh: branch } : {}) } : c,
    )
  } else {
    consultants.value = [...consultants.value, { username: u, ...(branch ? { chiNhanh: branch } : {}) }]
  }
  newUsername.value = ''
  newBranch.value = ''
}

function removeConsultant(username: string) {
  consultants.value = consultants.value.filter((c) => c.username !== username)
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
        so_tin_nho: Number(soTinNho.value) || 0,
        che_do_chia_lead: cheDoChiaLead.value,
        gioi_han_khach: Number(gioiHanKhach.value) || 5,
        phut_tu_tra_ve: Number(phutTuTraVe.value) || 30,
        bat_cham_soc: batChamSoc.value,
        danh_sach_tu_van: consultants.value,
      },
    })
    toast({ title: 'Đã lưu cấu hình Bot & chia tải tư vấn' })
    emit('refresh')
  } catch (e) {
    hubError.value = (e as Error)?.message || 'Không lưu được cấu hình điều khiển Bot.'
  } finally {
    savingCfg.value = false
  }
}

function openCreateSkill() {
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
  skillDialogOpen.value = true
}

function openEditSkill(sk: TruyenThongSkillRow) {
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
    skillDialogOpen.value = false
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

    <!-- Section 1: Messenger Bot Experience & Smart Consultant Routing -->
    <section class="flex flex-col gap-4 p-5" :class="card">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <span class="flex size-9 items-center justify-center rounded-button bg-blue-tint text-blue">
            <TruyenThongIcon name="bot" size="sm" />
          </span>
          <div>
            <h2 class="text-title font-semibold text-charcoal">Hành vi Bot &amp; Phân phối khách hàng</h2>
            <p class="text-micro text-fog">Bật/tắt trải nghiệm Messenger và cách chia khách cho tư vấn viên</p>
          </div>
        </div>
        <UiButton v-if="cfgData?.coQuyenCauHinh" id="tt-save-bot-controls" variant="primary" size="sm"
          :disabled="savingCfg || !!busy" @click="saveBotControls">
          {{ savingCfg ? 'Đang lưu…' : 'Lưu cấu hình' }}
        </UiButton>
      </div>

      <!-- 3 Clean Visual Toggle Cards -->
      <div class="grid gap-3" :class="compact ? 'sm:grid-cols-2' : 'md:grid-cols-3'">
        <button type="button" role="switch" :aria-checked="batTyping" :disabled="!cfgData?.coQuyenCauHinh"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-card border p-3.5 text-left transition disabled:cursor-default disabled:opacity-60"
          :class="batTyping ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft hover:bg-canvas'"
          @click="batTyping = !batTyping">
          <div class="flex items-center gap-2.5 min-w-0">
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
          <div class="flex items-center gap-2.5 min-w-0">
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
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-button bg-canvas text-blue">
              <TruyenThongIcon name="sparkles" size="sm" />
            </span>
            <div class="min-w-0">
              <p class="truncate text-small font-semibold text-charcoal">Bong bóng gợi ý</p>
              <p class="truncate text-micro text-fog">Nút chọn nhanh 1 chạm</p>
            </div>
          </div>
          <span class="flex h-5 w-9 shrink-0 items-center rounded-pill p-0.5 transition"
            :class="batQuickReplies ? 'bg-blue justify-end' : 'bg-smoke justify-start'">
            <span class="size-4 rounded-pill bg-canvas shadow-subtle" />
          </span>
        </button>
      </div>

      <!-- Memory & Lead Distribution Row -->
      <div class="grid gap-4 border-t border-ash pt-4 md:grid-cols-2">
        <div class="flex flex-col gap-2">
          <span class="text-micro font-semibold text-steel">Bộ nhớ hội thoại mỗi khách</span>
          <div class="flex flex-wrap gap-1.5">
            <button v-for="n in [0, 4, 8, 12]" :key="n" type="button" :disabled="!cfgData?.coQuyenCauHinh"
              class="cursor-pointer rounded-pill border px-3 py-1 text-micro font-semibold transition disabled:opacity-50"
              :class="soTinNho === n ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
              @click="soTinNho = n">
              {{ n === 0 ? 'Tắt' : `${n} lượt gần nhất` }}
            </button>
          </div>
        </div>

        <label class="flex flex-col gap-1.5">
          <span class="text-micro font-semibold text-steel">Cách chia khách cho tư vấn viên</span>
          <select v-model="cheDoChiaLead" :class="input" class="w-full" :disabled="!cfgData?.coQuyenCauHinh">
            <option value="can-bang">Cân bằng tải &amp; ưu tiên đúng chi nhánh</option>
            <option value="xoay-vong">Xoay vòng đều giữa các tư vấn viên</option>
            <option value="mac-dinh">Giao về tài khoản mặc định ({{ cfgData?.cauHinh.nguoi_nhan_mac_dinh || '—' }})</option>
          </select>
        </label>
      </div>

      <!-- Visual Consultant Roster Chips -->
      <div class="grid gap-4 border-t border-ash pt-4 md:grid-cols-3">
        <label class="flex flex-col gap-1.5">
          <span class="text-micro font-semibold text-steel">Số khách tối đa mỗi người giữ cùng lúc</span>
          <input id="tt-gioi-han-khach" v-model.number="gioiHanKhach" type="number" min="1" max="50" :class="input" :disabled="!cfgData?.coQuyenCauHinh" />
        </label>
        <label class="flex flex-col gap-1.5">
          <span class="text-micro font-semibold text-steel">Tự trả về trả lời tự động sau (phút im lặng)</span>
          <input id="tt-phut-tu-tra-ve" v-model.number="phutTuTraVe" type="number" min="5" max="720" :class="input" :disabled="!cfgData?.coQuyenCauHinh" />
        </label>
        <button type="button" role="switch" :aria-checked="batChamSoc" :disabled="!cfgData?.coQuyenCauHinh"
          class="flex cursor-pointer items-center justify-between gap-3 self-end rounded-card border p-3 text-left transition disabled:cursor-default disabled:opacity-60"
          :class="batChamSoc ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft hover:bg-canvas'"
          @click="batChamSoc = !batChamSoc">
          <span class="min-w-0">
            <span class="block truncate text-small font-semibold text-charcoal">Lịch chăm sóc khách</span>
            <span class="block truncate text-micro text-fog">Tự theo đuổi khách chưa chốt</span>
          </span>
          <span class="flex h-5 w-9 shrink-0 items-center rounded-pill p-0.5 transition"
            :class="batChamSoc ? 'bg-blue justify-end' : 'bg-smoke justify-start'">
            <span class="size-4 rounded-pill bg-canvas shadow-subtle" />
          </span>
        </button>
      </div>

      <!-- Visual Consultant Roster Chips -->
      <div class="flex flex-col gap-2 border-t border-ash pt-4">
        <div class="flex items-center justify-between gap-2">
          <span class="text-micro font-semibold text-steel">Đội ngũ tư vấn nhận khách ({{ consultants.length }})</span>
          <span class="text-micro text-fog">Mặc định: {{ cfgData?.cauHinh.nguoi_nhan_mac_dinh || '—' }}</span>
        </div>

        <div v-if="consultants.length" class="flex flex-wrap gap-2">
          <span v-for="c in consultants" :key="c.username"
            class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-paper-soft px-3 py-1 text-small text-charcoal">
            <strong class="font-semibold">{{ c.username }}</strong>
            <span v-if="c.chiNhanh" class="text-micro text-fog">· {{ c.chiNhanh }}</span>
            <button v-if="cfgData?.coQuyenCauHinh" type="button" class="ml-1 cursor-pointer text-fog hover:text-red"
              :aria-label="`Gỡ ${c.username}`" @click="removeConsultant(c.username)">
              ×
            </button>
          </span>
        </div>
        <p v-else class="text-micro text-fog">Chưa thêm danh sách riêng — hệ thống đang giao về tài khoản mặc định.</p>

        <div v-if="cfgData?.coQuyenCauHinh" class="flex flex-wrap items-center gap-2 pt-1">
          <input v-model="newUsername" :class="input" class="min-w-0 flex-1" placeholder="Tài khoản (vd: nv.tuvansinh)"
            @keyup.enter="addConsultant" />
          <input v-model="newBranch" :class="input" class="min-w-0 flex-1" placeholder="Chi nhánh phụ trách (tùy chọn)"
            @keyup.enter="addConsultant" />
          <UiButton size="sm" :disabled="!newUsername.trim()" @click="addConsultant">+ Thêm</UiButton>
        </div>
      </div>
    </section>

    <!-- Section 2: Balanced 3-column Platform AI Skill Library -->
    <section class="flex flex-col gap-3.5 p-5" :class="card">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <span class="flex size-9 items-center justify-center rounded-button bg-blue-tint text-blue">
            <TruyenThongIcon name="layers" size="sm" />
          </span>
          <div>
            <h2 class="text-title font-semibold text-charcoal">Kho Skill AI theo nền tảng</h2>
            <p class="text-micro text-fog">Chọn nhanh ở màn Soạn bài để AI viết đúng phong cách từng kênh</p>
          </div>
        </div>
        <UiButton v-if="cfgData?.coQuyenCauHinh" id="tt-add-skill" size="sm" variant="primary" @click="openCreateSkill">
          + Thêm Skill
        </UiButton>
      </div>

      <div class="grid gap-3" :class="compact ? 'sm:grid-cols-2' : 'md:grid-cols-3'">
        <article v-for="sk in cfgData?.skills ?? []" :key="sk.ma"
          class="flex flex-col justify-between gap-3 rounded-card border border-ash bg-paper-soft p-4 transition hover:border-blue">
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-2">
              <UiBadge :tone="sk.mac_dinh ? 'good' : 'current'">{{ nenTangLabel(sk.nen_tang) }}</UiBadge>
              <span class="text-micro tabular-nums text-fog">≤ {{ sk.do_dai_toi_da }} ký tự</span>
            </div>
            <h3 class="text-body font-semibold text-charcoal">{{ shortSkillTitle(sk) }}</h3>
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
    </section>

    <!-- Clean Modal Dialog for Creating / Editing a Platform Skill -->
    <UiDialog :open="skillDialogOpen" wide :title="editingMa ? `Chỉnh sửa Skill: ${editingMa}` : 'Thêm Skill nền tảng mới'"
      description="Thiết lập phong cách, cấu trúc và giới hạn độ dài cho AI khi viết bài trên nền tảng này."
      confirm-label="Lưu Skill" :busy="savingSkill"
      :confirm-disabled="!skillMa.trim() || !skillTen.trim() || !skillHuongDan.trim()"
      @close="skillDialogOpen = false" @confirm="saveSkill">
      <div class="flex flex-col gap-3">
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="flex flex-col gap-1">
            <span class="text-micro font-medium text-steel">Mã Skill</span>
            <input v-model="skillMa" :class="input" :disabled="Boolean(editingMa)" placeholder="vd: facebook-tuyen-sinh" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-micro font-medium text-steel">Tên hiển thị</span>
            <input v-model="skillTen" :class="input" placeholder="vd: Facebook · Tuyển sinh" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-micro font-medium text-steel">Nền tảng</span>
            <select v-model="skillNenTang" :class="input">
              <option value="facebook">Facebook</option>
              <option value="tiktok">TikTok</option>
              <option value="zalo">Zalo OA</option>
              <option value="instagram">Instagram</option>
              <option value="linkedin">LinkedIn</option>
            </select>
          </label>
        </div>

        <label class="flex flex-col gap-1">
          <span class="text-micro font-medium text-steel">Mô tả ngắn (hiển thị trên thẻ)</span>
          <input v-model="skillMoTa" :class="input" placeholder="1 câu ngắn tóm tắt mục đích của Skill này" />
        </label>

        <label class="flex flex-col gap-1">
          <span class="text-micro font-medium text-steel">Hướng dẫn viết bài cho AI</span>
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

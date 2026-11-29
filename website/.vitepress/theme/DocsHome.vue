<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, computed } from 'vue'
import { withBase } from 'vitepress'

const activeCmd = ref('demo')
const copied = ref(false)
let copyTimer = null

const CMDS = {
  demo: {
    label: 'Bản Demo Doanh nghiệp (OLP)',
    raw: [
      'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow',
      './scripts/init-env.sh --doanh-nghiep',
      './scripts/up.sh',
    ].join('\n'),
    lines: [
      { kind: 'comment', text: '# 1. Tải mã nguồn (Apache-2.0)' },
      { kind: 'cmd', text: 'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow' },
      { kind: 'blank', text: '' },
      { kind: 'comment', text: '# 2. Khởi tạo cấu hình & bộ mẫu doanh nghiệp 4 phòng ban' },
      { kind: 'cmd', text: './scripts/init-env.sh --doanh-nghiep' },
      { kind: 'blank', text: '' },
      { kind: 'comment', text: '# 3. Dựng toàn bộ nền tảng trên 1 cổng duy nhất :9080' },
      { kind: 'cmd', text: './scripts/up.sh' },
      { kind: 'ok', text: '✓ Sẵn sàng tại http://localhost:9080 (Keycloak · APISIX · Flowable · Postgres · Ollama)' },
    ],
  },
  clean: {
    label: 'Bản Sạch triển khai tổ chức (--sach)',
    raw: [
      'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow',
      './scripts/init-env.sh --sach "Công ty Cổ phần Minh Khang"',
      './scripts/up.sh',
    ].join('\n'),
    lines: [
      { kind: 'comment', text: '# 1. Tải mã nguồn PlacetFlow' },
      { kind: 'cmd', text: 'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow' },
      { kind: 'blank', text: '' },
      { kind: 'comment', text: '# 2. Khởi tạo bản sạch không dữ liệu mẫu cho tổ chức mới' },
      { kind: 'cmd', text: './scripts/init-env.sh --sach "Công ty Cổ phần Minh Khang"' },
      { kind: 'blank', text: '' },
      { kind: 'comment', text: '# 3. Dựng hệ thống sản xuất và nạp Gói ngành bằng tệp CSV / ZIP' },
      { kind: 'cmd', text: './scripts/up.sh' },
      { kind: 'ok', text: '✓ Sẵn sàng với tài khoản quan.tri và giao diện nhập Gói ngành' },
    ],
  },
}

const currentCmd = computed(() => CMDS[activeCmd.value])

async function copyCommand() {
  const text = currentCmd.value.raw
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
  }
  copied.value = true
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => { copied.value = false }, 1800)
}

const activeShot = ref(0)
const shotTabsRef = ref([])

const SHOTS = [
  {
    tab: '1. Duyệt hồ sơ & Tác động',
    img: '/shots/duyet-ho-so.png',
    alt: 'Màn hình Trưởng phòng duyệt Đề nghị mua sắm kèm bảng Tác động nếu duyệt trên PlacetFlow',
    lead: 'Tác động nếu duyệt:',
    caption: 'Ngân sách Marketing nhảy 96%, Kho vận giữ bản quyền sắp hết hạn và cảnh báo trùng đuôi SĐT …456 hiện sẵn trong 1 giây.',
    link: '/DEMO_SCRIPT',
    linkText: 'Xem kịch bản demo',
  },
  {
    tab: '2. Đồ thị EKG & Liên thông',
    img: '/shots/ekg-do-thi.png',
    alt: 'Màn hình Đồ thị tổ chức EKG lọc theo quyền RLS và xuất chuẩn W3C JSON-LD 1.1 / ETSI NGSI-LD',
    lead: 'Đồ thị tổ chức (EKG):',
    caption: 'Lưu trên 2 bảng node/edge trong PostgreSQL, có lọc quyền tận dòng RLS, Xem tại ngày và xuất chuẩn W3C JSON-LD 1.1 / ETSI NGSI-LD.',
    link: '/adr/0010-ban-sao-so',
    linkText: 'Đọc ADR 0010',
  },
  {
    tab: '3. Khung vẽ BPMN / DMN',
    img: '/shots/khung-ve.png',
    alt: 'Khung vẽ quy trình BPMN 2.0 và DMN 1.3 bằng tiếng Việt có nút Chạy thử và kho khối Plugin',
    lead: 'Khung vẽ BPMN 2.0 / DMN 1.3:',
    caption: 'Kéo thả tiếng Việt hoặc nhờ AI vẽ nháp, có nhánh Hết giờ an toàn, bấm Chạy thử tại chỗ và cắm khối Plugin ngoài lõi.',
    link: '/adr/0011-khung-ve-tap-con-bpmn',
    linkText: 'Đọc ADR 0011',
  },
  {
    tab: '4. Hộp đen SHA-256',
    img: '/shots/hop-den-sha256.png',
    alt: 'Màn hình Hộp đen quyết định niêm phong nguyên văn Điều quy chế và kiểm tra 3 dấu tích xanh SHA-256',
    lead: 'Hộp đen quyết định:',
    caption: 'Đóng băng nguyên văn Điều quy chế và ảnh chụp số liệu lúc ký với 3 dấu tích xanh SHA-256 kèm mã QR kiểm chứng công khai.',
    link: '/adr/0009-hop-den-quyet-dinh',
    linkText: 'Đọc ADR 0009',
  },
]

const currentShot = computed(() => SHOTS[activeShot.value])

function onShotKeydown(e) {
  const n = SHOTS.length
  const next = {
    ArrowRight: (activeShot.value + 1) % n,
    ArrowLeft: (activeShot.value - 1 + n) % n,
    Home: 0,
    End: n - 1,
  }[e.key]
  if (next === undefined) return
  e.preventDefault()
  activeShot.value = next
  shotTabsRef.value[next]?.focus()
}
</script>

<template>
  <div class="pf-home">
    <!-- KHỐI 1: HERO -->
    <section class="pf-hero pf-bg-ledger">
      <div class="pf-wrap">
        <div class="pf-eyebrow">
          <span class="pf-eyebrow-dot" aria-hidden="true"></span>
          <span>OLP 2026 · DX-OS OPEN-CORE · 100% APACHE-2.0</span>
        </div>

        <h1 class="pf-hero-title">
          MỖI CHỮ KÝ<br />
          <span class="pf-hero-hl">ĐỀU CÓ CĂN CỨ</span>
        </h1>

        <p class="pf-hero-sub">
          Hệ điều hành duyệt chi &amp; quy trình số nguồn mở đặt lên trên phần mềm doanh nghiệp đang dùng —
          <strong>AI chuẩn bị, người quyết định, hộp đen SHA-256 ghi lại</strong>.
        </p>

        <div class="pf-ctas">
          <a :href="withBase('/guides/JUDGING_GUIDE')" class="pf-btn pf-btn-primary">
            Đọc tài liệu &amp; Chấm OLP
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7" /></svg>
          </a>
          <a href="https://placetflow.hutech.online:8443" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn-secondary">
            Dùng thử trực tuyến
          </a>
          <a href="https://placetflow-hub.baoluu674.workers.dev/" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn-secondary">
            Mở PlacetFlow Hub
          </a>
        </div>

        <div class="pf-proof-strip" aria-label="Số liệu kiểm chứng chính">
          <span class="pf-proof-item"><strong>4.535</strong> bài test tự động pass</span>
          <span class="pf-proof-item"><strong>15</strong> tài liệu ADR mở</span>
          <span class="pf-proof-item"><strong>20</strong> plugin ký số Ed25519</span>
          <span class="pf-proof-item"><strong>100%</strong> REUSE 3.3 · OSI</span>
        </div>
      </div>
    </section>

    <!-- KHỐI 2: DẢI CÔNG NGHỆ LÕI -->
    <section class="pf-tech-band" aria-label="Thành phần mã nguồn mở chuẩn OSI">
      <div class="pf-wrap">
        <p class="pf-band-kicker">Xây dựng trên 100% thành phần mã nguồn mở chuẩn OSI (không AGPL, không khóa hãng)</p>
        <div class="pf-tech-pills">
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /></svg>
            Keycloak 26 + Passkey
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            Apache APISIX Zero-Trust
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" /></svg>
            PostgreSQL + RLS
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2" /><path d="M7 11v4a2 2 0 0 0 2 2h4" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>
            Flowable BPMN 2.0 / DMN
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /></svg>
            SeaweedFS S3
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2" /><rect x="9" y="9" width="6" height="6" /></svg>
            Ollama Qwen3-4B
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" /></svg>
            W3C JSON-LD 1.1 &amp; NGSI-LD
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22v-5M9 8V2m6 6V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" /></svg>
            MCP OAuth 2.1 (39 tools)
          </span>
        </div>
      </div>
    </section>

    <!-- KHỐI 3: 6 NĂNG LỰC CỐT LÕI -->
    <section class="pf-sec">
      <div class="pf-wrap">
        <div class="pf-sec-head">
          <span class="pf-sec-kicker">Năng lực cốt lõi</span>
          <h2 class="pf-sec-title">Đủ 4 không gian <span class="pf-nowrap">H · P · D · I</span> trên cùng lõi mở</h2>
          <p class="pf-sec-desc">
            Mỗi tính năng đều có kiểm chứng định lượng, giữ quyền quyết định ở con người và không bắt doanh nghiệp bỏ phần mềm cũ.
          </p>
        </div>

        <div class="pf-feat-grid">
          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-blue">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /><path d="m9 12 2 2 4-4" /></svg>
              </div>
              <span class="pf-feat-chip">SQL + RLS + AI</span>
            </div>
            <h3>Tác động nếu duyệt</h3>
            <p>Tính ngân sách còn lại, tài sản Kho đang giữ, tiền lệ trả về và trùng SĐT liên phòng trong 1 giây — AI chỉ diễn đạt lại và bị máy chủ kiểm chéo từng số.</p>
            <a :href="withBase('/PROBLEM')" class="pf-feat-link">Xem bài toán &amp; điểm mới →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-green">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zm4 4h3v3h-3z" /></svg>
              </div>
              <span class="pf-feat-chip">SHA-256 · QR</span>
            </div>
            <h3>Hộp đen quyết định &amp; QR</h3>
            <p>Đóng băng ảnh chụp số liệu &amp; nguyên văn Điều quy chế lúc ký vào chuỗi băm SHA-256 kèm mốc đầu sổ QR — kéo PDF vào bắt sửa lén dù chỉ 1 byte.</p>
            <a :href="withBase('/adr/0009-hop-den-quyet-dinh')" class="pf-feat-link">Xem ADR 0009 →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-violet">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="4.5" r="2.5" /><circle cx="4.5" cy="12" r="2.5" /><circle cx="19.5" cy="12" r="2.5" /><circle cx="12" cy="19.5" r="2.5" /><path d="m10.2 6.3-3.9 3.9M7 12h10m-3.2 5.7 3.9-3.9" /></svg>
              </div>
              <span class="pf-feat-chip">JSON-LD 1.1 · NGSI-LD</span>
            </div>
            <h3>Đồ thị tổ chức EKG</h3>
            <p>Liên thông 3 mức (CSV · Tự đọc · Đọc/ghi không tự ghi đè), tua ngược theo ngày và xuất 24.054 N-Quads W3C JSON-LD ẩn danh HMAC-SHA256.</p>
            <a :href="withBase('/adr/0010-ban-sao-so')" class="pf-feat-link">Xem Bản sao số →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-amber">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2" /><path d="M7 11v4a2 2 0 0 0 2 2h4" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>
              </div>
              <span class="pf-feat-chip">BPMN 2.0 · DMN 1.3</span>
            </div>
            <h3>Quy chế nối luật &amp; Khung vẽ</h3>
            <p>Gắn từng Điều quy chế tiếng Việt vào dòng luật chạy thật, tự gom lỗi lặp thành Vướng mắc, kéo thả hoặc để AI vẽ nháp rồi Chạy thử ngay.</p>
            <a :href="withBase('/adr/0011-khung-ve-tap-con-bpmn')" class="pf-feat-link">Xem Khung vẽ →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-blue">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22v-5M9 8V2m6 6V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" /></svg>
              </div>
              <span class="pf-feat-chip">20 Plugin Ed25519</span>
            </div>
            <h3>PlacetFlow Hub (Tầng 3)</h3>
            <p>Kho cộng đồng chạy trực tuyến với 20 plugin ngoại tuyến ký số Ed25519 chạy tách container qua pluginBroker — lỗi không sập lõi, thu hồi tự tắt.</p>
            <a :href="withBase('/guides/VIET_PLUGIN')" class="pf-feat-link">Viết &amp; cài Plugin →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-green">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></svg>
              </div>
              <span class="pf-feat-chip">MCP 39 tools · Chat</span>
            </div>
            <h3>Cổng MCP &amp; Mattermost Bot</h3>
            <p>Nối Claude/Codex qua OAuth 2.1 + PKCE giữ đúng RLS, tự che SĐT/STK, duyệt việc nhạy cảm qua Thẻ web; kèm Bot Mattermost bản tin 7h30 &amp; outbox 8 lần.</p>
            <a :href="withBase('/adr/0015-mcp')" class="pf-feat-link">Đọc ADR 0015 (MCP) →</a>
          </article>
        </div>
      </div>
    </section>

    <!-- KHỐI 4: DỰNG HỆ THỐNG TRONG 1 PHÚT (TERMINAL) -->
    <section class="pf-term-sec">
      <div class="pf-wrap">
        <div class="pf-sec-head pf-sec-head-tight">
          <span class="pf-sec-kicker">Khởi chạy nhanh</span>
          <h2 class="pf-sec-title">Dựng trọn hệ thống chỉ bằng 1 lệnh Docker</h2>
          <p class="pf-sec-desc">Chạy đủ 6 lõi mở, dữ liệu mẫu doanh nghiệp 4 phòng ban, đồ thị EKG và Hộp đen SHA-256 trên máy cục bộ.</p>
        </div>

        <div class="pf-term-tabs" role="tablist" aria-label="Chọn kịch bản khởi chạy">
          <button
            type="button"
            role="tab"
            :aria-selected="activeCmd === 'demo'"
            class="pf-term-tab"
            :class="{ active: activeCmd === 'demo' }"
            @click="activeCmd = 'demo'"
          >
            {{ CMDS.demo.label }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="activeCmd === 'clean'"
            class="pf-term-tab"
            :class="{ active: activeCmd === 'clean' }"
            @click="activeCmd = 'clean'"
          >
            {{ CMDS.clean.label }}
          </button>
        </div>

        <div class="pf-terminal" role="tabpanel">
          <div class="pf-term-bar">
            <div class="pf-term-dots" aria-hidden="true">
              <span class="pf-dot pf-dot-r"></span>
              <span class="pf-dot pf-dot-y"></span>
              <span class="pf-dot pf-dot-g"></span>
              <span class="pf-term-title">bash · placetflow</span>
            </div>
            <button type="button" class="pf-copy-btn" @click="copyCommand">
              <span aria-live="polite">{{ copied ? 'Đã chép ✓' : 'Sao chép' }}</span>
            </button>
          </div>
          <pre class="pf-term-body"><code><template v-for="(line, i) in currentCmd.lines" :key="i"><span v-if="line.kind === 'comment'" class="pf-t-cm">{{ line.text }}</span><template v-else-if="line.kind === 'cmd'"><span class="pf-t-pr">$</span> <span class="pf-t-cmd">{{ line.text }}</span></template><span v-else-if="line.kind === 'ok'" class="pf-t-ok">{{ line.text }}</span><template v-if="i < currentCmd.lines.length - 1">{{ '\n' }}</template></template></code></pre>
        </div>

        <p class="pf-term-foot">
          Cần bộ tài khoản thử nghiệm &amp; bảng đối chiếu 100 điểm? Xem ngay
          <a :href="withBase('/guides/JUDGING_GUIDE')">Hướng dẫn chấm thi OLP 2026</a>.
        </p>
      </div>
    </section>

    <!-- KHỐI 5: ẢNH CHỤP SẢN PHẨM THẬT (4 TAB TƯƠNG TÁC) -->
    <section class="pf-sec">
      <div class="pf-wrap">
        <div class="pf-sec-head pf-sec-head-tight">
          <span class="pf-sec-kicker">Màn hình chạy thật</span>
          <h2 class="pf-sec-title">Không phải bản vẽ mockup — 100% chạy thực tế</h2>
          <p class="pf-sec-desc">Chuyển nhanh qua 4 màn hình cốt lõi được chụp trực tiếp từ bản dựng Docker của PlacetFlow.</p>
        </div>

        <div class="pf-shot-tabs" role="tablist" aria-label="Chọn màn hình sản phẩm" @keydown="onShotKeydown">
          <button
            v-for="(shot, i) in SHOTS"
            :key="shot.tab"
            :ref="(el) => (shotTabsRef[i] = el)"
            type="button"
            role="tab"
            :id="'pf-shot-tab-' + i"
            :aria-selected="activeShot === i"
            aria-controls="pf-shot-panel"
            :tabindex="activeShot === i ? 0 : -1"
            class="pf-shot-tab"
            :class="{ active: activeShot === i }"
            @click="activeShot = i"
          >
            {{ shot.tab }}
          </button>
        </div>

        <div
          id="pf-shot-panel"
          role="tabpanel"
          :aria-labelledby="'pf-shot-tab-' + activeShot"
          class="pf-shot-frame"
        >
          <img :src="withBase(currentShot.img)" :alt="currentShot.alt" />
          <div class="pf-shot-caption">
            <span><strong>{{ currentShot.lead }}</strong> {{ currentShot.caption }}</span>
            <a :href="withBase(currentShot.link)" class="pf-feat-link pf-feat-link-inline">
              {{ currentShot.linkText }} →
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- KHỐI 6: HỆ SINH THÁI TẦNG 3 -->
    <section class="pf-sec pf-sec-soft">
      <div class="pf-wrap">
        <div class="pf-sec-head pf-sec-head-mid">
          <span class="pf-sec-kicker">Kiến trúc mở rộng Tầng 3</span>
          <h2 class="pf-sec-title">Cắm – rút mở rộng mà không sửa một dòng mã lõi</h2>
          <p class="pf-sec-desc">Đáp ứng trọn vẹn tinh thần hệ điều hành nền tảng mở DX-OS Open-Core.</p>
        </div>

        <div class="pf-eco-grid">
          <a :href="withBase('/guides/DEPLOY_FOR_ORGANIZATION')" class="pf-eco-card">
            <div class="pf-feat-icon pf-ic-blue">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /></svg>
            </div>
            <h3>Gói ngành (0 dòng SQL)</h3>
            <p>Chuyển từ Doanh nghiệp sang Trường đại học chỉ bằng tệp dữ liệu chuẩn hóa.</p>
          </a>
          <a href="https://placetflow-hub.baoluu674.workers.dev/" target="_blank" rel="noopener noreferrer" class="pf-eco-card">
            <div class="pf-feat-icon pf-ic-amber">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22v-5M9 8V2m6 6V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" /></svg>
            </div>
            <h3>PlacetFlow Hub</h3>
            <p>20 plugin ngoại tuyến ký số Ed25519, kiểm tự động + duyệt tay + thu hồi từ xa.</p>
          </a>
          <a :href="withBase('/adr/0015-mcp')" class="pf-eco-card">
            <div class="pf-feat-icon pf-ic-violet">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" /></svg>
            </div>
            <h3>Cửa MCP (39 công cụ)</h3>
            <p>Kết nối Claude / ChatGPT / Codex qua OAuth 2.1 + PKCE, giữ nguyên RLS &amp; che PII.</p>
          </a>
          <a :href="withBase('/guides/CONFIGURATION')" class="pf-eco-card">
            <div class="pf-feat-icon pf-ic-green">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></svg>
            </div>
            <h3>Mattermost &amp; Webhook</h3>
            <p>Nhắc duyệt 1 chạm, Bản tin 7h30 sáng, outbox thử lại 8 lần, Webhook ký HMAC-SHA256.</p>
          </a>
        </div>
      </div>
    </section>

    <!-- KHỐI 7: ĐỘI THI + CTA NỀN NAVY + FOOTER -->
    <section class="pf-team-band">
      <div class="pf-wrap">
        <span class="pf-sec-kicker">Đơn vị thực hiện</span>
        <h2 class="pf-sec-title pf-team-title">Đội thi HUTECH-AIDT · OLP 2026</h2>
        <p class="pf-sec-desc">Khối Phần mềm Nguồn mở — Trường Đại học Công nghệ TP.HCM (HUTECH).</p>

        <div class="pf-team-cards">
          <div class="pf-team-badge">
            <div class="pf-feat-icon pf-ic-blue">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 10v6M2 10l10-5 10 5-10 5z" /><path d="M6 12v5c3 3 9 3 12 0v-5" /></svg>
            </div>
            <div>
              <strong>Đại học Công nghệ TP.HCM (HUTECH)</strong>
              <span>Đội tuyển HUTECH-AIDT · Olympic Tin học SV 2026</span>
            </div>
          </div>
          <div class="pf-team-badge">
            <div class="pf-feat-icon pf-ic-green">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /><path d="m9 12 2 2 4-4" /></svg>
            </div>
            <div>
              <strong>Giấy phép Apache-2.0 · REUSE 3.3</strong>
              <span>100% mã nguồn mở OSI · Kế thừa 4 mùa OLP (2023–2026)</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="pf-cta-band">
      <div class="pf-wrap">
        <h2>Sẵn sàng kiểm chứng <span class="pf-cta-hl">PlacetFlow</span>?</h2>
        <p>Khám phá toàn bộ 15 tài liệu ADR, bảng đối chiếu chấm thi 100 điểm, tài liệu API BFF và kho 20 plugin mã nguồn mở.</p>
        <div class="pf-ctas pf-ctas-flush">
          <a :href="withBase('/guides/JUDGING_GUIDE')" class="pf-btn pf-btn-white">Đọc tài liệu ngay →</a>
          <a href="https://github.com/giabuh/PlacetFlow" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn-ghost">
            Xem kho mã nguồn GitHub
          </a>
        </div>
      </div>
    </section>

    <footer class="pf-footer">
      <div class="pf-wrap">
        <div class="pf-footer-grid">
          <div>
            <div class="pf-footer-brand">
              <span class="pf-footer-logo">
                <img :src="withBase('/logo.svg')" alt="PlacetFlow" />
              </span>
              <span>PlacetFlow Docs</span>
            </div>
            <p class="pf-footer-about">
              Nền tảng quy trình số nguồn mở DX-OS Open-Core — AI chuẩn bị, người quyết định, hộp đen ghi lại.
            </p>
          </div>
          <div>
            <h4>Tài liệu</h4>
            <ul>
              <li><a :href="withBase('/guides/JUDGING_GUIDE')">Hướng dẫn chấm thi OLP</a></li>
              <li><a :href="withBase('/ARCHITECTURE')">Kiến trúc 3 tầng DX-OS</a></li>
              <li><a :href="withBase('/adr/0015-mcp')">Cửa MCP &amp; Plugin</a></li>
              <li><a :href="withBase('/AI_EVALUATION')">Đánh giá AI &amp; Holdout</a></li>
            </ul>
          </div>
          <div>
            <h4>Hệ sinh thái</h4>
            <ul>
              <li><a href="https://placetflow.hutech.online:8443" target="_blank" rel="noopener noreferrer">Bản dùng thử trực tuyến</a></li>
              <li><a href="https://placetflow-hub.baoluu674.workers.dev/" target="_blank" rel="noopener noreferrer">PlacetFlow Hub (20 Plugin)</a></li>
              <li><a href="https://github.com/giabuh/PlacetFlow" target="_blank" rel="noopener noreferrer">Kho mã nguồn GitHub</a></li>
              <li><a :href="withBase('/du-an/ROADMAP')">Lộ trình phát triển</a></li>
            </ul>
          </div>
          <div>
            <h4>Chuẩn mở &amp; Pháp lý</h4>
            <ul>
              <li><a href="https://github.com/giabuh/PlacetFlow/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">Giấy phép Apache-2.0</a></li>
              <li><a href="https://github.com/giabuh/PlacetFlow/blob/main/REUSE.toml" target="_blank" rel="noopener noreferrer">Tuân thủ REUSE 3.3</a></li>
              <li><a :href="withBase('/du-an/SECURITY')">Chính sách bảo mật</a></li>
              <li><a :href="withBase('/THIRD_PARTY_LICENSES')">Giấy phép bên thứ ba</a></li>
            </ul>
          </div>
        </div>
        <div class="pf-footer-bottom">
          <span>© 2026 PlacetFlow · Đội HUTECH-AIDT (Đại học Công nghệ TP.HCM)</span>
          <span>Phát hành dưới giấy phép Apache-2.0 · Đồng bộ trực tiếp từ thư mục <code>docs/</code></span>
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.pf-home {
  font-family: 'Be Vietnam Pro', ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: var(--pf-ink);
  background: var(--pf-bg);
  line-height: 1.55;
}

.pf-home a {
  text-decoration: none;
}

.pf-wrap {
  max-width: 1160px;
  margin: 0 auto;
  padding: 0 24px;
}

/* Ledger grid hero */
.pf-bg-ledger {
  background-color: var(--pf-bg);
  background-image:
    radial-gradient(880px 360px at 50% -10%, var(--pf-ledger-glow), transparent 65%),
    linear-gradient(90deg, var(--pf-ledger-line) 1px, transparent 1px),
    linear-gradient(var(--pf-ledger-line) 1px, transparent 1px);
  background-size: auto, 28px 28px, 28px 28px;
}

.pf-hero {
  padding: 68px 0 64px;
  text-align: center;
  border-bottom: 1.5px solid var(--pf-border);
}

.pf-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1.5px solid var(--pf-border);
  background: var(--pf-surface);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 700;
  color: var(--pf-brand-deep);
  box-shadow: var(--pf-card-shadow);
}

.pf-eyebrow-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--pf-green);
}

.pf-hero-title {
  margin: 26px auto 18px;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(38px, 5.8vw, 64px);
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.03em;
  color: var(--pf-ink);
  max-width: 900px;
  text-wrap: balance;
}

.pf-hero-hl {
  display: inline-block;
  margin-top: 8px;
  padding: 4px 20px 8px;
  border-radius: 12px;
  background: #2563eb;
  color: #ffffff;
  border: 1.5px solid #1e40af;
  box-shadow: 0 6px 0 0 rgba(29, 78, 216, 0.22);
}

.pf-hero-sub {
  max-width: 680px;
  margin: 0 auto 30px;
  font-size: 17px;
  color: var(--pf-slate);
  line-height: 1.6;
}

.pf-hero-sub strong {
  color: var(--pf-ink);
}

.pf-ctas {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-bottom: 34px;
}

.pf-ctas-flush {
  margin-bottom: 0;
}

.pf-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 0 22px;
  border-radius: 8px;
  border: 1.5px solid var(--pf-border);
  font-size: 14.5px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 140ms ease, box-shadow 140ms ease, background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.pf-btn:focus-visible,
.pf-feat-link:focus-visible,
.pf-term-tab:focus-visible,
.pf-copy-btn:focus-visible,
.pf-shot-tab:focus-visible,
.pf-eco-card:focus-visible {
  outline: 2px solid var(--pf-brand);
  outline-offset: 2px;
}

.pf-btn-primary {
  background: #2563eb;
  border-color: #1d4ed8;
  color: #ffffff;
  box-shadow: var(--pf-btn-shadow);
}

.pf-btn-primary:hover {
  background: #1d4ed8;
  color: #ffffff;
  transform: translateY(-2px);
}

.pf-btn-secondary {
  background: var(--pf-surface);
  color: var(--pf-ink);
  box-shadow: var(--pf-card-shadow);
}

.pf-btn-secondary:hover {
  border-color: var(--pf-brand);
  color: var(--pf-brand-deep);
  transform: translateY(-2px);
}

.pf-proof-strip {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px 24px;
  padding: 12px 22px;
  border-radius: 12px;
  border: 1.5px solid var(--pf-border);
  background: var(--pf-surface);
  box-shadow: var(--pf-card-shadow);
  font-size: 13.5px;
  color: var(--pf-slate);
}

.pf-proof-item {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-variant-numeric: tabular-nums;
}

.pf-proof-item strong {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--pf-ink);
  font-weight: 700;
}

/* Tech stack band */
.pf-tech-band {
  background: linear-gradient(135deg, #1d4ed8 0%, #1e3a8a 100%);
  color: #ffffff;
  padding: 36px 0;
  border-bottom: 1.5px solid var(--pf-border);
}

.pf-band-kicker {
  text-align: center;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  opacity: 0.92;
  margin: 0 0 18px;
}

.pf-tech-pills {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.pf-tech-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.96);
  color: #0f172a;
  border: 1.5px solid rgba(15, 23, 42, 0.14);
  font-size: 13.5px;
  font-weight: 700;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.14);
}

.pf-tech-pill svg {
  color: #2563eb;
  flex-shrink: 0;
}

/* Shared section header */
.pf-sec {
  padding: 72px 0;
  border-bottom: 1.5px solid var(--pf-border);
}

.pf-sec-soft {
  background: var(--pf-surface-soft);
}

.pf-sec-head {
  text-align: center;
  max-width: 720px;
  margin: 0 auto 44px;
}

.pf-sec-head-tight {
  margin-bottom: 26px;
}

.pf-sec-head-mid {
  margin-bottom: 34px;
}

.pf-sec-kicker {
  display: inline-block;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--pf-brand-deep);
  margin-bottom: 8px;
}

.pf-sec-title {
  margin: 0 0 10px;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(26px, 3.6vw, 38px);
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.18;
  color: var(--pf-ink);
  text-wrap: balance;
}

.pf-sec-desc {
  margin: 0;
  font-size: 15.5px;
  color: var(--pf-muted);
}

/* 6 Features */
.pf-feat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}

.pf-feat-card {
  background: var(--pf-surface);
  border: 1.5px solid var(--pf-border);
  border-radius: 12px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: var(--pf-card-shadow);
  transition: transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
}

.pf-feat-card:hover {
  transform: translateY(-3px);
  border-color: var(--pf-brand);
  box-shadow: var(--pf-card-shadow-hover);
}

.pf-feat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.pf-feat-icon {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  border: 1.5px solid var(--pf-border);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.pf-ic-blue { background: var(--pf-ic-blue-bg); color: var(--pf-ic-blue-fg); }
.pf-ic-green { background: var(--pf-ic-green-bg); color: var(--pf-ic-green-fg); }
.pf-ic-amber { background: var(--pf-ic-amber-bg); color: var(--pf-ic-amber-fg); }
.pf-ic-violet { background: var(--pf-ic-violet-bg); color: var(--pf-ic-violet-fg); }

.pf-feat-chip {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--pf-surface-soft);
  color: var(--pf-slate);
  border: 1px solid var(--pf-border);
}

.pf-feat-card h3 {
  margin: 2px 0 0;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: 17px;
  font-weight: 800;
  color: var(--pf-ink);
}

.pf-feat-card p {
  margin: 0;
  font-size: 14px;
  color: var(--pf-slate);
  line-height: 1.58;
  flex: 1;
}

.pf-feat-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  margin-top: 6px;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1.5px solid var(--pf-border);
  background: var(--pf-surface-soft);
  font-size: 13px;
  font-weight: 700;
  color: var(--pf-brand-deep);
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.pf-feat-link:hover {
  background: #2563eb;
  border-color: #1d4ed8;
  color: #ffffff;
}

.pf-feat-link-inline {
  margin-top: 0;
}

/* Quickstart Terminal */
.pf-term-sec {
  background: var(--pf-term-band);
  border-bottom: 1.5px solid var(--pf-border);
  padding: 72px 0;
}

.pf-term-tabs {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-bottom: 18px;
}

.pf-term-tab {
  min-height: 40px;
  padding: 7px 14px;
  border-radius: 8px;
  border: 1.5px solid var(--pf-border);
  background: var(--pf-surface);
  font-size: 13px;
  font-weight: 700;
  color: var(--pf-slate);
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.pf-term-tab.active {
  background: var(--pf-term-active-bg);
  border-color: var(--pf-term-active-bg);
  color: #ffffff;
}

.pf-terminal {
  max-width: 780px;
  margin: 0 auto;
  border-radius: 12px;
  border: 1.5px solid #0f172a;
  background: #0b1222;
  color: #e2e8f0;
  overflow: hidden;
  box-shadow: 0 20px 44px -16px rgba(15, 23, 42, 0.45);
}

.pf-term-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 16px;
  background: #131d33;
  border-bottom: 1px solid rgba(148, 163, 184, 0.2);
}

.pf-term-dots {
  display: flex;
  align-items: center;
  gap: 7px;
}

.pf-dot {
  width: 11px;
  height: 11px;
  border-radius: 999px;
}

.pf-dot-r { background: #ef4444; }
.pf-dot-y { background: #f59e0b; }
.pf-dot-g { background: #10b981; }

.pf-term-title {
  margin-left: 8px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  color: #94a3b8;
}

.pf-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}

.pf-copy-btn:hover {
  background: rgba(37, 99, 235, 0.42);
  border-color: #60a5fa;
}

.pf-term-body {
  margin: 0;
  padding: 22px 24px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13.5px;
  line-height: 1.75;
  overflow-x: auto;
}

.pf-t-cm { color: #94a3b8; }
.pf-t-pr { color: #38bdf8; }
.pf-t-cmd { color: #f8fafc; }
.pf-t-ok { color: #34d399; }

.pf-term-foot {
  margin: 18px 0 0;
  text-align: center;
  font-size: 13.5px;
  color: var(--pf-slate);
}

.pf-term-foot a {
  color: var(--pf-brand-deep);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Interactive Screenshot Showcase */
.pf-shot-tabs {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-bottom: 24px;
}

.pf-shot-tab {
  min-height: 42px;
  padding: 9px 16px;
  border-radius: 8px;
  border: 1.5px solid var(--pf-border);
  background: var(--pf-surface);
  font-size: 13.5px;
  font-weight: 700;
  color: var(--pf-slate);
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
}

.pf-shot-tab:hover:not(.active) {
  border-color: var(--pf-brand);
  color: var(--pf-brand-deep);
}

.pf-shot-tab.active {
  background: #2563eb;
  border-color: #1d4ed8;
  color: #ffffff;
  box-shadow: var(--pf-btn-shadow);
}

.pf-shot-frame {
  background: var(--pf-surface);
  border: 1.5px solid var(--pf-border);
  border-radius: 16px;
  padding: 14px;
  box-shadow: var(--pf-card-shadow);
}

.pf-shot-frame img {
  width: 100%;
  display: block;
  border-radius: 10px;
  border: 1px solid var(--pf-border);
}

.pf-shot-caption {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 8px 4px;
  font-size: 14px;
  color: var(--pf-slate);
}

.pf-shot-caption strong {
  color: var(--pf-ink);
}

/* Tier 3 Ecosystem */
.pf-eco-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.pf-eco-card {
  background: var(--pf-surface);
  border: 1.5px solid var(--pf-border);
  border-radius: 12px;
  padding: 22px 18px;
  text-align: center;
  box-shadow: var(--pf-card-shadow);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  transition: transform 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}

.pf-eco-card:hover {
  transform: translateY(-3px);
  border-color: var(--pf-brand);
  box-shadow: var(--pf-card-shadow-hover);
}

.pf-eco-card h3 {
  margin: 2px 0 0;
  font-size: 15.5px;
  font-weight: 800;
  color: var(--pf-ink);
}

.pf-eco-card p {
  margin: 0;
  font-size: 13px;
  color: var(--pf-muted);
}

/* Team + Final Navy CTA + 4-Col Footer */
.pf-team-band {
  background: var(--pf-surface-soft);
  border-bottom: 1.5px solid var(--pf-border);
  padding: 52px 0;
  text-align: center;
}

.pf-team-title {
  margin-bottom: 6px;
}

.pf-team-cards {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 14px;
  margin-top: 22px;
}

.pf-team-badge {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 14px 20px;
  border-radius: 12px;
  border: 1.5px solid var(--pf-border);
  background: var(--pf-surface);
  box-shadow: var(--pf-card-shadow);
  text-align: left;
}

.pf-team-badge strong {
  display: block;
  font-size: 14.5px;
  color: var(--pf-ink);
}

.pf-team-badge span {
  display: block;
  font-size: 12.5px;
  color: var(--pf-muted);
}

.pf-cta-band {
  background-color: #1d4ed8;
  background-image:
    radial-gradient(760px 280px at 50% 0%, rgba(255, 255, 255, 0.14), transparent 70%),
    linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
    linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px),
    var(--pf-cta-bg);
  background-size: auto, 28px 28px, 28px 28px, auto;
  color: #ffffff;
  padding: 68px 0;
  text-align: center;
}

.pf-cta-band h2 {
  margin: 0 0 14px;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(28px, 4vw, 40px);
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.25;
  color: #ffffff;
}

.pf-nowrap {
  white-space: nowrap;
}

.pf-cta-hl {
  display: inline-block;
  background: #ffffff;
  color: #1d4ed8;
  padding: 3px 16px 5px;
  line-height: 1.15;
  border-radius: 10px;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.18);
}

.pf-cta-band p {
  max-width: 600px;
  margin: 0 auto 28px;
  color: var(--pf-cta-sub);
  font-size: 15.5px;
}

.pf-btn-white {
  background: #ffffff;
  border-color: #ffffff;
  color: #1d4ed8;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.18);
}

.pf-btn-white:hover {
  background: #eff6ff;
  border-color: #eff6ff;
  color: #1e40af;
  transform: translateY(-2px);
}

.pf-btn-ghost {
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.45);
  color: #ffffff;
}

.pf-btn-ghost:hover {
  border-color: #ffffff;
  background: rgba(255, 255, 255, 0.18);
  color: #ffffff;
  transform: translateY(-2px);
}

.pf-footer {
  background: var(--pf-surface);
  border-top: 1.5px solid var(--pf-border);
  padding: 48px 0 28px;
}

.pf-footer-grid {
  display: grid;
  grid-template-columns: 1.5fr 1fr 1fr 1fr;
  gap: 28px;
  padding-bottom: 32px;
  border-bottom: 1px solid var(--pf-border);
}

.pf-footer-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-weight: 800;
  font-size: 16px;
  letter-spacing: -0.02em;
  color: var(--pf-ink);
  margin-bottom: 10px;
}

.pf-footer-logo {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: 1.5px solid var(--pf-border);
  background: #ffffff;
  display: grid;
  place-items: center;
  padding: 4px;
}

.pf-footer-logo img {
  width: 100%;
  height: 100%;
}

.pf-footer-about {
  margin: 0;
  font-size: 13.5px;
  color: var(--pf-muted);
  max-width: 290px;
}

.pf-footer h4 {
  margin: 0 0 12px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--pf-ink);
}

.pf-footer ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pf-footer li a {
  font-size: 13.5px;
  color: var(--pf-muted);
  transition: color 140ms ease;
}

.pf-footer li a:hover {
  color: var(--pf-brand-deep);
}

.pf-footer-bottom {
  padding-top: 20px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  color: var(--pf-muted);
}

.pf-footer-bottom code {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

@media (max-width: 980px) {
  .pf-feat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pf-eco-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pf-footer-grid { grid-template-columns: 1fr 1fr; }
}

@media (max-width: 640px) {
  .pf-hero { padding: 48px 0 44px; }
  .pf-sec, .pf-term-sec { padding: 52px 0; }
  .pf-feat-grid, .pf-eco-grid, .pf-footer-grid { grid-template-columns: 1fr; }
}

@media (prefers-reduced-motion: reduce) {
  .pf-btn,
  .pf-feat-card,
  .pf-feat-link,
  .pf-eco-card,
  .pf-shot-tab,
  .pf-term-tab,
  .pf-copy-btn {
    transition: none;
  }
  .pf-btn:hover,
  .pf-feat-card:hover,
  .pf-eco-card:hover {
    transform: none;
  }
}
</style>

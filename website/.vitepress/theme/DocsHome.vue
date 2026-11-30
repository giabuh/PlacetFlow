<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed } from 'vue'
import { withBase } from 'vitepress'

const activeCmd = ref<keyof typeof CMDS>('demo')
const copied = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null

const CMDS = {
  demo: {
    label: 'Bản Demo OLP',
    raw: [
      'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow',
      './scripts/init-env.sh --doanh-nghiep',
      './scripts/up.sh',
    ].join('\n'),
    lines: [
      { kind: 'cmd', text: 'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow' },
      { kind: 'cmd', text: './scripts/init-env.sh --doanh-nghiep' },
      { kind: 'cmd', text: './scripts/up.sh' },
      { kind: 'ok', text: '✓ Sẵn sàng tại http://localhost:9080' },
    ],
  },
  clean: {
    label: 'Bản Sạch (--sach)',
    raw: [
      'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow',
      './scripts/init-env.sh --sach "Công ty Cổ phần Minh Khang"',
      './scripts/up.sh',
    ].join('\n'),
    lines: [
      { kind: 'cmd', text: 'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow' },
      { kind: 'cmd', text: './scripts/init-env.sh --sach "Công ty Cổ phần Minh Khang"' },
      { kind: 'cmd', text: './scripts/up.sh' },
      { kind: 'ok', text: '✓ Bản sạch sẵn sàng nhập Gói ngành CSV / ZIP' },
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
  clearTimeout(copyTimer as ReturnType<typeof setTimeout>)
  copyTimer = setTimeout(() => { copied.value = false }, 1800)
}

const activeShot = ref(0)
const shotTabsRef = ref<HTMLElement[]>([])

const SHOTS = [
  {
    tab: 'Duyệt & Tác động',
    img: '/shots/duyet-ho-so.png',
    alt: 'Màn hình Trưởng phòng duyệt Đề nghị mua sắm kèm bảng Tác động nếu duyệt',
    caption: 'Ngân sách 96%, tài sản sắp hết hạn và cảnh báo trùng SĐT hiện sẵn trong 1 giây.',
    link: '/DEMO_SCRIPT',
    linkText: 'Kịch bản demo',
  },
  {
    tab: 'Đồ thị EKG',
    img: '/shots/ekg-do-thi.png',
    alt: 'Màn hình Đồ thị tổ chức EKG lọc quyền RLS và xuất W3C JSON-LD / NGSI-LD',
    caption: 'Đồ thị tổ chức lọc quyền RLS, Xem tại ngày và xuất W3C JSON-LD / NGSI-LD.',
    link: '/adr/0010-ban-sao-so',
    linkText: 'ADR 0010',
  },
  {
    tab: 'Khung vẽ BPMN',
    img: '/shots/khung-ve.png',
    alt: 'Khung vẽ quy trình BPMN 2.0 và DMN 1.3 bằng tiếng Việt',
    caption: 'Kéo thả quy trình tiếng Việt, nhánh Hết giờ an toàn và Chạy thử tại chỗ.',
    link: '/adr/0011-khung-ve-tap-con-bpmn',
    linkText: 'ADR 0011',
  },
  {
    tab: 'Hộp đen SHA-256',
    img: '/shots/hop-den-sha256.png',
    alt: 'Màn hình Hộp đen quyết định niêm phong nguyên văn Điều quy chế và kiểm tra SHA-256',
    caption: 'Nguyên văn Điều quy chế lúc ký và 3 dấu tích xanh kiểm chứng chuỗi băm SHA-256.',
    link: '/adr/0009-hop-den-quyet-dinh',
    linkText: 'ADR 0009',
  },
]

const currentShot = computed(() => SHOTS[activeShot.value])

function onShotKeydown(e: KeyboardEvent) {
  const n = SHOTS.length
  const next = ({
    ArrowRight: (activeShot.value + 1) % n,
    ArrowLeft: (activeShot.value - 1 + n) % n,
    Home: 0,
    End: n - 1,
  } as Record<string, number | undefined>)[e.key]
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
          <span>OLP 2026 · DX-OS OPEN-CORE · APACHE-2.0</span>
        </div>

        <h1 class="pf-hero-title">
          MỖI CHỮ KÝ<br />
          <span class="pf-hero-hl">ĐỀU CÓ CĂN CỨ</span>
        </h1>

        <p class="pf-hero-sub">
          Lớp duyệt chi nguồn mở đặt lên phần mềm sẵn có —
          <strong>AI chuẩn bị, người duyệt, hộp đen ghi lại</strong>.
        </p>

        <div class="pf-ctas">
          <a :href="withBase('/guides/JUDGING_GUIDE')" class="pf-btn pf-btn-primary">
            Đọc tài liệu
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7" /></svg>
          </a>
          <a href="https://placetflow.hutech.online:8443" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn-secondary">
            Dùng thử live
          </a>
          <a href="https://placetflow-hub.baoluu674.workers.dev/" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn-secondary">
            PlacetFlow Hub
          </a>
        </div>

        <div class="pf-proof-strip" aria-label="Số liệu kiểm chứng">
          <span class="pf-proof-item"><strong>4.535</strong> test pass</span>
          <span class="pf-proof-item"><strong>15</strong> ADR mở</span>
          <span class="pf-proof-item"><strong>20</strong> plugin</span>
          <span class="pf-proof-item"><strong>100%</strong> REUSE 3.3</span>
        </div>
      </div>
    </section>

    <!-- KHỐI 2: LÕI MÃ NGUỒN MỞ -->
    <section class="pf-tech-band" aria-label="Thành phần mã nguồn mở chuẩn OSI">
      <div class="pf-wrap">
        <p class="pf-band-kicker">100% lõi mã nguồn mở chuẩn OSI</p>
        <div class="pf-tech-pills">
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /></svg>
            Keycloak + Passkey
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            Apache APISIX
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" /></svg>
            PostgreSQL RLS
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2" /><path d="M7 11v4a2 2 0 0 0 2 2h4" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>
            Flowable BPMN/DMN
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /></svg>
            SeaweedFS S3
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2" /><rect x="9" y="9" width="6" height="6" /></svg>
            Ollama Qwen3
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" /></svg>
            JSON-LD / NGSI-LD
          </span>
          <span class="pf-tech-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22v-5M9 8V2m6 6V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" /></svg>
            MCP (39 tools)
          </span>
        </div>
      </div>
    </section>

    <!-- KHỐI 3: 6 NĂNG LỰC CỐT LÕI -->
    <section class="pf-sec">
      <div class="pf-wrap">
        <div class="pf-sec-head">
          <h2 class="pf-sec-title">Đủ 4 không gian <span class="pf-nowrap">H · P · D · I</span></h2>
          <p class="pf-sec-desc">Dữ liệu ở phòng ban, quyết định ở con người.</p>
        </div>

        <div class="pf-feat-grid">
          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-blue">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /><path d="m9 12 2 2 4-4" /></svg>
              </div>
              <span class="pf-feat-chip">SQL · RLS · AI</span>
            </div>
            <h3>Tác động nếu duyệt</h3>
            <p>Ngân sách, tài sản và cảnh báo liên phòng hiện trong 1 giây — kiểm chéo từng số.</p>
            <a :href="withBase('/PROBLEM')" class="pf-feat-link">Chi tiết →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-green">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zm4 4h3v3h-3z" /></svg>
              </div>
              <span class="pf-feat-chip">SHA-256 · QR</span>
            </div>
            <h3>Hộp đen &amp; Mã QR</h3>
            <p>Niêm phong số liệu và Điều quy chế lúc ký — phát hiện sửa lén từng byte.</p>
            <a :href="withBase('/adr/0009-hop-den-quyet-dinh')" class="pf-feat-link">ADR 0009 →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-violet">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="4.5" r="2.5" /><circle cx="4.5" cy="12" r="2.5" /><circle cx="19.5" cy="12" r="2.5" /><circle cx="12" cy="19.5" r="2.5" /><path d="m10.2 6.3-3.9 3.9M7 12h10m-3.2 5.7 3.9-3.9" /></svg>
              </div>
              <span class="pf-feat-chip">JSON-LD · NGSI-LD</span>
            </div>
            <h3>Đồ thị tổ chức EKG</h3>
            <p>Nối dữ liệu 3 mức không bỏ phần mềm cũ, tua theo ngày và xuất chuẩn W3C.</p>
            <a :href="withBase('/adr/0010-ban-sao-so')" class="pf-feat-link">ADR 0010 →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-amber">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2" /><path d="M7 11v4a2 2 0 0 0 2 2h4" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>
              </div>
              <span class="pf-feat-chip">BPMN · DMN</span>
            </div>
            <h3>Quy chế &amp; Khung vẽ</h3>
            <p>Gắn Điều quy chế vào luật chạy thật, kéo thả hoặc để AI vẽ nháp rồi chạy thử.</p>
            <a :href="withBase('/adr/0011-khung-ve-tap-con-bpmn')" class="pf-feat-link">ADR 0011 →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-blue">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22v-5M9 8V2m6 6V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" /></svg>
              </div>
              <span class="pf-feat-chip">20 Plugin</span>
            </div>
            <h3>PlacetFlow Hub</h3>
            <p>20 plugin ký số Ed25519 chạy tách container — lỗi không sập lõi, thu hồi tự tắt.</p>
            <a :href="withBase('/guides/VIET_PLUGIN')" class="pf-feat-link">Viết plugin →</a>
          </article>

          <article class="pf-feat-card">
            <div class="pf-feat-top">
              <div class="pf-feat-icon pf-ic-green">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></svg>
              </div>
              <span class="pf-feat-chip">39 tools · OAuth 2.1</span>
            </div>
            <h3>Cổng MCP &amp; Chat</h3>
            <p>Nối Claude/Codex giữ đúng RLS và che PII; Bot Mattermost nhắc duyệt 1 chạm.</p>
            <a :href="withBase('/adr/0015-mcp')" class="pf-feat-link">ADR 0015 →</a>
          </article>
        </div>
      </div>
    </section>

    <!-- KHỐI 4: KHỞI CHẠY 1 LỆNH -->
    <section class="pf-term-sec">
      <div class="pf-wrap">
        <div class="pf-sec-head pf-sec-head-tight">
          <h2 class="pf-sec-title">Chạy trọn bộ trong 1 lệnh</h2>
          <p class="pf-sec-desc">Đủ 6 lõi mở, dữ liệu mẫu và Hộp đen SHA-256 tại cổng :9080.</p>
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
              <span class="pf-term-title">bash</span>
            </div>
            <button type="button" class="pf-copy-btn" @click="copyCommand">
              <span aria-live="polite">{{ copied ? 'Đã chép ✓' : 'Sao chép' }}</span>
            </button>
          </div>
          <pre class="pf-term-body"><code><template v-for="(line, i) in currentCmd.lines" :key="i"><template v-if="line.kind === 'cmd'"><span class="pf-t-pr">$</span> <span class="pf-t-cmd">{{ line.text }}</span></template><span v-else-if="line.kind === 'ok'" class="pf-t-ok">{{ line.text }}</span><template v-if="i < currentCmd.lines.length - 1">{{ '\n' }}</template></template></code></pre>
        </div>

        <p class="pf-term-foot">
          Tài khoản mẫu &amp; bảng chấm 100 điểm →
          <a :href="withBase('/guides/JUDGING_GUIDE')">Hướng dẫn chấm thi OLP</a>
        </p>
      </div>
    </section>

    <!-- KHỐI 5: ẢNH CHỤP SẢN PHẨM THẬT -->
    <section class="pf-sec">
      <div class="pf-wrap">
        <div class="pf-sec-head pf-sec-head-tight">
          <h2 class="pf-sec-title">Màn hình chạy thật</h2>
        </div>

        <div class="pf-shot-tabs" role="tablist" aria-label="Chọn màn hình sản phẩm" @keydown="onShotKeydown">
          <button
            v-for="(shot, i) in SHOTS"
            :key="shot.tab"
            :ref="(el) => (shotTabsRef[i] = el as HTMLElement)"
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
            <span>{{ currentShot.caption }}</span>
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
        <div class="pf-sec-head pf-sec-head-tight">
          <h2 class="pf-sec-title">Mở rộng không sửa mã lõi</h2>
        </div>

        <div class="pf-eco-grid">
          <a :href="withBase('/guides/DEPLOY_FOR_ORGANIZATION')" class="pf-eco-card">
            <div class="pf-feat-icon pf-ic-blue">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /></svg>
            </div>
            <h3>Gói ngành (0 SQL)</h3>
            <p>Đổi ngành bằng tệp dữ liệu chuẩn hóa.</p>
          </a>
          <a href="https://placetflow-hub.baoluu674.workers.dev/" target="_blank" rel="noopener noreferrer" class="pf-eco-card">
            <div class="pf-feat-icon pf-ic-amber">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22v-5M9 8V2m6 6V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" /></svg>
            </div>
            <h3>PlacetFlow Hub</h3>
            <p>20 plugin ký số Ed25519, thu hồi từ xa.</p>
          </a>
          <a :href="withBase('/adr/0015-mcp')" class="pf-eco-card">
            <div class="pf-feat-icon pf-ic-violet">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" /></svg>
            </div>
            <h3>Cửa MCP (39 tools)</h3>
            <p>OAuth 2.1 + PKCE, giữ RLS và che PII.</p>
          </a>
          <a :href="withBase('/guides/CONFIGURATION')" class="pf-eco-card">
            <div class="pf-feat-icon pf-ic-green">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></svg>
            </div>
            <h3>Mattermost &amp; Webhook</h3>
            <p>Nhắc duyệt 1 chạm, Webhook ký HMAC.</p>
          </a>
        </div>
      </div>
    </section>

    <!-- KHỐI 7: CTA COBALT + FOOTER -->
    <section class="pf-cta-band">
      <div class="pf-wrap">
        <p class="pf-cta-meta">HUTECH-AIDT · Đại học Công nghệ TP.HCM · OLP 2026</p>
        <h2>Sẵn sàng kiểm chứng <span class="pf-cta-hl">PlacetFlow</span>?</h2>
        <p>15 ADR mở · Bảng chấm 100 điểm · API BFF · 20 plugin nguồn mở.</p>
        <div class="pf-ctas pf-ctas-flush">
          <a :href="withBase('/guides/JUDGING_GUIDE')" class="pf-btn pf-btn-white">Đọc tài liệu ngay →</a>
          <a href="https://github.com/giabuh/PlacetFlow" target="_blank" rel="noopener noreferrer" class="pf-btn pf-btn-ghost">
            Mã nguồn GitHub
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
              AI chuẩn bị, người quyết định, hộp đen SHA-256 ghi lại.
            </p>
          </div>
          <div>
            <h4>Tài liệu</h4>
            <ul>
              <li><a :href="withBase('/guides/JUDGING_GUIDE')">Chấm thi OLP 2026</a></li>
              <li><a :href="withBase('/ARCHITECTURE')">Kiến trúc 3 tầng</a></li>
              <li><a :href="withBase('/adr/0015-mcp')">Cửa MCP &amp; Plugin</a></li>
              <li><a :href="withBase('/AI_EVALUATION')">Đánh giá AI</a></li>
            </ul>
          </div>
          <div>
            <h4>Hệ sinh thái</h4>
            <ul>
              <li><a href="https://placetflow.hutech.online:8443" target="_blank" rel="noopener noreferrer">Bản dùng thử live</a></li>
              <li><a href="https://placetflow-hub.baoluu674.workers.dev/" target="_blank" rel="noopener noreferrer">PlacetFlow Hub</a></li>
              <li><a href="https://github.com/giabuh/PlacetFlow" target="_blank" rel="noopener noreferrer">GitHub</a></li>
              <li><a :href="withBase('/du-an/ROADMAP')">Lộ trình</a></li>
            </ul>
          </div>
          <div>
            <h4>Chuẩn mở</h4>
            <ul>
              <li><a href="https://github.com/giabuh/PlacetFlow/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">Apache-2.0</a></li>
              <li><a href="https://github.com/giabuh/PlacetFlow/blob/main/REUSE.toml" target="_blank" rel="noopener noreferrer">REUSE 3.3</a></li>
              <li><a :href="withBase('/du-an/SECURITY')">Bảo mật</a></li>
              <li><a :href="withBase('/THIRD_PARTY_LICENSES')">Giấy phép thứ ba</a></li>
            </ul>
          </div>
        </div>
        <div class="pf-footer-bottom">
          <span>© 2026 PlacetFlow · HUTECH-AIDT</span>
          <span>Apache-2.0 · Đồng bộ từ <code>docs/</code></span>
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
  padding: 64px 0 58px;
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
  margin: 24px auto 18px;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(36px, 5.4vw, 60px);
  font-weight: 800;
  line-height: 1.18;
  letter-spacing: -0.028em;
  color: var(--pf-ink);
  max-width: 860px;
  text-wrap: balance;
}

.pf-hero-hl {
  display: inline-block;
  margin-top: 14px;
  padding: 18px 30px 14px;
  line-height: 1.06;
  border-radius: 14px;
  background: #2563eb;
  color: #ffffff;
  border: 1.5px solid #1e40af;
  box-shadow: 0 6px 0 0 rgba(29, 78, 216, 0.22);
}

.pf-hero-sub {
  max-width: 600px;
  margin: 0 auto 28px;
  font-size: 16.5px;
  color: var(--pf-slate);
  line-height: 1.58;
}

.pf-hero-sub strong {
  color: var(--pf-ink);
}

.pf-ctas {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-bottom: 30px;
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
  padding: 11px 22px;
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
  gap: 6px;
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
  padding: 30px 0;
  border-bottom: 1.5px solid var(--pf-border);
}

.pf-band-kicker {
  text-align: center;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  opacity: 0.9;
  margin: 0 0 14px;
}

.pf-tech-pills {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 9px;
}

.pf-tech-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 13px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.96);
  color: #0f172a;
  border: 1.5px solid rgba(15, 23, 42, 0.14);
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.14);
}

.pf-tech-pill svg {
  color: #2563eb;
  flex-shrink: 0;
}

/* Shared section header */
.pf-sec {
  padding: 64px 0;
  border-bottom: 1.5px solid var(--pf-border);
}

.pf-sec-soft {
  background: var(--pf-surface-soft);
}

.pf-sec-head {
  text-align: center;
  max-width: 640px;
  margin: 0 auto 36px;
}

.pf-sec-head-tight {
  margin-bottom: 24px;
}

.pf-sec-title {
  margin: 0 0 8px;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(25px, 3.4vw, 35px);
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.18;
  color: var(--pf-ink);
  text-wrap: balance;
}

.pf-sec-desc {
  margin: 0;
  font-size: 15px;
  color: var(--pf-muted);
}

/* 6 Features */
.pf-feat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.pf-feat-card {
  background: var(--pf-surface);
  border: 1.5px solid var(--pf-border);
  border-radius: 12px;
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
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
  width: 40px;
  height: 40px;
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
  font-size: 16.5px;
  font-weight: 800;
  color: var(--pf-ink);
}

.pf-feat-card p {
  margin: 0;
  font-size: 13.8px;
  color: var(--pf-slate);
  line-height: 1.55;
  flex: 1;
}

.pf-feat-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  margin-top: 4px;
  padding: 6px 12px;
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
  padding: 64px 0;
}

.pf-term-tabs {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-bottom: 16px;
}

.pf-term-tab {
  min-height: 38px;
  padding: 6px 14px;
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
  max-width: 720px;
  margin: 0 auto;
  border-radius: 12px;
  border: 1.5px solid #0f172a;
  background: #0b1222;
  color: #e2e8f0;
  overflow: hidden;
  box-shadow: 0 20px 44px -16px rgba(15, 23, 42, 0.4);
}

.pf-term-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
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
  padding: 20px 22px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13.5px;
  line-height: 1.85;
  overflow-x: auto;
}

.pf-t-pr { color: #38bdf8; }
.pf-t-cmd { color: #f8fafc; }
.pf-t-ok { color: #34d399; }

.pf-term-foot {
  margin: 16px 0 0;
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
  margin-bottom: 20px;
}

.pf-shot-tab {
  min-height: 40px;
  padding: 8px 16px;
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
  padding: 12px;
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
  padding: 12px 8px 2px;
  font-size: 13.8px;
  color: var(--pf-slate);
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
  padding: 20px 16px;
  text-align: center;
  box-shadow: var(--pf-card-shadow);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  transition: transform 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}

.pf-eco-card:hover {
  transform: translateY(-3px);
  border-color: var(--pf-brand);
  box-shadow: var(--pf-card-shadow-hover);
}

.pf-eco-card h3 {
  margin: 2px 0 0;
  font-size: 15px;
  font-weight: 800;
  color: var(--pf-ink);
}

.pf-eco-card p {
  margin: 0;
  font-size: 13px;
  color: var(--pf-muted);
}

/* Cobalt CTA Band + Footer */
.pf-cta-band {
  background-color: #1d4ed8;
  background-image:
    radial-gradient(760px 280px at 50% 0%, rgba(255, 255, 255, 0.14), transparent 70%),
    linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
    linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px),
    var(--pf-cta-bg);
  background-size: auto, 28px 28px, 28px 28px, auto;
  color: #ffffff;
  padding: 60px 0;
  text-align: center;
}

.pf-cta-meta {
  margin: 0 0 12px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.85);
}

.pf-cta-band h2 {
  margin: 0 0 12px;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(26px, 3.8vw, 38px);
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
  padding: 8px 18px 7px;
  line-height: 1.12;
  border-radius: 10px;
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.18);
}

.pf-cta-band > .pf-wrap > p:not(.pf-cta-meta) {
  max-width: 560px;
  margin: 0 auto 24px;
  color: var(--pf-cta-sub);
  font-size: 15px;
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
  padding: 40px 0 24px;
}

.pf-footer-grid {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr 1fr;
  gap: 24px;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--pf-border);
}

.pf-footer-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: 'Plus Jakarta Sans', 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-weight: 800;
  font-size: 15.5px;
  letter-spacing: -0.02em;
  color: var(--pf-ink);
  margin-bottom: 8px;
}

.pf-footer-logo {
  width: 32px;
  height: 32px;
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
  max-width: 260px;
}

.pf-footer h4 {
  margin: 0 0 10px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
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
  gap: 7px;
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
  padding-top: 18px;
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
  .pf-hero { padding: 44px 0 40px; }
  .pf-sec, .pf-term-sec { padding: 48px 0; }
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

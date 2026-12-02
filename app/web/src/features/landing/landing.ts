// SPDX-License-Identifier: Apache-2.0
// Public landing page: 6-beat damped scrollytelling, interactive workbench, product tour, live terminology demo,
// plus live org name/terms from GET /public/to-chuc and optional sample sector from /landing/mau.json.
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import markup from './landing.html?raw'
import './landing.css'
import { PF as BASE, STORY_LEDGER } from './content.mts'
import { pickRun, docIdFrom, withSample, enterpriseOnly, type LandingSample, type LandingWords } from './logic.ts'

const getJson = <T = unknown>(url: string): Promise<T | null> => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null)

const STAGE_META: readonly [string, string][] = [
  ['CHẶNG 01', 'AI đọc câu nói → tự điền biểu mẫu'],
  ['CHẶNG 02', 'Đồ thị 4 phòng hội tụ về 1 thực thể Vân Khê'],
  ['CHẶNG 03', 'Bảng luật DMN 1.3 & Quy chế nối luật'],
  ['CHẶNG 04', 'Màn duyệt: thấy đủ tác động trước khi ký'],
  ['CHẶNG 05', 'Hộp đen SHA-256 → mô phỏng sửa lén'],
  ['CHẶNG 06', 'Gom 50 lỗi lặp thành đề xuất sửa biểu mẫu'],
]

const TOUR: readonly [string, string, string, number, number][] = [
  ['/landing/anh-tong-quan.png', '#/tong-quan', 'Tổng quan của lãnh đạo', 1440, 894],
  ['/landing/anh-duyet-ho-so.png', '#/viec', 'Duyệt có số liệu', 1440, 900],
  ['/landing/anh-khung-ve.png', '#/khung-ve', 'Khung vẽ quy trình', 1168, 840],
  ['/landing/anh-tro-ly.png', '#/hoi-dap', 'Trợ lý trên màn hình', 1440, 894],
]

const QR_STATES: Record<string, { cls: string; title: string; sub: string }> = {
  ok: { cls: '', title: 'HỢP LỆ · Khớp với bản gốc', sub: 'Văn bản khớp mã băm SHA-256 và mốc đầu sổ đã niêm phong.' },
  byte: { cls: 'is-bad', title: 'FILE ĐÃ BỊ THAY ĐỔI', sub: 'Sửa dù chỉ 1 byte trong PDF làm sai mã băm SHA-256 so với bản đã niêm phong.' },
  expired: { cls: 'is-amber', title: 'VĂN BẢN HẾT HẠN', sub: 'Văn bản đã quá thời hạn hiệu lực ghi trên giấy; bên nhận thấy cảnh báo ngay.' },
  revoked: { cls: 'is-bad', title: 'ĐÃ THU HỒI', sub: 'Văn bản đã bị đơn vị cấp thu hồi; trang /xac-minh cảnh báo ngay cho bên nhận.' },
}

const ROW_LABELS = ['Nội dung', 'Căn cứ', 'Người duyệt', 'Số liệu lúc duyệt'] as const
const DEFAULT_WORDS: LandingWords = { org: 'Tổ chức của bạn', hopViec: 'Hộp việc', deNghi: 'Đề nghị', vanBan: 'Văn bản', donVi: 'Đơn vị', hoSo: 'Hồ sơ' }

const toneOf = (raw: string): string => (raw === 'green' || raw === 'amber' || raw === 'red' ? raw : 'blue')

function fmtCount(val: number, sep: string, suffix: string): string {
  const str = sep ? String(val).replace(/\B(?=(\d{3})+(?!\d))/g, sep) : String(val)
  return suffix ? str + suffix : str
}

export async function showLanding(root: HTMLElement | null, { login }: { login: (opts?: { loginHint?: string }) => void }): Promise<void> {
  if (!root) return
  const $ = <T extends Element = HTMLElement>(sel: string, scope: ParentNode = root): T | null => scope.querySelector<T>(sel)
  const $$ = <T extends Element = HTMLElement>(sel: string, scope: ParentNode = root): T[] => [...scope.querySelectorAll<T>(sel)]

  const html = document.documentElement
  html.classList.add('js')
  document.body.className = ''
  document.title = 'PlacetFlow · Mỗi chữ ký đều có căn cứ'

  // Clean mode (no sample running, or any fetch failed): enterprise content only, no sample or accounts.
  const org = await getJson<PublicOrgResponse>('/public/to-chuc')
  const mau = org?.mau ? await getJson<LandingSample>('/landing/mau.json') : null
  const PF = mau ? withSample(BASE, mau) : enterpriseOnly(BASE)

  root.innerHTML = markup
  if (mau) {
    $$('[data-mau]').forEach((el) => { el.innerHTML = mau.markup[el.dataset.mau!] ?? '' })
    $$('[data-clean]').forEach((el) => el.remove())
    const drawerSector = $('[data-drawer-sector]')
    if (drawerSector && mau.markup.tabs) {
      drawerSector.innerHTML = `<div class="seg-sector" role="tablist" aria-label="Chọn ngành">${mau.markup.tabs}</div>`
    }
  } else {
    $$('[data-demo], [data-other], [data-live], .seg-sector, [data-drawer-sector]').forEach((el) => el.remove())
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const icon = (name: string) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`
  const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c])
  const RUNNING = org?.mau === 'truong' && mau ? 'truong' : 'dn'
  html.dataset.running = RUNNING
  const orgOf = (k: string) => (k === RUNNING && org?.orgName) || PF.sectors[k].org
  let sector = new URLSearchParams(location.search).get('nganh') === 'truong' && PF.sectors.truong ? 'truong' : RUNNING
  const S = () => PF.sectors[sector]

  /* Toast notification */
  let toastTimer: ReturnType<typeof setTimeout> | undefined
  function toast(text: string) {
    const el = $('[data-toast]')
    if (!el) return
    el.textContent = text
    el.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { el.hidden = true }, 3800)
  }

  /* Login, account hint & inline document verification */
  const verifyPanel = $('[data-verify-panel]')
  const verifyForm = $<HTMLFormElement>('[data-verify-form]')
  const verifyInput = $<HTMLInputElement>('#verify-input')
  const verifyMsg = $('[data-verify-msg]')

  verifyForm?.addEventListener('submit', (e) => {
    e.preventDefault()
    if (!verifyInput || !verifyMsg) return
    const id = docIdFrom(verifyInput.value)
    if (id) location.href = `/v/${id}`
    else verifyMsg.textContent = 'Chưa nhận ra mã văn bản. Dán liên kết trên mã QR hoặc mã in dưới văn bản.'
  })

  root.addEventListener('click', (e) => {
    const target = e.target as Element
    const account = target.closest<HTMLElement>('[data-account]')
    const sectorBtn = target.closest<HTMLElement>('[data-sector-btn]')
    if (sectorBtn?.dataset.sectorBtn && PF.sectors[sectorBtn.dataset.sectorBtn]) {
      setSector(sectorBtn.dataset.sectorBtn)
      return
    }
    if (target.closest('[data-login]')) {
      e.preventDefault()
      login()
    } else if (account?.dataset.account) {
      e.preventDefault()
      login({ loginHint: account.dataset.account })
    } else if (target.closest('[data-verify]') && verifyPanel) {
      e.preventDefault()
      verifyPanel.hidden = !verifyPanel.hidden
      if (verifyMsg) verifyMsg.textContent = ''
      if (!verifyPanel.hidden) {
        verifyPanel.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })
        verifyInput?.focus()
      }
    }
  })

  /* Mobile menu drawer */
  const menuBtn = $('[data-menu]')
  const drawer = $('[data-drawer]')
  function setMenu(open: boolean) {
    if (!drawer || !menuBtn) return
    drawer.hidden = !open
    menuBtn.setAttribute('aria-expanded', String(open))
    menuBtn.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu')
    $('use', menuBtn)?.setAttribute('href', open ? '#i-x' : '#i-menu')
  }
  menuBtn?.addEventListener('click', () => setMenu(Boolean(drawer?.hidden)))
  drawer?.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) setMenu(false) })

  /* =====================================================================
     SILKY DAMPED-LERP 6-CHẶNG SCROLLYTELLING ENGINE
     ===================================================================== */
  const beats = $$('[data-beat]')
  const scenes = $$('[data-scene]')
  const jumpBtns = $$('[data-jump]')
  const meters = $$('[data-meter]')
  const topBar = $('[data-top-progress]')
  const stageBar = $('[data-stage-progress]')
  const stageBadge = $('[data-stage-badge]')
  const stageTitle = $('[data-stage-title]')
  const stagePct = $('[data-stage-pct]')
  const navLinks = $$('.nav a')
  const navSections = navLinks.map((a) => {
    const href = a.getAttribute('href')
    return href && href.startsWith('#') ? $(href) : null
  }).filter((el): el is HTMLElement => Boolean(el))

  const s0Fields = $$('[data-f]')
  const s0Btn = $('[data-s0-btn]')
  const wires = [0, 1, 2, 3].map((i) => $<SVGPathElement>(`[data-wire="${i}"]`))
  const enodes = [0, 1, 2, 3].map((i) => $(`[data-enode="${i}"]`))
  const s1Alerts = $$('[data-al]')
  const dmnRows = $$('[data-dmn]')
  const s3Img = $('[data-s3-img]')
  const pins = $$('[data-pin]')
  const cblks = $$('[data-cb]')
  const s4Stamp = $('[data-s4-stamp]')
  const s4Head = $('[data-s4-heading]')
  const s4Sub = $('[data-s4-sub]')
  const s4Verify = $('[data-s4-verify]')
  const s4VT = $('[data-s4-vtitle]')
  const s4VS = $('[data-s4-vsub]')
  const cb1H = $('[data-cb1-h]')
  const cb1V = $('[data-cb1-v]')
  const cb2H = $('[data-cb2-h]')
  const cb3H = $('[data-cb3-h]')
  const s5Count = $('[data-s5-count]')
  const s5Prop = $('[data-s5-prop]')

  let targetTotal = 0
  let smoothTotal = 0
  let activeBeat = -1
  let rafId = 0

  function computeTargetTotal(): number {
    if (!beats.length) return 0
    const pivot = innerHeight * (innerWidth <= 1060 ? 0.72 : 0.48)
    let chosen = 0
    let localP = 0
    for (let i = 0; i < beats.length; i++) {
      const r = beats[i].getBoundingClientRect()
      if (r.top <= pivot) {
        chosen = i
        localP = (pivot - r.top) / Math.max(1, r.height)
      }
    }
    return Math.max(0, Math.min(beats.length - 0.0001, chosen + Math.max(0, Math.min(0.9999, localP))))
  }

  function renderScrolly(val: number) {
    if (!beats.length) return
    const idx = Math.max(0, Math.min(beats.length - 1, Math.floor(val)))
    const t = Math.max(0, Math.min(1, val - idx))
    const pct = Math.round(((idx + t) / beats.length) * 100)

    if (idx !== activeBeat) {
      activeBeat = idx
      beats.forEach((b, i) => { b.classList.toggle('is-active', i === idx); b.classList.toggle('is-done', i < idx) })
      scenes.forEach((s, i) => s.classList.toggle('is-on', i === idx))
      jumpBtns.forEach((b, i) => { b.classList.toggle('is-cur', i === idx); b.classList.toggle('is-done', i < idx) })
      if (stageBadge) stageBadge.textContent = STAGE_META[idx][0]
      if (stageTitle) stageTitle.textContent = STAGE_META[idx][1]
    }
    if (stagePct) stagePct.textContent = `${pct}%`
    if (stageBar) stageBar.style.width = `${pct}%`
    meters.forEach((m, i) => { m.style.height = i < idx ? '100%' : i === idx ? `${Math.round(t * 100)}%` : '0%' })

    if (idx === 0) {
      const filled = reduced ? 5 : Math.min(5, Math.floor(t * 7.5) + 1)
      s0Fields.forEach((f, i) => f.classList.toggle('is-filled', i < filled))
      s0Btn?.classList.toggle('is-ready', reduced || t > 0.52)
    } else if (idx === 1) {
      wires.forEach((w, i) => {
        const wp = reduced ? 1 : Math.max(0, Math.min(1, (t - i * 0.09) / 0.28))
        if (w) w.style.strokeDashoffset = String(Math.round(260 * (1 - wp)))
        enodes[i]?.classList.toggle('is-lit', i < 3 && wp > 0.12)
        enodes[i]?.classList.toggle('is-risk', i === 3 && wp > 0.12)
      })
      s1Alerts.forEach((a, i) => a.classList.toggle('is-on', reduced || t > 0.34 + i * 0.12))
    } else if (idx === 2) {
      const hit = reduced || t >= 0.56
      const scanRow = Math.min(3, Math.floor(t * 6.5))
      dmnRows.forEach((r, i) => {
        r.classList.toggle('is-hit', hit && i === 3)
        r.classList.toggle('is-scan', !hit && i === scanRow)
      })
    } else if (idx === 3) {
      const zoom = reduced ? 1 : 1 + t * 0.032
      if (s3Img) s3Img.style.transform = `scale(${zoom.toFixed(4)})`
      pins.forEach((p, i) => p.classList.toggle('is-on', reduced || t > 0.10 + i * 0.20))
    } else if (idx === 4) {
      const tamper = !reduced && t > 0.50
      if (!tamper) {
        if (s4Head) s4Head.textContent = STORY_LEDGER.okHeading
        if (s4Sub) s4Sub.textContent = STORY_LEDGER.okSub
        if (s4Stamp) { s4Stamp.textContent = STORY_LEDGER.okStamp; s4Stamp.className = 'seal is-sealed' }
        cblks.forEach((c, i) => { c.className = 'cblk' + (reduced || t > i * 0.10 ? ' is-ok' : '') })
        if (cb1H) cb1H.textContent = STORY_LEDGER.okBlocks[0]
        if (cb1V) cb1V.textContent = STORY_LEDGER.okBlocks[1]
        if (cb2H) cb2H.textContent = STORY_LEDGER.okBlocks[2]
        if (cb3H) cb3H.textContent = STORY_LEDGER.okBlocks[3]
        if (s4Verify) s4Verify.className = 'vbanner'
        if (s4VT) s4VT.textContent = STORY_LEDGER.okVerifyTitle
        if (s4VS) s4VS.textContent = STORY_LEDGER.okVerifySub
      } else {
        if (s4Head) s4Head.textContent = STORY_LEDGER.badHeading
        if (s4Sub) s4Sub.textContent = STORY_LEDGER.badSub
        if (s4Stamp) { s4Stamp.textContent = STORY_LEDGER.badStamp; s4Stamp.className = 'seal is-broken' }
        if (cblks[0]) cblks[0].className = 'cblk is-ok'
        if (cblks[1]) cblks[1].className = 'cblk is-edit'
        if (cblks[2]) cblks[2].className = 'cblk is-bad'
        if (cblks[3]) cblks[3].className = 'cblk is-bad'
        if (cb1H) cb1H.textContent = STORY_LEDGER.badBlocks[0]
        if (cb1V) cb1V.textContent = STORY_LEDGER.badBlocks[1]
        if (cb2H) cb2H.textContent = STORY_LEDGER.badBlocks[2]
        if (cb3H) cb3H.textContent = STORY_LEDGER.badBlocks[3]
        if (s4Verify) s4Verify.className = 'vbanner is-bad'
        if (s4VT) s4VT.textContent = STORY_LEDGER.badVerifyTitle
        if (s4VS) s4VS.textContent = STORY_LEDGER.badVerifySub
      }
    } else if (idx === 5) {
      const n = reduced ? 50 : Math.min(50, Math.round(t * 115))
      if (s5Count) s5Count.textContent = `${n} lần`
      s5Prop?.classList.toggle('is-on', reduced || t > 0.36)
    }
  }

  function tickLerp() {
    if (!root?.isConnected) { rafId = 0; return }
    const diff = targetTotal - smoothTotal
    if (reduced || Math.abs(diff) < 0.0015) {
      smoothTotal = targetTotal
      renderScrolly(smoothTotal)
      rafId = 0
      return
    }
    smoothTotal += diff * 0.16
    renderScrolly(smoothTotal)
    rafId = requestAnimationFrame(tickLerp)
  }

  function onScroll() {
    if (!root?.isConnected) {
      removeEventListener('scroll', onScroll)
      removeEventListener('resize', onScroll)
      return
    }
    const maxY = Math.max(1, html.scrollHeight - innerHeight)
    if (topBar) topBar.style.width = `${Math.min(100, Math.max(0, (scrollY / maxY) * 100))}%`
    let curNav = ''
    for (const s of navSections) if (s.getBoundingClientRect().top <= 160) curNav = s.id
    navLinks.forEach((a) => a.classList.toggle('is-cur', a.getAttribute('href') === `#${curNav}`))

    targetTotal = computeTargetTotal()
    if (reduced) { smoothTotal = targetTotal; renderScrolly(smoothTotal) }
    else if (!rafId) rafId = requestAnimationFrame(tickLerp)
  }

  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onScroll, { passive: true })
  targetTotal = computeTargetTotal()
  smoothTotal = targetTotal
  renderScrolly(smoothTotal)
  onScroll()

  function jumpToBeat(i: number) {
    const beat = beats[i]
    if (!beat) return
    const r = beat.getBoundingClientRect()
    const offset = innerHeight * (innerWidth <= 1060 ? 0.56 : 0.22)
    scrollTo({ top: scrollY + r.top - offset, behavior: reduced ? 'auto' : 'smooth' })
  }
  jumpBtns.forEach((btn) => btn.addEventListener('click', () => jumpToBeat(Number(btn.dataset.jump))))
  $$('[data-jump-beat]').forEach((row) => {
    const go = () => jumpToBeat(Number(row.dataset.jumpBeat))
    row.addEventListener('click', go)
    row.addEventListener('keydown', (e: Event) => {
      const ke = e as KeyboardEvent
      if (ke.key === 'Enter' || ke.key === ' ') { ke.preventDefault(); go() }
    })
  })

  /* =====================================================================
     3 BÀN TỰ TAY THỬ (DRAFT / TAMPER+QR / QA)
     ===================================================================== */
  const labTabs = $$('[data-lab]')
  const labPanels = $$('[data-lab-panel]')
  labTabs.forEach((tab) => tab.addEventListener('click', () => {
    labTabs.forEach((x) => x.setAttribute('aria-selected', String(x === tab)))
    labPanels.forEach((p) => { p.hidden = p.dataset.labPanel !== tab.dataset.lab })
  }))

  /* Lab 1: Draft runner powered by S().runs + pickRun() */
  const labInput = $<HTMLInputElement>('#lab-input')
  const labChips = $('[data-lab-chips]')
  const labOutTitle = $('[data-lab-out-title]')
  const labOutHash = $('[data-lab-out-hash]')
  const labOutChips = $('[data-lab-out-chips]')
  const labOutRows = $('[data-lab-out-rows]')

  function renderLabChips() {
    if (!labChips) return
    labChips.innerHTML = S().chips.map((c, i) => `<button type="button" data-run="${i}">${esc(c)}</button>`).join('')
  }

  function renderRun(idx: number, custom = false) {
    const runs = S().runs
    const safeIdx = Math.max(0, Math.min(runs.length - 1, idx))
    const r = runs[safeIdx]
    $$('[data-run]').forEach((b, i) => b.classList.toggle('is-on', i === safeIdx))
    if (labInput && !custom) labInput.value = r.q
    if (labOutTitle) labOutTitle.textContent = custom ? 'Đề nghị phân tích tự động' : r.title
    if (labOutHash) labOutHash.textContent = `sha256:${r.hash}`
    if (labOutChips) {
      labOutChips.innerHTML = r.insights.map(([, text, tone]) => `<span class="pill pill--${toneOf(tone)}">${esc(text)}</span>`).join('')
    }
    if (labOutRows) {
      labOutRows.innerHTML = r.rows.map((htmlVal, i) => `<div class="out-row"><dt>${ROW_LABELS[i] ?? ''}</dt><dd>${htmlVal}</dd></div>`).join('')
    }
  }

  labChips?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-run]')
    if (b) renderRun(Number(b.dataset.run))
  })
  $('[data-lab-form]')?.addEventListener('submit', (e) => {
    e.preventDefault()
    if (!labInput) return
    renderRun(pickRun(labInput.value, S().runs), true)
  })

  /* Lab 2: Tamper chain powered by S().ledger + 4 QR states */
  const labChain = $('[data-lab-chain]')
  const labChainMsg = $('[data-lab-chain-msg]')
  const labTamperBtn = $('[data-lab-tamper-btn]')
  let labBroken = false

  function renderLabLedger() {
    if (!labChain || !labChainMsg || !labTamperBtn) return
    const L = S().ledger
    const edit = Math.max(0, L.findIndex((b) => b[4]))
    labChain.innerHTML = L.map(([seq, h, title, detail, changed], i) => {
      const cls = !labBroken ? 'cblk is-ok' : i < edit ? 'cblk is-ok' : i === edit ? 'cblk is-edit' : 'cblk is-bad'
      const code = !labBroken ? `${seq} · ${h}` : i < edit ? `${seq} · ${h}` : i === edit ? `${seq} · băm đổi!` : `${seq} · ✕ gãy`
      return `<div class="${cls}"><code>${esc(code)}</code><b>${esc(title)}</b><small>${esc(labBroken && changed ? changed : detail)}</small></div>`
    }).join('')
    labChainMsg.classList.toggle('is-broken', labBroken)
    labChainMsg.textContent = labBroken
      ? `Phát hiện sửa sổ từ ${L[edit][0]}: ${L.length - edit - 1} mắt xích sau không còn khớp mã băm.`
      : `Chuỗi nguyên vẹn: ${L.length}/${L.length} mắt xích khớp mã băm.`
    labTamperBtn.textContent = labBroken ? 'Khôi phục nguyên vẹn' : `Thử sửa ${L[edit][0]} (${S().ledgerEdit})`
  }
  labTamperBtn?.addEventListener('click', () => { labBroken = !labBroken; renderLabLedger() })

  const labQrBox = $('[data-lab-qr-box]')
  const labQrT = $('[data-lab-qr-t]')
  const labQrS = $('[data-lab-qr-s]')
  $('[data-lab-qr-btns]')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-qr]')
    if (!b || !b.dataset.qr || !QR_STATES[b.dataset.qr]) return
    $$('[data-qr]').forEach((x) => x.classList.toggle('is-on', x === b))
    const st = QR_STATES[b.dataset.qr]
    if (labQrBox) labQrBox.className = `vbanner lab-qr-box ${st.cls}`.trim()
    if (labQrT) labQrT.textContent = st.title
    if (labQrS) labQrS.textContent = st.sub
  })

  /* Lab 3: Regulatory Q&A powered by S().chat */
  const qaList = $('[data-qa-list]')
  const qaAnswer = $('[data-qa-answer]')

  function renderQaList() {
    if (!qaList) return
    qaList.innerHTML = S().chat.map((item, i) => `
      <button type="button" class="qa-btn${i === 0 ? ' is-on' : ''}" data-qa="${i}">
        <span>${esc(item.q)}</span>
        <span class="qa-btn__ic">${item.lock ? icon('lock') : '→'}</span>
      </button>`).join('')
  }

  function renderQaAnswer(idx: number) {
    if (!qaAnswer) return
    const list = S().chat
    const item = list[Math.max(0, Math.min(list.length - 1, idx))]
    $$('[data-qa]').forEach((b, i) => b.classList.toggle('is-on', i === idx))
    if (!item) return
    if (item.lock) {
      const acc = typeof item.lock === 'string' ? item.lock : ''
      const loginBtn = acc ? `<button type="button" class="btn btn--primary btn--sm" data-account="${esc(acc)}">${icon('log-in')}Đăng nhập bằng ${esc(acc)}</button>` : ''
      qaAnswer.innerHTML = `
        <div class="qa-lock">
          <span>Dữ liệu ngân sách chi tiết từng phòng được bảo vệ bằng phân quyền từng dòng (PostgreSQL RLS). Vui lòng đăng nhập đúng vai có thẩm quyền để tra cứu.</span>
          ${loginBtn}
        </div>
        <div class="qa-ans__srcs"><span class="pill pill--amber">Bảo vệ dữ liệu nội bộ · RLS</span></div>`
      return
    }
    qaAnswer.innerHTML = `
      <div class="qa-ans__by">${esc(item.by ?? '')}</div>
      <p class="qa-ans__txt">${esc(item.a ?? '')}</p>
      <div class="qa-ans__srcs">${(item.src ?? []).map((s) => `<span class="pill pill--blue">${esc(s)}</span>`).join('')}</div>`
  }

  qaList?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-qa]')
    if (b) renderQaAnswer(Number(b.dataset.qa))
  })

  /* =====================================================================
     XEM SẢN PHẨM (FADE + SCALE <= 250ms, KHÔNG TỰ CHUYỂN)
     ===================================================================== */
  const tourImg = $<HTMLImageElement>('[data-tour-img]')
  const tourUrl = $('[data-tour-url]')
  let tourCur = 0
  let tourSwapSeq = 0
  $('[data-tour-tabs]')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-tour]')
    if (!b || !tourImg) return
    const idx = Number(b.dataset.tour)
    if (idx === tourCur || !TOUR[idx]) return
    tourCur = idx
    $$('[data-tour]').forEach((x) => x.setAttribute('aria-selected', String(x === b)))
    const [src, url, alt, w, h] = TOUR[idx]
    if (reduced) { tourImg.src = src; tourImg.alt = alt; tourImg.width = w; tourImg.height = h; if (tourUrl) tourUrl.textContent = url; return }
    const seq = ++tourSwapSeq
    tourImg.classList.add('is-swapping')
    setTimeout(() => {
      if (seq !== tourSwapSeq) return
      tourImg.src = src
      tourImg.alt = alt
      tourImg.width = w
      tourImg.height = h
      if (tourUrl) tourUrl.textContent = url
      void tourImg.offsetWidth
      tourImg.classList.remove('is-swapping')
    }, 105)
  })

  /* =====================================================================
     ĐỔI NGÀNH — TỪ NGỮ TRÊN MÀN HÌNH (live org.terms + auto-flip)
     ===================================================================== */
  let curWordMode = 'mac-dinh'
  let userPickedWords = false

  function defaultWords(): LandingWords {
    if (sector !== RUNNING || !org) return DEFAULT_WORDS
    const terms = org.terms as Record<string, string | undefined> | undefined
    const own = Object.fromEntries(
      Object.keys(DEFAULT_WORDS)
        .filter((k) => terms?.[k])
        .map((k) => [k, terms![k]!.charAt(0).toLocaleUpperCase('vi') + terms![k]!.slice(1)]),
    )
    return { ...DEFAULT_WORDS, ...own, org: org.orgName || DEFAULT_WORDS.org }
  }

  function applyWords(mode: string, flash = true) {
    curWordMode = mode
    $$('[data-words]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.words === mode)))
    const set = mode === 'goi' ? S().words : defaultWords()
    const orgEl = $('[data-word-org]')
    if (orgEl && orgEl.textContent !== set.org) {
      orgEl.textContent = set.org
      if (flash && !reduced) { orgEl.classList.remove('is-flash'); void orgEl.offsetWidth; orgEl.classList.add('is-flash') }
    }
    $$('[data-word]').forEach((el) => {
      const next = set[el.dataset.word!]
      if (!next || el.textContent === next) return
      el.textContent = next
      if (flash && !reduced) { el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash') }
    })
  }
  $$('[data-words]').forEach((b) => b.addEventListener('click', () => { userPickedWords = true; applyWords(b.dataset.words!, true) }))

  /* Roles grid (demo deployments only) */
  function renderRoles() {
    const grid = $('[data-roles]')
    if (!grid || !S().roles) return
    grid.innerHTML = S().roles!.map(([title, text, acc, ic]) => `
      <article class="role-card">
        <span class="role-card__ic" aria-hidden="true">${icon(ic)}</span>
        <h3>${esc(title)}</h3>
        <p>${esc(text)}</p>
        <button type="button" class="role-card__go" data-account="${esc(acc)}">${icon('log-in')}${esc(acc)}</button>
      </article>`).join('')
  }

  /* Sector setter */
  function setSector(next: string) {
    sector = next
    html.dataset.sector = next
    $$('[data-sector-btn]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sectorBtn === next)))
    const binds: Record<string, string | undefined> = {
      org: org?.orgName || (mau ? orgOf(sector) : ''),
      sectorLabel: S().label,
      runningLabel: PF.sectors[RUNNING].label,
      tryLine: S().tryLine,
    }
    $$('[data-bind]').forEach((el) => { el.textContent = binds[el.dataset.bind!] ?? '' })
    renderLabChips()
    renderRun(0)
    labBroken = false
    renderLabLedger()
    renderQaList()
    renderQaAnswer(0)
    renderRoles()
    applyWords(curWordMode, false)
  }

  /* Copy command with plain-HTTP LAN fallback */
  $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    const text = b.dataset.copy!
    try { await navigator.clipboard.writeText(text) } catch {
      const ta = Object.assign(document.createElement('textarea'), { value: text })
      document.body.append(ta); ta.select()
      const ok = document.execCommand('copy'); ta.remove()
      if (!ok) { toast(`Chưa chép được, hãy chép tay: ${text}`); return }
    }
    const prev = b.innerHTML
    b.innerHTML = `${icon('check')}<span>Đã chép</span>`
    setTimeout(() => { b.innerHTML = prev }, 1800)
  }))

  /* =====================================================================
     ONE SHARED INTERSECTIONOBSERVER (REVEAL, COUNT-UP, TYPING, AUTO-FLIP, DOT)
     ===================================================================== */
  function runCountUp(el: HTMLElement) {
    if (el.dataset.counted) return
    el.dataset.counted = '1'
    const target = Number(el.dataset.count)
    const sep = el.dataset.countSep ?? ''
    const suffix = el.dataset.countSuffix ?? ''
    if (reduced || !Number.isFinite(target)) { el.textContent = fmtCount(target, sep, suffix); return }
    const dur = target > 100 ? 850 : 620
    const t0 = performance.now()
    function step(now: number) {
      const p = Math.min(1, (now - t0) / dur)
      el.textContent = fmtCount(Math.round(target * (1 - Math.pow(1 - p, 3))), sep, suffix)
      if (p < 1) requestAnimationFrame(step)
      else el.textContent = fmtCount(target, sep, suffix)
    }
    requestAnimationFrame(step)
  }

  let coreAutoFlipped = false
  let tryDotRan = false
  const observeTargets = new Set<HTMLElement>([
    ...$$('[data-reveal]'),
    ...$$('[data-reveal-group]'),
    ...$$('[data-problem-box]'),
    ...$$('.tier'),
    ...$$('[data-cmd-log]'),
    ...$$('[data-tree-type]'),
    ...$$('[data-core-mini]'),
    ...$$('[data-cta-3m]'),
  ])

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return
        const el = en.target as HTMLElement
        if (el.hasAttribute('data-reveal') || el.hasAttribute('data-reveal-group')) {
          if (el.hasAttribute('data-reveal-group')) {
            [...el.children].forEach((c, idx) => (c as HTMLElement).style.setProperty('--rd', `${idx * 75}ms`))
            setTimeout(() => el.classList.add('is-settled'), reduced ? 0 : el.children.length * 75 + 480)
          }
          el.classList.add('is-in')
          $$('[data-count]', el).forEach(runCountUp)
        }
        if (el.hasAttribute('data-problem-box') || el.classList.contains('tier')) el.classList.add('is-in')
        if (el.hasAttribute('data-cmd-log') && !el.dataset.ran) {
          el.dataset.ran = '1'
          el.classList.add('is-live')
          $$('div', el).forEach((row, i) => setTimeout(() => row.classList.add('is-on'), reduced ? 0 : i * 200))
        }
        if (el.hasAttribute('data-tree-type') && !el.dataset.typed) {
          el.dataset.typed = '1'
          $$('li', el).forEach((li, i) => setTimeout(() => li.classList.add('is-typed'), reduced ? 0 : i * 105))
        }
        if (el.hasAttribute('data-core-mini') && !coreAutoFlipped) {
          coreAutoFlipped = true
          if (!reduced) setTimeout(() => { if (!userPickedWords && curWordMode === 'mac-dinh') applyWords('goi', true) }, 700)
        }
        if (el.hasAttribute('data-cta-3m') && !tryDotRan) {
          tryDotRan = true
          if (!reduced) setTimeout(() => $('[data-try-flow]')?.classList.add('is-run'), 550)
        }
        io.unobserve(el)
      })
    }, { threshold: 0.03 })
    observeTargets.forEach((el) => io.observe(el))
  } else {
    observeTargets.forEach((el) => el.classList.add('is-in'))
    $$('[data-count]').forEach(runCountUp)
  }

  setSector(sector)
}

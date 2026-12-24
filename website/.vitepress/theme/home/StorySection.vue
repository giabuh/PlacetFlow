<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import {
  ref,
  computed,
  onMounted,
  onBeforeUnmount,
  nextTick,
  type ComponentPublicInstance,
} from 'vue'
import { withBase } from 'vitepress'
import { prefersReducedMotion } from './useInView.ts'
import keycloakIcon from './icons/keycloak.svg'
import postgresqlIcon from './icons/postgresql.svg'
import ollamaIcon from './icons/ollama.svg'
import hardDriveIcon from './icons/ui/hard-drive.svg'

type StationId = 'nv' | 'tp' | 'qr' | 'gw' | 'bff' | 'pg' | 'fl' | 's3'
type AccentTone = 'blue' | 'amber' | 'teal'
type ProofTone = '' | 'is-amber' | 'is-red'

interface StationSpec {
  id: StationId
  col: 'client' | 'core' | 'headless'
  title: string
  micro: string
  meta: string
  kicker: string
  proof: string
  proofTone: ProofTone
  desc: string
  docLink: string
  docLabel: string
  tone: AccentTone
  hub?: boolean
  iconSrc?: string
  logoAsset?: boolean
  invertDark?: boolean
  svgKind?: 'user' | 'shield' | 'qr'
}

interface EdgeSpec {
  from: StationId
  to: StationId
  color: string
  delay: number
  vertical?: boolean
}

interface RenderedEdge {
  ed: EdgeSpec
  basePath: SVGPathElement
  cometPath: SVGPathElement
  headHalo: SVGCircleElement
  headDot: SVGCircleElement
  headCore: SVGCircleElement
  pinStart: SVGCircleElement
  pinEnd: SVGCircleElement
  totalLen: number
}

const STATIONS: StationSpec[] = [
  {
    id: 'nv',
    col: 'client',
    title: 'Nhân viên gửi đề nghị',
    micro: 'PKCE',
    meta: 'Biểu mẫu tự sinh · chỉ đọc hồ sơ của mình',
    kicker: 'Lớp giao tiếp · PKCE',
    proof: 'azp=placetflow-web',
    proofTone: '',
    desc: 'Đăng nhập Keycloak PKCE (role = app_user), gửi biểu mẫu sinh trực tiếp từ file BPMN 2.0 và chỉ xem được hồ sơ của mình qua RLS.',
    docLink: '/USER_GUIDE',
    docLabel: 'Hướng dẫn sử dụng',
    tone: 'blue',
    svgKind: 'user',
  },
  {
    id: 'tp',
    col: 'client',
    title: 'Cấp duyệt quyết định',
    micro: '≤ 300s',
    meta: 'Việc cần làm · căn cứ từ EKG & Passkey',
    kicker: 'Lớp giao tiếp · Step-Up',
    proof: 'Passkey <= 300s',
    proofTone: 'is-amber',
    desc: 'Đọc Cần xem trước khi quyết định (ngân sách & tiền lệ từ đồ thị EKG) trước khi bấm Duyệt; khoản từ 50 triệu bắt buộc xác thực Passkey tươi trong 300 giây.',
    docLink: '/DEMO_SCRIPT',
    docLabel: 'Xem kịch bản demo',
    tone: 'amber',
    svgKind: 'shield',
  },
  {
    id: 'qr',
    col: 'client',
    title: 'Bên nhận quét QR',
    micro: '30 req/p',
    meta: 'Kiểm công khai /v/{mã} · thả PDF tại chỗ',
    kicker: 'Kiểm chứng công khai',
    proof: 'GET /v/{mã} · 0 login',
    proofTone: '',
    desc: 'Quét mã QR trên PDF tại /v/{mã}?moc=… không cần tài khoản (giới hạn 30 lượt/phút), đối chiếu chuỗi băm & thả file PDF kiểm SHA-256 tại trình duyệt.',
    docLink: '/adr/0009-hop-den-quyet-dinh',
    docLabel: 'Đọc ADR 0009',
    tone: 'teal',
    svgKind: 'qr',
  },
  {
    id: 'gw',
    col: 'core',
    title: 'Apache APISIX + Keycloak',
    micro: 'JWKS < 2 ms',
    meta: 'Cổng :9080 · chặn 403 mọi yêu cầu gọi thẳng lõi',
    kicker: 'Chốt chặn biên · APISIX :9080',
    proof: '403 chặn gọi thẳng',
    proofTone: 'is-red',
    desc: 'Cổng API duy nhất kiểm chữ ký JWKS (< 2 ms), tách cứng 4 loại danh tính (web, bff, plugin, mcp) và trả 403 ngay khi token trình duyệt gọi thẳng /workflow* hoặc /identity*.',
    docLink: '/ARCHITECTURE',
    docLabel: 'Đọc Kiến trúc',
    tone: 'blue',
    hub: true,
    iconSrc: keycloakIcon,
  },
  {
    id: 'bff',
    col: 'core',
    title: 'BFF Fastify + Workers',
    micro: '512 MB · 20s',
    meta: 'app:8000 · đọc bằng token user, ghi sổ bằng BFF',
    kicker: 'Điều phối nghiệp vụ · app:8000',
    proof: 'azp=placetflow-bff',
    proofTone: 'is-amber',
    desc: 'Đọc dữ liệu bằng token người dùng để giữ RLS, nhưng dùng token dịch vụ placetflow-bff gọi Flowable & ghi Nhật ký quyết định; trích chữ PDF trong sandbox cô lập tối đa 512 MB / 20s.',
    docLink: '/ARCHITECTURE',
    docLabel: 'Đọc Kiến trúc',
    tone: 'amber',
    hub: true,
    logoAsset: true,
  },
  {
    id: 'pg',
    col: 'headless',
    title: 'PostgreSQL + PostgREST',
    micro: 'RLS tận dòng',
    meta: 'Định mức phòng ban, đồ thị EKG & JSON-LD',
    kicker: 'Lõi dữ liệu · Tầng 1',
    proof: 'RLS 91% · JSON-LD',
    proofTone: '',
    desc: 'PostgreSQL 17 + PostgREST 12 thực thi Row-Level Security tận dòng theo claim JWT, tính định mức phòng ban theo thời gian thực và xuất đồ thị tổ chức EKG chuẩn JSON-LD.',
    docLink: '/adr/0010-ban-sao-so',
    docLabel: 'Đọc ADR 0010',
    tone: 'blue',
    iconSrc: postgresqlIcon,
  },
  {
    id: 'fl',
    col: 'headless',
    title: 'Flowable DMN + Ollama',
    micro: 'Qwen3 tại chỗ',
    meta: 'Luật quyết định cấp duyệt · AI không duyệt thay',
    kicker: 'Luật trước, AI sau · Tầng 1',
    proof: 'DMN 1.3 (2 lần)',
    proofTone: 'is-amber',
    desc: 'Flowable chạy BPMN 2.0 và bảng quy tắc DMN 1.3 quyết định điều kiện & cấp duyệt (chạy lại lần 2 trước khi phát hành PDF); Ollama qwen3:4b chạy tại chỗ chỉ gắn nhãn can-luu-y.',
    docLink: '/adr/0011-khung-ve-tap-con-bpmn',
    docLabel: 'Đọc ADR 0011',
    tone: 'amber',
    iconSrc: ollamaIcon,
    invertDark: true,
  },
  {
    id: 's3',
    col: 'headless',
    title: 'Sổ băm SHA-256 + SeaweedFS',
    micro: 'Chặn sửa/xóa',
    meta: 'Nhật ký quyết định · PDF có QR & check_anchors',
    kicker: 'Sổ kiểm toán bất biến · Tầng 1',
    proof: 'SHA-256 #114',
    proofTone: '',
    desc: 'Trigger PostgreSQL chặn UPDATE/DELETE/TRUNCATE trên sổ chỉ thêm; api.ghi_hop_den khóa nguyên văn căn cứ & chuỗi băm trong 1 giao dịch, SeaweedFS lưu PDF nhúng mã QR.',
    docLink: '/adr/0009-hop-den-quyet-dinh',
    docLabel: 'Đọc ADR 0009',
    tone: 'teal',
    iconSrc: hardDriveIcon,
    invertDark: true,
  },
]

const CLIENT_STATIONS = STATIONS.filter((s) => s.col === 'client')
const CORE_STATIONS = STATIONS.filter((s) => s.col === 'core')
const HEADLESS_STATIONS = STATIONS.filter((s) => s.col === 'headless')
const STATION_BY_ID = new Map<StationId, StationSpec>(STATIONS.map((s) => [s.id, s]))

const EDGES: EdgeSpec[] = [
  { from: 'nv', to: 'gw', color: '#2563eb', delay: 0.0 },
  { from: 'tp', to: 'gw', color: '#f5b301', delay: 0.36 },
  { from: 'qr', to: 'gw', color: '#0f766e', delay: 0.72 },
  { from: 'gw', to: 'bff', color: '#f5b301', delay: 1.0, vertical: true },
  { from: 'bff', to: 'pg', color: '#2563eb', delay: 1.45 },
  { from: 'bff', to: 'fl', color: '#f5b301', delay: 1.75 },
  { from: 'bff', to: 's3', color: '#0f766e', delay: 2.05 },
]

const CYCLE_MS = 3400
const SVG_NS = 'http://www.w3.org/2000/svg'

const secRef = ref<HTMLElement | null>(null)
const stageRef = ref<HTMLElement | null>(null)
const ringsParallaxRef = ref<SVGGElement | null>(null)
const ringOuterRef = ref<SVGGElement | null>(null)
const ringMidRef = ref<SVGGElement | null>(null)
const ringInnerRef = ref<SVGGElement | null>(null)
const edgeLinesRef = ref<SVGGElement | null>(null)
const edgePulsesRef = ref<SVGGElement | null>(null)
const edgePinsRef = ref<SVGGElement | null>(null)
const couplingRef = ref<HTMLElement | null>(null)
const popoverRef = ref<HTMLElement | null>(null)

const hoveredId = ref<StationId | null>(null)
const pinnedId = ref<StationId | null>(null)
const userPaused = ref(false)
const popStyle = ref<Record<string, string>>({})

const nodeEls = new Map<StationId, HTMLButtonElement>()

function setNodeEl(id: StationId, el: Element | ComponentPublicInstance | null) {
  if (el instanceof HTMLButtonElement) {
    nodeEls.set(id, el)
  } else {
    nodeEls.delete(id)
  }
}

const activeId = computed<StationId | null>(() => pinnedId.value ?? hoveredId.value)
const activeStation = computed<StationSpec | null>(() =>
  activeId.value ? (STATION_BY_ID.get(activeId.value) ?? null) : null,
)

function isConnected(id: StationId): boolean {
  const focus = activeId.value
  if (!focus) return true
  if (id === focus) return true
  return EDGES.some((e) => (e.from === focus && e.to === id) || (e.to === focus && e.from === id))
}

let renderedEdges: RenderedEdge[] = []
let hubCx = 632
let hubCy = 292
let cycleStart = 0
let prevTime = 0
let midAngle = 0
let innerAngle = 0
let targetPx = 0
let targetPy = 0
let px = 0
let py = 0
let rafId = 0
let inViewport = false
let reducedMotion = false
let finePointer = false
let resizeRaf = 0

let cleanupFn: (() => void) | null = null

function edgeActive(ed: EdgeSpec): boolean {
  const focus = activeId.value
  if (!focus) return true
  return ed.from === focus || ed.to === focus
}

function shouldAnimate(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  return (
    inViewport &&
    !document.hidden &&
    !userPaused.value &&
    !reducedMotion &&
    window.innerWidth >= 960
  )
}

function stopLoop() {
  if (rafId) {
    window.cancelAnimationFrame(rafId)
    rafId = 0
  }
}

function startLoop() {
  if (!shouldAnimate()) {
    stopLoop()
    renderStaticPulses()
    return
  }
  if (rafId) return
  prevTime = performance.now()
  rafId = window.requestAnimationFrame(tick)
}

function buildOrbitalRings(cx: number, cy: number) {
  const outerG = ringOuterRef.value
  const midG = ringMidRef.value
  const innerG = ringInnerRef.value
  if (!outerG || !midG || !innerG) return

  const rcy = cy + 44
  outerG.innerHTML = ''
  midG.innerHTML = ''
  innerG.innerHTML = ''

  const outerC = document.createElementNS(SVG_NS, 'circle')
  outerC.setAttribute('cx', cx.toFixed(1))
  outerC.setAttribute('cy', rcy.toFixed(1))
  outerC.setAttribute('r', '298')
  outerC.setAttribute('fill', 'none')
  outerC.setAttribute('stroke', 'var(--ops-ring-outer)')
  outerC.setAttribute('stroke-width', '1.2')
  outerG.appendChild(outerC)

  const midC = document.createElementNS(SVG_NS, 'circle')
  midC.setAttribute('cx', cx.toFixed(1))
  midC.setAttribute('cy', rcy.toFixed(1))
  midC.setAttribute('r', '222')
  midC.setAttribute('fill', 'none')
  midC.setAttribute('stroke', 'var(--ops-ring-blue)')
  midC.setAttribute('stroke-width', '1.25')
  midC.setAttribute('stroke-dasharray', '3 6')
  midG.appendChild(midC)

  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180
    const len = deg % 45 === 0 ? 8 : 4
    const t = document.createElementNS(SVG_NS, 'line')
    t.setAttribute('x1', (cx + Math.cos(rad) * (222 - len)).toFixed(1))
    t.setAttribute('y1', (rcy + Math.sin(rad) * (222 - len)).toFixed(1))
    t.setAttribute('x2', (cx + Math.cos(rad) * 222).toFixed(1))
    t.setAttribute('y2', (rcy + Math.sin(rad) * 222).toFixed(1))
    t.setAttribute('stroke', 'var(--ops-ring-blue)')
    t.setAttribute('stroke-width', deg % 45 === 0 ? '1.4' : '1')
    midG.appendChild(t)
  }

  for (const deg of [32, 212]) {
    const rad = (deg * Math.PI) / 180
    const b = document.createElementNS(SVG_NS, 'circle')
    b.setAttribute('cx', (cx + Math.cos(rad) * 222).toFixed(1))
    b.setAttribute('cy', (rcy + Math.sin(rad) * 222).toFixed(1))
    b.setAttribute('r', '3.5')
    b.setAttribute('fill', '#2563eb')
    midG.appendChild(b)
  }

  const innerC = document.createElementNS(SVG_NS, 'circle')
  innerC.setAttribute('cx', cx.toFixed(1))
  innerC.setAttribute('cy', rcy.toFixed(1))
  innerC.setAttribute('r', '148')
  innerC.setAttribute('fill', 'none')
  innerC.setAttribute('stroke', 'var(--ops-ring-brass)')
  innerC.setAttribute('stroke-width', '1.4')
  innerC.setAttribute('stroke-dasharray', '6 7')
  innerG.appendChild(innerC)

  for (let deg = 0; deg < 360; deg += 30) {
    const rad = (deg * Math.PI) / 180
    const t = document.createElementNS(SVG_NS, 'line')
    t.setAttribute('x1', (cx + Math.cos(rad) * 142).toFixed(1))
    t.setAttribute('y1', (rcy + Math.sin(rad) * 142).toFixed(1))
    t.setAttribute('x2', (cx + Math.cos(rad) * 148).toFixed(1))
    t.setAttribute('y2', (rcy + Math.sin(rad) * 148).toFixed(1))
    t.setAttribute('stroke', 'var(--ops-ring-brass)')
    t.setAttribute('stroke-width', '1.3')
    innerG.appendChild(t)
  }

  for (const deg of [125, 305]) {
    const rad = (deg * Math.PI) / 180
    const b = document.createElementNS(SVG_NS, 'circle')
    b.setAttribute('cx', (cx + Math.cos(rad) * 148).toFixed(1))
    b.setAttribute('cy', (rcy + Math.sin(rad) * 148).toFixed(1))
    b.setAttribute('r', '3.8')
    b.setAttribute('fill', '#f5b301')
    innerG.appendChild(b)
  }

  hubCx = cx
  hubCy = rcy
}

function elbowPath(x1: number, y1: number, x2: number, y2: number, vertical?: boolean): string {
  if (vertical) return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`
  const mx = (x1 + x2) / 2
  const dy = y2 - y1
  const r = Math.min(16, Math.abs(dy) / 2, Math.abs(mx - x1))
  if (Math.abs(dy) < 2) {
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`
  }
  const sy = dy > 0 ? 1 : -1
  return [
    `M ${x1.toFixed(1)} ${y1.toFixed(1)}`,
    `L ${(mx - r).toFixed(1)} ${y1.toFixed(1)}`,
    `Q ${mx.toFixed(1)} ${y1.toFixed(1)} ${mx.toFixed(1)} ${(y1 + sy * r).toFixed(1)}`,
    `L ${mx.toFixed(1)} ${(y2 - sy * r).toFixed(1)}`,
    `Q ${mx.toFixed(1)} ${y2.toFixed(1)} ${(mx + r).toFixed(1)} ${y2.toFixed(1)}`,
    `L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
  ].join(' ')
}

function positionPopover() {
  const stageEl = stageRef.value
  const popEl = popoverRef.value
  const focus = activeId.value
  if (!stageEl || !popEl || !focus || window.innerWidth < 960) {
    popStyle.value = {}
    return
  }
  const nodeEl = nodeEls.get(focus)
  if (!nodeEl) return

  const sr = stageEl.getBoundingClientRect()
  const nr = nodeEl.getBoundingClientRect()
  const popW = popEl.offsetWidth || 320
  const popH = popEl.offsetHeight || 152

  let left = nr.left - sr.left + nr.width / 2 - popW / 2
  left = Math.max(8, Math.min(sr.width - popW - 8, left))

  const spaceAbove = nr.top - 78
  const top = spaceAbove >= popH + 14 ? nr.top - sr.top - popH - 12 : nr.bottom - sr.top + 12

  popStyle.value = {
    left: `${left.toFixed(1)}px`,
    top: `${top.toFixed(1)}px`,
  }
}

function applyEdgeStyles() {
  const focus = activeId.value
  for (const r of renderedEdges) {
    const act = edgeActive(r.ed)
    r.basePath.setAttribute('stroke', act ? r.ed.color : 'var(--ops-wire)')
    r.basePath.setAttribute('stroke-opacity', focus ? (act ? '0.62' : '0.18') : '0.42')
    r.pinStart.setAttribute('stroke', act ? r.ed.color : 'var(--ops-wire)')
    r.pinEnd.setAttribute('stroke', act ? r.ed.color : 'var(--ops-wire)')
    if (!act) {
      r.cometPath.style.opacity = '0'
      r.headHalo.style.opacity = '0'
      r.headDot.style.opacity = '0'
      r.headCore.style.opacity = '0'
    }
  }
  void nextTick(() => positionPopover())
  if (!shouldAnimate()) renderStaticPulses()
}

function renderStaticPulses() {
  for (const r of renderedEdges) {
    if (!edgeActive(r.ed)) continue
    const tail = Math.min(62, r.totalLen * 0.44)
    const dist = r.totalLen * 0.62
    r.cometPath.setAttribute('stroke-dasharray', `${tail} ${r.totalLen + tail}`)
    r.cometPath.style.strokeDashoffset = String(r.totalLen - dist)
    r.cometPath.style.opacity = '0.92'
    const pt = r.basePath.getPointAtLength(dist)
    for (const c of [r.headHalo, r.headDot, r.headCore]) {
      c.setAttribute('cx', pt.x.toFixed(1))
      c.setAttribute('cy', pt.y.toFixed(1))
    }
    r.headHalo.style.opacity = '0.3'
    r.headDot.style.opacity = '1'
    r.headCore.style.opacity = '1'
  }
}

function buildEdges() {
  const stageEl = stageRef.value
  const linesG = edgeLinesRef.value
  const pulsesG = edgePulsesRef.value
  const pinsG = edgePinsRef.value
  if (!stageEl || !linesG || !pulsesG || !pinsG) return

  linesG.innerHTML = ''
  pulsesG.innerHTML = ''
  pinsG.innerHTML = ''
  renderedEdges = []

  if (window.innerWidth < 960) {
    stopLoop()
    applyEdgeStyles()
    return
  }

  const sr = stageEl.getBoundingClientRect()
  if (sr.width < 100) return

  for (const ed of EDGES) {
    const fromEl = nodeEls.get(ed.from)
    const toEl = nodeEls.get(ed.to)
    if (!fromEl || !toEl) continue

    const fr = fromEl.getBoundingClientRect()
    const tr = toEl.getBoundingClientRect()

    let x1: number
    let y1: number
    let x2: number
    let y2: number
    if (ed.vertical) {
      x1 = fr.left - sr.left + fr.width / 2
      y1 = fr.bottom - sr.top
      x2 = tr.left - sr.left + tr.width / 2
      y2 = tr.top - sr.top
      const midY = (y1 + y2) / 2
      if (couplingRef.value) {
        couplingRef.value.style.left = `${x1.toFixed(1)}px`
        couplingRef.value.style.top = `${midY.toFixed(1)}px`
      }
      buildOrbitalRings(x1, midY)
    } else {
      x1 = fr.right - sr.left
      y1 = fr.top - sr.top + fr.height / 2
      x2 = tr.left - sr.left
      y2 = tr.top - sr.top + tr.height / 2
    }

    const d = elbowPath(x1, y1, x2, y2, ed.vertical)

    const basePath = document.createElementNS(SVG_NS, 'path')
    basePath.setAttribute('d', d)
    basePath.setAttribute('fill', 'none')
    basePath.setAttribute('stroke', 'var(--ops-wire)')
    basePath.setAttribute('stroke-width', '2.1')
    basePath.setAttribute('stroke-linecap', 'round')
    linesG.appendChild(basePath)

    const cometPath = document.createElementNS(SVG_NS, 'path')
    cometPath.setAttribute('d', d)
    cometPath.setAttribute('fill', 'none')
    cometPath.setAttribute('stroke', ed.color)
    cometPath.setAttribute('stroke-width', '3.5')
    cometPath.setAttribute('stroke-linecap', 'round')
    cometPath.setAttribute('filter', 'url(#pfOpsGlow)')
    cometPath.style.opacity = '0'
    pulsesG.appendChild(cometPath)

    const headHalo = document.createElementNS(SVG_NS, 'circle')
    headHalo.setAttribute('r', '7')
    headHalo.setAttribute('fill', ed.color)
    headHalo.style.opacity = '0'
    pulsesG.appendChild(headHalo)

    const headDot = document.createElementNS(SVG_NS, 'circle')
    headDot.setAttribute('r', '4.2')
    headDot.setAttribute('fill', ed.color)
    headDot.style.opacity = '0'
    pulsesG.appendChild(headDot)

    const headCore = document.createElementNS(SVG_NS, 'circle')
    headCore.setAttribute('r', '1.8')
    headCore.setAttribute('fill', '#ffffff')
    headCore.style.opacity = '0'
    pulsesG.appendChild(headCore)

    const pinStart = document.createElementNS(SVG_NS, 'circle')
    pinStart.setAttribute('cx', x1.toFixed(1))
    pinStart.setAttribute('cy', y1.toFixed(1))
    pinStart.setAttribute('r', '4.2')
    pinStart.setAttribute('fill', 'var(--pf-surface)')
    pinStart.setAttribute('stroke', 'var(--ops-wire)')
    pinStart.setAttribute('stroke-width', '2')
    pinsG.appendChild(pinStart)

    const pinEnd = document.createElementNS(SVG_NS, 'circle')
    pinEnd.setAttribute('cx', x2.toFixed(1))
    pinEnd.setAttribute('cy', y2.toFixed(1))
    pinEnd.setAttribute('r', '4.2')
    pinEnd.setAttribute('fill', 'var(--pf-surface)')
    pinEnd.setAttribute('stroke', 'var(--ops-wire)')
    pinEnd.setAttribute('stroke-width', '2')
    pinsG.appendChild(pinEnd)

    renderedEdges.push({
      ed,
      basePath,
      cometPath,
      headHalo,
      headDot,
      headCore,
      pinStart,
      pinEnd,
      totalLen: basePath.getTotalLength(),
    })
  }

  applyEdgeStyles()
  startLoop()
}

function tick(now: number) {
  rafId = 0
  if (!shouldAnimate()) {
    renderStaticPulses()
    return
  }

  const dt = Math.min(0.05, (now - prevTime) / 1000)
  prevTime = now

  midAngle = (midAngle + 7.5 * dt) % 360
  innerAngle = (innerAngle - 10.5 * dt + 360) % 360
  px += (targetPx - px) * 0.08
  py += (targetPy - py) * 0.08

  ringsParallaxRef.value?.setAttribute('transform', `translate(${px.toFixed(2)}, ${py.toFixed(2)})`)
  ringMidRef.value?.setAttribute(
    'transform',
    `rotate(${midAngle.toFixed(2)} ${hubCx.toFixed(1)} ${hubCy.toFixed(1)})`,
  )
  ringInnerRef.value?.setAttribute(
    'transform',
    `rotate(${innerAngle.toFixed(2)} ${hubCx.toFixed(1)} ${hubCy.toFixed(1)})`,
  )

  const focus = activeId.value
  const elapsed = ((now - cycleStart) % CYCLE_MS) / 1000

  for (const r of renderedEdges) {
    if (!edgeActive(r.ed)) continue
    const durS = focus ? 0.82 : 1.08
    const startS = focus ? r.ed.delay % 0.7 : r.ed.delay
    const local = elapsed - startS

    if (local < 0 || local > durS) {
      r.cometPath.style.opacity = '0'
      r.headHalo.style.opacity = '0'
      r.headDot.style.opacity = '0'
      r.headCore.style.opacity = '0'
      continue
    }

    const rawT = local / durS
    const easeT = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2
    const dist = Math.min(r.totalLen, Math.max(0.5, easeT * r.totalLen))
    const fade = rawT < 0.12 ? rawT / 0.12 : rawT > 0.85 ? (1 - rawT) / 0.15 : 1

    const tail = Math.min(68, r.totalLen * 0.46)
    r.cometPath.setAttribute('stroke-dasharray', `${tail} ${r.totalLen + tail}`)
    r.cometPath.style.strokeDashoffset = String(r.totalLen - dist)
    r.cometPath.style.opacity = (0.95 * fade).toFixed(2)

    const pt = r.basePath.getPointAtLength(dist)
    for (const c of [r.headHalo, r.headDot, r.headCore]) {
      c.setAttribute('cx', pt.x.toFixed(1))
      c.setAttribute('cy', pt.y.toFixed(1))
    }
    r.headHalo.style.opacity = (0.34 * fade).toFixed(2)
    r.headDot.style.opacity = fade.toFixed(2)
    r.headCore.style.opacity = fade.toFixed(2)
  }

  rafId = window.requestAnimationFrame(tick)
}

function togglePause() {
  userPaused.value = !userPaused.value
  if (!userPaused.value) {
    cycleStart = performance.now()
    prevTime = performance.now()
  }
  startLoop()
}

function onNodeEnter(id: StationId) {
  if (pinnedId.value) return
  hoveredId.value = id
  applyEdgeStyles()
}

function onNodeLeave(id: StationId, e: PointerEvent | MouseEvent) {
  const target = e.currentTarget
  if (target instanceof HTMLElement) {
    target.style.transform = ''
  }
  if (pinnedId.value) return
  if (hoveredId.value === id) {
    hoveredId.value = null
    applyEdgeStyles()
  }
}

function onNodeMove(e: PointerEvent) {
  if (!finePointer || reducedMotion || window.innerWidth < 960) return
  const target = e.currentTarget
  if (!(target instanceof HTMLElement)) return
  const nr = target.getBoundingClientRect()
  const dx = (e.clientX - nr.left) / nr.width - 0.5
  const dy = (e.clientY - nr.top) / nr.height - 0.5
  target.style.transform = `perspective(900px) rotateY(${(dx * 5.5).toFixed(2)}deg) rotateX(${(-dy * 5.5).toFixed(2)}deg) translateY(-2px)`
}

function onNodeClick(id: StationId) {
  pinnedId.value = pinnedId.value === id ? null : id
  hoveredId.value = pinnedId.value
  applyEdgeStyles()
}

function onSecPointerMove(e: PointerEvent) {
  if (!finePointer || reducedMotion || !secRef.value) return
  const r = secRef.value.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return
  const nx = ((e.clientX - r.left) / r.width - 0.5) * 2
  const ny = ((e.clientY - r.top) / r.height - 0.5) * 2
  targetPx = -nx * 9
  targetPy = -ny * 7
}

function onSecPointerLeave() {
  targetPx = 0
  targetPy = 0
}

function scheduleRebuild() {
  if (resizeRaf) window.cancelAnimationFrame(resizeRaf)
  resizeRaf = window.requestAnimationFrame(() => {
    resizeRaf = 0
    buildEdges()
  })
}

onMounted(() => {
  reducedMotion = prefersReducedMotion()
  userPaused.value = reducedMotion
  finePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  cycleStart = performance.now()
  prevTime = cycleStart

  const onDocClick = (e: MouseEvent) => {
    if (!pinnedId.value) return
    const target = e.target
    if (
      target instanceof Element &&
      !target.closest('.pf-ops-node') &&
      !target.closest('.pf-ops-popover')
    ) {
      pinnedId.value = null
      hoveredId.value = null
      applyEdgeStyles()
    }
  }

  const onDocKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && pinnedId.value) {
      pinnedId.value = null
      hoveredId.value = null
      applyEdgeStyles()
    }
  }

  const onVisibilityChange = () => {
    if (document.hidden) {
      stopLoop()
    } else {
      cycleStart = performance.now()
      prevTime = cycleStart
      startLoop()
    }
  }

  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onDocKeydown)
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('resize', scheduleRebuild, { passive: true })

  let ro: ResizeObserver | null = null
  if (typeof ResizeObserver !== 'undefined' && stageRef.value) {
    ro = new ResizeObserver(scheduleRebuild)
    ro.observe(stageRef.value)
  }

  let io: IntersectionObserver | null = null
  if (typeof IntersectionObserver !== 'undefined' && secRef.value) {
    io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        inViewport = entry.isIntersecting
        if (inViewport) {
          cycleStart = performance.now()
          prevTime = cycleStart
        }
        startLoop()
      },
      { threshold: 0.06 },
    )
    io.observe(secRef.value)
  } else {
    inViewport = true
  }

  void nextTick(() => {
    buildEdges()
    document.fonts?.ready.then(scheduleRebuild)
  })

  cleanupFn = () => {
    stopLoop()
    if (resizeRaf) {
      window.cancelAnimationFrame(resizeRaf)
      resizeRaf = 0
    }
    ro?.disconnect()
    io?.disconnect()
    document.removeEventListener('click', onDocClick)
    document.removeEventListener('keydown', onDocKeydown)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('resize', scheduleRebuild)
  }
})

onBeforeUnmount(() => {
  cleanupFn?.()
  cleanupFn = null
})
</script>

<template>
  <section
    id="man-hinh"
    ref="secRef"
    class="pf-sec pf-ops"
    aria-labelledby="pf-ops-h2"
    @pointermove="onSecPointerMove"
    @pointerleave="onSecPointerLeave"
  >
    <div class="pf-ops-wrap">
      <div class="pf-ops-head">
        <div class="pf-ops-eyebrow">
          <span class="pf-ops-eyebrow-dot" aria-hidden="true" />
          <span>VẬN HÀNH THỰC TẾ · KIẾN TRÚC 3 TẦNG ZERO-TRUST</span>
        </div>
        <h2 id="pf-ops-h2" class="pf-ops-h2">Ba tầng vận hành qua một khớp nối Zero-Trust</h2>
        <p class="pf-ops-lede">
          Rê hoặc chạm vào từng trạm để soi đường truyền gói tin, cơ chế tách danh tính JWT và sổ
          băm SHA-256 bất biến.
        </p>
      </div>

      <div ref="stageRef" class="pf-ops-stage" data-visual>
        <button
          id="opsPauseBtn"
          type="button"
          class="pf-ops-pause"
          :aria-pressed="userPaused"
          aria-label="Tạm dừng chuyển động"
          title="Tạm dừng / tiếp tục xung &amp; quỹ đạo"
          @click="togglePause"
        >
          <svg
            v-if="userPaused"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <polygon points="7 4 19 12 7 20 7 4" />
          </svg>
          <svg
            v-else
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="6" y="4" width="4" height="16" rx="1" />
            <rect x="14" y="4" width="4" height="16" rx="1" />
          </svg>
        </button>

        <!-- Layer z=1: Concentric Rotating Planetary Orbital Rings -->
        <svg class="pf-ops-rings-svg" aria-hidden="true">
          <g id="ringsParallax" ref="ringsParallaxRef">
            <g ref="ringOuterRef" />
            <g ref="ringMidRef" />
            <g ref="ringInnerRef" />
          </g>
        </svg>

        <!-- Layer z=2: Conduit Tracks & Glowing Comets -->
        <svg class="pf-ops-svg" aria-hidden="true">
          <defs>
            <filter id="pfOpsGlow" x="-45%" y="-45%" width="190%" height="190%">
              <feGaussianBlur stdDeviation="3.1" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <g id="edgeLines" ref="edgeLinesRef" />
          <g ref="edgePulsesRef" />
        </svg>

        <!-- Layer z=4: Machined Port Sockets -->
        <svg class="pf-ops-overlay-svg" aria-hidden="true">
          <g id="edgePins" ref="edgePinsRef" />
        </svg>

        <!-- Layer z=5: Luminous Champagne-Brass Coupling Pill -->
        <div ref="couplingRef" class="pf-ops-coupling" aria-hidden="true">
          TÁCH TOKEN · ZERO-TRUST
        </div>

        <!-- Layer z=3: Open 3-Column Scaled-Up System -->
        <div class="pf-ops-grid">
          <!-- Col 1: Clients -->
          <div class="pf-ops-col">
            <div class="pf-ops-col-label">Lớp giao tiếp</div>
            <button
              v-for="st in CLIENT_STATIONS"
              :key="st.id"
              :ref="(el) => setNodeEl(st.id, el)"
              type="button"
              class="pf-ops-node"
              :class="{
                'is-accent-amber': st.tone === 'amber',
                'is-accent-teal': st.tone === 'teal',
                'is-active': activeId === st.id,
                'is-dim': !isConnected(st.id),
              }"
              :data-id="st.id"
              @mouseenter="onNodeEnter(st.id)"
              @mouseleave="(e) => onNodeLeave(st.id, e)"
              @pointermove="onNodeMove"
              @click.stop="onNodeClick(st.id)"
            >
              <span class="pf-ops-ic" :class="`ic-${st.tone}`" aria-hidden="true">
                <svg
                  v-if="st.svgKind === 'user'"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="m16 11 2 2 4-4" />
                </svg>
                <svg
                  v-else-if="st.svgKind === 'shield'"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <svg
                  v-else
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <path d="M14 14h3v3h-3zm4 4h3v3h-3zm-4 3h2" />
                </svg>
              </span>
              <span class="pf-ops-body">
                <span class="pf-ops-top">
                  <span class="pf-ops-title">{{ st.title }}</span>
                  <span class="pf-ops-micro">{{ st.micro }}</span>
                </span>
                <span class="pf-ops-meta">{{ st.meta }}</span>
              </span>
            </button>
          </div>

          <div class="pf-ops-mobile-sep" aria-hidden="true">↓ Khớp nối Zero-Trust &amp; BFF ↓</div>

          <!-- Col 2: Crystal-Light Zero-Trust Hub -->
          <div class="pf-ops-col pf-ops-col-core">
            <div class="pf-ops-col-label">Khớp nối Zero-Trust (Tầng 2)</div>
            <button
              v-for="st in CORE_STATIONS"
              :key="st.id"
              :ref="(el) => setNodeEl(st.id, el)"
              type="button"
              class="pf-ops-node pf-ops-hub"
              :class="{
                'is-accent-amber': st.tone === 'amber',
                'is-active': activeId === st.id,
                'is-dim': !isConnected(st.id),
              }"
              :data-id="st.id"
              @mouseenter="onNodeEnter(st.id)"
              @mouseleave="(e) => onNodeLeave(st.id, e)"
              @pointermove="onNodeMove"
              @click.stop="onNodeClick(st.id)"
            >
              <span class="pf-ops-ic" :class="`ic-${st.tone}`" aria-hidden="true">
                <img
                  :src="st.logoAsset ? withBase('/logo.svg') : st.iconSrc"
                  alt=""
                  width="22"
                  height="22"
                />
              </span>
              <span class="pf-ops-body">
                <span class="pf-ops-top">
                  <span class="pf-ops-title">{{ st.title }}</span>
                  <span class="pf-ops-micro">{{ st.micro }}</span>
                </span>
                <span class="pf-ops-meta">{{ st.meta }}</span>
              </span>
            </button>
          </div>

          <div class="pf-ops-mobile-sep" aria-hidden="true">↓ Tầng 1 · Lõi nguồn mở Headless ↓</div>

          <!-- Col 3: Tier 1 Headless Core -->
          <div class="pf-ops-col">
            <div class="pf-ops-col-label">Tầng 1 · Lõi nguồn mở Headless</div>
            <button
              v-for="st in HEADLESS_STATIONS"
              :key="st.id"
              :ref="(el) => setNodeEl(st.id, el)"
              type="button"
              class="pf-ops-node"
              :class="{
                'is-accent-amber': st.tone === 'amber',
                'is-accent-teal': st.tone === 'teal',
                'is-active': activeId === st.id,
                'is-dim': !isConnected(st.id),
              }"
              :data-id="st.id"
              @mouseenter="onNodeEnter(st.id)"
              @mouseleave="(e) => onNodeLeave(st.id, e)"
              @pointermove="onNodeMove"
              @click.stop="onNodeClick(st.id)"
            >
              <span class="pf-ops-ic" :class="`ic-${st.tone}`" aria-hidden="true">
                <img
                  :src="st.iconSrc"
                  :class="{ 'inv-dark': st.invertDark }"
                  alt=""
                  width="22"
                  height="22"
                />
              </span>
              <span class="pf-ops-body">
                <span class="pf-ops-top">
                  <span class="pf-ops-title">{{ st.title }}</span>
                  <span class="pf-ops-micro">{{ st.micro }}</span>
                </span>
                <span class="pf-ops-meta">{{ st.meta }}</span>
              </span>
            </button>
          </div>
        </div>

        <!-- Hero-Style Floating Glass Popover -->
        <div
          id="nodePopover"
          ref="popoverRef"
          class="pf-ops-popover"
          :class="{ 'is-open': Boolean(activeStation), 'is-pinned': Boolean(pinnedId) }"
          :style="popStyle"
          role="status"
          aria-live="polite"
          :aria-hidden="activeStation ? 'false' : 'true'"
        >
          <template v-if="activeStation">
            <div class="pf-pop-top">
              <span class="pf-pop-kicker">{{ activeStation.kicker }}</span>
              <span class="pf-pop-proof" :class="activeStation.proofTone">
                {{ activeStation.proof }}
              </span>
            </div>
            <h3 class="pf-pop-title">{{ activeStation.title }}</h3>
            <p class="pf-pop-desc">{{ activeStation.desc }}</p>
            <a
              v-if="pinnedId"
              :href="withBase(activeStation.docLink)"
              class="pf-pop-link"
            >
              {{ activeStation.docLabel }} →
            </a>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pf-ops {
  --ops-glass: rgba(255, 255, 255, 0.86);
  --ops-glass-strong: rgba(255, 255, 255, 0.96);
  --ops-wire: #b9cce4;
  --ops-ring-blue: rgba(37, 99, 235, 0.22);
  --ops-ring-brass: rgba(217, 146, 4, 0.34);
  --ops-ring-outer: rgba(37, 99, 235, 0.11);
  --ops-hub-bg: linear-gradient(
    155deg,
    rgba(255, 255, 255, 0.97) 0%,
    rgba(238, 245, 255, 0.94) 68%,
    rgba(254, 249, 231, 0.92) 100%
  );
  --ops-hub-border: rgba(37, 99, 235, 0.38);
  --ops-hub-amber-border: rgba(217, 146, 4, 0.45);
  --ops-hub-shadow:
    inset 0 1px 0 #ffffff,
    0 0 0 4px rgba(37, 99, 235, 0.055),
    0 18px 38px -16px rgba(37, 99, 235, 0.2);
  --ops-hub-amber-shadow:
    inset 0 1px 0 #ffffff,
    0 0 0 4px rgba(245, 179, 1, 0.065),
    0 18px 38px -16px rgba(217, 146, 4, 0.2);
  --ops-micro-hub-bg: #fef8e1;
  --ops-micro-hub-border: rgba(245, 179, 1, 0.48);
  --ops-micro-hub-fg: #8a5a00;
  --ops-node-shadow: 0 14px 34px -16px rgba(11, 19, 36, 0.15), 0 2px 6px rgba(11, 19, 36, 0.05);
  --ops-node-hover:
    0 22px 44px -16px rgba(29, 78, 216, 0.26), 0 4px 12px rgba(11, 19, 36, 0.08);
  --ops-ease: cubic-bezier(0.22, 1, 0.36, 1);

  position: relative;
  overflow-x: clip;
  background-color: var(--pf-bg);
  background-image:
    radial-gradient(760px 440px at 50% 58%, rgba(37, 99, 235, 0.105), transparent 72%),
    radial-gradient(460px 300px at 50% 58%, rgba(245, 179, 1, 0.085), transparent 70%),
    linear-gradient(90deg, var(--pf-ledger-line) 1px, transparent 1px),
    linear-gradient(var(--pf-ledger-line) 1px, transparent 1px);
  background-size: auto, auto, 28px 28px, 28px 28px;
}

.pf-ops-wrap {
  max-width: 1320px;
  width: 100%;
  margin: 0 auto;
  padding: 0 28px;
}

.pf-ops-head {
  text-align: center;
  max-width: 780px;
  margin: 0 auto 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.pf-ops-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 5px 14px;
  border-radius: 8px;
  border: 1px solid var(--pf-border);
  background: var(--ops-glass-strong);
  box-shadow: 0 2px 10px rgba(11, 19, 36, 0.04);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--pf-brand-deep);
  margin-bottom: 10px;
}

.pf-ops-eyebrow-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--pf-green);
  box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.18);
}

.pf-ops-h2 {
  margin: 0;
  font-family: 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(25px, 2.85vw, 38px);
  font-weight: 800;
  letter-spacing: -0.032em;
  line-height: 1.12;
  color: var(--pf-ink);
  text-wrap: balance;
}

.pf-ops-lede {
  margin: 8px 0 0;
  font-size: 14.5px;
  line-height: 1.54;
  color: var(--pf-slate);
  max-width: 64ch;
}

/* Open Frameless Planetary Stage */
.pf-ops-stage {
  position: relative;
  width: 100%;
  padding: 28px 0 32px;
}

@media (min-width: 1024px) {
  .pf-ops-stage {
    min-height: 486px;
    display: flex;
    align-items: center;
  }
}

.pf-ops-pause {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 25;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid var(--pf-border);
  background: var(--ops-glass-strong);
  backdrop-filter: blur(10px);
  color: var(--pf-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow: 0 6px 18px -8px rgba(11, 19, 36, 0.18);
  transition:
    transform 150ms var(--ops-ease),
    border-color 150ms ease,
    color 150ms ease;
}

.pf-ops-pause:hover {
  border-color: var(--pf-brand);
  color: var(--pf-brand-deep);
  transform: scale(1.06);
}

.pf-ops-pause[aria-pressed='true'] {
  border-color: var(--pf-amber);
  color: var(--pf-amber-ink);
}

.pf-ops-rings-svg {
  position: absolute;
  inset: -44px 0;
  width: 100%;
  height: calc(100% + 88px);
  pointer-events: none;
  z-index: 1;
  overflow: visible;
}

.pf-ops-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 2;
  overflow: visible;
}

.pf-ops-overlay-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 4;
  overflow: visible;
}

.pf-ops-grid {
  position: relative;
  z-index: 3;
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 0.96fr) minmax(0, 1.08fr) minmax(0, 1.04fr);
  gap: 84px;
  align-items: center;
}

@media (max-width: 1220px) {
  .pf-ops-grid {
    gap: 48px;
  }
}

.pf-ops-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.pf-ops-col-core {
  gap: 48px;
  position: relative;
}

.pf-ops-col-label {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: var(--pf-muted);
  padding-left: 4px;
}

.pf-ops-col-core .pf-ops-col-label {
  margin-bottom: -30px;
  color: var(--pf-brand-deep);
}

/* Tactile Frosted Glass Station Nodes */
.pf-ops-node {
  position: relative;
  width: 100%;
  text-align: left;
  padding: 15px 18px;
  border-radius: 15px;
  border: 1.5px solid var(--pf-border);
  background: var(--ops-glass);
  backdrop-filter: blur(12px);
  color: var(--pf-ink);
  font-family: inherit;
  cursor: pointer;
  display: flex;
  align-items: flex-start;
  gap: 13px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), var(--ops-node-shadow);
  transform-style: preserve-3d;
  transition:
    transform 180ms var(--ops-ease),
    border-color 180ms ease,
    box-shadow 180ms ease,
    opacity 200ms ease;
}

.pf-ops-node:hover,
.pf-ops-node:focus-visible {
  border-color: var(--pf-brand);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.95), var(--ops-node-hover);
  outline: none;
}

.pf-ops-node.is-active {
  border-color: var(--pf-brand);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.18), var(--ops-node-hover);
}

.pf-ops-node.is-accent-amber.is-active {
  border-color: var(--pf-amber);
  box-shadow: 0 0 0 3px rgba(245, 179, 1, 0.24), var(--ops-node-hover);
}

.pf-ops-node.is-accent-teal.is-active {
  border-color: var(--pf-green);
  box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.22), var(--ops-node-hover);
}

.pf-ops-node.is-dim {
  opacity: 0.36;
}

/* Central Crystal-Cobalt & Champagne-Brass Dual-Gate Hub Cards */
.pf-ops-hub {
  padding: 18px 20px;
  border-radius: 16px;
  border: 1.5px solid var(--ops-hub-border);
  background: var(--ops-hub-bg);
  color: var(--pf-ink);
  box-shadow: var(--ops-hub-shadow);
}

.pf-ops-hub.is-accent-amber {
  border-color: var(--ops-hub-amber-border);
  box-shadow: var(--ops-hub-amber-shadow);
}

.pf-ops-hub:hover,
.pf-ops-hub.is-active {
  border-color: var(--pf-brand);
  box-shadow:
    inset 0 1px 0 #ffffff,
    0 0 0 4px rgba(37, 99, 235, 0.14),
    0 22px 44px -14px rgba(37, 99, 235, 0.26);
}

.pf-ops-hub.is-accent-amber:hover,
.pf-ops-hub.is-accent-amber.is-active {
  border-color: var(--pf-amber);
  box-shadow:
    inset 0 1px 0 #ffffff,
    0 0 0 4px rgba(245, 179, 1, 0.18),
    0 22px 44px -14px rgba(217, 146, 4, 0.28);
}

.pf-ops-hub .pf-ops-meta {
  color: var(--pf-slate);
}

.pf-ops-hub .pf-ops-micro {
  background: var(--ops-micro-hub-bg);
  border-color: var(--ops-micro-hub-border);
  color: var(--ops-micro-hub-fg);
}

.pf-ops-ic {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  border: 1px solid var(--pf-border);
  background: var(--pf-bg);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.75);
}

.pf-ops-ic.ic-blue {
  background: var(--pf-ic-blue-bg);
  border-color: rgba(37, 99, 235, 0.26);
  color: var(--pf-ic-blue-fg);
}

.pf-ops-ic.ic-amber {
  background: var(--pf-ic-amber-bg);
  border-color: rgba(245, 179, 1, 0.38);
  color: var(--pf-ic-amber-fg);
}

.pf-ops-ic.ic-teal {
  background: var(--pf-ic-green-bg);
  border-color: rgba(15, 118, 110, 0.28);
  color: var(--pf-ic-green-fg);
}

.pf-ops-ic img {
  width: 22px;
  height: 22px;
  object-fit: contain;
  display: block;
}

.pf-ops-ic svg {
  width: 21px;
  height: 21px;
  display: block;
}

.pf-ops-body {
  min-width: 0;
  flex: 1;
}

.pf-ops-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pf-ops-title {
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -0.018em;
  line-height: 1.24;
  color: var(--pf-ink);
}

.pf-ops-micro {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--pf-bg);
  border: 1px solid var(--pf-border);
  color: var(--pf-brand-deep);
  white-space: nowrap;
  flex-shrink: 0;
}

.pf-ops-meta {
  display: block;
  margin-top: 5px;
  font-size: 12.8px;
  line-height: 1.44;
  color: var(--pf-muted);
}

/* Luminous Champagne-Brass Coupling Pill */
.pf-ops-coupling {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 5;
  pointer-events: none;
  padding: 5px 15px;
  border-radius: 999px;
  background: linear-gradient(90deg, #fffbeb 0%, #fef08a 50%, #fde68a 100%);
  border: 1.5px solid #f5b301;
  color: #784b00;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: 0.05em;
  box-shadow: inset 0 1px 0 #ffffff, 0 6px 16px rgba(245, 179, 1, 0.26);
  white-space: nowrap;
}

/* Hero-Style Floating Glass Popover */
.pf-ops-popover {
  position: absolute;
  z-index: 30;
  width: 320px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid var(--pf-border);
  background: var(--ops-glass-strong);
  backdrop-filter: blur(14px);
  box-shadow:
    0 22px 46px -14px rgba(11, 19, 36, 0.24),
    0 4px 12px rgba(11, 19, 36, 0.08);
  pointer-events: none;
  opacity: 0;
  transform: translateY(6px) scale(0.98);
  transition:
    opacity 170ms ease,
    transform 180ms var(--ops-ease);
}

.pf-ops-popover.is-open {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.pf-ops-popover.is-pinned {
  pointer-events: auto;
}

.pf-pop-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.pf-pop-kicker {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--pf-brand-deep);
}

.pf-pop-proof {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(15, 118, 110, 0.12);
  color: var(--pf-green);
  white-space: nowrap;
}

.pf-pop-proof.is-amber {
  background: rgba(245, 179, 1, 0.18);
  color: var(--pf-amber-ink);
}

.pf-pop-proof.is-red {
  background: rgba(220, 38, 38, 0.14);
  color: var(--pf-red);
}

.pf-pop-title {
  margin: 0 0 5px;
  font-size: 14.5px;
  font-weight: 800;
  color: var(--pf-ink);
}

.pf-pop-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--pf-slate);
}

.pf-pop-link {
  display: inline-flex;
  align-items: center;
  margin-top: 9px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--pf-brand-deep);
}

.pf-pop-link:hover {
  text-decoration: underline;
}

.pf-ops-mobile-sep {
  display: none;
  align-items: center;
  justify-content: center;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--pf-brand-deep);
  padding: 2px 0;
}

@media (max-width: 959px) {
  .pf-ops-stage {
    padding: 12px 0 8px;
  }

  .pf-ops-pause,
  .pf-ops-rings-svg,
  .pf-ops-svg,
  .pf-ops-overlay-svg,
  .pf-ops-coupling {
    display: none;
  }

  .pf-ops-grid {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .pf-ops-col {
    gap: 12px;
  }

  .pf-ops-col-core {
    gap: 12px;
  }

  .pf-ops-col-core .pf-ops-col-label {
    margin-bottom: 0;
  }

  .pf-ops-mobile-sep {
    display: flex;
  }

  .pf-ops-popover {
    position: fixed;
    left: 16px !important;
    right: 16px !important;
    top: auto !important;
    bottom: 72px !important;
    width: auto;
  }
}

@media (max-width: 767px) {
  .pf-ops-wrap {
    padding: 0 18px;
  }

  .pf-ops-head {
    margin-bottom: 16px;
  }

  .pf-ops-h2 {
    font-size: 24px;
  }

  .pf-ops-lede {
    font-size: 13.5px;
  }

  .pf-ops-node {
    padding: 13px 14px;
  }

  .pf-ops-hub {
    padding: 15px 15px;
  }

  .pf-ops-title {
    font-size: 14px;
  }
}
</style>

<style>
/* Non-scoped section shell & dark-mode token overrides for StorySection */
.pf-home .pf-sec.pf-ops {
  padding: 28px 0 40px;
}

@media (min-width: 1024px) {
  .pf-home .pf-sec.pf-ops {
    min-height: calc(100svh - var(--vp-nav-height, 64px));
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 20px 0 28px;
  }
}

.dark .pf-home .pf-ops {
  --ops-glass: rgba(18, 30, 54, 0.84);
  --ops-glass-strong: rgba(15, 25, 46, 0.96);
  --ops-wire: #324c7a;
  --ops-ring-blue: rgba(96, 165, 250, 0.24);
  --ops-ring-brass: rgba(251, 191, 36, 0.34);
  --ops-ring-outer: rgba(96, 165, 250, 0.12);
  --ops-hub-bg: linear-gradient(155deg, #10203e 0%, #0d1a33 100%);
  --ops-hub-border: rgba(96, 165, 250, 0.52);
  --ops-hub-amber-border: rgba(251, 191, 36, 0.48);
  --ops-hub-shadow:
    inset 0 1px 0 rgba(147, 197, 253, 0.22),
    0 20px 44px -16px rgba(2, 6, 18, 0.82);
  --ops-hub-amber-shadow:
    inset 0 1px 0 rgba(253, 230, 138, 0.22),
    0 20px 44px -16px rgba(2, 6, 18, 0.82);
  --ops-micro-hub-bg: rgba(245, 179, 1, 0.18);
  --ops-micro-hub-border: rgba(245, 179, 1, 0.42);
  --ops-micro-hub-fg: #fde68a;
  --ops-node-shadow: 0 18px 42px -16px rgba(2, 6, 18, 0.72), 0 2px 8px rgba(2, 6, 18, 0.45);
  --ops-node-hover:
    0 24px 48px -14px rgba(59, 130, 246, 0.34), 0 4px 14px rgba(2, 6, 18, 0.6);

  background-image:
    radial-gradient(760px 440px at 50% 58%, rgba(59, 130, 246, 0.16), transparent 72%),
    radial-gradient(460px 300px at 50% 58%, rgba(251, 191, 36, 0.1), transparent 70%),
    linear-gradient(90deg, var(--pf-ledger-line) 1px, transparent 1px),
    linear-gradient(var(--pf-ledger-line) 1px, transparent 1px);
}

.dark .pf-home .pf-ops .pf-ops-node,
.dark .pf-home .pf-ops .pf-ops-ic {
  box-shadow: var(--ops-node-shadow);
}

.dark .pf-home .pf-ops .pf-ops-hub {
  box-shadow: var(--ops-hub-shadow);
}

.dark .pf-home .pf-ops .pf-ops-hub.is-accent-amber {
  box-shadow: var(--ops-hub-amber-shadow);
}

.dark .pf-home .pf-ops img.inv-dark {
  filter: invert(1) brightness(1.08);
}

.dark .pf-home .pf-ops .pf-ops-popover {
  border-color: rgba(96, 165, 250, 0.34);
  box-shadow: 0 24px 52px -14px rgba(2, 6, 18, 0.85);
}
</style>

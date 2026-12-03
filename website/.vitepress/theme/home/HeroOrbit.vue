<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, type ComponentPublicInstance } from 'vue'
import { withBase } from 'vitepress'
import { HERO_ENTITIES, type HeroEntity, type HeroTint } from './heroEntities.ts'
import { createGyroLogo, type GyroLogo } from './heroLogo3d.ts'
import { prefersReducedMotion } from './useInView.ts'

const TINT_RGBA: Record<HeroTint, { line: string; dot: string }> = {
  blue: { line: 'rgba(37, 99, 235, 0.36)', dot: '#2563eb' },
  amber: { line: 'rgba(245, 179, 1, 0.45)', dot: '#f5b301' },
  teal: { line: 'rgba(15, 118, 110, 0.38)', dot: '#0f766e' },
}

const stageRef = ref<HTMLElement | null>(null)
const ringsBackRef = ref<HTMLCanvasElement | null>(null)
const ringsFrontRef = ref<HTMLCanvasElement | null>(null)
const logoWrapRef = ref<HTMLElement | null>(null)
const coreGlassRef = ref<HTMLElement | null>(null)
const logoCanvasRef = ref<HTMLCanvasElement | null>(null)
const logoFallbackRef = ref<HTMLImageElement | null>(null)
const cardRef = ref<HTMLElement | null>(null)

const cardOpen = ref(false)
const cardTitle = ref(HERO_ENTITIES[0]?.name ?? '')
const cardLayer = ref(HERO_ENTITIES[0]?.layer ?? '')
const cardDesc = ref(HERO_ENTITIES[0]?.desc ?? '')
const cardTint = ref<HeroTint>('blue')
const cardSide = ref<'above' | 'below'>('above')

const entityBtns: (HTMLButtonElement | null)[] = []

function setEntityBtn(el: Element | ComponentPublicInstance | null, idx: number) {
  entityBtns[idx] = el instanceof HTMLButtonElement ? el : null
}

function moonTrackStyle(idx: number): Record<string, string> {
  return {
    '--moon-dur': `${(3.2 + ((idx * 1.37) % 2.8)).toFixed(2)}s`,
    '--moon-dir': idx % 2 === 0 ? 'normal' : 'reverse',
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

interface EntityRuntime {
  data: HeroEntity
  el: HTMLButtonElement
  orbEl: HTMLElement
  baseAngle: number
  breathPeriod: number
  breathPhase: number
  driftPhaseX: number
  driftPhaseY: number
  sx: number
  sy: number
  sz: number
  magX: number
  magY: number
  nextPacketAt: number
}

interface Packet {
  ent: EntityRuntime
  start: number
  dur: number
  color: string
  front: boolean
}

let cleanupFn: (() => void) | null = null

onMounted(() => {
  const stageEl = stageRef.value
  const ringsBack = ringsBackRef.value
  const ringsFront = ringsFrontRef.value
  const logoWrap = logoWrapRef.value
  const coreGlass = coreGlassRef.value
  const logoCanvas = logoCanvasRef.value
  const logoFallback = logoFallbackRef.value
  const cardEl = cardRef.value

  if (
    !stageEl ||
    !ringsBack ||
    !ringsFront ||
    !logoWrap ||
    !coreGlass ||
    !logoCanvas ||
    !logoFallback ||
    !cardEl
  ) {
    return
  }

  const ctxBack = ringsBack.getContext('2d')
  const ctxFront = ringsFront.getContext('2d')
  if (!ctxBack || !ctxFront) return

  const heroEl = stageEl.closest<HTMLElement>('.pf-hero') ?? stageEl
  const reducedMotion = prefersReducedMotion()
  const finePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches

  const innerList = HERO_ENTITIES.filter((e) => e.ring === 'inner')
  const outerList = HERO_ENTITIES.filter((e) => e.ring === 'outer')

  const entities: EntityRuntime[] = []
  const nowInit = performance.now()
  for (let i = 0; i < HERO_ENTITIES.length; i++) {
    const data = HERO_ENTITIES[i]!
    const el = entityBtns[i]
    const orbEl = el?.querySelector<HTMLElement>('.pf-orb')
    if (!el || !orbEl) continue
    const list = data.ring === 'inner' ? innerList : outerList
    const idx = list.indexOf(data)
    const baseAngle = (idx / list.length) * Math.PI * 2 + (data.ring === 'inner' ? -0.35 : 0.25)
    entities.push({
      data,
      el,
      orbEl,
      baseAngle,
      breathPeriod: 2.6 + ((i * 0.73) % 1.2),
      breathPhase: i * 1.45,
      driftPhaseX: i * 2.1,
      driftPhaseY: i * 1.7 + 0.9,
      sx: 0,
      sy: 0,
      sz: 0,
      magX: 0,
      magY: 0,
      nextPacketAt: nowInit + 900 + ((i * 610) % 3400),
    })
  }

  let disposed = false
  let logo3D: GyroLogo | null = null
  window.__pfWebGL = false

  let stageW = stageEl.clientWidth || 1000
  let stageH = stageEl.clientHeight || 344
  let dpr = Math.min(window.devicePixelRatio || 1, 2)

  function resizeCanvases() {
    stageW = stageEl!.clientWidth || 1000
    stageH = stageEl!.clientHeight || 344
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    for (const cv of [ringsBack!, ringsFront!]) {
      cv.width = Math.round(stageW * dpr)
      cv.height = Math.round(stageH * dpr)
    }
    logo3D?.resize()
  }
  resizeCanvases()

  let mx = 0
  let my = 0
  let targetMx = 0
  let targetMy = 0
  let pointerInStage = false
  let pointerStageX = -9999
  let pointerStageY = -9999

  let activeEntity: EntityRuntime | null = null
  let pinnedEntity: EntityRuntime | null = null

  let dragging = false
  let dragLastX = 0
  let dragVelocity = 0
  let innerAngleOffset = 0
  let outerAngleOffset = 0
  let innerSpeedMul = 1
  let outerSpeedMul = 1
  let spinBoost = 0

  let lastScrollY = window.scrollY
  let scrollProgress = clamp(window.scrollY / 520, 0, 1)
  const logoSpring = { y: -scrollProgress * 70, v: 0, k: 140, c: 16 }
  const ringSpring = { y: -scrollProgress * 70, v: 0, k: 55, c: 9 }

  const packets: Packet[] = []
  let pulseTimer: ReturnType<typeof setTimeout> | null = null

  function triggerCorePulse() {
    coreGlass!.classList.remove('pulse')
    void coreGlass!.offsetWidth
    coreGlass!.classList.add('pulse')
    logo3D?.pulse()
    if (pulseTimer) clearTimeout(pulseTimer)
    pulseTimer = setTimeout(() => {
      coreGlass!.classList.remove('pulse')
      pulseTimer = null
    }, 470)
  }

  function positionCard(ent: EntityRuntime) {
    const cardW = cardEl!.offsetWidth || 240
    const cardH = cardEl!.offsetHeight || 90
    const isMobile = window.innerWidth < 768
    const orbHalf = isMobile ? 24 : 32
    const pad = 10

    const placeAbove = ent.sy > stageH * 0.52
    cardSide.value = placeAbove ? 'above' : 'below'

    let left = ent.sx - cardW / 2
    left = clamp(left, pad, Math.max(pad, stageW - cardW - pad))

    let top = placeAbove ? ent.sy - orbHalf - cardH - 12 : ent.sy + orbHalf + 26
    top = clamp(top, 6, Math.max(6, stageH - cardH - 6))

    const arrowX = clamp(ent.sx - left, 20, cardW - 20)
    cardEl!.style.left = `${left.toFixed(1)}px`
    cardEl!.style.top = `${top.toFixed(1)}px`
    cardEl!.style.setProperty('--arrow-x', `${arrowX.toFixed(1)}px`)
  }

  function setActiveEntity(ent: EntityRuntime | null, pin = false) {
    if (pin) {
      pinnedEntity = pinnedEntity === ent ? null : ent
      activeEntity = pinnedEntity
    } else if (!pinnedEntity) {
      activeEntity = ent
    }

    for (const e of entities) {
      e.el.classList.toggle('is-active', e === activeEntity)
    }

    if (activeEntity) {
      cardTitle.value = activeEntity.data.name
      cardLayer.value = activeEntity.data.layer
      cardDesc.value = activeEntity.data.desc
      cardTint.value = activeEntity.data.tint
      cardOpen.value = true
      positionCard(activeEntity)
    } else {
      cardOpen.value = false
    }
  }

  // Per-entity listeners tracked for clean unmount
  const entityCleanups: (() => void)[] = []
  for (const ent of entities) {
    if (finePointer) {
      const onEnter = () => setActiveEntity(ent, false)
      const onLeave = () => {
        if (activeEntity === ent && !pinnedEntity) setActiveEntity(null, false)
      }
      ent.el.addEventListener('pointerenter', onEnter)
      ent.el.addEventListener('pointerleave', onLeave)
      entityCleanups.push(() => {
        ent.el.removeEventListener('pointerenter', onEnter)
        ent.el.removeEventListener('pointerleave', onLeave)
      })
    }
    const onFocus = () => setActiveEntity(ent, false)
    const onBlur = () => {
      if (activeEntity === ent && !pinnedEntity) setActiveEntity(null, false)
    }
    const onClick = (ev: MouseEvent) => {
      ev.stopPropagation()
      setActiveEntity(ent, true)
    }
    ent.el.addEventListener('focus', onFocus)
    ent.el.addEventListener('blur', onBlur)
    ent.el.addEventListener('click', onClick)
    entityCleanups.push(() => {
      ent.el.removeEventListener('focus', onFocus)
      ent.el.removeEventListener('blur', onBlur)
      ent.el.removeEventListener('click', onClick)
    })
  }

  const onDocClick = (ev: MouseEvent) => {
    const target = ev.target
    if (pinnedEntity && !(target instanceof Element && target.closest('.pf-entity'))) {
      pinnedEntity = null
      setActiveEntity(null, false)
    }
  }
  const onDocKeydown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && (activeEntity || pinnedEntity)) {
      pinnedEntity = null
      setActiveEntity(null, false)
    }
  }
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onDocKeydown)

  const onHeroMove = (ev: PointerEvent) => {
    if (ev.pointerType !== 'mouse') return
    const r = heroEl.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return
    targetMx = clamp(((ev.clientX - r.left) / r.width) * 2 - 1, -1, 1)
    targetMy = clamp(((ev.clientY - r.top) / r.height) * 2 - 1, -1, 1)

    const sr = stageEl.getBoundingClientRect()
    const inside =
      ev.clientX >= sr.left &&
      ev.clientX <= sr.right &&
      ev.clientY >= sr.top &&
      ev.clientY <= sr.bottom
    pointerInStage = inside
    if (inside) {
      pointerStageX = ev.clientX - sr.left
      pointerStageY = ev.clientY - sr.top
    }
  }
  const onHeroLeave = () => {
    targetMx = 0
    targetMy = 0
    pointerInStage = false
  }
  if (finePointer) {
    heroEl.addEventListener('pointermove', onHeroMove, { passive: true })
    heroEl.addEventListener('pointerleave', onHeroLeave, { passive: true })
  }

  const onStageDown = (ev: PointerEvent) => {
    const target = ev.target
    if ((target instanceof Element && target.closest('.pf-entity')) || reducedMotion) return
    if (window.innerWidth < 768) return
    dragging = true
    dragLastX = ev.clientX
    dragVelocity = 0
    stageEl.classList.add('is-dragging')
    stageEl.setPointerCapture(ev.pointerId)
  }
  const onStageMove = (ev: PointerEvent) => {
    if (!dragging) return
    const dx = ev.clientX - dragLastX
    dragLastX = ev.clientX
    const deltaAngle = dx * 0.006
    innerAngleOffset += deltaAngle
    outerAngleOffset -= deltaAngle
    dragVelocity = deltaAngle
  }
  const endDrag = (ev: PointerEvent) => {
    if (!dragging) return
    dragging = false
    stageEl.classList.remove('is-dragging')
    if (stageEl.hasPointerCapture?.(ev.pointerId)) {
      stageEl.releasePointerCapture(ev.pointerId)
    }
  }
  stageEl.addEventListener('pointerdown', onStageDown)
  stageEl.addEventListener('pointermove', onStageMove)
  stageEl.addEventListener('pointerup', endDrag)
  stageEl.addEventListener('pointercancel', endDrag)

  const onScroll = () => {
    const y = window.scrollY
    const dv = y - lastScrollY
    lastScrollY = y
    scrollProgress = clamp(y / 520, 0, 1)
    if (!reducedMotion) {
      logoSpring.v = clamp(logoSpring.v - dv * 0.9, -900, 900)
      ringSpring.v = clamp(ringSpring.v - dv * 0.65, -900, 900)
      spinBoost = Math.min(4.0, spinBoost + Math.abs(dv) * 0.0012)
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true })

  function projectPoint(
    R: number,
    angle: number,
    cx: number,
    cy: number,
    ringOffsetY: number,
    elevRad: number,
    rotZRad: number,
  ) {
    const x0 = Math.cos(angle) * R
    const z0 = Math.sin(angle) * R
    const y1 = z0 * Math.sin(elevRad)
    const z1 = z0 * Math.cos(elevRad)
    const cosZ = Math.cos(rotZRad)
    const sinZ = Math.sin(rotZRad)
    const x2 = x0 * cosZ - y1 * sinZ
    const y2 = x0 * sinZ + y1 * cosZ
    const focal = 1550
    const s = focal / (focal - z1)
    return {
      x: cx + x2 * s,
      y: cy + y2 * s + ringOffsetY,
      z: z1,
      s,
    }
  }

  function stepSpring(sp: { y: number; v: number; k: number; c: number }, target: number, dt: number) {
    let rem = dt
    while (rem > 0) {
      const h = Math.min(rem, 0.016)
      const acc = sp.k * (target - sp.y) - sp.c * sp.v
      sp.v += acc * h
      sp.y += sp.v * h
      rem -= h
    }
  }

  function drawOrbitRing(
    R: number,
    rgbTuple: string,
    ringAngleOffset: number,
    cx: number,
    cy: number,
    ringOffsetY: number,
    elevRad: number,
    rotZRad: number,
  ) {
    const steps = 160
    const pts = new Array<{ x: number; y: number; z: number; s: number }>(steps + 1)
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2
      pts[i] = projectPoint(R, a, cx, cy, ringOffsetY, elevRad, rotZRad)
    }

    for (const pass of ['back', 'front'] as const) {
      const ctx = pass === 'back' ? ctxBack! : ctxFront!
      ctx.save()
      ctx.lineWidth = 1.1
      ctx.strokeStyle = `rgba(${rgbTuple}, ${pass === 'front' ? 0.32 : 0.14})`

      let drawing = false
      ctx.beginPath()
      for (let i = 0; i <= steps; i++) {
        const p = pts[i]!
        const inPass = pass === 'front' ? p.z > 0 : p.z <= 0
        if (inPass) {
          if (!drawing) {
            ctx.moveTo(p.x, p.y)
            drawing = true
          } else {
            ctx.lineTo(p.x, p.y)
          }
        } else if (drawing) {
          ctx.stroke()
          ctx.beginPath()
          drawing = false
        }
      }
      if (drawing) ctx.stroke()
      ctx.restore()
    }

    // Graduated precision ticks every 6deg (4px) and major ticks every 30deg (9px)
    const eps = 0.015
    for (let deg = 0; deg < 360; deg += 6) {
      const a = (deg * Math.PI) / 180 + ringAngleOffset
      const p = projectPoint(R, a, cx, cy, ringOffsetY, elevRad, rotZRad)
      const pNext = projectPoint(R, a + eps, cx, cy, ringOffsetY, elevRad, rotZRad)
      const tx = pNext.x - p.x
      const ty = pNext.y - p.y
      const len = Math.hypot(tx, ty) || 1
      const nx = -ty / len
      const ny = tx / len
      const major = deg % 30 === 0
      const halfLen = major ? 4.5 : 2.0
      const isFront = p.z > 0
      const ctx = isFront ? ctxFront! : ctxBack!

      ctx.save()
      ctx.strokeStyle = `rgba(${rgbTuple}, ${isFront ? (major ? 0.62 : 0.34) : major ? 0.28 : 0.14})`
      ctx.lineWidth = major ? 1.35 : 0.9
      ctx.beginPath()
      ctx.moveTo(p.x - nx * halfLen, p.y - ny * halfLen)
      ctx.lineTo(p.x + nx * halfLen, p.y + ny * halfLen)
      ctx.stroke()
      ctx.restore()
    }

    // Sliding carriage (10x5 rounded rectangle aligned to rail tangent)
    const cAngle = ringAngleOffset + Math.PI / 2
    const cp = projectPoint(R, cAngle, cx, cy, ringOffsetY, elevRad, rotZRad)
    const cpNext = projectPoint(R, cAngle + eps, cx, cy, ringOffsetY, elevRad, rotZRad)
    const rot = Math.atan2(cpNext.y - cp.y, cpNext.x - cp.x)
    const cFront = cp.z > 0
    const cCtx = cFront ? ctxFront! : ctxBack!
    cCtx.save()
    cCtx.translate(cp.x, cp.y)
    cCtx.rotate(rot)
    cCtx.fillStyle = `rgba(${rgbTuple}, ${cFront ? 0.92 : 0.45})`
    cCtx.beginPath()
    if (typeof cCtx.roundRect === 'function') {
      cCtx.roundRect(-5, -2.5, 10, 5, 2.2)
    } else {
      cCtx.rect(-5, -2.5, 10, 5)
    }
    cCtx.fill()
    cCtx.restore()
  }

  let prevNow = performance.now()
  let heroVisible = true
  let rafId = 0

  function renderFrame(now: number, rawDt: number) {
    const dt = Math.min(rawDt, 0.05)
    const tSec = now * 0.001
    const isMobile = window.innerWidth < 768
    const scaleDesktop = isMobile ? 1 : Math.min(1, stageW / 1000)

    mx += (targetMx - mx) * 0.09
    my += (targetMy - my) * 0.09

    if (!reducedMotion && dt > 0) {
      const targetY = -scrollProgress * 70
      stepSpring(logoSpring, targetY, dt)
      stepSpring(ringSpring, targetY, dt)
    } else if (reducedMotion) {
      logoSpring.y = 0
      ringSpring.y = 0
    }

    const logoScale = reducedMotion ? 1 : 1 - scrollProgress * 0.06
    logoWrap!.style.transform = `translate3d(-50%, calc(-50% + ${logoSpring.y.toFixed(2)}px), 0) scale(${logoScale.toFixed(4)})`

    const baseMul = pointerInStage && !dragging ? 0.35 : 1.0
    const innerTargetMul = activeEntity && activeEntity.data.ring === 'inner' ? 0 : baseMul
    const outerTargetMul = activeEntity && activeEntity.data.ring === 'outer' ? 0 : baseMul
    innerSpeedMul += (innerTargetMul - innerSpeedMul) * 0.09
    outerSpeedMul += (outerTargetMul - outerSpeedMul) * 0.09

    if (!reducedMotion && dt > 0) {
      const decay60 = Math.pow(0.95, dt * 60)
      const boostDecay60 = Math.pow(0.92, dt * 60)
      if (!dragging) {
        innerAngleOffset += dragVelocity
        outerAngleOffset -= dragVelocity
        dragVelocity *= decay60
      }
      innerAngleOffset += ((Math.PI * 2) / 26) * (innerSpeedMul + spinBoost) * dt
      outerAngleOffset -= ((Math.PI * 2) / 38) * (outerSpeedMul + spinBoost) * dt
      spinBoost *= boostDecay60
    }

    const baseTilt = isMobile ? 60 : 71
    const scrollTilt = reducedMotion ? 0 : scrollProgress * 10
    const tiltDeg = baseTilt + (finePointer && !isMobile ? my * 7 : 0) + scrollTilt
    const elevRad = ((90 - tiltDeg) * Math.PI) / 180
    const rotZRad = ((finePointer && !isMobile ? -mx * 6 : 0) * Math.PI) / 180

    const cx = stageW / 2
    const cy = stageH / 2
    const logoCenterY = cy + logoSpring.y
    const ringOffsetY = ringSpring.y

    const innerR = isMobile ? Math.min(130, stageW * 0.365) : 235 * scaleDesktop
    const outerR = 390 * scaleDesktop

    for (const ctx of [ctxBack!, ctxFront!]) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, stageW, stageH)
    }

    if (!isMobile) {
      drawOrbitRing(outerR, '37, 99, 235', outerAngleOffset, cx, cy, ringOffsetY, elevRad, rotZRad)
    }
    drawOrbitRing(innerR, '245, 179, 1', innerAngleOffset, cx, cy, ringOffsetY, elevRad, rotZRad)

    const maxR = isMobile ? innerR : outerR
    for (const ent of entities) {
      if (isMobile && ent.data.ring === 'outer') continue

      const R = ent.data.ring === 'inner' ? innerR : outerR
      const angle = ent.baseAngle + (ent.data.ring === 'inner' ? innerAngleOffset : outerAngleOffset)
      const p = projectPoint(R, angle, cx, cy, ringOffsetY, elevRad, rotZRad)

      const driftX = reducedMotion ? 0 : Math.sin(tSec * 1.15 + ent.driftPhaseX) * 3
      const driftY = reducedMotion ? 0 : Math.cos(tSec * 0.95 + ent.driftPhaseY) * 3
      const breath = reducedMotion
        ? 1
        : 1 + Math.sin((tSec * Math.PI * 2) / ent.breathPeriod + ent.breathPhase) * 0.045

      let targetMagX = 0
      let targetMagY = 0
      if (finePointer && !isMobile && pointerInStage && !reducedMotion && !dragging) {
        const dx = pointerStageX - p.x
        const dy = pointerStageY - p.y
        const dist = Math.hypot(dx, dy)
        if (dist > 1 && dist < 130) {
          const pull = (1 - dist / 130) * 16
          targetMagX = (dx / dist) * pull
          targetMagY = (dy / dist) * pull
        }
      }
      ent.magX += (targetMagX - ent.magX) * 0.14
      ent.magY += (targetMagY - ent.magY) * 0.14

      ent.sx = p.x + driftX + ent.magX
      ent.sy = p.y + driftY + ent.magY
      ent.sz = p.z

      const front = clamp((p.z / maxR + 1) * 0.5, 0, 1)
      const depthScale = (0.82 + 0.26 * front) * breath
      const depthOpacity = ent === activeEntity ? 1 : 0.6 + 0.4 * front
      const blurPx = ent === activeEntity || front >= 0.48 ? 0 : (0.48 - front) * 2.2

      ent.el.style.transform = `translate3d(${ent.sx.toFixed(1)}px, ${ent.sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${depthScale.toFixed(3)})`
      ent.el.style.opacity = depthOpacity.toFixed(3)
      ent.el.style.zIndex = ent === activeEntity ? '35' : p.z > 0 ? '20' : '6'
      ent.el.style.filter = blurPx > 0.08 ? `blur(${blurPx.toFixed(2)}px)` : 'none'

      if (finePointer && !isMobile && pointerInStage && !reducedMotion) {
        const dx = clamp((pointerStageX - ent.sx) / 180, -1, 1)
        const dy = clamp((pointerStageY - ent.sy) / 150, -1, 1)
        const ry = (dx * 22).toFixed(1)
        const rx = (-dy * 22).toFixed(1)
        const activeScale = ent === activeEntity ? ' scale(1.22)' : ''
        ent.orbEl.style.transform = `rotateY(${ry}deg) rotateX(${rx}deg)${activeScale}`
        ent.orbEl.style.setProperty('--sx', `${(-dx * 5).toFixed(1)}px`)
        ent.orbEl.style.setProperty('--sy', `${(-dy * 4).toFixed(1)}px`)
      } else {
        ent.orbEl.style.transform = ent === activeEntity ? 'scale(1.22)' : ''
        ent.orbEl.style.setProperty('--sx', '0px')
        ent.orbEl.style.setProperty('--sy', '0px')
      }

      // Crisp thin solid straight filament from entity to center gyroscope
      const isAct = ent === activeEntity
      const fCtx = p.z > 0 || isAct ? ctxFront! : ctxBack!
      fCtx.save()
      fCtx.beginPath()
      fCtx.moveTo(ent.sx, ent.sy)
      fCtx.lineTo(cx, logoCenterY)
      fCtx.strokeStyle = isAct ? TINT_RGBA[ent.data.tint].line : 'rgba(37, 99, 235, 0.075)'
      fCtx.lineWidth = isAct ? 1.45 : 0.95
      fCtx.stroke()
      fCtx.restore()

      if (!reducedMotion && now >= ent.nextPacketAt) {
        packets.push({
          ent,
          start: now,
          dur: 900,
          color: TINT_RGBA[ent.data.tint].dot,
          front: p.z > 0 || isAct,
        })
        ent.nextPacketAt = isAct ? now + 350 : now + 2400 + Math.random() * 2600
      }
    }

    if (!reducedMotion) {
      for (let i = packets.length - 1; i >= 0; i--) {
        const pk = packets[i]!
        const prog = (now - pk.start) / pk.dur
        if (prog >= 1) {
          packets.splice(i, 1)
          triggerCorePulse()
          continue
        }
        const eProg = 1 - Math.pow(1 - prog, 2.1)
        const x = pk.ent.sx + (cx - pk.ent.sx) * eProg
        const y = pk.ent.sy + (logoCenterY - pk.ent.sy) * eProg
        const tailProg = Math.max(0, eProg - 0.13)
        const tx = pk.ent.sx + (cx - pk.ent.sx) * tailProg
        const ty = pk.ent.sy + (logoCenterY - pk.ent.sy) * tailProg

        const pCtx = pk.front ? ctxFront! : ctxBack!
        pCtx.save()
        const grad = pCtx.createLinearGradient(x, y, tx, ty)
        grad.addColorStop(0, pk.color)
        grad.addColorStop(1, 'rgba(37, 99, 235, 0)')
        pCtx.strokeStyle = grad
        pCtx.lineWidth = 2.4
        pCtx.lineCap = 'round'
        pCtx.beginPath()
        pCtx.moveTo(x, y)
        pCtx.lineTo(tx, ty)
        pCtx.stroke()

        pCtx.fillStyle = pk.color
        pCtx.beginPath()
        pCtx.arc(x, y, 3, 0, Math.PI * 2)
        pCtx.fill()
        pCtx.restore()
      }
    }

    if (activeEntity) {
      positionCard(activeEntity)
    }

    let targetRotY = (finePointer ? mx * 0.55 : 0) + (reducedMotion ? 0.2 : Math.sin(tSec * 0.7) * 0.14)
    let targetRotX = (finePointer ? -my * 0.35 : 0) + (reducedMotion ? -0.08 : Math.sin(tSec * 0.9) * 0.07)

    if (activeEntity && !reducedMotion) {
      const dx = activeEntity.sx - cx
      const dy = activeEntity.sy - logoCenterY
      targetRotY = clamp(dx / 300, -1, 1) * 0.72
      targetRotX = clamp(dy / 200, -1, 1) * -0.5
    }

    if (logo3D) {
      logo3D.update({ dt, tSec, targetRotX, targetRotY, reduced: reducedMotion })
    } else if (logoWrap!.classList.contains('no-webgl')) {
      logoFallback!.style.transform = `perspective(400px) rotateY(${(targetRotY * 32).toFixed(1)}deg) rotateX(${(-targetRotX * 26).toFixed(1)}deg)`
    }
  }

  function loop(now: number) {
    rafId = 0
    if (disposed || !heroVisible || document.hidden) return
    const rawDt = (now - prevNow) * 0.001
    prevNow = now
    renderFrame(now, rawDt)
    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(loop)
    }
  }

  function startLoop() {
    if (disposed || rafId) return
    prevNow = performance.now()
    if (reducedMotion) {
      renderFrame(prevNow, 0)
    } else {
      rafId = window.requestAnimationFrame(loop)
    }
  }

  let ro: ResizeObserver | null = null
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      resizeCanvases()
      if (reducedMotion) renderFrame(performance.now(), 0)
    })
    ro.observe(stageEl)
  }

  let io: IntersectionObserver | null = null
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        heroVisible = entries[0]?.isIntersecting ?? true
        if (heroVisible && !document.hidden) startLoop()
      },
      { threshold: 0.01 },
    )
    io.observe(heroEl)
  }

  const onVisChange = () => {
    if (!document.hidden && heroVisible) startLoop()
  }
  document.addEventListener('visibilitychange', onVisChange)

  void createGyroLogo(logoCanvas)
    .then((created) => {
      if (disposed) {
        created.dispose()
        return
      }
      logo3D = created
      renderFrame(performance.now(), 0)
      startLoop()
    })
    .catch(() => {
      if (disposed) return
      logoWrap.classList.add('no-webgl')
      window.__pfWebGL = false
    })

  startLoop()

  cleanupFn = () => {
    disposed = true
    if (rafId) {
      window.cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (pulseTimer) {
      clearTimeout(pulseTimer)
      pulseTimer = null
    }
    ro?.disconnect()
    io?.disconnect()
    document.removeEventListener('visibilitychange', onVisChange)
    document.removeEventListener('click', onDocClick)
    document.removeEventListener('keydown', onDocKeydown)
    if (finePointer) {
      heroEl.removeEventListener('pointermove', onHeroMove)
      heroEl.removeEventListener('pointerleave', onHeroLeave)
    }
    stageEl.removeEventListener('pointerdown', onStageDown)
    stageEl.removeEventListener('pointermove', onStageMove)
    stageEl.removeEventListener('pointerup', endDrag)
    stageEl.removeEventListener('pointercancel', endDrag)
    window.removeEventListener('scroll', onScroll)
    for (const fn of entityCleanups) fn()
    logo3D?.dispose()
    logo3D = null
  }
})

onBeforeUnmount(() => {
  cleanupFn?.()
  cleanupFn = null
})
</script>

<template>
  <div
    ref="stageRef"
    class="pf-orbit-stage"
    aria-label="Quỹ đạo 3D hệ sinh thái PlacetFlow — rê chuột, kéo để xoay hoặc chạm thực thể để xem vai trò"
  >
    <canvas ref="ringsBackRef" class="pf-rings-canvas pf-rings-back" aria-hidden="true" />

    <div ref="logoWrapRef" class="pf-logo-wrap">
      <div ref="coreGlassRef" class="pf-core-glass" aria-hidden="true">
        <div class="pf-core-pulse" />
      </div>
      <canvas
        ref="logoCanvasRef"
        class="pf-logo-3d"
        width="236"
        height="236"
        aria-label="Logo 3D PlacetFlow"
      />
      <img
        ref="logoFallbackRef"
        class="pf-logo-fallback"
        :src="withBase('/logo.svg')"
        width="96"
        height="96"
        alt="Logo PlacetFlow"
      />
    </div>

    <canvas ref="ringsFrontRef" class="pf-rings-canvas pf-rings-front" aria-hidden="true" />

    <div class="pf-entity-layer">
      <button
        v-for="(entity, idx) in HERO_ENTITIES"
        :key="entity.id"
        :ref="(el) => setEntityBtn(el, idx)"
        type="button"
        class="pf-entity"
        :data-id="entity.id"
        :data-ring="entity.ring"
        :data-tint="entity.tint"
        :aria-label="`${entity.name} — ${entity.layer}: ${entity.desc}`"
      >
        <span class="pf-orb-shell">
          <span class="pf-orb-moon-track" :style="moonTrackStyle(idx)" aria-hidden="true">
            <span class="pf-orb-moon" />
          </span>
          <span class="pf-orb">
            <span class="pf-orb-shine" aria-hidden="true" />
            <span class="pf-orb-icon">
              <img
                v-if="entity.icon"
                :src="entity.icon"
                alt=""
                width="24"
                height="24"
                loading="eager"
              />
              <span
                v-else-if="entity.glyph"
                class="pf-orb-glyph"
                aria-hidden="true"
                v-html="entity.glyph"
              />
            </span>
          </span>
        </span>
        <span class="pf-entity-name">{{ entity.name }}</span>
      </button>
    </div>

    <div
      ref="cardRef"
      class="pf-entity-card"
      :class="{ 'is-open': cardOpen }"
      role="status"
      aria-live="polite"
      :data-side="cardSide"
      :data-tint="cardTint"
    >
      <div class="pf-card-top">
        <span class="pf-card-title">{{ cardTitle }}</span>
        <span class="pf-card-layer">{{ cardLayer }}</span>
      </div>
      <p class="pf-card-desc">{{ cardDesc }}</p>
    </div>
  </div>
</template>

<style scoped>
.pf-orbit-stage {
  position: relative;
  width: 100%;
  max-width: 1000px;
  height: 344px;
  margin: 2px 0 4px;
  touch-action: pan-y;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}

.pf-orbit-stage.is-dragging {
  cursor: grabbing;
}

.pf-rings-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.pf-rings-back {
  z-index: 4;
}

.pf-rings-front {
  z-index: 15;
}

.pf-logo-wrap {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 236px;
  height: 236px;
  z-index: 10;
  transform: translate3d(-50%, -50%, 0);
  display: grid;
  place-items: center;
  pointer-events: none;
  will-change: transform;
}

.pf-core-glass {
  position: absolute;
  width: 150px;
  height: 150px;
  border-radius: 50%;
  background: radial-gradient(
    circle at 32% 28%,
    rgba(255, 255, 255, 0.96) 0%,
    rgba(246, 248, 251, 0.84) 68%,
    rgba(238, 242, 247, 0.72) 100%
  );
  border: 1px solid rgba(37, 99, 235, 0.22);
  box-shadow:
    0 20px 48px -16px rgba(37, 99, 235, 0.28),
    0 6px 18px -6px rgba(11, 19, 36, 0.12),
    inset 0 2px 0 rgba(255, 255, 255, 0.95);
}

.pf-core-glass::before,
.pf-core-glass::after {
  content: '';
  position: absolute;
  inset: -10px;
  border-radius: 50%;
  border: 1.5px solid rgba(37, 99, 235, 0.22);
  animation: pf-hub-ripple 4s ease-out infinite;
  pointer-events: none;
}

.pf-core-glass::after {
  border-color: rgba(245, 179, 1, 0.34);
  animation-delay: 2s;
}

@keyframes pf-hub-ripple {
  0% {
    transform: scale(0.94);
    opacity: 0.75;
  }
  100% {
    transform: scale(1.42);
    opacity: 0;
  }
}

.pf-core-pulse {
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 2px solid rgba(245, 179, 1, 0.78);
  opacity: 0;
  pointer-events: none;
}

.pf-core-glass.pulse .pf-core-pulse {
  animation: pf-packet-hit 450ms ease-out forwards;
}

@keyframes pf-packet-hit {
  0% {
    transform: scale(0.92);
    opacity: 0.92;
  }
  100% {
    transform: scale(1.36);
    opacity: 0;
  }
}

.pf-logo-3d {
  position: relative;
  z-index: 2;
  width: 236px;
  height: 236px;
  display: block;
}

.pf-logo-fallback {
  display: none;
  position: relative;
  z-index: 2;
  width: 96px;
  height: 96px;
  filter: drop-shadow(0 12px 20px rgba(37, 99, 235, 0.24));
  transition: transform 140ms ease-out;
}

.pf-logo-wrap.no-webgl .pf-logo-3d {
  display: none;
}

.pf-logo-wrap.no-webgl .pf-logo-fallback {
  display: block;
}

.pf-entity {
  position: absolute;
  left: 0;
  top: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 4px;
  border: 0;
  background: transparent;
  cursor: pointer;
  color: var(--pf-ink);
  font-family: inherit;
  outline: none;
  will-change: transform, opacity;
  transition: filter 180ms ease;
}

.pf-entity:focus-visible .pf-orb {
  outline: 2px solid var(--pf-brand);
  outline-offset: 4px;
}

.pf-orb-shell {
  position: relative;
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  perspective: 260px;
}

.pf-orb {
  position: relative;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
  transform-style: preserve-3d;
  transition:
    transform 220ms var(--pf-m-ease, cubic-bezier(0.2, 0.8, 0.2, 1)),
    box-shadow 220ms var(--pf-m-ease, cubic-bezier(0.2, 0.8, 0.2, 1)),
    border-color 220ms ease;
}

.pf-entity[data-tint='blue'] .pf-orb {
  background: radial-gradient(circle at 34% 28%, #ffffff 0%, #eff6ff 42%, #bfdbfe 100%);
  border: 1px solid #93c5fd;
  box-shadow:
    0 10px 24px -10px rgba(37, 99, 235, 0.45),
    inset 0 -6px 12px rgba(37, 99, 235, 0.18),
    inset 0 2px 0 #ffffff;
}

.pf-entity[data-tint='amber'] .pf-orb {
  background: radial-gradient(circle at 34% 28%, #ffffff 0%, #fffbeb 42%, #fde68a 100%);
  border: 1px solid #fcd34d;
  box-shadow:
    0 10px 24px -10px rgba(245, 179, 1, 0.48),
    inset 0 -6px 12px rgba(245, 179, 1, 0.2),
    inset 0 2px 0 #ffffff;
}

.pf-entity[data-tint='teal'] .pf-orb {
  background: radial-gradient(circle at 34% 28%, #ffffff 0%, #f0fdfa 42%, #99f6e4 100%);
  border: 1px solid #5eead4;
  box-shadow:
    0 10px 24px -10px rgba(15, 118, 110, 0.42),
    inset 0 -6px 12px rgba(15, 118, 110, 0.18),
    inset 0 2px 0 #ffffff;
}

.pf-entity.is-active .pf-orb {
  transform: scale(1.22);
}

.pf-entity[data-tint='blue'].is-active .pf-orb {
  border-color: var(--pf-brand);
  box-shadow:
    0 0 0 6px rgba(37, 99, 235, 0.16),
    0 14px 28px -10px rgba(37, 99, 235, 0.55),
    inset 0 2px 0 #ffffff;
}

.pf-entity[data-tint='amber'].is-active .pf-orb {
  border-color: var(--pf-amber);
  box-shadow:
    0 0 0 6px rgba(245, 179, 1, 0.2),
    0 14px 28px -10px rgba(245, 179, 1, 0.55),
    inset 0 2px 0 #ffffff;
}

.pf-entity[data-tint='teal'].is-active .pf-orb {
  border-color: var(--pf-green);
  box-shadow:
    0 0 0 6px rgba(15, 118, 110, 0.18),
    0 14px 28px -10px rgba(15, 118, 110, 0.5),
    inset 0 2px 0 #ffffff;
}

.pf-orb-shine {
  position: absolute;
  top: 5px;
  left: 8px;
  width: 18px;
  height: 11px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0) 76%);
  pointer-events: none;
  transform: translate3d(var(--sx, 0px), var(--sy, 0px), 0);
}

.pf-orb-icon {
  position: relative;
  z-index: 2;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.pf-orb-icon img {
  width: 24px;
  height: 24px;
  object-fit: contain;
  display: block;
}

.pf-orb-glyph {
  display: grid;
  place-items: center;
}

.pf-orb-glyph :deep(svg) {
  width: 24px;
  height: 24px;
  display: block;
  stroke-width: 2;
}

.pf-entity[data-tint='blue'] .pf-orb-glyph {
  color: var(--pf-brand-deep);
}

.pf-entity[data-tint='amber'] .pf-orb-glyph {
  color: var(--pf-amber-ink);
}

.pf-entity[data-tint='teal'] .pf-orb-glyph {
  color: var(--pf-green);
}

.pf-orb-moon-track {
  position: absolute;
  inset: -6px;
  border-radius: 50%;
  pointer-events: none;
  animation: pf-moon-spin var(--moon-dur, 4.2s) linear infinite;
  animation-direction: var(--moon-dir, normal);
}

.pf-orb-moon {
  position: absolute;
  top: 0;
  left: 50%;
  width: 6px;
  height: 6px;
  margin-left: -3px;
  border-radius: 50%;
  box-shadow: 0 0 6px currentColor;
}

.pf-entity[data-tint='blue'] .pf-orb-moon {
  background: var(--pf-brand);
  color: var(--pf-brand);
}

.pf-entity[data-tint='amber'] .pf-orb-moon {
  background: var(--pf-amber);
  color: var(--pf-amber);
}

.pf-entity[data-tint='teal'] .pf-orb-moon {
  background: var(--pf-green);
  color: var(--pf-green);
}

@keyframes pf-moon-spin {
  to {
    transform: rotate(360deg);
  }
}

.pf-entity-name {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid rgba(221, 228, 238, 0.85);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--pf-ink);
  white-space: nowrap;
  line-height: 1.25;
  box-shadow: 0 3px 10px -4px rgba(11, 19, 36, 0.14);
  transition:
    background 150ms ease,
    border-color 150ms ease,
    color 150ms ease;
}

.pf-entity.is-active .pf-entity-name {
  background: var(--pf-ink);
  border-color: var(--pf-ink);
  color: #ffffff;
}

.pf-entity-card {
  position: absolute;
  z-index: 45;
  width: 240px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.98);
  border: 1px solid var(--pf-border);
  box-shadow:
    0 18px 40px -14px rgba(11, 19, 36, 0.24),
    0 4px 12px -4px rgba(37, 99, 235, 0.14);
  text-align: left;
  pointer-events: none;
  opacity: 0;
  transform: translate3d(0, 6px, 0) scale(0.96);
  transition:
    opacity 160ms var(--pf-m-ease, cubic-bezier(0.2, 0.8, 0.2, 1)),
    transform 180ms var(--pf-m-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
}

.pf-entity-card.is-open {
  opacity: 1;
  transform: translate3d(0, 0, 0) scale(1);
}

.pf-entity-card::after {
  content: '';
  position: absolute;
  left: var(--arrow-x, 50%);
  width: 10px;
  height: 10px;
  margin-left: -5px;
  background: #ffffff;
  border-left: 1px solid var(--pf-border);
  border-top: 1px solid var(--pf-border);
  transform: rotate(45deg);
}

.pf-entity-card[data-side='above']::after {
  bottom: -6px;
  transform: rotate(225deg);
}

.pf-entity-card[data-side='below']::after {
  top: -6px;
}

.pf-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
}

.pf-card-title {
  font-size: 13.5px;
  font-weight: 800;
  color: var(--pf-ink);
  letter-spacing: -0.015em;
}

.pf-card-layer {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 2px 6px;
  border-radius: 5px;
  white-space: nowrap;
}

.pf-entity-card[data-tint='blue'] .pf-card-layer {
  background: #eff6ff;
  color: var(--pf-brand-deep);
}

.pf-entity-card[data-tint='amber'] .pf-card-layer {
  background: #fffbeb;
  color: var(--pf-amber-ink);
}

.pf-entity-card[data-tint='teal'] .pf-card-layer {
  background: #ecfdf5;
  color: var(--pf-green);
}

.pf-card-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.48;
  color: var(--pf-slate);
}

@media (max-width: 767px) {
  .pf-orbit-stage {
    height: 292px;
    max-width: 358px;
    cursor: default;
  }

  .pf-logo-wrap,
  .pf-logo-3d {
    width: 150px;
    height: 150px;
  }

  .pf-core-glass {
    width: 102px;
    height: 102px;
  }

  .pf-logo-fallback {
    width: 64px;
    height: 64px;
  }

  .pf-entity[data-ring='outer'] {
    display: none;
  }

  .pf-orb-shell,
  .pf-orb {
    width: 40px;
    height: 40px;
  }

  .pf-orb-icon img {
    width: 20px;
    height: 20px;
  }

  .pf-orb-glyph :deep(svg) {
    width: 20px;
    height: 20px;
  }

  .pf-entity-name {
    font-size: 9.5px;
    padding: 1px 6px;
  }

  .pf-entity-card {
    width: 218px;
    padding: 10px 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pf-core-glass::before,
  .pf-core-glass::after,
  .pf-orb-moon-track {
    animation: none;
  }
}
</style>

<style>
.dark .pf-home .pf-core-glass {
  background: radial-gradient(
    circle at 32% 28%,
    rgba(255, 255, 255, 0.14) 0%,
    rgba(15, 23, 42, 0.6) 100%
  );
  border-color: rgba(96, 165, 250, 0.28);
  box-shadow:
    0 20px 48px -16px rgba(37, 99, 235, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.16);
}

.dark .pf-home .pf-entity[data-tint='blue'] .pf-orb {
  background: radial-gradient(
    circle at 34% 28%,
    rgba(255, 255, 255, 0.22) 0%,
    rgba(37, 99, 235, 0.18) 45%,
    rgba(37, 99, 235, 0.34) 100%
  );
  border-color: rgba(96, 165, 250, 0.45);
  box-shadow:
    0 10px 24px -10px rgba(37, 99, 235, 0.55),
    inset 0 -6px 12px rgba(37, 99, 235, 0.28),
    inset 0 1px 0 rgba(255, 255, 255, 0.22);
}

.dark .pf-home .pf-entity[data-tint='amber'] .pf-orb {
  background: radial-gradient(
    circle at 34% 28%,
    rgba(255, 255, 255, 0.22) 0%,
    rgba(245, 179, 1, 0.18) 45%,
    rgba(245, 179, 1, 0.32) 100%
  );
  border-color: rgba(251, 191, 36, 0.48);
  box-shadow:
    0 10px 24px -10px rgba(245, 179, 1, 0.48),
    inset 0 -6px 12px rgba(245, 179, 1, 0.24),
    inset 0 1px 0 rgba(255, 255, 255, 0.22);
}

.dark .pf-home .pf-entity[data-tint='teal'] .pf-orb {
  background: radial-gradient(
    circle at 34% 28%,
    rgba(255, 255, 255, 0.22) 0%,
    rgba(20, 184, 166, 0.18) 45%,
    rgba(20, 184, 166, 0.34) 100%
  );
  border-color: rgba(45, 212, 191, 0.45);
  box-shadow:
    0 10px 24px -10px rgba(15, 118, 110, 0.55),
    inset 0 -6px 12px rgba(15, 118, 110, 0.26),
    inset 0 1px 0 rgba(255, 255, 255, 0.22);
}

.dark .pf-home .pf-entity[data-tint='blue'] .pf-orb-glyph {
  color: #60a5fa;
}

.dark .pf-home .pf-entity[data-tint='amber'] .pf-orb-glyph {
  color: #fbbf24;
}

.dark .pf-home .pf-entity[data-tint='teal'] .pf-orb-glyph {
  color: #2dd4bf;
}

.dark .pf-home .pf-entity[data-id='mcp'] .pf-orb-icon img,
.dark .pf-home .pf-entity[data-id='ollama'] .pf-orb-icon img {
  filter: invert(1) brightness(1.08);
}

.dark .pf-home .pf-entity-name {
  background: var(--pf-surface);
  border-color: var(--pf-border);
  color: var(--pf-ink);
  box-shadow: 0 4px 14px -4px rgba(0, 0, 0, 0.45);
}

.dark .pf-home .pf-entity.is-active .pf-entity-name {
  background: #f8fafc;
  border-color: #f8fafc;
  color: #0b1324;
}

.dark .pf-home .pf-entity-card {
  background: var(--pf-surface);
  border-color: var(--pf-border);
  box-shadow:
    0 20px 44px -14px rgba(0, 0, 0, 0.65),
    0 4px 12px -4px rgba(59, 130, 246, 0.22);
}

.dark .pf-home .pf-entity-card::after {
  background: var(--pf-surface);
  border-color: var(--pf-border);
}

.dark .pf-home .pf-entity-card[data-tint='blue'] .pf-card-layer {
  background: rgba(96, 165, 250, 0.16);
  color: #93c5fd;
}

.dark .pf-home .pf-entity-card[data-tint='amber'] .pf-card-layer {
  background: rgba(251, 191, 36, 0.16);
  color: #fde68a;
}

.dark .pf-home .pf-entity-card[data-tint='teal'] .pf-card-layer {
  background: rgba(45, 212, 191, 0.16);
  color: #5eead4;
}
</style>

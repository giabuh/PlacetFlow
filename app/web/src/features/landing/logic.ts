// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Pure helpers of the landing page: no DOM, no globals.
export const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// A bare id or a link whose path is /v/<id> (the QR on an issued paper); anything else is null.
export function docIdFrom(input) {
  const text = String(input).trim()
  if (UUID.test(text)) return text
  try {
    const id = new URL(text).pathname.match(/^\/v\/([^/]+)\/?$/)?.[1]
    return id && UUID.test(id) ? id : null
  } catch { return null }
}

// Index of the run whose keywords the text hits most; the first run when none hit.
export function pickRun(text, runs) {
  const t = fold(text)
  let best = 0
  let score = 0
  runs.forEach((run, i) => {
    const s = run.keys.filter((w) => t.includes(w)).length
    if (s > score) { score = s; best = i }
  })
  return best
}

const wordsOf = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1)

// The scripted answer sharing the most words with the question, or {} (the caller shows its fallback).
export function matchAnswer(text, chat) {
  const words = new Set(wordsOf(text))
  let best = null
  let score = 1
  chat.forEach((c) => {
    const s = wordsOf(c.q).filter((w) => words.has(w)).length
    if (s > score) { score = s; best = c }
  })
  return best ?? {}
}

// A process is its own steps, or a base process with some steps patched or replaced.
export function stepsOf(key, processes) {
  const p = processes[key]
  if (!p.from) return p.steps
  const steps = structuredClone(stepsOf(p.from, processes))
  for (const [i, part] of Object.entries(p.patch ?? {})) {
    const { hit, pick, visual, ...rest } = part
    steps[i] = { ...steps[i], ...rest }
    if (visual) steps[i].visual = visual
    if (hit !== undefined) steps[i].visual = { ...steps[i].visual, hit }
    if (pick !== undefined) steps[i].visual = { ...steps[i].visual, pick }
  }
  for (const [i, part] of p.replace ?? []) steps[i] = { ...(steps[i] ?? {}), ...part }
  return steps
}

export const sizeOf = (label) => ({ w: Math.max(124, label.length * 7.6 + 30), h: 52 })

// Cubic curves like the canvas: horizontal tangents; an edge along one column bows out when a node sits in between.
// The label sits on the stretch no node box covers; an edge with too little of it shows its relation only in the panel.
export function curveOf(A, B, all) {
  let c1 = [A.x, A.y]
  let c2 = [B.x, B.y]
  if (Math.abs(A.x - B.x) < 10) {
    const lo = Math.min(A.y, B.y)
    const hi = Math.max(A.y, B.y)
    const blocked = all.some((n) => n !== A && n !== B && Math.abs(n.x - A.x) < 10 && n.y > lo && n.y < hi)
    const off = A.x < 300 ? -110 : 125
    if (blocked) { c1 = [A.x + off, A.y]; c2 = [B.x + off, B.y] }
  } else {
    const dx = (B.x - A.x) / 2
    c1 = [A.x + dx, A.y]; c2 = [B.x - dx, B.y]
  }
  const at = (t) => [0, 1].map((k) => (1 - t) ** 3 * [A.x, A.y][k] + 3 * (1 - t) ** 2 * t * c1[k] + 3 * (1 - t) * t * t * c2[k] + t ** 3 * [B.x, B.y][k])
  const covered = ([x, y]) => all.some((n) => Math.abs(x - n.x) <= n.w / 2 + 4 && Math.abs(y - n.y) <= n.h / 2 + 4)
  const free = []
  for (let t = 0; t <= 1.0001; t += 0.02) if (!covered(at(t))) free.push(t)
  let label = null
  if (free.length) {
    const [x0, y0] = at(free[0])
    const [x1, y1] = at(free[free.length - 1])
    if (Math.hypot(x1 - x0, y1 - y0) > 70) { const [mx, my] = at(free[Math.floor(free.length / 2)]); label = { mx, my } }
  }
  return { d: `M${A.x},${A.y} C${c1} ${c2} ${B.x},${B.y}`, label }
}

// Mutates `target` by `patch` key by key; arrays take their index as a key. Used for the sample's overlay on the bundled content.
export function deepMerge(target, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && target[k] && typeof target[k] === 'object') deepMerge(target[k], v)
    else target[k] = v
  }
  return target
}

// Bundled content plus what a demo deployment adds: accounts, the second sector and its processes and graph.
export function withSample(base, mau) {
  const all = structuredClone(base)
  deepMerge(all, mau.overlay ?? {})
  Object.assign(all.sectors.dn, mau.sectors.dn)
  all.sectors.truong = mau.sectors.truong
  Object.assign(all.processes, mau.processes)
  Object.assign(all.graph, mau.graph)
  return all
}

// Without demo accounts a question that needs a login has nothing to offer.
export function enterpriseOnly(base) {
  const all = structuredClone(base)
  all.sectors.dn.chat = all.sectors.dn.chat.filter((c) => !c.lock)
  return all
}

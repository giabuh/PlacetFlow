// SPDX-License-Identifier: Apache-2.0
// Spec 5 (C2): the reject and supplement reasons of a process, grouped into lessons. Pure: the routes read the graph and
// the administrator's choices, this file only groups, proposes a rule row and trims what a requester may see.
import { foldText } from './embed.js'
import { parseXml, byTag, NS } from '../workflow/bpmn.js'

export const SIMILAR = 0.6
export const MIN_REQUESTS = 3
const TEXT_MAX = 160
const WARNINGS_MAX = 10
export const KHOA_MAX = 300 // api.bai_hoc.khoa limit; the key and every variant are cut here so any lesson can be stored
const keyOf = (folded) => folded.slice(0, KHOA_MAX)
const MILLION = 1_000_000
// Kept off the JSON the web gets: every category with >= 2 requests, and every folded text of the cluster.
const ALL_CATEGORIES = Symbol('categories')
const VARIANTS = Symbol('variants')
const STATE_KHOA = Symbol('stateKhoa')
// The key to store a choice under: the newest state row of this lesson (a write refreshes its `at`, so it must be the row read as current), else the label's own key (one row per lesson).
export const writeKhoa = (lesson) => lesson[STATE_KHOA] ?? lesson.khoa
export const hasVariant = (lesson, khoa) => lesson[VARIANTS].has(khoa)

const tokens = (folded) => new Set(folded.split(' ').filter(Boolean))
function jaccard(a, b) {
  let both = 0
  for (const t of a) if (b.has(t)) both++
  const union = a.size + b.size - both
  return union ? both / union : 0
}
const top = (counts, n) => [...counts].sort((a, b) => b[1] - a[1]).slice(0, n)
const bump = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by)

// shortcut: greedy against each cluster's first member and a linear scan of clusters; fine for a few thousand reasons,
// switch to token indexes beyond that.
export function clusterReasons(rows) {
  const clusters = []
  for (const r of rows) {
    for (const { decision, reason } of r.reasons ?? []) {
      const text = String(reason ?? '').trim()
      const folded = foldText(text)
      if (!folded) continue
      const set = tokens(folded)
      let c = clusters.find((x) => jaccard(x.set, set) >= SIMILAR)
      if (!c) {
        c = { set, khoa: keyOf(folded), label: text, variants: new Set(), texts: new Map(), requests: new Set(), decisions: { tuChoi: 0, boSung: 0 },
          units: new Map(), categories: new Map(), first: r.at, last: r.at, rows: new Map() }
        clusters.push(c)
      }
      c.variants.add(keyOf(folded))
      const seen = c.texts.get(text)
      c.texts.set(text, { n: (seen?.n ?? 0) + 1, at: !seen || r.at > seen.at ? r.at : seen.at })
      c.requests.add(r.key)
      c.rows.set(r.key, r)
      if (decision === 'tu-choi') c.decisions.tuChoi++
      else c.decisions.boSung++
      if (r.at < c.first) c.first = r.at
      if (r.at > c.last) c.last = r.at
    }
  }
  for (const c of clusters) {
    // The most frequent original text, ties to the newest; the key follows the label.
    const best = [...c.texts].sort((a, b) => b[1].n - a[1].n || (b[1].at > a[1].at ? 1 : b[1].at < a[1].at ? -1 : 0))[0][0]
    c.label = best
    c.khoa = keyOf(foldText(best))
    for (const r of c.rows.values()) {
      if (r.unit) bump(c.units, r.unit)
      if (r.category) bump(c.categories, r.category)
    }
  }
  return clusters
}

// The text as a DMN string literal: nothing that could close or escape it, and one line.
export function dmnText(label) {
  // Idempotent: the web proposes dmnText(label) and the route cleans the text it gets back again.
  let t = String(label ?? '').replace(/\s+/g, ' ').replace(/["\\$#{}]/g, '').replace(/\s+/g, ' ').trim()
  while (t.includes('; ')) t = t.replaceAll('; ', ', ')
  return t.slice(0, TEXT_MAX).trim()
}

function proposalOf(cluster, rows, { fields, categoryLabels }) {
  const inLesson = [...cluster.rows.values()].filter((r) => r.category && Number(r.amount) > 0)
  let best = null
  for (const id of new Set(inLesson.map((r) => r.category))) {
    const mine = inLesson.filter((r) => r.category === id)
    if (mine.length < MIN_REQUESTS) continue
    const min = Math.floor(Math.min(...mine.map((r) => Number(r.amount))) / MILLION) * MILLION
    if (min <= 0) continue
    const matched = rows.filter((r) => r.category === id && Number(r.amount) >= min)
    const hits = matched.filter((r) => cluster.requests.has(r.key)).length
    const c = { id, min, matched: matched.length, hits, ratio: hits / matched.length }
    if (!best || c.ratio > best.ratio || (c.ratio === best.ratio && (c.hits > best.hits || (c.hits === best.hits && c.id < best.id)))) best = c
  }
  const text = dmnText(cluster.label)
  if (!best || best.ratio < 0.5 || !text) return null
  return { category: { field: fields.category, id: best.id, label: categoryLabels?.[best.id] ?? best.id },
    amount: { field: fields.amount, min: best.min }, text, matched: best.matched, hits: best.hits }
}

export function lessonsOf(rows, { states = [], categoryLabels = {}, fields = null } = {}) {
  const canPropose = Boolean(fields?.category && fields?.amount)
  return clusterReasons(rows).filter((c) => c.requests.size >= MIN_REQUESTS).map((c) => {
    // Several rows can match when the label changed between two choices: hidden from the newest, the rule from the newest that has one.
    const mine = states.filter((s) => c.variants.has(s.khoa)).sort((a, b) => String(b.at).localeCompare(String(a.at)))
    const state = mine[0]
    const ruled = mine.find((s) => s.luat)
    const rule = ruled ? { text: ruled.luat.text, category: ruled.luat.category, min: ruled.luat.min, version: ruled.phien_ban, by: ruled.nguoi, at: ruled.at } : null
    const unitLabel = (code) => [...c.rows.values()].find((r) => r.unit === code)?.unit_label || code
    const lesson = {
      khoa: c.khoa, text: c.label.slice(0, TEXT_MAX), count: c.decisions.tuChoi + c.decisions.boSung, requests: c.requests.size,
      tuChoi: c.decisions.tuChoi, boSung: c.decisions.boSung,
      units: top(c.units, 3).map(([code, count]) => ({ code, label: unitLabel(code), count })),
      categories: top(c.categories, 3).map(([id, count]) => ({ id, label: categoryLabels[id] ?? id, count })),
      first: c.first, last: c.last, hidden: state?.an === true, rule,
      proposal: canPropose && !rule ? proposalOf(c, rows, { fields, categoryLabels }) : null,
    }
    Object.defineProperty(lesson, ALL_CATEGORIES, { value: [...c.categories].filter(([, n]) => n >= 2).map(([id]) => id) })
    if (mine.length) Object.defineProperty(lesson, STATE_KHOA, { value: mine[0].khoa })
    Object.defineProperty(lesson, VARIANTS, { value: c.variants })
    return lesson
  }).sort((a, b) => b.requests - a.requests || b.count - a.count)
}

// What a requester may see: the text, how often, and the categories where it happened at least twice. Never a key,
// unit, amount or person.
export const warningsOf = (lessons) => lessons.filter((l) => !l.hidden).slice(0, WARNINGS_MAX)
  .map((l) => ({ text: l.text, count: l.count, categories: l[ALL_CATEGORIES] ?? l.categories.filter((c) => c.count >= 2).map((c) => c.id) }))

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
// True when a rule of the DMN's decision table adds the reason `"<text>"` for category == "<category>" and amount >= min.
const unpin = (id) => String(id ?? '').trim().replace(/__[0-9a-f]{32}$/, '')
export function ruleInDmn(xml, { categoryField, category, amountField, min, text, decision }) {
  const doc = parseXml(xml)
  // Only the reasons decision counts: a file can hold several tables (branches, lookups) with the same inputs.
  const tables = byTag(doc, NS.dmn, 'decision').filter((d) => decision === undefined || unpin(d.getAttribute('id')) === unpin(decision))
    .flatMap((d) => byTag(d, NS.dmn, 'decisionTable'))
  return tables.some((table) => {
    const kids = (node, name) => Array.from(node.childNodes).filter((n) => n.nodeType === 1 && n.localName === name)
    const exprs = kids(table, 'input').map((i) => squash(byTag(i, NS.dmn, 'text')[0]?.textContent))
    const at = (field) => exprs.indexOf(field)
    const [ci, ai] = [at(categoryField), at(amountField)]
    if (ci < 0 || ai < 0) return false
    return kids(table, 'rule').some((rule) => {
      const entries = kids(rule, 'inputEntry').map((e) => squash(e.textContent))
      return kids(rule, 'outputEntry').some((o) => squash(o.textContent) === `"${text}"`)
        && entries[ci] === `== "${category}"` && entries[ai] === `>= ${min}`
    })
  })
}

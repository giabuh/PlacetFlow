// SPDX-License-Identifier: Apache-2.0
// Registers held in memory behind the server's own rules (registers/service.ts): what SQL 038, 044, 050, 054 and 055 do with them, for the mock app
// and for the tests of the screens.
import { rule, type Notice, type Rule } from '../../server/registers/automation.ts'
import { inspectionList } from '../../server/registers/inspection-list.ts'
import { access, fold, lifecycle, unitTeam, UNIT, type Actor, type Book, type Entry, type Team, type Unit } from '../../server/registers/model.ts'
import type { Change } from '../../server/registers/routes.ts'
import { registers, type Store } from '../../server/registers/service.ts'
import { showDay, today } from '../../server/workflow/day.ts'
import { HttpError } from '../../server/errors.ts'
import { apiError } from '../src/core/api-error.ts'

type Run = { origin: string; finished_at: string; result: { due: number; created: number; unmatched: number } }
export function registerMemory(teams: () => Team[], units: () => Unit[] = () => [], staff: () => Record<string, string> = () => ({})) {
  const books: Book[] = []
  const rows = new Map<string, Entry[]>()
  const used = new Set<string>() // rows a case uses
  const open = new Map<string, { key: string; name: string; columns: string[]; allowedAt: string }[]>()
  const changes: { book: string; actor: string; at: string; action: string; details: Record<string, unknown>; ids: string[] }[] = []
  const rules = new Map<string, { version: number; config: Rule | null; history: Run[] }>()
  const told = new Set<string>(), skipped = new Set<string>()
  const sheetOf = (b: Book) => ({ ...b, rows: rows.get(b.id) ?? [], teams: [...teams(), ...units().map(unitTeam)] })
  const dueIn = (b: Book, config: Rule) => {
    const { ready, problems } = inspectionList(sheetOf(b), config, today())
    return { ready, unmatched: problems.filter((p) => p.status === 'unmatched') }
  }
  const byCode = (b: Book, code: string) => rows.get(b.id)!.find((r) => r.code === code)!
  const place = (b: Book, item: string, due: string, version = 0) => [b.id, item, due, version].join('|')
  function sweep(b: Book, origin: string) {
    const current = rules.get(b.id)
    if (!current?.config) return { due: 0, created: 0, unmatched: 0 }
    const { ready, unmatched } = dueIn(b, current.config)
    const waiting = [...ready, ...unmatched].filter((r) => !skipped.has(place(b, byCode(b, r.code).id, r.due!, current.version)))
    let created = 0
    for (const r of waiting) if (r.team) { const at = place(b, byCode(b, r.code).id, r.due!) + r.team; if (!told.has(at)) { told.add(at); created++ } }
    const result = { due: waiting.length, created, unmatched: waiting.filter((r) => !r.team).length }
    current.history = [{ origin, finished_at: new Date().toISOString(), result }, ...current.history].slice(0, 10)
    return result
  }
  const note = (b: Book, actor: string, action: string, details: Record<string, unknown>, ids: string[] = []) => { b.revision++; changes.unshift({ book: b.id, actor, at: new Date().toISOString(), action, details, ids }) }

  const store: Store = {
    teams: async () => teams(),
    units: async () => units(),
    unit: async (login) => staff()[login] ?? null,
    // As many people as the staff list of the mock has; a group has two.
    sees: async ({ readers, editor, unit }) => [...(unit ? [{ group: UNIT + unit, others: Object.values(staff()).filter((u) => u === unit).length - 1, me: true }] : []),
      ...[...new Set([editor, ...readers])].flatMap((g) => (g ? [{ group: g, others: units().some((u) => u.head === g) ? 0 : 2, me: units().some((u) => u.head === g) }] : []))],
    books: async () => structuredClone(books),
    rows: async (id) => structuredClone(rows.get(id) ?? []),
    sizes: async (ids) => ids.map((book) => ({ book, size: rows.get(book)?.length ?? 0 })),
    async create(def) {
      const b = { ...def, id: crypto.randomUUID(), revision: 1 }
      books.push(b)
      rows.set(b.id, [])
      return structuredClone(b)
    },
    async apply(book, actor, change) {
      const b = books.find((x) => x.id === book.id && x.revision === book.revision)
      if (!b) return false
      const data = rows.get(b.id)!
      if (change.action === 'insert') {
        const added = change.data.map((r) => ({ ...r, id: crypto.randomUUID() }))
        data.push(...added)
        note(b, actor, 'insert', { count: added.length }, added.map((r) => r.id))
      } else if (change.action === 'upgrade' || change.action === 'detach' || change.action === 'restore-template') {
        b.previous_template = change.action === 'restore-template' ? null : { name: b.name, fields: b.fields, template: b.template }
        Object.assign(b, change.data)
        note(b, actor, change.action, {})
      } else if (change.action === 'share') { Object.assign(b, change.data); note(b, actor, 'share', change.data) }
      else if ('id' in change.data) {
        const { id, column, reason } = change.data, row = data.find((r) => r.id === id)!
        const before = row.fields[column]
        if (change.action === 'edit') row.fields = change.data.fields
        else {
          row.fields[column] = change.action === 'request-retirement' ? lifecycle.pending : change.action === 'approve-retirement' ? lifecycle.retired : lifecycle.active
          row.retirement_reason = change.action === 'request-retirement' ? reason : null
        }
        note(b, actor, change.action, { id, column, reason, before, after: row.fields[column] }, [id])
      }
      if (rules.get(b.id)?.config?.data && (change.action === 'insert' || change.action === 'edit')) sweep(b, 'data')
      return true
    },
    async care(book, actor, { action, data }) {
      const b = books.find((x) => x.id === book.id && x.revision === book.revision && x.owner === actor)
      if (!b || !!b.retired_at !== (action === 'reopen')) return 'stale'
      const list = rows.get(b.id)!
      if (action === 'rename') { note(b, actor, action, { before: b.name, after: data.name }); b.name = data.name }
      if (action === 'columns') {
        const config = rules.get(b.id)?.config
        if (config && (data.fields[config.due]?.hidden || data.fields[config.team]?.hidden)) return 'reminder'
        const added = data.fields.slice(b.fields.length)
        for (const r of list) r.fields.push(...added.map((f) => (f.type === 'status' ? 'Chờ xử lý' : f.type === 'lifecycle' ? lifecycle.active : '')))
        note(b, actor, action, { before: b.fields, after: data.fields })
        b.fields = data.fields
      }
      if (action === 'code') {
        const row = list.find((r) => r.id === data.id)!
        if (list.some((r) => r !== row && fold(r.code) === fold(data.code))) return 'taken'
        note(b, actor, action, { id: row.id, before: row.code, after: data.code }, [row.id])
        row.code = data.code
      }
      if (action === 'fill') {
        const blank = list.filter((r) => r.fields[data.column] === '')
        for (const r of blank) r.fields[data.column] = data.value
        note(b, actor, action, { column: data.column, count: blank.length }, blank.map((r) => r.id))
      }
      if (action === 'remove') {
        const row = list.find((r) => r.id === data.id)!
        if (used.has(row.id)) return 'used'
        if (books.some((x) => x.parent === b.id && rows.get(x.id)!.some((r) => r.linked === row.id))) return 'linked'
        rows.set(b.id, list.filter((r) => r !== row))
        note(b, actor, action, { id: row.id, code: row.code }, [row.id])
      }
      if (action === 'retire') {
        if (open.get(b.id)?.length) return 'open'
        if (books.some((x) => x.parent === b.id && !x.retired_at)) return 'parent'
        b.retired_at = new Date().toISOString()
        note(b, actor, action, {})
      }
      if (action === 'reopen') {
        if (books.some((x) => x.id === b.parent && x.retired_at)) return 'parent-retired'
        b.retired_at = null
        note(b, actor, action, {})
      }
      return 'ok'
    },
    usedBy: async () => 'hồ sơ “Máy in tầng 2 kẹt giấy liên tục”',
  }

  // Whoever is in a unit, or heads it, is one of its people.
  const isFor = (group: string, b: Book, who: Actor) => who.roles.includes(group) || (group === UNIT + b.unit && (who.unit === b.unit || !!who.heads?.some((u) => u.id === b.unit)))
  function notices(who: Actor): Notice[] {
    return books.flatMap((b) => {
      const config = rules.get(b.id)?.config
      if (!config || b.retired_at || !access(b, who)) return []
      const label = b.fields.findIndex((f, i) => f.type === 'text' && !f.hidden && i !== config.team)
      return dueIn(b, config).ready.flatMap((r) => {
        const row = byCode(b, r.code)
        return told.has(place(b, row.id, r.due!) + r.team) && isFor(r.team!, b, who)
          ? [{ book: b.id, name: b.name, item: row.id, code: row.code, label: String(row.fields[label] ?? '') || null, due: r.due!, recipient: r.team! }] : []
      })
    }).sort((a, b) => a.due.localeCompare(b.due))
  }
  function checked(id: string, item: string, { due, next }: { due: string; next: string }, who: Actor) {
    const b = books.find((x) => x.id === id)
    if (!b || !notices(who).some((n) => n.item === item && n.due === due)) throw apiError(409, { message: 'Dòng này không còn chờ bạn kiểm tra. Có thể người khác vừa làm xong.' })
    if (due >= today() && next <= due) throw apiError(400, { message: `Lần kiểm tra tới phải sau ngày ${showDay(due)}.` })
    if (next <= today()) throw apiError(400, { message: 'Ngày kiểm tra tiếp theo phải sau hôm nay.' })
    const column = rules.get(id)!.config!.due
    rows.get(id)!.find((r) => r.id === item)!.fields[column] = next
    note(b, who.id, 'checked', { id: item, column, before: due, after: next }, [item])
    return { checked: true }
  }
  const history = (id: string, who: Actor, row: string | null): Change[] => changes.filter((c) => c.book === id && (!row || c.ids.includes(row))).slice(0, 50)
    .map((c) => ({ at: c.at, by: c.actor === who.id ? 'Trần Thị Bình' : 'Lê Văn Cường', me: c.actor === who.id, action: c.action, details: c.details }))

  function inspection(b: Book, what: string | undefined, body?: { config?: Rule | null; action?: string; item?: string; day?: string }) {
    const current = rules.get(b.id) ?? { version: 0, config: null, history: [] }
    if (!body) {
      const exceptions = current.config ? dueIn(b, current.config).unmatched.map((r) => ({ item: byCode(b, r.code).id, code: r.code, due: r.due!, version: current.version }))
        .filter((x) => told.size + current.history.length > 0 && !skipped.has(place(b, x.item, x.due, current.version))) : []
      return { exceptions, history: current.history, version: current.version, config: current.config }
    }
    if (what === 'resolve') { skipped.add(place(b, body.item!, body.day!, current.version)); return { skipped: true } }
    if (what) return { ...sweep(b, what), duplicate: false }
    const next = { version: current.version + 1, config: body.config ? rule(b, body.config) : null, history: current.history }
    rules.set(b.id, next)
    return { version: next.version, config: next.config }
  }
  // A refusal has the shape the API client gives it.
  const ask = (who: Actor, id?: string, body?: unknown) => registers(store, who, id, body).catch((e) => { throw e instanceof HttpError ? apiError(e.status, { message: e.message, code: e.code }) : e })
  return { books, rows, used, open, ask, notices, checked, history, inspection, sweep }
}

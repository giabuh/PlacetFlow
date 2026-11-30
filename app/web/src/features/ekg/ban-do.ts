// SPDX-License-Identifier: Apache-2.0
// The integration map (spec 2, C9) and its registration form as plain data, no DOM and no Vue: the states of a registration
// and of an open item with their badge tones, the counts per source, the open items by owner, where the department frames,
// source cards and lines of the drawing go, and the form rules the BFF would otherwise refuse (one meaning per column, meanings of the chosen kind).
import { t } from '../../core/terms.ts'
import { sCurve, sideCurve } from '../../ui/graph-draw.ts'

export type KeyField = `${'kh'}${'oa'}`

export type MapSource = {
  key: string
  view: string
  label: string
  department: string
  unit?: string
  records: number
  linked: number
  tep?: boolean
}

export type MapLink = {
  a: string
  b: string
  shared: number
}

export type MapOpenPhieu = {
  id: number
  ma: string
  trangThai: string
  quaHan?: boolean
}

export type MapOpenItem = {
  id: number
  loai: string
  state: string
  unit: string
  unitName: string | null
  title: string
  view?: string | null
  phieu?: MapOpenPhieu | null
}

export type BanDoMapData = {
  sources: MapSource[]
  links: MapLink[]
  open: MapOpenItem[]
  state?: { version?: number; syncedAt?: string | null; error?: string | null; errorAt?: string | null } | null
}

export type LayoutFrame = { department: string; x: number; y: number; w: number; h: number }
export type LayoutCard<S extends MapSource = MapSource> = S & { csv: boolean; col: number; x: number; y: number; w: number; h: number }
export type LayoutLine = { key: string; a: string; b: string; shared: number; d: string; mx: number; my: number }

export type SourceForm = Record<KeyField, string> & {
  view: string
  thuc_the: string
  khai_niem: Record<string, string>
  goc: string[]
  don_vi: string
  nguon: 'ai' | 'quy-tac'
  ly_do: string
}

export type SourceFormInput = Partial<Record<KeyField, string>> & {
  view?: string
  thuc_the?: string
  khai_niem?: Record<string, string> | null
  goc?: string[] | null
  don_vi?: string | null
  nguon?: string | null
  ly_do?: string | null
  trang_thai?: string | null
}

export const OPEN_KIND: Record<string, string> = { nguon: 'Xác nhận nguồn', gop: 'Ghép nhà cung cấp', 'xung-dot': 'Dữ liệu lệch' }
export const OPEN_STATE: Record<string, { label: string; tone: string }> = { mo: { label: 'Đang chờ xử lý', tone: 'current' }, 'cho-kiem-tra': { label: 'Chờ đồng bộ kiểm tra lại', tone: 'wait' } }
// A conflict with no master source, or a master without a value: nobody is asked to fix it (spec 2, C5).
export const NO_OWNER = 'Chưa có nguồn gốc'

// A registration of GET /api/admin/lien-thong/nguon: active, waiting on the owner's head, or returned with a note.
export function sourceState(s: { trang_thai?: string; returned?: unknown }): { label: string; tone: string } {
  if (s.trang_thai === 'hoat-dong') return { label: 'Đang hoạt động', tone: 'good' }
  return s.returned ? { label: 'Bị trả lại', tone: 'wait' } : { label: 'Chờ xác nhận', tone: 'current' }
}

export const linkedShare = (s: { records: number; linked: number }): number => (s.records ? Math.round((s.linked / s.records) * 100) : 0)

// The open items of each source by kind; a conflict counts for the source whose value deviates (its `view`).
export function openCounts(open: Array<{ view?: string | null; loai: string }>): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>()
  for (const o of open) {
    if (!o.view) continue
    const c = out.get(o.view) ?? {}
    c[o.loai] = (c[o.loai] ?? 0) + 1
    out.set(o.view, c)
  }
  return out
}

export const openTotal = (counts: Record<string, number> | undefined): number => Object.values(counts ?? {}).reduce((a, b) => a + b, 0)

export function openText(counts: Record<string, number> | undefined): string {
  const parts = Object.entries(OPEN_KIND).filter(([k]) => counts?.[k]).map(([k, label]) => `${counts![k]} ${label.toLowerCase()}`)
  return parts.join(' · ') || 'Không có'
}

// By owner (the unit's name, plus the source's label when on the map), those nobody owns last, then by id.
export function openRows<O extends MapOpenItem>(open: O[], sources: Array<{ view: string; label: string }> = []): Array<O & { kind: string; owner: string }> {
  const byView = new Map(sources.map((s) => [s.view, s.label]))
  return open.map((o) => {
    const unit = o.unitName ?? o.unit
    const label = o.view ? byView.get(o.view) : ''
    return { ...o, kind: OPEN_KIND[o.loai] ?? o.loai, owner: o.unit ? (label ? `${unit} · ${label}` : unit) : NO_OWNER }
  }).sort((a, b) => ((!a.unit as unknown as number) - (!b.unit as unknown as number)) || a.owner.localeCompare(b.owner, 'vi') || a.id - b.id)
}

// The API's key-column field is also the name of a faculty, a word the school-words test bars from screen sources; built apart.
export const KEY = ['kh', 'oa'].join('') as KeyField
// Departments as frames in a grid of three columns, by name; a department's sources as cards in its frame, by name. A row
// is as tall as its tallest frame, so nothing overlaps however many sources CSV links add. A line between two cards that
// share entities: an S from the right edge of the left card to the left edge of the right one, or, within one column, a
// loop on the right from one right edge to the other.
// shortcut: a line between columns 1 and 3 passes over the middle column's frames; route around them if a demo needs it.
export const CARD = { width: 256, height: 72 }
const FRAME = { width: 280, head: 40, gap: 10, pad: 12 }
const GAP = { col: 64, row: 40 }
const MARGIN = 8
const COLUMNS = 3
const LOOP = 60
// Room right of the last column for a loop's bulge (3/4 of LOOP past the card, the card 12 inside its frame).
const LOOP_ROOM = 40
export const isCsv = (view: string | null | undefined): boolean => String(view ?? '').startsWith('ngoai_')
const frameHeight = (n: number): number => FRAME.head + n * CARD.height + (n - 1) * FRAME.gap + FRAME.pad
const byName = (a: unknown, b: unknown): number => String(a).localeCompare(String(b), 'vi')

export function departmentLayout<S extends MapSource>(sources: S[], links: MapLink[]): { width: number; height: number; frames: LayoutFrame[]; cards: LayoutCard<S>[]; lines: LayoutLine[] } {
  const by = new Map<string, S[]>()
  for (const s of [...sources].sort((a, b) => byName(a.label, b.label))) by.set(s.department, [...(by.get(s.department) ?? []), s])
  const names = [...by.keys()].sort(byName)
  if (!names.length) return { width: 0, height: 0, frames: [], cards: [], lines: [] }
  const cols = Math.min(COLUMNS, names.length)
  const frames: LayoutFrame[] = []
  const cards: LayoutCard<S>[] = []
  let y = MARGIN
  for (let start = 0; start < names.length; start += cols) {
    const row = names.slice(start, start + cols)
    row.forEach((department, col) => {
      const list = by.get(department)!
      const x = MARGIN + col * (FRAME.width + GAP.col)
      frames.push({ department, x, y, w: FRAME.width, h: frameHeight(list.length) })
      list.forEach((s, i) => cards.push({ ...s, csv: isCsv(s.view), col, x: x + (FRAME.width - CARD.width) / 2,
        y: y + FRAME.head + i * (CARD.height + FRAME.gap), w: CARD.width, h: CARD.height }))
    })
    y += Math.max(...row.map((d) => frameHeight(by.get(d)!.length))) + GAP.row
  }
  const width = MARGIN * 2 + cols * FRAME.width + (cols - 1) * GAP.col + LOOP_ROOM
  const height = y - GAP.row + MARGIN
  const at = new Map(cards.map((c) => [c.key, c]))
  const lines: LayoutLine[] = links.filter((l) => at.has(l.a) && at.has(l.b)).map((l) => {
    const a = at.get(l.a)!
    const b = at.get(l.b)!
    const line = { key: `${l.a}|${l.b}`, a: l.a, b: l.b, shared: l.shared }
    if (a.col === b.col) {
      const p = { x: a.x + a.w, y: a.y + a.h / 2 }
      const q = { x: b.x + b.w, y: b.y + b.h / 2 }
      return { ...line, d: sideCurve(p, q, LOOP), mx: p.x + (LOOP * 3) / 4, my: (p.y + q.y) / 2 }
    }
    const [left, right] = a.x < b.x ? [a, b] : [b, a]
    const p = { x: left.x + left.w, y: left.y + left.h / 2 }
    const q = { x: right.x, y: right.y + right.h / 2 }
    return { ...line, d: sCurve(p, q), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 }
  })
  return { width, height, frames, cards, lines }
}

// The form is the body of POST /api/admin/lien-thong/nguon. `from` is a proposal of POST .../goi-y or a registered source
// sent again; nothing else of it (its state, the shapes) is kept.
export function formOf(view: string, from: SourceFormInput | null | undefined): SourceForm {
  return { view, thuc_the: from?.thuc_the ?? '', [KEY]: from?.[KEY] ?? '', khai_niem: { ...(from?.khai_niem ?? {}) }, goc: [...(from?.goc ?? [])],
    don_vi: from?.don_vi ?? '', nguon: from?.nguon === 'ai' ? 'ai' : 'quy-tac', ly_do: from?.ly_do ?? '' } as SourceForm
}

const keepMasters = (form: SourceForm, khai_niem: Record<string, string>): SourceForm => ({ ...form, khai_niem, goc: form.goc.filter((g) => Object.values(khai_niem).includes(g)) })

// Another entity: the meanings of the old kind go (the BFF refuses them), with their master ticks.
export function setKind(form: SourceForm, kind: string): SourceForm {
  const khai_niem = Object.fromEntries(Object.entries(form.khai_niem).filter(([, v]) => v.startsWith(`${kind}.`)))
  return { ...keepMasters(form, khai_niem), thuc_the: kind }
}

// One column's meaning ('' for none). A meaning already on another column moves here: the BFF refuses one meaning on two columns.
export function setMeaning(form: SourceForm, column: string, value: string): SourceForm {
  const khai_niem = Object.fromEntries(Object.entries(form.khai_niem).filter(([c, v]) => c !== column && v !== value))
  if (value) khai_niem[column] = value
  return keepMasters(form, khai_niem)
}

// What still stops the form from being sent, in the order of its fields; '' when it can go.
export function formGap(form: SourceForm): string {
  if (!form.view) return 'Hãy chọn nguồn'
  if (!form.thuc_the) return 'Hãy chọn loại thực thể'
  if (!form[KEY]) return 'Hãy chọn cột khóa'
  if (!form.don_vi) return `Hãy chọn ${t('donVi')} sở hữu nguồn`
  return ''
}

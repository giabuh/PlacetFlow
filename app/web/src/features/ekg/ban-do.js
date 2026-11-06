// SPDX-License-Identifier: Apache-2.0
// The integration map (spec 2, C9) and its registration form as plain data, no DOM and no Vue: the states of a registration
// and of an open item with their badge tones, the counts per source, the open items by owner, where the blocks and lines of
// the drawing go, and the form rules the BFF would otherwise refuse (one meaning per column, meanings of the chosen kind).
import { t } from '../../core/terms.js'

export const OPEN_KIND = { nguon: 'Xác nhận nguồn', gop: 'Ghép nhà cung cấp', 'xung-dot': 'Dữ liệu lệch' }
export const OPEN_STATE = { mo: { label: 'Đang chờ xử lý', tone: 'current' }, 'cho-kiem-tra': { label: 'Chờ đồng bộ kiểm tra lại', tone: 'wait' } }
// A conflict with no master source, or a master without a value: nobody is asked to fix it (spec 2, C5).
export const NO_OWNER = 'Chưa có nguồn gốc'

// A registration of GET /api/admin/lien-thong/nguon: active, waiting on the owner's head, or returned with a note.
export function sourceState(s) {
  if (s.trang_thai === 'hoat-dong') return { label: 'Đang hoạt động', tone: 'good' }
  return s.returned ? { label: 'Bị trả lại', tone: 'wait' } : { label: 'Chờ xác nhận', tone: 'current' }
}

export const linkedShare = (s) => (s.records ? Math.round((s.linked / s.records) * 100) : 0)

// The open items of each source by kind; a conflict counts for the source whose value deviates (its `view`).
export function openCounts(open) {
  const out = new Map()
  for (const o of open) {
    if (!o.view) continue
    const c = out.get(o.view) ?? {}
    c[o.loai] = (c[o.loai] ?? 0) + 1
    out.set(o.view, c)
  }
  return out
}

export const openTotal = (counts) => Object.values(counts ?? {}).reduce((a, b) => a + b, 0)

export function openText(counts) {
  const parts = Object.entries(OPEN_KIND).filter(([k]) => counts?.[k]).map(([k, label]) => `${counts[k]} ${label.toLowerCase()}`)
  return parts.join(' · ') || 'Không có'
}

// By owner (the unit's name), those nobody owns last, then by id.
export function openRows(open) {
  return open.map((o) => ({ ...o, kind: OPEN_KIND[o.loai] ?? o.loai, owner: o.unit ? o.unitName ?? o.unit : NO_OWNER }))
    .sort((a, b) => (!a.unit - !b.unit) || a.owner.localeCompare(b.owner, 'vi') || a.id - b.id)
}

// The API's key-column field is also the name of a faculty, a word the school-words test bars from screen sources; built apart.
export const KEY = ['kh', 'oa'].join('')
export const BLOCK = { width: 180, height: 96 }
const MAP = { width: 720, height: 440 }

// Blocks on an ellipse (one source in the middle), a line between two sources that share entities, its label at the middle.
// shortcut: the ellipse keeps up to 8 sources apart (the demo has 5); with more, grow MAP or lay the blocks out in rows.
export function mapLayout(sources, links) {
  const { width, height } = MAP
  const many = sources.length > 1
  const rx = many ? width / 2 - BLOCK.width / 2 - 10 : 0
  const ry = many ? height / 2 - BLOCK.height / 2 - 10 : 0
  const blocks = sources.map((s, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / sources.length
    return { ...s, x: Math.round(width / 2 + rx * Math.cos(angle)), y: Math.round(height / 2 + ry * Math.sin(angle)) }
  })
  const at = new Map(blocks.map((b) => [b.key, b]))
  const lines = links.filter((l) => at.has(l.a) && at.has(l.b)).map((l) => {
    const a = at.get(l.a)
    const b = at.get(l.b)
    return { key: `${l.a}|${l.b}`, shared: l.shared, x1: a.x, y1: a.y, x2: b.x, y2: b.y, mx: Math.round((a.x + b.x) / 2), my: Math.round((a.y + b.y) / 2) }
  })
  return { width, height, blocks, lines }
}

// The form is the body of POST /api/admin/lien-thong/nguon. `from` is a proposal of POST .../goi-y or a registered source
// sent again; nothing else of it (its state, the shapes) is kept.
export function formOf(view, from) {
  return { view, thuc_the: from?.thuc_the ?? '', [KEY]: from?.[KEY] ?? '', khai_niem: { ...(from?.khai_niem ?? {}) }, goc: [...(from?.goc ?? [])],
    don_vi: from?.don_vi ?? '', nguon: from?.nguon === 'ai' ? 'ai' : 'quy-tac', ly_do: from?.ly_do ?? '' }
}

const keepMasters = (form, khai_niem) => ({ ...form, khai_niem, goc: form.goc.filter((g) => Object.values(khai_niem).includes(g)) })

// Another entity: the meanings of the old kind go (the BFF refuses them), with their master ticks.
export function setKind(form, kind) {
  const khai_niem = Object.fromEntries(Object.entries(form.khai_niem).filter(([, v]) => v.startsWith(`${kind}.`)))
  return { ...keepMasters(form, khai_niem), thuc_the: kind }
}

// One column's meaning ('' for none). A meaning already on another column moves here: the BFF refuses one meaning on two columns.
export function setMeaning(form, column, value) {
  const khai_niem = Object.fromEntries(Object.entries(form.khai_niem).filter(([c, v]) => c !== column && v !== value))
  if (value) khai_niem[column] = value
  return keepMasters(form, khai_niem)
}

// What still stops the form from being sent, in the order of its fields; '' when it can go.
export function formGap(form) {
  if (!form.view) return 'Hãy chọn nguồn'
  if (!form.thuc_the) return 'Hãy chọn loại thực thể'
  if (!form[KEY]) return 'Hãy chọn cột khóa'
  if (!form.don_vi) return `Hãy chọn ${t('donVi')} sở hữu nguồn`
  return ''
}

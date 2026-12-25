// SPDX-License-Identifier: Apache-2.0
// What has to be put right in the data of a unit, as one list: the open items of GET /api/lien-thong/ban-do (values that differ, a vendor
// or a source to confirm) and the change tickets of GET /api/lien-thong/phieu, each with its state in plain words. No DOM and no Vue.
import type { PhieuSourceGroup, PhieuView } from '../../../../server/ekg/types.ts'
import { t, T } from '../../core/terms.ts'
import { ago, dateTime } from '../../core/format.ts'
import { KEY } from './ban-do.ts'
import { byHand, changeLines, correction, doubts, KIND_TITLE, placeOf, readFrom } from './lien-thong.ts'
import type { MapOpenItem, MapSource } from './ban-do.ts'

export type OpenItem = MapOpenItem & { taoLuc?: string; nguoiXuLy?: string; viecId?: string }
export type Viec = {
  id: string // of its row: phieu-7, xung-dot-3
  item?: number // the open item it also stands for
  viecId?: string // the step this person may do
  kind: 'xung-dot' | 'gop' | 'nguon' | 'phieu'
  title: string
  lines: string[] // what changes
  meta: string
  state: { label: string; tone: 'wait' | 'current' | 'good' | 'neutral' | 'bad' }
  note: string // why it was refused, why it could not be sent
  group: 'ban' | 'cho' | 'xong'
  at: string
  upload?: string // the file whose new version settles it
  ticket?: PhieuView
}

const head = (unit: string) => `trưởng ${unit}`
export const plain = (title: string): string => title.replace(/^(Dữ liệu lệch|Xác nhận nguồn dữ liệu): /, '')

const SYSTEM = new Set(['he-thong', 'system', 'placetflow-bff', 'service-account-placetflow-bff'])
export const actorOf = (by: string | null | undefined): string => (!by || SYSTEM.has(by) ? 'Hệ thống' : by)
// The states as they stand in the history of a ticket, where no reader is addressed.
export const HISTORY: Record<string, string> = { 'cho-xac-nhan': 'Có yêu cầu', 'dang-ap-dung': 'Đồng ý sửa', 'da-gui': 'Phần mềm của phòng đã nhận', 'da-khop': 'Đã thấy giá trị mới', 'tu-choi': 'Không đồng ý sửa', 'gui-loi': 'Chưa gửi được' }

function stateOf(p: PhieuView): Pick<Viec, 'state' | 'note' | 'group'> {
  const mine = Boolean(p.viecId), group = mine ? 'ban' : 'cho'
  const late = <S extends Viec['state']>(state: S): Viec['state'] => (p.quaHan ? { label: `${state.label}, đã quá hạn`, tone: 'bad' } : state)
  switch (p.trangThai) {
    case 'cho-xac-nhan': return { state: late(mine ? { label: 'Chờ bạn xác nhận', tone: 'wait' } : { label: `Chờ ${head(p.phongBan)}`, tone: 'current' }), note: '', group }
    case 'dang-ap-dung': return { state: late(mine ? { label: 'Chờ bạn sửa', tone: 'wait' } : { label: 'Đang sửa', tone: 'current' }), group,
      note: mine ? `Bạn cần tự ${byHand(placeOf(p))}. Yêu cầu tự đóng khi thấy giá trị mới.` : '' }
    case 'da-gui': return { state: late({ label: 'Đang sửa', tone: 'current' }), note: 'Phần mềm của phòng đã nhận, chờ đọc lại.', group: 'cho' }
    case 'gui-loi': return { state: { label: 'Chưa gửi được', tone: 'bad' }, note: p.guiLoi ?? '', group: 'cho' }
    case 'da-khop': return { state: { label: 'Đã xong', tone: 'good' }, note: '', group: 'xong' }
    case 'tu-choi': {
      const no = [...p.nhatKy].reverse().find((h) => h.trangThai === 'tu-choi')
      return { state: { label: 'Bị từ chối', tone: 'neutral' }, note: [no?.ghiChu || p.loiNhan, !p.loiNhan && no?.boi && actorOf(no.boi)].filter(Boolean).join(' · '), group: 'xong' }
    }
    default: return { state: { label: p.trangThai, tone: 'neutral' }, note: '', group: 'cho' }
  }
}

function ofTicket(p: PhieuView, source: string): Viec {
  const conflict = p.lyDo?.loai === 'xung-dot'
  return { id: `phieu-${p.id}`, viecId: p.viecId, kind: 'phieu', ticket: p, lines: changeLines(p), at: p.doiLuc ?? p.taoLuc, ...stateOf(p),
    title: conflict ? plain(p.lyDo.tieuDe || KIND_TITLE['xung-dot']!) : `${p.thaoTac === 'sua' ? 'Sửa' : 'Thêm'} ${p[KEY].giaTri} trong ${source}`,
    meta: [!p.viecId && p.phongBan, !conflict && p.lyDo?.tieuDe && `theo ${t('hoSo')} “${p.lyDo.tieuDe}”`, ago(p.taoLuc)].filter(Boolean).join(' · '),
    upload: p.muc === 'tep' && p.viecId && p.trangThai === 'dang-ap-dung' ? p.view.replace(/^ngoai_/, '') : undefined }
}

const isOpen = (p: PhieuView) => !['da-khop', 'tu-choi'].includes(p.trangThai)
const RANK = { ban: 0, cho: 1, xong: 2 }
// A ticket an open item led to stands for that item; the oldest waiting first, then the newest of what is over.
export function viecOf(open: OpenItem[], sources: MapSource[], groups: PhieuSourceGroup[]): Viec[] {
  const tickets = groups.flatMap((g) => g.phieu.map((p) => ofTicket(p, g.nhan)))
  const items = open.flatMap((o): Viec[] => {
    const led = o.phieu && tickets.find((x) => x.ticket!.id === o.phieu!.id && isOpen(x.ticket!))
    if (led) { led.item = o.id; return [] }
    const source = sources.find((s) => s.view === o.view)
    const mine = Boolean(o.viecId)
    return [{ id: `xung-dot-${o.id}`, item: o.id, viecId: o.viecId, kind: (o.loai in KIND_TITLE ? o.loai : 'nguon') as Viec['kind'], lines: [], note: '', at: o.taoLuc ?? '',
      title: o.loai === 'nguon' ? plain(o.title) : KIND_TITLE[o.loai] ?? o.title,
      meta: [!mine && (o.unitName ?? (o.nguoiXuLy || 'Chưa giao')), o.loai !== 'nguon' && source?.label, ago(o.taoLuc)].filter(Boolean).join(' · '),
      group: mine ? 'ban' : 'cho',
      state: o.state !== 'mo' ? { label: 'Đang sửa', tone: 'current' } : mine ? { label: 'Chờ bạn xác nhận', tone: 'wait' } : { label: o.unitName ? `Chờ ${head(o.unitName)}` : `Chờ ${(o.nguoiXuLy || 'người phụ trách').replace(/^./, (c) => c.toLowerCase())}`, tone: 'current' } }]
  })
  return [...items, ...tickets].sort((a, b) => RANK[a.group] - RANK[b.group] || (a.group === 'xong' ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)))
}

// The two values of a conflict a unit settles against the other's, from its proposal (GET /api/tasks/:id/lien-thong); null when there is no
// one value to follow, so the step's own page has to ask.
export type Proposal = { loai?: string; concept?: string; conceptLabel?: string; entityLabel?: string; master?: { department: string } | null; deviating?: { view: string } | null; members?: { view: string; label?: string; department: string; value: string; master?: boolean; muc?: string; docLuc?: string | null }[] }
export type Differing = { title: string; ours: string; theirs: string; other: string; oursFrom: string; theirsFrom: string; doubts: string[]; fix: ReturnType<typeof correction> }
export function differing(p: Proposal | null | undefined): Differing | null {
  if (p?.loai !== 'xung-dot' || !p.master) return null
  const ours = p.members?.find((m) => m.view === p.deviating?.view), theirs = p.members?.find((m) => m.master)
  if (!ours || !theirs) return null
  return { title: `${p.conceptLabel} của ${p.entityLabel}`, ours: ours.value, theirs: theirs.value, other: ours.department === theirs.department ? 'nguồn khác của phòng' : theirs.department,
    oursFrom: readFrom(ours), theirsFrom: readFrom(theirs), doubts: doubts(p), fix: correction({ muc: ours.muc, nguon: ours.label, phongBan: ours.department }) }
}
// A long number on a button: its end is what tells two apart.
export const tail = (value: string): string => (value.length > 8 ? `…${value.slice(-4)}` : value)

export const foundLine = (p: PhieuView): string => (p.khopLuc ? `${T('phongBan')} đã có giá trị mới, thấy lúc ${dateTime(p.khopLuc)}.` : '')

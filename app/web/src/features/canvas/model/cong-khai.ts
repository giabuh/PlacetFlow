// SPDX-License-Identifier: Apache-2.0
// Op builders for the public-service settings (spec 2026-12-05 dich-vu-cong-khai, sections 3 and 18.5): the process's
// "Công khai" and retention, a staff block's "Gọi theo số thứ tự", a start field's personal data. ops.ts sets values and
// has no delete, so a setting is turned off by replacing its parent object without the key.
import type { CanvasField, CanvasGraph, CanvasNode, GraphOp } from './types.ts'
import type { CongKhai, Personal } from '../../../../../server/workflow/cong-khai.ts'

// The server's CONG_KHAI_DEFAULTS plus the first prefix; a test pins them together.
export const MAC_DINH = { tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }

// "Đăng ký hộ tịch" -> "dang-ky-ho-tich": the service code in /dich-vu/<code>.
export function maTuTen(ten: string): string {
  const ma = ten.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  return ma || 'dich-vu'
}
export const chuanTienTo = (v: string): string => v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) || 'A'
export const gioiHan = (v: string, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(Number(v)) || min))

const thayQuyTrinh = (process: object): GraphOp[] => [{ op: 'setProcess', path: 'process', value: process }]

// A public service names the groups that issue numbers on site (kiosk, counter staff): "everyone" becomes an empty pick list.
export const batCongKhai = (g: CanvasGraph): GraphOp[] => [
  { op: 'setProcess', path: 'process.congKhai', value: { ma: maTuTen(g.process.name), ...MAC_DINH } },
  ...(g.process.starters === null ? [{ op: 'setProcess', path: 'process.starters', value: [] } as GraphOp] : []),
]
export const tatCongKhai = (g: CanvasGraph): GraphOp[] => { const { congKhai: _bo, ...con } = g.process; return thayQuyTrinh(con) }
export const datCongKhai = (g: CanvasGraph, doi: Partial<CongKhai>): GraphOp[] => [{ op: 'setProcess', path: 'process.congKhai', value: { ...g.process.congKhai!, ...doi } }]
export const datLuuTru = (g: CanvasGraph, ngay: number | null): GraphOp[] => {
  if (ngay !== null) return [{ op: 'setProcess', path: 'process.luuTru', value: ngay }]
  const { luuTru: _bo, ...con } = g.process
  return thayQuyTrinh(con)
}

export const datGoiSo = (node: CanvasNode, bat: boolean): GraphOp[] => {
  if (bat) return [{ op: 'setProps', id: node.id, path: 'props.dispatch', value: true }]
  const { dispatch: _bo, ...con } = node.props as { dispatch?: true }
  return [{ op: 'setProps', id: node.id, path: 'props', value: con }]
}

// What the author picks for a start field: nothing, a citizen identity number, a value kept only as a hash, a value kept masked.
export type KieuCaNhan = '' | 'cccd' | 'bam' | 'che'
export const kieuCaNhanOf = (f: CanvasField): KieuCaNhan => (!f.personal ? '' : f.personal.kind === 'cccd' ? 'cccd' : f.personal.mode === 'hash' ? 'bam' : 'che')
const voi = (f: CanvasField, personal: Personal | null): CanvasField => { const { personal: _bo, ...con } = f; return personal ? { ...con, personal } : con }

export function datCaNhan(f: CanvasField, kieu: KieuCaNhan): CanvasField {
  if (kieu === '') return voi(f, null)
  // The identity kind brings its own format (12 digits) and is the identity: nothing else is kept beside it.
  if (kieu === 'cccd') return voi(f, { mode: 'hash', kind: 'cccd', identity: true })
  const cu = f.personal?.kind === 'cccd' ? undefined : f.personal
  if (kieu === 'che') return voi(f, { mode: 'mask', ...(cu?.format && { format: cu.format }) })
  return voi(f, { mode: 'hash', ...(cu?.identity && { identity: true as const }), ...(cu?.format && { format: cu.format }), ...(cu?.extract && { extract: cu.extract }) })
}
// Both leave the other settings of the field as they are; they apply to a field that already has personal data.
export const datDinhDanh = (f: CanvasField, bat: boolean): CanvasField => { const { identity: _bo, ...con } = f.personal!; return voi(f, bat ? { ...con, identity: true } : con) }
export const datDinhDang = (f: CanvasField, format: Personal['format'] | null): CanvasField => { const { format: _bo, ...con } = f.personal!; return voi(f, format ? { ...con, format } : con) }

// SPDX-License-Identifier: Apache-2.0
// The assistant's change for a lesson (POST /api/bai-hoc/de-xuat, spec AI làm giúp K5), on the web: in words, applied to the
// canvas graph's start form, and left as the canvas draft of the process, which the canvas offers to restore on opening.
// The administrator checks and deploys there; nothing is deployed from here.
import type { CanvasField, CanvasGraph, StartNode } from '../../../../server/canvas/types.ts'
import { newFieldId } from '../canvas/model/blocks.ts'
import { draftKey } from '../canvas/model/session.ts'

export type DeXuatChuInput =
  | { loai: 'luat'; luat: { category: { label: string }; amount: { min: number }; text: string } }
  | { loai: 'sua_muc'; ten: string; batBuoc?: boolean; goiY?: string | null }
  | { loai: 'muc_moi'; ten: string; kieu: 'string' | 'long' | 'file'; batBuoc?: boolean; goiY?: string | null }

export type ApDeXuatInput =
  | { loai: 'luat' }
  | { loai: 'sua_muc'; muc: string; ten?: string; batBuoc?: boolean; goiY?: string | null }
  | { loai: 'muc_moi'; ten: string; kieu: 'string' | 'long' | 'file'; batBuoc?: boolean; goiY?: string | null }

const KIEU: Record<string, string> = { string: 'chữ', long: 'số', file: 'tệp đính kèm' }

// What the change does, in one sentence.
export function deXuatChu(d: DeXuatChuInput): string {
  if (d.loai === 'luat') return `Thêm dòng luật: ${d.luat.category.label} từ ${d.luat.amount.min.toLocaleString('vi-VN')} đ thì nêu "${d.luat.text}".`
  if (d.loai === 'sua_muc') {
    const parts = [d.batBuoc && 'bắt buộc điền', d.goiY && `gợi ý "${d.goiY}"`].filter(Boolean)
    return `Mục "${d.ten}": ${parts.join(', ')}.`
  }
  return `Thêm mục ${KIEU[d.kieu] ?? d.kieu} "${d.ten}"${d.batBuoc ? ', bắt buộc' : ''}${d.goiY ? `, gợi ý "${d.goiY}"` : ''}.`
}

// The graph with the change in its start form; null when the start block or the field is gone.
export function apDeXuat(graph: CanvasGraph, d: ApDeXuatInput): CanvasGraph | null {
  const g = structuredClone(graph)
  const start = g.nodes.find((n): n is StartNode => n.kind === 'start')
  if (!start) return null
  const fields = start.props.fields ?? []
  if (d.loai === 'sua_muc') {
    const f = fields.find((x) => x.id === d.muc)
    if (!f) return null
    if (d.batBuoc) f.required = true
    if (d.goiY) f.hint = d.goiY
    return g
  }
  if (d.loai === 'muc_moi') {
    if (d.kieu === 'file' && fields.some((f) => f.type === 'file' || f.id === 'attachment')) return null
    const field: CanvasField = { id: d.kieu === 'file' ? 'attachment' : newFieldId(g), name: d.ten, type: d.kieu, required: !!d.batBuoc, ...(d.goiY && { hint: d.goiY }) }
    start.props.fields = [...fields, field]
    return g
  }
  return null
}

// The start-form field touched by the proposal, so the canvas can open straight onto it.
export function mucDuocSua(next: CanvasGraph, d: ApDeXuatInput): string | undefined {
  if (d.loai === 'sua_muc') return d.muc
  if (d.loai === 'muc_moi') return next.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields.at(-1)?.id
  return undefined
}

// The draft the canvas of this process reads on opening ({ graph, baseVersion }, under the user's canvas key). False when
// the browser keeps nothing.
export function deLaiNhapKhung(storage: Pick<Storage, 'setItem'>, { username, key, graph, version }: { username?: string; key: string; graph: unknown; version: number }): boolean {
  try {
    storage.setItem(draftKey(username!, key, 'canvas'), JSON.stringify({ graph, baseVersion: version }))
    return true
  } catch {
    return false
  }
}

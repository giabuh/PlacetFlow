// SPDX-License-Identifier: Apache-2.0
// The answer of POST /api/ban-tin/nhac as one status line, for the overview (BanTinPanel.vue) and the assistant's reminder card
// (TheLamGiup.vue). Never claims that a chat message was sent: the server queues it and a worker delivers it.
import type { BanTinNhacRecipient, BanTinNhacResponse } from '../../../../server/ekg/types.ts'
import { T } from '../../core/terms.ts'

export type NhacFeedback = {
  trangThai: string
  tone: 'ok' | 'wait' | 'neutral'
  text: string
  detail: string
}

const TONE: Record<string, NhacFeedback['tone']> = { 'da-xep-hang': 'ok', 'da-xep-hang-mot-phan': 'ok', 'da-nhac-hom-nay': 'wait' }
// People as a sentence names them; with counts when each has their own number of cases.
export const peopleText = (people: BanTinNhacRecipient[]): string => people.map((p) => (people.length > 1 ? `${p.ten} (${p.soHoSo} hồ sơ)` : p.ten)).join(', ')

// Where the reminder shows, after the names of who gets it.
export const reminderWhere = (kenh: BanTinNhacResponse['kenh']): string => `sẽ thấy lời nhắc ngay trên việc của họ, trong ${T('hopViec')}${kenh ? ', và nhận thêm một tin nhắn Chat' : ''}.`

export const nhacFeedback = (r: BanTinNhacResponse): NhacFeedback => ({ trangThai: r.trangThai, tone: TONE[r.trangThai] ?? 'neutral', text: r.thongBao,
  detail: r.nguoiNhan.length > 1 ? peopleText(r.nguoiNhan) : '' })

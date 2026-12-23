// SPDX-License-Identifier: Apache-2.0
// The assistant's live reading on the web (POST /api/tro-ly/suy-luan): the stream read event by event, the steps kept in
// order, and what each step is called and found. Pure but for the read; the box (HoiDap.vue) shows them.
import { parseSse } from '../ban-sao/stream.ts'

export type SuyLuanNut = { key?: string; kind?: string; nhan?: string }
export type SuyLuanStep = { ma: string; loai?: string; trangThai?: string; nhan?: string; chiTiet?: string; nut?: SuyLuanNut[] }
export type SuyLuanLoaiTone = 'violet' | 'green' | 'blue' | 'amber' | 'gold'

export const NO_ANSWER = 'Trợ lý chưa trả lời được, hãy thử lại'

// Reads the stream until the answer: each `buoc` to onBuoc, `ket-qua` resolves, `loi` rejects with its message.
export async function docSuyLuan<T = Record<string, unknown>>({ open, onBuoc, signal }: {
  open: (signal?: AbortSignal) => Promise<ReadableStream<Uint8Array> | null>
  onBuoc: (step: SuyLuanStep) => void
  signal?: AbortSignal
}): Promise<T> {
  const reader = (await open(signal))!.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const parsed = parseSse(rest + decoder.decode(value, { stream: true }))
    rest = parsed.rest
    for (const { event, data } of parsed.events) {
      if (event === 'buoc') onBuoc(data as SuyLuanStep)
      else if (event === 'ket-qua') { reader.cancel().catch(() => {}); return data as T }
      else if (event === 'loi') { reader.cancel().catch(() => {}); throw new Error((data as { message?: string } | null)?.message || NO_ANSWER) }
    }
  }
  throw new Error(NO_ANSWER)
}

// A step event replaces the earlier event of the same step, else it joins the end.
export function apBuoc(list: SuyLuanStep[], e: SuyLuanStep | null | undefined): SuyLuanStep[] {
  if (!e?.ma) return list
  const i = list.findIndex((s) => s.ma === e.ma)
  return i < 0 ? [...list, e] : list.map((s, k) => (k === i ? { ...s, ...e } : s))
}

// What each kind of step is called on its card, and its colour (BuocSuyLuan.vue maps the colour to theme tokens).
export const LOAI: Record<string, { nhan: string; mau: SuyLuanLoaiTone }> = {
  trang: { nhan: 'Trang đang mở', mau: 'green' },
  hieu: { nhan: 'AI đọc câu hỏi', mau: 'violet' },
  viec_cho: { nhan: 'Việc đang chờ', mau: 'blue' },
  ngan_sach: { nhan: 'Ngân sách', mau: 'green' },
  tim_ho_so: { nhan: 'Hồ sơ đã có', mau: 'blue' },
  xem: { nhan: 'Hồ sơ đã có', mau: 'blue' },
  tong_hop: { nhan: 'Cộng số liệu', mau: 'blue' },
  ly_do: { nhan: 'Lý do bị trả', mau: 'amber' },
  viet: { nhan: 'AI viết và đối chiếu', mau: 'violet' },
  'de-nghi': { nhan: 'Soạn đề nghị', mau: 'gold' },
  'lam-giup': { nhan: 'Chuẩn bị việc', mau: 'gold' },
  'ket-qua': { nhan: 'Câu trả lời', mau: 'gold' },
  khac: { nhan: 'Tra cứu', mau: 'blue' },
}

// The data a step found, as chips: at most 3 shown, the rest counted.
export function nutCua(b: { nut?: SuyLuanNut[] } | null | undefined, max = 3): { hien: { key: string; kind?: string; nhan: string }[]; them: number } {
  const all = (b?.nut ?? []).filter((n) => n?.key && n.nhan) as { key: string; kind?: string; nhan: string }[]
  return { hien: all.slice(0, max), them: Math.max(0, all.length - max) }
}

// The track of circles: the steps so far and the answer as the last circle. The line runs to the first circle not done yet
// (all of it once the answer is in); `fill` is its length in percent of the track.
export function tienDo(list: SuyLuanStep[], xong: boolean): { steps: SuyLuanStep[]; reached: number; fill: number } {
  const steps = [...list, { ma: 'ket-qua', loai: 'ket-qua', trangThai: xong ? 'xong' : 'cho', nhan: xong ? 'Đã có câu trả lời' : 'Chờ các bước trên' }]
  const first = steps.findIndex((s) => s.trangThai !== 'xong' && s.trangThai !== 'loi')
  const reached = first < 0 ? steps.length - 1 : first
  return { steps, reached, fill: steps.length > 1 ? Math.round((reached / (steps.length - 1)) * 100) : 100 }
}

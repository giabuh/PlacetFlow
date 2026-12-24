// SPDX-License-Identifier: Apache-2.0
// The assistant's live reading on the web (POST /api/tro-ly/suy-luan): the stream read event by event, the steps kept in
// order, and the words for what is being done. Pure but for the read.
import { parseSse } from '../ban-sao/stream.ts'

export type SuyLuanStep = { ma: string; loai?: string; trangThai?: string; nhan?: string; chiTiet?: string }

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
      else if (event === 'loi') {
        reader.cancel().catch(() => {})
        const message = (data as { message?: string } | null)?.message || NO_ANSWER
        throw Object.assign(new Error(message), { body: { message } }) // as an answer of the server, whose words are shown
      }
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

// What the assistant is doing, by the kind of step.
const DANG: Record<string, string> = {
  trang: 'Đang đọc trang này', hieu: 'Đang đọc câu hỏi', viec_cho: 'Đang xem việc đang chờ', ngan_sach: 'Đang xem ngân sách', tim_ho_so: 'Đang tìm hồ sơ',
  xem: 'Đang tìm hồ sơ', tong_hop: 'Đang cộng số liệu', ly_do: 'Đang xem lý do bị trả lại', viet: 'Đang viết câu trả lời', 'de-nghi': 'Đang soạn đề nghị', 'lam-giup': 'Đang chuẩn bị',
}
// The one line that stands for all steps while they run.
export function dangLam(list: SuyLuanStep[]): string {
  const step = list.findLast((s) => s.trangThai === 'dang') ?? list.at(-1)
  return `${DANG[step?.loai ?? 'hieu'] ?? 'Đang tra cứu'}…`
}

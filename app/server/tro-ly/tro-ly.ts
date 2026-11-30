// SPDX-License-Identifier: Apache-2.0
// The assistant (spec .ke-hoach/2026-11-09-tro-ly-chat-thiet-ke.md): one way in for the web box and the team chat. A command
// that runs a rule answers at once; a free question (or /hoi) waits its turn in the AI queue and goes to Hỏi đáp, which reads
// the graph with the asker's own token, so row-level security decides what they learn. Every outcome is one log row.
// The answer keeps Hỏi đáp's shape ({ answer: { text, by }, citations, steps, search }) plus `cach` (how it was answered)
// and `rieng` (holds the asker's own data: the chat never posts it in a shared channel).
import { HttpError } from '../errors.ts'
import { orDown } from '../ekg/gateway-errors.ts'
import { GRAPH_DOWN } from '../ekg/hoi-dap.ts'
import { parse, helpText, MIN, MAX } from './lenh.ts'
import { Busy } from './hang-doi.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { AiQueue, HoiDapResult, HoiDapService, HoiDapStep, Kenh, LiveSources, NhatKyWriteRow, NhatKyWriter, PageContext, PreviousTurn, TroLyAnswer, TroLyUser } from './types.ts'

export const TEXT = {
  ngan: `Hãy nhập câu hỏi từ ${MIN} đến ${MAX} ký tự`,
  gioiHan: (s: number | null) => `Bạn hỏi hơi nhanh, thử lại sau ${s} giây. Các lệnh / vẫn dùng bình thường.`,
  ban: 'Trợ lý đang bận, thử lại sau ít phút hoặc dùng lệnh /.',
}
const fixed = (text: string): TroLyAnswer => ({ answer: { text, by: 'mau' }, citations: [], steps: [], search: null, cach: 'luat', rieng: false })

export function createTroLy<U extends TroLyUser = AuthUser>({ hoiDap, queue, nhatKy, now = Date.now }: {
  hoiDap: HoiDapService<U>
  queue: AiQueue
  nhatKy: NhatKyWriter
  now?: () => number
}) {
  // user: { username, name, roles, token } (the asker's own token); kenh: 'web' | 'rieng' | 'kenh' | 'lenh'.
  // onStep: each step of the reading as it happens (the web's live view); deNghi: drafts the request a spending question asks for.
  async function hoi({ user, text, kenh, kenhTen = '', onStep, nguCanh = null, truoc = null, nguon = null }: {
    user: U
    text: string
    kenh: Kenh
    kenhTen?: string
    onStep?: (step: HoiDapStep) => void
    nguCanh?: PageContext | null
    truoc?: PreviousTurn | null
    nguon?: LiveSources | null
  }): Promise<TroLyAnswer> {
    const start = now()
    const p = parse(text)
    const row = { username: user.username, ho_ten: user.name ?? '', roles: user.roles ?? [], kenh, kenh_ten: kenhTen, lenh: p.lenh,
      cau_hoi: String(text ?? '').slice(0, 2000) }
    // Not awaited, so the answer never waits for the log: ghi catches its own errors and never rejects.
    const log = (extra: Partial<NhatKyWriteRow>): void => { nhatKy.ghi({ ...row, ...extra, ms: now() - start }) }

    if (p.lenh === 'tro-giup') {
      const out = fixed(helpText(p.unknown))
      log({ cach: 'luat', ket_qua: 'tra-loi', tra_loi: out.answer.text, so_can_cu: 0 })
      return out
    }
    if (p.text.length < MIN || p.text.length > MAX) throw new HttpError(400, TEXT.ngan)

    let a: HoiDapResult
    try {
      a = await queue.run(user.username, () => orDown(GRAPH_DOWN, () => hoiDap.ask(user, p.text, { onStep, nguCanh, truoc, nguon }))) as HoiDapResult
    } catch (err) {
      if (err instanceof Busy) {
        log({ cach: 'ai', ket_qua: err.code, tra_loi: '', so_can_cu: 0 })
        throw err.code === 'gioi-han' ? new HttpError(429, TEXT.gioiHan(err.retrySec)) : new HttpError(503, TEXT.ban)
      }
      log({ cach: 'ai', ket_qua: 'loi', tra_loi: '', so_can_cu: 0 })
      throw err
    }
    const cach = a.answer.by === 'ai' ? 'ai' : 'dung-san'
    // shortcut: "no source" stands for "not enough data" (Hỏi đáp does not return its du_du_lieu flag); return the flag if
    // the log's unanswered list fills with answers that were in fact fine.
    log({ cach, ket_qua: a.citations.length ? 'tra-loi' : 'khong-du', tra_loi: a.answer.text, so_can_cu: a.citations.length })
    // Every Hỏi đáp tool reads data scoped to the asker (plan 2 marks the shared ones, quy chế).
    return { ...a, chi: a.chi ?? null, cach, rieng: true }
  }

  return { hoi }
}

// SPDX-License-Identifier: Apache-2.0
// The assistant's actions (spec .ke-hoach/2026-11-12-tro-ly-lam-giup-thiet-ke.md): a reviewer's sentence on Việc cần làm, an open task
// or Tổng quan → which action (code first, then the model) → the card the preparer lays out (hanhDong). Nothing runs here: the
// card names the existing route the person's confirmation calls. Not an action → null, and Hỏi đáp answers as before.
import { nhanViec } from './dan-duong.ts'
import { phanLoai } from './phan-loai.ts'
import { createChuanBi } from './chuan-bi.ts'
import { Busy } from './hang-doi.ts'
import { TEXT } from './tro-ly.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { AiQueue, AppPoster, AppReader, ChuanBiResult, HanhDongCard, LamGiupResult, LlmChatFn, PageRef, QuyenKhaNang, SimpleLog } from './types.ts'

// Each with the right it takes (kha-nang.ts): nobody is offered what they would be refused.
const MAU: Record<string, Array<[cau: string, can?: keyof QuyenKhaNang]>> = {
  'hop-viec': [['duyệt giúp các hồ sơ hợp lệ dưới 5tr', 'coDuyet'], ['hôm nay tôi nên duyệt gì trước?', 'coDuyet'], ['nhắc người duyệt các hồ sơ kẹt', 'coNhac'], ['đề nghị của tôi đến đâu rồi?']],
  'ho-so': [['trả lại, thiếu báo giá'], ['từ chối vì vượt ngân sách'], ['hồ sơ này có vượt ngân sách không?']],
  'tong-quan': [['nhắc người duyệt các hồ sơ kẹt', 'coNhac'], ['giao tạm hồ sơ kẹt cho Hà vì trưởng phòng đi công tác', 'coGiaoTam'], ['phòng nào sắp hết ngân sách?', 'coNganSach'], ['nhà cung cấp nào được mua nhiều nhất?'], ['đề nghị của tôi đến đâu rồi?']],
}
const khongLamDuoc = (loai: string | undefined, quyen: QuyenKhaNang | null): string => `Trợ lý chưa hiểu việc bạn muốn làm. Ở trang này bạn có thể nói: ${(MAU[loai!] ?? MAU['hop-viec']!).filter(([, can]) => !can || !quyen || quyen[can]).slice(0, 3).map(([c]) => `"${c}"`).join(', ')}.`
const QUICK = 'duyệt giúp các hồ sơ hợp lệ'

// queue: the assistant's AI queue (hang-doi.ts), shared with Hỏi đáp so the model's load and each person's rate stay bounded.
export function createLamGiup({ chat, claude = null, log, queue = null }: {
  chat: LlmChatFn
  claude?: LlmChatFn | null
  log?: SimpleLog
  queue?: AiQueue | null
}) {
  // get/post: the app's own routes with the asker's authorization (routes.ts getAs/postAs); user: the asker.
  async function thu({ text, trang, get, post, user, quyen }: {
    text: string
    trang: PageRef | null
    get: AppReader
    post: AppPoster
    user?: Pick<AuthUser, 'username'> | null
    quyen?: () => Promise<QuyenKhaNang>
  }): Promise<LamGiupResult | null> {
    let r = nhanViec(text, trang)
    if (r.viec === 'khong-ro') {
      const pick = () => phanLoai({ text, trang, chat, claude, log })
      try {
        r = queue && user ? await queue.run(user.username, pick) : await pick()
      } catch (err) {
        if (!(err instanceof Busy)) throw err
        return { answer: { text: err.code === 'gioi-han' ? TEXT.gioiHan(err.retrySec) : TEXT.ban, by: 'mau' } }
      }
    }
    if (r.viec === 'hoi-dap') return null
    if (r.viec === 'khong-ro') return { answer: { text: khongLamDuoc(trang?.loai, (await quyen?.().catch(() => null)) ?? null), by: 'mau' } }
    const aiNgoai = r.aiNgoai ? { aiNgoai: true } : {}
    const cb = createChuanBi({ get, post })
    let h: ChuanBiResult
    try {
      h = r.viec === 'duyet-nhanh' ? await cb.duyetNhanh({ text, tien: r.tien })
        : r.viec === 'soan-y-kien' ? await cb.soanYKien({ taskId: (trang as { loai: 'ho-so'; id: string }).id, quyetDinh: r.quyetDinh, lyDo: r.lyDo })
          : r.viec === 'xep-viec' ? await cb.xepViec()
            : r.viec === 'nhac' ? await cb.nhac({ text })
              : await cb.giaoTam({ text, nguoi: r.nguoi, lyDo: r.lyDo })
    } catch (err) {
      log?.warn?.({ err }, 'tro ly: an action could not be prepared')
      return { answer: { text: 'Chưa chuẩn bị được việc này, hãy thử lại.', by: 'mau' }, ...aiNgoai }
    }
    if (h.khongCo) return { answer: { text: h.khongCo, by: 'tro-ly' }, ...aiNgoai }
    return { answer: { text: `${h.tieuDe}. Bạn xem lại rồi bấm xác nhận.`, by: 'tro-ly' },
      hanhDong: { ...h as HanhDongCard, troLy: { viec: r.viec, cau: String(text).slice(0, 300) } }, ...aiNgoai }
  }

  // A hint for Việc cần làm: how many requests a quick approval would take now. Errors are no hint.
  async function goiY({ get }: { get: AppReader }): Promise<{ cau: string; nhan: string } | null> {
    const h = await createChuanBi({ get, post: async () => null }).duyetNhanh({ text: '', tien: {} }).catch(() => null)
    return h?.muc?.length! >= 2 ? { cau: QUICK, nhan: `Có ${h!.muc!.length} hồ sơ duyệt nhanh được, xem?` } : null
  }

  return { thu, goiY }
}

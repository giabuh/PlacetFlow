// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Layers 2–3 of the assistant's actions: when code (dan-duong.ts) cannot settle a sentence, the model picks one of the same fixed
// actions and its slots; code then checks every slot against the sentence and the page. The local model first; Claude only when
// the administrator turned the external fallback on (the caller passes `claude` only then), its answer marked aiNgoai. The model
// receives the sentence and the page kind, nothing else, and has no tool that runs anything.
import { toolArgs } from '../ai/agent.ts'
import { fold, cacSoTien, khoangTien } from './so-tien.ts'

const VIEC = ['duyet-nhanh', 'soan-y-kien', 'xep-viec', 'nhac', 'giao-tam', 'hoi-dap', 'khong-ro']
const MAX = 300
const TOOL = { type: 'function', function: { name: 'chon_viec', description: 'Việc người duyệt muốn trợ lý chuẩn bị', parameters: {
  type: 'object', required: ['viec'], properties: {
    viec: { type: 'string', enum: VIEC },
    quyet_dinh: { type: 'string', enum: ['bo-sung', 'tu-choi'] },
    ly_do: { type: 'string' },
    tien_duoi: { type: 'number' },
    tien_tren: { type: 'number' },
    nguoi: { type: 'string' },
  } } } }
const SYSTEM = 'Bạn đọc một câu người duyệt nói với trợ lý và chọn đúng một việc. duyet-nhanh: duyệt một nhóm hồ sơ hợp lệ '
  + '(tien_duoi, tien_tren là số đồng nếu câu nêu khoảng tiền). soan-y-kien: trả lại để bổ sung (bo-sung) hoặc từ chối (tu-choi) '
  + 'hồ sơ đang mở, ly_do là lý do trong câu. xep-viec: hỏi nên làm việc nào trước. nhac: nhắc người đang giữ hồ sơ. giao-tam: '
  + 'giao tạm hồ sơ cho người khác, nguoi là tên trong câu. hoi-dap: câu hỏi tra cứu. khong-ro: không phải các việc trên hoặc không chắc. '
  + 'Duyệt một hồ sơ đơn lẻ là khong-ro. Không bịa tên người hay số tiền không có trong câu. Gọi chon_viec đúng một lần.'

const NONE = { viec: 'khong-ro' }
// A quick approval is of a group: one of these words, else the sentence is about a single request.
const GROUP = / (het|cac|nhung|tat ca|loat|may|nhom|moi) /
// The folded words of a piece of text, padded, for whole-word containment.
const words = (v) => ` ${fold(v).replace(/[^a-z0-9]+/g, ' ').trim()} `
const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX) : '')

// The model's pick, kept only where the sentence and the page bear it out.
function checked(a, sentence, trang) {
  if (!VIEC.includes(a?.viec)) return NONE
  const inText = cacSoTien(sentence)
  const money = (n) => (Number.isFinite(n) && n > 0 && inText.includes(n) ? n : undefined)
  switch (a.viec) {
    case 'duyet-nhanh': {
      if (!GROUP.test(words(sentence))) return NONE
      // The range as code reads it from the words ("nhỏ hơn", "từ … đến"); the model's numbers only when code finds none.
      const k = khoangTien(sentence)
      if (k.duoi || k.tren) return { viec: a.viec, tien: k }
      const duoi = money(a.tien_duoi)
      const tren = money(a.tien_tren)
      return { viec: a.viec, tien: { ...(tren && { tren }), ...(duoi && { duoi }) } }
    }
    case 'soan-y-kien':
      if (trang?.loai !== 'ho-so' || !['bo-sung', 'tu-choi'].includes(a.quyet_dinh)) return NONE
      return { viec: a.viec, quyetDinh: a.quyet_dinh, lyDo: text(a.ly_do) }
    case 'giao-tam': {
      const nguoi = text(a.nguoi).slice(0, 60)
      if (!nguoi || !words(sentence).includes(words(nguoi))) return NONE
      return { viec: a.viec, nguoi, lyDo: '' }
    }
    default:
      return { viec: a.viec }
  }
}

async function ask(model, sentence, trang) {
  const msg = await model([{ role: 'system', content: SYSTEM }, { role: 'user', content: JSON.stringify({ cau: sentence, trang: trang?.loai ?? null }) }],
    [TOOL], { feature: 'tro-ly-viec' })
  const out = checked(toolArgs(msg, 'chon_viec'), sentence, trang)
  return msg?.fallback ? { ...out, aiNgoai: true } : out
}

export async function phanLoai({ text: sentence, trang, chat, claude = null, log }) {
  let out = NONE
  try {
    out = await ask(chat, sentence, trang)
  } catch (err) {
    log?.warn?.({ err }, 'tro ly: the local model could not pick an action')
  }
  if (out.viec !== 'khong-ro' || !claude) return out
  try {
    const c = await ask(claude, sentence, trang)
    return c.viec === 'khong-ro' ? NONE : { ...c, aiNgoai: true }
  } catch (err) {
    log?.warn?.({ err }, 'tro ly: Claude could not pick an action')
    return NONE
  }
}

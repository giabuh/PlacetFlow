// SPDX-License-Identifier: Apache-2.0
// What a person typed to the assistant: a "/" command with its argument, or a free question. Pure. Plan 2 adds the commands
// that run a rule (/han-muc, /quy-che, /viec, /trang-thai), plan 5 /de-nghi; each entry is what the help and the chat's
// autocomplete show.
import type { CommandName, CommandSpec, ParsedCommand } from './types.ts'

export const MIN = 3
export const MAX = 500

export const COMMANDS: Record<CommandName, CommandSpec> = {
  hoi: { ai: true, mo: 'Hỏi tự do, chỉ bạn thấy câu trả lời', vd: '/hoi Ngân sách năm nay của phòng mình còn bao nhiêu?', goiY: '[câu hỏi]' },
  'tro-giup': { ai: false, mo: 'Danh sách lệnh và ví dụ', vd: '/tro-giup', goiY: '' },
}

const MENTION = /(^|\s)@placetflow(?![\p{L}\p{N}_.-])[:,]?/giu
const COMMAND = /^\/([\p{L}\p{N}_-]*)(?:\s+(.*))?$/u

export function parse(raw: unknown): ParsedCommand {
  const text = String(raw ?? '').replace(MENTION, '$1').replace(/\s+/g, ' ').trim()
  const m = COMMAND.exec(text)
  if (!m) return { lenh: null, text }
  const name = m[1].toLowerCase()
  if (!Object.hasOwn(COMMANDS, name)) return { lenh: 'tro-giup', text: '', unknown: name }
  return { lenh: name as CommandName, text: name === 'tro-giup' ? '' : (m[2] ?? '').trim() }
}

export function helpText(unknown?: unknown): string {
  const shown = String(unknown ?? '').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 30)
  const head = unknown === undefined ? '' : `Không có lệnh /${shown}. `
  const lines = Object.entries(COMMANDS).map(([name, c]) => `/${name}: ${c.mo}. Ví dụ: ${c.vd}`)
  return `${head}Hỏi trợ lý bằng câu bình thường, hoặc dùng lệnh:\n${lines.join('\n')}`
}

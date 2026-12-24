// SPDX-License-Identifier: Apache-2.0
// What a measured service means for the people who work here: the sentence at the top, and for each part that is down what
// nobody can do now and what to try. Pure.
import type { HopDenStatus, ServiceStatus, WebhookStatus } from '../../../../server/system/types.ts'
import { number, shortDateTime } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'

export type Trouble = { id: string; name: string; state: string; tone: 'bad' | 'wait'; effect: string; todo: string; commands: string[] }
export type Verdict = { tone: 'good' | 'wait' | 'bad'; title: string; text: string }

// What the server answers while a local model is still being fetched (server/system/status.ts).
export const isStarting = (s: ServiceStatus): boolean => !s.ok && !!s.note?.startsWith('Đang tải model')
export const stateOf = (s: ServiceStatus): string => (s.off ? 'Chưa bật' : s.ok ? 'Hoạt động' : isStarting(s) ? 'Đang khởi động' : 'Đang ngừng')

const parts = (): Record<string, { name: string; effect: string; compose: string }> => ({
  identity: { name: 'Đăng nhập', effect: 'Không ai đăng nhập được, và người đang làm việc sẽ dần bị đăng xuất.', compose: 'keycloak' },
  gateway: { name: 'Cổng kết nối', effect: 'Các trang không đọc và không lưu được dữ liệu.', compose: 'gateway' },
  data: { name: 'Cơ sở dữ liệu', effect: `Không mở và không lưu được ${t('hoSo')} nào.`, compose: 'postgres postgrest' },
  workflow: { name: `Phần xử lý ${t('quyTrinh')}`, effect: `Chưa gửi và chưa duyệt được ${t('hoSo')}.`, compose: 'flowable' },
  storage: { name: 'Kho tệp', effect: `Không tải lên và không mở được tệp đính kèm, ${t('vanBan')} đã cấp.`, compose: 'storage' },
  ai: { name: 'AI', effect: `Không có gợi ý và nhận xét của AI. ${T('hoSo')} vẫn gửi và duyệt bình thường.`, compose: 'ollama' },
})
const LOOK = 'Chạy lệnh đầu trên máy chủ để xem nhật ký. Nếu nhật ký không chỉ ra lỗi nào khác, khởi động lại bằng lệnh sau.'

export function troubleOf(s: ServiceStatus): Trouble {
  const p = parts()[s.id] ?? { name: s.label, effect: 'Một phần của hệ thống không trả lời.', compose: 'app' }
  const base = { id: s.id, name: p.name, state: stateOf(s), tone: s.id === 'ai' ? 'wait' as const : 'bad' as const, effect: p.effect, todo: LOOK, commands: [`docker compose logs --tail 50 ${p.compose}`, `docker compose restart ${p.compose}`] }
  if (isStarting(s)) return { ...base, todo: 'Đợi tải xong rồi kiểm tra lại. Lần đầu có thể mất vài phút.', commands: [base.commands[0]!] }
  if (s.id === 'ai' && s.note?.startsWith('Chưa cấu hình')) return { ...base, state: 'Thiếu cấu hình', todo: `${s.note}. Điền vào tệp .env trên máy chủ rồi khởi động lại ứng dụng.`, commands: ['docker compose up -d app'] }
  // The gate lets a caller without a token through: not a service that is down, a door that is open.
  if (s.id === 'gateway' && s.note?.includes('không có token')) return { ...base, state: 'Không an toàn', effect: 'Dữ liệu có thể bị đọc mà không cần đăng nhập.', todo: 'Chặn truy cập từ ngoài vào máy chủ ngay, rồi xem cấu hình của cổng trong platform/apisix.' }
  return base
}

// All green and a page still behaves oddly: what to try, and what to pass on to whoever supports the installation.
export const STILL_ODD = 'Có người vẫn thấy trang chạy lạ? Hãy bảo họ tải lại trang, hoặc đăng xuất rồi đăng nhập lại. Vẫn lạ thì gửi cho người hỗ trợ hệ thống: tên trang, giờ xảy ra, câu báo lỗi, và tình trạng dưới đây.'

export function verdictOf(services: ServiceStatus[], notices = 0): Verdict {
  const down = services.filter((s) => !s.ok).map(troubleOf)
  const bad = down.filter((d) => d.tone === 'bad')
  if (bad.length > 1) return { tone: 'bad', title: `${bad.length} phần của hệ thống đang có lỗi`, text: bad.map((d) => d.name).join(', ') }
  if (bad.length) return { tone: 'bad', title: bad[0]!.state === 'Đang ngừng' ? `${bad[0]!.name} đang ngừng` : `${bad[0]!.name}: ${bad[0]!.state.toLowerCase()}`, text: bad[0]!.effect }
  if (down.length) return { tone: 'wait', title: `${down[0]!.name}: ${down[0]!.state.toLowerCase()}`, text: down[0]!.effect }
  return { tone: 'good', title: 'Mọi dịch vụ đang chạy bình thường', text: notices ? `Có ${notices} mục nên xem bên dưới.` : '' }
}

// What does not stop anybody and still wants a look: messages given up, decisions not yet in the log.
export function noticesOf(webhook: WebhookStatus | null, log: HopDenStatus | null): Trouble[] {
  const out: Trouble[] = []
  if (webhook?.on && webhook.failed) out.push({ id: 'webhook', name: 'Báo tin sang phần mềm khác', state: `${number(webhook.failed, 0)} tin không gửi được`, tone: 'wait',
    effect: 'Phần mềm nhận tin thiếu các sự kiện này. Hệ thống đã thử nhiều lần và không gửi lại nữa.', todo: 'Kiểm tra phần mềm nhận tin còn chạy và địa chỉ WEBHOOK_URL trong tệp .env còn đúng.', commands: ['docker compose logs --tail 50 app'] })
  const waiting = (log?.pending ?? 0) + (log?.reconciling ?? 0)
  if (waiting) out.push({ id: 'log', name: 'Nhật ký quyết định', state: `${number(waiting, 0)} quyết định chờ ghi`, tone: 'wait',
    effect: `Các quyết định này đã có hiệu lực nhưng chưa hiện trong nhật ký${log?.oldestAt ? `, sớm nhất từ ${shortDateTime(log.oldestAt)}` : ''}.`,
    todo: 'Hệ thống tự ghi lại. Nếu số này không giảm sau một giờ, xem nhật ký của ứng dụng.', commands: ['docker compose logs --tail 50 app'] })
  return out
}

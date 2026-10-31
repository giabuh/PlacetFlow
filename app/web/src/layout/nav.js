// SPDX-License-Identifier: Apache-2.0
// Pages of the app and how the sidebar groups them for the signed-in user.

export const PAGES = {
  new: { title: 'Tạo đề nghị', desc: 'Chọn quy trình, điền biểu mẫu và kiểm tra trước khi gửi.', icon: '＋' },
  mine: { title: 'Đề nghị của tôi', desc: 'Theo dõi trạng thái và bổ sung hồ sơ khi được yêu cầu.', icon: '↗' },
  tasks: { title: 'Việc cần xử lý', desc: 'Hồ sơ đang chờ bạn duyệt hoặc bổ sung.', icon: '✓' },
  docs: { title: 'Văn bản', desc: 'Văn bản đã cấp: tải bản PDF, thu hồi khi cần.', icon: '▤' },
  insights: { title: 'Vướng mắc', desc: 'Những điểm hồ sơ thường phải bổ sung hoặc bị từ chối.', icon: '◉' },
  admin: { title: 'Quản lý quy trình', desc: 'Triển khai quy trình mới và xem các quy trình đang chạy.', icon: '⚙' },
}

const WORKSPACE = 'Không gian'
const MANAGE = 'Quản lý'
const item = (id, extra = {}) => ({ id, title: PAGES[id].title, icon: PAGES[id].icon, ...extra })

export function navGroups({ roles, taskCount, hasInsights }) {
  const workspace = ['new', 'mine', 'tasks', 'docs'].map((id) => item(id, id === 'tasks' && taskCount > 0 ? { count: taskCount } : {}))
  const manage = [hasInsights && item('insights'), roles.includes('quan-tri-quy-trinh') && item('admin')].filter(Boolean)
  return [{ label: WORKSPACE, items: workspace }, ...(manage.length ? [{ label: MANAGE, items: manage }] : [])]
}

export function crumbOf(tab, taskName) {
  if (taskName) return `${PAGES[tab].title} / ${taskName}`
  return `${['insights', 'admin'].includes(tab) ? MANAGE : WORKSPACE} / ${PAGES[tab].title}`
}

export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  return (words.length > 1 ? words[0][0] + words.at(-1)[0] : words[0][0]).toUpperCase()
}

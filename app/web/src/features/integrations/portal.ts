// SPDX-License-Identifier: Apache-2.0
// Role-aware portal helpers: only surface routes the signed-in user is permitted to open (matches nav.ts shown()).
import type { PortalApp } from '../../../../server/integrations/types.ts'
import { t, T } from '../../core/terms.ts'
import { routeOf } from '../../core/router.ts'
import { shown, type NavContext } from '../../layout/nav.ts'

export type PortalDomainTool = {
  id: string
  name: string
  description: string
  url: string
  displayUrl: string
  icon: string
  badge: string
}

// Landing route of the main workspace card: never point a requester without overview permission at #/tong-quan.
export function workspaceUrl(ctx: NavContext): string {
  if (shown('overview', ctx)) return routeOf('overview')
  if (shown('users', ctx)) return routeOf('users')
  return routeOf('mine')
}

export function portalApps<T extends Pick<PortalApp, 'id' | 'url'>>(apps: T[] | null | undefined, ctx: NavContext): T[] {
  const homeUrl = workspaceUrl(ctx)
  const list = (apps ?? []).map((a) => (a.id === 'placetflow' ? { ...a, url: homeUrl } : a))
  if (!ctx.focusGrowth) return list

  const focused: T[] = []
  const main = list.find((a) => a.id === 'placetflow')
  if (ctx.truyenThong) {
    focused.push({
      ...(main ?? ({} as T)),
      id: 'truyen-thong',
      name: 'Studio Truyền thông AI',
      description: 'Soạn bài A/B bám sát EKG, chống bịa giá, đăng thật Facebook và vận hành Bot Messenger 24/7.',
      url: routeOf('truyenThong'),
      icon: 'growth',
      external: false,
    } as unknown as T)
  }
  for (const a of list) {
    if (a.id === 'mcp' || a.id === 'tai-khoan' || a.id === 'chat') continue
    if (a.id === 'placetflow') {
      focused.push({
        ...a,
        name: 'Không gian điều hành PlacetGrowth',
        description: `Tổng quan tăng trưởng, duyệt bài đăng & theo dõi tiến độ ${t('hoSo')} trên một màn hình.`,
        url: homeUrl,
      })
    } else {
      focused.push(a)
    }
  }
  return focused
}

// Zone 2 cards filtered strictly to what the user can open without being redirected away.
export function portalDomainTools(ctx: NavContext): PortalDomainTool[] {
  const tools: PortalDomainTool[] = []
  if (shown('banSao', ctx)) {
    tools.push({
      id: 'ekg',
      name: 'Đồ thị Tri thức (EKG)',
      description: `Liên thông dữ liệu các ${t('phongBan')}, phát hiện xung đột và Bản sao số tổ chức.`,
      url: routeOf('banSao'),
      displayUrl: shown('lienThong', ctx) ? '#/ban-sao · #/lien-thong' : '#/ban-sao',
      icon: 'ekg',
      badge: 'Bản sao số · EKG',
    })
  } else if (shown('lienThong', ctx)) {
    tools.push({
      id: 'ekg',
      name: 'Liên thông dữ liệu (EKG)',
      description: `Liên thông dữ liệu các ${t('phongBan')}, đối chiếu nguồn và xác nhận phiếu thay đổi.`,
      url: routeOf('lienThong'),
      displayUrl: '#/lien-thong',
      icon: 'ekg',
      badge: 'Liên thông · EKG',
    })
  }

  if (shown('admin', ctx)) {
    tools.push({
      id: 'workflow',
      name: `Khung vẽ & Quản lý ${T('quyTrinh')}`,
      description: `Thiết kế ${t('quyTrinh')} kéo-thả, trợ lý AI gợi ý và chạy thử bảng luật DMN.`,
      url: routeOf('admin'),
      displayUrl: '#/quan-ly · #/khung-ve',
      icon: 'workflow',
      badge: 'BPMN 2.0 · DMN',
    })
  } else if (shown('quyChe', ctx)) {
    tools.push({
      id: 'workflow',
      name: 'Quy chế nội bộ',
      description: `Đối chiếu các Điều quy chế với luật thực thi và mô phỏng tác động khi đổi phiên bản.`,
      url: routeOf('quyChe'),
      displayUrl: '#/quy-che',
      icon: 'workflow',
      badge: 'Quy chế · Luật',
    })
  }

  if (shown('hopDen', ctx)) {
    tools.push({
      id: 'ledger',
      name: 'Hộp đen & Kiểm chứng QR',
      description: `Kiểm tra niêm phong quyết định và xác thực ${t('vanBan')} PDF qua chuỗi băm SHA-256.`,
      url: routeOf('hopDen'),
      displayUrl: '#/hop-den · /v/:id',
      icon: 'ledger',
      badge: 'Sổ cái SHA-256',
    })
  }

  if (shown('users', ctx)) {
    tools.push({
      id: 'system',
      name: 'Quản trị hệ thống & Plugin',
      description: `Quản lý người dùng, ${t('donVi')}, vai trò, trạng thái dịch vụ lõi và kho plugin.`,
      url: routeOf('users'),
      displayUrl: '#/nguoi-dung · #/plugin',
      icon: 'account',
      badge: 'Quản trị · Plugin',
    })
  }

  return tools
}

// SPDX-License-Identifier: Apache-2.0
// How each kind of template gets into a PlacetFlow: the steps, and the page of PlacetFlow the steps open.
import { CANVAS_PATH, PACK_PATH, REGISTERS_PATH, pluginPath } from './deeplink.ts'
import { runnable, type ResourceKind } from '../../resources.ts'
import type { PluginManifest } from '../../../../app/server/plugins/types.ts'

export type Step = { text: string; note?: string; action?: 'download' | 'open' | 'trust' }
export type Use = { path: string; open: string; steps: Step[] }

const DOWNLOAD: Step = { text: 'Tải mẫu về máy', note: 'Giữ nguyên tệp ZIP, không cần giải nén.', action: 'download' }
const canvas = (...steps: Step[]): Use => ({ path: CANVAS_PATH, open: 'Mở trang quy trình', steps: [DOWNLOAD, { text: 'Mở trang quy trình trong PlacetFlow của bạn', action: 'open' }, ...steps] })

export function packUse({ files, resource, oldFormat }: { files: string[]; resource: ResourceKind; oldFormat: boolean }): Use {
  if (files.includes('resource.json')) {
    if (resource === 'register' || resource === 'automation') return { path: REGISTERS_PATH, open: 'Mở Sổ dữ liệu', steps: [DOWNLOAD,
      { text: 'Mở Sổ dữ liệu trong PlacetFlow của bạn', action: 'open' },
      { text: 'Bấm nút nhập mẫu rồi chọn tệp vừa tải' },
      { text: 'Xem lại các cột rồi tạo sổ của bạn', ...(resource === 'automation' && { note: 'Lịch nhắc tắt cho tới khi bạn bật.' }) }] }
    if (resource === 'page') return canvas({ text: 'Mở quy trình cần sửa, sang phần Giao diện, bấm Dùng mẫu trang và chọn tệp vừa tải' }, { text: 'Xem lại trang rồi lưu', note: 'Mẫu chỉ có bố cục, không kèm dữ liệu hay quyền xem.' })
    return canvas({ text: 'Mở Ứng dụng bản trước, tìm phần giao diện từ kho và chọn tệp vừa tải' }, { text: 'Xem lại rồi áp dụng vào bản nháp' })
  }
  if (files.includes('application.json')) return canvas(
    { text: oldFormat ? 'Mở Ứng dụng bản trước rồi nhập tệp vừa tải' : 'Bấm Tạo quy trình, mở mục Mở từ tệp, bấm Cài từ gói rồi chọn tệp vừa tải' },
    { text: 'Chọn nhóm của bạn cho từng việc, xem lại bản nháp', note: 'Chưa ai dùng được ứng dụng cho tới khi bạn đưa nó vào sử dụng.' })
  return { path: PACK_PATH, open: 'Mở Thiết lập từ tệp', steps: [
    { text: 'Tải mẫu về máy', action: 'download' },
    { text: 'Giải nén tệp ZIP vừa tải', note: 'Bấm chuột phải vào tệp, chọn Giải nén tất cả.' },
    { text: 'Mở trang Thiết lập từ tệp trong PlacetFlow của bạn', note: 'Tài khoản cần có quyền quản trị hệ thống, Ban Giám đốc và quản trị quy trình.', action: 'open' },
    { text: 'Chọn tất cả tệp vừa giải nén, xem trước rồi bấm Cài', note: 'Chưa có gì thay đổi trước khi bạn bấm Cài.' }] }
}

export const canInstall = (m: PluginManifest): boolean => runnable({ image: m.runtime?.image, repository: m.repository })

// Only for a plugin that can run: see canInstall.
export const pluginUse = (m: PluginManifest): Use => ({ path: pluginPath(m.id), open: 'Mở tiện ích này', steps: [
  { text: 'Chỉ lần đầu: nhờ người quản lý máy chủ thêm kho này', action: 'trust' },
  { text: 'Mở tiện ích trong PlacetFlow của bạn', note: 'Tài khoản cần có quyền quản trị hệ thống.', action: 'open' },
  { text: 'Đọc phần tiện ích được xem và ghi gì, rồi bấm Cài' },
  m.runtime?.image ? { text: 'Nhờ người quản lý máy chủ chạy lệnh mà PlacetFlow hiện ra, rồi bật tiện ích' }
    : { text: 'Nhờ người quản lý máy chủ chạy tiện ích theo hướng dẫn trong mã nguồn, rồi bật tiện ích', note: 'Người đăng chưa kèm ảnh container, nên phải tự dựng từ mã nguồn.' }] })

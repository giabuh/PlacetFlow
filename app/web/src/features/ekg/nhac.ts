// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Formats the server's POST /api/ban-tin/nhac answer into a consistent status block for both the bulletin card
// (BanTinPanel.vue) and the assistant's reminder card (TheLamGiup.vue). Never claims "đã gửi": the API writes to
// chat_outbox and the background worker delivers DMs to Mattermost.

const MAX_NAMES = 3

function formatPeople(list, { withCount = false } = {}) {
  if (!Array.isArray(list) || !list.length) return ''
  const shown = list.slice(0, MAX_NAMES).map((p) => {
    const label = p.ten && p.ten !== p.username ? `${p.ten} (${p.username})` : (p.ten || p.username)
    return withCount && Number.isFinite(p.soHoSo) ? `${label} · ${p.soHoSo} hồ sơ` : label
  })
  const rest = list.length - shown.length
  return rest > 0 ? `${shown.join(', ')} và ${rest} người khác` : shown.join(', ')
}

export function nhacFeedback(r = {}) {
  const daGui = Number(r?.daGui ?? 0)
  const daNhacTruocDo = Number(r?.daNhacTruocDo ?? 0)
  const soHoSo = Number(r?.soHoSo ?? 0)
  const nguoiNhan = Array.isArray(r?.nguoiNhan) ? r.nguoiNhan : []
  const daNhac = Array.isArray(r?.daNhac) ? r.daNhac : []

  let trangThai = r?.trangThai
  if (!trangThai) {
    if (daGui > 0 && daNhacTruocDo > 0) trangThai = 'da-xep-hang-mot-phan'
    else if (daGui > 0) trangThai = 'da-xep-hang'
    else trangThai = 'da-nhac-hom-nay'
  }

  let text = typeof r?.thongBao === 'string' && r.thongBao.trim() ? r.thongBao.trim() : ''
  if (!text) {
    if (trangThai === 'khong-co-nguoi-nhan') text = 'Không có người duyệt nào khác để nhắc.'
    else if (trangThai === 'da-nhac-hom-nay') text = 'Lời nhắc cho mục này đã được xếp hàng hôm nay.'
    else if (trangThai === 'da-xep-hang-mot-phan') {
      const hs = soHoSo > 0 ? ` · ${soHoSo} hồ sơ quá hạn` : ''
      text = `Đã xếp hàng nhắc ${daGui} người duyệt mới qua Mattermost${hs} · ${daNhacTruocDo} người duyệt khác đã được nhắc hôm nay.`
    } else {
      const hs = soHoSo > 0 ? ` · ${soHoSo} hồ sơ quá hạn` : ''
      text = `Đã xếp hàng nhắc ${daGui} người duyệt qua Mattermost${hs}.`
    }
  }

  const tone = trangThai === 'da-xep-hang' || trangThai === 'da-xep-hang-mot-phan'
    ? 'ok'
    : trangThai === 'da-nhac-hom-nay' ? 'wait' : 'neutral'

  const parts = []
  if (nguoiNhan.length) {
    parts.push(`Tin nhắn riêng Mattermost: ${formatPeople(nguoiNhan, { withCount: nguoiNhan.length > 1 })}`)
  }
  if (daNhac.length) {
    const prefix = trangThai === 'da-nhac-hom-nay' ? 'Đã xếp hàng hôm nay cho' : 'Đã nhắc hôm nay'
    parts.push(`${prefix}: ${formatPeople(daNhac)}`)
  }
  return { trangThai, tone, text, detail: parts.join(' · ') }
}

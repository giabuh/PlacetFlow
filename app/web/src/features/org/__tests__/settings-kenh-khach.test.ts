// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, RUN } from '../../../core/run.ts'

const BASE_CAU_HINH = {
  che_do: 'sandbox' as const,
  page_id: '',
  page_name: 'EduFlow Academy',
  nguon_slug: '',
  quy_che_ma: 'quy-che-truyen-thong',
  quy_trinh_duyet: 'duyet-truyen-thong',
  quy_trinh_khach: 'tiep-nhan-khach',
  nguoi_nhan_mac_dinh: 'nv.tuvansinh',
  giong_van: 'Rõ ràng, lịch sự',
  tu_cam: [],
  mau_tra_loi_cong_khai: '',
  mau_du_phong: '',
  brief_mau: [],
  bat_typing: true,
  bat_gui_anh_bot: true,
  bat_quick_replies: true,
  so_tin_nho: 8,
  phut_tu_tra_ve: 30,
  bat_cham_soc: true,
  bat_kenh_khach: false,
  nhom_tiep_khach: '',
}

test('Settings removes focus ERP switch, guards nhom_tiep_khach while enabled/disabling, hides canvas link for board-only, and mounts AgentSkillHub', async () => {
  let failNextEnable = true
  let currentCfg = { ...BASE_CAU_HINH }
  const emitted: boolean[] = []
  const putPayloads: Array<Record<string, unknown>> = []

  const page = await mountSfc('features/org/Settings.vue', {
    roles: ['ban-giam-doc'],
    roleCatalog: [{ ma: 'tu-van-tuyen-sinh', ten: 'Tư vấn tuyển sinh' }],
    onKenhKhachChanged: (v: boolean) => emitted.push(v),
    callApi: async (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === '/config') return { orgName: 'EduFlow Academy', terms: {}, printNationalHeader: true }
      if (path === '/truyen-thong/cau-hinh' && !opts?.method) {
        return {
          cauHinh: currentCfg,
          nguon: { slug: '', daXacNhanEkg: true, items: [] },
          quyChe: [],
          skills: [
            { ma: 'fb-1', ten: 'Facebook · Tư vấn', nen_tang: 'facebook', mo_ta: 'FB', huong_dan_ai: 'Viết FB', cau_truc: '', cta_mac_dinh: '', do_dai_toi_da: 1200, mac_dinh: true, hoat_dong: true },
            { ma: 'tt-1', ten: 'TikTok · Ngắn', nen_tang: 'tiktok', mo_ta: 'TT', huong_dan_ai: 'Viết TT', cau_truc: '', cta_mac_dinh: '', do_dai_toi_da: 400, mac_dinh: false, hoat_dong: true },
          ],
          coTokenFacebook: false,
          coQuyenCauHinh: true,
        }
      }
      if (path === '/truyen-thong/cau-hinh' && opts?.method === 'PUT') {
        putPayloads.push(opts.body ?? {})
        if (failNextEnable) {
          failNextEnable = false
          throw new Error('Vui lòng chọn nhóm tiếp khách hợp lệ trước khi bật Kênh khách hàng AI')
        }
        currentCfg = { ...currentCfg, ...(opts.body as Partial<typeof currentCfg>) }
        return { cauHinh: currentCfg }
      }
      return []
    },
    provide: {
      [RUN]: (_label: string, fn: () => unknown) => fn(),
      [NAVIGATE]: () => {},
    },
  })

  // Focus ERP toggle is gone; Kênh khách hàng AI toggle and nhom_tiep_khach input are present while off.
  assert.equal(page.el('settings-toggle-erp'), null)
  assert.ok(page.el('settings-toggle-kenh-khach'))
  assert.ok(page.el('tt-nhom-tiep-khach'))
  assert.equal(page.el('settings-toggle-bot'), null)

  // 1) Enabling when server rejects 422 keeps switch OFF and renders the error message cleanly.
  await page.click('settings-toggle-kenh-khach')
  assert.match(page.text, /Vui lòng chọn nhóm tiếp khách hợp lệ/)
  assert.equal(page.need('settings-toggle-kenh-khach').props['aria-checked'], false)

  // 2) Fill nhom_tiep_khach and toggle ON -> succeeds, emits kenh-khach-changed(true), locks nhom_tiep_khach while ON.
  await page.input('tt-nhom-tiep-khach', 'tu-van-tuyen-sinh')
  await page.click('settings-toggle-kenh-khach')
  assert.equal(putPayloads.at(-1)?.bat_kenh_khach, true)
  assert.equal(putPayloads.at(-1)?.nhom_tiep_khach, 'tu-van-tuyen-sinh')
  assert.equal(page.need('settings-toggle-kenh-khach').props['aria-checked'], true)
  assert.equal(emitted.at(-1), true)
  assert.equal(page.need('tt-nhom-tiep-khach').props.disabled, true)
  assert.ok(page.el('settings-toggle-bot'))

  // 3) Saving channel mode/page omits nhom_tiep_khach.
  await page.press('Lưu cấu hình kênh')
  assert.equal('nhom_tiep_khach' in (putPayloads.at(-1) ?? {}), false)

  // 4) Open Cài đặt bot -> mounts AgentSkillHub with Facebook skill only; ban-giam-doc without quan-tri-quy-trinh does not see #tt-open-canvas.
  await page.click('settings-toggle-bot')
  assert.ok(page.el('tt-agent-hub'))
  assert.match(page.text, /Skill Facebook/)
  assert.doesNotMatch(page.text, /TikTok/)
  assert.equal(page.el('tt-open-canvas'), null)

  // 5) Disabling does NOT send nhom_tiep_khach in PUT payload.
  await page.click('settings-toggle-kenh-khach')
  assert.deepEqual(putPayloads.at(-1), { bat_kenh_khach: false })
  assert.equal(emitted.at(-1), false)
  page.unmount()
})

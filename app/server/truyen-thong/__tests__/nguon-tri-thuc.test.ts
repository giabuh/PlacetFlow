// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { docCauHinh, docSanPhamTuEkg, docQuyCheTruyenThong } from '../nguon-tri-thuc.ts'
import type { GwFn } from '../nguon-tri-thuc.ts'

test('docCauHinh returns DB config merged with env defaults when table has row', async () => {
  const gw: GwFn = async (_svc, path) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        che_do: 'facebook',
        page_id: '123456',
        page_name: 'Fanpage Thử Nghiệm',
        nguon_slug: 'san_pham',
        quy_che_ma: 'quy-che-truyen-thong',
        quy_trinh_duyet: 'duyet-truyen-thong',
        quy_trinh_khach: 'tu-van-khach-hang',
        nguoi_nhan_mac_dinh: 'nv.kinhdoanh',
        giong_van: 'Rõ ràng, chuyên nghiệp',
        tu_cam: ['cam kết 100%'],
        mau_tra_loi_cong_khai: 'Đã inbox anh/chị!',
        mau_du_phong: 'Vui lòng để lại SĐT.',
        brief_mau: ['Giới thiệu sản phẩm mới'],
        bat_kenh_khach: false,
        nhom_tiep_khach: 'kinh-doanh',
      }]
    }
    return []
  }
  const cfg = await docCauHinh(gw, 'svc-tok', { FB_PAGE_ID: 'env-id', FB_PAGE_NAME: 'Env Page' })
  assert.equal(cfg.che_do, 'facebook')
  assert.equal(cfg.page_id, '123456')
  assert.equal(cfg.nguon_slug, 'san_pham')
  assert.deepEqual(cfg.tu_cam, ['cam kết 100%'])
  assert.equal(cfg.bat_kenh_khach, false)
  assert.equal(cfg.nhom_tiep_khach, 'kinh-doanh')
})

test('docCauHinh falls back safely to defaults and env vars when DB row is absent', async () => {
  const gw: GwFn = async () => []
  const cfg = await docCauHinh(gw, 'svc-tok', { FB_PAGE_ID: '999', FB_PAGE_NAME: 'PlacetFlow Demo' })
  assert.equal(cfg.che_do, 'sandbox')
  assert.equal(cfg.page_id, '999')
  assert.equal(cfg.page_name, 'PlacetFlow Demo')
  assert.equal(cfg.quy_trinh_duyet, 'duyet-truyen-thong')
  assert.equal(cfg.bat_kenh_khach, true)
  assert.equal(cfg.nhom_tiep_khach, '')
})

test('docSanPhamTuEkg reads api.ngoai_<slug> even when chua-dang-ky and normalizes commerce columns', async () => {
  const gw: GwFn = async (_svc, path) => {
    if (path.startsWith('/data/ngoai_san_pham')) {
      return [
        {
          ma_sp: 'SP-01',
          ten_sp: 'Gói Quản lý Kho Pro',
          gia_ban: '4.500.000',
          uu_dai: 'Giảm 15%',
          chi_nhanh: 'TP.HCM',
          hotline: '0908123456',
          mo_ta: 'Quản lý kho đa chi nhánh',
        },
      ]
    }
    if (path.startsWith('/data/ekg_nguon')) return []
    return []
  }

  const res = await docSanPhamTuEkg(gw, 'svc-tok', 'san_pham')
  assert.equal(res.slug, 'san_pham')
  assert.equal(res.daXacNhanEkg, false)
  assert.equal(res.items.length, 1)
  assert.equal(res.items[0].id, 'SP-01')
  assert.equal(res.items[0].ten, 'Gói Quản lý Kho Pro')
  assert.equal(res.items[0].gia, 4_500_000)
  assert.equal(res.items[0].uuDai, 'Giảm 15%')
  assert.equal(res.items[0].hotline, '0908123456')
})

test('docSanPhamTuEkg auto-discovers catalog slug when empty and normalizes training-center columns', async () => {
  const gw: GwFn = async (_svc, path) => {
    if (path.startsWith('/data/nguon_ngoai')) {
      return [
        { slug: 'nhan_su_khac', ten: 'Danh sách khác' },
        { slug: 'khoa_hoc_2026', ten: 'Danh mục đào tạo' },
      ]
    }
    if (path.startsWith('/data/ngoai_khoa_hoc_2026')) {
      return [
        {
          ma_kh: 'KH-IELTS',
          ten_khoa_hoc: 'IELTS Intensive 6.5+',
          hoc_phi: 6800000,
          khuyen_mai: 'Giảm 10% đăng ký sớm',
          co_so: 'Quận 1',
          dien_thoai: '0909888777',
          ghi_chu: 'Khai giảng mỗi thứ 2',
        },
      ]
    }
    if (path.startsWith('/data/ekg_nguon')) return [{ trang_thai: 'hoat-dong' }]
    return []
  }

  const res = await docSanPhamTuEkg(gw, 'svc-tok', '')
  assert.equal(res.slug, 'khoa_hoc_2026')
  assert.equal(res.daXacNhanEkg, true)
  assert.equal(res.items[0].id, 'KH-IELTS')
  assert.equal(res.items[0].ten, 'IELTS Intensive 6.5+')
  assert.equal(res.items[0].gia, 6_800_000)
  assert.equal(res.items[0].chiNhanh, 'Quận 1')
  assert.equal(res.items[0].hotline, '0909888777')
})

test('docQuyCheTruyenThong loads clauses of latest regulation version from api.quy_che & api.quy_che_dieu', async () => {
  const gw: GwFn = async (_svc, path) => {
    if (path.startsWith('/data/quy_che?')) return [{ ma: 'quy-che-truyen-thong', phien_ban: 2 }]
    if (path.startsWith('/data/quy_che_dieu?')) {
      assert.match(path, /phien_ban=eq\.2/)
      return [
        { ref: 'Điều 1', tieu_de: 'Trung thực số liệu', noi_dung: 'Giá bán phải khớp dữ liệu EKG.' },
        { ref: 'Điều 2', tieu_de: 'Từ cấm', noi_dung: 'Cấm dùng "cam kết 100%".' },
      ]
    }
    return []
  }

  const clauses = await docQuyCheTruyenThong(gw, 'svc-tok', 'quy-che-truyen-thong')
  assert.equal(clauses.length, 2)
  assert.equal(clauses[0].ref, 'Điều 1')
  assert.equal(clauses[1].tieuDe, 'Từ cấm')
})

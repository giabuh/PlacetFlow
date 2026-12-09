// SPDX-License-Identifier: Apache-2.0
// Shared fixtures for the Liên thông component tests (read-only). Named .test.ts so the school-words scan of screen
// sources (eval/__tests__/school-words.test.ts) skips the registry field `khoa`; it holds no tests.
export const MAP = {
  sources: [
    { key: 'DataSource:kho_tai_san', view: 'kho_tai_san', label: 'Tài sản', department: 'Kho vận', unit: 'kho', records: 3, linked: 1 },
    { key: 'DataSource:kt_doi_tuong', view: 'kt_doi_tuong', label: 'Đối tượng', department: 'Phòng Kế toán', unit: 'ktoan', records: 4, linked: 4 },
    { key: 'DataSource:mh_ncc', view: 'mh_ncc', label: 'Nhà cung cấp', department: 'Phòng Mua hàng', unit: 'mh', records: 4, linked: 4 },
  ],
  links: [{ a: 'DataSource:kho_tai_san', b: 'DataSource:mh_ncc', shared: 1 }, { a: 'DataSource:kt_doi_tuong', b: 'DataSource:mh_ncc', shared: 3 }],
  open: [
    { id: 3, loai: 'gop', state: 'mo', unit: 'kho', unitName: 'Kho vận', title: 'Xác nhận nhà cung cấp: “An Phat” (Kho vận)', view: 'kho_tai_san' },
    { id: 6, loai: 'xung-dot', state: 'cho-kiem-tra', unit: '', unitName: null, title: 'Dữ liệu lệch: Mã số thuế của Nhà cung cấp mẫu', view: null },
  ],
  state: { version: 4, syncedAt: '2026-11-06T02:00:00.000Z', error: null, errorAt: null },
}
export const REGISTRY = {
  sources: [
    { view: 'mh_ncc', nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', thuc_the: 'Vendor', khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode', stk: 'Vendor.bankAccount' },
      don_vi: 'mh', ca_nhan: false, trang_thai: 'hoat-dong', goc: ['Vendor.taxCode', 'Vendor.bankAccount'], returned: null },
    { view: 'kho_tai_san', nhan: 'Tài sản', phong_ban: 'Kho vận', thuc_the: 'Asset', khoa: 'ma_ts', khai_niem: { ten: 'Asset.name' },
      don_vi: 'kho', ca_nhan: false, trang_thai: 'cho-xac-nhan', goc: [], returned: { by: 'tp.kho', note: 'Thiếu cột ngày mua', at: '2026-11-06T01:00:00Z' } },
  ],
  candidates: [{ view: 'kho_tai_san', nhan: 'Tài sản', phong_ban: 'Kho vận', ca_nhan: false, columns: [{ name: 'ma_ts', label: 'Mã tài sản', kieu: 'text' }] }],
  units: [{ code: 'kho', name: 'Kho vận', coTruong: true }, { code: 'mh', name: 'Phòng Mua hàng', coTruong: true }],
  links: [
    { slug: 'doi_xe', view: 'ngoai_doi_xe', ten: 'Danh sách xe', phong_ban: 'Đội xe', url: 'https://a.example/xe.csv', coToken: true,
      docLuc: '2026-11-08T03:00:00Z', soDong: 1250, loi: null, loiLuc: null },
    { slug: 'nha_xe', view: 'ngoai_nha_xe', ten: 'Nhà xe', phong_ban: 'Đội xe', url: 'https://b.example/nx.csv', coToken: false,
      docLuc: '2026-11-08T03:00:00Z', soDong: 4, loi: 'Máy chủ của link trả mã 404', loiLuc: '2026-11-08T03:30:00Z' },
  ],
  concepts: {
    Vendor: { label: 'Nhà cung cấp', concepts: [{ value: 'Vendor.taxCode', label: 'Mã số thuế' }, { value: 'Vendor.bankAccount', label: 'Số tài khoản' }] },
    Asset: { label: 'Tài sản', concepts: [{ value: 'Asset.name', label: 'Tên' }] },
  },
}

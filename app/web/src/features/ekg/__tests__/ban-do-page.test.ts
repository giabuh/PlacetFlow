// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The map and the registration list as their viewers see them (server-rendered strings, never fake DOM nodes).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../../dev/render-sfc.mts'

const MAP = {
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
const REGISTRY = {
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

test('the map: a block per source, a line labelled with the shared entities, the same numbers in a table, the open items by owner', async () => {
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: MAP })
  assert.match(html, /role="img"[^>]*aria-label="Bản đồ liên thông: 3 nguồn, 2 cặp nguồn có thực thể chung"/)
  assert.match(html, />1\/3 liên kết · 33%</)
  assert.match(html, />1 việc đang chờ</)
  assert.doesNotMatch(html, /Không có việc chờ/, 'a source with nothing waiting stays quiet in the drawing')
  for (const d of ['Kho vận', 'Phòng Kế toán', 'Phòng Mua hàng']) assert.match(html, new RegExp(`>${d}<`), `frame ${d}`)
  assert.match(html, /stroke-amber/, 'a source with something waiting is outlined in amber')
  assert.match(html, />1 chung</)
  assert.match(html, />3 chung</)
  assert.match(html, /Đồ thị tri thức cập nhật lúc/)
  assert.match(html, /1 \(33%\)/)
  assert.match(html, /1 ghép nhà cung cấp/)
  assert.match(html, /Chưa có nguồn gốc/)
  assert.match(html, />Kho vận · Tài sản</, 'an open item names its source beside the owning unit')
  assert.match(html, />Chờ đồng bộ kiểm tra lại</)
  assert.match(html, /Xác nhận nhà cung cấp: “An Phat” \(Kho vận\)/)
})

test('the map: each source names its connection level, a file a unit uploads apart from what PlacetFlow reads', async () => {
  const csv = { key: 'DataSource:ngoai_doi_xe', view: 'ngoai_doi_xe', label: 'Danh sách xe', department: 'Đội xe', unit: '', records: 12, linked: 0 }
  const file = { key: 'DataSource:ngoai_qua', view: 'ngoai_qua', label: 'Quà tặng', department: 'Phòng Marketing', unit: 'mkt', records: 3, linked: 0, tep: true }
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: { ...MAP, sources: [...MAP.sources, csv, file] } })
  assert.match(html, />Tự đọc · link</)
  assert.match(html, />Tải tệp</)
  assert.equal((html.match(/>Tự đọc</g) ?? []).length, 3, 'the three catalog views')
  assert.match(html, />Đội xe</)
  assert.match(html, /aria-label="Bản đồ liên thông: 5 nguồn, 2 cặp nguồn có thực thể chung"/)
  const written = await renderSfc('features/ekg/BanDoMap.vue', { map: { ...MAP, sources: [...MAP.sources, csv] }, ghi: ['ngoai_doi_xe'] })
  assert.match(written, />Tự đọc và ghi</, 'a link that takes the tickets is at mức 3')
  assert.doesNotMatch(written, />Tự đọc · link</)
})

test('the map: the drawing hides below md; the pair counts are a table at every width', async () => {
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: MAP })
  assert.match(html, /<figure[^>]*class="[^"]*hidden md:block/)
  assert.match(html, /Nguồn dùng chung thực thể/)
  assert.match(html, /Thực thể chung/)
  assert.match(html, /Phòng Mua hàng<\/span> · Nhà cung cấp/)
  assert.match(html, />\s*3\s*</)
  const none = await renderSfc('features/ekg/BanDoMap.vue', { map: { ...MAP, links: [] } })
  assert.doesNotMatch(none, />Nguồn dùng chung thực thể</)
})

test('a conflict with a ticket shows its code and state, linked to the ticket; the third level counts the sources it is given', async () => {
  const open = [...MAP.open, { id: 8, loai: 'xung-dot', state: 'mo', unit: 'ktoan', unitName: 'Phòng Kế toán', title: 'Dữ liệu lệch: Số tài khoản', view: 'kt_doi_tuong',
    phieu: { id: 42, ma: 'PT-000042', trangThai: 'dang-ap-dung' } }]
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: { ...MAP, open } })
  assert.match(html, /href="#\/lien-thong\?phieu=42"/)
  assert.match(html, /PT-000042 · Đang áp dụng/)
  const levels = await renderSfc('features/ekg/MucKetNoi.vue', { tep: 1, tuDoc: 2, ghi: 3 })
  assert.match(levels, /3 nguồn/)
  assert.doesNotMatch(await renderSfc('features/ekg/MucKetNoi.vue', { tep: 1, tuDoc: 2 }), /Chưa có[\s\S]*Chưa có[\s\S]*Chưa có/, 'unknown is not none')
  assert.equal((await renderSfc('features/ekg/MucKetNoi.vue', { tep: 0, tuDoc: 0, ghi: 0 })).match(/Chưa có/g).length, 3)
})

test('an empty map says so; a failed sync shows its error', async () => {
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: { sources: [], links: [], open: [], state: { syncedAt: null, error: 'Không đọc được nguồn mh_ncc' } } })
  assert.match(html, /Chưa có nguồn nào được đưa vào đồ thị tri thức\./)
  assert.match(html, /Không có việc nào đang chờ\./)
  assert.match(html, /Đồ thị tri thức chưa đồng bộ lần nào/)
  assert.match(html, /Lần đồng bộ gần nhất bị lỗi: Không đọc được nguồn mh_ncc/)
  assert.doesNotMatch(html, /role="img"/)
})

test('the registration list: state badges with words, the returned note, the master values, one action per state', async () => {
  const html = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: '' })
  assert.match(html, /Nguồn đã đăng ký/)
  assert.match(html, />Đang hoạt động</)
  assert.match(html, />Bị trả lại</)
  assert.match(html, /tp\.kho: Thiếu cột ngày mua/)
  assert.match(html, /Mã số thuế, Số tài khoản/)
  assert.match(html, /aria-label="Đổi nguồn gốc của Nhà cung cấp"/)
  assert.match(html, /aria-label="Sửa và gửi lại Tài sản"/)
  assert.equal(html.match(/aria-label="Bỏ đăng ký /g)?.length, 4, 'two rows, each drawn as a table row and as a stacked block')
  assert.match(html, />\s*Đăng ký nguồn\s*</)
  assert.doesNotMatch(html, /Gửi xác nhận/, 'the form opens on demand')
})

test('the open form: the key column is one dropdown showing the chosen column, no radios', async () => {
  const html = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: '', start: REGISTRY.sources[1] })
  assert.match(html, /Gửi xác nhận/)
  assert.match(html, /<label[^>]*for="lt-key"[^>]*>\s*Cột khóa/)
  assert.match(html, /<button[^>]*id="lt-key"[^>]*role="combobox"/)
  assert.match(html, /<button[^>]*id="lt-key"[\s\S]*?Mã tài sản \(ma_ts\)/, 'the closed dropdown shows the chosen column')
  assert.match(html, />Khóa</, 'the key column is also named in the table')
  assert.doesNotMatch(html, /name="lt-key"/)
  assert.doesNotMatch(html, /type="radio"/)
})

test('the source select is locked while a proposal is running, so the answer cannot fill another source', async () => {
  const open = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: '', start: true })
  assert.doesNotMatch(tagWith(open, 'id="lt-view"'), / disabled[ >]/)
  const busy = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: 'Đang đề xuất…', start: true })
  assert.match(tagWith(busy, 'id="lt-view"'), / disabled[ >]/)
})

test('CSV links: rows read, the error with the data still in use, a token only as a mention, one refresh each', async () => {
  const html = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: '' })
  assert.match(html, /Thêm nguồn từ link CSV/)
  assert.match(html, />1\.250 dòng</)
  assert.match(html, /https:\/\/a\.example\/xe\.csv · có token/)
  assert.match(html, /Máy chủ của link trả mã 404\. Đang dùng dữ liệu đọc lúc 08\/11 10:00\./)
  assert.match(html, /aria-label="Đọc lại Nhà xe"/)
  const empty = await renderSfc('features/ekg/DangKyNguon.vue', { registry: { ...REGISTRY, links: [] }, busy: '' })
  assert.match(empty, /Chưa có nguồn nào từ link CSV\./)
})

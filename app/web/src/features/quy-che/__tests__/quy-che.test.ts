// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { linkChip, statusLabel, statusTone, compareLine, changedOf, keptCount, unenforcedText, shownLinks, needsConfirm, registerBody, registerGap,
  simForm, simChanges, simHeadline, levelLabel, monthLabel, SIM_NOTE } from '../quy-che.ts'

test('chip per link state', () => {
  assert.deepEqual(linkChip({ trangThai: 'dong-y', tinhTrang: 'ok' }), { text: 'Đã xác nhận', tone: 'good' })
  assert.deepEqual(linkChip({ trangThai: 'de-xuat', tinhTrang: 'ok' }), { text: 'Đề xuất', tone: 'info' })
  assert.deepEqual(linkChip({ trangThai: 'dong-y', tinhTrang: 'xem-lai' }), { text: 'Cần xem lại', tone: 'wait' })
  assert.deepEqual(linkChip({ trangThai: 'dong-y', tinhTrang: 'mat' }), { text: 'Dòng luật không còn', tone: 'bad' })
  assert.equal(linkChip({ trangThai: 'de-xuat', tinhTrang: 'mat' }).text, 'Đề xuất')
})

test('status labels and tones', () => {
  assert.deepEqual(['them', 'bo', 'doi', 'giu'].map(statusLabel), ['Thêm mới', 'Đã bỏ', 'Đã đổi', 'Giữ nguyên'])
  assert.equal(statusTone('doi'), 'wait')
  assert.equal(statusTone('?'), 'neutral')
})

test('comparison lines', () => {
  assert.equal(compareLine({ ref: 'Điều 4', status: 'doi', anhHuong: [{ name: 'Đề nghị mua sắm', dangChay: 3 }] }), 'Điều 4 đã đổi → Đề nghị mua sắm (3 đang chạy)')
  assert.equal(compareLine({ ref: 'Điều 4', status: 'doi', anhHuong: [{ name: 'A', dangChay: 3 }, { name: 'B', dangChay: 0 }] }), 'Điều 4 đã đổi → A (3 đang chạy), B (0 đang chạy)')
  assert.equal(compareLine({ ref: 'Điều 7', status: 'them', anhHuong: [] }), 'Điều 7 thêm mới')
  assert.equal(compareLine({ ref: 'Điều 2', status: 'bo' }), 'Điều 2 đã bỏ')
})

test('changed and kept clauses', () => {
  const d = [{ status: 'giu' }, { status: 'doi' }, { status: 'them' }, { status: 'giu' }]
  assert.equal(changedOf(d).length, 2)
  assert.equal(keptCount(d), 2)
})

test('unenforced count text', () => {
  assert.equal(unenforcedText(6, 2), '6 điều, 2 điều chưa có luật thực thi')
  assert.equal(unenforcedText(6, 0), '6 điều, đều đã có luật thực thi')
})

test('links shown and links needing a person', () => {
  const l = [{ trangThai: 'tu-choi' }, { trangThai: 'de-xuat' }, { trangThai: 'dong-y', tinhTrang: 'xem-lai' }, { trangThai: 'dong-y', tinhTrang: 'ok' }]
  assert.equal(shownLinks(l).length, 3)
  assert.deepEqual(l.map(needsConfirm), [false, true, true, false])
})

test('register body: file wins, ma only when given', () => {
  assert.deepEqual(registerBody({ ten: ' A ', ma: '', text: 'x' }), { ten: 'A', text: 'x' })
  assert.deepEqual(registerBody({ ten: 'A', ma: ' a-b ', text: 'x', fileKey: 'k' }), { ten: 'A', ma: 'a-b', fileKey: 'k' })
  assert.equal(registerGap({ ten: '', text: 'x' }), 'Hãy nhập tên quy chế')
  assert.equal(registerGap({ ten: 'A', text: ' ' }), 'Hãy dán nội dung hoặc chọn tệp PDF')
  assert.equal(registerGap({ ten: 'A', text: '', hasFile: true }), '')
})

test('mock: the seeded regulation has 2 unenforced clauses; a changed Điều 4 flags its links and names the affected process', async () => {
  const F = await import('../../../../dev/fixtures.ts')
  const s = F.quyCheSeed()
  assert.deepEqual(F.quyCheDetail('admin', s, s.ma).chuaThucThi, ['Điều 1', 'Điều 5'])
  const text = F.quyCheDetail('admin', s, s.ma).dieu.map((d) => `${d.ref}. ${d.tieuDe}\n${d.noiDung}`).join('\n').replace('5.000.000', '3.000.000')
  const done = F.quyCheRegister('admin', s, { ten: 'x', text })
  assert.deepEqual([done.moi, done.phienBan, done.soSanh!.filter((d) => d.status !== 'giu').map((d) => d.ref)], [true, 2, ['Điều 4']])
  assert.equal(F.quyCheRegister('admin', s, { ten: 'x', text }).moi, false)
  assert.deepEqual(F.quyCheCompare('lead', s, s.ma, 1).dieu.find((d) => d.ref === 'Điều 4')!.anhHuong, [{ key: 'mua-sam', name: 'Đề nghị mua sắm', dangChay: 3 }, { key: 'tam-ung', name: 'Tạm ứng', dangChay: 1 }])
  assert.deepEqual(F.quyCheDetail('lead', s, s.ma).dieu[3].lienKet.map((l) => l.tinhTrang), ['xem-lai', 'xem-lai', 'xem-lai'])
  assert.throws(() => F.quyCheRegister('lead', s, { ten: 'x', text }), /Chỉ quản trị/)
})

test('mock access: links only for managed processes, a leader reads all and writes nothing, a manual link to an unmanaged process is refused', async () => {
  const F = await import('../../../../dev/fixtures.ts')
  const s = F.quyCheSeed()
  assert.equal(F.quyCheDetail('qtdt', s, s.ma).dieu[3].lienKet.length, 0)
  assert.equal(F.quyCheDetail('admin', s, s.ma).dieu[3].lienKet.length, 3)
  assert.throws(() => F.quyCheDeXuat('lead', s, s.ma, { ref: 'Điều 1' }), /Chỉ quản trị/)
  const body = { ref: 'Điều 1', loai: 'luat', quyTrinh: 'mua-sam', dich: 'cap-duyet#r4', trangThai: 'dong-y' }
  assert.throws(() => F.quyCheLink('qtdt', s, s.ma, body), /nhóm khác/)
  assert.throws(() => F.quyCheLink('admin', s, s.ma, { ...body, quyTrinh: 'khong-co' }), /Không tìm thấy quy trình/)
  assert.deepEqual(Object.keys(F.quyCheLink('admin', s, s.ma, body)), ['lienKet'])
  assert.deepEqual(Object.keys(F.quyCheDeXuat('admin', s, s.ma, { ref: 'Điều 5' })), ['lienKet'])
  const uv = F.quyCheUngVien('admin', 'mua-sam')
  assert.deepEqual(Object.keys(uv.items[0]), ['id', 'loai', 'quyTrinh', 'dich', 'label', 'text'])
  assert.throws(() => F.quyCheUngVien('qtdt', 'mua-sam'), /nhóm khác/)
  assert.throws(() => F.quyCheUngVien('admin', 'khong-co'), /Không tìm thấy quy trình/)
  assert.throws(() => F.quyCheDetail('admin', s, s.ma, 9), /Không tìm thấy quy chế này/)
})

test('QuyChe.vue renders the list shell to a string: the register button only for a process admin', async () => {
  const { renderSfc } = await import('../../../../dev/render-sfc.mts')
  const { RUN, RELOAD } = await import('../../../core/run.ts')
  const provide = { [RUN]: async () => {}, [RELOAD]: (await import('vue')).ref(0) }
  const admin = await renderSfc('features/quy-che/QuyChe.vue', { userRoles: ['quan-tri-quy-trinh'] }, {}, provide)
  assert.ok(admin.includes('Quy chế nội bộ') && admin.includes('Đăng quy chế'))
  const lead = await renderSfc('features/quy-che/QuyChe.vue', { userRoles: ['ban-giam-doc'] }, {}, provide)
  assert.ok(lead.includes('Quy chế nội bộ') && !lead.includes('Đăng quy chế'))
})

test('mock links carry exactly the nine C3 keys; proposals have no state; the comparison names both affected processes', async () => {
  const F = await import('../../../../dev/fixtures.ts')
  const s = F.quyCheSeed()
  const NINE = ['dich', 'loai', 'lyDo', 'nguon', 'nhan', 'quyTrinh', 'quyTrinhTen', 'tinhTrang', 'trangThai']
  const keys = (l: Record<string, unknown>) => Object.keys(l).sort()
  const all = F.quyCheDetail('admin', s, s.ma).dieu.flatMap((d) => d.lienKet)
  assert.ok(all.length && all.every((l) => keys(l).join() === NINE.join()))
  assert.deepEqual(keys(F.quyCheDeXuat('admin', s, s.ma, { ref: 'Điều 1' }).lienKet[0]), NINE)
  assert.deepEqual(keys(F.quyCheLink('admin', s, s.ma, { ref: 'Điều 1', loai: 'buoc', quyTrinh: 'tam-ung', dich: 'tpReview', trangThai: 'dong-y' }).lienKet[0]), NINE)
  assert.ok(F.quyCheDetail('admin', s, s.ma).dieu[4].lienKet.every((l) => l.trangThai !== 'de-xuat' || l.tinhTrang === null))
  assert.equal(F.quyCheDetail('admin', s, s.ma).dieu[2].lienKet.some((l) => l.dich.startsWith('cap-duyet')), false)
  const text = F.quyCheDetail('admin', s, s.ma).dieu.map((d) => `${d.ref}. ${d.tieuDe}\n${d.noiDung}`).join('\n').replace('5.000.000', '3.000.000')
  F.quyCheRegister('admin', s, { ten: 'x', text })
  const line = (who: string) => F.quyCheCompare(who, s, s.ma, 1).dieu.find((d) => d.ref === 'Điều 4')!.anhHuong.map((p) => `${p.name} (${p.dangChay})`)
  assert.deepEqual(line('lead'), ['Đề nghị mua sắm (3)', 'Tạm ứng (1)'])
  assert.deepEqual(line('qtdt'), [])
})

test('QuyChe.vue detail view as a leader is read-only; as a process admin it has the write buttons', async () => {
  const F = await import('../../../../dev/fixtures.ts')
  const { renderSfc } = await import('../../../../dev/render-sfc.mts')
  const { RUN, RELOAD } = await import('../../../core/run.ts')
  const { ref } = await import('vue')
  const s = F.quyCheSeed()
  const provide = { [RUN]: async () => {}, [RELOAD]: ref(0) }
  const lead = await renderSfc('features/quy-che/QuyChe.vue', { userRoles: ['ban-giam-doc'], start: F.quyCheDetail('lead', s, s.ma) }, {}, provide)
  assert.ok(lead.includes('Chưa có luật thực thi') && lead.includes('Đã xác nhận'))
  for (const w of ['Đăng phiên bản mới', 'Đề xuất liên kết', 'Thêm liên kết', 'Xác nhận lại', 'Từ chối']) assert.ok(!lead.includes(w), w)
  assert.ok(lead.includes('aria-live="polite"'))
  const admin = await renderSfc('features/quy-che/QuyChe.vue', { userRoles: ['quan-tri-quy-trinh'], start: F.quyCheDetail('admin', s, s.ma) }, {}, provide)
  for (const w of ['Đăng phiên bản mới', 'Đề xuất liên kết', 'Thêm liên kết']) assert.ok(admin.includes(w), w)
})

test('simulation: the form in millions with the suggestion, only real changes sent in VND', () => {
  const info = { donVi: [{ donVi: 'mkt', ten: 'Phòng Marketing', nguong: 50e6, hanMuc: 600e6, goiY: { nguong: 30e6 } }, { donVi: 'kd', ten: 'Phòng Kinh doanh', nguong: 20e6, hanMuc: 200e6, goiY: {} }] }
  const rows = simForm(info)
  assert.deepEqual(rows.map((r) => [r.donVi, r.nguongTrieu, r.hanMucTrieu, r.goiY]), [['mkt', 30, 600, true], ['kd', 20, 200, false]])
  assert.deepEqual(simChanges(rows), [{ donVi: 'mkt', nguong: 30e6 }])
  rows[1].hanMucTrieu = 150.5
  assert.deepEqual(simChanges(rows), [{ donVi: 'mkt', nguong: 30e6 }, { donVi: 'kd', hanMuc: 150_500_000 }])
  rows[0].nguongTrieu = ''
  assert.deepEqual(simChanges(rows), [{ donVi: 'kd', hanMuc: 150_500_000 }], 'an empty box is no change')
  rows[1].hanMucTrieu = -1
  assert.equal(simChanges(rows), null, 'a negative value blocks the run')
  rows[1].hanMucTrieu = 'abc'
  assert.equal(simChanges(rows), null)
})

test('simulation: the headline, the level names, the month, the honest note', () => {
  assert.equal(simHeadline({ doiCap: 9, len: 9, ve: 0, tien: 340_600_000, soDeNghi: 38 }), '9/38 đề nghị đổi cấp duyệt: Ban Giám đốc thêm 9, bớt 0; tổng 340.600.000 đ.')
  assert.equal(simHeadline({ doiCap: 0, len: 0, ve: 0, tien: 0, soDeNghi: 38 }), 'Không đề nghị nào trong 38 đề nghị đổi cấp duyệt.')
  assert.deepEqual(['ban-giam-doc', 'truong-phong', 'ke-toan', null].map(levelLabel), ['Ban Giám đốc', 'Trưởng phòng', 'ke-toan', 'Không dòng luật nào khớp'])
  assert.equal(monthLabel('2026-03'), 'Tháng 3/2026')
  assert.match(SIM_NOTE, /không đoán người đó có duyệt hay không/)
})

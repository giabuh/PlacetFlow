// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nhanViec } from '../../../../../server/tro-ly/dan-duong.ts'
import { nhanKhaNang } from '../../../../../server/tro-ly/kha-nang.ts'
import { hieuNhanh, timCuaToi, traLoiTrang } from '../../../../../server/ekg/duong-tat.ts'
import { trang, datTrang, roiTrang, cungTrang, thamSo, chiDuoc, moTaTrang, goiYTrang, type PageContextRef } from '../ngu-canh.ts'

const HS: PageContextRef = { loai: 'ho-so', id: 'abc', ten: 'Sửa mái che' }
test('a page sets itself and clears only itself', () => {
  datTrang(HS)
  roiTrang({ loai: 'tong-quan', ky: 30 })
  assert.deepEqual(trang.value, HS)
  roiTrang(HS)
  assert.equal(trang.value, null)
})
test('the query names the page; the ↗ shows only on the same page and the same case', () => {
  assert.deepEqual(thamSo(HS), { trang: 'ho-so', id: 'abc' })
  assert.deepEqual(thamSo({ loai: 'tong-quan', ky: 7 }), { trang: 'tong-quan', ky: 7 })
  assert.deepEqual(thamSo(null), {})
  assert.ok(cungTrang({ loai: 'ho-so', id: 'abc' }, HS))
  assert.ok(!cungTrang({ loai: 'ho-so', id: 'x' }, HS))
  assert.ok(chiDuoc({ trang: { loai: 'ho-so', id: 'abc' } }, { cho: 'tac-dong' }, HS))
  assert.ok(!chiDuoc({ trang: { loai: 'ho-so', id: 'abc' } }, {}, HS))
  assert.ok(!chiDuoc({ trang: null }, { cho: 'tac-dong' }, HS))
  assert.equal(moTaTrang(HS), 'Hồ sơ “Sửa mái che”')
  assert.equal(moTaTrang({ loai: 'tong-quan', ky: 30 }), 'Tổng quan 30 ngày')
})

test('the inbox is a page without an id', () => {
  assert.deepEqual(thamSo({ loai: 'hop-viec' }), { trang: 'hop-viec' })
  assert.ok(cungTrang({ loai: 'hop-viec' }, { loai: 'hop-viec' }))
  assert.equal(moTaTrang({ loai: 'hop-viec' }), 'Việc cần làm')
})

// Three things on every page, at least one of them something to do, and none of them needs a model to be understood.
test('the suggestions of every page are answered by rules', () => {
  const entry = (name: string) => ({ name, filter: name, head: 'tp' })
  const cat = { lists: { don_vi: new Map([['mkt', entry('Phòng Marketing')], ['kho', entry('Phòng Kho')]]), quy_trinh: new Map(), loai_chi: new Map() } } as unknown as Parameters<typeof hieuNhanh>[1]
  const facts = [{ id: 'trang:ngan-sach', loai: 'Ngân sách nếu duyệt', ten: 'x', chiTiet: ['Còn lại: 1 đ', 'Cách tính: y'] }]
  for (const nganSach of [true, false]) for (const page of [HS, { loai: 'hop-viec' }, { loai: 'tong-quan', ky: 30, nhac: true }, null] as (PageContextRef | null)[]) {
    const list = goiYTrang(page, nganSach)
    assert.equal(list.length, 3)
    if (!nganSach && (!page || page.loai === 'tong-quan')) assert.ok(list.every((s) => !/ngân sách/i.test(s.nhan)), 'no budget is offered to who may not read one')
    assert.ok(list.some((s) => s.loai !== 'gui' || (page && nhanViec(s.cau, page).viec !== 'hoi-dap')), page?.loai ?? 'elsewhere')
    for (const s of list) {
      if (s.loai !== 'gui' && s.loai !== 'dien-o') continue
      const cau = s.loai === 'gui' ? s.cau : `${s.cau}báo giá`
      const viec = nhanViec(cau, page).viec
      const known = !['hoi-dap', 'khong-ro'].includes(viec) || nhanKhaNang(cau) || hieuNhanh(cau, cat, { yearNow: 2026, coViecCho: true, roles: [] }) || timCuaToi(cau) || (page && traLoiTrang(cau, facts))
      assert.ok(known, cau)
    }
  }
})
test('reminding is suggested only where there is somebody to remind', () => {
  const said = (nhac?: boolean) => goiYTrang({ loai: 'tong-quan', ky: 30, nhac }, true).map((s) => s.nhan).join()
  assert.match(said(true), /Nhắc người đang giữ/)
  assert.doesNotMatch(said(false), /Nhắc/)
})

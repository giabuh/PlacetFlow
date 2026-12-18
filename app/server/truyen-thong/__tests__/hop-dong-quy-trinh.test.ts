import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kiemHopDong } from '../hop-dong-quy-trinh.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { ENTERPRISE_SOURCES } from '../../../test/support/test-sources.ts'

const ok = `<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">
<startEvent id="start"><extensionElements>
<flowable:formProperty id="title" type="string" required="true"/><flowable:formProperty id="hoTenKhach" type="string" required="true"/>
<flowable:formProperty id="sdt" type="string"/><flowable:formProperty id="sanPham" type="string"/><flowable:formProperty id="chiNhanh" type="string"/>
<flowable:formProperty id="nhuCau" type="string"/><flowable:formProperty id="nguonKenh" type="string"/><flowable:formProperty id="senderId" type="string"/>
<flowable:formProperty id="lyDoCanNguoi" type="string"/><flowable:formProperty id="baiId" type="string"/></extensionElements></startEvent>
<userTask id="tuVan" flowable:candidateGroups="tu-van"><extensionElements>
<flowable:formProperty id="decision" type="enum" required="true"><flowable:value id="duyet"/><flowable:value id="tu-choi"/></flowable:formProperty>
<flowable:formProperty id="chamSoc" type="enum"><flowable:value id="co"/><flowable:value id="khong"/></flowable:formProperty>
</extensionElements></userTask></process></definitions>`

test('quy trình đúng hợp đồng: ok và tìm ra bước tiếp khách', () => {
  assert.deepEqual(kiemHopDong(ok), { ok: true, loi: [], buocTiepKhach: ['tuVan'] })
})
test('sdt bắt buộc là lỗi', () => {
  const r = kiemHopDong(ok.replace('id="sdt" type="string"', 'id="sdt" type="string" required="true"'))
  assert.equal(r.ok, false); assert.match(r.loi.join(' '), /sdt/)
})
test('thiếu biến vào là lỗi', () => {
  const r = kiemHopDong(ok.replace('<flowable:formProperty id="senderId" type="string"/>', ''))
  assert.match(r.loi.join(' '), /senderId/)
})
test('bước tiếp khách có giá trị bo-sung hoặc thiếu chamSoc là lỗi', () => {
  assert.match(kiemHopDong(ok.replace('<flowable:value id="tu-choi"/>', '<flowable:value id="tu-choi"/><flowable:value id="bo-sung"/>')).loi.join(' '), /bo-sung/)
  assert.match(kiemHopDong(ok.replace(/<flowable:formProperty id="chamSoc"[\s\S]*?<\/flowable:formProperty>/, '')).loi.join(' '), /chamSoc/)
})
test('decision và chamSoc thiếu giá trị hoặc không có giá trị là lỗi', () => {
  // decision with only duyet (missing tu-choi)
  const r1 = kiemHopDong(ok.replace('<flowable:value id="tu-choi"/>', ''))
  assert.match(r1.loi.join(' '), /tu-choi/)

  // decision with no values
  const r2 = kiemHopDong(ok.replace(/<flowable:value id="duyet"\/>[\s\S]*?<flowable:value id="tu-choi"\/>/, ''))
  assert.match(r2.loi.join(' '), /duyet/)

  // chamSoc with only co (missing khong)
  const r3 = kiemHopDong(ok.replace('<flowable:value id="khong"/>', ''))
  assert.match(r3.loi.join(' '), /khong/)

  // chamSoc with no values
  const r4 = kiemHopDong(ok.replace(/<flowable:value id="co"\/>[\s\S]*?<flowable:value id="khong"\/>/, ''))
  assert.match(r4.loi.join(' '), /co/)
})
test('không có bước tiếp khách là lỗi', () => {
  const r = kiemHopDong(ok.replace(/<userTask[\s\S]*<\/userTask>/, ''))
  assert.equal(r.ok, false); assert.deepEqual(r.buocTiepKhach, [])
})
test('hai quy trình của gói đạt hợp đồng', () => {
  for (const f of ['goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'goi/doanh-nghiep/processes/tu-van-khach-hang.bpmn20.xml']) {
    assert.deepEqual(kiemHopDong(readFileSync(f, 'utf8')).loi, [], f)
  }
})
test('hai quy trình của gói kèm DMN chia khách qua validatePackage', () => {
  const packs = [
    {
      key: 'ghi-danh-hoc-vien',
      decision: 'ghiDanhHocVien_chiaKhach',
      bpmn: 'goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml',
      dmn: 'goi/dao-tao/processes/ghi-danh-hoc-vien.chia-khach.dmn',
    },
    {
      key: 'tu-van-khach-hang',
      decision: 'tuVanKhachHang_chiaKhach',
      bpmn: 'goi/doanh-nghiep/processes/tu-van-khach-hang.bpmn20.xml',
      dmn: 'goi/doanh-nghiep/processes/tu-van-khach-hang.chia-khach.dmn',
    },
  ]
  for (const p of packs) {
    const res = validatePackage(
      { bpmn: readFileSync(p.bpmn, 'utf8'), dmns: [readFileSync(p.dmn, 'utf8')] },
      ENTERPRISE_SOURCES,
    )
    assert.deepEqual(res, { key: p.key, decisions: [p.decision] }, p.key)
  }
})

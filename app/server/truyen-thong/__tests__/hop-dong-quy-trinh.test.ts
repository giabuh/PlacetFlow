// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kiemHopDong } from '../hop-dong-quy-trinh.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { packageToGraph } from '../../canvas/read.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { checkGraph, checkGraphShape } from '../../canvas/check.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { ENTERPRISE_SOURCES } from '../../../test/support/test-sources.ts'

const ok = `<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">
<startEvent id="start"><extensionElements>
<flowable:formProperty id="title" type="string" required="true"/><flowable:formProperty id="hoTenKhach" type="string" required="true"/>
<flowable:formProperty id="sdt" type="string"/><flowable:formProperty id="sanPham" type="string" required="true"/><flowable:formProperty id="chiNhanh" type="string" required="true"/>
<flowable:formProperty id="nhuCau" type="string"/><flowable:formProperty id="nguonKenh" type="string"/><flowable:formProperty id="senderId" type="string"/>
<flowable:formProperty id="lyDoCanNguoi" type="string"/><flowable:formProperty id="baiId" type="string"/></extensionElements></startEvent>
<userTask id="tuVan" flowable:candidateGroups="tu-van"><extensionElements>
<flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"><flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/></flowable:formProperty>
<flowable:formProperty id="comment" name="Ý kiến" type="string"/>
</extensionElements></userTask></process></definitions>`

const PACKS = [
  {
    key: 'ghi-danh-hoc-vien',
    decision: 'ghiDanhHocVien_chiaKhach',
    buocTiepKhach: ['tuVanQ1', 'tuVanBT', 'tuVanReview'],
    roles: ['nhan-vien', 'ban-giam-doc', 'tu-van-quan-1', 'tu-van-binh-thanh', 'tu-van-tuyen-sinh'],
    bpmn: 'goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml',
    dmnName: 'ghi-danh-hoc-vien.chia-khach.dmn',
    dmn: 'goi/dao-tao/processes/ghi-danh-hoc-vien.chia-khach.dmn',
  },
  {
    key: 'tu-van-khach-hang',
    decision: 'tuVanKhachHang_chiaKhach',
    buocTiepKhach: ['tuVanHcm', 'tuVan'],
    roles: ['nhan-vien', 'ban-giam-doc', 'qt-tai-chinh', 'kinh-doanh-hcm', 'kinh-doanh'],
    bpmn: 'goi/doanh-nghiep/processes/tu-van-khach-hang.bpmn20.xml',
    dmnName: 'tu-van-khach-hang.chia-khach.dmn',
    dmn: 'goi/doanh-nghiep/processes/tu-van-khach-hang.chia-khach.dmn',
  },
] as const

test('quy trình đúng hợp đồng: ok và tìm ra bước tiếp khách (kể cả khi có exceptionNote)', () => {
  assert.deepEqual(kiemHopDong(ok), { ok: true, loi: [], buocTiepKhach: ['tuVan'] })
  const withException = ok.replace(
    '<flowable:formProperty id="comment" name="Ý kiến" type="string"/>',
    '<flowable:formProperty id="comment" name="Ý kiến" type="string"/><flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"/>',
  )
  assert.deepEqual(kiemHopDong(withException), { ok: true, loi: [], buocTiepKhach: ['tuVan'] })
})

test('sdt bắt buộc là lỗi', () => {
  const r = kiemHopDong(ok.replace('id="sdt" type="string"', 'id="sdt" type="string" required="true"'))
  assert.equal(r.ok, false)
  assert.match(r.loi.join(' '), /sdt/)
})

test('thiếu biến vào là lỗi', () => {
  const r = kiemHopDong(ok.replace('<flowable:formProperty id="senderId" type="string"/>', ''))
  assert.equal(r.ok, false)
  assert.match(r.loi.join(' '), /senderId/)
})

test('bước tiếp khách có bo-sung, thiếu comment, sai kiểu comment hoặc có trường ngoài chuẩn (như chamSoc) là lỗi', () => {
  const withBoSung = kiemHopDong(ok.replace(
    '<flowable:value id="tu-choi" name="Từ chối"/>',
    '<flowable:value id="tu-choi" name="Từ chối"/><flowable:value id="bo-sung" name="Bổ sung"/>',
  ))
  assert.equal(withBoSung.ok, false)
  assert.match(withBoSung.loi.join(' '), /bo-sung/)

  const noComment = kiemHopDong(ok.replace('<flowable:formProperty id="comment" name="Ý kiến" type="string"/>', ''))
  assert.equal(noComment.ok, false)
  assert.match(noComment.loi.join(' '), /thiếu trường comment/)

  const badCommentType = kiemHopDong(ok.replace('id="comment" name="Ý kiến" type="string"', 'id="comment" name="Ý kiến" type="long"'))
  assert.equal(badCommentType.ok, false)
  assert.match(badCommentType.loi.join(' '), /comment phải có kiểu string/)

  const reqComment = kiemHopDong(ok.replace('id="comment" name="Ý kiến" type="string"', 'id="comment" name="Ý kiến" type="string" required="true"'))
  assert.equal(reqComment.ok, false)
  assert.match(reqComment.loi.join(' '), /comment không được bắt buộc/)

  const extraChamSoc = kiemHopDong(ok.replace(
    '<flowable:formProperty id="comment" name="Ý kiến" type="string"/>',
    '<flowable:formProperty id="comment" name="Ý kiến" type="string"/><flowable:formProperty id="chamSoc" type="enum"><flowable:value id="co"/><flowable:value id="khong"/></flowable:formProperty>',
  ))
  assert.equal(extraChamSoc.ok, false)
  assert.match(extraChamSoc.loi.join(' '), /ngoài chuẩn "chamSoc"/)
})

test('decision thiếu giá trị hoặc rỗng là lỗi', () => {
  const missingTuChoi = kiemHopDong(ok.replace('<flowable:value id="tu-choi" name="Từ chối"/>', ''))
  assert.equal(missingTuChoi.ok, false)
  assert.deepEqual(missingTuChoi.loi, ['Bước tuVan: decision thiếu giá trị tu-choi'])

  const missingDuyet = kiemHopDong(ok.replace('<flowable:value id="duyet" name="Duyệt"/>', ''))
  assert.equal(missingDuyet.ok, false)
  assert.deepEqual(missingDuyet.loi, ['Bước tuVan: decision thiếu giá trị duyet'])

  const emptyDecision = kiemHopDong(ok.replace(
    '<flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/>',
    '',
  ))
  assert.equal(emptyDecision.ok, false)
  assert.deepEqual(emptyDecision.loi, [
    'Bước tuVan: decision thiếu giá trị duyet',
    'Bước tuVan: decision thiếu giá trị tu-choi',
  ])
})

test('không có bước tiếp khách là lỗi', () => {
  const r = kiemHopDong(ok.replace(/<userTask[\s\S]*<\/userTask>/, ''))
  assert.equal(r.ok, false)
  assert.deepEqual(r.buocTiepKhach, [])
})

test('hai quy trình của gói đạt hợp đồng và khớp danh sách bước tiếp khách', () => {
  for (const p of PACKS) {
    const r = kiemHopDong(readFileSync(p.bpmn, 'utf8'))
    assert.deepEqual(r, { ok: true, loi: [], buocTiepKhach: [...p.buocTiepKhach] }, p.key)
  }
})

test('hai quy trình của gói kèm DMN chia khách qua validatePackage', () => {
  for (const p of PACKS) {
    const res = validatePackage(
      { bpmn: readFileSync(p.bpmn, 'utf8'), dmns: [readFileSync(p.dmn, 'utf8')] },
      ENTERPRISE_SOURCES,
    )
    assert.deepEqual(res, { key: p.key, decisions: [p.decision] }, p.key)
  }
})

test('hai quy trình mở sửa được trên khung vẽ (không viewOnly, không dropped) và vòng qua graphToPackage vẫn qua validatePackage + kiemHopDong', () => {
  const templates = availableTemplates()
  for (const p of PACKS) {
    const bpmn = readFileSync(p.bpmn, 'utf8')
    const dmn = readFileSync(p.dmn, 'utf8')
    const { graph } = packageToGraph({ bpmn, dmns: [{ name: p.dmnName, xml: dmn }] }, { sources: ENTERPRISE_SOURCES, templates })
    assert.equal(graph.viewOnly, null, `${p.key} viewOnly: ${JSON.stringify(graph.viewOnly)}`)
    assert.deepEqual(graph.dropped, [], `${p.key} dropped`)
    assert.equal(checkGraphShape(graph).ok, true, `${p.key} shape`)

    const checked = checkGraph(graph, {
      sources: ENTERPRISE_SOURCES,
      templates,
      roles: [...p.roles],
      callerGroups: ['ban-giam-doc', 'quan-tri-quy-trinh'],
      isNewKey: false,
    })
    const errors = checked.findings.filter((f) => f.severity === 'error')
    assert.deepEqual(errors, [], `${p.key} canvas errors`)

    const written = graphToPackage(graph, { sources: ENTERPRISE_SOURCES })
    assert.deepEqual(
      validatePackage({ bpmn: written.bpmn, dmns: Object.values(written.dmns) }, ENTERPRISE_SOURCES),
      { key: p.key, decisions: [p.decision] },
      `${p.key} round-trip validatePackage`,
    )
    const contract = kiemHopDong(written.bpmn)
    assert.equal(contract.ok, true, `${p.key} round-trip kiemHopDong: ${contract.loi.join('; ')}`)
    assert.deepEqual([...contract.buocTiepKhach].sort(), [...p.buocTiepKhach].sort(), `${p.key} round-trip buocTiepKhach`)
  }
})

test('ghi-danh-hoc-vien nối nhánh tu-van-binh-thanh giữa DMN và BPMN và mở chỉnh sửa trên Canvas không viewOnly', () => {
  const bpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
  const dmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.chia-khach.dmn', 'utf8')

  assert.match(dmn, /&quot;Bình Thạnh TP\.HCM&quot;[\s\S]*&quot;tu-van-binh-thanh&quot;/)
  assert.match(bpmn, /id="toBT"[^>]*sourceRef="gwNhom"[^>]*targetRef="tuVanBT"/)
  assert.match(bpmn, /\$\{nhomTuVan == 'tu-van-binh-thanh'\}/)
  assert.match(bpmn, /<userTask id="tuVanBT"[^>]*flowable:candidateGroups="tu-van-binh-thanh"/)
  assert.match(bpmn, /<exclusiveGateway id="gwDecisionBT"\/>/)
  assert.match(bpmn, /id="approvedBT"[^>]*sourceRef="gwDecisionBT"[^>]*targetRef="issue"/)
  assert.match(bpmn, /id="rejectedBT"[^>]*sourceRef="gwDecisionBT"[^>]*targetRef="end-rejected"/)

  const templates = availableTemplates()
  const { graph } = packageToGraph(
    { bpmn, dmns: [{ name: 'ghi-danh-hoc-vien.chia-khach.dmn', xml: dmn }] },
    { sources: ENTERPRISE_SOURCES, templates },
  )
  assert.equal(graph.viewOnly, null)
  assert.deepEqual(graph.dropped, [])
  assert.ok(
    graph.nodes.some((n) => (n.kind === 'approval' || n.kind === 'approvalTask' || n.kind === 'staff') && n.props.groups?.includes('tu-van-binh-thanh')),
    'Canvas graph must contain a node targeting tu-van-binh-thanh',
  )
})

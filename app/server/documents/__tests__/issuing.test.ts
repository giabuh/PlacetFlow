// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { EVERYTHING, type Shown } from '../../workspaces/shown.ts'
import { ruleBlock, errorMessage, issueHandler, issue, reissue, reissueFields } from '../issuing.ts'
import type { RenderDocumentCtx } from '../types.ts'
import { EMPTY_ANCHOR } from '../anchors.ts'
import { ORG_NAME, clearConfigCache } from '../../org/config.ts'

test('an ineligible request is issued only with an exception note', () => {
  assert.equal(ruleBlock({ ok: true, reasons: [] }, ''), null)
  assert.equal(ruleBlock({ ok: false, reasons: ['Sinh viên đang bị kỷ luật'] }, 'Có quyết định xóa kỷ luật'), null)
  assert.match(ruleBlock({ ok: false, reasons: ['Sinh viên đang bị kỷ luật'] }, '')!, /^Không còn đủ điều kiện: Sinh viên đang bị kỷ luật\./)
})

test('quota errors get their own message, everything else the generic one', () => {
  assert.match(errorMessage({ detail: 'POST /data/rpc/issue_document -> 400 {"code":"P0001","message":"quota: sinh viên 1 đã có giấy"}' }), /tối đa 1 giấy/)
  assert.equal(errorMessage(new Error('S3 put: HTTP 500')), 'Lỗi hệ thống khi cấp văn bản, vui lòng duyệt lại')
})

const log = { info() {}, error() {} }
const job = { id: 'j1', processInstanceId: 'pi1' }

test('technical issue errors re-throw for worker retry while business refusals return issued=false', async () => {
  const handler = issueHandler(log, { findIssued: async () => null, issue: async () => { throw new Error('S3 put: HTTP 500') } })
  await assert.rejects(() => handler(job, {}), /S3 put: HTTP 500/)

  const quotaErr = Object.assign(new Error('Nền tảng từ chối yêu cầu'), {
    detail: 'POST /data/rpc/issue_document -> 400 {"code":"P0001","message":"quota: sinh viên 1 đã có giấy"}',
  })
  const quotaHandler = issueHandler(log, { findIssued: async () => null, issue: async () => { throw quotaErr } })
  const quotaOut = await quotaHandler(job, {})
  assert.equal(quotaOut[0].value, false)
  assert.match(quotaOut[1].value as string, /tối đa 1 giấy/)

  const budgetErr = Object.assign(new Error('Nền tảng từ chối yêu cầu'), {
    detail: 'POST /data/rpc/issue_document -> 400 {"code":"P0001","message":"dinh-muc: đơn vị mkt còn 0 đ"}',
  })
  const budgetHandler = issueHandler(log, { findIssued: async () => null, issue: async () => { throw budgetErr } })
  const budgetOut = await budgetHandler(job, {})
  assert.equal(budgetOut[0].value, false)
  assert.match(budgetOut[1].value as string, /cấp duyệt cao hơn/)
})

test('a retry after a committed issue returns the existing document without re-running the rule', async () => {
  const handler = issueHandler(log, { findIssued: async () => 'doc-1', issue: async () => assert.fail('must not issue again') })
  assert.deepEqual(await handler(job, {}), [
    { name: 'issued', type: 'boolean', value: true },
    { name: 'documentId', type: 'string', value: 'doc-1' },
  ])
})

test('budget errors explain the automatic escalation', () => {
  assert.match(errorMessage({ detail: 'POST /data/rpc/issue_document -> 400 {"code":"P0001","message":"dinh-muc: đơn vị hcth còn 0 đ"}' }), /cấp duyệt cao hơn/)
})

const BPMN = (fields?: string, dates?: string, more = '') => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">${fields ? `<dataObject id="deviceFields" name="d" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${fields}</flowable:value></extensionElements></dataObject>` : ''}${dates ? `<dataObject id="dateFields"><extensionElements><flowable:value>${dates}</flowable:value></extensionElements></dataObject>` : ''}${more}</process></definitions>`
const object = (id: string, value: string) => `<dataObject id="${id}"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>`
// One approver, a rule table that reads the category, an amount in the ledger: the shape of the bundled spending processes.
const spending = (...objects: string[]) => `${object('ledgerAmount', 'soTien')}${objects.join('')}<startEvent id="start"/><sequenceFlow id="f1" sourceRef="start" targetRef="rule"/>
  <serviceTask id="rule" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>k__1</flowable:string></flowable:field></extensionElements></serviceTask>
  <sequenceFlow id="f2" sourceRef="rule" targetRef="tpReview"/>
  <userTask id="tpReview" flowable:candidateGroups="tp-hcth"><extensionElements><flowable:formProperty id="decision" type="enum" required="true"/></extensionElements></userTask>
  <sequenceFlow id="f3" sourceRef="tpReview" targetRef="end-approved"/><endEvent id="end-approved"/>`
const TABLE = '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"><decision id="k__1"><decisionTable><input><inputExpression><text>hangMuc</text></inputExpression></input></decisionTable></decision></definitions>'
const HEAD = [{ seq: 41, hash: 'ab'.repeat(32) }]
const HEAD_QUERY = 'select=seq,hash&order=seq.desc&limit=1'

type MockIssuingSeen = {
  deviceFields?: string
  dateFields?: string
  more?: string
  head?: { search: string; method: string; authorization: string }
  docsById?: Record<string, { process_instance_id: string; metadata?: Record<string, unknown>; replaces?: string }>
  docRows?: Array<{ process_instance_id: string; metadata?: Record<string, unknown>; exception_note?: string }>
  vars?: Record<string, unknown>
  reissued?: Record<string, unknown>
  refuse?: string
  nextReissueId?: string
  filePut?: boolean
  ledger?: Record<string, unknown>
  staffQuery?: string
  staff?: Array<{ ma_cb: string; ho_ten: string; don_vi: string; chuc_vu?: string }>
  suppliers?: unknown[] | 'down'
  configDown?: boolean
  configRow?: Array<Record<string, unknown>>
}

// `head` is the ledger-head answer: an array (JSON) or a ready Response. Records the head request and the issue_document body.
function mockIssuing(t: TestContext, head: unknown, seen: MockIssuingSeen = {}): MockIssuingSeen {
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, opts?: RequestInit) => {
    const parsed = new URL(url as string | URL)
    const u = { pathname: decodeURIComponent(parsed.pathname) }  // gw callers URL-encode ids
    if (u.pathname.endsWith('/token')) return Response.json({ access_token: 'w', expires_in: 0 })
    if (u.pathname === '/workflow/repository/process-definitions/duyet-to-trinh:1:x') return Response.json({ key: 'duyet-to-trinh', name: 'Duyệt tờ trình' })
    if (u.pathname.endsWith('/resourcedata')) return new Response(BPMN(seen.deviceFields, seen.dateFields, seen.more))
    if (u.pathname === '/workflow/form/form-data') {
      return Response.json({ formProperties: [...(seen.deviceFields ? [{ id: 'anh', name: 'Ảnh hiện trường', type: 'string', writable: true }] : []), ...(seen.dateFields ? [{ id: 'ngay', name: 'Ngày hẹn', type: 'string', writable: true }] : []), { id: 'title', name: 'Nội dung', type: 'string', writable: true },
        { id: 'hangMuc', name: 'Hạng mục', type: 'enum', writable: true, enumValues: [{ id: 'thiet-bi', name: 'Mua sắm thiết bị' }] },
        { id: 'soTien', name: 'Số tiền', type: 'long', writable: true }, { id: 'attachment', name: 'Báo giá', type: 'string', writable: true }] })
    }
    if (u.pathname === '/data/rpc/document_expiry') { assert.equal(JSON.parse(opts!.body as string).template, 'phieu-phe-duyet'); return Response.json('2026-12-31T16:59:59Z') }
    if (u.pathname === '/data/document_events') {
      seen.head = { search: decodeURIComponent(parsed.search), method: opts!.method ?? 'GET', authorization: (opts!.headers as Record<string, string>).Authorization }
      return head instanceof Response ? head : Response.json(head)
    }
    if (u.pathname === '/storage/attachments/f1/bao-gia.pdf') return new Response('%PDF-quote')
    if (u.pathname === '/data/documents') {
      const m = decodeURIComponent(parsed.search).match(/id=eq\.([^&]+)/)
      return Response.json(m && seen.docsById?.[m[1]] ? [seen.docsById[m[1]]] : seen.docRows ?? [])
    }
    if (u.pathname === '/workflow/history/historic-process-instances/pi-1') return Response.json({ processDefinitionId: 'duyet-to-trinh:1:x' })
    if (u.pathname === '/workflow/history/historic-variable-instances') {
      return Response.json({ data: Object.entries(seen.vars ?? {}).map(([name, value]) => ({ variable: { name, value } })) })
    }
    if (u.pathname === '/data/rpc/reissue_document') {
      seen.reissued = JSON.parse(opts!.body as string).p
      if (seen.refuse) return new Response(`{"code":"P0001","message":"${seen.refuse}"}`, { status: 400 })
      const outId = seen.nextReissueId ?? 'new-doc'
      if (seen.docsById) seen.docsById[outId] = { process_instance_id: 'pi-1', metadata: seen.reissued!.metadata as Record<string, unknown>, replaces: seen.reissued!.replaces as string }
      return Response.json(outId)
    }
    if (u.pathname.startsWith('/storage/attachments/documents/')) { seen.filePut = true; return new Response(null, { status: 200 }) }
    if (u.pathname === '/data/rpc/issue_document') { seen.ledger = JSON.parse(opts!.body as string).p; return Response.json(seen.ledger!.id) }
    if (u.pathname === '/workflow-dmn/dmn-repository/decisions') return Response.json({ data: [{ deploymentId: 'dep', resourceName: 'k.dmn' }] })
    if (u.pathname === '/workflow-dmn/dmn-repository/deployments/dep/resourcedata/k.dmn') return new Response(TABLE)
    if (u.pathname === '/data/ekg_nguon') return seen.suppliers === 'down' ? new Response('down', { status: 500 }) : Response.json(seen.suppliers ?? [])
    if (u.pathname === '/data/vai_tro') return Response.json([{ ma: 'tp-hcth', ten: 'Trưởng phòng Hành chính' }])
    if (u.pathname === '/data/can_bo') { seen.staffQuery = decodeURIComponent(parsed.search); return Response.json(seen.staff ?? []) }
    if (u.pathname === '/data/ns_don_vi') return Response.json([{ ma_dv: 'hcth', ten: 'Hành chính' }])
    if (u.pathname === '/data/cau_hinh') return seen.configDown ? new Response('down', { status: 500 }) : Response.json(seen.configRow ?? [])
    assert.fail(`unexpected ${u.pathname}`)
  })
  return seen
}

const seeAll = async () => EVERYTHING
const ISSUE_VARS = {
  initiator: 'nv.hcth', title: 'Mua máy chiếu', hangMuc: 'thiet-bi', soTien: 9000000, attachment: 'f1/bao-gia.pdf', documentTemplate: 'phieu-phe-duyet',
  screeningRule: 'toTrinh_dieuKien__1', toTrinh_dieuKien__1: [], ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi', cb_don_vi: 'hcth',
  lastApprover: 'tp.hcth', lastApproverGroup: 'tp-hcth', approvalTrail: JSON.stringify([{ step: 'Trưởng phòng duyệt', by: 'tp.hcth', group: 'tp-hcth', at: '2026-10-30T03:00:00Z', decision: 'duyet' }]),
}
const ISSUE_JOB = { id: 'j', processInstanceId: 'pi-1', processDefinitionId: 'duyet-to-trinh:1:x' }

test('issue renders the declared template and writes holder, group, metadata and the source hash', async (t) => {
  const seen = mockIssuing(t, HEAD)
  const vars = ISSUE_VARS
  let rendered!: RenderDocumentCtx & { template: string }
  const out = await issue(ISSUE_JOB, vars,
    { render: async (template, ctx) => { rendered = { template, ...ctx }; return new Uint8Array([1, 2, 3]) } })
  const ledger = seen.ledger!
  // The document prints what a person reads: the category's label and the amount with separators, in form order;
  // the attachment keeps its storage key (the template prints its file name) and the ledger keeps the plain number.
  assert.equal(rendered.template, 'phieu-phe-duyet')
  assert.deepEqual(rendered.fields, [{ id: 'title', name: 'Nội dung', value: 'Mua máy chiếu' }, { id: 'hangMuc', name: 'Hạng mục', value: 'Mua sắm thiết bị' },
    { id: 'soTien', name: 'Số tiền', value: '9.000.000' }, { id: 'attachment', name: 'Báo giá', value: 'f1/bao-gia.pdf' }])
  assert.equal(rendered.vars!.soTien, 9000000)
  // The anchor is the newest ledger line: without order=seq.desc it would be the wrong one. Read with the service token.
  assert.deepEqual(rendered.anchor, { seq: 41, hash: 'ab'.repeat(32) })
  assert.deepEqual(seen.head, { search: `?${HEAD_QUERY}`, method: 'GET', authorization: 'Bearer w' })
  assert.deepEqual(out[0], { name: 'issued', type: 'boolean', value: true })
  assert.equal(ledger.holder_id, 'nv.hcth')
  assert.equal(ledger.issuer_group, 'tp-hcth')
  assert.equal(ledger.template, 'phieu-phe-duyet')
  assert.equal(ledger.process_key, 'duyet-to-trinh')
  assert.equal(ledger.doc_type, 'duyet-to-trinh')
  assert.deepEqual(ledger.metadata, { don_vi: 'hcth', so_tien: 9000000, org_name: ORG_NAME })
  assert.match(ledger.source_sha256 as string, /^[0-9a-f]{64}$/)
  assert.equal('student_id' in ledger, false)
  assert.equal(rendered.requester, undefined, 'no staff row: the paper keeps the ids')
})

test('issue hands the paper the names of the requester, their unit and the approvers, in one staff read', async (t) => {
  const seen = mockIssuing(t, HEAD, { staff: [{ ma_cb: 'nv.hcth', ho_ten: 'Lê Văn Bình', don_vi: 'hcth' }, { ma_cb: 'tp.hcth', ho_ten: 'Trần Thu Hà', don_vi: 'hcth', chuc_vu: 'Trưởng phòng' }] })
  let rendered!: RenderDocumentCtx
  await issue(ISSUE_JOB, ISSUE_VARS, { render: async (template, ctx) => { rendered = ctx; return new Uint8Array([1]) } })
  assert.equal(seen.staffQuery, '?select=ma_cb,ho_ten,don_vi,chuc_vu&ma_cb=in.("nv.hcth","tp.hcth")')
  assert.deepEqual(rendered.requester, { id: 'nv.hcth', name: 'Lê Văn Bình', unit: 'Hành chính' })
  assert.deepEqual([rendered.trail[0].byName, rendered.trail[0].byTitle], ['Trần Thu Hà', 'Trưởng phòng, Hành chính'])
  assert.deepEqual([rendered.approvedBy, rendered.approverTitle], ['Trần Thu Hà', 'Trưởng phòng, Hành chính'])
})

test('the paper has the reason of an exception, also when it is issued again; without a failed rule there is none', async (t) => {
  const seen = mockIssuing(t, HEAD, { more: spending(WORDING), docRows: [{ process_instance_id: 'pi-1', exception_note: 'Máy cũ hỏng' }], vars: ISSUE_VARS })
  let rendered!: RenderDocumentCtx
  const render = async (_template: string, ctx: RenderDocumentCtx) => { rendered = ctx; return new Uint8Array([1]) }
  await issue(ISSUE_JOB, { ...ISSUE_VARS, toTrinh_dieuKien__1: [{ reason: 'Thiếu báo giá' }], exceptionNote: 'Máy cũ hỏng' }, { render })
  assert.deepEqual([rendered.exception, seen.ledger!.exception_note], ['Máy cũ hỏng', 'Máy cũ hỏng'])
  await issue(ISSUE_JOB, { ...ISSUE_VARS, exceptionNote: 'thừa' }, { render })
  assert.equal(rendered.exception, null)
  await reissue({ id: 'd-old' }, {}, { actor: 'a', note: 'n', reader: seeAll }, { render })
  assert.equal(rendered.exception, 'Máy cũ hỏng')
})

test('the paper names the supplier with the number behind it; when the lists cannot be read it prints the number', async (t) => {
  const seen = mockIssuing(t, HEAD, { more: object('lookup_1_ncc', 'mh_ncc_mst:mst=title'), suppliers: [{ view: 'mh_ncc', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name' }, phong_ban: 'Mua hàng', ca_nhan: false }] })
  let rendered!: RenderDocumentCtx
  const vars = { ...ISSUE_VARS, title: '9900100003', ncc_found: true, ncc_mst: '9900100003', ncc_ten: 'Công ty An Phát' }
  const printed = async () => { await issue(ISSUE_JOB, vars, { render: async (_, ctx) => { rendered = ctx; return new Uint8Array([1]) } }); return rendered.fields[0]!.value }
  assert.equal(await printed(), 'Công ty An Phát (9900100003)')
  seen.suppliers = 'down'
  assert.equal(await printed(), '9900100003')
})

test('an approver without a staff record is named as they signed in, with the name of the group they acted for', async (t) => {
  mockIssuing(t, HEAD)
  let rendered!: RenderDocumentCtx
  const vars = { ...ISSUE_VARS, approvalTrail: ISSUE_VARS.approvalTrail.replace('"by":"tp.hcth"', '"by":"tp.hcth","byName":"Trần Thu Hà"') }
  await issue(ISSUE_JOB, vars, { render: async (template, ctx) => { rendered = ctx; return new Uint8Array([1]) } })
  assert.deepEqual([rendered.approvedBy, rendered.approverTitle], ['Trần Thu Hà', 'Trưởng phòng Hành chính'])
})

const WORDING = object('fieldMeanings', 'title=wording, soTien=amount')
const status = (want: number, words: RegExp) => (e: unknown) => (e as { status?: number }).status === want && words.test((e as Error).message)

test('re-issue corrects the wording the process names; the amount and what a rule reads need a new approval, and it says so', async (t) => {
  const seen = mockIssuing(t, HEAD, { more: spending(WORDING), docRows: [{ process_instance_id: 'pi-1' }], vars: ISSUE_VARS })
  const { fields, note } = await reissueFields('d-old', seeAll)
  assert.deepEqual(fields.map((f) => [f.id, f.value]), [['title', 'Mua máy chiếu']])
  assert.match(note, /^Không sửa được ở đây: Hạng mục, Số tiền, vì đây là nội dung đã được duyệt.*đề nghị mới/)
  let rendered!: RenderDocumentCtx
  const render = async (_template: string, ctx: RenderDocumentCtx) => { rendered = ctx; return new Uint8Array([1]) }
  const who = { actor: 'tp.hcth', note: 'Ghi sai tên máy', reader: seeAll }
  // A client may send back every value as it was.
  assert.equal(await reissue({ id: 'd-old' }, { title: 'Mua máy chiếu Epson', soTien: '9000000', cb_don_vi: 'khac' }, who, { render }), 'new-doc')
  assert.equal(rendered.purpose, 'Mua máy chiếu Epson')
  assert.deepEqual([seen.reissued!.replaces, seen.reissued!.actor, seen.reissued!.note], ['d-old', 'tp.hcth', 'Ghi sai tên máy · Sửa: Nội dung'])
  assert.deepEqual(seen.reissued!.metadata, { don_vi: 'hcth', so_tien: 9000000, org_name: ORG_NAME, values: { title: 'Mua máy chiếu Epson', hangMuc: 'thiet-bi', soTien: 9000000 } })

  seen.reissued = undefined
  for (const soTien of [8500000, 9000001]) await assert.rejects(reissue({ id: 'd-old' }, { soTien }, who, { render }), status(400, /^Không sửa được "Số tiền" khi cấp lại: .*duyệt lại/))
  assert.equal(seen.reissued, undefined)
  seen.refuse = 'dinh-muc: đơn vị hcth còn 0 đ, tờ trình 9000000 đ'
  await assert.rejects(reissue({ id: 'd-old' }, {}, who, { render }), status(409, /Định mức/))
  seen.refuse = 'cap-lai: giấy x đã được cấp lại'
  await assert.rejects(reissue({ id: 'd-old' }, {}, who, { render }), status(409, /đã được cấp lại/))
})

test('a process that does not say what is wording keeps everything its approvers saw', async (t) => {
  const seen = mockIssuing(t, HEAD, { more: spending(), docRows: [{ process_instance_id: 'pi-1' }], vars: ISSUE_VARS })
  assert.deepEqual((await reissueFields('d-old', seeAll)).fields, [])
  await assert.rejects(reissue({ id: 'd-old' }, { title: 'Khác' }, { actor: 'a', note: 'n', reader: seeAll }, { render: async () => new Uint8Array([1]) }), status(400, /"Nội dung"/))
  // A field no approver was shown is free.
  seen.more = spending(object('taskFields', '{&quot;tpReview&quot;:{&quot;read&quot;:[&quot;soTien&quot;],&quot;write&quot;:[&quot;decision&quot;]}}'))
  assert.deepEqual((await reissueFields('d-old', seeAll)).fields.map((f) => f.id), ['title'])
  // Who is paid, how much, from which unit: never free, though no approver was shown it.
  for (const meaning of ['vendor', 'amount', 'unit', 'category']) {
    seen.more = spending(object('taskFields', '{&quot;tpReview&quot;:{&quot;read&quot;:[&quot;soTien&quot;],&quot;write&quot;:[&quot;decision&quot;]}}'), object('fieldMeanings', `title=${meaning}`))
    assert.deepEqual((await reissueFields('d-old', seeAll)).fields, [], meaning)
    await assert.rejects(reissue({ id: 'd-old' }, { title: '0109999999' }, { actor: 'a', note: 'n', reader: seeAll }, { render: async () => new Uint8Array([1]) }), status(400, /"Nội dung"/))
  }
  // A rule reads the category: calling it wording does not make it so.
  seen.more = spending(object('fieldMeanings', 'hangMuc=wording'))
  assert.deepEqual((await reissueFields('d-old', seeAll)).fields, [])
})

test('re-issue shows and takes only the fields this officer may read; what the paper prints stays the template\'s', async (t) => {
  const seen = mockIssuing(t, HEAD, { more: spending(WORDING), docRows: [{ process_instance_id: 'pi-1' }], vars: ISSUE_VARS })
  const asked: unknown[] = []
  const reader = async (definition: string, vars: Record<string, unknown>): Promise<Shown> => { asked.push([definition, vars.initiator]); return { ...EVERYTHING, canRead: (id) => id !== 'soTien', restricted: true } }
  const { fields, note } = await reissueFields('d-old', reader)
  assert.deepEqual(fields.map((f) => f.id), ['title'])
  assert.doesNotMatch(note, /Số tiền/)
  assert.deepEqual(asked, [['duyet-to-trinh:1:x', 'nv.hcth']], 'the version the case ran on, with the case\'s own variables')
  let rendered!: RenderDocumentCtx
  const render = async (_template: string, ctx: RenderDocumentCtx) => { rendered = ctx; return new Uint8Array([1]) }
  const refusals: [number | undefined, string][] = []
  for (const soTien of [9000000, 9000001]) await assert.rejects(reissue({ id: 'd-old' }, { soTien }, { actor: 'a', note: 'n', reader }, { render }), (e: Error & { status?: number }) => { refusals.push([e.status, e.message]); return true })
  assert.deepEqual(refusals[0], refusals[1], 'the refusal says nothing about the amount')
  assert.equal(refusals[0][0], 400)
  assert.equal(seen.reissued, undefined)
  await reissue({ id: 'd-old' }, { title: 'Tên đúng' }, { actor: 'a', note: 'n', reader }, { render })
  assert.equal(rendered.fields.find((f) => f.id === 'soTien')!.value, '9.000.000')
})

test('re-issuing twice starts from what the first re-issue printed, a lower amount of an older one included', async (t) => {
  const seen = mockIssuing(t, HEAD, { more: spending(WORDING), vars: ISSUE_VARS,
    docsById: { 'd-0': { process_instance_id: 'pi-1', metadata: { don_vi: 'hcth', so_tien: 8000000, org_name: ORG_NAME, values: { title: 'Mua máy chiếu', hangMuc: 'thiet-bi', soTien: 8000000 } } } } })
  let rendered!: RenderDocumentCtx
  const render = async (_template: string, ctx: RenderDocumentCtx) => { rendered = ctx; return new Uint8Array([1]) }
  seen.nextReissueId = 'd-1'
  await reissue({ id: 'd-0' }, { title: 'Mua máy chiếu Epson EB-E01' }, { actor: 'tp.hcth', note: 'Sửa tên máy', reader: seeAll }, { render })
  assert.deepEqual((await reissueFields('d-1', seeAll)).fields.map((f) => [f.id, f.value]), [['title', 'Mua máy chiếu Epson EB-E01']])
  seen.nextReissueId = 'd-2'
  assert.equal(await reissue({ id: 'd-1' }, {}, { actor: 'tp.hcth', note: 'In lại', reader: seeAll }, { render }), 'd-2')
  assert.equal(rendered.purpose, 'Mua máy chiếu Epson EB-E01')
  assert.equal(rendered.vars!.soTien, 8000000)
  assert.equal(seen.reissued!.note, 'In lại')
})

test('an empty ledger gives the empty anchor', async (t) => {
  mockIssuing(t, [])
  let rendered!: RenderDocumentCtx
  await issue(ISSUE_JOB, ISSUE_VARS, { render: async (_template, ctx) => { rendered = ctx; return new Uint8Array([1]) } })
  assert.deepEqual(rendered.anchor, EMPTY_ANCHOR)
})

test('issue does not issue when the ledger head cannot be read', async (t) => {
  const seen = mockIssuing(t, new Response('down', { status: 500 }))
  let rendered = false
  await assert.rejects(issue(ISSUE_JOB, ISSUE_VARS, { render: async () => { rendered = true; return new Uint8Array([1]) } }))
  assert.equal(rendered, false)
  assert.equal(seen.ledger, undefined)
})

test('a rule that fails again before issuing blocks without an exception note', async () => {
  const out = await issue({ id: 'j', processInstanceId: 'pi', processDefinitionId: 'p' },
    { screeningRule: 'k', k: [{ reason: 'Sinh viên đang bị kỷ luật' }] }, {})
  assert.deepEqual(out[0], { name: 'issued', type: 'boolean', value: false })
  assert.match(out[1].value as string, /Sinh viên đang bị kỷ luật/)
})

test('a nameless process is issued under its key: the record never gets a null process name', async (t) => {
  let rendered!: RenderDocumentCtx
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, opts?: RequestInit) => {
    const path = decodeURIComponent(new URL(url as string | URL).pathname)
    if (path.endsWith('/token')) return Response.json({ access_token: 'w', expires_in: 0 })
    if (path === '/workflow/repository/process-definitions/de-nghi-chung:1:x') return Response.json({ key: 'de-nghi-chung', name: null })
    if (path.endsWith('/resourcedata')) return new Response(BPMN(''))
    if (path === '/workflow/form/form-data') return Response.json({ formProperties: [{ id: 'title', name: 'Nội dung', type: 'string', writable: true }] })
    if (path === '/data/rpc/document_expiry') return Response.json('2026-12-31T16:59:59Z')
    if (path === '/data/document_events') return Response.json([])
    if (path === '/data/cau_hinh') return Response.json([])
    if (path.startsWith('/storage/attachments/documents/')) return new Response(null, { status: 200 })
    if (path === '/data/rpc/issue_document') return Response.json(JSON.parse(opts!.body as string).p.id)
    assert.fail(`unexpected ${path}`)
  })
  const out = await issue({ id: 'j', processInstanceId: 'pi-2', processDefinitionId: 'de-nghi-chung:1:x' },
    { initiator: 'nv1', title: 'Đề nghị', documentTemplate: 'phieu-xac-nhan-chung', lastApprover: 'tp' },
    { render: async (_template, ctx) => { rendered = ctx; return new Uint8Array([1]) } })
  assert.deepEqual(out[0], { name: 'issued', type: 'boolean', value: true })
  assert.equal(rendered.processName, 'de-nghi-chung')
  assert.equal(rendered.docLabel, 'de-nghi-chung')
})

test('the name on the paper is the name sealed in the ledger, read fresh at issue', async (t) => {
  const seen = mockIssuing(t, [], { configRow: [{ ten_to_chuc: 'Công ty Đổi Tên', thuat_ngu: { hoSo: 'phiếu' }, in_quoc_hieu: false }] })
  let rendered!: RenderDocumentCtx
  await issue(ISSUE_JOB, ISSUE_VARS, { render: async (_t, ctx) => { rendered = ctx; return new Uint8Array([1]) } })
  assert.equal(rendered.orgName, 'Công ty Đổi Tên')
  assert.equal(rendered.printNationalHeader, false)
  assert.equal(rendered.terms!.hoSo, 'phiếu')
  assert.equal((seen.ledger!.metadata as Record<string, unknown>).org_name, 'Công ty Đổi Tên')
})

test('a process with no ledger amount still seals the name', async (t) => {
  const seen = mockIssuing(t, [])
  const { ledgerAmount, ledgerUnit, ...vars } = ISSUE_VARS
  await issue(ISSUE_JOB, vars, { render: async () => new Uint8Array([1]) })
  assert.deepEqual(seen.ledger!.metadata, { org_name: ORG_NAME })
})

test('settings that cannot be read stop the paper: a wrong name could not be corrected', async (t) => {
  const seen = mockIssuing(t, [], { configDown: true })
  let rendered = false
  await assert.rejects(issue(ISSUE_JOB, ISSUE_VARS, { render: async () => { rendered = true; return new Uint8Array([1]) } }))
  assert.equal(rendered, false)
  assert.equal(seen.ledger, undefined)
})

test('through the real handler, settings that cannot be read re-throw for worker retry, log the read, and write nothing', async (t) => {
  clearConfigCache()
  t.mock.method(console, 'warn', () => {})
  const seen = mockIssuing(t, [], { configDown: true })
  const errors: Array<{ detail?: string }> = []
  await assert.rejects(() => issueHandler({ info() {}, error: (entry) => errors.push(entry) })(ISSUE_JOB, ISSUE_VARS))
  assert.match(errors[0].detail!, /cau_hinh/)
  assert.equal(seen.filePut, undefined)
  assert.equal(seen.ledger, undefined)
})

test('failure messages use the words current when the worker runs', () => {
  const words = { vanBan: 'giấy tờ', donVi: 'bộ phận', deNghi: 'yêu cầu', hoSo: 'phiếu' }
  assert.equal(errorMessage(new Error('x'), words), 'Lỗi hệ thống khi cấp giấy tờ, vui lòng duyệt lại')
  assert.match(errorMessage({ detail: '"message":"dinh-muc: x"' }, words), /còn lại của bộ phận .*vừa có yêu cầu khác.*Phiếu tự động chuyển/)
  assert.equal(errorMessage(new Error('x')), 'Lỗi hệ thống khi cấp văn bản, vui lòng duyệt lại')
})

test('device fields never reach an issued paper and cannot be edited on a re-issue (device spec 5.1)', async (t) => {
  const seen = mockIssuing(t, [], { deviceFields: '{&quot;anh&quot;:&quot;photo&quot;}', docsById: { 'd-old': { process_instance_id: 'pi-1', metadata: {} } },
    vars: { initiator: 'nv1', title: 'Cũ', anh: '["a/b.jpg"]' } })
  let rendered!: RenderDocumentCtx
  await issue(ISSUE_JOB, { ...ISSUE_VARS, anh: '["a/b.jpg"]' }, { render: async (_t, ctx) => { rendered = ctx; return new Uint8Array([1]) } })
  assert.ok(!rendered.fields.some((f) => f.id === 'anh'))
  assert.ok(!('anh' in rendered.vars!))
  assert.ok(!(await reissueFields('d-old', seeAll)).fields.some((f) => f.id === 'anh'))
  await assert.rejects(reissue({ id: 'd-old' }, { anh: '["x/y.jpg"]' }, { actor: 'a', note: 'n', reader: seeAll }, { render: async () => new Uint8Array([1]) }),
    (e: unknown) => (e as { status?: number; message?: string }).status === 400 && /thiết bị/.test((e as { message: string }).message))
  assert.equal(seen.reissued, undefined)
})

test('a date prints as dd/mm/yyyy, and a correction must be a real day', async (t) => {
  const seen = mockIssuing(t, [], { dateFields: '[&quot;ngay&quot;]', docsById: { 'd-old': { process_instance_id: 'pi-1', metadata: {} } },
    vars: { ...ISSUE_VARS, initiator: 'nv1', title: 'Cũ', ngay: '2026-12-23' } })
  let rendered!: RenderDocumentCtx
  const render = async (_t: string, ctx: RenderDocumentCtx) => { rendered = ctx; return new Uint8Array([1]) }
  await issue(ISSUE_JOB, { ...ISSUE_VARS, ngay: '2026-12-23' }, { render })
  assert.equal(rendered.fields.find((f) => f.id === 'ngay')?.value, '23/12/2026')
  assert.deepEqual((await reissueFields('d-old', seeAll)).fields.filter((f) => f.id === 'ngay').map((f) => [f.type, f.value]), [['date', '2026-12-23']])
  await assert.rejects(reissue({ id: 'd-old' }, { ngay: '2026-02-30' }, { actor: 'a', note: 'n', reader: seeAll }, { render }), /ngày có thật/)
  await reissue({ id: 'd-old' }, { ngay: '2026-12-24' }, { actor: 'a', note: 'n', reader: seeAll }, { render })
  assert.equal(rendered.fields.find((f) => f.id === 'ngay')?.value, '24/12/2026')
  assert.match(String((seen.reissued as { note?: string }).note), /Sửa: Ngày hẹn/)
})

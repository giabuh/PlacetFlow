// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { ruleBlock, errorMessage, formatChannelSource, issueHandler, issue, reissue, reissueFields } from '../issuing.ts'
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

const BPMN = (fields?: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">${fields ? `<dataObject id="deviceFields" name="d" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${fields}</flowable:value></extensionElements></dataObject>` : ''}</process></definitions>`
const HEAD = [{ seq: 41, hash: 'ab'.repeat(32) }]
const HEAD_QUERY = 'select=seq,hash&order=seq.desc&limit=1'

type MockIssuingSeen = {
  deviceFields?: string
  head?: { search: string; method: string; authorization: string }
  docsById?: Record<string, { process_instance_id: string; metadata?: Record<string, unknown>; replaces?: string }>
  docRows?: Array<{ process_instance_id: string; metadata?: Record<string, unknown> }>
  vars?: Record<string, unknown>
  reissued?: Record<string, unknown>
  refuse?: string
  nextReissueId?: string
  filePut?: boolean
  ledger?: Record<string, unknown>
  staffQuery?: string
  staff?: Array<{ ma_cb: string; ho_ten: string; don_vi: string }>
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
    if (u.pathname.endsWith('/resourcedata')) return new Response(BPMN(seen.deviceFields))
    if (u.pathname === '/workflow/form/form-data') {
      return Response.json({ formProperties: [...(seen.deviceFields ? [{ id: 'anh', name: 'Ảnh hiện trường', type: 'string', writable: true }] : []), { id: 'title', name: 'Nội dung', type: 'string', writable: true },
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
    if (u.pathname === '/data/can_bo') { seen.staffQuery = decodeURIComponent(parsed.search); return Response.json(seen.staff ?? []) }
    if (u.pathname === '/data/ns_don_vi') return Response.json([{ ma_dv: 'hcth', ten: 'Hành chính' }])
    if (u.pathname === '/data/cau_hinh') return seen.configDown ? new Response('down', { status: 500 }) : Response.json(seen.configRow ?? [])
    assert.fail(`unexpected ${u.pathname}`)
  })
  return seen
}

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
  const seen = mockIssuing(t, HEAD, { staff: [{ ma_cb: 'nv.hcth', ho_ten: 'Lê Văn Bình', don_vi: 'hcth' }, { ma_cb: 'tp.hcth', ho_ten: 'Trần Thu Hà', don_vi: 'hcth' }] })
  let rendered!: RenderDocumentCtx
  await issue(ISSUE_JOB, ISSUE_VARS, { render: async (template, ctx) => { rendered = ctx; return new Uint8Array([1]) } })
  assert.equal(seen.staffQuery, '?select=ma_cb,ho_ten,don_vi&ma_cb=in.("nv.hcth","tp.hcth")')
  assert.deepEqual(rendered.requester, { id: 'nv.hcth', name: 'Lê Văn Bình', unit: 'Hành chính' })
  assert.equal(rendered.trail[0].byName, 'Trần Thu Hà')
})

test('re-issue: the request data with the corrections, the changed fields in the note; the amount only goes down', async (t) => {
  const seen = mockIssuing(t, HEAD, { docRows: [{ process_instance_id: 'pi-1' }], vars: ISSUE_VARS })
  const fields = await reissueFields('d-old')
  assert.deepEqual(fields.map((f) => [f.id, f.value]), [['title', 'Mua máy chiếu'], ['hangMuc', 'thiet-bi'], ['soTien', 9000000]],
    'the attachment and the budget unit are not corrected here')
  let rendered!: RenderDocumentCtx
  const render = async (_template: string, ctx: RenderDocumentCtx) => { rendered = ctx; return new Uint8Array([1]) }
  const id = await reissue({ id: 'd-old' }, { title: 'Mua máy chiếu Epson', soTien: '8500000', cb_don_vi: 'khac' }, { actor: 'tp.hcth', note: 'Ghi sai tên máy' }, { render })
  assert.equal(id, 'new-doc')
  assert.equal(rendered.purpose, 'Mua máy chiếu Epson')
  assert.deepEqual([seen.reissued!.replaces, seen.reissued!.actor, seen.reissued!.note], ['d-old', 'tp.hcth', 'Ghi sai tên máy · Sửa: Nội dung, Số tiền'])
  assert.deepEqual(seen.reissued!.metadata, {
    don_vi: 'hcth',
    so_tien: 8500000,
    org_name: ORG_NAME,
    values: { title: 'Mua máy chiếu Epson', hangMuc: 'thiet-bi', soTien: 8500000 },
  })

  await assert.rejects(reissue({ id: 'd-old' }, { soTien: 9000001 }, { actor: 'a', note: 'n' }, { render }), (e: unknown) => (e as { status?: number }).status === 400)
  seen.refuse = 'dinh-muc: đơn vị hcth còn 0 đ, tờ trình 9000000 đ'
  await assert.rejects(reissue({ id: 'd-old' }, {}, { actor: 'a', note: 'n' }, { render }), (e: unknown) => (e as { status?: number; message?: string }).status === 409 && /Định mức/.test((e as { message: string }).message))
  seen.refuse = 'cap-lai: giấy x đã được cấp lại'
  await assert.rejects(reissue({ id: 'd-old' }, {}, { actor: 'a', note: 'n' }, { render }), (e: unknown) => (e as { status?: number; message?: string }).status === 409 && /đã được cấp lại/.test((e as { message: string }).message))
})

test('re-issuing twice pre-fills the values printed on the first re-issue and keeps the original approved ceiling', async (t) => {
  const seen = mockIssuing(t, HEAD, {
    docsById: { 'd-0': { process_instance_id: 'pi-1', metadata: { don_vi: 'hcth', so_tien: 9000000, org_name: ORG_NAME } } },
    vars: ISSUE_VARS,
  })
  let rendered!: RenderDocumentCtx
  const render = async (_template: string, ctx: RenderDocumentCtx) => { rendered = ctx; return new Uint8Array([1]) }

  seen.nextReissueId = 'd-1'
  await reissue({ id: 'd-0' }, { title: 'Mua máy chiếu Epson EB-E01', soTien: '8000000' }, { actor: 'tp.hcth', note: 'Sửa tên máy' }, { render })

  const secondFields = await reissueFields('d-1')
  assert.deepEqual(secondFields.map((f) => [f.id, f.value]), [
    ['title', 'Mua máy chiếu Epson EB-E01'],
    ['hangMuc', 'thiet-bi'],
    ['soTien', 8000000],
  ])

  seen.nextReissueId = 'd-2'
  const secondId = await reissue({ id: 'd-1' }, { soTien: '8500000' }, { actor: 'tp.hcth', note: 'Gõ nhầm số tiền lần trước' }, { render })
  assert.equal(secondId, 'd-2')
  assert.equal(rendered.purpose, 'Mua máy chiếu Epson EB-E01')
  assert.equal(rendered.vars!.soTien, 8500000)
  assert.equal(seen.reissued!.note, 'Gõ nhầm số tiền lần trước · Sửa: Số tiền')
  await assert.rejects(reissue({ id: 'd-2' }, { soTien: 9000001 }, { actor: 'tp.hcth', note: 'Vượt gốc' }, { render }), (e: unknown) => (e as { status?: number }).status === 400)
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
  assert.ok(!(await reissueFields('d-old')).some((f) => f.id === 'anh'))
  await assert.rejects(reissue({ id: 'd-old' }, { anh: '["x/y.jpg"]' }, { actor: 'a', note: 'n' }, { render: async () => new Uint8Array([1]) }),
    (e: unknown) => (e as { status?: number; message?: string }).status === 400 && /thiết bị/.test((e as { message: string }).message))
  assert.equal(seen.reissued, undefined)
})

test('customer-intake PDF omits internal channel routing fields and formats nguonKenh while keeping baiId on non-intake processes', async (t) => {
  assert.equal(formatChannelSource('messenger'), 'Facebook Messenger')
  assert.equal(formatChannelSource('facebook-messenger'), 'Facebook Messenger')
  assert.equal(formatChannelSource('binh-luan'), 'Bình luận Facebook')
  assert.equal(formatChannelSource('facebook-comment'), 'Bình luận Facebook')
  assert.equal(formatChannelSource('sandbox-chat'), 'Hội thoại trực tuyến')
  assert.equal(formatChannelSource('sandbox'), 'Hội thoại trực tuyến')
  assert.equal(formatChannelSource('cham-soc'), 'Chăm sóc khách hàng')
  assert.equal(formatChannelSource('Tư vấn trực tiếp tại quầy'), 'Tư vấn trực tiếp tại quầy')

  let mode: 'intake' | 'post' = 'intake'
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, opts?: RequestInit) => {
    const path = decodeURIComponent(new URL(url as string | URL).pathname)
    if (path.endsWith('/token')) return Response.json({ access_token: 'w', expires_in: 0 })
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien:1:x') {
      return Response.json({ key: 'ghi-danh-hoc-vien', name: 'Tiếp nhận ghi danh học viên' })
    }
    if (path === '/workflow/repository/process-definitions/duyet-truyen-thong:1:x') {
      return Response.json({ key: 'duyet-truyen-thong', name: 'Duyệt bài truyền thông' })
    }
    if (path.endsWith('/resourcedata')) return new Response(BPMN())
    if (path === '/workflow/form/form-data') {
      if (mode === 'intake') {
        return Response.json({
          formProperties: [
            { id: 'title', name: 'Tiêu đề ghi danh', type: 'string', writable: true },
            { id: 'hoTenKhach', name: 'Họ tên học viên', type: 'string', writable: true },
            { id: 'sanPham', name: 'Chương trình quan tâm', type: 'string', writable: true },
            { id: 'nhuCau', name: 'Nhu cầu học tập', type: 'string', writable: true },
            { id: 'nguonKenh', name: 'Nguồn kênh', type: 'string', writable: true },
            { id: 'senderId', name: 'Mã khách trên kênh', type: 'string', writable: true },
            { id: 'lyDoCanNguoi', name: 'Lý do cần tư vấn viên', type: 'string', writable: true },
            { id: 'baiId', name: 'Mã bài truyền thông', type: 'string', writable: true },
          ],
        })
      }
      return Response.json({
        formProperties: [
          { id: 'title', name: 'Tiêu đề bài đăng', type: 'string', writable: true },
          { id: 'baiId', name: 'Mã bài truyền thông', type: 'string', writable: true },
        ],
      })
    }
    if (path === '/data/rpc/document_expiry') return Response.json('2026-12-31T16:59:59Z')
    if (path === '/data/document_events') return Response.json(HEAD)
    if (path === '/data/cau_hinh') return Response.json([])
    if (path === '/data/can_bo') return Response.json([])
    if (path === '/data/ns_don_vi') return Response.json([])
    if (path.startsWith('/storage/attachments/documents/')) return new Response(null, { status: 200 })
    if (path === '/data/rpc/issue_document') return Response.json(JSON.parse(opts!.body as string).p.id)
    assert.fail(`unexpected ${path}`)
  })

  // 1) Customer-intake process: hides senderId, lyDoCanNguoi, baiId; formats nguonKenh
  let intakeRendered!: RenderDocumentCtx
  await issue(
    { id: 'j-intake', processInstanceId: 'pi-intake', processDefinitionId: 'ghi-danh-hoc-vien:1:x' },
    {
      initiator: 'tro-ly-tiep-nhan',
      documentTemplate: 'phieu-xac-nhan-chung',
      lastApprover: 'nv.linh',
      title: 'Khách Nguyễn Minh (0901234567) - Lập Trình Web Fullstack AI',
      hoTenKhach: 'Nguyễn Minh',
      sanPham: 'Lập Trình Web Fullstack AI',
      nhuCau: 'Tư vấn đăng ký Lập Trình Web Fullstack AI (Bình Thạnh TP.HCM)',
      nguonKenh: 'sandbox-chat',
      senderId: 'sandbox_101',
      lyDoCanNguoi: 'Khách đề nghị giảm giá ngoài bảng giá chuẩn',
      baiId: '11111111-1111-1111-1111-111111111111',
    },
    { render: async (_t, ctx) => { intakeRendered = ctx; return new Uint8Array([1]) } },
  )

  const intakeIds = intakeRendered.fields.map((f) => f.id)
  assert.deepEqual(intakeIds, ['title', 'hoTenKhach', 'sanPham', 'nhuCau', 'nguonKenh'])
  assert.equal(intakeRendered.fields.find((f) => f.id === 'nguonKenh')?.value, 'Hội thoại trực tuyến')
  // Flowable vars still keep internal metadata untouched
  assert.equal(intakeRendered.vars?.senderId, 'sandbox_101')
  assert.equal(intakeRendered.vars?.lyDoCanNguoi, 'Khách đề nghị giảm giá ngoài bảng giá chuẩn')
  assert.equal(intakeRendered.vars?.baiId, '11111111-1111-1111-1111-111111111111')

  // 2) Non-intake process (duyet-truyen-thong, no senderId): keeps baiId on the approval certificate
  mode = 'post'
  let postRendered!: RenderDocumentCtx
  await issue(
    { id: 'j-post', processInstanceId: 'pi-post', processDefinitionId: 'duyet-truyen-thong:1:x' },
    {
      initiator: 'nv.mkt',
      documentTemplate: 'phieu-phe-duyet',
      lastApprover: 'tp.mkt',
      title: 'Bài khai giảng khóa mới',
      baiId: '22222222-2222-2222-2222-222222222222',
    },
    { render: async (_t, ctx) => { postRendered = ctx; return new Uint8Array([1]) } },
  )
  assert.deepEqual(postRendered.fields.map((f) => f.id), ['title', 'baiId'])
})

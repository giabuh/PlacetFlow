// SPDX-License-Identifier: Apache-2.0
// Mock-model acceptance tests for dedicated Web Assistant provider/model routing:
// proves web assistant can run on Claude Haiku while Mattermost, screening, builder and page narrators stay on Ollama,
// verifies rule paths (0 LLM calls), auxiliary page-context calls (?gon=1) & narrator in-memory cache hits,
// and verifies missing key, network failure, and reverting to system default when web override is unset.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { createTroLyChat } from '../chat.ts'
import { claudeChat, webConfigOf } from '../../ai/llm.ts'
import { BUNDLED_BPMN } from './fixtures-provider.ts'
import type { LlmChatOptions, LlmMessage, LlmTool } from '../types.ts'

const TASK_ID = '07a34093-dcfa-11f1-9bfd-4276d83d2a5f'
const PI_ID = 'pi-hybrid-1'

type SseOut = {
  cach?: string
  answer?: { text: string; by?: string }
  khaNang?: { loai: string; muc?: Array<{ id: string }> }
  deNghi?: { key: string; boi?: string; loiModel?: boolean; values: Record<string, unknown> }
  hanhDong?: { viec: string; mau?: boolean; xacNhan: { dien?: { comment: string } } }
}

const sseEvents = (body: string): Array<[string, SseOut]> => body.trim().split('\n\n').filter((b) => b && !b.startsWith(':')).map((b) => {
  const [e, d] = b.split('\n')
  return [e.slice('event: '.length), JSON.parse(d.slice('data: '.length))]
})

const CATALOG_RPC = {
  units: [
    { code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt', member: false },
    { code: 'kho', name: 'Phòng Kho vận', head: 'tp-kho', member: false },
  ],
  processes: [{ key: 'mua-sam', name: 'Đề nghị mua sắm' }],
  categories: [{ code: 'thiet-bi', name: 'Thiết bị' }],
  vendors: [],
  years: [2026],
  expense: true,
}

const MUA_SAM_FIELDS = [
  { id: 'title', name: 'Nội dung đề nghị', type: 'string', writable: true, required: true },
  { id: 'loaiChi', name: 'Loại chi', type: 'enum', writable: true, required: true, enumValues: [{ id: 'thiet-bi', name: 'Thiết bị' }, { id: 'van-phong-pham', name: 'Văn phòng phẩm' }] },
  { id: 'soTien', name: 'Số tiền (đồng)', type: 'long', writable: true, required: true },
  { id: 'mstNcc', name: 'Mã số thuế nhà cung cấp', type: 'string', writable: true, required: true },
  { id: 'note', name: 'Thuyết minh', type: 'string', writable: true, required: false },
]

type RecordedCall = {
  provider: string
  model: string | null
  effort: string | null
  feature: string
  tool: string | null
  error?: string
}

function makeRecordingLlm({ claudeError = null, useRealMissingKey = false }: { claudeError?: Error | null; useRealMissingKey?: boolean } = {}) {
  const calls: RecordedCall[] = []

  const respond = (provider: string, messages: LlmMessage[], tools?: LlmTool[], opts?: LlmChatOptions) => {
    const toolName = tools?.[0]?.function?.name ?? null
    calls.push({
      provider,
      model: opts?.model ?? null,
      effort: opts?.effort ?? null,
      feature: opts?.feature ?? (toolName ? `tool:${toolName}` : 'text'),
      tool: toolName,
    })

    if (toolName === 'lap_ke_hoach') {
      const payload = JSON.parse(messages[1].content)
      if (/màn hình|mua/i.test(payload.cauHoi)) {
        return {
          role: 'assistant',
          content: '',
          tool_calls: [{ function: { name: 'lap_ke_hoach', arguments: JSON.stringify({
            buoc: [],
            chi: { mo_ta: '3 màn hình thiết kế', so_tien: 36_000_000, don_vi: 'mkt', loai_chi: 'thiet-bi' },
          }) } }],
        }
      }
      if (payload.dangXem) {
        return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'lap_ke_hoach', arguments: JSON.stringify({ buoc: [] }) } }] }
      }
      return {
        role: 'assistant',
        content: '',
        tool_calls: [{ function: { name: 'lap_ke_hoach', arguments: JSON.stringify({ buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'quảng cáo' }] }) } }],
      }
    }
    if (toolName === 'tra_loi') {
      const payload = JSON.parse(messages[1].content)
      const firstId = payload.facts?.[0]?.id
      return {
        role: 'assistant',
        content: '',
        tool_calls: [{ function: { name: 'tra_loi', arguments: JSON.stringify({
          cau_tra_loi: `Trả lời từ ${provider} dựa trên dữ kiện sẵn có.`,
          trich_dan: firstId ? [firstId] : [],
          du_du_lieu: Boolean(firstId),
        }) } }],
      }
    }
    if (toolName === 'chon_quy_trinh') {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'chon_quy_trinh', arguments: JSON.stringify({ ma: 'mua-sam', chac_chan: true }) } }] }
    }
    if (toolName === 'fill_form') {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'fill_form', arguments: JSON.stringify({
        title: `Mua 3 màn hình (${provider})`,
        loaiChi: 'thiet-bi',
        soTien: 36_000_000,
      }) } }] }
    }
    if (toolName === 'cap_nhat_nhap') {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'cap_nhat_nhap', arguments: JSON.stringify({
        thay_doi: { note: `Cập nhật bởi ${provider}` },
      }) } }] }
    }
    if (toolName === 'chon_viec') {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'chon_viec', arguments: JSON.stringify({ viec: 'xep-viec' }) } }] }
    }
    if (toolName === 'suggest_clarification') {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'suggest_clarification', arguments: JSON.stringify({
        comment: `Đề nghị bổ sung báo giá (${provider}).`,
      }) } }] }
    }
    if (toolName === 'submit_review') {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'submit_review', arguments: JSON.stringify({
        flag: false,
        reason: `Bình thường (${provider}).`,
      }) } }] }
    }
    if (toolName === 'propose_process') {
      return { role: 'assistant', content: '', tool_calls: [{ function: { name: 'propose_process', arguments: JSON.stringify({
        name: 'Đề nghị mượn phòng họp',
        description: 'Mượn phòng họp nội bộ cho cuộc họp tuần',
        fields: [{ name: 'Nội dung cuộc họp', type: 'string', required: true }],
      }) } }] }
    }
    // Narrator (no tools): keep only numbers present in the input prompt so narrate.ts number guard accepts it.
    const promptText = messages[1]?.content ?? ''
    const pct = promptText.match(/\d+%/)?.[0]
    if (pct) {
      return { role: 'assistant', content: `Tác động Cao vì ngân sách đã dùng ${pct} (${provider}).` }
    }
    return { role: 'assistant', content: `Bản tin có mục cần chú ý (${provider}).` }
  }

  const ollama = async (messages: LlmMessage[], tools?: LlmTool[], opts?: LlmChatOptions) => respond('ollama', messages, tools, opts)
  const claude = async (messages: LlmMessage[], tools?: LlmTool[], opts?: LlmChatOptions) => {
    if (useRealMissingKey) {
      return claudeChat(messages, tools, opts)
    }
    if (claudeError) {
      calls.push({
        provider: 'anthropic',
        model: opts?.model ?? null,
        effort: opts?.effort ?? null,
        feature: opts?.feature ?? 'error',
        tool: tools?.[0]?.function?.name ?? null,
        error: claudeError.message,
      })
      throw claudeError
    }
    return respond('anthropic', messages, tools, opts)
  }

  return { calls, llm: { ollama, claude } }
}

async function createHybridHarness(t: TestContext, { env, claudeError = null, useRealMissingKey = false }: {
  env?: Record<string, string>
  claudeError?: Error | null
  useRealMissingKey?: boolean
} = {}) {
  const { calls, llm } = makeRecordingLlm({ claudeError, useRealMissingKey })
  const warnings: string[] = []
  const gwPaths: Array<[string, string]> = []

  const users: Record<string, { username: string; name: string; roles: string[]; token: string }> = {
    'tp-mkt': { username: 'tp.mkt', name: 'Trưởng phòng Marketing', roles: ['nhan-vien', 'tp-mkt', 'quan-tri-quy-trinh', 'ban-giam-doc'], token: 'tok-tp-mkt' },
    'nv-mkt': { username: 'nv.mkt', name: 'Nhân viên Marketing', roles: ['nhan-vien'], token: 'tok-nv-mkt' },
  }

  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    gwPaths.push([opts.method ?? 'GET', path])
    if (path === '/data/rpc/tro_ly_ghi') return null
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/vai_tro')) {
      return [
        { ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: '' },
        { ma: 'tp-mkt', ten: 'Trưởng phòng Marketing', phong_ban: 'Phòng Marketing' },
        { ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: 'Ban Giám đốc' },
      ]
    }
    if (path.startsWith('/data/ns_don_vi')) {
      return [{ ma_dv: 'mkt', ten: 'Phòng Marketing', nhom_truong: 'tp-mkt' }]
    }
    if (path.startsWith('/data/nguon_du_lieu')) return []
    if (path.startsWith('/data/ekg_nguon')) return []
    if (path.startsWith('/data/ekg_ngan_sach')) return []
    if (path.startsWith('/data/nguon_ngoai')) return []
    if (path.startsWith('/data/ban_tin_da_xem')) return []
    if (path.startsWith('/data/phieu_du_lieu')) return []
    if (path.startsWith('/data/quy_che_lien_ket')) return []
    if (path.startsWith('/data/quy_che_dieu')) return []
    if (path.startsWith('/data/ho_so_tai_lieu')) return []
    if (path === '/data/rpc/ekg_hoi_danh_muc') return CATALOG_RPC
    if (path === '/data/rpc/ekg_hoi_ho_so') {
      return {
        total: 1,
        rows: [{
          key: 'Request:pi:r1',
          label: 'Quảng cáo quý 4',
          score: 0.9,
          props: { amount: 12_000_000, unit: 'mkt', category: 'thiet-bi', status: 'approved', submittedAt: '2026-10-01', decidedAt: '2026-10-03', title: 'Quảng cáo quý 4' },
        }],
      }
    }
    if (path === '/data/rpc/ekg_hoi_ngan_sach') {
      return [{ key: 'Budget:mkt:2026', label: 'Ngân sách Phòng Marketing 2026', unit: 'mkt', year: 2026, limit: 600_000_000, headThreshold: 50_000_000, approved: 510_000_000, pending: 0 }]
    }
    if (path === '/data/rpc/ekg_hoi_ly_do') return { count: 0, groups: [] }
    if (path === '/data/rpc/ekg_hoi_tong_hop') {
      return { count: 5, amount: 510_000_000, groups: [{ group: 'mkt', label: 'Phòng Marketing', count: 5, amount: 510_000_000 }] }
    }
    if (path === '/data/rpc/ekg_state') return { version: 1, syncedAt: '2026-11-23T00:00:00Z', error: null }
    if (path === '/data/rpc/ekg_ban_tin') {
      return {
        state: { syncedAt: '2026-11-23T00:00:00Z', error: null },
        budgets: [],
        shared: [{ vendorKey: 'Vendor:1', vendor: 'Garage An Phát', via: 'phone', tail: '103' }],
        assets: [],
        conflicts: [],
      }
    }
    if (path.startsWith('/workflow/repository/process-definitions?')) {
      return { data: [{ id: 'mua-sam:1:def', key: 'mua-sam', name: 'Đề nghị mua sắm', description: 'Mua thiết bị', version: 1 }] }
    }
    if (path === '/workflow/repository/process-definitions/mua-sam%3A1%3Adef') {
      return { id: 'mua-sam:1:def', key: 'mua-sam', name: 'Đề nghị mua sắm', version: 1, suspended: false }
    }
    if (path === '/workflow/repository/process-definitions/mua-sam%3A1%3Adef/identitylinks') {
      return [{ type: 'candidate', group: 'nhan-vien' }]
    }
    if (path === '/workflow/repository/process-definitions/mua-sam%3A1%3Adef/resourcedata') {
      return BUNDLED_BPMN
    }
    if (path === '/workflow/form/form-data?processDefinitionId=mua-sam%3A1%3Adef') {
      return { formProperties: MUA_SAM_FIELDS }
    }
    if (path === `/workflow/runtime/tasks/${TASK_ID}`) {
      return { id: TASK_ID, name: 'Trưởng phòng duyệt', processInstanceId: PI_ID, processDefinitionId: 'mua-sam:1:def', assignee: null, createTime: '2026-11-20T00:00:00Z' }
    }
    if (path === `/workflow/runtime/tasks/${TASK_ID}/identitylinks`) {
      return [{ type: 'candidate', group: 'tp-mkt' }]
    }
    if (path === `/workflow/form/form-data?taskId=${TASK_ID}`) {
      return {
        formProperties: [
          { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, enumValues: [{ id: 'duyet', name: 'Duyệt' }, { id: 'bo-sung', name: 'Yêu cầu bổ sung' }, { id: 'tu-choi', name: 'Từ chối' }] },
          { id: 'comment', name: 'Ý kiến', type: 'string', writable: true },
        ],
      }
    }
    if (path === `/workflow/runtime/process-instances/${PI_ID}`) {
      return { id: PI_ID, processDefinitionId: 'mua-sam:1:def', processDefinitionName: 'Đề nghị mua sắm' }
    }
    if (path === `/workflow/runtime/process-instances/${PI_ID}/variables`) {
      return [
        { name: 'title', value: 'Mua 4 màn hình thiết kế' },
        { name: 'soTien', value: 45_000_000 },
        { name: 'donVi', value: 'mkt' },
        { name: 'loaiChi', value: 'thiet-bi' },
        { name: 'initiator', value: 'nv.mkt' },
        { name: 'aiVerdict', value: 'hop-le' },
        { name: 'aiReview', value: 'Đủ điều kiện theo luật.' },
        { name: 'ledgerAmount', value: 'soTien' },
        { name: 'ledgerUnit', value: 'donVi' },
      ]
    }
    if (path === `/workflow/history/historic-process-instances/${PI_ID}`) {
      return { id: PI_ID, startTime: '2026-11-20T00:00:00Z' }
    }
    if (path === '/workflow/query/tasks') {
      return { data: [{ id: TASK_ID, name: 'Trưởng phòng duyệt', processInstanceId: PI_ID, processDefinitionId: 'mua-sam:1:def', assignee: null, createTime: '2026-11-20T00:00:00Z', variables: [
        { name: 'title', value: 'Mua 4 màn hình thiết kế' },
        { name: 'initiator', value: 'nv.mkt' },
        { name: 'aiVerdict', value: 'hop-le' },
      ] }] }
    }
    if (path === '/data/rpc/ekg_slice') {
      return {
        state: { version: 1, syncedAt: '2026-11-23T00:00:00Z' },
        budget: { key: 'Budget:mkt:2026', label: 'Ngân sách Phòng Marketing 2026', props: { unit: 'mkt', year: 2026, limit: 600_000_000, headThreshold: 50_000_000 } },
        nextBudget: null,
        unit: null,
        submitter: null,
        vendor: null,
        category: null,
        peers: [{ key: 'Request:pi:old1', label: 'Chi cũ', props: { unit: 'mkt', year: 2026, status: 'approved', amount: 510_000_000, submittedAt: '2026-09-01', decidedAt: '2026-09-02' } }],
        vendorRecords: [],
        contacts: [],
      }
    }
    if (path === '/data/requests?order=created_at.desc&limit=50') return []
    if (path.startsWith('/data/')) return []
    throw new Error(`Unexpected gateway request: ${opts.method ?? 'GET'} ${path}`)
  }

  const app = await buildApp({
    logger: false,
    env,
    llm: { ...llm, warn: (msg: string) => warnings.push(msg) },
    gw,
    bffToken: async () => 'svc-token',
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => {
      const k = String(header ?? '').replace(/^Bearer\s+/i, '')
      if (!users[k]) throw new HttpError(401, 'Chưa đăng nhập')
      return users[k]
    },
  } as unknown as AppDeps)
  app.processCatalog = async () => [{
    id: 'mua-sam:1:def',
    key: 'mua-sam',
    name: 'Đề nghị mua sắm',
    description: 'Mua thiết bị, màn hình',
    fields: MUA_SAM_FIELDS,
    steps: [{ name: 'Trưởng phòng duyệt' }],
  }]
  t.after(() => app.close())

  // Real Mattermost bot instance wired to app.troLy (the system provider) on the exact same running app!
  const mmReplies: Array<{ message: string }> = []
  const mm = async (method: string, path: string, body?: unknown) => {
    if (method === 'GET' && path === '/users/me') return { id: 'bot-id' }
    if (method === 'POST' && path === '/channels/direct') return { id: 'dm-ch-1' }
    if (method === 'POST' && path === '/posts') { mmReplies.push(body as { message: string }); return { id: `p-${mmReplies.length}` } }
    if (method === 'POST' && path === '/reactions') return {}
    if (method === 'DELETE') return {}
    return {}
  }
  const mmBot = createTroLyChat({
    mm,
    troLy: app.troLy,
    danhTinh: { nguoi: async () => users['tp-mkt'] as unknown as AuthUser, ten: () => 'tp.mkt' },
    nhatKy: { ghi() {} },
    log: { warn() {} },
  })

  return { app, calls, warnings, gwPaths, mmBot, mmReplies, users }
}

test('hybrid mode: Web Assistant uses Haiku across Q&A, draft/edit, action classify & clarification while Mattermost, screening, builder & page narrators simultaneously stay on Ollama (plus cache hit verification)', async (t) => {
  const env = {
    LLM_PROVIDER: 'ollama',
    LLM_MODEL: 'qwen3:4b-instruct',
    WEB_ASSISTANT_LLM_PROVIDER: 'anthropic',
    WEB_ASSISTANT_LLM_MODEL: 'claude-haiku-5-5',
    WEB_ASSISTANT_ANTHROPIC_EFFORT: 'low',
    ANTHROPIC_API_KEY: 'sk-ant-mock-key',
  }
  assert.deepEqual(webConfigOf(env), {
    provider: 'anthropic',
    model: 'claude-haiku-5-5',
    effort: 'low',
    fallback: null,
    inherited: false,
  })
  const { app, calls, gwPaths, mmBot, mmReplies } = await createHybridHarness(t, { env })
  const since = () => calls.length
  const delta = (start: number) => calls.slice(start)
  const auth = { authorization: 'Bearer tp-mkt' }

  // 1) Rule paths (kha-nang): 0 LLM calls on both reviewer & sender-only accounts
  let s = since()
  const knRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Hiện tại bạn có thể giúp tôi duyệt đề nghị và tạo đề nghị được không?')}&trang=hop-viec`, headers: auth })
  const knOut = sseEvents(knRes.body).at(-1)![1]
  assert.equal(knOut.cach, 'kha-nang')
  assert.deepEqual(knOut.khaNang!.muc!.map((m) => m.id), ['duyet-nhanh', 'soan-de-nghi'])
  const condRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Khi nào hồ sơ được duyệt nhanh?')}&trang=hop-viec`, headers: auth })
  assert.equal(sseEvents(condRes.body).at(-1)![1].khaNang!.loai, 'dieu-kien-duyet-nhanh')
  assert.deepEqual(delta(s), [], 'capability & quick-approval condition queries stay on deterministic rule path with 0 LLM calls')

  // 2) Web Assistant Q&A on ho-so page: docTrang uses ?gon=1 (0 auxiliary narrate calls) + Q&A runs on Haiku
  s = since()
  const qaRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Hồ sơ này có điểm gì cần lưu ý?')}&trang=ho-so&id=${TASK_ID}`, headers: auth })
  const qaOut = sseEvents(qaRes.body).at(-1)![1]
  assert.equal(qaOut.answer!.by, 'ai')
  assert.match(qaOut.answer!.text, /anthropic/)
  const qaCalls = delta(s)
  assert.deepEqual(qaCalls.map((c) => [c.provider, c.model, c.effort, c.feature]), [
    ['anthropic', 'claude-haiku-5-5', 'low', 'hoi-dap-plan'],
    ['anthropic', 'claude-haiku-5-5', 'low', 'hoi-dap-answer'],
  ])
  assert.equal(qaCalls.some((c) => c.feature === 'narrate'), false, 'docTrang on ho-so passes ?gon=1 and triggers 0 auxiliary narrate calls')

  // 3) Web Assistant Q&A on tong-quan page: also passes ?gon=1 (0 auxiliary narrate calls) + runs on Haiku
  s = since()
  const tqRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Tình hình ngân sách trang này thế nào?')}&trang=tong-quan&ky=30`, headers: auth })
  assert.equal(sseEvents(tqRes.body).at(-1)![1].answer!.by, 'ai')
  const tqCalls = delta(s)
  assert.deepEqual(tqCalls.map((c) => [c.provider, c.feature]), [
    ['anthropic', 'hoi-dap-plan'],
    ['anthropic', 'hoi-dap-answer'],
  ])
  assert.equal(tqCalls.some((c) => c.feature === 'narrate'), false, 'docTrang on tong-quan passes ?gon=1 and triggers 0 auxiliary narrate calls')

  // 4) Web Assistant spending check + draft create (de-nghi.soan) -> Haiku (never submits)
  s = since()
  const draftRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Tôi định mua 3 màn hình thiết kế cho Phòng Marketing tầm 36 triệu có ổn không?')}`, headers: auth })
  const draftOut = sseEvents(draftRes.body).at(-1)![1]
  assert.equal(draftOut.deNghi!.key, 'mua-sam')
  assert.equal(draftOut.deNghi!.values.soTien, 36_000_000)
  assert.match(draftOut.deNghi!.values.title as string, /anthropic/)
  assert.deepEqual(delta(s).map((c) => [c.provider, c.feature]), [
    ['anthropic', 'hoi-dap-plan'],
    ['anthropic', 'de-nghi'],
    ['anthropic', 'draft'],
  ])
  assert.equal(gwPaths.some(([m, p]) => m === 'POST' && p === '/workflow/runtime/process-instances'), false, 'drafting never submits a workflow instance')

  // 5a) Web Assistant deterministic single-field draft edit -> 0 LLM calls
  s = since()
  const activeDraft = encodeURIComponent(JSON.stringify({ key: 'mua-sam', values: { title: 'Mua 3 màn hình', soTien: 36_000_000 } }))
  const detEditRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Bổ sung lý do là cho đội thiết kế dùng chung')}&nhap=${activeDraft}`, headers: auth })
  const detEditOut = sseEvents(detEditRes.body).at(-1)![1]
  assert.equal(detEditOut.cach, 'sua-nhap')
  assert.equal(detEditOut.deNghi!.values.note, 'Cho đội thiết kế dùng chung')
  assert.deepEqual(delta(s), [], 'unambiguous single-field draft edit uses deterministic rule with 0 LLM calls')

  // 5b) Web Assistant AI freeform draft edit (de-nghi.sua -> cap_nhat_nhap) -> Haiku
  s = since()
  const editRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Chỉnh phương án dùng chung cho nhóm thiết kế mới')}&nhap=${activeDraft}`, headers: auth })
  const editOut = sseEvents(editRes.body).at(-1)![1]
  assert.equal(editOut.cach, 'sua-nhap')
  assert.equal(editOut.deNghi!.values.note, 'Cập nhật bởi anthropic')
  assert.deepEqual(delta(s).map((c) => [c.provider, c.feature]), [['anthropic', 'de-nghi-sua']])

  // 6) Web Assistant action classifier (phan-loai) -> Haiku
  s = since()
  const clsRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('duyệt')}&trang=hop-viec`, headers: auth })
  const clsOut = sseEvents(clsRes.body).at(-1)![1]
  assert.equal(clsOut.hanhDong!.viec, 'xep-viec')
  assert.deepEqual(delta(s).map((c) => [c.provider, c.feature]), [['anthropic', 'tro-ly-viec']])

  // 7) Web Assistant clarification drafting (soan-y-kien -> internal /api/tasks/:id/clarification) -> Haiku;
  //    Direct standalone review page button POST /api/tasks/:id/clarification (even with forged header!) -> Ollama!
  s = since()
  const webClarRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('trả lại, thiếu báo giá')}&trang=ho-so&id=${TASK_ID}`, headers: auth })
  const webClarOut = sseEvents(webClarRes.body).at(-1)![1]
  assert.equal(webClarOut.hanhDong!.viec, 'soan-y-kien')
  assert.match(webClarOut.hanhDong!.xacNhan.dien!.comment, /anthropic/)
  assert.deepEqual(delta(s).map((c) => [c.provider, c.feature]), [['anthropic', 'clarification']])

  s = since()
  const directClarRes = await app.inject({
    method: 'POST',
    url: `/api/tasks/${TASK_ID}/clarification`,
    headers: { ...auth, 'x-placetflow-internal-surface': 'forged-token-attempt' },
    payload: { huong: 'thiếu báo giá' },
  })
  assert.equal(directClarRes.statusCode, 200)
  assert.match(directClarRes.json().comment, /ollama/)
  assert.deepEqual(delta(s).map((c) => [c.provider, c.feature]), [['ollama', 'clarification']])

  // 8) SIMULTANEOUS Mattermost bot (troLyChat -> app.troLy) -> Ollama (0 Anthropic calls!)
  s = since()
  await mmBot.onPosted({
    channel_type: 'D',
    channel_name: 'dm',
    post: JSON.stringify({ id: 'post-mm-1', user_id: 'u-mm-1', channel_id: 'dm-ch-1', message: 'Chi quảng cáo mạng xã hội có hồ sơ nào không?' }),
  })
  assert.equal(mmReplies.length, 1)
  assert.match(mmReplies[0].message, /ollama/)
  assert.deepEqual(delta(s).map((c) => [c.provider, c.model, c.feature]), [
    ['ollama', 'qwen3:4b-instruct', 'hoi-dap-plan'],
    ['ollama', 'qwen3:4b-instruct', 'hoi-dap-answer'],
  ])

  // 9) SIMULTANEOUS Screening (POST /api/agent/preflight -> reviewContent) -> Ollama (0 Anthropic calls!)
  s = since()
  const screenRes = await app.inject({
    method: 'POST',
    url: '/api/agent/preflight',
    headers: auth,
    payload: {
      processId: 'mua-sam:1:def',
      values: { title: 'Mua 4 hộp mực in', loaiChi: 'van-phong-pham', soTien: 1_500_000, mstNcc: '0310000001', note: 'Phục vụ in phiếu' },
    },
  })
  assert.equal(screenRes.statusCode, 200, screenRes.body)
  assert.equal(screenRes.json().verdict, 'hop-le')
  assert.deepEqual(delta(s).map((c) => [c.provider, c.model, c.feature]), [
    ['ollama', 'qwen3:4b-instruct', 'screening'],
  ])

  // 10) SIMULTANEOUS AI Process Builder (POST /api/admin/builder/suggest) -> Ollama (0 Anthropic calls!)
  s = since()
  const buildRes = await app.inject({
    method: 'POST',
    url: '/api/admin/builder/suggest',
    headers: auth,
    payload: { part: 1, description: 'Quy trình đề nghị mượn phòng họp nội bộ có trưởng phòng duyệt trước khi xác nhận.' },
  })
  assert.equal(buildRes.statusCode, 200, buildRes.body)
  assert.equal(buildRes.json().status, 'ok')
  assert.deepEqual(delta(s).map((c) => [c.provider, c.model, c.feature]), [
    ['ollama', 'qwen3:4b-instruct', 'proposal'],
  ])

  // 11) Auxiliary page narrators (direct UI endpoints /api/tasks/:id/impact & /api/ban-tin):
  //     1st call (cold cache) -> Ollama; 2nd identical call -> IN-MEMORY CACHE HIT (0 LLM calls)!
  s = since()
  const imp1 = await app.inject({ method: 'GET', url: `/api/tasks/${TASK_ID}/impact`, headers: auth })
  assert.equal(imp1.statusCode, 200)
  assert.equal(imp1.json().summary.by, 'ai')
  assert.match(imp1.json().summary.text, /ollama/)
  assert.deepEqual(delta(s).map((c) => [c.provider, c.feature]), [['ollama', 'narrate']])

  s = since()
  const imp2 = await app.inject({ method: 'GET', url: `/api/tasks/${TASK_ID}/impact`, headers: auth })
  assert.equal(imp2.statusCode, 200)
  assert.deepEqual(imp2.json().summary, imp1.json().summary)
  assert.deepEqual(delta(s), [], '2nd identical /api/tasks/:id/impact is served from narrate.ts in-memory cache with 0 LLM calls')

  s = since()
  const bt1 = await app.inject({ method: 'GET', url: '/api/ban-tin', headers: auth })
  assert.equal(bt1.statusCode, 200)
  assert.equal(bt1.json().summary.by, 'ai')
  assert.match(bt1.json().summary.text, /ollama/)
  assert.deepEqual(delta(s).map((c) => [c.provider, c.feature]), [['ollama', 'narrate']])

  s = since()
  const bt2 = await app.inject({ method: 'GET', url: '/api/ban-tin', headers: auth })
  assert.equal(bt2.statusCode, 200)
  assert.deepEqual(bt2.json().summary, bt1.json().summary)
  assert.deepEqual(delta(s), [], '2nd identical /api/ban-tin is served from narrate.ts in-memory cache with 0 LLM calls')
})

test('missing ANTHROPIC_API_KEY when WEB_ASSISTANT_LLM_PROVIDER=anthropic fails fast without leaking secrets while rule paths and Ollama system features continue working', async (t) => {
  const env = {
    LLM_PROVIDER: 'ollama',
    LLM_MODEL: 'qwen3:4b-instruct',
    WEB_ASSISTANT_LLM_PROVIDER: 'anthropic',
    ANTHROPIC_API_KEY: '',
  }
  const { app, calls, warnings, mmBot, mmReplies } = await createHybridHarness(t, { env, useRealMissingKey: true })
  const auth = { authorization: 'Bearer tp-mkt' }

  // 1) Web Q&A degrades cleanly to safe fallback (no 500 crash, no raw key/error leak)
  const qaRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Chi quảng cáo mạng xã hội có hồ sơ nào?')}`, headers: auth })
  assert.equal(qaRes.statusCode, 200)
  const qaOut = sseEvents(qaRes.body).at(-1)![1]
  assert.equal(qaOut.answer!.by, 'mau')
  assert.doesNotMatch(qaOut.answer!.text, /ANTHROPIC_API_KEY|MissingAnthropicKey|sk-ant/i)
  assert.ok(warnings.some((w) => /WEB_ASSISTANT_LLM_PROVIDER=anthropic.*ANTHROPIC_API_KEY/.test(w)))

  // 2) Web capability rule path still works (0 model calls)
  const knRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Khi nào hồ sơ được duyệt nhanh?')}`, headers: auth })
  assert.equal(sseEvents(knRes.body).at(-1)![1].cach, 'kha-nang')

  // 3) System features on Ollama (Mattermost + screening) remain completely unaffected!
  const before = calls.length
  await mmBot.onPosted({
    channel_type: 'D',
    channel_name: 'dm',
    post: JSON.stringify({ id: 'post-mm-2', user_id: 'u-mm-1', channel_id: 'dm-ch-1', message: 'Chi quảng cáo mạng xã hội có hồ sơ nào không?' }),
  })
  assert.equal(mmReplies.length, 1)
  assert.match(mmReplies[0].message, /ollama/)
  assert.ok(calls.slice(before).every((c) => c.provider === 'ollama'))
})

test('Anthropic network outage degrades Web Assistant gracefully across Q&A, draft and clarification while Ollama system features keep working', async (t) => {
  const env = {
    LLM_PROVIDER: 'ollama',
    LLM_MODEL: 'qwen3:4b-instruct',
    WEB_ASSISTANT_LLM_PROVIDER: 'anthropic',
    ANTHROPIC_API_KEY: 'sk-ant-mock-key',
  }
  const { app, calls, mmBot, mmReplies } = await createHybridHarness(t, { env, claudeError: new Error('ECONNRESET: network unreachable') })
  const auth = { authorization: 'Bearer tp-mkt' }

  // 1) Web Q&A degrades cleanly without leaking internal network error
  const qaRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Chi quảng cáo mạng xã hội có hồ sơ nào?')}`, headers: auth })
  const qaOut = sseEvents(qaRes.body).at(-1)![1]
  assert.equal(qaOut.answer!.by, 'mau')
  assert.doesNotMatch(qaOut.answer!.text, /ECONNRESET|unreachable/i)

  // 2) Web spending draft still opens empty with loiModel: true (using keyword process match)
  const draftRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Mua 3 màn hình thiết kế 36 triệu được không?')}`, headers: auth })
  const draftOut = sseEvents(draftRes.body).at(-1)![1]
  assert.equal(draftOut.deNghi!.key, 'mua-sam')
  assert.equal(draftOut.deNghi!.boi, 'tu-khoa')
  assert.equal(draftOut.deNghi!.loiModel, true)

  // 3) Web clarification degrades to template comment (mau: true)
  const clarRes = await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('trả lại, thiếu báo giá')}&trang=ho-so&id=${TASK_ID}`, headers: auth })
  const clarOut = sseEvents(clarRes.body).at(-1)![1]
  assert.equal(clarOut.hanhDong!.viec, 'soan-y-kien')
  assert.equal(clarOut.hanhDong!.mau, true)
  assert.equal(clarOut.hanhDong!.xacNhan.dien!.comment, 'Đề nghị bổ sung: thiếu báo giá.')

  // 4) Mattermost on Ollama is completely unaffected
  const before = calls.length
  await mmBot.onPosted({
    channel_type: 'D',
    channel_name: 'dm',
    post: JSON.stringify({ id: 'post-mm-3', user_id: 'u-mm-1', channel_id: 'dm-ch-1', message: 'Chi quảng cáo mạng xã hội có hồ sơ nào không?' }),
  })
  assert.equal(mmReplies.length, 1)
  assert.match(mmReplies[0].message, /ollama/)
  assert.ok(calls.slice(before).every((c) => c.provider === 'ollama'))
})

test('unsetting WEB_ASSISTANT_LLM_PROVIDER reverts Web Assistant cleanly back to inheriting system default (Ollama, 0 Anthropic calls)', async (t) => {
  const env = {
    LLM_PROVIDER: 'ollama',
    LLM_MODEL: 'qwen3:4b-instruct',
    WEB_ASSISTANT_LLM_PROVIDER: '',
    WEB_ASSISTANT_LLM_MODEL: '',
    WEB_ASSISTANT_ANTHROPIC_EFFORT: '',
    ANTHROPIC_API_KEY: 'sk-ant-mock-key',
  }
  assert.equal(webConfigOf(env).inherited, true)
  assert.equal(webConfigOf(env).provider, 'ollama')

  const { app, calls } = await createHybridHarness(t, { env })
  const auth = { authorization: 'Bearer tp-mkt' }

  // Web Q&A, draft, action classify, and web clarification must ALL use Ollama and make 0 Anthropic calls.
  await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Chi quảng cáo mạng xã hội có hồ sơ nào?')}`, headers: auth })
  await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('Tôi định mua 3 màn hình thiết kế cho Phòng Marketing tầm 36 triệu có ổn không?')}`, headers: auth })
  await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('duyệt')}&trang=hop-viec`, headers: auth })
  await app.inject({ method: 'GET', url: `/api/tro-ly/suy-luan?cau=${encodeURIComponent('trả lại, thiếu báo giá')}&trang=ho-so&id=${TASK_ID}`, headers: auth })

  assert.ok(calls.length >= 5, `expected multiple Ollama calls, got ${calls.length}`)
  assert.equal(calls.filter((c) => c.provider === 'anthropic').length, 0, '0 Anthropic calls when web override is unset')
  assert.ok(calls.every((c) => c.provider === 'ollama' && c.model === 'qwen3:4b-instruct'))
})

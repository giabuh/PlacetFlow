// SPDX-License-Identifier: Apache-2.0
// AI agent. It only works through Tier 1: its tools are generated from the BPMN form and from the
// PostgREST OpenAPI document, it reads data with its own identity (row-level security applies),
// and it joins the process as a BPMN external-worker step. People always make the decision.
import { HttpError, describe } from './forms.js'
import { gw, agentToken, bffToken } from './platform.js'

const LLM_URL = process.env.LLM_URL ?? 'http://ollama:11434/v1'
const MODEL = process.env.LLM_MODEL ?? 'qwen3:4b-instruct'
const MAX_STEPS = 8

async function chat(messages, tools) {
  const res = await fetch(`${LLM_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages, tools, temperature: 0.2 }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`)
  return (await res.json()).choices[0].message
}

const args = (call) => {
  const a = call.function.arguments
  return typeof a === 'string' ? JSON.parse(a || '{}') : (a ?? {})
}

const JSON_TYPE = { long: 'integer', enum: 'string', string: 'string' }

// --- Draft: free text -> form values. The user reviews them before anything is sent. ---
export async function draftForm(processName, props, text) {
  const fields = props.filter((p) => p.writable && p.id !== 'attachment')
  const tool = {
    type: 'function',
    function: {
      name: 'fill_form',
      description: `Điền biểu mẫu "${processName}"`,
      parameters: {
        type: 'object',
        properties: Object.fromEntries(fields.map((p) => [p.id, {
          type: JSON_TYPE[p.type] ?? 'string',
          description: p.name,
          ...(p.type === 'enum' && { enum: p.enumValues.map((e) => e.id) }),
        }])),
        required: fields.filter((p) => p.required).map((p) => p.id),
      },
    },
  }
  let msg
  try {
    msg = await chat([
      {
        role: 'system',
        content: `Bạn giúp nhân viên điền biểu mẫu "${processName}". Chỉ dùng thông tin người dùng đưa ra, ` +
          'không bịa thêm; trường nào không có thông tin thì bỏ trống. Số tiền ghi bằng VND, ví dụ 25 triệu = 25000000. ' +
          'Gọi fill_form đúng một lần.',
      },
      { role: 'user', content: text },
    ], [tool])
  } catch (e) {
    throw Object.assign(new HttpError(503, 'Trợ lý AI đang không khả dụng'), { detail: e.message })
  }
  const call = msg.tool_calls?.[0]
  if (!call) throw new HttpError(422, 'Trợ lý AI chưa hiểu yêu cầu, hãy mô tả rõ hơn')
  const ids = new Set(fields.map((p) => p.id))
  return Object.fromEntries(Object.entries(args(call)).filter(([k, v]) => ids.has(k) && v !== null && v !== ''))
}

// --- Review: a BPMN step. Looks things up in platform data, then writes an opinion for people. ---
async function dataTables(token) {
  const doc = await gw(token, '/data/')
  return Object.entries(doc.definitions ?? {}).map(([name, d]) => ({
    name,
    description: d.description ?? '',
    columns: Object.keys(d.properties ?? {}),
  }))
}

async function getRows(token, tables, { table, column, value }) {
  const t = tables.find((x) => x.name === table)
  if (!t) return { error: `Không có bảng ${table}` }
  let path = `/data/${encodeURIComponent(table)}?limit=20`
  if (column) {
    if (!t.columns.includes(column)) return { error: `Bảng ${table} không có cột ${column}` }
    path += `&${encodeURIComponent(column)}=eq.${encodeURIComponent(String(value ?? ''))}`
  }
  return gw(token, path)
}

// Small models get large-number arithmetic wrong, so the agent calls this instead of doing it.
export function calculate(expression) {
  const expr = String(expression ?? '').replace(/[.,_\s](?=\d{3}\b)/g, '')
  if (!/^[\d\s+\-*/().]+$/.test(expr)) return { error: 'Chỉ dùng số và + - * / ( )' }
  try {
    const value = Function(`"use strict"; return (${expr})`)() // safe: input is digits and operators only
    return Number.isFinite(value) ? { value } : { error: 'Kết quả không hợp lệ' }
  } catch {
    return { error: 'Biểu thức sai cú pháp' }
  }
}

// The small model sometimes writes the verdict code at the end of the summary instead of the verdict field.
export function toReview({ summary, verdict }) {
  const text = String(summary ?? '').trim()
  const tail = text.match(/\s*\b(hop-le|can-luu-y)\W*$/)
  const picked = ['hop-le', 'can-luu-y'].includes(verdict) ? verdict : tail?.[1]
  return {
    verdict: picked === 'hop-le' ? 'hop-le' : 'can-luu-y',
    review: (tail ? text.slice(0, tail.index) : text).slice(0, 2000) || 'Trợ lý AI không đưa ra nhận xét.',
  }
}

async function review(processInstanceId) {
  const [svc, data] = await Promise.all([bffToken(), agentToken()])
  const pi = await gw(svc, `/workflow/runtime/process-instances/${processInstanceId}`)
  const [form, vars, tables] = await Promise.all([
    gw(svc, `/workflow/form/form-data?processDefinitionId=${encodeURIComponent(pi.processDefinitionId)}`),
    gw(svc, `/workflow/runtime/process-instances/${processInstanceId}/variables`),
    dataTables(data),
  ])
  const facts = describe(form.formProperties, vars)
    .filter((f) => f.id !== 'attachment')
    .map((f) => `- ${f.name} (${f.id}): ${f.value}`)
    .join('\n')

  const tools = [
    {
      type: 'function',
      function: {
        name: 'get_rows',
        description: 'Tra cứu dữ liệu nội bộ. Bảng có sẵn:\n' +
          tables.map((t) => `- ${t.name}: ${t.description} (cột: ${t.columns.join(', ')})`).join('\n'),
        parameters: {
          type: 'object',
          properties: {
            table: { type: 'string', enum: tables.map((t) => t.name) },
            column: { type: 'string', description: 'Cột để lọc (bỏ trống để lấy tất cả)' },
            value: { type: 'string', description: 'Giá trị cần khớp' },
          },
          required: ['table'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'calculate',
        description: 'Tính chính xác một biểu thức số học, ví dụ "3 * 6000000" hoặc "400000000 - 18000000"',
        parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
      },
    },
    {
      type: 'function',
      function: {
        name: 'submit_review',
        description: 'Gửi kết quả thẩm định cho người duyệt',
        parameters: {
          type: 'object',
          // summary first: the small model picks a verdict consistent with what it just wrote
          properties: {
            summary: { type: 'string', description: 'Nhận xét ngắn gọn cho người duyệt, nêu rõ con số đã đối chiếu' },
            verdict: {
              type: 'string',
              enum: ['hop-le', 'can-luu-y'],
              description: 'hop-le: trong ngân sách và số liệu hợp lý; can-luu-y: vượt ngân sách hoặc số liệu bất thường',
            },
          },
          required: ['summary', 'verdict'],
        },
      },
    },
  ]
  const messages = [
    {
      role: 'system',
      content: `Bạn là trợ lý thẩm định cho quy trình "${pi.processDefinitionName ?? pi.processDefinitionId}". ` +
        'Dùng calculate cho MỌI phép tính (không tự tính nhẩm). Tính tổng chi phí, dùng get_rows để đối chiếu với ' +
        'dữ liệu nội bộ (ví dụ ngân sách còn lại của dự án), so sánh bằng calculate, rồi gọi submit_review. Chọn "can-luu-y" nếu vượt ngân sách hoặc số liệu bất thường; ' +
        'trường không bắt buộc để trống thì không phải lý do để lưu ý. ' +
        'Bạn chỉ góp ý: không viết rằng đề nghị được duyệt, chấp thuận hay bị từ chối, vì người duyệt mới là người quyết định. ' +
        'Viết tiếng Việt, tối đa 3 câu.',
    },
    { role: 'user', content: `Thông tin đề nghị:\n${facts}` },
  ]

  for (let step = 0; step < MAX_STEPS; step++) {
    const msg = await chat(messages, tools)
    messages.push(msg)
    const calls = msg.tool_calls ?? []
    if (!calls.length) return toReview({ summary: msg.content })
    for (const call of calls) {
      const a = args(call)
      if (call.function.name === 'submit_review') return toReview(a)
      const result = call.function.name === 'get_rows' ? await getRows(data, tables, a)
        : call.function.name === 'calculate' ? calculate(a.expression)
          : { error: 'Công cụ không tồn tại' }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 4000) })
    }
  }
  throw new Error('agent did not finish within step limit')
}

export function startReviewWorker(log) {
  const workerId = `bff-${process.pid}`
  const tick = async () => {
    try {
      const svc = await bffToken()
      const jobs = await gw(svc, '/workflow-jobs/acquire/jobs', {
        method: 'POST',
        body: { topic: 'ai-review', lockDuration: 'PT5M', numberOfTasks: 1, workerId },
      })
      for (const job of jobs) {
        let result = { verdict: 'khong-kha-dung', review: 'Trợ lý AI không khả dụng, đề nghị được chuyển thẳng cho người duyệt.' }
        try {
          result = await review(job.processInstanceId)
        } catch (e) {
          log.error({ err: e, detail: e.detail, job: job.id }, 'ai review failed')
        }
        await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${job.id}/complete`, {
          method: 'POST',
          body: {
            workerId,
            variables: [
              { name: 'aiVerdict', type: 'string', value: result.verdict },
              { name: 'aiReview', type: 'string', value: result.review },
            ],
          },
        })
        log.info({ job: job.id, verdict: result.verdict }, 'ai review done')
      }
    } catch (e) {
      log.error({ err: e, detail: e.detail }, 'ai review worker')
    }
    setTimeout(tick, 3000)
  }
  tick()
}

// SPDX-License-Identifier: Apache-2.0
// AI helpers shared by the BFF: the LLM client and form drafting. The tool is generated from the BPMN
// start form; the user reviews the draft before anything is sent. People always make the decision.
import { HttpError } from './forms.js'

const LLM_URL = process.env.LLM_URL ?? 'http://ollama:11434/v1'
const MODEL = process.env.LLM_MODEL ?? 'qwen3:4b-instruct'

export async function chat(messages, tools) {
  const res = await fetch(`${LLM_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages, tools, temperature: 0.2 }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`)
  return (await res.json()).choices[0].message
}

export const args = (call) => {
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
        content: `Bạn giúp người dùng điền biểu mẫu "${processName}". Chỉ dùng thông tin người dùng đưa ra, ` +
          'không bịa thêm; trường nào không có thông tin thì bỏ trống. ' +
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

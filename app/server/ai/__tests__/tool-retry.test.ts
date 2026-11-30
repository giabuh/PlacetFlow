// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withToolRetry } from '../tool-retry.ts'
import { toolArgs, withFallback } from '../agent.ts'
import type { ChatReply, ChatTool } from '../types.ts'

const TOOL: ChatTool = { type: 'function', function: { name: 'tra_loi', parameters: { type: 'object', properties: { cau_tra_loi: { type: 'string' } } } } }
const CALL: ChatReply = { role: 'assistant', content: '', tool_calls: [{ function: { name: 'tra_loi', arguments: '{}' } }] }
const fetchOf = (sent: Array<Record<string, unknown>>, reply: ChatReply): typeof fetch => async (_url, init) => { sent.push(JSON.parse(init!.body as string)); return { ok: true, json: async () => ({ choices: [{ message: reply }] }) } as Response }

test('on the local model, a reply in text instead of the one tool asked for is asked again with the tool’s schema as the reply format', async () => {
  const sent: Array<Record<string, unknown>> = []
  const chat = withToolRetry(async () => ({ role: 'assistant', content: 'Phòng Marketing đã chi 5 đ.' }), { fetch: fetchOf(sent, { content: '{"cau_tra_loi":"Đã chi 5 đ."}' }), env: {} })
  assert.deepEqual(toolArgs(await chat([{ role: 'user', content: 'q' }], [TOOL]), 'tra_loi'), { cau_tra_loi: 'Đã chi 5 đ.' })
  assert.equal(sent.length, 1)
  assert.deepEqual((sent[0].response_format as { json_schema: { schema: unknown } }).json_schema.schema, TOOL.function.parameters)
  assert.equal(sent[0].tools, undefined)
})

test('a proper tool call, several tools, or Claude are passed through untouched', async () => {
  const sent: Array<Record<string, unknown>> = []
  const text = async () => ({ role: 'assistant', content: 'x' })
  assert.equal(await withToolRetry(async () => CALL, { fetch: fetchOf(sent, {}), env: {} })([], [TOOL]), CALL)
  await withToolRetry(text, { fetch: fetchOf(sent, {}), env: {} })([], [TOOL, TOOL])
  await withToolRetry(text, { fetch: fetchOf(sent, {}), env: { LLM_PROVIDER: 'anthropic' } })([], [TOOL])
  assert.equal(sent.length, 0)
})

test('external fallback: off never calls Claude; on + key retries errors, timeouts and missing tool calls once with non-content log', async () => {
  const claudeAns: ChatReply = { role: 'assistant', content: '', tool_calls: [{ function: { name: 'tra_loi', arguments: { cau_tra_loi: 'Từ Claude' } } }] }
  let claudeCalls = 0
  const fallbackChat = async () => { claudeCalls++; return claudeAns }

  // 1. Off -> never calls Claude.
  const off = withFallback(async () => { throw new Error('local down') }, { fallbackChat, env: { ANTHROPIC_API_KEY: 'k' } })
  await assert.rejects(() => off([{ role: 'user', content: 'bí mật nội bộ' }], [TOOL]))
  assert.equal(claudeCalls, 0)

  // 2. On + key + local error / timeout / still no tool call -> calls Claude once, marks result, logs feature+reason without content.
  const logs: Array<{ obj: Record<string, unknown>; msg?: string }> = []
  const log = { warn: (obj: Record<string, unknown>, msg?: string) => logs.push({ obj, msg }) }
  const env = { LLM_FALLBACK: 'anthropic', ANTHROPIC_API_KEY: 'k' }
  const onErr = withFallback(async () => { throw new Error('ECONNREFUSED') }, { fallbackChat, env })
  const r1 = await onErr([{ role: 'user', content: 'bí mật 1' }], [TOOL], { feature: 'screening', log })
  assert.equal(claudeCalls, 1)
  assert.equal(r1.provider, 'anthropic')
  assert.equal(r1.fallback, true)
  assert.deepEqual(toolArgs(r1, 'tra_loi'), { cau_tra_loi: 'Từ Claude' })

  const onTimeout = withFallback(async () => { throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }) }, { fallbackChat, env })
  const r2 = await onTimeout([{ role: 'user', content: 'bí mật 2' }], [], { feature: 'narrate', log })
  assert.equal(claudeCalls, 2)
  assert.equal(r2.fallback, true)

  const onNoTool = withFallback(withToolRetry(async () => ({ role: 'assistant', content: 'vẫn chữ' }), { fetch: fetchOf([], { content: '' }), env }), { fallbackChat, env })
  const r3 = await onNoTool([{ role: 'user', content: 'bí mật 3' }], [TOOL], { feature: 'hoi-dap-plan', log })
  assert.equal(claudeCalls, 3)
  assert.equal(r3.fallback, true)
  assert.deepEqual(logs.map((l) => [l.obj.feature, l.obj.reason]), [['screening', 'error'], ['narrate', 'timeout'], ['hoi-dap-plan', 'no_tool_call']])
  assert.doesNotMatch(JSON.stringify(logs), /bí mật|Từ Claude/)

  // 3. On + key + local good -> never calls Claude, no fallback mark.
  const onGood = withFallback(async () => CALL, { fallbackChat, env })
  const good = await onGood([{ role: 'user', content: 'q' }], [TOOL], { feature: 'screening', log })
  assert.equal(claudeCalls, 3)
  assert.equal(good.fallback, undefined)

  // 4. On + missing key -> local only + warning.
  const notes: string[] = []
  const noKey = withFallback(async () => CALL, { fallbackChat, env: { LLM_FALLBACK: 'anthropic' }, warn: (m) => notes.push(m as string) })
  await noKey([{ role: 'user', content: 'q' }], [TOOL])
  assert.equal(claudeCalls, 3)
  assert.equal(notes.length, 1)
  assert.match(notes[0], /LLM_FALLBACK/)

  // 5. Claude also fails -> keeps local prose result or rethrows local error as before.
  const brokenClaude = async () => { throw new Error('Anthropic 529') }
  const bothThrow = withFallback(async () => { throw new Error('local boom') }, { fallbackChat: brokenClaude, env })
  await assert.rejects(() => bothThrow([{ role: 'user', content: 'q' }], [TOOL], { log }), /local boom/)
  const prose = { role: 'assistant', content: 'trả lời chữ' }
  const bothBad = withFallback(async () => prose, { fallbackChat: brokenClaude, env })
  assert.equal(await bothBad([{ role: 'user', content: 'q' }], [TOOL], { log }), prose)
})

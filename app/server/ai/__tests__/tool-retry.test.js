// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withToolRetry } from '../tool-retry.js'
import { toolArgs } from '../agent.js'

const TOOL = { type: 'function', function: { name: 'tra_loi', parameters: { type: 'object', properties: { cau_tra_loi: { type: 'string' } } } } }
const CALL = { role: 'assistant', content: '', tool_calls: [{ function: { name: 'tra_loi', arguments: '{}' } }] }
const fetchOf = (sent, reply) => async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ choices: [{ message: reply }] }) } }

test('on the local model, a reply in text instead of the one tool asked for is asked again with the tool’s schema as the reply format', async () => {
  const sent = []
  const chat = withToolRetry(async () => ({ role: 'assistant', content: 'Phòng Marketing đã chi 5 đ.' }), { fetch: fetchOf(sent, { content: '{"cau_tra_loi":"Đã chi 5 đ."}' }), env: {} })
  assert.deepEqual(toolArgs(await chat([{ role: 'user', content: 'q' }], [TOOL]), 'tra_loi'), { cau_tra_loi: 'Đã chi 5 đ.' })
  assert.equal(sent.length, 1)
  assert.deepEqual(sent[0].response_format.json_schema.schema, TOOL.function.parameters)
  assert.equal(sent[0].tools, undefined)
})

test('a proper tool call, several tools, or Claude are passed through untouched', async () => {
  const sent = []
  const text = async () => ({ role: 'assistant', content: 'x' })
  assert.equal(await withToolRetry(async () => CALL, { fetch: fetchOf(sent, {}), env: {} })([], [TOOL]), CALL)
  await withToolRetry(text, { fetch: fetchOf(sent, {}), env: {} })([], [TOOL, TOOL])
  await withToolRetry(text, { fetch: fetchOf(sent, {}), env: { LLM_PROVIDER: 'anthropic' } })([], [TOOL])
  assert.equal(sent.length, 0)
})

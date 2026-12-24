// SPDX-License-Identifier: Apache-2.0
// What the web framework, the engine, the database and the file store say in English never reaches a person as it is.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp, type AppDeps } from '../index.ts'

test('a request the framework refuses is answered with a Vietnamese sentence that says what to do', async (t) => {
  const app = await buildApp({ logger: false, bffToken: async () => 'svc', gw: async () => { throw new Error('down') },
    verifyUser: async () => ({ username: 'nv', name: 'NV', roles: [], token: 'x' }) } as unknown as AppDeps)
  t.after(() => app.close())
  const headers = { authorization: 'Bearer x', 'content-type': 'application/json' }
  const said = async (payload: string, type = 'application/json') => {
    const res = await app.inject({ method: 'POST', url: '/api/requests', headers: { ...headers, 'content-type': type }, payload })
    return [res.statusCode, res.json().message]
  }
  assert.deepEqual(await said('{"a":'), [400, 'Hệ thống không đọc được nội dung vừa gửi, hãy tải lại trang rồi thử lại'])
  assert.deepEqual(await said('x'.repeat(30 * 1024 * 1024)), [413, 'Nội dung hoặc tệp gửi lên quá lớn, hãy gửi tệp nhỏ hơn'])
  assert.deepEqual(await said('x', 'application/x-la'), [415, 'Loại tệp này không gửi được ở đây, hãy chọn tệp khác'])
  const unknown = await app.inject({ method: 'GET', url: '/api/khong-co', headers })
  assert.deepEqual([unknown.statusCode, unknown.json().message], [404, 'Địa chỉ này không có trong hệ thống, hãy tải lại trang'])
  let last = await app.inject({ method: 'GET', url: '/public/verify/x' })
  for (let i = 0; i < 40 && last.statusCode !== 429; i++) last = await app.inject({ method: 'GET', url: '/public/verify/x' })
  assert.deepEqual([last.statusCode, last.json().message], [429, 'Bạn thao tác quá nhanh, hãy đợi một phút rồi thử lại'])
})

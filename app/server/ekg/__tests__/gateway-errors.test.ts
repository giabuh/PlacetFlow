// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import { orDown } from '../gateway-errors.ts'

const fail = (e: unknown) => () => Promise.reject(e)
const gwError = (detail: string) => Object.assign(new HttpError(403, 'Nền tảng từ chối yêu cầu'), { detail })

test('our own 4xx passes unchanged', async () => {
  const own = new HttpError(404, 'x')
  await assert.rejects(orDown('down', fail(own), 'bad'), (e: unknown) => e === own)
})

test('a gateway error becomes the 502 with the down message and keeps its detail', async () => {
  const detail = 'POST /data/rpc/f -> 403 {}'
  await assert.rejects(orDown('down', fail(gwError(detail))), (e: HttpError) => e.status === 502 && e.message === 'down' && e.detail === detail)
})

test('the SQL 22023 is a 400 with bad, and a 502 without it', async () => {
  const e22023 = gwError('POST /data/rpc/f -> 400 {"code":"22023"}')
  await assert.rejects(orDown('down', fail(e22023), 'bad'), (e: HttpError) => e.status === 400 && e.message === 'bad')
  await assert.rejects(orDown('down', fail(e22023)), (e: HttpError) => e.status === 502 && e.message === 'down')
})

test('the gateway rate limit (429) passes so the user reads "try again", not the down message', async () => {
  const busy = Object.assign(new HttpError(429, 'busy'), { detail: 'GET /data/x -> 429 {}' })
  await assert.rejects(orDown('down', fail(busy)), (e: unknown) => e === busy)
})

test('an unexpected error becomes a 502 with its message as detail', async () => {
  await assert.rejects(orDown('down', fail(new Error('boom'))), (e: HttpError) => e.status === 502 && e.detail === 'boom')
})

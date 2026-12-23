// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { sendStored } from '../stored-file.ts'

test('a file stored earlier with more behind its type is sent with the type alone', async (t) => {
  const app = Fastify()
  t.after(() => app.close())
  app.get('/f', (req, reply) => sendStored(reply, new Response('%PDF-', { headers: { 'content-type': (req.query as { type: string }).type } }), 'u/don.pdf'))
  const typeOf = async (type: string) => (await app.inject({ url: '/f', query: { type } })).headers['content-type']
  assert.equal(await typeOf('application/pdf;a, text/html'), 'application/pdf')
  assert.equal(await typeOf('image/png; x=1'), 'image/png')
  assert.equal(await typeOf('text/html'), 'application/octet-stream')
})

// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validBase, pluginLink, packLink, BASE_KEY } from '../src/web/lib/deeplink.ts'

test('validBase keeps https hosts and trims trailing slash', () => {
  assert.equal(validBase('https://placetflow.example.vn/'), 'https://placetflow.example.vn')
  assert.equal(validBase('  https://a.vn/app/ '), 'https://a.vn/app')
})
test('validBase allows http only for local and private hosts', () => {
  assert.equal(validBase('http://localhost:8080/'), 'http://localhost:8080')
  assert.equal(validBase('http://127.0.0.1:3000'), 'http://127.0.0.1:3000')
  assert.equal(validBase('http://192.168.1.5'), 'http://192.168.1.5')
  assert.equal(validBase('http://10.0.0.7'), 'http://10.0.0.7')
  assert.equal(validBase('http://172.16.0.1'), 'http://172.16.0.1')
  assert.equal(validBase('http://172.31.9.9'), 'http://172.31.9.9')
  assert.equal(validBase('http://may-chu.local'), 'http://may-chu.local')
  assert.equal(validBase('http://172.32.0.1'), null)
  assert.equal(validBase('http://example.com'), null)
})
test('validBase rejects other schemes and junk', () => {
  for (const t of ['javascript:alert(1)', 'ftp://a.vn', 'a.vn', '', null, undefined, 'https://']) assert.equal(validBase(t), null)
  assert.equal(validBase('https://user:pw@a.vn'), null)
})
test('links', () => {
  assert.equal(pluginLink('https://a.vn', 'mst check'), 'https://a.vn/#/plugin?tab=catalog&plugin=mst%20check')
  assert.equal(packLink('https://a.vn'), 'https://a.vn/#/cai-dat')
  assert.equal(BASE_KEY, 'placetflow-hub:base')
})

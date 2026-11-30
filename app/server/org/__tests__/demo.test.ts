// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { demoOrgOf, bundledDir, ENTERPRISE_NAME } from '../demo.ts'

test('the enterprise is the default; only DEMO_ORG=truong runs the school', () => {
  assert.equal(demoOrgOf({}), 'doanh-nghiep')
  assert.equal(demoOrgOf({ DEMO_ORG: '' }), 'doanh-nghiep')
  assert.equal(demoOrgOf({ DEMO_ORG: 'doanh-nghiep' }), 'doanh-nghiep')
  assert.equal(demoOrgOf({ DEMO_ORG: 'truong' }), 'truong')
  assert.equal(demoOrgOf({ DEMO_ORG: 'Truong' }), 'doanh-nghiep')
})

test('the school keeps processes/, the enterprise reads its own subfolder', () => {
  assert.equal(bundledDir('/app', 'truong'), join('/app', 'processes'))
  assert.equal(bundledDir('/app', 'doanh-nghiep'), join('/app', 'processes', 'doanh-nghiep'))
})

test('the enterprise is clearly a demo', () => {
  assert.match(ENTERPRISE_NAME, /\(BẢN DEMO\)$/)
})

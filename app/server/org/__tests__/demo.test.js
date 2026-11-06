// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { demoOrgOf, bundledDir, ENTERPRISE_NAME } from '../demo.js'

test('an unset or unknown DEMO_ORG is the school, so an upgrade never gets the enterprise on top of school data', () => {
  assert.equal(demoOrgOf({}), 'truong')
  assert.equal(demoOrgOf({ DEMO_ORG: '' }), 'truong')
  assert.equal(demoOrgOf({ DEMO_ORG: 'Doanh-nghiep' }), 'truong')
  assert.equal(demoOrgOf({ DEMO_ORG: 'doanh-nghiep' }), 'doanh-nghiep')
})

test('the school keeps processes/, the enterprise reads its own subfolder', () => {
  assert.equal(bundledDir('/app', 'truong'), join('/app', 'processes'))
  assert.equal(bundledDir('/app', 'doanh-nghiep'), join('/app', 'processes', 'doanh-nghiep'))
})

test('the enterprise is clearly a demo', () => {
  assert.match(ENTERPRISE_NAME, /\(BẢN DEMO\)$/)
})

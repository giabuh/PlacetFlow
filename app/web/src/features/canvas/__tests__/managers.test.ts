// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultManager, roleChoices } from '../model/managers.ts'
import { CATALOG } from './test-catalog.ts'

test('the default manager is a held office role, never the administrator', () => {
  assert.equal(defaultManager(['quan-tri-quy-trinh', 'hanh-chinh', 'nhan-vien'], CATALOG.roles), 'hanh-chinh')
  assert.equal(defaultManager(['quan-tri-quy-trinh', 'nhan-vien', 'ban-giam-doc', 'default-roles-placetflow'], CATALOG.roles), 'ban-giam-doc')
  assert.equal(defaultManager(['quan-tri-quy-trinh', 'nhan-vien', 'offline_access'], CATALOG.roles), null)
})

test('roleChoices leaves out the administrator roles', () => {
  assert.ok(roleChoices(CATALOG.roles).every((r) => r.ma !== 'quan-tri-quy-trinh' && r.ma !== 'admin'))
})

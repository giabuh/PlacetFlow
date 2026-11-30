// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { availableTemplates, templateLabel, templateTitle } from '../templates.ts'
import { validateBpmn } from '../validate.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'

const bundled = (key) => readFileSync(new URL(`../../../processes/${key}.bpmn20.xml`, import.meta.url), 'utf8')

test('a clean deployment offers 2 templates, the demo all 4; every code keeps its label for the append-only ledger', () => {
  assert.deepEqual(availableTemplates(false).sort(), ['phieu-phe-duyet', 'phieu-xac-nhan-chung'])
  assert.equal(availableTemplates(true).length, 4)
  assert.equal(availableTemplates().length, 4, 'tests run as the demo')
  assert.equal(templateLabel('giay-xac-nhan'), 'Giấy xác nhận sinh viên')
  assert.equal(templateLabel('constructor'), null)
  assert.equal(templateTitle('constructor'), null)
  assert.equal(templateLabel('phieu-phe-duyet'), 'Phiếu phê duyệt')
  assert.equal(templateTitle('phieu-phe-duyet'), 'PHIẾU PHÊ DUYỆT')
})

test('a clean deployment refuses a new upload of a demo template; with no third argument the demo keeps all four', () => {
  const clean = availableTemplates(false)
  assert.throws(() => validateBpmn(bundled('xac-nhan-sinh-vien'), SOURCES, clean), /Không có mẫu văn bản "giay-xac-nhan"/)
  assert.throws(() => validateBpmn(bundled('duyet-de-cuong'), SOURCES, clean), /Không có mẫu văn bản "ban-hanh-de-cuong"/)
  assert.equal(validateBpmn(bundled('duyet-to-trinh'), SOURCES, clean).key, 'duyet-to-trinh')
  assert.equal(validateBpmn(bundled('xac-nhan-sinh-vien'), SOURCES).key, 'xac-nhan-sinh-vien')
})

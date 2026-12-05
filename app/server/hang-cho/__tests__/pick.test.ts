// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BAT_DAU, chon, sauKhiGoi, thuTu, createDem } from '../pick.ts'

const t = (taskId: string, uuTien = 50, xenKe = 2) => ({ taskId, uuTien, xenKe })
const ids = (list: { taskId: string }[]) => list.map((x) => x.taskId).join(' ')

test('one priority call, then up to two normal calls while normal people wait', () => {
  const cho = [t('n1'), t('n2'), t('u1', 80), t('n3'), t('u2', 60), t('n4'), t('u3', 80), t('n5')]
  assert.equal(ids(thuTu(cho, BAT_DAU)), 'u1 n1 n2 u2 n3 n4 u3 n5')
  assert.equal(ids(thuTu(cho, 0)), 'n1 n2 u1 n3 n4 u2 n5 u3', 'right after a priority call two normal calls come first')
})

test('an empty class never blocks the other, and an empty line gives nobody', () => {
  assert.equal(ids(thuTu([t('u1', 80), t('u2', 80), t('u3', 80)], 0)), 'u1 u2 u3')
  assert.equal(ids(thuTu([t('n1'), t('n2'), t('n3')], BAT_DAU)), 'n1 n2 n3')
  assert.equal(chon([], BAT_DAU), null)
})

test('the ratio is the priority person\'s own service ratio, and priority 60 is the class boundary', () => {
  assert.equal(ids(thuTu([t('n1'), t('n2'), t('n3'), t('u1', 60, 1), t('u2', 60, 1)], BAT_DAU)), 'u1 n1 u2 n2 n3')
  assert.equal(chon([t('a', 59), t('b', 60)], BAT_DAU)?.taskId, 'b')
})

test('the counter restarts at a priority call, grows at a normal call and never overflows', () => {
  assert.equal(sauKhiGoi(5, t('u', 80)), 0)
  assert.equal(sauKhiGoi(0, t('n')), 1)
  assert.equal(sauKhiGoi(BAT_DAU, t('n')), BAT_DAU)
  const dem = createDem()
  assert.equal(dem.cua('quay'), BAT_DAU)
  dem.goi('quay', t('u', 80)); assert.equal(dem.cua('quay'), 0)
  dem.goi('quay', t('n')); assert.equal(dem.cua('quay'), 1)
  assert.equal(dem.cua('khac'), BAT_DAU, 'one counter per group')
})

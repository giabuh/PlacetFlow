// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CASE, LABEL, OPEN_DEF, RULED_DEF, SECRET, shownOf } from '../../../test/support/read-rules.ts'

const title = (s: { title: (v: unknown, id: string) => unknown }, v: unknown = SECRET) => s.title(v, CASE)

test('a step shows a title by the rules of the version its case runs on', async () => {
  const shown = shownOf()
  assert.equal(title(await shown.atStep(OPEN_DEF, 'kiem')), SECRET)
  assert.equal(title(await shown.atStep(RULED_DEF, 'kiem')), LABEL)
  assert.equal(title(await shown.atStep(RULED_DEF, 'ky')), SECRET, 'the step beside it has no rule')
  assert.equal(title(await shownOf({ reads: ['title'] }).atStep(RULED_DEF, 'kiem')), SECRET)
  assert.equal(title(await shown.atStep(RULED_DEF, 'ky'), null), null, 'an empty title stays the caller\'s to word')
})

test('a reader at no step gets only what every step may read', async () => {
  assert.equal(title(await shownOf().atEveryStep(RULED_DEF)), LABEL)
  assert.equal(title(await shownOf({ reads: ['title'] }).atEveryStep(RULED_DEF)), SECRET)
  assert.equal(title(await shownOf().atEveryStep(OPEN_DEF)), SECRET)
})

test('a person reads what the steps they completed, hold or are named for may read', async () => {
  const shown = shownOf()
  const as = async (person: { vars?: Record<string, unknown>; current?: string[]; roles?: string[] }) => {
    const s = await shown.forPerson(RULED_DEF, { username: 'an', vars: {}, ...person })
    return [title(s), s.restricted]
  }
  assert.deepEqual(await as({ vars: { kiem_by: 'an' } }), [LABEL, true])
  assert.deepEqual(await as({ vars: { ky_by: 'an' } }), [SECRET, false])
  assert.deepEqual(await as({ vars: { kiem_by: 'an', ky_by: 'an' } }), [SECRET, false])
  assert.deepEqual(await as({ current: ['kiem'] }), [LABEL, true])
  assert.deepEqual(await as({ roles: ['nhom-ky'] }), [SECRET, false])
  assert.deepEqual(await as({ vars: { approvers: ',an,' } }), [LABEL, true], 'a part taken that names no step')
  assert.deepEqual(await as({ vars: { initiator: 'an' } }), [SECRET, true], 'their own request')
})

test('a definition without read rules hides nothing, even when the rest of it is unreadable', async () => {
  const shown = shownOf({ objects: { caNhan: '{broken' } })
  assert.equal(title(await shown.atStep(OPEN_DEF, 'kiem')), SECRET)
  assert.equal(title(await shown.atStep(RULED_DEF, 'kiem')), 'Hồ sơ, mã 9f3a21bc')
})

test('a definition that cannot be read shows nothing', async () => {
  const s = await shownOf().atStep('khac:1:x', 'kiem')
  assert.deepEqual([title(s), s.restricted, s.canRead('soTien')], ['Hồ sơ, mã 9f3a21bc', true, false])
})

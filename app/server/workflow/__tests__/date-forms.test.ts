// SPDX-License-Identifier: Apache-2.0
// A date from the engine's string property to the form, back to a variable, and to what a person reads.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { definitions } from '../definitions.ts'
import { describe, shownValue, toVariables } from '../forms.ts'
import { isDay, readDay, today } from '../day.ts'
import { validateDraft } from '../../requests/assistance.ts'
import type { FormProperty } from '../types.ts'

const day: FormProperty = { id: 'tuNgay', name: 'Từ ngày', type: 'date', required: true, writable: true }

test('a real calendar day, nothing else', () => {
  for (const ok of ['2026-12-23', '2028-02-29', '1999-01-01']) assert.equal(isDay(ok), true, ok)
  for (const no of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-00-10', '23/12/2026', '2026-12-23T00:00:00Z', '0202-01-01', '', null, 20261223]) assert.equal(isDay(no), false, String(no))
})

test('the value is stored as typed, and a wrong one is refused with the name of the field', () => {
  assert.deepEqual(toVariables([day], { tuNgay: ' 2026-12-23 ' }), [{ name: 'tuNgay', type: 'string', value: '2026-12-23' }])
  for (const bad of ['2026-02-30', '23/12/2026', 'mai'])
    assert.throws(() => toVariables([day], { tuNgay: bad }), (e: Error & { status?: number }) => e.status === 400 && /"Từ ngày" phải là một ngày có thật/.test(e.message))
  assert.throws(() => toVariables([day], {}), /Thiếu "Từ ngày"/)
  assert.throws(() => validateDraft([day], { tuNgay: '2026-02-30' }), /Từ ngày/)
  assert.deepEqual(validateDraft([day], {}).missing, [{ id: 'tuNgay', name: 'Từ ngày' }])
})

test('a deadline is today or later, in Vietnam', () => {
  const deadline: FormProperty = { ...day, notPast: true }
  assert.equal(toVariables([deadline], { tuNgay: today() })[0]!.value, today())
  assert.throws(() => toVariables([deadline], { tuNgay: today(Date.now() - 86_400_000) }), (e: Error & { status?: number }) => e.status === 400 && /"Từ ngày" phải từ hôm nay trở đi/.test(e.message))
})

test('the bundled advance request asks for a day that is not past, at the start and at the supplement', async () => {
  const xml = readFileSync(new URL('../../../processes/doanh-nghiep/tam-ung.bpmn20.xml', import.meta.url), 'utf8')
  const props = [{ id: 'hanHoanUng', name: 'Ngày dự kiến hoàn ứng', type: 'string', writable: true }]
  const gw = async (_t: string, path: string) => path.includes('/resourcedata') ? xml : { processDefinitionId: 'p:1', formProperties: props }
  const d = definitions({ gw: gw as never, log: { warn() {} } })
  for (const form of [await d.startForm('t', 'p:1'), await d.taskForm('t', '9')]) {
    assert.deepEqual([form[0]!.type, form[0]!.notPast], ['date', true])
    for (const bad of ['hôm nào đó', '2020-01-01']) assert.throws(() => validateDraft(form, { hanHoanUng: bad }), /Ngày dự kiến hoàn ứng/)
  }
})

test('people read dd/mm/yyyy; a value from before the field was a date stays as it was', () => {
  assert.equal(shownValue(day, '2026-12-23'), '23/12/2026')
  assert.equal(shownValue(day, 'thứ hai tới'), 'thứ hai tới')
  assert.deepEqual(describe([day], [{ name: 'tuNgay', value: '2026-12-23' }]), [{ id: 'tuNgay', name: 'Từ ngày', value: '23/12/2026' }])
})

test('start and task forms carry the kind the definition declares', async () => {
  const xml = '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p"><dataObject id="dateFields"><extensionElements><flowable:value>["tuNgay"]</flowable:value></extensionElements></dataObject></process></definitions>'
  const props = [{ ...day, type: 'string' }, { id: 'title', name: 'Tiêu đề', type: 'string' }]
  const gw = async (_t: string, path: string) => path.includes('/resourcedata') ? xml : { processDefinitionId: 'p:1', formProperties: props }
  const d = definitions({ gw: gw as never, log: { warn() {} } })
  assert.deepEqual((await d.startForm('t', 'p:1')).map((p) => p.type), ['date', 'string'])
  assert.deepEqual((await d.taskForm('t', '9')).map((p) => p.type), ['date', 'string'])
})

test('a day people write is read; one without a year, or that does not exist, is not', () => {
  assert.equal(readDay('2026-12-23'), '2026-12-23')
  assert.equal(readDay('ngày 5/1/2027'), '2027-01-05')
  assert.equal(readDay('05-01-2027'), '2027-01-05')
  for (const no of ['5/1', '30/2/2027', 'thứ hai', 'từ 1/1/2027 đến 5/1/2027']) assert.equal(readDay(no), null, no)
  assert.equal(today(Date.parse('2026-12-23T18:00:00Z')), '2026-12-24')
})

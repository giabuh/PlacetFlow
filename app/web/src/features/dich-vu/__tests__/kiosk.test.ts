// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nhanRoi, ROI_BIEU_MAU, ROI_SO } from '../kiosk.ts'

function dongHo() {
  let viec: (() => void) | null = null, ms = 0
  return { dh: { hen: (f: () => void, m: number) => { viec = f; ms = m; return 1 }, huyHen: () => { viec = null } }, het: () => { const f = viec; viec = null; f?.() }, cho: () => (viec ? ms : null) }
}

test('with no touch for the given time it fires once; a touch starts the wait again', () => {
  const d = dongHo()
  let roi = 0
  const n = nhanRoi(20_000, () => { roi++ }, d.dh)
  assert.equal(d.cho(), 20_000)
  n.cham()
  assert.equal(d.cho(), 20_000)
  d.het()
  assert.equal(roi, 1)
  assert.equal(d.cho(), null, 'it does not rearm by itself')
  n.cham()
  n.dung()
  assert.equal(d.cho(), null)
})

test('the two waits of the spec', () => {
  assert.equal(ROI_SO, 20_000)
  assert.equal(ROI_BIEU_MAU, 120_000)
})

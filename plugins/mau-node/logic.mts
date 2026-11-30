// SPDX-License-Identifier: Apache-2.0
// The part an author edits: pure, no network. handle(job) -> body for POST /jobs/{id}/complete.
// Normalises a Vietnamese phone number: mobile 10 digits (03/05/07/08/09...), landline 11 digits (02 + area code).
type Job = { inputs?: Record<string, unknown> }

export function normalize(raw: unknown): string | null {
  let d = String(raw ?? '').replace(/[\s.\-()]/g, '')
  if (d.startsWith('+84')) d = '0' + d.slice(3)
  else if (/^84\d{9,10}$/.test(d)) d = '0' + d.slice(2)
  return /^0[35789]\d{8}$/.test(d) || /^02\d{9}$/.test(d) ? d : null
}

export function handle(job: Job) {
  const so = normalize(job.inputs?.soDienThoai)
  return { port: so ? 'hopLe' : 'khongHopLe', writes: { soChuan: so ?? '' } }
}

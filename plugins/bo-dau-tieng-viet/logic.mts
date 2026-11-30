// SPDX-License-Identifier: Apache-2.0
const MAX_WRITE = 2000 // broker limit for a string write; longer text is cut, not rejected

type Job = { inputs?: Record<string, unknown> }

export function handle(job: Job) {
  const s = String(job.inputs?.vanBan ?? '')
  if (!s.trim()) return { port: 'rong', writes: { khongDau: '', slug: '' } }
  const khongDau = s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  const slug = khongDau.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 100).replace(/-+$/, '')
  return { port: 'xong', writes: { khongDau: khongDau.slice(0, MAX_WRITE), slug } }
}

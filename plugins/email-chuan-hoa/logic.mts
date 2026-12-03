// SPDX-License-Identifier: Apache-2.0
const BAD = { port: 'khongHopLe', writes: { emailChuan: '', tenMien: '' } }
type Job = { inputs?: Record<string, unknown> }

export function handle(job: Job) {
  const e = String(job.inputs?.email ?? '').trim().toLowerCase()
  const parts = e.split('@')
  if (parts.length !== 2 || e.length > 254) return BAD
  const [local, domain] = parts
  if (!/^[a-z0-9._%+-]{1,64}$/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return BAD
  const labels = domain.split('.')
  if (labels.length < 2 || !labels.every((l) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(l)) || !/^[a-z]{2,}$/.test(labels.at(-1)!)) return BAD
  return { port: 'hopLe', writes: { emailChuan: e, tenMien: domain } }
}

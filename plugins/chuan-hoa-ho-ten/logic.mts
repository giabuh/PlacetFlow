// SPDX-License-Identifier: Apache-2.0
const BAD = { port: 'khongHopLe', writes: { hoTenChuan: '', ho: '', tenDem: '', ten: '' } }

type Job = { inputs?: Record<string, unknown> }

// Upper-case the first letter of each word and of each part after a hyphen or apostrophe.
const title = (w: string): string => w.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_, p: string, c: string) => p + c.toUpperCase())

export function handle(job: Job) {
  const s = String(job.inputs?.hoTen ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  if (s.length > 200 || !/^[\p{L}\p{M}' ’-]+$/u.test(s)) return BAD
  const words = s.split(' ')
  if (words.length < 2 || !words.every((w) => /\p{L}/u.test(w))) return BAD
  const t = words.map(title)
  return { port: 'hopLe', writes: { hoTenChuan: t.join(' '), ho: t[0], tenDem: t.slice(1, -1).join(' '), ten: t.at(-1)! } }
}

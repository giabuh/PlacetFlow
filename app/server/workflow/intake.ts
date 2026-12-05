// SPDX-License-Identifier: Apache-2.0
// The fixed intake transforms (spec 2026-12-05 dich-vu-cong-khai, section 4). A personal value is checked, used to
// derive what the flow may read, then replaced, before anything is written anywhere. Nothing here logs, and no message
// echoes a value: a caller that gets errors must stop, and a caller that gets a result uses only what is in it.
import { createHmac } from 'node:crypto'
import { HttpError } from '../errors.ts'
import { personalOf } from './cong-khai.ts'
import type { Personal, PersonalMap } from './cong-khai.ts'

export type IntakeVar = { name: string; type: 'string' | 'long'; value: string | number }
export type IntakeResult = { values: Record<string, unknown>; extra: IntakeVar[]; identity: string | null; errors: { field: string; message: string }[] }

// The century/gender digit of a CCCD (the fourth), as plugins/cccd-kiem-tra/logic.mts reads it.
const CENTURY: Record<number, number> = { 0: 1900, 1: 1900, 2: 2000, 3: 2000, 4: 2100, 5: 2100, 6: 2200, 7: 2200, 8: 1800, 9: 1800 }
const vnYear = (now: Date): number => new Date(now.getTime() + 7 * 3_600_000).getUTCFullYear()
const strip = (raw: string): string => raw.trim().replace(/[\s.-]/g, '')
const normalise = (p: Personal, raw: string): string => (p.mode === 'hash' ? strip(raw) : raw.trim().replace(/\s+/g, ' '))
const formatOf = (p: Personal): Personal['format'] => (p.kind === 'cccd' ? { chars: 'digits', min: 12, max: 12 } : p.format)
const fits = (f: NonNullable<Personal['format']>, v: string): boolean => v.length >= f.min && v.length <= f.max && (f.chars === 'digits' ? /^\d+$/ : /^[A-Za-z0-9]+$/).test(v)
const need = (f: NonNullable<Personal['format']>): string => {
  const what = f.chars === 'digits' ? 'chữ số' : 'ký tự chữ và số'
  return f.min === f.max ? `Cần đúng ${f.min} ${what}` : `Cần từ ${f.min} đến ${f.max} ${what}`
}
// Keeps at most the last 3 characters and never the whole value.
const tail = (v: string): string => { const c = [...v], keep = Math.min(3, Math.max(0, c.length - 1)); return '*'.repeat(c.length - keep) + c.slice(c.length - keep).join('') }
const maskOf = (v: string): string => {
  const w = v.split(' ')
  return w.length > 1 ? [...w.slice(0, -1).map((x) => `${[...x][0].toLocaleUpperCase('vi')}.`), w.at(-1)].join(' ') : tail(v)
}
const hmac = (secret: string, processKey: string, v: string): string => createHmac('sha256', secret).update(`${processKey}:${v}`).digest('hex')

// The hash "compare identity" needs: the same normalisation and key as the intake of a hash-mode field.
export const identityHash = (processKey: string, raw: string, secret: string): string => hmac(secret, processKey, strip(raw))

export function intake(personal: PersonalMap, values: Record<string, unknown>, { processKey, secret, now = new Date() }: { processKey: string; secret: string | undefined; now?: Date }): IntakeResult {
  const out: Record<string, unknown> = { ...values }
  const extra: IntakeVar[] = []
  const errors: IntakeResult['errors'] = []
  let identity: string | null = null
  for (const [id, p] of Object.entries(personal)) {
    const raw = values[id]
    if (raw == null || (typeof raw === 'string' && raw.trim() === '')) continue            // a missing required value is validateDraft's to report
    delete out[id]                                      // from here the raw value leaves only as its replacement
    const fail = (message: string) => { errors.push({ field: id, message }) }
    if (typeof raw !== 'string') { fail('Giá trị không hợp lệ'); continue }
    const v = normalise(p, raw)
    const f = formatOf(p)
    if (f && !fits(f, v)) { fail(need(f)); continue }
    const made: IntakeVar[] = []
    if (p.kind === 'cccd') {
      const tinh = Number(v.slice(0, 3)), c = Number(v[3])
      if (tinh < 1 || tinh > 96) { fail('Số căn cước không hợp lệ'); continue }
      const namSinh = CENTURY[c] + Number(v.slice(4, 6))
      made.push({ name: `${id}_namSinh`, type: 'long', value: namSinh }, { name: `${id}_tuoi`, type: 'long', value: vnYear(now) - namSinh }, { name: `${id}_gioiTinh`, type: 'string', value: c % 2 ? 'Nữ' : 'Nam' })
    }
    let badExtract = false
    for (const e of p.extract ?? []) {
      const s = v.slice(e.from - 1, e.to)
      if (e.type === 'long' && !/^\d+$/.test(s)) { badExtract = true; break }
      made.push(e.type === 'long' ? { name: e.id, type: 'long', value: Number(s) } : { name: e.id, type: 'string', value: s })
    }
    if (badExtract) { fail('Giá trị không đúng định dạng'); continue }
    if (p.mode === 'hash') {
      if (!secret) throw new HttpError(503, 'Hệ thống chưa cấu hình khoá bảo vệ dữ liệu cá nhân')
      const bam = hmac(secret, processKey, v)
      made.push({ name: `${id}_bam`, type: 'string', value: bam })
      if (p.identity) identity = bam
      out[id] = tail(v)
    } else out[id] = maskOf(v)
    extra.push(...made)
  }
  return { values: out, extra, identity, errors }
}

// For the start paths: reads the process's setting, runs the transforms and stops on the first field error.
export function intakeOrThrow(config: Record<string, string>, processKey: string, values: Record<string, unknown>, secret: string | undefined = process.env.DINH_DANH_SECRET, now?: Date): IntakeResult {
  const personal = personalOf(config)
  if (!Object.keys(personal).length) return { values, extra: [], identity: null, errors: [] }
  const r = intake(personal, values, { processKey, secret, now })
  if (r.errors.length) throw new HttpError(400, r.errors[0].message, { code: `truong:${r.errors[0].field}` })
  return r
}

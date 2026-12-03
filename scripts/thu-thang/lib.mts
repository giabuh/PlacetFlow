// SPDX-License-Identifier: Apache-2.0
// Shared helpers of the one-month trial harness: seeded random numbers, .env, tiny test files, CLI flags.
import { readFileSync } from 'node:fs'

export type Rng = () => number

// Deterministic PRNG: same seed, same sequence.
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const pick = <T,>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]
export const int = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1))

// "--seed 2411 --kho" -> { seed: '2411', kho: true }
export function flags(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {}
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) out[argv[i].slice(2)] = true
    else { out[argv[i].slice(2)] = next; i++ }
  }
  return out
}

// DEMO_USER_PASSWORD from the environment, else from the worktree .env. Never printed.
export function demoPassword(env: NodeJS.ProcessEnv = process.env): string {
  if (env.DEMO_USER_PASSWORD) return env.DEMO_USER_PASSWORD
  try {
    const m = readFileSync(new URL('../../.env', import.meta.url), 'utf8').match(/^DEMO_USER_PASSWORD=(.*)$/m)
    return m ? m[1].replace(/^"|"$/g, '') : ''
  } catch { return '' }
}

const B64_JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/2wBDARweHigjKE4rK06kbl1upKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKT/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwAoooqiT//Z'
const B64_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
// A valid 8x8 JPEG with a COM segment right after SOI, so each photo differs in bytes.
export function tinyJpeg(note = ''): Buffer {
  const jpeg = Buffer.from(B64_JPEG, 'base64')
  const text = Buffer.from(String(note).slice(0, 200))
  const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0, 0]), text])
  com.writeUInt16BE(text.length + 2, 2)
  return Buffer.concat([jpeg.subarray(0, 2), com, jpeg.subarray(2)])
}
export const tinyPng = (): Buffer => Buffer.from(B64_PNG, 'base64')

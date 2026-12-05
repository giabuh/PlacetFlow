// SPDX-License-Identifier: Apache-2.0
// The page's half of the proof-of-work (server/dich-vu/pow.ts): the first counter whose SHA-256 of "<challenge>:<counter>"
// starts with that many zero bits. It runs while the person types and shows nothing (spec section 10).
const zeroBits = (h: Uint8Array, bits: number): boolean => {
  let n = bits
  for (const b of h) {
    if (n >= 8) { if (b !== 0) return false; n -= 8 } else return n === 0 || (b >> (8 - n)) === 0
  }
  return true
}

// crypto.subtle exists only on https and localhost: without it the page says so and sends people to the counter.
export const coThu = (): boolean => typeof globalThis.crypto?.subtle?.digest === 'function'

export async function giaiThu(challenge: string, bits: number, { signal, moiLuot = 400 }: { signal?: AbortSignal; moiLuot?: number } = {}): Promise<string> {
  const enc = new TextEncoder()
  for (let i = 0; ; i++) {
    if (signal?.aborted) throw new DOMException('Đã dừng', 'AbortError')
    if (zeroBits(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`${challenge}:${i}`))), bits)) return String(i)
    // Hand the thread back now and then: typing must stay smooth on a slow phone.
    if (i % moiLuot === moiLuot - 1) await new Promise((r) => setTimeout(r))
  }
}

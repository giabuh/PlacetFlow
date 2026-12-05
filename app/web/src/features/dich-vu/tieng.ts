// SPDX-License-Identifier: Apache-2.0
// The call: a two-tone chime, the number read aloud where the device has a Vietnamese voice, a vibration on a phone
// (spec sections 8 and 18.3). All three are extras: where the browser refuses, the screen alone carries the call.
const CHU_SO = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín']
const docPhan = (p: string): string => [...p].map((c) => (/\d/.test(c) ? CHU_SO[Number(c)] : c)).join(' ')

// Digit by digit: "A, không một bốn" cannot be misheard as another number.
export const docSo = (so: string): string => so.split('-').filter(Boolean).map(docPhan).join(', ')
export const cauGoi = (so: string, quay: string): string => `Mời số ${docSo(so)}, đến ${quay}`

export function taoTieng(): { bat(): boolean; chuong(): void; doc(cau: string): boolean; rung(): void } {
  let ctx: AudioContext | null = null
  const giong = (): SpeechSynthesisVoice | null => globalThis.speechSynthesis?.getVoices()?.find((v) => v.lang.toLowerCase().startsWith('vi')) ?? null
  return {
    // Browsers keep sound off until the person touches the page: call this from that touch.
    bat(): boolean {
      try {
        ctx ??= new AudioContext()
        void ctx.resume()
        globalThis.speechSynthesis?.getVoices() // the list loads on first ask
        return true
      } catch { return false }
    },
    chuong(): void {
      if (!ctx) return
      try {
        for (const [hz, luc] of [[880, 0], [660, 0.22]]) {
          const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + luc
          o.frequency.value = hz
          g.gain.setValueAtTime(0.25, t)
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.4)
          o.connect(g).connect(ctx.destination)
          o.start(t)
          o.stop(t + 0.45)
        }
      } catch { /* no sound is not an error */ }
    },
    doc(cau: string): boolean {
      const v = giong()
      if (!v) return false
      const u = new SpeechSynthesisUtterance(cau)
      u.voice = v
      u.lang = v.lang
      u.rate = 0.9
      globalThis.speechSynthesis.speak(u)
      return true
    },
    rung(): void { try { globalThis.navigator?.vibrate?.([200, 100, 200]) } catch { /* not every device */ } },
  }
}

// SPDX-License-Identifier: Apache-2.0
// Presentation settings every application may use, whatever its workflow. Shared with the web and the Hub worker, so keep it
// independent of Node.
export type NoteBlock = { section: 'context' | 'form'; text: string; style: 'plain' | 'accent' }
export const palettes = ['blue','teal','indigo'] as const
export type Palette = typeof palettes[number]
export type PageLayout = { palette?: Palette; columns: 1 | 2; density: 'normal' | 'compact'; notes: NoteBlock[] }
export const destinations = ['tasks','workbench','catalog'] as const
export type Destination = typeof destinations[number]
export const isDestination = (v: unknown): v is Destination => destinations.some(d => d === v)
export const isLabel = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= 96 && !!s.trim() && /^[\p{L}\p{M}\p{N} .(),–'/-]+$/u.test(s) && !/\d{7}|www\.|\/\//i.test(s)
export const exact = (v: unknown, keys: string): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(' ') === keys.split(' ').sort().join(' ') &&
  keys.split(' ').every((key) => Object.hasOwn(v, key))

export function validLayout(v: unknown): v is PageLayout {
  const themed = !!v && typeof v === 'object' && Object.hasOwn(v,'palette')
  return exact(v, 'columns density notes'+(themed?' palette':'')) && (!themed || palettes.some(p => p === v.palette)) && (v.columns === 1 || v.columns === 2)
    && (v.density === 'normal' || v.density === 'compact') && Array.isArray(v.notes) && v.notes.length <= 4
    && v.notes.every(n => exact(n, 'section text style') && (n.section === 'context' || n.section === 'form')
      && (n.style === 'plain' || n.style === 'accent') && isLabel(n.text))
}

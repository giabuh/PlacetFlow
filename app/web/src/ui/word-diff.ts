// SPDX-License-Identifier: Apache-2.0
// Which words of a sentence changed, so that nobody has to compare two long rules word by word.
export type Piece = { text: string; changed: boolean }

const pieces = (words: string[], kept: boolean[]): Piece[] => words.reduce<Piece[]>((out, word, i) => {
  const last = out.at(-1), changed = !kept[i]
  if (last?.changed === changed) last.text += word
  else out.push({ text: word, changed })
  return out
}, [])

// A word goes with the space after it. The longest run of common words stays; the rest is what changed.
export function wordDiff(before: string, after: string): [Piece[], Piece[]] {
  const a = before.match(/\S+\s*/g) ?? [], b = after.match(/\S+\s*/g) ?? []
  const same = (i: number, j: number) => a[i]!.trimEnd() === b[j]!.trimEnd()
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) common[i]![j] = same(i, j) ? common[i + 1]![j + 1]! + 1 : Math.max(common[i + 1]![j]!, common[i]![j + 1]!)
  const keepA = a.map(() => false), keepB = b.map(() => false)
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (same(i, j)) keepA[i++] = keepB[j++] = true
    else if (common[i + 1]![j]! >= common[i]![j + 1]!) i++
    else j++
  }
  return [pieces(a, keepA), pieces(b, keepB)]
}

// SPDX-License-Identifier: Apache-2.0
// The race of POST …/preview, apart from Vue so it can be tested. An answer applies only if nothing was typed since its question
// was sent; otherwise the current text is asked, so generated ids always arrive and never overwrite a keystroke. The promise
// preview() returns settles when the form holds the answer to what it holds now, so `await preview()` can be read as "checked":
// it waits for a question already on its way, and past an older question for the newer one. It never rejects.
import { sameWire } from './session.ts'

export type PreviewFn = (() => Promise<void>) & { forget: () => void }

// `wireOf()`: the spec as it would be sent, or null with nothing to ask. `ask(wire)`: the request. `onAnswer(answer)`: called only
// when `wireOf()` still equals what was asked. `onFail()`: only when the latest question failed. `alive()`: false once the screen left.
export function createPreview<TWire = unknown, TAnswer = unknown>({ wireOf, ask, onAnswer, onFail, alive = () => true }: { wireOf: () => TWire | null; ask: (wire: TWire) => Promise<TAnswer>; onAnswer: (answer: TAnswer) => void; onFail: () => void; alive?: () => boolean }): PreviewFn {
  // The latest question, or after an answer the wire of what that answer left in the form, which needs no asking.
  let asked: TWire | null = null
  let inFlight: Promise<void> | null = null

  async function send(wire: TWire): Promise<void> {
    let answer: TAnswer
    try {
      answer = await ask(wire)
    } catch {
      // An older question that failed says nothing about the newer one still waiting.
      if (asked !== wire) return inFlight!
      asked = null
      inFlight = null
      if (alive()) onFail()
      return undefined
    }
    if (!alive()) return undefined
    // Older than the latest question: whoever waits on this waits for that one.
    if (asked !== wire) return inFlight!
    inFlight = null
    if (!sameWire(wireOf(), wire)) {
      asked = null
      return preview()
    }
    onAnswer(answer)
    asked = wireOf()
    return undefined
  }

  function preview(): Promise<void> {
    const wire = wireOf()
    if (wire === null) return Promise.resolve()
    if (asked && sameWire(asked, wire)) return inFlight ?? Promise.resolve()
    asked = wire
    inFlight = send(wire)
    return inFlight
  }
  // The form was replaced wholesale (a newer version opened, a draft restored): what was asked or answered says nothing about it.
  // An answer still on its way no longer counts, since its wire is not the latest question.
  preview.forget = (): void => {
    asked = null
    inFlight = null
  }
  return preview
}

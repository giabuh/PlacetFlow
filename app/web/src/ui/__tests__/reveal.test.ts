// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vReveal } from '../reveal.ts'

const element = (top: number) => {
  const classes = new Set<string>()
  return { classes, classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) }, getBoundingClientRect: () => ({ top }) }
}

test('a block below the screen waits until it is scrolled into view; one on screen plays at once', () => {
  let seen!: (entries: { isIntersecting: boolean }[]) => void
  globalThis.innerHeight = 800
  globalThis.IntersectionObserver = class { declare off: boolean; constructor(cb: (entries: { isIntersecting: boolean }[]) => void) { seen = cb } observe() {} disconnect() { this.off = true } } as unknown as typeof IntersectionObserver
  try {
    const below = element(1200)
    vReveal.mounted(below as unknown as HTMLElement)
    assert.ok(below.classes.has('reveal-wait'))
    seen([{ isIntersecting: false }])
    assert.ok(below.classes.has('reveal-wait'))
    seen([{ isIntersecting: true }])
    assert.ok(!below.classes.has('reveal-wait'))
    const above = element(300)
    vReveal.mounted(above as unknown as HTMLElement)
    assert.ok(!above.classes.has('reveal-wait'))
  } finally {
    delete (globalThis as Partial<typeof globalThis>).IntersectionObserver
    delete (globalThis as Partial<typeof globalThis>).innerHeight
  }
})

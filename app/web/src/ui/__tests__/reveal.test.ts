// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vReveal } from '../reveal.ts'

const element = (top) => {
  const classes = new Set()
  return { classes, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) }, getBoundingClientRect: () => ({ top }) }
}

test('a block below the screen waits until it is scrolled into view; one on screen plays at once', () => {
  let seen
  globalThis.innerHeight = 800
  globalThis.IntersectionObserver = class { constructor(cb) { seen = cb } observe() {} disconnect() { this.off = true } }
  try {
    const below = element(1200)
    vReveal.mounted(below)
    assert.ok(below.classes.has('reveal-wait'))
    seen([{ isIntersecting: false }])
    assert.ok(below.classes.has('reveal-wait'))
    seen([{ isIntersecting: true }])
    assert.ok(!below.classes.has('reveal-wait'))
    const above = element(300)
    vReveal.mounted(above)
    assert.ok(!above.classes.has('reveal-wait'))
  } finally {
    delete globalThis.IntersectionObserver
    delete globalThis.innerHeight
  }
})

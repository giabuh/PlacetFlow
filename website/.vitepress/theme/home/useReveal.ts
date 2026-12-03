// SPDX-License-Identifier: Apache-2.0
import type { Directive } from 'vue'
import { prefersReducedMotion } from './useInView.ts'

interface RevealState {
  observer: IntersectionObserver | null
  timer: ReturnType<typeof setTimeout> | null
  seen: boolean
}

const states = new WeakMap<HTMLElement, RevealState>()

export const vReveal: Directive<HTMLElement> = {
  mounted(el) {
    el.setAttribute('data-reveal', '')
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      el.classList.add('is-revealed')
      return
    }

    const state: RevealState = { observer: null, timer: null, seen: false }
    states.set(el, state)

    state.observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        if (entry.isIntersecting) {
          state.seen = true
          el.classList.add('is-revealed')
          if (state.timer) {
            clearTimeout(state.timer)
            state.timer = null
          }
        } else if (state.seen && entry.intersectionRatio === 0) {
          el.classList.remove('is-revealed')
        }
      },
      { threshold: [0, 0.2] },
    )
    state.observer.observe(el)

    // First-time safety net: never leave headings hidden if IO does not fire
    state.timer = setTimeout(() => {
      state.seen = true
      el.classList.add('is-revealed')
      state.timer = null
    }, 2500)
  },

  unmounted(el) {
    const state = states.get(el)
    if (!state) return
    if (state.observer) state.observer.disconnect()
    if (state.timer) clearTimeout(state.timer)
    states.delete(el)
  },
}

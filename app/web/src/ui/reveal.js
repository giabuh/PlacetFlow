// SPDX-License-Identifier: Apache-2.0
// v-reveal: a block below the screen keeps its entrance animations (rise-in, reveal-x, grow-x) paused at their first
// frame until it is scrolled into view; a block already on screen plays at once. No observer (server render, tests): nothing.
export const vReveal = {
  mounted(el) {
    if (typeof IntersectionObserver !== 'function' || el.getBoundingClientRect().top < innerHeight) return
    el.classList.add('reveal-wait')
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      el.classList.remove('reveal-wait')
      io.disconnect()
    }, { rootMargin: '0px 0px -12% 0px' })
    io.observe(el)
    el.revealObserver = io
  },
  unmounted(el) { el.revealObserver?.disconnect() },
}

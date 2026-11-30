// SPDX-License-Identifier: Apache-2.0
// v-reveal: a block below the screen keeps its entrance animations (rise-in, reveal-x, grow-x) paused at their first
// frame until it is scrolled into view; a block already on screen plays at once. No observer (server render, tests): nothing.
type RevealElement = HTMLElement & {
  revealObserver?: IntersectionObserver
  vaoTrang?: { io: IntersectionObserver; mo: MutationObserver }
}
type RevealDirective = {
  mounted: (el: RevealElement) => void
  unmounted: (el: RevealElement) => void
}

export const vReveal: RevealDirective = {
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

// v-vao-trang on the page area: every page's top-level blocks rise in turn (CSS .vao-trang in theme.css), and a block
// below the screen, even one that arrives after its data loads, waits until it is scrolled into view.
export const vVaoTrang: RevealDirective = {
  mounted(el) {
    if (typeof IntersectionObserver !== 'function' || typeof MutationObserver !== 'function') return
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.remove('reveal-wait'); io.unobserve(e.target) }
    }, { rootMargin: '0px 0px -12% 0px' })
    const seen = new WeakSet()
    let queued = false
    const scan = () => {
      queued = false
      for (const page of el.children) {
        if (page.classList.contains('vao-rieng')) continue
        for (const block of page.children) {
          if (seen.has(block)) continue
          seen.add(block)
          if (block.getBoundingClientRect().top >= innerHeight) { block.classList.add('reveal-wait'); io.observe(block) }
        }
      }
    }
    const mo = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan) } })
    mo.observe(el, { childList: true, subtree: true })
    scan()
    el.vaoTrang = { io, mo }
  },
  unmounted(el) { el.vaoTrang?.io.disconnect(); el.vaoTrang?.mo.disconnect() },
}

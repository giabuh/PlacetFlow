// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// App.vue provides these to every screen: RUN wraps an action with the shared busy text and error message,
// REFRESH reloads the shared lists (await it inside a run so buttons stay locked until the lists are fresh),
// RELOAD is a counter the top bar's "Làm mới" bumps so screens that load their own data load it again,
// NAVIGATE(name, params?, query?) opens a route of router.ts and ROUTE is the current route as a ref<{ name, params, query }>.
export const RUN = Symbol('run')
export const REFRESH = Symbol('refresh')
export const RELOAD = Symbol('reload')
export const NAVIGATE = Symbol('navigate')
export const ROUTE = Symbol('route')

// Runs may nest (an action that refreshes) or overlap (a screen loading while the lists refresh):
// busy clears only when the last one ends, and the error is reset only by a run that starts while none is going.
export function createRun({ busy, error }) {
  let depth = 0
  return async function run(label, fn) {
    if (!depth) error.value = ''
    depth++
    busy.value = label
    try {
      await fn()
    } catch (e) {
      error.value = e.message
    } finally {
      if (--depth === 0) busy.value = ''
    }
  }
}

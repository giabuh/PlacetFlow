// SPDX-License-Identifier: Apache-2.0
// App.vue provides these to every screen: RUN wraps an action with the shared busy text and error message,
// REFRESH reloads the shared lists (await it inside a run so buttons stay locked until the lists are fresh),
// RELOAD is a counter the top bar's "Làm mới" bumps so screens that load their own data load it again,
// NAVIGATE(name, params?, query?) opens a route of router.ts and ROUTE is the current route as a ref<{ name, params, query }>.
import type { InjectionKey, Ref } from 'vue'
import type { RequestTimelineResponse } from '../../../server/requests/types.ts'
import type { ParsedRoute, RouteParamValues, RouteQueryValues } from './router.ts'

export type RunFn = (label: string, fn: () => Promise<unknown> | unknown) => Promise<void>
export type RefreshFn = () => Promise<void>
export type NavigateFn = (name: string, params?: RouteParamValues, query?: RouteQueryValues) => void

export const RUN: InjectionKey<RunFn> = Symbol('run')
export const REFRESH: InjectionKey<RefreshFn> = Symbol('refresh')
// SEEN(request): the page of a request read where it stands now, and a list that says something else reads itself again.
export const SEEN: InjectionKey<(request: RequestTimelineResponse) => void> = Symbol('seen')
export const RELOAD: InjectionKey<Ref<number>> = Symbol('reload')
export const NAVIGATE: InjectionKey<NavigateFn> = Symbol('navigate')
export const ROUTE: InjectionKey<Ref<ParsedRoute>> = Symbol('route')

// Runs may nest (an action that refreshes) or overlap (a screen loading while the lists refresh):
// busy clears only when the last one ends, and the error is reset only by a run that starts while none is going.
export function createRun({ busy, error }: { busy: { value: string }; error: { value: string } }): RunFn {
  let depth = 0
  return async function run(label, fn) {
    if (!depth) error.value = ''
    depth++
    busy.value = label
    try {
      await fn()
    } catch (e) {
      error.value = (e as Error).message
    } finally {
      if (--depth === 0) busy.value = ''
    }
  }
}

// SPDX-License-Identifier: Apache-2.0
// Renders a component to an HTML string for a test: real labels, attributes and options, with no browser. Clicks and focus
// are checked by web/dev/shots.mts.
import { register } from 'node:module'
import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'

register('./vue-hooks.mts', import.meta.url)

// `file` is relative to web/src, `slots` maps a name to a function returning vnodes.
// `provide` maps an injection key to its value (e.g. { legacyTheme: true }).
export async function renderSfc(
  file: string,
  props: Record<string, unknown> = {},
  slots: Record<string, (...args: never[]) => unknown> = {},
  provide: Record<PropertyKey, unknown> = {},
): Promise<string> {
  const { default: component } = await import(new URL(`../src/${file}`, import.meta.url) as unknown as string) as { default: Component }
  const app = createSSRApp({ render: () => h(component, props, slots) })
  // Reflect.ownKeys keeps Symbol keys (the RUN, ROUTE… of core/run.ts), which Object.entries drops.
  for (const key of Reflect.ownKeys(provide)) app.provide(key, provide[key])
  const html = await renderToString(app)
  // Vue's fragment markers would split a sentence a test reads.
  return html.replace(/<!--[\s\S]*?-->/g, '')
}

// The opening tag holding an attribute such as 'id="x"', so a test reads a tag's other attributes in any order.
export const tagWith = (html: string, attribute: string): string => html.match(new RegExp(`<[a-z]+[^>]*\\b${attribute}[^>]*>`))?.[0] ?? ''

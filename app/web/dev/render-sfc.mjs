// SPDX-License-Identifier: Apache-2.0
// Renders a component to an HTML string for a test: real labels, attributes and options, with no browser. Clicks and focus
// are checked by web/dev/shots.mjs.
import { register } from 'node:module'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

register('./vue-hooks.mjs', import.meta.url)

// `file` is relative to web/src, `slots` maps a name to a function returning vnodes.
export async function renderSfc(file, props = {}, slots = {}) {
  const { default: component } = await import(new URL(`../src/${file}`, import.meta.url))
  const html = await renderToString(createSSRApp({ render: () => h(component, props, slots) }))
  // Vue's fragment markers would split a sentence a test reads.
  return html.replace(/<!--[\s\S]*?-->/g, '')
}

// The opening tag holding an attribute such as 'id="x"', so a test reads a tag's other attributes in any order.
export const tagWith = (html, attribute) => html.match(new RegExp(`<[a-z]+[^>]*\\b${attribute}[^>]*>`))?.[0] ?? ''

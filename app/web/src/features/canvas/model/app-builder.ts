// SPDX-License-Identifier: Apache-2.0
// The page builder, loaded when "Giao diện" opens. A glob, not a plain import: the Canvas still builds, and says so on screen,
// in a copy without the page builder.
import type { Component } from 'vue'

export async function loadPageBuilder(): Promise<Component> {
  const [load] = Object.values(import.meta.glob<{ default: Component }>('../../page-builder/PageBuilder.vue'))
  if (!load) throw new Error('PageBuilder.vue is missing')
  return (await load()).default
}

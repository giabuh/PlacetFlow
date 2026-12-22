// SPDX-License-Identifier: Apache-2.0
// Screens loaded when they open. A glob, not a plain import: the Canvas still builds, and says so on screen, in a copy without them.
import type { Component } from 'vue'

type Loader = () => Promise<{ default: Component }>
const load = async ([found]: Loader[]): Promise<Component> => {
  if (!found) throw new Error('This screen is not part of this copy')
  return (await found()).default
}
export const loadPageBuilder = () => load(Object.values(import.meta.glob<{ default: Component }>('../../page-builder/PageBuilder.vue')))
const install = () => Object.values(import.meta.glob<{ default: Component }>('../components/AppInstallDialog.vue'))
export const loadInstallDialog = () => load(install())
export const hasInstallDialog = (): boolean => install().length > 0

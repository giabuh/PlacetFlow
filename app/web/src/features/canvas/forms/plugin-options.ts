// SPDX-License-Identifier: Apache-2.0
// What the plugin block's panel offers: the manifest a block was dropped from, and the form fields a read can take its value from.
import type { PluginIOItem } from '../../../../../server/plugins/types.ts'
import type { CanvasCatalog, CanvasGraph, CatalogPlugin, PluginNode, StaffNode, StartNode } from '../model/types.ts'
import { fieldChoices, type SelectChoice } from './write-options.ts'

export const matchesPlugin = (entry: CatalogPlugin, ref: PluginNode['props']): boolean =>
  entry.id === ref.plugin && Number(entry.version.split('.')[0]) === ref.major && entry.operation === ref.operation &&
  (ref.operation ? entry.version === ref.version : ref.version === undefined)

export const manifestOf = (catalog: CanvasCatalog | null | undefined, node: PluginNode): CatalogPlugin | null =>
  (catalog?.plugins ?? []).find((p) => matchesPlugin(p, node.props)) ?? null

// Start and staff fields a read can take: a text read takes anything but a number or a file, a number read only a number (as structure.ts checks).
export const pluginChoices = (graph: CanvasGraph, read: PluginIOItem): SelectChoice[] => {
  const types = new Map(graph.nodes.filter((n): n is StartNode | StaffNode => n.kind === 'start' || n.kind === 'staff').flatMap((n) => n.props.fields).map((f) => [f.id, f.type]))
  return fieldChoices(graph).filter((c) => (types.get(c.value) === 'long') === (read.type === 'long'))
}

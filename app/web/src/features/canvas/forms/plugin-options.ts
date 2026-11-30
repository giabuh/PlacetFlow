// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What the plugin block's panel offers: the manifest a block was dropped from, and the form fields a read can take its value from.
import { fieldChoices } from './write-options.ts'

// The enabled manifest for this block's plugin id and major version, or null (not installed, switched off, or another major).
export const manifestOf = (catalog, node) =>
  (catalog?.plugins ?? []).find((p) => p.id === node.props.plugin && Number(p.version.split('.')[0]) === node.props.major) ?? null

// Start and staff fields a read can take: a text read takes anything but a number or a file, a number read only a number (as structure.js checks).
export const pluginChoices = (graph, read) => {
  const types = new Map(graph.nodes.filter((n) => n.kind === 'start' || n.kind === 'staff').flatMap((n) => n.props.fields).map((f) => [f.id, f.type]))
  return fieldChoices(graph).filter((c) => (types.get(c.value) === 'long') === (read.type === 'long'))
}

// SPDX-License-Identifier: Apache-2.0
// Shared by authoring, BPMN checks, simulation and worker dispatch. A missing
// operation must never fall back to the first one in a package.
import type { CatalogPlugin } from '../builder/types.ts'
import type { PluginContract, PluginManifest, PluginPin } from './types.ts'

export function resolveOperation(manifest: PluginManifest | undefined, pin: PluginPin): PluginContract | undefined {
  if (!manifest) return
  if (manifest.schema !== 2) return pin.operation === undefined && pin.version === undefined ? manifest : undefined
  if (pin.version !== manifest.version) return
  return manifest.operations.find((op) => op.id === pin.operation && op.kind === 'action')
}

export function catalogOperations(manifest: PluginManifest): CatalogPlugin[] {
  const { id, version, title, description, egress } = manifest
  function entry({ config, reads, writes, ports, tryResult }: PluginContract): CatalogPlugin {
    return { id, version, title, description, egress, config, reads, writes, ports, tryResult }
  }
  if (manifest.schema !== 2) return [entry(manifest)]
  return manifest.operations.map((op) => ({
    ...entry(op), operation: op.id, pluginTitle: title, title: op.title, description: op.description ?? description,
  }))
}

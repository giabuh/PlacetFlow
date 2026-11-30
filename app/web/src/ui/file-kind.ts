// SPDX-License-Identifier: Apache-2.0 AND ISC
// SPDX-FileCopyrightText: Lucide Contributors (icon data, https://lucide.dev)
// Kind, icon and tint of a chosen file, by its name. Icons are Lucide elements (ISC license), drawn on a 24x24 grid.
export type FileKind = 'bpmn' | 'dmn' | 'zip' | 'other'
export type IconElement = [string, Record<string, string>]
export type FileKindInfo = { label: string; tone: string; icon: IconElement[] }

const FILE: IconElement[] = [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }]]
export const KINDS: Record<FileKind, FileKindInfo> = {
  bpmn: { label: 'BPMN', tone: 'bg-blue-tint text-blue', icon: [['rect', { width: '8', height: '8', x: '3', y: '3', rx: '2' }], ['path', { d: 'M7 11v4a2 2 0 0 0 2 2h4' }], ['rect', { width: '8', height: '8', x: '13', y: '13', rx: '2' }]] },
  dmn: { label: 'DMN', tone: 'bg-green-tint text-green', icon: [['path', { d: 'M12 3v18' }], ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2' }], ['path', { d: 'M3 9h18' }], ['path', { d: 'M3 15h18' }]] },
  zip: { label: 'ZIP', tone: 'bg-paper text-steel', icon: [['rect', { width: '20', height: '5', x: '2', y: '3', rx: '1' }], ['path', { d: 'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8' }], ['path', { d: 'M10 12h4' }]] },
  other: { label: '', tone: 'bg-amber-tint text-amber', icon: FILE },
}
export const kindOf = (name: string): FileKind => {
  const n = String(name).toLowerCase()
  return n.endsWith('.bpmn20.xml') || n.endsWith('.bpmn') ? 'bpmn' : n.endsWith('.dmn') ? 'dmn' : n.endsWith('.zip') ? 'zip' : 'other'
}
const ORDER: Record<FileKind, number> = { bpmn: 0, dmn: 1, zip: 2, other: 3 }
export const sortFiles = <T extends { name: string }>(files: Iterable<T>): T[] => [...files].sort((a, b) => ORDER[kindOf(a.name)] - ORDER[kindOf(b.name)] || a.name.localeCompare(b.name))
export const sizeLabel = (bytes: number): string => (bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`)

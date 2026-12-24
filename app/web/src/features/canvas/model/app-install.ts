// SPDX-License-Identifier: Apache-2.0
// Installing a shared application: what the file needs, what this organization has, and the draft that comes out. Nothing here
// talks to the server; the dialog creates the registers.
import { checkRecordLink } from '../../../../../server/registers/link.ts'
import { fold, types, type Book, type Field } from '../../../../../server/registers/model.ts'
import { flowOf, resolveApp } from '../../../../../server/studio/app.ts'
import { openPackage, unpack, type LinkRequirement, type Package, type PluginRequirement } from '../../../../../server/studio/package.ts'
import { asApp } from './app-release.ts'
import { readZip, type PickedFile } from './zip-read.ts'
import type { CanvasCatalogRole, CanvasCatalogSource, CanvasGraph, CatalogPlugin } from './types.ts'

export type InstallBook = Pick<Book, 'id' | 'name'> & Partial<Pick<Book, 'fields' | 'parent'>> & { manage?: boolean }
export type SourceNeed = Extract<LinkRequirement, { kind: 'source' }>
// registers: '' until chosen, NEW to create one. sources and workflows: '' leaves the link for the Canvas.
export const NEW = 'new'
export type Choices = { slots: Record<string, string>; registers: Record<string, string>; sources: Record<string, string>; workflows: Record<string, string> }
const MAX_FILE = 1024 * 1024

export async function readApplication(file: PickedFile): Promise<Package> {
  if (!/\.(zip|json)$/i.test(file.name)) throw new Error('Chọn application.json hoặc tệp ZIP tải từ Kho mẫu.')
  if (file.size! > MAX_FILE) throw new Error('Chọn tệp dưới 1 MB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  let text: string
  if (/\.zip$/i.test(file.name)) text = (await readZip(bytes, true))[0].content
  else try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { throw new Error('Tệp không phải văn bản UTF-8.') }
  const p = openPackage(text)
  if ('problems' in p) throw new Error(p.problems.join('\n'))
  return p
}

export const emptyChoices = (p: Package): Choices => {
  const blank = (ids: { id: string }[]) => Object.fromEntries(ids.map((x) => [x.id, '']))
  return { slots: blank(p.slots), registers: blank(p.registers), sources: blank(linksOf(p, 'source')), workflows: blank(linksOf(p, 'workflow')) }
}
export const linksOf = <K extends LinkRequirement['kind']>(p: Package, kind: K) => p.requirements.filter((r): r is Extract<LinkRequirement, { kind: K }> => r.kind === kind)
export const stepsOf = (p: Package) => flowOf(p.graph).steps
export const pagesOf = (p: Package) => resolveApp(flowOf(p.graph), p.graph.process.workspace).pages

// A group is only ever offered, and only when the names are the same.
export const suggestedRole = (name: string, roles: CanvasCatalogRole[]) => roles.find((r) => fold(r.ten) === fold(name))

export type PluginState = { need: PluginRequirement; state: 'ready' | 'missing' | 'version'; text: string }
const numbers = (v: string) => v.split(/[-+]/)[0].split('.').map(Number)
const atLeast = (have: string, need: string) => {
  const [a, b] = [numbers(have), numbers(need)]
  const i = a.findIndex((n, k) => n !== b[k])
  return i < 0 || a[i] > b[i]
}
// A step that names an operation runs on that exact version. Any other step runs on the same major version.
export function pluginStates(p: Package, installed: CatalogPlugin[]): PluginState[] {
  return p.requirements.filter((r): r is PluginRequirement => r.kind === undefined).map((need) => {
    const own = installed.filter((x) => x.id === need.id)
    if (!own.length) return { need, state: 'missing', text: 'Chưa cài hoặc đang tắt' }
    const fits = own.some((x) => (need.operation !== undefined ? x.operation === need.operation && x.version === need.version
      : x.operation === undefined && numbers(x.version)[0] === numbers(need.version)[0] && atLeast(x.version, need.version)))
    return fits ? { need, state: 'ready', text: 'Đã cài ' + own[0].version } : { need, state: 'version', text: 'Đang có ' + own[0].version + ', cần ' + need.version }
  })
}

// blocks: why the application could not write to this register. differs: columns that are not what the package describes.
export function compareRegister(p: Package, slot: string, book: InstallBook): { blocks: string[]; differs: string[] } {
  const need = p.registers.find((r) => r.id === slot)!
  const { fields } = book
  if (!fields) return { blocks: ['Chưa đọc được các cột của sổ này.'], differs: [] }
  const { workspace } = p.graph.process
  const blocks: string[] = []
  if (workspace?.record?.register === slot) {
    if (book.manage === false) blocks.push('Bạn không quản lý sổ này nên ứng dụng chưa ghi vào được.')
    const start = p.graph.nodes.find((n) => n.kind === 'start')!.props.fields
    blocks.push(...checkRecordLink({ ...workspace, record: { ...workspace.record, register: book.id } }, start, { ...book, fields, parent: book.parent ?? null } as Book).map((x) => x.message))
  }
  const say = (f: Field) => '“' + f.name + '” (' + types[f.type] + ')'
  const differs = need.fields.flatMap((f, i) => {
    const has = fields[i]
    if (!has) return ['Thiếu cột ' + (i + 1) + ' ' + say(f) + '.']
    return has.type === f.type && fold(has.name) === fold(f.name) ? [] : ['Cột ' + (i + 1) + ' là ' + say(has) + ', gói cần ' + say(f) + '.']
  })
  return { blocks: [...new Set(blocks)], differs }
}
export const missingColumns = (need: SourceNeed, source: CanvasCatalogSource) => need.columns.filter((c) => !Object.hasOwn(source.cot ?? {}, c))

export type Todo = { what: string; why: string }
// What the person finishes on the Canvas after the draft is open.
export function leftOver(p: Package, c: Choices, installed: CatalogPlugin[]): Todo[] {
  const configured = p.graph.nodes.flatMap((n) => (n.kind === 'plugin' ? [n.name] : []))
  return [
    ...linksOf(p, 'source').filter((r) => !c.sources[r.id]).map((r) => ({ what: r.name, why: 'Chọn nguồn dữ liệu' })),
    ...linksOf(p, 'workflow').filter((r) => !c.workflows[r.id]).map((r) => ({ what: r.name, why: 'Chọn nơi nút này mở tới hoặc bỏ nút' })),
    ...pluginStates(p, installed).filter((x) => x.state !== 'ready').map((x) => ({ what: x.need.id, why: x.text })),
    ...configured.map((what) => ({ what, why: 'Điền thiết lập của tiện ích' })),
  ]
}

const filled = (map: Record<string, string>) => Object.fromEntries(Object.entries(map).filter(([, v]) => v))
// registers: real ids, once every new register exists. The draft has the stand-in key of an application not saved yet, set before the
// links are filled: a button to a real process keeps it whatever that process is called, and one to the application itself follows along.
export const draftOf = (p: Package, c: Choices, registers: Record<string, string>): CanvasGraph =>
  unpack({ ...p, graph: asApp(p.graph) }, { slots: c.slots, registers, sources: filled(c.sources), workflows: filled(c.workflows) })

// Registers created for a package that is not installed yet, by what they were created for. Closing the dialog does not undo them.
export const createdRegisters: Record<string, InstallBook> = {}

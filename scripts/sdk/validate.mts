#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Checks application.json and resource.json offline with the readers PlacetFlow and the Hub use. Nothing is sent anywhere.
import { readFileSync } from 'node:fs'
import { flowOf, resolveApp } from '../../app/server/studio/app.ts'
import { manifestProblem } from '../../app/server/studio/enrollment/manifest.ts'
import { reviewPackage } from '../../app/server/studio/effects.ts'
import { openPackage } from '../../app/server/studio/package.ts'
import { resource } from '../../app/server/studio/resource.ts'

const files = process.argv.slice(2)
if (!files.length) {
  console.error('Cách dùng: node scripts/sdk/validate.mts <application.json hoặc resource.json> [tệp khác]')
  process.exit(2)
}
const kinds = { register: 'Mẫu sổ', automation: 'Tự động hóa', component: 'Thành phần giao diện', theme: 'Chủ đề', page: 'Mẫu trang' }

function check(text: string): { problems: string[]; summary: string[] } {
  let value: { format?: unknown } | null
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')) } catch (e) { return { problems: ['Tệp không phải JSON hợp lệ: ' + (e as Error).message], summary: [] } }
  if (String(value?.format).startsWith('placetflow-resource/')) {
    try {
      const item = resource(value)
      return { problems: [], summary: [kinds[item.kind] + ': ' + item.title + ' ' + item.version] }
    } catch (e) { return { problems: [(e as Error).message], summary: [] } }
  }
  if (value?.format === 'placetflow-application/1') {
    const problem = manifestProblem(value)
    return { problems: problem ? [problem] : [], summary: ['Ứng dụng định dạng 1'] }
  }
  const pkg = openPackage(text)
  if ('problems' in pkg) return { problems: pkg.problems, summary: [] }
  const { pages } = resolveApp(flowOf(pkg.graph), pkg.graph.process.workspace)
  const { slots, effects } = reviewPackage(pkg)
  const line = (label: string, items: string[]) => (items.length ? [label + ': ' + items.join(', ')] : [])
  return { problems: [], summary: ['Ứng dụng: ' + pkg.name + ' ' + pkg.version, ...line('Trang', pages.map((p) => p.title)), ...slots.map((s) => 'Nhóm ' + s.label + ': ' + s.uses.join(', ')), ...effects.map((e) => (e.ask ? 'Cần đồng ý: ' : 'Khi chạy: ') + e.text),
    ...line('Sổ dữ liệu', pkg.registers.map((r) => r.name)), ...line('Cần có', pkg.requirements.map((r) => (r.kind === undefined ? [r.id, r.operation, r.version].filter(Boolean).join(' ') : r.name)))] }
}

let failed = false
for (const file of files) {
  let result
  try { result = check(readFileSync(file, 'utf8')) } catch (e) { result = { problems: ['Không đọc được tệp: ' + (e as Error).message], summary: [] } }
  console.log((result.problems.length ? 'Cần sửa: ' : 'Hợp lệ: ') + file)
  for (const s of result.summary) console.log('  ' + s)
  for (const p of result.problems) console.error('  - ' + p)
  failed ||= result.problems.length > 0
}
process.exit(failed ? 1 : 0)

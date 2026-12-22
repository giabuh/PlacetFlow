// SPDX-License-Identifier: Apache-2.0
import { majorOf } from '../plugins/manifest.ts'
import { resolveOperation } from '../plugins/operations.ts'
import { readiness } from '../plugins/readiness.ts'
import type { PluginRow } from '../plugins/types.ts'
import { dataObjects, parsePlugins, parseXml } from '../workflow/bpmn.ts'
import type { ParsedPack } from './types.ts'

// The supported dependency tree ends at the operation's plugin. There is no
// manifest field authorizing plugins to request other workers or local grants.
export function references(pack:ParsedPack) {
  return pack.packages.flatMap(({key,files}) => {
    const xml = files.find(f => f.name.toLowerCase().endsWith('.bpmn20.xml'))?.content
    if (!xml) return []
    try {
      return parsePlugins(dataObjects(parseXml(xml))).map(({task,plugin,major,operation,version}) =>
        ({workflow:key,task,plugin,major,operation,version}))
    } catch {
      pack.problems.push(key+' · Không đọc được các bước tích hợp. Kiểm tra lại tệp BPMN.')
      return []
    }
  })
}

export function dependencies(app:object,pack:ParsedPack,refs:ReturnType<typeof references>,installed:PluginRow[]) {
  const have = new Map(installed.map(p => [p.id,p]))
  for (const ref of refs) {
    const row = have.get(ref.plugin)
    const label = [ref.workflow,ref.task,ref.plugin,ref.operation,ref.version ?? 'v'+ref.major].filter(Boolean).join(' → ')
    const issue = !row || row.removed_at ? 'Chưa cài tiện ích.' : !row.enabled ? 'Tiện ích đang tắt.'
      : majorOf(row.version) !== ref.major || (ref.version && row.version !== ref.version) ? 'Đang cài bản '+row.version+'.'
      : !row.manifest || row.manifest.id !== ref.plugin || row.manifest.version !== row.version || !resolveOperation(row.manifest,ref)
        ? 'Không tìm thấy thao tác tương ứng trong bản đã cài.' : null
    if (issue || !row) { pack.problems.push(label+' · '+issue); continue }
    const state = readiness(app,row)
    if (state === 'offline') pack.problems.push(label+' · Chưa có tiến trình nhận việc trong 90 giây qua. Khởi động rồi xem lại.')
    else if (state === 'unverified' && ref.version) pack.problems.push(label+' · Tiến trình chưa xác nhận phiên bản. Kiểm tra X-PlacetFlow-Version.')
    else if (state === 'unverified') pack.warnings.push(label+' · Tiến trình cũ đang nhận việc, chưa xác nhận phiên bản.')
    if (row.manifest.egress.length) pack.warnings.push(label+' · Cần kiểm tra quyền kết nối đến '+row.manifest.egress.join(', ')+'.')
  }
}

// SPDX-License-Identifier: Apache-2.0
// The risk bulletin for the person signed in (docs/API_REFERENCE.md): the leaders and the heads of a unit get the items
// they may see and a summary; anyone else an empty answer, so the overview simply shows nothing.
import { processName } from '../workflow/forms.js'
import { isSystemProcess } from '../workflow/system.js'
import { OVERDUE_HOURS } from '../insights/operations.js'
import { highest } from './format.js'
import { vnToday } from './dates.js'
import { assetWindow, bulletinOf, forViewer, overdueItems, sortItems, viewerOf } from './ban-tin.js'

const NOTHING = { level: null, items: [], summary: null, syncedAt: null, syncError: false }
// Flowable's documented maximum page size.
const QUERY_LIMIT = 1000

export function banTinRoutes(app, ctx) {
const { gw, bffToken, narrateBulletin, today = vnToday } = ctx

app.get('/api/ban-tin', async (req) => {
  const svc = await bffToken()
  const units = await gw(svc, '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv')
  const viewer = viewerOf(req.user.roles, units)
  if (!viewer.leader && !viewer.heads.length) return NOTHING
  const groups = viewer.leader ? null : units.filter((u) => viewer.heads.includes(u.ma_dv)).map((u) => u.nhom_truong)
  const now = Date.now()
  const [data, tasks, defs] = await Promise.all([
    gw(svc, '/data/rpc/ekg_ban_tin', { method: 'POST', body: { p: assetWindow(today()) } }),
    gw(svc, '/workflow/query/tasks', { method: 'POST', body: { createdBefore: new Date(now - OVERDUE_HOURS * 3_600_000).toISOString(),
      size: QUERY_LIMIT, ...(groups && { candidateGroupIn: groups }) } }),
    gw(svc, '/workflow/repository/process-definitions?latest=true&size=100'),
  ])
  const names = new Map(defs.data.map((d) => [d.key, processName(d)]))
  // A review waits on a group: an assigned task is a requester's supplement step, a system process is the graph's own.
  const reviews = tasks.data.filter((t) => !t.assignee && !isSystemProcess(t.processDefinitionId))
  const items = sortItems([...forViewer(bulletinOf({ data, today: today() }), viewer), ...overdueItems(reviews, { now, names })])
  const level = highest(items.map((i) => i.level))
  return { level, items, summary: items.length ? await narrateBulletin({ level, factors: items }) : null,
    syncedAt: data.state?.syncedAt ?? null, syncError: Boolean(data.state?.error) }
})
}

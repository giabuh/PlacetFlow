// SPDX-License-Identifier: Apache-2.0
// The live state of every called-in-line step, read from Flowable in one query and kept for two seconds (spec section
// 8). Citizens' status pages, the hall screen and the counters all read this picture, so two hundred phones polling cost
// one Flowable query every two seconds, not two hundred. Measured: 300 waiting tasks, p95 28 ms (spec section 15).
import { HANG_CHO, CONG_KHAI_DEFAULTS, congKhaiOf, hangChoOf } from '../workflow/cong-khai.ts'
import { thuTu } from './pick.ts'
import type { Dem } from './pick.ts'
import type { Registry } from '../dich-vu/registry.ts'
import type { GwCall } from '../workflow/types.ts'
import type { ShownReader } from '../workspaces/shown.ts'

export type Viec = {
  taskId: string; pid: string; definitionId: string; buocId: string; buoc: string; taoLuc: string
  uuTien: number; xenKe: number; nguoi: string | null; nhom: string[]
  so: string | null; tieuDe: string; quay: string | null; goiLuc: string | null; goiLai: number; doiChieu: 'khop' | 'khong-khop' | null
}
export type Anh = { luc: number; viec: Viec[]; theoPid: Map<string, Viec>; cho(nhom: string): Viec[]; dangGoi(nhom: string): Viec[]; truoc(v: Viec): number }
export type Snapshot = { lay(): Promise<Anh>; bo(): void }
type Var = { name: string; value: unknown; scope?: string }
type Task = { id: string; processInstanceId: string; processDefinitionId: string; taskDefinitionKey: string; name: string | null; createTime: string; priority: number; assignee: string | null; variables?: Var[] }
const QUERY = { category: HANG_CHO, includeProcessVariables: true, includeTaskLocalVariables: true, sort: 'createTime', order: 'asc', size: 2000 }
const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

// The picture over a list of tasks: who waits and who is called in each group, and each waiting task's place in the call order.
export function anhTu(viec: Viec[], dem: Dem, luc: number): Anh {
  const cho = (nhom: string): Viec[] => viec.filter((x) => !x.nguoi && x.nhom.includes(nhom))
  const orders = new Map<string, Map<string, number>>()
  const placeIn = (nhom: string): Map<string, number> => {
    let o = orders.get(nhom)
    if (!o) { o = new Map(thuTu(cho(nhom), dem.cua(nhom)).map((x, i) => [x.taskId, i])); orders.set(nhom, o) }
    return o
  }
  return {
    luc, viec, theoPid: new Map(viec.map((x) => [x.pid, x])), cho,
    dangGoi: (nhom) => viec.filter((x) => x.nguoi && x.nhom.includes(nhom)),
    // An estimate: a task in several lines is counted in its first, and staff with several roles draw from several lines.
    truoc: (v) => (v.nguoi || !v.nhom.length ? 0 : placeIn(v.nhom[0]).get(v.taskId) ?? 0),
  }
}

export function createSnapshot({ gw, bffToken, registry, dem, shown, now = Date.now, ttlMs = 2000 }: { gw: GwCall; bffToken: () => Promise<string>; registry: Pick<Registry, 'configOf'>; dem: Dem; shown: Pick<ShownReader, 'atStep'>; now?: () => number; ttlMs?: number }): Snapshot {
  let kept: { at: number; anh: Promise<Anh> } | null = null
  const read = async (): Promise<Anh> => {
    const res = (await gw(await bffToken(), '/workflow/query/tasks', { method: 'POST', body: QUERY })) as { data: Task[] }
    const viec = await Promise.all(res.data.map(async (t): Promise<Viec> => {
      const local: Record<string, unknown> = {}, global: Record<string, unknown> = {}
      for (const x of t.variables ?? []) (x.scope === 'local' ? local : global)[x.name] = x.value
      const config = await registry.configOf(t.processDefinitionId).catch(() => ({} as Record<string, string>))
      const step = hangChoOf(config)[t.taskDefinitionKey]
      // A transfer moves the task to another group and says so in a task-local variable; else the step's own declaration.
      const nhom = text(local.nhom) ? [local.nhom as string] : !step ? [] : 'groups' in step ? step.groups : text(global[step.from]) ? [global[step.from] as string] : []
      const so = text(global.soPhieu)
      return {
        taskId: t.id, pid: t.processInstanceId, definitionId: t.processDefinitionId, buocId: t.taskDefinitionKey, buoc: t.name ?? t.taskDefinitionKey, taoLuc: t.createTime,
        uuTien: t.priority, xenKe: congKhaiOf(config)?.xenKe ?? CONG_KHAI_DEFAULTS.xenKe, nguoi: t.assignee ?? null, nhom,
        so, tieuDe: so ?? text((await shown.atStep(t.processDefinitionId, t.taskDefinitionKey)).title(global.title, t.processInstanceId)) ?? t.name ?? t.taskDefinitionKey,
        quay: text(local.quay), goiLuc: text(local.goiLuc), goiLai: Number(local.goiLai) || 0,
        doiChieu: local.doiChieu === 'khop' || local.doiChieu === 'khong-khop' ? local.doiChieu : null,
      }
    }))
    return anhTu(viec, dem, now())
  }
  return {
    lay() {
      if (!kept || now() - kept.at > ttlMs) {
        const anh = read()
        const mine = { at: now(), anh }
        anh.catch(() => { if (kept === mine) kept = null })
        kept = mine
      }
      return kept.anh
    },
    bo() { kept = null },
  }
}

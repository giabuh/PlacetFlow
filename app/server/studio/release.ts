// SPDX-License-Identifier: Apache-2.0
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { deployPackage, pinDecisions } from '../workflow/deploy.ts'
import { zipStore } from '../canvas/zip.ts'
import { manages } from '../workflow/ownership.ts'
import { validate } from './enrollment/build.ts'
import type { Draft } from './enrollment/application.ts'
import { buildApp, type AppDraft, type Built, type Env, type Scope } from './generic.ts'
import { kindOf, type AnyDraft, type KindName } from './kind.ts'

export type Prepared = { token: string; base: number | null; source: AnyDraft; artifact: string; scope: Scope }
export type Workspace = { id: string; revision: number; active: number | null; source: AnyDraft; pending: Prepared | null }
export type Frozen = { source: AnyDraft; artifact: string; definition: string; deployment: string; revision: number }
type Engine = { gw: Ctx['gw']; svc: string }
import { studioKey as keyFor } from './workspace.ts'
const attemptName = (id: string, token: string) => keyFor(id) + '@' + token
const enc = encodeURIComponent
const repository = '/workflow/repository/'
const uncertain = () => new HttpError(409, 'Chưa xác nhận được bản mới. Kiểm tra lại trong Phiên bản hoặc hủy lần đưa vào sử dụng này.')

export type Release = Built & { artifact: string }
const builders: Record<KindName, (source: never, env: Env) => Release> = {
  enrollment(source: Draft, { id, roles, actor }: Env) {
    const { key, xml, groups, artifact } = validate(id, source, roles, actor)
    return { key, groups, artifact, files: [{ name: key + '.bpmn20.xml', xml }] }
  },
  app(source: AppDraft, env: Env) {
    if (!manages(env.actor, source.graph.process.managers)) throw new HttpError(403, 'Bạn phải thuộc nhóm quản lý đã chọn.')
    const built = buildApp(source, env)
    const [bpmn, ...dmns] = built.files
    return { ...built, artifact: pinDecisions(bpmn.xml, dmns).bpmn }
  },
}
// Every check a release must pass, then the exact files to deploy and the workflow the engine must hold afterwards.
export const prepare = (source: AnyDraft, env: Env): Release => builders[kindOf(source).name](source as never, env)

// Only the winner of the database reservation calls this. A retry is read-only in Flowable.
export async function deploy({ gw, svc }: Engine, id: string, token: string, { files, artifact }: Release, { sources = {}, plugins }: Pick<Env, 'sources' | 'plugins'> = {}) {
  if (artifact.startsWith('{')) {
    const parts = Object.entries(JSON.parse(artifact) as Record<string,string>).map(([key,data]) => ({ name:key+'.bpmn20.xml',data }))
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(zipStore(parts))], {type:'application/zip'}),'release.zip')
    const dep = await gw<{id:string}>(svc,repository+'deployments?deploymentName='+enc(attemptName(id, token)),{method:'POST',form})
    return dep.id
  }
  const dep = await deployPackage(gw, svc, files, sources, plugins, attemptName(id, token))
  return dep.deploymentId
}

export async function locate({ gw, svc }: Engine, id: string, token: string) {
  const name = attemptName(id, token)
  const matches = await gw<{ total: number; data: { name: string; id: string }[] }>(svc, repository + 'deployments?name=' + enc(name))
  if (matches.total !== 1 || matches.data[0]?.name !== name) throw uncertain()
  return matches.data[0].id
}

export async function verify({ gw, svc }: Engine, id: string, deployment: string, artifact: string) {
  const key = keyFor(id)
  const defs = await gw<{ total: number; data: { id: string; key: string; deploymentId: string; suspended: boolean }[] }>(svc,
    repository + 'process-definitions?deploymentId=' + enc(deployment))
  const files:Record<string,string> = artifact.startsWith('{') ? JSON.parse(artifact) : { [key]:artifact }
  if (defs.total !== Object.keys(files).length || defs.data.length !== defs.total) throw uncertain()
  for (const [expected, xml] of Object.entries(files)) {
    const def = defs.data.find(d => d.key === expected)
    if (!def || def.suspended !== false || def.deploymentId !== deployment || !def.id.startsWith(expected + ':')) throw uncertain()
    const actual = await gw<string>(svc, repository + 'process-definitions/' + enc(def.id) + '/resourcedata', { raw: true })
    if (actual !== xml) throw uncertain()
  }
  const parent = defs.data.find(d => d.key === key)
  if (!parent) throw uncertain()
  return parent.id
}

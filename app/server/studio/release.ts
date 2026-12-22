// SPDX-License-Identifier: Apache-2.0
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { deployPackage, pinDecisions } from '../workflow/deploy.ts'
import { APPROVED_END_ID } from '../workflow/progress.ts'
import { esc } from '../builder/build.ts'
import { fork } from './fork.ts'
import { extractChild } from '../canvas/child.ts'
import { zipStore } from '../canvas/zip.ts'
import { manages } from '../workflow/ownership.ts'
import { compile, type Draft, type Saved } from './application.ts'
import { buildApp, type AppDraft, type Built, type Env } from './generic.ts'
import { kindOf, type AnyDraft, type KindName } from './kind.ts'
import type { Scope } from './selection.ts'

export type Prepared = { token: string; base: number | null; source: AnyDraft; artifact: string; scope: Scope }
export type Workspace = Omit<Saved, 'source'> & { source: AnyDraft; pending: Prepared | null }
export type Frozen = { source: AnyDraft; artifact: string; definition: string; deployment: string; revision: number }
type Engine = { gw: Ctx['gw']; svc: string }
import { studioKey as keyFor } from './workspace.ts'
const attemptName = (id: string, token: string) => keyFor(id) + '@' + token
const enc = encodeURIComponent
const repository = '/workflow/repository/'
const uncertain = () => new HttpError(409, 'Chưa xác minh được bản triển khai. Kiểm tra lại trong Phiên bản hoặc hủy lần xuất bản này.')

export function validate(id: string, source: Draft, roles: string[], actor: string[]) {
  const key = keyFor(id)
  const { xml, groups } = compile(source, key)
  if (!manages(actor, source.graph.process.managers)) throw new HttpError(403, 'Bạn phải thuộc nhóm quản lý đã chọn.')
  if (groups.some((group) => !roles.includes(group))) throw new HttpError(400, 'Có nhóm chưa được liên kết với tổ chức.')
  if (!source.payment?.child) return { key, xml, groups, artifact: pinDecisions(xml, []).bpmn }
  // The parent is a fixed template. The leaf still passes the ordinary graph and package validators.
  // Never take BPMN, a called key or an expression from the client.
  const childKey = key.replace('pfapp-', 'pfsub-')
  const child = extractChild(source.graph, { id:'nhom1',name:'Ghi danh',nodes:['payment','placement'],auto:false,collapsed:true },
    source.version,['title','phone','fee'],['lop','soBuoi'])
  const leaf = pinDecisions(compile(source,childKey).xml,[]).bpmn
  const mappings = [...child.inputs.map(f=>f.id),'initiator'].map(id => `<flowable:in source="${id}" target="${id}"/>`)
    .concat(child.outputs.map(id => `<flowable:out source="${id}" target="${id}"/>`)).join('')
  const parent = `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" targetNamespace="PlacetFlow">
<process id="${key}" name="${esc(source.graph.process.name)}" isExecutable="true" flowable:candidateStarterGroups="${esc(source.graph.process.starters!.join(','))}">
    <dataObject id="quanLyNhom" name="quanLyNhom" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${esc(source.graph.process.managers.join(','))}</flowable:value></extensionElements></dataObject>
${fork(source.reviewers)}
<callActivity id="handleEnrollment" calledElement="${childKey}" flowable:sameDeployment="true" flowable:inheritVariables="false"><extensionElements>${mappings}</extensionElements></callActivity>
<sequenceFlow id="f2" sourceRef="handleEnrollment" targetRef="${APPROVED_END_ID}"/><endEvent id="${APPROVED_END_ID}"/>
</process></definitions>`
  return { key, xml, groups, artifact: JSON.stringify({[key]:parent,[childKey]:leaf}) }
}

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

// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Reading deployed definitions: start and task forms, the BPMN XML, the data-source registry with people's labels.
import { HttpError } from '../errors.ts'
import { parseXml, dataObjects, processMeta, deviceFieldsOf, passkeyStepsOf } from './bpmn.ts'
import { loadSources } from '../sources/lookup.ts'
import { withOrgLabels } from '../sources/linked.ts'

const enc = encodeURIComponent
export const managersOf = (doc) => processMeta(dataObjects(doc)).managers

export function definitions(ctx) {
const { gw, log } = ctx

// The XML of a definition never changes, so its device fields and passkey steps are read once per definition id.
const deviceCache = new Map()
const deviceInfoOf = async (svc, definitionId) => {
  if (!deviceCache.has(definitionId)) {
    // Fail closed: a device prop left unmarked would be stored unchecked. A failure is not cached.
    let info
    try { const doc = parseXml(await rawXml(svc, definitionId)); info = { deviceFields: deviceFieldsOf(doc), passkeySteps: passkeyStepsOf(doc) } } catch {
      throw new HttpError(503, 'Chưa đọc được định nghĩa quy trình, thử lại sau.')
    }
    deviceCache.set(definitionId, info)
  }
  return deviceCache.get(definitionId)
}
// Each form property whose id the process declares a device field gets device: '<kind>'.
const withDevice = async (svc, definitionId, props) => {
  const kinds = (await deviceInfoOf(svc, definitionId)).deviceFields
  return props.map((p) => (Object.hasOwn(kinds, p.id) ? { ...p, device: kinds[p.id] } : p))
}
const startForm = async (svc, processId) =>
  withDevice(svc, processId, (await gw(svc, `/workflow/form/form-data?processDefinitionId=${enc(processId)}`)).formProperties)
const taskForm = async (svc, taskId) => {
  const form = await gw(svc, `/workflow/form/form-data?taskId=${enc(taskId)}`)
  const definitionId = form.processDefinitionId ?? (await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`)).processDefinitionId
  return withDevice(svc, definitionId, form.formProperties)
}
const rawXml = (svc, definitionId) => gw(svc, `/workflow/repository/process-definitions/${enc(definitionId)}/resourcedata`, { raw: true })
const definitionXml = async (svc, definitionId) => parseXml(await rawXml(svc, definitionId))

// The source registry with unit names and approval-group labels for people to read; the plain one if the org tables fail.
async function labelledSources(svc) {
  const [sources, units, roles] = await Promise.all([loadSources(gw, svc), gw(svc, '/data/ns_don_vi?select=ma_dv,ten'), gw(svc, '/data/vai_tro?select=ma,ten')]
    .map((p, i) => (i ? p.catch((e) => { log.warn({ err: e }, 'org labels unavailable'); return null }) : p)))
  return units && roles ? withOrgLabels(sources, units, roles) : sources
}

return { startForm, taskForm, rawXml, definitionXml, labelledSources, deviceInfoOf }
}

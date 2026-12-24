// SPDX-License-Identifier: Apache-2.0
// Reading deployed definitions: start and task forms, the BPMN XML, the data-source registry with people's labels.
import { taskFieldsOf } from './task-fields.ts'
import { HttpError } from '../errors.ts'
import { parseXml, dataObjects, processMeta, deviceFieldsOf, dateFieldsOf, countedFieldsOf, passkeyStepsOf } from './bpmn.ts'
import { parseMeanings } from './meanings.ts'
import { loadSources } from '../sources/lookup.ts'
import { withOrgLabels } from '../sources/linked.ts'
import type { DeviceInfo, FormProperty, GwCall, LogFn, RoleRow, SourceRegistry, UnitRow } from './types.ts'

const enc = encodeURIComponent
export const managersOf = (doc: Document | Element): string[] => processMeta(dataObjects(doc)).managers

export function definitions(ctx: { gw: GwCall; log: { warn: LogFn } }) {
const { gw, log } = ctx

// The XML of a definition never changes, so its device fields and passkey steps are read once per definition id.
const deviceCache = new Map<string, DeviceInfo>()
const deviceInfoOf = async (svc: string, definitionId: string): Promise<DeviceInfo> => {
  if (!deviceCache.has(definitionId)) {
    // Fail closed: a device prop left unmarked would be stored unchecked. A failure is not cached.
    let info: DeviceInfo
    try {
      const doc = parseXml(await rawXml(svc, definitionId))
      info = { taskFields: taskFieldsOf(doc), deviceFields: deviceFieldsOf(doc), dateFields: dateFieldsOf(doc), countedFields: countedFieldsOf(dataObjects(doc)), deadlines: Object.entries(parseMeanings(dataObjects(doc).fieldMeanings)).filter(([, m]) => m === 'deadline').map(([id]) => id), passkeySteps: passkeyStepsOf(doc) }
    } catch {
      throw new HttpError(503, 'Chưa đọc được định nghĩa quy trình, thử lại sau.')
    }
    deviceCache.set(definitionId, info)
  }
  return deviceCache.get(definitionId)!
}
// The engine knows both as strings: a declared device field gets device: '<kind>', a declared date gets type: 'date', one that is a deadline notPast. A number
// counted from two dates says which.
const withKinds = async (svc: string, definitionId: string, props: FormProperty[]): Promise<FormProperty[]> => {
  const { deviceFields: kinds, dateFields, countedFields, deadlines } = await deviceInfoOf(svc, definitionId)
  return props.map((p) => (Object.hasOwn(kinds, p.id) ? { ...p, device: kinds[p.id] } : dateFields.includes(p.id) ? { ...p, type: 'date', ...(deadlines.includes(p.id) && { notPast: true as const }) }
    : p.type === 'long' && Object.hasOwn(countedFields, p.id) ? { ...p, count: countedFields[p.id] } : p))
}
const startForm = async (svc: string, processId: string): Promise<FormProperty[]> =>
  withKinds(svc, processId, (await gw(svc, `/workflow/form/form-data?processDefinitionId=${enc(processId)}`) as { formProperties: FormProperty[] }).formProperties)
const taskForm = async (svc: string, taskId: string): Promise<FormProperty[]> => {
  const form = await gw(svc, `/workflow/form/form-data?taskId=${enc(taskId)}`) as { processDefinitionId?: string; formProperties: FormProperty[] }
  const definitionId = form.processDefinitionId ?? (await gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`) as { processDefinitionId: string }).processDefinitionId
  return withKinds(svc, definitionId, form.formProperties)
}
const rawXml = (svc: string, definitionId: string): Promise<string> => gw(svc, `/workflow/repository/process-definitions/${enc(definitionId)}/resourcedata`, { raw: true }) as Promise<string>
const definitionXml = async (svc: string, definitionId: string): Promise<Document> => parseXml(await rawXml(svc, definitionId))

// The source registry with unit names and approval-group labels for people to read; the plain one if the org tables fail.
async function labelledSources(svc: string): Promise<SourceRegistry> {
  const [sources, units, roles] = await Promise.all([loadSources(gw, svc), gw(svc, '/data/ns_don_vi?select=ma_dv,ten'), gw(svc, '/data/vai_tro?select=ma,ten')]
    .map((p, i) => (i ? p.catch((e) => { log.warn({ err: e }, 'org labels unavailable'); return null }) : p))) as [SourceRegistry, UnitRow[] | null, RoleRow[] | null]
  return units && roles ? withOrgLabels(sources, units, roles) : sources
}

return { startForm, taskForm, rawXml, definitionXml, labelledSources, deviceInfoOf }
}

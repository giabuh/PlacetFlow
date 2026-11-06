// SPDX-License-Identifier: Apache-2.0
// Reading deployed definitions: start and task forms, the BPMN XML, the data-source registry with people's labels.
import { parseXml, dataObjects, processMeta } from './bpmn.js'
import { loadSources } from '../sources/lookup.js'
import { withOrgLabels } from '../sources/linked.js'

const enc = encodeURIComponent
export const managersOf = (doc) => processMeta(dataObjects(doc)).managers

export function definitions(ctx) {
const { gw, log } = ctx

const startForm = async (svc, processId) =>
  (await gw(svc, `/workflow/form/form-data?processDefinitionId=${enc(processId)}`)).formProperties
const taskForm = async (svc, taskId) => (await gw(svc, `/workflow/form/form-data?taskId=${enc(taskId)}`)).formProperties
const rawXml = (svc, definitionId) => gw(svc, `/workflow/repository/process-definitions/${enc(definitionId)}/resourcedata`, { raw: true })
const definitionXml = async (svc, definitionId) => parseXml(await rawXml(svc, definitionId))

// The source registry with unit names and approval-group labels for people to read; the plain one if the org tables fail.
async function labelledSources(svc) {
  const [sources, units, roles] = await Promise.all([loadSources(gw, svc), gw(svc, '/data/ns_don_vi?select=ma_dv,ten'), gw(svc, '/data/vai_tro?select=ma,ten')]
    .map((p, i) => (i ? p.catch((e) => { log.warn({ err: e }, 'org labels unavailable'); return null }) : p)))
  return units && roles ? withOrgLabels(sources, units, roles) : sources
}

return { startForm, taskForm, rawXml, definitionXml, labelledSources }
}

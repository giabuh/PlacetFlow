// SPDX-License-Identifier: Apache-2.0
// One app over fakes for the tests of public services and personal fields: the real routes, a gateway that records
// every call, and the student-confirmation process of workflow.test.ts with two more start fields.
import { readFileSync } from 'node:fs'
import type { HTTPMethods } from 'fastify'
import { buildApp } from '../../server/index.ts'
import type { AppDeps } from '../../server/index.ts'
import { HttpError } from '../../server/errors.ts'
import { SOURCES } from './test-sources.ts'

export const DEF_ID = 'xac-nhan-sinh-vien:2:1'
export const USERNAME = 'sv1'
export const VALID_VALUES = { docType: 'xe-buyt', title: 'Đi xe buýt' }
const DEF = { id: DEF_ID, key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }
const BPMN_XML = readFileSync(new URL('../../processes/xac-nhan-sinh-vien.bpmn20.xml', import.meta.url), 'utf8')
// Data objects go right after the opening tag of the process.
export const withObjects = (objects: string): string => BPMN_XML.replace(/(<process\b[^>]*>)/, (m) => m + objects)
const FORM = [
  { id: 'docType', name: 'Loại giấy', writable: true, required: true, type: 'enum', enumValues: [{ id: 'xe-buyt', name: 'Đi xe buýt' }] },
  { id: 'title', name: 'Mục đích', writable: true, required: true, type: 'string' },
  { id: 'note', name: 'Ghi chú', writable: true, type: 'string' },
  { id: 'cccd', name: 'Số căn cước', writable: true, type: 'string' },
  { id: 'hoTen', name: 'Họ và tên', writable: true, type: 'string' },
]
type Opts = { method?: string; body?: unknown; raw?: boolean }
export type Tram = {
  paths: { token: string | null; path: string; method: string; body?: unknown }[]     // every gateway call, in order
  user: { username: string; name?: string; roles: string[]; token?: string }
  bpmnXml?: string
  form: Record<string, unknown>[]
  starters: string[]                                  // candidate starter groups of the definition
  queryTasks: Record<string, unknown>[]
  route?: (path: string, opts: Opts) => unknown       // answers first; undefined falls through to the defaults below
}

export async function dungApp(over: Partial<Tram> & { deps?: Record<string, unknown> } = {}) {
  const { deps, ...init } = over
  // The signed-in user's own name must not look like the personal values the tests search for.
  const fresh = (): Tram => ({ paths: [], user: { username: USERNAME, name: 'Trần Thị Bình', roles: ['sinh-vien'], token: 'user' }, form: FORM, starters: ['sinh-vien'], queryTasks: [], ...init })
  const state = fresh()
  let started = 0
  const app = await buildApp({ logger: false,
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return state.user },
    bffToken: async () => 'service',
    reviewContent: async () => ({ flag: false, reason: '' }),
    suggestClarification: async () => ({ comment: '' }),
    draftForm: async () => ({}),
    putFile: async () => {},
    getFile: async () => new Response(''),
    live: { publish() {} },
    reissue: async () => 'new-id',
    reissueFields: async () => [],
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    gw: async (token: string | null, path: string, o: Opts = {}) => {
      state.paths.push({ token, path, method: o.method ?? 'GET', body: o.body })
      const routed = await state.route?.(path, o)
      if (routed !== undefined) return routed
      if (o.raw) return state.bpmnXml ?? BPMN_XML
      if (path.includes('/identitylinks')) return path.includes('process-definitions') ? state.starters.map((group) => ({ type: 'candidate', group })) : [{ type: 'candidate', group: 'ctsv' }]
      if (path.startsWith('/workflow/repository/process-definitions?key=')) return { total: 0, data: [] }
      if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [DEF] }
      if (path.startsWith('/workflow/repository/process-definitions/')) return DEF
      if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: state.form }
      // A new id each time: the routes remember for a few seconds whether a case is alive.
      if (path === '/workflow/runtime/process-instances' && o.method === 'POST') return { id: 'pi-' + ++started, processDefinitionKey: DEF.key, ended: false }
      if (path === '/data/requests') return [{ id: 1, ...(o.body as object) }]
      if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
      if (path.startsWith('/data/vai_tro?')) return [{ ma: 'ctsv', ten: 'Phòng Công tác sinh viên', phong_ban: 'Phòng CTSV' }]
      if (path.startsWith('/data/han_muc_giay?')) return [{ student_id: USERNAME, so_giay_vay_von: 0, so_giay_nvqs: 0 }]
      if (path.startsWith('/data/students?')) return [{ student_id: USERNAME, status: 'dang-hoc' }]
      if (path === '/workflow-dmn/dmn-rule/execute') return { resultVariables: [] }
      if (path === '/workflow/query/tasks') return { data: state.queryTasks, total: state.queryTasks.length }
      // Reads this harness does not know answer empty instead of failing: these tests assert on what is sent.
      if (path.startsWith('/data/')) return []
      if (path.startsWith('/workflow/')) return { data: [], total: 0 }
      throw new Error('Unexpected gateway request: ' + path)
    },
    ...deps,
  } as unknown as AppDeps)
  const call = (method: HTTPMethods, url: string, payload?: Record<string, unknown>) => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload === undefined ? {} : { payload }) })
  return {
    app, state,
    post: (url: string, payload: Record<string, unknown> = {}) => call('POST', url, payload),
    get: (url: string) => call('GET', url),
    reset: () => { state.route = undefined; state.bpmnXml = undefined; Object.assign(state, fresh()) },
  }
}

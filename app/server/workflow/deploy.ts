// SPDX-License-Identifier: Apache-2.0
// Validates, pins and deploys a process package. Flowable only registers decisions deployed through its DMN API, so
// the DMN goes first, then the BPMN. Each decision key gets a content-hash suffix and the BPMN is rewritten to it:
// a running instance keeps the rules it started with, even when an administrator uploads new ones.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { HttpError } from '../errors.ts'
import { NS, parseXml, serializeXml, byTag, all } from './bpmn.ts'
import { validatePackage } from './validate.ts'
import { enabledPlugins } from '../plugins/registry.ts'
import { SYSTEM_PROCESSES, isStudioKey } from './system.ts'
import { setVersions } from './intake-stop.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type { DeployPackageResult, FlowablePage, FlowableProcessDefinition, GwCall, LogFn, PackageXmlFile, SourceRegistry, UnchangedPackageResult, UploadedFile } from './types.ts'

export const FILE_NAME = /^[\w.-]+\.(bpmn20\.xml|dmn)$/

const enc = encodeURIComponent
// 128 bits: a pinned key must not be reachable by brute-forcing a file whose hash shares a victim's suffix.
const HASH_HEX = 32
const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, HASH_HEX)
const byName = (a: { name: string }, b: { name: string }): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
const isBpmn = (f: { name: string }): boolean => f.name.endsWith('.bpmn20.xml')

// Flowable picks the DMN schema from the first node it reads: a comment before <definitions> (an SPDX header) makes
// it validate against DMN 1.1 and refuse the file. Only the root element is sent.
export function onlyRoot(doc: Document): Document {
  for (const n of all(doc.childNodes)) if (n !== doc.documentElement) doc.removeChild(n)
  return doc
}

export function pinDecisions(bpmn: string, dmns: readonly PackageXmlFile[]): { bpmn: string; dmns: Array<{ name: string; xml: string; keys: string[] }>; pinned: Map<string, string> } {
  const pinned = new Map<string, string>()
  const outDmns = dmns.map(({ name, xml }) => {
    const doc = onlyRoot(parseXml(xml))
    const suffix = hash(xml)
    const keys = byTag(doc, NS.dmn, 'decision').map((d) => {
      const key = `${d.getAttribute('id')}__${suffix}`
      pinned.set(d.getAttribute('id') as string, key)
      d.setAttribute('id', key)
      return key
    })
    return { name, xml: serializeXml(doc), keys }
  })
  const doc = parseXml(bpmn)
  const repin = (node: Element | undefined) => { const base = node!.textContent!.trim(); if (pinned.has(base)) node!.textContent = pinned.get(base)! }
  for (const s of byTag(doc, NS.flowable, 'string')) if ((s.parentNode as Element).getAttribute('name') === 'decisionTableReferenceKey') repin(s)
  for (const d of byTag(doc, NS.bpmn, 'dataObject')) if (d.getAttribute('id') === 'screeningRule') repin(byTag(d, NS.flowable, 'value')[0])
  return { bpmn: serializeXml(doc), dmns: outDmns, pinned }
}

// The other way: a deployed package as its author wrote it, so it can be corrected and uploaded again (a pinned key is refused there).
const PINNED = new RegExp(`__[0-9a-f]{${HASH_HEX}}$`)
export function unpinDecisions(bpmn: Document, dmns: readonly PackageXmlFile[]): { bpmn: string; dmns: PackageXmlFile[] } {
  const doc = parseXml(serializeXml(bpmn))
  const unpin = (node: Element | undefined) => { if (node) node.textContent = node.textContent!.trim().replace(PINNED, '') }
  for (const s of byTag(doc, NS.flowable, 'string')) if ((s.parentNode as Element).getAttribute('name') === 'decisionTableReferenceKey') unpin(s)
  for (const d of byTag(doc, NS.bpmn, 'dataObject')) if (d.getAttribute('id') === 'screeningRule') unpin(byTag(d, NS.flowable, 'value')[0])
  return { bpmn: serializeXml(doc), dmns: dmns.map(({ name, xml }) => {
    const table = parseXml(xml)
    for (const d of byTag(table, NS.dmn, 'decision')) d.setAttribute('id', d.getAttribute('id')!.replace(PINNED, ''))
    return { name, xml: serializeXml(table) }
  }) }
}

// BPMN first, then the DMN files by name: the order they were uploaded in does not change the name.
export const bundleName = (key: string, files: readonly PackageXmlFile[]): string =>
  `${key}@${hash([...files.filter(isBpmn), ...files.filter((f) => !isBpmn(f)).sort(byName)].map((f) => f.xml).join('\u0000'))}`

export const upload = (name: string, xml: string): FormData => {
  const form = new FormData()
  form.append('file', new Blob([xml], { type: 'text/xml' }), name)
  return form
}

type DetailError = { detail?: unknown; message?: unknown; status?: number }

// gw's detail is "<METHOD> <path> -> <status> <body>": the user gets Flowable's own reason after a sentence of ours, never the path or body.
function reason(e: unknown): string {
  const detail = String((e as DetailError).detail ?? '')
  const body = detail.slice(Math.max(detail.indexOf('{'), 0))
  let text: unknown
  try { const j = JSON.parse(body) as { exception?: unknown; message?: unknown }; text = j.exception ?? j.message } catch {
    // The body is cut at 300 characters, so the JSON may be incomplete.
    text = /"exception"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(body)?.[1] ?? /"message"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(body)?.[1]
  }
  const status = / -> (\d{3})\b/.exec(detail)?.[1]
  const out = typeof text === 'string' && text.trim() ? text.trim() : status ? `lỗi HTTP ${status}` : 'không có câu trả lời'
  return out.length > 100 ? `${out.slice(0, 99)}…` : out
}

// Flowable answering 400/409 refused the package itself (422, the uploader's to fix); anything else is the platform's.
async function platform<T>(message: string, call: () => Promise<T>): Promise<T> {
  try { return await call() } catch (e) {
    const refused = /^\S+ \S+ -> (400|409)\b/.test(String((e as DetailError).detail ?? ''))
    const said = refused ? 'Hệ thống không nhận quy trình này, hãy sửa quy trình rồi thử lại' : 'Hệ thống chưa nhận được quy trình, hãy thử lại sau ít phút'
    throw Object.assign(new HttpError(refused ? 422 : 502, `${said}. Chi tiết kỹ thuật: ${message}: ${reason(e)}`), { detail: (e as DetailError).detail ?? String((e as DetailError).message ?? e) })
  }
}

// The checks that need no platform: exactly one BPMN, only DMN otherwise, no try-out file name.
export function checkPackageFiles(files: readonly PackageXmlFile[]): { bpmn: PackageXmlFile; dmns: PackageXmlFile[] } {
  const bpmn = files.filter(isBpmn)
  const dmns = files.filter((f) => f.name.endsWith('.dmn'))
  if (bpmn.length !== 1 || bpmn.length + dmns.length !== files.length) {
    throw new HttpError(400, 'Gói quy trình cần đúng một tệp .bpmn20.xml và các tệp .dmn của nó')
  }
  // The prefix of the try-out tables the startup cleanup deletes: a real file must never carry it.
  if (files.some((f) => /^nhap_/i.test(f.name))) throw new HttpError(400, 'Tên tệp không được bắt đầu bằng "nhap_": tên này dành cho bản chạy thử')
  return { bpmn: bpmn[0], dmns }
}

// The enabled plugins, read only when the file names a plugin topic (anything else cannot need them; an escaped spelling gets none and is refused).
export const pluginsFor = async (gw: GwCall, svc: string, xml: string): Promise<Map<string, PluginManifest>> => xml.includes('plugin.') ? enabledPlugins({ gw, bffToken: async () => svc }) as Promise<Map<string, PluginManifest>> : new Map<string, PluginManifest>()

// plugins: topic -> manifest of the enabled plugins; read from the platform when the caller has not.
export async function deployPackage(gw: GwCall, svc: string, files: readonly PackageXmlFile[], sources: SourceRegistry, plugins?: Map<string, PluginManifest>, studioDeployment?: string): Promise<DeployPackageResult> {
  const { bpmn: bpmnFile, dmns: dmnFiles } = checkPackageFiles(files)
  const { key } = validatePackage({ bpmn: bpmnFile.xml, dmns: dmnFiles.map((f) => f.xml) }, sources, undefined, plugins ?? await pluginsFor(gw, svc, bpmnFile.xml))
  if (isStudioKey(key) !== !!studioDeployment) throw new HttpError(400, 'Mã quy trình không đúng loại ứng dụng.')
  const out = pinDecisions(bpmnFile.xml, dmnFiles)
  // Decide for every file before uploading any. A file is all-or-nothing: uploading one whose keys partly exist
  // would add a version to an existing pinned key, which running instances would then pick up.
  const pending: Array<{ name: string; xml: string; keys: string[] }> = []
  for (const d of out.dmns) {
    const present: boolean[] = []
    for (const k of d.keys) {
      const found = await platform('không kiểm tra được tệp DMN',
        () => gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(k)}`) as Promise<{ total: number }>)
      present.push(found.total > 0)
    }
    if (present.every(Boolean)) continue
    if (present.some(Boolean)) {
      throw new HttpError(409, `Tệp ${d.name}: một số bảng quy tắc đã có trong hệ thống, số khác chưa có, nên không nạp được. Hãy đổi mã các bảng trong tệp rồi thử lại`)
    }
    pending.push(d)
  }
  let uploaded = 0
  for (const d of pending) {
    await platform(`${uploaded ? 'Một phần DMN đã được nạp; ' : ''}Flowable từ chối tệp ${d.name}`,
      () => gw(svc, '/workflow-dmn/dmn-repository/deployments', { method: 'POST', form: upload(d.name, d.xml) }))
    uploaded++
  }
  // The pinned decisions stay if the BPMN fails; they are unused until a BPMN references them and harmless.
  const dep = await platform(`${uploaded ? 'DMN đã được nạp nhưng ' : ''}Flowable từ chối BPMN`,
    () => gw(svc, `/workflow/repository/deployments?deploymentName=${enc(studioDeployment ?? bundleName(key, files))}`,
      { method: 'POST', form: upload(bpmnFile.name, out.bpmn) }) as Promise<{ id: string }>)
  return { key, deploymentId: dep.id, decisions: [...out.pinned.values()] }
}

// The same package uploaded again (a pack installed twice) must not add a version. Only the latest counts, so going
// back to an older package still deploys.
export async function latestIsSame(gw: GwCall, svc: string, files: readonly PackageXmlFile[]): Promise<UnchangedPackageResult | null> {
  const { bpmn } = checkPackageFiles(files)
  const key = byTag(parseXml(bpmn.xml), NS.bpmn, 'process')[0]?.getAttribute('id') as string
  const latest = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`) as FlowablePage<FlowableProcessDefinition>).data?.[0]
  if (!latest?.deploymentId) return null
  const dep = await gw(svc, `/workflow/repository/deployments/${enc(latest.deploymentId)}`) as { id: string; name: string }
  return dep.name === bundleName(key, files) ? { key, deploymentId: dep.id, unchanged: true } : null
}

// Bundled processes (app/processes/<key>.bpmn20.xml + <key>.*.dmn) are deployed when their content is new to the
// platform; a version an administrator uploaded later is left alone until the bundle itself changes.
// A package that is wrong (4xx, including Flowable refusing it) is logged and skipped so the others still deploy;
// a platform outage (5xx, network, gateway 403/404) is rethrown.
export async function deployBundled(gw: GwCall, svc: string, dir: string, sources: SourceRegistry, log: { info: LogFn; warn: LogFn; error: LogFn }): Promise<void> {
  const names = readdirSync(dir).sort()
  for (const file of names.filter((f) => f.endsWith('.bpmn20.xml'))) {
    const key = file.slice(0, -'.bpmn20.xml'.length)
    try {
      const files = [file, ...names.filter((f) => f.startsWith(`${key}.`) && f.endsWith('.dmn')).sort()]
        .map((name) => ({ name, xml: readFileSync(join(dir, name), 'utf8') }))
      // deployPackage names the deployment after the process id; the check below must look for the same name.
      const id = byTag(parseXml(files[0].xml), NS.bpmn, 'process')[0]?.getAttribute('id')
      if (id !== key) throw new HttpError(400, `Tệp ${file} phải mang tên của quy trình "${id ?? ''}" (${id ?? ''}.bpmn20.xml)`)
      const name = bundleName(key, files)
      const existing = await platform('không kiểm tra được bản đã có',
        () => gw(svc, `/workflow/repository/deployments?name=${enc(name)}`) as Promise<{ total: number }>)
      if (existing.total > 0) continue
      // An update must not open again what an administrator stopped.
      const before = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`) as FlowablePage<FlowableProcessDefinition>).data?.[0]
      // A bundled process never uses a plugin.
      await deployPackage(gw, svc, files, sources, new Map())
      if (before?.suspended) await setVersions(gw, svc, key, false)
      log.info({ key, bundle: name }, 'bundled process deployed')
    } catch (err) {
      if (!((err as DetailError).status! < 500)) throw err
      // A template that writes into a source this install has not set up (the Node-RED demo's) waits for it; not an error.
      const waiting = (err as Error).message.split('; ').every((m) => /chưa đăng ký trong api\.nguon_du_lieu$/.test(m))
      log[waiting ? 'warn' : 'error']({ err: waiting ? (err as Error).message : err, detail: (err as DetailError).detail, key }, waiting ? 'bundled process waits for its data source' : 'bundled process not deployed')
    }
  }
}

// The body check both upload routes share.
export function uploadedFiles(body: unknown): UploadedFile[] {
  const files = (body as { files?: unknown } | null | undefined)?.files
  if (!Array.isArray(files) || !files.length || files.length > 10 || !files.every((f) => typeof f?.name === 'string' && typeof f?.content === 'string' && FILE_NAME.test(f.name))) {
    throw new HttpError(400, 'Gửi 1 tệp .bpmn20.xml và tối đa 9 tệp .dmn')
  }
  return files as UploadedFile[]
}

// The platform's own processes (processes/he-thong/, SYSTEM_PROCESSES) are deployed in every mode and never through
// validatePackage, which keeps their worker topic and their data-named group out of uploaded processes. A content already
// on the platform is skipped, as for the bundled ones.
export async function deploySystem(gw: GwCall, svc: string, dir: string, log: { info: LogFn }): Promise<void> {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.bpmn20.xml')).sort()) {
    const key = file.slice(0, -'.bpmn20.xml'.length)
    if (!SYSTEM_PROCESSES.has(key)) throw new Error(`${file} is not a system process`)
    const files = [{ name: file, xml: readFileSync(join(dir, file), 'utf8') }]
    const name = bundleName(key, files)
    const existing = await gw(svc, `/workflow/repository/deployments?name=${enc(name)}`) as { total: number }
    if (existing.total > 0) continue
    await gw(svc, `/workflow/repository/deployments?deploymentName=${enc(name)}`, { method: 'POST', form: upload(file, files[0].xml) })
    log.info({ key, bundle: name }, 'system process deployed')
  }
}

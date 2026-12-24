// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pinDecisions, deployPackage, deployBundled, deploySystem, bundleName } from '../deploy.ts'
import { parseXml, byTag, NS, dataObjects } from '../bpmn.ts'
import type { GwCall, LogFn } from '../types.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'

const BPMN = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="thu-nghiem" isExecutable="true">
    <dataObject id="screeningRule" name="screeningRule"><extensionElements><flowable:value>thu_dieuKien</flowable:value></extensionElements></dataObject>
    <startEvent id="s"/><sequenceFlow id="f1" sourceRef="s" targetRef="r"/>
    <serviceTask id="r" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>thu_dieuKien</flowable:string></flowable:field></extensionElements></serviceTask>
    <sequenceFlow id="f2" sourceRef="r" targetRef="e"/><endEvent id="e"/>
  </process>
</definitions>`
const DMN = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d" name="d" namespace="x">
  <decision id="thu_dieuKien" name="d"><decisionTable id="t" hitPolicy="COLLECT">
    <input id="i"><inputExpression id="e" typeRef="string"><text>initiator</text></inputExpression></input>
    <output id="o" name="reason" typeRef="string"/>
    <rule id="r"><inputEntry id="a"><text>== "x"</text></inputEntry><outputEntry id="b"><text>"Bị chặn"</text></outputEntry></rule>
  </decisionTable></decision>
</definitions>`

test('decision keys get a content-hash suffix everywhere the BPMN names them', () => {
  const out = pinDecisions(BPMN, [{ name: 'thu.dmn', xml: DMN }])
  const pinned = out.pinned.get('thu_dieuKien')!
  assert.match(pinned, /^thu_dieuKien__[0-9a-f]{32}$/)
  assert.deepEqual(out.dmns[0].keys, [pinned])
  const doc = parseXml(out.bpmn)
  assert.equal(byTag(doc, NS.flowable, 'string')[0].textContent, pinned)
  assert.equal(dataObjects(doc).screeningRule, pinned)
  assert.equal(pinDecisions(BPMN, [{ name: 'thu.dmn', xml: DMN }]).pinned.get('thu_dieuKien'), pinned, 'same content, same key')
  assert.notEqual(pinDecisions(BPMN, [{ name: 'thu.dmn', xml: DMN.replace('Bị chặn', 'Khác') }]).pinned.get('thu_dieuKien'), pinned)
})

test('a DMN goes to Flowable without the comments before its root element', () => {
  const xml = pinDecisions(BPMN, [{ name: 'thu.dmn', xml: DMN.replace('?>\n', '?>\n<!-- license header -->\n') }]).dmns[0].xml
  assert.match(xml, /^<definitions /)
  assert.match(pinDecisions(BPMN, [{ name: 'thu.dmn', xml: DMN.replace('<decision ', '<!-- kept --><decision ') }]).dmns[0].xml, /<!-- kept -->/)
})

test('deploy sends DMN first, skips a DMN already deployed, then the BPMN under a content name', async () => {
  const calls: Array<[string, string]> = []
  const gw: GwCall = async (_svc, path, opts = {}) => {
    calls.push([opts.method ?? 'GET', path])
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: calls.filter((c) => c[1].includes('dmn-repository/deployments')).length }
    return { id: 'dep-1' }
  }
  const first = await deployPackage(gw, 'svc', [{ name: 'thu-nghiem.bpmn20.xml', xml: BPMN }, { name: 'thu-nghiem.dieu-kien.dmn', xml: DMN }], SOURCES)
  assert.equal(first.key, 'thu-nghiem')
  const order = calls.filter(([m]) => m === 'POST').map(([, p]) => p.split('?')[0])
  assert.deepEqual(order, ['/workflow-dmn/dmn-repository/deployments', '/workflow/repository/deployments'])
  assert.match(calls.find(([, p]) => p.startsWith('/workflow/repository/deployments'))![1], /deploymentName=thu-nghiem%40[0-9a-f]{32}$/)
  // The mock answers the decisions query from the call log, so the log is kept and only the second run is checked.
  const seen = calls.length
  await deployPackage(gw, 'svc', [{ name: 'thu-nghiem.bpmn20.xml', xml: BPMN }, { name: 'thu-nghiem.dieu-kien.dmn', xml: DMN }], SOURCES)
  assert.equal(calls.slice(seen).some(([m, p]) => m === 'POST' && p.includes('dmn-repository/deployments')), false, 'already deployed')
})

test('a BPMN failure after the DMN went up says so', async () => {
  const gw: GwCall = async (_svc, path, opts = {}) => {
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: 0 }
    if (opts.method === 'POST' && path.startsWith('/workflow/')) throw Object.assign(new Error('boom'), { detail: 'POST -> 400' })
    return { id: 'x' }
  }
  await assert.rejects(deployPackage(gw, 'svc', [{ name: 'a.bpmn20.xml', xml: BPMN }, { name: 'a.dmn', xml: DMN }], SOURCES), (e: unknown) => (e as { status?: number }).status === 502 && /DMN đã được nạp/.test((e as Error).message))
})

test('a package needs exactly one BPMN', async () => {
  await assert.rejects(deployPackage(async () => ({}), 'svc', [{ name: 'a.dmn', xml: DMN }], SOURCES), (e: unknown) => (e as { status?: number }).status === 400)
})

type FakeFlowable = {
  stopped?: Set<string>
  deps: string[]
  decisions: Map<string, number>
  posts: string[]
  failDmn?: string
  failBpmn?: string
  failGet?: number
  gw: GwCall
}

// A fake Flowable: BPMN deployments by name, decisions by key (each upload adds a version).
const fake = (): FakeFlowable => {
  const s = { deps: [], decisions: new Map(), posts: [] } as unknown as FakeFlowable
  s.gw = async (_t, path, opts: GwOptions = {}) => {
    const u = new URL(`http://x${path}`)
    const at = (i: number) => ({ id: `thu-nghiem:${i + 1}:a`, version: i + 1, suspended: s.stopped?.has(`thu-nghiem:${i + 1}:a`) ?? false })
    if (opts.method === 'PUT') { s.stopped!.add(decodeURIComponent(u.pathname.split('/').at(-1)!)); return {} }
    if (opts.method === 'POST') {
      const file = (opts.form as FormData).get('file') as File
      const xml = await file.text()
      if (u.pathname.startsWith('/workflow-dmn/')) {
        if (s.failDmn) throw Object.assign(new Error('x'), { status: 502, detail: s.failDmn })
        for (const [, k] of xml.matchAll(/<decision id="([^"]+)"/g)) s.decisions.set(k, (s.decisions.get(k) ?? 0) + 1)
      } else if (s.failBpmn) throw Object.assign(new Error('x'), { status: 502, detail: s.failBpmn })
      else s.deps.push(u.searchParams.get('deploymentName')!)
      s.posts.push(`${u.pathname} ${file.name}`)
      return { id: 'dep' }
    }
    if (s.failGet) throw Object.assign(new Error('x'), { status: s.failGet, detail: `GET ${path} -> ${s.failGet} {}` })
    if (u.pathname.endsWith('/decisions')) return { total: s.decisions.has(u.searchParams.get('key')!) ? 1 : 0 }
    if (u.pathname.endsWith('/process-definitions')) return { data: s.deps.map((_, i) => at(i)).reverse().filter((d) => u.searchParams.get('latest') !== 'true' || d.id === at(s.deps.length - 1).id).filter((d) => u.searchParams.get('suspended') !== 'false' || !d.suspended) }
    if (u.pathname.includes('/process-definitions/')) return { suspended: s.stopped?.has(decodeURIComponent(u.pathname.split('/').at(-1)!)) ?? false }
    if (u.pathname.endsWith('/deployments')) return { total: s.deps.filter((n) => n === u.searchParams.get('name')).length }
    throw new Error(`unexpected ${path}`)
  }
  return s
}
const TWO = DMN.replace('<decision id="thu_dieuKien"', '<decision id="moi_a" name="a"><decisionTable id="t0" hitPolicy="COLLECT"><input id="i0"><inputExpression id="e0" typeRef="string"><text>initiator</text></inputExpression></input><output id="o0" name="ra" typeRef="string"/></decisionTable></decision>\n  <decision id="thu_dieuKien"')
const twoFiles = [{ name: 'thu-nghiem.bpmn20.xml', xml: BPMN }, { name: 'thu-nghiem.hai.dmn', xml: TWO }]
const twoKeys = pinDecisions(BPMN, [twoFiles[1]]).dmns[0].keys
const isDmnPost = (p: string) => p.startsWith('/workflow-dmn/')

test('every decision of a DMN file is checked: none present uploads, all present skips', async () => {
  assert.equal(twoKeys.length, 2)
  const none = fake()
  await deployPackage(none.gw, 'svc', twoFiles, SOURCES)
  assert.equal(none.posts.filter(isDmnPost).length, 1)
  assert.deepEqual([...none.decisions.values()], [1, 1])
  const both = fake()
  for (const k of twoKeys) both.decisions.set(k, 1)
  await deployPackage(both.gw, 'svc', twoFiles, SOURCES)
  assert.equal(both.posts.filter(isDmnPost).length, 0)
  assert.equal(both.deps.length, 1)
})

test('a DMN file whose decisions are only partly present is refused before anything is uploaded', async () => {
  for (const present of twoKeys) {
    const s = fake()
    s.decisions.set(present, 1)
    await assert.rejects(deployPackage(s.gw, 'svc', twoFiles, SOURCES), (e: unknown) => (e as { status?: number }).status === 409 && /bảng quy tắc/.test((e as Error).message))
    assert.deepEqual(s.posts, [])
    assert.equal(s.decisions.get(present), 1, 'no new version of an existing key')
  }
})

const BODY = '{"message":"Bad request","exception":"Could not parse BPMN: problem at line 3"}'
test('platform errors reach the user as a short reason; the full detail stays for the log', async () => {
  const s = fake()
  s.failBpmn = `POST /workflow/repository/deployments?deploymentName=thu-nghiem%40abc -> 400 ${BODY}`
  const e = await deployPackage(s.gw, 'svc', twoFiles, SOURCES).catch((x) => x)
  assert.equal(e.status, 422, 'Flowable refusing the package is not an outage')
  assert.match(e.message, /DMN đã được nạp/)
  assert.match(e.message, /Could not parse BPMN: problem at line 3/)
  assert.doesNotMatch(e.message, /\/workflow|deploymentName|\{|"message"/)
  assert.equal(e.detail, s.failBpmn)
  assert.ok(e.message.length < 250)
  // Nothing uploaded in this call: the message must not claim it.
  const again = await deployPackage(s.gw, 'svc', twoFiles, SOURCES).catch((x) => x)
  assert.equal(again.status, 422)
  assert.doesNotMatch(again.message, /DMN đã được nạp/)
  // A long reason is capped.
  s.failBpmn = `POST /workflow/x -> 400 {"exception":"${'y'.repeat(400)}"}`
  assert.ok((await deployPackage(s.gw, 'svc', twoFiles, SOURCES).catch((x) => x)).message.length < 250)
})

test('a DMN upload failure gets a short reason too', async () => {
  const s = fake()
  s.failDmn = `POST /workflow-dmn/dmn-repository/deployments -> 400 {"message":"Bad request","exception":"DMN is invalid"}`
  const e = await deployPackage(s.gw, 'svc', twoFiles, SOURCES).catch((x) => x)
  assert.equal(e.status, 422)
  assert.match(e.message, /DMN is invalid/)
  assert.doesNotMatch(e.message, /\/workflow|\{|DMN đã được nạp/)
  assert.equal(e.detail, s.failDmn)
  assert.deepEqual(s.posts, [])
  const q = fake()
  q.failGet = 404
  const qe = await deployPackage(q.gw, 'svc', twoFiles, SOURCES).catch((x) => x)
  assert.equal(qe.status, 502)
  assert.doesNotMatch(qe.message, /\/workflow/)
  assert.match(qe.detail, /^GET \/workflow-dmn\//)
})

test('the bundle name ignores DMN order and has a 128-bit suffix', () => {
  const p = { name: 'p.bpmn20.xml', xml: BPMN }
  const a = { name: 'a.dmn', xml: DMN }
  const b = { name: 'b.dmn', xml: DMN.replace('Bị chặn', 'Khác') }
  assert.match(bundleName('k', [p, a, b]), /^k@[0-9a-f]{32}$/)
  assert.equal(bundleName('k', [p, a, b]), bundleName('k', [p, b, a]))
  assert.equal(bundleName('k', [p, a, b]), bundleName('k', [b, a, p]))
  assert.notEqual(bundleName('k', [p, a, b]), bundleName('k', [p, a]))
})

const bundleDir = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-test-'))
  for (const [name, xml] of Object.entries(files)) writeFileSync(join(dir, name), xml)
  return dir
}
type LogEntry = [Record<string, unknown> & { key?: string; err?: { status?: number; message?: string } }, string | undefined]
type RecorderLog = { infos: LogEntry[]; errors: LogEntry[]; warns: LogEntry[]; info: LogFn; error: LogFn; warn: LogFn }
const recorder = (): RecorderLog => {
  const l = { infos: [], errors: [], warns: [] } as unknown as RecorderLog
  l.info = (o, m) => l.infos.push([o as LogEntry[0], m])
  l.error = (o, m) => l.errors.push([o as LogEntry[0], m])
  l.warn = (o, m) => l.warns.push([o as LogEntry[0], m])
  return l
}

test('the supplier registration template waits for its data source with a warning, not an error, and deploys nothing', async () => {
  const dir = fileURLToPath(new URL('../../../processes/doanh-nghiep', import.meta.url))
  const only = bundleDir({ 'dang-ky-nha-cung-cap.bpmn20.xml': readFileSync(join(dir, 'dang-ky-nha-cung-cap.bpmn20.xml'), 'utf8') })
  try {
    const s = fake()
    const log = recorder()
    await deployBundled(s.gw, 'svc', only, SOURCES, log)
    assert.deepEqual([s.posts, log.errors.length, log.warns.length], [[], 0, 1])
    assert.equal(log.warns[0][1], 'bundled process waits for its data source')
  } finally { rmSync(only, { recursive: true }) }
})

test('a bad bundled package is logged and skipped; the ones after it still deploy', async () => {
  const bad = BPMN.replace('thu-nghiem', 'a-hong').replace('<startEvent id="s"/>', '<startEvent id="s"/><scriptTask id="x"/>')
  const dir = bundleDir({ 'a-hong.bpmn20.xml': bad, 'a-hong.dieu-kien.dmn': DMN, 'thu-nghiem.bpmn20.xml': BPMN, 'thu-nghiem.dieu-kien.dmn': DMN })
  try {
    const s = fake()
    const log = recorder()
    await deployBundled(s.gw, 'svc', dir, SOURCES, log)
    assert.equal(s.deps.length, 1)
    assert.match(s.deps[0], /^thu-nghiem@[0-9a-f]{32}$/)
    assert.equal(log.errors.length, 1)
    assert.equal(log.errors[0][1], 'bundled process not deployed')
    assert.equal(log.errors[0][0].key, 'a-hong')
    assert.equal(log.errors[0][0].err!.status, 400)
  } finally { rmSync(dir, { recursive: true }) }
})

test('an update of a bundled process an administrator stopped does not open it again', async () => {
  const at = (bpmn: string) => bundleDir({ 'thu-nghiem.bpmn20.xml': bpmn, 'thu-nghiem.dieu-kien.dmn': DMN })
  const s = fake(), dirs = [at(BPMN), at(BPMN.replace('id="f1"', 'id="f9"')), at(BPMN.replace('id="f1"', 'id="f8"'))]
  try {
    await deployBundled(s.gw, 'svc', dirs[0]!, SOURCES, recorder())
    s.stopped = new Set(['thu-nghiem:1:a'])
    await deployBundled(s.gw, 'svc', dirs[1]!, SOURCES, recorder())
    assert.deepEqual([s.deps.length, [...s.stopped]], [2, ['thu-nghiem:1:a', 'thu-nghiem:2:a']])
    s.stopped = new Set()
    await deployBundled(s.gw, 'svc', dirs[2]!, SOURCES, recorder())
    assert.deepEqual([s.deps.length, s.stopped.size], [3, 0], 'one that is open stays open')
  } finally { for (const d of dirs) rmSync(d, { recursive: true }) }
})

test('transient platform errors in deployBundled are rethrown', async () => {
  const dir = bundleDir({ 'thu-nghiem.bpmn20.xml': BPMN, 'thu-nghiem.dieu-kien.dmn': DMN })
  try {
    const down = fake()
    down.failGet = 502
    await assert.rejects(deployBundled(down.gw, 'svc', dir, SOURCES, recorder()), (e: unknown) => (e as { status?: number }).status === 502)
    const net = async () => { throw new TypeError('fetch failed') }
    await assert.rejects(deployBundled(net, 'svc', dir, SOURCES, recorder()), (e: unknown) => (e as { status?: number; detail?: string }).status === 502 && /fetch failed/.test((e as { detail: string }).detail))
    // A 403/404 from the gateway while checking the bundle name is the platform's problem, not the package's.
    const gate: GwCall = async (_svc, path) => { throw Object.assign(new Error('x'), { status: 404, detail: `GET ${path} -> 404 ` }) }
    await assert.rejects(deployBundled(gate, 'svc', dir, SOURCES, recorder()), (e: unknown) => (e as { status?: number }).status === 502)
    const upload = fake()
    upload.failBpmn = 'POST /workflow/repository/deployments -> 500 {}'
    await assert.rejects(deployBundled(upload.gw, 'svc', dir, SOURCES, recorder()), (e: unknown) => (e as { status?: number }).status === 502)
  } finally { rmSync(dir, { recursive: true }) }
})

test('a bundled file must be named after its process id, or it would redeploy on every start', async () => {
  const dir = bundleDir({ 'thu.bpmn20.xml': BPMN, 'thu.dieu-kien.dmn': DMN })
  try {
    const s = fake()
    const log = recorder()
    await deployBundled(s.gw, 'svc', dir, SOURCES, log)
    await deployBundled(s.gw, 'svc', dir, SOURCES, log)
    assert.deepEqual(s.posts, [])
    assert.equal(log.errors.length, 2)
    assert.equal(log.errors[0][0].key, 'thu')
    assert.match(log.errors[0][0].err!.message!, /thu-nghiem/)
  } finally { rmSync(dir, { recursive: true }) }
  const ok = bundleDir({ 'thu-nghiem.bpmn20.xml': BPMN, 'thu-nghiem.dieu-kien.dmn': DMN })
  try {
    const s = fake()
    const log = recorder()
    await deployBundled(s.gw, 'svc', ok, SOURCES, log)
    await deployBundled(s.gw, 'svc', ok, SOURCES, log)
    assert.equal(s.deps.length, 1, 'the second start finds its own deployment')
    assert.equal(log.infos.length, 1)
  } finally { rmSync(ok, { recursive: true }) }
})

test('a bundled package that Flowable itself refuses is logged and skipped, not retried as an outage', async () => {
  const dir = bundleDir({ 'thu-nghiem.bpmn20.xml': BPMN, 'thu-nghiem.dieu-kien.dmn': DMN })
  try {
    const s = fake()
    s.failBpmn = `POST /workflow/repository/deployments -> 400 ${BODY}`
    const log = recorder()
    await deployBundled(s.gw, 'svc', dir, SOURCES, log)
    assert.equal(log.errors.length, 1)
    assert.equal(log.errors[0][0].err!.status, 422)
  } finally { rmSync(dir, { recursive: true }) }
})

test('a file named nhap_ is refused before anything reaches the platform: the startup cleanup deletes by that prefix', async () => {
  const gw: GwCall = async (_s, path) => { throw new Error(`Unexpected ${path}`) }
  await assert.rejects(deployPackage(gw, 'svc', [{ name: 'thu-nghiem.bpmn20.xml', xml: BPMN }, { name: 'nhap_kho.dmn', xml: DMN }], SOURCES), (e: unknown) => (e as { status?: number }).status === 400 && /nhap_/.test((e as Error).message))
})

test('the nhap_ file name is refused whatever its case', async () => {
  const gw: GwCall = async (_s, path) => { throw new Error(`Unexpected ${path}`) }
  for (const name of ['Nhap_kho.dmn', 'NHAP_x.dmn']) {
    await assert.rejects(deployPackage(gw, 'svc', [{ name: 'thu-nghiem.bpmn20.xml', xml: BPMN }, { name, xml: DMN }], SOURCES), (e: unknown) => (e as { status?: number }).status === 400 && /không được bắt đầu bằng "nhap_"/.test((e as Error).message))
  }
})

import { FILE_NAME } from '../deploy.ts'
test('FILE_NAME accepts bpmn/dmn names only', () => {
  assert.ok(FILE_NAME.test('a.bpmn20.xml') && FILE_NAME.test('a.b.dmn'))
  assert.ok(!FILE_NAME.test('a/b.dmn') && !FILE_NAME.test('a.txt'))
})

test('uploadedFiles refuses bad bodies and returns good ones', async () => {
  const { uploadedFiles } = await import('../deploy.ts')
  const ok = { name: 'a.bpmn20.xml', content: 'x' }
  const refusal = { status: 400, message: 'Gửi 1 tệp .bpmn20.xml và tối đa 9 tệp .dmn' }
  for (const files of [Array(11).fill(ok), [{ name: 'a.txt', content: 'x' }], [{ name: 'a.dmn', content: 5 }]]) assert.throws(() => uploadedFiles({ files }), refusal)
  assert.deepEqual(uploadedFiles({ files: [ok] }), [ok])
})

test('the system process deploys from its folder without package checks, once per content; nothing else deploys that way', async () => {
  const dir = fileURLToPath(new URL('../../../processes/he-thong/', import.meta.url)) // .pathname is /C:/... on Windows
  let deployed = 0
  const posts: string[] = []
  const gw: GwCall = async (_svc, path, opts = {}) => {
    if (opts.method === 'POST') { posts.push(path); deployed++; return { id: 'dep-1' } }
    if (path.startsWith('/workflow/repository/deployments?name=')) return { total: deployed }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const log = { info() {} }
  await deploySystem(gw, 'svc', dir, log)
  await deploySystem(gw, 'svc', dir, log)
  assert.equal(posts.length, 1, 'the same content is not deployed twice')
  assert.match(posts[0], /^\/workflow\/repository\/deployments\?deploymentName=xac-nhan-lien-thong%40[0-9a-f]{32}$/)
  const other = mkdtempSync(join(tmpdir(), 'system-test-'))
  try {
    writeFileSync(join(other, 'mua-sam.bpmn20.xml'), '<definitions/>')
    await assert.rejects(deploySystem(gw, 'svc', other, log), /mua-sam\.bpmn20\.xml is not a system process/)
  } finally {
    rmSync(other, { recursive: true, force: true })
  }
})

test('a bundled process never gets plugins: one with a plugin topic is skipped, and an upload checks only enabled ones', async () => {
  const withPlugin = BPMN.replace('<startEvent id="s"/>', '<startEvent id="s"/><serviceTask id="px" flowable:type="external-worker" flowable:topic="plugin.mst-check.v1"/>')
    .replace('<dataObject id="screeningRule"', '<dataObject id="plugin_px" name="plugin_px"><extensionElements><flowable:value>{"plugin":"mst-check","major":1,"config":{},"inputs":{}}</flowable:value></extensionElements></dataObject><dataObject id="screeningRule"')
  const dir = bundleDir({ 'thu-nghiem.bpmn20.xml': withPlugin, 'thu-nghiem.dieu-kien.dmn': DMN })
  try {
    const s = fake()
    const log = recorder()
    await deployBundled(s.gw, 'svc', dir, SOURCES, log)
    assert.deepEqual([s.deps.length, log.errors.length], [0, 1])
    assert.match(log.errors[0][0].err!.message!, /chưa được cài hoặc đang tắt/)
  } finally { rmSync(dir, { recursive: true }) }
  await assert.rejects(deployPackage(fake().gw, 'svc', [{ name: 'thu-nghiem.bpmn20.xml', xml: withPlugin }, { name: 'a.dmn', xml: DMN }], SOURCES, new Map()), /chưa được cài hoặc đang tắt/)
})

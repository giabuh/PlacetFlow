#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Catalog author tool: keygen | build | sign | verify | bundle (spec §6). Node stdlib only.
import { spawnSync } from 'node:child_process'
import { createHash, createPrivateKey, generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { checkManifest } from '../app/server/plugins/manifest.ts'
import { parseIndex } from '../app/server/plugins/catalog-index.ts'
import { keyIdOf, parseTrustedKeys, rawPublic, signIndex, verifyIndex } from '../app/server/plugins/signing.ts'
import type { CatalogEntry, CatalogRevocation, CatalogTrust, PluginAuthor, PluginManifest } from '../app/server/plugins/types.ts'

type CatalogMeta = { name?: string; author?: PluginAuthor; trust?: CatalogTrust }

const MAX_BUNDLE = 4 * 1024 * 1024
const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex')
const die: (lines: string | string[]) => never = (lines) => { for (const l of ([] as string[]).concat(lines)) console.error(l); process.exit(1) }
const names = (d: string): string[] => readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()

function keygen(dir?: string): void {
  if (!dir) die('Cách dùng: plugin-ky keygen <thư mục>')
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const raw = rawPublic(publicKey)
  const id = keyIdOf(raw)
  mkdirSync(dir, { recursive: true })
  const top = spawnSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' })
  if (top.status === 0) die(`Không tạo khoá riêng bên trong kho mã (${top.stdout.trim()}); hãy chọn thư mục ngoài kho`)
  writeFileSync(join(dir, `${id}.key`), privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' })
  console.log(`PLUGIN_TRUSTED_KEYS=${id}:${raw.toString('base64')}`)
}

function build(dir?: string): void {
  if (!dir || !existsSync(join(dir, 'plugins'))) die('Cách dùng: plugin-ky build <thư mục danh mục có plugins/>')
  const meta: CatalogMeta = existsSync(join(dir, 'catalog.json')) ? JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8')) as CatalogMeta : {}
  const old = existsSync(join(dir, 'index.json')) ? (parseIndex(readFileSync(join(dir, 'index.json'))).index?.plugins ?? []) : []
  const revoked: CatalogRevocation[] = existsSync(join(dir, 'revoked.json')) ? JSON.parse(readFileSync(join(dir, 'revoked.json'), 'utf8')) as CatalogRevocation[] : []
  const now = new Date()
  const problems: string[] = []
  const plugins: CatalogEntry[] = []
  for (const id of names(join(dir, 'plugins'))) for (const ver of names(join(dir, 'plugins', id))) {
    const rel = `plugins/${id}/${ver}/plugin.json`
    let bytes: Buffer, json: PluginManifest
    try { bytes = readFileSync(join(dir, rel)); json = JSON.parse(bytes.toString('utf8')) as PluginManifest } catch { problems.push(`${rel}: không đọc được hoặc không phải JSON`); continue }
    const { problems: p } = checkManifest(json)
    p.forEach((x) => problems.push(`${rel}: ${x}`))
    if (json.id !== id || json.version !== ver) problems.push(`${rel}: id và version trong tệp phải khớp tên thư mục`)
    const hash = sha(bytes)
    const prev = old.find((o) => o.id === id && o.version === ver && o.sha256 === hash)
    plugins.push({
      id, version: ver, title: json.title, ...(json.description ? { description: json.description } : {}),
      author: meta.author ?? { name: 'Không rõ' }, license: json.license, trust: meta.trust ?? 'cong-dong',
      manifest: rel, sha256: hash, publishedAt: prev?.publishedAt ?? now.toISOString(),
    })
  }
  if (problems.length) die(problems)
  const index = {
    schema: 1, name: meta.name ?? 'Danh mục plugin', generatedAt: now.toISOString(),
    expires: new Date(now.getTime() + 365 * 864e5).toISOString(), plugins, revoked,
  }
  const out = Buffer.from(`${JSON.stringify(index, null, 2)}\n`)
  const r = parseIndex(out)
  if (r.problems.length) die(r.problems)
  writeFileSync(join(dir, 'index.json'), out)
  console.log(`Đã ghi index.json: ${plugins.length} plugin, ${revoked.length} mục thu hồi`)
}

function sign(dir?: string, keyFile?: string): void {
  if (!dir || !keyFile) die('Cách dùng: plugin-ky sign <thư mục danh mục> <tệp khoá>')
  if (statSync(keyFile).mode & 0o077) die(`Tệp khoá ${keyFile} phải chỉ chủ sở hữu đọc được (chmod 600)`)
  const bytes = readFileSync(join(dir, 'index.json'))
  const { problems } = parseIndex(bytes)
  if (problems.length) die(problems)
  const pem = readFileSync(keyFile, 'utf8')
  const keyId = keyIdOf(rawPublic(createPrivateKey(pem)))
  writeFileSync(join(dir, 'index.json.sig'), `${signIndex(bytes, pem, keyId)}\n`)
  console.log(`Đã ký index.json bằng khoá ${keyId}`)
}

// The checks the BFF runs on a fetched catalog, offline: signature by a trusted key, index rules, expiry, each local manifest's sha256.
function verify(dir?: string, keys = process.env.PLUGIN_TRUSTED_KEYS): void {
  if (!dir || !keys) die('Cách dùng: plugin-ky verify <thư mục danh mục> <keyId:khoá công khai> (hoặc đặt PLUGIN_TRUSTED_KEYS)')
  const bytes = readFileSync(join(dir, 'index.json'))
  const { keyId } = verifyIndex(bytes, readFileSync(join(dir, 'index.json.sig'), 'utf8'), parseTrustedKeys(keys.replace(/^PLUGIN_TRUSTED_KEYS=/, '')))
  const { index, problems } = parseIndex(bytes)
  if (problems.length) die(problems)
  if (Date.parse(index!.expires) < Date.now()) die('Danh mục đã hết hạn')
  for (const e of index!.plugins) if (!/^https:/i.test(e.manifest) && sha(readFileSync(join(dir, e.manifest))) !== e.sha256) die(`${e.manifest}: sha256 không khớp index.json`)
  console.log(`Danh mục hợp lệ: ký bằng khoá ${keyId}, ${index!.plugins.length} plugin, ${index!.revoked.length} mục thu hồi, hết hạn ${index!.expires}`)
}

function bundle(dir?: string, out?: string): void {
  if (!dir || !out) die('Cách dùng: plugin-ky bundle <thư mục danh mục> <tệp.json>')
  const bytes = readFileSync(join(dir, 'index.json'))
  const { index, problems } = parseIndex(bytes)
  if (problems.length) die(problems)
  const manifests: Record<string, string> = {}
  const base = resolve(dir) + sep
  for (const e of index!.plugins) {
    const p = resolve(dir, e.manifest)
    if (/^https:/i.test(e.manifest) || !p.startsWith(base)) die(`${e.id}@${e.version}: gói ngoại tuyến chỉ chứa manifest nằm trong thư mục danh mục`)
    const text = readFileSync(p)
    if (sha(text) !== e.sha256) die(`${e.manifest}: sha256 không khớp, hãy chạy build lại`)
    manifests[e.manifest] = text.toString('utf8')
  }
  const json = JSON.stringify({ index: bytes.toString('utf8'), signature: readFileSync(join(dir, 'index.json.sig'), 'utf8').trim(), manifests })
  if (Buffer.byteLength(json) > MAX_BUNDLE) die('Gói ngoại tuyến vượt quá 4 MB')
  writeFileSync(out, json)
  console.log(`Đã ghi ${out}: ${Object.keys(manifests).length} manifest`)
}

const [cmd, a, b] = process.argv.slice(2)
const cmds: Record<string, (a?: string, b?: string) => void> = { keygen, build, sign, verify, bundle }
if (!cmds[cmd]) die('Cách dùng: plugin-ky keygen|build|sign|verify|bundle ...')
try { cmds[cmd](a, b) } catch (e) { die(`Lỗi: ${(e as Error).message}`) }

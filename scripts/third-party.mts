#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Writes docs/THIRD_PARTY_NOTICES.md from app/, hub/ and website/ package-lock.json and the images the compose files and Dockerfiles (app, lake, plugins) name.
//   node scripts/third-party.mts           rewrite the file
//   node scripts/third-party.mts --check   exit 1 when the file is not what this script writes (run by CI)
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

type LockPkg = { version: string; license?: string; dev?: boolean }
type PkgInfo = { name: string; version: string; license: string; dev: boolean }

const at = (rel: string): URL => new URL(`../${rel}`, import.meta.url)
const OUT = 'docs/THIRD_PARTY_NOTICES.md'
const UNDECLARED = 'không khai báo'
// Image licences, from each project's own repository. An image missing here is written as UNDECLARED and named on stderr.
const IMAGE_LICENSES: Record<string, string> = {
  'pgvector/pgvector': 'PostgreSQL',
  'quay.io/keycloak/keycloak': 'Apache-2.0',
  'curlimages/curl': 'curl',
  'postgrest/postgrest': 'MIT',
  'flowable/flowable-rest': 'Apache-2.0',
  'chrislusf/seaweedfs': 'Apache-2.0',
  'apache/apisix': 'Apache-2.0',
  'mattermost/mattermost-team-edition': 'MIT (bản Team Edition biên dịch sẵn, dùng nguyên bản; mã nguồn Mattermost theo AGPL-3.0)',
  'nodered/node-red': 'Apache-2.0',
  'ollama/ollama': 'MIT',
  'clamav/clamav': 'GPL-2.0-only (dịch vụ riêng, dùng nguyên bản)',
  debian: 'nhiều giấy phép nguồn mở (image chính thức Debian)',
  node: 'MIT (Node.js; nền Alpine gồm nhiều giấy phép nguồn mở)',
  alpine: 'nhiều giấy phép nguồn mở (image chính thức Alpine: musl MIT, BusyBox GPL-2.0…)',
  python: 'Python-2.0 (Python; nền Debian gồm nhiều giấy phép nguồn mở)',
}
// Plain code-unit order: localeCompare differs between machines, and CI compares the file byte for byte.
const by = <T,>(key: (x: T) => string) => (a: T, b: T): number => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
const read = (rel: string): string => readFileSync(at(rel), 'utf8')

const packages = new Map<string, PkgInfo>()
for (const [path, p] of ['app', 'hub', 'website'].flatMap((dir) => Object.entries((JSON.parse(read(`${dir}/package-lock.json`)) as { packages: Record<string, LockPkg> }).packages))) {
  if (!path || packages.has(`${path.slice(path.lastIndexOf('node_modules/') + 13)}@${p.version}`)) continue
  const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length)
  packages.set(`${name}@${p.version}`, { name, version: p.version, license: p.license ?? UNDECLARED, dev: p.dev === true })
}
// image -> the files that name it; the plugin Dockerfiles are listed as one glob, not 20 paths.
const images = new Map<string, Set<string>>()
const addImage = (ref: string, file: string): void => {
  images.set(ref, (images.get(ref) ?? new Set()).add(file.startsWith('plugins/') ? 'plugins/*/Dockerfile' : file))
}
for (const file of ['docker-compose.yml', 'app/compose.yml', 'app/compose.gpu.yml']) {
  for (const [, ref] of read(file).matchAll(/^\s*image:\s*(\S+)/gm)) addImage(ref, file)
}
const pluginDockerfiles = readdirSync(at('plugins')).map((d) => `plugins/${d}/Dockerfile`).filter((f) => existsSync(at(f))).sort()
for (const dockerfile of ['app/Dockerfile', 'platform/lake/Dockerfile', ...pluginDockerfiles]) {
  for (const [, ref] of read(dockerfile).matchAll(/^FROM\s+(\S+)/gm)) addImage(ref, dockerfile)
}
// Components that are neither npm packages nor compose images: fetched by a Dockerfile or pulled by a model puller.
const OTHER: [string, string, string, string][] = [
  ['DuckDB (CLI)', '2.0.1', 'MIT', 'https://github.com/duckdb/duckdb/releases/tag/v2.0.1 (platform/lake/Dockerfile, SHA-256 pinned)'],
  ['DuckDB extension postgres', '2.0.1', 'MIT', 'https://extensions.duckdb.org (platform/lake/Dockerfile)'],
  ['DuckDB extension httpfs', '2.0.1', 'MIT', 'https://extensions.duckdb.org (platform/lake/Dockerfile)'],
  ['Qwen3 4B Instruct (mô hình ngôn ngữ)', 'thẻ Ollama `qwen3:4b-instruct`', 'Apache-2.0', 'https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507 (qua https://ollama.com/library/qwen3, app/compose.yml ollama-pull)'],
  ['bge-m3 (mô hình nhúng)', 'thẻ Ollama `bge-m3` (latest)', 'MIT', 'https://huggingface.co/BAAI/bge-m3 (qua https://ollama.com/library/bge-m3, app/compose.yml ollama-pull-embed)'],
]
const imageLicense = (ref: string): string => IMAGE_LICENSES[ref.replace(/:[^/:]+$/, '')] ?? UNDECLARED

const all = [...packages.values()]
// Prebuilt binaries of one tool, one package per OS/CPU (npm installs only the one matching the machine): one row per tool, version and licence.
const PLATFORM = /^(.+?)[-/](?:aix|android|darwin|freebsd|linux|linuxmusl|netbsd|openbsd|openharmony|sunos|win32|wasm32|webcontainers)(?:-.*)?$/
const table = (list: PkgInfo[]): string[] => {
  const rows = new Map<string, { name: string; first: string; version: string; license: string; n: number }>()
  for (const p of list) {
    const base = PLATFORM.exec(p.name)?.[1]
    const name = base ? `${base}${p.name.charAt(base.length)}*` : p.name
    const key = `${name}@${p.version}@${p.license}`
    const row = rows.get(key)
    if (row) row.n++
    else rows.set(key, { name, first: p.name, version: p.version, license: p.license, n: 1 })
  }
  return [...rows.values()]
    .map((r) => (r.n > 1 ? { ...r, name: `\`${r.name}\` (${r.n} bản theo hệ điều hành/CPU)` } : { ...r, name: r.first }))
    .toSorted(by((r) => `${r.name.replace(/`/g, '')}@${r.version}`))
    .map((r) => `| ${r.name} | ${r.version} | ${r.license} |`)
}
const counts: [string, number][] = Object.entries(Object.groupBy(all, (p) => p.license)).map(([license, list]) => [license, list!.length])
const text = [
  // REUSE-IgnoreStart
  '<!-- SPDX-License-Identifier: Apache-2.0 -->',
  // REUSE-IgnoreEnd
  '# Giấy phép của thành phần bên thứ ba',
  '',
  '_English: third-party components PlacetFlow uses, with versions and licences (SPDX identifiers), generated by `node scripts/third-party.mts`._',
  '',
  'Tệp do `node scripts/third-party.mts` sinh từ `app/package-lock.json`, `hub/package-lock.json`, `website/package-lock.json`, các tệp compose và Dockerfile (`app/`, `platform/lake/`, `plugins/*/`); đừng sửa tay. CI chạy `node scripts/third-party.mts --check` để tệp luôn khớp với các gói đang dùng.',
  '',
  'Kho mã không chứa mã nguồn của các thành phần này: thư viện cài qua npm khi build, dịch vụ chạy từ image Docker chính thức. Font và icon: [NOTICE](../NOTICE).',
  '',
  '## Dịch vụ chạy từ image Docker',
  '',
  '| Image | Khai báo ở | Giấy phép |',
  '|---|---|---|',
  ...[...images].sort(by(([ref]) => ref)).map(([ref, files]) => `| \`${ref}\` | ${[...files].map((f) => `\`${f}\``).join(', ')} | ${imageLicense(ref)} |`),
  '',
  '## Thành phần khác (không phải image hay gói npm)',
  '',
  '| Thành phần | Phiên bản | Giấy phép | Nguồn |',
  '|---|---|---|---|',
  ...OTHER.map(([n, v, l, o]) => `| ${n} | ${v} | ${l} | ${o} |`),
  '',
  `## Thư viện npm theo giấy phép (${all.length} gói)`,
  '',
  '| Giấy phép | Số gói |',
  '|---|---|',
  ...counts.sort((a, b) => b[1] - a[1] || by<[string, number]>(([license]) => license)(a, b)).map(([license, n]) => `| ${license} | ${n} |`),
  '',
  '## Thư viện dùng khi chạy máy chủ',
  '',
  '`dependencies` trong `app/package.json` và các gói chúng cần.',
  '',
  '| Gói | Phiên bản | Giấy phép |',
  '|---|---|---|',
  ...table(all.filter((p) => !p.dev)),
  '',
  '## Thư viện chỉ dùng khi build',
  '',
  '`devDependencies`: thư viện giao diện được Vite đóng vào bản build (Vue, Vue Flow, keycloak-js, font Be Vietnam Pro…) và công cụ build.',
  '',
  'Gói LGPL-3.0-or-later (libvips trong `@img/sharp-*`, do `wrangler` dùng khi chạy thử hub) và MPL-2.0 (`lightningcss`, do Vite và Tailwind dùng để xử lý CSS) chỉ là công cụ chạy lúc build, dùng nguyên bản: mã của chúng không được đóng vào bản build hay phân phối kèm PlacetFlow, nên không ảnh hưởng giấy phép Apache-2.0 của dự án. Mỗi công cụ có bản biên dịch sẵn cho từng hệ điều hành/CPU được gộp thành một dòng; npm chỉ cài bản hợp với máy.',
  '',
  '| Gói | Phiên bản | Giấy phép |',
  '|---|---|---|',
  ...table(all.filter((p) => p.dev)),
  '',
].join('\n')

const undeclared = [...all.filter((p) => p.license === UNDECLARED).map((p) => p.name), ...[...images.keys()].filter((ref) => imageLicense(ref) === UNDECLARED)]
if (undeclared.length) console.warn(`no licence declared, check by hand: ${undeclared.join(', ')}`)
if (process.argv.includes('--check')) {
  const current = existsSync(at(OUT)) ? read(OUT).replace(/\r\n/g, '\n') : ''
  if (current !== text) {
    console.error(`${OUT} is out of date: run node scripts/third-party.mts`)
    process.exit(1)
  }
  console.log(`${OUT} is up to date`)
} else {
  writeFileSync(at(OUT), text)
  console.log(`wrote ${OUT}: ${packages.size} packages, ${images.size} images`)
}

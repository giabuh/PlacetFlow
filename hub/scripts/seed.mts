// SPDX-License-Identifier: Apache-2.0
// Seeds a hub with every plugin under plugins/ and the repo pack, then approves them. Tags come from each README's "Thẻ:" line.
// Usage: node hub/scripts/seed.mts <hubUrl> <cookie of a maintainer>   e.g. http://localhost:8787 "hub_s=..."
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const [hub, cookie] = process.argv.slice(2)
if (!hub || !cookie) { console.error('Cách dùng: node hub/scripts/seed.mts <địa chỉ hub> <cookie người duyệt>'); process.exit(2) }
const base = hub.replace(/\/$/, '')
const root = new URL('../../', import.meta.url)
const read = (p: string): string => readFileSync(new URL(p, root), 'utf8')

// The repo pack flattened the way the core's file picker gives it: no staff file, `truong` of don-vi.csv emptied.
function repoPack() {
  const dir = 'app/goi/doanh-nghiep/', files = ['goi.json', 'don-vi.csv', 'dinh-muc.csv'].map((name) => ({ name, content: read(dir + name) }))
  for (const n of readdirSync(new URL(dir + 'processes/', root)).filter((n) => n.endsWith('.bpmn20.xml') || n.endsWith('.dmn'))) files.push({ name: n, content: read(dir + 'processes/' + n) })
  const units = files.find((f) => f.name === 'don-vi.csv')!
  units.content = units.content.split('\n').map((l, i) => (i === 0 || !l.trim() ? l : l.split(',').slice(0, 2).join(',') + ',')).join('\n')
  return files
}

const items = [
  ...readdirSync(new URL('plugins/', root)).filter((d) => existsSync(new URL(`plugins/${d}/plugin.json`, root))).sort().map((d) => {
    const manifest = read(`plugins/${d}/plugin.json`), { id, version } = JSON.parse(manifest) as { id: string; version: string }
    const line = existsSync(new URL(`plugins/${d}/README.md`, root)) ? read(`plugins/${d}/README.md`).match(/^Thẻ:(.*)$/m) : null
    const tags = line ? line[1].replace(/`/g, '').split(',').map((t) => t.trim()).filter(Boolean) : ['kiem-tra-du-lieu']
    return { kind: 'plugin', slug: id, version, body: { kind: 'plugin', manifest, tags } }
  }),
  { kind: 'pack', slug: 'doanh-nghiep-thuong-mai', version: '1.0.0', body: { kind: 'pack', slug: 'doanh-nghiep-thuong-mai', version: '1.0.0', tags: ['mua-sam', 'ke-toan'], files: repoPack() } },
]

async function api<T = unknown>(method: string, path: string, body?: object): Promise<{ status: number; json: T | null; text: string }> {
  const res = await fetch(base + path, { method, headers: { cookie, ...(body && { origin: base, 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) })
  const text = await res.text()
  let json: T | null = null
  try { json = JSON.parse(text) } catch { /* not JSON */ }
  return { status: res.status, json, text }
}

let failed = 0
for (const it of items) {
  const name = `${it.kind} ${it.slug}@${it.version}`
  try {
    const up = await api<{ id?: string; message?: string }>('POST', '/api/upload', it.body)
    let id = up.json?.id
    if (up.status !== 201) {
      if (up.status === 429) throw new Error(`${up.json?.message}: chạy lại sau 24 giờ, mục đã đăng sẽ được bỏ qua`)
      if (!/đã có/.test(up.json?.message ?? '')) throw new Error(`tải lên lỗi ${up.status}: ${up.json?.message ?? up.text.slice(0, 200)}`)
      // Already there: approve it only if an earlier run left it pending.
      const rv = await api<{ pending?: { id: string; kind: string; slug: string; version: string }[] }>('GET', '/api/review')
      id = rv.json?.pending?.find((e) => e.kind === it.kind && e.slug === it.slug && e.version === it.version)?.id
      if (!id) { console.log(`bỏ qua ${name}: đã có`); continue }
    }
    const ap = await api<{ message?: string }>('POST', `/api/review/${id}/approve`, {})
    if (ap.status !== 200) throw new Error(`duyệt lỗi ${ap.status}: ${ap.json?.message ?? ap.text.slice(0, 200)}`)
    console.log(`đã đăng và duyệt ${name}`)
  } catch (e) { failed++; console.error(`LỖI ${name}: ${(e as Error).message}`) }
}
process.exit(failed ? 1 : 0)

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import vm from 'node:vm'

const dir = new URL('../../../../platform/keycloak/themes/placetflow/login/', import.meta.url)
const skip = existsSync(dir) ? false : 'platform/ is outside the Docker build context'
const read: (url: URL) => string = url => readFileSync(url, 'utf8')
const tokens: (css: string) => Record<string, string> = css => Object.fromEntries([...css.matchAll(/(--(?:color|radius|shadow|text)-[\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]))

test('login theme tokens match theme.css', { skip }, () => {
  const theme = read(new URL('../theme.css', import.meta.url))
  const shared = tokens(theme.slice(theme.indexOf('@theme {'), theme.indexOf('\n}', theme.indexOf('@theme {'))))
  const css = read(new URL('resources/css/placetflow.css', dir))
  const root = css.match(/:root\s*{([^}]*)}/)![1]
  const ours = tokens(root)
  assert.ok(Object.keys(shared).length > 10, 'theme.css token parse found too few tokens')
  for (const name of ['--color-paper', '--color-ink', '--color-ash', '--color-blue', '--color-red']) assert.ok(name in ours, `placetflow.css lacks ${name}`)
  for (const [name, value] of Object.entries(ours)) if (name in shared) assert.equal(value, shared[name], name)
})

test('theme keeps the parent styles', { skip }, () => {
  const props = read(new URL('theme.properties', dir))
  assert.match(props, /^parent=keycloak\.v2$/m)
  assert.match(props, /^styles=.*css\/placetflow\.css$/m)
  assert.match(props, /^styles=css\/styles\.css /m)
})

test('every file the stylesheet and the properties name is in the theme', { skip }, () => {
  const css = read(new URL('resources/css/placetflow.css', dir))
  const files = [...css.matchAll(/url\(\.\.\/([^)]+)\)/g)].map(m => m[1])
  assert.ok(files.length > 4)
  const scripts = read(new URL('theme.properties', dir)).match(/^scripts=(.*)$/m)![1].split(' ')
  assert.equal(scripts[0], 'js/frame.js', 'the other scripts read what it asked for')
  for (const file of [...files, ...scripts]) assert.ok(existsSync(new URL(`resources/${file}`, dir)), file)
})

// The pages of Keycloak in the frame of the app: whose sign-in page this is, or PlacetFlow while the server does not answer.
type Node = { className: string; textContent: string; children: Node[]; setAttribute(): void; appendChild(n: Node): void }
async function frame(answer: () => Promise<unknown>) {
  const node = (): Node => ({ className: '', textContent: '', children: [], setAttribute() {}, appendChild(n) { this.children.push(n) } })
  const placed: Node[] = []
  const main = { parentNode: { insertBefore: (n: Node) => { placed.push(n) } }, nextSibling: null }
  const document = { readyState: 'complete', title: 'Đăng nhập', querySelector: () => main, createElement: node }
  const window: { pfOrg?: Promise<unknown> } = {}
  vm.runInNewContext(read(new URL('resources/js/frame.js', dir)), { window, document, fetch: answer })
  await window.pfOrg
  await new Promise(r => setImmediate(r))
  return { title: document.title, texts: placed.flatMap(n => [n.textContent, ...n.children.map(c => c.textContent)]).filter(Boolean) }
}
test('the sign-in page carries the name of the organization', { skip }, async () => {
  assert.deepEqual(await frame(async () => ({ ok: true, json: async () => ({ orgName: 'Ủy ban phường Mẫu' }) })), { title: 'Đăng nhập · Ủy ban phường Mẫu', texts: ['Ủ', 'Ủy ban phường Mẫu', 'Chạy bằng PlacetFlow'] })
  for (const down of [async () => ({ ok: false }), async () => { throw new Error('down') }]) assert.deepEqual(await frame(down), { title: 'Đăng nhập', texts: ['PlacetFlow', 'Chạy bằng PlacetFlow'] })
})

// Whoever has no account finds the way back to the front page and the number to call; somebody asked again for their password does not.
async function wayOut(ids: string[], org: unknown) {
  type El = { tag: string; id?: string; href?: string; textContent: string; children: El[]; appendChild(n: El): void }
  const el = (tag: string, textContent = ''): El => ({ tag, textContent, children: [], appendChild(n) { this.children.push(n) } })
  const placed: El[] = [], form = { parentNode: { insertBefore: (n: El) => { placed.push(n) } }, nextSibling: null }
  const document = { readyState: 'complete', getElementById: (id: string) => (ids.includes(id) ? form : null), createElement: el, createTextNode: (t: string) => el('#text', t) }
  vm.runInNewContext(read(new URL('resources/js/no-account.js', dir)), { window: { pfOrg: Promise.resolve(org) }, document })
  await new Promise(r => setImmediate(r))
  return placed.map(n => ({ text: n.children.map(c => c.textContent).join(''), links: n.children.flatMap(c => (c.href ? [c.href] : [])) }))[0]
}
test('the sign-in page has a way out for a person without an account', { skip }, async () => {
  const form = ['kc-form-login', 'username']
  assert.deepEqual(await wayOut(form, { phone: '0236 000 0000' }), { text: 'Không có tài khoản? Về trang đầu để kiểm tra giấy tờ hoặc xem việc làm được mà không cần tài khoản. Cần hỏi thì gọi 0236 000 0000.', links: ['/', 'tel:02360000000'] })
  assert.deepEqual((await wayOut(form, null))!.links, ['/'])
  assert.equal(await wayOut([...form, 'kc-attempted-username'], null), undefined)
  assert.equal(await wayOut([], null), undefined)
})

test('what a person can meet on the way in is said in Vietnamese and without words of the machine', { skip }, () => {
  const messages = Object.fromEntries(read(new URL('messages/messages_vi.properties', dir)).split('\n').filter(l => /^[\w.-]+=/.test(l)).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
  for (const key of ['doClickHere', 'reauthenticate', 'password-display-name', 'invalidCodeMessage', 'invalidParameterMessage', 'invalidRedirectUriMessage', 'sessionLimitExceeded', 'pageNotFound', 'internalServerError', 'emailVerifyInstruction1']) assert.ok(messages[key], key)
  assert.doesNotMatch(Object.values(messages).join('\n'), /SSO|passkey|WebAuthn|realm/)
})

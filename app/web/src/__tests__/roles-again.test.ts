// SPDX-License-Identifier: Apache-2.0
// The role names every screen shares: read again after a save in Vai trò and on "Làm mới", through the real App.vue.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { mountSfc } from '../../dev/mount-sfc.mts'

register('../features/ekg/__tests__/api-feed-hook.mts', import.meta.url)
const g = globalThis as unknown as Record<string, unknown>
g.location = { hash: '#/vai-tro', href: 'http://localhost/', origin: 'http://localhost', pathname: '/', search: '', replace(this: { hash: string }, to: string) { this.hash = to } }
let onHash = () => {}
g.addEventListener = (type: string, fn: () => void) => { if (type === 'hashchange') onHash = fn }
g.removeEventListener = () => {}
g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
const { kc } = await import('../core/api.ts') as unknown as { kc: { tokenParsed?: unknown } }
kc.tokenParsed = { sub: 'me', preferred_username: 'qt', name: 'Q', realm_access: { roles: ['quan-tri-he-thong'] } }

test('a new role is a choice in the person form at once, and Làm mới reads the names again', async (t) => {
  const roles = [{ ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: '' }]
  let reads = 0, down = false
  g.__api = async (path: string, o: { method?: string; body?: { ten: string } } = {}) => {
    if (path === '/roles') { reads++; if (down) throw new Error('mất mạng'); return [...roles] }
    if (path === '/role-admin' && o.method === 'POST') { roles.push({ ma: 'thu-quy', ten: o.body!.ten, phong_ban: '' }); return {} }
    if (path === '/role-admin') return { rows: roles.map((r) => ({ ...r, holders: 0, kind: 'custom' })), unlabeled: [] }
    if (path === '/units' || path.startsWith('/users')) return { rows: [], total: 0, fallback: '' }
    if (path.endsWith('/quyen')) return { xem: false, quanTri: false, capPhat: false }
    if (path === '/hang-cho') return { nhom: [], dangGoi: null, cho: [] }
    return []
  }
  const page = await mountSfc('App.vue', {})
  t.after(() => page.unmount()) // the page asks for new work once a minute while it is open
  const settle = async () => { for (let i = 0; i < 10; i++) await page.settle() }
  // The page's own file is loaded on first use, and that takes as long as the machine needs.
  const shows = async (words: string) => { for (const end = Date.now() + 20_000; !page.text.includes(words) && Date.now() < end;) await new Promise((r) => setTimeout(r, 10)) }
  await shows('Thêm vai trò')
  await page.click('role-add')
  const name = page.need('role-name')
  name.value = 'Thủ quỹ'
  ;(name.props['onUpdate:modelValue'] as (v: string) => void)('Thủ quỹ')
  ;(page.find((p) => p.role === 'dialog')!.props.onSubmit as (e: unknown) => void)({ preventDefault() {} })
  await settle()
  ;(g.location as { hash: string }).hash = '#/nguoi-dung'
  onHash()
  await shows('Thêm người')
  await page.click('person-add')
  await settle()
  await (page.need('person-role').props.onClick as () => unknown)()
  await settle()
  assert.match(page.text, /Thủ quỹ/)

  // An icon button: found by its name, not its text.
  const refresh = () => (page.find((p) => p['aria-label'] === 'Làm mới')!.props.onClick as () => void)()
  const before = reads
  roles[1].ten = 'Thủ quỹ chính'
  refresh()
  await settle()
  assert.equal(reads, before + 1)
  assert.match(page.text, /Thủ quỹ chính/)
  down = true
  refresh()
  await settle()
  assert.match(page.text, /Thủ quỹ chính/, 'a failed read keeps the names known')
})

// SPDX-License-Identifier: Apache-2.0
// The designer's draft, version and conflict wiring, driven through the real Designer.vue: a small renderer stands in for the DOM,
// so a click reaches the real handler and "the step was remounted" is a fact about element identity, not about the source text.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { createRenderer, h, nextTick, ref } from 'vue'
import { NAVIGATE, REFRESH, RELOAD, RUN, createRun } from '../../run.js'
import { CATALOG } from './test-catalog.js'

// web/src/api.js reads import.meta.env, which only Vite gives; the screen's calls come here instead.
register(`data:text/javascript,${encodeURIComponent(`
  export async function load(url, context, next) {
    if (!url.endsWith('/src/api.js')) return next(url, context)
    return { format: 'module', shortCircuit: true, source: 'export const api = (...args) => globalThis.designerApi(...args)' }
  }`)}`)
await import('../../../dev/render-sfc.mjs')
const { default: Designer } = await import('../Designer.vue')

const nodeOps = {
  insert(el, parent, anchor) {
    el.parent?.children.splice(el.parent.children.indexOf(el), 1)
    el.parent = parent
    const at = anchor ? parent.children.indexOf(anchor) : -1
    if (at < 0) parent.children.push(el)
    else parent.children.splice(at, 0, el)
  },
  remove(el) {
    el.parent?.children.splice(el.parent.children.indexOf(el), 1)
    el.parent = null
  },
  createElement: (tag) => element(tag),
  createText: (text) => ({ text, parent: null, children: [] }),
  createComment: () => ({ text: '', parent: null, children: [] }),
  setText(node, text) { node.text = text },
  setElementText(el, text) {
    el.children = text === '' ? [] : [{ text, parent: el, children: [] }]
  },
  parentNode: (node) => node.parent,
  nextSibling(node) {
    const list = node.parent?.children ?? []
    return list[list.indexOf(node) + 1] ?? null
  },
  querySelector: () => body,
  patchProp(el, key, _, next) { el.props[key] = next },
}
const element = (tag) => ({ tag, props: {}, children: [], parent: null, scrolled: 0, focused: 0, addEventListener() {}, scrollIntoView() { this.scrolled++ }, focus() { this.focused++ }, querySelector: () => null })
const body = element('body')
const { render } = createRenderer(nodeOps)

const walk = (node, seen = []) => {
  seen.push(node)
  for (const child of node.children) walk(child, seen)
  return seen
}
const textOf = (node) => walk(node).map((n) => n.text ?? '').join('')
const buttons = (root) => [root, body].flatMap((r) => walk(r)).filter((n) => n.tag === 'button')
const hasButton = (root, name) => buttons(root).some((b) => textOf(b).trim() === name)
const settle = async () => {
  for (let i = 0; i < 12; i++) {
    await new Promise((resolve) => { setImmediate(resolve) })
    await nextTick()
  }
}

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v) }, removeItem: (k) => { data.delete(k) } }
}
const SERVER_SPEC = { specVersion: 1, key: 'mua-sam', name: 'Mua sắm', description: '', department: '', managers: ['hanh-chinh'], starterGroups: [], fields: [{ id: 'title', name: 'Nội dung', type: 'string', required: true }], lookups: [], rules: [], approvals: [{ id: 'buoc1Review', name: 'Duyệt', group: ['hanh-chinh'], decisions: ['duyet'] }], document: { template: 'phieu-phe-duyet' } }
const STORE_KEY = 'dxos.thietKe.an.mua-sam'
const specOf = (over) => ({ ...SERVER_SPEC, ...over })

// `routes` answers by path, each a function of the request's body; what it throws is what the api throws.
async function open({ processKey = 'mua-sam', storage = memoryStorage(), routes = {} } = {}) {
  const calls = []
  const answers = {
    '/admin/builder/catalog': () => CATALOG,
    '/admin/builder/spec/mua-sam': () => ({ spec: SERVER_SPEC, version: 3, running: 2, graph: null }),
    '/admin/builder/preview': (b) => ({ spec: b.spec, errors: [], graph: null, keyStatus: b.spec.key ? 'yours' : 'new' }),
    ...routes,
  }
  globalThis.designerApi = async (path, options = {}) => {
    calls.push({ path, body: options.body })
    return answers[path](options.body)
  }
  globalThis.localStorage = storage
  const pageListeners = new Map()
  globalThis.addEventListener = (name, fn) => { pageListeners.set(name, fn) }
  globalThis.removeEventListener = (name) => { pageListeners.delete(name) }
  globalThis.document = { activeElement: null, getElementById: () => null, addEventListener() {}, removeEventListener() {} }
  const navigated = []
  const root = element('root')
  const busy = ref('')
  const app = {
    provide: { [RUN]: createRun({ busy, error: ref('') }), [NAVIGATE]: (...args) => navigated.push(args), [REFRESH]: async () => {}, [RELOAD]: ref(0) },
    render: () => h(Designer, { processKey, userRoles: ['hanh-chinh'], username: 'an', busy: busy.value }),
  }
  render(h(app), root)
  await settle()
  const screen = {
    root, calls, navigated, storage, pageListeners,
    text: () => textOf(root) + textOf(body),
    has: (name) => hasButton(root, name),
    async click(name) {
      // A side-panel tab can share a name with the button inside its panel (Chạy thử); a click means the button.
      const button = buttons(root).find((b) => textOf(b).trim() === name && b.props.role !== 'tab')
      assert.ok(button, `no button "${name}" in: ${screen.text()}`)
      assert.ok(!button.props.disabled, `button "${name}" is disabled`)
      button.props.onClick()
      await settle()
    },
    // The dialog teleports to a form under `body`; its confirm is that form's submit.
    async confirm() {
      const form = walk(body).find((n) => n.tag === 'form')
      assert.ok(form, 'the confirm screen is open')
      form.props.onSubmit({ preventDefault() {} })
      await settle()
    },
    dialogOpen: () => walk(body).some((n) => n.tag === 'form'),
    named: (id) => walk(root).find((n) => n.props?.id === id),
    posted: (path) => calls.filter((c) => c.path === path && c.body),
    close() { render(null, root) },
  }
  opened.push(screen)
  return screen
}
const opened = []
afterEach(() => {
  while (opened.length) opened.pop().close()
  body.children = []
})
const conflict = (version, message = 'Có bản mới') => () => { throw Object.assign(new Error(message), { status: 409, body: { message, version } }) }
const toDeployPath = '/admin/builder/deploy'

test('a draft other than the server offers to restore, and restoring keeps its base version', async () => {
  const storage = memoryStorage({ [STORE_KEY]: JSON.stringify({ spec: specOf({ name: 'Của tôi' }), baseVersion: 2 }) })
  const screen = await open({ storage, routes: { [toDeployPath]: conflict(3) } })
  assert.match(screen.text(), /Có bản nháp chưa triển khai/)
  assert.match(screen.text(), /đã đổi từ 2 sang 3/)
  assert.ok(screen.named('d-name') === undefined, 'the form waits for the answer')
  await screen.click('Khôi phục bản nháp')
  assert.equal(screen.named('d-name').props.value, 'Của tôi')
  await screen.click('Triển khai')
  await screen.confirm()
  assert.equal(screen.posted(toDeployPath)[0].body.baseVersion, 2)
  assert.match(screen.text(), /Đã có phiên bản 3 mới hơn/, 'restoring an old base asks again, as the offer said')
})

test('leaving without an answer keeps the draft; "Bỏ bản nháp" removes it', async () => {
  const draft = JSON.stringify({ spec: specOf({ name: 'Của tôi' }), baseVersion: 3 })
  const storage = memoryStorage({ [STORE_KEY]: draft })
  const first = await open({ storage })
  first.close()
  assert.equal(storage.getItem(STORE_KEY), draft)
  const second = await open({ storage })
  await second.click('Bỏ bản nháp')
  assert.equal(storage.getItem(STORE_KEY), null)
  assert.equal(second.named('d-name').props.value, 'Mua sắm')
})

test('a draft the form could not show is dropped without an offer, and the screen opens', async () => {
  const storage = memoryStorage({ [STORE_KEY]: JSON.stringify({ spec: { name: 'Bản cũ' }, baseVersion: 3 }) })
  const screen = await open({ storage })
  assert.doesNotMatch(screen.text(), /Có bản nháp/)
  assert.equal(storage.getItem(STORE_KEY), null)
  assert.equal(screen.named('d-name').props.value, 'Mua sắm')
})

test('a blocked storage does not stop the screen and an edit reports it', async () => {
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
  const screen = await open({ storage: blocked })
  assert.equal(screen.named('d-name').props.value, 'Mua sắm')
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  screen.pageListeners.get('pagehide')()
  await settle()
  assert.match(screen.text(), /Trình duyệt không lưu được bản nháp/)
})

test('only an edit writes a draft, and leaving the page writes it at once', async () => {
  const storage = memoryStorage()
  const screen = await open({ storage })
  screen.pageListeners.get('pagehide')()
  assert.equal(storage.getItem(STORE_KEY), null, 'opening and leaving leaves nothing to offer')
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  screen.pageListeners.get('pagehide')()
  const saved = JSON.parse(storage.getItem(STORE_KEY))
  assert.deepEqual([saved.spec.name, saved.baseVersion], ['Tên mới', 3])
})

test('a deploy sends the base version, deletes the draft for good and goes to the list', async () => {
  const storage = memoryStorage()
  const screen = await open({ storage, routes: { [toDeployPath]: () => ({ key: 'mua-sam', version: 4 }) } })
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  screen.pageListeners.get('pagehide')()
  assert.ok(storage.getItem(STORE_KEY))
  await screen.click('Triển khai')
  assert.match(screen.text(), /2 .* đang chạy giữ/)
  assert.match(screen.text(), /Đổi tên/)
  await screen.confirm()
  assert.equal(screen.posted(toDeployPath)[0].body.baseVersion, 3)
  assert.equal(storage.getItem(STORE_KEY), null)
  screen.close()
  opened.length = 0
  assert.equal(storage.getItem(STORE_KEY), null, 'unmounting flushes nothing back')
  assert.deepEqual(screen.navigated.at(-1), ['admin'])
})

test('a 409 keeps the draft and the base; "Giữ bản của tôi" takes the newer base and the confirm names it', async () => {
  const storage = memoryStorage()
  let refuse = true
  const screen = await open({ storage, routes: { [toDeployPath]: (b) => (refuse ? conflict(5)() : { key: 'mua-sam', version: b.baseVersion + 1 }) } })
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  await screen.click('Triển khai')
  await screen.confirm()
  assert.match(screen.text(), /Đã có phiên bản 5 mới hơn/)
  assert.equal(screen.dialogOpen(), false)
  screen.pageListeners.get('pagehide')()
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).baseVersion, 3, 'nothing moved before the person chose')
  assert.ok(buttons(screen.root).find((b) => textOf(b).trim() === 'Triển khai').props.disabled, 'no second deploy before choosing')
  refuse = false
  await screen.click('Giữ bản của tôi')
  assert.equal(screen.dialogOpen(), true)
  assert.match(screen.text(), /thay thế phiên bản 5/)
  screen.pageListeners.get('pagehide')()
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).baseVersion, 5, 'a reload now still deploys over what was named')
  await screen.confirm()
  assert.equal(screen.posted(toDeployPath).at(-1).body.baseVersion, 5)
})

test('"Mở bản mới" replaces the form: the draft goes, steps remount, and no check of the old text survives', async () => {
  const storage = memoryStorage()
  let served = { spec: SERVER_SPEC, version: 3, running: 2, graph: null }
  const screen = await open({ storage, routes: {
    '/admin/builder/spec/mua-sam': () => served,
    [toDeployPath]: conflict(5),
  } })
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  screen.pageListeners.get('pagehide')()
  assert.ok(storage.getItem(STORE_KEY), 'there is a draft to discard')
  const before = screen.named('d-name')
  await screen.click('Triển khai')
  await screen.confirm()
  served = { spec: specOf({ name: 'Của đồng nghiệp' }), version: 5, running: 7, graph: null }
  const asked = screen.calls.length
  await screen.click('Mở bản mới')
  const after = screen.named('d-name')
  assert.ok(after !== before, 'the step was remounted, so its memory of the old spec is gone')
  assert.equal(after.props.value, 'Của đồng nghiệp')
  assert.doesNotMatch(screen.text(), /Đã có phiên bản/)
  assert.equal(storage.getItem(STORE_KEY), null)
  assert.ok(screen.calls.slice(asked).some((c) => c.path === '/admin/builder/preview'), 'the newer text is checked')
  // The session goes on: a later edit is a new draft, on the new base.
  after.props.onInput({ target: { value: 'Sửa tiếp' } })
  screen.pageListeners.get('pagehide')()
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).baseVersion, 5)
})

test('"Mở bản mới": an error the server found in the old text does not stay counted on the new one', async () => {
  let previewAnswer = (b) => ({ spec: b.spec, errors: [], graph: null, keyStatus: 'yours' })
  const screen = await open({ routes: {
    '/admin/builder/preview': (b) => previewAnswer(b),
    [toDeployPath]: conflict(5),
  } })
  await screen.click('Triển khai')
  await screen.confirm()
  previewAnswer = (b) => ({ spec: b.spec, errors: [{ step: 2, field: 'fields', message: 'Sai mục' }], graph: null, keyStatus: 'yours' })
  screen.named('d-name').props.onInput({ target: { value: 'Sai' } })
  await screen.click('Bước sau')
  assert.match(screen.text(), /Còn 1 lỗi/)
  previewAnswer = () => { throw new Error('Mất kết nối') }
  await screen.click('Mở bản mới')
  assert.doesNotMatch(screen.text(), /Còn 1 lỗi/)
})

test('"Mở bản mới" that cannot read the newer version loses nothing', async () => {
  const storage = memoryStorage()
  let down = false
  const screen = await open({ storage, routes: {
    '/admin/builder/spec/mua-sam': () => {
      if (down) throw new Error('Mất kết nối')
      return { spec: SERVER_SPEC, version: 3, running: 2, graph: null }
    },
    [toDeployPath]: conflict(5),
  } })
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  screen.pageListeners.get('pagehide')()
  await screen.click('Triển khai')
  await screen.confirm()
  down = true
  await screen.click('Mở bản mới')
  assert.match(screen.text(), /Mất kết nối/)
  assert.match(screen.text(), /Đã có phiên bản 5/, 'the choice is still there')
  assert.equal(screen.named('d-name').props.value, 'Tên mới')
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).spec.name, 'Tên mới')
  screen.named('d-name').props.onInput({ target: { value: 'Vẫn gõ được' } })
  screen.pageListeners.get('pagehide')()
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).spec.name, 'Vẫn gõ được')
})

test('a 409 with no version: the process is gone, nothing newer to open, keeping mine deploys it as new', async () => {
  const storage = memoryStorage()
  let refuse = true
  const screen = await open({ storage, routes: { [toDeployPath]: () => (refuse ? conflict(null, 'Đã bị xóa khỏi nền tảng')() : { key: 'mua-sam', version: 1 }) } })
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  await screen.click('Triển khai')
  await screen.confirm()
  assert.match(screen.text(), /Đã bị xóa khỏi nền tảng/)
  assert.doesNotMatch(screen.text(), /phiên bản null/)
  assert.equal(screen.has('Mở bản mới'), false)
  refuse = false
  await screen.click('Giữ bản của tôi')
  assert.equal(screen.dialogOpen(), true)
  assert.doesNotMatch(screen.text(), /thay thế phiên bản/)
  await screen.confirm()
  const sent = screen.posted(toDeployPath).at(-1).body
  assert.equal(sent.baseVersion, null)
  assert.equal('key' in sent.spec, false, 'as with any new process, the key comes from the name')
})

test('creating: a 409 opens the existing process through its address, only after it was read', async () => {
  const storage = memoryStorage({})
  const screen = await open({ processKey: null, storage, routes: {
    '/admin/builder/preview': (b) => ({ spec: { ...b.spec, key: 'mua-sam' }, errors: [], graph: null, keyStatus: 'new' }),
    [toDeployPath]: conflict(5),
  } })
  screen.named('d-name').props.onInput({ target: { value: 'Mua sắm' } })
  await screen.click('Triển khai')
  await screen.confirm()
  assert.match(screen.text(), /đã có trên máy chủ, phiên bản 5/, 'not "newer": nothing of this person\'s is older')
  await screen.click('Mở bản mới')
  assert.deepEqual(screen.navigated.at(-1), ['designerOpen', { key: 'mua-sam' }])
  assert.equal(storage.getItem('dxos.thietKe.an.+moi'), null)
})

test('creating then keeping mine: the base moves and the confirm does not call it a rename', async () => {
  const screen = await open({ processKey: null, routes: {
    '/admin/builder/preview': (b) => ({ spec: { ...b.spec, key: 'mua-sam' }, errors: [], graph: null, keyStatus: b.spec.key ? 'yours' : 'new' }),
    [toDeployPath]: conflict(5),
  } })
  screen.named('d-name').props.onInput({ target: { value: 'Mua sắm' } })
  await screen.click('Triển khai')
  await screen.confirm()
  await screen.click('Giữ bản của tôi')
  assert.equal(screen.dialogOpen(), true)
  assert.match(screen.text(), /thay thế phiên bản 5/)
  assert.doesNotMatch(screen.text(), /Đổi tên/)
})

test('a spec refused with errors closes the dialog and goes to the first bad step', async () => {
  const refused = () => { throw Object.assign(new Error('Bản thiết kế còn lỗi'), { status: 400, body: { errors: [{ step: 2, field: 'fields', message: 'Sai mục' }] } }) }
  const storage = memoryStorage()
  const screen = await open({ storage, routes: { [toDeployPath]: refused } })
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  screen.pageListeners.get('pagehide')()
  await screen.click('Triển khai')
  await screen.confirm()
  assert.equal(screen.dialogOpen(), false)
  assert.ok(screen.named('d-name') === undefined, 'moved off step 1')
  assert.match(screen.text(), /Sai mục/)
  assert.match(screen.text(), /Còn 1 lỗi/)
  assert.ok(screen.named('d-steps-box').scrolled > 0 && screen.named('d-steps-box').focused > 0, 'the jump is brought into view')
  assert.ok(storage.getItem(STORE_KEY), 'a refusal keeps the draft')
})

test('a refusal without errors stays in the dialog with its reason', async () => {
  const screen = await open({ routes: { [toDeployPath]: () => { throw Object.assign(new Error('Do nhóm khác quản lý'), { status: 403, body: {} }) } } })
  await screen.click('Triển khai')
  await screen.confirm()
  assert.equal(screen.dialogOpen(), true)
  assert.match(screen.text(), /Do nhóm khác quản lý/)
})

test('Triển khai says the error count only when errors are what stops it', async () => {
  const screen = await open({ routes: { '/admin/builder/preview': () => { throw new Error('Mất kết nối') } } })
  await screen.click('Bước sau')
  assert.match(screen.text(), /Chưa kiểm tra được với máy chủ/)
  assert.doesNotMatch(screen.text(), /Còn 0 lỗi/)
})

test('"Còn N lỗi" in the action bar brings the Sơ đồ tab back from Chạy thử', async () => {
  const screen = await open({ routes: { '/admin/builder/preview': (b) => ({ spec: b.spec, errors: [{ step: 2, field: 'fields', message: 'Sai mục' }], graph: null, keyStatus: 'yours' }) } })
  await screen.click('Bước sau')
  screen.named('d-side-tab-try').props.onClick()
  await settle()
  assert.equal(screen.named('d-side-tab-try').props['aria-selected'], true)
  assert.equal(screen.named('d-side-try').props.hidden, false)
  await screen.click('Còn 1 lỗi')
  assert.equal(screen.named('d-side-tab-diagram').props['aria-selected'], true)
  assert.equal(screen.named('d-side-tab-try').props['aria-selected'], false)
  assert.equal(screen.named('d-side-try').props.hidden, true)
})

test('Chạy thử reads a typed key only from its own button, a failure stays in the panel, and nothing writes a draft', async () => {
  const storage = memoryStorage()
  const spec = specOf({ fields: [], lookups: [{ name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }] })
  let answer = () => ({ reasons: ['Vượt định mức'], capDuyet: null, steps: [{ id: 'issue', name: 'Cấp', group: '' }], defaults: ['dm_con_lai'] })
  const screen = await open({ storage, routes: {
    '/admin/builder/spec/mua-sam': () => ({ spec, version: 3, running: 0, graph: null }),
    '/admin/builder/try': (b) => answer(b),
  } })
  const tries = () => screen.posted('/admin/builder/try')
  await screen.click('Đọc dữ liệu thật')
  assert.match(screen.text(), /Hãy điền: Mã để tra/)
  assert.equal(tries().length, 0)
  screen.named('d-try-key-dm').props.onInput({ target: { value: 'hanh-chinh' } })
  await screen.click('Chạy thử')
  assert.equal('readKeys' in tries().at(-1).body, false, 'typing alone reads nothing')
  assert.match(screen.text(), /Vượt định mức/)
  assert.match(screen.text(), /Dùng giá trị mặc định cho: Định mức: Còn lại/)
  await screen.click('Đọc dữ liệu thật')
  assert.deepEqual(tries().at(-1).body.readKeys, { dm: 'hanh-chinh' })
  screen.named('d-try-key-dm').props.onInput({ target: { value: 'khac' } })
  await nextTick()
  await screen.click('Chạy thử')
  assert.equal('readKeys' in tries().at(-1).body, false, 'an edited key takes the earlier read back')
  answer = () => { throw Object.assign(new Error('Quá nhiều lần chạy thử'), { status: 429 }) }
  await screen.click('Chạy thử')
  assert.match(screen.text(), /Quá nhiều lần chạy thử/)
  assert.doesNotMatch(screen.text(), /Vượt định mức/)
  assert.ok(screen.named('d-name'), 'the form stays')
  screen.pageListeners.get('pagehide')()
  assert.equal(storage.getItem(STORE_KEY), null)
})

const keptDraft = (name = 'Của tôi', extra = {}) => JSON.stringify({ spec: specOf({ name }), baseVersion: 3, ...extra })
const served = (over = {}) => () => ({ spec: SERVER_SPEC, version: 3, running: 2, graph: null, ...over })

test('[conflict in view] the conflict block is scrolled to and focused', async () => {
  const screen = await open({ routes: { [toDeployPath]: conflict(5) } })
  await screen.click('Triển khai')
  await screen.confirm()
  const box = screen.named('d-conflict')
  assert.ok(box.scrolled > 0, 'scrolled to')
  assert.ok(box.focused > 0, 'focused')
  assert.equal(box.props.tabindex, '-1')
})

test('[keep mine, cancel, reopen] the version it replaces is kept, offered and named again', async () => {
  const storage = memoryStorage()
  const first = await open({ storage, routes: { [toDeployPath]: conflict(5) } })
  first.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  await first.click('Triển khai')
  await first.confirm()
  await first.click('Giữ bản của tôi')
  first.close()
  body.children = []
  const stored = JSON.parse(storage.getItem(STORE_KEY))
  assert.deepEqual([stored.baseVersion, stored.overwrites], [5, 5])
  const second = await open({ storage, routes: { '/admin/builder/spec/mua-sam': served({ spec: specOf({ name: 'Của đồng nghiệp' }), version: 5 }), [toDeployPath]: (b) => ({ key: 'mua-sam', version: b.baseVersion + 1 }) } })
  assert.match(second.text(), /thay thế phiên bản 5/, 'the offer says so')
  await second.click('Khôi phục bản nháp')
  await second.click('Triển khai')
  assert.equal(second.dialogOpen(), true)
  assert.match(second.text(), /thay thế phiên bản 5/, 'and so does the dialog')
  second.named('d-name').props.onInput({ target: { value: 'Sửa tiếp' } })
  second.pageListeners.get('pagehide')()
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).overwrites, 5, 'an edit after restoring keeps it')
})

test('[stale try] an answer arriving after the spec changed is dropped', async () => {
  let release
  const spec = specOf({ fields: [], lookups: [] })
  const screen = await open({ routes: { '/admin/builder/spec/mua-sam': served({ spec }), '/admin/builder/try': () => new Promise((resolve) => { release = () => resolve({ reasons: ['Lý do cũ'], steps: [], defaults: [] }) }) } })
  await screen.click('Chạy thử')
  screen.named('d-name').props.onInput({ target: { value: 'Đổi' } })
  await settle()
  release()
  await settle()
  assert.doesNotMatch(screen.text(), /Lý do cũ/)
  assert.match(screen.text(), /Bản thiết kế vừa đổi/, 'and says why')
})

test('[try watcher] an answer on screen goes when the spec changes, and stays when it does not', async () => {
  const spec = specOf({ fields: [], lookups: [] })
  const screen = await open({ routes: { '/admin/builder/spec/mua-sam': served({ spec }), '/admin/builder/try': () => ({ reasons: ['Lý do'], steps: [], defaults: [] }) } })
  await screen.click('Chạy thử')
  assert.match(screen.text(), /Lý do/)
  await screen.click('Bước sau')
  assert.match(screen.text(), /Lý do/, 'a check of the same text changes nothing')
  await screen.click('Bước trước')
  screen.named('d-name').props.onInput({ target: { value: 'Đổi' } })
  await settle()
  assert.doesNotMatch(screen.text(), /Lý do/)
})

test('[gate: failed preview] Triển khai does not confirm what could not be checked, and shows why', async () => {
  const screen = await open({ routes: { '/admin/builder/preview': () => { throw new Error('Mất kết nối') } } })
  screen.named('d-name').props.onInput({ target: { value: 'Mới' } })
  await screen.click('Triển khai')
  assert.equal(screen.dialogOpen(), false)
  const box = screen.named('d-preview-failed')
  assert.match(textOf(box), /Chưa kiểm tra được/)
  assert.ok(box.scrolled > 0 && box.focused > 0, 'scrolled to and focused')
})

test('[failed preview while moving between steps] nothing is pulled out from under the person', async () => {
  const screen = await open({ routes: { '/admin/builder/preview': () => { throw new Error('Mất kết nối') } } })
  await screen.click('Bước sau')
  const box = screen.named('d-preview-failed')
  assert.deepEqual([box.scrolled, box.focused], [0, 0])
  assert.match(screen.text(), /Chưa kiểm tra được với máy chủ[^]*Triển khai/, 'the reason also sits beside the grey button')
})

test('[gate: errors] text typed after a clean answer is checked: errors go to their step, not the dialog', async () => {
  let errors = []
  const screen = await open({ routes: { '/admin/builder/preview': (b) => ({ spec: b.spec, errors, graph: null, keyStatus: 'yours' }) } })
  screen.named('d-name').props.onInput({ target: { value: 'Sai' } })
  errors = [{ step: 2, field: 'fields', message: 'Sai mục' }]
  await screen.click('Triển khai')
  assert.equal(screen.dialogOpen(), false)
  assert.ok(screen.named('d-name') === undefined, 'on step 2 now')
  assert.ok(screen.named('d-steps-box').scrolled > 0 && screen.named('d-steps-box').focused > 0)
})

test('[409 base] a 409 does not move the base: only a choice does', async () => {
  const storage = memoryStorage()
  const screen = await open({ storage, routes: { [toDeployPath]: conflict(5) } })
  await screen.click('Triển khai')
  await screen.confirm()
  screen.named('d-name').props.onInput({ target: { value: 'Gõ thêm' } })
  screen.pageListeners.get('pagehide')()
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).baseVersion, 3)
  assert.equal('overwrites' in JSON.parse(storage.getItem(STORE_KEY)), false)
})

test('[unmount flush] leaving the screen inside the debounce still writes', async () => {
  const storage = memoryStorage()
  const screen = await open({ storage })
  screen.named('d-name').props.onInput({ target: { value: 'Mới' } })
  assert.equal(storage.getItem(STORE_KEY), null)
  screen.close()
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).spec.name, 'Mới')
})

test('[no remount on edit] typing keeps the same step element', async () => {
  const screen = await open()
  const input = screen.named('d-name')
  input.props.onInput({ target: { value: 'Mới' } })
  await settle()
  assert.ok(screen.named('d-name') === input, 'the step element was replaced by an edit')
})

test('[forget] "Mở bản mới" asks again when the newer text equals the last wire asked', async () => {
  const screen = await open({ routes: { [toDeployPath]: conflict(5) } })
  await screen.click('Triển khai')
  await screen.confirm()
  const before = screen.posted('/admin/builder/preview').length
  await screen.click('Mở bản mới')
  assert.equal(screen.posted('/admin/builder/preview').length - before, 1)
})

test('[dialog busy] while a deploy runs the dialog cannot confirm again or be cancelled', async () => {
  let refuse
  const screen = await open({ routes: { [toDeployPath]: () => new Promise((_, reject) => { refuse = () => reject(Object.assign(new Error('Bị từ chối'), { status: 403, body: {} })) }) } })
  await screen.click('Triển khai')
  await screen.confirm()
  const inForm = (name) => buttons(screen.root).find((b) => textOf(b).trim() === name && walk(body).includes(b))
  assert.ok(inForm('Triển khai').props.disabled, 'confirm locked')
  assert.ok(inForm('Hủy').props.disabled, 'cancel locked')
  inForm('Hủy').props.onClick()
  await settle()
  assert.equal(screen.dialogOpen(), true, 'a cancel while it runs does nothing')
  refuse()
  await settle()
  assert.match(screen.text(), /Bị từ chối/, 'so a later refusal has somewhere to show')
  assert.ok(!inForm('Hủy').props.disabled)
})

test('[equal draft] a draft equal to the server is dropped with no offer', async () => {
  const storage = memoryStorage({ [STORE_KEY]: JSON.stringify({ spec: SERVER_SPEC, baseVersion: 3 }) })
  const screen = await open({ storage })
  assert.equal(screen.has('Khôi phục bản nháp'), false)
  assert.equal(storage.getItem(STORE_KEY), null)
})

test('[view-only newer] "Mở bản mới" keeps the draft, the form and the choice, and says why', async () => {
  const storage = memoryStorage()
  let answer = served()
  const screen = await open({ storage, routes: { [toDeployPath]: conflict(5), '/admin/builder/spec/mua-sam': () => answer() } })
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  screen.pageListeners.get('pagehide')()
  await screen.click('Triển khai')
  await screen.confirm()
  answer = served({ spec: null, viewOnlyReason: 'Tải lên bằng tệp', version: 5 })
  await screen.click('Mở bản mới')
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).spec.name, 'Tên mới')
  assert.equal(JSON.parse(storage.getItem(STORE_KEY)).baseVersion, 3)
  assert.match(screen.text(), /Tải lên bằng tệp/)
  assert.equal(screen.named('d-name').props.value, 'Tên mới')
  assert.equal(screen.has('Giữ bản của tôi'), true)
})

test('[keep mine re-reads] the dialog counts and names from the newer version, and a failed read still asks', async () => {
  let answer = served()
  const screen = await open({ routes: { [toDeployPath]: conflict(5), '/admin/builder/spec/mua-sam': () => answer() } })
  await screen.click('Triển khai')
  await screen.confirm()
  answer = served({ spec: specOf({ name: 'Của đồng nghiệp' }), version: 5, running: 9 })
  await screen.click('Giữ bản của tôi')
  assert.match(screen.text(), /9 .* đang chạy giữ/)
  assert.match(screen.text(), /Đổi tên/, 'the name now differs from the newer version')
  screen.close()
  opened.length = 0
  body.children = []
  answer = served()
  const other = await open({ routes: { [toDeployPath]: conflict(5), '/admin/builder/spec/mua-sam': () => answer() } })
  await other.click('Triển khai')
  await other.confirm()
  answer = () => { throw new Error('Mất kết nối') }
  await other.click('Giữ bản của tôi')
  assert.match(other.text(), /thay thế phiên bản 5/)
})

test('[404 with a draft] the draft is offered; restoring it reaches the server, and discarding leaves the error', async () => {
  const gone = () => { throw Object.assign(new Error('Không tìm thấy'), { status: 404 }) }
  const storage = memoryStorage({ [STORE_KEY]: keptDraft() })
  const screen = await open({ storage, routes: { '/admin/builder/spec/mua-sam': gone, [toDeployPath]: conflict(null, 'Đã bị xóa') } })
  assert.equal(screen.has('Khôi phục bản nháp'), true)
  assert.match(screen.text(), /Không tìm thấy/)
  await screen.click('Khôi phục bản nháp')
  assert.equal(screen.named('d-name').props.value, 'Của tôi')
  await screen.click('Triển khai')
  await screen.confirm()
  assert.match(screen.text(), /Đã bị xóa/)

  const again = await open({ storage: memoryStorage({ [STORE_KEY]: keptDraft() }), routes: { '/admin/builder/spec/mua-sam': gone } })
  await again.click('Bỏ bản nháp')
  assert.equal(again.storage.getItem(STORE_KEY), null)
  assert.match(again.text(), /Không mở được trình thiết kế: Không tìm thấy/)
  assert.equal(again.has('Thử lại'), true)

  const other = await open({ storage: memoryStorage({ [STORE_KEY]: keptDraft() }), routes: { '/admin/builder/spec/mua-sam': () => { throw Object.assign(new Error('Lỗi máy chủ'), { status: 502 }) } } })
  assert.equal(other.has('Khôi phục bản nháp'), false, 'only a 404 means the process is gone')
  assert.ok(other.storage.getItem(STORE_KEY))
})

test('[saveFailed resets] the warning goes once a write works', async () => {
  const backing = memoryStorage()
  const storage = { ...backing, broken: true, setItem(k, v) { if (storage.broken) throw new Error('quota'); backing.setItem(k, v) } }
  const screen = await open({ storage })
  screen.named('d-name').props.onInput({ target: { value: 'A' } })
  screen.pageListeners.get('pagehide')()
  await settle()
  assert.match(screen.text(), /không lưu được bản nháp/)
  storage.broken = false
  screen.named('d-name').props.onInput({ target: { value: 'B' } })
  screen.pageListeners.get('pagehide')()
  await settle()
  assert.doesNotMatch(screen.text(), /không lưu được bản nháp/)
})

test('[real read once] after a real read a plain Chạy thử sends no key', async () => {
  const spec = specOf({ fields: [], lookups: [{ name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }] })
  const screen = await open({ routes: { '/admin/builder/spec/mua-sam': served({ spec }), '/admin/builder/try': () => ({ reasons: [], steps: [], defaults: [] }) } })
  screen.named('d-try-key-dm').props.onInput({ target: { value: 'x' } })
  await settle()
  await screen.click('Đọc dữ liệu thật')
  await screen.click('Chạy thử')
  assert.deepEqual(screen.posted('/admin/builder/try').map((c) => c.body.readKeys ?? null), [{ dm: 'x' }, null])
})

test('[step groups] the answer names each group by its label', async () => {
  const spec = specOf({ fields: [], lookups: [] })
  const screen = await open({ routes: { '/admin/builder/spec/mua-sam': served({ spec }), '/admin/builder/try': () => ({ reasons: [], steps: [{ id: 'a', name: 'Bước A', group: 'ban-giam-doc' }, { id: 'b', name: 'Bước B', group: 'la-hoac' }, { id: 'issue', name: 'Cấp', group: '' }], defaults: [] }) } })
  await screen.click('Chạy thử')
  assert.match(screen.text(), /Bước A.*Ban Giám đốc/)
  assert.match(screen.text(), /Bước B.*không có trong danh mục/)
  assert.doesNotMatch(screen.text(), /ban-giam-doc|la-hoac/)
})

test('[truthful wording] a stored null base and a base above the server each say what is true', async () => {
  const nullBase = await open({ storage: memoryStorage({ [STORE_KEY]: JSON.stringify({ spec: specOf({ name: 'Của tôi' }), baseVersion: null }) }) })
  assert.doesNotMatch(nullBase.text(), /đổi từ/)
  assert.match(nullBase.text(), /đã có phiên bản 3/)

  const ahead = await open({ storage: memoryStorage({ [STORE_KEY]: JSON.stringify({ spec: specOf({ name: 'Của tôi' }), baseVersion: 7 }) }), routes: { '/admin/builder/spec/mua-sam': served({ version: 5 }), [toDeployPath]: conflict(5) } })
  await ahead.click('Khôi phục bản nháp')
  await ahead.click('Triển khai')
  await ahead.confirm()
  assert.doesNotMatch(ahead.text(), /mới hơn/)
  assert.match(ahead.text(), /không có phiên bản 7/)
  assert.match(ahead.text(), /phiên bản 5/)
})

test('[restore remount] restoring shows the draft in fresh steps, and an edit after it does not remount them', async () => {
  const storage = memoryStorage({ [STORE_KEY]: JSON.stringify({ spec: specOf({ name: 'Của tôi' }), baseVersion: 2 }) })
  const screen = await open({ storage, routes: { [toDeployPath]: conflict(3) } })
  assert.ok(screen.named('d-name') === undefined, 'no form while the offer shows')
  await screen.click('Khôi phục bản nháp')
  const input = screen.named('d-name')
  assert.equal(input.props.value, 'Của tôi')
  input.props.onInput({ target: { value: 'Của tôi nữa' } })
  await settle()
  assert.ok(screen.named('d-name') === input, 'the step element was replaced by an edit')
})

test('[assistant hand-off] a suggestion replaces the spec wholesale, keeps the managers and writes its notes beside the draft', async () => {
  const NEW_KEY = 'dxos.thietKe.an.+moi'
  const proposed = (part) => ({ ...specOf({ key: undefined, name: `Gợi ý ${part}`, managers: [] }), ...(part === 1 && { approvals: [] }) })
  const suggest = (b) => ({ part: b.part, status: 'ok', spec: proposed(b.part), notes: [{ step: b.part * 2, kind: 'check', code: 'description_used', params: {} }], openErrors: 0, ...(b.part === 3 && { aiCriteria: ['Giá cao'] }) })
  const screen = await open({ processKey: null, routes: { '/admin/builder/suggest': suggest } })
  const before = screen.named('d-name')
  await screen.click('Gợi ý bằng trợ lý')
  screen.named('d-assistant-text').props.onInput({ target: { value: 'Mô tả đủ dài của một quy trình mua sắm' } })
  await settle()
  await screen.click('Gợi ý')
  await settle()
  assert.deepEqual(screen.posted('/admin/builder/suggest').map((c) => [c.body.part, c.body.partial?.name]), [[1, undefined], [2, 'Gợi ý 1'], [3, 'Gợi ý 2']])
  const input = screen.named('d-name')
  assert.equal(input.props.value, 'Gợi ý 3')
  assert.ok(input !== before, 'the steps were remounted for the new spec')
  const wire = screen.posted('/admin/builder/preview').at(-1).body.spec
  assert.deepEqual([wire.managers, 'ai' in wire], [['hanh-chinh'], false])
  assert.deepEqual(JSON.parse(screen.storage.getItem(`${NEW_KEY}.goiY`)).aiCriteria, ['Giá cao'])
  assert.match(screen.text(), /Trợ lý đã điền bản nháp/)
  screen.pageListeners.get('pagehide')()
  assert.equal(JSON.parse(screen.storage.getItem(NEW_KEY)).spec.name, 'Gợi ý 3')
  await screen.click('Đã đọc')
  assert.doesNotMatch(screen.text(), /Trợ lý đã điền bản nháp/)
  assert.deepEqual(JSON.parse(screen.storage.getItem(`${NEW_KEY}.goiY`)).notes, [])
})

// The assistant's suggest route by script: an entry that is a function gets the body; `held()` gives a call that waits for `free`.
const suggestOk = (part, name = `Gợi ý ${part}`) => ({ part, status: 'ok', spec: specOf({ key: undefined, name, managers: [] }), notes: [], openErrors: 0 })
function held() {
  let free
  const answer = new Promise((resolve) => { free = resolve })
  return { answer: () => answer, free: (value) => free(value) }
}
async function startAssistant(screen) {
  await screen.click('Gợi ý bằng trợ lý')
  screen.named('d-assistant-text').props.onInput({ target: { value: 'Mô tả đủ dài của một quy trình mua sắm' } })
  await settle()
  await screen.click('Gợi ý')
}
const hidden = (screen) => screen.named('d-steps-box').props.hidden

test('[assistant late tail] after Dừng and a retry, the stopped call answering late neither shows the form nor hands off', async () => {
  const late = held()
  const retried = held()
  const script = [() => suggestOk(1), late.answer, retried.answer, () => suggestOk(3, 'Mới 3')]
  let n = 0
  const screen = await open({ processKey: null, routes: { '/admin/builder/suggest': () => script[n++]() } })
  await startAssistant(screen)
  assert.equal(hidden(screen), true, 'part 2 is out')
  await screen.click('Dừng')
  await screen.click('Thử lại bước này')
  assert.equal(hidden(screen), true, 'the retry hides the form again')
  late.free(suggestOk(2, 'Cũ trễ'))
  await settle()
  assert.equal(hidden(screen), true, 'the old tail did not give the form back while the retry runs')
  retried.free(suggestOk(2, 'Mới 2'))
  await settle()
  assert.equal(hidden(screen), false)
  assert.equal(screen.named('d-name').props.value, 'Mới 3')
  assert.equal(screen.posted('/admin/builder/suggest').length, 4)
})

test('[assistant open partial] after Dừng, "Mở phần đã có" opens at once with no edit, and asks once the person typed', async () => {
  for (const typed of [false, true]) {
    const stuck = held()
    let n = 0
    const screen = await open({ processKey: null, routes: { '/admin/builder/suggest': () => (n++ ? stuck.answer() : suggestOk(1)) } })
    await startAssistant(screen)
    await screen.click('Dừng')
    assert.equal(hidden(screen), false)
    if (typed) {
      screen.named('d-name').props.onInput({ target: { value: 'Tôi tự gõ' } })
      await settle()
    }
    await screen.click('Mở phần đã có')
    if (!typed) {
      assert.equal(screen.dialogOpen(), false)
      assert.equal(screen.named('d-name').props.value, 'Gợi ý 1')
      continue
    }
    assert.equal(screen.dialogOpen(), true, 'asks before replacing what was typed')
    await screen.click('Hủy')
    assert.equal(screen.named('d-name').props.value, 'Tôi tự gõ', 'cancel keeps the typed text')
    await screen.click('Mở phần đã có')
    await screen.confirm()
    assert.equal(screen.named('d-name').props.value, 'Gợi ý 1')
  }
})

test('[assistant unmount] the panel leaving mid-run gives the form back', async () => {
  const stuck = held()
  let n = 0
  const screen = await open({ processKey: null, routes: {
    '/admin/builder/preview': (b) => ({ spec: { ...b.spec, key: 'mua-sam' }, errors: [], graph: null, keyStatus: 'new' }),
    [toDeployPath]: conflict(5),
    '/admin/builder/suggest': () => (n++ === 1 ? stuck.answer() : suggestOk(n)),
  } })
  screen.named('d-name').props.onInput({ target: { value: 'Mua sắm' } })
  await screen.click('Triển khai')
  await screen.confirm()
  assert.match(screen.text(), /đã có trên máy chủ, phiên bản 5/)
  await startAssistant(screen)
  await screen.confirm()
  const keep = buttons(screen.root).find((b) => textOf(b).trim() === 'Giữ bản của tôi')
  assert.ok(keep.props.disabled, 'the conflict choices wait while the assistant runs')
  // The second guard: whatever unmounts the panel (here keeping mine, which ends creating) must not leave the form hidden.
  keep.props.onClick()
  await settle()
  assert.equal(screen.has('Gợi ý bằng trợ lý') || screen.has('Dừng'), false, 'the panel is gone')
  assert.equal(hidden(screen), false)
  assert.ok(screen.has('Triển khai'))
})

test('[assistant clears 409] an applied proposal takes the old 409 box with it', async () => {
  const fresh = await open({ processKey: null, routes: {
    '/admin/builder/preview': (b) => ({ spec: { ...b.spec, key: 'mua-sam' }, errors: [], graph: null, keyStatus: 'new' }),
    [toDeployPath]: conflict(5),
    '/admin/builder/suggest': (b) => suggestOk(b.part, 'Tên khác'),
  } })
  fresh.named('d-name').props.onInput({ target: { value: 'Mua sắm' } })
  await fresh.click('Triển khai')
  await fresh.confirm()
  assert.match(fresh.text(), /đã có trên máy chủ/)
  await startAssistant(fresh)
  await fresh.confirm()
  await settle()
  assert.equal(fresh.named('d-name').props.value, 'Tên khác')
  assert.doesNotMatch(fresh.text(), /đã có trên máy chủ/, 'the old 409 box went with the old text')
})

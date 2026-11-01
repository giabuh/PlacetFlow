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
const element = (tag) => ({ tag, props: {}, children: [], parent: null, addEventListener() {}, focus() {}, querySelector: () => null })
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
      const button = buttons(root).find((b) => textOf(b).trim() === name)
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
  assert.equal(screen.named('d-name'), undefined, 'the form waits for the answer')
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
  assert.notEqual(after, before, 'the step was remounted, so its memory of the old spec is gone')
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
  assert.match(screen.text(), /Đã có phiên bản 5/)
  await screen.click('Mở bản mới')
  assert.deepEqual(screen.navigated.at(-1), ['designerOpen', { key: 'mua-sam' }])
  assert.equal(storage.getItem('dxos.thietKe.an.moi'), null)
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

test('a refused spec stays in the dialog and its errors reach the steps', async () => {
  const refused = () => { throw Object.assign(new Error('Bản thiết kế còn lỗi'), { status: 400, body: { errors: [{ step: 2, field: 'fields', message: 'Sai mục' }] } }) }
  const storage = memoryStorage()
  const screen = await open({ storage, routes: { [toDeployPath]: refused } })
  screen.named('d-name').props.onInput({ target: { value: 'Tên mới' } })
  screen.pageListeners.get('pagehide')()
  await screen.click('Triển khai')
  await screen.confirm()
  assert.equal(screen.dialogOpen(), true)
  assert.match(screen.text(), /Bản thiết kế còn lỗi/)
  assert.match(screen.text(), /1 lỗi/)
  assert.ok(storage.getItem(STORE_KEY), 'a refusal keeps the draft')
})

test('Triển khai says the error count only when errors are what stops it', async () => {
  const screen = await open({ routes: { '/admin/builder/preview': () => { throw new Error('Mất kết nối') } } })
  await screen.click('Bước sau')
  assert.match(screen.text(), /Chưa kiểm tra được với máy chủ/)
  assert.doesNotMatch(screen.text(), /Còn 0 lỗi/)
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

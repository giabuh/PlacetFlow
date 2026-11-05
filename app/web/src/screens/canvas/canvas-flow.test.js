// SPDX-License-Identifier: Apache-2.0
// The canvas screen's draft, check, deploy and conflict wiring, driven through the real Canvas.vue as designer-flow.test.js drives
// Designer.vue. The board is a stub that records its props and emits what Vue Flow would; the api answers by path.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
import { createRenderer, h, nextTick, ref } from 'vue'
import { NAVIGATE, REFRESH, RELOAD, RUN, createRun } from '../../run.js'
import { CATALOG } from '../designer/test-catalog.js'
import { packageToGraph } from '../../../../server/canvas-codec.js'
import { SOURCES } from '../../../../server/test-sources.js'
import { availableTemplates } from '../../../../server/templates.js'
import { autoLayout } from './layout.js'

await import('../../../dev/render-sfc.mjs')
// Registered after the .vue hook, so it runs first: web/src/api.js reads import.meta.env, which only Vite gives, and the real
// board needs a browser.
register(`data:text/javascript,${encodeURIComponent(`
  export async function load(url, context, next) {
    if (url.endsWith('/src/api.js')) return { format: 'module', shortCircuit: true, source: 'export const api = (...args) => globalThis.canvasApi(...args)' }
    if (url.endsWith('/canvas/CanvasBoard.vue')) return { format: 'module', shortCircuit: true, source: \`
      import { h } from 'vue'
      export default {
        props: { graph: Object, findings: Array, dataMap: Object, selection: String, editing: Boolean },
        emits: ['ops', 'select', 'undo', 'redo'],
        setup(props, { emit, expose }) {
          const board = { props, emit, focused: [] }
          globalThis.canvasBoard = board
          expose({ focusNode(id) { board.focused.push(id); emit('select', id) }, fit() {} })
          return () => h('div', { id: 'board' })
        },
      }\` }
    return next(url, context)
  }`)}`)
const { default: Canvas } = await import('../Canvas.vue')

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
const element = (tag) => ({ tag, props: {}, children: [], parent: null, scrolled: 0, focused: 0, addEventListener() {}, removeEventListener() {}, scrollIntoView() { this.scrolled++ }, focus() { this.focused++ }, querySelector: () => null, getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }) })
const body = element('body')
const { render } = createRenderer(nodeOps)

const walk = (node, seen = []) => {
  seen.push(node)
  for (const child of node.children) walk(child, seen)
  return seen
}
const textOf = (node) => walk(node).map((n) => n.text ?? '').join('')
const buttons = (root) => [root, body].flatMap((r) => walk(r)).filter((n) => n.tag === 'button')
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

const file = (name) => readFileSync(new URL(`../../../../processes/${name}`, import.meta.url), 'utf8')
const BUNDLED = packageToGraph({ bpmn: file('duyet-de-cuong.bpmn20.xml'), dmns: [{ name: 'duyet-de-cuong.dieu-kien.dmn', xml: file('duyet-de-cuong.dieu-kien.dmn') }] },
  { sources: SOURCES, templates: availableTemplates() })
const KEY = 'duyet-de-cuong'
const STORE_KEY = `dxos.canvas.an.${KEY}`
const PROCESS_PATH = `/admin/canvas/process/${KEY}`
const CHECK = '/admin/canvas/check'
const DEPLOY = '/admin/canvas/deploy'
const graphOf = (process = {}) => {
  const g = structuredClone(BUNDLED.graph)
  Object.assign(g.process, process)
  return g
}
const served = (over = {}) => ({ graph: graphOf(), diagram: BUNDLED.diagram, version: 3, running: 2, ...over })
const echo = (b) => ({ graph: b.graph, findings: [], dataMap: {}, keyStatus: b.baseVersion === null ? 'new' : 'yours', replaces: b.baseVersion === null ? null : { version: 3, running: 2 }, renamed: null })
const draftOf = (graph, baseVersion, extra = {}) => JSON.stringify({ graph, baseVersion, ...extra })
const named = (process) => [{ op: 'setProcess', path: 'process.name', value: process }]
const thrown = (status, body) => () => { throw Object.assign(new Error(body.message), { status, body }) }
const conflict = (version, message = 'Có bản mới') => thrown(409, { message, version })

// `routes` answers by path, each a function of the request's body; what it throws is what the api throws.
async function open({ processKey = KEY, storage = memoryStorage(), routes = {}, wide = true } = {}) {
  const calls = []
  const answers = { '/admin/builder/catalog': () => CATALOG, [PROCESS_PATH]: () => served(), [CHECK]: echo, ...routes }
  globalThis.canvasBoard = null
  globalThis.canvasApi = async (path, options = {}) => {
    calls.push({ path, body: options.body })
    return answers[path](options.body)
  }
  globalThis.localStorage = storage
  globalThis.matchMedia = () => ({ matches: wide, addEventListener() {}, removeEventListener() {} })
  const pageListeners = new Map()
  globalThis.addEventListener = (name, fn) => { pageListeners.set(name, fn) }
  globalThis.removeEventListener = (name) => { pageListeners.delete(name) }
  globalThis.document = { activeElement: null, getElementById: () => null, addEventListener() {}, removeEventListener() {} }
  const navigated = []
  const root = element('root')
  const busy = ref('')
  const reload = ref(0)
  const app = {
    provide: { [RUN]: createRun({ busy, error: ref('') }), [NAVIGATE]: (...args) => navigated.push(args), [REFRESH]: async () => {}, [RELOAD]: reload },
    render: () => h(Canvas, { processKey: processKey ?? undefined, userRoles: ['hanh-chinh'], username: 'an', busy: busy.value }),
  }
  render(h(app), root)
  await settle()
  const screen = {
    root, calls, navigated, storage, pageListeners, reload,
    get board() { return globalThis.canvasBoard },
    text: () => textOf(root) + textOf(body),
    button: (name) => buttons(root).find((b) => textOf(b).trim() === name),
    async click(name) {
      const button = screen.button(name)
      assert.ok(button, `no button "${name}" in: ${screen.text()}`)
      assert.ok(!button.props.disabled, `button "${name}" is disabled`)
      button.props.onClick()
      await settle()
    },
    async emit(event, ...args) {
      screen.board.emit(event, ...args)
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
    saved: () => JSON.parse(storage.getItem(STORE_KEY)),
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

test('a new process starts from the default graph, managed by the role the author holds', async () => {
  const screen = await open({ processKey: null })
  const { graph } = screen.board.props
  assert.deepEqual(graph.nodes.map((n) => [n.id, n.kind, n.position]), [['start', 'start', { x: 0, y: 0 }], ['end1', 'end', { x: 560, y: 0 }]])
  assert.deepEqual(graph.edges, [])
  assert.deepEqual(graph.process.managers, ['hanh-chinh'])
  assert.equal(screen.posted(CHECK)[0].body.baseVersion, null)
  assert.match(screen.text(), /Quy trình chưa đặt tên/)
})

test('a bundled process opens laid out once, with no undo step and no draft', async () => {
  const screen = await open()
  const { graph } = screen.board.props
  assert.equal(graph.process.name, 'Duyệt đề cương học phần')
  const placed = autoLayout(BUNDLED.graph)
  for (const n of graph.nodes) assert.deepEqual(n.position, placed[n.id])
  await screen.emit('undo')
  assert.deepEqual(screen.board.props.graph.nodes.map((n) => n.position), graph.nodes.map((n) => n.position), 'the layout is not an edit to undo')
  screen.pageListeners.get('pagehide')()
  assert.equal(screen.storage.getItem(STORE_KEY), null, 'opening and leaving leaves nothing to offer')
  assert.match(screen.text(), /Duyệt đề cương học phần/)
})

test('a view-only process shows its reasons and the diagram, never the board, and is not checked', async () => {
  const graph = { ...graphOf(), viewOnly: { reasons: ['Không đọc được bảng quyết định "x" trên nền tảng'] } }
  const screen = await open({ routes: { [PROCESS_PATH]: () => served({ graph }) } })
  assert.match(screen.text(), /Không đọc được bảng quyết định "x"/)
  assert.match(screen.text(), /Sơ đồ các bước/)
  assert.equal(screen.board, null)
  assert.equal(screen.button('Triển khai bản mới'), undefined)
  assert.deepEqual(screen.posted(CHECK), [])
})

test('a phone shows the diagram of a process, and creating there asks for a computer', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 3) })
  const phone = await open({ wide: false, storage })
  assert.equal(phone.board, null)
  assert.match(phone.text(), /Sơ đồ các bước/)
  assert.doesNotMatch(phone.text(), /Có bản nháp/)
  assert.ok(storage.getItem(STORE_KEY), 'a phone leaves the draft for the computer')
  assert.deepEqual(phone.posted(CHECK), [])
  phone.close()
  const creating = await open({ processKey: null, wide: false })
  assert.match(creating.text(), /Hãy mở trên máy tính để vẽ quy trình\./)
  assert.deepEqual(creating.calls, [])
})

test('a draft other than the server offers to restore, and restoring keeps its base version', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 2) })
  const screen = await open({ storage, routes: { [DEPLOY]: conflict(3) } })
  assert.match(screen.text(), /Có bản nháp chưa triển khai/)
  assert.match(screen.text(), /đã đổi từ 2 sang 3/)
  assert.equal(screen.board, null, 'the board waits for the answer')
  assert.deepEqual(screen.posted(CHECK), [], 'nothing is checked before the answer')
  await screen.click('Khôi phục bản nháp')
  assert.equal(screen.board.props.graph.process.name, 'Của tôi')
  assert.equal(screen.posted(CHECK).at(-1).body.baseVersion, 2)
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  assert.equal(screen.posted(DEPLOY)[0].body.baseVersion, 2)
  assert.match(screen.text(), /Đã có phiên bản 3 mới hơn/)
})

test('"Bỏ bản nháp" removes the draft and shows the server graph; leaving without an answer keeps it', async () => {
  const draft = draftOf(graphOf({ name: 'Của tôi' }), 3)
  const storage = memoryStorage({ [STORE_KEY]: draft })
  const first = await open({ storage })
  first.close()
  assert.equal(storage.getItem(STORE_KEY), draft)
  const second = await open({ storage })
  await second.click('Bỏ bản nháp')
  assert.equal(storage.getItem(STORE_KEY), null)
  assert.equal(second.board.props.graph.process.name, 'Duyệt đề cương học phần')
})

test('a draft whose only change is a moved block is offered; one equal with its positions is finished with', async () => {
  const placed = autoLayout(BUNDLED.graph)
  const laidOut = () => ({ ...graphOf(), nodes: graphOf().nodes.map((n) => ({ ...n, position: placed[n.id] })) })
  const moved = laidOut()
  moved.nodes[0].position = { x: 999, y: 999 }
  const storage = memoryStorage({ [STORE_KEY]: draftOf(moved, 3) })
  const first = await open({ storage })
  assert.match(first.text(), /Có bản nháp chưa triển khai/)
  await first.click('Khôi phục bản nháp')
  assert.deepEqual(first.board.props.graph.nodes[0].position, { x: 999, y: 999 })
  first.close()
  const same = memoryStorage({ [STORE_KEY]: draftOf(laidOut(), 3) })
  const second = await open({ storage: same })
  assert.doesNotMatch(second.text(), /Có bản nháp/)
  assert.equal(same.getItem(STORE_KEY), null)
})

test('a draft that is not a canvas graph is dropped without an offer, and the screen opens', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf({ ...graphOf({ name: 'Bản cũ' }), format: 'dxos-canvas/0' }, 3) })
  const screen = await open({ storage })
  assert.doesNotMatch(screen.text(), /Có bản nháp/)
  assert.equal(storage.getItem(STORE_KEY), null)
  assert.equal(screen.board.props.graph.process.name, 'Duyệt đề cương học phần')
})

test('a stored draft with no graph is dropped, and the screen opens with no offer', async () => {
  const storage = memoryStorage({ [STORE_KEY]: JSON.stringify({ graph: null, baseVersion: 3 }) })
  const screen = await open({ storage })
  assert.doesNotMatch(screen.text(), /Có bản nháp/)
  assert.equal(storage.getItem(STORE_KEY), null)
  assert.equal(screen.board.props.graph.process.name, 'Duyệt đề cương học phần')
})

test('an op writes the draft, leaving writes it at once, and the pill says it is saved', async () => {
  const screen = await open()
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')()
  await settle()
  assert.deepEqual([screen.saved().graph.process.name, screen.saved().baseVersion], ['Tên mới', 3])
  assert.equal('overwrites' in screen.saved(), false)
  assert.match(screen.text(), /Bản nháp · đã lưu/)
  await screen.emit('ops', named('Tên khác'))
  assert.doesNotMatch(screen.text(), /Bản nháp · đã lưu/, 'not saved again until the write lands')
})

test('a blocked storage does not stop the screen and an edit reports it', async () => {
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
  const screen = await open({ storage: blocked })
  assert.ok(screen.board)
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')()
  await settle()
  assert.match(screen.text(), /Trình duyệt không lưu được bản nháp/)
  assert.match(screen.text(), /Chưa lưu được bản nháp/)
})

test('the draft of a process deleted since (404) is offered with no base', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 3) })
  const screen = await open({ storage, routes: { [PROCESS_PATH]: thrown(404, { message: 'Không tìm thấy quy trình' }) } })
  assert.match(screen.text(), /Có bản nháp chưa triển khai/)
  assert.match(screen.text(), /Không tìm thấy quy trình/)
  await screen.click('Khôi phục bản nháp')
  assert.equal(screen.board.props.graph.process.name, 'Của tôi')
  assert.equal(screen.posted(CHECK).at(-1).body.baseVersion, 3)
})

test('a check answer is adopted: the prepared graph and its findings reach the board', async () => {
  const finding = { severity: 'warning', code: 'w', message: 'Cảnh báo A', node: 'tbmReview' }
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), graph: { ...b.graph, process: { ...b.graph.process, doc: 'đã chuẩn bị' } }, findings: [finding] }) } })
  assert.equal(screen.board.props.graph.process.doc, 'đã chuẩn bị')
  assert.deepEqual(screen.board.props.findings, [finding])
  assert.match(screen.text(), /Sẵn sàng triển khai/)
  screen.pageListeners.get('pagehide')()
  assert.equal(screen.storage.getItem(STORE_KEY), null, 'an answer writes no draft')
})

test('an answer to an older graph is not adopted, and the graph drawn since is asked', async () => {
  let release
  let first = true
  const screen = await open({ routes: { [CHECK]: (b) => {
    if (!first) return echo(b)
    first = false
    return new Promise((resolve) => { release = () => resolve({ ...echo(b), graph: { ...b.graph, process: { ...b.graph.process, doc: 'cũ' } } }) })
  } } })
  await screen.emit('ops', named('Tên mới'))
  release()
  await settle()
  const asked = screen.posted(CHECK)
  assert.equal(asked.length, 2)
  assert.equal(asked[1].body.graph.process.name, 'Tên mới')
  assert.equal(screen.board.props.graph.process.name, 'Tên mới')
  assert.equal(screen.board.props.graph.process.doc, '', 'the stale answer never reached the board')
})

test('an edit is checked again after a pause', async (t) => {
  const screen = await open()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await screen.emit('ops', named('Tên mới'))
  assert.equal(screen.posted(CHECK).length, 1)
  t.mock.timers.tick(799)
  await settle()
  assert.equal(screen.posted(CHECK).length, 1)
  t.mock.timers.tick(1)
  await settle()
  assert.equal(screen.posted(CHECK).length, 2)
  assert.equal(screen.posted(CHECK)[1].body.graph.process.name, 'Tên mới')
})

test('a failed check shows the banner and keeps deploy off', async () => {
  const screen = await open({ routes: { [CHECK]: () => { throw new Error('mất mạng') } } })
  assert.match(screen.text(), /Chưa kiểm tra được với máy chủ\. Bản nháp vẫn còn, hệ thống sẽ kiểm tra lại khi bạn sửa\./)
  assert.ok(screen.button('Triển khai bản mới').props.disabled)
})

test('an error finding counts on the status bar and keeps deploy off', async () => {
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [{ severity: 'error', code: 'e', message: 'Lỗi A', node: 'tbmReview' }] }) } })
  assert.equal(screen.named('c-errors').props['aria-label'], '1 lỗi, mở danh sách')
  assert.ok(screen.button('Triển khai bản mới').props.disabled)
  screen.named('c-errors').props.onClick()
  await settle()
  assert.match(screen.text(), /Lỗi A/)
})

test('warnings with no error open the list from the status bar, beside "Sẵn sàng triển khai"', async () => {
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [{ severity: 'warning', code: 'w', message: 'Cảnh báo A' }, { severity: 'warning', code: 'w', message: 'Cảnh báo B' }] }) } })
  assert.equal(screen.named('c-warnings').props['aria-label'], '2 cảnh báo, mở danh sách')
  assert.match(screen.text(), /Sẵn sàng triển khai/)
  assert.equal(screen.button('Triển khai bản mới').props.disabled, false)
  screen.named('c-warnings').props.onClick()
  await settle()
  assert.match(screen.text(), /Cảnh báo B/)
})

test('a deploy sends the graph and base version, deletes the draft for good and goes to the list', async () => {
  const screen = await open({ routes: { [DEPLOY]: () => ({ key: KEY, version: 4 }), [CHECK]: (b) => ({ ...echo(b), findings: [{ severity: 'warning', code: 'w', message: 'Cảnh báo A' }], renamed: { from: 'a', to: 'b' } }) } })
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')()
  assert.ok(screen.storage.getItem(STORE_KEY))
  await screen.click('Triển khai bản mới')
  assert.match(screen.text(), /2 .* đang chạy giữ/)
  assert.match(screen.text(), /Đổi tên/)
  assert.match(screen.text(), /Còn 1 cảnh báo/)
  await screen.confirm()
  const sent = screen.posted(DEPLOY)[0].body
  assert.deepEqual([sent.graph.process.name, sent.baseVersion], ['Tên mới', 3])
  assert.equal(screen.storage.getItem(STORE_KEY), null)
  screen.pageListeners.get('pagehide')()
  assert.equal(screen.storage.getItem(STORE_KEY), null, 'nothing writes the draft back')
  assert.deepEqual(screen.navigated.at(-1), ['admin'])
})

test('a deploy refused with findings closes the dialog and opens the list, whose rows lead to the block or the process', async () => {
  const findings = [{ severity: 'warning', code: 'w', message: 'Cảnh báo B' }, { severity: 'error', code: 'e', message: 'Lỗi trên khối', node: 'tbmReview' }]
  const screen = await open({ routes: { [DEPLOY]: thrown(400, { message: 'Bản thiết kế còn lỗi', findings }) } })
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  assert.equal(screen.dialogOpen(), false)
  assert.equal(screen.named('c-finding-0').children.map(textOf).join('').trim(), '⚠ Lỗi trên khối', 'errors first')
  screen.named('c-finding-0').props.onClick()
  await settle()
  assert.deepEqual(screen.board.focused, ['tbmReview'])
  assert.equal(screen.board.props.selection, 'tbmReview')
  screen.named('c-errors').props.onClick()
  await settle()
  screen.named('c-finding-1').props.onClick()
  await settle()
  assert.match(screen.text(), /Thông tin quy trình/, 'a finding with no block opens the process dialog')
})

test('any other deploy failure stays in the dialog', async () => {
  const screen = await open({ routes: { [DEPLOY]: thrown(500, { message: 'Lỗi máy chủ' }) } })
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  assert.ok(screen.dialogOpen())
  assert.match(screen.text(), /Lỗi máy chủ/)
})

test('each kind of 409 says what happened and keeps the draft', async () => {
  for (const [version, said] of [[4, /Đã có phiên bản 4 mới hơn/], [2, /Máy chủ không có phiên bản 3 mà bản này dựa trên; mới nhất là phiên bản 2/], [null, /Quy trình đã bị xóa\./]]) {
    const screen = await open({ routes: { [DEPLOY]: conflict(version, 'Quy trình đã bị xóa') } })
    await screen.emit('ops', named('Tên mới'))
    await screen.click('Triển khai bản mới')
    await screen.confirm()
    assert.match(screen.text(), said)
    assert.match(screen.text(), /Bản của bạn vẫn còn đây/)
    assert.ok(screen.button('Triển khai bản mới').props.disabled)
    assert.equal(screen.button('Mở bản mới') !== undefined, version !== null)
    screen.pageListeners.get('pagehide')()
    assert.equal(screen.saved().graph.process.name, 'Tên mới')
    screen.close()
    body.children = []
  }
  const creating = await open({ processKey: null, routes: { [DEPLOY]: conflict(5) } })
  await creating.click('Triển khai bản mới')
  await creating.confirm()
  assert.match(creating.text(), /Quy trình trùng tên này đã có trên máy chủ, phiên bản 5\./)
})

test('"Giữ bản của tôi" takes the newer version as the base and asks again, naming what it replaces', async () => {
  let deploys = 0
  const screen = await open({ routes: {
    [DEPLOY]: (b) => (deploys++ ? { key: KEY, version: 5 } : conflict(4)(b)),
    [PROCESS_PATH]: () => served({ version: 4, running: 1 }),
  } })
  await screen.emit('ops', named('Tên mới'))
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  await screen.click('Giữ bản của tôi')
  assert.equal(screen.posted(CHECK).at(-1).body.baseVersion, 4)
  assert.ok(screen.dialogOpen())
  assert.match(screen.text(), /thay thế phiên bản 4/)
  screen.pageListeners.get('pagehide')()
  assert.deepEqual([screen.saved().baseVersion, screen.saved().overwrites], [4, 4])
  await screen.confirm()
  assert.equal(screen.posted(DEPLOY)[1].body.baseVersion, 4)
  assert.deepEqual(screen.navigated.at(-1), ['admin'])
})

test('"Giữ bản của tôi" on a process that is gone makes it a new one, with no base and nothing it replaces running', async () => {
  let deploys = 0
  const screen = await open({ routes: { [DEPLOY]: (b) => (deploys++ ? { key: KEY, version: 1 } : conflict(null, 'Quy trình đã bị xóa')(b)) } })
  await screen.emit('ops', named('Tên mới'))
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  assert.equal(screen.button('Mở bản mới'), undefined)
  await screen.click('Giữ bản của tôi')
  assert.equal(screen.posted(CHECK).at(-1).body.baseVersion, null)
  assert.ok(screen.dialogOpen())
  assert.doesNotMatch(screen.text(), /đang chạy giữ/)
  assert.doesNotMatch(screen.text(), /Đổi tên/)
  screen.pageListeners.get('pagehide')()
  assert.deepEqual([screen.saved().baseVersion, screen.saved().overwrites], [null, undefined])
  await screen.confirm()
  assert.equal(screen.posted(DEPLOY)[1].body.baseVersion, null)
})

test('"Mở bản mới" keeps the draft and says why when the newer version is view-only', async () => {
  let version = 3
  const screen = await open({ routes: {
    [DEPLOY]: conflict(4),
    [PROCESS_PATH]: () => (version === 3 ? served() : served({ version: 4, graph: { ...graphOf(), viewOnly: { reasons: ['Bản mới viết tay'] } } })),
  } })
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')()
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  version = 4
  await screen.click('Mở bản mới')
  assert.match(screen.text(), /Chưa mở được bản mới: Bản mới viết tay/)
  assert.equal(screen.board.props.graph.process.name, 'Tên mới')
  assert.equal(screen.saved().graph.process.name, 'Tên mới')
})

test('"Mở bản mới" while editing shows the newer version and drops the draft only once it is read', async () => {
  let version = 3
  const screen = await open({ routes: {
    [DEPLOY]: conflict(4),
    [PROCESS_PATH]: () => (version === 3 ? served() : served({ version: 4, graph: graphOf({ name: 'Bản mới' }) })),
  } })
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')()
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  version = 4
  await screen.click('Mở bản mới')
  assert.equal(screen.board.props.graph.process.name, 'Bản mới')
  assert.equal(screen.storage.getItem(STORE_KEY), null)
  assert.equal(screen.posted(CHECK).at(-1).body.baseVersion, 4)
  assert.doesNotMatch(screen.text(), /Bản của bạn vẫn còn đây/)
  assert.doesNotMatch(screen.text(), /Bản nháp · đã lưu/, 'the deleted draft is not shown as saved')
  await screen.emit('ops', named('Sửa tiếp'))
  screen.pageListeners.get('pagehide')()
  assert.equal(screen.saved().graph.process.name, 'Sửa tiếp', 'edits after it are saved again')
})

test('"Mở bản mới" keeps the draft when the newer version cannot be read', async () => {
  let reads = 0
  const screen = await open({ routes: { [DEPLOY]: conflict(4), [PROCESS_PATH]: () => (reads++ ? thrown(500, { message: 'Hỏng' })() : served()) } })
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')()
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  await screen.click('Mở bản mới')
  assert.match(screen.text(), /Chưa mở được bản mới: Hỏng/)
  assert.equal(screen.saved().graph.process.name, 'Tên mới')
})

test('"Mở bản mới" while creating goes to the address of the process that now exists', async () => {
  const storage = memoryStorage()
  const screen = await open({ processKey: null, storage, routes: {
    [CHECK]: (b) => ({ ...echo(b), graph: { ...b.graph, process: { ...b.graph.process, key: 'quy-trinh-moi' } } }),
    [DEPLOY]: conflict(5),
    '/admin/canvas/process/quy-trinh-moi': () => served({ version: 5 }),
  } })
  await screen.emit('ops', named('Quy trình mới'))
  screen.pageListeners.get('pagehide')()
  assert.ok(storage.getItem('dxos.canvas.an.+moi'))
  await screen.click('Triển khai bản mới')
  await screen.confirm()
  await screen.click('Mở bản mới')
  assert.deepEqual(screen.navigated.at(-1), ['canvasOpen', { key: 'quy-trinh-moi' }])
  assert.equal(storage.getItem('dxos.canvas.an.+moi'), null)
})

test('undo and redo come from the board', async () => {
  const screen = await open()
  await screen.emit('ops', named('A'))
  assert.equal(screen.board.props.graph.process.name, 'A')
  await screen.emit('undo')
  assert.equal(screen.board.props.graph.process.name, 'Duyệt đề cương học phần')
  await screen.emit('redo')
  assert.equal(screen.board.props.graph.process.name, 'A')
  await screen.emit('ops', [])
  await screen.emit('undo')
  assert.equal(screen.board.props.graph.process.name, 'Duyệt đề cương học phần', 'an empty op list is no undo step')
})

test('"Làm mới" with a graph open reads the catalog again and nothing else', async () => {
  const screen = await open()
  await screen.emit('ops', named('Tên mới'))
  const before = screen.calls.length
  screen.reload.value++
  await settle()
  assert.deepEqual(screen.calls.slice(before).map((c) => c.path), ['/admin/builder/catalog'])
  assert.equal(screen.board.props.graph.process.name, 'Tên mới')
})

test('selecting a block opens the inspector beside the board', async () => {
  const screen = await open()
  assert.equal(screen.board.props.editing, false)
  await screen.emit('select', 'tbmReview')
  assert.equal(screen.board.props.editing, true)
  assert.ok(screen.named('i-name'))
  screen.named('i-close').props.onClick()
  await settle()
  assert.equal(screen.board.props.selection, null)
})

test('selecting an edge keeps the inspector closed and passes the selection back to the board', async () => {
  const screen = await open()
  const edge = screen.board.props.graph.edges[0].id
  await screen.emit('select', edge)
  assert.equal(screen.board.props.selection, edge)
  assert.equal(screen.board.props.editing, false)
  assert.equal(screen.named('i-name'), undefined)
})

test('the list page reaches the canvas before P6 (Decision 8)', () => {
  const admin = readFileSync(new URL('../Admin.vue', import.meta.url), 'utf8')
  assert.match(admin, /navigate\('canvasOpen', \{ key: row\.key \}\)">Khung vẽ<span class="sr-only"> \{\{ processTitle\(row\) \}\}<\/span>/)
  assert.match(admin, /navigate\('canvas'\)">Vẽ \{\{ t\('quyTrinh'\) \}\} mới</)
  const app = readFileSync(new URL('../../App.vue', import.meta.url), 'utf8')
  assert.match(app, /defineAsyncComponent\(\(\) => import\('\.\/screens\/Canvas\.vue'\)\)/)
})

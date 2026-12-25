// SPDX-License-Identifier: Apache-2.0
// The canvas screen's draft, check, deploy and conflict wiring, driven through the real Canvas.vue. The board is a stub that records its props and emits what Vue Flow would; the api answers by path.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
import { createRenderer, h, nextTick, ref } from 'vue'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN, createRun } from '../../../core/run.ts'
import { CATALOG } from './test-catalog.ts'
import { packageToGraph } from '../../../../../server/canvas/codec.ts'
import { SOURCES } from '../../../../../test/support/test-sources.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { autoLayout } from '../model/layout.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { selectApp, type AppDraft } from '../../../../../server/studio/generic.ts'
import { canvasNoteText } from '../model/assistant.ts'
import { routeOf } from '../../../core/router.ts'
import type { ApprovalNode, BoardOverlay, CanvasBranchRow, CanvasDataMap, CanvasField, CanvasFinding, CanvasGraph, CanvasProcessMeta, CanvasTable, GraphOp, PathViewStep, RuleNode, StartNode, StorageLike } from '../model/types.ts'

await import('../../../../dev/render-sfc.mts')
// Registered after the .vue hook, so it runs first: web/src/core/api.ts reads import.meta.env, which only Vite gives, and the real
// board needs a browser.
register(`data:text/javascript,${encodeURIComponent(`
  export async function load(url, context, next) {
    if (url.endsWith('/src/core/api.ts')) return { format: 'module', shortCircuit: true, source: 'export const api = (...args) => globalThis.canvasApi(...args)' }
    if (url.endsWith('/canvas/model/app-builder.ts')) return { format: 'module', shortCircuit: true, source: "export const hasInstallDialog = () => true; export const loadInstallDialog = async () => ({ props: ['roles', 'registers', 'workflows'], emits: ['install', 'close'], setup(props, { emit }) { globalThis.installDialog = { props, emit }; return () => null } }); export const loadPageBuilder = async () => ({ props: ['graph', 'workspace', 'roles', 'registers', 'workflows', 'readonly', 'focus'], emits: ['update:workspace', 'repair'], setup(props, { emit }) { globalThis.pageBuilder = { props, emit }; return () => null } })" }
    if (url.endsWith('/canvas/components/CanvasBoard.vue')) return { format: 'module', shortCircuit: true, source: \`
      import { h } from 'vue'
      export default {
        props: { graph: Object, findings: Array, dataMap: Object, selection: Array, editing: Boolean, overlay: Object, assistantNotes: Object, tryOpen: Boolean, rightInset: Function },
        emits: ['ops', 'select', 'toggle', 'select-many', 'undo', 'redo', 'unresolved', 'note-text', 'note-link', 'open-setup', 'run-state'],
        setup(props, { emit, expose, slots }) {
          const board = { props, emit, focused: [], revealed: [], started: [], calls: [] }
          globalThis.canvasBoard = board
          const log = (name) => (...args) => board.calls.push([name, ...args])
          expose({
            focusNode(id) {
              board.focused.push(id)
              if (board.asyncFocus) return Promise.resolve().then(() => emit('select', id))
              emit('select', id)
            }, revealNode(id) { board.revealed.push(id) }, viewCentre: () => ({ x: 400, y: 300 }),
            fit: log('fit'), start: log('start'), showPoint: log('showPoint'), focus: log('focus'), startRun(steps, opts) { board.started.push([steps, opts]) },
            run: { pause: log('pause'), resume: log('resume'), next: log('next'), setStep: log('setStep'), setSpeed: log('setSpeed'), restart: log('restart'), stop: log('stop'), focusNode: log('focusNode'), viewPath: log('viewPath'), focusEdge: log('focusEdge') },
          })
          return () => h('div', { id: 'board' }, slots.card?.())
        },
      }\` }
    return next(url, context)
  }`)}`)
const { default: Canvas } = await import('../Canvas.vue')

type FakeProps = {
  id?: string
  role?: string
  class?: string
  disabled?: boolean
  type?: string
  'aria-pressed'?: boolean
  'aria-label'?: string
  'aria-hidden'?: string
  'data-lookup-name'?: string
  'data-table-key'?: string
  'data-row-id'?: string
  'data-selected-field-id'?: string
  onClick: () => void
  onInput: (e: unknown) => void
  onChange: (e: unknown) => void
  onSubmit: (e: unknown) => void
  [k: string]: unknown
}
type FakeNode = {
  tag?: string
  text?: string
  style: Record<string, string>
  scrolled: number
  focused: number
  props: FakeProps
  children: FakeNode[]
  parent: FakeNode | null
  addEventListener?: () => void
  removeEventListener?: () => void
  scrollIntoView?: () => void
  focus?: () => void
  querySelector?: () => null
  getBoundingClientRect?: () => Record<string, number>
}
type FakeOverlay = {
  mode: BoardOverlay['mode']
  shown: Set<string>
  visited: Set<string>
  current: string | null
  edges: Set<string>
  uncovered: string[]
  variable?: string
  path?: string[]
}
type FakeBoard = {
  props: {
    graph: CanvasGraph
    findings: CanvasFinding[]
    dataMap: CanvasDataMap
    selection: string[]
    editing: boolean
    overlay: FakeOverlay | null
    assistantNotes: Record<string, number>
    tryOpen: boolean
  }
  emit: (event: string, ...args: unknown[]) => void
  focused: string[]
  revealed: string[]
  started: [PathViewStep[], unknown][]
  calls: [string, ...unknown[]][]
  asyncFocus?: boolean
}
type RouteBody = {
  graph: CanvasGraph
  baseVersion: number | null
  part: number
  runs: unknown[]
  aiCriteria?: string[]
  files?: { name: string }[]
  mapping?: Record<string, string>
  spec?: Record<string, unknown>
  [k: string]: unknown
}
type ApiCall = { path: string; body: RouteBody }
type SavedDraft = { graph: CanvasGraph; baseVersion: number | null; overwrites?: number | null }

const nodeOps = {
  insert(el: FakeNode, parent: FakeNode, anchor: FakeNode | null) {
    el.parent?.children.splice(el.parent.children.indexOf(el), 1)
    el.parent = parent
    const at = anchor ? parent.children.indexOf(anchor) : -1
    if (at < 0) parent.children.push(el)
    else parent.children.splice(at, 0, el)
  },
  remove(el: FakeNode) {
    el.parent?.children.splice(el.parent.children.indexOf(el), 1)
    el.parent = null
  },
  createElement: (tag: string): FakeNode => element(tag),
  createText: (text: string): FakeNode => plain({ text }),
  createComment: (): FakeNode => plain({ text: '' }),
  setText(node: FakeNode, text: string) { node.text = text },
  setElementText(el: FakeNode, text: string) {
    el.children = text === '' ? [] : [Object.assign(plain({ text }), { parent: el })]
  },
  parentNode: (node: FakeNode): FakeNode | null => node.parent,
  nextSibling(node: FakeNode): FakeNode | null {
    const list = node.parent?.children ?? []
    return list[list.indexOf(node) + 1] ?? null
  },
  querySelector: () => body,
  patchProp(el: FakeNode, key: string, _: unknown, next: unknown) { el.props[key] = next },
}
// assert prints enumerable fields with customInspect off, and the tree is cyclic and holds Vue internals (a failing
// assert.equal(node, undefined) once ate the machine's RAM): so parent, children and props are not enumerable.
const hidden = (value: unknown): PropertyDescriptor => ({ value, writable: true, configurable: true, enumerable: false })
const plain = (extra: Record<string, unknown>): FakeNode => Object.defineProperties({ [Symbol.for('nodejs.util.inspect.custom')](this: FakeNode) { return `<${this.tag ?? '#text'}${this.props?.id ? '#' + this.props.id : ''}>` }, ...extra }, { props: hidden({}), children: hidden([]), parent: hidden(null) }) as unknown as FakeNode
const element = (tag: string): FakeNode => plain({ tag, style: {}, scrolled: 0, focused: 0, addEventListener() {}, removeEventListener() {}, scrollIntoView(this: FakeNode) { this.scrolled++ }, focus(this: FakeNode) { this.focused++ }, querySelector: () => null, getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }) })
const body = element('body')
const { render } = createRenderer<FakeNode, FakeNode>(nodeOps as unknown as Parameters<typeof createRenderer<FakeNode, FakeNode>>[0])

const walk = (node: FakeNode, seen: FakeNode[] = []): FakeNode[] => {
  seen.push(node)
  for (const child of node.children) walk(child, seen)
  return seen
}
// Picks an option of a UiSelect (its button has the id; the list is teleported under body).
const choose = async (screen: Screen, id: string, label: string) => {
  screen.find(id).props.onClick()
  await settle()
  walk(body).find((n) => n.props?.role === 'option' && textOf(n).trim() === label)!.props.onClick()
  await settle()
}
// The open screen and what it teleports: a step is edited in the panel, a form and a rule table in a dialog.
const everywhere = (): FakeNode[] => [opened.at(-1)!.root, body].flatMap((r) => walk(r))
const textOf = (node: FakeNode): string => walk(node).map((n) => n.text ?? '').join('')
const buttons = (root: FakeNode): FakeNode[] => [root, body].flatMap((r) => walk(r)).filter((n) => n.tag === 'button')
const settle = async () => {
  for (let i = 0; i < 12; i++) {
    await new Promise((resolve) => { setImmediate(resolve) })
    await nextTick()
  }
}
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return { data, get length() { return data.size }, key: (i: number) => [...data.keys()][i] ?? null, getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
}

const file = (name: string) => readFileSync(new URL(`../../../../../processes/${name}`, import.meta.url), 'utf8')
const BUNDLED = packageToGraph({ bpmn: file('duyet-de-cuong.bpmn20.xml'), dmns: [{ name: 'duyet-de-cuong.dieu-kien.dmn', xml: file('duyet-de-cuong.dieu-kien.dmn') }] },
  { sources: SOURCES, templates: availableTemplates() })
const KEY = 'duyet-de-cuong'
const STORE_KEY = `placetflow.canvas.an.${KEY}`
// What a browser keeps for a draft: the slot of a tab, else the single one from before tabs had slots.
const keptAt = (storage: StorageLike, base: string): string | null => [...(storage as ReturnType<typeof memoryStorage>).data.keys()].filter((k) => !k.endsWith('.goiY')).find((k) => k.startsWith(base + '~') || k === base) ?? null
const kept = (storage: StorageLike, base: string): string | null => { const key = keptAt(storage, base); return key && storage.getItem(key) }
const PROCESS_PATH = `/admin/canvas/process/${KEY}`
const CHECK = '/admin/canvas/check'
const DEPLOY = '/admin/canvas/deploy'
const READINESS = '/admin/canvas-readiness'
const HEAD_SOURCES = [{ view: 'can_bo', nhan: 'Hồ sơ nhân viên', ca_nhan: true, cot_nhom_duyet: ['nhom_truong_don_vi'], cot: { ma_cb: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, nhom_truong_don_vi: { nhan: 'Nhóm duyệt', kieu: 'text', thu_tu: 2 } } }]
const READY = { units: 4, unitsWithoutHead: [{ ma: 'k', ten: 'Kho' }], usersWithoutUnit: 0, rolesWithoutHolder: [], myGroups: ['hanh-chinh'], canManageOrg: true }
const graphOf = (process: Partial<CanvasProcessMeta> = {}) => {
  const g = structuredClone(BUNDLED.graph)
  Object.assign(g.process, process)
  return g
}
const served = (over: Record<string, unknown> = {}) => ({ graph: graphOf(), diagram: BUNDLED.diagram, version: 3, running: 2, ...over })
const echo = (b: RouteBody) => ({ graph: b.graph, findings: [], dataMap: {}, keyStatus: b.baseVersion === null ? 'new' : 'yours', replaces: b.baseVersion === null ? null : { version: 3, running: 2 }, renamed: null })
const draftOf = (graph: unknown, baseVersion: number | null, extra: Record<string, unknown> = {}) => JSON.stringify({ graph, baseVersion, ...extra })
const named = (process: string): GraphOp[] => [{ op: 'setProcess', path: 'process.name', value: process }]
const thrown = (status: number, body: { message: string; [k: string]: unknown }): ((b?: RouteBody) => never) => () => { throw Object.assign(new Error(body.message), { status, body }) }
const conflict = (version: number | null, message = 'Có bản mới') => thrown(409, { message, version })

// `routes` answers by path, each a function of the request's body; what it throws is what the api throws.
async function open({ processKey = KEY as string | null, storage = memoryStorage() as StorageLike, routes = {}, wide = true, reduced = false, describe, draft, serverDraft, focusField, appId, query = { xem: 'so-do' } }: { processKey?: string | null; storage?: StorageLike; routes?: Record<string, (body: RouteBody) => unknown>; wide?: boolean; reduced?: boolean; describe?: string; draft?: string; serverDraft?: string; focusField?: string; appId?: string; query?: Record<string, string> } = {}) {
  const calls: ApiCall[] = []
  const answers: Record<string, (body: RouteBody) => unknown> = { '/admin/builder/catalog': () => CATALOG, [PROCESS_PATH]: () => served(), [CHECK]: echo, [READINESS]: () => READY, '/admin/canvas/try-batch': () => ({ results: [] }), ...routes };
  (globalThis as unknown as Record<string, unknown>).canvasBoard = null;
  (globalThis as unknown as Record<string, unknown>).canvasApi = async (path: string, options: { body?: RouteBody } = {}) => {
    calls.push({ path, body: options.body! })
    return answers[path](options.body!)
  };
  (globalThis as unknown as Record<string, unknown>).localStorage = storage;
  (globalThis as unknown as Record<string, unknown>).matchMedia = (q: string) => ({ matches: q.includes('reduced-motion') ? reduced : wide, addEventListener() {}, removeEventListener() {} })
  const pageListeners = new Map<string, () => void>();
  (globalThis as unknown as Record<string, unknown>).addEventListener = (name: string, fn: () => void) => { pageListeners.set(name, fn) };
  (globalThis as unknown as Record<string, unknown>).removeEventListener = (name: string) => { pageListeners.delete(name) }
  const addresses: string[] = [];
  (globalThis as unknown as Record<string, unknown>).history = { replaceState: (_s: unknown, _t: unknown, url: string) => addresses.push(url) }
  const docListeners = new Map<string, Set<(e: unknown) => void>>();
  (globalThis as unknown as Record<string, unknown>).document = {
    activeElement: null,
    getElementById: () => null,
    querySelector: () => null,
    addEventListener: (name: string, fn: (e: unknown) => void) => {
      if (!docListeners.has(name)) docListeners.set(name, new Set())
      docListeners.get(name)!.add(fn)
    },
    removeEventListener: (name: string, fn: (e: unknown) => void) => { docListeners.get(name)?.delete(fn) },
  }
  const navigated: unknown[][] = []
  const root = element('root')
  const busy = ref('')
  const reload = ref(0)
  const app = {
    provide: { [RUN]: createRun({ busy, error: ref('') }), [NAVIGATE]: (...args: unknown[]) => navigated.push(args), [REFRESH]: async () => {}, [RELOAD]: reload, [ROUTE]: ref({ name: 'canvasOpen', params: {}, query }) },
    render: () => h(Canvas, { processKey: processKey ?? undefined, userRoles: ['hanh-chinh'], username: 'an', busy: busy.value, describe, draft, serverDraft, focusField, appId }),
  }
  render(h(app), root)
  await settle()
  const screen = {
    root, calls, navigated, storage, pageListeners, docListeners, reload, addresses,
    get board(): FakeBoard { return (globalThis as unknown as { canvasBoard: FakeBoard }).canvasBoard },
    text: () => textOf(root) + textOf(body),
    button: (name: string) => { const all = [...buttons(root), ...buttons(body)]; return (all.find((b) => textOf(b).trim() === name) ?? all.find((b) => b.props['aria-label'] === name)) as FakeNode },
    async click(name: string) {
      const button = screen.button(name)
      assert.ok(button, `no button "${name}" in: ${screen.text()}`)
      assert.ok(!button.props.disabled, `button "${name}" is disabled`)
      button.props.onClick()
      await settle()
    },
    // Opens the "⋯" menu and reads its actions.
    async menu() {
      if (!walk(root).some((n) => n.props?.['data-item'])) walk(screen.named('c-more')).find((n) => n.tag === 'button')!.props.onClick()
      await settle()
      return walk(root).map((n) => n.props?.['data-item'] as string).filter(Boolean)
    },
    async more(id: string) {
      await screen.menu()
      walk(root).find((n) => n.props?.['data-item'] === id)!.props.onClick()
      await settle()
    },
    // Undo and redo are icon buttons: the harness finds them by id.
    async undo() {
      assert.ok(!screen.named('c-undo').props.disabled, 'there is something to undo')
      screen.named('c-undo').props.onClick()
      await settle()
    },
    async emit(event: string, ...args: unknown[]) {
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
    named: (id: string) => walk(root).find((n) => n.props?.id === id) as FakeNode,
    // Also under `body`, where a dialog teleports.
    find: (id: string) => [root, body].flatMap((r) => walk(r)).find((n) => n.props?.id === id) as FakeNode,
    posted: (path: string) => calls.filter((c) => c.path === path && c.body),
    saved: () => JSON.parse(kept(storage, STORE_KEY)!) as SavedDraft,
    close() { render(null, root) },
  }
  // assert prints both sides of a failure: this tree is cyclic and holds Vue internals, and printing it once ate the machine's memory.
  Object.defineProperty(screen, 'root', { enumerable: false })
  opened.push(screen)
  return screen
}
type Screen = Awaited<ReturnType<typeof open>>
const opened: { root: FakeNode; close(): void }[] = []
afterEach(() => {
  while (opened.length) opened.pop()!.close()
  body.children = []
})

test('a new process starts from the default graph, managed by the role the author holds', async () => {
  const screen = await open({ processKey: null })
  const { graph } = screen.board.props
  assert.deepEqual(graph.nodes.map((n) => [n.id, n.kind, n.position]), [['start', 'start', { x: 0, y: 4 }], ['approval1', 'approval', { x: 178, y: 0 }], ['end-approved', 'end', { x: 436, y: 16 }], ['end-rejected', 'end', { x: 436, y: 164 }]])
  assert.deepEqual(graph.edges.map((e) => [e.source, e.port, e.target]), [['start', 'out', 'approval1'], ['approval1', 'duyet', 'end-approved'], ['approval1', 'tu-choi', 'end-rejected']])
  assert.deepEqual(graph.process.managers, ['hanh-chinh'])
  assert.equal(screen.posted(CHECK)[0].body.baseVersion, null)
  assert.match(screen.text(), /Quy trình chưa đặt tên/)
})

test('a bundled process opens laid out once, with no undo step and no draft', async () => {
  const screen = await open()
  const { graph } = screen.board.props
  assert.equal(graph.process.name, 'Duyệt đề cương học phần')
  const placed = autoLayout(BUNDLED.graph)
  for (const n of graph.nodes) if (placed[n.id]) assert.deepEqual(n.position, placed[n.id]) // a split end is not placed
  await screen.emit('undo')
  assert.deepEqual(screen.board.props.graph.nodes.map((n) => n.position), graph.nodes.map((n) => n.position), 'the layout is not an edit to undo')
  screen.pageListeners.get('pagehide')!()
  assert.equal(kept(screen.storage, STORE_KEY), null, 'opening and leaving leaves nothing to offer')
  assert.match(screen.text(), /Duyệt đề cương học phần/)
})

test('the bundled notice shows when the server says bundled, and not otherwise', async () => {
  const NOTICE = /có sẵn của hệ thống\. Nếu bản cài đặt được cập nhật/
  assert.equal(NOTICE.test((await open({ routes: { [PROCESS_PATH]: () => served({ bundled: true }) } })).text()), true)
  assert.equal(NOTICE.test((await open({ routes: { [PROCESS_PATH]: () => served({ bundled: false }) } })).text()), false)
  assert.equal(NOTICE.test((await open()).text()), false)
})

test('a view-only process shows its reasons and the diagram, never the board, and is not checked', async () => {
  const graph = { ...graphOf(), viewOnly: { reasons: ['Không đọc được bảng quy tắc "x"'] } }
  const screen = await open({ routes: { [PROCESS_PATH]: () => served({ graph }) } })
  assert.match(screen.text(), /Không đọc được bảng quy tắc "x"/)
  assert.match(screen.text(), /Sơ đồ các bước/)
  assert.ok(!screen.board)
  assert.ok(!screen.button('Đưa vào sử dụng'))
  assert.deepEqual(screen.posted(CHECK), [])
})

test('a phone shows the steps of a process to read, and creating there asks for a computer', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 3) })
  const phone = await open({ wide: false, storage })
  assert.ok(!phone.board)
  assert.match(phone.text(), /Trên điện thoại chỉ xem được các bước và các trang/)
  assert.doesNotMatch(phone.text(), /Có bản nháp/)
  assert.ok(kept(storage, STORE_KEY), 'a phone leaves the draft for the computer')
  assert.deepEqual(phone.posted(CHECK), [])
  phone.close()
  const creating = await open({ processKey: null, wide: false })
  assert.match(creating.text(), /Quản lý quy trình/)
  assert.match(creating.text(), /Tạo và sửa quy trình trên máy tính\./)
  assert.deepEqual(creating.calls, [])
})

test('a draft other than the server offers to restore, and restoring keeps its base version', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 2) })
  const screen = await open({ storage, routes: { [DEPLOY]: conflict(3) } })
  assert.match(screen.text(), /Có bản nháp chưa đưa vào sử dụng/)
  assert.match(screen.text(), /đã đổi từ 2 sang 3/)
  assert.notEqual(screen.board.props.graph.process.name, 'Của tôi', 'the start screen is behind the dialog, not the draft')
  assert.deepEqual(screen.posted(CHECK), [], 'nothing is checked before the answer')
  await screen.confirm()
  assert.equal(screen.board.props.graph.process.name, 'Của tôi')
  assert.equal(screen.posted(CHECK).at(-1)!.body.baseVersion, 2)
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  assert.equal(screen.posted(DEPLOY)[0].body.baseVersion, 2)
  assert.match(screen.text(), /Đã có phiên bản 3 mới hơn/)
})

test('"Bỏ nháp, tạo mới" removes the draft at once and shows the server graph; leaving without an answer keeps it', async () => {
  const draft = draftOf(graphOf({ name: 'Của tôi' }), 3)
  const storage = memoryStorage({ [STORE_KEY]: draft })
  const first = await open({ storage })
  first.close()
  assert.equal(kept(storage, STORE_KEY), draft)
  const second = await open({ storage })
  assert.match(second.text(), /Bản nháp “Của tôi” vẽ dở, chưa đưa vào sử dụng/)
  assert.ok(second.find('c-deploy').props.disabled, 'no deploy before the choice')
  assert.notEqual(second.button('Bỏ nháp, tạo mới').props.type, 'submit', 'discard is not the confirm')
  assert.equal(second.button('Vẽ tiếp bản nháp').props.type, 'submit')
  assert.doesNotMatch(JSON.stringify(walk(body).map((n) => n.props?.role)), /alertdialog/)
  await second.click('Bỏ nháp, tạo mới')
  assert.equal(kept(storage, STORE_KEY), null, 'no second confirm')
  assert.equal(second.board.props.graph.process.name, 'Duyệt đề cương học phần')
  assert.ok(!second.dialogOpen())
})

test('Enter (the dialog form submit) restores the draft instead of discarding it', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 3) })
  const screen = await open({ storage })
  await screen.confirm()
  assert.equal(screen.board.props.graph.process.name, 'Của tôi')
  assert.ok(kept(storage, STORE_KEY), 'nothing discarded')
})

test('closing the draft dialog keeps drawing the draft, and a new canvas shows the start tiles behind it', async () => {
  const storage = memoryStorage({ [NEW_KEY]: draftOf(graphOf({ name: 'Bản dở' }), null) })
  const screen = await open({ processKey: null, storage })
  assert.ok(screen.dialogOpen())
  assert.match(screen.text(), /Bạn muốn làm quy trình gì/, 'the start screen is behind the dialog')
  const backdrop = walk(body).find((n) => n.props?.['aria-hidden'] === 'true' && n.props.onClick)!
  backdrop.props.onClick()
  await settle()
  assert.equal(screen.board.props.graph.process.name, 'Bản dở')
  assert.ok(kept(storage, NEW_KEY), 'nothing discarded')
  assert.doesNotMatch(screen.text(), /Bạn muốn làm quy trình gì/)
})

test('a draft whose only change is a moved block is offered; one equal with its positions is finished with', async () => {
  const placed = autoLayout(BUNDLED.graph)
  const laidOut = () => ({ ...graphOf(), nodes: graphOf().nodes.map((n) => ({ ...n, position: placed[n.id] ?? n.position })) })
  const moved = laidOut()
  moved.nodes[0].position = { x: 999, y: 999 }
  const storage = memoryStorage({ [STORE_KEY]: draftOf(moved, 3) })
  const first = await open({ storage })
  assert.match(first.text(), /Có bản nháp chưa đưa vào sử dụng/)
  await first.confirm()
  assert.deepEqual(first.board.props.graph.nodes[0].position, { x: 999, y: 999 })
  first.close()
  const same = memoryStorage({ [STORE_KEY]: draftOf(laidOut(), 3) })
  const second = await open({ storage: same })
  assert.doesNotMatch(second.text(), /Có bản nháp/)
  assert.equal(kept(same, STORE_KEY), null)
})

test('a draft that is not a canvas graph is dropped without an offer, and the screen opens', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf({ ...graphOf({ name: 'Bản cũ' }), format: 'placetflow-canvas/0' }, 3) })
  const screen = await open({ storage })
  assert.doesNotMatch(screen.text(), /Có bản nháp/)
  assert.equal(kept(storage, STORE_KEY), null)
  assert.equal(screen.board.props.graph.process.name, 'Duyệt đề cương học phần')
})

test('a stored draft with no graph is dropped, and the screen opens with no offer', async () => {
  const storage = memoryStorage({ [STORE_KEY]: JSON.stringify({ graph: null, baseVersion: 3 }) })
  const screen = await open({ storage })
  assert.doesNotMatch(screen.text(), /Có bản nháp/)
  assert.equal(kept(storage, STORE_KEY), null)
  assert.equal(screen.board.props.graph.process.name, 'Duyệt đề cương học phần')
})

test('an op writes the draft, leaving writes it at once, and the pill says it is saved', async () => {
  const screen = await open()
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')!()
  await settle()
  assert.deepEqual([screen.saved().graph.process.name, screen.saved().baseVersion], ['Tên mới', 3])
  assert.equal('overwrites' in screen.saved(), false)
  assert.match(screen.text(), /Đã lưu trên máy này lúc \d\d:\d\d/)
  await screen.emit('ops', named('Tên khác'))
  assert.doesNotMatch(screen.text(), /Đã lưu trên máy này lúc/, 'not saved again until the write lands')
})

test('a blocked storage does not stop the screen and an edit reports it', async () => {
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
  const screen = await open({ storage: blocked })
  assert.ok(screen.board)
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')!()
  await settle()
  assert.match(screen.text(), /Trình duyệt không lưu được bản nháp/)
  assert.match(screen.text(), /Chưa lưu được bản nháp/)
})

test('the draft of a process deleted since (404) is offered with no base', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 3) })
  const screen = await open({ storage, routes: { [PROCESS_PATH]: thrown(404, { message: 'Không tìm thấy quy trình' }) } })
  assert.match(screen.text(), /Có bản nháp chưa đưa vào sử dụng/)
  assert.match(screen.text(), /Không tìm thấy quy trình/)
  await screen.confirm()
  assert.equal(screen.board.props.graph.process.name, 'Của tôi')
  assert.equal(screen.posted(CHECK).at(-1)!.body.baseVersion, 3)
})

test('a check answer is adopted: the prepared graph and its findings reach the board', async () => {
  const finding = { severity: 'warning', code: 'w', message: 'Cảnh báo A', node: 'tbmReview' }
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), graph: { ...b.graph, process: { ...b.graph.process, doc: 'đã chuẩn bị' } }, findings: [finding] }) } })
  assert.equal(screen.board.props.graph.process.doc, 'đã chuẩn bị')
  assert.deepEqual(screen.board.props.findings, [finding])
  assert.match(screen.text(), /Giống bản đang dùng/)
  screen.pageListeners.get('pagehide')!()
  assert.equal(kept(screen.storage, STORE_KEY), null, 'an answer writes no draft')
})

test('an answer to an older graph is not adopted, and the graph drawn since is asked', async () => {
  let release!: () => void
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
  assert.ok(screen.button('Đưa vào sử dụng').props.disabled)
})

test('an error finding counts on the status bar and keeps deploy off', async () => {
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [{ severity: 'error', code: 'e', message: 'Lỗi A', node: 'tbmReview' }] }) } })
  assert.equal(screen.named('c-todo').children.map(textOf).join(''), 'Còn 1 việc trước khi đưa vào sử dụng')
  assert.ok(screen.button('Đưa vào sử dụng').props.disabled)
  screen.named('c-todo').props.onClick()
  await settle()
  assert.match(screen.text(), /Lỗi A/)
})

test('warnings with no error show "N lưu ý" beside "Sẵn sàng đưa vào sử dụng" and open the list', async () => {
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [{ severity: 'warning', code: 'w', message: 'Cảnh báo A' }, { severity: 'warning', code: 'w', message: 'Cảnh báo B' }] }) } })
  assert.equal(screen.button('Đưa vào sử dụng').props.disabled, true, 'nothing differs from the version in use')
  assert.match(screen.text(), /Chưa có thay đổi/)
  assert.match(screen.text(), /Giống bản đang dùng/)
  assert.doesNotMatch(screen.text(), /Sẵn sàng đưa vào sử dụng/, 'nothing is ready while the button is off')
  await screen.emit('ops', named('Tên mới'))
  assert.equal(screen.named('c-todo').children.map(textOf).join(''), '2 lưu ý')
  assert.match(screen.text(), /Sẵn sàng đưa vào sử dụng/)
  assert.doesNotMatch(screen.text(), /Còn \d+ việc/)
  assert.equal(screen.button('Đưa vào sử dụng').props.disabled, false)
  screen.named('c-todo').props.onClick()
  await settle()
  assert.match(screen.text(), /Cảnh báo B/)
})

test('a step whose groups are empty is never called ready: it is named and leads to the choice of people', async () => {
  const empty = { severity: 'warning', code: 'org-role-no-holder', node: 'tbmReview', message: 'Nhóm "Kho" chưa có ai giữ: không ai nhận được việc' }
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [empty] }) } })
  await screen.emit('ops', named('Tên mới'))
  assert.doesNotMatch(screen.text(), /Sẵn sàng đưa vào sử dụng/)
  assert.match(textOf(screen.named('c-nobody')), /Chưa có ai nhận việc ở bước “Trưởng bộ môn duyệt”/)
  await screen.click('Các bước')
  screen.named('c-nobody').props.onClick()
  await settle()
  assert.equal(screen.board.props.selection.at(-1), 'tbmReview')
})

test('a deleted step is not asked about any more, not even until the server answers', async () => {
  const empty = { severity: 'warning', code: 'org-role-no-holder', node: 'tbmReview', message: 'Nhóm "Thủ quỹ" chưa có ai giữ: không ai nhận được việc' }
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: b.graph.nodes.some((n) => n.id === 'tbmReview') ? [empty] : [] }) } })
  await screen.emit('ops', named('Tên mới'))
  assert.ok(screen.named('c-nobody'))
  const asked = screen.posted(CHECK).length
  await screen.emit('ops', [{ op: 'removeNode', id: 'tbmReview' }])
  assert.equal(screen.posted(CHECK).length, asked, 'the server was not asked yet')
  assert.ok(!screen.named('c-nobody'))
  assert.doesNotMatch(screen.text(), /“”|lưu ý/)
})

test('opening the dry-run closes the list and hides the palette without storing a choice', async () => {
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [{ severity: 'error', code: 'e', message: 'Lỗi A' }] }) } })
  screen.named('c-todo').props.onClick()
  await settle()
  assert.match(screen.text(), /Lỗi A/)
  await screen.click('Chạy thử')
  assert.doesNotMatch(screen.text(), /Việc cần làm/)
  assert.equal(screen.storage.getItem('placetflow.canvas.palette'), null)
})

test('a deploy sends the graph and base version, deletes the draft for good, says who can send and goes to the list', async () => {
  const screen = await open({ routes: { [DEPLOY]: () => ({ key: KEY, version: 4 }), [CHECK]: (b) => ({ ...echo(b), findings: [{ severity: 'warning', code: 'w', message: 'Cảnh báo A' }], renamed: { from: 'a', to: 'b' } }) } })
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')!()
  assert.ok(kept(screen.storage, STORE_KEY))
  await screen.click('Đưa vào sử dụng')
  assert.match(screen.text(), /2 hồ sơ đang mở vẫn theo bản cũ/)
  assert.match(screen.text(), /Đổi tên/)
  assert.match(screen.text(), /Cần lưu ý \(1\)Cảnh báo A/)
  await screen.confirm()
  const sent = screen.posted(DEPLOY)[0].body
  assert.deepEqual([sent.graph.process.name, sent.baseVersion], ['Tên mới', 3])
  assert.equal(kept(screen.storage, STORE_KEY), null)
  screen.pageListeners.get('pagehide')!()
  assert.equal(kept(screen.storage, STORE_KEY), null, 'nothing writes the draft back')
  assert.match(screen.text(), /Đã đưa vào sử dụng.*gửi được “Tên mới” từ bây giờ/s)
  assert.equal(screen.find('in-use-copy') !== undefined, true)
  assert.deepEqual(screen.navigated, [], 'the panel comes first')
  await screen.click('Xong')
  assert.deepEqual(screen.navigated.at(-1), ['admin'])
})

test('a deploy refused with findings closes the dialog and opens the list, whose rows lead to the block or the process', async () => {
  const findings = [{ severity: 'warning', code: 'w', message: 'Cảnh báo B' }, { severity: 'error', code: 'e', message: 'Lỗi trên khối', node: 'tbmReview' }]
  const screen = await open({ routes: { [DEPLOY]: thrown(400, { message: 'Bản thiết kế còn lỗi', findings }) } })
  await screen.emit('ops', named('Tên mới'))
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  assert.equal(screen.dialogOpen(), false)
  assert.match(screen.text(), /Lỗi trên khối[\s\S]*Cảnh báo B/, 'errors first')
  screen.named('c-finding-0').props.onClick()
  await settle()
  assert.deepEqual(screen.board.focused, ['tbmReview'])
  assert.deepEqual(screen.board.props.selection, ['tbmReview'])
  screen.named('c-todo').props.onClick()
  await settle()
  screen.named('c-finding-1').props.onClick()
  await settle()
  assert.match(screen.text(), /Thông tin quy trình/, 'a finding with no block opens the process dialog')
})

test('any other deploy failure stays in the dialog', async () => {
  const screen = await open({ routes: { [DEPLOY]: thrown(500, { message: 'Lỗi máy chủ' }) } })
  await screen.emit('ops', named('Tên mới'))
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  assert.ok(screen.dialogOpen())
  assert.match(screen.text(), /Lỗi máy chủ/)
})

test('each kind of 409 says what happened and keeps the draft', async () => {
  for (const [version, said] of [[4, /Đã có phiên bản 4 mới hơn/], [2, /Máy chủ không có phiên bản 3 mà bản này dựa trên; mới nhất là phiên bản 2/], [null, /Quy trình đã bị xóa\./]] as [number | null, RegExp][]) {
    const screen = await open({ routes: { [DEPLOY]: conflict(version, 'Quy trình đã bị xóa') } })
    await screen.emit('ops', named('Tên mới'))
    await screen.click('Đưa vào sử dụng')
    await screen.confirm()
    assert.match(screen.text(), said)
    assert.match(screen.text(), /Bản của bạn vẫn còn đây/)
    assert.ok(screen.button('Đưa vào sử dụng').props.disabled)
    assert.equal(screen.button('Mở bản mới') !== undefined, version !== null)
    screen.pageListeners.get('pagehide')!()
    assert.equal(screen.saved().graph.process.name, 'Tên mới')
    screen.close()
    body.children = []
  }
  const creating = await open({ processKey: null, routes: { [DEPLOY]: conflict(5) } })
  await creating.click('Tự tạo từng bước')
  await creating.click('Đưa vào sử dụng')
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
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  await screen.click('Giữ bản của tôi')
  assert.equal(screen.posted(CHECK).at(-1)!.body.baseVersion, 4)
  assert.ok(screen.dialogOpen())
  assert.match(screen.text(), /thay thế phiên bản 4/)
  screen.pageListeners.get('pagehide')!()
  assert.deepEqual([screen.saved().baseVersion, screen.saved().overwrites], [4, 4])
  await screen.confirm()
  assert.equal(screen.posted(DEPLOY)[1].body.baseVersion, 4)
  await screen.click('Xong')
  assert.deepEqual(screen.navigated.at(-1), ['admin'])
})

test('"Giữ bản của tôi" on a process that is gone makes it a new one, with no base and nothing it replaces running', async () => {
  let deploys = 0
  const screen = await open({ routes: { [DEPLOY]: (b) => (deploys++ ? { key: KEY, version: 1 } : conflict(null, 'Quy trình đã bị xóa')(b)) } })
  await screen.emit('ops', named('Tên mới'))
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  assert.ok(!screen.button('Mở bản mới'))
  await screen.click('Giữ bản của tôi')
  assert.equal(screen.posted(CHECK).at(-1)!.body.baseVersion, null)
  assert.ok(screen.dialogOpen())
  assert.doesNotMatch(screen.text(), /đang mở vẫn theo bản cũ/)
  assert.doesNotMatch(screen.text(), /Đổi tên/)
  screen.pageListeners.get('pagehide')!()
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
  screen.pageListeners.get('pagehide')!()
  await screen.click('Đưa vào sử dụng')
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
  screen.pageListeners.get('pagehide')!()
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  version = 4
  await screen.click('Mở bản mới')
  assert.equal(screen.board.props.graph.process.name, 'Bản mới')
  assert.equal(kept(screen.storage, STORE_KEY), null)
  assert.equal(screen.posted(CHECK).at(-1)!.body.baseVersion, 4)
  assert.doesNotMatch(screen.text(), /Bản của bạn vẫn còn đây/)
  assert.doesNotMatch(screen.text(), /Mới lưu trong trình duyệt/, 'the deleted draft is not shown as saved')
  await screen.emit('ops', named('Sửa tiếp'))
  screen.pageListeners.get('pagehide')!()
  assert.equal(screen.saved().graph.process.name, 'Sửa tiếp', 'edits after it are saved again')
})

test('"Mở bản mới" keeps the draft when the newer version cannot be read', async () => {
  let reads = 0
  const screen = await open({ routes: { [DEPLOY]: conflict(4), [PROCESS_PATH]: () => (reads++ ? thrown(500, { message: 'Hỏng' })() : served()) } })
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')!()
  await screen.click('Đưa vào sử dụng')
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
  screen.pageListeners.get('pagehide')!()
  assert.ok(kept(storage, 'placetflow.canvas.an.+moi'))
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  await screen.click('Mở bản mới')
  assert.deepEqual(screen.navigated.at(-1), ['canvasOpen', { key: 'quy-trinh-moi' }])
  assert.equal(kept(storage, 'placetflow.canvas.an.+moi'), null)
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
  assert.deepEqual(screen.calls.slice(before).map((c) => c.path), ['/admin/builder/catalog', READINESS])
  assert.equal(screen.board.props.graph.process.name, 'Tên mới')
})

test('selecting a block opens the inspector beside the board', async () => {
  const screen = await open()
  assert.equal(screen.board.props.editing, false)
  await screen.emit('select', 'tbmReview')
  assert.equal(screen.board.props.editing, true)
  assert.ok(screen.named('i-close'))
  screen.named('i-close').props.onClick()
  await settle()
  assert.deepEqual(screen.board.props.selection, [])
})

test('a double-click on a block (open-setup) selects it and opens its setup dialog', async () => {
  const screen = await open()
  const rule = screen.board.props.graph.nodes.find((n) => n.kind === 'rule')
  assert.ok(rule, 'the bundled process has a rule block')
  await screen.emit('open-setup', rule.id)
  assert.deepEqual(screen.board.props.selection, [rule.id])
  assert.ok(screen.find('i-r-role'), 'the rule dialog is open')
})

test('a double-click keeps the block still: the click\'s pan is cancelled, the pan follows the dialog', async () => {
  const screen = await open()
  const rule = screen.board.props.graph.nodes.find((n) => n.kind === 'rule')!
  await screen.emit('select', rule.id)
  await screen.emit('open-setup', rule.id)
  assert.ok(screen.find('i-r-role'), 'the rule dialog is open')
  assert.deepEqual(screen.board.revealed, [rule.id], 'revealed once, after the dialog opened')
  await new Promise((r) => setTimeout(r, 350))
  assert.deepEqual(screen.board.revealed, [rule.id], 'the cancelled click pan never fires')
})

test('selecting an edge keeps the inspector closed and passes the selection back to the board', async () => {
  const screen = await open()
  const edge = screen.board.props.graph.edges[0].id
  await screen.emit('select', edge)
  assert.deepEqual(screen.board.props.selection, [edge])
  assert.equal(screen.board.props.editing, false)
  assert.ok(!screen.named('i-close'))
})

test('the canvas screen is loaded lazily', () => {
  const app = readFileSync(new URL('../../../App.vue', import.meta.url), 'utf8')
  assert.match(app, /const loadPage = .*=> defineAsyncComponent/)
  assert.match(app, /loadPage\(\(\) => import\('\.\/features\/canvas\/Canvas\.vue'\)\)/)
})

// ---- P5 Task 11: the features wired into the screen ----
const NEW_KEY = 'placetflow.canvas.an.+moi'
const LONG = 'Một mô tả đủ dài để vượt qua hai mươi ký tự'
const suggest = (b: RouteBody) => ({ part: b.part, status: 'ok', spec: { name: 'Mua sắm' }, notes: [], aiCriteria: b.part === 3 ? ['Giá cao'] : undefined })
const NOTE_ON = { node: 'tbmReview', code: 'no_approvals', params: {} }
const NOTE_FREE = { node: null, code: 'no_approvals', params: {} }
const fromSpec = (layout: CanvasGraph['layout'] = 'auto') => () => {
  const graph = graphOf({ name: 'Từ trợ lý', managers: ['ban-giam-doc'] })
  graph.layout = layout
  return { graph, notes: [NOTE_ON, NOTE_FREE], aiCriteria: ['Giá cao'] }
}
const AI_ROUTES = { '/admin/builder/suggest': suggest, '/admin/canvas/from-spec': fromSpec() }
const describe = async (screen: Screen, text = LONG) => {
  screen.named('start-search').props.onInput({ target: { value: text } })
  await settle()
  await screen.click('Để AI vẽ theo mô tả')
}
const xmlFile = (name: string, text: string) => new File([text], name)
const BPMN = () => xmlFile('duyet-de-cuong.bpmn20.xml', file('duyet-de-cuong.bpmn20.xml'))
const imported = (over = {}) => () => ({ graph: { ...graphOf({ name: 'Đã nạp' }), ...over }, diagram: BUNDLED.diagram })
const GROUP_ENTRY = { id: 'u1', kind: 'group', value: 'nhom-la', mappedTo: null, uses: [{ node: 'tbmReview', path: 'props.groups' }] }

test('a new process starts with one question; Tự tạo từng bước leaves the default graph', async () => {
  const screen = await open({ processKey: null })
  assert.match(screen.text(), /Bạn muốn làm quy trình gì\?/)
  assert.doesNotMatch(screen.text(), /Tổ chức đã sẵn sàng chưa|Ứng dụng bản trước/)
  await screen.click('Tự tạo từng bước')
  assert.doesNotMatch(screen.text(), /Bạn muốn làm quy trình gì/)
  assert.deepEqual(screen.board.props.graph.nodes.map((n) => n.id), ['start', 'approval1', 'end-approved', 'end-rejected'])
})

test('leaving the start screen takes the keyboard to the name of the process, unless something else has it; the board behind the start screen is out of reach', async (t) => {
  const kept = globalThis.document
  t.after(() => { globalThis.document = kept })
  for (const elsewhere of [false, true]) {
    const screen = await open({ processKey: null })
    const went: string[] = [], body = {}
    globalThis.document = { ...globalThis.document, body, activeElement: elsewhere ? {} : body, getElementById: (id: string) => ({ focus: () => { went.push(id) } }) } as unknown as Document
    assert.equal(screen.find('board')!.props.inert, true)
    await screen.click('Tự tạo từng bước')
    await settle()
    assert.equal(screen.find('board')!.props.inert === true, false)
    assert.deepEqual(went, elsewhere ? [] : ['c-name'])
    screen.close()
  }
})

test('the way to an application of the earlier Studio shows only to whoever has one', async () => {
  const one = await open({ processKey: null, routes: { '/admin/studio': () => [{ id: APP, name: 'Cũ', kind: 'enrollment', active: 1, revision: 1 }] } })
  assert.match(one.text(), /Ứng dụng bản trước/)
  one.close()
  assert.doesNotMatch((await open({ processKey: null, routes: { '/admin/studio': () => [{ id: APP, name: 'Mới', kind: 'app', active: 1, revision: 1 }] } })).text(), /Ứng dụng bản trước/)
})

test('what the organization lacks is said where the head of a unit is chosen, and a failed read says nothing', async () => {
  for (const [answer, said] of [[undefined, true], [thrown(500, { message: 'x' }), false]] as const) {
    const screen = await open({ processKey: null, routes: { '/admin/builder/catalog': () => ({ ...CATALOG, sources: HEAD_SOURCES }), ...(answer && { [READINESS]: answer }) } })
    screen.named('start-app-nghi-phep').props.onClick()
    await settle()
    assert.equal(/1 đơn vị chưa có trưởng \(Kho\)/.test(screen.text()), said)
    screen.close()
  }
})

test('drawing with AI is in the menu only while creating', async () => {
  const creating = await open({ processKey: null })
  for (const live of ['Thao tác khác', 'Chạy thử', 'Bản đồ dữ liệu', 'Ghi chú']) assert.ok(!creating.button(live), `${live} waits under the start card`)
  await creating.click('Tự tạo từng bước')
  assert.deepEqual(await creating.menu(), ['import', 'ai'])
  for (const live of ['Chạy thử', 'Bản đồ dữ liệu', 'Ghi chú']) assert.ok(creating.button(live), live)
  creating.close()
  const editing = await open()
  assert.ok(!(await editing.menu()).includes('ai'))
  assert.ok(editing.button('Chạy thử'))
})

test('the assistant asks before replacing a canvas that has content', async () => {
  const screen = await open({ processKey: null, routes: AI_ROUTES })
  await screen.click('Tự tạo từng bước')
  await screen.emit('ops', named('Có tên'))
  await screen.more('ai')
  screen.named('c-assistant-text').props.onInput({ target: { value: LONG } })
  await settle()
  await screen.click('Vẽ giúp tôi')
  assert.match(screen.text(), /Thay nội dung đang có\?/)
  assert.equal(screen.posted('/admin/builder/suggest').length, 0)
})

test('a hand-off from the start card swaps the graph as one undo entry, keeps managers, lays it out and saves goiY', async () => {
  const screen = await open({ processKey: null, routes: AI_ROUTES, reduced: true })
  await describe(screen)
  assert.deepEqual(screen.posted('/admin/builder/suggest').map((c) => c.body.part), [1, 2, 3])
  assert.deepEqual(screen.posted('/admin/canvas/from-spec')[0].body.aiCriteria, ['Giá cao'])
  const { graph } = screen.board.props
  assert.equal(graph.process.name, 'Từ trợ lý')
  assert.deepEqual(graph.process.managers, ['hanh-chinh'], 'the managers on the board stay')
  assert.equal(graph.process.starters, null, 'the AI never chooses who may send: a new board keeps everyone')
  const placed = autoLayout(graph)
  for (const n of graph.nodes) if (placed[n.id]) assert.deepEqual(n.position, placed[n.id]) // a split end is not placed
  assert.equal(screen.board.props.overlay, null, 'reduced motion shows everything at once')
  assert.deepEqual(screen.board.props.assistantNotes, { tbmReview: 1 })
  assert.match(screen.text(), new RegExp(canvasNoteText(NOTE_FREE).replace(/[.?]/g, '\\$&')))
  assert.deepEqual(JSON.parse(screen.storage.getItem([...(screen.storage as ReturnType<typeof memoryStorage>).data.keys()].find((k) => k.endsWith('.goiY'))!)!), { notes: [NOTE_ON, NOTE_FREE], aiCriteria: ['Giá cao'] })
  screen.pageListeners.get('pagehide')!()
  assert.equal(JSON.parse(kept(screen.storage, NEW_KEY)!).graph.process.name, 'Từ trợ lý', 'the swap is an edit: the draft is written')
  await screen.emit('undo')
  assert.deepEqual(screen.board.props.graph.nodes.map((n) => n.id), ['start', 'approval1', 'end-approved', 'end-rejected'])
  await screen.emit('redo')
  assert.equal(screen.board.props.graph.process.name, 'Từ trợ lý')
})

test('a failed from-spec shows its message in the assistant card and keeps the graph', async () => {
  const screen = await open({ processKey: null, routes: { ...AI_ROUTES, '/admin/canvas/from-spec': thrown(400, { message: 'Bản đặc tả không đọc được' }) } })
  await describe(screen)
  assert.match(screen.text(), /Bản đặc tả không đọc được/)
  assert.deepEqual(screen.board.props.graph.nodes.map((n) => n.id), ['start', 'approval1', 'end-approved', 'end-rejected'])
})

test('the reveal shows blocks one by one and Dừng shows them all', async () => {
  const screen = await open({ processKey: null, routes: AI_ROUTES })
  await describe(screen)
  const { overlay } = screen.board.props
  assert.equal(overlay?.mode, 'reveal')
  assert.ok(overlay!.shown.has('start'))
  assert.match(screen.text(), /Đang vẽ \d+ \/ \d+ khối/)
  await screen.click('Dừng')
  assert.equal(screen.board.props.overlay, null)
})

test('the reveal adds one block every 150 ms and ends by itself', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const screen = await open({ processKey: null, routes: AI_ROUTES })
  await describe(screen)
  const total = screen.board.props.graph.nodes.length
  assert.equal(screen.board.props.overlay!.shown.size, 1)
  t.mock.timers.tick(150)
  await settle()
  assert.equal(screen.board.props.overlay!.shown.size, 2)
  t.mock.timers.tick(150 * total)
  await settle()
  assert.equal(screen.board.props.overlay, null, 'every block, edge and note shows')
  assert.doesNotMatch(screen.text(), /Đang vẽ/)
})

test('after the hand-off the centred card fades and closes after 500 ms, then the notes card shows in the corner', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  const screen = await open({ processKey: null, routes: AI_ROUTES })
  await describe(screen)
  assert.match(screen.text(), /Đang đặt các bước vào bản nháp/)
  assert.doesNotMatch(screen.text(), new RegExp(canvasNoteText(NOTE_FREE).replace(/[.?]/g, '\\$&')), 'the notes wait for the card to go')
  t.mock.timers.tick(500)
  await settle()
  assert.doesNotMatch(screen.text(), /AI (đang )?vẽ quy trình“/)
  assert.match(screen.text(), new RegExp(canvasNoteText(NOTE_FREE).replace(/[.?]/g, '\\$&')))
})

test('goiY comes back with a restored draft, and Đã đọc keeps only the notes on blocks', async () => {
  const storage = memoryStorage({ [NEW_KEY]: draftOf(graphOf({ name: 'Nháp' }), null), [`${NEW_KEY}.goiY`]: JSON.stringify({ notes: [NOTE_ON, NOTE_FREE], aiCriteria: ['Giá cao'] }) })
  const screen = await open({ processKey: null, storage })
  await screen.confirm()
  assert.doesNotMatch(screen.text(), /Bạn muốn làm quy trình gì/, 'no start card over a restored draft')
  assert.deepEqual(screen.board.props.assistantNotes, { tbmReview: 1 })
  await screen.click('Đã đọc')
  assert.deepEqual(JSON.parse(storage.getItem(keptAt(storage, NEW_KEY) + '.goiY')!).notes, [NOTE_ON])
  assert.doesNotMatch(screen.text(), /Trợ lý đã vẽ bản nháp/)
  screen.close()
  const again = await open({ processKey: null, storage })
  await again.click('Bỏ nháp, tạo mới')
  assert.equal(storage.getItem(keptAt(storage, NEW_KEY) + '.goiY'), null, 'discarding the draft drops its notes')
})

// A realistic answer: the start block, its edge out, the block after it.
const startNode = BUNDLED.graph.nodes.find((n) => n.kind === 'start')!
const firstEdge = BUNDLED.graph.edges.find((e) => e.source === startNode.id)!
const TRY_ANSWER = { path: [{ node: startNode.id, port: 'out', edge: firstEdge.id, why: '' }, { node: firstEdge.target, port: null, edge: null, why: 'Số tiền lớn' }], reasons: [], outcome: 'approved', stoppedAt: null, defaults: [] }
const state = (index: number, phase = 'pulse', over: Record<string, unknown> = {}) => ({ index, phase, paused: false, stepMode: false, done: false, speed: 1, ...over })

test('"Chạy" plays the answer on the board; its state lights blocks and edges one by one, and an edit clears it', async () => {
  const screen = await open({ routes: { '/admin/canvas/try': () => TRY_ANSWER } })
  await screen.click('Chạy thử')
  assert.equal(screen.board.props.tryOpen, true, 'the minimap steps aside')
  await screen.click('Chạy')
  assert.equal(screen.board.started.length, 1)
  assert.deepEqual(screen.board.started[0][0].map((x) => x.node), [startNode.id, firstEdge.target])
  await screen.emit('run-state', state(0))
  let { overlay } = screen.board.props
  assert.equal(overlay!.mode, 'try')
  assert.deepEqual([...overlay!.visited], [startNode.id], 'only the first block so far')
  assert.equal(overlay!.current, startNode.id)
  assert.deepEqual([...overlay!.edges], [], 'the way out is lit once the dot travels it')
  await screen.emit('run-state', state(0, 'travel'))
  assert.deepEqual([...screen.board.props.overlay!.edges], [firstEdge.id])
  await screen.emit('run-state', state(1))
  assert.deepEqual([...screen.board.props.overlay!.visited], [startNode.id, firstEdge.target])
  assert.match(screen.text(), /Số tiền lớn/, 'the log shows the server\'s why')
  await screen.emit('ops', named('Đổi'))
  assert.equal(screen.board.props.overlay, null, 'an edit makes the answer stale')
  assert.ok(screen.board.calls.some((c) => c[0] === 'stop'))
})

test('the log strip: step toggle is a pressed button, a line click pans there, and the result card shows at the end', async () => {
  const screen = await open({ routes: { '/admin/canvas/try': () => TRY_ANSWER } })
  await screen.click('Chạy thử')
  assert.match(screen.text(), /Bấm “Chạy” ở một trường hợp/)
  await screen.click('Chạy')
  await screen.emit('run-state', state(1))
  assert.equal(screen.named('run-step').props['aria-pressed'], false)
  await screen.click('Chạy từng bước')
  assert.equal(screen.named('run-step').props['aria-pressed'], true)
  assert.deepEqual(screen.board.calls.at(-1), ['setStep', true])
  await screen.click('Bước tiếp')
  assert.deepEqual(screen.board.calls.at(-1), ['next'])
  screen.named('run-line-0').props.onClick()
  await settle()
  assert.deepEqual(screen.board.calls.at(-1), ['focusNode', startNode.id])
  await screen.click('Tạm dừng')
  await screen.emit('run-state', state(1, 'pulse', { paused: true }))
  assert.ok(screen.button('Tiếp tục'))
  await screen.click('×2')
  assert.deepEqual(screen.board.calls.at(-1), ['setSpeed', 2])
  await screen.click('Chạy lại')
  assert.deepEqual(screen.board.calls.at(-1), ['restart'])
  assert.ok(!screen.named('run-card'), 'no card while it runs')
  await screen.emit('run-state', state(1, 'pulse', { done: true }))
  assert.match(screen.named('run-card') ? textOf(screen.named('run-card')) : '', /Kết thúc: .*· 2 bước/)
  await screen.click('Xem cả đường đi')
  assert.deepEqual(screen.board.calls.at(-1), ['viewPath'])
  await screen.click('Xem toàn bộ')
  assert.deepEqual(screen.board.calls.at(-1), ['fit'])
})

test('"Chạy hết" posts one batch, marks the uncovered edges on the board and fits all', async () => {
  const batch = (b: RouteBody) => ({ results: b.runs.map(() => TRY_ANSWER) })
  const screen = await open({ routes: { '/admin/canvas/try-batch': batch } })
  await screen.click('Chạy thử')
  await screen.click('Chạy hết')
  assert.equal(screen.posted('/admin/canvas/try-batch').length, 1)
  const { overlay } = screen.board.props
  assert.equal(overlay!.mode, 'coverage')
  assert.ok(overlay!.uncovered.length > 0 && !overlay!.uncovered.includes(firstEdge.id))
  assert.deepEqual(screen.board.calls.at(-1), ['fit'])
  assert.match(screen.text(), /Còn \d+ đường chưa được thử/)
})

test('the dry-run stays with the steps when it is opened there, says who does what, and plays only on the drawing', async () => {
  const screen = await open({ routes: { '/admin/canvas/try': () => TRY_ANSWER } })
  await screen.click('Các bước')
  await screen.click('Chạy thử')
  assert.equal(screen.named('c-view-steps').props['aria-pressed'], true)
  await screen.click('Chạy')
  assert.equal(screen.board.started.length, 0)
  assert.match(screen.text(), /Số tiền lớn/)
  await screen.click('Sơ đồ')
  assert.equal(screen.board.started.length, 1, 'the run goes on where the drawing is')
  await screen.click('Các bước')
  assert.ok(screen.button('Đóng chạy thử'))
  await screen.click('Đóng chạy thử')
  assert.equal(screen.named('c-view-steps').props['aria-pressed'], true)
})

test('closing the dry-run clears its overlay, and the data map replaces it', async () => {
  const screen = await open({ routes: { '/admin/canvas/try': () => TRY_ANSWER } })
  await screen.click('Chạy thử')
  await screen.click('Chạy')
  assert.equal(screen.board.props.overlay!.mode, 'try')
  await screen.click('Bản đồ dữ liệu')
  assert.equal(screen.board.props.overlay, null)
  assert.ok(!screen.button('Đóng chạy thử'), 'one mode at a time')
})

test('the docked dry-run column hides under the inspector, still mounted, and comes back with its run', async () => {
  const screen = await open({ routes: { '/admin/canvas/try': () => TRY_ANSWER } })
  await screen.click('Chạy thử')
  await screen.click('Chạy')
  const stack = () => walk(screen.root).find((n) => typeof n.props?.class === 'string' && n.props['aria-label'] === 'Chạy thử' && n.props.class.includes('w-inspector'))!
  await screen.emit('select', 'start')
  assert.equal(stack().style.display, 'none')
  assert.ok(screen.named('try-all'), 'the dry-run stays mounted')
  screen.named('i-close').props.onClick()
  await settle()
  assert.notEqual(stack().style.display, 'none')
  assert.equal(screen.board.props.overlay!.mode, 'try')
})

test('a data map pick sets the data overlay, and the Inspector opens it on a variable', async () => {
  const dataMap = { soTien: { producers: ['start'], users: ['tbmReview'], personal: false } }
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), dataMap }) } })
  await screen.click('Bản đồ dữ liệu')
  assert.equal(screen.named('c-data').props['aria-pressed'], true)
  screen.named('d-var-0').props.onClick()
  await settle()
  assert.deepEqual(screen.board.props.overlay, { mode: 'data', variable: 'soTien' })
  await screen.click('Bản đồ dữ liệu')
  assert.equal(screen.board.props.overlay, null)
  await screen.emit('select', 'tbmReview')
  assert.deepEqual(screen.board.revealed, [], 'a click may start a double-click: the pan waits')
  await new Promise((r) => setTimeout(r, 350))
  assert.deepEqual(screen.board.revealed, ['tbmReview'], 'a selected block is panned into view')
  screen.named('i-var-in-soTien').props.onClick()
  await settle()
  assert.deepEqual(screen.board.props.overlay, { mode: 'data', variable: 'soTien' })
})

test('a server fix is one undo entry; pressed right after an edit, it is taken again from the new answer', async () => {
  const finding = { severity: 'error', code: 'x', node: 'tbmReview', message: 'Thiếu gì đó', fix: { id: 'x:tbmReview:', label: 'Sửa nhanh', ops: named('Đã sửa') } }
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [finding] }) } })
  await screen.click('Còn 1 việc trước khi đưa vào sử dụng')
  await screen.click('Sửa nhanh')
  assert.equal(screen.board.props.graph.process.name, 'Đã sửa')
  await screen.emit('undo')
  assert.equal(screen.board.props.graph.process.name, 'Duyệt đề cương học phần')
  await screen.emit('ops', named('Đang sửa'))
  await screen.click('Sửa nhanh')
  assert.equal(screen.board.props.graph.process.name, 'Đã sửa')
  await screen.emit('undo')
  assert.equal(screen.board.props.graph.process.name, 'Đang sửa', 'the edit before it is kept')
})

test('the managers fix comes from the browser, and Đã hiểu hides a warning from the list and the badges, not the deploy dialog', async () => {
  const managers = { severity: 'error', code: 'managers-empty', message: 'Chưa có nhóm quản lý' }
  const screen = await open({ routes: { [PROCESS_PATH]: () => served({ graph: graphOf({ managers: [] }) }), [CHECK]: (b) => ({ ...echo(b), findings: b.graph.process.managers.length ? [] : [managers] }) } })
  await screen.click('Còn 1 việc trước khi đưa vào sử dụng')
  await screen.click('Giao cho nhóm của tôi')
  assert.deepEqual(screen.board.props.graph.process.managers, ['hanh-chinh'])
  screen.close()

  const warning = { severity: 'warning', code: 'not-found-unhandled', node: 'tbmReview', var: 'L', message: 'Không tìm thấy chưa xử lý' }
  const warned = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [warning] }) } })
  await warned.click('1 lưu ý')
  await warned.click('Đã hiểu')
  assert.deepEqual(warned.board.props.findings, [])
  assert.doesNotMatch(warned.text(), /Không tìm thấy chưa xử lý/)
  await warned.emit('ops', named('Tên mới'))
  await warned.click('Đưa vào sử dụng')
  assert.match(warned.text(), /Không tìm thấy chưa xử lý/, 'the deploy dialog still lists it')
})

test('a finding with a path lights it until the selection moves', async () => {
  const finding = { severity: 'warning', code: 'y', node: 'tbmReview', message: 'Đường vòng', path: ['start', 'tbmReview'] }
  const screen = await open({ routes: { [CHECK]: (b) => ({ ...echo(b), findings: [finding] }) } })
  await screen.click('1 lưu ý')
  screen.named('c-finding-0').props.onClick()
  await settle()
  assert.deepEqual(screen.board.props.overlay, { mode: 'path', path: ['start', 'tbmReview'] })
  assert.deepEqual(screen.board.focused, ['tbmReview'])
  assert.deepEqual(screen.board.revealed, [], 'focusNode centres the block itself: no reveal pan on top of it')
  await screen.emit('select', null)
  assert.equal(screen.board.props.overlay, null)
})

test('notes: Ghi chú adds one in the free space above the flow; text and link are setProps ops', async () => {
  const screen = await open()
  await screen.click('Ghi chú')
  const [note] = screen.board.props.graph.notes
  assert.deepEqual(note, { id: 'note1', text: '', position: { x: 300, y: -154 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null })
  await screen.emit('note-text', { id: 'note1', text: 'Nhớ hỏi ${x}' })
  assert.equal(screen.board.props.graph.notes[0].text, 'Nhớ hỏi $ {x}')
  await screen.emit('note-link', { id: 'note1', target: 'tbmReview' })
  assert.equal(screen.board.props.graph.notes[0].attachedTo, 'tbmReview')
  assert.equal(screen.board.props.graph.notes[0].linkId, 'note1Link')
  assert.deepEqual(checkGraphShape(screen.board.props.graph).findings, [])
  await screen.emit('note-link', { id: 'note1', target: null })
  assert.equal(screen.board.props.graph.notes[0].attachedTo, null)
  assert.deepEqual(checkGraphShape(screen.board.props.graph).findings, [])
  await screen.emit('undo')
  assert.equal(screen.board.props.graph.notes[0].attachedTo, 'tbmReview', 'each is one undo entry')
})

test('files from the start card open at once when nothing is unresolved, as a new process', async () => {
  const screen = await open({ processKey: null, routes: { '/admin/canvas/import': imported() } })
  screen.named('start-files').props.onChange({ target: { files: [BPMN()], value: '' } })
  await settle()
  assert.equal(screen.posted('/admin/canvas/import')[0].body.files![0].name, 'duyet-de-cuong.bpmn20.xml')
  assert.equal(screen.board.props.graph.process.name, 'Đã nạp')
  assert.doesNotMatch(screen.text(), /Bạn muốn làm quy trình gì/)
  assert.equal(screen.posted(CHECK).at(-1)!.body.baseVersion, null)
  screen.pageListeners.get('pagehide')!()
  assert.equal(kept(screen.storage, NEW_KEY), null, 'no draft until an edit')
})

test('files with unresolved entries open the dialog on that answer; Mở thành bản nháp opens it', async () => {
  const screen = await open({ processKey: null, routes: { '/admin/canvas/import': imported({ imports: { unresolved: [GROUP_ENTRY] } }) } })
  screen.named('start-files').props.onChange({ target: { files: [BPMN()], value: '' } })
  await settle()
  assert.match(screen.text(), /nhom-la/)
  assert.equal(screen.board.props.graph.process.name, '')
  await screen.click('Mở thành bản nháp')
  assert.equal(screen.board.props.graph.process.name, 'Đã nạp')
})

test('an import over an existing process opens with no base version', async () => {
  const screen = await open({ routes: { '/admin/canvas/import': imported() } })
  await screen.more('import')
  screen.find('imp-file').props.onChange({ target: { files: [BPMN()], value: '' } })
  await settle()
  await screen.click('Mở thành bản nháp')
  assert.equal(screen.board.props.graph.process.name, 'Đã nạp')
  assert.equal(screen.posted(CHECK).at(-1)!.body.baseVersion, null)
  assert.equal(screen.dialogOpen(), false)
})

test('an import over a bundled process clears the bundled notice', async () => {
  const NOTICE = /có sẵn của hệ thống/
  const screen = await open({ routes: { [PROCESS_PATH]: () => served({ bundled: true }), '/admin/canvas/import': imported() } })
  assert.equal(NOTICE.test(screen.text()), true)
  await screen.more('import')
  screen.find('imp-file').props.onChange({ target: { files: [BPMN()], value: '' } })
  await settle()
  await screen.click('Mở thành bản nháp')
  assert.equal(NOTICE.test(screen.text()), false)
})

test('a "?" chip remaps that one entry as one undo entry', async () => {
  const graph = { ...graphOf(), imports: { unresolved: [GROUP_ENTRY] } }
  const remapped = graphOf({ name: 'Đã thay' })
  const screen = await open({ routes: { [PROCESS_PATH]: () => served({ graph }), '/admin/canvas/remap': () => ({ graph: remapped }) } })
  await screen.emit('unresolved', 'u1')
  await choose(screen, 'imp-pick-u1', 'Ban Giám đốc')
  await screen.click('Thay')
  assert.deepEqual(screen.posted('/admin/canvas/remap')[0].body.mapping, { u1: 'ban-giam-doc' })
  assert.equal(screen.board.props.graph.process.name, 'Đã thay')
  await screen.emit('undo')
  assert.equal(screen.board.props.graph.process.name, 'Duyệt đề cương học phần')
})

test('export saves the Blob through a download link', async () => {
  const screen = await open({ routes: { '/admin/canvas/export': () => new Blob(['zip']) } })
  const links: { tag: string; clicked: number; download?: string; href?: string; click(): void; remove(): void }[] = [];
  (globalThis.document as unknown as { createElement: (tag: string) => unknown }).createElement = (tag: string) => { const a = { tag, clicked: 0, click() { this.clicked++ }, remove() {} }; links.push(a); return a };
  (globalThis.document as unknown as { body: unknown }).body = { append() {} }
  await screen.more('import')
  await screen.click('Tải gói quy trình về máy')
  assert.equal(links.length, 1)
  assert.equal(links[0].download, 'duyet-de-cuong.zip')
  assert.match(links[0].href!, /^blob:/)
  assert.equal(links[0].clicked, 1)
})

test('full-mode import picks survive a graph change; an entry pick is cleared by one', async () => {
  const full = await open({ processKey: null, routes: { '/admin/canvas/import': imported({ imports: { unresolved: [GROUP_ENTRY] } }) } })
  full.named('start-files').props.onChange({ target: { files: [BPMN()], value: '' } })
  await settle()
  await choose(full, 'imp-pick-u1', 'Ban Giám đốc')
  await full.emit('ops', named('Đổi trong lúc chọn'))
  assert.ok(full.find('imp-done-u1'), 'the pick belongs to the file, not the board')
  full.close()

  const graph = { ...graphOf(), imports: { unresolved: [GROUP_ENTRY] } }
  const entry = await open({ routes: { [PROCESS_PATH]: () => served({ graph }) } })
  await entry.emit('unresolved', 'u1')
  await choose(entry, 'imp-pick-u1', 'Ban Giám đốc')
  assert.ok(entry.find('imp-done-u1'))
  await entry.emit('ops', named('Đổi'))
  assert.ok(!entry.find('imp-done-u1'), 'an entry pick may be stale once the graph changes')
})

// The retired form's draft: converted before the offer, only when nothing else is in the way.
const FROM_SPEC = '/admin/canvas/from-spec'
const OLD_KEY = `placetflow.thietKe.an.${KEY}`
const oldSpecDraft = () => JSON.stringify({ spec: { specVersion: 1, name: 'Từ biểu mẫu', key: KEY, description: '', department: '', managers: [], starterGroups: [], fields: [], lookups: [], rules: [], approvals: [], document: { template: '' } }, baseVersion: 2 })
const converted = () => ({ graph: graphOf({ name: 'Từ biểu mẫu' }), notes: [], aiCriteria: [] })

test('an old form draft is converted, offered as a canvas draft, and the old keys go', async () => {
  const storage = memoryStorage({ [OLD_KEY]: oldSpecDraft() })
  const screen = await open({ storage, routes: { [FROM_SPEC]: converted } })
  assert.equal(screen.posted(FROM_SPEC).length, 1)
  assert.match(screen.text(), /Có bản nháp chưa đưa vào sử dụng/)
  assert.equal(storage.getItem(OLD_KEY), null)
  assert.equal(screen.saved().baseVersion, 2)
  await screen.confirm()
  assert.equal(screen.board.props.graph.process.name, 'Từ biểu mẫu')
})

test('an old form draft is converted and offered when the process is gone (404), with no base', async () => {
  const storage = memoryStorage({ [OLD_KEY]: oldSpecDraft() })
  const screen = await open({ storage, routes: { [PROCESS_PATH]: thrown(404, { message: 'Không tìm thấy quy trình' }), [FROM_SPEC]: converted } })
  assert.equal(screen.posted(FROM_SPEC).length, 1)
  assert.match(screen.text(), /Có bản nháp chưa đưa vào sử dụng/)
  assert.equal(storage.getItem(OLD_KEY), null)
  await screen.confirm()
  assert.equal(screen.board.props.graph.process.name, 'Từ biểu mẫu')
})

test('a failed conversion keeps the old draft, says so, and the screen still opens', async () => {
  const storage = memoryStorage({ [OLD_KEY]: oldSpecDraft() })
  const screen = await open({ storage, routes: { [FROM_SPEC]: thrown(400, { message: 'Không đọc được' }) } })
  assert.match(screen.text(), /Chưa mở được bản nháp cũ: Không đọc được/)
  assert.ok(storage.getItem(OLD_KEY))
  assert.equal(kept(storage, STORE_KEY), null)
  assert.ok(screen.board, 'the server graph opens')
})

test('an old draft is left alone beside a canvas draft, on a phone and on a view-only process', async () => {
  const both = memoryStorage({ [OLD_KEY]: oldSpecDraft(), [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 3) })
  const first = await open({ storage: both })
  assert.deepEqual(first.posted(FROM_SPEC), [])
  assert.ok(both.getItem(OLD_KEY))
  const phoneStore = memoryStorage({ [OLD_KEY]: oldSpecDraft() })
  const phone = await open({ storage: phoneStore, wide: false })
  assert.deepEqual(phone.posted(FROM_SPEC), [])
  assert.ok(phoneStore.getItem(OLD_KEY))
  const viewStore = memoryStorage({ [OLD_KEY]: oldSpecDraft() })
  const graph = { ...graphOf(), viewOnly: { reasons: ['x'] } }
  const view = await open({ storage: viewStore, routes: { [PROCESS_PATH]: () => served({ graph }) } })
  assert.deepEqual(view.posted(FROM_SPEC), [])
  assert.ok(viewStore.getItem(OLD_KEY))
})

test('a draft that remembers the version it overwrites says so, and keeps it through the next save', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), 3, { overwrites: 3 }) })
  const screen = await open({ storage })
  assert.match(screen.text(), /sẽ thay thế phiên bản 3/)
  await screen.confirm()
  await screen.emit('ops', named('Tên mới'))
  screen.pageListeners.get('pagehide')!()
  await settle()
  assert.equal(screen.saved().overwrites, 3)
})

test('a draft saved before the process existed says it was not on the server then', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Của tôi' }), null) })
  const screen = await open({ storage })
  assert.match(screen.text(), /chưa có trên máy chủ; giờ đã có phiên bản 3/)
})

// The pack's AI suggestions open a new canvas with the description waiting in the browser under this key.
const WAITING = 'placetflow-mo-ta:k1'
test('opened from a pack suggestion, the AI draws at once and the description is used once', async () => {
  const storage = memoryStorage({ [WAITING]: LONG })
  const screen = await open({ processKey: null, routes: AI_ROUTES, reduced: true, storage, describe: 'k1' })
  assert.deepEqual(screen.posted('/admin/builder/suggest').map((c) => c.body.part), [1, 2, 3])
  assert.equal(screen.board.props.graph.process.name, 'Từ trợ lý')
  assert.equal(storage.getItem(WAITING), null)
  assert.ok(!screen.addresses.at(-1)!.includes('mo-ta'), 'a reload does not draw it again')
  screen.named('c-back').props.onClick()
  assert.deepEqual(screen.navigated.at(-1), ['setup'], 'back leads to the pack screen, to draw the next one')
  assert.equal(screen.named('c-back').props['aria-label'], 'Về Thiết lập từ tệp')
})

test('a leftover draft does not hide a pack suggestion: discarding the draft lets the AI draw', async () => {
  const storage = memoryStorage({ [WAITING]: LONG, [NEW_KEY]: draftOf(graphOf({ name: 'Bản dở' }), null) })
  const screen = await open({ processKey: null, routes: AI_ROUTES, reduced: true, storage, describe: 'k1' })
  assert.equal(screen.posted('/admin/builder/suggest').length, 0, 'nothing is drawn before the person decides')
  await screen.click('Bỏ nháp, tạo mới')
  assert.equal(screen.posted('/admin/builder/suggest').length, 3)
  assert.equal(screen.board.props.graph.process.name, 'Từ trợ lý')
})

test('keeping the leftover draft restores it, and the AI asks before replacing it', async () => {
  const storage = memoryStorage({ [WAITING]: LONG, [NEW_KEY]: draftOf(graphOf({ name: 'Bản dở' }), null) })
  const screen = await open({ processKey: null, routes: AI_ROUTES, storage, describe: 'k1' })
  await screen.confirm()
  assert.equal(screen.board.props.graph.process.name, 'Bản dở')
  assert.match(screen.text(), /Thay nội dung đang có\?/)
  assert.equal(screen.posted('/admin/builder/suggest').length, 0)
})

test('a canvas opened from a pack suggestion tells the pack screen when the AI has drawn it', async () => {
  const heard: { id?: string; state?: string; name?: string; todo?: string[] }[] = []
  const ear = new BroadcastChannel('placetflow-goi-ve')
  ear.onmessage = (e) => heard.push(e.data)
  try {
    await open({ processKey: null, routes: AI_ROUTES, reduced: true, storage: memoryStorage({ [WAITING]: LONG }), describe: 'k1' })
    for (let i = 0; i < 50 && !heard.length; i++) await new Promise((r) => setTimeout(r, 10))
    assert.deepEqual(heard.map(({ id, state, name }) => ({ id, state, name })), [{ id: 'k1', state: 'drawn', name: 'Từ trợ lý' }])
    heard.length = 0
    const plain = await open({ processKey: null, routes: AI_ROUTES, reduced: true })
    await describe(plain)
    await new Promise((r) => setTimeout(r, 50))
    assert.deepEqual(heard, [], 'a drawing not from a suggestion says nothing')
  } finally {
    ear.close()
  }
})

test('after an AI drawing its errors are counted at once and the pack card hears them; who may send stays everyone', async () => {
  const heard: { todo?: string[] }[] = []
  const ear = new BroadcastChannel('placetflow-goi-ve')
  ear.onmessage = (e) => heard.push(e.data)
  const MISSING = { severity: 'error', code: 'approval-group-missing', node: 'tbmReview', message: 'Bước "Trưởng bộ môn" chưa chọn nhóm' }
  const STARTERS = { severity: 'error', code: 'starters-empty', message: 'Hãy chọn nhóm được gửi, hoặc để mọi người cùng gửi' }
  const check = (b: RouteBody) => ({ ...echo(b), findings: [MISSING, ...(b.graph.process.starters?.length === 0 ? [STARTERS] : [])] })
  const empty = () => { const g = fromSpec()(); g.graph.process.starters = []; return g }
  try {
    const screen = await open({ processKey: null, routes: { ...AI_ROUTES, '/admin/canvas/from-spec': empty, [CHECK]: check }, reduced: true, storage: memoryStorage({ [WAITING]: LONG }), describe: 'k1' })
    for (let i = 0; i < 150 && !heard.some((m) => m.todo?.length); i++) { await new Promise((r) => setTimeout(r, 20)); await settle() }
    assert.ok(screen.button('Còn 1 việc trước khi đưa vào sử dụng'))
    assert.deepEqual(heard.find((m) => m.todo?.length)!.todo, [MISSING.message], 'only the real gap: the AI left who may send to the board')
    assert.equal(screen.board.props.graph.process.starters, null)
  } finally {
    ear.close()
  }
})


test('arriving from the management page with "Vẽ tiếp bản nháp" opens the new-process draft with no second prompt; a direct opening still asks', async () => {
  const NEW = 'placetflow.canvas.an.+moi'
  const storage = memoryStorage({ [NEW]: draftOf(graphOf({ name: 'Của tôi' }), null) })
  const direct = await open({ processKey: null, storage })
  assert.match(direct.text(), /Có bản nháp chưa đưa vào sử dụng/)
  direct.close()
  const resumed = await open({ processKey: null, storage, draft: 'tiep' })
  assert.doesNotMatch(resumed.text(), /Có bản nháp/)
  assert.equal(resumed.board.props.graph.process.name, 'Của tôi')
  assert.ok(kept(storage, NEW))
})

test('a selection of several blocks keeps the inspector closed; one block opens it again', async () => {
  const screen = await open()
  const [a, b] = screen.board.props.graph.nodes.filter((n) => n.kind !== 'start').map((n) => n.id)
  await screen.emit('select-many', [a, b])
  assert.deepEqual(screen.board.props.selection, [a, b])
  assert.equal(screen.board.props.editing, false)
  assert.ok(!screen.named('i-close'))
  await screen.emit('toggle', b)
  assert.deepEqual(screen.board.props.selection, [a])
  assert.equal(screen.board.props.editing, true)
  await screen.emit('toggle', b)
  assert.deepEqual(screen.board.props.selection, [a, b])
  assert.equal(screen.board.props.editing, false)
})

// ---- Slice 1: novice-friendly "Việc cần làm" navigation, role/permission distinction, real action names & stale-check safety ----
const BUDGET_CATALOG = {
  ...CATALOG,
  sources: [
    { view: 'can_bo', nhan: 'Hồ sơ nhân viên', ca_nhan: true, cot_nhom_duyet: ['nhom_truong_don_vi'], cot: { ma_cb: { nhan: 'Mã nhân viên', kieu: 'text', thu_tu: 1 }, don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 3 }, nhom_truong_don_vi: { nhan: 'Nhóm duyệt của đơn vị', kieu: 'text', thu_tu: 6 } } },
    { view: 'dinh_muc_con_lai', nhan: 'Định mức ngân sách còn lại', ca_nhan: false, cot_nhom_duyet: [], cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, con_lai: { nhan: 'Còn lại', kieu: 'number', thu_tu: 2 } } },
    { view: 'ekg_ngan_sach', nhan: 'Chỉ số ngân sách trong năm', ca_nhan: false, cot_nhom_duyet: [], cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, ti_le_da_dung: { nhan: 'Tỉ lệ đã dùng (%)', kieu: 'number', thu_tu: 2 } } },
    { view: 'kt_loai_chi', nhan: 'Loại chi', ca_nhan: false, cot_nhom_duyet: [], cot: { ma: { nhan: 'Mã loại chi', kieu: 'text', thu_tu: 1 }, ten: { nhan: 'Tên loại chi', kieu: 'text', thu_tu: 2 } } },
  ],
}
function budgetLookupGraph({ orderCsFirst = false, withLookupBlock = true } = {}) {
  const g = graphOf({ name: 'Đề nghị chi ngân sách' })
  const start = g.nodes.find((n) => n.kind === 'start') as StartNode
  start.props.fields = [
    { id: 'title', name: 'Nội dung đề nghị', type: 'string', required: true },
    { id: 'donVi', name: 'Đơn vị chịu chi', type: 'string', required: true, meaning: 'unit' },
    { id: 'soTien', name: 'Số tiền (đồng)', type: 'long', required: true, meaning: 'amount' },
  ]
  if (withLookupBlock && !g.nodes.some((n) => n.kind === 'lookup')) {
    g.nodes.splice(1, 0, { id: 'lookupMain', kind: 'lookup', name: 'Tra dữ liệu', position: { x: 180, y: 0 }, size: { w: 96, h: 96 }, doc: '', props: {}, parts: {}, timer: null })
  }
  if (!withLookupBlock) g.nodes = g.nodes.filter((n) => n.kind !== 'lookup')
  const dm = { order: orderCsFirst ? 3 : 2, name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'soTien' }
  const cs = { order: orderCsFirst ? 2 : 3, name: 'cs', view: 'ekg_ngan_sach', column: 'don_vi', from: 'soTien' }
  const lc = { order: 4, name: 'lc', view: 'kt_loai_chi', column: 'ma', from: 'soTien' }
  g.lookups = [
    { order: 1, name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' },
    ...(orderCsFirst ? [cs, dm] : [dm, cs]),
    lc,
  ]
  return g
}
const lookupMatchFindings = (g: CanvasGraph) => [...g.lookups]
  .sort((a, b) => a.order - b.order)
  .filter((l) => l.from === 'soTien')
  .map((l) => {
    const src = BUDGET_CATALOG.sources.find((s) => s.view === l.view)!
    const col = (src.cot as unknown as Record<string, { nhan?: string }>)[l.column]?.nhan ?? l.column
    return { severity: 'error', code: 'lookup-key-match', var: l.name, message: `Nguồn "${src.nhan}" dò theo cột "${col}" nhưng giá trị "Số tiền (đồng)" khác loại nên không bao giờ tìm thấy` }
  })

test('clicking the 2nd lookup-key-match error (var=cs) opens Nguồn dữ liệu on Chỉ số ngân sách trong năm and focuses its Tra theo control by data identity', async () => {
  const g = budgetLookupGraph()
  const screen = await open({
    routes: {
      '/admin/builder/catalog': () => BUDGET_CATALOG,
      [PROCESS_PATH]: () => served({ graph: g }),
      [CHECK]: (b) => ({ ...echo(b), findings: lookupMatchFindings(b.graph) }),
    },
  })
  await screen.click('Còn 3 việc trước khi đưa vào sử dụng')
  // 1st card shows compatible draft fields (name + source)
  assert.match(screen.text(), /Đơn vị chịu chi/)
  assert.match(screen.text(), /Hồ sơ nhân viên/)
  // Click the 2nd error: var="cs" (Chỉ số ngân sách trong năm)
  screen.named('c-finding-1').props.onClick()
  await settle()
  assert.doesNotMatch(screen.text(), /Thông tin quy trình/, 'must NOT jump to ProcessInfoDialog')
  assert.ok(screen.named('i-lk-add'), 'opens the lookups of the step beside the drawing')
  const csSection = everywhere().find((n) => n.props?.['data-lookup-name'] === 'cs')
  assert.ok(csSection, 'locates lookup section by data-lookup-name="cs"')
  assert.match(textOf(csSection), /Chỉ số ngân sách trong năm/)
  const csFrom = walk(csSection).find((n) => n.tag === 'button' && n.props?.role === 'combobox' && n.props?.id?.endsWith('-from'))
  assert.ok(csFrom, 'has Tra theo combobox inside cs section')
  assert.ok(csFrom.focused > 0, 'Tra theo of Chỉ số ngân sách trong năm received focus')
  const dmSection = everywhere().find((n) => n.props?.['data-lookup-name'] === 'dm')!
  const dmFrom = walk(dmSection).find((n) => n.tag === 'button' && n.props?.role === 'combobox' && n.props?.id?.endsWith('-from'))!
  assert.equal(dmFrom.focused, 0, 'other lookup row must not take focus')
  screen.close()

  // Reordered lookups (cs before dm): clicking cs still focuses cs by data identity, not array index
  const reordered = budgetLookupGraph({ orderCsFirst: true })
  const screen2 = await open({
    routes: {
      '/admin/builder/catalog': () => BUDGET_CATALOG,
      [PROCESS_PATH]: () => served({ graph: reordered }),
      [CHECK]: (b) => ({ ...echo(b), findings: lookupMatchFindings(b.graph) }),
    },
  })
  await screen2.click('Còn 3 việc trước khi đưa vào sử dụng')
  screen2.named('c-finding-0').props.onClick()
  await settle()
  const csSec2 = everywhere().find((n) => n.props?.['data-lookup-name'] === 'cs')!
  const csFrom2 = walk(csSec2).find((n) => n.tag === 'button' && n.props?.role === 'combobox' && n.props?.id?.endsWith('-from'))!
  assert.ok(csFrom2.focused > 0, 'focus follows var="cs" even when lookup order changes')
})

test('distinguishes who can submit (starters), who manages config (managers), and who approves a step (approval), with real action names, deploy permission impact, and undo', async () => {
  // 1) Managers (who manages config)
  const gMgr = graphOf({ managers: [] })
  const fMgr = { severity: 'error', code: 'managers-empty', message: 'Hãy chọn nhóm quản lý' }
  const sMgr = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: gMgr }),
      [CHECK]: (b) => ({ ...echo(b), findings: b.graph.process.managers.length ? [] : [fMgr] }),
    },
  })
  await sMgr.click('Còn 1 việc trước khi đưa vào sử dụng')
  assert.ok(!sMgr.button('Sửa giúp tôi'), 'must not hide real action behind generic Sửa giúp tôi')
  assert.ok(sMgr.button('Giao cho nhóm của tôi'), 'shows real action label')
  assert.match(sMgr.text(), /triển khai|quyền/i, 'explains permission impact')
  sMgr.named('c-finding-0').props.onClick()
  await settle()
  assert.match(sMgr.text(), /Thông tin quy trình/)
  assert.equal(sMgr.find('p-name').focused, 0, 'managers finding must NOT focus process name')
  const mgrInputs = everywhere().filter((n) => n.tag === 'input' && n.props?.id?.startsWith('p-mgr-'))
  assert.ok(mgrInputs.some((i) => i.focused > 0), 'focuses Nhóm quản lý control')
  await sMgr.confirm()
  await sMgr.click('Còn 1 việc trước khi đưa vào sử dụng')
  await sMgr.click('Giao cho nhóm của tôi')
  assert.deepEqual(sMgr.board.props.graph.process.managers, ['hanh-chinh'])
  await sMgr.emit('undo')
  assert.deepEqual(sMgr.board.props.graph.process.managers, [], 'managers quick fix supports undo')
  sMgr.close()

  // 2) Starters (who can submit)
  const gStart = graphOf({ starters: [] })
  const fStart = { severity: 'error', code: 'starters-empty', message: 'Hãy chọn nhóm được gửi, hoặc để mọi người cùng gửi' }
  const sStart = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: gStart }),
      [CHECK]: (b) => ({ ...echo(b), findings: b.graph.process.starters?.length === 0 ? [fStart] : [] }),
    },
  })
  await sStart.click('Còn 1 việc trước khi đưa vào sử dụng')
  assert.ok(sStart.button('Để mọi người cùng gửi'), 'shows real action label for starters-empty')
  assert.match(sStart.text(), /mọi tài khoản|quyền.*triển khai|triển khai.*gửi/i, 'states permission impact when deployed')
  sStart.named('c-finding-0').props.onClick()
  await settle()
  assert.match(sStart.text(), /Thông tin quy trình/)
  assert.equal(sStart.find('p-name').focused, 0, 'starters finding must NOT focus process name')
  const stInputs = everywhere().filter((n) => n.tag === 'input' && n.props?.id?.startsWith('p-st-'))
  assert.ok(stInputs.some((i) => i.focused > 0), 'focuses Nhóm được gửi control, not Nhóm quản lý')
  const mgrInputsInStart = everywhere().filter((n) => n.tag === 'input' && n.props?.id?.startsWith('p-mgr-'))
  assert.ok(mgrInputsInStart.every((i) => i.focused === 0), 'must NOT focus Nhóm quản lý for starters-empty')
  await sStart.confirm()
  await sStart.click('Còn 1 việc trước khi đưa vào sử dụng')
  await sStart.click('Để mọi người cùng gửi')
  assert.equal(sStart.board.props.graph.process.starters, null)
  await sStart.emit('undo')
  assert.deepEqual(sStart.board.props.graph.process.starters, [], 'starters quick fix supports undo')
  sStart.close()

  // 3) Approval step group (who approves a step)
  const gAppr = graphOf()
  const apprNode = gAppr.nodes.find((n) => n.id === 'tbmReview') as ApprovalNode
  apprNode.props.groups = null
  apprNode.props.groupFrom = null
  const fAppr = { severity: 'error', code: 'approval-group-missing', node: 'tbmReview', message: `Bước "${apprNode.name}" chưa chọn nhóm` }
  const sAppr = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: gAppr }),
      [CHECK]: (b) => ({ ...echo(b), findings: [fAppr] }),
    },
  })
  await sAppr.click('Còn 1 việc trước khi đưa vào sử dụng')
  sAppr.named('c-finding-0').props.onClick()
  await settle()
  assert.deepEqual(sAppr.board.focused, ['tbmReview'])
  assert.doesNotMatch(sAppr.text(), /Thông tin quy trình/)
  const grpInputs = everywhere().filter((n) => n.tag === 'input' && n.props?.id?.startsWith('i-grp-'))
  assert.ok(grpInputs.some((i) => i.focused > 0), 'opens ApprovalForm directly and focuses Nhóm duyệt')
})

test('open-then-close without editing keeps todo count; after editing, updates from latest check and a late stale check never overwrites it', async (t) => {
  const g = budgetLookupGraph()
  const pending: { seq: number; findings: ReturnType<typeof lookupMatchFindings>; resolve: () => void }[] = []
  let seq = 0
  const screen = await open({
    routes: {
      '/admin/builder/catalog': () => BUDGET_CATALOG,
      [PROCESS_PATH]: () => served({ graph: g }),
      [CHECK]: (b) => {
        seq++
        const findings = lookupMatchFindings(b.graph)
        if (seq === 1) return { ...echo(b), findings }
        return new Promise((resolve) => {
          pending.push({ seq, findings, resolve: () => resolve({ ...echo(b), findings }) })
        })
      },
    },
  })
  assert.equal(screen.named('c-todo').children.map(textOf).join(''), 'Còn 3 việc trước khi đưa vào sử dụng')
  // Open 2nd error (cs) and close WITHOUT editing -> count stays 3
  await screen.click('Còn 3 việc trước khi đưa vào sử dụng')
  screen.named('c-finding-1').props.onClick()
  await settle()
  assert.ok(screen.named('i-lk-add'))
  screen.named('i-close').props.onClick()
  await settle()
  assert.equal(screen.posted(CHECK).length, 1, 'opening and closing without edit triggers no check')
  assert.equal(screen.named('c-todo').children.map(textOf).join(''), 'Còn 3 việc trước khi đưa vào sử dụng')

  // Now edit cs, trigger check #2 (held), then edit dm, trigger check #3 (resolves first), then late check #2 resolves -> must NOT overwrite!
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await screen.click('Còn 3 việc trước khi đưa vào sử dụng')
  screen.named('c-finding-1').props.onClick()
  await settle()
  const csSec = everywhere().find((n) => n.props?.['data-lookup-name'] === 'cs')!
  const csFromId = walk(csSec).find((n) => n.tag === 'button' && n.props?.role === 'combobox' && n.props?.id?.endsWith('-from'))!.props.id!
  await choose(screen, csFromId, 'Đơn vị chịu chi')
  t.mock.timers.tick(800)
  await settle()
  assert.equal(pending.length, 1, 'check #2 is in flight for cs edit (2 errors left)')
  assert.equal(screen.named('c-todo').children.map(textOf).join(''), 'Còn 3 việc trước khi đưa vào sử dụng', 'count does not drop before server check answers')

  const dmSec = everywhere().find((n) => n.props?.['data-lookup-name'] === 'dm')!
  const dmFromId = walk(dmSec).find((n) => n.tag === 'button' && n.props?.role === 'combobox' && n.props?.id?.endsWith('-from'))!.props.id!
  await choose(screen, dmFromId, 'Đơn vị chịu chi')
  t.mock.timers.tick(800)
  await settle()
  assert.equal(pending.length, 2, 'check #3 is in flight for dm+cs edit (1 error left)')

  // Newer check (#3, 1 error) finishes BEFORE older check (#2, 2 errors)
  pending[1].resolve()
  await settle()
  assert.equal(screen.named('c-todo').children.map(textOf).join(''), 'Còn 1 việc trước khi đưa vào sử dụng')

  // Late older check (#2, 2 errors) arrives afterward: MUST NOT overwrite count back to 2!
  pending[0].resolve()
  await settle()
  assert.equal(screen.named('c-todo').children.map(textOf).join(''), 'Còn 1 việc trước khi đưa vào sử dụng')
  assert.deepEqual(screen.board.props.findings.map((f) => f.var), ['lc'])
})

test('a lookup finding whose lookup block was deleted shows guidance instead of opening ProcessInfoDialog', async () => {
  const g = budgetLookupGraph({ withLookupBlock: false })
  const screen = await open({
    routes: {
      '/admin/builder/catalog': () => BUDGET_CATALOG,
      [PROCESS_PATH]: () => served({ graph: g }),
      [CHECK]: (b) => ({ ...echo(b), findings: lookupMatchFindings(b.graph) }),
    },
  })
  await screen.click('Còn 3 việc trước khi đưa vào sử dụng')
  screen.named('c-finding-1').props.onClick()
  await settle()
  assert.doesNotMatch(screen.text(), /Thông tin quy trình/, 'missing lookup block must not fall through to ProcessInfoDialog')
  assert.match(screen.text(), /Tra dữ liệu|không còn|kiểm tra lại/i)
})

// ---- Slice 2: rule tables (table + row data identity) and branches ----
function twoRuleTablesGraph({ renameSecond = false, swapTables = false, putR2First = false, dropSecondR1 = false } = {}) {
  const g = graphOf({ name: 'Quy trình hai bảng quy tắc' })
  const start = g.nodes.find((n) => n.kind === 'start') as StartNode
  start.props.fields = [
    { id: 'title', name: 'Nội dung đề nghị', type: 'string', required: true },
    { id: 'loai', name: 'Loại chi', type: 'enum', required: true, values: [{ id: 'thiet-bi', name: 'Thiết bị' }, { id: 'dich-vu', name: 'Dịch vụ' }] },
    { id: 'soTien', name: 'Số tiền', type: 'long', required: true },
  ]
  const t1: CanvasTable = {
    key: 'bangMot', file: 'bang-mot', fileId: 'bangMot', fileName: 'Bảng mức duyệt', name: 'Bảng mức duyệt', hit: 'FIRST', role: 'value',
    inputs: [{ var: 'loai', type: 'string', label: '' }],
    outputs: [{ name: 'capMot', type: 'string', label: 'Cấp duyệt 1', values: [{ from: 'group', code: 'hanh-chinh', label: 'Hành chính' }] }],
    rows: [
      { id: 'r1', cells: ['== "cu-1"'], out: ['"hanh-chinh"'], note: '' },
      { id: 'r2', cells: ['-'], out: ['"hanh-chinh"'], note: '' },
    ],
  }
  const secondRows = [
    { id: 'r1', cells: ['== "cu-2"'], out: ['"hanh-chinh"'], note: '' },
    { id: 'r2', cells: ['== "thiet-bi"'], out: ['"hanh-chinh"'], note: '' },
  ]
  const t2Rows = dropSecondR1 ? [secondRows[1]] : putR2First ? [secondRows[1], secondRows[0]] : secondRows
  const t2: CanvasTable = {
    key: 'bangHai', file: 'bang-hai', fileId: 'bangHai', fileName: 'Bảng phân loại', name: renameSecond ? 'Tên bảng đã đổi hoàn toàn' : 'Bảng phân loại', hit: 'FIRST', role: 'value',
    inputs: [{ var: 'loai', type: 'string', label: '' }],
    outputs: [{ name: 'capHai', type: 'string', label: 'Cấp duyệt 2', values: [{ from: 'group', code: 'hanh-chinh', label: 'Hành chính' }] }],
    rows: t2Rows,
  }
  const n1: RuleNode = { id: 'ruleMot', kind: 'rule', name: 'Tính mức duyệt', position: { x: 200, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { table: 'bangMot' }, parts: {}, timer: null }
  const n2: RuleNode = { id: 'ruleHai', kind: 'rule', name: renameSecond ? 'Bước đã đổi tên' : 'Phân loại chi', position: { x: 480, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { table: 'bangHai' }, parts: {}, timer: null }
  g.tables = swapTables ? [t2, t1] : [t1, t2]
  g.nodes = g.nodes.filter((n) => n.kind !== 'rule')
  g.nodes.splice(1, 0, ...(swapTables ? [n2, n1] : [n1, n2]))
  g.edges.push(
    { id: 'e-s-r1', source: start.id, port: 'out', target: 'ruleMot', label: '' },
    { id: 'e-r1-r2', source: 'ruleMot', port: 'out', target: 'ruleHai', label: '' },
  )
  return g
}

test('two rule tables both having r1: clicking 2nd table r1 opens 2nd table r1 even when renamed or reordered; deleted r1 guides to recheck draft', async () => {
  const f1 = { severity: 'error', code: 'choice-gone', node: 'ruleMot', table: 'bangMot', row: 'r1', var: 'loai', message: 'Quy tắc 1 của bảng "Bảng mức duyệt" so với một lựa chọn đã bị xoá khỏi "Loại chi".' }
  const f2 = { severity: 'error', code: 'choice-gone', node: 'ruleHai', table: 'bangHai', row: 'r1', var: 'loai', message: 'Quy tắc 1 của bảng "Bảng phân loại" so với một lựa chọn đã bị xoá khỏi "Loại chi".' }

  // 1) Normal order: click 2nd item (bangHai, r1) -> opens bangHai's rule block & focuses r1 inside bangHai
  const s1 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: twoRuleTablesGraph() }),
      [CHECK]: (b) => ({ ...echo(b), findings: [f1, f2] }),
    },
  })
  await s1.click('Còn 2 việc trước khi đưa vào sử dụng')
  s1.named('c-finding-1').props.onClick()
  await settle()
  assert.deepEqual(s1.board.focused, ['ruleHai'], 'focuses 2nd table rule block, not 1st')
  assert.doesNotMatch(s1.text(), /Thông tin quy trình/)
  const tableEl1 = everywhere().find((n) => n.props?.['data-table-key'] === 'bangHai')
  assert.ok(tableEl1, 'opens RuleForm for table key bangHai')
  const rowEl1 = walk(tableEl1).find((n) => n.props?.['data-row-id'] === 'r1')
  assert.ok(rowEl1, 'renders row r1 inside bangHai')
  const focusedInRow1 = walk(rowEl1).filter((n) => n.focused > 0)
  assert.ok(focusedInRow1.length > 0, 'a control inside bangHai row r1 receives focus')
  assert.equal(s1.find('i-r-name').focused, 0, 'must not leave focus on table name')
  s1.close()
  body.children = []

  // 2) Renamed table + swapped display order + r2 placed before r1 inside bangHai (plus async focusNode expanding a collapsed group):
  // STILL opens bangHai and focuses r1 (not r2!)
  const s2 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: twoRuleTablesGraph({ renameSecond: true, swapTables: true, putR2First: true }) }),
      [CHECK]: (b) => ({ ...echo(b), findings: [f2, f1] }),
    },
  })
  s2.board.asyncFocus = true
  await s2.click('Còn 2 việc trước khi đưa vào sử dụng')
  s2.named('c-finding-0').props.onClick()
  await settle()
  assert.deepEqual(s2.board.focused, ['ruleHai'], 'still targets ruleHai by table key after rename and swap')
  const tableEl2 = everywhere().find((n) => n.props?.['data-table-key'] === 'bangHai')
  assert.ok(tableEl2, 'opens bangHai by key despite renamed title and swapped order')
  const r1El2 = walk(tableEl2).find((n) => n.props?.['data-row-id'] === 'r1')!
  const r2El2 = walk(tableEl2).find((n) => n.props?.['data-row-id'] === 'r2')!
  const focusedInR1 = walk(r1El2).filter((n) => n.focused > 0)
  assert.ok(focusedInR1.length > 0, 'focuses row r1 even when r2 appears above it')
  assert.ok(focusedInR1.some((n) => n.props?.id?.endsWith('-value')), 'focuses the choice value control of r1')
  assert.deepEqual(walk(r2El2).filter((n) => n.focused > 0), [], 'must not focus r2 at index 0')
  s2.close()
  body.children = []

  // 3) Row r1 just deleted from bangHai before recheck completes: clicking stale finding guides user to recheck draft
  let checkCount = 0
  const s3 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: twoRuleTablesGraph({ dropSecondR1: true }) }),
      [CHECK]: (b) => {
        checkCount++
        return { ...echo(b), findings: checkCount === 1 ? [f1, f2] : [f1] }
      },
    },
  })
  await s3.click('Còn 2 việc trước khi đưa vào sử dụng')
  s3.named('c-finding-1').props.onClick()
  await settle()
  assert.doesNotMatch(s3.text(), /Thông tin quy trình/, 'deleted row must not open ProcessInfoDialog')
  assert.ok(!everywhere().some((n) => n.props?.['data-table-key'] === 'bangHai'), 'deleted row must not focus the wrong row')
  assert.match(textOf(s3.named('c-list-notice')), /kiểm tra lại bản nháp/i, 'guides user to recheck the draft')
  await s3.click('Kiểm tra lại bản nháp')
  assert.equal(checkCount, 2, 'recheck button triggers fresh draft check')
  assert.equal(s3.named('c-todo').children.map(textOf).join(''), 'Còn 1 việc trước khi đưa vào sử dụng')
  s3.close()
  body.children = []

  // 4) table-no-otherwise carries downstream consumer as `node` and rule table key as `table`: must open the rule table's Còn lại card!
  const noRest = { severity: 'error', code: 'table-no-otherwise', node: 'tbmReview', table: 'bangHai', var: 'capHai', message: 'Bảng "Bảng phân loại" chưa có dòng Còn lại: hồ sơ không khớp quy tắc nào sẽ không có "Cấp duyệt 2".' }
  const s4 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: twoRuleTablesGraph() }),
      [CHECK]: (b) => ({ ...echo(b), findings: [noRest] }),
    },
  })
  await s4.click('Còn 1 việc trước khi đưa vào sử dụng')
  s4.named('c-finding-0').props.onClick()
  await settle()
  assert.deepEqual(s4.board.focused, ['ruleHai'], 'resolves rule block from table key instead of downstream consumer node')
  const restCard = everywhere().find((n) => n.props?.id === 'i-q-rest')
  assert.ok(restCard, 'shows Còn lại card inside RuleForm')
  assert.ok(walk(restCard).some((n) => n.focused > 0), 'focuses Còn lại output control')
})

test('branch findings open BranchForm directly on the exact row by row id and guide to recheck when the row was deleted', async () => {
  const makeBranchGraph = ({ dropR2 = false, otherwise = false } = {}) => {
    const g = graphOf({ name: 'Quy trình chia trường hợp' })
    const start = g.nodes.find((n) => n.kind === 'start') as StartNode
    start.props.fields = [
      { id: 'title', name: 'Nội dung', type: 'string', required: true },
      { id: 'loai', name: 'Loại chi', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] },
      { id: 'soTien', name: 'Số tiền', type: 'long', required: true },
    ]
    const rows: CanvasBranchRow[] = [
      { id: 'r1', when: [{ var: 'loai', op: '==', value: 'a' }], reason: '' },
      ...(dropR2 ? [] : [{ id: 'r2', when: [{ var: 'loai', op: '==', value: 'da-xoa' }], reason: 'x; y' } as CanvasBranchRow]),
    ]
    g.nodes.splice(1, 0, { id: 'gwMain', kind: 'branch', name: 'Phân luồng duyệt', position: { x: 200, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { rows, otherwise }, parts: {}, timer: null })
    g.edges.push({ id: 'e-gw', source: start.id, port: 'out', target: 'gwMain', label: '' })
    return g
  }
  const fChoice = { severity: 'error', code: 'choice-gone', node: 'gwMain', row: 'r2', var: 'loai', message: 'Bước "Phân luồng duyệt" đang chọn một giá trị đã bị xoá khỏi "Loại chi".' }
  const fOther = { severity: 'error', code: 'branch-otherwise', node: 'gwMain', message: 'Bước "Phân luồng duyệt" cần dòng "Còn lại"' }
  const fReason = { severity: 'error', code: 'text-unsafe', node: 'gwMain', row: 'r2', message: 'Nội dung "x; y" không được chứa "; "' }

  // 1) choice-gone on r2 focuses r2's value control, NOT r1
  const s1 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: makeBranchGraph() }),
      [CHECK]: (b) => ({ ...echo(b), findings: [fChoice, fOther] }),
    },
  })
  await s1.click('Còn 2 việc trước khi đưa vào sử dụng')
  s1.named('c-finding-0').props.onClick()
  await settle()
  assert.deepEqual(s1.board.focused, ['gwMain'])
  const r2Card = everywhere().find((n) => n.props?.['data-row-id'] === 'r2')
  const r1Card = everywhere().find((n) => n.props?.['data-row-id'] === 'r1')!
  assert.ok(r2Card, 'renders branch row r2 with data-row-id')
  const focusedInR2 = walk(r2Card).filter((n) => n.focused > 0)
  assert.ok(focusedInR2.length > 0, 'focuses control inside branch row r2')
  assert.ok(focusedInR2.some((n) => n.props?.id?.endsWith('-value')), 'focuses the choice value control of branch row r2')
  assert.deepEqual(walk(r1Card).filter((n) => n.focused > 0), [], 'must not focus branch row r1')

  // 2) branch-otherwise focuses Thêm nhánh Còn lại button
  await s1.click('Còn 2 việc trước khi đưa vào sử dụng')
  s1.named('c-finding-1').props.onClick()
  await settle()
  assert.ok(s1.find('i-b-add-otherwise').focused > 0, 'branch-otherwise focuses Thêm trường hợp Còn lại')
  s1.close()
  body.children = []

  // 3) text-unsafe on branch reason focuses the reason input of r2
  const s2 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: makeBranchGraph({ otherwise: true }) }),
      [CHECK]: (b) => ({ ...echo(b), findings: [fReason] }),
    },
  })
  await s2.click('Còn 1 việc trước khi đưa vào sử dụng')
  s2.named('c-finding-0').props.onClick()
  await settle()
  const r2Card2 = everywhere().find((n) => n.props?.['data-row-id'] === 'r2')!
  const reasonInput = walk(r2Card2).find((n) => n.props?.id?.endsWith('-reason'))!
  assert.ok(reasonInput.focused > 0, 'text-unsafe on reason focuses the reason input of row r2')
  s2.close()
  body.children = []

  // 4) Deleted branch row r2 guides user to recheck draft
  const s3 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: makeBranchGraph({ dropR2: true, otherwise: true }) }),
      [CHECK]: (b) => ({ ...echo(b), findings: [fChoice] }),
    },
  })
  await s3.click('Còn 1 việc trước khi đưa vào sử dụng')
  s3.named('c-finding-0').props.onClick()
  await settle()
  assert.match(textOf(s3.named('c-list-notice')), /kiểm tra lại bản nháp/i, 'deleted branch row guides user to recheck draft')
  s3.close()
  body.children = []

  // 5) Legacy rule finding without `table` or `node` on an ambiguous two-table graph does NOT guess wrong table
  const legacyAmbiguous = { severity: 'error', code: 'choice-gone', row: 'r1', var: 'loai', message: 'Quy tắc 1 của bảng "Bảng phân loại" so với một lựa chọn đã bị xoá khỏi "Loại chi".' }
  const s4 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: twoRuleTablesGraph() }),
      [CHECK]: (b) => ({ ...echo(b), findings: [legacyAmbiguous] }),
    },
  })
  await s4.click('Còn 1 việc trước khi đưa vào sử dụng')
  s4.named('c-finding-0').props.onClick()
  await settle()
  assert.doesNotMatch(s4.text(), /Thông tin quy trình/, 'ambiguous legacy finding never falls through to ProcessInfoDialog')
  assert.match(textOf(s4.named('c-list-notice')), /kiểm tra lại bản nháp/i, 'ambiguous legacy finding guides user to recheck draft')
})

// ---- Slice 3: FormBuilder (novice E2E + same-name/renamed/deleted fields), Edges/Ports/Paths, Screening/Issue/Ledger/Write/Import/System ----
test('FormBuilder novice flow: two fields with the same display name, clicking jumps to exact field id, fixing drops required count by 1, deleted field guides to recheck', async (t) => {
  const makeFormGraph = ({ renameSecond = false, dropSecond = false } = {}) => {
    const g = graphOf({ name: 'Đề nghị chi phí', starters: [] })
    const start = g.nodes.find((n) => n.kind === 'start') as StartNode
    start.props.fields = [
      { id: 'title', name: 'Nội dung đề nghị', type: 'string', required: true },
      { id: 'soTien1', name: 'Số tiền', type: 'long', required: true },
      ...(dropSecond ? [] : [{ id: 'soTien2', name: renameSecond ? 'Tổng dự toán đổi tên' : 'Số tiền', type: 'long', required: false, meaning: 'amount' } as CanvasField]),
      { id: 'donVi', name: 'Đơn vị chịu chi', type: 'string', required: true, meaning: 'unit' },
    ]
    return g
  }
  const checkForm = (g: CanvasGraph) => {
    const start = g.nodes.find((n) => n.kind === 'start') as StartNode
    const out: CanvasFinding[] = []
    for (const f of start.props.fields) {
      if (f.meaning === 'amount' && !(f.type === 'long' && f.required)) {
        out.push({ severity: 'error', code: 'field-meaning-amount', node: 'start', field: f.id, message: 'Số tiền phải là một mục kiểu số và bắt buộc' })
      }
    }
    if (g.process.starters?.length === 0) {
      out.push({ severity: 'error', code: 'starters-empty', message: 'Hãy chọn nhóm được gửi, hoặc để mọi người cùng gửi' })
    }
    return out
  }

  t.mock.timers.enable({ apis: ['setTimeout'] })
  const s1 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: makeFormGraph() }),
      [CHECK]: (b) => ({ ...echo(b), findings: checkForm(b.graph) }),
    },
  })
  assert.equal(s1.named('c-todo').children.map(textOf).join(''), 'Còn 2 việc trước khi đưa vào sử dụng')
  await s1.click('Còn 2 việc trước khi đưa vào sử dụng')
  // Click field error on soTien2 (same display name "Số tiền" as soTien1!)
  s1.named('c-finding-0').props.onClick()
  await settle()
  assert.deepEqual(s1.board.focused, ['start'])
  const settings = everywhere().find((n) => n.props?.['data-selected-field-id'] === 'soTien2')
  assert.ok(settings, 'FormBuilder selects exact field id soTien2, not same-name soTien1')
  assert.ok(s1.find('fb-required').focused > 0, 'focuses Bắt buộc checkbox for optional amount field')
  // Fix by marking soTien2 required -> server check returns only starters-empty (count drops 2 -> 1!)
  s1.find('fb-required').props.onChange({ target: { checked: true } })
  t.mock.timers.tick(800)
  await settle()
  assert.equal(s1.named('c-todo').children.map(textOf).join(''), 'Còn 1 việc trước khi đưa vào sử dụng', 'fixing 1 form error drops required count by exactly 1')
  await s1.click('Đóng')
  // Undo brings count back to 2
  await s1.emit('undo')
  t.mock.timers.tick(800)
  await settle()
  assert.equal(s1.named('c-todo').children.map(textOf).join(''), 'Còn 2 việc trước khi đưa vào sử dụng')
  s1.close()
  body.children = []

  // Renamed field still resolves strictly by id soTien2
  const s2 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: makeFormGraph({ renameSecond: true }) }),
      [CHECK]: (b) => ({ ...echo(b), findings: checkForm(b.graph) }),
    },
  })
  await s2.click('Còn 2 việc trước khi đưa vào sử dụng')
  s2.named('c-finding-0').props.onClick()
  await settle()
  assert.ok(everywhere().find((n) => n.props?.['data-selected-field-id'] === 'soTien2'), 'renamed field still opens by field id')
  s2.close()
  body.children = []

  // Deleted field while stale finding is clicked -> keeps checklist open and guides to recheck draft
  const staleFieldFinding = { severity: 'error', code: 'field-meaning-amount', node: 'start', field: 'soTien2', message: 'Số tiền phải là một mục kiểu số và bắt buộc' }
  const s3 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: makeFormGraph({ dropSecond: true }) }),
      [CHECK]: (b) => ({ ...echo(b), findings: [staleFieldFinding] }),
    },
  })
  await s3.click('Còn 1 việc trước khi đưa vào sử dụng')
  s3.named('c-finding-0').props.onClick()
  await settle()
  assert.doesNotMatch(s3.text(), /Thông tin quy trình/)
  assert.match(textOf(s3.named('c-list-notice')), /kiểm tra lại bản nháp/i, 'deleted form field guides to recheck draft')
})

test('edges, ports, paths, duplicate human name and timer findings route to exact board or inspector targets and handle deleted edges', async () => {
  const g = graphOf({ name: 'Luồng lỗi đường nối' })
  const start = g.nodes.find((n) => n.kind === 'start')!
  const appr = g.nodes.find((n) => n.id === 'tbmReview')!
  appr.timer = { id: 'tbmTimer', duration: 'bad', edge: null }
  g.edges.push({ id: 'eBadStart', source: appr.id, port: 'duyet', target: start.id, label: '' })
  const fStartIn = { severity: 'error', code: 'start-incoming', edge: 'eBadStart', message: 'Bước "Người gửi nộp hồ sơ" không được có luồng vào' }
  const fCycle = { severity: 'error', code: 'auto-cycle', node: 'tbmReview', path: ['start', 'tbmReview'], message: 'Vòng lặp chỉ gồm các bước tự động' }
  const fNameDup = { severity: 'error', code: 'human-name-dup', node: 'tbmReview', message: 'Tên bước "Trưởng bộ môn duyệt" bị trùng' }
  const fTimer = { severity: 'error', code: 'timer-duration', node: 'tbmReview', message: 'Thời hạn hẹn giờ của bước "Trưởng bộ môn duyệt" không hợp lệ' }
  const fGoneEdge = { severity: 'error', code: 'start-incoming', edge: 'eDeleted', message: 'Bước "Người gửi nộp hồ sơ" không được có luồng vào' }

  const s = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: g }),
      [CHECK]: (b) => ({ ...echo(b), findings: [fStartIn, fCycle, fNameDup, fTimer, fGoneEdge] }),
    },
  })
  s.board.asyncFocus = true
  // 1) start-incoming focuses and selects the exact edge
  await s.click('Còn 5 việc trước khi đưa vào sử dụng')
  s.named('c-finding-0').props.onClick()
  await settle()
  assert.ok(s.board.calls.some(([fn, id]) => fn === 'focusEdge' && id === 'eBadStart'), 'focuses exact incoming edge on board')
  assert.deepEqual(s.board.props.selection, ['eBadStart'], 'selects the offending edge')

  // 2) auto-cycle with async collapsed-group focus still preserves path overlay!
  await s.click('Còn 5 việc trước khi đưa vào sử dụng')
  s.named('c-finding-1').props.onClick()
  await settle()
  assert.deepEqual(s.board.props.overlay, { mode: 'path', path: ['start', 'tbmReview'] }, 'keeps path highlight even after async focusNode')

  // 3) human-name-dup opens and focuses Inspector inline name input (#i-name)
  await s.click('Còn 5 việc trước khi đưa vào sử dụng')
  s.named('c-finding-2').props.onClick()
  await settle()
  assert.ok(s.find('i-name')?.focused > 0, 'human-name-dup focuses Inspector #i-name directly')

  // 4) timer-duration focuses #i-timer-n inside Inspector TimerEditor
  await s.click('Còn 5 việc trước khi đưa vào sử dụng')
  s.named('c-finding-3').props.onClick()
  await settle()
  assert.ok(s.find('i-timer-n')?.focused > 0, 'timer-duration focuses #i-timer-n directly')

  // 5) deleted edge keeps checklist open and guides to recheck draft
  await s.click('Còn 5 việc trước khi đưa vào sử dụng')
  s.named('c-finding-4').props.onClick()
  await settle()
  assert.match(textOf(s.named('c-list-notice')), /kiểm tra lại bản nháp/i)
})

test('screening, issue/ledger, write, staff/revise fields, unresolved import and system errors route to exact editors or actionable notices', async () => {
  const g = graphOf({ name: 'Đủ mọi nhóm lỗi' })
  const start = g.nodes.find((n) => n.kind === 'start') as StartNode
  start.props.fields = [
    { id: 'title', name: 'Tiêu đề', type: 'string', required: true },
    { id: 'soTien', name: 'Số tiền', type: 'string', required: false },
  ]
  g.nodes.push(
    { id: 'screen1', kind: 'screening', name: 'Nhận xét trước khi duyệt', position: { x: 200, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: {}, parts: {}, timer: null },
    { id: 'issue1', kind: 'issue', name: 'Cấp văn bản', position: { x: 400, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: {}, parts: { gateway: 'gI', toFlow: 'fI' }, timer: null },
    { id: 'write1', kind: 'write', name: 'Ghi nhà cung cấp', position: { x: 600, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { view: '', op: 'them', key: { column: '', from: '' }, fields: [] }, parts: {}, timer: null },
    { id: 'staff1', kind: 'staff', name: 'Kế toán nhập', position: { x: 800, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { groups: ['hanh-chinh'], groupFrom: null, fields: [{ id: 'title', name: 'Tiêu đề trùng', type: 'string', required: false }] }, parts: {}, timer: null },
  )
  g.screening = { criteria: ['Kiểm tra'], normal: [], fields: ['zz'], context: [], attachment: false }
  g.document = { template: null, ledger: { amount: 'soTien', unit: 'cb_don_vi' } }
  g.imports = { unresolved: [{ id: 'u1', kind: 'group', value: 'nhom-cu', lookup: null, uses: [], mappedTo: null }] }

  const fScreen = { severity: 'error', code: 'screening-config', node: 'screen1', field: 'zz', message: 'Thiết lập sàng lọc dùng một mục của biểu mẫu nộp hồ sơ đã bị xoá' }
  const fTpl = { severity: 'error', code: 'template-missing', node: 'issue1', message: 'Hãy chọn mẫu văn bản' }
  const fWrite = { severity: 'error', code: 'write-setup', node: 'write1', message: 'Bước "Ghi nhà cung cấp" chưa chọn đủ nguồn' }
  const fStaff = { severity: 'error', code: 'staff-field-start', node: 'staff1', field: 'title', message: 'Mục "Tiêu đề trùng" của bước "Kế toán nhập" trùng với một mục của biểu mẫu nộp hồ sơ' }
  const fUnres = { severity: 'error', code: 'unresolved', entryId: 'u1', message: 'Nhóm duyệt "nhom-cu" của gói đã nạp chưa có trong đơn vị này: hãy chọn nhóm thay thế' }
  const fSys = { severity: 'error', code: 'table-count', message: 'Tối đa 9 bảng quy tắc' }

  const s = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: g }),
      [CHECK]: (b) => ({ ...echo(b), findings: [fScreen, fTpl, fWrite, fStaff, fUnres, fSys] }),
    },
  })

  // 1) screening-config opens ScreeningForm
  await s.click('Còn 6 việc trước khi đưa vào sử dụng')
  s.named('c-finding-0').props.onClick()
  await settle()
  assert.match(s.text(), /Mục AI được đọc/)

  // 2) template-missing opens IssueForm and focuses #i-doc-template
  await s.click('Còn 6 việc trước khi đưa vào sử dụng')
  s.named('c-finding-1').props.onClick()
  await settle()
  assert.ok(s.find('i-doc-template')?.focused > 0, 'template-missing focuses #i-doc-template directly')

  // 3) write-setup focuses #i-wr-view in WritePanel
  await s.click('Còn 6 việc trước khi đưa vào sử dụng')
  s.named('c-finding-2').props.onClick()
  await settle()
  assert.ok(s.find('i-wr-view')?.focused > 0, 'write-setup focuses #i-wr-view when source is missing')

  // 4) staff-field-start opens FormBuilder directly on exact staff field id
  await s.click('Còn 6 việc trước khi đưa vào sử dụng')
  s.named('c-finding-3').props.onClick()
  await settle()
  assert.ok(everywhere().find((n) => n.props?.['data-selected-field-id'] === 'title'), 'staff-field-start opens FormBuilder on exact staff field')
  await s.click('Đóng')

  // 5) unresolved opens ImportDialog directly for entryId u1
  await s.click('Còn 6 việc trước khi đưa vào sử dụng')
  s.named('c-finding-4').props.onClick()
  await settle()
  assert.ok(s.find('imp-pick-u1'), 'unresolved opens ImportDialog directly on exact entry u1')
  await s.confirm()

  // 6) system error (table-count) shows actionable notice in list instead of jumping to ProcessInfoDialog
  await s.click('Còn 6 việc trước khi đưa vào sử dụng')
  s.named('c-finding-5').props.onClick()
  await settle()
  assert.doesNotMatch(s.text(), /Thông tin quy trình/)
  assert.match(textOf(s.named('c-list-notice')), /9 bảng quy tắc|bớt/i)
})

test('revise-field, ledger findings, undefined-var consumer, and deleted/ambiguous unresolved entries route cleanly', async () => {
  const g = graphOf({ name: 'Luồng mở rộng M4' })
  const start = g.nodes.find((n) => n.kind === 'start') as StartNode
  start.props.fields = [
    { id: 'title', name: 'Tiêu đề', type: 'string', required: true },
    { id: 'soTien', name: 'Số tiền', type: 'string', required: false },
  ]
  g.nodes.push(
    { id: 'rev1', kind: 'revise', name: 'Trả lại sửa', position: { x: 200, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { fields: [{ id: 'soTien', name: 'Số tiền', type: 'string', required: false }] }, parts: {}, timer: null },
    { id: 'lk1', kind: 'lookup', name: 'Tra định mức', position: { x: 400, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: {}, parts: {}, timer: null },
    { id: 'br1', kind: 'branch', name: 'Chia trường hợp chính', position: { x: 600, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { rows: [{ id: 'r1', when: [{ var: 'missingVar', op: '==', value: 'x' }], reason: '' }], otherwise: true }, parts: {}, timer: null },
  )
  g.lookups = [{ order: 1, name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'soTien' }]
  g.imports = {
    unresolved: [
      { id: 'u1', kind: 'group', value: 'nhom-cu-1', lookup: null, uses: [], mappedTo: null },
      { id: 'u2', kind: 'group', value: 'nhom-cu-2', lookup: null, uses: [], mappedTo: null },
    ],
  }

  const findings = [
    { severity: 'error', code: 'revise-field', node: 'rev1', field: 'soTien', message: 'Mục được sửa "Số tiền" không khớp với biểu mẫu nộp hồ sơ' },
    { severity: 'error', code: 'ledger-amount', node: start.id, field: 'soTien', message: 'Số tiền để ghi sổ phải là mục Số bắt buộc trên biểu mẫu nộp hồ sơ' },
    { severity: 'error', code: 'ledger-lookup', node: 'lk1', message: 'Ghi sổ theo dõi hạn mức cần một bước tra cứu định mức' },
    { severity: 'error', code: 'ledger-unit', node: 'lk1', var: 'dm', message: 'Đơn vị để ghi sổ chưa rõ' },
    { severity: 'error', code: 'undefined-var', node: 'br1', row: 'r1', var: 'missingVar', message: 'Biến missingVar chưa được định nghĩa trên mọi đường đi' },
    { severity: 'error', code: 'unresolved', entryId: 'u_deleted', message: 'Nhóm duyệt cũ đã mất' },
    { severity: 'error', code: 'unresolved', message: 'Còn nhóm duyệt chưa ánh xạ (bản ghi cũ không có entryId)' },
  ]

  const s = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: g }),
      [CHECK]: (b) => ({ ...echo(b), findings }),
    },
  })

  // 1) revise-field opens the fields of the step in the panel, with the guidance above them
  await s.click('Còn 7 việc trước khi đưa vào sử dụng')
  s.named('c-finding-0').props.onClick()
  await settle()
  assert.ok(s.find('i-rev-guide'), 'revise-field shows what is wrong above the fields')
  assert.ok(s.find('i-rev-soTien'), 'the field is there to be ticked')

  // 2) ledger-amount opens FormBuilder on exact field soTien
  await s.click('Còn 7 việc trước khi đưa vào sử dụng')
  s.named('c-finding-1').props.onClick()
  await settle()
  assert.ok(everywhere().find((n) => n.props?.['data-selected-field-id'] === 'soTien'), 'ledger-amount selects exact field soTien in FormBuilder')
  await s.click('Đóng')

  // 3) ledger-lookup opens LookupForm and focuses #i-lk-add
  await s.click('Còn 7 việc trước khi đưa vào sử dụng')
  s.named('c-finding-2').props.onClick()
  await settle()
  assert.ok(s.find('i-lk-add')?.focused > 0, 'ledger-lookup focuses #i-lk-add')

  // 4) ledger-unit opens LookupForm and focuses key-from of dm
  await s.click('Còn 7 việc trước khi đưa vào sử dụng')
  s.named('c-finding-3').props.onClick()
  await settle()
  const dmSection = everywhere().find((n) => n.props?.['data-lookup-name'] === 'dm')
  assert.ok(dmSection, 'ledger-unit highlights lookup section dm')
  assert.ok(walk(dmSection).some((n) => n.props?.id === 'i-lk0-from' && n.focused > 0), 'ledger-unit focuses Tra theo control of dm')

  // 5) undefined-var on branch consumer opens BranchForm on exact row r1
  await s.click('Còn 7 việc trước khi đưa vào sử dụng')
  s.named('c-finding-4').props.onClick()
  await settle()
  assert.ok(everywhere().find((n) => n.props?.['data-row-id'] === 'r1'), 'undefined-var opens BranchForm on exact row r1')

  // 6) deleted unresolved entry keeps list open with notice + recheck
  await s.click('Còn 7 việc trước khi đưa vào sử dụng')
  s.named('c-finding-5').props.onClick()
  await settle()
  assert.ok(s.named('c-list-notice'), 'deleted unresolved entry shows notice in list')
  assert.ok(s.named('c-list-recheck'), 'deleted unresolved entry offers recheck button')

  // 7) ambiguous legacy unresolved (no entryId, 2 unmapped entries) keeps list open with notice instead of guessing
  s.named('c-finding-6').props.onClick()
  await settle()
  assert.ok(s.named('c-list-notice'), 'ambiguous legacy unresolved shows notice in list')
  assert.match(textOf(s.named('c-list-notice')), /phân biệt|kiểm tra lại/i)
  s.close()
  body.children = []
})

test('one fix clearing multiple errors, check failure offline state, warnings-only ack boundaries, and Escape close', async (t) => {
  const g = graphOf({ name: 'Biên kiểm tra M4' })
  g.process.starters = []

  // 1) One fix clearing 2 errors at once drops counter from 2 straight to ready + Escape closes checklist
  const s1 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: g }),
      [CHECK]: (b) => {
        const empty = Array.isArray(b.graph.process.starters) && !b.graph.process.starters.length
        const errs = empty ? [
          { severity: 'error', code: 'starters-empty', message: 'Chưa chọn ai được gửi' },
          { severity: 'error', code: 'starters-empty', message: 'Lỗi phụ cùng nguồn quyền gửi' },
        ] : []
        return { ...echo(b), findings: errs }
      },
    },
  })
  await s1.click('Còn 2 việc trước khi đưa vào sử dụng')
  assert.ok(s1.named('c-list-close'), 'checklist opens')
  for (const fn of s1.docListeners.get('keydown') ?? []) fn({ key: 'Escape', defaultPrevented: false })
  await settle()
  assert.equal(s1.named('c-list-close'), undefined, 'Escape closes checklist when no modal is open')

  t.mock.timers.enable({ apis: ['setTimeout'] })
  await s1.click('Còn 2 việc trước khi đưa vào sử dụng')
  assert.ok(s1.named('c-finding-0-fix'), 'first expanded card exposes direct action Để mọi người cùng gửi')
  s1.named('c-finding-0-fix').props.onClick()
  t.mock.timers.tick(800)
  await settle()
  assert.match(s1.text(), /Sẵn sàng đưa vào sử dụng/, 'single fix clears both errors at once')
  t.mock.timers.reset()
  s1.close()
  body.children = []

  // 2) Warnings-only state: ready to deploy, Đã hiểu appears ONLY on not-found-unhandled
  const s2 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: graphOf({ name: 'Chỉ còn cảnh báo' }) }),
      [CHECK]: (b) => ({
        ...echo(b),
        findings: [
          { severity: 'warning', code: 'not-found-unhandled', node: 'n1', var: 'dm', message: 'Chưa xử lý không tìm thấy' },
          { severity: 'warning', code: 'no-recheck', message: 'Chưa kiểm lại ngân sách trước khi cấp' },
          { severity: 'warning', code: 'stale-screening', node: 'n1', message: 'Sau sửa chưa sàng lọc lại' },
          { severity: 'warning', code: 'org-unit-no-head', message: 'Đơn vị Kế toán chưa có trưởng đơn vị' },
        ],
      }),
    },
  })
  await s2.emit('ops', named('Tên mới'))
  assert.match(s2.text(), /Sẵn sàng đưa vào sử dụng/)
  assert.ok(!s2.button('Đưa vào sử dụng').props.disabled, 'warnings-only remains deployable')
  await s2.click('4 lưu ý')
  assert.ok(s2.named('c-finding-0-ack'), 'not-found-unhandled keeps Đã hiểu button')
  for (const i of [1, 2, 3]) {
    s2.named(`c-finding-${i}-toggle`).props.onClick()
    await settle()
    assert.equal(s2.named(`c-finding-${i}-ack`), undefined, `warning index ${i} must not render Đã hiểu`)
  }
  s2.close()
  body.children = []

  // 3) Offline / check failure disables deploy and shows retryable alert
  const s3 = await open({
    routes: {
      [PROCESS_PATH]: () => served({ graph: graphOf({ name: 'Mất kết nối' }) }),
      [CHECK]: () => { throw new Error('Mất kết nối máy chủ kiểm tra') },
    },
  })
  assert.ok(s3.button('Đưa vào sử dụng').props.disabled, 'deploy is disabled while check fails')
  assert.match(s3.text(), /Chưa kiểm tra được|Mất kết nối/i)
  s3.close()
  body.children = []
})

// ---- Task 15: a draft an AI assistant built on the server ----
const SERVER_DRAFT = '/admin/canvas/nhap/d1'
const BROWSER_DRAFT = { [NEW_KEY]: draftOf(graphOf({ name: 'Của tôi' }), null) }
const SERVER_ROUTES = { ...AI_ROUTES, [SERVER_DRAFT]: () => ({ spec: { name: 'Mua sắm' }, notes: [NOTE_ON], aiCriteria: ['Giá cao'], ghi: [] }) }

test('?ban-nhap=<id> hands the server draft to the board as an outside-AI design', async () => {
  const screen = await open({ processKey: null, routes: SERVER_ROUTES, serverDraft: 'd1' })
  assert.deepEqual(screen.posted(FROM_SPEC)[0].body.spec, { name: 'Mua sắm' })
  assert.equal(screen.board.props.graph.process.name, 'Từ trợ lý')
  assert.match(screen.text(), /Dùng AI ngoài/)
})

test('with a browser draft the person is asked once, by the new question only', async () => {
  const screen = await open({ processKey: null, routes: SERVER_ROUTES, serverDraft: 'd1', storage: memoryStorage(BROWSER_DRAFT) })
  assert.match(screen.text(), /Bảng đang có bản nháp chưa lưu\. Thay bằng bản nháp từ trợ lý AI\?/)
  assert.doesNotMatch(screen.text(), /Có bản nháp chưa đưa vào sử dụng/)
  assert.equal(screen.posted(FROM_SPEC).length, 0)
})

test('"Giữ bản đang có" restores the browser draft and hands nothing over', async () => {
  const screen = await open({ processKey: null, routes: SERVER_ROUTES, serverDraft: 'd1', storage: memoryStorage(BROWSER_DRAFT) })
  await screen.click('Giữ bản đang có')
  assert.equal(screen.board.props.graph.process.name, 'Của tôi')
  assert.equal(screen.posted(FROM_SPEC).length, 0)
  assert.doesNotMatch(screen.text(), /Thay bằng bản nháp/)
  assert.deepEqual(screen.addresses, [routeOf('canvas')])
})

test('"Thay" drops the browser draft and hands the server draft over', async () => {
  const screen = await open({ processKey: null, routes: SERVER_ROUTES, serverDraft: 'd1', storage: memoryStorage(BROWSER_DRAFT) })
  await screen.confirm()
  assert.equal(screen.posted(FROM_SPEC).length, 1)
  assert.equal(screen.board.props.graph.process.name, 'Từ trợ lý')
  assert.doesNotMatch(screen.text(), /Có bản nháp chưa đưa vào sử dụng/)
})

test('after the hand-over the address no longer holds ban-nhap', async () => {
  const screen = await open({ processKey: null, routes: SERVER_ROUTES, serverDraft: 'd1' })
  assert.deepEqual(screen.addresses, [routeOf('canvas')])
  assert.doesNotMatch(screen.addresses.join(), /ban-nhap/)
})

test('?ban-nhap=<id> on an existing process board reads and hands over no draft', async () => {
  const screen = await open({ routes: SERVER_ROUTES, serverDraft: 'd1' })
  assert.ok(!screen.calls.some((c) => c.path === SERVER_DRAFT))
  assert.equal(screen.posted(FROM_SPEC).length, 0)
  assert.doesNotMatch(screen.text(), /Dùng AI ngoài|Từ trợ lý/)
})

test('an unknown draft id shows the not-found line and leaves a new process', async () => {
  const gone = thrown(404, { message: 'Không tìm thấy bản nháp này' })
  const screen = await open({ processKey: null, routes: { ...SERVER_ROUTES, '/admin/canvas/nhap/zz': gone }, serverDraft: 'zz' })
  assert.match(screen.text(), /Không tìm thấy bản nháp này/)
  assert.equal(screen.posted(FROM_SPEC).length, 0)
  assert.equal(screen.board.props.graph.process.name, '')
})

test('nhap=tiep still continues the browser draft', async () => {
  const screen = await open({ processKey: null, storage: memoryStorage(BROWSER_DRAFT), draft: 'tiep' })
  assert.equal(screen.board.props.graph.process.name, 'Của tôi')
  assert.doesNotMatch(screen.text(), /Có bản nháp|Thay bằng/)
})

test('nhap=tiep&muc=<id> from a lesson proposal restores the draft and opens FormBuilder directly on that field', async () => {
  const proposed = graphOf()
  const start = proposed.nodes.find((n): n is StartNode => n.kind === 'start')!
  const target = start.props.fields.at(-1)!
  target.required = true
  target.hint = 'Cần đính kèm báo giá chi tiết từ nhà cung cấp.'
  const screen = await open({
    storage: memoryStorage({ [STORE_KEY]: draftOf(proposed, 3) }),
    draft: 'tiep',
    focusField: target.id,
  })
  assert.doesNotMatch(screen.text(), /Có bản nháp chưa đưa vào sử dụng/)
  assert.deepEqual(screen.board.props.selection, [start.id])
  const settings = everywhere().find((n) => n.props?.['data-selected-field-id'] === target.id)
  assert.ok(settings, 'FormBuilder opened directly on the modified field')
  assert.match(screen.text(), /Đề xuất từ AI đã áp dụng vào bản nháp/)
  assert.match(screen.text(), /Cần đính kèm báo giá chi tiết từ nhà cung cấp\./)
  assert.equal(screen.addresses.at(-1), routeOf('canvasOpen', { key: KEY }))
})

test('the board stays inert until the server draft has arrived, so no edit can be lost to the hand-over', async () => {
  let arrive!: (v: unknown) => void
  const late = new Promise((resolve) => { arrive = resolve })
  const screen = await open({ processKey: null, routes: { ...SERVER_ROUTES, [SERVER_DRAFT]: () => late }, serverDraft: 'd1' })
  assert.equal(screen.board as FakeBoard | null, null)
  arrive({ spec: { name: 'Mua sắm' }, notes: [], aiCriteria: [], ghi: [] })
  await settle()
  assert.equal((screen.board as FakeBoard).props.graph.process.name, 'Từ trợ lý')
})

// ---- Applications: a template into the session, settings, pages and repair ----
const TEMPLATE_KEY = 'placetflow.canvas.an.+moi'
const pickGroup = async (screen: Screen, prefix: string, role: string) => {
  (screen.find(`${prefix}-q`).props as unknown as { onFocus: () => void }).onFocus()
  await settle()
  screen.find(`${prefix}-o-${role}`).props.onClick()
  await settle()
}
const APP_ROUTES = { '/registers': () => [{ id: '11111111-1111-4111-8111-111111111111', name: 'Kho chính' }], '/admin/processes': () => [{ key: KEY, name: 'Duyệt đề cương' }, { key: 'mua-sam', name: 'Mua sắm' }] }
async function fromTemplate(routes: Record<string, (body: RouteBody) => unknown> = {}, id = 'nhap-kho', storage = memoryStorage()) {
  const screen = await open({ processKey: null, storage, routes: { ...APP_ROUTES, ...routes } })
  screen.named(`start-app-${id}`).props.onClick()
  await settle()
  screen.find('app-some').props.onChange({ target: { checked: true } })
  await settle()
  await pickGroup(screen, 'app-starter', 'nhan-vien')
  screen.find('app-one-group').props.onChange({ target: { checked: true } })
  await settle()
  await pickGroup(screen, 'app-shared', 'ban-giam-doc')
  return screen
}

test('an application template asks for its groups, then opens as a checked, saved draft', async () => {
  const screen = await fromTemplate()
  assert.equal(screen.posted(CHECK).at(-1)?.body.graph.process.name, '')
  await screen.confirm()
  assert.equal(screen.button('Các bước').props['aria-pressed'], true, 'it is read as steps first')
  const g = screen.board.props.graph
  assert.deepEqual([g.process.name, g.process.key, g.process.managers, g.process.starters], ['Nhập kho', 'pfapp-moi', ['hanh-chinh'], ['nhan-vien']])
  assert.deepEqual(g.nodes.flatMap((n) => (n.kind === 'staff' ? n.props.groups : [])), ['ban-giam-doc', 'ban-giam-doc'])
  assert.equal(screen.posted(CHECK).at(-1)!.body.graph.process.name, 'Nhập kho')
  screen.pageListeners.get('pagehide')!()
  assert.equal(JSON.parse(kept(screen.storage, TEMPLATE_KEY)!).graph.process.name, 'Nhập kho')
  await screen.emit('ops', named('Kho phía Nam'))
  await screen.emit('undo')
  assert.equal(screen.board.props.graph.process.name, 'Nhập kho')
})

test('a leave request needs one answer: everyone may send and the head of the sender\'s unit approves', async () => {
  const screen = await open({ processKey: null, routes: { '/admin/builder/catalog': () => ({ ...CATALOG, sources: HEAD_SOURCES }) } })
  screen.named('start-app-nghi-phep').props.onClick()
  await settle()
  await pickGroup(screen, 'app-step-1', 'hanh-chinh')
  await screen.confirm()
  const g = screen.board.props.graph, approve = g.nodes.find((n) => n.kind === 'approval')!
  assert.equal(g.process.starters, null)
  assert.deepEqual([approve.props.groups, approve.props.groupFrom], [null, `${g.lookups[0]!.name}_nhom_truong_don_vi`])
  const start = g.edges.find((e) => e.source === 'start')!
  assert.equal(g.nodes.find((n) => n.id === start.target)!.kind, 'lookup')
})

test('the template window says of a group that nobody is in it, before and after it is chosen', async () => {
  const screen = await open({ processKey: null, routes: { [READINESS]: () => ({ ...READY, rolesWithoutHolder: [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }] }) } })
  screen.named('start-app-nghi-phep').props.onClick()
  await settle()
  ;(screen.find('app-step-1-q').props.onFocus as () => void)()
  await settle()
  assert.match(textOf(screen.find('app-step-1-o-ban-giam-doc')), /Chưa có ai trong nhóm/)
  assert.doesNotMatch(textOf(screen.find('app-step-1-o-hanh-chinh')), /Chưa có ai/)
  await pickGroup(screen, 'app-step-1', 'ban-giam-doc')
  assert.match(screen.text(), /Ban Giám đốc\s*· chưa có ai/)
})

test('a template is made before every group is known: the steps left open are named, and have nobody until somebody is chosen', async () => {
  const screen = await open({ processKey: null })
  screen.named('start-app-ban-hang').props.onClick()
  await settle()
  assert.equal(screen.button('Tạo bản nháp').props.disabled, false)
  assert.match(screen.text(), /Nhóm cho bước “Tư vấn”, “Báo giá”, “Ghi nhận kết quả”: chọn bây giờ, hoặc để trống và chọn sau/)
  await pickGroup(screen, 'app-step-0', 'hanh-chinh')
  assert.match(screen.text(), /Nhóm cho bước “Báo giá”, “Ghi nhận kết quả”/)
  await screen.confirm()
  const staff = screen.board.props.graph.nodes.filter((n) => n.kind === 'staff')
  assert.deepEqual(staff.map((n) => n.props.groups), [['hanh-chinh'], null, null])
})

test('with no groups in the organization the template dialog leads to Vai trò', async () => {
  const screen = await open({ processKey: null, routes: { '/admin/builder/catalog': () => ({ ...CATALOG, roles: [] }) } })
  screen.named('start-app-nhap-kho').props.onClick()
  await settle()
  assert.match(screen.text(), /Tổ chức chưa có nhóm nào/)
  await screen.click('Mở Vai trò')
  assert.deepEqual(screen.navigated.at(-1), ['roles'])
})

test('opening Giao diện changes nothing; a setting is one undo entry', async () => {
  const screen = await open({ routes: APP_ROUTES })
  await screen.click('Giao diện')
  assert.ok(!('workspace' in screen.board.props.graph.process))
  assert.equal(screen.named('c-undo').props.disabled, true)
  await screen.click('Thiết lập ứng dụng')
  assert.equal((screen.find('app-subject').props as unknown as { placeholder: string }).placeholder, 'Duyệt đề cương học phần')
  assert.ok(!screen.find(`app-workflows-${KEY}`), 'a workflow is not linked to itself')
  screen.find('app-subject').props.onChange({ target: { value: ' Đề cương ' } })
  await settle()
  screen.find('app-registers-11111111-1111-4111-8111-111111111111').props.onChange({ target: { checked: true } })
  await settle()
  assert.deepEqual([screen.board.props.graph.process.workspace!.subject, screen.board.props.graph.process.workspace!.registers.length], ['Đề cương', 1])
  await screen.undo()
  assert.deepEqual(screen.board.props.graph.process.workspace!.registers, [])
  await screen.undo()
  assert.ok(!('workspace' in screen.board.props.graph.process))
})

test('a failed register list says so, keeps what is linked and can be read again', async () => {
  let down = true
  const linked = graphOf()
  linked.process.workspace = { version: 2, subject: '', create: '', open: 'page', view: 'list', palette: 'blue', pages: [], workflows: [], registers: ['11111111-1111-4111-8111-111111111111'] }
  const screen = await open({ routes: { ...APP_ROUTES, [PROCESS_PATH]: () => served({ graph: linked }), '/registers': () => { if (down) throw new Error('Mất kết nối'); return APP_ROUTES['/registers']() } } })
  await screen.click('Giao diện')
  await screen.click('Thiết lập ứng dụng')
  assert.match(screen.text(), /Chưa tải được danh sách: Mất kết nối/)
  assert.match(screen.text(), /1 liên kết đang có vẫn được giữ/)
  down = false
  await screen.click('Tải lại')
  assert.match(screen.text(), /Kho chính/)
  assert.equal(screen.board.props.graph.process.workspace!.registers.length, 1)
})

test('a page of a deleted step stops the deploy, opens from the list and is repaired as one undo entry', async () => {
  const screen = await fromTemplate()
  await screen.confirm()
  const page = { id: 'step-stage2', kind: 'step', step: 'stage2', title: 'Cất hàng', audience: [], nav: false, blocks: [{ id: 'form', type: 'form' }] }
  await screen.emit('ops', [{ op: 'setProcess', path: 'process.workspace', value: { ...screen.board.props.graph.process.workspace, pages: [page] } }, { op: 'removeNode', id: 'stage2' }] as GraphOp[])
  await screen.click('Còn 1 việc trước khi đưa vào sử dụng')
  await screen.click('Sửa giúp')
  assert.deepEqual(screen.board.props.graph.process.workspace!.pages, [])
  await screen.undo()
  if (!screen.button('Mở trang')) await screen.click('Còn 1 việc trước khi đưa vào sử dụng')
  await screen.click('Mở trang')
  assert.match(screen.text(), /1 chỗ cần sửa trước khi đưa vào sử dụng/)
  assert.deepEqual((globalThis as unknown as { pageBuilder: { props: Record<string, unknown> } }).pageBuilder.props.focus, { page: 'step-stage2' })
  await screen.click('Sửa giúp')
  assert.deepEqual(screen.board.props.graph.process.workspace!.pages, [])
  assert.doesNotMatch(screen.text(), /cần sửa trước khi đưa vào sử dụng/)
  await screen.undo()
  assert.equal(screen.board.props.graph.process.workspace!.pages.length, 1)
})

test('the page builder edits the same draft: its change is one undo entry, and an invalid one never reaches it', async () => {
  const screen = await open({ routes: APP_ROUTES })
  await screen.click('Giao diện')
  const { props, emit } = (globalThis as unknown as { pageBuilder: { props: Record<string, any>; emit: (name: string, value?: unknown) => void } }).pageBuilder
  assert.deepEqual([props.readonly, props.focus, props.workflows], [false, undefined, [{ key: 'mua-sam', name: 'Mua sắm' }]])
  const page = { id: 'home', kind: 'home', title: 'Bàn làm việc', audience: [], nav: true, blocks: [] }
  emit('update:workspace', { ...props.workspace, pages: [page] })
  await settle()
  assert.deepEqual(screen.board.props.graph.process.workspace!.pages, [page])
  emit('update:workspace', { ...props.workspace, pages: [{ ...page, title: '' }] })
  await settle()
  assert.match(screen.text(), /Chưa lưu được thay đổi này/)
  await screen.undo()
  assert.ok(!('workspace' in screen.board.props.graph.process))
})

test('a view-only process shows its pages and settings without a way to change them', async () => {
  const viewOnly = { reasons: ['Có nhánh song song'] }
  const screen = await open({ routes: { ...APP_ROUTES, [PROCESS_PATH]: () => served({ graph: { ...graphOf(), viewOnly } }) } })
  await screen.click('Giao diện')
  assert.equal((globalThis as unknown as { pageBuilder: { props: Record<string, unknown> } }).pageBuilder.props.readonly, true)
  await screen.click('Thiết lập ứng dụng')
  assert.equal(everywhere().find((n) => n.tag === 'fieldset')!.props.disabled, true)
})

test('applications of the earlier version still open from the server, and new ones are not made there', async () => {
  const screen = await open({ processKey: null, routes: { '/admin/studio': () => [{ id: '2b1c0000-0000-4000-8000-000000000000', name: 'Ghi danh hè', revision: 4, active: 2, kind: 'enrollment' }, { id: '3b1c0000-0000-4000-8000-000000000000', name: 'Kho mới', revision: 1, active: null, kind: 'app' }] } })
  await screen.click('Ứng dụng bản trước')
  assert.match(screen.text(), /Ứng dụng tạo bằng phiên bản trước/)
  assert.match(screen.text(), /Ghi danh hè/)
  assert.doesNotMatch(textOf(body), /Kho mới/)
  assert.ok(!screen.find('studio-create'))
})

// The release store, as far as the Canvas sees it: one application, its draft and its releases.
const APP = '0a1b2c3d-0000-4000-8000-000000000000'
const APP_KEY = 'pfapp-0a1b2c3d00004000'
const APP_STORE = `placetflow.canvas.an.ung-dung+${APP}`
type StudioBody = { revision: number; base: number | null; scope: 'all' | 'page' | 'auto'; target: number; token: string; source: { graph: CanvasGraph }; graph: CanvasGraph; slug: string; version: string }
function appServer(findings: unknown[] = []) {
  const row = { id: APP, revision: 0, active: null as number | null, source: null as { kind: string; graph: CanvasGraph; slug: string; version: string } | null, pending: null as { token: string; scope: string } | null, name: '' }
  const releases: { revision: number; scope: string; name: string; version: string; steps: string[]; pages: string[]; groups: unknown; so: number; khac: string[] | null }[] = []
  const stale = () => { throw Object.assign(new Error('Bản nháp đã đổi ở nơi khác.'), { status: 409 }) }
  const on = (path: string, fn: (b: StudioBody) => unknown) => ({ [`/admin/studio/${APP}${path}`]: (b: RouteBody) => fn(b as unknown as StudioBody) })
  const guard = (b: StudioBody) => { if (b.revision !== row.revision || b.base !== row.active) stale() }
  let published: typeof row.source = null
  const release = (scope: string) => { row.active = row.revision; published = structuredClone(row.source); releases.unshift({ so: releases.length + 1, khac: releases.length ? ['đổi giao diện'] : null, revision: row.revision, scope, name: row.source!.graph.process.name, version: '1.0.0', steps: ['Kiểm đếm'], pages: [], groups: { managers: ['ban-giam-doc'], starters: ['nhan-vien'], steps: [] } }) }
  const routes: Record<string, (b: RouteBody) => unknown> = {
    '/admin/studio': (b) => {
      if (!b) return row.source ? [{ id: APP, name: row.source.graph.process.name, revision: row.revision, active: row.active, kind: 'app' }] : []
      const { graph, slug, version } = b as unknown as StudioBody
      Object.assign(row, { revision: 1, source: { kind: 'app', graph, slug, version } })
      return { id: APP, revision: 1, active: null }
    },
    ...on('', () => ({ id: APP, revision: row.revision, active: row.active, source: row.source })),
    ...on('/save', (b) => { guard(b); row.revision++; row.source = b.source as typeof row.source; return { id: APP, revision: row.revision, active: row.active } }),
    ...on('/impact', (b) => ({ findings, blocked: findings.some((f) => (f as { level: string }).level === 'block'), active: row.active, cau: row.active === null ? null : [], scope: b.scope === 'auto' ? (selectApp(b.source as unknown as AppDraft, published as AppDraft | null, 'auto').scope) : b.scope, groups: {} })),
    ...on('/publish', (b) => { guard(b); release(b.scope); return { active: row.active, revision: row.revision } }),
    ...on('/releases', () => ({ active: row.active, revision: row.revision, pending: row.pending, releases })),
    ...on('/migration-preview', () => ({ total: 2, blocked: false, rows: [{ name: 'Kiểm đếm', target: 'Kiểm đếm', count: 2, reason: null, fields: [] }] })),
    ...on('/rollback', (b) => { row.active = b.target; return { active: row.active, revision: row.revision } }),
    ...on('/cancel', (b) => { assert.equal(b.token, row.pending!.token); row.pending = null; return { active: row.active, revision: row.revision } }),
  }
  return { row, releases, routes }
}
const sent = (screen: Screen, op: string) => screen.posted(`/admin/studio/${APP}/${op}`).map((c) => c.body as unknown as StudioBody)

test('an application is saved to the release store, reviewed, published and rolled back; it is never deployed as a process', async () => {
  const server = appServer([{ level: 'automatic', code: 'step-new', message: 'Thêm bước.', node: 'stage1' }])
  const screen = await fromTemplate(server.routes)
  await screen.confirm()
  assert.ok(!screen.find('c-deploy'))
  await screen.click('Đưa vào sử dụng')
  assert.equal((screen.posted('/admin/studio')[0].body as unknown as StudioBody).slug, 'nhap-kho')
  assert.equal(screen.board.props.graph.process.key, APP_KEY)
  assert.ok(screen.addresses.at(-1)!.includes(`ung-dung=${APP}`))
  assert.match(screen.text(), /Quy trình sẽ chạy như sau/)
  assert.ok(!screen.find('app-scope-page'), 'the first time there is no part to choose')
  await screen.confirm()
  assert.match(screen.text(), /gửi được “Nhập kho” từ bây giờ/)
  assert.equal(screen.find('in-use-app').props.href, `#/ung-dung/${APP_KEY}`)
  await screen.click('Xong')
  assert.equal(screen.find('c-app-publish').props.disabled, true, 'the draft is what is in use')
  assert.match(screen.text(), /Chưa có thay đổi/)
  assert.deepEqual(sent(screen, 'publish').map(({ revision, base, scope }) => [revision, base, scope]), [[1, null, 'all']])

  await screen.emit('ops', [{ op: 'setProcess', path: 'process.workspace', value: { ...screen.board.props.graph.process.workspace, view: 'board' } }] as GraphOp[])
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  assert.deepEqual(sent(screen, 'publish').map(({ revision, base, scope }) => [revision, base, scope])[1], [2, 1, 'page'])
  await screen.click('Xong')
  await screen.more('history')
  await screen.click('Dùng lại bản 1')
  assert.match(screen.text(), /2 việc của bản 1 đang mở/)
  screen.find('app-use-yes').props.onClick()
  await settle()
  assert.deepEqual([sent(screen, 'rollback')[0].target, server.row.active], [1, 1])
  assert.deepEqual(screen.posted(DEPLOY), [])
})

test('an application in use stops taking requests from the menu of the editor, and takes them again', async () => {
  const server = appServer()
  const deployed = { key: APP_KEY, name: 'Nhập kho', version: 1, running: 2, managers: [], way: null, stopped: false, hasSpec: false, health: null }
  const asked: unknown[] = []
  const screen = await fromTemplate({ ...server.routes, '/admin/processes': () => [{ ...deployed, key: 'khac' }, ...(server.row.active === null ? [] : [{ ...deployed }])],
    [`/admin/processes/${APP_KEY}/intake`]: (b) => { asked.push(b); if (asked.length === 1) throw new Error('Mất kết nối'); deployed.stopped = !b.open; return b } })
  await screen.confirm()
  await screen.click('Lưu bản nháp')
  assert.ok(!(await screen.menu()).includes('stop'), 'nobody sends to a draft')
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  await screen.click('Xong')
  await screen.more('stop')
  assert.match(screen.text(), /2 hồ sơ đang xử lý vẫn đi tiếp/)
  await screen.confirm()
  assert.match(screen.text(), /Mất kết nối/, 'a refusal stays in the window')
  await screen.confirm()
  assert.ok(!screen.dialogOpen())
  assert.match(screen.text(), /Đã ngừng nhận · Chưa có thay đổi/)
  await screen.more('resume')
  assert.doesNotMatch(screen.text(), /Đã ngừng nhận/)
  assert.ok((await screen.menu()).includes('stop'))
  assert.deepEqual(asked, [{ open: false }, { open: false }, { open: true }])
})

test('a process of the organization offers the same; somebody else\'s application does not', async () => {
  const row = { name: 'Duyệt đề cương học phần', version: 3, running: 0, managers: [], way: null, stopped: true, hasSpec: false, health: null }
  assert.ok((await (await open({ routes: { '/admin/processes': () => [{ ...row, key: KEY }] } })).menu()).includes('resume'))
  const other = 'pfapp-0a1b2c3d00004000'
  const theirs = await open({ processKey: other, routes: { [`/admin/canvas/process/${other}`]: () => served(), '/admin/processes': () => [{ ...row, key: other }] } })
  assert.deepEqual((await theirs.menu()).filter((id) => ['stop', 'resume'].includes(id)), [])
})

test('from an idea to a first request: one answer, one look, and the way to send it', async () => {
  const server = appServer()
  const screen = await open({ processKey: null, routes: { ...APP_ROUTES, ...server.routes, '/admin/builder/catalog': () => ({ ...CATALOG, sources: HEAD_SOURCES }) } })
  screen.named('start-app-nghi-phep').props.onClick()
  await settle()
  await pickGroup(screen, 'app-step-1', 'hanh-chinh')
  await screen.confirm()
  await screen.click('Đưa vào sử dụng')
  assert.match(screen.text(), /Mọi người gửi được\..*Trưởng đơn vị của người gửi duyệt/s)
  await screen.confirm()
  assert.match(screen.text(), /Mọi người gửi được “Nghỉ phép” từ bây giờ/)
  await screen.confirm()
  assert.deepEqual(screen.navigated.at(-1), ['start', { key: APP_KEY }])
})

test('a blocked report cannot be published, and each line opens the page or the step it speaks of', async () => {
  const server = appServer([{ level: 'block', code: 'app-form', message: 'Trang thiếu biểu mẫu.', page: 'home', block: 'form' }, { level: 'warning', code: 'group-step', message: 'Đổi nhóm.', node: 'stage1' }])
  const screen = await fromTemplate(server.routes)
  await screen.confirm()
  await screen.click('Đưa vào sử dụng')
  assert.match(screen.text(), /Chưa đưa vào sử dụng được/)
  assert.equal([...buttons(body)].find((b) => b.props.type === 'submit')!.props.disabled, true)
  await screen.click('Mở trang')
  assert.deepEqual((globalThis as unknown as { pageBuilder: { props: Record<string, unknown> } }).pageBuilder.props.focus, { page: 'home', block: 'form' })
  await screen.click('Đưa vào sử dụng')
  await screen.click('Mở bước')
  assert.ok(screen.board.focused.includes('stage1') || screen.board.props.selection.includes('stage1'))
})

test('a first save whose answer was lost is sent with the same id after a reload; a new draft gets another', async () => {
  const server = appServer()
  let lost = true
  const create = server.routes['/admin/studio']
  const routes = { ...server.routes, '/admin/studio': (b: RouteBody) => { const answer = create(b); if (b && lost) { lost = false; throw new Error('Mất kết nối') } return answer } }
  const storage = memoryStorage()
  const idsOf = (screen: Screen) => screen.posted('/admin/studio').map((c) => (c.body as unknown as { id: string }).id)
  const first = await fromTemplate(routes, 'nhap-kho', storage)
  await first.confirm()
  await first.click('Lưu bản nháp')
  assert.match(first.text(), /Mất kết nối/)
  const again = await open({ processKey: null, storage, routes: { ...APP_ROUTES, ...routes } })
  await again.confirm()
  await again.click('Lưu bản nháp')
  assert.ok(idsOf(first)[0])
  assert.deepEqual(idsOf(again), idsOf(first))
  assert.match(again.text(), /Đã lưu lúc \d+:\d+/)
  const other = await fromTemplate(routes)
  await other.confirm()
  await other.click('Lưu bản nháp')
  assert.notEqual(idsOf(other)[0], idsOf(first)[0])
})

test('a fault in the register link opens the link in the settings, from the report and from the checklist', async () => {
  const server = appServer([{ level: 'block', code: 'type-mismatch', message: 'Trường không cùng kiểu với cột.', page: 'create', field: 'quantity' }])
  const screen = await fromTemplate({ ...server.routes, [CHECK]: (b) => ({ ...echo(b), findings: [{ severity: 'error', code: 'record-required-unmapped', message: 'Chọn trường cho cột bắt buộc.', node: 'start' }] }) })
  await screen.confirm()
  const inSettings = () => everywhere().some((n) => n.props?.id === 'app-record')
  await screen.click('Đưa vào sử dụng')
  assert.ok(!inSettings())
  await screen.click('Mở thiết lập')
  assert.ok(inSettings())
  await screen.click('Xong')
  await screen.click('Sơ đồ')
  await screen.click('Còn 1 việc trước khi đưa vào sử dụng')
  const open = [...buttons(screen.root)].find((b) => /^(Mở|Sửa|Đi tới|Xem)/.test(textOf(b).trim()) && !/^Mở rộng/.test(textOf(b)))!
  open.props.onClick()
  await settle()
  assert.ok(inSettings(), textOf(open))
})

test('a draft saved elsewhere is not overwritten: the edits stay, and the person picks a copy', async () => {
  const server = appServer()
  const made = await fromTemplate(server.routes)
  await made.confirm()
  await made.click('Lưu bản nháp')
  made.close()
  const screen = await open({ processKey: null, appId: APP, routes: { ...APP_ROUTES, ...server.routes } })
  assert.equal(screen.board.props.graph.process.name, 'Nhập kho')
  assert.equal(screen.button('Lưu bản nháp').props.disabled, true)
  await screen.emit('ops', named('Kho của tôi'))
  Object.assign(server.row, { revision: 7, source: { ...server.row.source!, graph: { ...server.row.source!.graph, process: { ...server.row.source!.graph.process, name: 'Kho chung' } } } })
  await screen.click('Lưu bản nháp')
  assert.match(screen.text(), /Bản nháp trên máy chủ đã đổi/)
  assert.match(screen.text(), /“Kho chung” trên máy chủ, “Kho của tôi” ở đây/)
  assert.equal(screen.board.props.graph.process.name, 'Kho của tôi')
  await screen.click('Dùng bản trên máy chủ')
  assert.equal(screen.board.props.graph.process.name, 'Kho chung')
  await screen.undo()
  assert.equal(screen.board.props.graph.process.name, 'Kho của tôi')
  Object.assign(server.row, { revision: 9, source: { ...server.row.source!, graph: { ...server.row.source!.graph, process: { ...server.row.source!.graph.process, name: 'Kho chung hai' } } } })
  await screen.click('Lưu bản nháp')
  await screen.confirm()
  assert.deepEqual([server.row.revision, server.row.source!.graph.process.name], [10, 'Kho của tôi'])
})

test('unsaved edits of an application wait in its own slot and keep the revision they were made on', async () => {
  const server = appServer()
  const made = await fromTemplate(server.routes)
  await made.confirm()
  await made.click('Lưu bản nháp')
  await made.emit('ops', named('Kho dở dang'))
  made.pageListeners.get('pagehide')!()
  const { storage } = made
  made.close()
  assert.equal(kept(storage, 'placetflow.canvas.an.+moi'), null)
  const slot = [...(storage as ReturnType<typeof memoryStorage>).data].find(([key]) => key.startsWith(APP_STORE + '~'))!
  assert.equal((JSON.parse(slot[1]) as SavedDraft).baseVersion, 1)
  server.row.revision = 3
  const screen = await open({ processKey: null, appId: APP, storage, routes: { ...APP_ROUTES, ...server.routes } })
  assert.equal(screen.board.props.graph.process.name, 'Nhập kho')
  await screen.confirm()
  assert.equal(screen.board.props.graph.process.name, 'Kho dở dang')
  await screen.click('Lưu bản nháp')
  assert.match(screen.text(), /Bản nháp trên máy chủ đã đổi/)
})

test('a save in one tab leaves the unsaved edits of another tab to be found again', async () => {
  const server = appServer()
  const made = await fromTemplate(server.routes)
  await made.confirm()
  await made.click('Lưu bản nháp')
  const { storage, board } = made
  const again = () => open({ processKey: null, appId: APP, storage, routes: { ...APP_ROUTES, ...server.routes } })
  const other = await again()
  await other.emit('ops', named('Việc của thẻ hai'))
  other.pageListeners.get('pagehide')!()
  board.emit('ops', named('Việc của thẻ một'))
  await settle()
  made.pageListeners.get('pagehide')!()
  await made.click('Lưu bản nháp')
  assert.equal(server.row.source!.graph.process.name, 'Việc của thẻ một')
  const reopened = await again()
  await reopened.confirm()
  assert.equal(reopened.board.props.graph.process.name, 'Việc của thẻ hai')
})

test('unsaved edits discarded from another tab are kept while their own tab is open, and only then', async () => {
  const server = appServer()
  const made = await fromTemplate(server.routes)
  await made.confirm()
  await made.click('Lưu bản nháp')
  await made.emit('ops', named('Đang gõ dở'))
  made.pageListeners.get('pagehide')!()
  const storage = made.storage as ReturnType<typeof memoryStorage>
  const slots = () => [...storage.data].filter(([key]) => key.startsWith(APP_STORE + '~'))
  const [[key]] = slots()
  const removed = () => (made.pageListeners.get('storage') as unknown as (e: object) => void)({ key, newValue: null })
  const { board } = made
  const other = await open({ processKey: null, appId: APP, storage, routes: { ...APP_ROUTES, ...server.routes } })
  await other.click('Bỏ thay đổi, dùng bản đã lưu')
  assert.deepEqual(slots(), [])
  removed()
  assert.deepEqual(slots().map(([k, raw]) => [k, (JSON.parse(raw) as SavedDraft).graph.process.name]), [[key, 'Đang gõ dở']])
  // Saved since: nothing of this tab would be lost, so nothing comes back.
  board.emit('ops', named('Đã lưu'))
  await settle()
  await made.click('Lưu bản nháp')
  assert.deepEqual(slots(), [])
  removed()
  assert.deepEqual(slots(), [])
})

// Each opening is a tab over the one browser store.
const baseNames = (storage: StorageLike, base: string) => [...(storage as ReturnType<typeof memoryStorage>).data].filter(([k]) => (k === base || k.startsWith(base + '~')) && !k.endsWith('.goiY')).map(([, raw]) => (JSON.parse(raw) as SavedDraft).graph.process.name)
const leave = (screen: Screen) => screen.pageListeners.get('pagehide')!()
const removedElsewhere = (screen: Screen, key: string) => (screen.pageListeners.get('storage') as unknown as (e: object) => void)({ key, newValue: null })

test('new drafts of two tabs are kept apart, listed newest first with their time, and chosen one by one', async () => {
  const storage = memoryStorage()
  const first = await open({ processKey: null, storage })
  await first.emit('ops', named('Bản một'))
  leave(first)
  const second = await open({ processKey: null, storage })
  assert.match(second.text(), /Bản một/)
  assert.match(second.text(), /Lưu lúc \d\d\/\d\d\/\d{4}/)
  await second.click('Để lại, tạo mới')
  await second.emit('ops', named('Bản hai'))
  await new Promise((resolve) => setTimeout(resolve, 5))
  leave(second)
  assert.deepEqual(baseNames(storage, NEW_KEY), ['Bản một', 'Bản hai'])

  const third = await open({ processKey: null, storage })
  assert.ok(third.text().indexOf('Bản hai') < third.text().indexOf('Bản một'))
  third.find('offer-1').props.onChange({ target: {} })
  await settle()
  await third.confirm()
  assert.equal(third.board.props.graph.process.name, 'Bản một')
  await third.emit('ops', named('Bản một sửa'))
  leave(third)
  assert.deepEqual(baseNames(storage, NEW_KEY).sort(), ['Bản hai', 'Bản một sửa'], 'what was taken over moves, the other stays')
  const fourth = await open({ processKey: null, storage })
  await fourth.click('Bỏ nháp, tạo mới')
  assert.equal(baseNames(storage, NEW_KEY).length, 1, 'only the chosen one is dropped')
})

test('edits of one process in two tabs are kept apart; the single slot from before is found once', async () => {
  const storage = memoryStorage({ [STORE_KEY]: draftOf(graphOf({ name: 'Từ trước' }), 3) })
  const a = await open({ storage })
  await a.confirm()
  await a.emit('ops', named('Của thẻ một'))
  leave(a)
  assert.deepEqual([storage.getItem(STORE_KEY), baseNames(storage, STORE_KEY)], [null, ['Của thẻ một']])
  const { key } = { key: keptAt(storage, STORE_KEY)! }
  const b = await open({ storage })
  await b.click('Bỏ nháp, tạo mới')
  assert.deepEqual(baseNames(storage, STORE_KEY), [])
  removedElsewhere(a, key)
  assert.deepEqual(baseNames(storage, STORE_KEY), ['Của thẻ một'], 'the tab still open puts its work back')
})

test('a draft opened again and not edited yet is kept when another tab drops it', async () => {
  const storage = memoryStorage({ [NEW_KEY]: draftOf(graphOf({ name: 'Mở lại' }), null) })
  const a = await open({ processKey: null, storage })
  await a.confirm()
  storage.removeItem(NEW_KEY)
  removedElsewhere(a, NEW_KEY)
  assert.deepEqual(baseNames(storage, NEW_KEY), ['Mở lại'])
})

test('a draft handed over by another page opens before the ones this browser kept', async () => {
  const storage = memoryStorage()
  const a = await open({ storage })
  await a.emit('ops', named('Đang sửa'))
  leave(a)
  storage.setItem(STORE_KEY, draftOf(graphOf({ name: 'Đề xuất' }), 3))
  const b = await open({ storage, draft: 'tiep' })
  assert.equal(b.board.props.graph.process.name, 'Đề xuất')
  assert.equal(baseNames(storage, STORE_KEY).length, 2)
})

test('starting another draft leaves the one on the board in the browser', async () => {
  const screen = await fromTemplate({ '/admin/canvas/import': imported() })
  await screen.confirm()
  await screen.more('import')
  screen.find('imp-file').props.onChange({ target: { files: [BPMN()], value: '' } })
  await settle()
  await screen.click('Mở thành bản nháp')
  await screen.emit('ops', named('Bản thứ hai'))
  leave(screen)
  assert.deepEqual(baseNames(screen.storage, NEW_KEY), ['Nhập kho', 'Bản thứ hai'])
  const fresh = await open({ processKey: null, storage: screen.storage, draft: 'moi' })
  assert.doesNotMatch(fresh.text(), /Có bản nháp/, 'the management page already asked')
})

test('an interrupted publication is announced on opening and can be cancelled', async () => {
  const server = appServer()
  const made = await fromTemplate(server.routes)
  await made.confirm()
  await made.click('Lưu bản nháp')
  made.close()
  server.row.pending = { token: 'mã-1', scope: 'all' }
  const screen = await open({ processKey: null, appId: APP, routes: { ...APP_ROUTES, ...server.routes } })
  assert.match(screen.text(), /Lần đưa vào sử dụng gần nhất chưa hoàn tất/)
  await screen.click('Đưa vào sử dụng')
  assert.deepEqual(sent(screen, 'impact'), [])
  screen.find('app-cancel').props.onClick()
  await settle()
  screen.find('app-cancel-yes').props.onClick()
  await settle()
  assert.equal(server.row.pending, null)
  assert.doesNotMatch(screen.text(), /chưa hoàn tất/)
})

test('a publication that breaks half way shows what is left to do instead of a bare error', async () => {
  const server = appServer()
  const path = `/admin/studio/${APP}/publish`
  const screen = await fromTemplate({ ...server.routes, [path]: () => { server.row.pending = { token: 'mã-2', scope: 'all' }; throw Object.assign(new Error('Mất kết nối'), { status: 502 }) } })
  await screen.confirm()
  await screen.click('Đưa vào sử dụng')
  await screen.confirm()
  assert.match(screen.text(), /Lần đưa vào sử dụng gần nhất chưa hoàn tất/)
  assert.match(screen.text(), /Mất kết nối/)
})

test('?xem=giao-dien opens a process or an application on its pages; a view-only graph and any other value stay on the workflow', async () => {
  const pressed = (screen: Screen) => screen.find('c-view-app').props['aria-pressed']
  const query = { xem: 'giao-dien' }
  const screen = await open({ query, routes: APP_ROUTES })
  assert.equal(pressed(screen), true)
  await screen.click('Sơ đồ')
  assert.equal(pressed(screen), false)
  assert.equal(pressed(await open({ query: { xem: 'khac' }, routes: APP_ROUTES })), false)
  assert.equal(pressed(await open({ query, routes: { ...APP_ROUTES, [PROCESS_PATH]: () => served({ graph: { ...graphOf(), viewOnly: { reasons: ['Chỉ xem'] } } }) } })), false)
  const server = appServer()
  const made = await fromTemplate(server.routes)
  await made.confirm()
  await made.click('Lưu bản nháp')
  assert.equal(pressed(await open({ processKey: null, appId: APP, query, routes: { ...APP_ROUTES, ...server.routes } })), true)
  assert.equal(pressed(made), false)
})

test('a phone reads the steps of an application, and its pages one press away', async () => {
  const server = appServer()
  const made = await fromTemplate(server.routes)
  await made.confirm()
  await made.click('Lưu bản nháp')
  const at = (query: Record<string, string>) => open({ processKey: null, appId: APP, wide: false, query, routes: { ...APP_ROUTES, ...server.routes } })
  const phone = await at({})
  assert.match(phone.text(), /Trên điện thoại chỉ xem được các bước và các trang/)
  assert.match(phone.text(), /Kiểm đếm/)
  assert.equal(phone.find('c-view-steps').props['aria-pressed'], true)
  assert.equal((await at({ xem: 'giao-dien' })).find('c-view-app').props['aria-pressed'], true)
})

test('the server answer waits while a text box is being typed in, so nothing typed is redrawn away', async () => {
  let answered = 0
  const screen = await open({ routes: { [CHECK]: (b) => { answered++; return { ...echo(b), findings: answered > 1 ? [{ severity: 'warning', code: 'x', message: 'Câu trả lời mới', node: null }] : [] } } } })
  const doc = (globalThis as unknown as { document: { activeElement: unknown } }).document
  const box = { isConnected: true, matches: () => true }
  const fire = (name: string) => { for (const fn of screen.docListeners.get(name) ?? []) fn({ target: box }) }
  const later = async (ms: number) => { await new Promise((r) => { setTimeout(r, ms) }); await settle() }
  await screen.emit('ops', named('Tên khác'))
  doc.activeElement = box
  fire('input')
  await later(1100)
  assert.equal(answered, 2)
  assert.equal(screen.board.props.findings.length, 0, 'the answer is held')
  fire('change')
  await later(400)
  assert.equal(screen.board.props.findings.length, 1)
})

test('an installed package opens as a new application', async () => {
  const server = appServer()
  const made = await fromTemplate(server.routes)
  await made.confirm()
  await made.click('Lưu bản nháp')
  const graph = structuredClone(server.row.source!.graph)
  made.close()
  const screen = await open({ processKey: null, routes: { ...APP_ROUTES, ...server.routes } })
  await screen.click('Cài từ gói')
  const dialog = (globalThis as unknown as { installDialog: { props: { workflows: unknown }; emit: (name: string, value: unknown) => void } }).installDialog
  assert.deepEqual(dialog.props.workflows, [{ key: KEY, name: 'Duyệt đề cương' }, { key: 'mua-sam', name: 'Mua sắm' }])
  dialog.emit('install', graph)
  await settle()
  assert.equal(screen.board.props.graph.process.key, 'pfapp-moi')
  assert.ok(screen.button('Đưa vào sử dụng'))
})

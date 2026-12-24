// SPDX-License-Identifier: Apache-2.0
// Mounts a component in a test with no browser: Vue's own renderer over a small tree of plain objects, so real handlers run and
// re-render. The parent is a stand-in that takes `update` as the screen does. Layout and real focus order are for web/dev/shots.mts.
import { after } from 'node:test'
import { createRenderer, h, shallowRef, type Component } from 'vue'
import './render-sfc.mts'

export type MountedElement = {
  tag: string | null
  text: string
  value?: unknown
  checked?: unknown
  querySelector: (selector?: string) => null
  addEventListener: (...args: unknown[]) => void
  removeEventListener: (...args: unknown[]) => void
  getRootNode: () => Record<string, unknown>
  style: Record<string, string> // v-show writes here
  props: Record<string, unknown>
  children: MountedElement[]
  parent: MountedElement | null
  classList: { add: () => void; remove: () => void }
  readonly ownerDocument: Document | undefined
  contains?: (target: MountedElement | null) => boolean
  [key: symbol]: unknown
}

export type MountSfcOptions<S = unknown> = {
  spec?: S
  errors?: unknown[]
  provide?: Record<PropertyKey, unknown>
  [key: string]: unknown
}

export type MountedPage<S = unknown> = {
  previews: number
  focused: string | null
  readonly spec: S
  errors: unknown[]
  el: (id: string) => MountedElement | null
  find: (test: (props: Record<string, unknown>) => unknown) => MountedElement | null
  readonly text: string
  settle: () => Promise<void>
  need: (id: string) => MountedElement
  press: (label: string) => Promise<void>
  click: (id: string) => Promise<void>
  change: (id: string, value: unknown) => Promise<void>
  input: (id: string, value: unknown) => Promise<void>
  check: (id: string, on?: boolean) => Promise<void>
  /** New props from the parent, as a screen gives after an edit. */
  give: (next: Record<string, unknown>) => Promise<void>
  unmount: () => void
}

// querySelector: UiFormSteps looks up its current step in a watcher; the fake tree has none, so it finds nothing.
// assert prints enumerable fields with customInspect off, and the tree is cyclic and holds Vue internals (a failing
// assert.equal(node, undefined) once ate the machine's RAM): so parent, children and props are not enumerable.
// vModelText asks `el.getRootNode() instanceof Document`: no root here is one.
globalThis.Document ??= class {} as unknown as typeof Document
globalThis.ShadowRoot ??= class {} as unknown as typeof ShadowRoot
// A page that asks again when the person comes back (whileSeen) listens on the window; nobody comes back here.
globalThis.addEventListener ??= () => {}
globalThis.removeEventListener ??= () => {}
const hidden = (value: unknown): PropertyDescriptor => ({ value, writable: true, configurable: true, enumerable: false })
const node = (tag: string | null): MountedElement => Object.defineProperties({ tag, text: '', querySelector: () => null, addEventListener() {}, removeEventListener() {}, getRootNode: () => ({}),
  [Symbol.for('nodejs.util.inspect.custom')](this: MountedElement) { return `<${this.tag ?? '#text'}${this.props?.id ? '#' + this.props.id : ''}>` } },
{ style: hidden({}), props: hidden({}), children: hidden([]), parent: hidden(null), classList: hidden({ add() {}, remove() {} }), ownerDocument: { get: () => globalThis.document, configurable: true, enumerable: false } }) as MountedElement
function insert(child: MountedElement | null, parent: MountedElement | null, anchor: MountedElement | null = null): void {
  if (!child || !parent) return
  if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1)
  const at = anchor ? parent.children.indexOf(anchor) : parent.children.length
  parent.children.splice(at, 0, child)
  child.parent = parent
}
// A Teleport to "body" lands here: the latest mount's body (tests run one mount at a time), so a dialog's buttons can be found and clicked.
let body: MountedElement | null = null
const { createApp } = createRenderer<MountedElement, MountedElement>({
  querySelector: () => body,
  insert,
  remove: (child) => { if (!child) return; if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1); child.parent = null },
  createElement: node,
  createText: (text) => Object.assign(node(null), { text }),
  createComment: () => node(null),
  setText: (n, text) => { n.text = text },
  setElementText: (n, text) => { n.children = []; n.text = text },
  // A run of fixed markup (an icon's paths) has nothing to press: one empty node stands for it.
  insertStaticContent: (_markup, parent, anchor) => { const n = node(null); insert(n, parent, anchor); return [n, n] },
  parentNode: (n) => n?.parent ?? null,
  nextSibling: (n) => n?.parent?.children[n.parent.children.indexOf(n) + 1] ?? null,
  // As in the DOM: a property is written only when its vnode value changes, so what a person typed stays otherwise.
  patchProp: (el, key, _before, next) => {
    el.props[key] = next
    if (key === 'value' || key === 'checked') el[key] = next
  },
} as Parameters<typeof createRenderer<MountedElement, MountedElement>>[0])
// A page left open asks again by itself (whileSeen), and its timer would keep the test file running for ever.
const mounted = new Set<() => void>()
after(() => { for (const unmount of mounted) unmount() })
const walk = (n: MountedElement, visit: (n: MountedElement) => void): void => { visit(n); n.children.forEach((c) => walk(c, visit)) }

export async function mountSfc<S = unknown>(file: string, { spec, errors = [], provide = {}, ...props }: MountSfcOptions<S>): Promise<MountedPage<S>> {
  const { default: component } = await import(new URL(`../src/${file}`, import.meta.url) as unknown as string) as { default: Component }
  const state = shallowRef<S | undefined>(spec)
  const shown = shallowRef<unknown[]>(errors)
  const given = shallowRef<Record<string, unknown>>({})
  const root = node('root')
  body = node('body')
  const shell = node('shell')
  insert(root, shell)
  insert(body, shell)
  const page: MountedPage<S> = {
    previews: 0,
    focused: null,
    get spec() { return state.value as S },
    set errors(list: unknown[]) { shown.value = list },
    el(id: string) {
      let found: MountedElement | null = null
      walk(shell, (n) => { if (n.props.id === id) found = n })
      return found
    },
    // The first element for which `test(props)` holds, for ones whose id is generated.
    find(test: (props: Record<string, unknown>) => unknown) {
      let found: MountedElement | null = null
      walk(shell, (n) => { if (!found && test(n.props)) found = n })
      return found
    },
    get text() {
      let all = ''
      walk(shell, (n) => { all += n.text })
      return all
    },
    settle: () => new Promise<void>((resolve) => setImmediate(resolve)),
    need(id: string) {
      const el = page.el(id)
      if (!el) throw new Error(`no element ${id}`)
      return el
    },
    // A button by its visible label, for ones with no id (a dialog's).
    async press(label: string) {
      let found = null as MountedElement | null
      const text = (n: MountedElement): string => n.text + n.children.map(text).join('')
      walk(shell, (n) => { if (!found && n.tag === 'button' && text(n).trim() === label) found = n })
      if (!found) throw new Error(`no button ${label}`)
      // A submit button acts through its form, as in a browser.
      if (found.props.type === 'submit') {
        let form = found.parent
        while (form && form.tag !== 'form') form = form.parent
        if (!form) throw new Error(`button ${label} has no form`)
        ;(form.props.onSubmit as (e: { preventDefault: () => void }) => void)({ preventDefault() {} })
      }
      else (found.props.onClick as (e: { target: MountedElement }) => void)({ target: found })
      await page.settle()
    },
    async click(id: string) {
      const el = page.need(id)
      if (el.props.disabled) throw new Error(`${id} is disabled`)
      ;(el.props.onClick as (e: { target: MountedElement }) => void)({ target: el })
      await page.settle()
    },
    async change(id: string, value: unknown) {
      const el = page.need(id)
      el.value = value
      ;(el.props.onChange as (e: { target: MountedElement }) => void)({ target: el })
      await page.settle()
    },
    async input(id: string, value: unknown) {
      const el = page.need(id)
      el.value = value
      ;(el.props.onInput as (e: { target: MountedElement }) => void)({ target: el })
      await page.settle()
    },
    async check(id: string, on = true) {
      const el = page.need(id)
      if (el.props.disabled) throw new Error(`${id} is disabled`)
      el.checked = on
      ;(el.props.onChange as (e: { target: MountedElement }) => void)({ target: el })
      await page.settle()
    },
  } as MountedPage<S>
  // no-op listeners: UiDialog adds a key handler while open
  // core/target.ts lands on an element by id: here it scrolls nowhere and records the id it reached, as focus does.
  globalThis.CSS ??= { escape: String } as unknown as typeof CSS
  globalThis.document = { visibilityState: 'visible', body: { offsetHeight: 0 }, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [], getElementById: (id: string) => { const el = page.el(id); return el && { focus: () => { page.focused = id },
    closest: () => null, scrollIntoView: () => { page.focused = id }, classList: { add() {}, remove() {} } } } } as unknown as Document
  const app = createApp({
    render: () => h(component, { ...props, ...given.value, spec: state.value, errors: shown.value, onUpdate: (next: S) => { state.value = next }, onPreview: () => { page.previews++ } }),
  })
  for (const key of Reflect.ownKeys(provide)) app.provide(key, provide[key])
  app.mount(root)
  page.give = async (next) => { given.value = { ...given.value, ...next }; await page.settle() }
  page.unmount = () => { mounted.delete(page.unmount); app.unmount() }
  mounted.add(page.unmount)
  await page.settle()
  return page
}

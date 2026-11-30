// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Mounts a component in a test with no browser: Vue's own renderer over a small tree of plain objects, so real handlers run and
// re-render. The parent is a stand-in that takes `update` as the screen does. Layout and real focus order are for web/dev/shots.mjs.
import { createRenderer, h, shallowRef } from 'vue'
import './render-sfc.mts'

// querySelector: UiFormSteps looks up its current step in a watcher; the fake tree has none, so it finds nothing.
// assert prints enumerable fields with customInspect off, and the tree is cyclic and holds Vue internals (a failing
// assert.equal(node, undefined) once ate the machine's RAM): so parent, children and props are not enumerable.
// vModelText asks `el.getRootNode() instanceof Document`: no root here is one.
globalThis.Document ??= class {}
globalThis.ShadowRoot ??= class {}
const hidden = (value) => ({ value, writable: true, configurable: true, enumerable: false })
const node = (tag) => Object.defineProperties({ tag, text: '', querySelector: () => null, addEventListener() {}, removeEventListener() {}, getRootNode: () => ({}),
  [Symbol.for('nodejs.util.inspect.custom')]() { return `<${this.tag ?? '#text'}${this.props?.id ? '#' + this.props.id : ''}>` } },
{ props: hidden({}), children: hidden([]), parent: hidden(null), classList: hidden({ add() {}, remove() {} }), ownerDocument: { get: () => globalThis.document, configurable: true, enumerable: false } })
function insert(child, parent, anchor = null) {
  if (!child || !parent) return
  if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1)
  const at = anchor ? parent.children.indexOf(anchor) : parent.children.length
  parent.children.splice(at, 0, child)
  child.parent = parent
}
// A Teleport to "body" lands here: the latest mount's body (tests run one mount at a time), so a dialog's buttons can be found and clicked.
let body = null
const { createApp } = createRenderer({
  querySelector: () => body,
  insert,
  remove: (child) => { if (!child) return; if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1); child.parent = null },
  createElement: node,
  createText: (text) => Object.assign(node(null), { text }),
  createComment: () => node(null),
  setText: (n, text) => { n.text = text },
  setElementText: (n, text) => { n.children = []; n.text = text },
  parentNode: (n) => n?.parent ?? null,
  nextSibling: (n) => n?.parent?.children[n.parent.children.indexOf(n) + 1] ?? null,
  // As in the DOM: a property is written only when its vnode value changes, so what a person typed stays otherwise.
  patchProp: (el, key, _before, next) => {
    el.props[key] = next
    if (key === 'value' || key === 'checked') el[key] = next
  },
})
const walk = (n, visit) => { visit(n); n.children.forEach((c) => walk(c, visit)) }

export async function mountSfc(file, { spec, errors = [], provide = {}, ...props }) {
  const { default: component } = await import(new URL(`../src/${file}`, import.meta.url))
  const state = shallowRef(spec)
  const shown = shallowRef(errors)
  const root = node('root')
  body = node('body')
  const shell = node('shell')
  insert(root, shell)
  insert(body, shell)
  const page = {
    previews: 0,
    focused: null,
    get spec() { return state.value },
    set errors(list) { shown.value = list },
    el(id) {
      let found = null
      walk(shell, (n) => { if (n.props.id === id) found = n })
      return found
    },
    // The first element for which `test(props)` holds, for ones whose id is generated.
    find(test) {
      let found = null
      walk(shell, (n) => { if (!found && test(n.props)) found = n })
      return found
    },
    get text() {
      let all = ''
      walk(shell, (n) => { all += n.text })
      return all
    },
    settle: () => new Promise((resolve) => setImmediate(resolve)),
    need(id) {
      const el = page.el(id)
      if (!el) throw new Error(`no element ${id}`)
      return el
    },
    // A button by its visible label, for ones with no id (a dialog's).
    async press(label) {
      let found = null
      const text = (n) => n.text + n.children.map(text).join('')
      walk(shell, (n) => { if (!found && n.tag === 'button' && text(n).trim() === label) found = n })
      if (!found) throw new Error(`no button ${label}`)
      // A submit button acts through its form, as in a browser.
      if (found.props.type === 'submit') {
        let form = found.parent
        while (form && form.tag !== 'form') form = form.parent
        if (!form) throw new Error(`button ${label} has no form`)
        form.props.onSubmit({ preventDefault() {} })
      }
      else found.props.onClick({ target: found })
      await page.settle()
    },
    async click(id) {
      const el = page.need(id)
      if (el.props.disabled) throw new Error(`${id} is disabled`)
      el.props.onClick({ target: el })
      await page.settle()
    },
    async change(id, value) {
      const el = page.need(id)
      el.value = value
      el.props.onChange({ target: el })
      await page.settle()
    },
    async input(id, value) {
      const el = page.need(id)
      el.value = value
      el.props.onInput({ target: el })
      await page.settle()
    },
    async check(id, on = true) {
      const el = page.need(id)
      if (el.props.disabled) throw new Error(`${id} is disabled`)
      el.checked = on
      el.props.onChange({ target: el })
      await page.settle()
    },
  }
  // no-op listeners: UiDialog adds a key handler while open
  // core/target.ts lands on an element by id: here it scrolls nowhere and records the id it reached, as focus does.
  globalThis.CSS ??= { escape: String }
  globalThis.document = { body: { offsetHeight: 0 }, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [], getElementById: (id) => { const el = page.el(id); return el && { focus: () => { page.focused = id },
    closest: () => null, scrollIntoView: () => { page.focused = id }, classList: { add() {}, remove() {} } } } }
  const app = createApp({
    render: () => h(component, { ...props, spec: state.value, errors: shown.value, onUpdate: (next) => { state.value = next }, onPreview: () => { page.previews++ } }),
  })
  for (const key of Reflect.ownKeys(provide)) app.provide(key, provide[key])
  app.mount(root)
  page.unmount = () => app.unmount()
  await page.settle()
  return page
}

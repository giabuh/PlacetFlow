<!-- SPDX-License-Identifier: Apache-2.0 -->
# Part E2: Process Designer Interface Implementation Plan
> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A process administrator creates, reopens, tries and deploys a process with a 6-step form and sees it as a diagram, without seeing XML; a requester sees the same diagram of their own request; no screen uses school wording.

**Architecture:** The form's state is the `ProcessSpec` itself, a plain object in a `shallowRef`, edited only through pure functions in `screens/designer/form-state.js` that clone and change one part, so anything without a control survives. Web code never imports from `app/server` at run time (the production image has no web folder and the convention is one-way): the form gets normalization, ids, errors and the graph from `POST /api/admin/builder/preview`. Only tests and the mock (`app/web/dev`) may import server code. The diagram is hand-written SVG from a pure layout in `ui/flow-layout.js`.

**Tech Stack:** Vue 3.5 single-file components, Tailwind v4 tokens, `node:test` with Node 22 ESM (2 spaces, no semicolons, comments explain why), `vue/compiler-sfc` and `vue/server-renderer` (inside the existing `vue` package) for component tests, the mock app (`vite --mode mock`) with `app/web/dev/parity.test.js`, Playwright from the machine for `shots.mjs` and `e2e-ui.mjs` only.

**Spec:** [docs/superpowers/specs/2026-11-01-trinh-thiet-ke-quy-trinh-design.md](../specs/2026-11-01-trinh-thiet-ke-quy-trinh-design.md), §2, §3, §6.1, §6.2, §6.4, §6.5, §7, §8, §9, §11, §12, §13, §14.

## Global Constraints

- E0 and E1 are merged before E2 starts; every task starts from the branch tip, so read the current file, since line numbers moved. Anchors below are symbols, not lines.
- Web code does not import from `app/server` at run time; a `.test.js` file and `app/web/dev/*` may.
- All visible strings use `t()`/`T()` from `app/web/src/terms.js` for the 10 words: hồ sơ, đề nghị, văn bản, quy trình, người gửi, người duyệt, người nhận, đơn vị, phòng ban, hộp việc. Never call them at module top level.
- Say "Mục cần điền", "mục"; never "Trường". No word of `app/examples/school-words.txt` in `app/web/src`; examples are neutral ("Ví dụ: Nội dung cần xử lý").
- The form never shows an id: not a key, a `muc<n>`, a `buoc<n>Review`, a lookup name or a choice id.
- Localstorage key `dxos.thietKe.<username>.<key|moi>`, value `{ spec, baseVersion }`. Deleted after a successful deploy.
- Marked column: `onlyIf {var: '<l>_found', value: true}`, "Duyệt xong là đủ" on by default writes `escalateIf {var: '<l>_found', value: false}`.
- Layout: 160 px per step along the path, 120 px per node across a layer. Breakpoint for the strip and the table is 760 px (`md`), for the diagram beside the form 1100 px (`lg`).
- `escalateIf` other than the pattern, and `document.ledger`, show read-only and are preserved. Title item limit is 200 characters.
- Rate of preview: on changing step and when the name loses focus, never per keystroke.
- Design: token classes only (`design.test.js`: no hex, no `w-[..]`, no size step above 80), one `primary` button per screen, `label for`, `aria-*`, `role="alert"` for errors, colour never the only signal, dates through `format.js`.
- `design.test.js` carries E0's guard that no dictionary word is written literally in a template; new files pass it with no addition to its allow-list.
- New files start with an SPDX line. Commit messages: a single line, no body, no Co-Authored-By trailer. `git add` exact paths.
- Before every commit `cd app && npm test` passes; a task touching `.vue` also runs `cd app && npm run build`.

## Review Focus

1. **Vietnamese input habits.** A number typed as `50.000.000` and text pasted as decomposed Unicode, both refused by the schema with no visible cause. Pinned in Task 3: `condition values: thousands separators are read…` and `toWire: text goes out as NFC…`.
2. **A structure edit after ids exist.** Deleting the title item, ticking "Bắt buộc" late, or switching an item to Tệp leaves an error nothing in the form can fix, because ids are hidden. Pinned in Task 3: `without a title the next required text item takes the id over…`, `a generated id on a field becoming a file goes away…`, `a removed field leaves no reference the form could not fix…`.
3. **Typing while an answer is in flight, or "Làm mới" mid-edit.** A slow preview must not overwrite a keystroke; "Làm mới" must not reload the spec. Pinned in Task 11: the shot `gõ khi đang chờ máy chủ không mất chữ` with `?slow=1`, and `Làm mới không mất bản đang sửa`.
4. **A refused name cannot be corrected.** `normalizeSpec` keeps a set key, so a name reported as already used would stay refused after renaming. Pinned in Task 3 (`toWire … the key stays out while creating`) and Task 5 parity (`renaming a refused name gets a new key`).
5. **A draft that returns or blocks.** A timer rewriting the draft after a deploy, a flush on leaving, a damaged or full `localStorage`. Pinned in Task 10: `after a deploy no timer or flush can bring the draft back`, `a damaged draft is dropped, not fatal`, `a full or blocked storage is reported, not thrown`.

## Parallel rounds

| Round | Tasks | How |
|---|---|---|
| A | 1, 2, 3, 4 | Parallel, one worktree each; files are disjoint |
| B | 5 | Alone: routes, shell, mock, parity; it creates the step stubs the next round fills |
| C | 6, 7, 8, 9 | Parallel, one worktree each; each owns only its step files and test |
| D | 10, then 11 | In order |

In a worktree without `app/node_modules`: `ln -s /home/giabao/dev/olp-2026-os/app/node_modules app/node_modules`. Step tasks prove themselves with `npm test` and `npm run build`; Task 11 looks at every step in a browser.

Wire assumptions where §7 leaves the JSON open; parity (Task 5) compares them with E1's real routes. If E1 differs, E1's route wins: change the mock and the one reader named here, and report it.

| Route | Assumed |
|---|---|
| `GET …/catalog` | `{ sources: [{ view, nhan, phong_ban, ca_nhan, cot_nhom_duyet, cot: { <col>: { nhan, kieu, thu_tu, gia_tri? } } }], roles: [{ ma, ten, phong_ban }], templates: [{ code, label }] }` |
| `POST …/preview` | body `{ spec }`; always 200 with `{ spec, errors: [{ step: 1..6, field, message }], graph, keyStatus }`, also for a partial spec. `field` is a dotted path (`fields.0.name`); `fields[0].name` is read too |
| `POST …/try` | body `{ spec, values, looked, useOwnRecord?, readKeys? }`; `looked` is flat by variable (`hs_found`, `hs_ten`); `readKeys: { <lookup>: <key> }` for "Đọc dữ liệu thật". Answer `{ reasons: [string], capDuyet, steps: [{ id, name, group }], defaults: [<variable>] }` |
| `POST …/deploy` | 409 body `{ message, version }`; success `{ key, version }` |
| `GET /api/admin/processes` | each row adds `hasSpec: boolean`, `health: { deadLetters: number, oldestReviewDays: number \| null } \| null`, with `null` meaning the read failed ("không rõ"); upload answer may add `specStripped` |

---

### Task 1: Flow layout, FlowDiagram and the request page

**Files:**
- Create: `app/web/src/ui/flow-layout.js`, `app/web/src/ui/FlowDiagram.vue`
- Modify: `app/web/src/screens/RequestTrack.vue`, `app/web/dev/fixtures.js`
- Test: `app/web/src/ui/flow-layout.test.js`

**Interfaces:**
- Consumes: `flowGraph` and `graphJson` from `app/server/progress.js` (tests only); wire graph `{ start, nodes: [{ id, kind, name, review, supplement, issue }], edges: [{ from, to }] }`; `timeline.graph`, reduced by the server to start, review, issue and end nodes (§7.9).
- Produces: `layoutGraph(graph, { direction: 'down'|'right' }) → { width, height, nodes: [{ ...node, cx, cy, w, h }], edges: [{ from, to, back, points: [[x, y]] }] }`, `wrapLabel(name, perLine = 17, lines = 3) → string[]`, `scrollFor(layout, id, frameWidth, frameHeight) → { left, top } | null`, `stepList(graph, layout) → [{ id, kind, name, next: node[] }]`, `nodeLabel(node) → string`. `FlowDiagram.vue` props `graph` (required), `current: string|null`, `direction`, `label`.

**Agent:** `worker-sonnet`: the layout is given in full and was run against the four repository graphs.

- [ ] **Step 1: Write the failing test** `app/web/src/ui/flow-layout.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml } from '../../../server/definition.js'
import { flowGraph, graphJson } from '../../../server/progress.js'
import { layoutGraph, wrapLabel, scrollFor, stepList, nodeLabel, STEP, SPREAD, NODE_H, NODE_W } from './flow-layout.js'

const FILES = ['processes/xac-nhan-sinh-vien.bpmn20.xml', 'processes/duyet-de-cuong.bpmn20.xml', 'processes/duyet-to-trinh.bpmn20.xml', 'examples/de-nghi-chung/de-nghi-chung.bpmn20.xml']
const GRAPHS = FILES.map((f) => [f, graphJson(flowGraph(parseXml(readFileSync(new URL(`../../../${f}`, import.meta.url), 'utf8'))))])
const inside = ([x, y], n) => Math.abs(x - n.cx) < n.w / 2 && Math.abs(y - n.cy) < n.h / 2
const samples = ([a, b], [c, d]) => Array.from({ length: 41 }, (_, i) => [a + ((c - a) * i) / 40, b + ((d - b) * i) / 40])
const task = (id) => ({ id, kind: 'userTask', name: id })
const START = { id: 's', kind: 'startEvent', name: '' }

for (const direction of ['down', 'right']) {
  for (const [file, graph] of GRAPHS) {
    test(`${file} ${direction}: no boxes overlap, every edge routed, no edge through a box, deterministic`, () => {
      const layout = layoutGraph(graph, { direction })
      assert.equal(layout.nodes.length, graph.nodes.length)
      for (const [i, a] of layout.nodes.entries()) {
        for (const b of layout.nodes.slice(i + 1)) assert.ok(Math.abs(a.cx - b.cx) >= NODE_W || Math.abs(a.cy - b.cy) >= NODE_H, `${a.id} overlaps ${b.id}`)
      }
      assert.deepEqual(layout.edges.map((e) => `${e.from}>${e.to}`).sort(), [...new Set(graph.edges.map((e) => `${e.from}>${e.to}`))].sort())
      for (const e of layout.edges) {
        for (let i = 1; i < e.points.length; i++) {
          for (const p of samples(e.points[i - 1], e.points[i])) {
            assert.ok(p[0] >= 0 && p[1] >= 0 && p[0] <= layout.width && p[1] <= layout.height, `${e.from}>${e.to} leaves the canvas`)
            for (const n of layout.nodes) assert.ok(!inside(p, n), `${e.from}>${e.to} runs through ${n.id}`)
          }
        }
      }
      assert.deepEqual(layoutGraph(graph, { direction }), layout)
    })
  }
}

test('160 px per step, 120 px per node around the axis, and a back edge on its own rail outside every box', () => {
  const at = Object.fromEntries(layoutGraph({ start: 's', nodes: [START, task('a'), task('b')], edges: [{ from: 's', to: 'a' }, { from: 's', to: 'b' }] }).nodes.map((n) => [n.id, n]))
  assert.deepEqual([at.a.cy - at.s.cy, Math.abs(at.a.cx - at.b.cx), at.a.cx + at.b.cx], [STEP, SPREAD, 2 * at.s.cx])
  const layout = layoutGraph({ start: 's', nodes: [START, task('a'), task('b')], edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'a' }, { from: 'b', to: 's' }] })
  const rails = layout.edges.filter((e) => e.back).map((e) => Math.max(...e.points.map((p) => p[0])))
  assert.equal(rails.length, 2)
  assert.notEqual(rails[0], rails[1])
  assert.ok(rails.every((x) => x > Math.max(...layout.nodes.map((n) => n.cx + n.w / 2))))
})

test('labels: three lines at most with the cut marked, and never an id', () => {
  const lines = wrapLabel('Trưởng đơn vị của người gửi đề nghị xem xét và quyết định cuối cùng')
  assert.equal(lines.length, 3)
  assert.ok(lines.every((l) => l.length <= 17) && lines[2].endsWith('…'))
  assert.equal(wrapLabel('A'.repeat(40))[0].length, 17)
  const label = (kind, name = '') => nodeLabel({ id: 'x', kind, name })
  assert.deepEqual([label('boundaryEvent', 'y'), label('startEvent'), label('serviceTask'), label('userTask', 'Duyệt')], ['Hết giờ', 'Bắt đầu', 'Bước tự động', 'Duyệt'])
})

test('scrollFor centres a node and never goes negative; stepList reads through gateways', () => {
  assert.deepEqual(scrollFor({ nodes: [{ id: 'a', cx: 500, cy: 60 }] }, 'a', 300, 300), { left: 350, top: 0 })
  assert.equal(scrollFor({ nodes: [] }, 'x', 300, 300), null)
  const graph = { start: 's', nodes: [START, { id: 'g', kind: 'exclusiveGateway', name: '' }, task('a'), task('b')], edges: [{ from: 's', to: 'g' }, { from: 'g', to: 'a' }, { from: 'g', to: 'b' }, { from: 'a', to: 'b' }] }
  const list = stepList(graph, layoutGraph(graph))
  assert.deepEqual([list.map((s) => s.id), list[0].next.map((n) => n.id)], [['s', 'a', 'b'], ['a', 'b']])
})
```

- [ ] **Step 2: Run it.** `cd app && node --test web/src/ui/flow-layout.test.js`. Expected: FAIL, `Cannot find module …/flow-layout.js`.
- [ ] **Step 3: Write `app/web/src/ui/flow-layout.js`:**

```js
// SPDX-License-Identifier: Apache-2.0
// Pure layout of a process graph ({ start, nodes, edges }, the wire shape of §7.2) for FlowDiagram.vue. Layers by longest
// path from the start, a slot per node in its layer. An edge that skips a layer takes a slot in each layer it passes, so it
// runs between the boxes and never through one; a back edge runs around everything on a rail of its own. Deterministic.
export const STEP = 160
export const SPREAD = 120
export const NODE_W = 112
export const NODE_H = 64
const MARGIN = 40
const RAIL_GAP = 16
const BAND = (k) => 8 + (k % 5) * 4

function classify({ start, nodes, edges }) {
  const out = new Map(nodes.map((n) => [n.id, []]))
  for (const e of edges) if (out.has(e.from) && out.has(e.to) && !out.get(e.from).includes(e.to)) out.get(e.from).push(e.to)
  const state = new Map()
  const post = []
  const back = new Set()
  const visit = (id) => {
    state.set(id, 'open')
    for (const to of out.get(id)) {
      if (state.get(to) === 'open') back.add(`${id}>${to}`)
      else if (!state.has(to)) visit(to)
    }
    state.set(id, 'done')
    post.push(id)
  }
  if (out.has(start)) visit(start)
  for (const n of nodes) if (!state.has(n.id)) visit(n.id)
  return { out, order: post.reverse(), back }
}

export function layoutGraph(graph, { direction = 'down' } = {}) {
  const down = direction === 'down'
  const halfAlong = (down ? NODE_H : NODE_W) / 2
  const halfCross = (down ? NODE_W : NODE_H) / 2
  const { out, order, back } = classify(graph)
  const layer = new Map(order.map((id) => [id, 0]))
  for (const id of order) for (const to of out.get(id)) if (!back.has(`${id}>${to}`)) layer.set(to, Math.max(layer.get(to), layer.get(id) + 1))

  // Slots per layer, in first-seen order; `~` cannot start a BPMN id, so a passing edge's slot never meets a node id.
  const layers = []
  const slotIn = (l) => (layers[l] ??= [])
  for (const id of order) slotIn(layer.get(id)).push(id)
  const forward = []
  const backward = []
  for (const id of order) {
    for (const to of out.get(id)) {
      if (back.has(`${id}>${to}`)) { backward.push({ from: id, to }); continue }
      const via = []
      for (let l = layer.get(id) + 1; l < layer.get(to); l++) {
        const slot = `~${id}>${to}@${l}`
        slotIn(l).push(slot)
        via.push(slot)
      }
      forward.push({ from: id, to, via })
    }
  }
  // One sweep from the start: each slot moves towards the slots leading to it, ties keep their order.
  const before = new Map()
  const link = (a, b) => { if (!before.has(b)) before.set(b, []); before.get(b).push(a) }
  for (const { from, to, via } of forward) [from, ...via, to].reduce((a, b) => { link(a, b); return b })
  const index = new Map()
  layers.forEach((slots, l) => {
    const pull = (slot, i) => {
      const seen = (before.get(slot) ?? []).map((p) => index.get(p)).filter((v) => v !== undefined)
      return seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : i
    }
    const sorted = slots.map((slot, i) => [pull(slot, i), i, slot]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2])
    layers[l] = sorted
    sorted.forEach((slot, i) => index.set(slot, i))
  })

  const widest = Math.max(1, ...layers.map((slots) => slots.length))
  const center = MARGIN + halfCross + ((widest - 1) * SPREAD) / 2
  const place = new Map()
  layers.forEach((slots, l) => slots.forEach((slot, i) => {
    place.set(slot, { along: MARGIN + halfAlong + l * STEP, cross: center + (i - (slots.length - 1) / 2) * SPREAD })
  }))
  const crossEnd = center + ((widest - 1) * SPREAD) / 2 + halfCross
  const toXY = ([along, cross]) => (down ? [cross, along] : [along, cross])

  const edges = forward.map(({ from, to, via }) => {
    const a = place.get(from)
    const b = place.get(to)
    const points = [[a.along + halfAlong, a.cross]]
    for (const slot of via) {
      const p = place.get(slot)
      points.push([p.along - halfAlong, p.cross], [p.along + halfAlong, p.cross])
    }
    points.push([b.along - halfAlong, b.cross])
    return { from, to, back: false, points: points.map(toXY) }
  })
  backward.forEach(({ from, to }, k) => {
    const a = place.get(from)
    const b = place.get(to)
    const rail = crossEnd + RAIL_GAP * (k + 1)
    const leave = a.along + halfAlong + BAND(k)
    const arrive = b.along - halfAlong - BAND(k)
    const points = [[a.along + halfAlong, a.cross], [leave, a.cross], [leave, rail], [arrive, rail], [arrive, b.cross], [b.along - halfAlong, b.cross]]
    edges.push({ from, to, back: true, points: points.map(toXY) })
  })

  const nodes = graph.nodes.map((n) => {
    const p = place.get(n.id)
    const [cx, cy] = toXY([p.along, p.cross])
    return { ...n, cx, cy, w: NODE_W, h: NODE_H }
  })
  const alongEnd = MARGIN + 2 * halfAlong + (layers.length - 1) * STEP + MARGIN
  const crossTotal = crossEnd + RAIL_GAP * (backward.length + 1)
  const [width, height] = toXY([alongEnd, crossTotal])
  return { width, height, nodes, edges }
}

// The label of a box in at most three lines; the full name stays in the <title> and in the text list.
export function wrapLabel(name, perLine = 17, lines = 3) {
  const out = ['']
  for (const word of String(name ?? '').trim().split(/\s+/).filter(Boolean)) {
    const last = out.at(-1)
    if (!last) out[out.length - 1] = word
    else if (`${last} ${word}`.length <= perLine) out[out.length - 1] = `${last} ${word}`
    else out.push(word)
  }
  const cut = out.map((line) => (line.length > perLine ? `${line.slice(0, perLine - 1)}…` : line))
  return cut.length > lines ? [...cut.slice(0, lines - 1), `${cut[lines - 1].slice(0, perLine - 1)}…`] : cut
}

// Where a frame must scroll to show a node in its middle. Not scrollIntoView: that also scrolls the page around the frame.
export function scrollFor(layout, id, frameWidth, frameHeight) {
  const node = layout.nodes.find((n) => n.id === id)
  if (!node) return null
  return { left: Math.max(0, node.cx - frameWidth / 2), top: Math.max(0, node.cy - frameHeight / 2) }
}

// What a box says: no id ever shows. A gateway is drawn unlabelled and never asks.
const FIXED = { startEvent: 'Bắt đầu', endEvent: 'Kết thúc' }
export const nodeLabel = (node) => (node.kind === 'boundaryEvent' ? 'Hết giờ' : node.name || FIXED[node.kind] || 'Bước tự động')

// The text form of the diagram for a screen reader, in layout order: each named step and the named steps after it, walking
// through gateways, which carry no meaning alone.
export function stepList(graph, layout) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const isPass = (n) => n.kind.endsWith('Gateway')
  const after = (id, seen = new Set()) => graph.edges.filter((e) => e.from === id).flatMap((e) => {
    if (seen.has(e.to)) return []
    seen.add(e.to)
    return isPass(byId.get(e.to)) ? after(e.to, seen) : [e.to]
  })
  const reading = [...layout.nodes].sort((a, b) => a.cy - b.cy || a.cx - b.cx)
  return reading.filter((n) => !isPass(n)).map((n) => ({ id: n.id, kind: n.kind, name: n.name, next: after(n.id).map((id) => byId.get(id)) }))
}
```

- [ ] **Step 4: Run it.** Same command. Expected: PASS, 8 graph cases and 6 others.
- [ ] **Step 5: Write `app/web/src/ui/FlowDiagram.vue`.** Props as above (`direction` default `'down'`, `label` default `Sơ đồ các bước`). `layout = computed(() => layoutGraph(props.graph, { direction }))`, `steps = computed(() => stepList(props.graph, layout.value))`.
  - Frame: `<div ref="frame" tabindex="0" role="group" :aria-label="label" class="max-h-screen overflow-auto rounded-card border border-ash bg-paper-soft">`. On mount and when `current` or `graph` changes (`flush: 'post'`), `box.scrollTo(scrollFor(layout, current, box.clientWidth, box.clientHeight))` when not null; never `scrollIntoView`, which also moves the page.
  - `<svg :width :height :viewBox class="block" aria-hidden="true">`. Arrowhead `<marker>` with its id from `useId()`, `class="fill-fog"`. Each edge a `<polyline fill="none" class="stroke-fog" stroke-width="1" :marker-end="`url(#${arrow})`">`, with `stroke-dasharray="4 4"` when `back`.
  - Each node a `<g>` with `<title>{{ nodeLabel(n) }}</title>`. A `kind` ending in `Gateway`: unlabelled `<polygon>` diamond, half-size 24, `fill-canvas stroke-smoke`. Otherwise `<rect>` of `w`×`h`, `stroke-width="2"`, `rx` 32 for an `…Event` and 8 for a task, dashed for `serviceTask` and `boundaryEvent`; `fill-blue-tint stroke-blue` when current, plus `<circle r="4" class="fill-blue">` in its corner so colour is not the only signal; `fill-canvas stroke-charcoal` for a `review` node; `fill-canvas stroke-smoke` for the rest. Text: `<text text-anchor="middle" class="fill-charcoal text-small">` with one `<tspan :x="n.cx" :y>` per line 14 px apart, centred on `cy`; lines are `wrapLabel(nodeLabel(n))`, and for `boundaryEvent` `['◷', 'Hết giờ']`.
  - Below the frame `<ol class="sr-only">`, one `<li>` per `steps`: `nodeLabel(s)`, then `: đang ở bước này` when current, then `; tiếp theo: ` and the `next` labels joined by `, `.

- [ ] **Step 6: Add it to `RequestTrack.vue`.** Keep `UiStepper` as it is. Add `import FlowDiagram from '../ui/FlowDiagram.vue'`, and `const currentStep = (found) => found.steps.find((s) => s.state === 'current')?.id ?? null` (none while an automated step runs or after the end, §7.9; the supplement step is not in the reduced graph, so nothing is marked there and the stepper above still says it). After the first `UiPanel`:

```vue
<UiPanel v-if="timeline.graph" title="Sơ đồ các bước">
  <FlowDiagram :graph="timeline.graph" :current="currentStep(timeline)" direction="right" />
</UiPanel>
```

- [ ] **Step 7: Give the mock timeline a graph.** If `timeline()` in `app/web/dev/fixtures.js` already returns `graph` (E1 may have added it to keep parity green), keep that and skip this step. Otherwise add `TRACK_GRAPHS` keyed by process key beside `STEP`, and return `graph: TRACK_GRAPHS[r.process_key]`. For `xac-nhan-sinh-vien`: nodes `start` (startEvent), `ctsvReview` (userTask, review), `issue` (serviceTask, issue), `end-approved`, `end-rejected` (endEvent); edges start→ctsvReview, ctsvReview→issue, ctsvReview→end-rejected, issue→end-approved, issue→ctsvReview. For `duyet-to-trinh`: `start`, `tpReview`, `bgdReview`, `issue`, the two ends; edges start→tpReview, start→bgdReview, tpReview→bgdReview, tpReview→issue, bgdReview→issue, tpReview→end-rejected, bgdReview→end-rejected, issue→end-approved, issue→bgdReview. Names from `STEP`; every node carries all of `{ id, kind, name, review, supplement, issue }`.
- [ ] **Step 8: Run.** `cd app && npm test && npm run build`. Expected: PASS, including the timeline parity test.
- [ ] **Step 9: Commit.** `git add app/web/src/ui/flow-layout.js app/web/src/ui/flow-layout.test.js app/web/src/ui/FlowDiagram.vue app/web/src/screens/RequestTrack.vue app/web/dev/fixtures.js && git commit -m "feat(ui): process diagram from the graph answer, on the request page"`

---

### Task 2: UiFormSteps, UiField error and component tests

**Files:**
- Create: `app/web/src/ui/UiFormSteps.vue`, `app/web/dev/vue-hooks.mjs`, `app/web/dev/render-sfc.mjs`
- Modify: `app/web/src/ui/UiField.vue`
- Test: `app/web/src/ui/form-ui.test.js`

**Interfaces:**
- Produces: `UiFormSteps` props `steps: [{ id, name, errors: number }]`, `current: string`, emits `select(id)`. `UiField` gains `error: string` and a slot prop `attrs` (`{ 'aria-invalid', 'aria-describedby' }` or `{}`), bound by a consumer with `<UiField v-slot="{ attrs }"><input v-bind="attrs" /></UiField>`; existing plain-slot uses keep working. `renderSfc(file, props, slots) → Promise<string>` with `file` relative to `web/src`, and `tagWith(html, attribute) → string`.

**Agent:** `worker-sonnet`: all code is given.

- [ ] **Step 1: Write the failing test** `app/web/src/ui/form-ui.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { h } from 'vue'
import { renderSfc } from '../../dev/render-sfc.mjs'

const STEPS = [{ id: 'a', name: 'Thông tin chung', errors: 0 }, { id: 'b', name: 'Mục cần điền', errors: 2 }]

test('UiFormSteps: every step is a button, the current one is marked, an error count is text', async () => {
  const html = await renderSfc('ui/UiFormSteps.vue', { steps: STEPS, current: 'b' })
  assert.equal(html.match(/<button/g).length, 2)
  assert.equal(html.match(/aria-current="step"/g).length, 1)
  assert.match(html, /aria-current="step"[^>]*>[\s\S]*Mục cần điền/)
  assert.match(html, /2 lỗi/)
  assert.doesNotMatch(html, /0 lỗi/)
  assert.match(html, /overflow-x-auto/)
})

test('UiField: an error is tied to the control; with no error nothing is added', async () => {
  const control = { default: ({ attrs }) => h('input', { id: 'x', ...attrs }) }
  const bad = await renderSfc('ui/UiField.vue', { id: 'x', label: 'Tên', error: 'Thiếu tên' }, control)
  assert.match(bad, /<input[^>]*aria-invalid="true"/)
  assert.match(bad, /<input[^>]*aria-describedby="x-error"/)
  assert.match(bad, /id="x-error"[^>]*>Thiếu tên/)
  const good = await renderSfc('ui/UiField.vue', { id: 'x', label: 'Tên' }, control)
  assert.doesNotMatch(good, /aria-invalid|x-error/)
})

test('UiField: a control in a plain slot still renders', async () => {
  const html = await renderSfc('ui/UiField.vue', { id: 'x', label: 'Tên', hint: 'Gợi ý' }, { default: () => h('input', { id: 'x' }) })
  assert.match(html, /<input id="x"/)
  assert.match(html, /Gợi ý/)
})
```

- [ ] **Step 2: Run it.** `cd app && node --test web/src/ui/form-ui.test.js`. Expected: FAIL, `render-sfc.mjs` not found.
- [ ] **Step 3: Write the test helpers.** `app/web/dev/vue-hooks.mjs`:

```js
// SPDX-License-Identifier: Apache-2.0
// Node module hook: lets a test import a .vue file. Compiles it as the build does (script setup, inlined template) with no
// new dependency: the compiler ships inside the vue package.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'

export async function load(url, context, next) {
  if (!url.endsWith('.vue')) return next(url, context)
  const filename = fileURLToPath(url)
  const { descriptor } = parse(await readFile(filename, 'utf8'), { filename })
  const script = compileScript(descriptor, { id: url, inlineTemplate: true, genDefaultAs: '__sfc' })
  return { format: 'module', shortCircuit: true, source: `${script.content}\nexport default __sfc` }
}
```

`app/web/dev/render-sfc.mjs`:

```js
// SPDX-License-Identifier: Apache-2.0
// Renders a component to an HTML string for a test: real labels, attributes and options, with no browser. Clicks and focus
// are checked by web/dev/shots.mjs.
import { register } from 'node:module'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

register('./vue-hooks.mjs', import.meta.url)

// `file` is relative to web/src, `slots` maps a name to a function returning vnodes.
export async function renderSfc(file, props = {}, slots = {}) {
  const { default: component } = await import(new URL(`../src/${file}`, import.meta.url))
  const html = await renderToString(createSSRApp({ render: () => h(component, props, slots) }))
  // Vue's fragment markers would split a sentence a test reads.
  return html.replace(/<!--[\s\S]*?-->/g, '')
}

// The opening tag holding an attribute such as 'id="x"', so a test reads a tag's other attributes in any order.
export const tagWith = (html, attribute) => html.match(new RegExp(`<[a-z]+[^>]*\\b${attribute}[^>]*>`))?.[0] ?? ''
```

- [ ] **Step 4: Write `app/web/src/ui/UiFormSteps.vue`:**

```vue
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Steps of a long form, free to move between: each is a real button with its error count as text. Not UiStepper, which is
     a read-only list whose spoken states ("Đã xong") would be false here. Below 760px a one-row strip that scrolls inside
     its own frame, so the page never scrolls sideways. -->
<script setup>
import { ref, watch, nextTick } from 'vue'

const props = defineProps({ steps: { type: Array, required: true }, current: { type: String, required: true } })
const emit = defineEmits(['select'])
const strip = ref(null)

// The strip follows the current step; scrollIntoView is not used because it would also scroll the page.
watch(() => props.current, async () => {
  await nextTick()
  const box = strip.value
  const on = box?.querySelector('[aria-current="step"]')
  if (on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2
})
</script>

<template>
  <nav aria-label="Các bước của biểu mẫu">
    <ol ref="strip" class="flex gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0">
      <li v-for="(step, i) in steps" :key="step.id" class="shrink-0">
        <button type="button" :aria-current="step.id === current ? 'step' : undefined"
          class="flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-button border px-3 text-body font-medium"
          :class="step.id === current ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'"
          @click="emit('select', step.id)">
          <span>{{ i + 1 }}. {{ step.name }}</span>
          <span v-if="step.errors" class="rounded-pill bg-red-tint px-2 text-small text-red-deep">{{ step.errors }} lỗi</span>
        </button>
      </li>
    </ol>
  </nav>
</template>
```

- [ ] **Step 5: Change `app/web/src/ui/UiField.vue`.** Add the prop `error: String`, keep `defineProps`' result as `props`, and add `const attrs = computed(() => (props.error ? { 'aria-invalid': 'true', 'aria-describedby': `${props.id}-error` } : {}))`. Change `<slot />` to `<slot :attrs="attrs" />`, and after the hint add `<small v-if="error" :id="`${id}-error`" class="text-small text-red-deep">{{ error }}</small>`. Say in the header comment that a consumer binds `attrs` on its control.

- [ ] **Step 6: Run.** `cd app && npm test && npm run build`. Expected: PASS.
- [ ] **Step 7: Commit.** `git add app/web/src/ui/UiFormSteps.vue app/web/src/ui/UiField.vue app/web/src/ui/form-ui.test.js app/web/dev/vue-hooks.mjs app/web/dev/render-sfc.mjs && git commit -m "feat(ui): form steps, field errors tied to their control, component render tests"`

---

### Task 3: Pure form state and the round trip

**Files:**
- Create: `app/web/src/screens/designer/form-state.js`, `app/web/src/screens/designer/test-catalog.js`
- Modify: `app/package.json` (the `test` script: `web/src/*/*.test.js` does not reach this folder; add `web/src/*/*/*.test.js`)
- Test: `app/web/src/screens/designer/form-state.test.js`

**Interfaces:**
- Consumes: `normalizeSpec(spec)` from `app/server/spec-normalize.js`, `build(spec, sources) → { bpmn, dmns }` from `app/server/builder.js`, `SOURCES` from `app/server/test-sources.js`, all in the test only. Specs: every `.json` in `app/processes/specs/` and `app/examples/specs/`.
- Produces: the exports of `form-state.js` below; every other designer task imports from it. `CATALOG` from `test-catalog.js` for tests.

**Agent:** `worker-opus`: every step component rests on these invariants, and a slip silently loses data on save.

- [ ] **Step 1: Write the test catalog** `app/web/src/screens/designer/test-catalog.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// A neutral catalog (GET /api/admin/builder/catalog) for the designer's tests. Not imported by any screen.
export const CATALOG = {
  roles: [{ ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: '' }, { ma: 'quan-tri-quy-trinh', ten: 'Quản trị', phong_ban: '' }, { ma: 'hanh-chinh', ten: 'Hành chính', phong_ban: 'Hành chính' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '' }],
  sources: [
    { view: 'ho_so', nhan: 'Hồ sơ nhân viên', ca_nhan: true, cot_nhom_duyet: ['nhom_truong'], cot: { ten: { nhan: 'Họ tên', kieu: 'text', thu_tu: 2 }, ma: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, nhom_truong: { nhan: 'Nhóm duyệt', kieu: 'text', thu_tu: 3, gia_tri: { 'ban-giam-doc': 'Ban Giám đốc' } } } },
    { view: 'dinh_muc', nhan: 'Định mức', ca_nhan: false, cot_nhom_duyet: [], cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, con_lai: { nhan: 'Còn lại', kieu: 'number', thu_tu: 2 } } },
  ],
  templates: [{ code: 'phieu-phe-duyet', label: 'Phiếu phê duyệt' }],
}
```

- [ ] **Step 2: Write the failing test** `app/web/src/screens/designer/form-state.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// The round trip of §11 uses server code in the test only: web code never imports from app/server at run time. The form itself
// gets normalization from POST …/preview.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { normalizeSpec } from '../../../../server/spec-normalize.js'
import { build } from '../../../../server/builder.js'
import { SOURCES } from '../../../../server/test-sources.js'
import * as S from './form-state.js'
import { CATALOG } from './test-catalog.js'

const here = (path) => new URL(`../../../../${path}`, import.meta.url)
const dir = (folder) => readdirSync(here(folder)).filter((f) => f.endsWith('.json')).map((f) => [f, JSON.parse(readFileSync(here(`${folder}/${f}`), 'utf8'))])
const SPECS = [...dir('processes/specs'), ...dir('examples/specs')]
const MOTA = /<dataObject id="moTa"[\s\S]*?<\/dataObject>/
const scrub = (xml) => xml.replace(MOTA, '').replace(/<(\w+:)?spec\b[\s\S]*?<\/(\w+:)?spec>/, '')
const base = (over = {}) => ({ ...S.emptySpec(), name: 'Đề nghị', ...over })
const TITLE = { id: 'title', name: 'A', type: 'string', required: true }
const HS = { name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }

for (const [file, spec] of SPECS) {
  test(`round trip of ${file}: no edit gives the same spec and files; editing the description changes only description and moTa`, () => {
    const input = normalizeSpec(spec)
    const saved = normalizeSpec(S.toWire(S.loadSpec(input)))
    assert.deepEqual(saved, input)
    const before = build(input, SOURCES)
    assert.deepEqual(build(saved, SOURCES), before)
    const edited = normalizeSpec(S.toWire(S.setTop(S.loadSpec(input), { description: 'Mô tả mới' })))
    assert.deepEqual(edited, { ...input, description: 'Mô tả mới' })
    const after = build(edited, SOURCES)
    assert.equal(scrub(after.bpmn), scrub(before.bpmn))
    assert.match(after.bpmn.match(MOTA)[0], /Mô tả mới/)
    assert.deepEqual(after.dmns, before.dmns)
    assert.deepEqual(S.formErrors(input), [], 'the form finds no error of its own')
  })
}

test('anything the form has no control for survives every edit', () => {
  const spec = { ...S.emptySpec(), future: { a: 1 }, supplementName: 'Bổ sung',
    fields: [{ ...TITLE, hint: 'giữ' }, { id: 'soTien', name: 'Số tiền', type: 'long', required: true }],
    lookups: [{ name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator', extra: 1 }], rules: [{ when: [{ var: 'soTien', op: '>', value: 5 }], reason: 'Lớn', tag: 'x' }],
    routing: { var: 'capDuyet', cases: [{ when: [{ var: 'soTien', op: '>', value: 9 }], value: 'cao', reason: 'Vượt' }], default: 'thuong' },
    approvals: [{ id: 'tpReview', name: 'Trưởng phòng', groupFrom: 'dm_don_vi', decisions: ['duyet', 'tu-choi'], onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cao' }, labels: { duyet: 'Được' } }, { id: 'bgdReview', name: 'Giám đốc', group: ['ban-giam-doc'], decisions: ['duyet', 'tu-choi'] }],
    document: { template: 'phieu-phe-duyet', stepName: 'Cấp', ledger: { amount: 'soTien', unit: 'dm_don_vi' } } }
  const edits = [(s) => S.setTop(s, { name: 'Khác' }), (s) => S.patchField(s, 1, { name: 'Tiền' }), (s) => S.moveField(s, 1, -1), (s) => S.patchRule(s, 0, { reason: 'Rất lớn' }),
    (s) => S.setCondition(s, 'rules.0.when', 0, { var: 'soTien', op: '<', value: 1 }), (s) => S.patchApproval(s, 1, { name: 'Ban' }), (s) => S.setOffersSupplement(s, 1, true), (s) => S.patchDocument(s, { stepName: 'Ký' })]
  const now = edits.reduce((s, change) => change(s), S.loadSpec(spec))
  assert.deepEqual([now.future, now.supplementName, now.fields.find((f) => f.id === 'title').hint, now.lookups[0].extra, now.rules[0].tag, now.routing.var], [{ a: 1 }, 'Bổ sung', 'giữ', 1, 'x', 'capDuyet'])
  assert.deepEqual(now.document.ledger, spec.document.ledger)
  assert.deepEqual(now.approvals[0], spec.approvals[0])
  assert.equal(spec.fields[1].name, 'Số tiền', 'an edit never touches its input')
})

test('toWire: text goes out as NFC, and the key stays out while creating so a refused name can be corrected', () => {
  const wire = S.toWire(base({ key: 'cu', name: 'Đề nghị'.normalize('NFD'), fields: [{ name: 'Mục'.normalize('NFD') }] }), { creating: true })
  assert.deepEqual([wire.name, wire.fields[0].name, 'key' in wire], ['Đề nghị'.normalize('NFC'), 'Mục'.normalize('NFC'), false])
  assert.equal(S.toWire(base({ key: 'cu' })).key, 'cu')
})

test('condition values: thousands separators are read, what is not a whole number stays as typed for the schema to name', () => {
  for (const [raw, value] of [['50.000.000', 50000000], ['50,000', 50000], ['1 000', 1000], ['-5', -5], ['1,5', '1,5'], ['abc', 'abc']]) assert.equal(S.parseValue('number', raw), value)
  assert.equal(S.parseValue('text', '50.000'), '50.000')
})

test('"Mọi người" is its own choice, never assumed; the default manager is a held office role, never the administrator', () => {
  assert.equal(S.startersMode(base()), null)
  const all = S.setOpenToAll(base({ starterGroups: ['nhan-vien'] }))
  assert.deepEqual([S.startersMode(all), all.starterGroups], ['all', []])
  assert.equal('openToAll' in S.setStarterGroups(all, ['hanh-chinh']), false)
  assert.equal(S.defaultManager(['quan-tri-quy-trinh', 'hanh-chinh', 'nhan-vien'], CATALOG.roles), 'hanh-chinh')
  assert.equal(S.defaultManager(['quan-tri-quy-trinh', 'nhan-vien', 'ban-giam-doc', 'default-roles-dxos'], CATALOG.roles), 'ban-giam-doc')
  assert.equal(S.defaultManager(['quan-tri-quy-trinh', 'nhan-vien', 'offline_access'], CATALOG.roles), null)
})

test('a generated id on a field becoming a file goes away, so normalizeSpec can name it attachment', () => {
  const spec = base({ fields: [TITLE, { id: 'muc2', name: 'B', type: 'string', required: true }], ai: { criteria: ['x'], fields: ['title', 'muc2'], context: [] } })
  const file = S.setFieldType(spec, 1, 'file')
  assert.deepEqual(['id' in file.fields[1], file.ai.fields], [false, ['title']])
  assert.deepEqual(S.setFieldType(spec, 0, 'long'), spec, 'title cannot change type')
  assert.deepEqual(S.setFieldType(S.setFieldType(spec, 1, 'enum'), 1, 'string').fields[1], spec.fields[1])
})

test('without a title the next required text item takes the id over, and what read it follows', () => {
  const spec = base({ fields: [TITLE, { id: 'muc2', name: 'B', type: 'string', required: true }], rules: [{ when: [{ var: 'muc2', op: '==', value: 'x' }], reason: 'R' }], ai: { criteria: ['x'], fields: ['title', 'muc2'], context: [] } })
  const gone = S.removeField(spec, 0)
  assert.deepEqual([gone.fields[0].id, gone.rules[0].when[0].var, gone.ai.fields], ['title', 'title', ['title']])
  assert.equal(S.patchField(base({ fields: [{ id: 'muc1', name: 'A', type: 'string', required: false }] }), 0, { required: true }).fields[0].id, 'title')
})

test('a removed field leaves no reference the form could not fix: rules stay and are reported, AI lists follow; a choice id is not reused', () => {
  const spec = base({ fields: [TITLE, { id: 'muc2', name: 'B', type: 'long', required: true }, { id: 'attachment', name: 'C', type: 'file', required: true }], rules: [{ when: [{ var: 'muc2', op: '>', value: 1 }], reason: 'R' }], ai: { criteria: ['x'], fields: ['title', 'muc2'], context: [], attachment: true } })
  const a = S.removeField(spec, 1)
  assert.deepEqual([a.rules[0].when[0].var, a.ai.fields], ['muc2', ['title']])
  assert.equal('attachment' in S.removeField(spec, 2).ai, false)
  assert.notEqual(S.addChoice(base({ fields: [{ values: [] }] }), 0).fields[0].values[0].id, S.addChoice(base({ fields: [{ values: [] }] }), 0).fields[0].values[0].id)
})

test('a source: its first column, and "Tra theo" offers no form item on a personal source', () => {
  const spec = S.addLookup(base({ fields: [TITLE] }), 'ho_so', CATALOG)
  assert.deepEqual(spec.lookups[0], { view: 'ho_so', column: 'ma', from: 'initiator' })
  assert.deepEqual(S.fromOptions(spec, 0, CATALOG).map((o) => o.value), ['initiator'])
  const two = S.addLookup({ ...spec, lookups: [HS] }, 'dinh_muc', CATALOG)
  assert.deepEqual(S.fromOptions(two, 1, CATALOG).map((o) => o.value), ['initiator', 'title', 'hs_ma', 'hs_ten', 'hs_nhom_truong'])
})

test('not found: báo lý do writes a row, bỏ qua sets missingOk, and removing a source takes only what the form wrote', () => {
  const spec = base({ lookups: [HS], rules: [{ when: [{ var: 'hs_ten', op: '==', value: 'x' }], reason: 'Khác' }], ai: { criteria: ['x'], fields: [], context: ['hs'] } })
  assert.equal(S.notFoundChoice(spec, 0), null)
  const reason = S.setNotFound(spec, 0, 'reason', 'Không có')
  assert.deepEqual([S.notFoundChoice(reason, 0), S.notFoundRow(reason, 0), reason.rules[1].when[0]], ['reason', 1, { var: 'hs_found', op: '==', value: false }])
  const skip = S.setNotFound(reason, 0, 'skip')
  assert.deepEqual([S.notFoundChoice(skip, 0), skip.rules], ['skip', spec.rules])
  assert.equal('missingOk' in S.setNotFound(skip, 0, 'reason', 'R').lookups[0], false)
  const gone = S.removeLookup(reason, 0)
  assert.deepEqual([gone.rules.map((r) => r.reason), gone.ai.context], [['Khác'], []])
  const mixed = base({ lookups: [HS], rules: [{ when: [{ var: 'hs_found', op: '==', value: false }, { var: 'title', op: '==', value: 'x' }], reason: 'R' }] })
  assert.deepEqual([S.notFoundChoice(mixed, 0), S.setNotFound(mixed, 0, 'skip').rules.length], ['reason', 1])
})

test('conditions: kinds and pickers per variable, words with no id, a value or a ref but never both', () => {
  const spec = base({ fields: [TITLE, { id: 'tien', name: 'Tiền', type: 'long', required: true }, { id: 'phu', name: 'Phụ', type: 'string', required: false }, { name: 'Chưa có id', type: 'string', required: true }], lookups: [HS, { view: 'dinh_muc', column: 'don_vi', from: 'initiator' }] })
  const vars = S.variablesOf(spec, CATALOG, { initiator: 'Người gửi', found: 'có dữ liệu' })
  assert.deepEqual(vars.map((v) => v.id), ['title', 'tien', 'initiator', 'hs_found', 'hs_ma', 'hs_ten', 'hs_nhom_truong'])
  assert.deepEqual(vars.find((v) => v.id === 'hs_nhom_truong').values, [{ id: 'ban-giam-doc', name: 'Ban Giám đốc' }])
  assert.equal(S.conditionText({ var: 'tien', op: '>', ref: 'hs_ten' }, vars), 'Tiền lớn hơn Hồ sơ nhân viên: Họ tên')
  assert.equal(S.conditionText({ var: 'hs_found', op: '==', value: false }, vars), 'Hồ sơ nhân viên: có dữ liệu bằng không')
  assert.equal(S.conditionText({ var: 'muc9', op: '==', value: 'x' }, vars), '(không còn dùng được)')
  assert.deepEqual(S.conditionWithRef({ var: 'tien', op: '>', value: 5 }, 'con'), { var: 'tien', op: '>', ref: 'con' })
  assert.deepEqual(S.conditionOnVar({ var: 'tien', op: '>', value: 5 }, { id: 'ok', kind: 'boolean' }), { var: 'ok', op: '==', value: true })
  assert.deepEqual(S.varChoices(vars.slice(0, 2), [{ var: 'title' }, { var: '' }], 1).map((v) => v.id), ['tien'])
  assert.equal(S.varChoices(vars, [{ var: 'muc9' }], 0).at(-1).gone, true)
  assert.equal(S.toBranchValue('  Đơn vị / Cấp cao '), 'don-vi-cap-cao')
})

// §9.2 step 5
const staff = () => base({ lookups: [HS], approvals: [{ name: 'Trưởng đơn vị', group: [], decisions: ['duyet', 'tu-choi'] }, { name: 'Ban Giám đốc', group: ['ban-giam-doc'], decisions: ['duyet', 'tu-choi'] }] })

test('marked column: the form writes the found guard and "Duyệt xong là đủ" by default; switched off, the next step runs for everyone', () => {
  assert.deepEqual(S.markedColumns(staff(), CATALOG), [{ id: 'hs_nhom_truong', label: 'Hồ sơ nhân viên: Nhóm duyệt', lookup: 'hs' }])
  const spec = S.setMarkedColumn(staff(), 0, 'hs_nhom_truong')
  const { group, ...a } = spec.approvals[0]
  assert.equal(group, undefined)
  assert.deepEqual([a.groupFrom, a.onlyIf, a.escalateIf], ['hs_nhom_truong', { var: 'hs_found', value: true }, { var: 'hs_found', value: false }])
  assert.deepEqual([S.markedPattern(a), S.isFallbackStep(spec, 1), S.formErrors(spec)], [{ lookup: 'hs', done: true }, true, []])
  const off = S.setDoneIsEnough(spec, 0, false)
  assert.deepEqual(['escalateIf' in off.approvals[0], S.markedPattern(off.approvals[0]).done, S.isFallbackStep(off, 1)], [false, false, false])
  assert.equal(S.setMarkedColumn(off, 0, 'hs_nhom_truong').approvals[0].escalateIf, undefined, 'choosing the column again keeps the switch')
})

test('marked column: it needs a following fixed step, and with the switch on that step must be last', () => {
  assert.deepEqual(S.formErrors(S.setMarkedColumn({ ...staff(), approvals: [staff().approvals[0]] }, 0, 'hs_nhom_truong')).map((e) => [e.step, e.field]), [[5, 'approvals.0.groupFrom']])
  const three = S.addApproval(S.setMarkedColumn(staff(), 0, 'hs_nhom_truong'))
  assert.deepEqual(S.formErrors(three).map((e) => e.field), ['approvals.1.name'])
  assert.deepEqual(S.formErrors(S.setDoneIsEnough(three, 0, false)), [])
  const both = S.setMarkedColumn(S.setMarkedColumn(staff(), 0, 'hs_nhom_truong'), 1, 'hs_nhom_truong')
  assert.deepEqual(S.formErrors(both).map((e) => e.field), ['approvals.0.groupFrom', 'approvals.1.groupFrom'])
})

test('going back to fixed groups removes what the pattern wrote, and a hand-written step keeps its conditions', () => {
  assert.deepEqual(S.setFixedGroups(S.setMarkedColumn(staff(), 0, 'hs_nhom_truong'), 0, ['x']).approvals[0], { name: 'Trưởng đơn vị', group: ['x'], decisions: ['duyet', 'tu-choi'] })
  const hand = base({ lookups: [HS], routing: { cases: [], default: 'thuong' }, approvals: [{ name: 'A', groupFrom: 'hs_nhom_truong', decisions: ['duyet', 'tu-choi'], onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cao' } }] })
  assert.equal(S.markedPattern(hand.approvals[0]), null)
  assert.deepEqual(S.setDoneIsEnough(hand, 0, false), hand)
  assert.deepEqual(S.setMarkedColumn(hand, 0, 'hs_ten').approvals[0].onlyIf, hand.approvals[0].onlyIf)
  assert.deepEqual(S.setFixedGroups(hand, 0, ['x']).approvals[0].escalateIf, hand.approvals[0].escalateIf)
  assert.deepEqual(S.setOffersSupplement(S.setOffersSupplement(staff(), 0, true), 0, false).approvals[0].decisions, ['duyet', 'tu-choi'])
})

test('AI is off by default; off and on with what was remembered keeps the text', () => {
  assert.equal('ai' in S.emptySpec(), false)
  const on = S.patchAi(S.setAiOn(base(), true), { criteria: S.linesToList(' Một \n\n Hai ') })
  assert.deepEqual([on.ai.criteria, S.listToLines(on.ai.criteria)], [['Một', 'Hai'], 'Một\nHai'])
  assert.deepEqual(S.setAiOn(S.setAiOn(on, false), true, on.ai).ai.criteria, ['Một', 'Hai'])
})

test('errors: both path spellings, each counted on its step, none lost; a used name is an error only while creating', () => {
  const errors = [{ step: 1, field: 'name', message: 'A' }, { step: 2, field: 'fields[1].name', message: 'B' }, { step: 2, field: 'fields.1.id', message: 'C' }, { step: 9, field: 'x', message: 'D' }, { step: 4, field: 'rules.0.when.1.value', message: 'E' }]
  assert.equal(S.errorAt(errors, 'fields.1.name'), 'B')
  assert.deepEqual([S.countErrors(errors, 1), S.countErrors(errors, 2)], [2, 2])
  assert.deepEqual([S.unplacedErrors(errors, 2).map((e) => e.message), S.unplacedErrors(errors, 1).map((e) => e.message), S.unplacedErrors(errors, 4)], [['C'], ['D'], []])
  assert.deepEqual(S.errorsUnder(errors, 'rules.0'), ['E'])
  assert.equal(S.mergeErrors(errors.slice(0, 1), errors.slice(0, 1)).length, 1)
  const used = (creating, keyStatus) => S.keyStatusErrors({ creating, keyStatus, message: 'M' }).length
  assert.deepEqual([used(true, 'yours'), used(true, 'other'), used(true, 'new'), used(false, 'yours')], [1, 1, 0, 0])
})
```

- [ ] **Step 3: Run it.** `cd app && node --test web/src/screens/designer/form-state.test.js`. Expected: FAIL, `form-state.js` not found.
- [ ] **Step 4: Write `app/web/src/screens/designer/form-state.js`:**

```js
// SPDX-License-Identifier: Apache-2.0
// Pure state of the designer form. The state IS the ProcessSpec: every function takes a spec and returns a new one with only
// the touched part changed, so anything the form has no control for (escalateIf, document.ledger, labels, a key a later
// version adds) is kept unchanged on save. No Vue, no fetch, no t(): callers pass the words that need the dictionary.
const clone = (value) => JSON.parse(JSON.stringify(value))
const edit = (spec, change) => {
  const next = clone(spec)
  change(next)
  return next
}
const nfc = (value) => {
  if (typeof value === 'string') return value.normalize('NFC')
  if (Array.isArray(value)) return value.map(nfc)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nfc(v)]))
  return value
}
// 'rules.0.when' → the array inside the spec.
const at = (spec, path) => path.split('.').reduce((node, part) => node?.[part], spec)
const patcher = (path) => (spec, i, patch) => edit(spec, (s) => { Object.assign(at(s, path)[i], patch) })
const remover = (path) => (spec, i) => edit(spec, (s) => { at(s, path).splice(i, 1) })
const mover = (path) => (spec, i, delta) => edit(spec, (s) => {
  const list = at(s, path)
  const to = i + delta
  if (to >= 0 && to < list.length) list.splice(to, 0, list.splice(i, 1)[0])
})

// The guide is not served by the app (the image has no docs folder), so links go to the repository, from this one place.
export const GUIDE_URL = 'https://github.com/anhnguyen888/olp-2026-os/blob/main/docs/guides/dung-cho-to-chuc.md'
export const sameWire = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export const emptySpec = () => ({ specVersion: 1, name: '', description: '', department: '', managers: [], starterGroups: [], fields: [], lookups: [], rules: [], approvals: [], document: { template: '' } })
export const loadSpec = clone
// What goes on the wire. Text is NFC because the schema refuses anything else and text pasted from another program may be
// decomposed. While creating the key stays out: normalizeSpec keeps a key that is set, so a name refused as already used could
// otherwise never be corrected by renaming.
export function toWire(spec, { creating = false } = {}) {
  const wire = nfc(clone(spec))
  if (creating) delete wire.key
  return wire
}

export const setTop = (spec, patch) => ({ ...clone(spec), ...patch })
export const startersMode = (spec) => (spec.openToAll === true ? 'all' : spec.starterGroups?.length ? 'groups' : null)
export const setStarterGroups = (spec, groups) => edit(spec, (s) => {
  s.starterGroups = groups
  delete s.openToAll
})
export const setOpenToAll = (spec) => edit(spec, (s) => {
  s.starterGroups = []
  s.openToAll = true
})
const ADMIN = 'quan-tri-quy-trinh'
export const roleChoices = (catalogRoles) => catalogRoles.filter((r) => r.ma !== ADMIN)
// §9.2 step 1. Only roles the catalog lists count, which leaves out Keycloak's built-in roles.
export function defaultManager(userRoles, catalogRoles) {
  const held = roleChoices(catalogRoles).filter((r) => userRoles.includes(r.ma))
  return (held.find((r) => String(r.phong_ban ?? '').trim()) ?? held.find((r) => r.ma !== 'nhan-vien'))?.ma ?? null
}

// A field holding one of these ids cannot change type (§6.4), so its control is disabled rather than refused later.
export const typeLocked = (field) => field.id === 'title' || field.id === 'attachment'
export const requiredLocked = (field) => field.id === 'title'
export const hasFileField = (spec, except = -1) => spec.fields.some((f, i) => i !== except && f.type === 'file')
function renameVar(spec, from, to) {
  const swap = (when) => when?.forEach((c) => {
    if (c.var === from) c.var = to
    if (c.ref === from) c.ref = to
  })
  spec.rules?.forEach((r) => swap(r.when))
  spec.routing?.cases?.forEach((c) => swap(c.when))
  spec.lookups?.forEach((l) => { if (l.from === from) l.from = to })
  if (spec.ai?.fields) spec.ai.fields = spec.ai.fields.map((f) => (f === from ? to : f))
}
// normalizeSpec leaves ids that are set, so a process whose title went away would keep failing "exactly one title" with
// nothing in the form to fix it, since the form never shows an id. The next required text item takes the id over.
function ensureTitle(spec) {
  if (spec.fields.some((f) => f.id === 'title')) return
  const next = spec.fields.find((f) => f.type === 'string' && f.required && f.id !== 'note')
  if (!next?.id) return
  renameVar(spec, next.id, 'title')
  next.id = 'title'
}
const dropFromAi = (spec, id) => { if (spec.ai?.fields) spec.ai.fields = spec.ai.fields.filter((f) => f !== id) }
export const addField = (spec) => edit(spec, (s) => { s.fields.push({ name: '', type: 'string', required: true }) })
export const patchField = (spec, i, patch) => edit(spec, (s) => {
  Object.assign(s.fields[i], patch)
  ensureTitle(s)
})
export const moveField = mover('fields')
export const removeField = (spec, i) => edit(spec, (s) => {
  const [gone] = s.fields.splice(i, 1)
  dropFromAi(s, gone.id)
  if (gone.id === 'attachment' && s.ai) delete s.ai.attachment
  ensureTitle(s)
})
export const setFieldType = (spec, i, type) => edit(spec, (s) => {
  const field = s.fields[i]
  if (typeLocked(field) || field.type === type) return
  // normalizeSpec names the file field only when no id is set; a generated id on a file is refused by the schema.
  if (type === 'file') {
    dropFromAi(s, field.id)
    delete field.id
  }
  field.type = type
  if (type === 'enum') field.values ??= []
  else delete field.values
  ensureTitle(s)
})
// A choice id is what a rule compares with. It is never reused, so a rule on a deleted choice is reported as dangling instead
// of quietly binding to a new choice.
const newChoiceId = () => `chon-${crypto.randomUUID().slice(0, 8)}`
export const addChoice = (spec, i, makeId = newChoiceId) => edit(spec, (s) => { s.fields[i].values.push({ id: makeId(), name: '' }) })
export const patchChoice = (spec, i, c, name) => edit(spec, (s) => { s.fields[i].values[c].name = name })
export const removeChoice = (spec, i, c) => edit(spec, (s) => { s.fields[i].values.splice(c, 1) })

const columnsIn = (source) => Object.entries(source?.cot ?? {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => a.thu_tu - b.thu_tu)
const sourceOf = (catalog, view) => catalog.sources.find((s) => s.view === view)
export const columnLabels = (source) => columnsIn(source).map((c) => c.nhan)
export const addLookup = (spec, view, catalog) => edit(spec, (s) => { s.lookups.push({ view, column: columnsIn(sourceOf(catalog, view))[0].id, from: 'initiator' }) })
export const patchLookup = patcher('lookups')
const foundFalse = (name) => (c) => c.var === `${name}_found` && c.op === '==' && c.value === false
const isNotFoundRow = (name) => (rule) => rule.when.length === 1 && foundFalse(name)(rule.when[0])
export const removeLookup = (spec, i) => edit(spec, (s) => {
  const [gone] = s.lookups.splice(i, 1)
  if (!gone.name) return
  s.rules = s.rules.filter((r) => !isNotFoundRow(gone.name)(r))
  if (s.ai?.context) s.ai.context = s.ai.context.filter((n) => n !== gone.name)
})
// §6.5: 'reason' when a rule row covers a person not found, 'skip' for missingOk, null while not chosen.
export function notFoundChoice(spec, i) {
  const { name, missingOk } = spec.lookups[i]
  if (name && spec.rules.some((r) => r.when.some(foundFalse(name)))) return 'reason'
  return missingOk ? 'skip' : null
}
export const notFoundRow = (spec, i) => spec.rules.findIndex(isNotFoundRow(spec.lookups[i].name))
// "Bỏ qua" removes only the row the form wrote: a row that also says more is the author's.
export const setNotFound = (spec, i, choice, reason = '') => edit(spec, (s) => {
  const l = s.lookups[i]
  if (choice === 'skip') {
    s.rules = s.rules.filter((r) => !isNotFoundRow(l.name)(r))
    l.missingOk = true
    return
  }
  delete l.missingOk
  if (!s.rules.some((r) => r.when.some(foundFalse(l.name)))) s.rules.push({ when: [{ var: `${l.name}_found`, op: '==', value: false }], reason })
})
// §9.2 "Tra theo". A personal source offers no form item, so nobody reads a colleague's row by typing a key.
export function fromOptions(spec, i, catalog) {
  const options = [{ value: 'initiator', kind: 'initiator', label: '' }]
  if (!sourceOf(catalog, spec.lookups[i].view)?.ca_nhan) {
    for (const f of spec.fields) if (f.required && f.id && f.type !== 'file') options.push({ value: f.id, kind: 'field', label: f.name })
  }
  for (const l of spec.lookups.slice(0, i)) {
    const source = sourceOf(catalog, l.view)
    if (l.name) for (const c of columnsIn(source)) options.push({ value: `${l.name}_${c.id}`, kind: 'column', label: `${source.nhan}: ${c.nhan}` })
  }
  return options
}

const KIND = { string: 'text', long: 'number', enum: 'enum' }
// What a condition may read (§6.4): required items, the sender and the columns of the chosen sources. An item appears once
// it has an id, which the preview on changing step brings.
export function variablesOf(spec, catalog, { initiator = '', found = '' } = {}) {
  const out = spec.fields.filter((f) => f.required && f.id && f.type !== 'file').map((f) => ({ id: f.id, label: f.name, kind: KIND[f.type], values: f.values }))
  out.push({ id: 'initiator', label: initiator, kind: 'text' })
  for (const l of spec.lookups) {
    const source = sourceOf(catalog, l.view)
    if (!l.name || !source) continue
    out.push({ id: `${l.name}_found`, label: `${source.nhan}: ${found}`, kind: 'boolean', lookup: l.name })
    for (const c of columnsIn(source)) {
      const values = c.gia_tri && Object.entries(c.gia_tri).map(([id, name]) => ({ id, name }))
      out.push({ id: `${l.name}_${c.id}`, label: `${source.nhan}: ${c.nhan}`, kind: c.kieu, values: values || undefined, lookup: l.name })
    }
  }
  return out
}
export const OP_LABEL = { '==': 'bằng', '!=': 'khác', '<': 'nhỏ hơn', '>': 'lớn hơn' }
export const opsFor = (kind) => (kind === 'number' ? ['==', '!=', '<', '>'] : ['==', '!='])
// "50.000.000" is how a person here writes a number. What is not a whole number stays as typed: the schema then names the
// problem on this condition, instead of the form dropping what was typed.
export function parseValue(kind, raw) {
  if (kind !== 'number' || typeof raw !== 'string') return raw
  const text = raw.replace(/\s/g, '')
  const plain = /^-?\d{1,3}([.,]\d{3})+$/.test(text) ? text.replace(/[.,]/g, '') : text
  return /^-?\d+$/.test(plain) ? Number(plain) : raw
}
const GONE = '(không còn dùng được)'
// A condition as words, for read-only summaries. No id ever shows.
export function conditionText(cond, variables) {
  const left = variables.find((v) => v.id === cond.var)
  if (!left) return GONE
  const right = 'ref' in cond ? variables.find((v) => v.id === cond.ref)?.label ?? GONE
    : typeof cond.value === 'boolean' ? (cond.value ? 'có' : 'không')
    : left.values?.find((v) => v.id === cond.value)?.name ?? String(cond.value)
  return `${left.label} ${OP_LABEL[cond.op] ?? cond.op} ${right}`
}
const emptyCondition = () => ({ var: '', op: '==', value: '' })
export const conditionOnVar = (cond, v) => ({ var: v.id, op: opsFor(v.kind).includes(cond.op) ? cond.op : '==', value: v.kind === 'boolean' ? true : '' })
export const conditionWithValue = ({ var: v, op }, value) => ({ var: v, op, value })
export const conditionWithRef = ({ var: v, op }, ref) => ({ var: v, op, ref })
export const addCondition = (spec, path) => edit(spec, (s) => { at(s, path).push(emptyCondition()) })
export const setCondition = (spec, path, j, cond) => edit(spec, (s) => { at(s, path)[j] = cond })
export const removeCondition = (spec, path, j) => edit(spec, (s) => { at(s, path).splice(j, 1) })
// One condition per variable per row; a variable no longer on offer stays listed, so showing a row does not change it.
export function varChoices(variables, when, j) {
  const taken = new Set(when.filter((_, k) => k !== j).map((c) => c.var))
  const list = variables.filter((v) => !taken.has(v.id))
  const current = when[j].var
  return !current || list.some((v) => v.id === current) ? list : [...list, { id: current, label: GONE, kind: 'text', gone: true }]
}
export const addRule = (spec) => edit(spec, (s) => { s.rules.push({ when: [emptyCondition()], reason: '' }) })
export const patchRule = patcher('rules')
export const removeRule = remover('rules')

export const setRoutingOn = (spec, on) => edit(spec, (s) => {
  if (!on) delete s.routing
  else s.routing ??= { cases: [], default: '' }
})
export const addCase = (spec) => edit(spec, (s) => { s.routing.cases.push({ when: [emptyCondition()], value: '', reason: '' }) })
export const patchCase = patcher('routing.cases')
export const moveCase = mover('routing.cases')
export const removeCase = remover('routing.cases')
export const setRoutingDefault = (spec, value) => edit(spec, (s) => { s.routing.default = value })
// A branch is typed as words and stored as a code matching the schema's pattern.
export const toBranchValue = (raw) => String(raw).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const branchValues = (spec) => [...new Set([...spec.routing.cases.map((c) => c.value), spec.routing.default].filter(Boolean))]

export const addApproval = (spec) => edit(spec, (s) => { s.approvals.push({ name: '', group: [], decisions: ['duyet', 'tu-choi', 'bo-sung'] }) })
export const patchApproval = patcher('approvals')
export const moveApproval = mover('approvals')
export const removeApproval = remover('approvals')
export const setOffersSupplement = (spec, i, on) => edit(spec, (s) => {
  const a = s.approvals[i]
  a.decisions = on ? [...a.decisions.filter((d) => d !== 'bo-sung'), 'bo-sung'] : a.decisions.filter((d) => d !== 'bo-sung')
})
export const setOnlyIf = (spec, i, cond) => edit(spec, (s) => {
  if (cond) s.approvals[i].onlyIf = cond
  else delete s.approvals[i].onlyIf
})
// Column variables are `<lookup>_<column>` and a lookup name has letters only, so the first underscore splits them.
const lookupOfVar = (name) => name.slice(0, name.indexOf('_'))
const isFound = (cond, lookup, value) => cond?.var === `${lookup}_found` && cond.value === value
// The pattern of §9.2 step 5 as the form writes it: { lookup, done } when this step has it, else null. A step with any other
// onlyIf or escalateIf (a hand-written `capDuyet` step, say) is not the pattern: its conditions show read-only.
export function markedPattern(approval) {
  if (!approval.groupFrom) return null
  const lookup = lookupOfVar(approval.groupFrom)
  if (!isFound(approval.onlyIf, lookup, true)) return null
  if (approval.escalateIf && !isFound(approval.escalateIf, lookup, false)) return null
  return { lookup, done: !!approval.escalateIf }
}
// The fixed step after a marked step with "Duyệt xong là đủ" runs only for a person not found.
export const isFallbackStep = (spec, i) => i > 0 && !!markedPattern(spec.approvals[i - 1])?.done
export function markedColumns(spec, catalog) {
  return spec.lookups.flatMap((l) => {
    const source = sourceOf(catalog, l.view)
    if (!l.name || !source) return []
    return columnsIn(source).filter((c) => source.cot_nhom_duyet?.includes(c.id)).map((c) => ({ id: `${l.name}_${c.id}`, label: `${source.nhan}: ${c.nhan}`, lookup: l.name }))
  })
}
// Choosing a column writes the found guard and, by default, "approved here is enough". A step with conditions of its own
// keeps them: only the column changes.
export const setMarkedColumn = (spec, i, column) => edit(spec, (s) => {
  const a = s.approvals[i]
  const lookup = lookupOfVar(column)
  const pattern = markedPattern(a)
  const custom = (a.onlyIf || a.escalateIf) && !pattern
  delete a.group
  a.groupFrom = column
  if (custom) return
  a.onlyIf = { var: `${lookup}_found`, value: true }
  if (pattern?.done ?? true) a.escalateIf = { var: `${lookup}_found`, value: false }
  else delete a.escalateIf
})
export const setDoneIsEnough = (spec, i, on) => edit(spec, (s) => {
  const pattern = markedPattern(s.approvals[i])
  if (!pattern) return
  if (on) s.approvals[i].escalateIf = { var: `${pattern.lookup}_found`, value: false }
  else delete s.approvals[i].escalateIf
})
// Going back to fixed groups removes what the pattern wrote, and only that.
export const setFixedGroups = (spec, i, groups) => edit(spec, (s) => {
  const a = s.approvals[i]
  if (markedPattern(a)) {
    delete a.onlyIf
    delete a.escalateIf
  }
  delete a.groupFrom
  a.group = groups
})
// What a step may run on: never a form field (§6.4).
export function onlyIfChoices(spec, catalog, labels) {
  const branch = spec.routing ? [{ id: 'capDuyet', label: labels.branch, kind: 'branch', values: branchValues(spec).map((v) => ({ id: v, name: v })) }] : []
  return [...branch, ...variablesOf(spec, catalog, labels).filter((v) => v.lookup)]
}
// What only the form knows about the pattern (the schema accepts these shapes); they count as errors like any other.
export function formErrors(spec) {
  return spec.approvals.flatMap((a, i) => {
    const pattern = markedPattern(a)
    if (!pattern) return []
    if (!spec.approvals[i + 1]?.group) return [{ step: 5, field: `approvals.${i}.groupFrom`, message: 'Cần một cấp duyệt cố định ngay sau cấp này: khi không tìm thấy, cấp này không có ai để giao việc' }]
    return pattern.done && i + 2 < spec.approvals.length ? [{ step: 5, field: `approvals.${i + 1}.name`, message: 'Cấp "Khi không tìm thấy" phải là cấp cuối cùng' }] : []
  })
}

export const setAiOn = (spec, on, remembered = null) => edit(spec, (s) => {
  if (on) s.ai = remembered ? clone(remembered) : { criteria: [], fields: [], context: [] }
  else delete s.ai
})
export const patchAi = (spec, patch) => edit(spec, (s) => { Object.assign(s.ai, patch) })
export const patchDocument = (spec, patch) => edit(spec, (s) => { Object.assign(s.document, patch) })
export const listToLines = (list) => (list ?? []).join('\n')
export const linesToList = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean)
export const aiFieldChoices = (spec) => spec.fields.filter((f) => f.id && f.type !== 'file')
export const hasRequiredFile = (spec) => spec.fields.some((f) => f.type === 'file' && f.required)
export const toggled = (list, id, on) => (on ? [...(list ?? []).filter((x) => x !== id), id] : (list ?? []).filter((x) => x !== id))

// The controls each step renders. An answer naming anything else shows in the alert at the top of its step, so an error is
// never counted on the stepper with nothing to read.
const PLACED = {
  1: /^(name|description|department|managers|starterGroups)$/,
  2: /^fields(\.\d+(\.(name|type|required|values)(\.\d+)?)?)?$/,
  3: /^lookups(\.\d+(\.(view|from|missingOk))?)?$/,
  4: /^rules(\.\d+(\.(reason|when)(\.\d+(\.\w+)?)?)?)?$/,
  5: /^(approvals(\.\d+(\.(name|group|groupFrom|decisions|onlyIf)(\.\w+)?)?)?|routing(\.default|\.cases(\.\d+(\.(value|reason|when)(\.\d+(\.\w+)?)?)?)?)?)$/,
  6: /^(ai(\.(criteria|normal|fields|context|attachment))?|document(\.(template|stepName))?)$/,
}
const pathOf = (e) => String(e.field ?? '').replace(/\[(\d+)\]/g, '.$1')
export const errorsOfStep = (errors, step) => errors.filter((e) => (PLACED[e.step] ? e.step : 1) === step)
export const countErrors = (errors, step) => errorsOfStep(errors, step).length
export const errorAt = (errors, path) => errors.filter((e) => pathOf(e) === path).map((e) => e.message).join('; ')
export const errorsUnder = (errors, prefix) => errors.filter((e) => pathOf(e).startsWith(`${prefix}.`)).map((e) => e.message)
export const unplacedErrors = (errors, step) => errorsOfStep(errors, step).filter((e) => !PLACED[step].test(pathOf(e)))
export function mergeErrors(...lists) {
  const seen = new Set()
  return lists.flat().filter((e) => {
    const id = `${e.step}|${e.field}|${e.message}`
    return !seen.has(id) && seen.add(id)
  })
}
// §6.2: yours or other is an error only while creating; an opened process is "yours" by definition.
export const keyStatusErrors = ({ creating, keyStatus, message }) => (creating && ['yours', 'other'].includes(keyStatus) ? [{ step: 1, field: 'name', message }] : [])
```

- [ ] **Step 5: Change the `test` script** in `app/package.json` to `node --test server/*.test.js web/src/*.test.js web/src/*/*.test.js web/src/*/*/*.test.js web/dev/*.test.js`.
- [ ] **Step 6: Run.** `cd app && npm test`. Expected: PASS, with the round-trip cases counted. A round-trip failure caused by `normalizeSpec` or `build` is an E1 bug: report it, do not change the expectation.
- [ ] **Step 7: Commit.** `git add app/package.json app/web/src/screens/designer/form-state.js app/web/src/screens/designer/form-state.test.js app/web/src/screens/designer/test-catalog.js && git commit -m "feat(designer): pure form state that keeps what the form has no control for"`

---

### Task 4: Errors carry their status, and a request form follows a new version

**Files:**
- Create: `app/web/src/api-error.js`, `app/web/src/assistance.test.js`
- Modify: `app/web/src/api.js`, `app/web/src/assistance.js`, `app/web/src/screens/NewRequest.vue`, `app/web/dev/api.mock.js`
- Test: `app/web/src/assistance.test.js`

**Interfaces:**
- Consumes: 409 from `POST /api/requests` and `POST /api/agent/preflight` with message "Quy trình vừa được cập nhật, hãy tải lại biểu mẫu" (§7.7). The `/processes` entries `{ id, key, fields: [{ id, type, name }] }`.
- Produces: `apiError(status, body) → Error` with `.status` and `.body`; `api()` throws it, so `e.message` works as before. `keepValues(values, oldFields, newFields) → { values, dropped: string[] }`. Mock `?staleForm=1`.

**Agent:** `worker-sonnet`: small, with the logic given.

First check `git grep -n keepValues app/web/src`: if E1 already did the `NewRequest.vue` part of §7.7, do only Steps 1 to 3 for `apiError` and report it.

- [ ] **Step 1: Write the failing test** `app/web/src/assistance.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keepValues } from './assistance.js'
import { apiError } from './api-error.js'

const f = (id, type = 'string', name = id) => ({ id, type, name })

test('a new version keeps values whose item still exists with the same type, and names what it dropped', () => {
  const { values, dropped } = keepValues({ a: 'x', b: '5', c: 'y', stray: 'z' }, [f('a'), f('b', 'long', 'Số'), f('c', 'string', 'Ghi chú')], [f('a'), f('b', 'string')])
  assert.deepEqual(values, { a: 'x' })
  assert.deepEqual(dropped, ['Số', 'Ghi chú'])
})

test('an item left empty is not reported as dropped', () => {
  assert.deepEqual(keepValues({ a: '' }, [f('a')], []).dropped, [])
})

test('an API error keeps the message, the status and the body', () => {
  const e = apiError(409, { message: 'Có bản mới', version: 7 })
  assert.deepEqual([e.message, e.status, e.body.version], ['Có bản mới', 409, 7])
  assert.equal(apiError(500, null).message, 'Lỗi 500')
})
```

- [ ] **Step 2: Run it.** `cd app && node --test web/src/assistance.test.js`. Expected: FAIL, `api-error.js` not found.
- [ ] **Step 3: Implement.** `app/web/src/api-error.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// The one error shape of the API client, shared with the mock: a screen may read `.status` and `.body` (a 409 names a newer version).
export const apiError = (status, body) => Object.assign(new Error(body?.message ?? `Lỗi ${status}`), { status, body })
```

In `api.js`, import it and replace the `if (!res.ok)` line with `if (!res.ok) throw apiError(res.status, await res.json().catch(() => null))`. Append to `assistance.js`:

```js
// §7.7: on a new version of a process, what was typed stays where the item still exists with the same type.
export function keepValues(values, oldFields, newFields) {
  const kept = {}
  const dropped = []
  for (const f of oldFields) {
    if (values[f.id] === undefined || values[f.id] === '') continue
    if (newFields.some((n) => n.id === f.id && n.type === f.type)) kept[f.id] = values[f.id]
    else dropped.push(f.name)
  }
  return { values: kept, dropped }
}
```

- [ ] **Step 4: Change `NewRequest.vue`.** Add `const notice = ref('')` and `import { nextTick } from 'vue'`; show `<UiAlert v-if="notice" class="mb-4">{{ notice }}</UiAlert>` above the form panel (import `UiAlert`); clear `notice` in `pick`. Replace the watch's first line so it compares id and adopts a new version without clearing:

```js
watch(() => [props.processKey, props.processes], ([key, list]) => {
  const found = list.find((p) => p.key === key)
  if (selected.value?.key === key) {
    if (found && found.id !== selected.value.id) adopt(found)
    return
  }
  if (found) pick(found)
  else selected.value = null
}, { immediate: true })

function adopt(fresh) {
  const { values: kept, dropped } = keepValues(values.value, selected.value.fields, fresh.fields)
  selected.value = fresh
  values.value = kept
  notice.value = dropped.length ? `Biểu mẫu vừa được cập nhật, các mục sau đã thay đổi nên cần điền lại: ${dropped.join(', ')}` : 'Biểu mẫu vừa được cập nhật. Những gì bạn đã điền vẫn còn.'
}

// A 409 reloads the list, and the watch above adopts the new version. The request is not resent: the person reads the
// form first. If the list still has the old id, the refusal shows as it is.
async function onStale(e, processId) {
  if (e.status !== 409) throw e
  await refresh()
  await nextTick()
  if (selected.value?.id === processId) throw e
}
```

`function adopt` is hoisted, so the immediate watch can use it. Import `keepValues` beside `mergeDraft`. In `checkDraft`, wrap the `api('/agent/preflight', …)` call and in `submit` the `api('/requests', …)` call: `try { … } catch (e) { await onStale(e, processId); return }`, with `const processId = selected.value.id` taken first.
- [ ] **Step 5: Mock it.** In `api.mock.js`: `import { apiError } from '../src/api-error.js'`, add `staleForm: false` to `state`, and before the `/agent/preflight` route: `if (params.has('staleForm') && !state.staleForm && ['/agent/preflight', '/requests'].includes(route)) { state.staleForm = true; throw apiError(409, { message: 'Quy trình vừa được cập nhật, hãy tải lại biểu mẫu' }) }`. On `GET /processes`, once `state.staleForm` is set, answer each process with `id: `${p.id}-moi`` and its last field removed.
- [ ] **Step 6: Run.** `cd app && npm test && npm run build`. Expected: PASS.
- [ ] **Step 7: Commit.** `git add app/web/src/api-error.js app/web/src/api.js app/web/src/assistance.js app/web/src/assistance.test.js app/web/src/screens/NewRequest.vue app/web/dev/api.mock.js && git commit -m "feat(web): API errors carry status, a request form follows a new process version"`

---

### Task 5: Designer shell, routes, administration entry, mock and parity

**Files:**
- Create: `app/web/src/screens/Designer.vue`, `app/web/src/screens/admin-health.js`, `app/web/src/screens/designer/step-props.js`, `app/web/src/screens/designer/ConditionRows.vue`, `app/web/src/screens/designer/Step1Info.vue`, `Step2Items.vue`, `Step3Sources.vue`, `Step4Rules.vue`, `Step5Approvals.vue`, `Step6AiDocument.vue` (stubs, same folder), `app/web/dev/builder-fixtures.js`
- Modify: `app/web/src/router.js`, `app/web/src/router.test.js`, `app/web/src/layout/nav.js`, `app/web/src/layout/nav.test.js`, `app/web/src/App.vue`, `app/web/src/screens/Admin.vue`, `app/web/dev/api.mock.js`, `app/web/dev/parity.test.js`
- Test: `app/web/src/screens/admin-health.test.js`, `app/web/src/screens/designer/shell.test.js`

**Interfaces:**
- Consumes: Tasks 1 to 4; `pages()` in `nav.js`; `t`, `T`; `normalizeSpec` (mock only); routes of the wire table above.
- Produces: routes `designer: 'thiet-ke'`, `designerOpen: 'thiet-ke/:key'`. `processHealth(row) → { tone, text }`. `stepProps` for `defineProps(stepProps)`: `{ spec: Object, catalog: Object, errors: Array, creating: Boolean, keyStatus: String, userRoles: Array }`; every step emits `update(nextSpec)` and `preview()`. `ConditionRows` props `spec`, `path` (`'rules.0.when'`), `variables`, `errors`, `prefix` (id prefix), emits `update(nextSpec)`. Mock `?slow=1` (answers in 1 s), `?stale=1` (a deploy on the current version answers 409).

**Agent:** `worker-opus`: it joins routes, the preview race and the mock to routes it has only as a contract.

- [ ] **Step 1: Write the failing tests.** In `router.test.js`:

```js
test('the designer routes', () => {
  assert.deepEqual(parseRoute('#/thiet-ke'), { name: 'designer', params: {}, query: {} })
  assert.deepEqual(parseRoute('#/thiet-ke/de-nghi-mua-sam'), { name: 'designerOpen', params: { key: 'de-nghi-mua-sam' }, query: {} })
  assert.equal(routeOf('designerOpen', { key: 'a' }), '#/thiet-ke/a')
})
```

In `nav.test.js` (add `pageOf` to the import if missing):

```js
test('the designer is a page of its own, lit and named under process administration', () => {
  for (const name of ['designer', 'designerOpen']) {
    const r = route(name, name === 'designerOpen' ? { key: 'a' } : {})
    assert.equal(pageOf(r), 'designer')
    assert.equal(itemOf(r), 'admin')
    assert.match(crumbOf(r), /^Quản lý \//)
  }
})
```

`app/web/src/screens/admin-health.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { processHealth } from './admin-health.js'

const health = (deadLetters, oldestReviewDays = null) => processHealth({ health: { deadLetters, oldestReviewDays } })

test('a failed read says không rõ, stuck jobs come first, and a review is marked only when older than 3 days', () => {
  assert.deepEqual(processHealth({ health: null }), { tone: 'neutral', text: 'Không rõ' })
  assert.deepEqual([health(2, 9).tone, health(0, 3).tone, health(0, null).tone, health(0, 4).tone], ['bad', 'good', 'good', 'wait'])
  assert.match(health(2, 9).text, /2 việc tự động bị kẹt/)
  assert.match(health(0, 4).text, /4 ngày/)
})
```

`app/web/src/screens/designer/shell.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { renderSfc } from '../../../dev/render-sfc.mjs'
import { emptySpec } from './form-state.js'

const GRAPH = { start: 's', nodes: [{ id: 's', kind: 'startEvent', name: '' }, { id: 'g', kind: 'exclusiveGateway', name: '' }, { id: 't', kind: 'boundaryEvent', name: '' }, { id: 'a', kind: 'userTask', name: 'Trưởng nhóm duyệt', review: true }],
  edges: [{ from: 's', to: 'g' }, { from: 'g', to: 'a' }, { from: 'a', to: 't' }] }
const words = readFileSync(new URL('../../../../examples/school-words.txt', import.meta.url), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
const here = new URL('./', import.meta.url)
const ownFiles = () => [...readdirSync(here).filter((f) => /\.(vue|js)$/.test(f) && !f.endsWith('.test.js')).map((f) => new URL(f, here)),
  ...['../Designer.vue', '../admin-health.js', '../../ui/FlowDiagram.vue', '../../ui/flow-layout.js', '../../ui/UiFormSteps.vue'].map((f) => new URL(f, here))]

test('the designer has no school wording and never says Trường', () => {
  for (const file of ownFiles()) {
    const text = readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /(?<!\p{L})trường(?!\p{L})/iu, `${file}: say "mục"`)
    for (const word of words) assert.doesNotMatch(text, new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'iu'), `${file}: ${word}`)
  }
})

test('the diagram frame scrolls by keyboard, marks the current step and repeats itself as text', async () => {
  const html = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, current: 'a', label: 'Sơ đồ' })
  assert.match(html, /tabindex="0"/)
  assert.match(html, /overflow-auto/)
  assert.match(html, /<polygon/)
  assert.match(html, /Hết giờ/)
  assert.match(html, /sr-only[\s\S]*Trưởng nhóm duyệt: đang ở bước này/)
  assert.doesNotMatch(html, />\s*(s|g|t)\s*</, 'no id is drawn')
})

test('condition rows offer the operators of the kind and tie errors to their row', async () => {
  const spec = { ...emptySpec(), rules: [{ when: [{ var: 'tien', op: '>', value: 5 }, { var: 'loai', op: '==', value: 'a' }], reason: 'R' }] }
  const variables = [{ id: 'tien', label: 'Số tiền', kind: 'number' }, { id: 'loai', label: 'Loại', kind: 'enum', values: [{ id: 'a', name: 'Thiết bị' }] }]
  const html = await renderSfc('screens/designer/ConditionRows.vue', { spec, path: 'rules.0.when', variables, prefix: 'r0', errors: [{ step: 4, field: 'rules.0.when.1.value', message: 'Giá trị không có trong danh sách' }] })
  assert.match(html, /lớn hơn/)
  assert.match(html, />\s*và\s*</)
  assert.match(html, /Thiết bị/)
  assert.match(html, /role="alert"[^>]*>[^<]*Giá trị không có trong danh sách/)
})
```

In `parity.test.js`, add `import * as B from './builder-fixtures.js'` and `import { normalizeSpec } from '../../server/spec-normalize.js'` at the top, `version: 1` to the fake `gw`'s `process-definitions?key=` row if it has none, and at the end:

```js
// The builder routes. A process whose BPMN embeds its spec opens in the form; the embedded text is written here, so this
// holds whether or not the bundled files embed one.
const MINIMAL = { specVersion: 1, name: 'Đề nghị thử', description: 'Mô tả', department: 'Hành chính', managers: ['ctsv'], starterGroups: ['nhan-vien'], lookups: [], rules: [],
  fields: [{ name: 'Nội dung', type: 'string', required: true }], approvals: [{ name: 'Trưởng nhóm duyệt', group: ['ctsv'], decisions: ['duyet', 'tu-choi'] }], document: { template: 'phieu-phe-duyet' } }
const escXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const embed = (xml, spec) => (xml.includes('https://dxos.local/spec') ? xml
  : xml.replace(/<process\b[^>]*>/, (open) => `${open}<extensionElements><dxos:spec xmlns:dxos="https://dxos.local/spec">${escXml(JSON.stringify(spec))}</dxos:spec></extensionElements>`))
const BUILDER = '/api/admin/builder'

test('the mock catalog and administration rows have the BFF shape', async () => {
  const [catalog, rows] = await realAll('admin', [`${BUILDER}/catalog`, '/api/admin/processes'])
  sameShape([catalog], [B.catalog()])
  sameShape([rows], [B.adminRows('admin')])
})

test('the mock preview has the BFF shape, valid and with errors', async () => {
  const [good, bad] = await realAll('admin', [[`${BUILDER}/preview`, { spec: MINIMAL }], [`${BUILDER}/preview`, { spec: { ...MINIMAL, name: '' } }]])
  assert.deepEqual(good.errors, [])
  assert.ok(good.graph)
  assert.equal(good.keyStatus, 'new')
  assert.ok(bad.errors.some((e) => e.step === 1 && e.field === 'name'))
  assert.equal(bad.graph, null)
  sameShape([good, bad], [B.previewAnswer(MINIMAL, 'admin'), B.previewAnswer({ ...MINIMAL, name: '' }, 'admin')])
})

test('renaming a refused name gets a new key', async () => {
  const app = await real(USER.admin)
  try {
    const named = (name) => app.get(`${BUILDER}/preview`, { spec: { ...MINIMAL, name } })
    const [one, two] = [await named('Đề nghị thử'), await named('Đề nghị khác')]
    assert.notEqual(one.spec.key, two.spec.key)
  } finally { await app.close() }
})

test('the mock spec answer has the BFF shape, opened in the form and view-only', async () => {
  const key = 'xac-nhan-sinh-vien'
  const saved = XML[key]
  const spec = JSON.parse(readFileSync(new URL(`../../processes/specs/${key}.json`, import.meta.url), 'utf8'))
  try {
    const [plain] = await realAll('admin', [`${BUILDER}/spec/${key}`])
    XML[key] = embed(saved, spec)
    const [open] = await realAll('admin', [`${BUILDER}/spec/${key}`])
    assert.ok(open.spec)
    assert.equal(open.viewOnlyReason, null)
    XML[key] = saved.replace(/https:\/\/dxos\.local\/spec/g, 'x').replace(/<\w+:spec[\s\S]*?<\/\w+:spec>/, '')
    const [none] = await realAll('admin', [`${BUILDER}/spec/${key}`])
    assert.equal(none.spec, null)
    sameShape([open, none, plain], [B.specAnswer('de-nghi-mua-sam'), B.specAnswer('de-nghi-chung')])
  } finally { XML[key] = saved }
})

test('the mock try answer has the BFF shape', async () => {
  const [answer] = await realAll('admin', [[`${BUILDER}/try`, { spec: MINIMAL, values: { title: 'Mua máy in' }, looked: {} }]])
  assert.deepEqual(answer.reasons, [])
  sameShape([answer], [B.tryAnswer({ spec: MINIMAL, values: { title: 'Mua máy in' }, looked: {} })])
})

test('a stale deploy answers 409 with the newer version, on both sides', async () => {
  const app = await real(USER.admin)
  try {
    const key = 'xac-nhan-sinh-vien'
    const spec = JSON.parse(readFileSync(new URL(`../../processes/specs/${key}.json`, import.meta.url), 'utf8'))
    const res = await app.inject(`${BUILDER}/deploy`, { spec, baseVersion: 0 })
    assert.equal(res.statusCode, 409, res.body)
    assert.equal(typeof res.json().version, 'number')
    sameShape([res.json()], [B.conflictBody(2)])
  } finally { await app.close() }
})

test('the mock specs are what normalizeSpec gives back, so the mock opens them as the BFF would', () => {
  for (const key of ['de-nghi-mua-sam', 'de-nghi-chi-phi']) assert.deepEqual(normalizeSpec(B.specAnswer(key).spec), B.specAnswer(key).spec)
})
```

(§11 asks the parity helper to gain a method and an expected status; `real().inject` already returns any status, so a 409 needs no change here, and E0's PUT test owns the rest. If E1 already added an administration-row or timeline assertion, keep it; a stub missing from the fake `gw` throws `Unexpected gateway request: <path>`: add that path to the fake, answering as Flowable or PostgREST would.)
- [ ] **Step 2: Run them.** `cd app && node --test web/src/router.test.js web/src/layout/nav.test.js web/src/screens/admin-health.test.js web/src/screens/designer/shell.test.js web/dev/parity.test.js`. Expected: FAIL (routes unknown, modules missing).
- [ ] **Step 3: Routes and navigation.** `router.js`: add to `ROUTES`, after `admin`, `designer: 'thiet-ke',` and `designerOpen: 'thiet-ke/:key',`. `nav.js`: in `pages()` add `designer: { title: \`Thiết kế ${t('quyTrinh')}\`, desc: \`Điền biểu mẫu 6 bước, chạy thử rồi triển khai ${t('quyTrinh')} mà không cần viết tệp.\`, icon: '✎' }`; `pageOf` maps `designerOpen` to `designer`; `itemOf` maps both to `admin`; the `crumbOf` list that yields `MANAGE` adds both. `App.vue`: import `Designer`; in `allowed`, `if (['designer', 'designerOpen'].includes(route.value.name)) return roles.includes('quan-tri-quy-trinh')`; below `<Admin …>` add the line below. The `key` makes each process a fresh form; there is no `KeepAlive`, since the autosave of Task 10 holds what was typed.

```vue
<Designer v-if="['designer', 'designerOpen'].includes(route.name) && allowed" :key="route.params.key ?? 'moi'" :process-key="route.params.key" :user-roles="roles" :username="user.username" :busy="busy" />
```

- [ ] **Step 4: Administration entry.** `app/web/src/screens/admin-health.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// §7.8 on the administration list: the only sign that a process left requests where nobody sees them.
export function processHealth({ health }) {
  if (!health) return { tone: 'neutral', text: 'Không rõ' }
  if (health.deadLetters > 0) return { tone: 'bad', text: `${health.deadLetters} việc tự động bị kẹt` }
  if (health.oldestReviewDays > 3) return { tone: 'wait', text: `Có việc chờ ${health.oldestReviewDays} ngày` }
  return { tone: 'good', text: 'Bình thường' }
}
```

`Admin.vue`: inject `NAVIGATE`. Add columns `{ key: 'health', label: 'Tình trạng' }` and `{ key: 'open', label: 'Mở', actions: true }`. Cell `health`: `<UiBadge :tone="processHealth(row).tone">{{ processHealth(row).text }}</UiBadge>`. Cell `open`: `<UiButton variant="link" @click="navigate('designerOpen', { key: row.key })">{{ row.hasSpec ? 'Mở trong trình thiết kế' : 'Chỉ xem' }}</UiButton>`. In the slot `actions` of the "…đã triển khai" panel: `<UiButton variant="primary" @click="navigate('designer')">Tạo {{ t('quyTrinh') }}</UiButton>`; the upload button becomes `secondary` (one primary per screen; the designer is the first path, §12). After an upload, `const stripped = ref('')` takes `result.specStripped ?? ''`, shown above the table as `<UiAlert v-if="stripped">Đã triển khai nhưng không giữ bản biểu mẫu: {{ stripped }}. {{ T('quyTrinh') }} này mở ở chế độ chỉ xem.</UiAlert>`.
- [ ] **Step 5: The shell.** `app/web/src/screens/Designer.vue`:

```vue
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process designer: six steps that edit one ProcessSpec through the pure functions of designer/form-state.js. The state
     is a shallowRef holding a plain object: edits return a new spec and nothing mutates in place. Normalization, ids and
     errors come from POST …/preview, never from server code, since web code does not import from app/server at run time. -->
<script setup>
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { api } from '../api.js'
import { NAVIGATE, RELOAD, RUN } from '../run.js'
import { t, T } from '../terms.js'
import { countErrors, defaultManager, emptySpec, formErrors, keyStatusErrors, loadSpec, mergeErrors, errorsOfStep, sameWire, setTop, toWire, unplacedErrors } from './designer/form-state.js'
import UiAlert from '../ui/UiAlert.vue'
import UiButton from '../ui/UiButton.vue'
import UiFormSteps from '../ui/UiFormSteps.vue'
import UiPanel from '../ui/UiPanel.vue'
import FlowDiagram from '../ui/FlowDiagram.vue'
import Step1Info from './designer/Step1Info.vue'
import Step2Items from './designer/Step2Items.vue'
import Step3Sources from './designer/Step3Sources.vue'
import Step4Rules from './designer/Step4Rules.vue'
import Step5Approvals from './designer/Step5Approvals.vue'
import Step6AiDocument from './designer/Step6AiDocument.vue'

const props = defineProps({ processKey: String, userRoles: { type: Array, required: true }, username: { type: String, required: true }, busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)

const STEPS = [Step1Info, Step2Items, Step3Sources, Step4Rules, Step5Approvals, Step6AiDocument]
const stepNames = () => ['Thông tin chung', 'Mục cần điền', 'Nguồn dữ liệu', 'Luật', 'Cấp duyệt', `AI và ${t('vanBan')}`]

const catalog = shallowRef(null)
const spec = shallowRef(null)
const baseVersion = ref(null)
const originalName = ref('')
const running = ref(0)
const viewOnly = ref('')
const graph = shallowRef(null)
const graphOld = ref(false)
const answered = shallowRef([])
const keyStatus = ref('new')
const previewFailed = ref(false)
const step = ref(1)
const showDiagram = ref(false)
let mounted = true
onBeforeUnmount(() => { mounted = false })

const creating = computed(() => baseVersion.value === null)
const errors = computed(() => (spec.value ? mergeErrors(answered.value, formErrors(spec.value), keyStatusErrors({ creating: creating.value, keyStatus: keyStatus.value, message: `Tên này trùng một ${t('quyTrinh')} đã có` })) : []))
const steps = computed(() => stepNames().map((name, i) => ({ id: String(i + 1), name, errors: countErrors(errors.value, i + 1) })))
const stepErrors = computed(() => errorsOfStep(errors.value, step.value))
const unplaced = computed(() => unplacedErrors(errors.value, step.value))

async function load() {
  catalog.value = await api('/admin/builder/catalog')
  if (!props.processKey) {
    const manager = defaultManager(props.userRoles, catalog.value.roles)
    spec.value = manager ? setTop(emptySpec(), { managers: [manager] }) : emptySpec()
    return
  }
  const answer = await api(`/admin/builder/spec/${encodeURIComponent(props.processKey)}`)
  graph.value = answer.graph
  running.value = answer.running
  baseVersion.value = answer.version
  if (!answer.spec) {
    viewOnly.value = answer.viewOnlyReason || `${T('quyTrinh')} này không mở được trong biểu mẫu.`
    return
  }
  spec.value = loadSpec(answer.spec)
  originalName.value = answer.spec.name
}
const reloadCatalog = () => api('/admin/builder/catalog').then((c) => { catalog.value = c }, () => {})
run('Đang mở…', load)
// "Làm mới" must not throw away what is being typed: only the catalog is read again.
watch(inject(RELOAD), reloadCatalog)

// A preview answers on step changes and when the name loses focus. Its spec replaces the state only if nothing was typed
// since it was sent; otherwise it is asked again, so generated ids always arrive and never overwrite a keystroke.
let asked = null
async function preview() {
  if (!spec.value) return
  const wire = toWire(spec.value, { creating: creating.value })
  if (asked && sameWire(asked, wire)) return
  asked = wire
  let answer
  try {
    answer = await api('/admin/builder/preview', { method: 'POST', body: { spec: wire } })
  } catch {
    asked = null
    if (mounted) previewFailed.value = true
    return
  }
  if (!mounted || asked !== wire) return
  previewFailed.value = false
  answered.value = answer.errors
  keyStatus.value = answer.keyStatus
  if (answer.graph) {
    graph.value = answer.graph
    graphOld.value = false
  } else graphOld.value = !!graph.value
  if (sameWire(toWire(spec.value, { creating: creating.value }), wire)) {
    spec.value = loadSpec(answer.spec)
    asked = toWire(spec.value, { creating: creating.value })
  } else {
    asked = null
    await preview()
  }
}
const update = (next) => { spec.value = next }
function selectStep(id) {
  step.value = Number(id)
  preview()
}
</script>
```

Its template, top to bottom. While `viewOnly`: `UiAlert` with the reason, `UiPanel` `Sơ đồ các bước` holding `FlowDiagram` (`direction="right"`) and its text list, `Về danh sách`; nothing else (§9.1). Else, with `spec && catalog`: `UiFormSteps` with `@select="selectStep"`; `UiAlert v-if="previewFailed"`: `Chưa kiểm tra được với máy chủ. Bản nháp vẫn còn, hệ thống sẽ kiểm tra lại khi bạn chuyển bước.`; then `<div class="grid items-start gap-4 lg:grid-cols-3">`. Its first cell, `lg:col-span-2`: `UiAlert tone="error"` listing `unplaced`; `<component :is="STEPS[step - 1]" :spec :catalog :errors="stepErrors" :creating :key-status="keyStatus" :user-roles="userRoles" @update="update" @preview="preview" />`; `Bước trước`, `Bước sau`. Its second, an `aside`: `UiButton class="lg:hidden" :aria-expanded` `Xem sơ đồ` toggling `showDiagram`, and `<div :class="showDiagram ? '' : 'hidden lg:block'">` with `FlowDiagram direction="down"`, the note `Sơ đồ của lần hợp lệ gần nhất` above it while `graphOld`, or `Điền xong các bước để xem sơ đồ` with no graph. Otherwise a `UiPanel`: `busy ? 'Đang mở…' : 'Không mở được trình thiết kế.'` and `Về danh sách`, so a refusal is not a dead end.

`app/web/src/screens/designer/step-props.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// The same props on every step, declared so that none falls through as an attribute on the step's root element.
export const stepProps = { spec: { type: Object, required: true }, catalog: { type: Object, required: true }, errors: { type: Array, default: () => [] }, creating: Boolean, keyStatus: String, userRoles: { type: Array, default: () => [] } }
```

Each of the six stubs is a `<script setup>` with `defineProps(stepProps)` and `defineEmits(['update', 'preview'])`, and a template of `<UiPanel title="…" />` with its step's name.
- [ ] **Step 6: `ConditionRows.vue`.** One row per condition in `at path`: `when = path.split('.').reduce((n, p) => n?.[p], spec)`. Controls in this order, all bound with `:value` and written on `change`, never per keystroke (a thousands separator must not reformat under the caret): a `select` of `varChoices(variables, when, j)` (a `gone` entry reads "(không còn dùng được)"; a placeholder `Chọn mục…`); a `select` of `opsFor(kind)` showing `OP_LABEL`, plus the current op if it is outside that list, so showing a row never changes it; a `select` "Giá trị" / "Mục khác" for the right side, offered only when another variable has the same kind; then the right side: for `Mục khác` a `select` of same-kind variables; for a value, `boolean` gives a `select` Có/Không, a variable with `values` a `select` of them, `number` a text input with `inputmode="numeric"`, others a text input. Writes through `conditionOnVar`, `conditionWithValue(c, parseValue(kind, raw))`, `conditionWithRef`, `setCondition(spec, path, j, next)`, and emits `update`. Between rows the text `và`. Button `Thêm điều kiện` (`addCondition`); `Bỏ điều kiện` per row (`removeCondition`), disabled while one row is left. Under a row, `errorsUnder(errors, `${path}.${j}`)` in `<p role="alert" class="text-small text-red-deep">`, and `errorAt(errors, path)` under the list. Ids: `` `${prefix}-${j}-var` `` and so on, each with a `<label class="sr-only">` (`Mục`, `So sánh`, `Giá trị`).
- [ ] **Step 7: The mock.** `app/web/dev/builder-fixtures.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// The designer's routes in the mock, with one process of each shape the form must show: the commonest company shape, one with
// routing, an escalation and a ledger the form only shows, and one view-only. Listed only for the administration page and the
// designer, so the overview's figures do not change.
import { normalizeSpec } from '../../server/spec-normalize.js'
import { SOURCES } from '../../server/test-sources.js'
import { adminProcesses, manages, roles } from './fixtures.js'

const DECISIONS = ['duyet', 'tu-choi', 'bo-sung']
const COMPANY = { specVersion: 1, key: 'de-nghi-mua-sam', name: 'Đề nghị mua sắm', description: 'Nhân viên đề nghị mua sắm, trưởng đơn vị duyệt.', department: 'Hành chính', nextFieldNo: 2, nextStepNo: 3, managers: ['ctsv'], starterGroups: ['nhan-vien'],
  fields: [{ id: 'title', name: 'Nội dung cần mua', type: 'string', required: true }], lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }],
  rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'Không tìm thấy thông tin của người gửi' }],
  approvals: [{ id: 'buoc1Review', name: 'Trưởng đơn vị duyệt', groupFrom: 'cb_nhom_truong_don_vi', decisions: DECISIONS, onlyIf: { var: 'cb_found', value: true }, escalateIf: { var: 'cb_found', value: false } }, { id: 'buoc2Review', name: 'Ban Giám đốc duyệt', group: ['ban-giam-doc'], decisions: DECISIONS }],
  document: { template: 'phieu-phe-duyet' } }
const LEDGER = { specVersion: 1, key: 'de-nghi-chi-phi', name: 'Đề nghị chi phí', description: 'Có định mức và chuyển cấp theo số tiền.', department: 'Tài chính', nextFieldNo: 3, nextStepNo: 3, managers: ['ctsv'], starterGroups: ['nhan-vien'],
  fields: [{ id: 'title', name: 'Nội dung chi', type: 'string', required: true }, { id: 'muc2', name: 'Số tiền', type: 'long', required: true }],
  lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }, { name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi' }],
  rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'Không tìm thấy thông tin của người gửi' }, { when: [{ var: 'dm_found', op: '==', value: false }], reason: 'Chưa có định mức năm nay' }],
  routing: { cases: [{ when: [{ var: 'cb_found', op: '==', value: false }], value: 'cap-cao', reason: 'Không xác định được nơi gửi' }, { when: [{ var: 'dm_con_lai', op: '<', ref: 'muc2' }], value: 'cap-cao', reason: 'Vượt định mức còn lại' }], default: 'thuong' },
  approvals: [{ id: 'buoc1Review', name: 'Người phụ trách trực tiếp của nơi gửi xem xét kỹ nội dung, số tiền và các chứng từ đi kèm trước khi chuyển', groupFrom: 'cb_nhom_truong_don_vi', decisions: DECISIONS, onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cap-cao' } }, { id: 'buoc2Review', name: 'Ban Giám đốc duyệt', group: ['ban-giam-doc'], decisions: DECISIONS }],
  document: { template: 'phieu-phe-duyet', ledger: { amount: 'muc2', unit: 'cb_don_vi' } } }
const SPECS = { [COMPANY.key]: COMPANY, [LEDGER.key]: LEDGER }
const row = (key, name, hasSpec, health) => ({ key, name, version: 4, deployedAt: new Date(Date.now() - 864e5).toISOString(), running: 3, managers: ['ctsv'], hasSpec, health })

export const catalog = () => ({ sources: Object.values(SOURCES), roles: roles(), templates: [{ code: 'phieu-xac-nhan-chung', label: 'Phiếu xác nhận' }, { code: 'phieu-phe-duyet', label: 'Phiếu phê duyệt' }] })

export function specAnswer(key) {
  if (SPECS[key]) return { spec: SPECS[key], viewOnlyReason: null, version: 4, running: 3, graph: graphOf(SPECS[key]) }
  return { spec: null, viewOnlyReason: 'Tệp này được viết tay, nên chỉ xem được sơ đồ.', version: 4, running: 3, graph: graphOf({ ...COMPANY, rules: [] }) }
}

export function previewAnswer(spec, who) {
  const normal = normalizeSpec(spec)
  const errors = errorsOf(normal)
  const taken = adminRows(who).some((r) => r.key === normal.key) ? 'yours' : normal.key === 'duyet-to-trinh' ? 'other' : 'new'
  return { spec: normal, errors, graph: errors.length ? null : graphOf(normal), keyStatus: taken }
}
export function tryAnswer({ spec, looked = {} }) {
  const normal = normalizeSpec(spec)
  const reasons = normal.rules.filter((r) => r.when.every((c) => 'value' in c && looked[c.var] === c.value)).map((r) => r.reason)
  return { reasons, capDuyet: normal.routing ? normal.routing.default : null, steps: normal.approvals.map((a) => ({ id: a.id, name: a.name, group: a.group?.[0] ?? a.groupFrom })), defaults: normal.lookups.flatMap((l) => (looked[`${l.name}_found`] === false ? [] : [`${l.name}_${l.column}`])) }
}
export const conflictBody = (version) => ({ message: 'Đã có phiên bản mới hơn', version })
export const adminRows = (who) => [
  ...adminProcesses(who).map((p) => ({ ...p, hasSpec: false, health: { deadLetters: 0, oldestReviewDays: null } })),
  ...(manages(who, ['ctsv']) ? [row(COMPANY.key, COMPANY.name, true, { deadLetters: 0, oldestReviewDays: 1 }), row(LEDGER.key, LEDGER.name, true, { deadLetters: 2, oldestReviewDays: 5 }), row('de-nghi-chung', 'Đề nghị chung', false, null)] : []),
]
```

Two private functions complete that file. `graphOf(spec)` answers the wire graph as a chain: `start` (startEvent), then `lookup`, `rule`, `route` (serviceTask) when the spec has them, `screen` (serviceTask) with an edge to `screenTimeout` (boundaryEvent) and from it to the first review; for each approval a `gw<i>` (exclusiveGateway) when it has `onlyIf`, then its userTask with `review: true` and an edge to `end-rejected` (endEvent); then `issue` (serviceTask, `issue: true`) and `end-approved`. Every node has all of `{ id, kind, name, review, supplement, issue }`. `errorsOf(spec)` is a small stand-in for the schema, since `app/server/spec.js` cannot load in the browser: blank `name` (step 1), no `managers` (1), neither `openToAll` nor `starterGroups` (1, `starterGroups`), no `fields` (2), a blank rule `reason` (4, `rules.<i>.reason`), no `approvals` (5), no `document.template` (6, `document.template`), each `{ step, field, message }` with a plain Vietnamese message.

In `api.mock.js`: `import * as B from './builder-fixtures.js'`; `const pause = () => new Promise((r) => setTimeout(r, params.has('slow') ? 1000 : 150))`; add `versions: {}` to `state`; change the `GET /admin/processes` answer to `list(B.adminRows(who))`; and before the final `throw`:

```js
if (route.startsWith('/admin/builder/') && !F.isAdmin(who)) throw apiError(403, { message: F.NOT_ADMIN })
if (get && route === '/admin/builder/catalog') return B.catalog()
if (get && route.startsWith('/admin/builder/spec/')) {
  const answer = B.specAnswer(decodeURIComponent(route.split('/')[4]))
  return { ...answer, version: state.versions[answer.spec?.key] ?? answer.version }
}
if (route === '/admin/builder/preview') return B.previewAnswer(body.spec, who)
if (route === '/admin/builder/try') return B.tryAnswer(body)
if (route === '/admin/builder/deploy') {
  const key = body.spec.key ?? B.previewAnswer(body.spec, who).spec.key
  const latest = state.versions[key] ?? (B.adminRows(who).some((r) => r.key === key) ? 4 : null)
  // ?stale=1: someone else deployed version 5 while this form was open.
  if (params.has('stale') && latest === 4) state.versions[key] = 5
  if ((state.versions[key] ?? latest) !== body.baseVersion) throw apiError(409, B.conflictBody(state.versions[key] ?? latest))
  return { key, version: (body.baseVersion ?? 0) + 1 }
}
```

- [ ] **Step 8: Run.** `cd app && npm test && npm run build`. Expected: PASS.
- [ ] **Step 9: Commit.** `git add` every file above, then `git commit -m "feat(designer): routes, shell with preview, administration entry, mock and parity"`

---

### Task 6: Steps 1 and 2

**Files:**
- Modify: `app/web/src/screens/designer/Step1Info.vue`, `app/web/src/screens/designer/Step2Items.vue`
- Test: `app/web/src/screens/designer/steps12.test.js`

**Interfaces:**
- Consumes: props `stepProps` (`spec`, `catalog: { sources, roles, templates }`, `errors`, `creating`, `keyStatus`, `userRoles`), emits `update(nextSpec)`, `preview()`. From `form-state.js`: `setTop(spec, patch)`, `startersMode(spec) → 'all'|'groups'|null`, `setOpenToAll(spec)`, `setStarterGroups(spec, groups)`, `roleChoices(roles)` (all but `quan-tri-quy-trinh`), `defaultManager(userRoles, roles) → code|null`, `GUIDE_URL`, `errorAt(errors, path) → string`, `errorsUnder(errors, prefix) → string[]`, `addField(spec)`, `patchField(spec, i, patch)`, `moveField(spec, i, delta)`, `removeField(spec, i)`, `setFieldType(spec, i, type)`, `typeLocked(field)`, `requiredLocked(field)`, `hasFileField(spec, except)`, `addChoice(spec, i)`, `patchChoice(spec, i, c, name)`, `removeChoice(spec, i, c)`. `UiField` with `error` and slot `attrs`.
- Produces: the two components; nothing else depends on their internals.

**Agent:** `worker-sonnet`: forms over functions that exist.

- [ ] **Step 1: Write the failing test** `app/web/src/screens/designer/steps12.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { emptySpec, GUIDE_URL } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const one = (over = {}, props = {}) => renderSfc('screens/designer/Step1Info.vue', { spec: { ...emptySpec(), ...over }, catalog: CATALOG, errors: [], creating: true, keyStatus: 'new', userRoles: ['hanh-chinh'], ...props })
const two = (fields, errors = []) => renderSfc('screens/designer/Step2Items.vue', { spec: { ...emptySpec(), fields }, catalog: CATALOG, errors })

test('step 1 asks who may send, with "Mọi người" as an explicit choice', async () => {
  const html = await one()
  for (const label of ['Tên quy trình', 'Mô tả', 'Phòng ban', 'Ai được gửi', 'Mọi người', 'Chỉ các nhóm sau', 'Nhóm quản lý']) assert.ok(html.includes(label), label)
  assert.doesNotMatch(tagWith(html, 'value="all"'), /checked/)
  assert.match(tagWith(await one({ openToAll: true }), 'value="all"'), /checked/)
})

test('the administrator role is never offered; with no eligible role the step says what to do and links the guide', async () => {
  assert.doesNotMatch(await one(), /Quản trị/)
  const html = await one({}, { userRoles: ['quan-tri-quy-trinh', 'nhan-vien'] })
  assert.match(html, /Tài khoản của bạn cần thêm một vai trò của đơn vị/)
  assert.ok(html.includes(GUIDE_URL))
  assert.doesNotMatch(await one(), /cần thêm một vai trò/)
})

test('an error on the name is tied to its control', async () => {
  const html = await one({}, { errors: [{ step: 1, field: 'name', message: 'Tên này trùng một quy trình đã có' }] })
  assert.match(html, /<input[^>]*aria-describedby="d-name-error"/)
  assert.match(html, /Tên này trùng/)
})

test('step 2: one card per item, the four kinds, "Mục" as the word, and what an empty step says', async () => {
  assert.match(await two([]), /Chưa có mục nào/)
  const html = await two([{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'muc2', name: 'Loại', type: 'enum', required: true, values: [{ id: 'c1', name: 'Thiết bị' }] }])
  for (const label of ['Tên mục', 'Kiểu', 'Chữ', 'Số', 'Lựa chọn', 'Tệp', 'Bắt buộc', 'Thêm mục', 'Các lựa chọn', 'Thêm lựa chọn', 'Thiết bị']) assert.ok(html.includes(label), label)
  assert.doesNotMatch(html, /trường/i)
})

test('the title card shows the 200-character limit and locks what the schema locks', async () => {
  const html = await two([{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'muc2', name: 'Khác', type: 'string', required: false }])
  assert.match(html, /tối đa 200 ký tự/)
  assert.match(tagWith(html, 'id="d-item-0-type"'), /disabled/)
  assert.match(tagWith(html, 'id="d-item-0-required"'), /disabled/)
  assert.doesNotMatch(tagWith(html, 'id="d-item-1-type"'), /disabled/)
})

test('a second file item is not offered, and the order buttons stop at the ends', async () => {
  const html = await two([{ id: 'attachment', name: 'Tệp', type: 'file', required: false }, { id: 'title', name: 'Nội dung', type: 'string', required: true }])
  assert.match(html, /<option[^>]*(value="file"[^>]*disabled|disabled[^>]*value="file")/)
  assert.match(tagWith(html, 'id="d-item-0-up"'), /disabled/)
  assert.match(tagWith(html, 'id="d-item-1-down"'), /disabled/)
})

```

- [ ] **Step 2: Run it.** `cd app && node --test web/src/screens/designer/steps12.test.js`. Expected: FAIL, stubs render none of the labels.
- [ ] **Step 3: Write `Step1Info.vue`.** `UiPanel` title `Thông tin chung`, a two-column `grid gap-4 md:grid-cols-2`. Every control is bound with `:value` and an `@input` emitting `update` with `setTop`; `@blur` on the name also emits `preview` (§7.4, not on each keystroke).
  - `UiField` id `d-name`, label `` `Tên ${t('quyTrinh')}` ``, required, wide, `:error="errorAt(errors, 'name')"`, input `maxlength="100"`, placeholder `Ví dụ: Đề nghị mua sắm`. Hint while creating and `keyStatus === 'new'` with a name: `Tên này dùng được.`; none otherwise. A name already used arrives as an error, through `errors`.
  - `d-description`, `Mô tả`, wide, `textarea` with `area`, `maxlength="300"`. `d-department`, `T('phongBan')`, `maxlength="80"`, placeholder `Ví dụ: Hành chính`.
  - `fieldset` with `legend` `Ai được gửi` and `errorAt(errors, 'starterGroups')`: radios named `d-starters`, value `all` label `Mọi người`, value `groups` label `Chỉ các nhóm sau`; neither is checked while `startersMode` is null. `groups` shows one checkbox per `roleChoices(catalog.roles)` with label `r.ten`, written by `setStarterGroups`, and choosing the radio itself writes `setStarterGroups(spec, [])`. Choosing `all` writes `setOpenToAll(spec)`. Keep the radio on `groups` while the list is empty with a local `ref` seeded from `startersMode`.
  - `fieldset` with `legend` `Nhóm quản lý`, `errorAt(errors, 'managers')`: one checkbox per `roleChoices(catalog.roles)`, value `r.ma`, label `r.ten`, written with `setTop(spec, { managers })`. A hint: `` `Nhóm này được sửa ${t('quyTrinh')} về sau.` ``.
  - If `!spec.managers.length && !defaultManager(userRoles, catalog.roles)`: `UiAlert` `` `Tài khoản của bạn cần thêm một vai trò của ${t('donVi')}.` `` then `<a :href="GUIDE_URL" target="_blank" rel="noopener" class="text-blue underline">Xem hướng dẫn</a>`.
- [ ] **Step 4: Write `Step2Items.vue`.** `UiPanel` title `Mục cần điền`, description `` `Những gì ${t('nguoiGui')} điền khi gửi ${t('deNghi')}.` ``. With no fields: `<p class="text-fog">Chưa có mục nào. Thêm mục đầu tiên, ví dụ "Nội dung cần xử lý".</p>` and `errorAt(errors, 'fields')` in `<p role="alert">`. One bordered card per `spec.fields` (`rounded-card border border-ash p-4`), `:key="i"`: every control is controlled, so an index key holds no stale state.
  - `d-item-${i}-name`, `Tên mục`, required, `errorAt(errors, `fields.${i}.name`)`, placeholder `Ví dụ: Nội dung cần xử lý`, writes `patchField`.
  - `d-item-${i}-type`, `Kiểu`, `select` with options `string` Chữ, `long` Số, `enum` Lựa chọn, `file` Tệp; `disabled` when `typeLocked(f)`; option `file` disabled when `hasFileField(spec, i)`; writes `setFieldType`. Hint on `long`: `Chỉ nhận số nguyên.`
  - Checkbox `d-item-${i}-required`, `Bắt buộc`, `disabled` when `requiredLocked(f)`, writes `patchField(spec, i, { required })`.
  - For `f.id === 'title'` a hint: `` `Mục này là tiêu đề hiện trong ${t('hopViec')}, tối đa 200 ký tự, nên luôn bắt buộc và không đổi kiểu.` ``. For `f.id === 'attachment'`: `Mục này giữ tệp đính kèm, nên không đổi kiểu.`
  - For `enum`: heading `Các lựa chọn`, one row per value with input (`d-item-${i}-choice-${c}`, sr-only label `Lựa chọn ${c + 1}`) written with `patchChoice`, `UiButton` link-danger `Bỏ` with `removeChoice`, then `Thêm lựa chọn` with `addChoice`; `errorAt(errors, `fields.${i}.values`)`.
  - `errorsUnder(errors, `fields.${i}`)` not already placed goes to `<p role="alert">` at the card's foot, filtered of `.name`.
  - Buttons `d-item-${i}-up` (aria-label `Chuyển mục này lên`, text `↑`, disabled at the top), `d-item-${i}-down` (`Chuyển mục này xuống`, `↓`, disabled at the end), `Xóa mục` link-danger with `removeField`. After a move, `nextTick` focuses the same button of the moved card, or the other arrow if that one is now disabled, so keyboard users stay with the card.
  - Foot: `UiButton` `Thêm mục` with `addField`.
- [ ] **Step 5: Run.** `cd app && npm test && npm run build`. Expected: PASS.
- [ ] **Step 6: Commit.** `git add app/web/src/screens/designer/Step1Info.vue app/web/src/screens/designer/Step2Items.vue app/web/src/screens/designer/steps12.test.js && git commit -m "feat(designer): step 1 general information and step 2 items"`

---

### Task 7: Steps 3 and 6

**Files:**
- Modify: `app/web/src/screens/designer/Step3Sources.vue`, `app/web/src/screens/designer/Step6AiDocument.vue`
- Test: `app/web/src/screens/designer/steps36.test.js`

**Interfaces:**
- Consumes: `stepProps`, emits `update`, `preview`. From `form-state.js`: `addLookup(spec, view, catalog)`, `patchLookup(spec, i, patch)`, `removeLookup(spec, i)`, `notFoundChoice(spec, i) → 'reason'|'skip'|null`, `notFoundRow(spec, i) → index`, `setNotFound(spec, i, choice, reason)`, `patchRule(spec, i, patch)`, `fromOptions(spec, i, catalog) → [{ value, kind, label }]`, `columnLabels(source) → string[]`, `GUIDE_URL`, `errorAt`, `errorsUnder`, `setAiOn(spec, on, remembered)`, `patchAi(spec, patch)`, `patchDocument(spec, patch)`, `listToLines(list)`, `linesToList(text)`, `aiFieldChoices(spec)`, `hasRequiredFile(spec)`, `toggled(list, id, on)`.
- Produces: the two components.

**Agent:** `worker-sonnet`: forms over functions that exist.

- [ ] **Step 1: Write the failing test** `app/web/src/screens/designer/steps36.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { emptySpec, GUIDE_URL } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const three = (over = {}) => renderSfc('screens/designer/Step3Sources.vue', { spec: { ...emptySpec(), ...over }, catalog: CATALOG, errors: [] })
const six = (over = {}, errors = []) => renderSfc('screens/designer/Step6AiDocument.vue', { spec: { ...emptySpec(), ...over }, catalog: CATALOG, errors })
const LOOKUP = { name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }

test('step 3 always says a process can be made without sources, and links the guide', async () => {
  const html = await three()
  assert.match(html, /không cần nguồn dữ liệu/)
  assert.ok(html.includes(GUIDE_URL))
  for (const name of ['Hồ sơ nhân viên', 'Định mức']) assert.ok(html.includes(name), name)
})

test('a chosen source shows every column reviewers will see, in registered order, and asks about not found', async () => {
  const html = await three({ lookups: [LOOKUP] })
  assert.match(html, /Người duyệt sẽ thấy: Mã, Họ tên, Nhóm duyệt/)
  for (const label of ['Tra theo', 'Người gửi', 'Không tìm thấy thì', 'Báo lý do', 'Bỏ qua']) assert.ok(html.includes(label), label)
})

test('a personal source offers no form item', async () => {
  const fields = [{ id: 'title', name: 'Nội dung cần xử lý', type: 'string', required: true }]
  assert.doesNotMatch((await three({ fields, lookups: [LOOKUP] })).split('Tra theo')[1], /Nội dung cần xử lý/)
  assert.match((await three({ fields, lookups: [{ ...LOOKUP, view: 'dinh_muc', column: 'don_vi' }] })).split('Tra theo')[1], /Nội dung cần xử lý/)
})

test('"Không tìm thấy thì" waits for the generated name, and "Báo lý do" shows the reason', async () => {
  const noName = await three({ lookups: [{ view: 'ho_so', column: 'ma', from: 'initiator' }] })
  assert.match(tagWith(noName, 'value="reason"'), /disabled/)
  const html = await three({ lookups: [LOOKUP], rules: [{ when: [{ var: 'hs_found', op: '==', value: false }], reason: 'Không có thông tin' }] })
  assert.match(html, /<input[^>]*value="Không có thông tin"/)
})

test('step 6: AI is off by default with only the switch; on shows every control and the hint to measure first', async () => {
  const off = await six()
  assert.match(off, /Dùng AI để sàng lọc/)
  assert.doesNotMatch(off, /Tiêu chí/)
  const html = await six({ fields: [{ id: 'title', name: 'Nội dung', type: 'string', required: true }], lookups: [LOOKUP], ai: { criteria: ['Thiếu nội dung'], fields: ['title'], context: [] } })
  for (const label of ['Tiêu chí cần lưu ý', 'Những điều bình thường', 'AI được đọc các mục', 'AI được đọc dữ liệu từ', 'Đọc cả tệp đính kèm', 'nên đo thử']) assert.ok(html.includes(label), label)
  assert.match(tagWith(html, 'value="attachment"'), /disabled/)
})

test('step 6: a template no longer available stays listed, so showing the step does not change it', async () => {
  const html = await six({ document: { template: 'mau-cu' } })
  assert.match(html, /Mẫu văn bản/)
  assert.match(html, /Phiếu phê duyệt/)
  assert.match(html, /<option[^>]*value="mau-cu"[^>]*>[^<]*không còn dùng được/)
  assert.match(await six({ document: { template: '' } }, [{ step: 6, field: 'document.template', message: 'Chọn mẫu' }]), /aria-describedby="d-template-error"/)
})
```

- [ ] **Step 2: Run it.** `cd app && node --test web/src/screens/designer/steps36.test.js`. Expected: FAIL.
- [ ] **Step 3: Write `Step3Sources.vue`.** `UiPanel` title `Nguồn dữ liệu`. At the top, always: `` `Có thể tạo ${t('quyTrinh')} không cần nguồn dữ liệu. Muốn thêm nguồn của riêng ${t('donVi')} thì làm theo ` `` and `<a :href="GUIDE_URL" target="_blank" rel="noopener" class="text-blue underline">hướng dẫn</a>`.
  - Adding: `UiField` `d-source-add`, `Thêm nguồn`, `select` with placeholder `Chọn nguồn…` and one option per `catalog.sources`: `s.nhan`, plus ` · ${s.phong_ban}` when set. Before it is added, the chosen source's columns show as `` `${T('nguoiDuyet')} sẽ thấy: ${columnLabels(source).join(', ')}` ``, since §13.4 says the form states this before choosing; then button `Thêm nguồn này`, which writes `addLookup` and emits `preview` at once, because the lookup's name, which the not-found row needs, comes from the server.
  - One card per lookup, titled by the source's `nhan` (a source no longer in the catalog reads `Nguồn không còn trong danh mục`), with the same `` `${T('nguoiDuyet')} sẽ thấy: …` `` line.
  - `d-lookup-${i}-from`, `Tra theo`, `select` of `fromOptions(spec, i, catalog)`: the `initiator` option's label is `T('nguoiGui')`, the rest their `label`; writes `patchLookup(spec, i, { from })`; `errorAt(errors, `lookups.${i}.from`)`.
  - `fieldset` legend `Không tìm thấy thì`, radios named `d-lookup-${i}-missing`: value `reason` label `Báo lý do`, value `skip` label `Bỏ qua`; checked from `notFoundChoice`; both `disabled` while the lookup has no `name` with the note `Đang chuẩn bị…`. `reason` writes `setNotFound(spec, i, 'reason', `Không tìm thấy dữ liệu: ${source.nhan}`)`; `skip` writes `setNotFound(spec, i, 'skip')`. With `reason` chosen and `notFoundRow >= 0`: input `d-lookup-${i}-reason`, label `Lý do`, `:value` from that rule, writes `patchRule` and shows `errorAt(errors, `rules.${row}.reason`)`.
  - `UiButton` link-danger `Bỏ nguồn này` with `removeLookup`. `errorsUnder(errors, `lookups.${i}`)` not placed go to `<p role="alert">` at the foot, and `errorAt(errors, 'lookups')` above the list.
- [ ] **Step 4: Write `Step6AiDocument.vue`.** Two `UiPanel`s.
  - `AI`: checkbox `d-ai`, `Dùng AI để sàng lọc`, unchecked while `!spec.ai`; hint `AI chỉ góp ý, không tự từ chối.` Writes `setAiOn(spec, on, remembered)`, where `remembered` is a local `shallowRef` holding the last `spec.ai` before turning off, so a slip of the switch loses nothing. While on:
    - `d-ai-criteria`, `Tiêu chí cần lưu ý (mỗi dòng một ý)`, required, `textarea` with `area`, shows `listToLines`, writes `patchAi(spec, { criteria: linesToList(text) })` on `change`. Hint: `` `Tiêu chí nên đo thử trên các ${t('hoSo')} mẫu trước khi dùng thật.` ``, so the string `nên đo thử` is present.
    - `d-ai-normal`, `Những điều bình thường, không cần báo (mỗi dòng một ý)`, the same way on `normal`.
    - `fieldset` `AI được đọc các mục`: one checkbox per `aiFieldChoices(spec)`, written with `toggled`; a field with no name yet reads `Mục chưa đặt tên`. `errorAt(errors, 'ai.fields')`.
    - `fieldset` `AI được đọc dữ liệu từ`: one checkbox per lookup with a `name`, label the source's `nhan`, on `ai.context`; none: `Chưa chọn nguồn nào ở bước 3.`
    - Checkbox value `attachment`, `Đọc cả tệp đính kèm`, on `ai.attachment`; disabled unless `hasRequiredFile(spec)`, with the hint `Cần một mục tệp bắt buộc ở bước 2.` Turning it off deletes the key through `patchAi` with `undefined`, which the JSON clone drops.
  - `` `Mẫu ${t('vanBan')}` ``: `d-template`, `` `Mẫu ${t('vanBan')}` ``, required, `select` from `catalog.templates` by `code` and `label`, placeholder `Chọn mẫu…`, with `<UiField v-slot="{ attrs }">` and `errorAt(errors, 'document.template')`. A `spec.document.template` outside the list is added as an option reading `${code} (không còn dùng được)`. `d-step-name`, `Tên bước cấp`, optional, placeholder `` `Ví dụ: Cấp ${t('vanBan')}` ``, writes `patchDocument(spec, { stepName })`, or removes it when blank by passing `undefined`.
- [ ] **Step 5: Run.** `cd app && npm test && npm run build`. Expected: PASS.
- [ ] **Step 6: Commit.** `git add app/web/src/screens/designer/Step3Sources.vue app/web/src/screens/designer/Step6AiDocument.vue app/web/src/screens/designer/steps36.test.js && git commit -m "feat(designer): step 3 data sources and step 6 AI and document"`

---

### Task 8: Step 4, rules

**Files:**
- Modify: `app/web/src/screens/designer/Step4Rules.vue`
- Test: `app/web/src/screens/designer/step4.test.js`

**Interfaces:**
- Consumes: `stepProps`, emits `update`. `ConditionRows` props `spec`, `path`, `variables`, `errors`, `prefix`, emits `update(nextSpec)`. From `form-state.js`: `variablesOf(spec, catalog, { initiator, found }) → [{ id, label, kind, values?, lookup? }]`, `conditionText(cond, variables) → string`, `addRule(spec)`, `patchRule(spec, i, patch)`, `removeRule(spec, i)`, `errorAt`.
- Produces: the component.

**Agent:** `worker-sonnet`: the condition row exists; this is the card around it.

- [ ] **Step 1: Write the failing test** `app/web/src/screens/designer/step4.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'
import { emptySpec } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const FIELDS = [{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'tien', name: 'Số tiền', type: 'long', required: true }]
const render = (rules, errors = []) => renderSfc('screens/designer/Step4Rules.vue', { spec: { ...emptySpec(), fields: FIELDS, rules }, catalog: CATALOG, errors })

test('no rules is allowed, and the step says so', async () => {
  const html = await render([])
  assert.match(html, /Chưa có luật nào/)
  assert.match(html, /Thêm luật/)
  assert.doesNotMatch(html, /role="alert"/)
})

test('a rule reads "Nếu … thì báo …", conditions joined by "và"', async () => {
  const html = await render([{ when: [{ var: 'tien', op: '>', value: 5 }, { var: 'title', op: '==', value: 'x' }], reason: 'Vượt mức' }])
  assert.match(html, /Nếu/)
  assert.match(html, /thì báo/)
  assert.match(html, />\s*và\s*</)
  assert.match(html, /<input[^>]*value="Vượt mức"/)
})

test('wide screens get a read-only table of the rules in words, with no id', async () => {
  const html = await render([{ when: [{ var: 'tien', op: '>', value: 5 }], reason: 'Vượt mức' }])
  assert.match(html, /<table[^>]*class="[^"]*hidden[^"]*lg:table/)
  assert.match(html, /<td[^>]*>Số tiền lớn hơn 5<\/td>/)
  assert.doesNotMatch(html.split('<table')[1], /tien/)
})

test('a reason error is tied to its control', async () => {
  const html = await render([{ when: [{ var: 'tien', op: '>', value: 5 }], reason: '' }], [{ step: 4, field: 'rules.0.reason', message: 'Hãy nêu lý do' }])
  assert.match(html, /<input[^>]*aria-describedby="d-rule-0-reason-error"/)
})
```

- [ ] **Step 2: Run it.** `cd app && node --test web/src/screens/designer/step4.test.js`. Expected: FAIL.
- [ ] **Step 3: Write `Step4Rules.vue`.** `UiPanel` title `Luật`, description `` `Khi ${t('deNghi')} khớp một luật, ${t('nguoiDuyet')} thấy lý do. Có thể không cần luật nào.` ``. `const variables = computed(() => variablesOf(props.spec, props.catalog, { initiator: T('nguoiGui'), found: 'có dữ liệu' }))`. With no rules: `<p class="text-fog">Chưa có luật nào.</p>`. One card per rule: the word `Nếu`, `<ConditionRows :spec :path="`rules.${i}.when`" :variables :errors :prefix="`d-rule-${i}`" @update="emit('update', $event)" />`, then `UiField` `d-rule-${i}-reason`, label `thì báo`, required, placeholder `Ví dụ: Số tiền vượt mức được duyệt`, with `errorAt(errors, `rules.${i}.reason`)` and `v-slot="{ attrs }"`, writing `patchRule`. `UiButton` link-danger `Bỏ luật này`. Foot: `Thêm luật` with `addRule`. A variable appears here only once it has an id, which the preview on entering this step brings; if a required item is still missing from the list, the note `Các mục mới sẽ có ở đây sau khi hệ thống kiểm tra xong.` shows while `spec.fields.some((f) => !f.id)`.

  Below the cards, the summary, shown from 1100 px only:

```vue
<table v-if="spec.rules.length" class="hidden w-full text-small lg:table">
  <thead><tr><th class="px-2 py-1.5 text-left font-medium text-fog">Điều kiện</th><th class="px-2 py-1.5 text-left font-medium text-fog">Lý do</th></tr></thead>
  <tbody>
    <tr v-for="(rule, i) in spec.rules" :key="i" class="border-t border-ash">
      <td class="px-2 py-1.5">{{ rule.when.map((c) => conditionText(c, variables)).join(' và ') }}</td>
      <td class="px-2 py-1.5">{{ rule.reason }}</td>
    </tr>
  </tbody>
</table>
```

- [ ] **Step 4: Run.** `cd app && npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit.** `git add app/web/src/screens/designer/Step4Rules.vue app/web/src/screens/designer/step4.test.js && git commit -m "feat(designer): step 4 rules as cards with a read-only table"`

---

### Task 9: Step 5, approvals, routing and the marked-column pattern

**Files:**
- Modify: `app/web/src/screens/designer/Step5Approvals.vue`
- Test: `app/web/src/screens/designer/step5.test.js`

**Interfaces:**
- Consumes: `stepProps`, emits `update`. `ConditionRows` as in Task 8. From `form-state.js`: `addApproval(spec)`, `patchApproval(spec, i, patch)`, `moveApproval(spec, i, delta)`, `removeApproval(spec, i)`, `setOffersSupplement(spec, i, on)`, `setOnlyIf(spec, i, cond|null)`, `onlyIfChoices(spec, catalog, { branch, initiator, found }) → [{ id, label, kind, values? }]`, `markedColumns(spec, catalog) → [{ id, label, lookup }]`, `markedPattern(approval) → { lookup, done }|null`, `isFallbackStep(spec, i)`, `setMarkedColumn(spec, i, column)`, `setDoneIsEnough(spec, i, on)`, `setFixedGroups(spec, i, groups)`, `setRoutingOn(spec, on)`, `addCase`, `patchCase(spec, i, patch)`, `moveCase`, `removeCase`, `setRoutingDefault(spec, value)`, `toBranchValue(raw)`, `variablesOf`, `conditionText`, `errorAt`, `errorsUnder`.
- Produces: the component.

**Agent:** `worker-opus`: the pattern's read-only and writable cases must not cross, and a slip strands a request with nobody to see it.

- [ ] **Step 1: Write the failing test** `app/web/src/screens/designer/step5.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { emptySpec, setMarkedColumn, setDoneIsEnough } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const LOOKUPS = [{ name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }]
const D = ['duyet', 'tu-choi', 'bo-sung']
const render = (over) => renderSfc('screens/designer/Step5Approvals.vue', { spec: { ...emptySpec(), lookups: LOOKUPS, ...over }, catalog: CATALOG, errors: over.errors ?? [] })
const staff = () => ({ ...emptySpec(), lookups: LOOKUPS, approvals: [{ id: 'buoc1Review', name: 'Trưởng đơn vị', group: [], decisions: D }, { id: 'buoc2Review', name: 'Ban Giám đốc', group: ['ban-giam-doc'], decisions: D }] })

test('each step has its name, groups, a marked column choice and "Yêu cầu bổ sung"', async () => {
  const html = await render({ approvals: staff().approvals })
  for (const label of ['Tên cấp duyệt', 'Nhóm cố định', 'Theo cột được đánh dấu', 'Cho phép Yêu cầu bổ sung', 'Thêm cấp duyệt']) assert.ok(html.includes(label), label)
  assert.match(tagWith(html, 'value="ban-giam-doc"'), /checked/)
})

test('the marked pattern shows its guard read-only, with the switch on and the next step labelled', async () => {
  const html = await render(setMarkedColumn(staff(), 0, 'hs_nhom_truong'))
  assert.match(html, /Chỉ chạy khi tìm thấy dữ liệu/)
  assert.match(html, /Duyệt xong là đủ/)
  assert.match(tagWith(html, 'id="d-step-0-done"'), /checked/)
  assert.match(html, /Khi không tìm thấy/)
  assert.doesNotMatch(html.split('id="d-step-1-')[0], /id="d-step-0-only"/, 'the pattern writes its own condition')
})

test('with the switch off the next step is not the fallback', async () => {
  const html = await render(setDoneIsEnough(setMarkedColumn(staff(), 0, 'hs_nhom_truong'), 0, false))
  assert.doesNotMatch(tagWith(html, 'id="d-step-0-done"'), /checked/)
  assert.doesNotMatch(html, /Khi không tìm thấy/)
})

test('no marked column to choose: the choice says where one comes from', async () => {
  const html = await render({ lookups: [], approvals: staff().approvals })
  assert.match(html, /Chọn một nguồn có cột nhóm duyệt ở bước 3/)
})

test('escalateIf and ledger written by hand show read-only in words, with no switch and no id', async () => {
  const html = await render({
    fields: [{ id: 'tien', name: 'Số tiền', type: 'long', required: true }],
    routing: { cases: [{ when: [{ var: 'hs_found', op: '==', value: false }], value: 'cao', reason: 'Lý do' }], default: 'thuong' },
    approvals: [{ id: 'aReview', name: 'A', groupFrom: 'hs_nhom_truong', decisions: D, onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cao' } }, { id: 'bReview', name: 'B', group: ['ban-giam-doc'], decisions: D }],
    document: { template: 'phieu-phe-duyet', ledger: { amount: 'tien', unit: 'hs_ten' } },
  })
  assert.match(html, /Sau khi duyệt, chỉ chuyển sang cấp sau khi nhánh là cao/)
  assert.match(html, /Cấp này chỉ chạy khi nhánh là thuong/)
  assert.match(html, /Sổ định mức: số tiền lấy từ Số tiền, đơn vị lấy từ Hồ sơ nhân viên: Họ tên/)
  assert.doesNotMatch(html, /id="d-step-0-done"/)
  assert.doesNotMatch(html, /escalateIf|ledger|capDuyet/)
})

test('routing cards are in order, with a default and the same conditions', async () => {
  const html = await render({ approvals: staff().approvals, routing: { cases: [{ when: [{ var: 'hs_found', op: '==', value: false }], value: 'cao', reason: 'Không rõ' }], default: 'thuong' } })
  for (const label of ['Chọn cấp duyệt theo điều kiện', 'thì đi nhánh', 'Vì', 'Còn lại đi nhánh', 'Thêm nhánh']) assert.ok(html.includes(label), label)
})

test('the last step never offers a condition unless it has one to remove', async () => {
  const plain = await render({ approvals: staff().approvals })
  assert.match(plain, /id="d-step-0-only"/)
  assert.doesNotMatch(plain, /id="d-step-1-only"/)
  const bad = await render({ approvals: [{ id: 'aReview', name: 'A', group: ['x'], decisions: D, onlyIf: { var: 'hs_found', value: true } }] })
  assert.match(bad, /Bỏ điều kiện này/)
})

test('errors of the pattern sit on the step that must change', async () => {
  const html = await render({ approvals: staff().approvals, errors: [{ step: 5, field: 'approvals.1.name', message: 'Cấp "Khi không tìm thấy" phải là cấp cuối cùng' }] })
  assert.match(html, /<input[^>]*aria-describedby="d-step-1-name-error"/)
})
```

- [ ] **Step 2: Run it.** `cd app && node --test web/src/screens/designer/step5.test.js`. Expected: FAIL.
- [ ] **Step 3: Write `Step5Approvals.vue`.** `labels = { branch: 'Nhánh', initiator: T('nguoiGui'), found: 'có dữ liệu' }`. `UiPanel` title `Cấp duyệt`, list `errorAt(errors, 'approvals')`. One card per approval at index `i`, last = `i === spec.approvals.length - 1`. The order below is the state machine; a branch not listed shows nothing:
  - `d-step-${i}-name`, `Tên cấp duyệt`, required, placeholder `Ví dụ: Trưởng nhóm duyệt`, `errorAt(errors, `approvals.${i}.name`)`, `patchApproval`. If `isFallbackStep(spec, i)`: `UiBadge` tone `info` `Khi không tìm thấy`, and the note `Cấp này chỉ chạy cho người không tìm thấy dữ liệu.`
  - `fieldset` legend `Ai duyệt`, radios named `d-step-${i}-who`: value `fixed` `Nhóm cố định`, value `marked` `Theo cột được đánh dấu`. Checked by `a.groupFrom ? 'marked' : 'fixed'`. `marked` is disabled when `markedColumns(spec, catalog)` is empty and the step has no `groupFrom`, with the note `Chọn một nguồn có cột nhóm duyệt ở bước 3.`
  - `fixed`: one checkbox per `roleChoices(catalog.roles)`, value `r.ma`, label `r.ten`, writes `setFixedGroups(spec, i, groups)`; `errorAt(errors, `approvals.${i}.group`)`. Choosing the radio writes `setFixedGroups(spec, i, [])`.
  - `marked`: `d-step-${i}-column`, `Cột`, `select` of `markedColumns`, placeholder `Chọn cột…`, writes `setMarkedColumn(spec, i, column)`; choosing the radio picks the first column the same way; a `groupFrom` outside the list stays as an option reading `(không còn dùng được)`. `errorAt(errors, `approvals.${i}.groupFrom`)` here.
  - Conditions, by `markedPattern(a)`:
    - pattern: read-only `Chỉ chạy khi tìm thấy dữ liệu.`, then checkbox `d-step-${i}-done`, `Duyệt xong là đủ`, `:checked="pattern.done"`, writes `setDoneIsEnough`, hint `Tắt thì cấp sau vẫn chạy cho mọi người sau cấp này.`
    - no pattern, has `groupFrom` and `onlyIf`: read-only `Cấp này chỉ chạy khi ${text(a.onlyIf)}.` No control, since it reads `capDuyet` by hand.
    - no pattern, has `group`, not last: `d-step-${i}-only`, `Cấp này chỉ chạy khi`, `select` of `Luôn chạy` (empty value) and `onlyIfChoices(spec, catalog, labels)`, then a second `select` of its `values` (for `boolean`: có → `true`, không → `false`; for `branch` the branch codes), or a text input for a column with no list, writing `setOnlyIf(spec, i, { var, value })`, with `parseValue` for numbers; `errorAt(errors, `approvals.${i}.onlyIf`)`.
    - last with `onlyIf` and no `groupFrom`: the read-only sentence, plus link-danger `Bỏ điều kiện này` with `setOnlyIf(spec, i, null)`. The schema refuses it, and otherwise nothing could fix it after a reorder.
  - `escalateIf` not of the pattern: read-only `Sau khi duyệt, chỉ chuyển sang cấp sau khi ${text(a.escalateIf)}.`
  - `text(c)`: for `capDuyet`, `nhánh là ${c.value}`; otherwise `conditionText({ var: c.var, op: '==', value: c.value }, variablesOf(spec, catalog, labels))`.
  - Checkbox `d-step-${i}-more`, `Cho phép Yêu cầu bổ sung`, checked by `a.decisions.includes('bo-sung')`, writes `setOffersSupplement`.
  - `↑` `↓` with aria-labels `Chuyển cấp này lên`/`xuống` and the same focus rule as Task 6, link-danger `Xóa cấp này`. `errorsUnder(errors, `approvals.${i}`)` not placed go to `<p role="alert">` at the foot.

  Foot of the list: `Thêm cấp duyệt`. Then, below it, read-only when `spec.document.ledger` exists: `` `Sổ định mức: số tiền lấy từ ${label(amount)}, ${t('donVi')} lấy từ ${label(unit)}.` ``, where `label` finds the variable in `variablesOf`, and the note `Không sửa được ở đây; phần này được giữ nguyên khi lưu.`

  A second `UiPanel` `Chọn cấp duyệt theo điều kiện`: checkbox `d-routing`, `Chọn cấp duyệt theo điều kiện`, writes `setRoutingOn`. While on: one card per case with the word `Nếu`, `ConditionRows` with `path="routing.cases.${i}.when"`, `prefix="d-case-${i}"`, then `d-case-${i}-value`, `thì đi nhánh`, a text input written on `change` through `patchCase(spec, i, { value: toBranchValue(text) })`, placeholder `Ví dụ: cap-cao`, and `d-case-${i}-reason`, `Vì`, written with `patchCase`; `↑`/`↓` (`moveCase`, order decides) and `Bỏ nhánh này`. `errorAt` on `routing.cases.${i}.value` and `.reason`. Then `Thêm nhánh` (`addCase`) and `d-routing-default`, `Còn lại đi nhánh`, required, the same conversion, `setRoutingDefault`, `errorAt(errors, 'routing.default')`.
- [ ] **Step 4: Run.** `cd app && npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit.** `git add app/web/src/screens/designer/Step5Approvals.vue app/web/src/screens/designer/step5.test.js && git commit -m "feat(designer): step 5 approvals, routing and the marked-column pattern"`

---

### Task 10: Chạy thử, Triển khai, autosave and the 409

**Files:**
- Create: `app/web/src/screens/designer/session.js`, `app/web/src/screens/designer/TryPanel.vue`, `app/web/src/screens/designer/DeployDialog.vue`
- Modify: `app/web/src/screens/Designer.vue`
- Test: `app/web/src/screens/designer/session.test.js`, `app/web/src/screens/designer/deploy-ui.test.js`

**Interfaces:**
- Consumes: from `form-state.js`, `parseValue`, `sameWire`, `variablesOf`, `toWire`, `countErrors`. `Designer.vue`'s `spec`, `baseVersion`, `originalName`, `running`, `errors`, `creating`, `preview`, `load`, `update`. `apiError` errors with `.status`, `.body`. `REFRESH` from `run.js`, `toast` from `ui/toast.js`.
- Produces: `draftKey(username, key)`, `readDraft(storage, key) → { spec, baseVersion }|null`, `restoreOffer(draft, server) → { draft, moved, from, to }|null`, `createAutosave({ storage, key, delay, timers, onFail }) → { schedule, flush, clear }`, `conflictFrom(error) → { version, message }|null`, `tryInputs(spec, catalog, labels)`, `emptyTry()`, `missingValues(inputs, state)`, `tryBody(wire, inputs, state)`, `defaultedLabels(answer, inputs)`.

**Agent:** `worker-opus`: draft, version and conflict state interact, and the failure mode is silently overwriting a colleague or losing a draft.

- [ ] **Step 1: Write the failing tests.** `app/web/src/screens/designer/session.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as X from './session.js'
import { CATALOG } from './test-catalog.js'

const memory = (initial = {}) => {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, v) }, removeItem: (k) => { data.delete(k) } }
}
const clock = () => {
  let fn = null
  return { setTimeout: (f) => { fn = f; return 1 }, clearTimeout: () => { fn = null }, fire: () => { const f = fn; fn = null; f?.() } }
}
const SPEC = { name: 'A' }

test('a damaged draft is dropped, not fatal', () => {
  assert.equal(X.draftKey('an.nv', undefined), 'dxos.thietKe.an.nv.moi')
  for (const bad of ['{not json', '{"spec":null,"baseVersion":1}', '{"baseVersion":1}', '"text"']) {
    const s = memory({ k: bad })
    assert.equal(X.readDraft(s, 'k'), null)
    assert.equal(s.data.has('k'), false)
  }
  assert.deepEqual(X.readDraft(memory({ k: JSON.stringify({ spec: SPEC, baseVersion: null }) }), 'k'), { spec: SPEC, baseVersion: null })
})

test('the offer: nothing to restore when equal to the server, and a warning when the server moved on', () => {
  assert.equal(X.restoreOffer(null, { spec: SPEC, version: 3 }), null)
  assert.equal(X.restoreOffer({ spec: SPEC, baseVersion: 3 }, { spec: SPEC, version: 3 }), null)
  assert.equal(X.restoreOffer({ spec: { name: 'B' }, baseVersion: 3 }, { spec: SPEC, version: 3 }).moved, false)
  const moved = X.restoreOffer({ spec: { name: 'B' }, baseVersion: 3 }, { spec: SPEC, version: 5 })
  assert.deepEqual([moved.moved, moved.from, moved.to, moved.draft.baseVersion], [true, 3, 5, 3])
  assert.equal(X.restoreOffer({ spec: { name: 'B' }, baseVersion: null }, null).moved, false)
})

test('autosave writes the last draft after the delay; flush writes at once, and nothing when nothing is pending', () => {
  const storage = memory()
  const timers = clock()
  const save = X.createAutosave({ storage, key: 'k', timers })
  save.flush()
  assert.equal(storage.data.size, 0)
  save.schedule({ spec: { name: 'A' }, baseVersion: 1 })
  save.schedule({ spec: { name: 'B' }, baseVersion: 1 })
  assert.equal(storage.data.size, 0)
  timers.fire()
  assert.equal(JSON.parse(storage.getItem('k')).spec.name, 'B')
  save.schedule({ spec: { name: 'C' }, baseVersion: 1 })
  save.flush()
  assert.equal(JSON.parse(storage.getItem('k')).spec.name, 'C')
})

test('after a deploy no timer or flush can bring the draft back', () => {
  const storage = memory({ k: 'old' })
  const timers = clock()
  const save = X.createAutosave({ storage, key: 'k', timers })
  save.schedule({ spec: SPEC, baseVersion: 1 })
  save.clear()
  timers.fire()
  save.schedule({ spec: SPEC, baseVersion: 1 })
  save.flush()
  assert.equal(storage.data.has('k'), false)
})

test('a full or blocked storage is reported, not thrown; only a 409 is a conflict', () => {
  let failed = 0
  const save = X.createAutosave({ storage: { ...memory(), setItem: () => { throw new Error('quota') } }, key: 'k', timers: clock(), onFail: () => { failed++ } })
  save.schedule({ spec: SPEC, baseVersion: 1 })
  save.flush()
  assert.equal(failed, 1)
  assert.deepEqual(X.conflictFrom(Object.assign(new Error('Có bản mới'), { status: 409, body: { version: 7 } })), { version: 7, message: 'Có bản mới' })
  assert.equal(X.conflictFrom(Object.assign(new Error('x'), { status: 403 })), null)
})

test('Chạy thử: values typed by kind, a key sent only for a non-personal source, blanks block, defaults read as labels', () => {
  const spec = { fields: [{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'tien', name: 'Số tiền', type: 'long', required: true }], lookups: [{ name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }, { name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'hs_ma' }] }
  const inputs = X.tryInputs(spec, CATALOG)
  assert.deepEqual(inputs.lookups.map((l) => [l.name, l.ownRecord, l.keyable]), [['hs', true, false], ['dm', false, true]])
  const state = { ...X.emptyTry(), values: { title: 'A', tien: '50.000' }, columns: { dm_con_lai: '9', hs_ten: '' }, found: { hs: false }, readKeys: { hs: 'nguoi-khac', dm: 'hanh-chinh' } }
  const body = X.tryBody({ key: 'k' }, inputs, state)
  assert.deepEqual([body.values, body.looked, body.readKeys, 'useOwnRecord' in body], [{ title: 'A', tien: 50000 }, { hs_found: false, dm_found: true, dm_con_lai: 9 }, { dm: 'hanh-chinh' }, false])
  assert.equal(X.tryBody({}, inputs, { ...state, useOwnRecord: true }).useOwnRecord, true)
  assert.deepEqual(X.missingValues(inputs, { ...X.emptyTry(), values: { title: ' ' } }), ['Nội dung', 'Số tiền'])
  assert.deepEqual(X.defaultedLabels({ defaults: ['dm_con_lai', 'khong_co'] }, inputs), ['Định mức: Còn lại'])
})
```

`app/web/src/screens/designer/deploy-ui.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'
import { CATALOG } from './test-catalog.js'

// UiDialog teleports, which leaves no text in a server render, so `inline` renders the dialog's body alone.
const dialog = (props) => renderSfc('screens/designer/DeployDialog.vue', { inline: true, open: true, running: 0, renamed: false, overwrites: null, error: '', ...props })

test('the confirm screen says how many requests keep the old process, and names a rename and the version overwritten', async () => {
  assert.match(await dialog({ running: 12 }), /12 hồ sơ đang chạy giữ quy trình cũ/)
  assert.doesNotMatch(await dialog({ running: 0 }), /đang chạy giữ/)
  assert.match(await dialog({ renamed: true }), /trang kiểm tra văn bản sẽ hiện tên mới/)
  assert.match(await dialog({ overwrites: 7 }), /thay thế phiên bản 7/)
})

test('Chạy thử: a personal source offers no typed key, a non-personal one offers the real read', async () => {
  const spec = { fields: [{ id: 'title', name: 'Nội dung', type: 'string', required: true }], lookups: [{ name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }, { name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }] }
  const html = await renderSfc('screens/designer/TryPanel.vue', { spec, catalog: CATALOG, creating: false, errorCount: 0 })
  assert.match(html, /Dùng hồ sơ của tôi/)
  assert.equal(html.match(/Đọc dữ liệu thật/g).length, 1)
  assert.match(html.split('Định mức').at(-1), /Đọc dữ liệu thật/)
})

test('Chạy thử waits while errors remain', async () => {
  const html = await renderSfc('screens/designer/TryPanel.vue', { spec: { fields: [], lookups: [] }, catalog: CATALOG, creating: false, errorCount: 2 })
  assert.match(html, /Sửa hết lỗi rồi mới chạy thử được/)
  assert.match(html, /<button[^>]*disabled[^>]*>\s*Chạy thử/)
})
```

- [ ] **Step 2: Run them.** `cd app && node --test web/src/screens/designer/session.test.js web/src/screens/designer/deploy-ui.test.js`. Expected: FAIL, modules missing.
- [ ] **Step 3: Write `session.js`:**

```js
// SPDX-License-Identifier: Apache-2.0
// The designer's session rules, pure: the autosaved draft, the offer to restore it, the 409 of a deploy and what "Chạy thử"
// sends. Storage and timers are passed in, so a test holds them.
import { parseValue, sameWire, variablesOf } from './form-state.js'

export const draftKey = (username, key) => `dxos.thietKe.${username}.${key ?? 'moi'}`

// A draft another version of the app wrote, or a damaged one, must not stop the screen from opening.
export function readDraft(storage, key) {
  let draft = null
  try {
    draft = JSON.parse(storage.getItem(key))
  } catch { /* handled below */ }
  if (draft && typeof draft.spec === 'object' && draft.spec && 'baseVersion' in draft) return draft
  try { storage.removeItem(key) } catch { /* nothing more to do */ }
  return null
}

// What to ask when a draft exists: null when there is nothing to restore (no draft, or it equals what the server has).
export function restoreOffer(draft, server) {
  if (!draft) return null
  if (server && draft.baseVersion === server.version && sameWire(draft.spec, server.spec)) return null
  return { draft, moved: !!server && draft.baseVersion !== server.version, from: draft.baseVersion, to: server?.version ?? null }
}

// Debounced writes. clear() is final: it cancels a pending write and refuses later ones, so a deploy that succeeded cannot
// have its deleted draft written back by a timer, or by the flush on leaving the page.
export function createAutosave({ storage, key, delay = 800, timers = globalThis, onFail = () => {} }) {
  let pending = null
  let timer = null
  let stopped = false
  const write = () => {
    timers.clearTimeout(timer)
    timer = null
    if (!pending || stopped) return
    const draft = pending
    pending = null
    try {
      storage.setItem(key, JSON.stringify(draft))
    } catch {
      onFail()
    }
  }
  return {
    schedule(draft) {
      if (stopped) return
      pending = draft
      timers.clearTimeout(timer)
      timer = timers.setTimeout(write, delay)
    },
    flush: write,
    clear() {
      stopped = true
      pending = null
      timers.clearTimeout(timer)
      try { storage.removeItem(key) } catch { /* the next opening offers it again */ }
    },
  }
}

// §9.3: a 409 keeps the draft and names the newer version. Anything else is an ordinary refusal.
export const conflictFrom = (error) => (error?.status === 409 ? { version: error.body?.version ?? null, message: error.message } : null)

// ---- Chạy thử
export function tryInputs(spec, catalog, labels = {}) {
  const variables = variablesOf(spec, catalog, labels)
  const lookups = spec.lookups.filter((l) => l.name).map((l) => {
    const source = catalog.sources.find((s) => s.view === l.view)
    return {
      name: l.name,
      label: source?.nhan ?? l.view,
      ownRecord: l.from === 'initiator',
      keyable: source?.ca_nhan === false,
      columns: variables.filter((v) => v.lookup === l.name && !v.id.endsWith('_found')),
    }
  })
  return { fields: variables.filter((v) => !v.lookup && v.id !== 'initiator'), lookups }
}
export const emptyTry = () => ({ values: {}, found: {}, columns: {}, useOwnRecord: false, readKeys: {} })
export const missingValues = (inputs, state) => inputs.fields.filter((f) => !String(state.values[f.id] ?? '').trim()).map((f) => f.label)
// The body of POST …/try. Only a key typed beside a non-personal source is sent: a personal source is never read by a typed
// key (§7.6), and the server enforces that too.
export function tryBody(wire, inputs, state) {
  const values = Object.fromEntries(inputs.fields.map((f) => [f.id, parseValue(f.kind, state.values[f.id])]))
  const looked = {}
  const readKeys = {}
  for (const l of inputs.lookups) {
    const found = state.found[l.name] ?? true
    looked[`${l.name}_found`] = found
    if (found) for (const c of l.columns) if (state.columns[c.id] !== undefined && state.columns[c.id] !== '') looked[c.id] = parseValue(c.kind, state.columns[c.id])
    if (l.keyable && String(state.readKeys[l.name] ?? '').trim()) readKeys[l.name] = state.readKeys[l.name]
  }
  return { spec: wire, values, looked, ...(state.useOwnRecord && { useOwnRecord: true }), ...(Object.keys(readKeys).length && { readKeys }) }
}
// The answer names columns by variable; a person reads their labels. The form never shows an id.
export function defaultedLabels(answer, inputs) {
  const all = inputs.lookups.flatMap((l) => l.columns)
  return (answer.defaults ?? []).map((id) => all.find((c) => c.id === id)?.label ?? '').filter(Boolean)
}
```

- [ ] **Step 4: Write `DeployDialog.vue`.** Props `open`, `running: Number`, `renamed: Boolean`, `overwrites: Number|null`, `error: String`, `busy: Boolean`, `inline: Boolean` (test only: renders the body without `UiDialog`, because a teleport leaves no text in a server render). Emits `close`, `confirm`. Body lines, in a local `<template>` used in both modes: `running > 0`: `` `${running} ${t('hoSo')} đang chạy giữ ${t('quyTrinh')} cũ.` ``; `renamed`: `` `Đổi tên: trang kiểm tra ${t('vanBan')} sẽ hiện tên mới; ${t('vanBan')} đã cấp giữ nguyên.` ``; `overwrites !== null`: `Bản này sẽ thay thế phiên bản ${overwrites} mà người khác vừa triển khai.`; always: `Hệ thống kiểm tra lần cuối rồi triển khai.`; `error`: `<UiAlert tone="error">`. In `UiDialog`: title `` `Triển khai ${t('quyTrinh')}` ``, `confirm-label="Triển khai"`, `:busy`.
- [ ] **Step 5: Write `TryPanel.vue`.** Props `spec`, `catalog`, `creating`, `errorCount`. Local `state = ref(emptyTry())`, `answer = shallowRef(null)`, `failure = ref('')`. `inputs = computed(() => tryInputs(spec, catalog, { initiator: T('nguoiGui'), found: 'có dữ liệu' }))`. `UiPanel` title `Chạy thử`, description `` `Không gửi ${t('deNghi')} thật, AI không chạy.` ``.
  - One `UiField` per `inputs.fields`, id `d-try-${f.id}`, label `f.label`, required; a `select` when it has `values`, else a text input.
  - One block per `inputs.lookups`, heading `l.label`: radios `Tìm thấy` (default) / `Không tìm thấy` on `state.found[l.name]`. While found, one input per `l.columns`, label `c.label`, optional, with the hint `Để trống thì dùng giá trị mặc định.` on the first, and `select`s as above. If `l.keyable`: `d-try-key-${l.name}`, label `Mã để tra`, and `UiButton` `Đọc dữ liệu thật`, which fills `state.readKeys[l.name]` and runs the call; a `keyable` block is the only place a key can be typed, so a personal source has no such field.
  - If any lookup has `ownRecord`: checkbox `` `Dùng ${t('hoSo')} của tôi` `` on `state.useOwnRecord`, with the hint `Chỉ đọc đúng dữ liệu của chính bạn.`
  - `UiButton` `Chạy thử` (secondary), disabled when `errorCount > 0`, with `Sửa hết lỗi rồi mới chạy thử được.` beside it. A blank required value gives `Hãy điền: ${missingValues(...).join(', ')}` without calling. The call: `api('/admin/builder/try', { method: 'POST', body: tryBody(toWire(spec, { creating }), inputs, state) })` inside `try/catch` that sets `failure`, shown in `UiAlert tone="error"`, not the shared error, so the form stays usable; a 429 reads as its message.
  - The answer, in `aria-live="polite"`: `answer.reasons.length` ? `` `${T('nguoiDuyet')} sẽ thấy các lý do:` `` with a list : `Không có lý do nào được báo.`; `Các bước sẽ đi qua:` as an `ol` of `steps[].name`; `Dùng giá trị mặc định cho: ${defaultedLabels(answer, inputs).join(', ')}` when any; always `Khi có dữ liệu mới lúc kiểm tra lại, đường đi có thể khác.`
- [ ] **Step 6: Wire `Designer.vue`.** Add imports: `REFRESH` from `../run.js`, `toast` from `../ui/toast.js`, what is used here from `session.js`, `TryPanel`, `DeployDialog`. Then:

```js
const refresh = inject(REFRESH)
const key = draftKey(props.username, props.processKey)
const saveFailed = ref(false)
const offer = shallowRef(null)
const conflict = shallowRef(null)
const overwrites = ref(null)
const confirming = ref(false)
const deployError = ref('')
const makeAutosave = () => createAutosave({ storage: localStorage, key, onFail: () => { saveFailed.value = true } })
let autosave = makeAutosave()

// Only an edit writes a draft: opening a process and leaving must not leave an offer to restore behind.
const update = (next) => {
  spec.value = next
  autosave.schedule({ spec: next, baseVersion: baseVersion.value })
}
const leave = () => autosave.flush()
addEventListener('pagehide', leave)
onBeforeUnmount(() => {
  removeEventListener('pagehide', leave)
  leave()
})

async function open() {
  await load()
  if (viewOnly.value) return
  offer.value = restoreOffer(readDraft(localStorage, key), props.processKey ? { spec: spec.value, version: baseVersion.value } : null)
  if (!offer.value && props.processKey) localStorage.removeItem(key)
}
function restore() {
  spec.value = loadSpec(offer.value.draft.spec)
  baseVersion.value = offer.value.draft.baseVersion
  offer.value = null
  preview()
}
function discard() {
  localStorage.removeItem(key)
  offer.value = null
}

// Deploy is blocked while any error remains; the check runs on what is on screen now, not on the last step change.
async function askDeploy() {
  await preview()
  if (previewFailed.value) return
  const firstBad = steps.value.findIndex((s) => s.errors)
  if (firstBad >= 0) step.value = firstBad + 1
  else confirming.value = true
}
const deploy = () => run('Đang triển khai…', async () => {
  deployError.value = ''
  try {
    const answer = await api('/admin/builder/deploy', { method: 'POST', body: { spec: toWire(spec.value, { creating: creating.value }), baseVersion: baseVersion.value } })
    autosave.clear()
    confirming.value = false
    toast({ title: `Đã triển khai ${spec.value.name}`, message: answer.version ? `Phiên bản ${answer.version}` : '' })
    await refresh()
    navigate('admin')
  } catch (e) {
    const found = conflictFrom(e)
    if (found) {
      conflict.value = found
      confirming.value = false
    } else deployError.value = e.message
  }
})
// §9.3: "Giữ bản của tôi" takes the newer version as the base and asks again, naming what it overwrites.
function keepMine() {
  baseVersion.value = conflict.value.version
  overwrites.value = conflict.value.version
  conflict.value = null
  autosave.schedule({ spec: spec.value, baseVersion: baseVersion.value })
  confirming.value = true
}
// "Mở bản mới" discards the draft. A process being created moves to the address of the one that now exists.
async function openNewer() {
  const existing = spec.value.key
  autosave.clear()
  conflict.value = null
  if (!props.processKey) return navigate('designerOpen', { key: existing })
  autosave = makeAutosave()
  overwrites.value = null
  asked = null
  await run('Đang mở…', load)
}
```

Remove the old `const update` and change `run('Đang mở…', load)` at setup to `run('Đang mở…', open)`. In the template, before the form template branch, while `offer`: a `UiPanel` title `Có bản nháp chưa triển khai`, with `offer.moved` adding `UiAlert`: `Phiên bản trên máy chủ đã đổi từ ${offer.from} sang ${offer.to}. Khôi phục thì khi triển khai hệ thống sẽ hỏi lại.`, buttons `Khôi phục bản nháp` (`restore`) and `Bỏ bản nháp` (`discard`). The form's `v-else-if` also requires `!offer`. Above the steps: `UiAlert v-if="saveFailed"`: `Trình duyệt không lưu được bản nháp. Đừng đóng trang trước khi triển khai.`; while `conflict`: `<UiAlert tone="error">Đã có phiên bản {{ conflict.version }} mới hơn. Bản của bạn vẫn còn đây.</UiAlert>` with `Mở bản mới` (`openNewer`) and `Giữ bản của tôi` (`keepMine`). Below the step buttons: `<TryPanel :spec :catalog :creating :error-count="errors.length" />`, and `<UiButton variant="primary" :disabled="!!busy || errors.length > 0 || previewFailed" @click="askDeploy">Triển khai</UiButton>` with the note `` `Còn ${errors.length} lỗi, xem số trên các bước.` `` while disabled. Then `<DeployDialog :open="confirming" :running="running" :renamed="!creating && spec.name !== originalName" :overwrites="overwrites" :error="deployError" :busy="!!busy" @close="confirming = false" @confirm="deploy" />`. `running` is 0 for a new process.

`errors.length > 0` keeps the button disabled, so `askDeploy` is reached only with a clean last answer; it still previews, since typing after that answer is what it must catch.
- [ ] **Step 7: Run.** `cd app && npm test && npm run build`. Expected: PASS. On the mock, `?as=admin&stale=1#/thiet-ke/de-nghi-mua-sam`: Triển khai, confirm, `Giữ bản của tôi`, the dialog names version 5, confirm, toast. Reload `?as=admin#/thiet-ke` after typing a name: the offer shows.
- [ ] **Step 8: Commit.** `git add app/web/src/screens/designer/session.js app/web/src/screens/designer/session.test.js app/web/src/screens/designer/deploy-ui.test.js app/web/src/screens/designer/TryPanel.vue app/web/src/screens/designer/DeployDialog.vue app/web/src/screens/Designer.vue && git commit -m "feat(designer): try, deploy with the version check, autosave and restore"`

---

### Task 11: Real-stack run, screen checks, gallery and documents

**Files:**
- Modify: `scripts/e2e-ui.mjs`, `app/web/dev/shots.mjs`, `app/web/dev/Gallery.vue`, `docs/design/he-thong-giao-dien.md`, `docs/guides/them-quy-trinh.md`, `README.md`, `CHANGELOG.md`, `docs/architecture.md`
- Test: `scripts/e2e-ui.mjs` and `app/web/dev/shots.mjs` are the tests.

**Interfaces:**
- Consumes: the labels fixed in Tasks 5 to 10; mock `?slow=1`, `?stale=1`, `?staleForm=1`; `USERS`, `routeOf`. Real stack: `export COMPOSE_PROJECT_NAME=dxose2e` from the repository root, app on 8000; demo accounts `qt.quytrinh` (holds `ctsv` and `quan-tri-quy-trinh`) and `canbo.ctsv`.
- Produces: nothing other tasks read.

**Agent:** `worker-sonnet`: scripted checks and documents from fixed labels.

- [ ] **Step 1: Add the failing checks to `shots.mjs`.** In `SCREENS`, add `designer: (as) => (USERS[as].realm_access.roles.includes('quan-tri-quy-trinh') ? ['designer'] : null), designerOpen: (as) => (as === 'admin' ? ['designerOpen', { key: 'de-nghi-chi-phi' }] : null),`. Add both to `NEW_SCREENS`, and in the 820 loop guard the target: `const target = targetOf(id, as); if (target && await go(page, `?as=${as}`, target)) await noSideScroll(…)`. Add before the main `try`, and call it inside as `if (want('designer')) await designerChecks(browser)`:

```js
async function designerChecks(browser) {
  const stepButton = (page, name) => page.getByRole('navigation', { name: 'Các bước của biểu mẫu' }).getByRole('button', { name })
  const NAME = 'Tên quy trình'
  let page = await open(browser, `?as=admin${routeOf('designer')}`, 1440)
  await page.getByLabel(NAME).fill('Đề nghị thử lại')
  await page.waitForTimeout(1000)
  await page.reload()
  await settle(page)
  await page.getByRole('button', { name: 'Khôi phục bản nháp' }).click()
  await settle(page)
  report((await page.getByLabel(NAME).inputValue()) === 'Đề nghị thử lại', 'Thiết kế: tải lại trang vẫn khôi phục được bản nháp')
  await page.getByRole('button', { name: 'Làm mới' }).click()
  await settle(page)
  report((await page.getByLabel(NAME).inputValue()) === 'Đề nghị thử lại', 'Thiết kế: Làm mới không mất bản đang sửa')
  await page.close()

  // The mock answers in 1 s here: this keystroke lands while the preview of the step change is on its way.
  page = await open(browser, `?as=admin&slow=1${routeOf('designer')}`, 1440)
  await page.waitForTimeout(2500)
  await stepButton(page, /Mục cần điền/).click()
  await page.getByRole('button', { name: 'Thêm mục' }).click()
  await page.getByLabel('Tên mục').fill('Nội dung cần xử lý')
  await page.waitForTimeout(2500)
  report((await page.getByLabel('Tên mục').inputValue()) === 'Nội dung cần xử lý', 'Thiết kế: gõ khi đang chờ máy chủ không mất chữ')
  await page.close()

  page = await open(browser, `?as=admin&stale=1${routeOf('designerOpen', { key: 'de-nghi-mua-sam' })}`, 1440)
  await page.getByLabel(NAME).fill('Đề nghị mua sắm mới')
  await page.getByRole('button', { name: 'Triển khai', exact: true }).click()
  await settle(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Triển khai' }).click()
  await settle(page)
  report((await page.getByLabel(NAME).inputValue()) === 'Đề nghị mua sắm mới', 'Thiết kế: 409 giữ nguyên bản đang sửa')
  await page.getByRole('button', { name: 'Giữ bản của tôi' }).click()
  await settle(page)
  report(await page.getByRole('dialog').getByText('thay thế phiên bản 5').isVisible(), 'Thiết kế: xác nhận nêu phiên bản bị thay thế')
  await page.keyboard.press('Escape')
  await settle(page)
  report(!(await page.getByRole('dialog').count()), 'Thiết kế: Esc đóng hộp thoại xác nhận')
  await page.close()

  page = await open(browser, `?as=admin${routeOf('designerOpen', { key: 'de-nghi-chi-phi' })}`, 1440)
  await stepButton(page, /Cấp duyệt/).click()
  await settle(page)
  report(await page.getByText(/Sổ định mức/).isVisible(), 'Thiết kế: sổ định mức hiện chỉ đọc')
  report(await page.getByText(/Sau khi duyệt, chỉ chuyển/).isVisible(), 'Thiết kế: chuyển cấp viết tay hiện chỉ đọc')
  await stepButton(page, /Thông tin chung/).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await settle(page)
  report((await stepButton(page, /Mục cần điền/).getAttribute('aria-current')) === 'step', 'Thiết kế: bàn phím chuyển được bước')
  await page.close()

  page = await open(browser, `?as=admin${routeOf('designerOpen', { key: 'de-nghi-chi-phi' })}`, 390)
  const diagram = page.locator('[role="group"][tabindex="0"]')
  report(!(await diagram.isVisible()), 'Thiết kế 390: sơ đồ ẩn sau nút')
  await page.getByRole('button', { name: 'Xem sơ đồ' }).click()
  await settle(page)
  report(await diagram.isVisible(), 'Thiết kế 390: "Xem sơ đồ" mở sơ đồ')
  await noSideScroll(page, 'Thiết kế 390, tên bước rất dài')
  await page.close()

  page = await open(browser, `?as=admin${routeOf('designerOpen', { key: 'de-nghi-chung' })}`, 1440)
  report((await stepButton(page, /Luật/).count()) === 0 && await page.getByText('chỉ xem được sơ đồ').isVisible(), 'Thiết kế: mở chỉ xem thì chỉ có sơ đồ và lý do')
  await page.close()

  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  report(await go(page, '?as=lead', ['settings']), 'lead mở được Cài đặt')
  report(!(await go(page, '?as=sv', ['settings'])), 'sv bị chuyển khỏi Cài đặt')
  report(!(await go(page, '?as=sv', ['designer'])), 'sv bị chuyển khỏi Thiết kế')
  await page.close()

  page = await open(browser, `?as=sv&staleForm=1${routeOf('start', { key: startable('sv')[0].key })}`, 1440)
  await page.getByRole('button', { name: 'Kiểm tra trước khi gửi' }).click()
  await settle(page)
  report(await page.getByText('Biểu mẫu vừa được cập nhật').isVisible(), 'Đề nghị: phiên bản mới giữ biểu mẫu và báo lại')
  await page.close()
}
```

- [ ] **Step 2: Run it.** Mock: `cd app && node_modules/.bin/vite --mode mock`. In another shell from `app/`: `NODE_PATH=~/.npm/_npx/e41f203b7505f1fb/node_modules node --require <scratch>/patch.cjs web/dev/shots.mjs designer designerOpen admin track`. Expected: `Tất cả kiểm tra đạt`. A `FAIL` here is a defect in Tasks 5 to 10: fix it there before going on. Read the pictures at 1440, 820 and 390 for `designer`, `designerOpen`, `admin`, `track`.
- [ ] **Step 3: Add the real run to `scripts/e2e-ui.mjs`.** After the accounts loop, before `browser.close()`:

```js
// §11: the minimal process, created through the real interface and run to a paper. A new name on each run keeps the script safe
// to rerun on the same volume.
async function designAndRun() {
  const stamp = Date.now()
  const asUser = async (user) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' })).newPage()
    await signIn(page, user)
    await settle(page)
    return page
  }
  const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h }, hash); await page.waitForTimeout(300); await settle(page) }
  const step = async (page, label) => { await page.getByRole('navigation', { name: 'Các bước của biểu mẫu' }).getByRole('button', { name: label }).click(); await settle(page) }
  const rowOf = (page) => page.locator('tr, li', { hasText: `Kiểm thử ${stamp}` })
  const until = async (ask) => { for (let i = 0; i < 60; i++) { if (await ask()) return true; await new Promise((r) => setTimeout(r, 2000)) } return false }
  const admin = await asUser('qt.quytrinh')
  await go(admin, '#/thiet-ke')
  await admin.getByLabel('Tên quy trình').fill(`Đề nghị kiểm thử ${stamp}`)
  await admin.getByLabel('Mọi người').check()
  await step(admin, /Mục cần điền/)
  await admin.getByRole('button', { name: 'Thêm mục' }).click()
  await admin.getByLabel('Tên mục').fill('Nội dung cần xử lý')
  await step(admin, /Cấp duyệt/)
  await admin.getByRole('button', { name: 'Thêm cấp duyệt' }).click()
  await admin.getByLabel('Tên cấp duyệt').fill('Nhóm phụ trách duyệt')
  await admin.locator('input[type="checkbox"][value="ctsv"]').first().check()
  await step(admin, /AI và văn bản/)
  await admin.getByLabel('Mẫu văn bản').selectOption('phieu-phe-duyet')
  await step(admin, /Thông tin chung/)
  check('designer: no error left on the minimal process', !(await admin.getByText(/\d+ lỗi/).count()))
  await admin.getByRole('button', { name: 'Triển khai', exact: true }).click()
  await admin.getByRole('dialog').getByRole('button', { name: 'Triển khai' }).click()
  await admin.waitForFunction(() => location.hash === '#/quan-ly', null, { timeout: 60_000 })
  await settle(admin)
  const key = (await admin.locator('tr, li', { hasText: `Đề nghị kiểm thử ${stamp}` }).first().locator('.font-mono').innerText()).trim()
  check('designer: the new process is listed under its generated key', /^[a-z][a-z0-9-]*$/.test(key), key)
  await go(admin, `#/quy-trinh/${key}`)
  await admin.getByLabel('Nội dung cần xử lý').fill(`Kiểm thử ${stamp}`)
  await admin.getByRole('button', { name: 'Gửi đề nghị' }).click()
  await admin.waitForFunction(() => location.hash === '#/de-nghi', null, { timeout: 60_000 })
  const reviewer = await asUser('canbo.ctsv')
  const reached = await until(async () => { await go(reviewer, '#/viec'); await reviewer.getByRole('button', { name: 'Làm mới' }).click(); await settle(reviewer); return (await rowOf(reviewer).count()) > 0 })
  check('designer: the request reached its reviewer', reached)
  await rowOf(reviewer).getByRole('button', { name: 'Mở', exact: true }).first().click()
  await settle(reviewer)
  await reviewer.getByLabel('Quyết định').selectOption('duyet')
  await reviewer.getByRole('button', { name: 'Xác nhận' }).click()
  const issued = await until(async () => { await go(admin, '#/de-nghi'); await admin.getByRole('button', { name: 'Làm mới' }).click(); await settle(admin); return /Đã duyệt/.test(await rowOf(admin).first().innerText().catch(() => '')) })
  check('designer: the request ends approved, with a paper', issued)
}
if (!ONLY) await designAndRun()
```

- [ ] **Step 4: Run it on the real stack.** From the repository root: `export COMPOSE_PROJECT_NAME=dxose2e`, stack up, app on 8000, after `scripts/e2e.sh`. Then `NODE_PATH=~/.npm/_npx/e41f203b7505f1fb/node_modules node --require <scratch>/patch.cjs scripts/e2e-ui.mjs`. Expected: `All UI checks passed`.
- [ ] **Step 5: Gallery and design system.** `Gallery.vue`: import `UiFormSteps`, `FlowDiagram`; add sections `Bước của biểu mẫu (UiFormSteps)` with steps carrying 0 and 2 errors, `Sơ đồ (FlowDiagram)` with a six-node graph marked current at the first review and one back edge, and in the `UiField` section one field with `error="Hãy đặt tên"` bound through `v-slot="{ attrs }"`. In `docs/design/he-thong-giao-dien.md`, component table, add (Vietnamese, as the document is):

```markdown
| `UiFormSteps` | `steps` (`{ id, name, errors }`), `current`; phát `select` | Các bước của một biểu mẫu dài, đi lại tự do (trình thiết kế). Mỗi bước là một nút có `aria-current="step"`, số lỗi ghi bằng chữ ("2 lỗi"). Dưới 760px là một hàng cuộn trong khung của nó. Khác `UiStepper`, vốn chỉ để đọc. |
| `FlowDiagram` | `graph`, `current`, `direction` (`down`, `right`), `label` | Sơ đồ một quy trình, SVG viết tay từ `flow-layout.js`: 160px mỗi bước, 120px mỗi nút trong một lớp. Khung `tabindex=0` cuộn trong chính nó, bước hiện tại có vòng xanh và chấm, một danh sách chữ ẩn nói cùng nội dung cho trình đọc màn hình. |
```

and to the `UiField` row: `error`, the slot prop `attrs` (bind on the control: `aria-invalid`, `aria-describedby`).
- [ ] **Step 6: Documents (§12), the designer's part only.** Keep what E0 and E1 wrote; add what is missing.
  - `README.md`: a section on the designer: how to open it (Quản lý quy trình → Tạo quy trình), the six steps, Chạy thử, Triển khai; and the limits of §13 that concern it, items 3, 4, 8 and 12, if E1 did not list them.
  - `docs/guides/them-quy-trinh.md`: the designer first, upload as the advanced path, with the "Chỉ xem" case and what `specStripped` means.
  - `docs/architecture.md`: the form's state is the spec; preview as the only normalizer; no import from `app/server`; `flow-layout.js`.
  - Direction §8 and §13.1 point to this design, and part A §5.6 states the budget failure path: `git grep` first and add only if E1 did not.
  - `CHANGELOG.md`: designer, process diagram on the request page, stuck indicators on the list, a form that follows a new version.
- [ ] **Step 7: Final run.** `cd app && npm test && npm run build`, and `reuse lint` if installed. Expected: PASS.
- [ ] **Step 8: Commit.** Two commits. `git add scripts/e2e-ui.mjs app/web/dev/shots.mjs && git commit -m "test(designer): create and run a process through the real interface, screen checks on the mock"`, then `git add app/web/dev/Gallery.vue docs/design/he-thong-giao-dien.md docs/guides/them-quy-trinh.md README.md CHANGELOG.md docs/architecture.md && git commit -m "docs(designer): gallery, design system, guide, readme, architecture, changelog"`

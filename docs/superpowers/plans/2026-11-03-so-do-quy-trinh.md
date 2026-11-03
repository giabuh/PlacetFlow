# Readable Process Diagrams Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every process diagram readable: labelled branches, the timer folded into its step, auto steps grouped (with a detail toggle), and an orthogonal spine layout with rejection ends under their approver and loop-backs above.

**Architecture:** The server adds edge labels and timer data to the graph wire shape, and the builder names flows and gateways. A new pure `simplifyGraph` folds timers, unnamed gateways, auto chains and the supplement step. A rewritten pure `layoutGraph` places the spine and routes orthogonal edges. `FlowDiagram.vue` draws the result.

**Tech Stack:** Node 22 ESM, `node:test`, Vue 3 SFC, Tailwind tokens, @xmldom/xmldom.

**Spec:** `docs/superpowers/specs/2026-11-03-so-do-quy-trinh-design.md`

## Global Constraints

- No new dependency.
- User-facing copy is exactly as written here: `Duyệt`, `Từ chối`, `Bổ sung`, `Có`, `Không`, `Đã cấp`, `Cấp lỗi`, `Cần chuyển cấp?`, `Cần <approval name>?`, `Hệ thống kiểm tra`, `Bổ sung → người gửi sửa lại`, `Hết giờ`, `tối đa <n> phút|giờ|giây`, `Chi tiết các bước tự động`.
- Wording must suit any organization: no school words outside the demo data.
- Layout and simplification are pure and deterministic: the same input gives a deep-equal output, and the input is never mutated.
- Run tests from `app/`: `node --test <file>`; full suite: `npm test`.
- Commit messages are a single line with no body and no Co-Authored-By. Stage only your own files, by explicit path. Unrelated files in the tree (README.md, docs/guides/*, scripts/e2e-*) are not yours; never stage them.
- Spec clarification (decided by the main session): when `FlowDiagram` has no toggle (`toggle: false`), it simplifies with `detail: true`. #4's requester graph has no auto steps, and its supplement node must stay visible (spec 1c).
- Spec clarification: `simplifyGraph` lives in a new file `web/src/ui/flow-simplify.js` rather than in `flow-layout.js`, so Tasks 3 and 4 don't edit the same file.

## Review Focus

1. **Odd uploaded BPMN** (no none-start event so `start` is null, nodes unreachable from start, a gateway-only cycle): `layoutGraph` must not throw, and every node is placed. Test in Task 4.
2. **A shared end reached from several spine nodes, and from off-spine nodes**: the copy ids are unique (the Vue `v-for` keys), and `stepList` reports the original end. Test in Task 4.
3. **A timer that goes somewhere other than the host's normal exit**: a `Hết giờ` edge is kept. Test in Task 3.
4. **`current` pointing at a node folded away** (a group member, a folded gateway, a boundary event, or an id not in the graph): it highlights the group or the host, or nothing, without crashing. Test in Task 3 (`resolve`) and Task 5.
5. **Processes deployed before this change** (no flow names): branch labels come from the condition fallback. Test in Task 2 using the hand-written fixture `tt`.

---

### Task 1: Builder names flows and gateways; regenerate bundled processes

Agent: `worker-sonnet`. The names are mechanical and fully specified.

**Files:**
- Modify: `app/server/builder.js` (`gateway`, `flow`, `flowXml`)
- Modify (regenerated): `app/processes/*.bpmn20.xml` via `node scripts/build-bundled.mjs`
- Test: `app/server/builder.test.js`

**Interfaces:**
- Produces: BPMN with `name` on the flows and gateways listed in spec §1a. No ids or conditions change.

- [ ] **Step 1: Write the failing test** `builder names branches and system gateways` in `builder.test.js`. Build the "Duyệt tờ trình" spec (`app/processes/specs/duyet-to-trinh.json` through `normalizeSpec`, with `SOURCES` from `test-sources.js`), parse it, and assert:
  - name by flow id: `approvedTp`→`Duyệt`, `rejectedTp`→`Từ chối`, `moreTp`→`Bổ sung`, `enterTp`→`Có`, `skipTp`→`Không`, `escalateTp`→`Có`, `issueAfterTp`→`Không`, `issuedOk`→`Đã cấp`, `notIssued`→`Cấp lỗi`;
  - `issueAfterBgd` (last approval, which goes straight to `issue`) has no name;
  - `gwEntryTp` is named `Cần Trưởng phòng duyệt?` and `gwAfterTp` is named `Cần chuyển cấp?`;
  - `gwDecisionTp` and `gwIssued` have no `name` attribute;
  - `toLookup` and `resubmit` have no `name`.
- [ ] **Step 2:** Run `node --test server/builder.test.js`. Expected: FAIL on the first name.
- [ ] **Step 3: Implement.** Give `flow(id, from, to, cond, name)` and `gateway(id, fallback, name)` an optional trailing `name`, written as an escaped ` name="…"` only when it is set. Pass the names at the call sites in `flowXml`. `issueAfter${S}` gets `Không` only when it leaves `gwAfter${S}` (the escalate branch), never from the recheck of the last approval.
- [ ] **Step 4:** Run `node scripts/build-bundled.mjs` from the repo root, then `node scripts/compare-bundled.mjs`. If compare fails only on the new `name` attributes, make it ignore `name` on `sequenceFlow` and `exclusiveGateway`, in the same way it already ignores service-task names. Any other difference is a bug: stop and report it.
- [ ] **Step 5:** Run `npm test` (from `app/`). Expected: all pass. Fix fixtures or parity expectations that pin the exact builder bytes.
- [ ] **Step 6: Commit** `app/server/builder.js app/server/builder.test.js app/processes/*.bpmn20.xml` (and `scripts/compare-bundled.mjs` if changed): `feat(builder): name branches and system gateways`.

### Task 2: Graph wire shape carries labels and timers; requester graph keeps supplement

Agent: `worker-sonnet`. Small, pure changes to `progress.js`.

**Files:**
- Modify: `app/server/progress.js` (`flowGraph`, `graphJson`, `requesterGraph`)
- Test: `app/server/progress.test.js` (update the two tests at lines ~158–180, then add)

**Interfaces:**
- Produces the wire shape the client tasks rely on:
  - node: `{ id, kind, name, review, supplement, issue }`, plus `attachedTo: string` and `duration?: string` on `boundaryEvent` only;
  - edge: `{ from, to, label?: string }`. `label` is omitted when empty.
- `flowGraph` keeps its Maps. Store labels as `next: Map<id, string[]>` (unchanged) plus a new `labels: Map<'from>to', string>`. `planSteps` and `preview.js` must keep working unchanged.

- [ ] **Step 1: Update and write the tests.**
  - Replace `graphJson holds … with no condition text` with `graphJson carries branch labels and timers`. On `tt` (hand-written, no names), check fallback labels: the edge `gwDecisionTp→recheckLookup` is labelled `Duyệt`, `→end-rejected` is `Từ chối`, `→supplement` is `Bổ sung`, and `gwIssued→end-approved` is `Đã cấp`. `start→lookup` has no `label` key. The `screenTimeout` node has `attachedTo: 'screen'` and `duration: 'PT2M'`.
  - Add `a flow name wins over the condition fallback`: an inline BPMN with a flow `name="Đồng ý"` whose condition is `${decision == 'duyet'}` is labelled `Đồng ý`.
  - Replace the requester test's last assertion: the requester graph now keeps `supplement`. Assert that `tpReview→supplement` is labelled `Bổ sung`, `tpReview→end-rejected` is `Từ chối`, and `issue→end-approved` is `Đã cấp`.
  - Add `requesterGraph drops a label when paths disagree`: a graph where `a` reaches `b` by one path labelled `X` and by another labelled `Y` gives an `a→b` edge with no `label`.
- [ ] **Step 2:** Run `node --test server/progress.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** The fallback is a regex over the condition text, applied only when `name` is empty or missing:
  - `/^\$\{\s*decision\s*==\s*'(duyet|tu-choi|bo-sung)'\s*\}$/` → `Duyệt` / `Từ chối` / `Bổ sung`;
  - `/^\$\{\s*issued\s*==\s*true\s*\}$/` → `Đã cấp`.

  `duration` is the text of the boundary's `timeDuration` child, when present. In `requesterGraph`, keep nodes where `supplement` is true. Each contracted edge takes the first non-empty label met along its path; when the same `from>to` pair is reached with two different labels, drop the label. Emit each pair once.
- [ ] **Step 4:** Run `npm test`. Expected: all pass, including `web/dev/parity.test.js`. If parity pins the old graph shape, update its expectation.
- [ ] **Step 5: Commit** `app/server/progress.js app/server/progress.test.js` (plus any parity file you touched): `feat(progress): branch labels, timer data and supplement in the diagram graph`.

### Task 3: `simplifyGraph`

Agent: `worker-sonnet`. The rules are fully specified below.

**Files:**
- Create: `app/web/src/ui/flow-simplify.js`
- Test: `app/web/src/ui/flow-simplify.test.js`

**Interfaces:**
- Consumes: the Task 2 wire shape (tests build graphs inline, so this task does not wait for Task 2).
- Produces:
  - `simplifyGraph(graph, { detail = false } = {}) → { graph, resolve }`
    - The output `graph` has the same wire shape. Node additions: `timer?: string`; group nodes `{ id: firstMemberId, kind: 'group', name: 'Hệ thống kiểm tra', members: string[], memberNames: string[] }`.
    - `resolve(id: string|null) → string|null` maps an input id to the id drawn for it: a member → its group, a boundary → its host, a folded gateway → its predecessor, a folded supplement → `null`, unknown → `null`.
  - `timerText(duration: string) → string`: `PT2M`→`tối đa 2 phút`, `PT1H`→`tối đa 1 giờ`, `PT1H30M`→`tối đa 1 giờ 30 phút`, `PT45S`→`tối đa 45 giây`, anything else → `có hẹn giờ`.

- [ ] **Step 1: Write failing tests**, one per rule (spec Part 2), on small inline graphs:
  1. `timer folds into its host`: `screen→g`, `screen→t(boundary, attachedTo screen, PT2M)`, `t→g`. Output: no `t`, `screen.timer === 'tối đa 2 phút'`, exactly one `screen→g` edge.
  2. `a timer to elsewhere keeps a Hết giờ edge` (Review Focus 3): `t→x`, with `x` not a successor of `screen`. Output has `screen→x` labelled `Hết giờ`.
  3. `unnamed single-input gateway folds into its predecessor`: `r(userTask)→gw`, `gw→a 'Duyệt'`, `gw→e 'Từ chối'`. Output: no `gw`, and `r→a 'Duyệt'`, `r→e 'Từ chối'`. A named gateway, or one with two inputs, is kept.
  4. `compact groups auto chains`: `s→l(serviceTask)→d(serviceTask)→r`. Output: a group with id `l`, `members ['l','d']`, `memberNames` from the names, and edges `s→l`, `l→r`. A chain of one stays. An `issue` service task never joins. With `detail: true`, nothing is grouped.
  5. `compact folds the supplement`: `r→sup(supplement) 'Bổ sung'`, `sup→l`. Output: `r→l` labelled `Bổ sung → người gửi sửa lại`, and no `sup`. With `detail: true`, `sup` stays.
  6. `resolve` (Review Focus 4): covers member, boundary, folded gateway, folded supplement, and unknown id.
  7. `does not mutate and is deterministic`: deep-freeze the input; two calls are deep-equal.
  8. `real processes`: for each file in the `FILES` list of `flow-layout.test.js`, through `graphJson(flowGraph(...))`, compact output has no `boundaryEvent` and no unnamed single-input gateway, and every input node id resolves to a node in the output or to `null` (supplement only).
  9. `timerText` cases above.
- [ ] **Step 2:** Run `node --test web/src/ui/flow-simplify.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Apply rules in order: timer, gateway, then (compact only) chain and supplement. Chain links: an edge `a→b` where both are `serviceTask`, neither is `issue`, `a` has exactly one out-edge and `b` has exactly one in-edge. Keep node and edge order stable: the output follows input order, with a group placed at its first member.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5: Commit** `app/web/src/ui/flow-simplify.js app/web/src/ui/flow-simplify.test.js`: `feat(web): simplifyGraph folds timers, gateways, auto chains and the supplement`.

### Task 4: Spine layout

Agent: `worker-opus`. Algorithm-heavy: the orthogonal routing has to come with a no-crossing guarantee.

**Files:**
- Modify: `app/web/src/ui/flow-layout.js` (`layoutGraph`, `stepList`; `wrapLabel`, `scrollFor` and `nodeLabel` stay)
- Test: `app/web/src/ui/flow-layout.test.js`

**Interfaces:**
- Consumes: `simplifyGraph` from Task 3 (tests only). Node kinds include `group`.
- Produces:
  - `layoutGraph(graph, { direction = 'down' }) → { width, height, nodes, edges }`;
    - `nodes[i]`: input node fields plus `cx, cy, w, h`, and `ref` (the original id) on end copies. A copy's `id` is `` `${endId}~${sourceId}` ``.
    - `edges[i]`: `{ from, to, back, points: [x, y][], label?: string, labelAt?: [x, y] }`. `from`/`to` are drawn ids (copies included). `labelAt` is set when `label` is.
  - `stepList(graph, layout)` keeps its shape, and each `next` entry gains `label?`. It maps copies back via `ref`, so an end is listed once.
  - Constants keep their names (`STEP`, `SPREAD`, `NODE_W`, `NODE_H`). Values may change; update the test that pins them.

- [ ] **Step 1: Rewrite the tests.** Keep the per-file loop over `FILES` × `['down','right']`, now also × `detail: [false, true]`, laying out `simplifyGraph(graph, { detail }).graph`. Replace the node-count assertion with: every input node is drawn (a copy counts via `ref`). Add these assertions:
  - every segment is axis-aligned (`x` equal or `y` equal);
  - no segment sample is inside a box that is not the edge's own endpoint (existing `samples`/`inside` helpers);
  - the spine (computed in the test as: from `start`, longest forward path to an end) shares one `cy` (`right`) or `cx` (`down`);
  - each end copy shares its source's along-coordinate and lies on the "below" side (greater `cy` for `right`, greater `cx` for `down`);
  - every `back` edge's extreme cross-coordinate is on the opposite side of the spine from the end copies;
  - every labelled edge has `labelAt` inside the canvas;
  - deterministic (deep-equal across two runs).

  Also add:
  - `odd graphs do not throw` (Review Focus 1): `start: null`; a node unreachable from start; a two-gateway cycle. Every node is placed.
  - `a shared end gets one copy per source` (Review Focus 2): ids are unique, and `stepList` lists the end once.

  Replace the old "160 px per step…rails" test with one that pins the spine spacing: consecutive spine nodes are `STEP` apart along the axis.
- [ ] **Step 2:** Run `node --test web/src/ui/flow-layout.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** spec Part 3 "Layout". Approach, in along/cross coordinates as today (`toXY` transposes for `down`; cross grows to the "below" side):
  1. Back edges by DFS from `start` (keep `classify`). Then the longest forward path to any `endEvent` per node, by reverse topological order. The spine follows the successor with the max value, ties to edge order. With no `start`, use the first node with no forward in-edge.
  2. Spine node `k` gets column `k`, row 0.
  3. Side ends: for each edge from a spine node to an `endEvent` that is not the spine's last node, create a copy in the source's column, in the side-end row.
  4. Off-spine non-end nodes: column = their longest forward distance from their nearest spine ancestor + that ancestor's column. They go in rows below the skip lanes, one row per node that would collide.
  5. Lanes: below the side-end row, one lane per forward edge that spans more than one column or links rows. Above the spine, one lane per back-edge target. The vertical drop at either end of a lane sits at the source/target column, offset from the box centre, so no two lanes share a vertical segment.
  6. Route every edge as an orthogonal polyline. Forward edges between adjacent spine columns go straight right-side → left-side. Down-going edges leave the bottom; back edges leave and enter the top.
  7. `labelAt`: a few px past the first point, on the "above" side of the first segment.

  Size the canvas to include all lanes plus `MARGIN`.
- [ ] **Step 4:** Run `node --test web/src/ui/flow-layout.test.js`, then `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** `app/web/src/ui/flow-layout.js app/web/src/ui/flow-layout.test.js`: `feat(web): spine layout with orthogonal edges, side ends and loop lanes`.

### Task 5: Draw it — FlowDiagram, toggle, screens

Agent: `worker-sonnet`. Template work against the fixed interfaces of Tasks 3 and 4.

**Files:**
- Modify: `app/web/src/ui/FlowDiagram.vue`
- Modify: `app/web/src/screens/Designer.vue` (view-only `FlowDiagram` gets `toggle`), `app/web/src/screens/designer/SidePanel.vue` (`toggle`), `app/web/src/screens/UploadPreview.vue` (both `FlowDiagram`s get `toggle`)
- Modify: `app/web/dev/Gallery.vue` (sample graph: add labels and a boundary with `attachedTo`/`duration`, so the gallery shows the new look)
- Test: existing component tests that mount FlowDiagram (`grep -rl FlowDiagram app/web --include=*.test.js`), or add `app/web/src/ui/FlowDiagram.test.js` using `mountSfc`/`renderSfc` from `web/dev/`.

**Interfaces:**
- Consumes: `simplifyGraph`, `timerText` (Task 3); `layoutGraph`, `stepList` and edge `label`/`labelAt` (Task 4).
- Produces: a new `FlowDiagram` prop `toggle: Boolean = false`. The other props are unchanged.

- [ ] **Step 1: Write failing render tests:**
  - with `toggle`, a button `Chi tiết các bước tự động` with `aria-pressed="false"` is shown; clicking it turns `aria-pressed` to `true`, and the auto steps appear as separate boxes;
  - without `toggle`, there is no button, and the supplement node of a requester graph is drawn;
  - edge labels render as `<text>`;
  - a named gateway's question renders;
  - a host with a timer shows `◷ tối đa 2 phút`;
  - a group shows its member names line;
  - `current` set to a group member marks the group (blue dot);
  - `current` not in the graph renders without error.
- [ ] **Step 2:** Run the test file. Expected: FAIL.
- [ ] **Step 3: Implement:**
  - `detail = ref(false)`. The simplified graph comes from `simplifyGraph(props.graph, { detail: props.toggle ? detail.value : true })`; layout runs on it, and `current` goes through `resolve`.
  - Draw `label` at `labelAt` (`text-small`, `fill-fog`), the gateway question beside the diamond, the timer line, and the group's `memberNames` joined by ` · ` and cut with `wrapLabel(…, 17, 1)`.
  - Ends: rejection ends (`name`/`ref` resolving to the end reached by a `Từ chối` edge) use the existing red tint token, and the approval end uses the green tint, if tokens exist (check `tailwind`/CSS theme first). Otherwise keep `fill-canvas` and note it in your report.
  - The screen-reader list reads `"<step>; <label>: tiếp theo <next>"`.
  - The toggle button uses `UiButton size="sm"` with `aria-pressed`, placed above the frame.
- [ ] **Step 4:** Run `npm test`. Expected: all pass. Then run `npm run build`. Expected: success.
- [ ] **Step 5: Commit** the files above: `feat(web): labelled, grouped process diagram with a detail toggle`.

### Task 6: Visual check (main session)

- [ ] Start the mock dev server (`npm run dev:mock`) and take screenshots of #1 Designer view-only, #2 the side panel, #3 the upload preview, #4 request tracking and the Gallery, using `web/dev/shots.mjs` (or Playwright where it doesn't cover a screen). Compare them against the approved mockup A/B. Send any defect to the owning task's agent.
- [ ] Final whole-branch review: read the full diff against `82032a9`, run `npm test`, and check against the spec.

## Order and parallelism

- Wave 1, in parallel: Task 1, Task 2, Task 3. The files don't overlap.
- Wave 2: Task 4, after Task 3.
- Wave 3: Task 5, after Tasks 2, 3 and 4.
- Then Task 6.

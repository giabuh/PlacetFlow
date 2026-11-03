<!-- SPDX-License-Identifier: Apache-2.0 -->
# Designer Layout Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the process designer and the process management page easier to read: errors listed where they can be seen, a diagram that fits, the try panel beside the form, a sticky action bar, live error counts, and readable approval levels.

**Architecture:** Front-end only (Vue 3 SFCs under `app/web/src`). Two shared UI components gain one prop each. The designer shell moves its side column into a new `SidePanel.vue` with two tabs, and its bottom rows into a sticky action bar. A debounced check reuses `createPreview` unchanged. Step 5 gets a pure summary helper in `form-state.js`. `Admin.vue` reorders its panels.

**Tech Stack:** Vue 3 `<script setup>`, Tailwind classes using the tokens of `docs/design/he-thong-giao-dien.md`, Node 22 `node:test` with `app/web/dev/render-sfc.mjs` (`renderSfc`) for SSR render tests.

**Spec:** `docs/superpowers/specs/2026-11-03-designer-layout-design.md`

## Global Constraints

- User-facing copy is Vietnamese and exactly as written in the spec (D1–D9). No school words: `shell.test.js` and `scripts/wording-guard.mjs` must stay green. Use `t()`/`T()` from `web/src/terms.js` where the surrounding code does.
- Breakpoints: `md` = 760px, `lg` = 1100px (project values). No horizontal page scroll at 390px.
- Accessibility: tabs use `role="tablist"`/`role="tab"`/`aria-selected`/`role="tabpanel"`. Error lines and the status are `<button type="button">`. A state shown by colour also has text, at least screen-reader text.
- No change to the server, the spec wire format, or `preview-state.js` race rules. No new dependency.
- Run every test command under the memory cap: `systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 timeout 600 <cmd>`. Never run an unbounded test.
- In tests, compare Vue components or reactive objects with `assert.ok(a === b)`, never with `assert.equal`/`deepEqual` (that once printed a 20 GB diff).
- Commits: one line, no body, no `Co-Authored-By` trailer. Branch: `feat/da-quy-trinh`. Do not push.
- Update the component table of `docs/design/he-thong-giao-dien.md` for any component whose props change.

## Review Focus

- A form whose first check has not come back yet: the stepper must not show ✓ on every step. Test in Task 1.
- Typing steadily in a field: only one check is sent, 800 ms after the last keystroke. A check already on its way must not overwrite what was typed (the existing `preview-state` guarantee). Test in Task 3.
- An error with no step (`unplaced`) or on a step the list cannot name: it still appears in the side error list, under "Chung". Test in Task 2.
- A 390px viewport: the side column stacks, nothing is sticky, and the action bar does not cover the last field. Checked by screenshot in Task 5.
- An upload refusal on "Quản lý quy trình" while the `<details>` is closed: it must open so the message is seen. Test in Task 4.

---

### Task 1: `FlowDiagram` fit mode and `UiFormSteps` states

**Files:**
- Modify: `app/web/src/ui/FlowDiagram.vue`, `app/web/src/ui/UiFormSteps.vue`, `docs/design/he-thong-giao-dien.md`
- Test: `app/web/src/ui/form-ui.test.js` (UiFormSteps), `app/web/src/screens/designer/shell.test.js` (FlowDiagram tests live there)

**Interfaces:**
- Produces: `FlowDiagram` prop `fit: { type: Boolean, default: false }`. `UiFormSteps` prop `checked: { type: Boolean, default: false }`; `steps` keep the shape `{ id, name, errors }`.

- [ ] **Step 1: Write failing tests**
  - `test('a fitted diagram scales to its frame and never grows past its own size')`: `renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, fit: true })` gives an `<svg` with `width="100%"`, a `viewBox` equal to the layout size, and an inline `max-width:` equal to the layout width in px. Without `fit`, the svg keeps the numeric `width` attribute as today.
  - `test('a step without errors shows ✓ only once the form has been checked')`: render `UiFormSteps` with `steps: [{id:'1',name:'A',errors:0},{id:'2',name:'B',errors:2}]`.
    - With `checked: false`: no `✓` in the html.
    - With `checked: true`: one `✓` with sr-only text `không có lỗi`, and `2 lỗi` still present.
    - Each button carries its number in a circle element (text `1`, `2`) and the name.
- [ ] **Step 2: Run them and see them fail**
  Run: `cd app && systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 timeout 600 node --test web/src/ui/form-ui.test.js web/src/screens/designer/shell.test.js`. Expected: the two new tests FAIL.
- [ ] **Step 3: Implement both props**
  - FlowDiagram in fit mode: `width="100%"`, no fixed `height`, `style="max-width: {layout.width}px"`, and `preserveAspectRatio="xMidYMin meet"`. The frame keeps `overflow-auto`.
  - UiFormSteps: number circle, green "✓" (`text-green-deep` or the nearest green token in the design doc) plus `<span class="sr-only">không có lỗi</span>`, shown only when `checked && !step.errors`.
  - Update the two rows of the component table in `he-thong-giao-dien.md`.
- [ ] **Step 4: Run the same command. Expected: PASS, and the other tests in those files still pass.**
- [ ] **Step 5: Commit** `feat(ui): the diagram can fit its frame and form steps mark the ones with no error`

### Task 2: Designer shell: toolbar, side panel with tabs, sticky action bar

**Files:**
- Create: `app/web/src/screens/designer/SidePanel.vue`
- Modify: `app/web/src/screens/Designer.vue` (template from line ~350 to the end; script only for new refs and handlers)
- Test: `app/web/src/screens/designer/shell.test.js`, plus any existing designer test whose markup expectation moves (`deploy-ui.test.js`, `designer-flow.test.js`, `assistant-ui.test.js`)

**Interfaces:**
- Consumes: Task 1 `FlowDiagram` `fit`, `UiFormSteps` `checked`.
- Produces: `SidePanel.vue`.
  - Props: `graph: Object|null`, `graphOld: Boolean`, `errors: Array<{ step?: number, field: string, message: string }>`, `stepNames: Array<string>` (index 0 = step 1), `pending: Boolean` (no answer yet).
  - Slot `try` holds the `TryPanel`.
  - Emits `select(stepNumber: number)`.
  - `defineExpose({ showErrors })`: `showErrors()` selects the "Sơ đồ" tab and focuses the error-list heading (`tabindex="-1"`).
  - Designer adds `answeredOnce` (a `ref(false)` set true in `onAnswer`) and passes it to `UiFormSteps` as `checked`.

- [ ] **Step 1: Write failing tests** in `shell.test.js` (SSR via `renderSfc`):
  - `test('the side panel lists each remaining error under its step and offers the diagram and the try tabs')`: render `SidePanel` with two errors (`{step:2,field:'fields',message:'Cần đúng một mục tiêu đề'}`, `{field:'x',message:'Lỗi chung'}`) and `stepNames` from `stepNames()` of form-state.
    - The html has `role="tablist"` and two `role="tab"`, "Sơ đồ" with `aria-selected="true"` and "Chạy thử".
    - It has "Còn 2 lỗi" and a `<button` containing "Bước 2 · Mục cần điền: Cần đúng một mục tiêu đề".
    - The step-less error appears under "Chung".
  - `test('with no graph and no error yet the side panel says it is checking')`: `pending: true`, `errors: []`, `graph: null` gives "Đang kiểm tra…".
  - `test('the designer has one toolbar row and one action bar holding the step buttons, the status and Triển khai')`: read `Designer.vue` source, as the existing source tests in this file do.
    - "Về danh sách" and `AssistantPanel` sit inside the same element marked `data-designer-toolbar`.
    - "Bước trước", "Bước sau" and the `Triển khai` button sit inside the element marked `data-designer-actions`, which has the class `sticky`.
    - `TryPanel` sits inside `<SidePanel`.
    - The string "Xem sơ đồ" is gone.
- [ ] **Step 2: Run** the Task 1 command plus `web/src/screens/designer/*.test.js`. Expected: the new tests FAIL.
- [ ] **Step 3: Build `SidePanel.vue` and rewire `Designer.vue`** per spec D1, D3, D4, D5.
  - Grid from `lg`: `lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]`.
  - Side column: `lg:sticky lg:top-22 lg:max-h-[calc(100vh-6.5rem)] lg:overflow-auto`. The top bar is `h-18`; pick the nearest spacing so the panel clears it.
  - Fit default: `matchMedia('(min-width: 1100px)').matches`, read once on mount, guarded for SSR (no `window` means `false`).
  - Status button: `Còn N lỗi` calls `sidePanel.value.showErrors()`.
  - Keep every existing id that other code or tests use (`d-steps-box`, `d-preview-failed`, `d-conflict`), and the `:hidden="suggesting"` behaviour, on the new wrappers.
- [ ] **Step 4: Run** the same command and the full suite: `cd app && systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 timeout 900 npm test`. Expected: PASS. Fix any older test whose markup expectation moved, keeping its intent.
- [ ] **Step 5: Commit** `feat(designer): errors and the diagram beside the form, try-out in a tab, a sticky action bar`

### Task 3: Live check after a pause in typing

**Files:**
- Modify: `app/web/src/screens/Designer.vue` (script: `update`, `startOver`, `onBeforeUnmount`)
- Create: `app/web/src/screens/designer/debounce.js`, exporting `debounce(fn, ms) -> { schedule(), cancel() }`
- Test: `app/web/src/screens/designer/debounce.test.js`

**Interfaces:**
- Produces: `debounce(fn: () => void, ms: number): { schedule(): void, cancel(): void }`. The constant `CHECK_AFTER_MS = 800` is exported from `Designer.vue`'s neighbour `debounce.js`.

- [ ] **Step 1: Write failing tests** with `node:test` mock timers (`t.mock.timers.enable({ apis: ['setTimeout'] })`):
  - `test('three schedules within 800 ms run the function once, 800 ms after the last')`.
  - `test('cancel stops a scheduled run')`.
- [ ] **Step 2: Run** `node --test web/src/screens/designer/debounce.test.js` under the cap. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `debounce.js`. In `Designer.vue`:**
  - `const check = debounce(() => preview(), CHECK_AFTER_MS)`;
  - call `check.schedule()` at the end of `update()`;
  - call `check.cancel()` in `startOver()` and in `onBeforeUnmount`.
- [ ] **Step 4: Run** the full suite under the cap. Expected: PASS.
- [ ] **Step 5: Commit** `feat(designer): the error counts follow the form 800 ms after the last edit`

### Task 4: Approval levels as a sequence, two-column role lists, management page order

**Files:**
- Modify: `app/web/src/screens/designer/form-state.js`, `Step5Approvals.vue`, `Step1Info.vue`, `app/web/src/screens/Admin.vue`
- Test: `app/web/src/screens/designer/step5.test.js`, `steps12.test.js`, and the existing test that covers `Admin.vue` (find it with `grep -l "Admin.vue" app/web/src -r`; if none, add `app/web/src/screens/admin-ui.test.js`)

**Interfaces:**
- Produces: `approverSummary(approval, spec, catalog): string` in `form-state.js`. It returns:
  - `Người duyệt: ${labels.join(', ')}` for fixed groups, labels from `catalog.roles[].ten` falling back to the code;
  - `Người duyệt: theo cột ${columnLabel}` when `approval.groupFrom` is set, the label being the one `columnChoices` shows;
  - `Chưa chọn người duyệt` otherwise.

- [ ] **Step 1: Write failing tests**
  - `test('approverSummary names the fixed groups, the marked column, or nothing chosen')`, using `CATALOG` from `test-catalog.js`, three cases with exact strings.
  - `test('each approval level starts with Cấp N and its summary, and an arrow joins the levels')`: render `Step5Approvals` with two levels and expect "Cấp 1", "Cấp 2", both summaries, and exactly one `aria-hidden` "↓".
  - `test('the role lists of step 1 flow in two columns from md')`: the two groups carry `md:grid-cols-2`.
  - `test('the management page lists processes first and keeps the file upload in a closed details that opens on a message')`:
    - "Quy trình đã triển khai" comes before `<details`;
    - the summary text is "Tải tệp BPMN/DMN (dành cho người viết tệp)";
    - `open` is bound to the condition that shows an upload message.
- [ ] **Step 2: Run** the affected test files under the cap. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** per spec D7, D8, D9. In `Admin.vue`, bind `:open` to the same reactive state that renders its upload alerts, so a refusal opens the details.
- [ ] **Step 4: Run** the full suite under the cap. Expected: PASS.
- [ ] **Step 5: Commit** `feat(designer): approval levels read as Cấp 1, Cấp 2 and the management page puts the list first`

### Task 5: Build, deploy to the running stack, check by eye

**Files:** none unless a fix is needed.

- [ ] **Step 1:** `cd app && systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 timeout 600 npm run build`. Expected: success.
- [ ] **Step 2:** `cd /home/giabao/dev/olp-2026-os && docker compose up -d --build app`. Expected: the `app` container is Up. The volumes and the data stay.
- [ ] **Step 3:** With Playwright, sign in as `quan.tri` / `123456` at http://localhost:8000, open **Quản lý quy trình** → **Tạo quy trình**, and save screenshots at 1366×768 and 390×844 under `.playwright-mcp/layout/`.
  - Fill step 1 and add one item in step 2. Without changing step, wait 1 s: the step-2 badge clears (live check). The side panel lists the remaining errors, and clicking one opens its step.
  - Finish the form as in the guide: two levels in step 5, "Duyệt xong là đủ" on level 1, template "Phiếu xác nhận kết quả xử lý". The diagram shows fitted, with no clipped node.
  - The "Chạy thử" tab works. "Triển khai" is enabled. **Do not click Triển khai.**
  - At 390px: no sideways page scroll.
  - Report the screenshot paths.

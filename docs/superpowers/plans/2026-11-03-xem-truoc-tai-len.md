<!-- SPDX-License-Identifier: Apache-2.0 -->
# Upload Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Before an uploaded BPMN/DMN package is deployed, show it read-only in the six designer steps with its diagram, then deploy exactly what was previewed or cancel.

**Architecture:** A pure server module `app/server/preview.js` turns a validated package into labelled step contents. A new read-only route `POST /api/admin/processes/preview` runs the upload route's checks without touching Flowable's write APIs and returns `ok: true` with steps or `ok: false` with problems. The web keeps the files' text in memory, renders `UploadPreview.vue`, and on **Triển khai** posts that text to the unchanged upload route.

**Tech Stack:** Node 22 ESM, Fastify 5, `@xmldom/xmldom`, Vue 3 SFC, Tailwind 4, `node:test`. Commands run from `app/`.

**Spec:** `docs/superpowers/specs/2026-11-03-xem-truoc-tai-len-design.md`

## Global Constraints

- No new dependency. Every new file starts with `// SPDX-License-Identifier: Apache-2.0` (or the `<!-- -->` form in `.vue`/`.md`).
- UI copy in Vietnamese. Organization words go through the terms helpers (`T(terms, …)` / `t(terms, …)` on the server, `T()` / `t()` in the web, as `overview.js` and `Admin.vue` do). No school words: `server/school-words.test.js` and `server/neutral-wording.test.js` must keep passing.
- The preview route writes nothing: no POST/PUT/DELETE to `/workflow*` or `/data*`.
- The upload route `POST /api/admin/processes` keeps its behaviour and messages.
- `npm test` passes at the end of every task.
- Commit messages: one line, no body, no `Co-Authored-By` trailer. Do not push.

## Review Focus

- A role code missing from `api.vai_tro`, or a column without `nhan`, shows the raw code; nothing throws. → Task 1 test `unlabelled codes show raw`.
- Enum and number values read as people read them: option names, `5.000.000`. → Task 1 `conditionText` tests, Task 2 DMN cell test.
- Choosing other files after a preview drops the old preview, so **Triển khai** can never send files that were not previewed. → Task 5 shots check.
- A deploy that fails after the preview keeps the preview and the in-memory files, re-enables **Triển khai**, and deploys nothing on its own. → Task 5 shots check with the mock's `deployFail` param.
- A wide DMN table (4 inputs, 2 outputs) at 390 px causes no sideways page scroll; the table scrolls inside its own frame. → Task 5 shots check.

## File Structure

| File | Responsibility |
|---|---|
| `app/server/preview.js` (new) | Package → `{ key, name, steps }`; condition, duration and value wording |
| `app/server/preview.test.js` (new) | Unit tests of the above on bundled and example packages |
| `app/server/deploy.js` | Extract `checkPackageFiles(files)` from `deployPackage` |
| `app/server/index.js` | Extract `uploadedFiles(body)`; add the preview route next to the upload route |
| `app/server/builder-routes.test.js` | Route tests (its `harness` already fakes Flowable and PostgREST) |
| `app/web/src/screens/UploadPreview.vue` (new) | Read-only six-step view, problems view, deploy/cancel |
| `app/web/src/screens/upload-preview.test.js` (new) | Render and click tests |
| `app/web/dev/fixtures.js` | `uploadPreview(key)` / `uploadPreviewInvalid()` mock answers |
| `app/web/src/screens/Admin.vue` | In-memory payload, **Xem trước**, preview state, deploy from payload |
| `app/web/dev/api.mock.js`, `app/web/dev/parity.test.js`, `app/web/dev/shots.mjs` | Mock route, shape parity, browser checks |
| `README.md`, `docs/guides/them-quy-trinh.md`, `docs/guides/dung-cho-to-chuc.md` | "Kiểm tra và triển khai" → **Xem trước** then **Triển khai** |

---

### Task 1: `preview.js` vocabulary, info, fields, lookups, AI and document

**Files:**
- Create: `app/server/preview.js`
- Test: `app/server/preview.test.js`

**Interfaces:**
- Consumes: `parseXml`, `byTag`, `NS`, `dataObjects`, `processMeta`, `startForm`, `parseLookups`, `screeningConfig` (`server/definition.js`); `templateLabel`, `availableTemplates` (`server/templates.js`); `shownValue` (`server/forms.js`); `DEFAULT_TERMS`, `t`, `T` (`server/terms.js`).
- Produces:
  - `previewPackage({ bpmn, dmns }, { sources, roles, templates, terms = DEFAULT_TERMS })` → `{ key, name, steps }`, `steps` shaped exactly as spec §4.1. In this task `rules`, `approvals`, `timers` are `[]`. `bpmn` is a string, `dmns` an array of strings, `sources` keyed by view (`api.nguon_du_lieu` rows), `roles` an array of `{ ma, ten }`.
  - `conditionText(expression, vocab)` → string.
  - `durationText(iso)` → string.
  - `vocab` (built inside `previewPackage`, passed to `conditionText`): `{ terms, fields: Map<id, { name, type, enumValues: [{ id, name }] }>, lookups: Map<name, { source: { view, label, department }, columns: Map<col, label> }>, decisions: Map<id, name>, outputs: Map<name, label> }`.

Rules the implementer cannot guess:
- Labels: role `ten` else code; source `nhan` else view, `phong_ban` else `''`; column `cot[col].nhan` else col; field `formProperty@name` else id; template `templateLabel(code)` else code; template default `phieu-xac-nhan-chung` when `documentTemplate` is not declared.
- Start form fields are read from the start event's `flowable:formProperty` (id, name, type default `string`, `required="true"`, `flowable:value` id/name as options); `kind` is the type.
- Lookup `from`: `initiator` → `t(terms, 'nguoiGui')`; a field → its label; an earlier lookup column `<l>_<col>` → `"<column label> (<source label>)"`.
- `decisions`: union of the `decision` enum options of every userTask. `outputs`: every DMN `<output name>` → `label` attribute or name, except `capDuyet` → `Cấp duyệt`, `lyDoChuyenCap` → `Lý do chuyển cấp`.
- `conditionText`: parse `${<ident> <op> <literal>}`; operator words `{ '==': 'bằng', '!=': 'khác', '<': 'nhỏ hơn', '>': 'lớn hơn', '<=': 'nhỏ hơn hoặc bằng', '>=': 'lớn hơn hoặc bằng' }`. `decision ==` → `"<T(terms,'nguoiDuyet')> chọn <name>"`, `decision !=` → `"… không chọn <name>"`. `<l>_found` true-ish → `"Tìm thấy trong <source label>"`, false-ish → `"Không tìm thấy trong <source label>"`. `<l>_<col>` → `"<column label> (<source label>)"`. Field values through `shownValue`; other numbers formatted like a `long`; `true`/`false` → `Có`/`Không`; strings unquoted; unknown ident raw; an expression that does not parse is returned trimmed.
- `durationText`: days `ngày`, hours `giờ`, minutes `phút`, seconds `giây`, joined by spaces.

- [ ] **Step 1: Write the failing tests** in `app/server/preview.test.js`

```js
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const ROLES = [{ ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]
const pkg = (dir, key, dmnNames) => ({ bpmn: read(`${dir}/${key}.bpmn20.xml`), dmns: dmnNames.map((n) => read(`${dir}/${n}`)) })
const generic = () => previewPackage(pkg('../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']),
  { sources: BASE_SOURCES, roles: ROLES, templates: availableTemplates(false) })
const spending = () => previewPackage(pkg('../processes', 'duyet-to-trinh', ['duyet-to-trinh.dieu-kien.dmn', 'duyet-to-trinh.cap-duyet.dmn']),
  { sources: SOURCES, roles: ROLES, templates: availableTemplates(true) })
const can = (s) => s.can_bo

test('info: name, key, description, department, starters and managers with labels', () => {
  const { key, name, steps } = generic()
  assert.equal(key, 'de-nghi-chung'); assert.equal(name, 'Đề nghị chung')
  assert.match(steps.info.description, /^Nhân viên gửi một đề nghị bất kỳ/)
  assert.equal(steps.info.department, 'Hành chính')
  assert.deepEqual(steps.info.starters, [{ code: 'nhan-vien', label: 'Nhân viên' }])
  assert.deepEqual(steps.info.managers, [{ code: 'ban-giam-doc', label: 'Ban Giám đốc' }])
})

test('fields: label, kind, options, required', () => {
  assert.deepEqual(generic().steps.fields, [
    { id: 'title', label: 'Nội dung đề nghị', kind: 'string', options: [], required: true },
    { id: 'note', label: 'Thuyết minh', kind: 'string', options: [], required: true },
    { id: 'attachment', label: 'Tệp đính kèm (nếu có)', kind: 'string', options: [], required: false }])
  const hangMuc = spending().steps.fields.find((f) => f.id === 'hangMuc')
  assert.equal(hangMuc.kind, 'enum'); assert.deepEqual(hangMuc.options[0], { id: 'thiet-bi', label: 'Mua sắm thiết bị' })
})

test('lookups: source, matched column, and where the value comes from', () => {
  assert.deepEqual(generic().steps.lookups, [{ name: 'cb', source: { view: 'can_bo', label: can(BASE_SOURCES).nhan, department: can(BASE_SOURCES).phong_ban },
    column: can(BASE_SOURCES).cot.ma_cb.nhan, from: 'người gửi' }])
  assert.equal(spending().steps.lookups[1].from, `${can(SOURCES).cot.don_vi.nhan} (${can(SOURCES).nhan})`)
})

test('ai and document', () => {
  assert.equal(generic().steps.ai, null)
  assert.deepEqual(generic().steps.document, { template: { code: 'phieu-xac-nhan-chung', label: templateLabel('phieu-xac-nhan-chung') }, ledger: null })
  const { ai, document } = spending().steps
  assert.deepEqual(ai.fields, ['Nội dung tờ trình', 'Hạng mục', 'Số tiền (đồng)', 'Thuyết minh'])
  assert.deepEqual(ai.context, [SOURCES.dinh_muc_con_lai.nhan]); assert.equal(ai.attachment, false); assert.ok(ai.criteria.length >= 3)
  assert.deepEqual(document.ledger, { amount: 'Số tiền (đồng)', unit: `${can(SOURCES).cot.don_vi.nhan} (${can(SOURCES).nhan})` })
})

test('unlabelled codes show raw', () => {
  const p = previewPackage(pkg('../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']), { sources: BASE_SOURCES, roles: [], templates: [] })
  assert.deepEqual(p.steps.info.managers, [{ code: 'ban-giam-doc', label: 'ban-giam-doc' }])
})

test('organization words follow the terms', () => {
  const p = previewPackage(pkg('../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']),
    { sources: BASE_SOURCES, roles: ROLES, templates: [], terms: { ...DEFAULT_TERMS, nguoiGui: 'nhân sự gửi' } })
  assert.equal(p.steps.lookups[0].from, 'nhân sự gửi')
})

const VOCAB = { terms: DEFAULT_TERMS,
  fields: new Map([['amount', { name: 'Số tiền', type: 'long', enumValues: [] }], ['leaveType', { name: 'Loại nghỉ', type: 'enum', enumValues: [{ id: 'om', name: 'Nghỉ ốm' }] }]]),
  lookups: new Map([['cb', { source: { view: 'can_bo', label: 'Hồ sơ nhân viên', department: 'Nhân sự' }, columns: new Map([['don_vi', 'Đơn vị']]) }]]),
  decisions: new Map([['duyet', 'Duyệt']]), outputs: new Map([['capDuyet', 'Cấp duyệt']]) }

test('conditionText', () => {
  assert.equal(conditionText('${amount > 5000000}', VOCAB), 'Số tiền lớn hơn 5.000.000')
  assert.equal(conditionText("${leaveType == 'om'}", VOCAB), 'Loại nghỉ bằng Nghỉ ốm')
  assert.equal(conditionText("${decision == 'duyet'}", VOCAB), 'Người duyệt chọn Duyệt')
  assert.equal(conditionText('${cb_found == false}', VOCAB), 'Không tìm thấy trong Hồ sơ nhân viên')
  assert.equal(conditionText('${cb_found == true}', VOCAB), 'Tìm thấy trong Hồ sơ nhân viên')
  assert.equal(conditionText("${cb_don_vi == 'hcth'}", VOCAB), 'Đơn vị (Hồ sơ nhân viên) bằng hcth')
  assert.equal(conditionText("${capDuyet == 'ban-giam-doc'}", VOCAB), 'Cấp duyệt bằng ban-giam-doc')
  assert.equal(conditionText("${xyz != 'a'}", VOCAB), 'xyz khác a')
})

test('durationText', () => {
  assert.equal(durationText('PT2M'), '2 phút'); assert.equal(durationText('PT30S'), '30 giây')
  assert.equal(durationText('PT1H30M'), '1 giờ 30 phút'); assert.equal(durationText('P1DT2H'), '1 ngày 2 giờ')
})
```

Imports: `test`, `assert/strict`, `readFileSync`, `previewPackage`, `conditionText`, `durationText` from `./preview.js`, `SOURCES`, `BASE_SOURCES` from `./test-sources.js`, `availableTemplates`, `templateLabel` from `./templates.js`, `DEFAULT_TERMS` from `./terms.js`.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test server/preview.test.js`
Expected: FAIL, cannot find module `./preview.js`.

- [ ] **Step 3: Implement `previewPackage`, `conditionText`, `durationText` in `app/server/preview.js`** per the Interfaces and rules above.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test server/preview.test.js && npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/server/preview.js app/server/preview.test.js
git commit -m "feat(upload): read a package's info, form, lookups, AI and document for the preview"
```

---

### Task 2: `preview.js` rules, approvals and timers

**Files:**
- Modify: `app/server/preview.js`
- Test: `app/server/preview.test.js`

**Interfaces:**
- Consumes: Task 1's `previewPackage`, `vocab`, `conditionText`, `durationText`; `flowGraph` (`server/progress.js`).
- Produces: `steps.rules`, `steps.approvals`, `steps.timers` filled, shapes exactly as spec §4.1.

Rules the implementer cannot guess:
- **Rules**: one entry per DMN `<decision>` across all files, in file order. `purpose`: key equals `screeningRule` → `'condition'`; an output named `capDuyet` → `'approval-level'`; else `'other'`. `picks`: `FIRST` → `dòng đầu tiên khớp`, `COLLECT` → `mọi dòng khớp`, `UNIQUE` or absent → `đúng một dòng khớp`. `inputs`: label of each input variable through `vocab` (field label; `<l>_found` → source label; `<l>_<col>` → `"<column label> (<source label>)"`; `initiator` → `T(terms,'nguoiGui')`), not the DMN `label` attribute. Cell text: `-` → `bất kỳ`; on a `<l>_found` input `== true` → `tìm thấy`, `== false` → `không tìm thấy`; otherwise `"<op word> <value>"` where the value is a literal (unquoted, field values via `shownValue`, numbers formatted) or a variable label. `then`: output literals, strings unquoted.
- **Approvals**: every `userTask`, ordered breadth-first from `flowGraph(doc).start` over `next`. `kind`: `'review'` when it has a `decision` form property, `'supplement'` when `assignee="${initiator}"`. `who`: fixed `candidateGroups` → `{ groups: [label…] }`; `${<l>_<col>}` → `{ column: <column label>, source: <source label> }`; supplement → `null`. `decisions`: the task's `decision` option names. `when`: for each incoming `sequenceFlow` (by `targetRef`), its condition through `conditionText`; a flow that is its source gateway's `default` → `các trường hợp còn lại`; unconditioned flows from non-gateways add nothing; duplicates removed.
- **Timers**: each `boundaryEvent` with a `timeDuration` → `` `Bước ${name of attachedToRef} chưa xong sau ${durationText(d)} thì đi tiếp` ``.

- [ ] **Step 1: Write the failing tests** (append to `app/server/preview.test.js`)

```js
test('rules: purpose, how rows are picked, labelled inputs and readable cells', () => {
  const rules = spending().steps.rules
  const level = rules.find((r) => r.key === 'duyetToTrinh_capDuyet')
  assert.equal(level.purpose, 'approval-level'); assert.equal(level.picks, 'dòng đầu tiên khớp')
  assert.deepEqual(level.inputs.slice(0, 2), [can(SOURCES).nhan, SOURCES.dinh_muc_con_lai.nhan])
  assert.deepEqual(level.outputs, ['Cấp duyệt', 'Lý do chuyển cấp'])
  assert.deepEqual(level.rows[0], { when: ['không tìm thấy', 'bất kỳ', 'bất kỳ', 'bất kỳ'], then: ['ban-giam-doc', 'Không xác định được đơn vị của người gửi'] })
  assert.equal(level.rows[2].when[2], 'nhỏ hơn Số tiền (đồng)')
  assert.equal(rules.find((r) => r.key === 'duyetToTrinh_dieuKien').purpose, 'condition')
  assert.equal(generic().steps.rules[0].purpose, 'condition')
})

test('approvals: who, decisions and when, breadth-first', () => {
  const a = generic().steps.approvals
  const review = a.find((x) => x.id === 'review'); const leader = a.find((x) => x.id === 'reviewLeader'); const more = a.find((x) => x.id === 'supplement')
  assert.deepEqual(review.who, { column: can(BASE_SOURCES).cot.nhom_truong_don_vi.nhan, source: can(BASE_SOURCES).nhan })
  assert.deepEqual(review.when, ['các trường hợp còn lại'])
  assert.deepEqual(leader.who, { groups: ['Ban Giám đốc'] })
  assert.deepEqual(leader.when, [`Không tìm thấy trong ${can(BASE_SOURCES).nhan}`])
  assert.deepEqual(review.decisions, ['Duyệt', 'Từ chối', 'Yêu cầu bổ sung'])
  assert.equal(more.kind, 'supplement'); assert.equal(more.who, null); assert.deepEqual(more.when, ['Người duyệt chọn Yêu cầu bổ sung'])
  assert.ok(a.indexOf(review) < a.indexOf(more))
  const bgd = spending().steps.approvals.find((x) => x.id === 'bgdReview')
  assert.ok(bgd.when.includes('Cấp duyệt bằng ban-giam-doc'))
})

test('timers', () => {
  assert.deepEqual(generic().steps.timers, ['Bước Sàng lọc chưa xong sau 2 phút thì đi tiếp'])
})

test('every bundled process previews without throwing', () => {
  for (const [key, dmns] of [['xac-nhan-sinh-vien', ['xac-nhan-sinh-vien.dieu-kien.dmn']], ['duyet-de-cuong', ['duyet-de-cuong.dieu-kien.dmn']]]) {
    const p = previewPackage(pkg('../processes', key, dmns), { sources: SOURCES, roles: ROLES, templates: availableTemplates(true) })
    assert.ok(p.steps.approvals.some((x) => x.kind === 'review'), key)
  }
})
```

The bundled DMN files are exactly `xac-nhan-sinh-vien.dieu-kien.dmn`, `duyet-de-cuong.dieu-kien.dmn`, `duyet-to-trinh.dieu-kien.dmn`, `duyet-to-trinh.cap-duyet.dmn`.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test server/preview.test.js`
Expected: the four new tests FAIL (`rules`/`approvals`/`timers` are empty).

- [ ] **Step 3: Implement the three parts in `app/server/preview.js`** per the rules above.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test server/preview.test.js && npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/server/preview.js app/server/preview.test.js
git commit -m "feat(upload): read a package's rules, approval steps and timers for the preview"
```

---

### Task 3: `POST /api/admin/processes/preview`

**Files:**
- Modify: `app/server/deploy.js` (the two file checks at the top of `deployPackage`)
- Modify: `app/server/index.js:805-821` (upload route) and add the preview route after it
- Test: `app/server/builder-routes.test.js`

**Interfaces:**
- Consumes: Task 1–2 `previewPackage`; `checkUploadedSpec` (`builder-routes.js`); `ownershipRefusal`, `loadSources`, `loadConfig`, `requireAdmin` (already in `index.js`); `validatePackage`; `flowGraph`, `graphJson`.
- Produces:
  - `checkPackageFiles(files)` exported from `deploy.js` → `{ bpmn, dmns }` (file objects `{ name, xml }`), throwing the two existing 400 messages; `deployPackage` calls it.
  - `uploadedFiles(body)` in `index.js` → the files array, throwing the existing 400 `Gửi 1 tệp .bpmn20.xml và tối đa 9 tệp .dmn`; both routes call it.
  - The route answers as spec §4.2: `{ ok: true, key, name, replaces: null | { version, running }, specStripped, opensInDesigner, steps, graph }` or `{ ok: false, problems: string[], graph: object | null }`. 403 stays 403.

Order inside the route is spec §4.2 steps 1–7. Any `HttpError` with status 400 thrown by the ownership check, `checkPackageFiles` or `validatePackage` becomes `ok: false` with `problems = message.split('; ')`; other errors propagate.

- [ ] **Step 1: Write the failing tests** (append to `builder-routes.test.js`; reuse `harness`, `ADMIN`, `xmlOf`)

```js
const PREVIEW = '/api/admin/processes/preview'
const generic = () => [
  { name: 'de-nghi-chung.bpmn20.xml', content: readFileSync(new URL('../examples/de-nghi-chung/de-nghi-chung.bpmn20.xml', import.meta.url), 'utf8') },
  { name: 'de-nghi-chung.dieu-kien.dmn', content: readFileSync(new URL('../examples/de-nghi-chung/de-nghi-chung.dieu-kien.dmn', import.meta.url), 'utf8') }]
const writes = (calls) => calls.filter((c) => c.method !== 'GET')

test('upload preview: six steps, new or replacing, and nothing written', async (t) => {
  const { call, calls } = await harness(t)
  const res = await call(PREVIEW, { files: generic() })
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.ok, true); assert.equal(body.key, 'de-nghi-chung'); assert.equal(body.replaces, null)
  assert.equal(body.opensInDesigner, false); assert.equal(body.specStripped, null)
  assert.deepEqual(Object.keys(body.steps).sort(), ['ai', 'approvals', 'document', 'fields', 'info', 'lookups', 'rules', 'timers'])
  assert.ok(body.graph.nodes.length > 0)
  const again = await (await harness(t, { deployed: { 'de-nghi-chung': { version: 3, xml: generic()[0].content } } })).call(PREVIEW, { files: generic() })
  assert.deepEqual(again.json().replaces, { version: 3, running: 2 })
  assert.deepEqual(writes(calls), [])
})

test('upload preview: a refused package lists its problems', async (t) => {
  const { call, calls } = await harness(t)
  const [bpmn, dmn] = generic()
  const script = { ...bpmn, content: bpmn.content.replace('</process>', '<scriptTask id="s1"/></process>') }
  const bad = (await call(PREVIEW, { files: [script, dmn] })).json()
  assert.equal(bad.ok, false); assert.ok(bad.problems.some((p) => p.includes('<scriptTask id="s1">')), bad.problems.join('\n')); assert.ok(bad.graph)
  const garbled = (await call(PREVIEW, { files: [{ ...bpmn, content: 'not xml' }, dmn] })).json()
  assert.equal(garbled.ok, false); assert.equal(garbled.graph, null)
  assert.deepEqual(writes(calls), [])
})

test('upload preview: same refusals as the upload route', async (t) => {
  assert.equal((await (await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } })).call(PREVIEW, { files: generic() })).statusCode, 403)
  const other = await (await harness(t, { user: { username: 'qt', roles: ['quan-tri-quy-trinh'], token: 'u' } })).call(PREVIEW, { files: generic() })
  assert.equal(other.statusCode, 403); assert.match(other.json().message, /chỉ được giao cho nhóm bạn thuộc về/)
  const { call } = await harness(t)
  assert.equal((await call(PREVIEW, { files: [{ name: '../evil.sh', content: 'x' }] })).statusCode, 400)
})

test('upload preview: a designer-made package opens in the designer after deploying', async (t) => {
  const files = filesOf(load('../processes/specs/duyet-to-trinh.json')).map((f) => ({ name: f.name, content: f.xml }))
  const body = (await (await harness(t)).call(PREVIEW, { files })).json()
  assert.equal(body.ok, true, JSON.stringify(body.problems)); assert.equal(body.opensInDesigner, true); assert.equal(body.specStripped, null)
})
```

`filesOf` and `load` already exist in this file.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test server/builder-routes.test.js`
Expected: the new tests FAIL with 404 on `/api/admin/processes/preview`.

- [ ] **Step 3: Extract `checkPackageFiles` in `deploy.js` and `uploadedFiles` in `index.js`; make `deployPackage` and the upload route call them**

- [ ] **Step 4: Run the existing upload tests to prove the extraction changed nothing**

Run: `node --test server/workflow.test.js server/deploy.test.js server/builder-routes.test.js`
Expected: every test that passed before still passes; only the new preview tests fail.

- [ ] **Step 5: Add the route in `index.js`** per spec §4.2 and the Interfaces above.

- [ ] **Step 6: Run to verify they pass**

Run: `npm test`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add app/server/deploy.js app/server/index.js app/server/builder-routes.test.js
git commit -m "feat(upload): preview route runs the upload checks and answers the six steps without deploying"
```

---

### Task 4: `UploadPreview.vue`

**Files:**
- Create: `app/web/src/screens/UploadPreview.vue`
- Modify: `app/web/dev/fixtures.js` (add `uploadPreview(key)`, `uploadPreviewInvalid()`)
- Test: `app/web/src/screens/upload-preview.test.js`

**Interfaces:**
- Consumes: the route's answer shape (Task 3); `UiFormSteps` (`steps: [{ id, label }]`, `current`, emits `select`; do not pass `checked`), `UiPanel`, `UiAlert`, `UiBadge`, `UiButton`, `FlowDiagram` (`graph`, `direction`).
- Produces:
  - `UploadPreview.vue` props `{ result: Object (required), busy: Boolean }`, emits `deploy`, `cancel`. Element ids: `preview-prev`, `preview-next`, `preview-deploy`, `preview-cancel`.
  - `uploadPreview(key = 'de-nghi-chi-phi')` → a valid answer (`ok: true`, `replaces: null`, all six steps non-empty, one rule with 4 inputs and 2 outputs, one review approved by column, one by fixed group with a `when`, a supplement step, one timer, `ai` on, a ledger); `uploadPreviewInvalid()` → `{ ok: false, problems: ['Phần tử không được phép: <scriptTask id="s1">'], graph: <a small valid graph> }`.

Copy fixed by the spec: step labels `Thông tin chung`, `Mục cần điền`, `Nguồn dữ liệu`, `Luật`, `Cấp duyệt`, `AI và văn bản` (ids `info`, `fields`, `lookups`, `rules`, `approvals`, `ai`); header badge `` `${T('quyTrinh')} mới` `` or `` `Sẽ thay phiên bản ${version} · ${running} ${t('hoSo')} đang chạy giữ bản cũ` ``; `opensInDesigner` true → `Sau khi triển khai, mở được trong trình thiết kế để sửa.`, false → `` `Sau khi triển khai, ${t('quyTrinh')} này mở ở chế độ chỉ xem.` ``; stripped spec alert `` `Bản thiết kế trong tệp sẽ không được giữ: ${specStripped}.` ``; empty states `Không tra dữ liệu nào`, `Không có bảng luật`, `` `AI không chạy với ${t('quyTrinh')} này` ``, ledger absent `Không ghi sổ ngân sách`, no starters `Mọi người`; buttons `Bước trước`, `Bước sau`, `Hủy`, `Triển khai`; invalid view button `Chọn tệp khác`. The DMN table sits in an `overflow-x-auto` wrapper. Diagram beside the content from 760 px (`FlowDiagram direction="down"`), below it under 760 px.

- [ ] **Step 1: Write the failing tests**

```js
const valid = () => uploadPreview()
const render = (result, extra = {}) => renderSfc('screens/UploadPreview.vue', { result, ...extra })

test('step 1 shows the process, new or replacing, and what happens after deploy', async () => {
  const html = await render(valid())
  for (const s of ['Thông tin chung', 'AI và văn bản', valid().steps.info.name, 'Quy trình mới', 'mở ở chế độ chỉ xem', 'Triển khai', 'Hủy']) assert.ok(html.includes(s), s)
  assert.match(await render({ ...valid(), replaces: { version: 3, running: 2 } }), /Sẽ thay phiên bản 3 · 2 hồ sơ đang chạy giữ bản cũ/)
  assert.match(await render({ ...valid(), specStripped: 'Tệp BPMN khác với quy trình dựng từ bản thiết kế' }), /Bản thiết kế trong tệp sẽ không được giữ: Tệp BPMN khác/)
})

test('Bước sau walks to the approval step, which says who and when', async () => {
  const page = await mountSfc('screens/UploadPreview.vue', { spec: null, result: valid() })
  for (let i = 0; i < 4; i++) await page.click('preview-next')
  const step = valid().steps.approvals.find((a) => a.when.length && a.who?.groups)
  assert.ok(page.text.includes(step.name) && page.text.includes(step.when[0]) && page.text.includes(step.who.groups[0]))
})

test('deploy and cancel are emitted; deploy waits while busy', async () => {
  let deployed = 0; let cancelled = 0
  const page = await mountSfc('screens/UploadPreview.vue', { spec: null, result: valid(), onDeploy: () => deployed++, onCancel: () => cancelled++ })
  await page.click('preview-deploy'); await page.click('preview-cancel')
  assert.equal(deployed, 1); assert.equal(cancelled, 1)
  const busy = await mountSfc('screens/UploadPreview.vue', { spec: null, result: valid(), busy: true })
  assert.ok(busy.el('preview-deploy').props.disabled)
})

test('a refused package lists each problem and offers no deploy', async () => {
  const page = await mountSfc('screens/UploadPreview.vue', { spec: null, result: uploadPreviewInvalid() })
  assert.ok(page.text.includes('Phần tử không được phép: <scriptTask id="s1">'))
  assert.equal(page.el('preview-deploy'), null); assert.ok(page.text.includes('Chọn tệp khác'))
})
```

Imports: `renderSfc` from `../../dev/render-sfc.mjs`, `mountSfc` from `../../dev/mount-sfc.mjs`, `uploadPreview`, `uploadPreviewInvalid` from `../../dev/fixtures.js`.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test web/src/screens/upload-preview.test.js`
Expected: FAIL, the component and fixtures do not exist.

- [ ] **Step 3: Add the two fixtures to `web/dev/fixtures.js` and implement `UploadPreview.vue`** per the Interfaces and copy above.

- [ ] **Step 4: Run to verify they pass**

Run: `node --test web/src/screens/upload-preview.test.js && npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add app/web/src/screens/UploadPreview.vue app/web/src/screens/upload-preview.test.js app/web/dev/fixtures.js
git commit -m "feat(upload): read-only six-step preview of an uploaded package"
```

---

### Task 5: Wire the preview into Quản lý quy trình, the mock, parity, shots and guides

**Files:**
- Modify: `app/web/src/screens/Admin.vue` (upload section, `files`/`upload` at lines 24-47 and 83-99)
- Modify: `app/web/dev/api.mock.js` (next to `route === '/admin/processes'`)
- Modify: `app/web/dev/parity.test.js`, `app/web/dev/shots.mjs` (the upload block near line 251)
- Modify: `README.md`, `docs/guides/them-quy-trinh.md`, `docs/guides/dung-cho-to-chuc.md`

**Interfaces:**
- Consumes: Task 3 route, Task 4 component and fixtures; `F.uploadRefusal`, `F.uploadedKey` in the mock.
- Produces: the finished flow.

Behaviour fixed by the spec:
- `Admin.vue`: on file change, read every file's text into `payload` (`[{ name, content }]`) and set `preview = null`. The submit button reads **Xem trước** (disabled while `payload` is empty or busy) and calls `POST /admin/processes/preview` through `run('Đang kiểm tra…', …)`; a thrown error reads `` `Không xem trước được: ${e.message}` ``. While `preview` is set, the form is replaced by `<UploadPreview :result="preview" :busy="!!busy">`. `@deploy` runs the existing `upload()` body but posts `payload.value`; only on success it clears `preview`, `payload` and the file input (re-key the input) and keeps today's toast, `stripped` and list reload. `@cancel` clears the same three.
- Mock: `route === '/admin/processes/preview'` → same refusal as the upload mock; a payload whose content includes `<scriptTask` → `F.uploadPreviewInvalid()`; else `F.uploadPreview(F.uploadedKey(body.files))` with `replaces: { version, running: 0 }` when that key is in `state.versions` or the process list. Query param `deployFail` makes the upload mock throw `Flowable từ chối BPMN: thử nghiệm`.
- Parity: the mock's valid and invalid preview answers have the same shapes as the real route's, using the file's existing real-side helpers over the bundled `xac-nhan-sinh-vien` package and its `<scriptTask>` variant.
- Guides and README: "Kiểm tra và triển khai" becomes "**Xem trước**, đọc 6 bước, rồi **Triển khai**".

- [ ] **Step 1: Write the failing parity test** in `web/dev/parity.test.js`: `test('the mock upload preview answers in the shapes the BFF does', …)`, comparing both mock answers to the real route's answers with the file's shape helpers.

- [ ] **Step 2: Run to verify it fails**

Run: `node --test web/dev/parity.test.js`
Expected: the new test FAILS (the mock has no preview route).

- [ ] **Step 3: Add the mock route and `deployFail`; wire `Admin.vue`**

- [ ] **Step 4: Run to verify it passes**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Update `shots.mjs`**: the existing upload block clicks **Xem trước** then **Triển khai** (the stripped-spec checks stay). Add `report(...)` checks:
  1. after **Xem trước** the step strip and **Triển khai** are visible;
  2. choosing another file removes the preview (**Triển khai** gone, **Xem trước** back);
  3. a buffer file `{ name: 'loi.bpmn20.xml', mimeType: 'text/xml', buffer: <bundled xml with <scriptTask id="s1"/> before </process>> }` shows the problem and no **Triển khai**;
  4. with `?as=admin&deployFail=1`, **Triển khai** shows the error, the preview stays, and **Triển khai** is enabled again;
  5. at 390 px on step **Luật** there is no sideways page scroll (use the file's existing sideways-scroll check).

- [ ] **Step 6: Run the browser checks**

Run: `npm run dev:mock` in one shell, then `node web/dev/shots.mjs` (see the file header for its exact invocation).
Expected: every report line passes; nothing reported as failed.

- [ ] **Step 7: Update `README.md` and the two guides**, then `grep -rn "Kiểm tra và triển khai" README.md docs/guides app/web` prints nothing.

- [ ] **Step 8: Commit**

```bash
git add app/web/src/screens/Admin.vue app/web/dev/api.mock.js app/web/dev/parity.test.js app/web/dev/shots.mjs README.md docs/guides/them-quy-trinh.md docs/guides/dung-cho-to-chuc.md
git commit -m "feat(upload): Quản lý quy trình previews an uploaded package before deploying it"
```

---

### Final review (main session)

- [ ] Read the whole branch diff against the spec; triage the ledger's deferred items.
- [ ] `cd app && npm test`.
- [ ] `docker compose up -d --build app`, sign in as `quan.tri` on the clean install, and **preview only** `de-nghi-chung` and the two packages in `~/Downloads/dxos-bpmn-thu/` at 1440 px and 390 px. Leave deploying them to the owner.

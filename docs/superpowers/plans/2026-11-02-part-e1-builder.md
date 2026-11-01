# Part E1 — Process Spec, Builder and Designer APIs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A process administrator's form data (`ProcessSpec`) becomes valid BPMN and DMN on the server; the three bundled processes are regenerated from specs with prompts byte-identical; routes under `/api/admin/builder/` let stage E2 open, preview, try and deploy a process without XML.

**Architecture:** `normalizeSpec` (pure, no imports, also loaded by the form) fills in ids; `validateSpec` is a strict schema answering on step and field; `build` turns a valid spec into `{ bpmn, dmns }` with the spec embedded as `dxos:spec`. The routes never accept XML and everything still passes `deployPackage`, the validator and the ownership code. The BPMN decides at run time; the spec is only what the form opens.

**Tech Stack:** Node 22 ESM, Fastify, `@xmldom/xmldom`, Flowable 7.1 with external workers and DMN, PostgreSQL + PostgREST, Vue 3, `node:test`.

**Spec:** [docs/superpowers/specs/2026-11-01-trinh-thiet-ke-quy-trinh-design.md](../specs/2026-11-01-trinh-thiet-ke-quy-trinh-design.md) (§6, §7, §8, §10, §11, §12, §14)

<!-- SPDX-License-Identifier: Apache-2.0 -->

## Global Constraints

- Stage E0 is merged first. This plan uses from it: `app/server/templates.js` (`availableTemplates(demo = DEMO_DATA) -> string[]`, `templateLabel`), `app/server/school-words.js` (`loadWords`, `findSchoolWords`), `scripts/wording-guard.mjs`, `BASE_SOURCES` in `app/server/test-sources.js`, `app/sql/demo/002_vai_tro_truong.sql`, `app/sql/demo/003_nguon_truong.sql`, `app/sql/006_cau_hinh.sql`, `app/examples/school-words.txt`, `app/eval/prompt-inputs.json`, `app/eval/prompt-freeze.json` and its unit test, `running` on requests.
- Line numbers are against commit `1c770c2`, before E0. E0 shifts them: find each place by the quoted text.
- Code style: ESM, 2 spaces, no semicolons, comments explain why. User-visible text is Vietnamese. New source files start with an `SPDX-License-Identifier: Apache-2.0` line; JSON is covered by `REUSE.toml`.
- Commit messages are a single line, no body, no `Co-Authored-By` trailer.
- No new dependency. The AI still only escalates; `screening.js` and the prompts are not touched.
- Frozen byte for byte, because they enter the prompt: `screeningCriteria`, `screeningNormal`, `moTa`, `screeningFields` and its order, the name of every field listed there, enum labels, `screeningContext`, `screeningAttachment`, lookup names `sv`, `hp`, `dm`.
- Limits: names 100, `description` 300, `department` 80, criteria 2000, normal cases 1000 characters; key 64 and `camel(key)` 55 characters; file 256 KB; `/try` 10 calls per minute; drafts cleaned after 10 minutes; a review task is old after 3 days; Flowable lists at `size=100`.
- All routes under `/api/admin/builder/` need role `quan-tri-quy-trinh` and follow `quanLyNhom`.
- Prototype and drafts live in the git-ignored folder `/home/giabao/dev/olp-2026-os/.superpowers/part-e-groundwork/`. A worktree does not have it: use that absolute path.
- Running stack: from the repo root, `export COMPOSE_PROJECT_NAME=dxose2e`; app 8000, Keycloak 8080, gateway 9080. It is a demo stack. Only one task at a time may use it.
- Unit tests: `cd app && npm test`. SQL tests: `./scripts/test-sql-local.sh`. Ends: `scripts/e2e.sh`, `scripts/e2e-sach.sh`.
- E2's plan (`docs/superpowers/plans/2026-11-02-part-e2-designer.md`) reads these routes as written here, and does `NewRequest.vue`, `api.js` and the `health` column of `Admin.vue`.
- Every code block below was run against a copy of the repository with E0 stubbed: 543 unit tests and `compare-bundled` passed. None of it has run on Flowable yet; Tasks 6 and 13 are that proof.

## Review Focus

1. The first process a company makes: no source, no rule, and a step offering "Yêu cầu bổ sung". Resubmitting must return to `screen`, since `lookup` does not exist there, and approving must go straight to `issue`. Pinned in Task 5, `a process with no data still offers a supplement…`; run on Flowable in Task 13.
2. An item that receives `muc<n>` on one preview and is ticked required, or switched to a file, before the next: it must become `title` or `attachment`, or the form can never be completed. Pinned in Task 3, `an item that already has a generated id becomes title…`.
3. A person with no record, where a routing case reads "not found and over 10 million": the others fall to the default and reach a step whose group is empty, seen by nobody. Pinned in Task 4, `a not-found case that also asks something else`.
4. An amount typed the way people write it, `1.000.000`, in "Chạy thử": `typed()` would read it as 0 and show a false pass. Pinned in Task 8, `an amount with thousands separators…`.
5. A designed file saved on Windows or re-saved by a modeler, then uploaded: it must deploy without the spec and say so, not fail and not keep a spec that no longer matches. Pinned in Task 10, `line ends rewritten by an editor`.

## Parallel rounds

| Round | Tasks | Why together |
|---|---|---|
| 1 | 1, 2, 3 | Disjoint files; nothing here needs the others |
| 2 | 4, 5 | Both need rounds 1; `spec.js` and `builder.js` do not meet |
| 3 | 6 | Needs the running stack |
| 4 | 7, 8 | `builder-routes.js`, `index.js`, `progress.js` against `builder-try.js`, `lookup.js`, `deploy.js` |
| 5 | 9 | Extends `builder-routes.js`, `index.js` |
| 6 | 10 | Extends `builder-routes.js`, `index.js` |
| 7 | 11 | `index.js` |
| 8 | 12 | `index.js` |
| 9 | 13 | Needs a clean stack; stops the demo stack while it runs |
| 10 | 14 | Docs state what Task 13 proved |

## §7.8 calls, run on 2026-11-02 through the gateway with the service token

- `GET /workflow/management/deadletter-jobs?processDefinitionId=<id>&size=1` answers 200 `{"data":[],"total":0,"start":0,"sort":"id","order":"asc","size":0}`. An unknown id also answers 200 with total 0, not 404. The stack has no dead-letter job, so the filter's positive case is unproved until Task 13 creates one.
- `POST /workflow/query/tasks { processDefinitionKey, unassigned: true, sort: "createTime", order: "asc", size: 1 }` answers 200 with `total` and `data[0].createTime`; `duyet-to-trinh` total 1, `xac-nhan-sinh-vien` total 26, `duyet-de-cuong` total 15. The stack holds no open supplement task, so leaving them out is known from the filter, not seen.
- Also read: `GET /workflow-dmn/dmn-repository/deployments?nameLike=nhap%25&size=1000` answers 200 with total 0.

## Boundary with E2

E2 adds the mock answers and parity tests for `/api/admin/builder/*` and `/api/admin/processes`, the health column, and `NewRequest.vue` with `api.js`. E1 keeps the mock in step only where an existing parity test needs it: the timeline's `graph`.

### Task 1: Registry flags

**Files:**
- Create: `app/sql/007_nguon_co.sql`
- Modify: `app/sql/demo/003_nguon_truong.sql`, `app/server/test-sources.js`, `docs/guides/dung-cho-to-chuc.md`
- Test: `app/sql/tests/004_lien_thong_test.sql`, `app/sql/tests-sach/001_sach_test.sql`

**Interfaces:**
- Consumes: `api.nguon_du_lieu` (`app/sql/004_lien_thong.sql:56`), demo/003 from E0.
- Produces: columns `ca_nhan boolean`, `cot_nhom_duyet text[]`, which `loadSources` returns with each row; `SOURCES[view].ca_nhan`, `SOURCES[view].cot_nhom_duyet` in `test-sources.js`.

**Agent:** `worker-sonnet`, exact SQL given.

- [ ] **Step 1: Write the failing SQL tests**

Add before the `ROLLBACK` of `app/sql/tests/004_lien_thong_test.sql`, ahead of `SET LOCAL ROLE app_user`:

```sql
-- Registry flags on the demo (spec §7.3).
DO $$ BEGIN
  ASSERT (SELECT array_agg(view ORDER BY view) FROM api.nguon_du_lieu WHERE ca_nhan) = ARRAY['can_bo', 'han_muc_giay', 'students'], 'personal sources on the demo';
  ASSERT (SELECT array_agg(view ORDER BY view) FROM api.nguon_du_lieu WHERE NOT ca_nhan) = ARRAY['dinh_muc_con_lai', 'hoc_phan'], 'non-personal sources on the demo';
  ASSERT (SELECT cot_nhom_duyet FROM api.nguon_du_lieu WHERE view = 'can_bo') = ARRAY['nhom_truong_don_vi'], 'can_bo approver column';
  ASSERT (SELECT cot_nhom_duyet FROM api.nguon_du_lieu WHERE view = 'hoc_phan') = ARRAY['nhom_truong_bo_mon'], 'hoc_phan approver column';
  ASSERT (SELECT cot_nhom_duyet FROM api.nguon_du_lieu WHERE view = 'students') = '{}', 'no approver column on students';
END $$;
```

Add to the first `DO` block of `app/sql/tests-sach/001_sach_test.sql`:

```sql
  ASSERT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'can_bo'), 'can_bo is personal on a clean deployment';
  ASSERT NOT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai'), 'dinh_muc_con_lai is not personal';
  ASSERT (SELECT cot_nhom_duyet FROM api.nguon_du_lieu WHERE view = 'can_bo') = ARRAY['nhom_truong_don_vi'], 'can_bo approver column on a clean deployment';
```

- [ ] **Step 2: Run them.** `./scripts/test-sql-local.sh`. Expected: FAIL, `column "ca_nhan" does not exist`.

- [ ] **Step 3: Implement**

Create `app/sql/007_nguon_co.sql`:

```sql
-- SPDX-License-Identifier: Apache-2.0
-- Flags the process designer reads from the source registry (spec §7.3). Separate columns, so `cot` stays byte-identical
-- for the prompt pin. ca_nhan: the source holds a person's data; the default is the safe side for an organization's own
-- source. cot_nhom_duyet: the columns that name an approving group. Safe to run many times.
ALTER TABLE api.nguon_du_lieu ADD COLUMN IF NOT EXISTS ca_nhan boolean NOT NULL DEFAULT true;
ALTER TABLE api.nguon_du_lieu ADD COLUMN IF NOT EXISTS cot_nhom_duyet text[] NOT NULL DEFAULT '{}';
-- hoc_phan is not here: /sql/*.sql runs before /sql/demo/*.sql, so on a fresh demo that row does not exist yet (demo/003).
UPDATE api.nguon_du_lieu SET ca_nhan = false WHERE view = 'dinh_muc_con_lai';
UPDATE api.nguon_du_lieu SET cot_nhom_duyet = '{nhom_truong_don_vi}' WHERE view = 'can_bo';
NOTIFY pgrst, 'reload schema';
```

In `app/sql/demo/003_nguon_truong.sql`, directly before its last `NOTIFY`:

```sql
-- Runs on a fresh and an upgraded demo alike; the row's text above stays as the eval measured it.
UPDATE api.nguon_du_lieu SET ca_nhan = false, cot_nhom_duyet = '{nhom_truong_bo_mon}' WHERE view = 'hoc_phan';
```

In `app/server/test-sources.js` replace the `source` helper and pass the flags on three sources:

```js
// ca_nhan: holds a person's data; cot_nhom_duyet: columns naming an approving group (app/sql/007_nguon_co.sql, demo/003).
const source = (view, nhan, phong_ban, spec, ca_nhan = true, cot_nhom_duyet = []) => ({ view, nhan, phong_ban, cot: cot(spec), ca_nhan, cot_nhom_duyet })
```

- `can_bo`: end its column list with `['nhom_truong_don_vi', 'Nhóm duyệt của đơn vị', t, HEADS]], true, ['nhom_truong_don_vi']),`
- `hoc_phan`: end it with `['chuan_dau_ra', 'Chuẩn đầu ra', t]], false, ['nhom_truong_bo_mon']),`
- `dinh_muc_con_lai`: end it with `['to_trinh_7_ngay', 'Tờ trình của đơn vị trong 7 ngày', t]], false),`
- In `BASE_SOURCES` (E0): `can_bo` ends with `{ 'ban-giam-doc': 'Ban Giám đốc' }]], true, ['nhom_truong_don_vi']),` and `dinh_muc_con_lai` with `['con_lai', 'Còn lại', n]], false),`

In `docs/guides/dung-cho-to-chuc.md`, in the own-source template E0 wrote, add `ca_nhan, cot_nhom_duyet` to the `INSERT` column list with values `true, '{}'`, and directly under the template add:

```markdown
- `ca_nhan`: `true` nếu nguồn chứa dữ liệu của từng người. Nguồn như vậy chỉ tra được theo người gửi hoặc cột của nguồn trước, để người gửi không đọc được dòng của đồng nghiệp hay tự chọn người duyệt bằng cách gõ mã. Chỉ đặt `false` cho danh mục dùng chung.
- `cot_nhom_duyet`: các cột chứa mã nhóm duyệt (ví dụ nhóm của trưởng đơn vị). Trình thiết kế chỉ cho dùng các cột này làm nhóm của một bước duyệt.
```

- [ ] **Step 4: Run them.** `./scripts/test-sql-local.sh`, then `cd app && npm test`. Expected: `SQL tests passed`; unit tests pass.

- [ ] **Step 5: Commit.** `git add app/sql app/server/test-sources.js docs/guides/dung-cho-to-chuc.md && git commit -m "feat(sql): registry flags for personal sources and approver columns"`

### Task 2: Validator

**Files:**
- Modify: `app/server/validate.js`, `app/server/definition.js`, `app/server/deploy.js`
- Test: `app/server/validate.test.js`, `app/server/deploy.test.js`

**Interfaces:**
- Consumes: nothing new.
- Produces: `NS.spec = 'https://dxos.local/spec'`; `export const RESERVED` from `validate.js`; `validateDraftDmn(xml, context) -> { keys }`; `validatePackage` and `deployPackage` refuse `nhap_`.

**Agent:** `worker-opus`, the last barrier against executable uploads.

- [ ] **Step 1: Write the failing tests**

Change the import at `app/server/validate.test.js:5` to `import { validateDraftDmn, validateBpmn, validateDmn, validatePackage } from './validate.js'` and append:

```js
const SPEC = '<extensionElements xmlns:dxos="https://dxos.local/spec"><dxos:spec>{"a":1}</dxos:spec></extensionElements>'
const withSpec = (spec = SPEC) => bpmn('').replace(/(<process [^>]*>)/, `$1${spec}`)

test('one dxos:spec under process/extensionElements passes, and only its text is exempt from the expression check', () => {
  assert.doesNotThrow(() => validateBpmn(withSpec(), SOURCES))
  assert.doesNotThrow(() => validateBpmn(withSpec(SPEC.replace('{"a":1}', '{"a":"\${x} #{y}"}')), SOURCES))
})

test('dxos:spec is refused when repeated, with attributes or children, or anywhere else', () => {
  rejects(() => validateBpmn(withSpec(SPEC.replace('</extensionElements>', '<dxos:spec>{}</dxos:spec></extensionElements>')), SOURCES), /một dxos:spec/)
  rejects(() => validateBpmn(withSpec(SPEC.replace('<dxos:spec>', '<dxos:spec a="1">')), SOURCES), /không nhận thuộc tính/)
  rejects(() => validateBpmn(withSpec(SPEC.replace('{"a":1}', '<dxos:spec/>')), SOURCES), /phần tử con/)
  rejects(() => validateBpmn(bpmn('<userTask id="u"><extensionElements xmlns:dxos="https://dxos.local/spec"><dxos:spec>x</dxos:spec></extensionElements></userTask>'), SOURCES), /Phần tử không được phép/)
  rejects(() => validateBpmn(bpmn('').replace('<process ', '<dxos:spec xmlns:dxos="https://dxos.local/spec">x</dxos:spec><process '), SOURCES), /Phần tử không được phép/)
})

const FORM = (id) => `<startEvent id="s2"><extensionElements><flowable:formProperty id="${id}" name="x" type="string"/></extensionElements></startEvent>`

test('a field named like a JUEL word is refused and note is accepted', () => {
  for (const id of ['le', 'ne', 'eq', 'lt', 'gt', 'ge', 'div', 'mod', 'and', 'or', 'not', 'empty', 'null', 'true', 'false', 'instanceof']) {
    rejects(() => validateBpmn(bpmn(FORM(id)), SOURCES), /dành riêng/)
  }
  for (const id of ['note', 'order', 'orderNo', 'ledger', 'ledge', 'emptyBox', 'nullable', 'android', 'notes']) assert.doesNotThrow(() => validateBpmn(bpmn(FORM(id)), SOURCES), id)
})

test('decision, comment and exceptionNote are refused on a start form and on the requester task, allowed on a reviewer task', () => {
  for (const id of ['decision', 'comment', 'exceptionNote']) {
    rejects(() => validateBpmn(bpmn(FORM(id)), SOURCES), /không được khai báo/)
    rejects(() => validateBpmn(bpmn(`<userTask id="u" flowable:assignee="\${initiator}"><extensionElements><flowable:formProperty id="${id}" name="x" type="string"/></extensionElements></userTask>`), SOURCES), /không được khai báo/)
    assert.doesNotThrow(() => validateBpmn(bpmn(`<userTask id="u" flowable:candidateGroups="a"><extensionElements><flowable:formProperty id="${id}" name="x" type="string"/></extensionElements></userTask>`), SOURCES), id)
  }
})

test('a literal assignee is refused, including one written to add that attribute through another value', () => {
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:assignee="bob"/>'), SOURCES), /chỉ được là/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="a" flowable:assignee="ke.gian"/>'), SOURCES), /chỉ được là/)
  assert.doesNotThrow(() => validateBpmn(bpmn('<userTask id="u" flowable:assignee="\${initiator}"/>'), SOURCES))
})

test('a nhap_ decision key is refused on a package, with no draft exception, and allowed only by exact shape on a draft', () => {
  const hex = 'a'.repeat(32)
  rejects(() => validatePackage({ bpmn: bpmn(''), dmns: [goodDmn, goodDmn.replace('id="thu_dieuKien"', 'id="nhap_kho"')] }, SOURCES), /nhap_/)
  const context = validateBpmn(bpmn(''), SOURCES)
  const draft = (key) => goodDmn.replace('id="thu_dieuKien"', `id="${key}"`)
  assert.deepEqual(validateDraftDmn(draft(`nhap_${hex}_dieuKien`), context).keys, [`nhap_${hex}_dieuKien`])
  assert.deepEqual(validateDraftDmn(draft(`nhap_${hex}_capDuyet`), context).keys, [`nhap_${hex}_capDuyet`])
  for (const key of ['thu_dieuKien', 'nhap_kho', `nhap_${hex}_khac`, `nhap_${'a'.repeat(31)}_dieuKien`, `nhap_${'A'.repeat(32)}_dieuKien`]) {
    rejects(() => validateDraftDmn(draft(key), context), /chạy thử/)
  }
})

test('the bundled files and the example pass the new checks', () => {
  for (const key of ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']) {
    assert.doesNotThrow(() => validateBpmn(readFileSync(new URL(`../processes/${key}.bpmn20.xml`, import.meta.url), 'utf8'), SOURCES), key)
  }
  assert.doesNotThrow(() => validateBpmn(readFileSync(new URL('../examples/de-nghi-chung/de-nghi-chung.bpmn20.xml', import.meta.url), 'utf8'), SOURCES))
})
```

Append to `app/server/deploy.test.js`:

```js
test('a file named nhap_ is refused before anything reaches the platform: the startup cleanup deletes by that prefix', async () => {
  const gw = async (_s, path) => { throw new Error(`Unexpected ${path}`) }
  await assert.rejects(deployPackage(gw, 'svc', [{ name: 'thu-nghiem.bpmn20.xml', xml: BPMN }, { name: 'nhap_kho.dmn', xml: DMN }], SOURCES), (e) => e.status === 400 && /nhap_/.test(e.message))
})
```

- [ ] **Step 2: Run them.** `cd app && node --test server/validate.test.js server/deploy.test.js`. Expected: FAIL; `validateDraftDmn` is not exported.

- [ ] **Step 3: Implement**

`app/server/definition.js`: add `spec: 'https://dxos.local/spec',` to `NS` (line 12, after `xmlns`).

`app/server/deploy.js`, in `deployPackage` before `const { key } = validatePackage(` (line 84):

```js
  // The prefix of the try-out tables the startup cleanup deletes: a real file must never carry it.
  if (files.some((f) => f.name.startsWith('nhap_'))) throw new HttpError(400, 'Tên tệp không được bắt đầu bằng "nhap_": tên này dành cho bản chạy thử')
```

`app/server/validate.js`, replace `const RESERVED` (line 29):

```js
// le, ne, not and the rest: a DMN input is evaluated as #{<input> <entry>}, where a JUEL word is an operator, not a variable.
export const RESERVED = /^(lookup_|initiator$|screening[A-Z]|documentTemplate$|ledger[A-Z]|last[A-Z]|approv|ai[A-Z]|rule[A-Z]|issue|workerError$|documentId$|capDuyet$|lyDoChuyenCap$|revision|supplement|(?:le|ne|eq|lt|gt|ge|div|mod|and|or|not|empty|null|true|false|instanceof)$)/
// The platform's own approval fields: a start form or the requester's supplement step must not write them (decision
// would turn the step into a review, exceptionNote would unlock issuing). A task with candidate groups may declare them.
const APPROVAL_FIELDS = new Set(['decision', 'comment', 'exceptionNote'])
```

After `const DECISION_KEY` (line 41): `const DRAFT_KEY = /^nhap_[0-9a-f]{32}_(dieuKien|capDuyet)$/`

First lines of `checkBpmnElement` (line 104):

```js
  if (el.namespaceURI === NS.spec) {
    const place = el.localName === 'spec' && isEl(el.parentNode, NS.bpmn, 'extensionElements') && isEl(el.parentNode.parentNode, NS.bpmn, 'process')
    if (!place) problems.push(`Phần tử không được phép: ${where(el)}`)
    if (all(el.attributes).some((a) => !isNamespaceDecl(a))) problems.push('dxos:spec không nhận thuộc tính')
    if (all(el.childNodes).some((c) => c.nodeType === 1)) problems.push('dxos:spec không nhận phần tử con')
    return
  }
```

In `checkExpressions`, replace `values.push([null, ownText(el)])` (line 131):

```js
    // A spec is data in a form: nothing in it reaches Flowable as an expression, and uploads are rebuilt from it.
    if (!isEl(el, NS.spec, 'spec')) values.push([null, ownText(el)])
```

In `validateBpmn`, before `const processes =` (line 194):

```js
  if (byTag(doc, NS.spec, 'spec').length > 1) problems.push('Chỉ được có một dxos:spec')
```

In `validateBpmn`, before `const form = startForm(doc)` (line 239):

```js
  // The two forms a requester fills in.
  for (const owner of [...byTag(doc, NS.bpmn, 'startEvent'), ...byTag(doc, NS.bpmn, 'userTask').filter((t) => t.hasAttributeNS(NS.flowable, 'assignee'))]) {
    for (const p of byTag(owner, NS.flowable, 'formProperty')) {
      if (APPROVAL_FIELDS.has(p.getAttribute('id'))) problems.push(`Biểu mẫu của ${where(owner)} không được khai báo trường "${p.getAttribute('id')}"`)
    }
  }
  for (const t of byTag(doc, NS.bpmn, 'userTask')) {
    // A fixed person would bypass the candidate groups a reviewer is checked against; only the requester's own step has an assignee.
    if (t.hasAttributeNS(NS.flowable, 'assignee') && t.getAttributeNS(NS.flowable, 'assignee') !== '${initiator}') problems.push(`flowable:assignee của ${where(t)} chỉ được là \${initiator}`)
  }
```

Replace the start of `validatePackage` (line 365) and add the draft check before it:

```js
// The tables of a try-out only (§7.6). They reach Flowable through this and never through validatePackage, so the name a
// startup cleanup deletes by can never belong to a real process.
export function validateDraftDmn(xml, context) {
  const { keys } = validateDmn(xml, context)
  if (!keys.length || keys.some((k) => !DRAFT_KEY.test(k))) fail(['Bảng chạy thử chỉ được mang khóa nhap_<32 hex>_dieuKien hoặc nhap_<32 hex>_capDuyet'])
  return { keys }
}
```

and in `validatePackage`, directly after `const keys = dmns.flatMap(…)`:

```js
  if (keys.some((k) => k.startsWith('nhap_'))) fail(['Khóa DMN không được bắt đầu bằng "nhap_": tên này dành cho bản chạy thử'])
```

- [ ] **Step 4: Run them.** `cd app && npm test`. Expected: all pass, including every existing `validate.test.js` case and `example.test.js`.

- [ ] **Step 5: Commit.** `git add app/server && git commit -m "feat(validate): allow one dxos:spec, reserve JUEL words and approval fields, refuse nhap_ and literal assignees"`

### Task 3: `normalizeSpec` and the spec files

**Files:**
- Create: `app/server/spec-normalize.js`, `app/processes/specs/{xac-nhan-sinh-vien,duyet-de-cuong,duyet-to-trinh}.json`, `app/examples/specs/{minimal,company}.json`
- Test: `app/server/spec-normalize.test.js`

**Interfaces:**
- Consumes: nothing (the module has no imports; the form loads it through Vite as `import { normalizeSpec } from '../../../server/spec-normalize.js'` from `web/src/screens/designer/`, checked with `vite build` and `vite --mode mock`).
- Produces: `normalizeSpec(input) -> spec` (any JSON value; never throws; idempotent), `canonical(value)`, `camel(key)`, `keyFromName(name)`, `SPEC_VERSION = 1`.
- A set `key` is kept and a missing one is generated. A partial spec with a blank name gives `key: ''`, and the form leaves `key` off the wire while `baseVersion` is null.

**Agent:** `worker-sonnet`, full code given.

- [ ] **Step 1: Write the failing test**

Create `app/server/spec-normalize.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeSpec, keyFromName, camel, canonical } from './spec-normalize.js'

const base = (over = {}) => ({ name: 'Đề nghị', fields: [], approvals: [], lookups: [], ...over })
const field = (over) => ({ name: 'Mục', type: 'string', required: false, ...over })

test('the module has no import, so the designer form can load it through Vite', () => {
  assert.doesNotMatch(readFileSync(new URL('./spec-normalize.js', import.meta.url), 'utf8'), /^\s*import\s/m)
})

test('a key comes from the name: lowercase ASCII with hyphens, never nhap, always within the decision key limit', () => {
  assert.equal(keyFromName('Đề nghị cấp đồ dùng'), 'de-nghi-cap-do-dung')
  assert.equal(keyFromName('  ĐƠN   xin -- nghỉ! '), 'don-xin-nghi')
  assert.equal(keyFromName('2026 Kế hoạch'), 'qt-2026-ke-hoach')
  assert.equal(keyFromName('Nháp'), 'qt-nhap')
  assert.equal(keyFromName('!!!'), '')
  const long = keyFromName(`${'Đề nghị '.repeat(30)}`)
  assert.ok(long.length <= 64 && camel(long).length <= 55 && !long.endsWith('-'), long)
})

test('ids already set stay; the rest are assigned without touching the counters backwards', () => {
  const out = normalizeSpec(base({ nextFieldNo: 5, nextStepNo: 7, fields: [field({ id: 'docType', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }] }), field({ id: 'title', required: true }), field({})],
    approvals: [{ id: 'ctsvReview', name: 'A' }, { name: 'B' }], lookups: [{ name: 'sv', view: 'students' }, { view: 'can_bo' }] }))
  assert.deepEqual(out.fields.map((f) => f.id), ['docType', 'title', 'muc5'])
  assert.equal(out.nextFieldNo, 6)
  assert.deepEqual(out.approvals.map((a) => a.id), ['ctsvReview', 'buoc7Review'])
  assert.equal(out.nextStepNo, 8)
  assert.deepEqual(out.lookups.map((l) => l.name), ['sv', 'cb'])
})

test('a counter never falls behind an id in use, so a deleted field cannot be rebound to a new one', () => {
  const out = normalizeSpec(base({ nextFieldNo: 1, fields: [field({ id: 'title', required: true }), field({ id: 'muc9' }), field({})] }))
  assert.equal(out.fields[2].id, 'muc10')
  const later = normalizeSpec({ ...out, fields: out.fields.filter((f) => f.id !== 'muc10').concat(field({})) })
  assert.equal(later.fields.at(-1).id, 'muc11')
})

test('title is the first required text field, attachment the single file, and neither is ever note', () => {
  const out = normalizeSpec(base({ fields: [field({ type: 'long', required: true }), field({ required: false }), field({ required: true }), field({ type: 'file' })] }))
  assert.deepEqual(out.fields.map((f) => f.id), ['muc1', 'muc2', 'title', 'attachment'])
  assert.ok(!out.fields.some((f) => f.id === 'note'))
})

// Review Focus 2: the form previews on every step change, so an item has muc<n> before the person ticks "required".
test('an item that already has a generated id becomes title when it is ticked required, and attachment when it becomes a file', () => {
  const first = normalizeSpec(base({ fields: [field({ name: 'Nội dung' }), field({ name: 'Báo giá' })] }))
  assert.deepEqual(first.fields.map((f) => f.id), ['muc1', 'muc2'])
  first.fields[0].required = true
  first.fields[1].type = 'file'
  const second = normalizeSpec(first)
  assert.deepEqual(second.fields.map((f) => f.id), ['title', 'attachment'])
  assert.equal(second.nextFieldNo, 3)
})

test('choices get stable ids from their labels, unique within the item', () => {
  const out = normalizeSpec(base({ fields: [field({ type: 'enum', values: [{ name: 'Văn phòng phẩm' }, { name: 'Văn phòng phẩm' }, { id: 'giu', name: 'Khác' }, { name: '!!!' }] })] }))
  assert.deepEqual(out.fields[0].values.map((v) => v.id), ['van-phong-pham', 'van-phong-pham-2', 'giu', 'gia-tri-4'])
})

test('a lookup name is letters only, unique, and never a JUEL word', () => {
  const out = normalizeSpec(base({ lookups: [{ view: 'can_bo' }, { view: 'can_bo' }, { view: 'loai_e' }, { view: 'nguon_2' }] }))
  assert.deepEqual(out.lookups.map((l) => l.name), ['cb', 'cba', 'lea', 'n'])
  for (const l of out.lookups) assert.match(l.name, /^[a-z]+$/)
})

test('text is trimmed and NFC, a flag that is off is dropped, key order is canonical', () => {
  const out = normalizeSpec(base({ name: ' Đè ', openToAll: false, lookups: [{ name: 'cb', view: 'can_bo', missingOk: false }], ai: { attachment: false, criteria: [], fields: [], context: [] } }))
  assert.equal(out.name, 'Đè')
  assert.ok(!('openToAll' in out) && !('missingOk' in out.lookups[0]) && !('attachment' in out.ai))
  assert.deepEqual(Object.keys(out), [...Object.keys(out)].sort())
  assert.equal(JSON.stringify(canonical({ b: 1, a: { d: 1, c: 2 } })), '{"a":{"c":2,"d":1},"b":1}')
})

test('the result does not change on a second run, and any JSON value is accepted without throwing', () => {
  const once = normalizeSpec(base({ fields: [field({ required: true }), field({})], approvals: [{ name: 'A' }] }))
  assert.deepEqual(normalizeSpec(once), once)
  for (const junk of [null, 5, 'x', [], { fields: 'x', approvals: 5, lookups: {} }, { fields: [null, 1], approvals: [null], lookups: [7] }]) {
    assert.equal(typeof normalizeSpec(junk), 'object')
  }
  let deep = []
  for (let i = 0; i < 100000; i++) deep = [deep]
  assert.doesNotThrow(() => normalizeSpec({ fields: deep }))
  assert.equal(Object.getPrototypeOf(normalizeSpec(JSON.parse('{"__proto__":{"x":1}}'))), Object.prototype)
})

test('a set key is kept, so a saved process is not forked by a rename', () => {
  assert.equal(normalizeSpec({ key: 'cu', name: 'Tên mới' }).key, 'cu')
  assert.equal(normalizeSpec({ name: 'Tên mới' }).key, 'ten-moi')
})
```

- [ ] **Step 2: Run it.** `cd app && node --test server/spec-normalize.test.js`. Expected: FAIL, cannot find `./spec-normalize.js`.

- [ ] **Step 3: Implement**

Create `app/server/spec-normalize.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// Pure and without imports: the BFF uses it and the designer form imports it through Vite, the one web import from
// server/. Two copies could disagree about an id, and an id a rule names must be the same on both sides.
export const SPEC_VERSION = 1
const MAX_KEY = 64
// camel(key) + "_dieuKien" must fit the validator's 64-character decision key.
const MAX_CAMEL = 55
const GENERATED_FIELD = /^muc(\d+)$/
const GENERATED_STEP = /^buoc(\d+)Review$/
// A lookup name becomes the left side of a JUEL comparison, so these words cannot be one.
const JUEL = new Set(['le', 'ne', 'eq', 'lt', 'gt', 'ge', 'div', 'mod', 'and', 'or', 'not', 'empty', 'null', 'true', 'false', 'instanceof'])
const MAX_DEPTH = 8

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '')
export const camel = (key) => String(key).split('-').map((p, i) => (i ? cap(p) : p)).join('')
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const slug = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export function keyFromName(name) {
  let key = slug(name)
  if (!key) return ''
  if (!/^[a-z]/.test(key) || key === 'nhap') key = `qt-${key}`
  while (key.length > MAX_KEY || camel(key).length > MAX_CAMEL) key = key.slice(0, -1)
  return key.replace(/-+$/, '')
}

// Spaces at the ends mean nothing and a person cannot see them; NFC so that a label typed on any keyboard compares equal.
// Deeper than any real spec is left as it is for the schema to refuse: the input is untrusted and recursion has a limit.
function cleanStrings(value, depth = 0) {
  if (typeof value === 'string') return value.trim().normalize('NFC')
  if (depth > MAX_DEPTH) return value
  if (Array.isArray(value)) return value.map((v) => cleanStrings(v, depth + 1))
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanStrings(v, depth + 1)]))
  return value
}

// Sorted keys at every level, so that the same spec always gives the same bytes in the BPMN.
export function canonical(value, depth = 0) {
  if (depth > MAX_DEPTH) return value
  if (Array.isArray(value)) return value.map((v) => canonical(v, depth + 1))
  if (!isObject(value)) return value
  return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k], depth + 1)]))
}

const nextNumber = (given, ids, pattern) => {
  const used = ids.map((id) => pattern.exec(String(id ?? ''))?.[1]).filter(Boolean).map(Number)
  return Math.max(Number.isSafeInteger(given) && given > 0 ? given : 1, ...used.map((n) => n + 1))
}

function fieldIds(fields, start) {
  let n = start
  const canTake = (f) => !f.id || GENERATED_FIELD.test(f.id)
  // A generated id may become title or attachment: the form previews on every step change, so an item often has its
  // muc<n> before the person ticks "required". Any other id set by hand or by a bundled spec stays.
  const files = fields.filter((f) => isObject(f) && f.type === 'file')
  if (files.length === 1 && canTake(files[0]) && !fields.some((f) => f?.id === 'attachment')) files[0].id = 'attachment'
  if (!fields.some((f) => f?.id === 'title')) {
    const first = fields.find((f) => isObject(f) && f.type === 'string' && f.required === true && canTake(f))
    if (first) first.id = 'title'
  }
  for (const f of fields) if (isObject(f) && !f.id) f.id = `muc${n++}`
  return n
}

function enumIds(field) {
  if (!Array.isArray(field.values)) return
  const used = new Set(field.values.map((v) => v?.id).filter(Boolean))
  field.values.forEach((v, i) => {
    if (!isObject(v) || v.id) return
    const base = slug(v.name) || `gia-tri-${i + 1}`
    let id = base
    for (let k = 2; used.has(id); k++) id = `${base}-${k}`
    used.add(id)
    v.id = id
  })
}

function lookupName(view, used) {
  const parts = String(view ?? '').split('_').map((p) => p.replace(/[^a-z]/g, '')).filter(Boolean)
  const base = parts.map((p) => p[0]).join('') || 'nguon'
  let name = base
  for (let i = 0; used.has(name) || JUEL.has(name); i++) name = `${base}${String.fromCharCode(97 + (i % 26)).repeat(Math.floor(i / 26) + 1)}`
  used.add(name)
  return name
}

// Fills in what the form does not ask for and leaves everything already set. Never throws, whatever it is given: the
// schema runs next and reports what is wrong. A key is only generated while none is set: the form drops it while
// creating (baseVersion null) if the name changes, and it is fixed after the first deploy.
export function normalizeSpec(input) {
  const spec = isObject(input) ? cleanStrings(input) : {}
  spec.specVersion ??= SPEC_VERSION
  for (const list of ['managers', 'starterGroups', 'fields', 'lookups', 'rules', 'approvals']) spec[list] ??= []
  if (spec.openToAll !== true) delete spec.openToAll
  if (!spec.key) spec.key = keyFromName(spec.name)

  if (Array.isArray(spec.fields)) {
    const first = nextNumber(spec.nextFieldNo, spec.fields.map((f) => f?.id), GENERATED_FIELD)
    for (const f of spec.fields) {
      if (!isObject(f)) continue
      f.required ??= false
      if (f.type === 'enum') enumIds(f)
    }
    spec.nextFieldNo = fieldIds(spec.fields, first)
  }
  if (Array.isArray(spec.lookups)) {
    const used = new Set(spec.lookups.map((l) => l?.name).filter(Boolean))
    for (const l of spec.lookups) {
      if (!isObject(l)) continue
      if (!l.name) l.name = lookupName(l.view, used)
      if (l.missingOk !== true) delete l.missingOk
    }
  }
  if (Array.isArray(spec.approvals)) {
    let n = nextNumber(spec.nextStepNo, spec.approvals.map((a) => a?.id), GENERATED_STEP)
    for (const a of spec.approvals) if (isObject(a) && !a.id) a.id = `buoc${n++}Review`
    spec.nextStepNo = n
  }
  if (isObject(spec.ai) && spec.ai.attachment !== true) delete spec.ai.attachment
  return canonical(spec)
}
```

- [ ] **Step 4: Run it.** `cd app && node --test server/spec-normalize.test.js`. Expected: PASS.

- [ ] **Step 5: Create the spec files**

The three bundled specs start from `/home/giabao/dev/olp-2026-os/.superpowers/part-e-groundwork/proto/specs/`. Exactly these changes, then canonical order, by this one-off script run from `app/`:

```bash
node --input-type=module <<'E'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { normalizeSpec } from './server/spec-normalize.js'
const P = '/home/giabao/dev/olp-2026-os/.superpowers/part-e-groundwork/proto/specs/'
mkdirSync('processes/specs', { recursive: true })
for (const k of ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']) {
  const raw = JSON.parse(readFileSync(`${P}${k}.json`, 'utf8'))
  // §6.8: the two custom labels become the defaults. §6.1: routing always writes capDuyet. attachment is true or absent.
  for (const a of raw.approvals) delete a.labels
  if (raw.routing) delete raw.routing.var
  if (raw.ai.attachment === false) delete raw.ai.attachment
  Object.assign(raw, { specVersion: 1, nextFieldNo: 1, nextStepNo: 1 })
  // §6.5: the student's letter count may simply have no row.
  if (k === 'xac-nhan-sinh-vien') raw.lookups[1].missingOk = true
  writeFileSync(`processes/specs/${k}.json`, `${JSON.stringify(normalizeSpec(raw), null, 2)}\n`)
}
E
```

Create `app/examples/specs/minimal.json`:

```json
{
  "specVersion": 1,
  "key": "de-nghi-toi-gian",
  "name": "Đề nghị tối giản",
  "description": "Một biểu mẫu, một người duyệt, một phiếu xác nhận. Không tra dữ liệu, không có luật.",
  "department": "Hành chính",
  "nextFieldNo": 2,
  "nextStepNo": 2,
  "managers": ["ban-giam-doc"],
  "starterGroups": ["nhan-vien"],
  "fields": [
    { "id": "title", "name": "Nội dung đề nghị", "type": "string", "required": true },
    { "id": "muc1", "name": "Ghi chú", "type": "string", "required": false }
  ],
  "lookups": [],
  "rules": [],
  "approvals": [
    { "id": "buoc1Review", "name": "Ban Giám đốc duyệt", "group": ["ban-giam-doc"], "decisions": ["duyet", "tu-choi", "bo-sung"] }
  ],
  "document": { "template": "phieu-xac-nhan-chung", "stepName": "Cấp phiếu xác nhận" }
}
```

Create `app/examples/specs/company.json`:

```json
{
  "specVersion": 1,
  "key": "de-nghi-cong-ty",
  "name": "Đề nghị trong công ty",
  "description": "Nhân viên gửi đề nghị, trưởng đơn vị duyệt; người chưa có trong danh sách nhân viên do Ban Giám đốc duyệt.",
  "department": "Hành chính",
  "nextFieldNo": 2,
  "nextStepNo": 3,
  "managers": ["ban-giam-doc"],
  "starterGroups": ["nhan-vien"],
  "fields": [
    { "id": "title", "name": "Nội dung đề nghị", "type": "string", "required": true },
    { "id": "muc1", "name": "Số tiền dự kiến (đồng)", "type": "long", "required": true }
  ],
  "lookups": [
    { "name": "cb", "view": "can_bo", "column": "ma_cb", "from": "initiator" }
  ],
  "rules": [
    { "when": [{ "var": "cb_found", "op": "==", "value": false }], "reason": "Người gửi chưa có trong danh sách nhân viên" },
    { "when": [{ "var": "muc1", "op": "<=", "value": 0 }], "reason": "Số tiền phải lớn hơn 0" }
  ],
  "approvals": [
    { "id": "buoc1Review", "name": "Trưởng đơn vị duyệt", "groupFrom": "cb_nhom_truong_don_vi", "decisions": ["duyet", "tu-choi", "bo-sung"],
      "onlyIf": { "var": "cb_found", "value": true }, "escalateIf": { "var": "cb_found", "value": false } },
    { "id": "buoc2Review", "name": "Ban Giám đốc duyệt", "group": ["ban-giam-doc"], "decisions": ["duyet", "tu-choi", "bo-sung"] }
  ],
  "document": { "template": "phieu-xac-nhan-chung", "stepName": "Cấp phiếu xác nhận" }
}
```

- [ ] **Step 6: Commit.** `git add app/server/spec-normalize* app/processes/specs app/examples/specs && git commit -m "feat(spec): normalizeSpec and the source specs of the bundled and example processes"`

### Task 4: Schema

**Files:**
- Create: `app/server/spec.js`
- Test: `app/server/spec.test.js`

**Interfaces:**
- Consumes: `normalizeSpec`, `camel`, `SPEC_VERSION` (Task 3); `RESERVED`, `NS.spec` (Task 2); `availableTemplates` (E0); `SOURCES` flags (Task 1); the spec files (Task 3).
- Produces, used by E2 through the routes only, since this module is server-only:
  - `validateSpec(spec, { sources, templates = availableTemplates() }) -> [{ step: 1..6, field: string, message: string }]`. `field` is a dotted path such as `name`, `fields.0.name`, `rules.1.when.0.value`, `approvals.0.onlyIf`. Key errors are always on step 1, field `name`. Never throws.
  - `openSpec(doc, { sources, templates? }) -> { spec | null, viewOnlyReason: string | null }`.

**Agent:** `worker-opus`, the rules for `groupFrom` proof and not-found decide who can ever see a request.

- [ ] **Step 1: Write the failing test**

Create `app/server/spec.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeSpec } from './spec-normalize.js'
import { validateSpec, openSpec } from './spec.js'
import { parseXml } from './definition.js'
import { SOURCES } from './test-sources.js'

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const company = () => load('../examples/specs/company.json')
const budget = () => load('../processes/specs/duyet-to-trinh.json')
const check = (spec, options = {}) => validateSpec(spec, { sources: SOURCES, ...options })

// Each case: a change to a valid spec, and the step and field the error must be reported on.
function refuses(name, start, change, step, field) {
  test(`schema: ${name}`, () => {
    const spec = start()
    change(spec)
    const errors = check(spec)
    assert.ok(errors.some((e) => e.step === step && e.field === field), `${step} ${field} in ${JSON.stringify(errors)}`)
    for (const e of errors) assert.equal(typeof e.message, 'string')
  })
}

test('every bundled and example spec passes', () => {
  for (const f of ['../processes/specs/xac-nhan-sinh-vien.json', '../processes/specs/duyet-de-cuong.json', '../processes/specs/duyet-to-trinh.json', '../examples/specs/minimal.json', '../examples/specs/company.json']) {
    assert.deepEqual(check(normalizeSpec(load(f))), [], f)
  }
})

test('any JSON value answers errors and never throws', () => {
  for (const junk of [null, 1, 'x', [], {}, normalizeSpec(null), normalizeSpec({ fields: 'x', lookups: 5, rules: {}, approvals: 'y', routing: 3, ai: 4, document: 5 }),
    normalizeSpec({ fields: [null], lookups: [null], rules: [null], approvals: [null], routing: { cases: [null] }, ai: { criteria: [null], fields: [null], context: [null] }, document: { ledger: {} } })]) {
    assert.ok(validateSpec(junk, { sources: SOURCES }).length > 0, JSON.stringify(junk))
  }
  let deep = []
  for (let i = 0; i < 2000; i++) deep = [deep]
  assert.ok(check({ ...company(), fields: deep }).length > 0)
})

// Text
refuses('a lone surrogate', company, (s) => { s.fields[0].name = 'a\ud800b' }, 2, 'fields.0.name')
refuses('text that is not NFC', company, (s) => { s.description = 'è' }, 1, 'description')
refuses('${ anywhere', company, (s) => { s.ai = { criteria: ['${x}'], fields: [], context: [] } }, 6, 'ai.criteria.0')
refuses('a name over 100', company, (s) => { s.name = 'a'.repeat(101) }, 1, 'name')
refuses('a description over 300', company, (s) => { s.description = 'a'.repeat(301) }, 1, 'description')
refuses('an unknown property', company, (s) => { s.labels = {} }, 1, 'labels')
refuses('an unknown version', company, (s) => { s.specVersion = 2 }, 1, 'specVersion')

// Key: the form shows no key, so its errors are on the name.
for (const key of ['Hoa', '1a', 'a b', 'nhap', 'a'.repeat(65), `${'a'.repeat(56)}`]) refuses(`the key ${key.slice(0, 12)}`, company, (s) => { s.key = key }, 1, 'name')

// Fields
refuses('a duplicate id', company, (s) => { s.fields[1].id = 'title' }, 2, 'fields.1.name')
for (const id of ['initiator', 'lookup_x', 'screeningRule', 'capDuyet', 'moTa', 'phongBan', 'quanLyNhom', 'reason', 'decision', 'comment', 'exceptionNote', 'not', 'le', 'empty', '__proto__', 'constructor', 'cb_x']) {
  refuses(`the reserved id ${id}`, company, (s) => { s.fields[1].id = id }, 2, 'fields.1.name')
}
refuses('a file field not called attachment', company, (s) => { s.fields[1] = { id: 'tep', name: 'Tệp', type: 'file', required: false } }, 2, 'fields.1.type')
refuses('attachment that is not a file', company, (s) => { s.fields[1].id = 'attachment' }, 2, 'fields.1.type')
refuses('two files', company, (s) => { s.fields.push({ id: 'attachment', name: 'A', type: 'file', required: false }, { id: 'tep', name: 'B', type: 'file', required: false }) }, 2, 'fields')
refuses('an enum with no values', company, (s) => { s.fields[1].type = 'enum'; s.fields[1].values = [] }, 2, 'fields.1.values')
refuses('no title', company, (s) => { s.fields[0].id = 'noiDung' }, 2, 'fields')
refuses('a title that is not text', company, (s) => { s.fields[0].type = 'long' }, 2, 'fields.0.type')

// Conditions
refuses('an empty when', company, (s) => { s.rules[0].when = [] }, 4, 'rules.0.when')
refuses('two conditions on one variable', company, (s) => { s.rules[1].when.push({ var: 'muc1', op: '>', value: 5 }) }, 4, 'rules.1.when.1.var')
refuses('text where a number belongs', company, (s) => { s.rules[1].when[0].value = 'abc' }, 4, 'rules.1.when.0.value')
refuses('a number JUEL cannot read', company, (s) => { s.rules[1].when[0].value = 1e21 }, 4, 'rules.1.when.0.value')
refuses('an operator text cannot use', company, (s) => { s.rules[1].when = [{ var: 'title', op: '<', value: 'x' }] }, 4, 'rules.1.when.0.op')
refuses('a quote in a text value', company, (s) => { s.rules[1].when = [{ var: 'title', op: '==', value: 'a"b' }] }, 4, 'rules.1.when.0.value')
refuses('an enum value that does not exist', company, (s) => {
  s.fields[1] = { id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }] }
  s.rules[1].when = [{ var: 'loai', op: '==', value: 'b' }]
}, 4, 'rules.1.when.0.value')
refuses('an optional field as a rule input', company, (s) => { s.fields[1].required = false }, 4, 'rules.1.when.0.var')
refuses('a rule naming a deleted field', company, (s) => { s.fields.splice(1, 1) }, 4, 'rules.1.when.0.var')
refuses('a column and "not found" in one row', company, (s) => { s.rules[1].when = [{ var: 'cb_found', op: '==', value: false }, { var: 'cb_chuc_vu', op: '==', value: 'x' }] }, 4, 'rules.1.when')

// Reasons
refuses('a blank reason', company, (s) => { s.rules[0].reason = '  ' }, 4, 'rules.0.reason')
refuses('"; " in a reason', company, (s) => { s.rules[0].reason = 'a; b' }, 4, 'rules.0.reason')

// Lookups
refuses('a lookup name with digits', company, (s) => { s.lookups[0].name = 'c1' }, 3, 'lookups.0.name')
refuses('a lookup named a JUEL word', company, (s) => { s.lookups[0].name = 'not' }, 3, 'lookups.0.name')
refuses('a view not in the catalog', company, (s) => { s.lookups[0].view = 'documents' }, 3, 'lookups.0.view')
refuses('a column not in the catalog', company, (s) => { s.lookups[0].column = 'luong' }, 3, 'lookups.0.column')
refuses('a personal source by a typed key', company, (s) => { s.lookups[0].from = 'title' }, 3, 'lookups.0.from')
refuses('from an optional field', company, (s) => {
  s.lookups = [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'ghi' }]
  s.fields.push({ id: 'ghi', name: 'Ghi', type: 'string', required: false })
}, 3, 'lookups.0.from')

test('schema: a non-personal source may be read by a typed key, and a later lookup by an earlier column', () => {
  const s = budget()
  assert.deepEqual(check(s), [])
  s.lookups[1].from = 'title'
  assert.deepEqual(check(s), [])
})

// Not found
refuses('a rule on a column with no not-found answer', company, (s) => { s.rules = [{ when: [{ var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: 'L' }] }, 3, 'lookups.0.missingOk')
refuses('a routing case on a column before its not-found case', budget, (s) => { s.routing.cases.reverse() }, 5, 'routing.cases.0.when')
test('schema: missingOk answers "not found" for rules and for routing', () => {
  const s = company()
  s.lookups[0].missingOk = true
  s.rules = [{ when: [{ var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: 'L' }]
  assert.deepEqual(check(s), [])
})

// Approvals
refuses('no approval', company, (s) => { s.approvals = [] }, 5, 'approvals')
refuses('a bad step id', company, (s) => { s.approvals[1].id = 'buoc2' }, 5, 'approvals.1.name')
for (const stem of ['issue', 'issued', 'recheck']) refuses(`the stem ${stem}`, company, (s) => { s.approvals[1].id = `${stem}Review` }, 5, 'approvals.1.name')
refuses('a duplicate step name', company, (s) => { s.approvals[1].name = s.approvals[0].name }, 5, 'approvals.1.name')
refuses('both group and groupFrom', company, (s) => { s.approvals[0].group = ['x'] }, 5, 'approvals.0.group')
refuses('a group crafted to add an attribute', company, (s) => { s.approvals[1].group = ['a" flowable:assignee="b'] }, 5, 'approvals.1.group.0')
refuses('decisions without tu-choi', company, (s) => { s.approvals[1].decisions = ['duyet'] }, 5, 'approvals.1.decisions')
refuses('groupFrom on a column not marked', company, (s) => { s.approvals[0].groupFrom = 'cb_ho_ten' }, 5, 'approvals.0.groupFrom')
refuses('groupFrom with no proof of a found row', company, (s) => { delete s.approvals[0].onlyIf }, 5, 'approvals.0.onlyIf')
refuses('a last step with onlyIf', company, (s) => { s.approvals[1].onlyIf = { var: 'cb_found', value: true } }, 5, 'approvals.1.group')
refuses('a last step with groupFrom', company, (s) => { delete s.approvals[1].group; s.approvals[1].groupFrom = 'cb_nhom_truong_don_vi' }, 5, 'approvals.1.group')
refuses('onlyIf on a form field', company, (s) => { s.approvals[0].onlyIf = { var: 'title', value: 'x' } }, 5, 'approvals.0.onlyIf.var')
refuses('a value JUEL cannot read', company, (s) => { s.approvals[0].escalateIf = { var: 'cb_chuc_vu', value: "a'b" } }, 5, 'approvals.0.escalateIf.value')
refuses('capDuyet with no routing', company, (s) => { s.approvals[0].escalateIf = { var: 'capDuyet', value: 'x' } }, 5, 'approvals.0.escalateIf.var')
refuses('capDuyet with a value routing cannot give', budget, (s) => { s.approvals[0].escalateIf.value = 'khong-co' }, 5, 'approvals.0.escalateIf.value')

// groupFrom through capDuyet: every person not found must have left before the case that yields the step's value.
const headFirst = () => budget()
refuses('groupFrom on a value a not-found case yields', headFirst, (s) => { s.routing.cases[0].value = 'truong-phong' }, 5, 'approvals.0.onlyIf')
refuses('groupFrom when no case answers not found', headFirst, (s) => { s.routing.cases.shift() }, 5, 'approvals.0.onlyIf')
refuses('groupFrom when a case for the value comes first', headFirst, (s) => { s.routing.cases.unshift({ when: [{ var: 'soTien', op: '>', value: 1 }], value: 'truong-phong', reason: 'L' }) }, 5, 'approvals.0.onlyIf')
// Review Focus 3: "not found and over 10 million" leaves the others to fall to the default, a step nobody can see.
refuses('a not-found case that also asks something else', headFirst, (s) => { s.routing.cases[0].when.push({ var: 'soTien', op: '>', value: 10000000 }) }, 5, 'approvals.0.onlyIf')
refuses('capDuyet read after a recheck that did not rerun the route', () => {
  const s = budget()
  s.approvals.unshift({ id: 'truocReview', name: 'Bước trước', group: ['nhan-vien'], decisions: ['duyet', 'tu-choi'], escalateIf: { var: 'cb_found', value: true } })
  return s
}, (_s) => {}, 5, 'approvals.1.onlyIf')

// Managers, starters, routing
refuses('no manager', company, (s) => { s.managers = [] }, 1, 'managers')
refuses('the administrator role as manager', company, (s) => { s.managers = ['quan-tri-quy-trinh'] }, 1, 'managers')
refuses('no starter and not open to all', company, (s) => { s.starterGroups = [] }, 1, 'starterGroups')
refuses('both starters and open to all', company, (s) => { s.openToAll = true }, 1, 'starterGroups')
test('schema: "open to everyone" must be explicit', () => {
  const s = company()
  s.starterGroups = []
  s.openToAll = true
  assert.deepEqual(check(s), [])
})
refuses('routing without a default', budget, (s) => { delete s.routing.default }, 5, 'routing.default')
refuses('routing with no case', budget, (s) => { s.routing.cases = [] }, 5, 'routing.cases')
refuses('a routing value that is not a code', budget, (s) => { s.routing.cases[0].value = 'Ban Giám đốc' }, 5, 'routing.cases.0.value')

// Document
refuses('a template this deployment does not have', company, (s) => { s.document.template = 'khong-co' }, 6, 'document.template')
test('schema: a demo template is refused where availableTemplates leaves it out', () => {
  const s = company()
  s.document.template = 'giay-xac-nhan'
  assert.deepEqual(check(s), [])
  assert.deepEqual(check(s, { templates: ['phieu-phe-duyet', 'phieu-xac-nhan-chung'] }).map((e) => [e.step, e.field]), [[6, 'document.template']])
})
refuses('a ledger on another template', budget, (s) => { s.document.template = 'phieu-xac-nhan-chung' }, 6, 'document.ledger')
refuses('a ledger without a budget lookup', budget, (s) => { s.lookups[1].view = 'hoc_phan'; s.lookups[1].column = 'ma_hp' }, 6, 'document.ledger')
refuses('a ledger whose last step is another group', budget, (s) => { s.approvals[1].group = ['nhan-vien'] }, 6, 'document.ledger')

// AI
const withAi = (ai) => () => ({ ...company(), ai: { criteria: ['Nhóm một'], fields: [], context: [], ...ai } })
refuses('AI with no criteria', withAi({ criteria: [] }), () => {}, 6, 'ai.criteria')
refuses('criteria over 2000', withAi({ criteria: ['a'.repeat(1000), 'a'.repeat(1000)] }), () => {}, 6, 'ai.criteria')
refuses('AI fields with the attachment', withAi({ fields: ['attachment'] }), () => {}, 6, 'ai.fields.0')
refuses('AI context naming a lookup not chosen', withAi({ context: ['khong'] }), () => {}, 6, 'ai.context.0')
refuses('AI reading a file the form may not have', withAi({ attachment: true }), () => {}, 6, 'ai.attachment')

test('openSpec: a spec that fails or cannot be read opens view-only with the reason', () => {
  const xml = (text) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:dxos="https://dxos.local/spec"><process id="x"><extensionElements><dxos:spec>${text}</dxos:spec></extensionElements></process></definitions>`
  const open = (doc) => openSpec(doc, { sources: SOURCES })
  assert.match(open(parseXml('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="x"/></definitions>')).viewOnlyReason, /không có bản thiết kế/)
  assert.match(open(parseXml(xml('{'))).viewOnlyReason, /không đọc được/)
  assert.match(open(parseXml(xml('{"specVersion":2}'))).viewOnlyReason, /phiên bản 2/)
  assert.match(open(parseXml(xml('{"specVersion":1,"name":"x"}'))).viewOnlyReason, /không còn hợp lệ/)
  const good = JSON.stringify(company()).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const opened = open(parseXml(xml(good)))
  assert.equal(opened.viewOnlyReason, null)
  assert.deepEqual(opened.spec, normalizeSpec(company()))
  const { can_bo: _gone, ...rest } = SOURCES
  assert.equal(openSpec(parseXml(xml(good)), { sources: rest }).spec, null, 'a source later unregistered')
})
```

- [ ] **Step 2: Run it.** `cd app && node --test server/spec.test.js`. Expected: FAIL, cannot find `./spec.js`.

- [ ] **Step 3: Implement**

Create `app/server/spec.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// The strict check of a ProcessSpec (spec §6.4). It runs after normalizeSpec and before build, and answers in plain
// Vietnamese on the step and field the form shows. The validator stays the last barrier, but it does not check meaning:
// `soTien > "abc"` passes it and then strands a request at run time. Field paths are dotted: fields.0.name.
import { camel, normalizeSpec, SPEC_VERSION } from './spec-normalize.js'
import { RESERVED } from './validate.js'
import { NS, byTag } from './definition.js'
import { availableTemplates } from './templates.js'

const STEP_OF = { key: 1, specVersion: 1, nextFieldNo: 2, nextStepNo: 5, name: 1, description: 1, department: 1, managers: 1, starterGroups: 1, openToAll: 1,
  fields: 2, lookups: 3, rules: 4, routing: 5, approvals: 5, supplementName: 5, ai: 6, document: 6 }
const ROOT_KEYS = Object.keys(STEP_OF)
const NAME_MAX = 100
const ID = /^[a-zA-Z][a-zA-Z0-9_]*$/
const ENUM_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/
const LOOKUP_NAME = /^[a-z]+$/
const VIEW_OR_COLUMN = /^[a-z][a-z0-9_]*$/
const GROUP = /^[a-z0-9-]+$/
const KEY = /^[a-z][a-z0-9-]*$/
const STEP_ID = /^[a-z][a-zA-Z0-9]*Review$/
const FLOW_VALUE = /^[a-z0-9-]+$/
const NUMBER = /^-?\d+(\.\d+)?$/
const OPS = new Set(['==', '!=', '<', '>', '<=', '>='])
const EQUALITY = new Set(['==', '!='])
const UNSAFE_LITERAL = /["\\$#{}]/
const CONTROL = /\p{Cc}/u
const NOT_FIELD_IDS = new Set(['moTa', 'phongBan', 'quanLyNhom', 'reason', 'decision', 'comment', 'exceptionNote', '__proto__', 'constructor', 'prototype'])
const DECISIONS = new Set(['duyet', 'tu-choi', 'bo-sung'])
const BAD_STEMS = new Set(['issue', 'issued', 'recheck'])

const chars = (text) => [...String(text).normalize('NFC')].length
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const blank = (v) => typeof v !== 'string' || !v.trim()
const list = (v) => (Array.isArray(v) ? v : [])

// Every string of the spec, wherever it sits: no expression may reach the XML, and the file must read the same to xmldom and Flowable.
function* strings(value, path, depth = 0) {
  if (typeof value === 'string') yield [path, value]
  else if (depth > 8) yield [path, null]
  else if (Array.isArray(value)) for (const [i, v] of value.entries()) yield* strings(v, `${path}[${i}]`, depth + 1)
  else if (isObject(value)) for (const [k, v] of Object.entries(value)) yield* strings(v, path ? `${path}.${k}` : k, depth + 1)
}
const stepOfPath = (path) => STEP_OF[/^[a-zA-Z]+/.exec(path)?.[0]] ?? 1

// What a condition may read. kind is number, text or boolean; values lists the ids of an enum field. Only a required
// field, the initiator or a lookup variable can be an input: a missing DMN variable gives no match, which reads as a pass.
function variablesOf(spec, sources) {
  const vars = new Map([['initiator', { kind: 'text' }]])
  for (const f of list(spec.fields)) {
    if (!isObject(f) || !f.required || f.type === 'file') continue
    vars.set(f.id, { kind: f.type === 'long' ? 'number' : 'text', values: f.type === 'enum' ? list(f.values).map((v) => v?.id) : undefined })
  }
  for (const l of list(spec.lookups)) {
    const cot = sourceOf(sources, l?.view)?.cot
    if (!cot) continue
    vars.set(`${l.name}_found`, { kind: 'boolean', lookup: l.name, found: true })
    for (const [c, { kieu }] of Object.entries(cot)) vars.set(`${l.name}_${c}`, { kind: kieu === 'text' ? 'text' : kieu, lookup: l.name })
  }
  return vars
}
const sourceOf = (sources, view) => (typeof view === 'string' && Object.hasOwn(sources, view) ? sources[view] : null)
const isPersonal = (source) => source.ca_nhan !== false

function checkConditions(when, path, step, vars, add) {
  if (!Array.isArray(when) || !when.length) { add(step, path, 'Cần ít nhất một điều kiện'); return [] }
  const seen = new Set()
  const read = new Set()
  when.forEach((c, i) => {
    const at = `${path}[${i}]`
    if (!isObject(c) || Object.keys(c).some((k) => !['var', 'op', 'value', 'ref'].includes(k))) { add(step, at, 'Điều kiện không hợp lệ'); return }
    const left = vars.get(c.var)
    if (!left) { add(step, `${at}.var`, 'Điều kiện đọc một mục không còn tồn tại hoặc không bắt buộc'); return }
    if (seen.has(c.var)) add(step, `${at}.var`, 'Mỗi mục chỉ được so sánh một lần trong một điều kiện')
    seen.add(c.var)
    if (!OPS.has(c.op)) add(step, `${at}.op`, 'Phép so sánh không hợp lệ')
    else if (left.kind !== 'number' && !EQUALITY.has(c.op)) add(step, `${at}.op`, 'Chỉ so sánh lớn, nhỏ với mục kiểu số')
    if (Object.hasOwn(c, 'ref') === Object.hasOwn(c, 'value')) { add(step, at, 'Cần so với đúng một giá trị hoặc một mục khác'); return }
    if (Object.hasOwn(c, 'ref')) {
      const right = vars.get(c.ref)
      if (!right) add(step, `${at}.ref`, 'Điều kiện đọc một mục không còn tồn tại hoặc không bắt buộc')
      else if (right.kind !== left.kind) add(step, `${at}.ref`, 'Hai mục so sánh phải cùng kiểu')
      if (left.lookup && !left.found) read.add(left.lookup)
      if (right?.lookup && !right.found) read.add(right.lookup)
      return
    }
    if (left.lookup && !left.found) read.add(left.lookup)
    const v = c.value
    if (left.kind === 'number' && !(typeof v === 'number' && Number.isFinite(v) && NUMBER.test(String(v)))) add(step, `${at}.value`, 'Giá trị phải là số')
    if (left.kind === 'boolean' && typeof v !== 'boolean') add(step, `${at}.value`, 'Giá trị phải là đúng hoặc sai')
    if (left.kind === 'text') {
      if (typeof v !== 'string') add(step, `${at}.value`, 'Giá trị phải là chữ')
      else if (UNSAFE_LITERAL.test(v)) add(step, `${at}.value`, 'Giá trị không được chứa các ký tự " \\ $ # { }')
      else if (left.values && !left.values.includes(v)) add(step, `${at}.value`, 'Giá trị không có trong danh sách lựa chọn')
    }
  })
  // A column of a lookup that found nothing holds a default, so such a row cannot also ask for "not found".
  for (const l of read) {
    if (when.some((c) => c?.var === `${l}_found` && !(c.op === '==' && c.value === true))) add(step, path, `Điều kiện đọc cột của nguồn "${l}" chỉ được đi cùng "tìm thấy"`)
  }
  return [...read]
}

const hasNotFound = (when, lookup) => list(when).some((c) => c?.var === `${lookup}_found` && c.op === '==' && c.value === false)
// Only a case that asks nothing else sends every person not found there: "not found and over 10 million" lets the others fall through.
const onlyNotFound = (when, lookup) => list(when).length === 1 && hasNotFound(when, lookup)

function checkReason(reason, path, step, add) {
  if (blank(reason)) add(step, path, 'Hãy nhập lý do')
  else if (UNSAFE_LITERAL.test(reason)) add(step, path, 'Lý do không được chứa các ký tự " \\ $ # { }')
  else if (reason.includes('; ')) add(step, path, 'Lý do không được chứa dấu "; "')
}

function checkName(value, path, step, add) {
  if (blank(value)) add(step, path, 'Hãy nhập tên')
  else if (chars(value) > NAME_MAX) add(step, path, `Tên tối đa ${NAME_MAX} ký tự`)
}

function checkGroups(groups, path, step, add) {
  for (const [i, g] of groups.entries()) if (typeof g !== 'string' || !GROUP.test(g)) add(step, `${path}[${i}]`, 'Mã nhóm không hợp lệ')
}

// checkFields, checkDocument, checkAi: the rules listed under this block.

function checkLookups(spec, sources, add) {
  if (!Array.isArray(spec.lookups)) { add(3, 'lookups', 'Danh sách nguồn không hợp lệ'); return }
  const earlier = new Set(['initiator'])
  const required = new Set(list(spec.fields).filter((f) => isObject(f) && f.required && f.type !== 'file').map((f) => f.id))
  const names = new Set()
  spec.lookups.forEach((l, i) => {
    const at = `lookups[${i}]`
    if (!isObject(l)) { add(3, at, 'Nguồn không hợp lệ'); return }
    for (const k of Object.keys(l)) if (!['name', 'view', 'column', 'from', 'missingOk'].includes(k)) add(3, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    if (typeof l.name !== 'string' || !LOOKUP_NAME.test(l.name) || RESERVED.test(l.name)) add(3, `${at}.name`, 'Tên nguồn không hợp lệ')
    if (names.has(l.name)) add(3, `${at}.name`, 'Tên nguồn bị trùng')
    names.add(l.name)
    const source = sourceOf(sources, l.view)
    if (!source || !VIEW_OR_COLUMN.test(l.view)) { add(3, `${at}.view`, 'Nguồn dữ liệu chưa được đăng ký'); return }
    if (typeof l.column !== 'string' || !VIEW_OR_COLUMN.test(l.column) || !Object.hasOwn(source.cot, l.column)) add(3, `${at}.column`, 'Nguồn không có cột này')
    if (typeof l.from !== 'string') add(3, `${at}.from`, 'Hãy chọn tra theo gì')
    else if (!earlier.has(l.from) && !required.has(l.from)) add(3, `${at}.from`, 'Chỉ tra theo người gửi, một mục bắt buộc hoặc cột của nguồn trước')
    // A requester must not read a colleague's row, or choose an approver, by typing a key.
    else if (isPersonal(source) && !earlier.has(l.from)) add(3, `${at}.from`, 'Nguồn chứa dữ liệu cá nhân chỉ tra theo người gửi hoặc cột của nguồn trước')
    for (const c of Object.keys(source.cot)) earlier.add(`${l.name}_${c}`)
  })
}

function checkRules(spec, vars, add) {
  if (!Array.isArray(spec.rules)) { add(4, 'rules', 'Danh sách luật không hợp lệ'); return }
  const reads = new Set()
  spec.rules.forEach((r, i) => {
    const at = `rules[${i}]`
    if (!isObject(r)) { add(4, at, 'Luật không hợp lệ'); return }
    for (const k of Object.keys(r)) if (!['when', 'reason'].includes(k)) add(4, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    for (const l of checkConditions(r.when, `${at}.when`, 4, vars, add)) reads.add(l)
    checkReason(r.reason, `${at}.reason`, 4, add)
  })
  // Without this a person with no record passes every rule on that lookup, through the automatic guard.
  for (const name of reads) {
    if (spec.rules.some((r) => hasNotFound(r?.when, name)) || list(spec.lookups).some((l) => l?.name === name && l.missingOk)) continue
    const index = list(spec.lookups).findIndex((l) => l?.name === name)
    add(3, `lookups[${index}].missingOk`, `Hãy chọn "Không tìm thấy thì" cho nguồn "${name}"`)
  }
}

function checkRouting(spec, vars, add) {
  if (spec.routing === undefined) return
  if (!isObject(spec.routing)) { add(5, 'routing', 'Phân cấp duyệt không hợp lệ'); return }
  const { cases, default: fallback } = spec.routing
  for (const k of Object.keys(spec.routing)) if (!['cases', 'default'].includes(k)) add(5, `routing.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
  if (typeof fallback !== 'string' || !FLOW_VALUE.test(fallback)) add(5, 'routing.default', 'Cần một cấp duyệt mặc định')
  // A table with no input columns has never run on Flowable, and routing with no case decides nothing.
  if (!Array.isArray(cases) || !cases.length) { add(5, 'routing.cases', 'Cần ít nhất một trường hợp'); return }
  cases.forEach((c, i) => {
    const at = `routing.cases[${i}]`
    if (!isObject(c)) { add(5, at, 'Trường hợp không hợp lệ'); return }
    for (const k of Object.keys(c)) if (!['when', 'value', 'reason'].includes(k)) add(5, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    if (typeof c.value !== 'string' || !FLOW_VALUE.test(c.value)) add(5, `${at}.value`, 'Cấp duyệt chỉ gồm chữ thường, số và dấu gạch ngang')
    checkReason(c.reason, `${at}.reason`, 5, add)
    for (const l of checkConditions(c.when, `${at}.when`, 5, vars, add)) {
      const handled = cases.slice(0, i).some((e) => hasNotFound(e?.when, l)) || list(spec.lookups).some((x) => x?.name === l && x.missingOk)
      // Otherwise a person with no record falls to the default, usually the lowest approver.
      if (!handled) add(5, `${at}.when`, `Cần một trường hợp "không tìm thấy" của nguồn "${l}" đứng trước`)
    }
  })
}

// onlyIf and escalateIf decide who approves, so they never read a form field (the sender would choose the path).
function checkFlowCondition(c, path, spec, vars, add) {
  if (!isObject(c) || Object.keys(c).some((k) => !['var', 'value'].includes(k))) { add(5, path, 'Điều kiện của bước không hợp lệ'); return }
  if (c.var === 'capDuyet') {
    if (!isObject(spec.routing)) { add(5, `${path}.var`, 'Quy trình chưa có phân cấp duyệt'); return }
    const allowed = [...list(spec.routing.cases).map((x) => x?.value), spec.routing.default]
    if (!allowed.includes(c.value)) add(5, `${path}.value`, 'Giá trị không phải một cấp duyệt của quy trình')
    return
  }
  const info = vars.get(c.var)
  if (!info?.lookup) { add(5, `${path}.var`, 'Chỉ dùng cấp duyệt hoặc dữ liệu tra từ nguồn, không dùng mục người gửi điền'); return }
  const okValue = info.kind === 'boolean' ? typeof c.value === 'boolean'
    : info.kind === 'number' ? Number.isSafeInteger(c.value) : typeof c.value === 'string' && FLOW_VALUE.test(c.value)
  if (!okValue) add(5, `${path}.value`, 'Giá trị không đúng kiểu của dữ liệu này')
}

// A step whose group comes from a lookup is seen by nobody when the lookup found nothing, so the spec must prove it is
// reached only after a found row.
function groupFromReached(spec, a, index, lookup) {
  const found = `${lookup}_found`
  if (a.onlyIf?.var === found && a.onlyIf.value === true) return true
  if (a.onlyIf?.var !== 'capDuyet' || !isObject(spec.routing)) return false
  const cases = list(spec.routing.cases)
  const v = a.onlyIf.value
  if (cases.some((c) => c?.value === v && hasNotFound(c.when, lookup))) return false
  const firstOnly = cases.findIndex((c) => onlyNotFound(c?.when, lookup))
  if (firstOnly < 0) return false
  const firstV = cases.findIndex((c) => c?.value === v)
  // The default counts as last, so a case at firstOnly always precedes it.
  if (firstV >= 0 && firstV < firstOnly) return false
  // A recheck that does not rerun the route leaves capDuyet from before the lookup changed.
  return !list(spec.approvals).slice(0, index).some((e) => e?.escalateIf && e.escalateIf.var !== 'capDuyet')
}

function checkApprovals(spec, sources, vars, add) {
  if (!Array.isArray(spec.approvals)) { add(5, 'approvals', 'Danh sách bước duyệt không hợp lệ'); return }
  if (!spec.approvals.length) add(5, 'approvals', 'Cần ít nhất một bước duyệt')
  const ids = new Set()
  const names = new Set()
  const last = spec.approvals.length - 1
  spec.approvals.forEach((a, i) => {
    const at = `approvals[${i}]`
    if (!isObject(a)) { add(5, at, 'Bước duyệt không hợp lệ'); return }
    for (const k of Object.keys(a)) if (!['id', 'name', 'group', 'groupFrom', 'decisions', 'onlyIf', 'escalateIf'].includes(k)) add(5, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    checkName(a.name, `${at}.name`, 5, add)
    // The approval trail joins on names (progress.js:49).
    if (names.has(a.name)) add(5, `${at}.name`, 'Tên bước duyệt bị trùng')
    names.add(a.name)
    if (typeof a.id !== 'string' || !STEP_ID.test(a.id) || BAD_STEMS.has(a.id.replace(/Review$/, ''))) add(5, `${at}.name`, 'Mã bước duyệt không hợp lệ')
    if (ids.has(a.id)) add(5, `${at}.name`, 'Mã bước duyệt bị trùng')
    ids.add(a.id)
    const decisions = list(a.decisions)
    if (!decisions.includes('duyet') || !decisions.includes('tu-choi') || decisions.some((d) => !DECISIONS.has(d)) || new Set(decisions).size !== decisions.length) {
      add(5, `${at}.decisions`, 'Bước duyệt phải có Duyệt và Từ chối, và chỉ thêm Yêu cầu bổ sung')
    }
    if (Object.hasOwn(a, 'group') === Object.hasOwn(a, 'groupFrom')) add(5, `${at}.group`, 'Chọn nhóm cố định hoặc một cột của nguồn')
    else if (Object.hasOwn(a, 'group')) {
      if (!Array.isArray(a.group) || !a.group.length) add(5, `${at}.group`, 'Hãy chọn nhóm duyệt')
      else checkGroups(a.group, `${at}.group`, 5, add)
    } else {
      const lookup = list(spec.lookups).find((l) => typeof a.groupFrom === 'string' && l?.name && a.groupFrom.startsWith(`${l.name}_`))
      const column = lookup && a.groupFrom.slice(lookup.name.length + 1)
      if (!lookup || !list(sourceOf(sources, lookup.view)?.cot_nhom_duyet).includes(column)) add(5, `${at}.groupFrom`, 'Cột này không được đánh dấu là nhóm duyệt')
      else if (!groupFromReached(spec, a, i, lookup.name)) add(5, `${at}.onlyIf`, 'Bước này chỉ được chạy khi đã tìm thấy dòng dữ liệu của nguồn')
    }
    if (a.onlyIf !== undefined) checkFlowCondition(a.onlyIf, `${at}.onlyIf`, spec, vars, add)
    if (a.escalateIf !== undefined) checkFlowCondition(a.escalateIf, `${at}.escalateIf`, spec, vars, add)
    if (i === last && (a.onlyIf !== undefined || a.escalateIf !== undefined || a.groupFrom !== undefined)) {
      add(5, `${at}.group`, 'Bước cuối phải luôn chạy và có nhóm duyệt cố định, để mọi hồ sơ đều qua một người')
    }
  })
}

const dotted = (errors) => errors.map((e) => ({ ...e, field: e.field.replace(/\[(\d+)\]/g, '.$1') }))

// Returns [{ step, field, message }], empty when the spec may be built. Never throws on any JSON value.
export function validateSpec(spec, { sources, templates = availableTemplates() }) {
  const errors = []
  const add = (step, field, message) => { errors.push({ step, field, message }) }
  if (!isObject(spec)) return [{ step: 1, field: 'name', message: 'Bản thiết kế không hợp lệ' }]
  for (const k of Object.keys(spec)) if (!ROOT_KEYS.includes(k)) add(1, k, `Thuộc tính "${k}" không được hỗ trợ`)
  for (const [path, value] of strings(spec, '')) {
    const step = stepOfPath(path)
    if (value === null) add(step, path, 'Dữ liệu lồng quá sâu')
    else if (value !== value.normalize('NFC') || !value.isWellFormed() || CONTROL.test(value)) add(step, path, 'Có ký tự không hợp lệ')
    else if (value.includes('${') || value.includes('#{')) add(step, path, 'Không được chứa ${ hoặc #{')
  }
  if (errors.some((e) => e.message === 'Dữ liệu lồng quá sâu')) return dotted(errors)

  if (spec.specVersion !== SPEC_VERSION) add(1, 'specVersion', `Phiên bản bản thiết kế không được hỗ trợ: ${String(spec.specVersion)}`)
  checkName(spec.name, 'name', 1, add)
  // The form shows no key: its errors belong to the name it comes from (§6.2).
  if (typeof spec.key !== 'string' || !KEY.test(spec.key) || spec.key.length > 64 || camel(spec.key).length > 55 || spec.key === 'nhap') {
    if (!blank(spec.name)) add(1, 'name', 'Tên này không tạo được khóa quy trình hợp lệ')
  }
  for (const [name, value, max] of [['description', spec.description, 300], ['department', spec.department, 80]]) {
    if (value !== undefined && (typeof value !== 'string' || chars(value) > max)) add(1, name, `Tối đa ${max} ký tự`)
  }
  if (!Array.isArray(spec.managers) || !spec.managers.length) add(1, 'managers', 'Hãy chọn nhóm quản lý')
  else {
    checkGroups(spec.managers, 'managers', 1, add)
    if (spec.managers.includes('quan-tri-quy-trinh')) add(1, 'managers', 'Nhóm quản lý phải là một đơn vị, không phải vai trò quản trị quy trình')
  }
  const groups = Array.isArray(spec.starterGroups) ? spec.starterGroups : null
  if (!groups) add(1, 'starterGroups', 'Danh sách người gửi không hợp lệ')
  else {
    checkGroups(groups, 'starterGroups', 1, add)
    if (spec.openToAll === true ? groups.length > 0 : !groups.length) add(1, 'starterGroups', 'Hãy chọn nhóm được gửi, hoặc chọn "Mọi người"')
  }
  for (const n of ['nextFieldNo', 'nextStepNo']) if (!Number.isSafeInteger(spec[n]) || spec[n] < 1) add(STEP_OF[n], n, 'Bộ đếm mã không hợp lệ')
  if (spec.supplementName !== undefined) checkName(spec.supplementName, 'supplementName', 5, add)

  const sourcesKnown = sources ?? {}
  const lookupNames = list(spec.lookups).map((l) => l?.name).filter((n) => typeof n === 'string')
  checkFields(spec, lookupNames, add)
  checkLookups(spec, sourcesKnown, add)
  const vars = variablesOf(spec, sourcesKnown)
  checkRules(spec, vars, add)
  checkRouting(spec, vars, add)
  checkApprovals(spec, sourcesKnown, vars, add)
  checkDocument(spec, new Set(templates), add)
  checkAi(spec, add)
  return dotted(errors)
}

// What the form may open from a deployed BPMN. The BPMN decides at run time; a spec that fails here only means view-only.
export function openSpec(doc, { sources, templates }) {
  const element = byTag(doc, NS.spec, 'spec')[0]
  if (!element) return { spec: null, viewOnlyReason: 'Quy trình này được tải lên bằng tệp, không có bản thiết kế' }
  let raw
  try { raw = JSON.parse(element.textContent) } catch { return { spec: null, viewOnlyReason: 'Bản thiết kế trong tệp không đọc được' } }
  const spec = normalizeSpec(raw)
  if (spec.specVersion !== SPEC_VERSION) return { spec: null, viewOnlyReason: `Bản thiết kế dùng phiên bản ${String(spec.specVersion)}, hệ thống này chưa hỗ trợ` }
  const errors = validateSpec(spec, { sources, ...(templates && { templates }) })
  if (errors.length) return { spec: null, viewOnlyReason: `Bản thiết kế không còn hợp lệ: ${errors[0].message}` }
  return { spec, viewOnlyReason: null }
}
```

The three functions left out take `(spec, lookupNames, add)`, `(spec, templates, add)` and `(spec, add)`, are called from `validateSpec` as shown, and enforce exactly:
- `checkFields`, step 2, paths `fields[i].<key>`: allowed keys `id, name, type, required, values`; `checkName`; `required` boolean; `type` one of `string, long, enum, file`. `id` matches `ID` (error on `.name`), is unique, is not `RESERVED`, not in `NOT_FIELD_IDS`, does not start with `<lookup>_`. Id `title`: type `string` and required, else error on `.type`. Type `file` needs id `attachment`, and id `attachment` needs type `file`, both on `.type`. An enum needs a non-empty `values` (`.values`), each with `checkName` and an id matching `ENUM_ID`, unique within the field (`.values[j].name`); `values` on another type is an error on `.values`. On path `fields`: more than one file; not exactly one `title`; not an array.
- `checkDocument`, step 6: `document` an object (else on `document.template`); keys `template, stepName, ledger`; `template` in `templates` (`document.template`); `checkName` on `stepName`. With `ledger`: `template` is `phieu-phe-duyet`, some lookup has view `dinh_muc_con_lai`, the last approval's `group` includes `ban-giam-doc`, else on `document.ledger`, because `issue_document` hard-codes that group (`003_ledger.sql:155`); `amount` names a required `long` field (`document.ledger.amount`); `unit` starts with `<lookup>_` (`document.ledger.unit`).
- `checkAi`, step 6, only if `ai` is present: keys `criteria, normal, fields, context, attachment`. `criteria` a non-empty array of non-blank lines, at most 2000 characters joined by a line end (`ai.criteria`); `normal`, if present, likewise, at most 1000 (`ai.normal`). Each of `fields` a form field other than `attachment` (`ai.fields[i]`); an empty list needs a field `title` or `note` (`ai.fields`). Each of `context` a declared lookup (`ai.context[i]`). `attachment`, if present, is `true` and a required field `attachment` exists (`ai.attachment`).

- [ ] **Step 4: Run it.** `cd app && node --test server/spec.test.js`. Expected: PASS.

- [ ] **Step 5: Commit.** `git add app/server/spec.js app/server/spec.test.js && git commit -m "feat(spec): strict schema with errors per step and field"`

### Task 5: Builder

**Files:**
- Create: `app/server/builder.js`
- Test: `app/server/builder.test.js`

**Interfaces:**
- Consumes: `canonical`, `camel` (Task 3); `validatePackage`, `NS.spec` (Task 2); the spec files (Task 3).
- Produces: `build(spec, sources) -> { bpmn: string, dmns: { 'dieu-kien'?: string, 'cap-duyet'?: string } }`, pure and deterministic; `packageFiles(key, { bpmn, dmns }) -> [{ name, xml }]`, BPMN first.

The prototype (`/home/giabao/dev/olp-2026-os/.superpowers/part-e-groundwork/proto/builder.mjs`) is the origin. This differs from it on purpose: §6.3 omission; one escaper with char references for tab and line ends; no `labels`; no registry text in DMN labels; no `routing.var`; flow ids that cannot collide (`gwDecision<S>`, `enter<S>`, `done<S>`, `approved<S>`, `escalate<S>`, not `gw<S>`, `to<S>`, `escalate`, `toIssue`: stems such as `rule` or a second `escalateIf` produced duplicates); the spec is always embedded.

**Agent:** `worker-opus`, flow generation and its omission rules.

- [ ] **Step 1: Write the failing test**

Create `app/server/builder.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build, packageFiles } from './builder.js'
import { normalizeSpec } from './spec-normalize.js'
import { parseXml, byTag, NS, dataObjects, startForm, all } from './definition.js'
import { flowGraph, planSteps } from './progress.js'
import { validatePackage } from './validate.js'
import { pinDecisions } from './deploy.js'
import { SOURCES } from './test-sources.js'

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const minimal = () => normalizeSpec(load('../examples/specs/minimal.json'))
const company = () => normalizeSpec(load('../examples/specs/company.json'))
const graphOf = (bpmn) => flowGraph(parseXml(bpmn))
const ids = (bpmn) => byTag(parseXml(bpmn), NS.bpmn, '*').map((e) => e.getAttribute('id')).filter(Boolean)
const valid = ({ bpmn, dmns }) => validatePackage({ bpmn, dmns: Object.values(dmns) }, SOURCES)
const flowTo = (g, from) => g.next.get(from)

test('the minimal spec has no lookup, rule or recheck step, no DMN, and keeps the screening step', () => {
  const out = build(minimal(), SOURCES)
  assert.deepEqual(out.dmns, {})
  assert.deepEqual(valid(out), { key: 'de-nghi-toi-gian', decisions: [] })
  const g = graphOf(out.bpmn)
  for (const gone of ['lookup', 'rule', 'route', 'recheckLookup', 'recheckRule']) assert.ok(!g.nodes.has(gone), gone)
  assert.deepEqual(flowTo(g, 'start'), ['screen'])
  assert.equal(dataObjects(parseXml(out.bpmn)).screeningRule, undefined)
})

// Review Focus 1: the first process a company makes. The prototype sent this to a lookup step that does not exist.
test('a process with no data still offers a supplement that returns to screening, and goes from the last person to the paper', () => {
  const g = graphOf(build(minimal(), SOURCES).bpmn)
  assert.deepEqual(flowTo(g, 'supplement'), ['screen'])
  assert.deepEqual(flowTo(g, 'gwDecisionBuoc1'), ['issue', 'end-rejected', 'supplement'])
  assert.deepEqual(flowTo(g, 'gwIssued'), ['end-approved', 'buoc1Review'])
})

test('omission: rules without lookups, lookups without rules, routing alone', () => {
  const rules = { ...minimal(), fields: [...minimal().fields, { id: 'soTien', name: 'Số tiền', type: 'long', required: true }], rules: [{ when: [{ var: 'soTien', op: '>', value: 5 }], reason: 'Lớn' }] }
  const a = build(rules, SOURCES)
  assert.deepEqual(Object.keys(a.dmns), ['dieu-kien'])
  assert.ok(valid(a))
  assert.deepEqual(flowTo(graphOf(a.bpmn), 'start'), ['rule'])
  assert.deepEqual(flowTo(graphOf(a.bpmn), 'recheckRule'), ['issue'])
  assert.ok(!graphOf(a.bpmn).nodes.has('lookup'))

  const looked = { ...minimal(), lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }] }
  const b = build(looked, SOURCES)
  assert.deepEqual(b.dmns, {})
  assert.ok(valid(b))
  assert.deepEqual(flowTo(graphOf(b.bpmn), 'lookup'), ['screen'])
  assert.deepEqual(flowTo(graphOf(b.bpmn), 'recheckLookup'), ['issue'])

  const routed = { ...rules, rules: [], routing: { cases: [{ when: [{ var: 'soTien', op: '>', value: 5 }], value: 'cao', reason: 'Lớn' }], default: 'thap' } }
  const c = build(routed, SOURCES)
  assert.deepEqual(Object.keys(c.dmns), ['cap-duyet'])
  assert.ok(valid(c))
  assert.deepEqual(flowTo(graphOf(c.bpmn), 'start'), ['route'])
  assert.deepEqual(flowTo(graphOf(c.bpmn), 'route'), ['screen'])
})

test('escalateIf rechecks, then goes on only if it matches, otherwise straight to issuing; a route reruns only if it reads capDuyet', () => {
  const g = graphOf(build(company(), SOURCES).bpmn)
  assert.deepEqual(flowTo(g, 'gwDecisionBuoc1'), ['recheckLookup', 'end-rejected', 'supplement'])
  assert.deepEqual(flowTo(g, 'recheckLookup'), ['recheckRule'])
  assert.deepEqual(flowTo(g, 'recheckRule'), ['gwAfterBuoc1'])
  assert.deepEqual(flowTo(g, 'gwAfterBuoc1'), ['buoc2Review', 'issue'])
  assert.deepEqual(flowTo(g, 'buoc2Lookup'), ['buoc2Rule'], 'the second recheck has its own steps')
  const routed = normalizeSpec(load('../processes/specs/duyet-to-trinh.json'))
  assert.deepEqual(flowTo(graphOf(build(routed, SOURCES).bpmn), 'recheckRule'), ['recheckRoute'])
  routed.approvals[0].escalateIf = { var: 'cb_found', value: false }
  assert.deepEqual(flowTo(graphOf(build(routed, SOURCES).bpmn), 'recheckRule'), ['gwAfterTp'], 'no route unless escalateIf reads capDuyet')
})

test('exceptionNote is on the last step and on a step with escalateIf, not on any other', () => {
  const spec = company()
  spec.approvals.unshift({ id: 'dauReview', name: 'Đầu', group: ['nhan-vien'], decisions: ['duyet', 'tu-choi'] })
  const doc = parseXml(build(spec, SOURCES).bpmn)
  const has = (id) => byTag(byTag(doc, NS.bpmn, 'userTask').find((t) => t.getAttribute('id') === id), NS.flowable, 'formProperty').some((p) => p.getAttribute('id') === 'exceptionNote')
  assert.deepEqual(['dauReview', 'buoc1Review', 'buoc2Review'].map(has), [false, true, true])
})

test('no id is used twice, whatever the steps are called or how many escalate', () => {
  const step = (id, extra = {}) => ({ id, name: id, group: ['a'], decisions: ['duyet', 'tu-choi', 'bo-sung'], ...extra })
  const up = { escalateIf: { var: 'cb_found', value: false } }
  const spec = { ...minimal(), lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }], rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'K' }],
    approvals: [step('ruleReview', { onlyIf: { var: 'cb_found', value: true }, ...up }), step('routeReview', { onlyIf: { var: 'cb_found', value: true }, ...up }), step('screenReview', up), step('lookupReview', up),
      step('xReview', { onlyIf: { var: 'cb_found', value: true } }), step('entryXReview', { onlyIf: { var: 'cb_found', value: true } }), step('afterXReview', up), step('decisionXReview'), step('lastReview')] }
  const out = build(spec, SOURCES)
  const seen = ids(out.bpmn)
  assert.deepEqual(seen.filter((id, i) => seen.indexOf(id) !== i), [])
  assert.ok(valid(out))
})

test('the _found guard goes before the first column of a lookup, unless the row already asks about found', () => {
  const spec = { ...company(), lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator', missingOk: true }],
    rules: [{ when: [{ var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: 'A' }, { when: [{ var: 'cb_found', op: '==', value: true }, { var: 'cb_ho_ten', op: '==', value: 'y' }], reason: 'B' }] }
  const dmn = parseXml(build(spec, SOURCES).dmns['dieu-kien'])
  const text = (e) => byTag(e, NS.dmn, 'text')[0].textContent
  assert.deepEqual(byTag(dmn, NS.dmn, 'inputExpression').map(text), ['cb_found', 'cb_chuc_vu', 'cb_ho_ten'])
  assert.deepEqual(byTag(dmn, NS.dmn, 'rule').map((r) => byTag(r, NS.dmn, 'inputEntry').map(text)), [['== true', '== "x"', '-'], ['== true', '-', '== "y"']])
})

test('what is built is deterministic and does not depend on key order or on registry labels', () => {
  const spec = company()
  const shuffled = Object.fromEntries(Object.entries(spec).reverse())
  assert.equal(build(shuffled, SOURCES).bpmn, build(spec, SOURCES).bpmn)
  const relabelled = structuredClone(SOURCES)
  relabelled.can_bo.nhan = 'Tên khác'
  relabelled.can_bo.cot.ma_cb.nhan = 'Nhãn khác'
  assert.deepEqual(build(spec, relabelled), build(spec, SOURCES))
})

test('every string survives the XML: quote, <, &, ${ and a line end read back as they went in', () => {
  const nasty = 'a"b<c>d&e${f}\ng\th'
  const spec = { ...minimal(), name: nasty, description: nasty, department: nasty, managers: ['m'], starterGroups: ['s'],
    fields: [{ id: 'title', name: nasty, type: 'string', required: true }, { id: 'loai', name: nasty, type: 'enum', required: true, values: [{ id: 'a', name: nasty }] }],
    rules: [{ when: [{ var: 'title', op: '==', value: nasty }], reason: nasty }],
    routing: { cases: [{ when: [{ var: 'title', op: '!=', value: nasty }], value: 'v', reason: nasty }], default: 'd' },
    approvals: [{ id: 'aReview', name: nasty, group: ['g'], decisions: ['duyet', 'tu-choi', 'bo-sung'] }], supplementName: nasty,
    ai: { criteria: [nasty.replace('\n', ' ')], normal: [nasty.replace('\n', ' ')], fields: ['title'], context: [] }, document: { template: 'phieu-phe-duyet', stepName: nasty } }
  const { bpmn, dmns } = build(spec, SOURCES)
  const doc = parseXml(bpmn)
  const proc = byTag(doc, NS.bpmn, 'process')[0]
  assert.equal(proc.getAttribute('name'), nasty)
  const byId = (id) => byTag(doc, NS.bpmn, '*').find((e) => e.getAttribute('id') === id)
  for (const id of ['aReview', 'supplement', 'issue']) assert.equal(byId(id).getAttribute('name'), nasty, id)
  for (const p of byTag(byId('start'), NS.flowable, 'formProperty')) assert.equal(p.getAttribute('name'), nasty)
  assert.equal(byTag(byId('start'), NS.flowable, 'value')[0].getAttribute('name'), nasty)
  const objects = dataObjects(doc)
  assert.equal(objects.moTa, nasty)
  assert.equal(objects.phongBan, nasty)
  assert.equal(objects.screeningCriteria, nasty.replace('\n', ' '))
  assert.equal(objects.screeningNormal, nasty.replace('\n', ' '))
  assert.deepEqual(JSON.parse(byTag(doc, NS.spec, 'spec')[0].textContent).name, nasty)
  const rule = parseXml(dmns['dieu-kien'])
  assert.equal(byTag(rule, NS.dmn, 'decision')[0].getAttribute('name'), `${nasty}: điều kiện`)
  const texts = byTag(rule, NS.dmn, 'text').map((t) => t.textContent)
  assert.ok(texts.includes(`== "${nasty}"`) && texts.includes(`"${nasty}"`), JSON.stringify(texts))
  assert.equal(byTag(rule, NS.dmn, 'input')[0].getAttribute('label'), nasty)
})

test('a crafted group stays a value of one attribute: it cannot add flowable:assignee', () => {
  const spec = minimal()
  spec.approvals[0].group = ['a" flowable:assignee="b']
  const task = byTag(parseXml(build(spec, SOURCES).bpmn), NS.bpmn, 'userTask').find((t) => t.getAttribute('id') === 'buoc1Review')
  assert.equal(task.getAttributeNS(NS.flowable, 'assignee'), '')
  assert.equal(task.getAttributeNS(NS.flowable, 'candidateGroups'), 'a" flowable:assignee="b')
})

test('the spec is embedded canonically and survives pinning, the way a deployed file is stored', () => {
  const spec = company()
  const out = build(spec, SOURCES)
  const pinned = pinDecisions(out.bpmn, packageFiles(spec.key, out).slice(1))
  const back = byTag(parseXml(pinned.bpmn), NS.spec, 'spec')[0].textContent
  assert.deepEqual(JSON.parse(back), spec)
  assert.deepEqual(packageFiles(spec.key, out).map((f) => f.name), ['de-nghi-cong-ty.bpmn20.xml', 'de-nghi-cong-ty.dieu-kien.dmn'])
  assert.equal(all(parseXml(out.bpmn).documentElement.childNodes).filter((n) => n.nodeType === 1).length, 1)
  assert.deepEqual(startForm(parseXml(out.bpmn)).map((f) => f.id), ['title', 'muc1'])
})
```

- [ ] **Step 2: Run it.** `cd app && node --test server/builder.test.js`. Expected: FAIL, cannot find `./builder.js`.

- [ ] **Step 3: Implement**

Create `app/server/builder.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// ProcessSpec -> BPMN and DMN (spec §6.3). Pure and deterministic: the upload check compares bytes, so nothing here may
// read the clock, the registry's labels or the order of an object's keys. Only a column's kind comes from `sources`,
// because an edited label (§4.2) must not change the output.
import { camel, canonical } from './spec-normalize.js'

const REF_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\t': '&#9;', '\n': '&#10;', '\r': '&#13;' }
// The one escaper for text and attributes alike. Tab and line ends are written as references because a parser turns a
// literal one in an attribute into a space.
const esc = (value) => String(value).replace(/[&<>"\t\n\r]/g, (c) => REF_ESCAPES[c])
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const stem = (id) => id.replace(/Review$/, '')
const DEFAULT_LABELS = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const litFlow = (v) => (typeof v === 'string' ? `'${v}'` : String(v))
const litDmn = (v) => (typeof v === 'string' ? `"${v}"` : String(v))

function labelOf(spec, v) {
  const f = spec.fields.find((x) => x.id === v)
  if (f) return f.name
  for (const l of spec.lookups) {
    if (v === `${l.name}_found`) return `Tìm thấy ${l.name}`
    if (v.startsWith(`${l.name}_`)) return v.slice(l.name.length + 1)
  }
  return v
}

function table({ id, decisionId, name, hit, rows, outputs, spec, kinds }) {
  const guarded = rows.map((r) => ({ ...r, when: withGuards(spec, r.when) }))
  const cols = []
  for (const r of guarded) for (const c of r.when) if (!cols.includes(c.var)) cols.push(c.var)
  const inputs = cols.map((v, i) => `      <input id="i${i + 1}" label="${esc(labelOf(spec, v))}"><inputExpression id="e${i + 1}" typeRef="${kinds.get(v)}"><text>${esc(v)}</text></inputExpression></input>`)
  const outs = outputs.map((o, i) => `      <output id="o${i + 1}" name="${o.name}" typeRef="string"/>`)
  const body = guarded.map((r, n) => {
    const cells = cols.map((v, i) => {
      const c = r.when.find((x) => x.var === v)
      return `<inputEntry id="r${n + 1}i${i + 1}"><text>${esc(c ? `${c.op} ${c.ref ?? litDmn(c.value)}` : '-')}</text></inputEntry>`
    }).join('')
    const res = outputs.map((o, i) => `<outputEntry id="r${n + 1}o${i + 1}"><text>${esc(litDmn(r[o.from] ?? ''))}</text></outputEntry>`).join('')
    return `      <rule id="r${n + 1}">${cells}${res}</rule>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="${esc(id)}" name="${esc(name)}" namespace="https://dxos.local/dmn">
  <decision id="${esc(decisionId)}" name="${esc(name)}">
    <decisionTable id="${esc(decisionId)}_bang" hitPolicy="${hit}">
${[...inputs, ...outs, ...body].join('\n')}
    </decisionTable>
  </decision>
</definitions>
`
}

function dataObjectXml(spec, ruleKey) {
  const obj = (id, value) => `    <dataObject id="${esc(id)}" name="${esc(id)}" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${value}</flowable:value></extensionElements>\n    </dataObject>`
  const lines = (arr) => `\n${arr.map(esc).join('\n')}\n      `
  const o = []
  // An empty value is left out rather than written: Flowable has never run one here and every reader treats absence as empty.
  if (spec.description) o.push(obj('moTa', esc(spec.description)))
  if (spec.department) o.push(obj('phongBan', esc(spec.department)))
  o.push(obj('quanLyNhom', esc(spec.managers.join(','))))
  spec.lookups.forEach((l, i) => o.push(obj(`lookup_${i + 1}_${l.name}`, esc(`${l.view}:${l.column}=${l.from}`))))
  if (ruleKey) o.push(obj('screeningRule', esc(ruleKey)))
  o.push(obj('documentTemplate', esc(spec.document.template)))
  if (spec.document.ledger) o.push(obj('ledgerAmount', esc(spec.document.ledger.amount)), obj('ledgerUnit', esc(spec.document.ledger.unit)))
  if (spec.ai) {
    o.push(obj('screeningCriteria', lines(spec.ai.criteria)))
    if (spec.ai.normal?.length) o.push(obj('screeningNormal', lines(spec.ai.normal)))
    if (spec.ai.fields.length) o.push(obj('screeningFields', esc(spec.ai.fields.join(','))))
    if (spec.ai.context.length) o.push(obj('screeningContext', esc(spec.ai.context.join(','))))
    if (spec.ai.attachment) o.push(obj('screeningAttachment', 'true'))
  }
  return o
}

const svc = (id, name, topic) => `    <serviceTask id="${esc(id)}" name="${esc(name)}" flowable:type="external-worker" flowable:topic="${topic}"/>`
const dmn = (id, name, key) => `    <serviceTask id="${esc(id)}" name="${esc(name)}" flowable:type="dmn">\n      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>${esc(key)}</flowable:string></flowable:field></extensionElements>\n    </serviceTask>`
const gateway = (id, fallback) => `    <exclusiveGateway id="${esc(id)}"${fallback ? ` default="${esc(fallback)}"` : ''}/>`
const flow = (id, from, to, cond) => (cond
  ? `    <sequenceFlow id="${esc(id)}" sourceRef="${esc(from)}" targetRef="${esc(to)}"><conditionExpression xsi:type="tFormalExpression">\${${esc(cond)}}</conditionExpression></sequenceFlow>`
  : `    <sequenceFlow id="${esc(id)}" sourceRef="${esc(from)}" targetRef="${esc(to)}"/>`)

function flowXml(spec, ruleKey, routeKey) {
  const A = spec.approvals
  const last = A.length - 1
  const entry = (i) => (A[i].onlyIf ? `gwEntry${cap(stem(A[i].id))}` : A[i].id)
  const p = []
  p.push(`    <startEvent id="start">\n      <extensionElements>\n${formXml(spec.fields)}\n      </extensionElements>\n    </startEvent>`)

  // The spine: every step present links to the next one; the flow is named after its target.
  const spine = []
  if (spec.lookups.length) spine.push(['lookup', 'toLookup', svc('lookup', 'Tra dữ liệu', 'lookup')])
  if (ruleKey) spine.push(['rule', 'toRule', dmn('rule', 'Luật điều kiện', ruleKey)])
  if (routeKey) spine.push(['route', 'toRoute', dmn('route', 'Xác định cấp duyệt', routeKey)])
  // Stays without AI: this step writes ruleOk and aiVerdict, which the review card and bulk approval read.
  spine.push(['screen', 'toScreen', svc('screen', 'Sàng lọc', 'ai-screen')])
  let from = 'start'
  for (const [id, flowId, xml] of spine) { p.push(flow(flowId, from, id), xml); from = id }
  p.push('    <boundaryEvent id="screenTimeout" attachedToRef="screen" cancelActivity="true">\n      <timerEventDefinition><timeDuration>PT2M</timeDuration></timerEventDefinition>\n    </boundaryEvent>')
  p.push(flow('screenDone', 'screen', entry(0)), flow('screenLate', 'screenTimeout', entry(0)))
  const firstStep = spine[0][0]

  let recheckUsed = false
  // Runs the data and the rule again (never the AI), then `next`. Returns where approving goes, and the steps to write.
  const recheck = (s, S, withRoute, next, nextFlow) => {
    const parts = []
    if (spec.lookups.length) parts.push(['Lookup', (id) => svc(id, 'Tra lại dữ liệu', 'lookup')])
    if (ruleKey) parts.push(['Rule', (id) => dmn(id, 'Kiểm tra lại điều kiện', ruleKey)])
    if (withRoute) parts.push(['Route', (id) => dmn(id, 'Kiểm tra lại cấp duyệt', routeKey)])
    if (!parts.length) return { target: next, xml: [] }
    const prefix = recheckUsed ? s : 'recheck'
    recheckUsed = true
    const ids = parts.map(([part]) => `${prefix}${part}`)
    const xml = parts.flatMap(([part, make], i) => (i ? [flow(`recheck${part}${S}`, ids[i - 1], ids[i]), make(ids[i])] : [make(ids[i])]))
    xml.push(flow(nextFlow, ids.at(-1), next))
    return { target: ids[0], xml }
  }

  A.forEach((a, i) => {
    const s = stem(a.id)
    const S = cap(s)
    if (a.onlyIf) {
      p.push(gateway(`gwEntry${S}`, `skip${S}`))
      p.push(flow(`enter${S}`, `gwEntry${S}`, a.id, `${a.onlyIf.var} == ${litFlow(a.onlyIf.value)}`), flow(`skip${S}`, `gwEntry${S}`, entry(i + 1)))
    }
    const decisions = a.decisions.map((d) => `          <flowable:value id="${d}" name="${esc(DEFAULT_LABELS[d])}"/>`).join('\n')
    const needsException = i === last || Boolean(a.escalateIf)
    const groups = a.groupFrom ? `\${${esc(a.groupFrom)}}` : esc(a.group.join(','))
    p.push(`    <userTask id="${esc(a.id)}" name="${esc(a.name)}" flowable:candidateGroups="${groups}">\n      <extensionElements>\n        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">\n${decisions}\n        </flowable:formProperty>\n        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>${needsException ? '\n        <flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"/>' : ''}\n      </extensionElements>\n    </userTask>`)
    p.push(flow(`done${S}`, a.id, `gwDecision${S}`), gateway(`gwDecision${S}`))
    let approved, after = []
    if (i === last) {
      const r = recheck(s, S, false, 'issue', `issueAfter${S}`)
      approved = r.target
      after = r.xml
    } else if (a.escalateIf) {
      const r = recheck(s, S, a.escalateIf.var === 'capDuyet', `gwAfter${S}`, `toAfter${S}`)
      approved = r.target
      after = [...r.xml, gateway(`gwAfter${S}`, `issueAfter${S}`),
        flow(`escalate${S}`, `gwAfter${S}`, entry(i + 1), `${a.escalateIf.var} == ${litFlow(a.escalateIf.value)}`), flow(`issueAfter${S}`, `gwAfter${S}`, 'issue')]
    } else approved = entry(i + 1)
    p.push(flow(`approved${S}`, `gwDecision${S}`, approved, "decision == 'duyet'"))
    p.push(flow(`rejected${S}`, `gwDecision${S}`, 'end-rejected', "decision == 'tu-choi'"))
    if (a.decisions.includes('bo-sung')) p.push(flow(`more${S}`, `gwDecision${S}`, 'supplement', "decision == 'bo-sung'"))
    p.push(...after)
  })
  if (A.some((a) => a.decisions.includes('bo-sung'))) {
    p.push(`    <userTask id="supplement" name="${esc(spec.supplementName ?? 'Bổ sung thông tin')}" flowable:assignee="\${initiator}">\n      <extensionElements>\n${formXml(spec.fields)}\n      </extensionElements>\n    </userTask>`)
    p.push(flow('resubmit', 'supplement', firstStep))
  }
  p.push(svc('issue', spec.document.stepName ?? 'Cấp văn bản', 'issue-document'), flow('toIssued', 'issue', 'gwIssued'), gateway('gwIssued', 'notIssued'))
  p.push(flow('issuedOk', 'gwIssued', 'end-approved', 'issued == true'), flow('notIssued', 'gwIssued', A[last].id))
  p.push('    <endEvent id="end-approved" name="Đã cấp văn bản"/>', '    <endEvent id="end-rejected" name="Từ chối"/>')
  return p
}

// `sources`: api.nguon_du_lieu rows keyed by view. Returns { bpmn, dmns }, dmns keyed by the file's middle name
// (dieu-kien, cap-duyet). Expects a spec that passed validateSpec; a spec that did not may throw.
export function build(input, sources) {
  const spec = canonical(input)
  const base = camel(spec.key)
  const ruleKey = spec.rules.length ? `${base}_dieuKien` : null
  const routeKey = spec.routing ? `${base}_capDuyet` : null
  const kinds = kindsOf(spec, sources)
  const dmns = {}
  if (ruleKey) {
    dmns['dieu-kien'] = table({ id: `${base}Dk`, decisionId: ruleKey, name: `${spec.name}: điều kiện`, hit: 'COLLECT', spec, kinds,
      rows: spec.rules, outputs: [{ name: 'reason', from: 'reason' }] })
  }
  if (routeKey) {
    dmns['cap-duyet'] = table({ id: `${base}Cd`, decisionId: routeKey, name: `${spec.name}: cấp duyệt`, hit: 'FIRST', spec, kinds,
      rows: [...spec.routing.cases, { when: [], value: spec.routing.default, reason: '' }],
      outputs: [{ name: 'capDuyet', from: 'value' }, { name: 'lyDoChuyenCap', from: 'reason' }] })
  }
  const starters = spec.openToAll ? '' : ` flowable:candidateStarterGroups="${esc(spec.starterGroups.join(','))}"`
  const bpmn = `<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema"
             xmlns:flowable="http://flowable.org/bpmn"
             xmlns:dxos="https://dxos.local/spec"
             targetNamespace="https://dxos.local/processes">
  <process id="${esc(spec.key)}" name="${esc(spec.name)}" isExecutable="true"${starters}>
    <extensionElements><dxos:spec>${esc(JSON.stringify(spec))}</dxos:spec></extensionElements>

${dataObjectXml(spec, ruleKey).join('\n')}

${flowXml(spec, ruleKey, routeKey).join('\n')}
  </process>
</definitions>
`
  return { bpmn, dmns }
}

// The files of a package, named as deployBundled and the upload route expect.
export const packageFiles = (key, { bpmn, dmns }) => [{ name: `${key}.bpmn20.xml`, xml: bpmn },
  ...Object.keys(dmns).sort().map((part) => ({ name: `${key}.${part}.dmn`, xml: dmns[part] }))]
```

Three pure helpers go at the top, from the prototype: `withGuards` is lines 21-34 unchanged. `kindsOf(spec, sources)` is `varKinds`, lines 12-20, unchanged but for the name. `formXml(fields)` is the `form` arrow, lines 92-97, with every value through `esc` instead of `attr`, `id` included.

- [ ] **Step 4: Run it.** `cd app && node --test server/builder.test.js`. Expected: PASS.

- [ ] **Step 5: Commit.** `git add app/server/builder.js app/server/builder.test.js && git commit -m "feat(builder): generate BPMN and DMN from a process spec"`

### Task 6: Regenerate the bundled processes

**Files:**
- Create: `scripts/build-bundled.mjs`, `scripts/compare-bundled.mjs`
- Modify: `app/processes/*.bpmn20.xml`, `app/processes/*.dmn`, `app/web/dev/fixtures.js`
- Test: `app/server/bundled.test.js` (create), `app/server/example.test.js`, `app/server/progress.test.js`, `app/server/workflow.test.js`, `app/eval/results/` (a new result file)

**Interfaces:**
- Consumes: `build`, `packageFiles`, `normalizeSpec`, `validateSpec`; the spec files; `app/eval/prompt-freeze.json` test (E0).
- Produces: bundled files that carry `dxos:spec`; decision keys `xacNhanSinhVien_*`, `duyetDeCuong_*`, `duyetToTrinh_*`; gateway ids `gwDecisionCtsv`, `gwEntryTbm`, `gwDecisionTbm`, `gwDecisionPdt`, `gwEntryTp`, `gwDecisionTp`, `gwAfterTp`, `gwDecisionBgd`.

**Agent:** `worker-opus`, first run on Flowable; a failure here is debugged in the builder.

- [ ] **Step 1: Write the failing test**

Create `app/server/bundled.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { build, packageFiles } from './builder.js'
import { normalizeSpec } from './spec-normalize.js'
import { validateSpec } from './spec.js'
import { validatePackage } from './validate.js'
import { parseXml, byTag, NS, dataObjects } from './definition.js'
import { SOURCES } from './test-sources.js'

const dir = new URL('../processes/', import.meta.url)
const KEYS = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const specOf = (key) => JSON.parse(readFileSync(new URL(`specs/${key}.json`, dir), 'utf8'))

for (const key of KEYS) {
  test(`${key}: regenerating from its spec gives the committed bytes`, () => {
    const spec = normalizeSpec(specOf(key))
    for (const { name, xml } of packageFiles(key, build(spec, SOURCES))) assert.equal(xml, readFileSync(new URL(name, dir), 'utf8'), name)
    const committed = readdirSync(dir).filter((f) => f.startsWith(`${key}.`))
    assert.deepEqual(committed.sort(), packageFiles(key, build(spec, SOURCES)).map((f) => f.name).sort(), 'no extra file in app/processes')
  })

  test(`${key}: its spec is stable through normalizeSpec and the schema, and embedded in the BPMN`, () => {
    const raw = specOf(key)
    const spec = normalizeSpec(raw)
    assert.deepEqual(spec, raw)
    assert.deepEqual(validateSpec(spec, { sources: SOURCES }), [])
    assert.deepEqual(JSON.parse(byTag(parseXml(readFileSync(new URL(`${key}.bpmn20.xml`, dir), 'utf8')), NS.spec, 'spec')[0].textContent), spec)
  })
}

// Everything that enters the screening prompt, read from the files themselves (spec §6.8); prompt-freeze pins the result.
test('the lookup names the prompt reads are frozen', () => {
  const names = (key) => Object.keys(dataObjects(parseXml(readFileSync(new URL(`${key}.bpmn20.xml`, dir), 'utf8')))).filter((k) => k.startsWith('lookup_'))
  assert.deepEqual(names('xac-nhan-sinh-vien'), ['lookup_1_sv', 'lookup_2_hm'])
  assert.deepEqual(names('duyet-de-cuong'), ['lookup_1_cb', 'lookup_2_hp'])
  assert.deepEqual(names('duyet-to-trinh'), ['lookup_1_cb', 'lookup_2_dm'])
})

// A refusal here would reach a person as "báo quản trị hệ thống". Each variant is a shape the form can produce.
test('no valid spec reaches a validator refusal', () => {
  const company = () => JSON.parse(readFileSync(new URL('../examples/specs/company.json', import.meta.url), 'utf8'))
  const minimal = () => JSON.parse(readFileSync(new URL('../examples/specs/minimal.json', import.meta.url), 'utf8'))
  const variants = [...KEYS.map(specOf), company(), minimal(),
    { ...minimal(), starterGroups: [], openToAll: true },
    { ...minimal(), description: '', department: '' },
    { ...minimal(), ai: { criteria: ['Nhóm một'], fields: [], context: [] } },
    { ...company(), ai: { criteria: ['Có "dấu nháy" & <ký tự> đặc biệt'], normal: ['Bình thường'], fields: ['title', 'muc1'], context: ['cb'] } },
    { ...minimal(), fields: [...minimal().fields, { id: 'attachment', name: 'Tệp', type: 'file', required: true }], ai: { criteria: ['Nhóm một'], fields: ['title'], context: [], attachment: true } },
    { ...minimal(), fields: [...minimal().fields, { id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a-1', name: 'A' }] }], rules: [{ when: [{ var: 'loai', op: '==', value: 'a-1' }], reason: 'Lý do "x"'.replace(/"/g, '') }] },
    { ...company(), rules: [{ when: [{ var: 'initiator', op: '!=', ref: 'cb_ma_cb' }], reason: 'Khác' }, { when: [{ var: 'cb_found', op: '==', value: false }], reason: 'Không có' }] },
    { ...company(), name: 'Tên có "ngoặc" & <thẻ>', fields: [{ id: 'title', name: 'Mục <1> & "x"', type: 'string', required: true }, { id: 'muc1', name: 'Số', type: 'long', required: true }] },
  ]
  for (const raw of variants) {
    const spec = normalizeSpec(raw)
    assert.deepEqual(validateSpec(spec, { sources: SOURCES }), [], raw.name)
    const { bpmn, dmns } = build(spec, SOURCES)
    assert.doesNotThrow(() => validatePackage({ bpmn, dmns: Object.values(dmns) }, SOURCES), raw.name)
  }
})
```

Append to `app/server/example.test.js`, importing `loadWords, findSchoolWords` from `./school-words.js` if E0's test does not yet:

```js
test('the example specs use no word of the school list', { skip }, () => {
  const words = loadWords(new URL('../examples/school-words.txt', import.meta.url))
  for (const f of readdirSync(new URL('../examples/specs/', import.meta.url))) {
    assert.deepEqual(findSchoolWords(readFileSync(new URL(`../examples/specs/${f}`, import.meta.url), 'utf8'), words), [], f)
  }
})
```

- [ ] **Step 2: Run it.** `cd app && node --test server/bundled.test.js server/example.test.js`. Expected: FAIL on regenerating: the committed files are the hand-written ones.

- [ ] **Step 3: Create the scripts and regenerate**

Create `scripts/build-bundled.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Writes app/processes/<key>.bpmn20.xml and <key>.*.dmn from app/processes/specs/<key>.json. The specs are the source;
// the generated files are committed so they can be read and compared, and deployBundled reads them.
// Registry kinds come from the test copy of api.nguon_du_lieu: bytes must not depend on a running database.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { normalizeSpec } from '../app/server/spec-normalize.js'
import { build, packageFiles } from '../app/server/builder.js'
import { SOURCES } from '../app/server/test-sources.js'

const dir = new URL('../app/processes/', import.meta.url)
for (const file of readdirSync(new URL('specs/', dir)).filter((f) => f.endsWith('.json'))) {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`specs/${file}`, dir), 'utf8')))
  for (const { name, xml } of packageFiles(spec.key, build(spec, SOURCES))) writeFileSync(new URL(name, dir), xml)
}
```

Create `scripts/compare-bundled.mjs`:

Start from `/home/giabao/dev/olp-2026-os/.superpowers/part-e-groundwork/proto/compare.mjs`, whose comparisons are correct, and change exactly this:
- Imports relative to `../app/server/`; no `builder.mjs`, no output folder, no `validatePackage`, no `pinDecisions`. Read generated files from `app/processes/` and hand-written ones with `execFileSync('git', ['show', `${REV}:app/processes/${name}`], { cwd: repo root, encoding: 'utf8', maxBuffer: 1 << 24 })`, `REV = process.argv[2] ?? 'HEAD'`.
- Gateway map: `{ 'xac-nhan-sinh-vien': { gwDecision: 'gwDecisionCtsv' }, 'duyet-de-cuong': { gwRoute: 'gwEntryTbm', gwTbm: 'gwDecisionTbm', gwPdt: 'gwDecisionPdt' }, 'duyet-to-trinh': { gwLevel: 'gwEntryTp', gwTp: 'gwDecisionTp', gwBgd: 'gwDecisionBgd' } }`.
- Every comparison goes through `check(label, fn)`, which prints `ok` or `FAIL` and counts; the script ends with `All comparisons passed` and exit 0, or exit 1. Each printed difference becomes an `assert`: edges with condition and default; process attributes and `startForm`; all data objects but `screeningRule`, with `screeningCriteria` and `screeningNormal` also equal as raw text; per node the kind, form, `candidateGroups`, `assignee`, `type`, `topic`, timer, and the name of a user task; the same node count; `planSteps` and `progressOf` from the start and at each user task; each DMN's hit policy, inputs, types, outputs, rows.
- Forms compare after this map on enum labels, the only changes §6.8 allows: `{ 'Duyệt và ban hành': 'Duyệt', 'Yêu cầu bổ sung thông tin': 'Yêu cầu bổ sung' }`. Names of service tasks and end events, and flow ids, are not compared.

Run: `node scripts/build-bundled.mjs && node scripts/compare-bundled.mjs HEAD`
Expected: `All comparisons passed`, with `HEAD` still holding the hand-written files. After the commit in Step 6 the same check is `node scripts/compare-bundled.mjs HEAD~1`.

- [ ] **Step 4: Follow the three places §6.8 names, and the labels**

- `app/server/progress.test.js:28,31`: `gwDecision` becomes `gwDecisionCtsv`. Line 42's comment becomes `// gwEntryTbm defaults to skipTbm (unknown course: Phòng Đào tạo looks first), so a path skips tbmReview: maybe, not next.`
- `app/server/workflow.test.js:107`: `xacNhanSV_dieuKien` becomes `xacNhanSinhVien_dieuKien`.
- `app/web/dev/fixtures.js:78,80,83`: `reviewForm('Duyệt', 'Yêu cầu bổ sung thông tin')` becomes `reviewForm('Duyệt', 'Yêu cầu bổ sung')` twice, and `reviewForm('Duyệt và ban hành', 'Yêu cầu bổ sung')` becomes `reviewForm('Duyệt', 'Yêu cầu bổ sung')`.
- `app/web/dev/parity.test.js:20-23` needs no edit: its string replacements still match the generated file.

Run: `cd app && npm test`
Expected: all pass, including the prompt-freeze test. A failure of prompt-freeze means a frozen value moved: fix the spec file or the builder, never the pin.

- [ ] **Step 5: Run on Flowable**

```bash
export COMPOSE_PROJECT_NAME=dxose2e
docker compose up -d --build app
docker compose logs app 2>&1 | grep -E 'bundled process (deployed|not deployed)'
```

Expected: three `bundled process deployed`, none `not deployed` (`deployBundled` logs a refusal and carries on, so this line is the only sign of one). Then:

```bash
scripts/e2e.sh
./scripts/eval-screening.sh
jq -r '.summary | "\(.cases) \(.verdictAccuracy)"' "$(ls -t app/eval/results/screening-20*.json | head -1)"
```

Expected: `All checks passed` from `e2e.sh`, and the eval at `80 100`, as `app/eval/results/screening-2026-11-01-2.json`. A lower figure: list the cases with `jq -r '.results[] | select(.ok | not) | .id'`. Prompts are proved identical by prompt-freeze, so a case that passes on a rerun of that one process is model noise and is noted in the commit; a case that fails twice is a real difference and is fixed in the builder. Holdout is not rerun (§6.8).

- [ ] **Step 6: Commit.** `git add scripts/build-bundled.mjs scripts/compare-bundled.mjs app/processes app/server app/web/dev/fixtures.js app/eval/results && git commit -m "feat(builder): regenerate the bundled processes from their specs, prompts unchanged"`

### Task 7: Catalog, spec, preview and the timeline graph

**Files:**
- Create: `app/server/builder-routes.js`
- Modify: `app/server/progress.js`, `app/server/index.js`, `app/web/dev/fixtures.js` (the timeline's `graph` only)
- Test: `app/server/builder-routes.test.js` (create), `app/server/progress.test.js`, `app/server/workflow.test.js`

**Interfaces:**
- Consumes: `normalizeSpec`, `validateSpec`, `openSpec`, `build`, `availableTemplates`, `templateLabel`, `loadSources`, `manages`.
- Produces:
  - `graphJson({ start, nodes, next }) -> { start, nodes: [{ id, kind, name, review, supplement, issue }], edges: [{ from, to }] }`; `requesterGraph(graphJson) -> same shape` (start, review, issue and end nodes, edges contracted through the rest).
  - `builderRoutes(app, { gw, bffToken, definitionXml, managersOf })`, `buildChecked(spec, sources) -> { built, errors }`.
  - `GET /api/admin/builder/catalog -> { sources: [{ view, nhan, phong_ban, cot, ca_nhan, cot_nhom_duyet }], roles: [{ ma, ten, phong_ban }], templates: [{ code, label }] }`.
  - `GET /api/admin/builder/spec/:key -> { spec | null, viewOnlyReason, version, running, graph }`; 404 unknown, 403 not managed.
  - `POST /api/admin/builder/preview` body `{ spec }`; always 200 `{ spec, errors, graph | null, keyStatus: 'new' | 'yours' | 'other' }`. The form turns `yours` or `other` into its own error while creating, since preview has no `baseVersion`.
  - `GET /api/requests/:pid/timeline` adds `graph`.

**Agent:** `worker-sonnet`, full code given.

- [ ] **Step 1: Write the failing tests**

Create `app/server/builder-routes.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from './index.js'
import { HttpError } from './forms.js'
import { build } from './builder.js'
import { normalizeSpec } from './spec-normalize.js'
import { SOURCES } from './test-sources.js'

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const company = () => load('../examples/specs/company.json')
const syllabus = () => load('../processes/specs/duyet-de-cuong.json')
const ADMIN = { username: 'quan.tri', name: 'Q', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'user' }
const xmlOf = (spec) => build(normalizeSpec(spec), SOURCES).bpmn

// A small Flowable and PostgREST: `deployed` maps a key to { version, xml }.
async function harness(t, { user = ADMIN, deployed = {}, rows = {} } = {}) {
  const calls = []
  const gw = async (_token, path, opts = {}) => {
    calls.push({ path, method: opts.method ?? 'GET', body: opts.body })
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '', ten_mau: 'x' }]
    if (path.startsWith('/workflow/repository/process-definitions?')) {
      const d = deployed[q.get('key')]
      return d ? { total: 1, data: [{ id: `${q.get('key')}:${d.version}:1`, key: q.get('key'), version: d.version }] } : { total: 0, data: [] }
    }
    if (opts.raw) return deployed[decodeURIComponent(path.split('/')[4]).split(':')[0]].xml
    if (path.startsWith('/workflow/runtime/process-instances?')) return { total: 2, data: [] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: 0, data: [] }
    if (path === '/workflow-dmn/dmn-repository/deployments') return { id: `dmn${calls.length}` }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/')) return null
    if (path.startsWith('/workflow/repository/deployments?deploymentName=')) {
      const key = decodeURIComponent(q.get('deploymentName')).split('@')[0]
      deployed[key] = { version: (deployed[key]?.version ?? 0) + 1, xml: deployed[key]?.xml ?? '' }
      return { id: 'dep1' }
    }
    if (path === '/workflow-dmn/dmn-rule/execute') return { resultVariables: opts.body.decisionKey.endsWith('_capDuyet') ? [[{ name: 'capDuyet', value: 'truong-phong' }, { name: 'lyDoChuyenCap', value: '' }]] : [] }
    for (const [view, row] of Object.entries(rows)) if (path.startsWith(`/data/${view}?`)) return row ? [row] : []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', verifyUser: async () => user })
  t.after(() => app.close())
  const call = (url, payload, method = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  return { call, calls, deployed }
}

test('every builder route needs the administrator role', async (t) => {
  const { call } = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } })
  for (const [url, method] of [['/api/admin/builder/catalog', 'GET'], ['/api/admin/builder/spec/x', 'GET'], ['/api/admin/builder/preview', 'POST']]) {
    assert.equal((await call(url, method === 'POST' ? {} : undefined, method)).statusCode, 403, url)
  }
})

test('catalog: sources with flags, roles without markers, templates', async (t) => {
  const { call } = await harness(t)
  const res = await call('/api/admin/builder/catalog', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.roles, [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '' }])
  const can = body.sources.find((s) => s.view === 'can_bo')
  assert.equal(can.ca_nhan, true)
  assert.deepEqual(can.cot_nhom_duyet, ['nhom_truong_don_vi'])
  assert.equal(body.sources.find((s) => s.view === 'hoc_phan').ca_nhan, false)
  assert.ok(body.templates.every((x) => typeof x.code === 'string' && typeof x.label === 'string'))
})

test('spec: the latest version with its graph; a process you do not manage is refused; a file with no spec is view-only', async (t) => {
  const { call } = await harness(t, { deployed: { 'de-nghi-cong-ty': { version: 3, xml: xmlOf(company()) }, 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) },
    tai: { version: 1, xml: xmlOf(company()).replace(/<extensionElements><dxos:spec>[\s\S]*?<\/dxos:spec><\/extensionElements>/, '') } } })
  const res = await call('/api/admin/builder/spec/de-nghi-cong-ty', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.spec, normalizeSpec(company()))
  assert.equal(body.viewOnlyReason, null)
  assert.equal(body.version, 3)
  assert.equal(body.running, 2)
  assert.equal(body.graph.start, 'start')
  assert.ok(body.graph.nodes.some((n) => n.id === 'buoc1Review' && n.review) && body.graph.edges.some((e) => e.from === 'start'))
  assert.equal((await call('/api/admin/builder/spec/duyet-de-cuong', undefined, 'GET')).statusCode, 403)
  assert.equal((await call('/api/admin/builder/spec/khong-co', undefined, 'GET')).statusCode, 404)
  const plain = (await call('/api/admin/builder/spec/tai', undefined, 'GET')).json()
  assert.equal(plain.spec, null)
  assert.match(plain.viewOnlyReason, /không có bản thiết kế/)
  assert.equal(plain.graph.start, 'start')
})

test('preview: normalized spec, no graph while an error remains, no write, keyStatus new, yours or other', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'de-nghi-trong-cong-ty': { version: 1, xml: xmlOf({ ...company(), key: 'de-nghi-trong-cong-ty' }) }, 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) } } })
  const { key, ...rest } = company()
  const free = (await call('/api/admin/builder/preview', { spec: { ...rest, name: 'Tên chưa dùng' } })).json()
  assert.deepEqual(free.errors, [])
  assert.equal(free.keyStatus, 'new')
  assert.equal(free.spec.key, 'ten-chua-dung')
  assert.ok(free.graph.nodes.length > 5)
  const bad = (await call('/api/admin/builder/preview', { spec: { ...rest, name: '' } })).json()
  assert.ok(bad.errors.some((e) => e.step === 1 && e.field === 'name'))
  assert.equal(bad.graph, null)
  // Two names that differ only in their marks are one key.
  assert.equal((await call('/api/admin/builder/preview', { spec: { ...rest, name: 'Đê nghị trông công tý' } })).json().keyStatus, 'yours')
  assert.equal((await call('/api/admin/builder/preview', { spec: syllabus() })).json().keyStatus, 'other')
  assert.equal(calls.some((c) => c.method !== 'GET'), false)
  assert.ok((await call('/api/admin/builder/preview', {})).json().errors.length > 0, 'an empty form answers errors, not a failure')
  const foreign = (await call('/api/admin/builder/preview', { spec: { ...rest, name: 'Khác nữa', managers: ['phong-khac'] } })).json()
  assert.deepEqual(foreign.errors.map((e) => [e.step, e.field]), [[1, 'managers']], 'a new key needs one of your groups')
})
```

Append to `app/server/progress.test.js`, and add `graphJson, requesterGraph` to its import from `./progress.js`:

```js
test('graphJson holds what a Map cannot carry through JSON, with no condition text', () => {
  const g = JSON.parse(JSON.stringify(graphJson(tt)))
  assert.equal(g.start, 'start')
  assert.deepEqual(Object.keys(g.nodes[0]).sort(), ['id', 'issue', 'kind', 'name', 'review', 'supplement'])
  assert.deepEqual(g.nodes.find((n) => n.id === 'tpReview').review, true)
  assert.ok(g.edges.some((e) => e.from === 'screen' && e.to === 'screenTimeout'), 'the boundary edge is kept')
  assert.ok(g.edges.every((e) => Object.keys(e).length === 2))
})

test('requesterGraph keeps only start, people, paper and ends, contracting edges through the rest', () => {
  const r = requesterGraph(graphJson(tt))
  assert.deepEqual(r.nodes.map((n) => n.id).sort(), ['bgdReview', 'end-approved', 'end-rejected', 'issue', 'start', 'tpReview'])
  const has = (from, to) => r.edges.some((e) => e.from === from && e.to === to)
  assert.ok(has('start', 'tpReview') && has('start', 'bgdReview'))
  assert.ok(has('tpReview', 'bgdReview') && has('tpReview', 'issue') && has('tpReview', 'end-rejected'))
  assert.ok(has('issue', 'end-approved') && has('issue', 'bgdReview'), 'a failed issue returns to the last person')
  assert.ok(r.edges.every((e) => e.from !== e.to), 'a loop through the supplement step leaves no edge to itself')
  assert.equal(new Set(r.edges.map((e) => `${e.from}>${e.to}`)).size, r.edges.length)
  assert.ok(!r.nodes.some((n) => n.supplement), 'the supplement step is a task of the requester, not a step of the picture')
})
```

Append to `app/server/workflow.test.js`:

```js
test('the timeline carries the requester\'s graph: people and the paper, no automated step', async (t) => {
  const { call } = await fixture(t)
  const res = await call('/api/requests/p1/timeline', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const { graph } = res.json()
  assert.deepEqual(graph.nodes.map((n) => n.id).sort(), ['ctsvReview', 'end-approved', 'end-rejected', 'issue', 'start'])
  assert.ok(graph.edges.some((e) => e.from === 'start' && e.to === 'ctsvReview'))
})
```

- [ ] **Step 2: Run them.** `cd app && node --test server/builder-routes.test.js server/progress.test.js server/workflow.test.js`. Expected: FAIL; the routes answer 401 or 404, `graphJson` is not exported.

- [ ] **Step 3: Implement**

Create `app/server/builder-routes.js`. Its `/data/vai_tro` path is the one E0 gave `/api/roles`, so the markers of §4.2 never come back:

```js
// SPDX-License-Identifier: Apache-2.0
// /api/admin/builder/*: the designer's routes. The browser never sends XML; the server builds from the spec, and
// everything still goes through deployPackage, the validator and the ownership code an upload uses.
import { HttpError } from './forms.js'
import { parseXml } from './definition.js'
import { normalizeSpec } from './spec-normalize.js'
import { validateSpec, openSpec } from './spec.js'
import { build, packageFiles } from './builder.js'
import { flowGraph, graphJson } from './progress.js'
import { loadSources } from './lookup.js'
import { validatePackage, MAX_FILE } from './validate.js'
import { manages, ADMIN_ROLE } from './ownership.js'
import { availableTemplates, templateLabel } from './templates.js'

const enc = encodeURIComponent
const BODY_LIMIT = 512 * 1024
const BUILDER_BUG = 'Không tạo được quy trình từ bản thiết kế này. Hãy báo quản trị hệ thống.'
const TOO_BIG = [{ step: 1, field: 'name', message: 'Quy trình quá lớn: tệp sinh ra vượt 256 KB. Hãy bớt mục hoặc bước duyệt.' }]

// A validator refusal after a passing schema is a bug of the builder, not the author's to fix: a short message for them,
// the detail in the log. The one exception is size, which the schema cannot see.
export function buildChecked(spec, sources) {
  let built
  try {
    built = build(spec, sources)
  } catch (e) {
    throw Object.assign(new HttpError(500, BUILDER_BUG), { detail: String(e.message) })
  }
  if ([built.bpmn, ...Object.values(built.dmns)].some((x) => Buffer.byteLength(x) > MAX_FILE)) return { built: null, errors: TOO_BIG }
  try {
    validatePackage({ bpmn: built.bpmn, dmns: Object.values(built.dmns) }, sources)
  } catch (e) {
    throw Object.assign(new HttpError(500, BUILDER_BUG), { detail: String(e.message) })
  }
  return { built, errors: [] }
}

export function builderRoutes(app, { gw, bffToken, definitionXml, managersOf }) {
  const requireAdmin = (user) => { if (!user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, 'Chỉ quản trị quy trình được dùng chức năng này') }

  const latestOf = async (svc, key) => (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`)).data?.[0] ?? null

  async function keyStatus(svc, roles, key) {
    const current = key ? await latestOf(svc, key) : null
    if (!current) return { status: 'new', current: null }
    return { status: manages(roles, managersOf(await definitionXml(svc, current.id))) ? 'yours' : 'other', current }
  }

  // Nobody may create a process for a department they are not in. An existing key is ownershipRefusal's alone, so a
  // current owner may still hand a process over.
  const authorErrors = (spec, roles, status) => (status === 'new' && Array.isArray(spec.managers) && spec.managers.length && !spec.managers.some((g) => roles.includes(g))
    ? [{ step: 1, field: 'managers', message: 'Quy trình mới phải giao cho ít nhất một nhóm bạn thuộc về' }] : [])

  app.get('/api/admin/builder/catalog', async (req) => {
    requireAdmin(req.user)
    const svc = await bffToken()
    const [sources, roles] = await Promise.all([loadSources(gw, svc), gw(svc, '/data/vai_tro?select=ma,ten,phong_ban&order=ma')])
    return {
      sources: Object.values(sources).map(({ view, nhan, phong_ban: phongBan, cot, ca_nhan: caNhan, cot_nhom_duyet: nhomDuyet }) => (
        { view, nhan, phong_ban: phongBan, cot, ca_nhan: caNhan !== false, cot_nhom_duyet: nhomDuyet ?? [] })),
      roles: roles.map(({ ma, ten, phong_ban: phongBan }) => ({ ma, ten, phong_ban: phongBan })),
      templates: [...availableTemplates()].map((code) => ({ code, label: templateLabel(code) })),
    }
  })

  app.get('/api/admin/builder/spec/:key', async (req) => {
    requireAdmin(req.user)
    const svc = await bffToken()
    const current = await latestOf(svc, req.params.key)
    if (!current) throw new HttpError(404, 'Không tìm thấy quy trình')
    const doc = await definitionXml(svc, current.id)
    if (!manages(req.user.roles, managersOf(doc))) throw new HttpError(403, 'Quy trình này do nhóm khác quản lý')
    const [sources, running] = await Promise.all([loadSources(gw, svc), gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(current.key)}&size=1`)])
    return { ...openSpec(doc, { sources }), version: current.version, running: running.total, graph: graphJson(flowGraph(doc)) }
  })

  // Whether a used key is an error is the form's to say (§6.2), since only it knows it is creating; deploy answers 409 anyway.
  app.post('/api/admin/builder/preview', { bodyLimit: BODY_LIMIT }, async (req) => {
    requireAdmin(req.user)
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const spec = normalizeSpec(req.body?.spec)
    const errors = validateSpec(spec, { sources })
    const { status } = await keyStatus(svc, req.user.roles, spec.key)
    errors.push(...authorErrors(spec, req.user.roles, status))
    let graph = null
    if (!errors.length) {
      const { built, errors: size } = buildChecked(spec, sources)
      errors.push(...size)
      if (built) graph = graphJson(flowGraph(parseXml(built.bpmn)))
    }
    return { spec, errors, graph, keyStatus: status }
  })

}
```

In `app/server/progress.js`, before `export function planSteps` (line 46):

```js
// flowGraph holds Maps, which JSON encodes as {}. This is the shape the designer and the tracking page draw from.
// Edges carry no condition text: conditions are for the form, not for a picture a requester can open.
export function graphJson({ start, nodes, next }) {
  return {
    start,
    nodes: [...nodes.values()].map(({ id, kind, name, review, supplement, issue }) => ({ id, kind, name, review, supplement, issue })),
    edges: [...next].flatMap(([from, targets]) => targets.map((to) => ({ from, to }))),
  }
}

// What a requester sees of a graphJson: the start, the people, the paper and the ends, with edges contracted through
// everything else, so automated steps stay out of the picture (spec §9.4).
export function requesterGraph({ start, nodes, edges }) {
  const kept = new Set(nodes.filter((n) => n.review || n.issue || n.kind === 'startEvent' || n.kind === 'endEvent').map((n) => n.id))
  const after = new Map()
  for (const { from, to } of edges) after.set(from, [...(after.get(from) ?? []), to])
  const contracted = []
  for (const from of kept) {
    const seen = new Set()
    const stack = [...(after.get(from) ?? [])]
    while (stack.length) {
      const id = stack.pop()
      if (seen.has(id)) continue
      seen.add(id)
      if (!kept.has(id)) stack.push(...(after.get(id) ?? []))
      else if (id !== from) contracted.push({ from, to: id })
    }
  }
  return { start, nodes: nodes.filter((n) => kept.has(n.id)), edges: contracted }
}
```

In `app/server/index.js`:
- Line 22 becomes `import { flowGraph, graphJson, requesterGraph, planSteps, progressOf } from './progress.js'`; add `import { builderRoutes } from './builder-routes.js'`.
- Line 276, the timeline answer: add `graph: requesterGraph(graphJson(graph))` after `events`.
- Directly after the `POST /api/admin/processes` route, before `app.post('/api/files'`: `builderRoutes(app, { gw, bffToken, definitionXml, managersOf })`.

In `app/web/dev/fixtures.js`, before `export function timeline(pid)`:

```js
// /api/requests/:pid/timeline graph: server/progress.js requesterGraph of a one-reviewer process.
const node = (id, kind, name, flags = {}) => ({ id, kind, name, review: false, supplement: false, issue: false, ...flags })
const TRACK_GRAPH = {
  start: 'start',
  nodes: [node('start', 'startEvent', ''), node('ctsvReview', 'userTask', STEP.ctsvReview, { review: true }), node('issue', 'serviceTask', STEP.issueXn, { issue: true }),
    node('end-approved', 'endEvent', 'Đã cấp văn bản'), node('end-rejected', 'endEvent', 'Từ chối')],
  edges: [{ from: 'start', to: 'ctsvReview' }, { from: 'ctsvReview', to: 'issue' }, { from: 'ctsvReview', to: 'end-rejected' }, { from: 'issue', to: 'end-approved' }, { from: 'issue', to: 'ctsvReview' }],
}
```

and in its answer: `documentId, steps, progress: progressOf(steps), events, graph: TRACK_GRAPH,`.

- [ ] **Step 4: Run them.** `cd app && npm test`. Expected: all pass; the parity test `mock timelines have the BFF shape…` covers the new key.

- [ ] **Step 5: Commit.** `git add app/server app/web/dev/fixtures.js && git commit -m "feat(builder): catalog, spec and preview routes, and the graph on the timeline"`

### Task 8: Try-out variables, steps, drafts and cleanup

**Files:**
- Create: `app/server/builder-try.js`
- Modify: `app/server/lookup.js`, `app/server/deploy.js`
- Test: `app/server/builder-try.test.js`

**Interfaces:**
- Consumes: `typed`, `validateDraftDmn`, `executeDecision`; `build`, the spec files.
- Produces:
  - `tryVariables(spec, sources, { values, looked, username, rows? }) -> { variables, defaults: string[], errors: [{ field, message }] }`. `looked` is flat by variable: `{ <lookup>_found: boolean, <lookup>_<column>: value }`; `rows[name]` is a row the route read, or null.
  - `trySteps(spec, vars) -> [{ id, name, group: string }]`, ending with `issue`.
  - `runDrafts(gw, svc, dmns, context, variables, log) -> { dieuKien?: rows, capDuyet?: rows }`; `cleanupDrafts(gw, svc, log, now?)`.
  - From `lookup.js`: `readLookupRow(gw, svc, lookup, source, key) -> row | undefined`, exported `DEFAULTS`. From `deploy.js`: exported `onlyRoot`, `upload`.

**Agent:** `worker-sonnet`, full code given.

- [ ] **Step 1: Write the failing test**

Create `app/server/builder-try.test.js`:

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tryVariables, trySteps, runDrafts, cleanupDrafts } from './builder-try.js'
import { build } from './builder.js'
import { normalizeSpec } from './spec-normalize.js'
import { validateBpmn } from './validate.js'
import { parseXml } from './definition.js'
import { flowGraph, planSteps } from './progress.js'
import { SOURCES } from './test-sources.js'

const load = (path) => normalizeSpec(JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')))
const company = () => load('../examples/specs/company.json')
const budget = () => load('../processes/specs/duyet-to-trinh.json')
const syllabus = () => load('../processes/specs/duyet-de-cuong.json')
const minimal = () => load('../examples/specs/minimal.json')
const vars = (list) => Object.fromEntries(list.map((v) => [v.name, v.value]))
const silent = { info() {}, warn() {}, error() {} }

const ROW = { cb_found: true, cb_ma_cb: 'a', cb_ho_ten: 'b', cb_don_vi: 'c', cb_bo_mon: 'd', cb_chuc_vu: 'e', cb_nhom_truong_don_vi: 'f' }

test('variables: fields typed by kind, initiator always the caller, every registered column sent', () => {
  const { variables, errors, defaults } = tryVariables(company(), SOURCES, { values: { title: 'x', muc1: '5', initiator: 'khac' }, looked: ROW, username: 'toi' })
  assert.deepEqual([errors, defaults], [[], []])
  const v = vars(variables)
  assert.deepEqual([v.initiator, v.muc1, v.cb_found, v.cb_nhom_truong_don_vi], ['toi', 5, true, 'f'])
  assert.equal(variables.find((x) => x.name === 'muc1').type, 'long')
})

test('variables: a missing field, an enum value that does not exist, and an unanswered lookup each answer on their own field', () => {
  assert.deepEqual(tryVariables(company(), SOURCES, { values: { title: 'x' }, looked: {}, username: 'toi' }).errors.map((e) => e.field), ['values.muc1', 'looked.cb_found'])
  const { errors, variables } = tryVariables(budget(), SOURCES, { values: { title: 'x', hangMuc: 'khong', soTien: 1, note: 'n' }, looked: { cb_found: false, dm_found: false }, username: 'toi' })
  assert.deepEqual(errors.map((e) => e.field), ['values.hangMuc'])
  assert.ok(!variables.some((v) => v.name === 'note'), 'an optional field is not an input')
})

// Review Focus 4: a person types an amount the way they write it. typed() would turn it into 0, a false pass.
test('variables: an amount with thousands separators is refused on its field, never read as 0', () => {
  assert.deepEqual(tryVariables(company(), SOURCES, { values: { title: 'x', muc1: '1.000.000' }, looked: { cb_found: false }, username: 'toi' }).errors.map((e) => e.field), ['values.muc1'])
  const column = tryVariables(budget(), SOURCES, { values: { title: 'x', hangMuc: 'thiet-bi', soTien: 5 }, looked: { cb_found: true, cb_don_vi: 'x', dm_found: true, dm_con_lai: '1.000.000' }, username: 'toi' })
  assert.ok(column.defaults.includes('dm_con_lai'), 'an unreadable column is listed as a default')
  assert.equal(vars(column.variables).dm_con_lai, 0)
})

test('variables: a row the route read decides found, over anything typed', () => {
  const read = tryVariables(company(), SOURCES, { values: { title: 'x', muc1: 1 }, looked: { cb_found: false }, username: 'toi', rows: { cb: { ho_ten: 'T', nhom_truong_don_vi: 'tp' } } })
  assert.deepEqual([vars(read.variables).cb_found, vars(read.variables).cb_nhom_truong_don_vi], [true, 'tp'])
  const none = tryVariables(company(), SOURCES, { values: { title: 'x', muc1: 1 }, looked: ROW, username: 'toi', rows: { cb: null } })
  assert.equal(vars(none.variables).cb_found, false)
})

test('steps: skip on onlyIf, stop at issuing after an escalateIf that does not match, a groupFrom step shows the group', () => {
  const ids = (spec, v) => trySteps(spec, v).map((s) => s.id)
  assert.deepEqual(ids(budget(), { capDuyet: 'truong-phong', cb_nhom_truong_don_vi: 'tp-x' }), ['tpReview', 'issue'])
  assert.deepEqual(ids(budget(), { capDuyet: 'ban-giam-doc' }), ['bgdReview', 'issue'])
  assert.deepEqual(ids(company(), { cb_found: true }), ['buoc1Review', 'issue'])
  assert.deepEqual(ids(company(), { cb_found: false }), ['buoc2Review', 'issue'])
  assert.deepEqual(ids(syllabus(), { hp_found: true }), ['tbmReview', 'pdtReview', 'issue'])
  assert.deepEqual(ids(syllabus(), { hp_found: false }), ['pdtReview', 'issue'])
  assert.equal(trySteps(budget(), { capDuyet: 'truong-phong', cb_nhom_truong_don_vi: 'tp-x' })[0].group, 'tp-x')
  assert.deepEqual(trySteps(minimal(), {}).at(-1), { id: 'issue', name: 'Cấp phiếu xác nhận', group: '' })
})

test('steps are a subset of the review and issue nodes of the built graph, in graph order', () => {
  const answers = [{ capDuyet: 'truong-phong' }, { capDuyet: 'ban-giam-doc' }, { cb_found: true }, { cb_found: false }, { hp_found: true }, { hp_found: false }, {}]
  for (const spec of [load('../processes/specs/xac-nhan-sinh-vien.json'), syllabus(), budget(), company(), minimal()]) {
    const order = planSteps(flowGraph(parseXml(build(spec, SOURCES).bpmn))).map((s) => s.id)
    for (const a of answers) {
      const positions = trySteps(spec, a).map((s) => order.indexOf(s.id))
      assert.ok(positions.every((p) => p >= 0), `${spec.key}: ${JSON.stringify(a)}`)
      assert.deepEqual(positions, [...positions].sort((x, y) => x - y), `${spec.key}: ${JSON.stringify(a)}`)
    }
  }
})

function fakeDmn(failExecute) {
  const calls = []
  const gw = async (_svc, path, opts = {}) => {
    calls.push([opts.method ?? 'GET', path, opts])
    if (path === '/workflow-dmn/dmn-repository/deployments' && opts.method === 'POST') return { id: `dep${calls.length}` }
    if (path === '/workflow-dmn/dmn-rule/execute') {
      if (failExecute) throw Object.assign(new Error('x'), { detail: failExecute })
      return { resultVariables: opts.body.decisionKey.endsWith('_capDuyet') ? [[{ name: 'capDuyet', value: 'truong-phong' }, { name: 'lyDoChuyenCap', value: '' }]] : [[{ name: 'reason', value: 'Lý do' }]] }
    }
    if (opts.method === 'DELETE') return null
    throw new Error(`Unexpected ${path}`)
  }
  return { gw, calls }
}

test('a draft table is deployed alone under a random valid key, run with every input, and deleted', async () => {
  const spec = budget()
  const built = build(spec, SOURCES)
  const { gw, calls } = fakeDmn()
  const inputs = [{ name: 'x', type: 'string', value: 'y' }]
  const out = await runDrafts(gw, 's', built.dmns, validateBpmn(built.bpmn, SOURCES), inputs, silent)
  assert.deepEqual(out, { dieuKien: [{ reason: 'Lý do' }], capDuyet: [{ capDuyet: 'truong-phong', lyDoChuyenCap: '' }] })
  const posts = calls.filter(([m, p]) => m === 'POST' && p.endsWith('/deployments'))
  assert.equal(posts.length, 2, 'one deployment per table')
  const names = posts.map(([, , o]) => [...o.form.values()][0].name)
  for (const n of names) assert.match(n, /^nhap_[0-9a-f]{32}_(dieuKien|capDuyet)\.dmn$/)
  const executed = calls.filter(([, p]) => p.endsWith('/execute')).map(([, , o]) => o.body)
  assert.match(executed[0].decisionKey, /^nhap_[0-9a-f]{32}_dieuKien$/)
  assert.deepEqual(executed[0].inputVariables, inputs)
  assert.equal(calls.filter(([m]) => m === 'DELETE').length, 2)
  const xml = await [...posts[0][2].form.values()][0].text()
  assert.match(xml, /^<definitions /, 'no comment before the root, or Flowable picks the wrong schema')
})

test('a failed run still deletes what it deployed, and a deleted draft reads as a plain message', async () => {
  const built = build(budget(), SOURCES)
  const { gw, calls } = fakeDmn('POST /workflow-dmn/dmn-rule/execute -> 400 {"exception":"No decision found for key: nhap_x."}')
  await assert.rejects(runDrafts(gw, 's', built.dmns, validateBpmn(built.bpmn, SOURCES), [], silent), (e) => e.status === 409 && /chạy thử lại/.test(e.message))
  assert.equal(calls.filter(([m]) => m === 'DELETE').length, 1)
})

test('cleanup deletes only exact draft names older than 10 minutes', async () => {
  const hex = 'a'.repeat(32)
  const now = Date.parse('2026-11-02T10:00:00Z')
  const old = '2026-11-02T09:00:00Z'
  const deleted = []
  const gw = async (_s, path, opts = {}) => {
    if (opts.method === 'DELETE') { deleted.push(path.split('/').at(-1)); return null }
    return { data: [{ id: 'keep1', name: 'nhap_kho.dmn', deploymentTime: old }, { id: 'keep2', name: `nhap_${hex}_khac.dmn`, deploymentTime: old }, { id: 'keep3', name: `nhap_${hex}_dieuKien.dmn`, deploymentTime: '2026-11-02T09:55:00Z' },
      { id: 'keep4', name: `xnhap_${hex}_dieuKien.dmn`, deploymentTime: old }, { id: 'keep5', name: `nhap_${hex}_dieuKien.dmn`, deploymentTime: 'khong-phai-ngay' }, { id: 'gone1', name: `nhap_${hex}_dieuKien.dmn`, deploymentTime: old }, { id: 'gone2', name: `nhap_${hex}_capDuyet.dmn`, deploymentTime: old }] }
  }
  await cleanupDrafts(gw, 's', silent, now)
  assert.deepEqual(deleted, ['gone1', 'gone2'])
})
```

- [ ] **Step 2: Run it.** `cd app && node --test server/builder-try.test.js`. Expected: FAIL, cannot find `./builder-try.js`.

- [ ] **Step 3: Implement**

In `app/server/lookup.js`, export `DEFAULTS` (line 7), and move the read out of `runLookups` so that a route can never query what the lookup step would not. Before `export async function runLookups` (line 35):

```js
// One row of a registered source by key, or undefined. limit=2: a key column that is not unique must fail, not route on
// an arbitrary row. The /try route reads through this too, so it can never query what the lookup step would not.
export async function readLookupRow(gw, svc, l, source, key) {
  const skip = key === undefined || key === null || key === '' || !canMatch(key, source.cot[l.column].kieu)
  const rows = skip ? [] : await gw(svc, `/data/${l.view}?${l.column}=eq.${encodeURIComponent(String(key))}&limit=2`)
  if (rows.length > 1) throw new Error(`lookup ${l.name}: ${l.view}.${l.column} matched more than one row`)
  return rows[0]
}
```

and replace lines 45-50 of `runLookups` with `const row = await readLookupRow(gw, svc, l, source, values[l.from])`.

In `app/server/deploy.js`: `export function onlyRoot` (line 21) and `export const upload` (line 50).

Create `app/server/builder-try.js`:

```js
// SPDX-License-Identifier: Apache-2.0
// "Chạy thử" (spec §7.6). The variables and the steps are pure. Nothing here reads a row: the route decides what may be
// read, because a rule such as sv_disciplined == true would otherwise reveal any person's record to any administrator.
import { randomBytes } from 'node:crypto'
import { NS, parseXml, serializeXml, byTag } from './definition.js'
import { onlyRoot, upload } from './deploy.js'
import { executeDecision } from './rules.js'
import { DEFAULTS, typed } from './lookup.js'
import { validateDraftDmn } from './validate.js'
import { HttpError } from './forms.js'

const enc = encodeURIComponent
const NUMBER_TEXT = /^-?\d+(\.\d+)?$/
const DRAFT_FILE = /^nhap_[0-9a-f]{32}_(dieuKien|capDuyet)\.dmn$/
const STALE_MS = 10 * 60 * 1000
const ROLE_OF = { 'dieu-kien': 'dieuKien', 'cap-duyet': 'capDuyet' }

function typedField(f, value, errors) {
  const at = `values.${f.id}`
  if (value === undefined || value === null || value === '') { errors.push({ field: at, message: `Hãy nhập ${f.name}` }); return null }
  if (f.type === 'long') {
    if (typeof value === 'object' || !NUMBER_TEXT.test(String(value))) { errors.push({ field: at, message: `${f.name} phải là số` }); return null }
    return typed(f.id, value, 'number')
  }
  if (typeof value === 'object') { errors.push({ field: at, message: `${f.name} không hợp lệ` }); return null }
  if (f.type === 'enum' && !f.values.some((v) => v.id === String(value))) { errors.push({ field: at, message: `${f.name} không có lựa chọn này` }); return null }
  return typed(f.id, value, 'text')
}

// Every input a table may read is sent, typed: a missing DMN variable gives no match rather than an error, which would
// read as a false pass. `looked` is flat by variable (cb_found, cb_ho_ten). `rows[name]` is a row the route read (null when
// it read and found none) and wins over `looked`. `defaults` lists the columns of a found row that took the kind's default.
export function tryVariables(spec, sources, { values, looked, username, rows = {} }) {
  const errors = []
  const variables = [{ name: 'initiator', type: 'string', value: username }]
  for (const f of spec.fields) {
    if (!f.required || f.type === 'file') continue
    const v = typedField(f, values?.[f.id], errors)
    if (v) variables.push(v)
  }
  const defaults = []
  for (const l of spec.lookups) {
    const read = Object.hasOwn(rows, l.name)
    const asked = looked?.[`${l.name}_found`]
    if (!read && typeof asked !== 'boolean') { errors.push({ field: `looked.${l.name}_found`, message: `Hãy chọn tìm thấy hay không tìm thấy ở nguồn ${l.name}` }); continue }
    const found = read ? Boolean(rows[l.name]) : asked
    variables.push({ name: `${l.name}_found`, type: 'boolean', value: found })
    for (const [col, { kieu }] of Object.entries(sources[l.view].cot)) {
      const raw = !found ? undefined : read ? rows[l.name][col] : looked?.[`${l.name}_${col}`]
      const usable = raw !== undefined && raw !== null && raw !== '' && (kieu !== 'number' || NUMBER_TEXT.test(String(raw))) && (kieu !== 'boolean' || raw === true || raw === false || raw === 'true' || raw === 'false')
      if (found && !usable) defaults.push(`${l.name}_${col}`)
      variables.push(typed(`${l.name}_${col}`, usable ? raw : DEFAULTS[kieu], kieu))
    }
  }
  return { variables, defaults, errors }
}

const stepOf = (a, vars) => ({ id: a.id, name: a.name, group: a.groupFrom ? String(vars[a.groupFrom] ?? '') : a.group.join(', ') })

// The approval steps a request would pass, by the same reading the generated gateways do. Not planSteps: that one walks
// the graph without evaluating gateways. It assumes the data does not change at a recheck, and the screen says so.
export function trySteps(spec, vars) {
  const matches = (c) => vars[c.var] === c.value
  const steps = []
  for (const a of spec.approvals) {
    if (a.onlyIf && !matches(a.onlyIf)) continue
    steps.push(stepOf(a, vars))
    if (a.escalateIf && !matches(a.escalateIf)) break
  }
  return [...steps, { id: 'issue', name: spec.document.stepName ?? 'Cấp văn bản', group: '' }]
}

// The draft table is deployed alone, under a random key, so two administrators never share one; it loses the comment
// before its root, which makes Flowable pick the wrong DMN schema (deploy.js).
function draftXml(xml, key) {
  const doc = onlyRoot(parseXml(xml))
  byTag(doc, NS.dmn, 'decision')[0].setAttribute('id', key)
  return serializeXml(doc)
}

// Deploys each table of `dmns`, executes it with every input and deletes it, always. Returns the result rows by role.
export async function runDrafts(gw, svc, dmns, context, variables, log) {
  const suffix = randomBytes(16).toString('hex')
  const deployed = []
  const results = {}
  try {
    for (const [part, xml] of Object.entries(dmns)) {
      const key = `nhap_${suffix}_${ROLE_OF[part]}`
      const draft = draftXml(xml, key)
      validateDraftDmn(draft, context)
      const dep = await gw(svc, '/workflow-dmn/dmn-repository/deployments', { method: 'POST', form: upload(`${key}.dmn`, draft) })
      deployed.push(dep.id)
      results[ROLE_OF[part]] = await executeDecision(gw, svc, key, variables)
    }
    return results
  } catch (e) {
    // A deleted draft answers 400 from Flowable, which gw reports as a platform failure.
    if (/No decision found/.test(String(e.detail ?? ''))) throw new HttpError(409, 'Bản chạy thử vừa bị dọn, hãy chạy thử lại')
    throw e
  } finally {
    for (const id of deployed) {
      await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(id)}`, { method: 'DELETE' })
        .catch((err) => log.warn({ err, detail: err.detail, id }, 'draft table left behind, startup cleanup removes it'))
    }
  }
}

// A crash can leave a draft behind. "_" is a wildcard in nameLike, so the exact name is checked here again, and a young
// draft is left alone: it may belong to a try that is running right now.
export async function cleanupDrafts(gw, svc, log, now = Date.now()) {
  const found = await gw(svc, '/workflow-dmn/dmn-repository/deployments?nameLike=nhap%25&size=1000')
  for (const d of found.data ?? []) {
    if (!DRAFT_FILE.test(String(d.name)) || !(now - Date.parse(d.deploymentTime) > STALE_MS)) continue
    await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(d.id)}`, { method: 'DELETE' })
    log.info({ name: d.name }, 'stale draft table deleted')
  }
}
```

- [ ] **Step 4: Run it.** `cd app && node --test server/builder-try.test.js server/lookup.test.js server/deploy.test.js`. Expected: PASS.

- [ ] **Step 5: Commit.** `git add app/server && git commit -m "feat(builder): try-out variables, steps, draft tables and their cleanup"`

### Task 9: `POST /try` and the startup cleanup

**Files:**
- Modify: `app/server/builder-routes.js`, `app/server/index.js`
- Test: `app/server/builder-routes.test.js`

**Interfaces:**
- Consumes: `tryVariables`, `trySteps`, `runDrafts`, `cleanupDrafts`, `readLookupRow`, `reasonsOf`, `validateBpmn`, `buildChecked`.
- Produces: `POST /api/admin/builder/try` body `{ spec, values, looked, useOwnRecord?, readKeys?: { <lookup>: <key> } }`; 200 `{ reasons: string[], capDuyet: string | null, steps, defaults: string[] }`; 400 `{ message, errors }`; 403 another group's key; 409 the draft was deleted. `builderRoutes` takes `aiLimit` as well.

**Agent:** `worker-opus`, this route decides whose records can be read.

- [ ] **Step 1: Write the failing tests**

Add `['/api/admin/builder/try', 'POST']` to the list in `every builder route needs the administrator role`, and append to `app/server/builder-routes.test.js`:

```js
const tryBody = (over = {}) => ({ spec: company(), values: { title: 'x', muc1: 5 }, looked: { cb_found: true, cb_nhom_truong_don_vi: 'tp' }, ...over })

test('try: typed values, no read of any row, reasons and steps answered, drafts deleted', async (t) => {
  const { call, calls } = await harness(t)
  const res = await call('/api/admin/builder/try', tryBody())
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.steps.map((s) => s.id), ['buoc1Review', 'issue'])
  assert.equal(body.steps[0].group, 'tp')
  assert.deepEqual(body.reasons, [])
  assert.ok(body.defaults.includes('cb_ho_ten'))
  assert.equal(calls.some((c) => c.path.startsWith('/data/can_bo')), false)
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1)
  assert.equal(calls.some((c) => c.path.startsWith('/workflow/repository/deployments')), false, 'never a process deployment')
  const missing = await call('/api/admin/builder/try', tryBody({ values: { title: 'x' } }))
  assert.equal(missing.statusCode, 400)
  assert.deepEqual(missing.json().errors.map((e) => e.field), ['values.muc1'])
})

test('try: a personal source is never read by a typed key, and useOwnRecord reads only the caller', async (t) => {
  const { call, calls } = await harness(t, { rows: { can_bo: { ma_cb: 'quan.tri', ho_ten: 'Q', nhom_truong_don_vi: 'tp-x' } } })
  const typed = await call('/api/admin/builder/try', tryBody({ readKeys: { cb: 'nguoi.khac' } }))
  assert.equal(typed.statusCode, 400, typed.body)
  assert.equal(calls.some((c) => c.path.startsWith('/data/can_bo')), false)
  const own = await call('/api/admin/builder/try', tryBody({ useOwnRecord: true, values: { title: 'x', muc1: 5, initiator: 'nguoi.khac' }, looked: {} }))
  assert.equal(own.statusCode, 200, own.body)
  const read = calls.filter((c) => c.path.startsWith('/data/can_bo'))
  assert.deepEqual(read.map((c) => c.path), ['/data/can_bo?ma_cb=eq.quan.tri&limit=2'])
  assert.equal(own.json().steps[0].group, 'tp-x')
})

test('try: a non-personal source may be read by a typed key, encoded, and a key that cannot match is not found without a query', async (t) => {
  const spec = { ...company(), fields: [{ id: 'title', name: 'T', type: 'string', required: true }, { id: 'maHp', name: 'Mã', type: 'string', required: true }], lookups: [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'maHp', missingOk: true }],
    rules: [{ when: [{ var: 'hp_so_clo', op: '==', value: 0 }], reason: 'L' }], approvals: [company().approvals[1]] }
  const { call, calls } = await harness(t, { rows: { hoc_phan: { ma_hp: 'A&B', so_clo: 2 } } })
  const res = await call('/api/admin/builder/try', { spec, values: { title: 'x', maHp: 'A&B' }, looked: {}, readKeys: { hp: 'A&B' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.ok(calls.some((c) => c.path === '/data/hoc_phan?ma_hp=eq.A%26B&limit=2'))
  const huge = await call('/api/admin/builder/try', { spec, values: { title: 'x', maHp: 'y' }, looked: {}, readKeys: { hp: 'y'.repeat(300) } })
  assert.equal(huge.statusCode, 200, huge.body)
  assert.equal(calls.filter((c) => c.path.startsWith('/data/hoc_phan')).length, 1)
})

test('try: no rules and no routing deploy nothing; another group\'s key is refused', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) } } })
  const minimal = load('../examples/specs/minimal.json')
  const res = await call('/api/admin/builder/try', { spec: minimal, values: { title: 'x' }, looked: {} })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().steps.map((s) => s.id), ['buoc1Review', 'issue'])
  assert.equal(calls.some((c) => c.path.includes('dmn-repository')), false)
  assert.equal((await call('/api/admin/builder/try', { spec: syllabus(), values: {}, looked: {} })).statusCode, 403)
})
```

- [ ] **Step 2: Run them.** `cd app && node --test server/builder-routes.test.js`. Expected: FAIL; `/try` answers 404.

- [ ] **Step 3: Implement**

In `app/server/builder-routes.js` add the imports and the shared answers:

```js
import { validateBpmn, validatePackage, MAX_FILE } from './validate.js'
import { loadSources, readLookupRow } from './lookup.js'
import { reasonsOf } from './rules.js'
import { tryVariables, trySteps, runDrafts } from './builder-try.js'

const HAS_ERRORS = 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại'
const refused = (reply, status, message, extra = {}) => reply.code(status).send({ message, ...extra })
```

Change the signature to `builderRoutes(app, { gw, bffToken, definitionXml, managersOf, aiLimit })`, and add inside it:

```js
  app.post('/api/admin/builder/try', { ...aiLimit, bodyLimit: BODY_LIMIT }, async (req, reply) => {
    requireAdmin(req.user)
    const { spec: raw, values, looked, useOwnRecord, readKeys } = req.body ?? {}
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const spec = normalizeSpec(raw)
    const errors = validateSpec(spec, { sources })
    if (errors.length) return refused(reply, 400, HAS_ERRORS, { errors })
    const { status } = await keyStatus(svc, req.user.roles, spec.key)
    if (status === 'other') throw new HttpError(403, 'Quy trình này do nhóm khác quản lý')

    // Typed values by default. A real row is read only for the caller's own record, or from a non-personal source. A
    // personal source is never read with a typed key: the answer would reveal that person's record.
    const rows = {}
    const viewsRead = []
    for (const l of spec.lookups) {
      const source = sources[l.view]
      const key = readKeys?.[l.name]
      if (key !== undefined && key !== null && key !== '') {
        if (source.ca_nhan !== false) throw new HttpError(400, `Nguồn "${source.nhan}" chứa dữ liệu cá nhân: không đọc được theo mã nhập tay`)
        if (typeof key !== 'string' && typeof key !== 'number') throw new HttpError(400, 'Mã tra không hợp lệ')
        rows[l.name] = (await readLookupRow(gw, svc, l, source, key)) ?? null
        viewsRead.push(l.view)
      } else if (useOwnRecord === true && l.from === 'initiator') {
        rows[l.name] = (await readLookupRow(gw, svc, l, source, req.user.username)) ?? null
        viewsRead.push(l.view)
      }
    }
    const { variables, defaults, errors: inputs } = tryVariables(spec, sources, { values, looked, username: req.user.username, rows })
    if (inputs.length) return refused(reply, 400, 'Hãy điền đủ giá trị để chạy thử', { errors: inputs })
    req.log.info({ by: req.user.username, key: spec.key, views: viewsRead }, 'designer try')

    const { built, errors: size } = buildChecked(spec, sources)
    if (!built) return refused(reply, 400, HAS_ERRORS, { errors: size })
    const results = Object.keys(built.dmns).length
      ? await runDrafts(gw, svc, built.dmns, validateBpmn(built.bpmn, sources), variables, req.log) : {}
    const route = results.capDuyet?.[0] ?? null
    const vars = Object.fromEntries(variables.map((v) => [v.name, v.value]))
    if (route) vars.capDuyet = route.capDuyet
    return { reasons: reasonsOf(results.dieuKien ?? []), capDuyet: route?.capDuyet ?? null, steps: trySteps(spec, vars), defaults }
  })
```

In `app/server/index.js`:
- `import { cleanupDrafts } from './builder-try.js'`; pass `aiLimit` to `builderRoutes`.
- In `waitForPlatform`, after `await platform.ensureBucket()` (line 785), outside the `DEMO_DATA` test:

```js
      // On every deployment: a draft left by a crash is never used again, and it must not stop the app from starting.
      await cleanupDrafts(platform.gw, svc, app.log).catch((err) => app.log.warn({ err, detail: err.detail }, 'draft cleanup failed'))
```

- [ ] **Step 4: Run them.** `cd app && npm test`. Expected: PASS.

- [ ] **Step 5: Commit.** `git add app/server && git commit -m "feat(builder): try route with typed values, own record only, and startup cleanup of drafts"`

### Task 10: `POST /deploy` and the upload check

**Files:**
- Modify: `app/server/builder-routes.js`, `app/server/index.js`, `app/web/src/screens/Admin.vue`, `app/web/dev/api.mock.js`
- Test: `app/server/builder-routes.test.js`

**Interfaces:**
- Consumes: `deployPackage`, `packageFiles`, `ownershipRefusal` (`index.js:725`), `buildChecked`, `refused`, `HAS_ERRORS`.
- Produces:
  - `POST /api/admin/builder/deploy` body `{ spec, baseVersion: number | null }`; 200 `{ key, version }`; 400 `{ message, errors }`; 403; 409 `{ message, version }`. Order: `normalizeSpec`, schema, author rule, `build`, `ownershipRefusal`, version check, `deployPackage`.
  - `checkUploadedSpec(files: [{ name, xml }], sources) -> { files, specStripped: string | null }`.
  - `POST /api/admin/processes` answers `specStripped` as well, null when nothing was stripped.

**Agent:** `worker-opus`, ownership order and the upload comparison.

- [ ] **Step 1: Write the failing tests**

Add to the imports of `app/server/builder-routes.test.js`:

```js
import { checkUploadedSpec } from './builder-routes.js'
import { build, packageFiles } from './builder.js'
import { parseXml, byTag, NS } from './definition.js'
```

add `['/api/admin/builder/deploy', 'POST']` to the list in `every builder route needs the administrator role`, and append:

```js
test('deploy: builds on the server, through the validator, in the right order; 409 on a stale base version', async (t) => {
  const { call, calls, deployed } = await harness(t)
  const first = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: null })
  assert.equal(first.statusCode, 200, first.body)
  assert.equal(first.json().key, 'de-nghi-cong-ty')
  assert.equal(first.json().version, 1)
  const posts = calls.filter((c) => c.method === 'POST').map((c) => c.path.split('?')[0])
  assert.deepEqual(posts, ['/workflow-dmn/dmn-repository/deployments', '/workflow/repository/deployments'])
  deployed['de-nghi-cong-ty'].xml = xmlOf(company())
  const stale = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: null })
  assert.equal(stale.statusCode, 409)
  assert.equal(stale.json().version, 1)
  deployed['de-nghi-cong-ty'].version = 4
  const older = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: 3 })
  assert.equal(older.statusCode, 409)
  assert.equal(older.json().version, 4)
  assert.equal((await call('/api/admin/builder/deploy', { spec: company(), baseVersion: 4 })).statusCode, 200)
  assert.equal((await call('/api/admin/builder/deploy', { spec: company() })).statusCode, 400, 'baseVersion is required')
})

test('deploy: schema errors and the author rule answer 400 with errors; another group\'s process answers 403; nothing is deployed', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) } } })
  const invalid = await call('/api/admin/builder/deploy', { spec: { ...company(), name: '' }, baseVersion: null })
  assert.equal(invalid.statusCode, 400)
  assert.ok(invalid.json().errors.some((e) => e.field === 'name'))
  const author = await call('/api/admin/builder/deploy', { spec: { ...company(), managers: ['phong-khac'] }, baseVersion: null })
  assert.deepEqual(author.json().errors.map((e) => e.field), ['managers'])
  const foreign = await call('/api/admin/builder/deploy', { spec: syllabus(), baseVersion: 1 })
  assert.equal(foreign.statusCode, 403)
  assert.equal(calls.some((c) => c.method === 'POST' && c.path.includes('/deployments')), false)
})

test('deploy: a spec too large for the 256 KB file limit is an error on the form, not a builder bug', async (t) => {
  const { call } = await harness(t)
  const spec = company()
  const many = Array.from({ length: 400 }, (_, i) => ({ id: `buocThu${i}Review`, name: `Bước ${i}`, group: ['ban-giam-doc'], decisions: ['duyet', 'tu-choi', 'bo-sung'] }))
  spec.approvals = many
  const res = await call('/api/admin/builder/deploy', { spec, baseVersion: null })
  assert.equal(res.statusCode, 400, res.body)
  assert.match(res.json().errors[0].message, /256 KB/)
})


const filesOf = (spec) => packageFiles(spec.key, build(normalizeSpec(spec), SOURCES))
const specText = (files) => byTag(parseXml(files[0].xml), NS.spec, 'spec')[0]?.textContent

test('upload check: a file the builder would write keeps its spec, in any order of the DMN files', () => {
  const files = filesOf(load('../processes/specs/duyet-to-trinh.json'))
  const out = checkUploadedSpec([files[0], files[2], files[1]], SOURCES)
  assert.equal(out.specStripped, null)
  assert.equal(out.files[0].xml, files[0].xml)
})

for (const [name, change, reason] of [
  ['a changed BPMN', (f) => { f[0].xml = f[0].xml.replace('Ban Giám đốc duyệt" flowable', 'Ban Giám đốc xem" flowable') }, /Tệp BPMN khác/],
  // Review Focus 5: saved on Windows, or opened and saved by a modeler.
  ['line ends rewritten by an editor', (f) => { f[0].xml = f[0].xml.replace(/\n/g, '\r\n') }, /Tệp BPMN khác/],
  ['a changed DMN', (f) => { f[1].xml = f[1].xml.replace('Số tiền phải lớn hơn 0', 'Khác') }, /Tệp DMN khác/],
  ['an extra DMN', (f) => { f.push({ name: 'x.dmn', xml: f[1].xml }) }, /Tệp DMN khác/],
  ['a missing DMN', (f) => { f.pop() }, /Tệp DMN khác/],
  ['a spec that is not JSON', (f) => { f[0].xml = f[0].xml.replace(/<dxos:spec>[\s\S]*<\/dxos:spec>/, '<dxos:spec>{</dxos:spec>') }, /không đọc được/],
  ['a spec the schema refuses', (f) => { f[0].xml = f[0].xml.replace(/<dxos:spec>[\s\S]*<\/dxos:spec>/, '<dxos:spec>{"specVersion":1}</dxos:spec>') }, /không hợp lệ/],
  ['a spec of another version', (f) => { f[0].xml = f[0].xml.replace(/<dxos:spec>[\s\S]*<\/dxos:spec>/, '<dxos:spec>{"specVersion":9}</dxos:spec>') }, /không hợp lệ/],
]) {
  test(`upload check: ${name} deploys without the spec and says why`, () => {
    const files = filesOf(company())
    change(files)
    const out = checkUploadedSpec(files, SOURCES)
    assert.match(out.specStripped, reason)
    assert.equal(specText(out.files), undefined)
    assert.equal(byTag(parseXml(out.files[0].xml), NS.bpmn, 'process')[0].getAttribute('id'), 'de-nghi-cong-ty', 'the process itself is still there')
  })
}

test('upload route: a mismatched spec deploys without it and answers specStripped; a clean file answers null', async (t) => {
  const payload = (list) => ({ files: list.map((f) => ({ name: f.name, content: f.xml })) })
  const files = filesOf(company())
  const first = await harness(t)
  const clean = await first.call('/api/admin/processes', payload(files))
  assert.equal(clean.statusCode, 200, clean.body)
  assert.equal(clean.json().specStripped, null)
  files[0].xml = files[0].xml.replace('Ban Giám đốc duyệt" flowable', 'Ban Giám đốc xem" flowable')
  const second = await harness(t)
  const res = await second.call('/api/admin/processes', payload(files))
  assert.equal(res.statusCode, 200, res.body)
  assert.match(res.json().specStripped, /Tệp BPMN khác/)
  assert.ok(second.calls.some((c) => c.path.startsWith('/workflow/repository/deployments?deploymentName=')))
})
```

- [ ] **Step 2: Run them.** `cd app && node --test server/builder-routes.test.js`. Expected: FAIL; `checkUploadedSpec` is not exported.

- [ ] **Step 3: Implement**

In `app/server/builder-routes.js` add `import { deployPackage } from './deploy.js'`, change the definition import to `import { NS, parseXml, serializeXml, byTag } from './definition.js'`, the signature to `builderRoutes(app, { gw, bffToken, definitionXml, managersOf, ownershipRefusal, aiLimit })`, and add above it:

```js
// An upload may carry a spec, but only one the builder would turn into exactly this package (§6.7). Anything else
// deploys without it: the form must never open a spec that says something else than the BPMN runs. This is in the upload
// route and not in deployPackage, so bundled files and pinned XML are never compared.
export function checkUploadedSpec(files, sources) {
  const none = { files, specStripped: null }
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  if (bpmn.length !== 1) return none
  let doc
  // Unreadable XML and a repeated or misplaced spec are refused by the validator with a better message.
  try { doc = parseXml(bpmn[0].xml) } catch { return none }
  const elements = byTag(doc, NS.spec, 'spec')
  if (elements.length !== 1) return none
  const reason = embeddedSpecProblem(elements[0].textContent, bpmn[0].xml, files, sources)
  if (!reason) return none
  const holder = elements[0].parentNode
  holder.removeChild(elements[0])
  if (!holder.getElementsByTagName('*').length) holder.parentNode.removeChild(holder)
  return { files: files.map((f) => (f === bpmn[0] ? { ...f, xml: serializeXml(doc) } : f)), specStripped: reason }
}

function embeddedSpecProblem(text, bpmnXml, files, sources) {
  let raw
  try { raw = JSON.parse(text) } catch { return 'Bản thiết kế trong tệp không đọc được' }
  const spec = normalizeSpec(raw)
  const errors = validateSpec(spec, { sources })
  if (errors.length) return `Bản thiết kế trong tệp không hợp lệ: ${errors[0].message}`
  let built
  try { built = build(spec, sources) } catch { return 'Bản thiết kế trong tệp không dựng được quy trình' }
  if (built.bpmn !== bpmnXml) return 'Tệp BPMN khác với quy trình dựng từ bản thiết kế'
  const uploaded = files.filter((f) => f.name.endsWith('.dmn')).map((f) => f.xml).sort()
  const expected = Object.values(built.dmns).sort()
  if (uploaded.length !== expected.length || uploaded.some((x, i) => x !== expected[i])) return 'Tệp DMN khác với luật dựng từ bản thiết kế'
  return null
}
```

and inside it, before the `/try` route:

```js
  app.post('/api/admin/builder/deploy', { bodyLimit: BODY_LIMIT }, async (req, reply) => {
    requireAdmin(req.user)
    const { spec: raw, baseVersion } = req.body ?? {}
    if (baseVersion !== null && !Number.isSafeInteger(baseVersion)) throw new HttpError(400, 'Thiếu phiên bản gốc của bản thiết kế')
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const spec = normalizeSpec(raw)
    const errors = validateSpec(spec, { sources })
    if (errors.length) return refused(reply, 400, HAS_ERRORS, { errors })
    const { status, current } = await keyStatus(svc, req.user.roles, spec.key)
    const author = authorErrors(spec, req.user.roles, status)
    if (author.length) return refused(reply, 400, HAS_ERRORS, { errors: author })
    const { built, errors: size } = buildChecked(spec, sources)
    if (!built) return refused(reply, 400, HAS_ERRORS, { errors: size })
    const files = packageFiles(spec.key, built)
    const refusal = await ownershipRefusal(svc, req.user, files.map((f) => ({ name: f.name, content: f.xml })))
    if (refusal) throw new HttpError(403, refusal)
    // Not atomic with the deploy: two deploys in the same moment are accepted as rare, and the later one is still a
    // complete, valid version.
    if (current ? current.version !== baseVersion : baseVersion !== null) {
      return refused(reply, 409, current ? `Quy trình đã có phiên bản ${current.version} mới hơn bản bạn đang sửa` : 'Quy trình đã bị xóa khỏi nền tảng', { version: current?.version ?? null })
    }
    await deployPackage(gw, svc, files, sources)
    const latest = await latestOf(svc, spec.key)
    req.log.info({ key: spec.key, by: req.user.username, version: latest?.version }, 'process deployed from the designer')
    return { key: spec.key, version: latest?.version ?? null }
  })
```

In `app/server/index.js`, pass `ownershipRefusal` to `builderRoutes`; import `checkUploadedSpec`; replace lines 751-753 of the upload route:

```js
  const sources = await loadSources(gw, svc)
  const checked = checkUploadedSpec(files.map((f) => ({ name: f.name, xml: f.content })), sources)
  const result = await deployPackage(gw, svc, checked.files, sources)
  req.log.info({ key: result.key, by: req.user.username, specStripped: checked.specStripped }, 'process uploaded')
  return { ...result, specStripped: checked.specStripped }
```

`app/web/dev/api.mock.js:97`: add `specStripped: null` to the answer. `app/web/src/screens/Admin.vue`, in `upload` after the first toast:

```js
  // The process runs; only the form cannot open it, and the uploader should know why.
  if (result.specStripped) toast({ title: 'Quy trình triển khai không kèm bản thiết kế', message: result.specStripped })
```

- [ ] **Step 4: Run them.** `cd app && npm test`. Expected: PASS.

- [ ] **Step 5: Commit.** `git add app/server app/web && git commit -m "feat(builder): deploy route with base version, and uploads keep a spec only if it rebuilds to the same bytes"`

### Task 11: Requests bind to the latest version, on the server

**Files:**
- Modify: `app/server/index.js`
- Test: `app/server/workflow.test.js`

**Interfaces:**
- Consumes: `startableDefinition` (`index.js:105`).
- Produces: 409 "Quy trình vừa được cập nhật, hãy tải lại biểu mẫu" from `POST /api/requests` and `POST /api/agent/preflight`. `NewRequest.vue` acts on it in E2 Task 4.

**Agent:** `worker-sonnet`, exact change given.

- [ ] **Step 1: Write the failing test**

Append to `app/server/workflow.test.js`:

```js
test('a request or preflight on a version that is no longer the latest answers 409, before anything starts', async (t) => {
  const { state, call } = await fixture(t)
  state.route = (path) => {
    if (path === '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true') return { total: 1, data: [{ id: 'xac-nhan-sinh-vien:3:1', key: 'xac-nhan-sinh-vien' }] }
  }
  const body = { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'x' } }
  for (const url of ['/api/requests', '/api/agent/preflight']) {
    const res = await call(url, body)
    assert.equal(res.statusCode, 409, res.body)
    assert.equal(res.json().message, 'Quy trình vừa được cập nhật, hãy tải lại biểu mẫu')
  }
  assert.equal(state.writes.length, 0)
  assert.equal((await call('/api/agent/draft', { processId: 'xac-nhan-sinh-vien:2:1', text: 'giấy' })).statusCode, 200, 'an old id on draft is harmless')
  state.route = (path) => {
    if (path === '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true') return { total: 1, data: [{ id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien' }] }
  }
  assert.equal((await call('/api/requests', body)).statusCode, 200)
})
```

- [ ] **Step 2: Run it.** `cd app && node --test server/workflow.test.js`. Expected: FAIL; 200 instead of 409.

- [ ] **Step 3: Implement**

`app/server/index.js`, before `app.post('/api/agent/draft'` (line 146):

```js
// A form opened on an old version still names it: without this, a process that just gained an approver would keep
// accepting requests on the old path. Only these two routes: an old id on /agent/draft is harmless.
async function requireLatest(svc, def) {
  const latest = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(def.key)}&latest=true`)).data?.[0]
  if (latest && latest.id !== def.id) throw new HttpError(409, 'Quy trình vừa được cập nhật, hãy tải lại biểu mẫu')
}
```

Preflight: `await requireLatest(svc, def)` directly after `const def = await startableDefinition(…)` (line 157). Requests: line 200 becomes `await requireLatest(svc, await startableDefinition(svc, req.user, processId))`. The stubs need no change: `?key=` answering total 0 (`workflow.test.js:44`) also means "new key" to `ownershipRefusal` and must stay, so an empty answer passes this check; the parity stub already answers the same id.

- [ ] **Step 4: Run it.** `cd app && npm test`. Expected: PASS.

- [ ] **Step 5: Commit.** `git add app/server && git commit -m "feat(requests): refuse a request on a version that is not the latest"`

### Task 12: Admin list

**Files:**
- Modify: `app/server/index.js`
- Test: `app/server/workflow.test.js`

**Interfaces:**
- Consumes: the two calls recorded above; `NS.spec`.
- Produces: each row of `GET /api/admin/processes` adds `hasSpec: boolean` and `health: { deadLetters: number, oldestReviewDays: number | null } | null`, null meaning a read failed. E2 draws them.

**Agent:** `worker-sonnet`, exact change given.

- [ ] **Step 1: Write the failing tests**

In `app/server/workflow.test.js` (`administrators list only the processes…`, line 615) add to the route `if (path.startsWith('/workflow/management/deadletter-jobs?')) return { total: 0, data: [] }` and to the expected row `hasSpec: true, health: { deadLetters: 0, oldestReviewDays: null }`. Append:

```js
test('the admin list adds stuck indicators: dead letters over every version, the oldest review task, and null on a failed read', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'qt.daotao', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], token: 'user' } })
  const asked = []
  let failing = false
  state.route = definitions(['duyet-de-cuong'], (path, opts) => {
    if (path.startsWith('/workflow/runtime/process-instances?processDefinitionKey=')) return { total: 0, data: [] }
    if (path.startsWith('/workflow/repository/deployments/')) return { deploymentTime: '2026-10-01T00:00:00.000Z' }
    if (path === '/workflow/repository/process-definitions?key=duyet-de-cuong&size=100') return { total: 2, data: [{ id: 'duyet-de-cuong:1:1' }, { id: 'duyet-de-cuong:2:1' }] }
    if (path.startsWith('/workflow/management/deadletter-jobs?')) {
      if (failing) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
      asked.push(path)
      return { total: path.includes('%3A1%3A') ? 2 : 1, data: [] }
    }
    if (path === '/workflow/query/tasks' && opts.body.unassigned === true) {
      assert.deepEqual(opts.body, { processDefinitionKey: 'duyet-de-cuong', unassigned: true, sort: 'createTime', order: 'asc', size: 1 })
      return { total: 1, data: [{ createTime: new Date(Date.now() - 5.5 * 864e5).toISOString() }] }
    }
  })
  const [row] = (await call('/api/admin/processes', undefined, 'GET')).json()
  assert.deepEqual(asked, ['/workflow/management/deadletter-jobs?processDefinitionId=duyet-de-cuong%3A1%3A1&size=1', '/workflow/management/deadletter-jobs?processDefinitionId=duyet-de-cuong%3A2%3A1&size=1'])
  assert.deepEqual(row.health, { deadLetters: 3, oldestReviewDays: 6 })
  failing = true
  const down = await call('/api/admin/processes', undefined, 'GET')
  assert.equal(down.statusCode, 200, 'a failed read does not fail the list')
  assert.equal(down.json()[0].health, null)
})
```

- [ ] **Step 2: Run them.** `cd app && node --test server/workflow.test.js`. Expected: FAIL on the new keys.

- [ ] **Step 3: Implement**

`app/server/index.js`, after `const FILE_NAME` (line 705) add `const DAY_MS = 864e5`, and before `app.get('/api/admin/processes'` (line 707):

```js
// Nothing else tells anyone that a process has left requests where nobody sees them. Dead letters count every version,
// since running instances stay on older ones. unassigned leaves out the requester's supplement tasks, so a slow requester
// does not mark a process stuck. A failed read says "not known" on its row, not a failed list.
async function processHealth(svc, log, key) {
  try {
    const definitions = await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&size=100`)
    const counts = await Promise.all(definitions.data.map((d) => gw(svc, `/workflow/management/deadletter-jobs?processDefinitionId=${enc(d.id)}&size=1`)))
    const oldest = await gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, unassigned: true, sort: 'createTime', order: 'asc', size: 1 } })
    const at = oldest.data?.[0]?.createTime
    // Rounded up, so a task older than 3 days reads as more than 3.
    return { deadLetters: counts.reduce((n, c) => n + c.total, 0), oldestReviewDays: at ? Math.ceil((Date.now() - Date.parse(at)) / DAY_MS) : null }
  } catch (err) {
    log.warn({ err, detail: err.detail, key }, 'process health unavailable')
    return null
  }
}
```

and lines 712-718:

```js
    const doc = await definitionXml(svc, d.id)
    const managers = managersOf(doc)
    if (!manages(req.user.roles, managers)) return null
    const [running, dep, health] = await Promise.all([
      gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(d.key)}&size=1`),
      gw(svc, `/workflow/repository/deployments/${enc(d.deploymentId)}`),
      processHealth(svc, req.log, d.key),
    ])
    return { key: d.key, name: processName(d), version: d.version, deployedAt: dep.deploymentTime, running: running.total, managers,
      hasSpec: byTag(doc, NS.spec, 'spec').length > 0, health }
```

- [ ] **Step 4: Run them.** `cd app && npm test`. Expected: PASS.

- [ ] **Step 5: Commit.** `git add app/server && git commit -m "feat(admin): report dead-letter jobs, the oldest review task and the spec per process"`

### Task 13: Designed processes on a clean deployment

**Files:**
- Modify: `scripts/e2e-sach.sh`, `scripts/wording-guard.mjs`

**Interfaces:**
- Consumes: every builder route, `app/examples/specs/*.json`, the E0 wording guard in this script.
- Produces: the first run of the omission shapes on Flowable, and the dead-letter call the guide may then quote.

**Agent:** `worker-opus`, first run of new shapes; failures need engine-level debugging.

- [ ] **Step 1: Add the catalog to the wording guard**

`scripts/wording-guard.mjs`: `const ADMIN_PATHS = ['/admin/processes', '/admin/builder/catalog']`, and delete the comment above it.

- [ ] **Step 2: Add the scenarios**

In `scripts/e2e-sach.sh`, before `# --- 8. The ledger.`:

```bash
# --- 7b. Processes made with the designer's routes: no XML from the browser, run on Flowable to a paper.
GW=http://localhost:9080
svc=$(curl -s $KC/realms/dxos/protocol/openid-connect/token -d grant_type=client_credentials -d client_id=dxos-bff \
  --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
SPECS=app/examples/specs
design() { # spec-file: deploys over the version now live, so the script stays safe to rerun
  local base; base=$(call admin GET "/admin/builder/spec/$(jq -r .key "$1")" | jq '.version // null')
  call admin POST /admin/builder/deploy "$(jq -c --argjson b "$base" '{spec: ., baseVersion: $b}' "$1")"
}
def_of() { call "$1" GET /processes | jq -r --arg k "$2" '.[] | select(.key==$k) | .id'; }
docs_of() { call "$1" GET /documents | jq length; }

check "designer: the catalog offers the staff source with its approver column" nhom_truong_don_vi "$(call admin GET /admin/builder/catalog | jq -r '.sources[] | select(.view=="can_bo") | .cot_nhom_duyet[0]')"
check "designer: the minimal spec previews with no error" 0 "$(call admin POST /admin/builder/preview "$(jq -c '{spec: .}' $SPECS/minimal.json)" | jq '.errors | length')"
check "designer: the minimal spec deploys" de-nghi-toi-gian "$(design $SPECS/minimal.json | jq -r .key)"
check "designer: a stale base version answers 409" 409 "$(status admin POST /admin/builder/deploy "$(jq -c '{spec: ., baseVersion: 0}' $SPECS/minimal.json)")"
check "designer: the deployed process opens in the form" null "$(call admin GET /admin/builder/spec/de-nghi-toi-gian | jq -r .viewOnlyReason)"
check "designer: the admin list says it has a spec" true "$(call admin GET /admin/processes | jq -r '.[] | select(.key=="de-nghi-toi-gian") | .hasSpec')"

# Minimal: form, one approver, paper; a supplement round returns to screening, since there is no lookup step.
title4="Đề nghị tối giản ($run)"
d4=$(def_of nv.minh de-nghi-toi-gian)
before4=$(docs_of nv.minh)
pi4=$(call nv.minh POST /requests "$(jq -nc --arg p "$d4" --arg t "$title4" '{processId:$p, values:{title:$t}}')" | jq -r .process_instance_id)
present "designer, minimal: the request is started" "$pi4"
check "designer, minimal: screened with no rule and no AI" hop-le "$(wait_verdict nv.minh "$pi4")"
t4=$(wait_task admin "$title4")
present "designer, minimal: ban-giam-doc gets the task" "$t4"
check "designer, minimal: asks for a supplement" 200 "$(status admin POST "/tasks/$t4" '{"values":{"decision":"bo-sung","comment":"Ghi rõ hơn"}}')"
supplement_of() { call nv.minh GET /requests | jq -r --arg pi "$pi4" '.[] | select(.process_instance_id==$pi) | .taskId // empty'; }
s4=$(poll supplement_of)
present "designer, minimal: the requester gets the supplement" "$s4"
check "designer, minimal: resubmits" 200 "$(status nv.minh POST "/tasks/$s4" "$(jq -nc --arg t "$title4" '{values:{title:$t}}')")"
next_task() { local id; id=$(task_titled admin "$title4"); [ "$id" != "$t4" ] && echo "$id"; }
t4b=$(poll next_task)
present "designer, minimal: back at the approver after screening" "$t4b"
check "designer, minimal: approves" 200 "$(status admin POST "/tasks/$t4b" '{"values":{"decision":"duyet"}}')"
present "designer, minimal: a paper is issued" "$(newest_doc nv.minh "$before4")"

# Company shape: the staff member's unit head, or Ban Giám đốc for a person not in the staff list.
check "designer: the company spec deploys" de-nghi-cong-ty "$(design $SPECS/company.json | jq -r .key)"
title5="Đề nghị công ty ($run)"
d5=$(def_of nv.minh de-nghi-cong-ty)
before5=$(docs_of nv.minh)
pi5=$(call nv.minh POST /requests "$(jq -nc --arg p "$d5" --arg t "$title5" '{processId:$p, values:{title:$t, muc1:1000}}')" | jq -r .process_instance_id)
t5=$(wait_task tp.hung "$title5")
present "designer, company: the head of the unit gets the task" "$t5"
check "designer, company: the head approves" 200 "$(status tp.hung POST "/tasks/$t5" '{"values":{"decision":"duyet"}}')"
present "designer, company: approved by the head is enough for a paper" "$(newest_doc nv.minh "$before5")"
title6="Đề nghị người ngoài danh sách ($run)"
before6=$(docs_of admin)
pi6=$(call admin POST /requests "$(jq -nc --arg p "$d5" --arg t "$title6" '{processId:$p, values:{title:$t, muc1:1000}}')" | jq -r .process_instance_id)
check "designer, company: not in the staff list reads khong-du-dieu-kien" khong-du-dieu-kien "$(wait_verdict admin "$pi6")"
t6=$(wait_task admin "$title6")
present "designer, company: not in the staff list goes to ban-giam-doc" "$t6"
check "designer, company: ban-giam-doc approves with a note" 200 "$(status admin POST "/tasks/$t6" '{"values":{"decision":"duyet","exceptionNote":"Gửi thay"}}')"
present "designer, company: the exception issues a paper" "$(newest_doc admin "$before6")"

# Try-out: typed values, own record, nothing left on the platform, and a personal source never read by a typed key.
try5() { jq -c --argjson rest "$1" '{spec: .} + $rest' $SPECS/company.json; }
values5='{"title":"x","muc1":1}'
check "try: typed found goes to the head" buoc1Review "$(call admin POST /admin/builder/try "$(try5 "{\"values\":$values5,\"looked\":{\"cb_found\":true,\"cb_nhom_truong_don_vi\":\"tp-x\"}}")" | jq -r '.steps[0].id')"
check "try: my own record (none) goes to ban-giam-doc" buoc2Review "$(call admin POST /admin/builder/try "$(try5 "{\"values\":$values5,\"looked\":{},\"useOwnRecord\":true}")" | jq -r '.steps[0].id')"
check "try: a personal source is not read by a typed key" 400 "$(status admin POST /admin/builder/try "$(try5 "{\"values\":$values5,\"looked\":{},\"readKeys\":{\"cb\":\"nv.minh\"}}")")"
check "try: no draft table stays behind" 0 "$(curl -s -H "Authorization: Bearer $svc" "$GW/workflow-dmn/dmn-repository/deployments?nameLike=nhap%25&size=100" | jq .total)"

# A source unregistered under a running process: three failed lookups, one dead-letter job, the list says so, and moving
# the job back after restoring the source lets the request go on. About 3 minutes: the worker retries a minute apart.
restore_source() { sql "UPDATE api.nguon_du_lieu SET view='can_bo' WHERE view='can_bo_tam'" >/dev/null; }
trap restore_source EXIT
sql "UPDATE api.nguon_du_lieu SET view='can_bo_tam' WHERE view='can_bo'" >/dev/null
title7="Đề nghị khi mất nguồn ($run)"
pi7=$(call nv.minh POST /requests "$(jq -nc --arg p "$d5" --arg t "$title7" '{processId:$p, values:{title:$t, muc1:1}}')" | jq -r .process_instance_id)
# The wait outlives an access token, so each try signs in again.
dead_letters() { local n; tokens[admin]=$(token quan.tri); n=$(call admin GET /admin/processes | jq '.[] | select(.key=="de-nghi-cong-ty") | .health.deadLetters'); [ "${n:-0}" -gt 0 ] 2>/dev/null && echo "$n"; }
present "dead letter: the admin list marks the process" "$(POLL_TRIES=100 poll dead_letters)"
restore_source
tokens[admin]=$(token quan.tri); tokens[tp.hung]=$(token tp.hung)
svc=$(curl -s $KC/realms/dxos/protocol/openid-connect/token -d grant_type=client_credentials -d client_id=dxos-bff --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
job=$(curl -s -H "Authorization: Bearer $svc" "$GW/workflow/management/deadletter-jobs?processInstanceId=$pi7" | jq -r '.data[0].id // empty')
present "dead letter: the job is found by its instance" "$job"
check "dead letter: the job moves back" 204 "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $svc" -H 'Content-Type: application/json' -d '{"action":"move"}' "$GW/workflow/management/deadletter-jobs/$job")"
present "dead letter: the request reaches the head of the unit" "$(wait_task tp.hung "$title7")"
trap - EXIT
```

- [ ] **Step 3: Run on a clean stack**

The script refuses a demo stack, and the ports are shared, so the demo stack stops first. Its volumes stay.

```bash
COMPOSE_PROJECT_NAME=dxose2e docker compose stop
export COMPOSE_PROJECT_NAME=dxossach DEMO_DATA=false KEYCLOAK_REALM_FILE=./platform/keycloak/realm-sach.json ORG_NAME='Công ty Cổ phần Ánh Dương'
docker compose up -d --build
scripts/e2e-sach.sh
```

Expected: `All checks passed`. If `move` is not what Flowable 7.1 accepts for an external-worker job, find the working call against this stack and change the script: the guide in Task 14 quotes whatever passed. A failed minimal or company scenario is fixed in the builder, not in the spec file.

- [ ] **Step 4: Put the stacks back**

```bash
docker compose down -v
unset DEMO_DATA KEYCLOAK_REALM_FILE ORG_NAME
export COMPOSE_PROJECT_NAME=dxose2e
docker compose up -d
```

- [ ] **Step 5: Commit.** `git add scripts && git commit -m "test(e2e): designed processes run to a paper on a clean deployment, and a dead-letter job moved back"`

### Task 14: Documentation

**Files:**
- Modify: `CHANGELOG.md`, `README.md`, `docs/guides/them-quy-trinh.md`, `docs/guides/dung-cho-to-chuc.md`, `docs/architecture.md`, `docs/superpowers/specs/2026-10-30-nang-cap-da-quy-trinh-design.md`, `docs/superpowers/specs/2026-10-30-da-quy-trinh-design.md`

**Interfaces:**
- Consumes: the dead-letter call as Task 13 ran it.
- Produces: nothing in code. "Designer first" in `them-quy-trinh.md` and the screens in `README.md` are E2's, once the screens exist.

**Agent:** `worker-sonnet`, exact text given.

- [ ] **Step 1: Write the text**

`CHANGELOG.md`, `## [Unreleased]`, under `### Added`:

```markdown
- Phần E1, nền của trình thiết kế quy trình: `ProcessSpec` kiểm tra bằng schema theo từng bước, bộ sinh BPMN/DMN, ba quy trình đóng sẵn sinh lại từ `app/processes/specs/` với prompt giữ nguyên từng byte; các route `/api/admin/builder/{catalog,spec,preview,try,deploy}`; danh sách quy trình báo bước tự động bị kẹt và bước duyệt chờ quá 3 ngày.
```

and under `### Changed`:

```markdown
- Gửi đề nghị trên phiên bản không còn mới nhất trả 409; biểu mẫu tự nạp bản mới và giữ các mục còn dùng được.
- Bộ kiểm tra BPMN từ chối trường trùng từ khóa JUEL, trường `decision`, `comment`, `exceptionNote` trên biểu mẫu của người gửi, `flowable:assignee` khác `${initiator}`, tên tệp và khóa DMN bắt đầu bằng `nhap_`. Quy trình đã triển khai không bị ảnh hưởng.
```

`docs/guides/them-quy-trinh.md`:
- Lines 46 and 99: `toTrinh_dieuKien` becomes `duyetToTrinh_dieuKien`, `toTrinh_capDuyet` becomes `duyetToTrinh_capDuyet`.
- In `## Bộ kiểm tra từ chối gì` add:

```markdown
- Trường có tên là từ khóa JUEL (`le`, `ne`, `eq`, `lt`, `gt`, `ge`, `div`, `mod`, `and`, `or`, `not`, `empty`, `null`, `true`, `false`, `instanceof`); `decision`, `comment`, `exceptionNote` trên biểu mẫu bắt đầu hoặc bước bổ sung của người gửi.
- `flowable:assignee` khác `${initiator}`. Tên tệp hoặc khóa DMN bắt đầu bằng `nhap_`: tên này dành cho bản chạy thử.
```

- Add before `## Khi không thấy như mong đợi`:

````markdown
## Tệp sinh từ bản thiết kế

Tệp do bộ sinh viết mang bản thiết kế trong `process/extensionElements/dxos:spec`. Khi tải lên, hệ thống dựng lại từ bản thiết kế đó: nếu BPMN không trùng từng byte hoặc DMN khác, quy trình vẫn được triển khai nhưng bỏ bản thiết kế và báo lý do, nên sửa tay rồi tải lên thì quy trình chỉ xem được trong trình thiết kế.

Có thể gửi thẳng một bản thiết kế, không cần XML:

```bash
token=$(curl -s http://localhost:8080/realms/dxos/protocol/openid-connect/token -d grant_type=password -d client_id=dxos-web -d username=quan.tri --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
jq -c '{spec: ., baseVersion: null}' app/examples/specs/minimal.json | curl -s -H "Authorization: Bearer $token" -H 'Content-Type: application/json' --data-binary @- http://localhost:8000/api/admin/builder/deploy | jq .
```

`baseVersion` là phiên bản đang sửa, `null` khi tạo mới; lệch phiên bản trả 409 kèm phiên bản mới hơn.

## Hồ sơ dừng ở bước tự động

Trang Quản lý quy trình báo "bước tự động bị kẹt" khi bước tra dữ liệu lỗi hết số lần thử, thường do nguồn dữ liệu bị bỏ đăng ký. Khôi phục nguồn, rồi đưa bước đó chạy lại bằng service token qua cổng:

```bash
curl -s -H "Authorization: Bearer $svc" "http://localhost:9080/workflow/management/deadletter-jobs?processInstanceId=<mã hồ sơ>" | jq -r '.data[0].id'
curl -s -X POST -H "Authorization: Bearer $svc" -H 'Content-Type: application/json' -d '{"action":"move"}' "http://localhost:9080/workflow/management/deadletter-jobs/<mã công việc>"
```
````

If Task 13 had to change the second call, write the call it ended with.

`docs/guides/dung-cho-to-chuc.md`: in the description of Step 7 add that a designed process needs a role with a `vai_tro` row to be offered (§7.1); in `## Giới hạn hiện tại` add:

```markdown
- **Không kiểm tra vai trò có người giữ hay chưa.** Trang Quản lý quy trình báo bước duyệt chờ quá 3 ngày để phát hiện việc này.
- **Vượt định mức cần vai trò `ban-giam-doc`** với mọi quy trình ghi sổ ngân sách, dù tổ chức đặt nhãn khác cho vai trò đó.
```

`README.md`, in the limits E0 opened (§13), add items 3, 4, 8 and 12 of the spec's §13 in one line each, in Vietnamese, as written there.

`docs/architecture.md`, after the paragraph `**Kiểm tra và ghim.**` (line 121):

```markdown
**Bản thiết kế → BPMN.** `normalizeSpec` (`app/server/spec-normalize.js`, không import gì để biểu mẫu dùng chung) điền mã, `validateSpec` (`app/server/spec.js`) báo lỗi theo bước và mục, `build` (`app/server/builder.js`) sinh BPMN và DMN thuần, không đọc nhãn trong sổ nguồn. BPMN luôn quyết định lúc chạy; `dxos:spec` chỉ là thứ biểu mẫu mở ra. Mọi đường triển khai vẫn qua `deployPackage`.
```

`docs/superpowers/specs/2026-10-30-nang-cap-da-quy-trinh-design.md`: under `## 8.` and in item 1 of `## 13.` add `Xem thiết kế chốt: [Phần E](2026-11-01-trinh-thiet-ke-quy-trinh-design.md); không dùng DI, sơ đồ vẽ bằng SVG từ `flowGraph`.`

`docs/superpowers/specs/2026-10-30-da-quy-trinh-design.md`, §5.6 under the flow of `duyet-to-trinh`, replace the two `issue-document:` lines:

```
issue-document: issued = false, mọi lý do → về bước duyệt cuối (Ban Giám đốc); không chạy lại ai-screen
```

- [ ] **Step 2: Check the files**

Run: `reuse lint` if installed, then `grep -rn "toTrinh_\|xacNhanSV_\|deCuong_" docs/guides README.md`
Expected: no match in the guides or the README.

- [ ] **Step 3: Commit.** `git add CHANGELOG.md README.md docs && git commit -m "docs: spec, builder and designer routes"`

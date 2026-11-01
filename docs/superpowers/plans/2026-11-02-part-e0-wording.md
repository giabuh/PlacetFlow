# Part E0 — wording and catalog per organization Implementation Plan
> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
<!-- SPDX-License-Identifier: Apache-2.0 -->

**Goal:** A company on a clean deployment sees no school wording in the interface, API answers, papers or catalog, works out of the box with standard words, and can change its name and 10 common words on a settings screen; the demo stays byte-identical in everything the AI reads.

**Architecture:** School rows move from the base migrations to `app/sql/demo/`. A one-row table `api.cau_hinh` holds the name, 10 words and the national-header switch, read by one cached `loadConfig(gw, svc)` in the BFF and by one `shallowRef` in the browser. `issue` reads it uncached and seals the name in the ledger. A prompt pin taken before any change proves no E0 edit touches what the model reads. A wording guard on a clean stack is the check that the wording stays clean.

**Tech Stack:** Node 22 ESM, Fastify BFF, Vue 3 with a mock app and parity tests, `node:test`, PostgreSQL 17 + PostgREST, Flowable 7.1, Keycloak 26.0, `pdf-lib`, `pdfjs-dist`.

**Spec:** [docs/superpowers/specs/2026-11-01-trinh-thiet-ke-quy-trinh-design.md](../specs/2026-11-01-trinh-thiet-ke-quy-trinh-design.md) §2, §4, §5, §6.8 "Prompt pin", §8, §10, §11, §12, §13, §14. Line numbers below are of commit `1c770c2`; an earlier task may have moved them, so match on the old text, which is unique.

## Global Constraints

- Code style: ESM, 2 spaces, no semicolons, comments explain why. User-visible text is Vietnamese. Code blocks in this plan are compacted: when writing them, put one blank line between top-level functions, tests and SQL statements.
- Every new source file starts with an `SPDX-License-Identifier: Apache-2.0` line; `.txt` and `.properties` too, since `REUSE.toml` covers only json and csv and CI runs `reuse`.
- Commit messages are one line, no body, never a `Co-Authored-By` trailer.
- Frozen: nothing edits `app/server/screening.js`, `app/eval/screening*.json`, `app/eval/screening.js`, `app/eval/report.js`, the `app/processes/*` files, or `app/eval/results/*`. `app/eval` gains only the pin files of Task 1.
- `api.documents` and `api.document_events` rows are never edited; ledger defaults at `003:136,147,225,312,317` stay.
- Clean deployment after E0: exactly 3 roles, 2 sources, 2 templates. Roles `nhan-vien`, `ban-giam-doc`, `quan-tri-quy-trinh`. Sources `can_bo`, `dinh_muc_con_lai`. Templates `phieu-xac-nhan-chung`, `phieu-phe-duyet`.
- Demo after E0: the 5 source rows and 11 role rows read as today; pinned md5 of `cot`: `can_bo` 7a0657b083018545f9d42a4f19bbc319, `dinh_muc_con_lai` efca82d983b25cb325d78ef369465a8d, `han_muc_giay` 9e6eaa187cb5abd9ae1307843e2fd86f, `hoc_phan` 4ee10cbc5dbbb2b80efb137a3d3630dc, `students` 40cdab43f195a2d7629110bb76831844.
- Names kept for E1 and E2: `app/server/terms.js`, `app/web/src/terms.js`, `t`, `T`, `loadConfig(gw, svc)`, `availableTemplates`, `templateLabel`, `api.cau_hinh`, `GET /api/config`, `PUT /api/admin/config`, `running`, `settings: 'cai-dat'`, `pages()`.
- Terms: keys `hoSo` hồ sơ, `deNghi` đề nghị, `vanBan` văn bản, `quyTrinh` quy trình, `nguoiGui` người gửi, `nguoiDuyet` người duyệt, `nguoiNhan` người nhận, `donVi` đơn vị, `phongBan` phòng ban, `hopViec` hộp việc.
- Term: 1 to 40 characters, no control characters, no `<` `>`; blank means the default. Name: 1 to 100 characters after trimming, NFC, no control characters, no `"` `$` `` ` `` `\`. `orgName: null` clears the stored name.
- Words do not apply to `screening.js`, AI prompts, model output, `validate.js`, `ownership.js`, `deploy.js` or the public `verify.js`.
- `loadConfig`: cached 30 seconds, cleared by PUT, on a read failure last value or defaults and a warning; it never fails a route. `issue` reads uncached.
- `renderRecord`: name on at most 2 centered lines at y 725 and 708, size 13, lowered to 10 pt before anything else.
- Default words reproduce today's text exactly; the only intended visible changes on the demo are those of Task 3, the "người gửi" rows of Task 6, the organization's name in the shell, and the settings entry for `ban-giam-doc`.
- The running stack is the compose project `dxose2e`: `export COMPOSE_PROJECT_NAME=dxose2e` from the repo root; `.env` has `COMPOSE_FILE`, `LLM_PROVIDER=anthropic`, `ANTHROPIC_MODEL=claude-haiku-5-5`. App 8000, Keycloak 8080, gateway 9080.
- Unit tests: `cd app && npm test` (in a new git worktree run `npm ci` in `app/` first). SQL tests: `./scripts/test-sql-local.sh` (throwaway container, does not touch the stack).
- Browser checks: Playwright is not a project dependency. Keep in the scratchpad a `patch.cjs`: `const { chromium } = require('playwright'); const launch = chromium.launch.bind(chromium); chromium.launch = (o = {}) => launch({ ...o, executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell' })`. Run a script with `NODE_PATH=~/.npm/_npx/e41f203b7505f1fb/node_modules node --require <scratch>/patch.cjs <script> [args]`. For `web/dev/shots.mjs`, first start `cd app && node_modules/.bin/vite --mode mock` in the background and stop it afterwards.

## Review Focus

- An organization that imported its own label for a seeded role ("Hội đồng quản trị" for `ban-giam-doc`) before upgrading: its row has no marker yet, and the upgrade must keep the label. Pinned in Task 2 (`test-sql-local.sh`, "a label changed before the markers existed").
- A name or word pasted in decomposed form (NFD) or holding characters the paper's font lacks or that reorder text (emoji, CJK, bidi override, zero-width, lone surrogate): stored as NFC or refused, and a paper with font-less characters still renders rather than failing every issue. Pinned in Task 4 (`terms.test.js`, `documents.test.js`).
- A stored row someone edited by hand (`thuat_ngu` holding a number, an unknown key or a blank word, `ten_to_chuc` blank): every route still answers with defaults for what is unusable. Pinned in Task 4 (`terms.test.js`).
- The longest name and words the settings screen accepts, with no spaces, at 390 px on every screen: no sideways scroll. Pinned in Task 6 (`shots.mjs long`, mock `?long=1`).
- `/api/config` that never answers at start: the app still mounts on default words instead of a blank page. Pinned in Task 6 (`terms.test.js`, `startupConfig`).

## Parallel rounds

| Round | Tasks | Why this way |
|---|---|---|
| 1 | Task 1 | Must run before any E0 change; reads the running stack |
| 2 | Task 2 | Touches `index.js`, `parity.test.js` |
| 3 | Task 3 | Touches `index.js`, `documents.js`, screens |
| 4 | Task 4 | Touches `index.js`, `documents.js`, `issuing.js`, fixtures |
| 5 | Task 5, Task 6 | Disjoint: Task 5 is `app/server/*` and `web/dev/fixtures.js`; Task 6 is `app/web/src/*`, `app/web/*.html`, `web/dev/shots.mjs`, `scripts/e2e-ui.mjs`. Separate worktrees, neither needs the stack |
| 6 | Task 7 | Needs `terms.js` and `nav.js` of Task 6 |
| 7 | Task 8 | Needs the single running stack, with all code in |
| 8 | Task 9 | Needs the single running stack; droppable |
| 9 | Task 10 | Docs; states whether Task 9 shipped |

---

### Task 1: Prompt pin

**Files:**
- Create: `app/eval/prompt-pin.js`, `app/eval/record-prompt-pin.js`, `app/eval/prompt-inputs.json`, `app/eval/prompt-freeze.json`
- Test: `app/server/prompt-freeze.test.js` (in `server/` because the `npm test` glob does not reach `eval/`; `eval-report.test.js` set the precedent)
**Interfaces:**
- Consumes: `reviewContent({ objects, vars, formProps, sources }, { chat, readAttachment })` of `app/server/screening.js`; `normalizeCase`, `applyOverrides` of `app/eval/report.js`.
- Produces: `pinOf({ objects, formProps, vars, sources, attachment }) -> Promise<{ sha256 } | { sha256: null, flag, reason }>`, `FIXTURE_KEY`. `prompt-inputs.json`: `{ sources: { <view>: { nhan, phong_ban, cot } }, cases: { <id>: { looked: { <variable>: value }, attachment?: { text } | { unreadable } } } }`. `prompt-freeze.json`: `{ <id>: { sha256 } | { sha256: null, flag, reason } }`.
**Agent:** `worker-sonnet` (exact code given and already run against the stack: 134 cases, 13 guards, offline 134/134 equal).

- [ ] **Step 1: Confirm the running stack is this code**
Run from the repo root:
```bash
export COMPOSE_PROJECT_NAME=dxose2e
git status --short app scripts platform   # expected: empty
F="server/screening.js server/linked.js eval/screening-cases.json eval/screening-holdout.json processes/xac-nhan-sinh-vien.bpmn20.xml processes/duyet-de-cuong.bpmn20.xml processes/duyet-to-trinh.bpmn20.xml"
diff <(docker compose exec -T app sha256sum $F) <(cd app && sha256sum $F) && echo SAME
```
Expected: `SAME`. Anything else: stop and report; a pin of other code proves nothing.

- [ ] **Step 2: Write the failing test**
`app/server/prompt-freeze.test.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// The prompt pin (spec §6.8): for fixed inputs, what the model reads is byte-identical to what it read when the eval
// figures were measured. It proves nothing about live ledger values, which vary today.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml, byTag, NS, dataObjects } from './definition.js'
import { toVariables } from './forms.js'
import { SOURCES } from './test-sources.js'
import { normalizeCase } from '../eval/report.js'
import { pinOf, FIXTURE_KEY } from '../eval/prompt-pin.js'
const evalJson = (name) => JSON.parse(readFileSync(new URL(`../eval/${name}`, import.meta.url), 'utf8'))
const inputs = evalJson('prompt-inputs.json')
const freeze = evalJson('prompt-freeze.json')
const cases = ['screening-cases.json', 'screening-holdout.json'].flatMap(evalJson).map(normalizeCase)
// The start form as Flowable's form-data gives it: name, type and enum values are all the prompt takes from it.
function definitionOf(key) {
  const doc = parseXml(readFileSync(new URL(`../processes/${key}.bpmn20.xml`, import.meta.url), 'utf8'))
  const formProps = byTag(byTag(doc, NS.bpmn, 'startEvent')[0], NS.flowable, 'formProperty').map((p) => ({
    id: p.getAttribute('id'), name: p.getAttribute('name'), type: p.getAttribute('type') || 'string',
    writable: p.getAttribute('writable') !== 'false', required: p.getAttribute('required') === 'true',
    enumValues: byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id'), name: v.getAttribute('name') })),
  }))
  return { objects: dataObjects(doc), formProps }
}
test('the pin covers every eval case, 13 of them stopping at a deterministic guard', () => {
  assert.equal(cases.length, 134)
  assert.deepEqual(Object.keys(freeze).sort(), cases.map((c) => c.id).sort())
  assert.equal(Object.values(freeze).filter((f) => f.sha256 === null).length, 13)
})
test('what the model reads is what it read when the figures were measured', async () => {
  for (const c of cases) {
    const { objects, formProps } = definitionOf(c.process)
    const recorded = inputs.cases[c.id]
    const values = c.fixture ? { ...c.values, attachment: FIXTURE_KEY } : c.values
    const form = [...toVariables(formProps, values), { name: 'initiator', type: 'string', value: c.initiator }]
    const vars = { ...objects, ...Object.fromEntries(form.map((v) => [v.name, v.value])), ...recorded.looked }
    const got = await pinOf({ objects, formProps, vars, sources: inputs.sources, attachment: recorded.attachment })
    assert.deepEqual(got, freeze[c.id], `case ${c.id}: the prompt changed; the eval figures no longer apply`)
  }
})
test('the sources in the pin are the demo copy the tests use', () => {
  const pick = ({ nhan, phong_ban, cot }) => ({ nhan, phong_ban, cot })
  for (const [view, source] of Object.entries(inputs.sources)) assert.deepEqual(source, pick(SOURCES[view]), view)
})
```

- [ ] **Step 3: Run it and see it fail**
Run: `cd app && node --test server/prompt-freeze.test.js`. Expected: FAIL, `ENOENT` for `prompt-inputs.json`.

- [ ] **Step 4: Write the pin function and the recorder**
`app/eval/prompt-pin.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// The prompt pin (spec §6.8): what reviewContent would send the model for fixed inputs, without calling a model.
import { createHash } from 'node:crypto'
import { reviewContent } from '../server/screening.js'
// Same well-formed key as eval/screening.js: the case's fixture stands behind it.
export const FIXTURE_KEY = '00000000-0000-4000-8000-000000000000/tep.pdf'
// A case that stops at a deterministic guard never reaches the model: its flag and reason are what is pinned.
export async function pinOf({ objects, formProps, vars, sources, attachment }) {
  let messages = null
  const chat = async (m) => {
    messages = m
    return { tool_calls: [{ function: { name: 'submit_review', arguments: JSON.stringify({ flag: false, reason: 'pin' }) } }] }
  }
  const out = await reviewContent({ objects, vars, formProps, sources }, { chat, readAttachment: async () => attachment })
  if (messages) return { sha256: createHash('sha256').update(JSON.stringify(messages)).digest('hex') }
  return { sha256: null, flag: out.flag, reason: out.reason }
}
```
`app/eval/record-prompt-pin.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// One-off, read-only: records the prompt pin from the running demo stack, with the real lookups and real PDF extraction.
// No process is started and no model is called. Prints { inputs, freeze } as JSON to stdout. It was run once, at the commit
// before part E0, and is kept to show how the pin was made; running it again later would pin later code.
import { readFileSync } from 'node:fs'
import { gw, bffToken } from '../server/platform.js'
import { definitionConfig } from '../server/definition.js'
import { toVariables } from '../server/forms.js'
import { runLookups, loadSources } from '../server/lookup.js'
import { readAttachment } from '../server/pdftext.js'
import { textToPdf } from './make-pdf.js'
import { normalizeCase, applyOverrides } from './report.js'
import { pinOf, FIXTURE_KEY } from './prompt-pin.js'
const svc = await bffToken()
const sources = await loadSources(gw, svc)
const definitions = new Map()
async function definitionOf(key) {
  if (!definitions.has(key)) {
    const { data } = await gw(svc, `/workflow/repository/process-definitions?key=${encodeURIComponent(key)}&latest=true`)
    if (!data[0]) throw new Error(`process ${key} is not deployed`)
    const { formProperties } = await gw(svc, `/workflow/form/form-data?processDefinitionId=${encodeURIComponent(data[0].id)}`)
    definitions.set(key, { config: await definitionConfig(gw, svc, data[0].id), props: formProperties })
  }
  return definitions.get(key)
}
const cases = {}
const freeze = {}
for (const file of ['screening-cases.json', 'screening-holdout.json']) {
  for (const raw of JSON.parse(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8'))) {
    const c = normalizeCase(raw)
    const def = await definitionOf(c.process)
    let attachment
    if (c.fixture) {
      const bytes = readFileSync(new URL(`./fixtures/${c.fixture}`, import.meta.url))
      const body = c.fixtureAs === 'raw' ? bytes : await textToPdf(bytes.toString('utf8'))
      attachment = await readAttachment(FIXTURE_KEY, { getFile: async () => new Response(body) })
    }
    const values = c.fixture ? { ...c.values, attachment: FIXTURE_KEY } : c.values
    const form = [...toVariables(def.props, values), { name: 'initiator', type: 'string', value: c.initiator }]
    const base = { ...def.config, ...Object.fromEntries(form.map((v) => [v.name, v.value])) }
    const looked = Object.fromEntries(applyOverrides(await runLookups(gw, svc, base, sources), c.lookupOverrides).map((v) => [v.name, v.value]))
    cases[c.id] = { looked, ...(attachment && { attachment }) }
    freeze[c.id] = await pinOf({ objects: def.config, formProps: def.props, vars: { ...base, ...looked }, sources, attachment })
  }
}
const registry = Object.fromEntries(Object.entries(sources).map(([view, s]) => [view, { nhan: s.nhan, phong_ban: s.phong_ban, cot: s.cot }]))
process.stdout.write(JSON.stringify({ inputs: { sources: registry, cases }, freeze }))
```

- [ ] **Step 5: Record on the stack**
The image holds neither file yet, so copy them in for this one run. Takes about 30 seconds.
```bash
export COMPOSE_PROJECT_NAME=dxose2e
docker compose cp app/eval/prompt-pin.js app:/app/eval/prompt-pin.js
docker compose cp app/eval/record-prompt-pin.js app:/app/eval/record-prompt-pin.js
OUT=$(mktemp)
docker compose exec -T app node eval/record-prompt-pin.js > "$OUT"
docker compose exec -T -u root app rm eval/prompt-pin.js eval/record-prompt-pin.js
node -e "
const fs = require('fs')
const { inputs, freeze } = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'))
fs.writeFileSync('app/eval/prompt-inputs.json', JSON.stringify(inputs, null, 1) + '\n')
fs.writeFileSync('app/eval/prompt-freeze.json', JSON.stringify(freeze, null, 1) + '\n')" "$OUT"
rm "$OUT"
```

- [ ] **Step 6: Run the test and see it pass, then see it fail loudly**
Run: `cd app && node --test server/prompt-freeze.test.js`. Expected: 3 tests pass. If "the sources in the pin" fails, stop and report; do not change `test-sources.js` here.
Prove it bites: `sed -i 's/name="Số tiền (đồng)"/name="Số tiền"/' app/processes/duyet-to-trinh.bpmn20.xml`, rerun, expect FAIL naming a `tt-` case; then `git checkout app/processes/duyet-to-trinh.bpmn20.xml`, rerun: pass.

- [ ] **Step 7: Commit**: `git add app/eval/prompt-pin.js app/eval/record-prompt-pin.js app/eval/prompt-inputs.json app/eval/prompt-freeze.json app/server/prompt-freeze.test.js`, then `git commit -m "test(eval): pin what the model reads, before any change of part E0"`

---

### Task 2: SQL split, label markers, own-source folder

**Files:**
- Create: `app/sql/demo/002_vai_tro_truong.sql`, `app/sql/demo/003_nguon_truong.sql`, `app/sql/migrate.sh`
- Modify: `app/sql/004_lien_thong.sql`, `app/sql/005_vai_tro.sql`, `app/compose.yml:14`, `.gitignore`, `app/server/index.js:116,733`, `app/server/test-sources.js`
- Test: `app/sql/tests/004_lien_thong_test.sql`, `app/sql/tests/005_vai_tro_test.sql`, `app/sql/tests-sach/001_sach_test.sql`, `scripts/test-sql-local.sh`, `app/server/workflow.test.js:76`, `app/web/dev/parity.test.js:137`, `app/server/example.test.js:6,21`
**Interfaces:**
- Produces: columns `api.vai_tro.ten_mau`, `.phong_ban_mau`, `api.nguon_du_lieu.nhan_mau`, `.phong_ban_mau`; `BASE_SOURCES` in `app/server/test-sources.js` (`SOURCES` stays the demo copy); `/api/roles` answers only `ma, ten, phong_ban`; `sh app/sql/migrate.sh` with env `SQL_DIR` (default `/sql`), `DEMO_DATA`.
**Agent:** `worker-sonnet` (exact SQL and tests given, already run on a throwaway Postgres 17).

- [ ] **Step 1: Write the failing tests**
In `app/sql/tests-sach/001_sach_test.sql`, insert before the line `  ASSERT NOT EXISTS (SELECT 1 FROM dao_tao.sinh_vien), 'sinh_vien empty';`:
```sql
  -- Exactly what a company sees on a clean deployment (spec §4.1).
  ASSERT (SELECT array_agg(ma ORDER BY ma) FROM api.vai_tro) = ARRAY['ban-giam-doc', 'nhan-vien', 'quan-tri-quy-trinh'], '3 roles';
  ASSERT (SELECT array_agg(view ORDER BY view) FROM api.nguon_du_lieu) = ARRAY['can_bo', 'dinh_muc_con_lai'], '2 sources';
  ASSERT (SELECT nhan || '|' || phong_ban FROM api.nguon_du_lieu WHERE view = 'can_bo') = 'Hồ sơ nhân viên|Nhân sự';
  ASSERT (SELECT nhan || '|' || phong_ban FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai') = 'Định mức ngân sách còn lại|Tài chính';
  ASSERT (SELECT string_agg(n.view || '.' || c.key, ',') FROM api.nguon_du_lieu n, jsonb_each(n.cot) c WHERE c.value ? 'gia_tri') = 'can_bo.nhom_truong_don_vi', 'only the fallback code has a label';
  ASSERT (SELECT cot -> 'nhom_truong_don_vi' -> 'gia_tri' ->> 'ban-giam-doc' FROM api.nguon_du_lieu WHERE view = 'can_bo') = 'Ban Giám đốc';
  ASSERT NOT (SELECT cot ? 'so_to_trinh_7_ngay' OR cot ? 'to_trinh_7_ngay' FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai'), 'the 7-day columns count one school process only';
  ASSERT (SELECT cot ? 'bo_mon' FROM api.nguon_du_lieu WHERE view = 'can_bo'), 'bo_mon stays: duyet-de-cuong.dieu-kien.dmn reads cb_bo_mon';
  ASSERT NOT EXISTS (SELECT 1 FROM api.nguon_du_lieu WHERE (nhan || phong_ban || cot::text) ~* 'sinh viên|cán bộ|tờ trình|bộ môn|khoa|trưởng phòng'), 'no school word in the registry';
  ASSERT to_regclass('api.hoc_phan') IS NULL AND to_regclass('api.han_muc_giay') IS NULL, 'the demo views stay out';
```
In `app/sql/tests/004_lien_thong_test.sql`, insert after the line `  ASSERT (SELECT count(*) FROM api.nguon_du_lieu) = 5;`:
```sql
  -- The demo reads exactly as the eval measured (spec §4.1): these rows enter the prompt or the review card.
  ASSERT (SELECT string_agg(concat_ws('|', view, nhan, phong_ban, md5(cot::text)), E'\n' ORDER BY view) FROM api.nguon_du_lieu) = concat_ws(E'\n',
    'can_bo|Hồ sơ cán bộ|Phòng Tổ chức - Nhân sự|7a0657b083018545f9d42a4f19bbc319',
    'dinh_muc_con_lai|Định mức ngân sách còn lại|Phòng Kế hoạch - Tài chính|efca82d983b25cb325d78ef369465a8d',
    'han_muc_giay|Giấy xác nhận còn hiệu lực trong học kỳ|Sổ văn bản|9e6eaa187cb5abd9ae1307843e2fd86f',
    'hoc_phan|Danh mục học phần|Phòng Đào tạo|4ee10cbc5dbbb2b80efb137a3d3630dc',
    'students|Hồ sơ sinh viên|Phòng Đào tạo + Phòng CTSV|40cdab43f195a2d7629110bb76831844'), 'the demo registry is byte-identical';
```
In `app/sql/tests/005_vai_tro_test.sql`:
- Replace the comment on line 2 with:
  ```sql
  -- The role label registry on a demo database: 11 Keycloak roles with the text the interface shows, 3 of them from base and
  -- 8 from demo/002. Whether labels survive a rerun is tested in scripts/test-sql-local.sh, which can run the migrations.
  ```
- Delete the whole block from `-- Running the migration a second time` through `\endif` (it asserts the opposite of §4.2 and only ever ran on the backend that has the file).
- After `  ASSERT (SELECT count(*) FROM api.vai_tro) = 11, 'one row per realm role';` add:
  ```sql
  ASSERT NOT EXISTS (SELECT 1 FROM api.vai_tro WHERE ten_mau IS DISTINCT FROM ten OR phong_ban_mau IS DISTINCT FROM phong_ban), 'markers hold the seeded text';
  ```
In `scripts/test-sql-local.sh`:
After `  export PGHOST=$D PGPORT=55432 PGUSER=postgres PSQL=psql` add:
```bash
  # The real entrypoint of app-migrate, on a copy of the folder so that a to-chuc file can be added.
  COPY=$D/sql; cp -r app/sql "$COPY"
  migrate() { SQL_DIR=$COPY DEMO_DATA=false PGDATABASE=sach sh "$COPY/migrate.sh"; }
  to_chuc() { mkdir -p "$COPY/to-chuc"; cat > "$COPY/to-chuc/$1"; }
```
After `  export PGHOST=127.0.0.1 PGPORT=${ADDR##*:} PGUSER=postgres PSQL="docker exec -i $C psql -U postgres"` add:
```bash
  # The real entrypoint of app-migrate, on a copy of the folder so that a to-chuc file can be added.
  docker cp app/sql "$C:/sql" >/dev/null
  migrate() { docker exec -e DEMO_DATA=false -e PGUSER=postgres -e PGDATABASE=sach "$C" sh /sql/migrate.sh; }
  to_chuc() { docker exec -i "$C" sh -c "mkdir -p /sql/to-chuc && cat > /sql/to-chuc/$1"; }
```
Replace the 3 lines starting `# A role label an organization imported survives` with:
```bash
same() { [ "$2" = "$3" ] || { echo "$1: expected '$2', got '$3'" >&2; exit 1; }; }
q() { $P -d "$1" -Atc "$2"; }
# Labels survive a rerun when someone changed them, and follow the release when nobody did (spec §4.2). The cases: a role the
# organization added; a seeded label it changed; the same on a row from before the markers (the upgrade of a deployment that
# had already imported "Hội đồng quản trị"); a seeded label nobody changed, whose seed text has moved on.
q sach "INSERT INTO api.vai_tro (ma, ten) VALUES ('tp-giu-lai', 'Giữ lại')" >/dev/null
q sach "UPDATE api.vai_tro SET ten = 'Hội đồng quản trị' WHERE ma = 'ban-giam-doc'" >/dev/null
q sach "UPDATE api.vai_tro SET ten = 'Nhân sự công ty', ten_mau = NULL, phong_ban_mau = NULL WHERE ma = 'nhan-vien'" >/dev/null
q sach "UPDATE api.vai_tro SET ten = 'Tên cũ', ten_mau = 'Tên cũ' WHERE ma = 'quan-tri-quy-trinh'" >/dev/null
q sach "UPDATE api.nguon_du_lieu SET nhan = 'Nhãn riêng' WHERE view = 'can_bo'" >/dev/null
q sach "UPDATE api.nguon_du_lieu SET nhan = 'Nhãn cũ', nhan_mau = 'Nhãn cũ', cot = '{}' WHERE view = 'dinh_muc_con_lai'" >/dev/null
# The entrypoint, with no to-chuc folder as on a fresh clone: it must exit 0 or the app never starts.
migrate >/dev/null
same "a role added by the organization" 'Giữ lại' "$(q sach "SELECT ten FROM api.vai_tro WHERE ma = 'tp-giu-lai'")"
same "a changed label" 'Hội đồng quản trị' "$(q sach "SELECT ten FROM api.vai_tro WHERE ma = 'ban-giam-doc'")"
same "a label changed before the markers existed" 'Nhân sự công ty' "$(q sach "SELECT ten FROM api.vai_tro WHERE ma = 'nhan-vien'")"
same "an unchanged label follows the release" 'Quản trị quy trình (tải BPMN/DMN)' "$(q sach "SELECT ten FROM api.vai_tro WHERE ma = 'quan-tri-quy-trinh'")"
same "a changed source label" 'Nhãn riêng' "$(q sach "SELECT nhan FROM api.nguon_du_lieu WHERE view = 'can_bo'")"
same "an unchanged source label follows the release" 'Định mức ngân sách còn lại' "$(q sach "SELECT nhan FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai'")"
same "cot is always the code's" 5 "$(q sach "SELECT count(*) FROM api.nguon_du_lieu n, jsonb_each(n.cot) WHERE n.view = 'dinh_muc_con_lai'")"
# A demo database: demo/002 follows the same rule, demo/003 always rewrites the sources the prompt reads.
q postgres "UPDATE api.vai_tro SET ten = 'Tên cũ', ten_mau = 'Tên cũ' WHERE ma = 'tp-hcth'" >/dev/null
q postgres "UPDATE api.vai_tro SET ten = 'Trưởng phòng riêng' WHERE ma = 'tp-qtvt'" >/dev/null
q postgres "UPDATE api.nguon_du_lieu SET nhan = 'Sửa tay' WHERE view = 'students'" >/dev/null
for f in app/sql/*.sql app/sql/demo/*.sql; do $P < "$f" >/dev/null; done
same "demo/002 follows an unchanged label" 'Trưởng phòng Hành chính - Tổng hợp' "$(q postgres "SELECT ten FROM api.vai_tro WHERE ma = 'tp-hcth'")"
same "demo/002 keeps a changed label" 'Trưởng phòng riêng' "$(q postgres "SELECT ten FROM api.vai_tro WHERE ma = 'tp-qtvt'")"
same "demo/003 overwrites what the prompt reads" 'Hồ sơ sinh viên' "$(q postgres "SELECT nhan FROM api.nguon_du_lieu WHERE view = 'students'")"
# An organization's own source, written from the guide's template, loaded last on any deployment.
to_chuc 900_kho.sql <<'SQL'
CREATE OR REPLACE VIEW api.kho_rieng AS SELECT 'a'::text AS ma, 1 AS so_luong;
INSERT INTO api.nguon_du_lieu (view, nhan, phong_ban, cot) VALUES ('kho_rieng', 'Kho', 'Kho vận',
  '{"ma": {"nhan": "Mã", "kieu": "text", "thu_tu": 1}, "so_luong": {"nhan": "Số lượng", "kieu": "number", "thu_tu": 2}}')
ON CONFLICT (view) DO UPDATE SET cot = excluded.cot;
REVOKE ALL ON api.kho_rieng FROM app_user, anon;
GRANT SELECT ON api.kho_rieng TO app_service;
NOTIFY pgrst, 'reload schema';
SQL
migrate >/dev/null
same "the to-chuc folder is loaded" 3 "$(q sach "SELECT count(*) FROM api.nguon_du_lieu")"
same "app_user cannot read a to-chuc view" f "$(q sach "SELECT has_table_privilege('app_user', 'api.kho_rieng', 'SELECT')")"
same "anon cannot read a to-chuc view" f "$(q sach "SELECT has_table_privilege('anon', 'api.kho_rieng', 'SELECT')")"
same "app_service reads a to-chuc view" t "$(q sach "SELECT has_table_privilege('app_service', 'api.kho_rieng', 'SELECT')")"
```
Node tests:

| File | Line | Old | New |
|---|---|---|---|
| `app/server/workflow.test.js` | 76 | `path === '/data/vai_tro?order=ma'` | `path === '/data/vai_tro?select=ma,ten,phong_ban&order=ma'` |
| `app/web/dev/parity.test.js` | 137 | `path === '/data/vai_tro?order=ma'` | `path === '/data/vai_tro?select=ma,ten,phong_ban&order=ma'` |
| `app/server/example.test.js` | 6 | `import { SOURCES } from './test-sources.js'` | `import { BASE_SOURCES } from './test-sources.js'` |
| `app/server/example.test.js` | 21 | `{ bpmn: xml, dmns }, SOURCES)` | `{ bpmn: xml, dmns }, BASE_SOURCES)` |
Append to `app/server/workflow.test.js`:
```js
test('role labels reach the browser without the migration markers', async (t) => {
  const { call } = await fixture(t)
  const res = await call('/api/roles', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(Object.keys(res.json()[0]).sort(), ['ma', 'phong_ban', 'ten'])
})
```
- [ ] **Step 2: Run them and see them fail**
Run: `./scripts/test-sql-local.sh 2>&1 | grep -v NOTICE | tail -5`. Expected: FAIL at `app/sql/tests/005_vai_tro_test.sql` (`ten_mau` does not exist).
Run: `cd app && node --test server/workflow.test.js server/example.test.js`. Expected: FAIL: `BASE_SOURCES` is undefined; `/api/roles` answers 502.

- [ ] **Step 3: Apply the SQL**
The drafts were run on a throwaway Postgres, fresh and upgraded, and are git-ignored, so use the absolute path from any worktree:
```bash
D=/home/giabao/dev/olp-2026-os/.superpowers/part-e-groundwork/new
cp $D/004_lien_thong.sql $D/005_vai_tro.sql app/sql/
cp $D/demo/002_vai_tro_truong.sql $D/demo/003_nguon_truong.sql app/sql/demo/
```
Then one correction the spec requires and the draft lacks, in `app/sql/004_lien_thong.sql` (the `can_bo` row):

| Old | New |
|---|---|
| `"nhom_truong_don_vi": {"nhan": "Nhóm duyệt của đơn vị", "kieu": "text", "thu_tu": 6}}` | `"nhom_truong_don_vi": {"nhan": "Nhóm duyệt của đơn vị", "kieu": "text", "thu_tu": 6, "gia_tri": {"ban-giam-doc": "Ban Giám đốc"}}}` |
Do not edit any text of `demo/003_nguon_truong.sql`: the md5 test above is what proves it byte-identical.
Create `app/sql/migrate.sh`:
```sh
#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# What the app-migrate container runs (app/compose.yml): base files, the demo's unless DEMO_DATA is false, then an
# organization's own files. A file here so scripts/test-sql-local.sh can run the real thing. to-chuc does not exist on a
# fresh clone, and an unmatched glob stays literal, so [ -e ] must skip it: a failure here stops the app from starting.
dir=${SQL_DIR:-/sql}
run() {
  for f in "$1"/*.sql; do
    [ -e "$f" ] || continue
    psql -v ON_ERROR_STOP=1 -q -f "$f" || exit 1
  done
}
run "$dir"
if [ "$DEMO_DATA" != false ]; then run "$dir/demo"; fi
run "$dir/to-chuc"
```
Mechanical edits:

| File | Line | Old | New |
|---|---|---|---|
| `app/compose.yml` | 14 | `entrypoint: ["sh", "-c", "for f in /sql/*.sql; do … fi"]` (the whole line) | `entrypoint: ["sh", "/sql/migrate.sh"]` |
| `.gitignore` | end | | add line `app/sql/to-chuc/` |
| `app/server/index.js` | 116 | `'/data/vai_tro?order=ma'` | `'/data/vai_tro?select=ma,ten,phong_ban&order=ma'` |
| `app/server/index.js` | 733 | `'/data/vai_tro?order=ma'` | `'/data/vai_tro?select=ma,ten,phong_ban&order=ma'` |
| `app/server/test-sources.js` | 2 | `// Test copy of api.nguon_du_lieu (app/sql/004_lien_thong.sql), keyed by view. Keep both in sync.` | `// Test copies of api.nguon_du_lieu, keyed by view: SOURCES is a demo database (app/sql/demo/003_nguon_truong.sql), BASE_SOURCES a clean one (app/sql/004_lien_thong.sql). Keep them in sync.` |
Append to `app/server/test-sources.js`:
```js
export const BASE_SOURCES = {
  can_bo: source('can_bo', 'Hồ sơ nhân viên', 'Nhân sự', [['ma_cb', 'Mã nhân viên', t], ['ho_ten', 'Họ tên', t], ['don_vi', 'Đơn vị', t],
    ['bo_mon', 'Bộ phận', t], ['chuc_vu', 'Chức vụ', t], ['nhom_truong_don_vi', 'Nhóm duyệt của đơn vị', t, { 'ban-giam-doc': 'Ban Giám đốc' }]]),
  dinh_muc_con_lai: source('dinh_muc_con_lai', 'Định mức ngân sách còn lại', 'Tài chính', [['don_vi', 'Đơn vị', t], ['han_muc', 'Hạn mức năm', n],
    ['nguong_truong_phong', 'Ngưỡng trưởng đơn vị duyệt', n], ['da_duyet', 'Đã duyệt', n], ['con_lai', 'Còn lại', n]]),
}
```

- [ ] **Step 4: Run everything and see it pass**
Run: `./scripts/test-sql-local.sh 2>&1 | grep -v NOTICE | tail -3`. Expected: `SQL tests passed`.
Run: `cd app && npm test`. Expected: all pass, `prompt-freeze` included.
Run: `export COMPOSE_PROJECT_NAME=dxose2e; docker compose config | grep -A1 'entrypoint' | head -4`. Expected: shows `/sql/migrate.sh`. Do not restart the stack.

- [ ] **Step 5: Commit**: `git add app/sql app/compose.yml .gitignore app/server/index.js app/server/test-sources.js app/server/workflow.test.js app/server/example.test.js app/web/dev/parity.test.js scripts/test-sql-local.sh`, then `git commit -m "feat(sql): school roles and sources move to the demo files, changed labels survive a rerun, own sources in app/sql/to-chuc"`

---

### Task 3: Templates per deployment and neutral fixed wording

**Files:**
- Create: `app/server/templates.js`
- Modify: `app/server/documents.js:11,170-181,188,191`, `app/server/validate.js:8,180,269,365,367`, `app/server/index.js:19,36,165,539,547,558,563`, `app/server/issuing.js:15-16`, `app/server/agent.js:85,95`, `app/web/dev/fixtures.js:114`, `app/web/src/screens/NewRequest.vue:92,95,116`, `app/web/src/screens/Insights.vue:39`, `app/web/src/screens/Documents.vue:84`, `app/web/src/verify.js:103`, `app/web/verify.html:22`
- Test: `app/server/templates.test.js` (new), `app/server/neutral-wording.test.js` (new)
**Interfaces:**
- Produces, from `app/server/templates.js`: `DEMO_DATA: boolean`; `availableTemplates(demo = DEMO_DATA) -> string[]`; `templateLabel(code) -> string | null`, every code, own keys only; `templateTitle(code) -> string | null`.
- Produces: `validateBpmn(xml, sources, templates = availableTemplates())`, `validatePackage({ bpmn, dmns }, sources, templates = availableTemplates())`. `documents.js` keeps exporting `DEMO_DATA`; `TEMPLATE_LABEL` is gone.
**Agent:** `worker-sonnet` (exact code and tables given).

- [ ] **Step 1: Write the failing tests**
`app/server/templates.test.js`:
```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { availableTemplates, templateLabel, templateTitle } from './templates.js'
import { validateBpmn } from './validate.js'
import { SOURCES } from './test-sources.js'
const bundled = (key) => readFileSync(new URL(`../processes/${key}.bpmn20.xml`, import.meta.url), 'utf8')
test('a clean deployment offers 2 templates, the demo all 4; every code keeps its label for the append-only ledger', () => {
  assert.deepEqual(availableTemplates(false).sort(), ['phieu-phe-duyet', 'phieu-xac-nhan-chung'])
  assert.equal(availableTemplates(true).length, 4)
  assert.equal(availableTemplates().length, 4, 'tests run as the demo')
  assert.equal(templateLabel('giay-xac-nhan'), 'Giấy xác nhận sinh viên')
  assert.equal(templateLabel('constructor'), null)
  assert.equal(templateTitle('constructor'), null)
  assert.equal(templateLabel('phieu-phe-duyet'), 'Phiếu phê duyệt')
  assert.equal(templateTitle('phieu-phe-duyet'), 'PHIẾU PHÊ DUYỆT')
})
test('a clean deployment refuses a new upload of a demo template; with no third argument the demo keeps all four', () => {
  const clean = availableTemplates(false)
  assert.throws(() => validateBpmn(bundled('xac-nhan-sinh-vien'), SOURCES, clean), /Không có mẫu văn bản "giay-xac-nhan"/)
  assert.throws(() => validateBpmn(bundled('duyet-de-cuong'), SOURCES, clean), /Không có mẫu văn bản "ban-hanh-de-cuong"/)
  assert.equal(validateBpmn(bundled('duyet-to-trinh'), SOURCES, clean).key, 'duyet-to-trinh')
  assert.equal(validateBpmn(bundled('xac-nhan-sinh-vien'), SOURCES).key, 'xac-nhan-sinh-vien')
})
```
`app/server/neutral-wording.test.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// The fixed wording of spec §4.4. Only the old text is checked: later tasks put dictionary words into the new text.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const OLD = [['web/src/screens/NewRequest.vue', 'Ngân hàng cần giấy xác nhận'], ['web/src/screens/NewRequest.vue', 'các trường còn trống'], ['web/src/screens/NewRequest.vue', 'do cán bộ quyết định'],
  ['web/src/screens/Insights.vue', 'để cán bộ đối chiếu'], ['web/src/screens/Documents.vue', 'bị kỷ luật'], ['web/src/verify.js', 'Mã số sinh viên'], ['web/verify.html', 'để kiểm tra giấy'],
  ['server/index.js', 'các trường bắt buộc'], ['server/index.js', 'Không tìm thấy giấy'], ['server/index.js', 'Giấy mẫu không có file PDF'], ['server/index.js', 'Giấy này đã bị thu hồi'],
  ['server/issuing.js', 'vừa có tờ trình khác'], ['server/issuing.js', 'chuyển Ban Giám đốc'], ['server/agent.js', 'để cán bộ kiểm tra'], ['server/agent.js', 'xác nhận lại mục đích sử dụng']]
test('the old school wording is gone', () => {
  for (const [file, phrase] of OLD) assert.ok(!readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').includes(phrase), `${file}: ${phrase}`)
})
```
- [ ] **Step 2: Run them and see them fail**
Run: `cd app && node --test server/templates.test.js server/neutral-wording.test.js`. Expected: FAIL: `templates.js` not found; each `neutral-wording` file fails.

- [ ] **Step 3: Implement the templates**
`app/server/templates.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// The document templates, as data. `demo` marks those only a school can use: a clean deployment refuses a new upload of one.
// Labels and titles keep resolving for every code, because the ledger is append-only and a definition already deployed
// keeps running. The renderers themselves are in documents.js.
export const DEMO_DATA = process.env.DEMO_DATA !== 'false'
const TEMPLATES = {
  'giay-xac-nhan': { label: 'Giấy xác nhận sinh viên', title: 'GIẤY XÁC NHẬN SINH VIÊN', demo: true },
  'phieu-xac-nhan-chung': { label: 'Phiếu xác nhận kết quả xử lý', title: 'PHIẾU XÁC NHẬN KẾT QUẢ XỬ LÝ', demo: false },
  'ban-hanh-de-cuong': { label: 'Phiếu ban hành đề cương học phần', title: 'PHIẾU BAN HÀNH ĐỀ CƯƠNG HỌC PHẦN', demo: true },
  'phieu-phe-duyet': { label: 'Phiếu phê duyệt', title: 'PHIẾU PHÊ DUYỆT', demo: false },
}
// Own keys only: a template named "constructor" must not resolve through the prototype.
const entry = (code) => (Object.hasOwn(TEMPLATES, String(code)) ? TEMPLATES[code] : null)
export const availableTemplates = (demo = DEMO_DATA) => Object.keys(TEMPLATES).filter((code) => demo || !TEMPLATES[code].demo)
export const templateLabel = (code) => entry(code)?.label ?? null
export const templateTitle = (code) => entry(code)?.title ?? null
```
Mechanical edits:

| File | Line | Old | New |
|---|---|---|---|
| `app/server/documents.js` | 8 (add after) | | `import { DEMO_DATA, templateTitle } from './templates.js'` |
| `app/server/documents.js` | 11 | `export const DEMO_DATA = process.env.DEMO_DATA !== 'false'` | `export { DEMO_DATA }` |
| `app/server/documents.js` | 170-181 | the `TITLES` and `TEMPLATE_LABEL` objects with their comment | delete |
| `app/server/documents.js` | 188 | `if (!TITLES[template]) throw` | `if (!templateTitle(template)) throw` |
| `app/server/documents.js` | 191 | `title: TITLES[template]` | `title: templateTitle(template)` |
| `app/server/validate.js` | 8 | `export const TEMPLATES = new Set([…])` | delete; add `import { availableTemplates } from './templates.js'` with the imports |
| `app/server/validate.js` | 180 | `export function validateBpmn(xml, sources) {` | `export function validateBpmn(xml, sources, templates = availableTemplates()) {` |
| `app/server/validate.js` | 269 | `!TEMPLATES.has(objects.documentTemplate)` | `!templates.includes(objects.documentTemplate)` |
| `app/server/validate.js` | 365 | `export function validatePackage({ bpmn, dmns }, sources) {` | `export function validatePackage({ bpmn, dmns }, sources, templates = availableTemplates()) {` |
| `app/server/validate.js` | 367 | `validateBpmn(bpmn, sources)` | `validateBpmn(bpmn, sources, templates)` |
| `app/server/index.js` | 19 | `import { DEMO_DATA, ORG_NAME, TEMPLATE_LABEL } from './documents.js'` | `import { DEMO_DATA, ORG_NAME } from './documents.js'` and add `import { templateLabel } from './templates.js'` |
| `app/server/index.js` | 35-36 | the comment and `const templateLabel = …` | delete |
| `app/web/dev/fixtures.js` | 114 | `document: 'Phiếu phê duyệt tờ trình'` | `document: 'Phiếu phê duyệt'` |

- [ ] **Step 4: Apply the neutral wording**

| File | Line | Old | New |
|---|---|---|---|
| `app/web/src/screens/NewRequest.vue` | 92 | `Ví dụ: Ngân hàng cần giấy xác nhận đang học để vay vốn, thứ Sáu em phải nộp` | `Mô tả ngắn gọn việc cần xử lý và thời hạn cần có kết quả` |
| `app/web/src/screens/NewRequest.vue` | 95 | `Trợ lý chỉ điền các trường còn trống` | `Trợ lý chỉ điền các mục còn trống` |
| `app/web/src/screens/NewRequest.vue` | 116 | `do cán bộ quyết định.` | `do người duyệt quyết định.` |
| `app/web/src/screens/Insights.vue` | 39 | `để cán bộ đối chiếu` | `để người duyệt đối chiếu` |
| `app/web/src/screens/Documents.vue` | 84 | `Hồ sơ sinh viên đã thay đổi sau khi cấp (không còn đang học hoặc bị kỷ luật): cân nhắc thu hồi.` | `Hồ sơ của người nhận đã thay đổi sau khi cấp (có thể không còn đủ điều kiện): cân nhắc thu hồi.` |
| `app/web/src/verify.js` | 103 | `[['Sinh viên', doc.name_short], ['Mã số sinh viên', ` | `[['Người nhận', doc.name_short], ['Mã người nhận', ` |
| `app/web/verify.html` | 22 | `để kiểm tra giấy.` | `để kiểm tra văn bản.` |
| `app/server/index.js` | 165 | `Điền đủ các trường bắt buộc` | `Điền đủ các mục bắt buộc` |
| `app/server/index.js` | 539 | `'Không tìm thấy giấy'` | `'Không tìm thấy văn bản'` |
| `app/server/index.js` | 547 | `'Giấy mẫu không có file PDF'` | `'Văn bản này không có file PDF'` |
| `app/server/index.js` | 558, 563 | `'Giấy này đã bị thu hồi'` | `'Văn bản này đã bị thu hồi'` (line 563's `includes('đã bị thu hồi')` stays) |
| `app/server/issuing.js` | 15 | `(vừa có tờ trình khác được duyệt)` | `(vừa có đề nghị khác được duyệt)` |
| `app/server/issuing.js` | 16 | `'Hồ sơ tự động chuyển Ban Giám đốc phê duyệt vượt khung.'` | `'Hồ sơ tự động chuyển lên cấp duyệt cao hơn để phê duyệt vượt khung.'` |
| `app/server/agent.js` | 85 | `để cán bộ kiểm tra` | `để người duyệt kiểm tra` |
| `app/server/agent.js` | 95 | `đề nghị xác nhận lại mục đích sử dụng.` | `đề nghị người gửi bổ sung hoặc xác nhận lại các thông tin chính của hồ sơ.` |
`QUOTA_ERROR` and SQL `RAISE` texts stay: only the demo template reaches them.

- [ ] **Step 5: Run everything and see it pass**
Run: `cd app && npm test`. Expected: all pass, `prompt-freeze` included (`agent.js:85,95` are the clarification prompt, not the screening one).

- [ ] **Step 6: Commit**: `git add app/server app/web`, then `git commit -m "feat: templates per deployment, and neutral fixed wording for the texts a company would read"`

---

### Task 4: `api.cau_hinh`, `/api/config`, `loadConfig`, the sealed name on papers

**Files:**
- Create: `app/sql/006_cau_hinh.sql`, `app/server/terms.js`, `app/server/config.js`
- Modify: `app/sql/003_ledger.sql:226`, `app/server/platform.js:40,43`, `app/server/index.js`, `app/server/issuing.js:50-54,71,74`, `app/server/documents.js`, `app/web/dev/fixtures.js`, `app/web/dev/api.mock.js`
- Test: `app/sql/tests/006_cau_hinh_test.sql` (new), `app/sql/tests/003_ledger_test.sql`, `app/server/terms.test.js` (new), `app/server/workflow.test.js`, `app/server/issuing.test.js:45-67,98`, `app/server/documents.test.js`, `app/web/dev/parity.test.js`
**Interfaces:**
- Produces, `app/server/terms.js` (pure, browser-safe): `DEFAULT_TERMS`; `t(terms, key)`; `T(terms, key)`; `mergeTerms(stored) -> terms`; `configFrom(row, envName) -> { orgName, terms, printNationalHeader }`; `validateConfig(body, envName) -> { ten_to_chuc, thuat_ngu, in_quoc_hieu }`, throws `HttpError(400)`.
- Produces, `app/server/config.js`: `loadConfig(gw, svc, log = console) -> Promise<config>`, cached, never throws; `readConfig(gw, svc) -> Promise<config>`, uncached, throws; `clearConfigCache(value = null)`; `CONFIG_ROLE = 'ban-giam-doc'`.
- Produces: `gw(token, path, { method, body, form, raw, prefer })`; `GET /api/config` and `PUT /api/admin/config`, both answering `{ orgName, terms, printNationalHeader }`; `/public/verify` `org_name` is the sealed name, else `ORG_NAME`; `fitOrgName(name, font, maxWidth) -> { size, lines }`; `renderRecord({ …, orgName, printNationalHeader = true })`; the `render` ctx gains `orgName`, `terms`, `printNationalHeader`; `metadata.org_name` on every new document; `F.config(long = false)`; `real().call(method, url, payload, expected = 200)` in `parity.test.js`.
**Agent:** `worker-opus` (what is sealed in the ledger, and the one write route of the whole organization).

- [ ] **Step 1: Write the failing tests**
`app/sql/tests/006_cau_hinh_test.sql`:
```sql
-- SPDX-License-Identifier: Apache-2.0
-- The one settings row: no seed, at most one row, written and read only by the BFF.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM api.cau_hinh), 'no seed row: nothing must be configured before first use';
  INSERT INTO api.cau_hinh (id, ten_to_chuc, thuat_ngu) VALUES (true, 'A', '{"hoSo": "phiếu"}')
    ON CONFLICT (id) DO UPDATE SET ten_to_chuc = excluded.ten_to_chuc;
  INSERT INTO api.cau_hinh (id, ten_to_chuc) VALUES (true, 'B')
    ON CONFLICT (id) DO UPDATE SET ten_to_chuc = excluded.ten_to_chuc;
  ASSERT (SELECT ten_to_chuc FROM api.cau_hinh) = 'B', 'the upsert the BFF sends';
  ASSERT (SELECT in_quoc_hieu FROM api.cau_hinh), 'the national header is on by default';
  BEGIN INSERT INTO api.cau_hinh (id) VALUES (false); ASSERT false, 'a false id must fail';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO api.cau_hinh (id) VALUES (true); ASSERT false, 'a second row must fail';
  EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.cau_hinh; ASSERT false, 'only the BFF reads the settings';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
```
In `app/sql/tests/003_ledger_test.sql`, insert before the final `DO $$ DECLARE v jsonb; BEGIN` (the one followed by `BEGIN UPDATE api.document_events SET reason = 'x'`):
```sql
-- The organization's name is sealed with the paper; a row from before it answers none, and hashes do not move.
SET LOCAL ROLE app_service;
DO $$ DECLARE a uuid; v jsonb; BEGIN
  a := api.issue_document(jsonb_build_object('process_instance_id', 'org-1', 'holder_id', 'nobody', 'doc_type', 'khac', 'pdf_sha256', 'ab',
    'approved_by', 'x', 'template', 'phieu-xac-nhan-chung', 'metadata', jsonb_build_object('org_name', 'Công ty Ánh Dương')));
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v ->> 'org_name' = 'Công ty Ánh Dương', v::text;
  ASSERT NOT (v ? 'metadata'), 'only the name leaves the metadata';
  a := api.issue_document(jsonb_build_object('process_instance_id', 'org-2', 'holder_id', 'nobody', 'doc_type', 'khac', 'pdf_sha256', 'ab',
    'approved_by', 'x', 'template', 'phieu-xac-nhan-chung'));
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT NOT (v ? 'org_name'), 'an older paper has no sealed name: ' || v::text;
  ASSERT (api.verify_ledger() ->> 'ok')::bool;
END $$;
RESET ROLE;
```
`app/server/terms.test.js`:
```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_TERMS, t, T, mergeTerms, configFrom, validateConfig } from './terms.js'
const ENV = 'Công ty Ánh Dương'
const body = (o) => ({ orgName: null, terms: {}, printNationalHeader: true, ...o })
const refused = (o) => assert.throws(() => validateConfig(body(o), ENV), (e) => e.status === 400, JSON.stringify(o))
test('T capitalizes with the Vietnamese locale; t gives the word for mid-sentence', () => {
  assert.deepEqual(Object.keys(DEFAULT_TERMS), ['hoSo', 'deNghi', 'vanBan', 'quyTrinh', 'nguoiGui', 'nguoiDuyet', 'nguoiNhan', 'donVi', 'phongBan', 'hopViec'])
  assert.equal(T(DEFAULT_TERMS, 'donVi'), 'Đơn vị')
  assert.equal(t(DEFAULT_TERMS, 'hoSo'), 'hồ sơ')
  assert.equal(t({ hoSo: 'Phiếu yêu cầu' }, 'hoSo'), 'phiếu yêu cầu', 'typed with a capital')
  assert.equal(t({ hoSo: 'KPI' }, 'hoSo'), 'KPI', 'an acronym stays')
})
test('a hand-edited row cannot break a route: only usable words count', () => {
  const merged = mergeTerms({ hoSo: 5, vanBan: '  ', deNghi: ' phiếu ', khac: 'x', constructor: 'y' })
  assert.deepEqual(merged, { ...DEFAULT_TERMS, deNghi: 'phiếu' })
  for (const junk of [null, undefined, [], 'x', 3]) assert.deepEqual(mergeTerms(junk), { ...DEFAULT_TERMS })
  assert.deepEqual(configFrom(undefined, ENV), { orgName: ENV, terms: { ...DEFAULT_TERMS }, printNationalHeader: true })
  assert.equal(configFrom({ ten_to_chuc: '  ' }, ENV).orgName, ENV)
  assert.equal(configFrom({ ten_to_chuc: 'Khác' }, ENV).orgName, 'Khác')
  assert.equal(configFrom({ in_quoc_hieu: false }, ENV).printNationalHeader, false)
})
test('a word: 1 to 40 characters, blank means the default; unknown keys and non-strings are refused', () => {
  assert.deepEqual(validateConfig(body({ terms: { hoSo: '  phiếu  ', vanBan: '   ' } }), ENV).thuat_ngu, { hoSo: 'phiếu' })
  assert.equal(validateConfig(body({ terms: { hoSo: 'ơ'.repeat(40) } }), ENV).thuat_ngu.hoSo.length, 40)
  for (const terms of [{ hoSo: 'ơ'.repeat(41) }, { khac: 'x' }, JSON.parse('{"__proto__": "x"}'), { hoSo: 5 }, { hoSo: 'a<b' }, { hoSo: 'a>b' }, [], null]) refused({ terms })
})
test('a name: 1 to 100 characters after trimming, none of the characters .env cannot hold', () => {
  assert.equal(validateConfig(body({ orgName: '  Công ty Mới ' }), ENV).ten_to_chuc, 'Công ty Mới')
  assert.equal(validateConfig(body({ orgName: 'ơ'.repeat(100) }), ENV).ten_to_chuc.length, 100)
  assert.equal(validateConfig(body({ orgName: null }), ENV).ten_to_chuc, null)
  for (const orgName of ['', '   ', 'ơ'.repeat(101), 'a"b', 'a$b', 'a`b', 'a\\b', 5, undefined]) refused({ orgName })
})
test('text pasted decomposed is stored and counted composed; what hides or reorders text is refused', () => {
  assert.equal(validateConfig(body({ orgName: 'Công ty Mới'.normalize('NFD') }), ENV).ten_to_chuc, 'Công ty Mới')
  assert.equal(validateConfig(body({ terms: { hoSo: 'ộ'.normalize('NFD').repeat(40) } }), ENV).thuat_ngu.hoSo, 'ộ'.repeat(40))
  for (const bad of ['a\nb', 'a\tb', 'a\u0007b', 'a‮b', 'a​b', 'a b', 'a\uD800b']) {
    refused({ orgName: bad })
    refused({ terms: { hoSo: bad } })
  }
})
test('saving a word with the name untouched does not pin ORG_NAME, whatever ORG_NAME holds', () => {
  assert.equal(validateConfig(body({ orgName: ENV }), ENV).ten_to_chuc, null)
  assert.equal(validateConfig(body({ orgName: 'A "q" $n' }), 'A "q" $n').ten_to_chuc, null)
})
test('the switch must be a boolean, and the body an object', () => {
  refused({ printNationalHeader: 'false' })
  assert.throws(() => validateConfig(null, ENV), (e) => e.status === 400)
  assert.equal(validateConfig(body({ printNationalHeader: false }), ENV).in_quoc_hieu, false)
})
```
Append to `app/server/documents.test.js` (add to its imports: `fitOrgName, renderRecord` from `./documents.js`, `readFileSync` from `node:fs`, `fontkit from '@pdf-lib/fontkit'`, `extractInWorker` from `./pdftext.js`):
```js
const boldFont = async () => {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  return pdf.embedFont(readFileSync(process.env.FONT_BOLD_PATH ?? fontPath.replace(/Regular\.ttf$/, 'Bold.ttf')), { subset: false })
}
const WIDTH = 595.28 - 2 * 64
const assertFits = (font, name, { size, lines }) => {
  assert.ok(lines.length <= 2)
  assert.ok(lines.every((l) => font.widthOfTextAtSize(l, size) <= WIDTH))
  assert.equal(lines.join(''), name, 'no letter lost')
}
test('the name: one line when short; 100 wide Vietnamese capitals inside the margins at 10 pt or more', { skip }, async () => {
  const font = await boldFont()
  assert.deepEqual(fitOrgName('Công ty Ánh Dương', font, WIDTH), { size: 13, lines: ['Công ty Ánh Dương'] })
  const fit = fitOrgName('Ử'.repeat(100), font, WIDTH)
  assert.ok(fit.size >= 10, `size ${fit.size}`)
  assertFits(font, 'Ử'.repeat(100), fit)
})
test('a name that cannot fit at 10 pt gives way on the size, never on the margins or its letters', { skip }, async () => {
  // 100 W are 1067 pt at 10 pt and two lines hold 935.
  const font = await boldFont()
  assertFits(font, 'W'.repeat(100), fitOrgName('W'.repeat(100), font, WIDTH))
})
const paperText = async (over) => (await extractInWorker(await renderRecord({ ...record, title: 'PHIẾU', ...over }))).replace(/\s+/g, ' ')
test('the record prints the name it was given, and the national header unless switched off', { skip }, async () => {
  const on = await paperText({ orgName: 'Công ty Thử Nghiệm' })
  assert.match(on, /Công ty Thử Nghiệm/)
  assert.match(on, /CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM/)
  assert.doesNotMatch(await paperText({ orgName: 'Công ty Thử Nghiệm', printNationalHeader: false }), /CỘNG HÒA/)
})
test('a name holding characters the font lacks still gives a paper, for every template', { skip }, async () => {
  for (const template of ['phieu-xac-nhan-chung', 'phieu-phe-duyet', 'giay-xac-nhan']) {
    const bytes = await renderDocument(template, { ...record, orgName: 'Công ty 📄 中文', student: certificate.student, docLabel: 'X', purpose: 'Y', approvedBy: 'z' })
    assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF', template)
  }
})
```
In `app/server/issuing.test.js`: in `mockIssuing`, before `assert.fail(`, add `if (u.pathname === '/data/cau_hinh') return seen.configDown ? new Response('down', { status: 500 }) : Response.json(seen.configRow ?? [])`. Line 98 becomes `assert.deepEqual(ledger.metadata, { don_vi: 'hcth', so_tien: 9000000, org_name: ORG_NAME })`, importing `ORG_NAME` from `./documents.js`. Append:
```js
test('the name on the paper is the name sealed in the ledger, read fresh at issue', async (t) => {
  const seen = mockIssuing(t, [], { configRow: [{ ten_to_chuc: 'Công ty Đổi Tên', thuat_ngu: { hoSo: 'phiếu' }, in_quoc_hieu: false }] })
  let rendered
  await issue(ISSUE_JOB, ISSUE_VARS, { render: async (_t, ctx) => { rendered = ctx; return new Uint8Array([1]) } })
  assert.equal(rendered.orgName, 'Công ty Đổi Tên')
  assert.equal(rendered.printNationalHeader, false)
  assert.equal(rendered.terms.hoSo, 'phiếu')
  assert.equal(seen.ledger.metadata.org_name, 'Công ty Đổi Tên')
})
test('a process with no ledger amount still seals the name', async (t) => {
  const seen = mockIssuing(t, [])
  const { ledgerAmount, ledgerUnit, ...vars } = ISSUE_VARS
  await issue(ISSUE_JOB, vars, { render: async () => new Uint8Array([1]) })
  assert.deepEqual(seen.ledger.metadata, { org_name: ORG_NAME })
})
test('settings that cannot be read stop the paper: a wrong name could not be corrected', async (t) => {
  const seen = mockIssuing(t, [], { configDown: true })
  let rendered = false
  await assert.rejects(issue(ISSUE_JOB, ISSUE_VARS, { render: async () => { rendered = true; return new Uint8Array([1]) } }))
  assert.equal(rendered, false)
  assert.equal(seen.ledger, undefined)
})
```
In `app/server/workflow.test.js`, import `ORG_NAME` from `./documents.js`, `DEFAULT_TERMS` from `./terms.js`, `clearConfigCache` from `./config.js`; in the fixture's fake `gw`, before `throw new Error(`Unexpected gateway request`, add:
```js
      if (path === '/data/cau_hinh?on_conflict=id') { state.configWrite = opts; return [opts.body] }
      if (path.startsWith('/data/cau_hinh?')) {
        if (state.failConfig) throw new Error('settings down')
        return state.configRow ? [state.configRow] : []
      }
```
Append:
```js
test('GET /api/config: any signed-in user, defaults filled in, and it survives a read failure', async (t) => {
  const { state, app, call } = await fixture(t)
  assert.equal((await app.inject({ method: 'GET', url: '/api/config' })).statusCode, 401)
  const first = (await call('/api/config', undefined, 'GET')).json()
  assert.deepEqual(first, { orgName: ORG_NAME, terms: DEFAULT_TERMS, printNationalHeader: true })
  clearConfigCache()
  state.failConfig = true
  assert.deepEqual((await call('/api/config', undefined, 'GET')).json(), first)
})
test('a stored config is cached, and PUT clears the cache', async (t) => {
  const { state, call } = await fixture(t)
  const name = async () => (await call('/api/config', undefined, 'GET')).json().orgName
  state.user = { username: 'lead', roles: ['ban-giam-doc'] }
  state.configRow = { ten_to_chuc: 'Một' }
  assert.equal(await name(), 'Một')
  state.configRow = { ten_to_chuc: 'Hai' }
  assert.equal(await name(), 'Một', 'cached')
  const put = await call('/api/admin/config', { orgName: 'Ba', terms: { hoSo: 'phiếu' }, printNationalHeader: false }, 'PUT')
  assert.equal(put.statusCode, 200, put.body)
  assert.equal(put.json().orgName, 'Ba')
  assert.equal(put.json().terms.hoSo, 'phiếu')
  assert.equal(state.configWrite.prefer, 'resolution=merge-duplicates,return=representation')
  assert.equal(state.configWrite.body.id, true)
  assert.equal(state.configWrite.body.cap_nhat_boi, 'lead')
  state.configRow = { ten_to_chuc: 'Ba' }
  assert.equal(await name(), 'Ba')
})
test('PUT /api/admin/config: only ban-giam-doc; a process administrator cannot', async (t) => {
  const { state, call } = await fixture(t)
  const good = { orgName: null, terms: {}, printNationalHeader: true }
  for (const roles of [['quan-tri-quy-trinh'], ['nhan-vien'], []]) {
    state.user = { username: 'x', roles }
    assert.equal((await call('/api/admin/config', good, 'PUT')).statusCode, 403, roles.join())
  }
  assert.equal(state.configWrite, undefined)
  state.user = { username: 'lead', roles: ['ban-giam-doc'] }
  assert.equal((await call('/api/admin/config', { ...good, terms: { khac: 'x' } }, 'PUT')).statusCode, 400)
  assert.equal((await call('/api/admin/config', good, 'PUT')).statusCode, 200)
  assert.equal(state.configWrite.body.ten_to_chuc, null, 'restore clears the stored name')
})
test('the verification page answers the sealed name, and ORG_NAME for an older paper', async (t) => {
  const { state, app } = await fixture(t)
  const ask = async () => (await app.inject({ method: 'GET', url: '/public/verify/1b4e28ba-2fa1-11d2-883f-0016d3cca427' })).json().org_name
  state.publicDocument = { status: 'hop-le', process_key: 'x', doc_type: 'y', template: 'phieu-xac-nhan-chung', org_name: 'Đã Niêm Phong' }
  assert.equal(await ask(), 'Đã Niêm Phong')
  delete state.publicDocument.org_name
  assert.equal(await ask(), ORG_NAME)
})
```
In `app/web/dev/parity.test.js`: in the fake `gw`, before `if (path === '/data/nguon_du_lieu')`, add `if (path === '/data/cau_hinh?on_conflict=id') return [opts.body]` and `if (path.startsWith('/data/cau_hinh?')) return []`. In the object `real()` returns, add:
```js
    call: async (method, url, payload, expected = 200) => {
      const res = await app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
      assert.equal(res.statusCode, expected, `${method} ${url}: ${res.body}`)
      return res.json()
    },
```
Append:
```js
test('the mock config has the BFF shape, read and after saving', async () => {
  const app = await real(USER.lead)
  try {
    sameShape([await app.call('GET', '/api/config')], [F.config(), F.config(true)])
    sameShape([await app.call('PUT', '/api/admin/config', { orgName: 'Công ty', terms: { hoSo: 'phiếu' }, printNationalHeader: false })], [F.config()])
    await app.call('PUT', '/api/admin/config', { orgName: 'a"b', terms: {}, printNationalHeader: true }, 400)
  } finally { await app.close() }
})
```

- [ ] **Step 2: Run them and see them fail**
Run: `./scripts/test-sql-local.sh 2>&1 | grep -v NOTICE | tail -3` — expected FAIL at `tests/003` (`org_name` is absent).
Run: `cd app && node --test server/terms.test.js server/workflow.test.js server/issuing.test.js server/documents.test.js web/dev/parity.test.js` — expected FAIL: modules and exports not found.

- [ ] **Step 3: SQL**
`app/sql/006_cau_hinh.sql`:
```sql
-- SPDX-License-Identifier: Apache-2.0
-- An organization's name, words and national-header switch, set on the settings screen (spec §4.6). At most one row, and none
-- until someone saves: nothing must be configured before first use. Only the BFF reads and writes it, for ban-giam-doc,
-- so the default grant to app_user goes. Safe to run many times.
CREATE TABLE IF NOT EXISTS api.cau_hinh (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  ten_to_chuc text,           -- NULL: use ORG_NAME
  thuat_ngu jsonb NOT NULL DEFAULT '{}',
  in_quoc_hieu boolean NOT NULL DEFAULT true,
  cap_nhat_luc timestamptz,
  cap_nhat_boi text
);
COMMENT ON TABLE api.cau_hinh IS 'Tên tổ chức, từ ngữ riêng và công tắc quốc hiệu; tối đa một dòng';
REVOKE ALL ON api.cau_hinh FROM app_user, anon, app_service;
GRANT SELECT, INSERT, UPDATE ON api.cau_hinh TO app_service;
NOTIFY pgrst, 'reload schema';
```
`app/sql/003_ledger.sql`, in `api.verify_document`, after line 226 `    'template', coalesce(d.template, 'giay-xac-nhan'),` add `    'org_name', d.metadata ->> 'org_name',` (`jsonb_strip_nulls` drops it on an older paper).

- [ ] **Step 4: `terms.js` and `config.js`**
`app/server/terms.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// The organization's own words and name (spec §4.6). Pure: the BFF, the PDF renderers and the mock's fixtures use it.
// The defaults are declared again in web/src/terms.js, because the production image has no web/ folder and web code does
// not import from server/; web/src/terms.test.js asserts the two are equal.
import { HttpError } from './forms.js'
export const DEFAULT_TERMS = Object.freeze({
  hoSo: 'hồ sơ', deNghi: 'đề nghị', vanBan: 'văn bản', quyTrinh: 'quy trình', nguoiGui: 'người gửi',
  nguoiDuyet: 'người duyệt', nguoiNhan: 'người nhận', donVi: 'đơn vị', phongBan: 'phòng ban', hopViec: 'hộp việc',
})
const wordOf = (terms, key) => terms?.[key] ?? DEFAULT_TERMS[key]
const firstRest = ([first = '', ...rest]) => [first, rest.join('')]
// The word for mid-sentence. "Phiếu yêu cầu" typed with a capital reads wrong there; "KPI" must not become "kPI".
export function t(terms, key) {
  const word = wordOf(terms, key)
  if (!/^\p{Lu}\p{Ll}/u.test(word)) return word
  const [first, rest] = firstRest(word)
  return first.toLocaleLowerCase('vi') + rest
}
export function T(terms, key) {
  const [first, rest] = firstRest(wordOf(terms, key))
  return first.toLocaleUpperCase('vi') + rest
}
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
// What a stored row gives. Anything unusable falls back word by word, so a row edited by hand cannot break a route.
export function mergeTerms(stored) {
  const terms = { ...DEFAULT_TERMS }
  if (!isObject(stored)) return terms
  for (const key of Object.keys(DEFAULT_TERMS)) {
    if (Object.hasOwn(stored, key) && typeof stored[key] === 'string' && stored[key].trim()) terms[key] = stored[key].trim()
  }
  return terms
}
export const configFrom = (row, envName) => ({
  orgName: (typeof row?.ten_to_chuc === 'string' && row.ten_to_chuc.trim()) || envName,
  terms: mergeTerms(row?.thuat_ngu),
  printNationalHeader: row?.in_quoc_hieu !== false,
})
// Controls, format characters (bidi overrides, zero-width), line separators and lone surrogates: the name is sealed on a
// paper, so what a person reads must be what is stored.
const unprintable = (s) => /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(s) || !s.isWellFormed()
const clean = (s) => s.normalize('NFC').trim()
const lengthOf = (s) => [...s].length
function nameFrom(value, envName) {
  if (value === null) return null
  if (typeof value !== 'string') throw new HttpError(400, 'Tên tổ chức không hợp lệ')
  const name = clean(value)
  // The screen sends the name back unchanged when only a word was edited: that must not pin ORG_NAME as a stored name,
  // nor be refused because of what ORG_NAME holds.
  if (name === clean(envName)) return null
  if (!name || lengthOf(name) > 100) throw new HttpError(400, 'Tên tổ chức cần từ 1 đến 100 ký tự')
  if (unprintable(name) || /["$`\\]/.test(name)) throw new HttpError(400, 'Tên tổ chức không được chứa ký tự điều khiển hoặc các ký tự " $ ` \\')
  return name
}
function termsFrom(value) {
  if (!isObject(value)) throw new HttpError(400, 'Từ ngữ không hợp lệ')
  const out = {}
  for (const [key, raw] of Object.entries(value)) {
    if (!Object.hasOwn(DEFAULT_TERMS, key)) throw new HttpError(400, `Không có từ ngữ "${key}"`)
    if (typeof raw !== 'string') throw new HttpError(400, `Từ thay cho "${DEFAULT_TERMS[key]}" không hợp lệ`)
    const word = clean(raw)
    if (!word) continue
    if (lengthOf(word) > 40 || unprintable(word) || /[<>]/.test(word)) {
      throw new HttpError(400, `Từ thay cho "${DEFAULT_TERMS[key]}" cần tối đa 40 ký tự, không có ký tự điều khiển hoặc < >`)
    }
    out[key] = word
  }
  return out
}
// The columns of api.cau_hinh from the body of PUT /api/admin/config.
export function validateConfig(body, envName) {
  if (!isObject(body) || typeof body.printNationalHeader !== 'boolean') throw new HttpError(400, 'Cấu hình không hợp lệ')
  return { ten_to_chuc: nameFrom(body.orgName, envName), thuat_ngu: termsFrom(body.terms), in_quoc_hieu: body.printNationalHeader }
}
```
`app/server/config.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// Reading the settings row. Cached 30 seconds for the words on screens; a paper reads it fresh, because the name it prints
// is sealed and could not be corrected.
import { ORG_NAME } from './documents.js'
import { configFrom } from './terms.js'
const TTL = 30_000
const ROW = '/data/cau_hinh?select=ten_to_chuc,thuat_ngu,in_quoc_hieu&limit=1'
export const CONFIG_ROLE = 'ban-giam-doc'
let cached = null // { value, at }
// value: what a PUT just stored. It stays as the last known value, but the next read goes to the database.
export function clearConfigCache(value = null) {
  cached = value ? { value, at: 0 } : null
}
export async function readConfig(gw, svc) {
  const [row] = await gw(svc, ROW)
  return configFrom(row, ORG_NAME)
}
export async function loadConfig(gw, svc, log = console) {
  if (cached && Date.now() - cached.at < TTL) return cached.value
  try {
    const value = await readConfig(gw, svc)
    cached = { value, at: Date.now() }
    return value
  } catch (err) {
    log.warn({ err: err.message, detail: err.detail }, 'settings unavailable: using the last known values or the defaults')
    return cached?.value ?? configFrom(null, ORG_NAME)
  }
}
```

- [ ] **Step 5: Routes, `gw`, issuing**

| File | Line | Old | New |
|---|---|---|---|
| `app/server/platform.js` | 40 | `{ method = 'GET', body, form, raw = false } = {}` | `{ method = 'GET', body, form, raw = false, prefer } = {}` |
| `app/server/platform.js` | 43 | `headers.Prefer = 'return=representation'` | `headers.Prefer = prefer ?? 'return=representation'` |
| `app/server/index.js` | imports | | `import { validateConfig, configFrom } from './terms.js'`, `import { loadConfig, clearConfigCache, CONFIG_ROLE } from './config.js'` |
| `app/server/index.js` | after 50 | | `// A test's fake gateway must not meet another test's value.`<br>`clearConfigCache()` |
| `app/server/index.js` | 532 | `org_name: ORG_NAME }` | `org_name: doc.org_name ?? ORG_NAME }` |
| `app/server/issuing.js` | imports | | `import { readConfig } from './config.js'` |
| `app/server/issuing.js` | 50 | `const [def, form, expiry, [head]] = await Promise.all([` | `const [def, form, expiry, [head], config] = await Promise.all([` |
| `app/server/issuing.js` | after 54 | | `readConfig(gw, svc),` |
| `app/server/issuing.js` | 71 | `const metadata = vars.ledgerAmount ? { don_vi: String(vars[vars.ledgerUnit] ?? ''), so_tien: Number(vars[vars.ledgerAmount]) } : null` | `// Sealed by the event hash: the paper and its verification page must name the same organization for good.`<br>`const metadata = { ...(vars.ledgerAmount && { don_vi: String(vars[vars.ledgerUnit] ?? ''), so_tien: Number(vars[vars.ledgerAmount]) }), org_name: config.orgName }` |
| `app/server/issuing.js` | 74 | `id: generated, issuedAt,` | `id: generated, orgName: config.orgName, terms: config.terms, printNationalHeader: config.printNationalHeader, issuedAt,` |
A failed `readConfig` rejects `issue`, and `issueHandler` already turns that into `notIssued(SYSTEM_ERROR)`: the request returns to the last approver with "Lỗi hệ thống … vui lòng duyệt lại", with no paper and no ledger row. That is the path a failed ledger-head read takes today. `startWorker('issue-document', …)` is not given `retry`, since a retried job parks as a dead letter nobody sees. Add no new catch.
Add to `app/server/index.js`, after the `/api/roles` route (line 116):
```js
app.get('/api/config', async (req) => loadConfig(gw, await bffToken(), req.log))
// The whole organization's name and words: not for a process administrator (spec §4.6).
app.put('/api/admin/config', async (req) => {
  if (!req.user.roles.includes(CONFIG_ROLE)) throw new HttpError(403, 'Bạn không có quyền đổi cài đặt của tổ chức')
  const fields = validateConfig(req.body, ORG_NAME)
  const [row] = await gw(await bffToken(), '/data/cau_hinh?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: { id: true, ...fields, cap_nhat_luc: new Date().toISOString(), cap_nhat_boi: req.user.username },
  })
  const config = configFrom(row, ORG_NAME)
  clearConfigCache(config)
  req.log.info({ by: req.user.username }, 'settings changed')
  return config
})
```

- [ ] **Step 6: The renderers**
In `app/server/documents.js`, add before `renderCertificate`:
```js
const NAME_SIZE = 13
const NAME_SMALLEST = 4
const graphemes = new Intl.Segmenter('vi', { granularity: 'grapheme' })
// Words, and inside a word too long for a line, letters: a name need not have spaces.
function breakLines(text, widthOf, maxWidth) {
  const lines = []
  let line = ''
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (widthOf(next) <= maxWidth) { line = next; continue }
    if (line) lines.push(line)
    line = ''
    if (widthOf(word) <= maxWidth) { line = word; continue }
    for (const { segment } of graphemes.segment(word)) {
      if (line && widthOf(line + segment) > maxWidth) { lines.push(line); line = '' }
      line += segment
    }
  }
  return [...lines, line]
}
// At most 2 lines inside the margins, lowering the size only as far as that needs: 10 pt is enough for any 100 letters
// of Vietnamese. Letters such as 100 W need less (1067 pt at 10 pt, two lines hold 935), and for a name sealed on a paper
// leaving the page or losing letters is worse than small print.
export function fitOrgName(name, font, maxWidth) {
  for (let size = NAME_SIZE; size > NAME_SMALLEST; size -= 0.25) {
    const lines = breakLines(name, (s) => font.widthOfTextAtSize(s, size), maxWidth)
    if (lines.length <= 2) return { size, lines }
  }
  return { size: NAME_SMALLEST, lines: breakLines(name, (s) => font.widthOfTextAtSize(s, NAME_SMALLEST), maxWidth).slice(0, 2) }
}
const NAME_LINES_Y = [725, 708]
function drawOrgName(page, font, name) {
  const { size, lines } = fitOrgName(name, font, PAGE.width - 2 * MARGIN)
  lines.forEach((line, i) => page.drawText(line, { x: (PAGE.width - font.widthOfTextAtSize(line, size)) / 2, y: NAME_LINES_Y[i], size, font }))
}
```

| Line | Old | New |
|---|---|---|
| 69, 134 | `center(orgName, 725, 13, bold)` | `drawOrgName(page, bold, orgName)` |
| 124 | `renderRecord({ id, orgName = ORG_NAME, title,` | `renderRecord({ id, orgName = ORG_NAME, printNationalHeader = true, title,` |
| 131-133 | the two `center` calls and `page.drawLine` of the header | wrap all three in `if (printNationalHeader) { … }` |
| 185 | `renderCertificate({ id: ctx.id, student: ctx.student,` | `renderCertificate({ id: ctx.id, orgName: ctx.orgName, student: ctx.student,` (demo-only; it always prints the header) |
`renderRecord({ ...ctx, … })` at line 191 already forwards `orgName` and `printNationalHeader`.

- [ ] **Step 7: Mock**
`app/web/dev/fixtures.js`, add `import { DEFAULT_TERMS } from '../../server/terms.js'` and at the end:
```js
// GET /api/config. long: the longest name and words the settings screen accepts, with no spaces (shots.mjs long).
export const config = (long = false) => (long
  ? { orgName: 'M'.repeat(100), terms: Object.fromEntries(Object.keys(DEFAULT_TERMS).map((k) => [k, 'm'.repeat(40)])), printNationalHeader: true }
  : { orgName: 'Trường Đại học Mẫu', terms: { ...DEFAULT_TERMS }, printNationalHeader: true })
```
`app/web/dev/api.mock.js`: in `state`, add `config: F.config(params.has('long')),`; after the `/roles` line add `if (get && route === '/config') return state.config`; in the header comment add `?long=1 gives the longest name and words`.

- [ ] **Step 8: Run everything and see it pass**
Run: `./scripts/test-sql-local.sh 2>&1 | grep -v NOTICE | tail -3` — expected `SQL tests passed`.
Run: `cd app && npm test` — expected all pass, `prompt-freeze` included.

- [ ] **Step 9: Commit**: `git add app/sql app/server app/web/dev`, then `git commit -m "feat: settings row with /api/config, and the organization's name sealed on each paper"`

---

### Task 5: Words in BFF text and PDF labels, and the `running` flag

**Files:**
- Modify: `app/server/assistance.js`, `app/server/overview.js`, `app/server/index.js`, `app/server/issuing.js:12,15-16,26-31,101,110`, `app/server/documents.js`, `app/web/dev/fixtures.js:152,207`
- Test: `app/server/assistance.test.js`, `app/server/overview.test.js`, `app/server/workflow.test.js`, `app/server/issuing.test.js`, `app/server/documents.test.js`
**Interfaces:**
- Consumes: `t(terms, key)`, `T(terms, key)`, `DEFAULT_TERMS`, `loadConfig(gw, svc, log)` of Task 4.
- Produces: `requestGuidance(history, vars, task, terms = DEFAULT_TERMS)`; `parseRevisions(value, terms = DEFAULT_TERMS)`; `revisionVariables(props, previous, next, actor, terms = DEFAULT_TERMS)`; `summarize({ …, terms })`; `errorMessage(err, terms = DEFAULT_TERMS)`; `issueHandler(log, steps)` with optional `steps.terms()`; `renderRecord({ …, terms = DEFAULT_TERMS })`; `footerText(id, anchor, publicUrl, terms = DEFAULT_TERMS)`; `/api/requests` rows and the timeline carry `running: boolean`, true while the request has not ended and no task is open.
**Agent:** `worker-sonnet` (mechanical once the rows are followed).

- [ ] **Step 1: Write the failing tests**
Append to `app/server/workflow.test.js`:
```js
test('a request with no open task reads running, in the organization\'s words', async (t) => {
  const { state, call } = await fixture(t)
  state.configRow = { thuat_ngu: { hoSo: 'phiếu yêu cầu' } }
  state.user = { username: 'sv1', roles: ['sinh-vien'] }
  state.requests = [{ id: 1, process_instance_id: 'p1', title: 'T', process_key: 'xac-nhan-sinh-vien' }]
  state.histories = { p1: { processDefinitionName: 'X' } }
  state.variablesByProcess = { p1: { initiator: 'sv1' } }
  state.currentTasks = []
  const [row] = (await call('/api/requests', undefined, 'GET')).json()
  assert.equal(row.running, true)
  assert.equal(row.status, 'Phiếu yêu cầu đang được xử lý')
  assert.match(row.guidance.summary, /^Phiếu yêu cầu đang được kiểm tra/)
  state.currentTasks = [{ id: 't9', name: 'Duyệt', assignee: null }]
  assert.equal((await call('/api/requests', undefined, 'GET')).json()[0].running, false)
})
```
Append to `app/server/assistance.test.js` (import `requestGuidance` if it does not):
```js
test('guidance follows the organization\'s words, and the default words read as before', () => {
  const words = { hoSo: 'phiếu', vanBan: 'giấy tờ', donVi: 'bộ phận', nguoiDuyet: 'quản lý' }
  assert.equal(requestGuidance({}, {}, null, words).summary, 'Phiếu đang được kiểm tra và xử lý. Hiện bạn chưa cần bổ sung thông tin.')
  assert.equal(requestGuidance({}, {}, null).summary, 'Hồ sơ đang được kiểm tra và xử lý. Hiện bạn chưa cần bổ sung thông tin.')
  assert.match(requestGuidance({ endTime: 'x', endActivityId: 'end-rejected' }, {}, null, words).summary, /^Phiếu đã bị từ chối\. Hãy đọc ý kiến quản lý; liên hệ bộ phận xử lý/)
  assert.equal(requestGuidance({ endTime: 'x', endActivityId: 'end-approved' }, { documentId: 'd' }, null, words).label, 'Xem giấy tờ')
})
```
Append to `app/server/overview.test.js`:
```js
test('card labels follow the organization\'s words', () => {
  const words = { hoSo: 'phiếu', deNghi: 'yêu cầu', vanBan: 'giấy tờ' }
  const requester = summarize(input({ view: 'requester', processes: [], progress: [], terms: words })).cards.map((c) => c.label)
  assert.ok(requester.includes('Yêu cầu đang xử lý') && requester.includes('Giấy tờ còn hiệu lực'))
  assert.ok(summarize(input({ view: 'leader', terms: words })).cards.some((c) => c.label === 'Phiếu đang chạy'))
})
```
Append to `app/server/issuing.test.js`:
```js
test('failure messages use the words current when the worker runs', () => {
  const words = { vanBan: 'giấy tờ', donVi: 'bộ phận', deNghi: 'yêu cầu', hoSo: 'phiếu' }
  assert.equal(errorMessage(new Error('x'), words), 'Lỗi hệ thống khi cấp giấy tờ, vui lòng duyệt lại')
  assert.match(errorMessage({ detail: '"message":"dinh-muc: x"' }, words), /còn lại của bộ phận .*vừa có yêu cầu khác.*Phiếu tự động chuyển/)
  assert.equal(errorMessage(new Error('x')), 'Lỗi hệ thống khi cấp văn bản, vui lòng duyệt lại')
})
```
Append to `app/server/documents.test.js`:
```js
test('PDF labels follow the words, and the longest word still gives a paper', { skip }, async () => {
  const terms = { hoSo: 'phiếu yêu cầu', vanBan: 'giấy tờ' }
  const text = await paperText({ terms, anchor })
  assert.match(text, /Nội dung phiếu yêu cầu/)
  assert.match(text, /Mã giấy tờ:/)
  assert.equal(footerText('abc', null, 'http://h').code, 'Mã văn bản: abc')
  const bytes = await renderRecord({ ...record, title: 'PHIẾU', terms: { vanBan: 'ờ'.repeat(40) } })
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF')
})
```

- [ ] **Step 2: Run them and see them fail**
Run: `cd app && node --test server/workflow.test.js server/assistance.test.js server/overview.test.js server/issuing.test.js server/documents.test.js`. Expected: FAIL on the new tests only.

- [ ] **Step 3: Mechanical edits**
In these rows the old text is the new text with the default word in place of each `${…}` (a literal becoming a template literal), unless shown with `→`. In all three modules, import from `./terms.js`.
`app/server/assistance.js`, with `DEFAULT_TERMS, t, T`; signatures per Interfaces at 23, 43, 54; line 55 passes `terms` to `parseRevisions`:

| Line | New |
|---|---|
| 25 | `` `${T(terms, 'hoSo')} đang chờ bạn: ${task.name}.` `` |
| 29 | `` `${T(terms, 'vanBan')} đã được cấp. Bạn có thể xem và tải tại mục ${T(terms, 'vanBan')}.` ``, `` label: `Xem ${t(terms, 'vanBan')}` `` |
| 32 | `` `${T(terms, 'hoSo')} đã bị từ chối. Hãy đọc ý kiến ${t(terms, 'nguoiDuyet')}; liên hệ ${t(terms, 'donVi')} xử lý nếu cần làm rõ.` ``, `` `${T(terms, 'quyTrinh')} đã kết thúc nhưng chưa ghi nhận ${t(terms, 'vanBan')} được cấp. Hãy liên hệ ${t(terms, 'donVi')} xử lý.` `` |
| 33 | `` label: `Xem ý kiến ${t(terms, 'nguoiDuyet')}` `` |
| 37 | `` `Chưa cấp được ${t(terms, 'vanBan')}; ${t(terms, 'nguoiDuyet')} đang kiểm tra lại. Hiện bạn chưa cần bổ sung thông tin.` `` |
| 38 | `` `${T(terms, 'hoSo')} đang chờ: ${task.name}. Hiện bạn chưa cần bổ sung thông tin.` ``, `` `${T(terms, 'hoSo')} đang được kiểm tra và xử lý. Hiện bạn chưa cần bổ sung thông tin.` `` |
| 50 | `` `Không đọc được lịch sử bổ sung; hãy liên hệ ${t(terms, 'donVi')} xử lý ${t(terms, 'hoSo')}` `` |
| 56 | `` `${T(terms, 'hoSo')} đã bổ sung 50 lần; hãy liên hệ ${t(terms, 'donVi')} xử lý ${t(terms, 'hoSo')}` `` |
`app/server/overview.js`, with `DEFAULT_TERMS, t, T`; in `summarize`, `const terms = input.terms ?? DEFAULT_TERMS` before the first card; `activityOf` (182, called at 176) gains a last argument `terms`:

| Lines | New |
|---|---|
| 98, 101 | `` `${T(terms, 'deNghi')} đang xử lý` ``, `` `${T(terms, 'deNghi')} kết thúc trong kỳ` `` |
| 100, 109, 117 | `` `${T(terms, 'vanBan')} còn hiệu lực` ``, `` `${T(terms, 'vanBan')} nhóm tôi cấp trong kỳ` ``, `` `${T(terms, 'vanBan')} đã cấp trong kỳ` `` |
| 114, 115, 116, 155 | `` `${T(terms, 'hoSo')} đang chạy` ``, `` `${T(terms, 'hoSo')} chờ quá 3 ngày` ``, `` `${T(terms, 'hoSo')} kết thúc trong kỳ` ``, `` `${T(terms, 'hoSo')} đến` `` |
| 207, 208 | `` `Đã cấp ${t(terms, 'vanBan')}${label}` ``, `` `Đã thu hồi ${t(terms, 'vanBan')}${label}` `` |
`app/server/index.js`: import `t, T` too, and inside `buildApp`, after `clearConfigCache()`:
```js
// The organization's word at the moment a text is built. Cached, and never fails.
const words = async () => (await loadConfig(gw, await bffToken(), app.log)).terms
const w = async (key) => t(await words(), key)
const W = async (key) => T(await words(), key)
```

| Lines | New |
|---|---|
| 110, 165, 464 | `` `Bạn không được khởi tạo ${await w('quyTrinh')} này` ``; `` `Chưa có bước kiểm tra trước cho ${await w('quyTrinh')} này.` ``; `` `Bạn không phụ trách duyệt ${await w('quyTrinh')} này` `` |
| 191-193 | `` `Điều kiện trong ${await w('hoSo')} hiện chưa đạt. Hãy liên hệ ${await w('donVi')} xử lý để kiểm tra hoặc làm rõ.` ``; `` `Hãy kiểm tra lại nội dung theo cảnh báo; ${await w('nguoiDuyet')} sẽ quyết định.` ``; `` `AI chưa kiểm tra được nội dung; bạn vẫn có thể gửi để ${await w('nguoiDuyet')} đọc.` `` |
| after 222, 250, 575 | `const { terms } = await loadConfig(gw, svc, req.log)` |
| 237, 274 | `` currentTask?.name ?? `${T(terms, 'hoSo')} đang được xử lý` ``; `` task?.name ?? `${T(terms, 'hoSo')} đang được xử lý` `` |
| 239, 275 | `status, done: Boolean(hist.endTime),` → `status, done: Boolean(hist.endTime), running: !hist.endTime && !currentTask,`; `status, done,` → `status, done, running: !done && !task,` |
| 242 | `requestGuidance(hist, v, currentTask, terms), revisions: parseRevisions(v.revisionHistory, terms),` |
| 254, 258 | `` `Không tìm thấy ${t(terms, 'hoSo')}` ``; `` `Bạn không có quyền xem ${t(terms, 'hoSo')} này` `` |
| 269, 270, 272 | `` text: `Gửi ${t(terms, 'deNghi')}` ``; ``parseRevisions(v.revisionHistory, terms).map((r) => ({ at: r.at, text: `Bổ sung ${t(terms, 'hoSo')}` }))``; `` text: `Đã cấp ${t(terms, 'vanBan')}` `` |
| 334, 472, 595 | `parseRevisions(v.revisionHistory, await words())`; the same; `parseRevisions(v.revisionHistory, terms)` |
| 363, 364, 367 | `` `Chỉ ${await w('nguoiGui')} được bổ sung ${await w('hoSo')}` ``; `revisionVariables(props, previous, draft.values, user.username, await words())`; `` `Hãy nêu rõ thông tin ${await w('nguoiGui')} cần bổ sung` `` |
| 368 | `parseRevisions(previous.revisionHistory, await words()).length`, `` `${await W('hoSo')} đã bổ sung 50 lần; hãy liên hệ ${await w('donVi')} xử lý` `` |
| 404, 417 | `` `Hãy chọn từ 1 đến ${MAX_BATCH} ${await w('hoSo')}` ``; `` `${await W('hoSo')} chưa được AI xác nhận là hợp lệ, hãy xem từng ${await w('hoSo')}` `` |
| 497 | `const hoSo = await w('hoSo')` on the line before the `return` at 495, and `${hoSo}` for each of the four `hồ sơ` in `scope` |
| 539, 557, 558, 563 | `` `Không tìm thấy ${await w('vanBan')}` ``; `` `Chỉ ${await w('donVi')} đã cấp ${await w('vanBan')} được thu hồi` ``; `` `${await W('vanBan')} này đã bị thu hồi` `` twice (the `includes` at 563 stays) |
| 547 | `` `${T(terms, 'vanBan')} này không có file PDF` ``, with `const { terms } = await loadConfig(gw, await bffToken(), req.log)` as the first line of the route at 543: the `.catch` callback is not async |
| 697 | `return summarize({ view, username,` → `return summarize({ terms, view, username,` |
`app/web/dev/fixtures.js`: line 152 `revisions: [], ...r,` → `revisions: [], running: !r.done && !task, ...r,`; line 207 `done: r.done, taskId: r.taskId ?? null,` → `done: r.done, running: r.running, taskId: r.taskId ?? null,`.

- [ ] **Step 4: `issuing.js` and `documents.js`**
`issuing.js`: import `DEFAULT_TERMS, t, T` from `./terms.js`; extend to `import { readConfig, loadConfig } from './config.js'`. Replace line 12 and lines 15-16 (`QUOTA_ERROR` stays), `errorMessage`, and the head of `issueHandler`:
```js
const systemError = (terms) => `Lỗi hệ thống khi cấp ${t(terms, 'vanBan')}, vui lòng duyệt lại`
const budgetError = (terms) => `Định mức còn lại của ${t(terms, 'donVi')} không còn đủ (vừa có ${t(terms, 'deNghi')} khác được duyệt). ` +
  `${T(terms, 'hoSo')} tự động chuyển lên cấp duyệt cao hơn để phê duyệt vượt khung.`
export function errorMessage(err, terms = DEFAULT_TERMS) {
  const detail = String(err?.detail ?? '')
  if (detail.includes('"message":"quota:')) return QUOTA_ERROR
  if (detail.includes('"message":"dinh-muc:')) return budgetError(terms)
  return systemError(terms)
}
// The words current when the worker runs; the message is stored as written. Cached, and it must not add a failure here.
async function currentTerms() {
  try { return (await loadConfig(gw, await bffToken())).terms } catch { return DEFAULT_TERMS }
}
export function issueHandler(log, steps = { findIssued, issue, terms: currentTerms }) {
```
and line 110: `return notIssued(errorMessage(e, steps.terms ? await steps.terms() : DEFAULT_TERMS))`.
`documents.js`, import `DEFAULT_TERMS, t, T` from `./terms.js`:

| Line | Old | New |
|---|---|---|
| 23 | `publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:8000') {` | `publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:8000', terms = DEFAULT_TERMS) {` |
| 28 | `` code: `Mã văn bản: ${id}`, `` | `` code: `Mã ${t(terms, 'vanBan')}: ${id}`, `` |
| 57 | `orgName = ORG_NAME, student,` | `orgName = ORG_NAME, terms = DEFAULT_TERMS, student,` |
| 94 | `page.drawText('Người duyệt:',` | ``page.drawText(`${T(terms, 'nguoiDuyet')}:`,`` |
| 97, 166 | `drawQrFooter(pdf, page, regular, bold, id, anchor)` | `drawQrFooter(pdf, page, regular, bold, id, anchor, terms)` |
| 108, 109 | `…id, anchor) {`, `footerText(id, anchor)` | `…id, anchor, terms) {`, `footerText(id, anchor, undefined, terms)` |
| 118 | `page.drawText(text.code, { x: textX, y: MARGIN + (text.anchor ? 28 : 14), size: 9, font: regular })` | `// A 40-character word beside a 36-character code would leave the page.`<br>`const codeSize = Math.min(9, 9 * (PAGE.width - MARGIN - textX) / regular.widthOfTextAtSize(text.code, 9))`<br>`page.drawText(text.code, { x: textX, y: MARGIN + (text.anchor ? 28 : 14), size: codeSize, font: regular })` |
| 124 | `printNationalHeader = true, title,` | `printNationalHeader = true, terms = DEFAULT_TERMS, title,` |
| 157 | `heading('Nội dung hồ sơ')` | ``heading(`Nội dung ${t(terms, 'hoSo')}`)`` |
| 185 | `orgName: ctx.orgName, student: ctx.student,` | `orgName: ctx.orgName, terms: ctx.terms, student: ctx.student,` |

- [ ] **Step 5: Run everything and see it pass**
Run: `cd app && npm test`. Expected: all pass; tests that pin default text are unchanged, `prompt-freeze` included.
Run: `git diff --stat app/server/screening.js app/eval/screening.js app/processes` — expected empty.

- [ ] **Step 6: Commit**: `git add app/server app/web/dev/fixtures.js`, then `git commit -m "feat: BFF text and PDF labels use the organization's words, and requests say running with a flag"`

---

### Task 6: Words through the screens, and the organization's name in the shell

**Files:**
- Create: `app/web/src/terms.js`
- Modify: `app/web/src/main.js`, `app/web/src/layout/nav.js`, `app/web/src/layout/Sidebar.vue:4,35,37`, `app/web/src/layout/Topbar.vue:24`, `app/web/src/App.vue:7,114,118,159,160`, `app/web/src/ui/status.js:16-22`, `app/web/src/inbox.js:49-50`, the `app/web/src/screens/*.vue` below, `app/web/index.html:8`, `app/web/src/verify.js`, `scripts/e2e-ui.mjs:71`, `app/web/dev/shots.mjs`
- Test: `app/web/src/terms.test.js` (new), `app/web/src/layout/nav.test.js`, `app/web/src/ui/status.test.js:4,15,16`, `app/web/src/design.test.js`
**Interfaces:**
- Consumes: `GET /api/config` shape; `running` on requests and timelines; mock `?long=1`.
- Produces, `app/web/src/terms.js`: `DEFAULT_TERMS`; `config` (Vue `shallowRef` of `{ orgName, terms, printNationalHeader }`); `t(key)`; `T(key)`; `capitalize(word)`; `applyConfig(answer)`; `startupConfig(api, ms = 5000) -> Promise<void>`, never rejects. From `nav.js`: `pages()` replacing the constant `PAGES`.
**Agent:** `worker-sonnet` (exact rows; `design.test.js` catches a missed one).

- [ ] **Step 1: Write the failing tests**
`app/web/src/terms.test.js`:
```js
// SPDX-License-Identifier: Apache-2.0
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_TERMS as SERVER_TERMS } from '../../server/terms.js'
import { DEFAULT_TERMS, config, t, T, applyConfig, startupConfig } from './terms.js'
import { pages, navGroups } from './layout/nav.js'
import { requestStatus } from './ui/status.js'
afterEach(() => applyConfig({ orgName: '', terms: {}, printNationalHeader: true }))
test('the two copies of the defaults are equal, and they are the words before an answer', () => {
  assert.deepEqual({ ...DEFAULT_TERMS }, { ...SERVER_TERMS })
  assert.equal(t('hoSo'), 'hồ sơ')
  assert.equal(T('donVi'), 'Đơn vị')
  assert.equal(pages().tasks.title, 'Hộp việc')
})
test('an answer changes the words every caller reads, also a page list built after import', () => {
  applyConfig({ orgName: 'Công ty', terms: { hopViec: 'việc của tôi', deNghi: 'Yêu cầu', hoSo: 'KPI' }, printNationalHeader: false })
  assert.equal(config.value.orgName, 'Công ty')
  assert.equal(pages().tasks.title, 'Việc của tôi')
  assert.equal(t('deNghi'), 'yêu cầu')
  assert.equal(t('hoSo'), 'KPI')
  assert.equal(navGroups({ roles: [], taskCount: 0, hasInsights: false }).flatMap((g) => g.items).find((i) => i.id === 'tasks').title, 'Việc của tôi')
})
test('a running request reads without "Đang chờ" whatever hồ sơ is called', () => {
  assert.equal(requestStatus({ done: false, running: true, status: 'Phiếu yêu cầu đang được xử lý' }), 'Phiếu yêu cầu đang được xử lý')
})
test('the app still mounts when /api/config fails or never answers', async () => {
  await startupConfig(async () => { throw new Error('down') })
  assert.equal(t('hoSo'), 'hồ sơ')
  const started = Date.now()
  await startupConfig(() => new Promise(() => {}), 20)
  assert.ok(Date.now() - started < 2000)
  assert.equal(t('hoSo'), 'hồ sơ')
  await startupConfig(async () => ({ orgName: 'A', terms: { hoSo: 'phiếu' }, printNationalHeader: true }))
  assert.equal(t('hoSo'), 'phiếu')
})
```
`app/web/src/layout/nav.test.js`: import `pages` instead of `PAGES`, and every `PAGES.x` becomes `pages().x`.
`app/web/src/ui/status.test.js`: line 4 drops `RUNNING` from the import; lines 15, 16 become `assert.equal(requestStatus({ done: false, running: true, status: 'Hồ sơ đang được xử lý' }), 'Hồ sơ đang được xử lý')` and the same with `taskId: 'task-1'`.
Append to `app/web/src/design.test.js`:
```js
// Spec §11: a word of the dictionary written literally is a word the organization cannot change. The public verification
// page keeps fixed words on purpose (spec §4.6), so verify.js is not scanned. An entry here needs a reason.
const DICTIONARY = /hồ sơ|đề nghị|văn bản|quy trình|người gửi|người duyệt|người nhận|đơn vị|phòng ban|hộp việc/i
const LITERAL_ALLOWED = []
const uncommented = (text) => text.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '')
test('no dictionary word is written literally on a screen', () => {
  for (const [file, text] of sources()) {
    if (!file.endsWith('.vue') && !['layout/nav.js', 'inbox.js', 'ui/status.js'].includes(file)) continue
    uncommented(text).split('\n').forEach((line, i) => {
      if (DICTIONARY.test(line) && !LITERAL_ALLOWED.some((a) => line.includes(a))) assert.fail(`${file}:${i + 1}: ${line.trim()}`)
    })
  }
})
```
In `app/web/dev/shots.mjs`, before the `// Extra checks per screen` comment:
```js
// The longest name and words the settings screen accepts, with no spaces (mock ?long=1): nothing may push the page sideways.
async function longWords(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  for (const as of ACCOUNTS) {
    for (const id of Object.keys(SCREENS)) {
      const target = targetOf(id, as)
      if (target && await go(page, `?as=${as}&long=1`, target)) await noSideScroll(page, `long/${as}/${id}`)
    }
  }
  await page.close()
}
```
and as the first statement of the main `try {` (the one whose `finally` closes the browser): `if (wanted.includes('long')) { await longWords(browser); console.log(failures ? 'long: lỗi' : 'long: đạt'); await browser.close(); process.exit(failures ? 1 : 0) }`.

- [ ] **Step 2: Run them and see them fail**
Run: `cd app && node --test web/src/terms.test.js web/src/layout/nav.test.js web/src/ui/status.test.js web/src/design.test.js`. Expected: FAIL: `terms.js` not found; `design.test.js` names the first literal.

- [ ] **Step 3: `terms.js`, `main.js`, `nav.js`, `status.js`, `inbox.js`**
`app/web/src/terms.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// The organization's name and words on screen. The defaults are declared again here (see server/terms.js) because web code
// does not import from server/; terms.test.js asserts the two are equal. No module may call t or T at top level: main.js
// fills this after the imports have run, so a value computed at import would keep the default words for good.
import { shallowRef } from 'vue'
export const DEFAULT_TERMS = Object.freeze({
  hoSo: 'hồ sơ', deNghi: 'đề nghị', vanBan: 'văn bản', quyTrinh: 'quy trình', nguoiGui: 'người gửi',
  nguoiDuyet: 'người duyệt', nguoiNhan: 'người nhận', donVi: 'đơn vị', phongBan: 'phòng ban', hopViec: 'hộp việc',
})
export const config = shallowRef({ orgName: '', terms: { ...DEFAULT_TERMS }, printNationalHeader: true })
export function applyConfig(answer) {
  config.value = { orgName: answer?.orgName ?? '', terms: { ...DEFAULT_TERMS, ...answer?.terms }, printNationalHeader: answer?.printNationalHeader !== false }
}
const firstRest = ([first = '', ...rest]) => [first, rest.join('')]
export function capitalize(word) {
  const [first, rest] = firstRest(word)
  return first.toLocaleUpperCase('vi') + rest
}
const wordOf = (key) => config.value.terms[key] ?? DEFAULT_TERMS[key]
// The word for mid-sentence. "Phiếu yêu cầu" typed with a capital reads wrong there; "KPI" must not become "kPI".
export function t(key) {
  const word = wordOf(key)
  if (!/^\p{Lu}\p{Ll}/u.test(word)) return word
  const [first, rest] = firstRest(word)
  return first.toLocaleLowerCase('vi') + rest
}
export const T = (key) => capitalize(wordOf(key))
// Before mounting. A failure or a BFF that does not answer keeps the default words: a blank page would be worse than a
// default word. `api` is passed in so tests need no Keycloak.
export async function startupConfig(api, ms = 5000) {
  let timer
  const late = new Promise((resolve) => { timer = setTimeout(resolve, ms) })
  try {
    const answer = await Promise.race([api('/config'), late])
    if (answer) applyConfig(answer)
  } catch { /* the defaults stay */ } finally {
    clearTimeout(timer)
  }
}
```
`app/web/src/main.js`: imports become `import { kc, api } from './api.js'` plus `import { startupConfig } from './terms.js'`; between `await kc.init(…)` and `createApp` add `await startupConfig(api)`.
`app/web/src/layout/nav.js`: replace lines 4-14 with:
```js
import { t, T } from '../terms.js'
// A function, not a constant: the words are known only after main.js has read /api/config.
export const pages = () => ({
  overview: { title: 'Tổng quan', desc: 'Số liệu và việc nổi bật theo vai trò của bạn.', icon: '⌂' },
  catalog: { title: `Danh mục ${t('quyTrinh')}`, desc: `Các ${t('quyTrinh')} bạn được gửi, nhóm theo ${t('phongBan')}.`, icon: '▦' },
  new: { title: `Tạo ${t('deNghi')}`, desc: `Chọn ${t('quyTrinh')}, điền biểu mẫu và kiểm tra trước khi gửi.`, icon: '＋' },
  mine: { title: `${T('deNghi')} của tôi`, desc: `Theo dõi trạng thái và bổ sung ${t('hoSo')} khi được yêu cầu.`, icon: '↗' },
  track: { title: `Theo dõi ${t('hoSo')}`, desc: 'Các bước đã qua, bước hiện tại và bước còn lại.', icon: '↗' },
  tasks: { title: T('hopViec'), desc: `${T('hoSo')} đang chờ bạn duyệt hoặc bổ sung.`, icon: '✓' },
  docs: { title: T('vanBan'), desc: `${T('vanBan')} đã cấp: tải bản PDF, thu hồi khi cần.`, icon: '▤' },
  insights: { title: 'Vướng mắc', desc: `Những điểm ${t('hoSo')} thường phải bổ sung hoặc bị từ chối.`, icon: '◉' },
  admin: { title: `Quản lý ${t('quyTrinh')}`, desc: `Triển khai ${t('quyTrinh')} mới và xem các ${t('quyTrinh')} đang chạy.`, icon: '⚙' },
})
```

| Line | Old | New |
|---|---|---|
| 17 | `const PROCESS = 'Quy trình'` | delete; `T('quyTrinh')` at its uses (31, 54, 55) |
| 23 | `const item = (id, extra = {}) => ({ id, title: PAGES[id].title, icon: PAGES[id].icon, ...extra })` | `const item = (id, extra = {}) => { const page = pages()[id]; return { id, title: page.title, icon: page.icon, ...extra } }` |
| 31 | `'Tất cả quy trình', icon: PAGES.catalog.icon` | `` `Tất cả ${t('quyTrinh')}`, icon: pages().catalog.icon `` |
| 53, 56 | `PAGES[pageOf(route)]`, `PAGES.mine.title` | `pages()[pageOf(route)]`, `pages().mine.title` |
`app/web/src/ui/status.js`, replace lines 16-22:
```js
// The status line of a request row or timeline ({ done, running, status, taskId? }): the outcome, or the BFF's running text,
// as they are; the open step as "Đang chờ bạn: …" when it is the user's own task (taskId), otherwise "Đang chờ …". The flag,
// not the text: the BFF builds that text from the organization's words.
export function requestStatus(r) {
  if (r.done || r.running) return r.status
  return r.taskId ? `Đang chờ bạn: ${r.status}` : `Đang chờ ${r.status}`
}
```
`app/web/src/inbox.js`, import `t, T` from `./terms.js`; 49: `` `Tất cả ${t('quyTrinh')} (${tasks.length})` ``; 50: `` `${T('quyTrinh')} đã chọn (0)` ``.

- [ ] **Step 4: The shell**

| File | Line | Old | New |
|---|---|---|---|
| `app/web/src/App.vue` | 7 | `import { PAGES, navGroups,` | `import { pages, navGroups,`, and add `import { config, t } from './terms.js'` |
| `app/web/src/App.vue` | 114 | `PAGES[pageOf(route.value)]` | `pages()[pageOf(route.value)]` |
| `app/web/src/App.vue` | 118 | `` `${title.value} · DX-OS` `` | `` `${title.value} · ${config.value.orgName \|\| 'DX-OS'}` `` |
| `app/web/src/App.vue` | 159, 160 | `Không mở được hồ sơ này:`, `Về hộp việc` | `Không mở được {{ t('hoSo') }} này:`, `Về {{ t('hopViec') }}` |
| `app/web/src/layout/Sidebar.vue` | 4 | `import { ref, onMounted, onBeforeUnmount } from 'vue'` | `import { ref, computed, onMounted, onBeforeUnmount } from 'vue'`, `import { config } from '../terms.js'`, and in the script `const org = computed(() => config.value.orgName)`, `const orgInitial = computed(() => ([...org.value][0] ?? '').toLocaleUpperCase('vi'))` |
| `app/web/src/layout/Sidebar.vue` | 35 | `aria-hidden="true">T</span>` | `aria-hidden="true">{{ orgInitial }}</span>` |
| `app/web/src/layout/Sidebar.vue` | 37 | `<span class="block truncate font-medium">Trình duyệt số</span>` | `<span class="block truncate font-medium" :title="org">{{ org }}<template v-if="!org">&nbsp;</template></span>` |
| `app/web/src/layout/Topbar.vue` | 24 | `＋ Tạo đề nghị` | `＋ Tạo {{ t('deNghi') }}`, and `import { t } from '../terms.js'` |
| `app/web/index.html` | 8 | `<title>Trình duyệt số · DX-OS</title>` | `<title>DX-OS</title>` |
| `scripts/e2e-ui.mjs` | 71 | `` check(`${name}: title names the page`, /· DX-OS$/.test(seen.title), seen.title) `` | `` check(`${name}: title names the page and the organization`, seen.title.endsWith(` · ${ORG}`), seen.title) `` |
| `scripts/e2e-ui.mjs` | after 15 | | `const ORG = process.env.ORG_NAME \|\| env.ORG_NAME \|\| 'TRƯỜNG ĐẠI HỌC DX-OS (BẢN DEMO)'` |
`DX-OS` at `Sidebar.vue:29` and `verify.html:16` is the product's wordmark and stays. In `app/web/src/verify.js`, right after the `if (mine !== latest) return` that follows `await res.json()`, add:
```js
    // verify.html says DX-OS until the answer names who issued this paper.
    if (result.org_name) document.title = `Kiểm tra văn bản · ${result.org_name}`
```

- [ ] **Step 5: The screens**
Add `import { t, T } from '../terms.js'` to each `.vue` below, using what it needs. No template shadows `t`; the `(t) =>` callbacks at `Tasks.vue:33,40,44`, `TaskDetail.vue:23`, `Overview.vue:113` do not call it. New text only: the old is the same with the default word, and a static attribute holding a word becomes a bound one (`title="…"` → `` :title="`…`" ``). `<script setup>` level is per instance, so calling `t` there is fine.

| File | Line: new text |
|---|---|
| Catalog | 40 `Đang tải danh mục {{ t('quyTrinh') }}…`; 41 `Hiện chưa có {{ t('quyTrinh') }} nào bạn được gửi {{ t('deNghi') }}.`; 56 `{{ T('vanBan') }}: ` and `` `Không cấp ${t('vanBan')}` ``; 58 `` `Gửi ${t('deNghi')}: ${processTitle(p)}` ``; 59 `Gửi {{ t('deNghi') }}` |
| NewRequest | 52 ``run(`Đang kiểm tra ${t('hoSo')}…`, checkDraft)``; 78 aria-label `` `Tạo ${t('deNghi')}` ``; 79 title `` `Bạn không được gửi ${t('quyTrinh')} này` ``; 80 `{{ T('quyTrinh') }} không có trong…`; 82 `Về danh mục {{ t('quyTrinh') }}`; 87 description `` `Mẫu ${t('deNghi')}` ``; 102 `…trước khi tạo {{ t('hoSo') }}.`; 116 `{{ T('hoSo') }} được kiểm tra lại sau khi gửi và do {{ t('nguoiDuyet') }} quyết định.`; 121 `Gửi {{ t('deNghi') }}` |
| MyRequests | 17 `label: T('deNghi')`; 24 title `` `${T('deNghi')} đã gửi` ``; 25 search-label `` `Tìm theo tiêu đề, ${t('quyTrinh')}, trạng thái…` ``; 26 `` `Bạn chưa gửi ${t('deNghi')} nào.` `` |
| Overview | 74 `` ` · tính trên 1000 ${t('hoSo')} gần nhất` ``; 81 `` `${T('hoSo')} đến và đã xử lý mỗi ngày…` ``; 97 `label: T('deNghi')`; 105 `label: T('quyTrinh')`; 151 title `` `${T('hoSo')} đến và đã xử lý` ``; 154 title `` `${T('hoSo')} theo ${t('quyTrinh')}` ``; 155 empty `` `Chưa có ${t('hoSo')} nào trong kỳ.` ``; 157 title `` `${T('deNghi')} đang chạy` ``; 159 empty `` `Không có ${t('deNghi')} nào đang chạy.` ``; 182 title `` `Theo ${t('quyTrinh')}` ``; 183 empty `` `Chưa có ${t('quyTrinh')} nào trong phạm vi.` ``; 192 title `` `Định mức theo ${t('donVi')}` `` |
| RequestTrack | 51 `\|\| T('deNghi')`; 63 `Xem {{ t('vanBan') }}`; 81 `` `Không hiển thị được ${t('hoSo')} này.` `` |
| TaskDetail | 77 `` `${task.process} · ${t('nguoiGui')}: ${task.initiator}` `` (old: `người đề nghị`); 90 `Chưa cấp được {{ t('vanBan') }}:`; 96 `{{ T('nguoiGui') }} đã bổ sung`; 121 `{{ T('hoSo') }} thỏa các điều kiện của {{ t('quyTrinh') }}.`; 145 `Nêu rõ thông tin {{ t('nguoiGui') }} cần bổ sung trong ô Ý kiến. {{ T('hoSo') }} sẽ được trả về để {{ t('nguoiGui') }} cập nhật.` |
| Tasks | 54, 60 `label: T('hoSo')`; 55 `label: T('quyTrinh')`; 69 `{{ t('hoSo') }} hợp lệ`; 71 search-label `` `Tìm theo tiêu đề, ${t('nguoiGui')}…` `` (old: `người đề nghị`); 74 `:label="T('quyTrinh')"` |
| Documents | 60 `` title: `Đã thu hồi ${t('vanBan')}` ``; 64 `label: T('vanBan')`; 76 title `` `${T('vanBan')} đã cấp` ``; 78 search-label `` `Tìm theo loại ${t('vanBan')}, họ tên, mã…` `` and `` `Chưa có ${t('vanBan')} nào.` ``; 84 `{{ T('hoSo') }} của {{ t('nguoiNhan') }} đã thay đổi…`; 98 title `` `Thu hồi ${t('vanBan')}` `` |
| Insights | 39 `Mỗi nhóm kèm {{ t('hoSo') }} nguồn để {{ t('nguoiDuyet') }} đối chiếu…`; 41 `{{ T('quyTrinh') }}`; 51 label `` `${T('hoSo')} được xem` ``; 55 `…lấy từ {{ t('hoSo') }} thực tế.`; 56 `…trong các {{ t('hoSo') }} được xem.`; 58 `{{ group.count }} {{ t('hoSo') }}`; 61 `Xem minh chứng từ {{ t('hoSo') }}`; 64 `Mở {{ t('hoSo') }} đang xử lý`; 65 `Mã {{ t('hoSo') }}:` |
| Admin | 55 title `` `Triển khai ${t('quyTrinh')}` ``; 57 `Tệp {{ t('quyTrinh') }}`; 60 `{{ T('hoSo') }} đang chạy giữ luật cũ.`; 69 title `` `${T('quyTrinh')} đã triển khai` ``; 70 `` `Chưa có ${t('quyTrinh')} nào.` `` |
"người đề nghị" becomes `nguoiGui`, not `người ${t('deNghi')}`: a custom "phiếu yêu cầu" would give "người phiếu yêu cầu".

- [ ] **Step 6: Run the tests and see them pass**
Run: `cd app && npm test && npm run build`. Expected: all pass, `design.test.js` included; the build succeeds. `grep -c 'Trình duyệt số' app/dist/index.html` gives `0`.

- [ ] **Step 7: The longest words at 390 px**
Start vite and run the browser check as Global Constraints says, with `web/dev/shots.mjs long`.
Expected: `long: đạt`. Each `FAIL long/<account>/<screen>` is a real overflow: add `wrap-anywhere min-w-0` to the element holding the word (the class `verify.js` already uses) and rerun. Likely places: the page heading in `AppShell.vue`, the crumb in `Topbar.vue`, a `UiPanel` title. Then run `web/dev/shots.mjs` with no argument: expected `Tất cả kiểm tra đạt`.

- [ ] **Step 8: Commit**: `git add app/web scripts/e2e-ui.mjs`, then `git commit -m "feat: screens use the organization's words, and the shell and page titles its name"`

---

### Task 7: Settings screen with its routing

**Files:**
- Create: `app/web/src/screens/Settings.vue`
- Modify: `app/web/src/router.js`, `app/web/src/layout/nav.js`, `app/web/src/App.vue`, `app/web/dev/api.mock.js`, `app/web/dev/fixtures.js`, `app/web/dev/shots.mjs`
- Test: `app/web/src/layout/nav.test.js`, `app/web/dev/parity.test.js`
**Interfaces:**
- Consumes: `config`, `applyConfig`, `DEFAULT_TERMS`, `capitalize`, `t` from `app/web/src/terms.js`; `validateConfig` from `app/server/terms.js` (mock only).
- Produces: route `settings: 'cai-dat'` in `ROUTES`; `pages().settings`; a `settings` sidebar item for `ban-giam-doc`, group Quản lý; `F.canConfigure(who)`.
**Agent:** `worker-sonnet` (exact code given).

- [ ] **Step 1: Write the failing tests**
Append to `app/web/src/layout/nav.test.js`:
```js
test('the settings page is for ban-giam-doc only, under Quản lý', () => {
  const ids = (roles) => navGroups({ roles, taskCount: 0, hasInsights: false }).flatMap((g) => g.items).map((i) => i.id)
  assert.ok(ids(['ban-giam-doc']).includes('settings'))
  assert.ok(!ids(['quan-tri-quy-trinh']).includes('settings'))
  assert.ok(!ids(['nhan-vien']).includes('settings'))
  assert.deepEqual(navGroups({ roles: ['ban-giam-doc'], taskCount: 0, hasInsights: false }).at(-1).label, 'Quản lý')
  assert.equal(crumbOf(route('settings')), 'Quản lý / Cài đặt')
  assert.equal(itemOf(route('settings')), 'settings')
})
```
Append to `app/web/dev/parity.test.js`:
```js
test('the mock refuses the settings as the BFF does', async () => {
  const app = await real(USER.admin)
  try { await app.call('PUT', '/api/admin/config', { orgName: null, terms: {}, printNationalHeader: true }, 403) } finally { await app.close() }
  assert.equal(F.canConfigure('admin'), false)
  assert.equal(F.canConfigure('lead'), true)
})
```
Add to `app/web/dev/shots.mjs`, in `SCREENS`: `settings: (as) => (as === 'lead' ? ['settings'] : null),`. In `behaviour(browser)`, at its start:
```js
  if (want('behaviour') || want('settings')) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    report(await go(page, '?as=lead', ['settings']), 'cài đặt: lead mở được')
    await noSideScroll(page, 'cài đặt/lead/390')
    await page.locator('#settings-word-hoSo').fill('phiếu yêu cầu')
    await page.getByRole('button', { name: 'Lưu cài đặt' }).click()
    await settle(page)
    report(await page.getByRole('navigation', { name: 'Chức năng' }).getByRole('button', { name: 'Cài đặt' }).count() === 1, 'cài đặt: mục trên menu')
    report(!(await go(page, '?as=sv', ['settings'])), 'cài đặt: sv bị chuyển về tổng quan')
    report(!(await go(page, '?as=admin', ['settings'])), 'cài đặt: quản trị quy trình bị chuyển về tổng quan')
    await page.close()
  }
```

- [ ] **Step 2: Run them and see them fail**
Run: `cd app && node --test web/src/layout/nav.test.js web/dev/parity.test.js`. Expected: FAIL on the new tests; `router.test.js` is untouched and stays green.

- [ ] **Step 3: Route, nav, App, mock**

| File | Old | New |
|---|---|---|
| `app/web/src/router.js` | `admin: 'quan-ly',` | `admin: 'quan-ly',`<br>`settings: 'cai-dat',` |
| `app/web/src/layout/nav.js`, in `pages()` | the `admin:` line | keep it, add `settings: { title: 'Cài đặt', desc: 'Tên tổ chức và các từ ngữ dùng trên giao diện.', icon: '⚙' },` |
| `app/web/src/layout/nav.js` | `const manage = [hasInsights && item('insights'), roles.includes('quan-tri-quy-trinh') && item('admin')].filter(Boolean)` | `const manage = [hasInsights && item('insights'), roles.includes('quan-tri-quy-trinh') && item('admin'), roles.includes('ban-giam-doc') && item('settings')].filter(Boolean)` |
| `app/web/src/layout/nav.js` | `['insights', 'admin'].includes(route.name)` | `['insights', 'admin', 'settings'].includes(route.name)` |
| `app/web/src/App.vue` | `import Admin from './screens/Admin.vue'` | same, then `import Settings from './screens/Settings.vue'` |
| `app/web/src/App.vue` | `if (route.value.name === 'admin') return roles.includes('quan-tri-quy-trinh')` | same, then `if (route.value.name === 'settings') return roles.includes('ban-giam-doc')` |
| `app/web/src/App.vue` | `<Admin v-if="route.name === 'admin' && allowed" :roles="roleCatalog" :busy="busy" />` | same, then `<Settings v-if="route.name === 'settings' && allowed" :busy="busy" />` |
| `app/web/dev/fixtures.js`, end | | `// As the BFF's CONFIG_ROLE: a process administrator may not change the whole organization.`<br>`export const canConfigure = (who) => rolesOf(who).includes('ban-giam-doc')` |
| `app/web/dev/api.mock.js`, imports | | `import { validateConfig, configFrom } from '../../server/terms.js'` |
In `app/web/dev/api.mock.js`, after the `/config` line:
```js
  if (method === 'PUT' && route === '/admin/config') {
    if (!F.canConfigure(who)) throw new Error('Bạn không có quyền đổi cài đặt của tổ chức')
    const f = validateConfig(body, F.config().orgName)
    state.config = configFrom(f, F.config().orgName)
    return state.config
  }
```

- [ ] **Step 4: The screen**
`app/web/src/screens/Settings.vue`:
```vue
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The organization's name, its words and the national header. Only ban-giam-doc reaches this (App.vue, and the BFF again). -->
<script setup>
import { reactive, ref, inject, onMounted } from 'vue'
import { api } from '../api.js'
import { RUN } from '../run.js'
import { DEFAULT_TERMS, config, applyConfig, capitalize, t } from '../terms.js'
import { toast } from '../ui/toast.js'
import { control } from '../ui/classes.js'
import UiPanel from '../ui/UiPanel.vue'
import UiField from '../ui/UiField.vue'
import UiButton from '../ui/UiButton.vue'
import UiDialog from '../ui/UiDialog.vue'
defineProps({ busy: String })
const run = inject(RUN)
const keys = Object.keys(DEFAULT_TERMS)
const form = reactive({ name: '', words: Object.fromEntries(keys.map((k) => [k, ''])), header: true })
const restoring = ref(false)
// A word equal to the default shows as empty, with the default as placeholder: it has not been changed.
function fill() {
  form.name = config.value.orgName
  for (const k of keys) form.words[k] = config.value.terms[k] === DEFAULT_TERMS[k] ? '' : config.value.terms[k]
  form.header = config.value.printNationalHeader
}
function saved(answer, title) {
  applyConfig(answer)
  fill()
  toast({ title })
}
const save = () => run('Đang lưu…', async () => {
  saved(await api('/admin/config', { method: 'PUT', body: { orgName: form.name, terms: form.words, printNationalHeader: form.header } }), 'Đã lưu cài đặt')
})
const restore = () => run('Đang khôi phục…', async () => {
  saved(await api('/admin/config', { method: 'PUT', body: { orgName: null, terms: {}, printNationalHeader: true } }), 'Đã khôi phục mặc định')
  restoring.value = false
})
// Read again: another administrator may have saved since this tab started.
onMounted(() => run('Đang tải…', async () => {
  applyConfig(await api('/config'))
  fill()
}))
fill()
</script>
<template>
  <form class="flex flex-col gap-4" @submit.prevent="save">
    <UiPanel title="Tổ chức" :description="`Thay đổi chỉ áp dụng cho ${t('vanBan')} cấp từ nay; ${t('vanBan')} đã cấp giữ nguyên.`">
      <div class="flex flex-col gap-4">
        <UiField id="settings-name" label="Tên tổ chức" required hint="Tối đa 100 ký tự; in trên giấy và trang kiểm tra công khai.">
          <input id="settings-name" v-model="form.name" :class="control" maxlength="100" required />
        </UiField>
        <label class="flex items-center gap-2.25">
          <input id="settings-header" v-model="form.header" type="checkbox" />
          <span>In quốc hiệu "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM" trên giấy</span>
        </label>
      </div>
    </UiPanel>
    <UiPanel title="Từ ngữ" description="Để trống thì dùng từ mặc định. Viết như giữa câu, ví dụ: phiếu yêu cầu. Từ do AI viết không đổi theo.">
      <div class="grid gap-4 md:grid-cols-2">
        <UiField v-for="k in keys" :id="`settings-word-${k}`" :key="k" :label="capitalize(DEFAULT_TERMS[k])">
          <input :id="`settings-word-${k}`" v-model="form.words[k]" :class="control" maxlength="40" :placeholder="DEFAULT_TERMS[k]" />
        </UiField>
      </div>
      <template #footer>
        <UiButton :disabled="!!busy" @click="restoring = true">Khôi phục mặc định</UiButton>
        <UiButton type="submit" variant="primary" :disabled="!!busy">Lưu cài đặt</UiButton>
      </template>
    </UiPanel>
  </form>
  <UiDialog :open="restoring" danger title="Khôi phục mặc định"
    description="Tên tổ chức trở về tên lúc cài đặt, các từ ngữ về mặc định và giấy in lại quốc hiệu." confirm-label="Khôi phục"
    :busy="!!busy" @close="restoring = false" @confirm="restore" />
</template>
```
`UiButton` defaults to `type="button"`, so the restore button does not submit the form.

- [ ] **Step 5: Run the tests and see them pass**
Run: `cd app && npm test && npm run build`. Expected: all pass, `design.test.js` included (the labels come from `DEFAULT_TERMS`, not literals).

- [ ] **Step 6: Screenshots and keyboard**
Run `web/dev/shots.mjs settings behaviour` as Global Constraints says. Expected: `cài đặt: …` lines OK, `Tất cả kiểm tra đạt`. Read `web/dev/shots/lead-settings-390.png` and `-1440.png` by eye: labels align and the word grid collapses to one column at 390. Tab through the form: name, switch, the 10 words, restore, save; Esc closes the dialog.

- [ ] **Step 7: Commit**: `git add app/web`, then `git commit -m "feat: settings screen for the organization's name and words, for ban-giam-doc"`

---

### Task 8: Wording guard, and both stacks end to end

**Files:**
- Create: `app/examples/school-words.txt`, `app/server/school-words.js`, `scripts/wording-guard.mjs`
- Modify: `scripts/e2e-sach.sh`, `app/server/example.test.js:13,27`
- Test: `app/server/school-words.test.js` (new)
**Interfaces:**
- Produces: `loadWords(url) -> string[]`; `findSchoolWords(text, words, orgName = '') -> string[]`. `scripts/wording-guard.mjs` reads env `ADMIN_TOKEN`, `STAFF_TOKEN`, `TASK_TOKEN`, `TASK_ID`, `DOC_ID`, `PDF_FILE`, exits 1 on a hit; E1 adds `/admin/builder/catalog` to its `ADMIN_PATHS`.
**Agent:** `worker-sonnet` (exact code given; running both stacks takes patience, not judgement).

- [ ] **Step 1: Write the failing tests**
`app/server/school-words.test.js`:
```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadWords, findSchoolWords } from './school-words.js'
const list = new URL('../examples/school-words.txt', import.meta.url)
const skip = existsSync(list) ? false : 'app/examples is absent'
const words = skip ? [] : loadWords(list)
test('the list skips its comments and holds the 24 words of the spec', { skip }, () => {
  assert.equal(words.length, 24)
  assert.ok(!words.some((w) => w.startsWith('#')))
})
test('case-insensitive, composed or decomposed, whole words only', { skip }, () => {
  assert.deepEqual(findSchoolWords('Hồ sơ SINH VIÊN', words), ['SINH VIÊN'])
  assert.deepEqual(findSchoolWords('Tờ trình'.normalize('NFD'), words), ['Tờ trình'])
  assert.deepEqual(findSchoolWords('mở khóa, khoan, khoai, ctsvx', words), [])
  assert.deepEqual(findSchoolWords('{"nhan":"Khoa"}', words), ['Khoa'])
})
test('the organization\'s own name is not a hit, even wrapped on two lines of a paper', { skip }, () => {
  const name = 'TRƯỜNG ĐẠI HỌC Y (BẢN DEMO)'
  assert.deepEqual(findSchoolWords('TRƯỜNG ĐẠI\n  HỌC Y (BẢN DEMO) xong', words, name), [])
  assert.deepEqual(findSchoolWords(`${name} và sinh viên`, words, name), ['sinh viên'])
})
test('no screen source holds a word of the list', { skip }, () => {
  const root = fileURLToPath(new URL('../web/', import.meta.url))
  const files = [join(root, 'index.html'), join(root, 'verify.html')]
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.(vue|js)$/.test(e.name) && !e.name.endsWith('.test.js')) files.push(p) } }
  walk(join(root, 'src'))
  for (const f of files) {
    const text = readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
    assert.deepEqual(findSchoolWords(text, words), [], f)
  }
})
```
`app/server/example.test.js`: import `loadWords, findSchoolWords` from `./school-words.js`; line 13 becomes `const WORDS = present ? loadWords(new URL('../examples/school-words.txt', import.meta.url)) : []`; line 27 becomes `assert.deepEqual(findSchoolWords(readFileSync(new URL(f, dir), 'utf8'), WORDS), [], f)`.

- [ ] **Step 2: Run them and see them fail**
Run: `cd app && node --test server/school-words.test.js server/example.test.js`. Expected: FAIL: `school-words.js` not found.

- [ ] **Step 3: The list, the matcher, the guard**
`app/examples/school-words.txt`:
```text
# SPDX-License-Identifier: Apache-2.0
# Words a company must never read on a clean deployment (spec §4.8). Read by scripts/wording-guard.mjs and app/server/example.test.js.
sinh viên
học sinh
giảng viên
học phần
đề cương
học kỳ
khoa
bộ môn
trường đại học
trường học
ctsv
phòng đào tạo
tờ trình
cán bộ
hiệu trưởng
giấy xác nhận
kỷ luật
tín chỉ
mssv
mã số sinh viên
nghĩa vụ quân sự
vay vốn
trình duyệt số
bản demo
```
`app/server/school-words.js`:
```js
// SPDX-License-Identifier: Apache-2.0
// The matcher of the wording guard (spec §4.8), shared by the test of the examples and scripts/wording-guard.mjs.
import { readFileSync } from 'node:fs'
export const loadWords = (url) => readFileSync(url, 'utf8').split('\n').map((l) => l.trim().normalize('NFC')).filter((l) => l && !l.startsWith('#'))
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const oneLine = (s) => s.normalize('NFC').replace(/\s+/g, ' ')
// Whitespace collapses first: a paper wraps the organization's name on two lines, and it must still be recognized and removed.
export function findSchoolWords(text, words, orgName = '') {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  const name = oneLine(orgName).trim()
  const rest = name ? oneLine(text).split(name).join(' ') : oneLine(text)
  return rest.match(pattern) ?? []
}
```
`scripts/wording-guard.mjs`:
```js
#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The wording guard (spec §4.8): nothing a company can reach holds a school word. API answers as administrator and staff,
// static HTML, the built JS and CSS those pages name, one issued paper, and the login page. Not covered: the rendered DOM
// beyond strings in the bundle, and model output. Run by scripts/e2e-sach.sh, which has the tokens and the ids.
import { execFileSync } from 'node:child_process'
import { loadWords, findSchoolWords } from '../app/server/school-words.js'
const { ADMIN_TOKEN, STAFF_TOKEN, TASK_TOKEN, TASK_ID, DOC_ID, PDF_FILE } = process.env
const PUB = 'http://localhost:8000'
const WORDS = loadWords(new URL('../app/examples/school-words.txt', import.meta.url))
const BOTH_PATHS = ['/config', '/roles', '/processes', '/tasks', '/requests', '/documents', '/overview', '/insights/processes']
// Part E1 adds /admin/builder/catalog here.
const ADMIN_PATHS = ['/admin/processes']
const bearer = (token) => ({ headers: { authorization: `Bearer ${token}` } })
async function get(url, options) {
  const res = await fetch(url, options)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}
const orgName = JSON.parse(await get(`${PUB}/api/config`, bearer(ADMIN_TOKEN))).orgName
let hits = 0
function scan(where, text) {
  const found = findSchoolWords(text, WORDS, orgName)
  console.log(`${found.length ? 'FAIL' : 'ok  '} wording: ${where}${found.length ? ` (${[...new Set(found)].join(', ')})` : ''}`)
  hits += found.length
}
for (const path of BOTH_PATHS) {
  scan(`admin ${path}`, await get(`${PUB}/api${path}`, bearer(ADMIN_TOKEN)))
  scan(`staff ${path}`, await get(`${PUB}/api${path}`, bearer(STAFF_TOKEN)))
}
for (const path of ADMIN_PATHS) scan(`admin ${path}`, await get(`${PUB}/api${path}`, bearer(ADMIN_TOKEN)))
scan('a task', await get(`${PUB}/api/tasks/${TASK_ID}`, bearer(TASK_TOKEN)))
scan('public verification', await get(`${PUB}/public/verify/${DOC_ID}`))
// The pages, and every asset they name, following the imports inside the bundles.
const seen = new Set()
async function crawl(path) {
  if (seen.has(path)) return
  seen.add(path)
  const text = await get(PUB + path)
  scan(`static ${path}`, text)
  for (const m of text.matchAll(/\/?assets\/[\w.-]+\.(?:js|css)/g)) await crawl(`/${m[0].replace(/^\//, '')}`)
}
await crawl('/')
await crawl(`/v/${DOC_ID}`)
scan('the paper', execFileSync('pdftotext', ['-layout', PDF_FILE, '-'], { encoding: 'utf8' }))
const login = new URL('http://localhost:8080/realms/dxos/protocol/openid-connect/auth')
for (const [k, v] of Object.entries({ client_id: 'dxos-web', response_type: 'code', scope: 'openid', redirect_uri: `${PUB}/` })) login.searchParams.set(k, v)
scan('the login page', await get(login))
console.log(hits ? `${hits} school words found` : 'No school word found')
process.exit(hits ? 1 : 0)
```

- [ ] **Step 4: Run the unit tests and see them pass**
Run: `cd app && npm test`. Expected: all pass. A hit in `no screen source holds a word` names a file: fix the wording there, in this task.

- [ ] **Step 5: Extend `scripts/e2e-sach.sh`**
After the line `present "quan.tri signs in with DEMO_USER_PASSWORD" "${tokens[admin]}"`, add:
```bash
# The stored name and words persist in the volume and this script promises to be safe to rerun: start from the defaults.
restore() { status admin PUT /admin/config '{"orgName":null,"terms":{},"printNationalHeader":true}'; }
check "settings: back to the defaults" 200 "$(restore)"
check "settings: the name is ORG_NAME again" "$ORG" "$(call admin GET /config | jq -r .orgName)"
check "registry: 3 roles on a clean deployment, plus what this script imported" true \
  "$(sql "SELECT string_agg(ma, ',' ORDER BY ma) FROM api.vai_tro" | grep -qE '^ban-giam-doc,nhan-vien,quan-tri-quy-trinh(,tp-hanh-chinh)?$' && echo true || echo false)"
check "registry: 2 sources on a clean deployment" can_bo,dinh_muc_con_lai "$(sql "SELECT string_agg(view, ',' ORDER BY view) FROM api.nguon_du_lieu")"
```
Before the line `[ "$fail" = 0 ] && echo "All checks passed"`, add (`status` and `call` pass `-X "$2"`, so PUT needs no helper change):
```bash
# --- 9. The wording guard: nothing a company can reach holds a school word.
title4="Đề nghị kiểm tra từ ngữ ($run)"
call nv.minh POST /requests "$(jq -nc --arg p "$def" --arg t "$title4" '{processId:$p, values:{title:$t, note:"Kiểm tra từ ngữ."}}')" >/dev/null
task4=$(wait_task tp.hung "$title4")
present "the guard has an open task to read" "$task4"
pdf=$(mktemp)
curl -s -o "$pdf" -H "Authorization: Bearer ${tokens[nv.minh]}" "$APP/documents/$doc_id/pdf"
if ADMIN_TOKEN=${tokens[admin]} STAFF_TOKEN=${tokens[nv.minh]} TASK_TOKEN=${tokens[tp.hung]} TASK_ID=$task4 DOC_ID=$doc_id PDF_FILE=$pdf node scripts/wording-guard.mjs; then
  check "no school word anywhere" true true
else
  check "no school word anywhere" true false
fi
rm -f "$pdf"
check "the head closes the guard's task" 200 "$(status tp.hung POST "/tasks/$task4" '{"values":{"decision":"tu-choi","comment":"Chỉ để kiểm tra"}}')"
# --- 10. A rename: a new paper carries the new name and word, and an old one keeps its own.
check "settings: staff may not change them" 403 "$(status nv.minh PUT /admin/config '{"orgName":null,"terms":{},"printNationalHeader":true}')"
NEW_ORG="Công ty Đổi Tên ($run)"
check "settings: ban-giam-doc changes them" 200 "$(status admin PUT /admin/config "$(jq -nc --arg n "$NEW_ORG" '{orgName:$n, terms:{hoSo:"phiếu yêu cầu"}, printNationalHeader:false}')")"
check "settings: a bad name is refused" 400 "$(status admin PUT /admin/config '{"orgName":"a\"b","terms":{},"printNationalHeader":true}')"
check "settings: everyone reads the new name" "$NEW_ORG" "$(call nv.minh GET /config | jq -r .orgName)"
title5="Đề nghị sau khi đổi tên ($run)"
docs_now=$(call nv.minh GET /documents | jq length)
call nv.minh POST /requests "$(jq -nc --arg p "$def" --arg t "$title5" '{processId:$p, values:{title:$t, note:"Giấy mới mang tên mới."}}')" >/dev/null
task5=$(wait_task tp.hung "$title5")
check "the head approves after the rename" 200 "$(status tp.hung POST "/tasks/$task5" '{"values":{"decision":"duyet"}}')"
doc5=$(newest_doc nv.minh "$docs_now")
present "the paper after the rename" "$doc5"
pdf=$(mktemp)
curl -s -o "$pdf" -H "Authorization: Bearer ${tokens[nv.minh]}" "$APP/documents/$doc5/pdf"
text5=$(pdftotext -layout "$pdf" - 2>/dev/null | tr '\n' ' ' | tr -s ' ')
rm -f "$pdf"
check "the new paper shows the new name" true "$(grep -qF "$NEW_ORG" <<<"$text5" && echo true || echo false)"
check "the new paper shows the new word" true "$(grep -qF 'Nội dung phiếu yêu cầu' <<<"$text5" && echo true || echo false)"
check "the new paper has no national header when switched off" false "$(grep -qF 'CỘNG HÒA' <<<"$text5" && echo true || echo false)"
check "its verification page shows the same name" "$NEW_ORG" "$(curl -s "$PUB/public/verify/$doc5" | jq -r .org_name)"
check "the older paper keeps its name" "$ORG" "$(curl -s "$PUB/public/verify/$doc_id" | jq -r .org_name)"
check "the ledger still verifies" true "$(sql 'SELECT api.verify_ledger()' | jq -r .ok)"
check "settings: restored at the end" 200 "$(restore)"
check "settings: the name is ORG_NAME after the restore" "$ORG" "$(call admin GET /config | jq -r .orgName)"
```

- [ ] **Step 6: Run the clean stack**
The two stacks use the same host ports, so the demo stops for this. The new project gets its own empty volumes.
```bash
export COMPOSE_PROJECT_NAME=dxose2e; docker compose stop
export COMPOSE_PROJECT_NAME=dxossach DEMO_DATA=false KEYCLOAK_REALM_FILE=./platform/keycloak/realm-sach.json ORG_NAME='Công ty Cổ phần Ánh Dương'
docker compose up -d --build
scripts/e2e-sach.sh 2>&1 | tail -60
```
Expected: `All checks passed` and `No school word found`. A `FAIL wording:` line names the place and the word: fix it at its source, `docker compose up -d --build`, rerun. Rerun once more when green, to prove rerunning holds. Then:
```bash
docker compose down -v
unset COMPOSE_PROJECT_NAME DEMO_DATA KEYCLOAK_REALM_FILE ORG_NAME
```

- [ ] **Step 7: Run the demo stack, upgraded**
```bash
export COMPOSE_PROJECT_NAME=dxose2e
docker compose up -d --build
docker compose exec -T postgres psql -U postgres -Atc "SELECT view, md5(cot::text) FROM api.nguon_du_lieu ORDER BY 1; SELECT count(*) FROM api.vai_tro"
scripts/e2e.sh 2>&1 | tail -5
```
Then `scripts/e2e-ui.mjs` as Global Constraints says. Expected: the 5 md5 values of Global Constraints and `11`; `e2e.sh` all passed; `e2e-ui` no `FAIL`. Do not edit the demo's settings. No eval run: nothing changed the prompts, `prompt-freeze` proves it in `npm test`.

- [ ] **Step 8: Commit**: `git add app/examples/school-words.txt app/server/school-words.js app/server/school-words.test.js app/server/example.test.js scripts/wording-guard.mjs scripts/e2e-sach.sh`, then `git commit -m "test(e2e): wording guard on a clean deployment, and a rename that reaches a new paper only"`

---

### Task 9: Login theme (droppable)

**Files:**
- Create: `platform/keycloak/themes/dxos/login/theme.properties`, `platform/keycloak/themes/dxos/login/messages/messages_vi.properties`
- Modify: `docker-compose.yml:40`, `platform/keycloak/realm-dxos.json`, `platform/keycloak/realm-sach.json`, `scripts/e2e-ui.mjs:42`
- Test: `app/server/realm.test.js`, `scripts/e2e-ui.mjs`
**Interfaces:**
- Produces: realm fields `loginTheme: 'dxos'`, `internationalizationEnabled: true`, `defaultLocale: 'vi'`, `supportedLocales: ['vi']`. Selectors `#username`, `#password`, `#kc-login` stay.
**Agent:** `worker-sonnet` (exact files; the check is whether it renders).
**If it does not render** after Step 5 (a theme error page, an English page, mojibake, or the selectors gone), do not debug beyond two attempts. `kcadm.sh update realms/dxos -s loginTheme=keycloak.v2 -s internationalizationEnabled=false`, then `git checkout -- docker-compose.yml platform scripts/e2e-ui.mjs app/server/realm.test.js`, `git clean -fd platform/keycloak/themes`, `docker compose up -d keycloak`, and report "§4.7 dropped: <what was seen>". An English page has no school word and the app works; Task 10 then writes the "dropped" variant.

- [ ] **Step 1: Write the failing tests**
Append to `app/server/realm.test.js`:
```js
test('both realms use the Vietnamese login theme, which names no organization', { skip }, () => {
  for (const realm of [demo, sach]) {
    assert.equal(realm.loginTheme, 'dxos')
    assert.equal(realm.internationalizationEnabled, true)
    assert.equal(realm.defaultLocale, 'vi')
    assert.deepEqual(realm.supportedLocales, ['vi'])
  }
  // The realm is imported once: a name changed in the app could not follow it here.
  const messages = readFileSync(new URL('themes/dxos/login/messages/messages_vi.properties', dir), 'utf8')
  for (const line of ['loginTitle=Đăng nhập', 'loginTitleHtml=Đăng nhập', 'loginAccountTitle=Đăng nhập']) assert.ok(messages.includes(line), line)
  assert.ok(!messages.includes('{0}'))
})
```
In `scripts/e2e-ui.mjs`, after line 42 `await page.waitForSelector('#username', { timeout: 30_000 })`:
```js
  check(`${user}: the login page is in Vietnamese`, (await page.locator('body').innerText()).includes('Đăng nhập'))
```

- [ ] **Step 2: Run them and see them fail**
Run: `cd app && node --test server/realm.test.js`. Expected: FAIL on the new test.

- [ ] **Step 3: The theme**
`platform/keycloak/themes/dxos/login/theme.properties`:
```properties
# SPDX-License-Identifier: Apache-2.0
# Keycloak ships no Vietnamese messages: on a realm set to vi the stock page renders in English.
parent=keycloak.v2
locales=vi
```
`platform/keycloak/themes/dxos/login/messages/messages_vi.properties` (keys from `messages_en.properties` of Keycloak 26.0.8; the v2 page takes its heading from `loginAccountTitle`):
```properties
# SPDX-License-Identifier: Apache-2.0
loginTitle=Đăng nhập
loginTitleHtml=Đăng nhập
loginAccountTitle=Đăng nhập
doLogIn=Đăng nhập
doForgotPassword=Quên mật khẩu?
doCancel=Hủy
doSubmit=Gửi
doBack=Quay lại
doContinue=Tiếp tục
doTryAgain=Thử lại
doLogout=Đăng xuất
username=Tên đăng nhập
usernameOrEmail=Tên đăng nhập hoặc email
email=Email
password=Mật khẩu
passwordNew=Mật khẩu mới
passwordConfirm=Xác nhận mật khẩu
showPassword=Hiện mật khẩu
hidePassword=Ẩn mật khẩu
rememberMe=Ghi nhớ đăng nhập
requiredFields=Các mục bắt buộc
restartLoginTooltip=Đăng nhập lại
backToLogin=&laquo; Quay lại đăng nhập
backToApplication=&laquo; Quay lại ứng dụng
updatePasswordTitle=Đổi mật khẩu
errorTitle=Có lỗi xảy ra
errorTitleHtml=Có lỗi xảy ra
pageExpiredTitle=Trang đã hết hạn
pageExpiredMsg1=Để bắt đầu đăng nhập lại
pageExpiredMsg2=Để tiếp tục đăng nhập
loginTimeout=Quá thời gian đăng nhập. Hãy đăng nhập lại từ đầu.
invalidUserMessage=Tên đăng nhập hoặc mật khẩu không đúng.
invalidPasswordMessage=Mật khẩu không đúng.
missingUsernameMessage=Hãy nhập tên đăng nhập.
missingPasswordMessage=Hãy nhập mật khẩu.
notMatchPasswordMessage=Mật khẩu xác nhận không khớp.
accountDisabledMessage=Tài khoản đã bị khóa, hãy liên hệ người quản trị.
accountTemporarilyDisabledMessage=Tài khoản đang tạm khóa, hãy liên hệ người quản trị hoặc thử lại sau.
expiredCodeMessage=Hết thời gian đăng nhập. Hãy đăng nhập lại.
sessionNotActiveMessage=Phiên đăng nhập không còn hiệu lực.
cookieNotFoundMessage=Không tìm thấy cookie. Hãy bật cookie trong trình duyệt.
staleCodeMessage=Trang này không còn hiệu lực, hãy quay lại ứng dụng và đăng nhập lại.
```
`docker-compose.yml`, in `keycloak.volumes`, after the realm line (40) add `      - ./platform/keycloak/themes/dxos:/opt/keycloak/themes/dxos:ro`.
In each of `platform/keycloak/realm-dxos.json` and `realm-sach.json`, after `"registrationAllowed": false,` add:
```json
  "loginTheme": "dxos",
  "internationalizationEnabled": true,
  "defaultLocale": "vi",
  "supportedLocales": ["vi"],
```

- [ ] **Step 4: Run the unit tests and see them pass**
Run: `cd app && npm test`. Expected: all pass.

- [ ] **Step 5: Apply to the running stack and sign in**
Keycloak imports a realm only once, so a running one takes the settings by command. Task 10 documents this command.
```bash
export COMPOSE_PROJECT_NAME=dxose2e
docker compose up -d keycloak
set -a; . ./.env; set +a
KC=/opt/keycloak/bin/kcadm.sh
docker compose exec -T keycloak $KC config credentials --server http://localhost:8080 --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
docker compose exec -T keycloak $KC update realms/dxos -s loginTheme=dxos -s internationalizationEnabled=true -s defaultLocale=vi -s 'supportedLocales=["vi"]'
AUTH='http://localhost:8080/realms/dxos/protocol/openid-connect/auth?client_id=dxos-web&response_type=code&scope=openid&redirect_uri=http://localhost:8000/'
curl -s "$AUTH" | grep -c 'Đăng nhập'
```
Expected: at least 1. Then run `ONLY=2280600001` `scripts/e2e-ui.mjs` as Global Constraints says: no `FAIL`, including "the login page is in Vietnamese".
Then prove a new deployment gets it by itself, on throwaway volumes:
```bash
docker compose stop
export COMPOSE_PROJECT_NAME=dxossach DEMO_DATA=false KEYCLOAK_REALM_FILE=./platform/keycloak/realm-sach.json ORG_NAME='Công ty Cổ phần Ánh Dương'
docker compose up -d keycloak
until curl -sf http://localhost:8080/realms/dxos >/dev/null; do sleep 3; done
curl -s "$AUTH" | grep -c 'Đăng nhập'
docker compose down -v; unset DEMO_DATA KEYCLOAK_REALM_FILE ORG_NAME
export COMPOSE_PROJECT_NAME=dxose2e; docker compose up -d
```
Expected: at least 1.

- [ ] **Step 6: Commit**: `git add platform/keycloak docker-compose.yml scripts/e2e-ui.mjs app/server/realm.test.js`, then `git commit -m "feat(login): Vietnamese login page through a Keycloak theme"`

---

### Task 10: Documentation for E0

**Files:**
- Modify: `README.md:50,141,182,218,324`, `CHANGELOG.md`, `docs/guides/dung-cho-to-chuc.md`, `docs/guides/them-quy-trinh.md`, `docs/architecture.md`
**Interfaces:** Consumes the outcome of Task 9. E1 adds the flags `ca_nhan` and `cot_nhom_duyet` to the template written here (§7.3). §12's designer parts, the design-system file, and the notes in direction §8, §13.1 and part A §5.6 belong to E1 and E2.
**Agent:** `worker-sonnet` (exact text given).

- [ ] **Step 1: Write the failing check**
```bash
grep -c "Giấy mẫu không có file PDF" README.md
grep -c "vẫn có mặt nhưng trống" docs/guides/dung-cho-to-chuc.md
grep -c "thêm một view trong \`app/sql/004_lien_thong.sql\`" docs/guides/them-quy-trinh.md
grep -c "app/sql/to-chuc" docs/guides/dung-cho-to-chuc.md
```
Expected now: `1`, `1`, `1`, `0`. Done when: `0`, `0`, `0`, at least `1`.

- [ ] **Step 2: `README.md`**

| Line | Old | New |
|---|---|---|
| 50 | `## Tầng 2: Trình duyệt số` | `## Tầng 2: ứng dụng duyệt và cấp văn bản` |
| 141 | `Ứng dụng Trình duyệt số` | `Ứng dụng` |
| 182 | `báo "Giấy mẫu không có file PDF"` | `báo "Văn bản này không có file PDF"` |
| 218 | `` `ORG_NAME` là tên đơn vị cấp in trên giấy và hiện trên trang kiểm chứng (vẫn đọc `SCHOOL_NAME` nếu chưa đặt `ORG_NAME`). `` | `` `ORG_NAME` là tên ban đầu của tổ chức (vẫn đọc `SCHOOL_NAME` nếu chưa đặt `ORG_NAME`). Giữ biến này, ứng dụng cần nó khi khởi động; đổi tên ở màn hình **Cài đặt**, và đừng sửa `ORG_NAME` sau khi đã cấp giấy đầu tiên, vì trang kiểm chứng dùng nó cho các giấy cấp trước khi tên được niêm phong trong sổ. `` |
| 324 | `` Tên đơn vị cấp in trên giấy đọc từ `ORG_NAME` (vẫn đọc `SCHOOL_NAME` nếu chưa đặt `ORG_NAME`). `` | `` Tên in trên giấy: tên đã lưu ở màn hình **Cài đặt**, nếu chưa lưu thì `ORG_NAME`. Tên được niêm phong trong sổ cùng giấy. `` |
Add a section after the one holding line 218:
```markdown
### Tên và từ ngữ của tổ chức

Dùng được ngay với các từ chuẩn, không cần cấu hình gì trước. Người có vai trò `ban-giam-doc` đổi tên tổ chức, 10 từ thường gặp (hồ sơ, đề nghị, văn bản, quy trình, người gửi, người duyệt, người nhận, đơn vị, phòng ban, hộp việc) và công tắc in quốc hiệu ở màn hình **Cài đặt**. Thay đổi chỉ áp dụng cho giấy cấp từ nay. Giới hạn:

- Văn bản do AI viết không đổi theo từ ngữ: màn hình có thể ghi "phiếu yêu cầu" trong khi lý do của AI ghi "hồ sơ"; lời nhắc của AI được giữ nguyên như đã đo.
- Trang đăng nhập không hiện tên tổ chức.
- Trang kiểm chứng công khai và các thông báo chỉ dành cho quản trị (`validate.js`, `ownership.js`, `deploy.js`) giữ từ mặc định.
- Ai giữ vai trò `ban-giam-doc` cũng điều khiển màn hình này, tức tên được niêm phong trên giấy mới.
- Hai cột "trong 7 ngày" của `dinh_muc_con_lai` chỉ đếm `duyet-to-trinh`, nên không được đăng ký cho tổ chức khác.
- Mã đơn vị trên thẻ của người duyệt hiện nguyên mã ở bản sạch, trừ khi nguồn khai `gia_tri`.
```
If Task 9 was dropped, the second bullet ends `, và vẫn bằng tiếng Anh.`

- [ ] **Step 3: `docs/guides/dung-cho-to-chuc.md`**
- In "Bạn nhận được gì", after the first sentence, add: `Bản mới có đúng 3 vai trò, 2 nguồn dữ liệu (can_bo, dinh_muc_con_lai) và 2 mẫu văn bản (phieu-xac-nhan-chung, phieu-phe-duyet).`
- In "Giới hạn hiện tại", delete the bullets beginning "**Mẫu văn bản và nguồn dữ liệu của trường vẫn có mặt nhưng trống.**", "**Quốc hiệu cố định.**", "**`documentTemplate` = `giay-xac-nhan` qua được", "**Mã đơn vị trong "Dữ liệu liên thông".**". In "**Một tổ chức cho mỗi bản cài.**", `một ORG_NAME` becomes `một tên tổ chức`.
- In the paragraph beginning `Script đọc `.env``, after "và sổ nguyên vẹn", add: `, không còn từ ngữ của trường ở API, trang tĩnh, bundle, giấy và trang đăng nhập, và một lần đổi tên chỉ tới giấy mới`.
- Add before "## Giới hạn hiện tại":
````markdown
## Đổi tên và từ ngữ

Đăng nhập bằng tài khoản có vai trò `ban-giam-doc`, mở **Quản lý › Cài đặt**. Giữ `ORG_NAME` trong `.env`, vì ứng dụng cần nó khi khởi động, và đổi tên ở màn hình này. Đừng sửa `ORG_NAME` sau khi đã cấp giấy đầu tiên.

## Thêm nguồn dữ liệu của riêng bạn

Một nguồn là một tệp SQL trong `app/sql/to-chuc/`, thư mục được git bỏ qua và được nạp sau cùng, trên mọi bản cài. Ví dụ `app/sql/to-chuc/100_kho.sql`:

```sql
-- SPDX-License-Identifier: Apache-2.0
CREATE OR REPLACE VIEW api.kho AS
SELECT ma_hang, ten_hang, coalesce(so_luong, 0) AS so_luong FROM kho_hang.ton_kho;

-- Cột đầu tiên (thu_tu 1) phải là cột khóa: biểu mẫu tra dòng theo cột này.
INSERT INTO api.nguon_du_lieu (view, nhan, phong_ban, cot) VALUES ('kho', 'Tồn kho', 'Kho vận', '{
  "ma_hang": {"nhan": "Mã hàng", "kieu": "text", "thu_tu": 1},
  "ten_hang": {"nhan": "Tên hàng", "kieu": "text", "thu_tu": 2},
  "so_luong": {"nhan": "Số lượng", "kieu": "number", "thu_tu": 3}}')
ON CONFLICT (view) DO UPDATE SET nhan = excluded.nhan, phong_ban = excluded.phong_ban, cot = excluded.cot;

-- Bắt buộc: schema api mặc định cấp mọi quyền cho app_user trên thứ tạo trong đó, và một view chạy với quyền của chủ nó,
-- nên thiếu dòng này thì người dùng cuối đọc được dữ liệu qua PostgREST.
REVOKE ALL ON api.kho FROM app_user, anon;
GRANT SELECT ON api.kho TO app_service;
NOTIFY pgrst, 'reload schema';
```

Chạy `docker compose up -d` để nạp. View không được trả `NULL`, vì Flowable không có kiểu biến null: dùng `coalesce`. Một tệp lỗi sẽ dừng `app-migrate` và ứng dụng không khởi động.

## Bản sạch đang chạy từ trước

`can_bo` và `dinh_muc_con_lai` tự chuyển sang nhãn trung tính khi nâng cấp, trừ nhãn bạn đã đổi. Ba nguồn và tám vai trò của trường vẫn nằm lại, vì SQL không biết quy trình đã triển khai có còn dùng chúng không. Nếu chắc chắn không dùng, xóa một lần:

```bash
docker compose exec -T postgres psql -U postgres <<'SQL'
DELETE FROM api.nguon_du_lieu WHERE view IN ('students', 'han_muc_giay', 'hoc_phan');
DELETE FROM api.vai_tro WHERE ma IN ('sinh-vien', 'ctsv', 'giang-vien', 'phong-dao-tao', 'tbm-cntt', 'tbm-qtkd', 'tp-hcth', 'tp-qtvt');
SQL
```
````
If the theme shipped, add a section "## Trang đăng nhập tiếng Việt": `Bản mới có sẵn. Bản đang chạy từ trước: Keycloak chỉ nạp realm một lần, nên chạy một lần:` followed by the `docker compose up -d keycloak`, `. ./.env` and two `kcadm.sh` commands of Task 9 Step 5.

- [ ] **Step 4: `docs/guides/them-quy-trinh.md`, `docs/architecture.md`, `CHANGELOG.md`**
`docs/guides/them-quy-trinh.md`:

| Old | New |
|---|---|
| ``dữ liệu phòng ban qua các view đã đăng ký trong bảng `api.nguon_du_lieu`.`` | same, then ``Bảng dưới là bản demo; bản sạch chỉ có `can_bo` và `dinh_muc_con_lai`, với nhãn trung tính.`` |
| ``Cần nguồn mới: thêm một view trong `app/sql/004_lien_thong.sql` và một dòng đăng ký vào `api.nguon_du_lieu` (tên view, nhãn, phòng ban, các cột).`` | ``Cần nguồn mới: một tệp SQL trong `app/sql/to-chuc/`, theo mẫu ở [Dùng cho một tổ chức khác](dung-cho-to-chuc.md#thêm-nguồn-dữ-liệu-của-riêng-bạn).`` |
| ``Mẫu văn bản: `giay-xac-nhan`, `ban-hanh-de-cuong`, `phieu-phe-duyet`, `phieu-xac-nhan-chung` (mặc định)`` | ``Mẫu văn bản: `phieu-xac-nhan-chung` (mặc định), `phieu-phe-duyet`; bản demo có thêm `giay-xac-nhan`, `ban-hanh-de-cuong` `` |
`docs/architecture.md`, after the paragraph at line 158 (`URL trong mã QR …`), add:
```markdown
Tên tổ chức, 10 từ ngữ và công tắc quốc hiệu nằm trong một dòng của `api.cau_hinh`, chỉ BFF đọc và ghi; `PUT /api/admin/config` dành cho `ban-giam-doc`. `loadConfig` giữ 30 giây và không bao giờ làm hỏng một route. Riêng bước `issue` đọc mới, và thêm `org_name` vào `metadata` của văn bản: chuỗi băm phủ `metadata`, nên giấy và trang kiểm chứng luôn cùng một tên, và các dòng cũ không đổi băm. Vai trò và nguồn của trường nằm trong `app/sql/demo/`; nguồn riêng của tổ chức nằm trong `app/sql/to-chuc/`, được git bỏ qua.
```
`CHANGELOG.md`, under `## [Unreleased]` › `### Added`, as the first bullets (plus `- Trang đăng nhập tiếng Việt.` if the theme shipped):
```markdown
- Bản sạch không còn chữ của trường: đúng 3 vai trò, 2 nguồn dữ liệu, 2 mẫu văn bản; vai trò và nguồn của trường chuyển sang `app/sql/demo/`, bản demo giữ nguyên từng byte những gì AI đọc.
- Màn hình **Cài đặt** cho `ban-giam-doc`: tên tổ chức, 10 từ ngữ, công tắc quốc hiệu, khôi phục mặc định. Tên được niêm phong trong sổ cùng từng giấy mới.
- Nguồn dữ liệu riêng trong `app/sql/to-chuc/`. Nhãn vai trò và nguồn đã đổi không còn bị ghi đè khi khởi động lại.
- Ghim lời nhắc AI (`app/eval/prompt-freeze.json`) và bộ kiểm tra từ ngữ trên bản sạch (`scripts/wording-guard.mjs`).
```

- [ ] **Step 5: Run the check and the tests**
Rerun the four `grep -c` of Step 1. Expected: `0`, `0`, `0`, at least `1`.
Run: `grep -L SPDX app/examples/school-words.txt app/sql/migrate.sh app/sql/006_cau_hinh.sql` — expected no output.
Run: `cd app && npm test` — expected all pass.

- [ ] **Step 6: Commit**: `git add README.md CHANGELOG.md docs/guides docs/architecture.md`, then `git commit -m "docs: the settings screen, a clean deployment's contents and an organization's own sources"`

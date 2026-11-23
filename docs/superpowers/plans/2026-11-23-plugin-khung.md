# Plugin framework (khung plugin) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let third parties add canvas blocks backed by their own services, installed from the admin UI, with the BFF brokering every job so zero-trust, the BPMN allowlist and traceability stay intact.

**Architecture:** A plugin is a `plugin.json` manifest plus an out-of-process service. The core stores manifests (`api.plugin`), creates one Keycloak client per plugin, renders one generic `plugin` canvas kind from the manifest, encodes it as an external-worker `serviceTask` (topic `plugin.<id>.v<major>`) with a `plugin_<taskId>` data object, and exposes `/api/plugin/jobs/*` where the BFF acquires the Flowable job on demand, passes only the bound inputs, validates the result and logs it (`api.plugin_run`).

**Tech Stack:** Node (Fastify BFF, `node:test`), Vue 3 canvas, PostgreSQL via PostgREST, Flowable 7.1 external-worker REST, Keycloak 26 admin API via APISIX `/identity`, Python 3 stdlib for the sample plugin.

**Spec:** `docs/superpowers/specs/2026-11-23-plugin-khung-design.md` (the contract; read the section your task names).

## Global Constraints

- Every new file starts with `// SPDX-License-Identifier: Apache-2.0` (or `#` / `<!--` form for Python, YAML, Vue, Markdown, SQL `--`).
- Manifest keys in English; every user-facing string (labels, problems, errors) in Vietnamese with diacritics.
- Topic format exactly `plugin.<id>.v<major>`; data object `plugin_<taskId>`; result variables `pl_<taskId>_port` and `pl_<taskId>_<writeId>`.
- Manifest limits: file ≤ 64 KB; `id` `^[a-z0-9]+(-[a-z0-9]+)*$` ≤ 29 (Keycloak client.id is varchar(36) and holds `plugin-<id>`); `config`/`reads`/`writes` ≤ 20 each; `ports` 1–5; enum `options` 1–30; result strings ≤ 2000 chars; longs `Number.isSafeInteger`; a `writes` id may not be `port`.
- Keycloak: the BFF may only create/modify clients whose `clientId` starts with `plugin-`.
- A token whose `azp` starts with `plugin-` is accepted only on `/api/plugin/*`; `/api/plugin/*` accepts only such tokens.
- No new npm or pip dependency.
- Web work follows `docs/design/DESIGN_SYSTEM.md` and reuses components from `app/web/src/ui/`.
- Commit messages: one line, no body, no Co-Authored-By trailer. Stage only your own files by explicit path (the tree may hold other sessions' changes).

## Testing cadence (put in every worker brief)

- Tests run from `app/`: `cd /home/giabao/dev/OLP/CORE-DX/app && systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 600 node --test <files>`.
- Per task: only the test files for the modules you touched. Shared core (DB schema, auth, `validate.js`): also run `server/__tests__/` and `server/workflow/__tests__/`.
- One test-running worker at a time on this machine. Never assert on fake-DOM node objects (`assert.equal(node, undefined)`); assert on model data or rendered strings.
- Full suite (`npm test` from `app/`) only at final review.

## File map

| File | Responsibility | Task |
|---|---|---|
| `app/server/plugins/manifest.js` | `checkManifest`, `topicOf`, `majorOf` (pure) | 1 |
| `docs/schema/plugin.schema.json` | JSON Schema 2020-12 of the manifest | 1 |
| `app/server/plugins/__tests__/fixtures/*.json` | shared valid/invalid manifests | 1 |
| `app/sql/028_plugin.sql` | `api.plugin`, `api.plugin_run`, grants | 2 |
| `app/server/plugins/registry.js` | DB access: list/get/save/enable, `enabledPlugins`, `logRun` | 2 |
| `app/server/plugins/keycloak.js` | create client, secret, strip default roles; `plugin-` guard | 2 |
| `platform/keycloak/realm-placetflow.json`, `platform/apisix/apisix.yaml` | client-admin rights and path whitelist | 2 |
| `app/server/infra/platform.js`, `app/server/index.js` | token rule (`verifyUser` refuses plugin tokens, `verifyPlugin`) | 3 |
| `app/server/plugins/routes.js` | `/api/admin/plugins*` | 4 |
| `app/server/canvas/*`, `app/server/workflow/bpmn.js` | `plugin` kind: model, shape, write, read, flow, checks, try | 5 |
| `app/server/workflow/validate.js`, `deploy.js`, callers | accept enabled plugin topics and `plugin_` objects | 6 |
| `app/server/plugins/broker.js` | `/api/plugin/jobs/*` | 7 |
| `app/server/builder/catalog.js` + `app/web/src/features/canvas/**` | catalog `plugins`, palette, panel, labels, findings, try | 8 |
| `app/web/src/features/system/PluginAdmin.vue` + router/App | admin page | 9 |
| `app/server/goi/parse.js`, `goi/routes.js` | `goi.json` `plugins` requirement | 10 |
| `plugins/mst-check/**`, `docker-compose.yml`, `.env` template | sample plugin | 11 |
| `docs/**`, `scripts/e2e-plugin.sh`, `CHANGELOG.md` | ADR 0012, guide, OpenAPI, docs, e2e | 12 |

## Waves (dependencies)

- Wave 1 (parallel): Task 1, Task 2, Task 3, Task 11 steps 1–3 (pure `mst.py` + tests).
- Wave 2 (parallel): Task 4 (needs 1, 2), Task 5 (needs 1), Task 10 (needs 2).
- Wave 3 (parallel): Task 6 (needs 2, 5), Task 7 (needs 2, 3, 5), Task 8 (needs 5), Task 9 (needs 4).
- Wave 4: Task 11 steps 4–7 (needs 5–7), then Task 12 (needs all).

Agents: Tasks 3 and 7 are security-critical (auth, job brokering) → `worker-sonnet` implements, `worker-opus` reviews. Task 2 grants Keycloak client-admin rights → `worker-opus` review. Others: `worker-sonnet` implement and review.

---

### Task 1: Manifest checker and JSON Schema

**Files:**
- Create: `app/server/plugins/manifest.js`
- Create: `docs/schema/plugin.schema.json`
- Create: `app/server/plugins/__tests__/fixtures/mst-check.json`, `.../bad-*.json` (see Step 1)
- Test: `app/server/plugins/__tests__/manifest.test.js`

**Interfaces:**
- Produces: `checkManifest(json: unknown) -> { manifest: object|null, problems: string[] }` (manifest is the input when `problems` is empty, else `null`); `topicOf(manifest) -> 'plugin.<id>.v<major>'`; `majorOf(version: string) -> number`; `MAX_MANIFEST = 64 * 1024`; `PLUGIN_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/`.

- [ ] **Step 1: Write fixtures and the failing test**

`fixtures/mst-check.json` is the manifest in spec section 1 (copy verbatim, including `$schema`). Bad fixtures, each a copy of it with one change:
`bad-unknown-key.json` (adds `"group": "Hệ thống"`), `bad-id.json` (`"id": "MST_Check"`), `bad-version.json` (`"version": "1.0"`), `bad-port-write.json` (adds `{ "id": "port", "label": "x", "type": "string" }` to `writes`), `bad-try.json` (`tryResult.port` = `"maybe"`), `bad-enum.json` (config enum with `"options": []`).

```js
// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { checkManifest, topicOf, majorOf, MAX_MANIFEST } from '../manifest.js'

const dir = new URL('./fixtures/', import.meta.url)
const load = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))

test('the sample manifest is valid', () => {
  const r = checkManifest(load('mst-check.json'))
  assert.deepEqual(r.problems, [])
  assert.equal(r.manifest.id, 'mst-check')
  assert.equal(topicOf(r.manifest), 'plugin.mst-check.v1')
})

for (const f of readdirSync(dir).filter((f) => f.startsWith('bad-'))) {
  test(`${f} is refused with a Vietnamese problem`, () => {
    const r = checkManifest(load(f))
    assert.equal(r.manifest, null)
    assert.ok(r.problems.length > 0)
    assert.match(r.problems.join(' '), /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i)
  })
}

test('limits and helpers', () => {
  assert.equal(majorOf('2.3.4'), 2)
  assert.deepEqual(checkManifest(null).problems.length > 0, true)
  const m = load('mst-check.json')
  m.description = 'x'.repeat(MAX_MANIFEST)
  assert.ok(checkManifest(m).problems.some((p) => p.includes('64 KB')))
  const many = load('mst-check.json')
  many.reads = Array.from({ length: 21 }, (_, i) => ({ id: `r${i}`, label: 'x', type: 'string' }))
  assert.equal(checkManifest(many).manifest, null)
  const dup = load('mst-check.json')
  dup.ports = [{ id: 'valid', label: 'A' }, { id: 'valid', label: 'B' }]
  assert.equal(checkManifest(dup).manifest, null)
  const tw = load('mst-check.json')
  tw.tryResult.writes = { normalized: 5 }
  assert.equal(checkManifest(tw).manifest, null)
})
```

- [ ] **Step 2: Run it, expect FAIL** (`Cannot find module '../manifest.js'`)

Run: `cd /home/giabao/dev/OLP/CORE-DX/app && systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 600 node --test server/plugins/__tests__/manifest.test.js`

- [ ] **Step 3: Implement `manifest.js`**

```js
// SPDX-License-Identifier: Apache-2.0
// Checks a plugin manifest (plugin.json, schema 1) before it is stored: the only description of a third-party block the
// core trusts. Unknown keys are refused, not ignored: a key we do not read is a promise we do not keep.
export const MAX_MANIFEST = 64 * 1024
export const PLUGIN_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/
const SPDX = /^[A-Za-z0-9.+-]+( (AND|OR|WITH) [A-Za-z0-9.+-]+)*$/
const ITEM_ID = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/
const TOP = ['$schema', 'schema', 'id', 'version', 'license', 'title', 'description', 'config', 'reads', 'writes', 'ports', 'tryResult', 'egress']
const VALUE_TYPES = ['string', 'long']

export const majorOf = (version) => Number(String(version).split('.')[0])
export const topicOf = (m) => `plugin.${m.id}.v${majorOf(m.version)}`

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max
const typed = (type, v) => (type === 'long' ? Number.isSafeInteger(v) : typeof v === 'string' && v.length <= 2000)

export function checkManifest(json) {
  const problems = []
  const bad = (p) => problems.push(p)
  if (!isObj(json)) return { manifest: null, problems: ['Tệp mô tả phải là một đối tượng JSON'] }
  if (Buffer.byteLength(JSON.stringify(json)) > MAX_MANIFEST) bad('Tệp mô tả vượt quá 64 KB')
  for (const k of Object.keys(json)) if (!TOP.includes(k)) bad(`Khóa không được hỗ trợ: ${k}`)
  if (json.schema !== 1) bad('schema phải là 1')
  if (!(typeof json.id === 'string' && json.id.length <= 29 && PLUGIN_ID.test(json.id))) bad('id chỉ gồm chữ thường, số và dấu gạch ngang, tối đa 29 ký tự')
  if (!(typeof json.version === 'string' && SEMVER.test(json.version))) bad('version phải theo SemVer, ví dụ 1.0.0')
  if (!(typeof json.license === 'string' && SPDX.test(json.license))) bad('license phải là mã SPDX, ví dụ Apache-2.0')
  if (!str(json.title, 60)) bad('title bắt buộc, tối đa 60 ký tự')
  if (json.description !== undefined && !(typeof json.description === 'string' && json.description.length <= 300)) bad('description tối đa 300 ký tự')

  const list = (name, max, each) => {
    const v = json[name]
    if (!Array.isArray(v)) return bad(`${name} phải là một danh sách`), []
    if (v.length > max) bad(`${name} có tối đa ${max} mục`)
    const seen = new Set()
    v.forEach((it, i) => {
      if (!isObj(it) || !ITEM_ID.test(it.id ?? '')) return bad(`${name}[${i}]: id không hợp lệ`)
      if (seen.has(it.id)) bad(`${name}: id ${it.id} bị trùng`)
      seen.add(it.id)
      each(it, `${name}.${it.id}`)
    })
    return v
  }
  const keys = (it, allowed, where) => { for (const k of Object.keys(it)) if (!allowed.includes(k)) bad(`${where}: khóa không được hỗ trợ ${k}`) }
  const label = (it, where, max = 60) => { if (!str(it.label, max)) bad(`${where}: label bắt buộc, tối đa ${max} ký tự`) }

  list('config', 20, (it, w) => {
    keys(it, ['id', 'label', 'type', 'options', 'required'], w); label(it, w)
    if (!['string', 'long', 'enum'].includes(it.type)) bad(`${w}: type phải là string, long hoặc enum`)
    if (it.required !== undefined && typeof it.required !== 'boolean') bad(`${w}: required phải là true hoặc false`)
    if (it.type === 'enum') {
      if (!Array.isArray(it.options) || it.options.length < 1 || it.options.length > 30) bad(`${w}: enum cần từ 1 đến 30 lựa chọn`)
      else it.options.forEach((o, i) => { if (!isObj(o) || !str(o.value, 60) || !str(o.label, 60) || Object.keys(o).length !== 2) bad(`${w}.options[${i}] cần đúng value và label`) })
    } else if (it.options !== undefined) bad(`${w}: chỉ kiểu enum mới có options`)
  })
  const valueList = (name) => list(name, 20, (it, w) => {
    keys(it, ['id', 'label', 'type'], w); label(it, w)
    if (!VALUE_TYPES.includes(it.type)) bad(`${w}: type phải là string hoặc long`)
  })
  valueList('reads')
  const writes = valueList('writes')
  if (writes.some((w) => w?.id === 'port')) bad('writes không được có id "port"')
  const ports = list('ports', 5, (it, w) => { keys(it, ['id', 'label'], w); label(it, w, 40) })
  if (Array.isArray(json.ports) && json.ports.length < 1) bad('ports cần ít nhất 1 nhánh ra')

  const t = json.tryResult
  if (!isObj(t) || Object.keys(t).some((k) => k !== 'port' && k !== 'writes')) bad('tryResult cần đúng port và writes')
  else {
    if (!ports.some((p) => p?.id === t.port)) bad('tryResult.port phải là một trong ports')
    const tw = isObj(t.writes) ? t.writes : null
    if (!tw) bad('tryResult.writes phải là một đối tượng')
    else {
      const declared = new Map(writes.filter(isObj).map((w) => [w.id, w.type]))
      if (Object.keys(tw).length !== declared.size || [...declared].some(([id, type]) => !Object.hasOwn(tw, id) || !typed(type, tw[id])))
        bad('tryResult.writes phải có đúng các biến trong writes, đúng kiểu')
    }
  }
  if (!Array.isArray(json.egress) || json.egress.length > 20 || json.egress.some((h) => typeof h !== 'string' || !HOST.test(h)))
    bad('egress là danh sách tối đa 20 tên máy, không có http:// hay đường dẫn')
  return problems.length ? { manifest: null, problems } : { manifest: json, problems }
}
```

- [ ] **Step 4: Write `docs/schema/plugin.schema.json`** expressing the same rules (`$schema: https://json-schema.org/draft/2020-12/schema`, `$id` from the spec, `additionalProperties: false` everywhere, patterns and `maxItems` as above, `writes.items.properties.id.not: { const: 'port' }`). Cross-field rules (`tryResult.port ∈ ports`, `tryResult.writes` keys) cannot be expressed; add a `$comment` saying the core checks them.

Add to `manifest.test.js` a test that the schema file parses as JSON, has `additionalProperties: false` at the top, and its `required` list equals `['schema','id','version','license','title','config','reads','writes','ports','tryResult','egress']`. (No validator dependency is added; the schema is for editors and other languages.)

- [ ] **Step 5: Run tests, expect PASS** (same command as Step 2).
- [ ] **Step 6: Commit** `git add app/server/plugins/manifest.js app/server/plugins/__tests__ docs/schema/plugin.schema.json && git commit -m "feat(plugin): manifest checker and JSON Schema"`

---

### Task 2: Registry tables, registry module, Keycloak client module

**Files:**
- Create: `app/sql/028_plugin.sql`
- Create: `app/server/plugins/registry.js`, `app/server/plugins/keycloak.js`
- Modify: `platform/keycloak/realm-placetflow.json` (~line 303, `service-account-placetflow-users` clientRoles), `platform/apisix/apisix.yaml` (identity whitelist, ~lines 58–72)
- Test: `app/server/plugins/__tests__/registry.test.js`, `app/server/plugins/__tests__/keycloak.test.js`; SQL test under `app/sql/tests/` following the existing files there.

**Interfaces:**
- Consumes: `checkManifest`, `topicOf`, `majorOf` (Task 1); `gw(token, path, opts)`, `bffToken()`, `idp(path, opts)` from `app/server/infra/platform.js` (read `idp`'s exact signature at `platform.js:59-67`).
- Produces:
  - `registry.js` (all take `{ gw, bffToken }` as first arg `db`):
    `listPlugins(db) -> Row[]`, `getPlugin(db, id) -> Row|null`, `savePlugin(db, { manifest, enabled, user }) -> Row` (upsert by id), `setEnabled(db, id, enabled) -> Row|null`,
    `enabledPlugins(db) -> Map<topic, manifest>` (only `enabled = true`), `logRun(db, run) -> void` (never throws; logs via `run.log?.error`),
    `recentRuns(db, id, limit = 20) -> Run[]`.
    `Row = { id, version, manifest, enabled, installed_by, installed_at, updated_at }`.
  - `keycloak.js`: `pluginClients(idp)` returning `{ ensure(id) -> { clientId, secret, created: boolean }, regenerate(id) -> { clientId, secret } }`; `clientIdOf(id) = 'plugin-' + id`; throws `Error('plugin client id must start with plugin-')` for any other id.

- [ ] **Step 1: SQL**

```sql
-- SPDX-License-Identifier: Apache-2.0
-- Installed plugins and every job they ran. Only the BFF (app_service) reads or writes them.
CREATE TABLE IF NOT EXISTS api.plugin (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(id) <= 29),
  version text NOT NULL,
  manifest jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  installed_by text NOT NULL,
  installed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON api.plugin FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.plugin TO app_service;

CREATE TABLE IF NOT EXISTS api.plugin_run (
  id bigserial PRIMARY KEY,
  plugin_id text NOT NULL REFERENCES api.plugin(id),
  version text NOT NULL,
  job_id text NOT NULL,
  process_instance_id text,
  element_id text,
  inputs jsonb NOT NULL DEFAULT '{}'::jsonb,
  port text,
  writes jsonb,
  outcome text NOT NULL CHECK (outcome IN ('done', 'failed', 'rejected')),
  message text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plugin_run_plugin_at ON api.plugin_run (plugin_id, at DESC);
REVOKE ALL ON api.plugin_run FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT ON api.plugin_run TO app_service;
GRANT USAGE ON SEQUENCE api.plugin_run_id_seq TO app_service;
```
Add a SQL test beside the existing ones in `app/sql/tests/` (copy the structure of the newest file there): `app_user` cannot select `api.plugin`; `app_service` cannot `UPDATE` or `DELETE` `api.plugin_run`; a bad id is refused by the CHECK.

- [ ] **Step 2: Failing unit tests** (`registry.test.js`) with a fake `gw` recording calls:

```js
// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { enabledPlugins, savePlugin, logRun } from '../registry.js'

const fake = (answers = {}) => {
  const calls = []
  const gw = async (_t, path, opts = {}) => { calls.push({ path, ...opts }); return answers[path.split('?')[0]] ?? [] }
  return { db: { gw, bffToken: async () => 'svc' }, calls }
}
const m = (id, version) => ({ id, version, title: id })

test('enabledPlugins maps topic to manifest, enabled rows only', async () => {
  const { db, calls } = fake({ '/data/plugin': [{ id: 'a', manifest: m('a', '2.1.0'), enabled: true }] })
  const map = await enabledPlugins(db)
  assert.deepEqual([...map.keys()], ['plugin.a.v2'])
  assert.match(calls[0].path, /enabled=eq\.true/)
})

test('savePlugin upserts by id and stamps the user', async () => {
  const { db, calls } = fake({ '/data/plugin': [{ id: 'a' }] })
  await savePlugin(db, { manifest: m('a', '1.0.0'), enabled: true, user: 'admin1' })
  assert.match(calls[0].path, /on_conflict=id/)
  assert.equal(calls[0].body.installed_by, 'admin1')
  assert.equal(calls[0].body.version, '1.0.0')
})

test('logRun never throws', async () => {
  const db = { gw: async () => { throw new Error('down') }, bffToken: async () => 'svc' }
  let logged = 0
  await logRun(db, { plugin_id: 'a', version: '1.0.0', job_id: 'j', outcome: 'done', log: { error: () => logged++ } })
  assert.equal(logged, 1)
})
```

`keycloak.test.js` with a fake `idp(path, opts)`:
- `ensure('mst-check')` on an empty `GET /clients?clientId=plugin-mst-check` → POSTs `/clients` with `{ clientId: 'plugin-mst-check', publicClient: false, serviceAccountsEnabled: true, standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false }`, reads the new client's uuid, GETs `/clients/<uuid>/service-account-user`, GETs that user's `/users/<uid>/role-mappings/realm` and DELETEs them all, GETs `/clients/<uuid>/client-secret`; returns `{ clientId, secret, created: true }`.
- `ensure` when the client exists → no POST, `created: false`, `secret: null`.
- `regenerate('x')` → POST `/clients/<uuid>/client-secret`.
- `clientIdOf('../evil')` and any call whose computed client id fails `/^plugin-[a-z0-9]+(-[a-z0-9]+)*$/` throws.

- [ ] **Step 3: Run, expect FAIL.** Command: `... node --test server/plugins/__tests__/registry.test.js server/plugins/__tests__/keycloak.test.js`
- [ ] **Step 4: Implement `registry.js` and `keycloak.js`** to make the tests pass. PostgREST paths: `/data/plugin?select=*&order=id`, `/data/plugin?id=eq.<id>`, `/data/plugin?on_conflict=id` with `prefer: 'resolution=merge-duplicates,return=representation'`, `PATCH /data/plugin?id=eq.<id>` for `setEnabled` (set `updated_at: new Date().toISOString()`), `/data/plugin_run` POST with `prefer: 'return=minimal'`, `/data/plugin_run?plugin_id=eq.<id>&order=at.desc&limit=<n>`. Encode ids with `encodeURIComponent`. `enabledPlugins` uses `topicOf(row.manifest)`.
- [ ] **Step 5: Realm and gateway.** In `realm-placetflow.json`, add `"query-clients", "view-clients", "manage-clients"` to `service-account-placetflow-users` → `clientRoles.realm-management`, and update that client's `description` to mention plugin clients. In `apisix.yaml`'s identity whitelist add, in the same Lua style:
  `(m == "GET" and u == "/clients")` (query by `clientId` param),
  `(m == "POST" and u == "/clients")`,
  `(m == "GET" and u:match(uuid .. "/service%-account%-user$") and cid())`,
  `((m == "GET" or m == "POST") and u:match(uuid .. "/client%-secret$") and cid())`,
  where `cid()` checks the path starts with `/clients/`. Keep every existing rule. The BFF-side `plugin-` guard in `keycloak.js` is the real restriction on which clients are touched; note this in a one-line comment in the YAML.
- [ ] **Step 6: Run tests, expect PASS;** also run `bash scripts/test-sql-local.sh` if it runs without the full stack, else note "SQL test not run" in the report.
- [ ] **Step 7: Commit** `git add app/sql/028_plugin.sql app/sql/tests/<new file> app/server/plugins/registry.js app/server/plugins/keycloak.js app/server/plugins/__tests__/registry.test.js app/server/plugins/__tests__/keycloak.test.js platform/keycloak/realm-placetflow.json platform/apisix/apisix.yaml && git commit -m "feat(plugin): registry tables, registry module and Keycloak plugin clients"`

---

**Decisions after review (2026-11-23, user-approved):**
- Gateway enforces the `plugin-` rule too: clients are created with `id` = `clientId` = `plugin-<id>`, so admin paths are `/clients/plugin-<id>/...`; APISIX allows only `^/clients/plugin%-[a-z0-9%-]+/(service%-account%-user|client%-secret)$`, `GET /clients` only with `clientId=plugin-*` and no `search`, `POST /clients` only with a body whose `id == clientId` starts with `plugin-` and carries no keys beyond the ones the BFF sends.
- `service-account-placetflow-users` gets only `view-clients` + `manage-clients` (no `query-clients`), and an idempotent script step grants them on realms that already exist (`--import-realm` skips existing realms).
- `ensure` refuses an existing or 409 plugin client that is not locked down (public, flows on, no service account) and strips default realm roles on every call; no PUT rule at the gateway.
- Plugin `id` ≤ 29 everywhere (manifest checker, JSON Schema, SQL CHECK, `clientIdOf`), because `id` = `plugin-<id>` must fit Keycloak `client.id` varchar(36).

### Task 3: Token rule (security-critical)

**Files:**
- Modify: `app/server/infra/platform.js:13-23` (`verifyUser`), add `verifyPlugin`
- Modify: `app/server/index.js:128-130` (preHandler)
- Test: `app/server/__tests__/plugin-token.test.js`

**Interfaces:**
- Produces: `verifyPlugin(header) -> { token, pluginId, clientId }` (throws `HttpError(401)` on missing/invalid token, `HttpError(403, 'Chỉ plugin mới được gọi API này')` when `azp` does not start with `plugin-`); `verifyUser` throws `HttpError(403, 'Tài khoản plugin không được gọi API này')` when `azp` starts with `plugin-`. Pure helper exported for tests: `classifyAzp(payload) -> 'plugin' | 'user'`. After the hook, `/api/plugin/*` handlers read `req.plugin` (`{ pluginId, clientId, token }`) and never `req.user`.

- [ ] **Step 1: Failing test.** Unit-test `classifyAzp` and the hook decision without a real Keycloak: export from `index.js`'s neighbour a pure `authKind(url) -> 'plugin' | 'user' | null` (`/api/plugin/` prefix → `'plugin'`, other `/api/` → `'user'`, else `null`) in `app/server/infra/platform.js`.

```js
// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyAzp, authKind } from '../infra/platform.js'

test('plugin clients are told apart by azp', () => {
  assert.equal(classifyAzp({ azp: 'plugin-mst-check' }), 'plugin')
  assert.equal(classifyAzp({ azp: 'placetflow-web' }), 'user')
  assert.equal(classifyAzp({ azp: 'pluginX' }), 'user')
  assert.equal(classifyAzp({}), 'user')
})

test('only /api/plugin/ takes plugin tokens', () => {
  assert.equal(authKind('/api/plugin/jobs/acquire'), 'plugin')
  assert.equal(authKind('/api/pluginx'), 'user')
  assert.equal(authKind('/api/admin/plugins'), 'user')
  assert.equal(authKind('/assets/x.js'), null)
})
```
Also add a route-level test in the style of existing `app/server/__tests__/*` route tests (look for one that builds the app with `app.inject` and a stubbed verifier; if the app reads `verifyUser` from `platform.js` directly, stub via the same mechanism those tests use). Cases: a plugin token on `GET /api/me` (or any existing simple user route) → 403; a user token on `POST /api/plugin/jobs/acquire` → 403.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**

```js
export const classifyAzp = (payload) => (typeof payload?.azp === 'string' && payload.azp.startsWith('plugin-') ? 'plugin' : 'user')
export const authKind = (url) => (url.startsWith('/api/plugin/') ? 'plugin' : url.startsWith('/api/') ? 'user' : null)

async function verifyToken(header) {
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) throw new HttpError(401, 'Chưa đăng nhập')
  try { return { token, payload: (await jwtVerify(token, jwks, { issuer: process.env.TOKEN_ISSUER })).payload } }
  catch { throw new HttpError(401, 'Phiên đăng nhập không hợp lệ') }
}

export async function verifyUser(header) {
  const { token, payload } = await verifyToken(header)
  if (classifyAzp(payload) === 'plugin') throw new HttpError(403, 'Tài khoản plugin không được gọi API này')
  // Family name first, as Vietnamese is written: Keycloak's own name claim is "given family".
  return { token, id: payload.sub, username: payload.preferred_username, name: [payload.family_name, payload.given_name].filter(Boolean).join(' ') || payload.name || payload.preferred_username, exp: payload.exp, roles: payload.realm_access?.roles ?? [], email: payload.email, firstName: payload.given_name, lastName: payload.family_name }
}

export async function verifyPlugin(header) {
  const { token, payload } = await verifyToken(header)
  if (classifyAzp(payload) !== 'plugin') throw new HttpError(403, 'Chỉ plugin mới được gọi API này')
  return { token, clientId: payload.azp, pluginId: payload.azp.slice('plugin-'.length) }
}
```
`index.js` hook:
```js
app.addHook('preHandler', async (req) => {
  const kind = authKind(req.routeOptions.url ?? req.url)
  if (kind === 'plugin') req.plugin = await verifyPlugin(req.headers.authorization)
  else if (kind === 'user') req.user = await verifyUser(req.headers.authorization)
})
```
Keep the existing behaviour for the `req.url.startsWith('/api/')` fallback (use `req.routeOptions.url ?? req.url`). Whether the plugin is enabled is checked by the broker (Task 7), not here.

- [ ] **Step 4: Run** the new test plus `server/__tests__/` (shared auth core). Expect PASS.
- [ ] **Step 5: Commit** `git add app/server/infra/platform.js app/server/index.js app/server/__tests__/plugin-token.test.js && git commit -m "feat(plugin): keep plugin tokens to /api/plugin and user tokens off it"`

---

### Task 4: Admin plugin routes

**Files:**
- Create: `app/server/plugins/routes.js`
- Modify: `app/server/index.js` (import and register next to `goiRoutes(app, ctx)` at ~line 187)
- Test: `app/server/plugins/__tests__/routes.test.js`

**Interfaces:**
- Consumes: Task 1 `checkManifest`, `majorOf`, `topicOf`; Task 2 registry functions and `pluginClients(idp)`; `adminGuard(req)` from `app/server/org/users.js:23`.
- Produces: `pluginRoutes(app, { gw, bffToken, idp, deps: { clients, deployedUsing } = {} })` where `deployedUsing(topic) -> Promise<{ key, name }[]>` lists latest deployed process definitions whose BPMN contains `flowable:topic="<topic>"` (default implementation: list latest process definitions via `/workflow/repository/process-definitions?latest=true&size=1000`, fetch each `resourcedata` with `{ raw: true }`, cache by definition id in a `Map`). Route shapes exactly as spec section 2.

- [ ] **Step 1: Failing tests** using Fastify `app.inject`, a stub `req.user` (follow how `app/server/goi/__tests__/` builds the app and injects a user), fake registry via injected `gw`, fake `clients`, fake `deployedUsing`:
  1. non-admin (roles `['nhan-vien']`) → 403 on every route.
  2. `POST /api/admin/plugins/preview` with a bad manifest → 200 `{ problems: [..] }`, no `gw` write.
  3. install new → 200 `{ clientId: 'plugin-mst-check', secret: 's' }`, saved row enabled, `clients.ensure` called once.
  4. reinstall same major (`1.0.0` → `1.1.0`) → no new secret (`secret: null`), manifest replaced.
  5. new major while `deployedUsing('plugin.mst-check.v1')` returns `[{ key: 'kiem-tra', name: 'Kiểm tra' }]` → 409 whose body lists that process.
  6. `POST /:id/disable` → 200 `{ plugin, usedBy: [...] }`; unknown id → 404.
  7. `POST /:id/secret` → `{ clientId, secret }`.
  8. `GET /api/admin/plugins` → rows with `usedBy` and `runs`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** (body limit `{ bodyLimit: 128 * 1024 }`; Vietnamese errors; `user = req.user.username`). Install flow: `adminGuard` → `checkManifest(req.body?.manifest)` → problems → 400 `{ message: problems[0], problems }` → existing row? compare `majorOf` → if different and `deployedUsing(topicOf(old.manifest))` non-empty → 409 `{ message: 'Còn quy trình đang dùng phiên bản lớn cũ', usedBy }` → `clients.ensure(id)` → `savePlugin` (keep `enabled` of the old row, `true` for a new one) → respond `{ plugin, clientId, secret }`. If `savePlugin` fails after a client was created, respond 500 and keep the client (re-install fixes it; one-line comment).
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `git add app/server/plugins/routes.js app/server/plugins/__tests__/routes.test.js app/server/index.js && git commit -m "feat(plugin): admin routes to preview, install, enable and rotate plugins"`

---

### Task 5: The `plugin` kind on the server canvas and BPMN codec

**Files (each gets a `plugin` branch beside its `write` branch; line numbers from the survey):**
- `app/server/canvas/model.js:10-30` (`KINDS`, `AUTOMATIC`, `PREFIX` → `plugin: 'plugin'`, add `pluginDecl(props)` / `pluginProps(decl)`), its ports/entry/exit helpers (locate `portsOf`)
- `app/server/canvas/shape.js:30` (`KEYS.props.plugin = ['plugin', 'major', 'config', 'inputs']`), `:298` (validator: `plugin` id matches `PLUGIN_ID`, `major` positive integer, `config` and `inputs` plain objects of string/number values, ≤ 20 keys each)
- `app/server/canvas/write.js:9` (no TOPIC entry: topic is computed), `:44` (serviceTask with `flowable:topic="plugin.<id>.v<major>"`), `:159-162` (emit `<dataObject id="plugin_<id>" name="plugin_<id>">` with `flowable:value` = `JSON.stringify(pluginDecl(p))`), plus the exclusive gateway after the task: one outgoing flow per port with condition `pl_<taskId>_port == '<portId>'` written through the existing condition helper at `write.js:16`
- `app/server/workflow/bpmn.js:131-165` (add `PLUGIN_OBJECT = /^plugin_([A-Za-z_][A-Za-z0-9_]{0,40})$/`, `parsePlugin(text)` requiring exactly `plugin, major, config, inputs`, `parsePlugins(objects)` like `parseWrites`)
- `app/server/canvas/read.js:174` (allowed tags unchanged), `:262-266` (topic starting `plugin.` → `add(el, 'plugin', {})`), `:386-397` (fill props from `parsePlugins`; fold the following gateway's port conditions into the node's ports, the way approval decisions are folded — read `codec.js` fold rules for approval)
- `app/server/canvas/flow.js` (`genOf`: `pl_<id>_port` and `pl_<id>_<w>` for each manifest write; `usesOf` `case 'plugin'`: each `inputs` value)
- `app/server/canvas/rules.js` / `structure.js`: findings `plugin-missing`, `plugin-major`, `plugin-input`, `plugin-config` (spec section 3)
- `app/server/canvas/try.js:79` `step()`: `plugin` branch sets `tryResult.writes` as `pl_<id>_<w>` and returns `{ port: run.pluginPorts?.[node.id] ?? tryResult.port, why: '' }`
- `app/server/canvas/labels.js:82` (`plugin: (c, n) => n?.props?.plugin ? ... : 'Plugin'`), `app/server/canvas/fixes.js:10-16` (default props `{ plugin: '', major: 1, config: {}, inputs: {} }`)
- `app/server/canvas/check.js` and `routes.js`: checks and try need the enabled manifests; pass `plugins: Map<topic, manifest>` (from `enabledPlugins`, Task 2) through `checkGraph(graph, ctx)` as `ctx.plugins` and through try as `run.plugins`. Load it in the canvas routes that call check/try/deploy.

**Interfaces:**
- Consumes: Task 1 `topicOf`, `majorOf`, `PLUGIN_ID`; Task 2 `enabledPlugins(db)`.
- Produces: node shape `{ kind: 'plugin', props: { plugin, major, config, inputs } }`; `pluginDecl`, `pluginProps`, `parsePlugin`, `parsePlugins` (`[{ task, plugin, major, config, inputs }]`); `ctx.plugins` / `run.plugins` as `Map<topic, manifest>`; `run.pluginPorts: { [nodeId]: portId }` for try; port ids of a plugin node = manifest `ports` ids when the manifest is known, else the ports folded from the BPMN gateway.

- [ ] **Step 1: Failing tests** (add to existing files where noted):
  - `server/workflow/__tests__/bpmn.test.js` (or the file that tests `parseWrite`): `parsePlugin` accepts `{"plugin":"mst-check","major":1,"config":{},"inputs":{"taxCode":"mst"}}`, refuses an extra key, a non-integer major, a bad plugin id.
  - `server/canvas/__tests__/codec.test.js`: round trip. Build a graph with start (field `mst` string) → plugin node (`plugin: 'mst-check', major: 1, inputs: { taxCode: 'mst' }`, ports `valid`/`invalid`) → approval on `valid`, end-rejected on `invalid`; `graphToPackage` then `packageToGraph` returns the same plugin node props and edges; the BPMN contains `flowable:topic="plugin.mst-check.v1"`, `id="plugin_plugin1"`, and `${pl_plugin1_port == 'valid'}`.
  - Same graph read with **no** plugins installed still yields a `plugin` node (not view-only).
  - `server/canvas/__tests__/flow.test.js`: a rule after the plugin can use `pl_plugin1_normalized`; an unbound read gives `plugin-input`.
  - `checkGraph` with `ctx.plugins` empty → `plugin-missing`; with the v2 manifest → `plugin-major`; with a required config unset → `plugin-config`.
  - `server/canvas/__tests__/try.test.js`: the plugin step leaves by `tryResult.port`; with `pluginPorts: { plugin1: 'invalid' }` leaves by `invalid`; never calls `gw` for the plugin step.
  - `shape.js`: unknown prop key on a plugin node is a finding; bad id is a finding.
- [ ] **Step 2: Run, expect FAIL.** `... node --test server/canvas/__tests__ server/workflow/__tests__/bpmn.test.js`
- [ ] **Step 3: Implement** the branches listed under Files. Keep each branch beside the `write` branch and in the same style. Port ids must match `^[a-zA-Z][a-zA-Z0-9]{0,39}$` (manifest rule) so the condition passes `COMPARE` in `validate.js:54`.
- [ ] **Step 4: Run** `server/canvas/__tests__` and `server/workflow/__tests__`. Expect PASS, and no existing test changed meaning (only additions, plus updated kind-list assertions).
- [ ] **Step 5: Commit** with the explicit list of files you touched: `git commit -m "feat(canvas): plugin block in the BPMN codec, checks and try"`

---

### Task 6: Validator and deploy paths accept enabled plugins

**Files:**
- Modify: `app/server/workflow/validate.js` (`:15` keep `TOPICS`; `:36` `DATA_OBJECT` gains `|plugin_[A-Za-z_][A-Za-z0-9_]{0,40}`; `:39` `RESERVED` gains `pl_|plugin_`; serviceTask check ~`:268`; data-object checks ~`:281-291`, `:410`; signatures `validateBpmn(xml, sources, templates, approvers, plugins = new Map())` `:438` and `validatePackage({ bpmn, dmns }, sources, templates, plugins = new Map())` `:669`)
- Modify: `app/server/workflow/deploy.js:93-95` (`deployPackage(gw, svc, files, sources, plugins)`; when `plugins` is undefined, load it with `enabledPlugins({ gw, bffToken: async () => svc })`), `:155` bundled deploy passes `new Map()` (bundled processes never use plugins)
- Modify callers: `app/server/workflow/routes.js:70,88`, `app/server/builder/routes.js:32,99`, `app/server/canvas/routes.js:163,233` — load `enabledPlugins` once per request and pass it.
- Test: `app/server/workflow/__tests__/validate.test.js`

**Interfaces:**
- Consumes: Task 2 `enabledPlugins`; Task 5 `parsePlugins`.
- Produces: `validatePackage(..., plugins)` where `plugins: Map<topic, manifest>`.

- [ ] **Step 1: Failing tests** (use the file's `bpmn()` helper at `validate.test.js:7`):
  1. external-worker task with `flowable:topic="plugin.mst-check.v1"` and its `plugin_<id>` object → refused with empty `plugins`, accepted with `new Map([['plugin.mst-check.v1', manifest]])`.
  2. topic present but no `plugin_<taskId>` object → refused; object present but no task → refused.
  3. `plugin_` declaration naming another plugin than the topic, a config key not in the manifest, or an `inputs` value that is not a start/staff form field → refused.
  4. task id not matching `^[A-Za-z_][A-Za-z0-9_]{0,40}$` → refused.
  5. a start form field named `pl_x_port` or `plugin_x` → refused (`RESERVED`).
  6. condition `${pl_plugin1_port == 'valid'}` passes `COMPARE` (sanity, no code change expected).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** The topic error message lists core topics plus enabled plugin topics. Unknown `plugin.*` topic message: `Plugin của ${where(t)} chưa được cài hoặc đang tắt`.
- [ ] **Step 4: Run** `server/workflow/__tests__`, `server/__tests__/workflow.test.js`, `server/builder/__tests__`, `server/canvas/__tests__/routes.test.js`. Expect PASS.
- [ ] **Step 5: Commit** with explicit paths: `git commit -m "feat(workflow): allow enabled plugin topics through the BPMN allowlist"`

---

### Task 7: Broker `/api/plugin/jobs/*` (security-critical)

**Files:**
- Create: `app/server/plugins/broker.js`
- Modify: `app/server/index.js` (register `pluginBroker(app, ctx)`)
- Create: `docs/schema/plugin-api.openapi.yaml` (OpenAPI 3.1, three operations, bearer auth, request/response schemas exactly as below)
- Test: `app/server/plugins/__tests__/broker.test.js`

**Interfaces:**
- Consumes: Task 3 `req.plugin`; Task 2 `getPlugin`, `logRun`; Task 1 `topicOf`; Task 5 `parsePlugins`; `gw`, `bffToken`.
- Produces: `pluginBroker(app, { gw, bffToken, deps: { declOf } = {} })`; pure helpers exported for tests:
  `inputsFor(decl, variables) -> object` (only `decl.inputs` mapped `readId → variables[fieldId]`, missing → `null`),
  `checkResult(manifest, body) -> { port, writes } | throws HttpError(400)`,
  `resultVariables(elementId, manifest, result) -> [{ name, type, value }]` (`pl_<el>_port` string, `pl_<el>_<w>` typed `string`/`long`... use Flowable REST types `string` and `long`).
  `declOf(svc, definitionId, elementId) -> decl` (default: fetch BPMN via `/workflow/repository/process-definitions/<id>/resourcedata` `{ raw: true }`, `dataObjects` + `parsePlugins`, cache by definition id).

Routes (rate limit `{ max: 120, timeWindow: '1 minute' }` keyed by plugin id):
- `POST /api/plugin/jobs/acquire` → `{ jobs: [{ jobId, config, inputs }] }`
- `POST /api/plugin/jobs/:jobId/complete` body `{ port: string, writes: object }` → `{ ok: true }`
- `POST /api/plugin/jobs/:jobId/fail` body `{ message: string (≤ 500) }` → `{ ok: true }`

- [ ] **Step 1: Failing tests** (Fastify inject; set `req.plugin` with a test hook or stub `verifyPlugin` the same way Task 3's route test does; fake `gw` keyed by path):
  1. disabled or unknown plugin → 403, Flowable never called.
  2. acquire posts to `/workflow-jobs/acquire/jobs` with `{ topic: 'plugin.mst-check.v1', workerId: 'plugin-mst-check', lockDuration: 'PT5M', numberOfTasks: 1 }`; returns `inputs` = `{ taxCode: '0300588569' }` only, even though the instance has `initiator`, `soTien`, `mst`. No `processInstanceId` in the answer.
  3. no job → `{ jobs: [] }`.
  4. complete: wrong port → 400 and a `fail` call to Flowable with the reason and a `rejected` run; extra write key → 400; string > 2000 → 400; `port` as a writes key → 400.
  5. complete for a job whose topic is another plugin's → 403 (look the job up first: `GET /workflow-jobs/jobs/<id>` or the acquire-API job query; read Flowable's external job REST to pick the exact path, and assert on it in the test).
  6. complete OK → Flowable `/workflow-jobs/acquire/jobs/<id>/complete` with `workerId: 'plugin-mst-check'` and variables `[{ name: 'pl_plugin1_port', type: 'string', value: 'valid' }, { name: 'pl_plugin1_normalized', type: 'string', value: '0300588569' }]`; a `done` run logged; `logRun` failure does not change the 200.
  7. fail → `/fail` with `retries` decremented from the job's retries (min 0) and `retryTimeout: 'PT1M'`; `failed` run logged.
  8. a user token is refused by the hook (covered by Task 3) — add one assertion here too.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Every handler starts with `const plugin = await getPlugin(db, req.plugin.pluginId); if (!plugin?.enabled) throw new HttpError(403, 'Plugin chưa được cài hoặc đang tắt')`. Acquire reads variables via `/workflow/runtime/process-instances/<pid>/variables` (as `workers.js:19`). Never return or log the full variable set; `logRun.inputs` stores only `inputsFor` output.
- [ ] **Step 4: Write the OpenAPI file** describing exactly these routes, then **run tests, expect PASS** plus `server/__tests__/plugin-token.test.js`.
- [ ] **Step 5: Commit** `git add app/server/plugins/broker.js app/server/plugins/__tests__/broker.test.js app/server/index.js docs/schema/plugin-api.openapi.yaml && git commit -m "feat(plugin): BFF broker for plugin jobs with filtered inputs and checked results"`

---

### Task 8: Canvas web: catalog, palette, panel, labels, findings, try

**Files:**
- Modify: `app/server/builder/catalog.js:7-15` (`loadCatalog` adds `plugins: [...enabledPlugins.values()].map(pick)` with `id, version, title, description, config, reads, writes, ports, tryResult, egress`)
- Modify web (`app/web/src/features/canvas/`): `model/contract.js:4,6,15` (`KINDS`, `AUTOMATIC`, `PREFIX`, and `portsOf` for `plugin` = node's port ids from the catalog manifest, fallback to existing out-edges' ports), `model/blocks.js:10-27` (`PALETTE(w, plugins = [])` adds group `'Plugin'` after `'Hệ thống'` only when `plugins.length`, one block per plugin `{ kind: 'plugin', plugin: id, title, desc: description, tag: `${id}@${version}` }`), `:33` (`KIND_ICON.plugin = '⧉'`), `:72-82` (`PROPS.plugin = () => ({ plugin: '', major: 1, config: {}, inputs: {} })`), `newBlockOps(graph, kind, position, extra)` sets `props.plugin`/`props.major` from `extra` for `plugin`; `model/labels.js:82`; `model/summary.js:68` (`case 'plugin'`: plugin title, then one line per unbound read as a prompt `Chưa chọn mục cho …`); `model/finding-guide.js` (guides for the four `plugin-*` codes, Vietnamese, pattern at `:1216`); `components/Inspector.vue:43` (`plugin: PluginPanel`); `Canvas.vue:729` (add `'plugin'` to the focus list); the palette component that renders `PALETTE` (pass `catalog.plugins`) and the board's drop handler (pass `extra` when a plugin block is dropped); the try panel (a port choice per plugin step, like the AI screening choice, sent as `pluginPorts`).
- Create: `forms/PluginPanel.vue`, `forms/plugin-options.js`
- Test: `app/web/src/features/canvas/__tests__/plugin-block.test.js`; update `blocks.test.js:22-24` palette assertions to the new signature.

**Interfaces:**
- Consumes: catalog `plugins` (above); Task 5 node shape and finding codes; try request field `pluginPorts`.
- Produces: `pluginChoices(graph, read) -> [{ value: fieldId, label }]` (start/staff fields, not `file`, type equal to `read.type` mapping `string`→`string`, `long`→`long`); `manifestOf(catalog, node) -> manifest | null` (by `props.plugin` and `props.major`).

PluginPanel layout (follow `WritePanel.vue`: `defineProps(formProps)`, `emit('ops', [{ op: 'setProps', id, path, value }])`, `UiField`, `UiSelect`, compact):
1. Header line: plugin title and `id@version`; if `manifestOf` is null, a `UiBadge` tone warning "Plugin chưa cài hoặc đang tắt".
2. "Cấu hình": one field per `config` item (`UiSelect` for enum, text/number input otherwise), path `props.config.<id>`.
3. "Dữ liệu gửi đi": one `UiSelect` per `reads` item with `pluginChoices`, path `props.inputs.<id>`.
4. Read-only line: `egress.length ? 'Gửi dữ liệu tới: ' + egress.join(', ') : 'Không gửi dữ liệu ra ngoài'`.

- [ ] **Step 1: Failing tests** (model level only, no fake-DOM node assertions):
  - `PALETTE(words, [mst])` ends with group `'Plugin'` holding one block with `kind: 'plugin'`, `plugin: 'mst-check'`; `PALETTE(words, [])` has no `'Plugin'` group.
  - `newBlockOps(graph, 'plugin', pos, { plugin: 'mst-check', major: 1 })` passes `checkGraphShape` (import from server as `blocks.test.js:7` does).
  - `pluginChoices` keeps a string start field, drops a `file` field and a `long` field for a `string` read.
  - `summary` lines for a plugin node with one unbound read include `Chưa chọn mục cho Mã số thuế`.
  - every `plugin-*` code has a guide with a Vietnamese title.
  - `loadCatalog` (server test in `server/builder/__tests__/`) returns `plugins` from a fake `gw`.
- [ ] **Step 2: Run, expect FAIL.** `... node --test web/src/features/canvas/__tests__/plugin-block.test.js web/src/features/canvas/__tests__/blocks.test.js server/builder/__tests__`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the canvas web tests folder and `server/builder/__tests__`; expect PASS. Then screenshot check with the mock dev server (`npm run dev:mock` in `app/`, add a plugin to `app/web/dev/fixtures.js` catalog): at 1440px and 390px widths check the palette "Plugin" group, a dropped plugin block, and the PluginPanel's three sections.
- [ ] **Step 5: Commit** with explicit paths: `git commit -m "feat(canvas): plugin blocks in the palette, panel, summary and try"`

---

### Task 9: Admin page "Plugin"

**Files:**
- Create: `app/web/src/features/system/PluginAdmin.vue`, `app/web/src/features/system/plugin-admin.js` (pure helpers)
- Modify: `app/web/src/core/router.js:34` (`plugins: 'plugin'`), `app/web/src/App.vue:29,171,268` (import, gate with `quan-tri-he-thong` like `system`, render), the admin navigation entry next to "Hệ thống"
- Modify: `app/web/dev/fixtures.js` (mock `/admin/plugins` routes)
- Test: `app/web/src/features/system/__tests__/plugin-admin.test.js`

**Interfaces:**
- Consumes: Task 4 routes and shapes.
- Produces: `permissionLines(manifest) -> string[]` (Vietnamese lines: what it reads, what it writes, branches, egress, license), `installState(previewAnswer) -> 'invalid' | 'new' | 'upgrade' | 'major-blocked'`.

Page (DESIGN_SYSTEM.md, `UiPanel`, `UiTable`, `UiBadge`, `UiButton`, one primary button per screen):
- Table: Tên, Phiên bản, Trạng thái (badge Đang bật/Đang tắt), Quy trình đang dùng (count), Lần chạy gần nhất (time + outcome badge), actions (Bật/Tắt, Cấp lại secret).
- "Cài plugin" (primary) opens a dialog: textarea or file input for `plugin.json` → "Xem trước" → `permissionLines` + problems list → "Cài" → secret box shown once with copy button and the warning "Secret chỉ hiện một lần. Lưu vào cấu hình của dịch vụ plugin ngay bây giờ." → "Đã lưu, đóng".
- Tắt: in-page confirm listing `usedBy` ("Các quy trình này sẽ dừng ở bước plugin cho tới khi bật lại").

- [ ] **Step 1: Failing tests** for `permissionLines` (the sample manifest gives lines mentioning `Mã số thuế`, `Hợp lệ`, `Không gửi dữ liệu ra ngoài`, `Apache-2.0`) and `installState` for each preview answer shape.
- [ ] **Step 2: Run, expect FAIL.** `... node --test web/src/features/system/__tests__/plugin-admin.test.js`
- [ ] **Step 3: Implement** helpers and page.
- [ ] **Step 4: Run tests, expect PASS;** screenshot with `npm run dev:mock` at 1440px and 390px: table, install dialog preview, secret box, disable confirm.
- [ ] **Step 5: Commit** with explicit paths: `git commit -m "feat(web): plugin admin page"`

---

### Task 10: Packs declare required plugins

**Files:**
- Modify: `app/server/goi/parse.js:68-74` (`readSettings` accepts `plugins: [{ id, minVersion }]`, ≤ 20, id `PLUGIN_ID`, `minVersion` SemVer; other shapes → problem)
- Modify: `app/server/goi/routes.js:43-90` (preview and install: load `listPlugins`, push a problem per missing, disabled or older plugin: `Gói cần plugin ${id} từ ${minVersion}: ${'chưa cài' | 'đang tắt' | 'đang là ' + version}`)
- Test: `app/server/goi/__tests__/` (extend the parse and routes tests)

**Interfaces:** Consumes Task 1 `PLUGIN_ID`, Task 2 `listPlugins`. SemVer compare: numeric on major.minor.patch, prerelease ignored (one-line `shortcut:` comment).

- [ ] **Step 1: Failing tests:** parse accepts a valid list, refuses a bad id/version; preview reports each of the three states; install refuses (400) while any plugin problem remains.
- [ ] **Step 2: Run, expect FAIL.** `... node --test server/goi/__tests__`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `git add app/server/goi/parse.js app/server/goi/routes.js app/server/goi/__tests__ && git commit -m "feat(goi): packs declare the plugins they need"`

---

### Task 11: Sample plugin `mst-check` (Python)

**Files:**
- Create: `plugins/mst-check/plugin.json` (identical to `app/server/plugins/__tests__/fixtures/mst-check.json`), `mst.py`, `test_mst.py`, `main.py`, `Dockerfile`, `README.md`
- Create: `plugins/mst-check/example/kiem-tra-nha-cung-cap.bpmn20.xml`
- Modify: `docker-compose.yml` (service `plugin-mst`), `scripts/init-env.sh` / `.env` template (`PLUGIN_MST_SECRET=` empty), `REUSE.toml` if `plugins/**` needs an annotation
- Test: `python3 -m unittest` in `plugins/mst-check`

- [ ] **Step 1: Confirm the algorithm.** Find an official or authoritative description of the 10-digit MST check digit (Tổng cục Thuế / Thông tư on mã số thuế) and record the source URL in `mst.py`'s header comment. Candidate: weights `31,29,23,19,17,13,7,5,3` on digits 1–9, check = `10 - (sum % 11)`, valid when it equals digit 10 (a result of 10 is never valid). Known-valid vectors computed with it: `0300588569`, `0101248141`, `0100109106`. If the source disagrees, follow the source and say so in the report.
- [ ] **Step 2: Failing test** `test_mst.py`:

```python
# SPDX-License-Identifier: Apache-2.0
import unittest
from mst import check

class CheckTest(unittest.TestCase):
    def test_valid_ten_digits(self):
        for code in ['0300588569', '0101248141', '0100109106']:
            self.assertEqual(check(code, allow_branch=False), ('valid', code))

    def test_wrong_check_digit(self):
        self.assertEqual(check('0300588568', allow_branch=False)[0], 'invalid')

    def test_spaces_and_dashes_are_ignored(self):
        self.assertEqual(check(' 0300-588-569 ', allow_branch=False), ('valid', '0300588569'))

    def test_branch_code(self):
        self.assertEqual(check('0300588569-001', allow_branch=True), ('valid', '0300588569001'))
        self.assertEqual(check('0300588569001', allow_branch=False)[0], 'invalid')
        self.assertEqual(check('0300588569000', allow_branch=True)[0], 'invalid')

    def test_garbage(self):
        for code in ['', 'abc', '123', None, '03005885690012']:
            self.assertEqual(check(code, allow_branch=True)[0], 'invalid')

if __name__ == '__main__':
    unittest.main()
```
Run: `cd /home/giabao/dev/OLP/CORE-DX/plugins/mst-check && python3 -I -m unittest -v` → FAIL (no module).
- [ ] **Step 3: Implement `mst.py`**

```python
# SPDX-License-Identifier: Apache-2.0
# Vietnamese tax code (mã số thuế) check digit. Source: <URL confirmed in Step 1>.
WEIGHTS = (31, 29, 23, 19, 17, 13, 7, 5, 3)

def _ten_ok(d):
    return len(d) == 10 and 10 - sum(int(c) * w for c, w in zip(d, WEIGHTS)) % 11 == int(d[9])

def check(code, allow_branch):
    """Returns ('valid' | 'invalid', normalized digits)."""
    d = ''.join(ch for ch in (code or '') if ch not in ' -')
    if not d.isdigit():
        return ('invalid', d)
    if len(d) == 10 and _ten_ok(d):
        return ('valid', d)
    if len(d) == 13 and allow_branch and _ten_ok(d[:10]) and d[10:] != '000':
        return ('valid', d)
    return ('invalid', d)
```
Run the tests → PASS. Commit `git add plugins/mst-check/mst.py plugins/mst-check/test_mst.py && git commit -m "feat(plugin-mst): tax code check digit"` (this step can run in Wave 1).
- [ ] **Step 4: `main.py`** (stdlib only): read env `PLACETFLOW_URL`, `KEYCLOAK_TOKEN_URL`, `PLUGIN_CLIENT_ID`, `PLUGIN_CLIENT_SECRET`; `token()` caches a client-credentials token until 30 s before `expires_in`; loop: `POST {PLACETFLOW_URL}/api/plugin/jobs/acquire`; for each job `check(job['inputs'].get('taxCode'), job['config'].get('allowBranch') == 'yes')`, then `POST .../complete` with `{"port": result, "writes": {"normalized": digits}}`; on an exception for a job `POST .../fail` with the message (≤ 500 chars); sleep 3 s when idle, back off doubling to 30 s on HTTP/network errors, reset on success; log one line per job to stdout without the tax code (only job id and outcome). Add `test_main.py` covering `handle(job) -> body` as a pure function (valid → `valid` + normalized; missing input → `invalid`).
- [ ] **Step 5: `Dockerfile`** (`python:3.12-slim`, copy the three `.py` files and `plugin.json`, non-root user, `CMD ["python", "-u", "main.py"]`); compose service:

```yaml
  plugin-mst:
    profiles: ["plugin-mst"]
    build: ./plugins/mst-check
    environment:
      PLACETFLOW_URL: http://gateway:9080
      KEYCLOAK_TOKEN_URL: http://keycloak:8080/auth/realms/placetflow/protocol/openid-connect/token
      PLUGIN_CLIENT_ID: plugin-mst-check
      PLUGIN_CLIENT_SECRET: ${PLUGIN_MST_SECRET:-}
    restart: unless-stopped
```
Check the gateway and keycloak service names and the token issuer in `docker-compose.yml` / `app/compose.yml` and adjust; if the issuer the BFF expects (`TOKEN_ISSUER`, public URL) differs from the internal Keycloak URL, fetch the token through the gateway's public `/auth` path instead so `iss` matches — state which in the README.
- [ ] **Step 6: Example process** `example/kiem-tra-nha-cung-cap.bpmn20.xml`: produce it from the canvas codec (a small script run once with `graphToPackage` on the Task 5 test graph), not by hand, and add a codec test that reads it back with `packageToGraph` without findings other than `plugin-missing` when no plugin is passed.
- [ ] **Step 7: `README.md`** (Vietnamese): what it checks, install on the admin page, put the secret in `.env` as `PLUGIN_MST_SECRET`, `COMPOSE_PROFILES=plugin-mst`, import the example via "Nạp gói", run the tests. Commit all with explicit paths: `git commit -m "feat(plugin-mst): sample tax code plugin, compose profile and example process"`

---

### Task 12: Docs and end-to-end

**Files:**
- Create: `docs/adr/0012-plugin-ngoai-loi.md`, `docs/guides/VIET_PLUGIN.md`, `scripts/e2e-plugin.sh`
- Modify: `docs/adr/0005-flowable.md` (one line: "Sửa đổi bởi ADR 0012"), `docs/ARCHITECTURE.md` (module table row `plugins/`, the principles table rows 4a and 4c gain the plugin sentence), `docs/API_REFERENCE.md` (admin and broker routes, link to the OpenAPI file), `docs/LIMITATIONS.md` (egress not enforced; no uninstall; AI does not draw plugin blocks; plugin files are not inputs), `docs/guides/CONFIGURATION.md` (profile `plugin-mst`, `PLUGIN_MST_SECRET`), `docs/README.md` (link the guide), `CHANGELOG.md`

- [ ] **Step 1: ADR 0012** (Vietnamese, the ADR template used by 0011): context (community blocks), decision (manifest + out-of-process service, BFF broker, one Keycloak client per plugin, topic with major version), consequences (what stays: allowlist, Flowable BFF-only; what changes: ADR 0005 workers may be remote through the broker; costs: one more admin right on `placetflow-users`).
- [ ] **Step 2: `VIET_PLUGIN.md`**: manifest walkthrough using `mst-check`, field-by-field table, the job loop with request/response examples matching the OpenAPI file, testing on the canvas with `tryResult`, security rules (what the plugin receives, what it may write, secret handling), publishing (license, SPDX, SemVer; catalog comes later).
- [ ] **Step 3: `scripts/e2e-plugin.sh`** following `scripts/e2e-goi.sh`'s structure: stack up with `COMPOSE_PROFILES=plugin-mst`; log in as the sample system admin; `POST /api/admin/plugins` with `plugins/mst-check/plugin.json`; write the secret to `.env`; `docker compose up -d plugin-mst`; import and deploy `example/kiem-tra-nha-cung-cap.bpmn20.xml`; start two requests (`0300588569`, `0300588568`); poll until the first waits at the approval step and the second ended rejected (timeout 90 s); assert `api.plugin_run` has two `done` rows. Exit non-zero with a Vietnamese message on each failure.
- [ ] **Step 4: Run** `node scripts/wording-guard.mjs` if it checks docs, and `reuse lint` if available. Commit docs and script with explicit paths: `git commit -m "docs(plugin): ADR 0012, plugin author guide and e2e"`

---

## Final review (main session)

- Read the full branch diff; compare with the spec sections 0–10.
- Full suite: `cd app && systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 900 npm test`; Python tests; `scripts/e2e-plugin.sh` when the stack can run.
- Check the security items by hand: plugin token on a user route, user token on `/api/plugin`, filtered inputs, `plugin-` client guard, reserved variables.

## Decisions after final review (2026-11-23, user-approved)

- Broker body limit is 256 KB (not 128 KB): a maximal valid result (20 writes × 2000 chars) is ~240 KB when a plugin's JSON escapes Vietnamese.
- Reading a plugin block takes the union of the installed manifest's ports and the ports the BPMN gateway already has, so a same-major manifest that drops a port does not make a deployed process unreadable.
- The sample plugin waits (logs once, sleeps) when its secret is empty instead of exiting, so enabling profile `plugin-mst` before install does not break `scripts/up.sh`.

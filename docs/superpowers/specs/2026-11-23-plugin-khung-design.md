# Plugin framework (khung plugin): community blocks that run outside the core (design)

Date: 2026-11-23. Sub-project **A** of three (A: plugin framework, B: device capabilities, C: community catalog).
Overview page (approved direction, field names there are an older sketch; this spec is the contract):
https://claude.ai/artifact/JpjweUNKZLucH11PhTZTxP

## 0. Why and what stays true

The community should be able to add new canvas blocks (send Zalo, sync accounting, check a tax code, drive a USB
fingerprint reader) without forking the core and without weakening what the core promises. Today a block kind is
hard-coded in about 20 places (web palette, shape, codec, checks, try, validate) and `TOPICS` in
`app/server/workflow/validate.js:12` is a fixed set, so nobody can add one from outside.

A plugin is **a manifest (`plugin.json`) plus a service that runs on its own** (any language, own container or an
office machine). The core reads the manifest to show the block; at run time the BFF brokers every job.

Decisions taken (with the reason):

| Decision | Reason |
|---|---|
| The BFF brokers jobs; a plugin never calls Flowable | `/workflow-jobs` has no per-topic filter and exposes every process variable (`platform/apisix/apisix.yaml:25-70`); ADR 0002/0005 keep Flowable for the BFF only |
| Plugins pull (`acquire`), never pushed to | works behind NAT (office machine with a device), same model as Flowable external workers |
| One generic canvas kind `plugin`, not a kind per plugin | the 20 hard-coded sites each gain one branch, once |
| Installed from the admin UI (not a folder + script) | friendly for operators and the base for sub-project C |
| Manifest keys in English, display text in Vietnamese | the manifest is a developer contract; labels are what users read |
| Standards: JSON Schema 2020-12 for the manifest, OpenAPI 3.1 for the plugin API, SPDX `license`, SemVer `version` | any language can validate the manifest and generate an API client; JSON-LD was considered and rejected (it describes linked data, not a contract) |
| `config` uses our own small field format, not full JSON Schema | the canvas must render every field as an input; same choice as Camunda element templates |
| Sample plugin: tax code (MST) check in Python, stdlib only | runs offline, needs no outside account, proves "any language" |

Unchanged rules: every package still passes `validatePackage`; a plugin cannot send BPMN/XML; Flowable routes stay
BFF-only; the black box (hộp đen) still seals only human decisions; AI never draws or deploys a plugin block.

## 1. Manifest (`plugin.json`, schema 1)

Published schema: `docs/schema/plugin.schema.json` (JSON Schema 2020-12, `$id`
`https://raw.githubusercontent.com/giabuh/PlacetFlow/main/docs/schema/plugin.schema.json`). A manifest may carry that
URL in `"$schema"` so editors validate it.

```json
{
  "$schema": "https://raw.githubusercontent.com/giabuh/PlacetFlow/main/docs/schema/plugin.schema.json",
  "schema": 1,
  "id": "mst-check",
  "version": "1.0.0",
  "license": "Apache-2.0",
  "title": "Kiểm tra mã số thuế",
  "description": "Kiểm chữ số kiểm tra của mã số thuế doanh nghiệp",
  "config": [
    { "id": "allowBranch", "label": "Chấp nhận mã chi nhánh 13 số", "type": "enum", "options": [
      { "value": "yes", "label": "Có" }, { "value": "no", "label": "Không" }], "required": true }
  ],
  "reads":  [{ "id": "taxCode", "label": "Mã số thuế", "type": "string" }],
  "writes": [{ "id": "normalized", "label": "Mã số thuế đã chuẩn hoá", "type": "string" }],
  "ports":  [{ "id": "valid", "label": "Hợp lệ" }, { "id": "invalid", "label": "Không hợp lệ" }],
  "tryResult": { "port": "valid", "writes": { "normalized": "0101234567" } },
  "egress": []
}
```

Rules (`app/server/plugins/manifest.js`, pure, `checkManifest(json) -> { manifest, problems[] }`, messages in Vietnamese):
- Whole file ≤ 64 KB. Unknown keys anywhere are a problem (not ignored).
- `schema` must be `1`. `id`: `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 29 chars (Keycloak `client.id` varchar(36) holds `plugin-<id>`). `version`: SemVer 2.0. `license`: an SPDX id
  (pattern check only, no list). `title` ≤ 60, `description` ≤ 300.
- `config`, `reads`, `writes`: each ≤ 20 items, ids `^[a-zA-Z][a-zA-Z0-9]{0,39}$`, unique within the list.
  Types: `config` takes `string | long | enum` (enum needs 1–30 `options`); `reads`/`writes` take `string | long`.
  A `writes` id may not be `port` (it would collide with `pl_<taskId>_port`, section 3).
- `ports`: 1–5 items, unique ids, Vietnamese labels ≤ 40.
- `tryResult.port` is one of `ports`; `tryResult.writes` has exactly the `writes` ids with values of the declared type.
- `egress`: ≤ 20 host names (no scheme, no path). It is a declaration for the admin to read; the core cannot enforce
  it (stated in `docs/LIMITATIONS.md`).

The same rules live in `plugin.schema.json`; a unit test checks both accept and reject the same fixtures.

## 2. Registry, install and plugin identity

SQL `app/sql/028_plugin.sql`:
- `api.plugin`: `id` (pk), `version`, `manifest jsonb`, `enabled bool`, `installed_by`, `installed_at`, `updated_at`.
- `api.plugin_run`: `id`, `plugin_id`, `version`, `job_id`, `process_instance_id`, `element_id`, `inputs jsonb`,
  `port`, `writes jsonb`, `outcome` (`done | failed | rejected`), `message`, `at`. Insert-only for the BFF.
- Both readable and writable only through the BFF's service role (same pattern as the other admin tables).

Routes (`app/server/plugins/routes.js`, role `quan-tri-he-thong` only):
- `POST /api/admin/plugins/preview` `{ manifest }` → `{ manifest, problems, warnings, upgrade: { from, major } | null }`.
  Writes nothing.
- `POST /api/admin/plugins` `{ manifest }` → install or upgrade. Re-checks (the preview proves nothing).
  - New id: insert row (enabled), create Keycloak client `plugin-<id>`, return `{ clientId, secret }` **once**.
  - Same id, same major: replace manifest and version, keep client and secret.
  - Same id, new major: refused (409) while any deployed process definition uses topic `plugin.<id>.v<old major>`;
    the answer lists those processes. Otherwise replace and keep the client.
- `POST /api/admin/plugins/:id/enable`, `/disable`. Disable answers the deployed processes that use the plugin so
  the UI can show them before confirming.
- `POST /api/admin/plugins/:id/secret` → regenerate, return the new secret once.
- `GET /api/admin/plugins` → rows plus, per plugin, the last 20 `plugin_run` rows and the processes using it.
- No uninstall in A (disable covers it).

Keycloak client `plugin-<id>`: confidential, service accounts on, standard and direct-grant flows off, **no realm or
client roles** (remove `default-roles-*` from its service account so it is never a `nhan-vien`). Created through the
existing `placetflow-users` service identity:
- grant it `realm-management` `manage-clients` (and `view-clients`) in `platform/keycloak/realm-placetflow.json`;
- extend the `/identity` path whitelist in `platform/apisix/apisix.yaml:59-68` with the client endpoints;
- `app/server/plugins/keycloak.js` refuses any client id that does not start with `plugin-`.

**BFF token rule (security-critical):** a token whose `azp` starts with `plugin-` is accepted **only** on
`/api/plugin/*`, and `/api/plugin/*` accepts **only** such tokens whose plugin row exists and is enabled. Every other
`/api` route rejects plugin tokens with 403 before any handler runs.

Admin page: a "Plugin" page in the system admin area (`app/web/src/features/system/`), following
`docs/design/DESIGN_SYSTEM.md` and reusing `ui/` components: list (title, version, enabled, processes using it,
last runs), install dialog (paste or upload `plugin.json` → preview showing reads, writes, ports, egress, license,
problems → Install → secret shown once with copy button and a warning), enable/disable with the process list,
regenerate secret.

## 3. Canvas

- Palette (`model/blocks.js`): a group **"Plugin"** filled from enabled plugins (from the canvas catalog the
  canvas already loads; add `plugins` to it: id, version, title, description, config, reads, writes, ports,
  tryResult, egress). Each block shows the plugin title and a `id@version` tag. No plugins → group hidden.
- Graph node: `kind: 'plugin'`, `props: { plugin: id, major: number, config: { [configId]: value },
  inputs: { [readId]: fieldId } }`. `parts: {}`. Ports = manifest `ports` ids.
- Panel `forms/PluginPanel.vue` (generic): config inputs by type; "Dữ liệu gửi đi" with one select per `reads` item,
  listing start/staff fields of a matching type (as `write-options.js` does); a read-only line with `egress`
  ("Gửi dữ liệu tới: …" or "Không gửi ra ngoài").
- BPMN (`server/canvas/write.js`): a `serviceTask` `flowable:type="external-worker"`
  `flowable:topic="plugin.<id>.v<major>"`, a data object `plugin_<taskId>` whose value is
  `JSON.stringify({ plugin, major, config, inputs })`, then an exclusive gateway routing on the variable
  `pl_<taskId>_port` (one condition per port, `${pl_<taskId>_port == '<portId>'}`). Writes land in
  `pl_<taskId>_<writeId>`.
- Read back (`read.js`, `workflow/bpmn.js`): a `plugin.*` topic plus its `plugin_<taskId>` data object and gateway
  fold into one `plugin` node even when the plugin is not installed (the process does not become view-only).
- Checks (`check.js` family), new codes with Vietnamese guidance in `finding-guide.js`:
  - `plugin-missing`: not installed or disabled. Draft saves; deploy is blocked.
  - `plugin-major`: installed major differs from `props.major`.
  - `plugin-input`: a `reads` item unbound, bound to a missing field, or type mismatch.
  - `plugin-config`: a required config value missing or not of its type.
  - Data flow: `genOf` = the `writes` variables and the port variable; `usesOf` = bound fields.
- Try (`server/canvas/try.js`): a `plugin` step sets `tryResult.writes` and leaves by `tryResult.port`; the run panel
  lets the user pick another port for that step (like the AI screening choice). Never calls the plugin.
- AI drafting (`from-spec`, assistant, proposals) does not produce `plugin` nodes in A.

## 4. Validator and deploy

- `validatePackage` gains an option `pluginTopics: Set<string>` (enabled plugins' `plugin.<id>.v<major>`); the
  deploy paths (`deployChecked`, pack preview/install, bundled deploy) pass the current set. Bundled processes never
  use plugins.
- `TOPICS` stays the fixed core set; a `plugin.*` topic is allowed only if in `pluginTopics`.
- `DATA_OBJECT` accepts `plugin_<taskId>`; its JSON is parsed and checked (`parsePlugin` in `workflow/bpmn.js`):
  shape, the plugin/major match the task's topic, `inputs` name fields that exist, `config` keys exist in the manifest.
- Allowed gateway condition adds the exact form `${pl_<taskId>_port == '<portId>'}`.
- `RESERVED` gains `pl_` and `plugin_` so no form field can spoof a plugin result.

## 5. Broker (`app/server/plugins/broker.js`, routes under `/api/plugin`)

Documented in `docs/schema/plugin-api.openapi.yaml` (OpenAPI 3.1) and `docs/API_REFERENCE.md`.

- `POST /api/plugin/jobs/acquire` → `{ jobs: [{ jobId, config, inputs }] }` (0 or 1 job). Rate limited per plugin.
  1. Plugin id from token `azp` (`plugin-<id>`); row must be enabled.
  2. Acquire from Flowable for topic `plugin.<id>.v<major>`, `workerId = plugin-<id>`, `lockDuration PT5M`.
  3. Read the task's `plugin_<elementId>` declaration from the process definition (cached per definition id), read
     the instance variables, and return **only** `inputs` = `{ readId: value of the bound field }`. No process id,
     no initiator, no other variable.
- `POST /api/plugin/jobs/:jobId/complete` `{ port, writes }`:
  - Job must belong to this plugin's topic and be locked by `plugin-<id>` (Flowable also enforces the worker id).
  - `port` ∈ manifest ports; `writes` has exactly the declared ids, declared types, strings ≤ 2000 chars, longs
    within `Number.isSafeInteger`. Otherwise 400, the job is failed with the reason, and a `rejected` run is logged.
  - On success: complete in Flowable with `pl_<elementId>_port` and `pl_<elementId>_<writeId>`, log a `done` run.
- `POST /api/plugin/jobs/:jobId/fail` `{ message }`: hand the job back with retries − 1 and `retryTimeout PT1M`
  (as `workers.js` does for retry workers); log a `failed` run. Out of retries → Flowable dead letter; the existing
  stuck-request views show the request.
- Plugin offline: jobs wait unlocked in Flowable; the request shows as waiting at that step.
- `plugin_run` logging failure is logged by the BFF and never blocks completing the job.

## 6. Packs (gói ngành)

`goi.json` accepts `plugins: [{ id, minVersion }]` (`goi/parse.js`). Preview and install report a problem for each
plugin not installed, disabled, or below `minVersion`, and refuse to install. Packs never install plugins.

## 7. Sample plugin `plugins/mst-check/`

- `plugin.json` (section 1), `main.py` (stdlib only: `urllib`, `json`), `mst.py` (pure check), `test_mst.py`
  (`unittest`), `Dockerfile` (python slim), `README.md` (Vietnamese: what it does, how to install it), SPDX headers.
- Config by env: `PLACETFLOW_URL` (gateway), `KEYCLOAK_TOKEN_URL`, `PLUGIN_CLIENT_ID`, `PLUGIN_CLIENT_SECRET`.
  Loop: get a client-credentials token (refresh before expiry), acquire, check, complete; on error back off
  (3 s idle, up to 30 s on errors).
- Check: strip spaces and dashes; 10 digits → check digit; 13 digits → first 10 valid and branch part `001`–`999`,
  accepted only when config `allowBranch` is `yes`. **The check-digit algorithm and test vectors must be confirmed
  against an official source before coding** (task 1 of the sample).
- `docker-compose.yml`: service `plugin-mst`, `profiles: ["plugin-mst"]`, env from `.env`
  (`PLUGIN_MST_SECRET`), like `nodered`.
- `plugins/mst-check/example/kiem-tra-nha-cung-cap.bpmn20.xml`: a sample process using the block (start form with a
  tax code, plugin step, approval on `valid`, rejection end on `invalid`). Imported via "Nạp gói", not bundled.

## 8. Docs

- `docs/adr/0012-plugin-ngoai-loi.md`: plugins run outside the core and go through the BFF; amends ADR 0005.
- `docs/guides/VIET_PLUGIN.md` (Vietnamese): write a manifest, the API, the job loop, testing with `tryResult`,
  installing, security expectations.
- `docs/ARCHITECTURE.md` (component row + principles table rows), `docs/API_REFERENCE.md`, `docs/LIMITATIONS.md`
  (egress not enforced; no uninstall; AI does not draw plugin blocks), `docs/guides/CONFIGURATION.md` (profile
  `plugin-mst`), `CHANGELOG.md`.

## 9. Testing

Per task: only the touched modules' tests, run under the machine's memory cap, one worker at a time.
- Unit: `manifest.js` (valid and invalid fixtures, shared with the JSON Schema check); `keycloak.js` prefix guard;
  BFF token rule (plugin token rejected on a normal route, user token rejected on `/api/plugin`); broker (filters to
  bound inputs, rejects wrong port/extra write/wrong type/other plugin's job; Flowable mocked); write/read round trip
  of a `plugin` node; `validatePackage` with and without `pluginTopics`, `RESERVED` for `pl_`; `try.js` plugin step;
  canvas findings; `goi/parse.js` `plugins`; web panel and palette model tests (no fake-DOM node assertions).
- Python: `python -m unittest` in `plugins/mst-check`.
- E2E `scripts/e2e-plugin.sh`: up with profile `plugin-mst`, install the manifest through the API, put the secret
  in the container env, deploy the example, submit one valid and one invalid tax code, assert each request reaches
  the expected step, and that `plugin_run` has two `done` rows.
- Full suite once at final review.

## 10. Out of scope (later sub-projects or never)

Catalog, signing and install-from-URL (C). Photo field and biometric confirmation (B). Plugin-provided UI or
iframes. File attachments as plugin inputs. Uninstall. Enforcing `egress`. AI drawing plugin blocks. Push delivery
to plugins.

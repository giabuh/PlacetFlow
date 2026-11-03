<!-- SPDX-License-Identifier: Apache-2.0 -->
# Units, Unit Approvers and Roles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `quan-tri-he-thong` holder sets up units, unit approvers, staff unit/title and approval roles in the app, with no CSV, Keycloak console or script.

**Architecture:** A new BFF module `app/server/org.js` orchestrates Keycloak (through the gateway's `/identity`, client `dxos-users`) and PostgREST (`/data/ns_don_vi`, `/data/ns_can_bo`, `/data/vai_tro`). Pure rules (protected roles, locks, code slugs) live in `app/server/org-model.js`, shared with `users.js`. Who approves for a unit is never stored: it is whoever holds the unit's role in Keycloak. Two new Vue pages (`Units.vue`, `Roles.vue`) and two new fields in the Users dialog.

**Tech Stack:** Node 22 ESM, Fastify 5, `node:test`, Vue 3 SFC, Tailwind 4, APISIX 3.11 (Lua pre-function), Keycloak 26.0. Commands run from `app/` unless a path says otherwise.

**Spec:** `docs/superpowers/specs/2026-11-03-don-vi-va-vai-tro-design.md` (read it first; section numbers below refer to it).

## Global Constraints

- No new dependency. Every new file starts with `// SPDX-License-Identifier: Apache-2.0` (`<!-- -->` in `.vue`/`.md`).
- Every test command runs under the memory cap: prefix with `systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0`. Example: `systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0 node --test server/org.test.js`. Full suite: same prefix + `npm test`.
- UI copy in Vietnamese, worded for any organization. The unit word goes through the terms helpers (`T('donVi')`/`t('donVi')` in the web, `w('donVi')` in the BFF). `server/school-words.test.js` and `server/neutral-wording.test.js` must keep passing; run `node ../scripts/wording-guard.mjs` too.
- Exact messages are the ones in spec §5; copy them verbatim.
- Protected roles (spec §4): `nhan-vien`, `ban-giam-doc`, `quan-tri-quy-trinh`, `quan-tri-he-thong`, `offline_access`, `uma_authorization`, and any role starting with `default-roles-`.
- Role code pattern the app can address: `^[a-z0-9_-]{1,60}$`. New unit code pattern: `^[a-z0-9]+(-[a-z0-9]+)*$`, up to 40.
- Never log a password or a request body.
- `npm test` passes at the end of every task.
- Workers share one tree: stage only your own files by explicit path. Commit messages: one line, no body, no `Co-Authored-By` trailer. Do not push.

## Review Focus

- A unit imported from CSV whose `nhom_truong` is `ban-giam-doc`: the Units page shows it locked (`system`), and the Users page can still assign `ban-giam-doc`. → Task 2 test `a protected nhom_truong locks the unit`, Task 4 test `roles of locked units stay assignable`.
- Saving approvers when Keycloak fails on the "remove old holder" step: the unit keeps both old and new holders and the answer is the partial-save message; saving again finishes. → Task 2 test `failure while removing old holders leaves a superset`.
- A Vietnamese name with `đ` and diacritics, or one made only of symbols, gets a valid unique code. → Task 2 `slug` tests.
- A unit whose role was deleted in Keycloak (`roleMissing`): picking an approver recreates the role instead of failing. → Task 2 test `missing role is recreated on save`.
- Two units listed with the same `nhom_truong` (CSV data): both locked `shared`; neither can change holders from the Units page. → Task 2 test `a shared role locks both units`.

## File Structure

| File | Responsibility |
|---|---|
| `app/server/org-model.js` (new) | Pure rules: `isProtected`, `CODE`, `slug`, `uniqueCode`, `lockOf`, `managedRoles` |
| `app/server/org.js` (new) | Routes `/api/units*`, `/api/role-admin*`; approver algorithm (§5.2), rename (§5.3), audit log |
| `app/server/org.test.js` (new) | Tests of both files, Keycloak/PostgREST/Flowable faked at the deps level |
| `app/server/users.js` | Export `adminGuard` and `keycloak`; unit/title fields; managed unit roles excluded; audit log |
| `app/server/linked.js` | `withOrgLabels` |
| `app/server/index.js` | Register `orgRoutes`; apply `withOrgLabels` at the two display sites; task-gone message |
| `platform/keycloak/realm-dxos.json`, `realm-sach.json`, `platform/apisix/apisix.yaml`, `app/server/realm.test.js` | `manage-realm`; identity path allowlist |
| `app/web/src/layout/nav.js`, `app/web/src/router.js`, `app/web/src/App.vue` | Pages `units`, `roles` |
| `app/web/src/screens/Units.vue`, `Roles.vue` (new); `Users.vue` | Screens (spec §7) |
| `app/web/dev/fixtures.js`, `api.mock.js`, `shots.mjs` | Mock answers and browser checks |
| `scripts/e2e-sach.sh`, `scripts/e2e-ui.mjs` | E2E on Docker |
| `docs/guides/dung-cho-to-chuc.md`, `docs/guides/them-quy-trinh.md`, `README.md` | Docs (spec §8) |

## Execution waves

- Wave 1 (parallel): Task 1, Task 2, Task 5.
- Wave 2 (parallel, after Wave 1): Task 3, Task 4, Task 6.
- Wave 3: Task 7 (it edits `shots.mjs` like Task 6).
- Wave 4: Task 8.

---

### Task 1: Keycloak right and gateway allowlist

**Files:**
- Modify: `platform/keycloak/realm-dxos.json`, `platform/keycloak/realm-sach.json`, `platform/apisix/apisix.yaml`
- Test: `app/server/realm.test.js`

**Interfaces:**
- Produces: `service-account-dxos-users` holds `realm-management` `view-users`, `query-users`, `manage-users`, `view-realm`, `manage-realm`. Gateway answers `403 {"message":"identity path not allowed"}` for any `/identity/*` method+path outside spec §6.2.

- [ ] **Step 1: Update the realm test.** In `realm.test.js` test `dxos-users service account has only user rights`: the allowed list becomes `['view-users', 'query-users', 'manage-users', 'view-realm', 'manage-realm']` and `manage-realm` is required; `dxos-bff has no realm-management rights` stays. Rename the test to `dxos-users service account has user rights and manage-realm`.
- [ ] **Step 2: Run** `node --test server/realm.test.js` (with the cap). Expected: FAIL on `manage-realm`.
- [ ] **Step 3: Realm files.** Add `manage-realm` to the service account's `realm-management` roles in both files; update the client `description` to list the five roles and say `manage-realm` is for creating roles from the Units and Roles pages (spec §6.1). Keep `sach.clients` deep-equal to `demo.clients` (an existing test checks it).
- [ ] **Step 4: Gateway.** In the `service-only` pre-function, after the `azp` check passes and only when `ctx.var.route_id == "identity"`, match `ctx.var.request_method` and `ctx.var.uri` against the spec §6.2 table (Lua patterns anchored with `^…$`; `<uuid>` = `[0-9a-f%-]+` of length 36, `<code>` = `[a-z0-9_%-]+` of length 1–60, checked with `#`). No match → `return 403, { message = "identity path not allowed" }`. Before writing it, list every `idp(` path in `app/server/users.js` and spec §5.1/§5.2 and confirm each matches.
- [ ] **Step 5: Run** `node --test server/realm.test.js`, then the full suite. Expected: PASS.
- [ ] **Step 6: Commit** `feat(platform): manage-realm for dxos-users and an identity path allowlist at the gateway`

Docker proof of the allowlist is in Task 8. Reviewer: `worker-opus` (permissions at the edge).

---

### Task 2: `org-model.js` and the `org.js` routes

**Files:**
- Create: `app/server/org-model.js`, `app/server/org.js`, `app/server/org.test.js`
- Modify: `app/server/users.js` (exports only, no behaviour change), `app/server/index.js` (register)

**Interfaces:**
- Consumes: `HttpError` (`forms.js`); `idp`, `gw`, `bffToken` deps as `userRoutes` gets them; `w(key)` from `index.js` (async, resolves to the lowercase term).
- Produces:
  - `users.js`: `export function adminGuard(req)` (the current `guard`: 403 `NOT_ADMIN` message, then 400 "Dữ liệu chưa hợp lệ" on `req.validationError`); `export function keycloak(idp)` → `kc(req, path, opts?, { password?: boolean, notFound?: string })` (the current `kc`; `notFound` defaults to "Không tìm thấy người dùng"). `userRoutes` uses both; its tests stay green unchanged.
  - `org-model.js`:
    - `isProtected(code: string) → boolean`
    - `CODE: RegExp` = `/^[a-z0-9_-]{1,60}$/`
    - `slug(text: string, fallback: string) → string` (spec §5.1)
    - `uniqueCode(base: string, taken: Set<string>, max = 60) → string` (`base`, else `base-2`, `base-3`, …; cuts `base` so the result fits `max`)
    - `lockOf(unit: { ma_dv, nhom_truong }, units: Array) → null | 'system' | 'shared' | 'unsupported'` (null when `nhom_truong` is empty)
    - `managedRoles(units: Array) → Set<string>` (the `nhom_truong` of units whose `lockOf` is null and `nhom_truong` is set)
  - `org.js`: `export function orgRoutes(app, { idp, gw, bffToken, w })` with the routes of spec §5.1 (`/api/units`, `/api/units/:ma`, `/api/role-admin`, `/api/role-admin/:ma`). Answer shapes exactly as spec §5.1.
  - `index.js`: `orgRoutes(app, { idp, gw, bffToken, w })` registered right after `userRoutes`.

- [ ] **Step 1: Write model tests** in `org.test.js`:
  - `slug('Phòng Hành chính', 'don-vi') === 'phong-hanh-chinh'`; `slug('Đội Kỹ thuật – Điện', 'don-vi') === 'doi-ky-thuat-dien'`; `slug('***', 'vai-tro') === 'vai-tro'`; a 70-character name gives ≤ 40 characters with no trailing `-`.
  - `uniqueCode('ke-toan', new Set(['ke-toan', 'ke-toan-2'])) === 'ke-toan-3'`; a 60-character base with a taken code still returns ≤ 60.
  - `isProtected` true for the seven names and `default-roles-dxos`; false for `tp-hanh-chinh`.
  - `a protected nhom_truong locks the unit`: `lockOf({ ma_dv: 'a', nhom_truong: 'ban-giam-doc' }, …) === 'system'`.
  - `a shared role locks both units`: two units with `nhom_truong: 'tp-x'` → both `'shared'`.
  - `'TP Hành chính'` → `'unsupported'`; empty → `null`; `managedRoles` returns only the unlocked ones.
- [ ] **Step 2: Run** `node --test server/org.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `org-model.js`** and export `adminGuard`/`keycloak` from `users.js` (pure move). Run: model tests PASS, `users.test.js` PASS.
- [ ] **Step 4: Write route tests** in `org.test.js` with a harness like `users.test.js` (`buildApp` with fake `idp`, `gw`, `bffToken`, `verifyUser`). The fake Keycloak keeps users, roles and role holders; the fake `gw` serves `/data/ns_don_vi`, `/data/ns_can_bo`, `/data/vai_tro` (GET/POST/PATCH, recording calls) and `/workflow/query/tasks` (`{ total: pending }`). Tests:
  - `non-admin gets 403` on all six routes, no backend call.
  - `GET /api/units` returns rows with `approvers` (name = `lastName firstName` trimmed), `members` counts, `locked`, `roleMissing`, and `fallback` = `ban-giam-doc`'s `ten`.
  - `POST without ma derives a unique code`: `{ ten: 'Phòng Hành chính', approvers: [] }` with `phong-hanh-chinh` taken → `ma: 'phong-hanh-chinh-2'`; an explicit bad `ma` (`'A B'`) → 400; a taken explicit `ma` → 409 "Mã đơn vị đã được dùng".
  - `first approver creates truong-<ma>`: calls in order `GET /roles/truong-x` (404) → `POST /roles` → label upsert `{ ma: 'truong-x', ten: 'Trưởng <ten>', phong_ban: '<ten>' }` → role-mapping POST → PATCH `nhom_truong` → no DELETE.
  - `changing heads keeps the role and moves holders`: holders `[hung]`, body `[lan]` → POST mapping for lan before PATCH (if needed) before DELETE mapping for hung; the role code is unchanged.
  - `failure while removing old holders leaves a superset`: `idp` fails the DELETE → 502 "Mới lưu được một phần, hãy bấm Lưu lại"; fake store shows both holders; a second identical PUT succeeds and leaves only lan.
  - `missing role is recreated on save`: `nhom_truong: 'tp-x'`, Keycloak 404 for it → `POST /roles` with name `tp-x`.
  - `truong-<ma> taken by another unit gets a suffix`.
  - `locked unit refuses approvers with the reason` (all three reasons, each ending "; đổi người giữ vai trò này ở trang Người dùng"), but `PUT` without `approvers` renames it.
  - `disabled approver is refused` (400 "Tài khoản đã khóa không thể làm người duyệt"); `service account approver is 404`; `11 approvers is 400`; duplicate ids 400; a `ten` that is blank, over 100 characters or holds a control character is 400.
  - `emptying with pending tasks is 409` with "Còn 2 việc đang chờ người duyệt của đơn vị này. Hãy chọn người duyệt mới, hoặc đợi xử lý xong rồi bỏ trống." (fake `w('donVi')` → `'đơn vị'`); `emptying without pending` → PATCH `nhom_truong: null` before every DELETE mapping; label not deleted.
  - `rename relabels an unlocked role only`.
  - `role-admin list`: kinds `unit`/`system`/`custom`, `holders` capped (101 users → `'100+'`), `unlabeled` excludes protected and labeled roles.
  - `role-admin create`: `{ ten: 'Kế toán', phong_ban: '' }` → `POST /roles` name `ke-toan` then label upsert; taken → `ke-toan-2`.
  - `role-admin rename`: unknown code 404; a managed unit role 400 "Vai trò của đơn vị đổi tên ở trang Đơn vị"; an unlabeled Keycloak role gets its label (upsert).
  - `every change is logged with the caller` (logger stream like `users.test.js`): one info line containing `quan.tri` per mutation.
- [ ] **Step 5: Run** `node --test server/org.test.js`. Expected: FAIL (routes missing).
- [ ] **Step 6: Implement `org.js`** following spec §5.1–§5.3 and §5.7. Holders: `GET /roles/<code>/users?briefRepresentation=true&max=50`. Pending: `gw(svc, '/workflow/query/tasks', { method: 'POST', body: { candidateGroup: role, size: 1 } })`, read `.total`. Label upsert: `gw(svc, '/data/vai_tro?on_conflict=ma', { method: 'POST', body, prefer: 'resolution=merge-duplicates,return=minimal' })`. Unit writes: `POST /data/ns_don_vi` and `PATCH /data/ns_don_vi?ma_dv=eq.<enc>`. Any failure after the first write becomes the partial-save 502 (keep `err.detail` for the log).
- [ ] **Step 7: Run** `node --test server/org.test.js server/users.test.js`, then the full suite. Expected: PASS.
- [ ] **Step 8: Commit** `feat(org): units with their approvers and role administration in the BFF`

Reviewer: `worker-opus` (role assignment is auth and permissions).

---

### Task 3: Users get a unit and a title

**Files:**
- Modify: `app/server/users.js`
- Test: `app/server/users.test.js`

**Interfaces:**
- Consumes: `managedRoles`, `lockOf` (Task 2, `org-model.js`).
- Produces: `GET /api/users` rows gain `unit: string | null`, `title: string`. `POST`/`PUT /api/users` accept optional `unit` (string or null) and `title` (string ≤ 100), spec §5.4.

- [ ] **Step 1: Write tests** (extend the harness's `gw` to serve `/data/ns_don_vi` and `/data/ns_can_bo` GET/POST, recording calls):
  - `list shows unit and title`; usernames are sent quoted in one `ma_cb=in.(…)` call.
  - `create with a unit writes the staff record`: body `{ …, unit: 'hanh-chinh', title: 'Chuyên viên' }` → upsert `{ ma_cb, ho_ten: 'E2E Tạm', don_vi, chuc_vu }` with no `bo_mon` key.
  - `unknown unit is 400` "Đơn vị không tồn tại"; `unit without title is 400`.
  - `blank unit for a person with a record is 400` with the spec message.
  - `name change follows into ho_ten` when a record exists and `unit` is absent; no staff write when there is no record.
  - `empty names give the username as ho_ten`.
  - `staff write failing after create is 502` "Đã tạo tài khoản nhưng chưa lưu đơn vị, hãy mở Sửa để lưu lại".
  - `managed unit roles are never added or removed`: user holds `truong-x` (managed); PUT with roles `['nhan-vien']` → no DELETE for `truong-x`; PUT adding `truong-x` to someone → no POST for it.
  - `roles of locked units stay assignable`: unit with `nhom_truong: 'ban-giam-doc'` → PUT adding `ban-giam-doc` maps it.
  - `every change is logged with the caller` for create, edit, enable, password (never the password).
- [ ] **Step 2: Run** `node --test server/users.test.js`. Expected: new tests FAIL.
- [ ] **Step 3: Implement** in `users.js` per spec §5.4 and §5.7. Read units once per mutating request (`/data/ns_don_vi?select=ma_dv,nhom_truong`). Staff upsert: `POST /data/ns_can_bo?on_conflict=ma_cb` with `prefer: 'resolution=merge-duplicates,return=minimal'`.
- [ ] **Step 4: Run** `node --test server/users.test.js`, then the full suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(users): unit and title in the user dialog's API; unit roles stay with the Units page`

Reviewer: `worker-opus` (role assignment).

---

### Task 4: Approvers read names; a task already handled says so

**Files:**
- Modify: `app/server/linked.js`, `app/server/index.js`
- Test: `app/server/linked.test.js`, `app/server/workflow.test.js`

**Interfaces:**
- Produces: `withOrgLabels(sources: object, units: Array<{ ma_dv, ten }>, roles: Array<{ ma, ten }>) → object` (a new object; inputs untouched).

- [ ] **Step 1: Write tests.** `linked.test.js`:
  - `withOrgLabels fills unit names and approval-group labels`: a source with column `don_vi` and `cot_nhom_duyet: ['nhom_truong_don_vi']` gets `gia_tri` for both; `linkedData` then shows "Phòng Hành chính" and "Trưởng Phòng Hành chính".
  - `explicit gia_tri wins` and `other columns are untouched`; the input object is not mutated.
  `workflow.test.js`: `a task that no longer exists says it was handled`: Flowable 404 on `GET /workflow/runtime/tasks/<id>` → `GET /api/tasks/<id>` and `POST /api/tasks/<id>` answer 404 "Việc này đã được xử lý hoặc không còn chờ duyệt".
- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Implement.** `withOrgLabels` per spec §5.5. In `index.js`: the task view (`linkedData(…, await loadSources(gw, svc))`) and the leader's `unitLabels` read `/data/ns_don_vi?select=ma_dv,ten` and `/data/vai_tro?select=ma,ten` in parallel with the sources and pass `withOrgLabels(...)`; a failed read falls back to the plain sources (existing `catch` paths). `allowedTask`: catch the task GET's `HttpError` with status 404 and throw `HttpError(404, 'Việc này đã được xử lý hoặc không còn chờ duyệt')`.
- [ ] **Step 4: Run** both files, then the full suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(review): approvers read unit names and group labels; a handled task says so`

---

### Task 5: Web wiring, mock and the Units page

**Files:**
- Create: `app/web/src/screens/Units.vue`
- Modify: `app/web/src/layout/nav.js`, `app/web/src/layout/nav.test.js`, `app/web/src/router.js`, `app/web/src/router.test.js`, `app/web/src/App.vue`, `app/web/dev/fixtures.js`, `app/web/dev/api.mock.js`, `app/web/dev/shots.mjs`

**Interfaces:**
- Consumes: answer shapes of spec §5.1 (the mock reproduces them; no BFF needed).
- Produces: pages `units` (`#/don-vi`) and `roles` (`#/vai-tro`) in `nav.js`/`router.js`; fixtures `units()` and `roleAdmin()` in `fixtures.js`; mock routes `/units*` and `/role-admin*` in `api.mock.js` (same refusals and messages as the BFF for: non-admin 403, locked 400, pending 409 when `?pending=1`, 11 approvers 400, `?fail=/units` 500; `?empty=1` gives no units and no custom roles); shots entries `units` and `roles` for `ht`.

- [ ] **Step 1: Write tests.** `nav.test.js`: `quan-tri-he-thong` sees `units` and `roles` after `users` in "Quản lý"; `quan-tri-quy-trinh` sees neither; `pages().units.title === 'Đơn vị'`; `crumbOf(route('units')) === 'Quản lý / Đơn vị'`; with terms `{ donVi: 'Phòng ban' }` the title is "Phòng ban". `router.test.js`: `#/don-vi` ↔ `units`, `#/vai-tro` ↔ `roles`.
- [ ] **Step 2: Run** `node --test web/src/layout/nav.test.js web/src/router.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** nav (spec §7 titles, descs, icons), router, `App.vue` (mount `Units` like `Users`, with `:roles="roleCatalog" :busy="busy"`; in the `allowed` computed the `users` line becomes `if (['users', 'units', 'roles'].includes(route.value.name)) return roles.includes('quan-tri-he-thong')`). Fixtures: 4 units: one with 1 approver, one empty, one `locked: 'system'`, one with a disabled approver; `roleAdmin()` with one of each kind and 2 `unlabeled`. Then `Units.vue` per spec §7 with existing components only; the approver search reuses `debounce` from `./designer/debounce.js` and `GET /users?q=`.
- [ ] **Step 4: Run** the two test files and the full suite. Expected: PASS. Then `npm run dev:mock` and `node web/dev/shots.mjs units`. Expected: OK lines, no sideways scroll at 390px. Add a `CHECKS.units` entry: open "Thêm đơn vị", focus lands on the name field, Esc closes; add one approver chip and remove it. Look at `web/dev/shots/*units*.png` yourself.
- [ ] **Step 5: Commit** `feat(web): Units page with its approvers, routes and mock`

---

### Task 6: Roles page

**Files:**
- Create: `app/web/src/screens/Roles.vue`
- Modify: `app/web/src/App.vue` (mount `Roles` like `Units`), `app/web/dev/shots.mjs` (`CHECKS.roles`)

**Interfaces:**
- Consumes: `roleAdmin()` fixture and mock routes (Task 5); `GET /role-admin`, `POST /role-admin`, `PUT /role-admin/:ma`.

- [ ] **Step 1: Implement** `Roles.vue` per spec §7: table, "Thêm vai trò" dialog, "Chưa có tên hiển thị" section with "Đặt tên" opening the same dialog with the code fixed; no "Sửa tên" for `kind: 'unit'`.
- [ ] **Step 2: Add `CHECKS.roles`**: add "Kế toán" → toast and a new row; "Đặt tên" on an unlabeled role moves it into the table.
- [ ] **Step 3: Run** the full suite, `npm run dev:mock`, `node web/dev/shots.mjs roles`. Expected: PASS / OK lines. Look at the shots.
- [ ] **Step 4: Commit** `feat(web): Roles page`

---

### Task 7: Users dialog gets unit and title

**Files:**
- Modify: `app/web/src/screens/Users.vue`, `app/web/dev/fixtures.js` (`managedUsers` gains `unit`/`title`), `app/web/dev/api.mock.js` (`usersRoute` applies spec §5.4 rules), `app/web/dev/shots.mjs` (`CHECKS.users`)

**Interfaces:**
- Consumes: `GET /units` (Task 5 mock) for the select and for managed unit roles (`role` of rows with `locked` null).

- [ ] **Step 1: Implement** per spec §7: Đơn vị select (with "Chưa thuộc <đơn vị> nào" only when the row has no `unit`), Chức vụ (default "Nhân viên", required with a unit), table column Đơn vị (unit `ten`), managed unit roles disabled with "Đổi ở trang <Đơn vị>". Body sends `unit` and `title` on add and edit.
- [ ] **Step 2: Extend `CHECKS.users`**: editing a person who has a unit offers no "Chưa thuộc…" option; a managed unit role checkbox is disabled.
- [ ] **Step 3: Run** the full suite, `npm run dev:mock`, `node web/dev/shots.mjs users`. Expected: PASS / OK lines.
- [ ] **Step 4: Commit** `feat(web): unit and title in the user dialog`

---

### Task 8: Docker E2E and docs

**Files:**
- Modify: `scripts/e2e-sach.sh`, `scripts/e2e-ui.mjs`, `docs/guides/dung-cho-to-chuc.md`, `docs/guides/them-quy-trinh.md`, `README.md`

**Interfaces:**
- Consumes: everything above. The running stack is the clean one (`DEMO_DATA=false`, `realm-sach.json`); do **not** run `docker compose down -v`.

Note: spec §9 puts the gateway checks in `scripts/e2e.sh`, but the identity checks live in `e2e-sach.sh` section 11, so they go there.

- [ ] **Step 1: Upgrade the running stack** with the command the docs will give (spec §6.1): `kcadm.sh config credentials` against `master`, then `kcadm.sh add-roles -r dxos --uusername service-account-dxos-users --cclientid realm-management --rolename manage-realm`. Then `docker compose up -d --build app` and `docker compose restart gateway`.
- [ ] **Step 2: Rewrite `e2e-sach.sh` sections 2 and 4** to build the organization through the app as `quan.tri`:
  - Units `hanh-chinh` "Phòng Hành chính" and `kinh-doanh` "Phòng Kinh doanh" via `POST /api/units` (409 on rerun → `PUT`).
  - The four people of `can-bo.csv` via `POST /api/users` with `roles: ["nhan-vien"]`, `unit`, `title` (409 → find by `GET /api/users?q=` and `PUT`). Permanent passwords still through Keycloak master admin REST, as today.
  - `PUT /api/units/hanh-chinh` `{ ten, approvers: [tp.hung's id] }`.
  - Keep one CSV import: `ns_can_bo` from `can-bo.csv` after the app-made rows → count unchanged.
  - Update the role-registry regex at the top to allow `tp-hanh-chinh` and/or `truong-hanh-chinh`, and the label check to read the unit's role from `GET /api/units` and expect "Trưởng Phòng Hành chính" (or the CSV label on a stack that ran an older version: accept either).
- [ ] **Step 3: Add head-change checks** after section 5's first approval: nv.minh sends a request; `PUT` approvers `[nv.hoa]`; with fresh tokens nv.hoa sees the task and tp.hung gets 403 on it; emptying approvers now → 409; nv.hoa approves; restore `[tp.hung]`.
- [ ] **Step 4: Add to section 11:** a `dxos-users` token (client credentials, `USERS_CLIENT_SECRET`) gets 200 on `GET $GW/identity/users`, `GET $GW/identity/roles`, `GET $GW/identity/roles/nhan-vien/users`; 403 on `GET $GW/identity/clients`, `PUT $GW/identity/`, `DELETE $GW/identity/roles/nhan-vien`. Role admin: create "E2E Kế toán" → code `e2e-ke-toan`, rename it, then remove it in the cleanup trap (Keycloak master admin `DELETE` role + `DELETE FROM api.vai_tro WHERE ma LIKE 'e2e-%'`), also at the start for reruns.
- [ ] **Step 5: Add an org flow to `e2e-ui.mjs`** (`ONLY=org`): as `quan.tri` open `#/don-vi`, add unit "E2E Phòng thử" with approver `tp.hung`, see the row with "Trần Quốc Hùng"; open `#/nguoi-dung`, set `nv.lan`'s unit to it and save, then back to `kinh-doanh`; open `#/vai-tro`, see "Trưởng E2E Phòng thử". Screenshot each step when a shots dir is given. Cleanup: unit approvers emptied via the API; the unit row deleted with `sql` (no delete route by design) and its role removed through Keycloak master admin.
- [ ] **Step 6: Run** `scripts/e2e-sach.sh` twice (rerun safety), `ONLY=users node scripts/e2e-ui.mjs`, `ONLY=org node scripts/e2e-ui.mjs <empty dir>`. Expected: no `FAIL`. If `GET /roles/<code>/users` needs a right the account lacks, stop and report (spec §10).
- [ ] **Step 7: Docs** per spec §8: `dung-cho-to-chuc.md` Steps 5–6 through the screens, CSV as "Nhập hàng loạt", the ~5-minute note, the upgrade command; `README.md` line ~117 and `them-quy-trinh.md` lines ~46 and ~57 no longer ask for `gia_tri` on unit and approval-group codes; README "Nâng cấp bản cài cũ" gets the `manage-realm` command. Run `node scripts/wording-guard.mjs`.
- [ ] **Step 8: Commit** `test(e2e): organization built through the app; docs for units and roles`

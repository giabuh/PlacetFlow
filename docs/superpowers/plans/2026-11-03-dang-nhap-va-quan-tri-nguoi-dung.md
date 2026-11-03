<!-- SPDX-License-Identifier: Apache-2.0 -->
# Sign-in theme and user administration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keycloak's sign-in pages take the product's look, and holders of `quan-tri-he-thong` manage users from the app
while Keycloak keeps its console.

**Architecture:** A CSS-only child theme of `keycloak.v2`. A Tier 2 page calls BFF routes in `app/server/users.js`,
which call Keycloak's admin REST API through a new gateway route `/identity/*` open only to the new client `dxos-users`.

**Tech Stack:** Keycloak 26.0 themes, APISIX standalone YAML, Fastify 5, Vue 3 + Tailwind v4, `node --test`,
Playwright (E2E).

**Spec:** `docs/superpowers/specs/2026-11-03-dang-nhap-va-quan-tri-nguoi-dung-design.md`

## Global Constraints

- Keycloak source and bundled libraries are never modified; only `platform/keycloak/themes/dxos` and realm JSON change.
- No new npm dependency, no build tool for the theme.
- User-visible text in Vietnamese and fit for any organization: no school words outside demo data
  (`school-words`, `neutral-wording`, `wording-guard` stay green).
- Role code `quan-tri-he-thong`, name "Quản trị hệ thống", realm role description "Quản trị người dùng và phân quyền".
- Client `dxos-users`, secret env `USERS_CLIENT_SECRET`; `dxos-bff` gains no `realm-management` role.
- The temporary password is never logged and never returned.
- UI only through tokens of `app/web/src/theme.css` and components in `app/web/src/ui/` (`design.test.js`).
- Commit messages: one line, no body, no Co-Authored-By trailer.
- Run unit tests from `app/`: `npm test`.

## Review Focus

1. Search text with `%`, `&`, `#` or Vietnamese diacritics: must be URL-encoded to Keycloak and return matches, not 400/502. (Task 3 test `search text is encoded`.)
2. A user holding a role outside `api.vai_tro` (added in the console, or `default-roles-dxos`) is edited from the app: that role must survive. (Task 3 test `roles outside the catalog are kept`.)
3. The administrator edits their own row: name/email change works, disabling or dropping their own `quan-tri-he-thong` is refused; the UI disables those controls. (Task 3 `self-protection`, Task 4 own-row check.)
4. Email left empty when creating or editing: allowed, the user simply has no email (Keycloak users may lack one). (Task 3 test `empty email is allowed`.)
5. A user deleted in the console while the page is open, then edited: answer 404 "Không tìm thấy người dùng", page reloads the list. (Task 3 test `missing user is 404`.)

---

### Task 1: Sign-in theme

**Agent:** worker-sonnet, CSS and config with every decision made.

**Files:**
- Modify: `platform/keycloak/themes/dxos/login/theme.properties`, `platform/keycloak/themes/dxos/login/messages/messages_vi.properties` (only if a text changes)
- Create: `platform/keycloak/themes/dxos/login/resources/css/dxos.css`
- Create: `platform/keycloak/themes/dxos/login/resources/fonts/inter-latin-wght-normal.woff2`, `inter-vietnamese-wght-normal.woff2` (copy from `app/node_modules/@fontsource-variable/inter/files/`)
- Create: `LICENSES/OFL-1.1.txt`; Modify: `REUSE.toml` (annotation for `platform/keycloak/themes/dxos/login/resources/fonts/**`, `OFL-1.1`, copyright "The Inter Project Authors")
- Test: `app/web/src/login-theme.test.js`

**Interfaces:**
- Produces: field ids `username`, `password`, `kc-login`, `password-new`, `password-confirm` unchanged (Task 5 signs in through them).

- [ ] **Step 1: Write the failing test** `app/web/src/login-theme.test.js`
  - `test('login theme tokens match theme.css')`: parse every `--color-*`, `--radius-*`, `--shadow-*`, `--text-*` declaration in the `@theme` block of `theme.css`; parse `:root` declarations in `dxos.css`; for each name present in both, `assert.equal` the values. Also assert `dxos.css` declares at least `--color-paper`, `--color-ink`, `--color-ash`, `--color-blue`, `--color-red`.
  - `test('theme keeps the parent styles')`: `theme.properties` has `parent=keycloak.v2` and its `styles=` line ends with `css/dxos.css`.
  - Skip both like `realm.test.js` when `platform/` is absent.
- [ ] **Step 2: Run** `node --test web/src/login-theme.test.js` from `app/`. Expected: FAIL (file missing).
- [ ] **Step 3: Implement.** In the running Keycloak (`docker compose exec keycloak cat /opt/keycloak/lib/lib/main/org.keycloak.keycloak-themes-*.jar` → unzip `theme/keycloak.v2/login/theme.properties`) read the parent's `styles=` and set ours to the same list plus `css/dxos.css`. Write `dxos.css` per spec §3.2: `@font-face` for the two subsets with their `unicode-range` from fontsource's CSS; `:root` tokens; `body`/page background `paper`; card centred, 400px max, `ash` border, `card` radius; 390px: full width, 16px margin, no horizontal scroll; inputs 40px, `smoke` border, focus `charcoal` + `ring`; primary button `ink`; links `blue`; alerts error `red`/`red-tint`, warning/info `amber`/`amber-tint`; hide the Keycloak logo and realm-name header. Override no FTL unless CSS cannot reach; if one is needed, record which and why in the commit message.
- [ ] **Step 4: Run** the test again. Expected: PASS. Then `docker compose restart keycloak` and screenshot at 1280px and 390px: sign in, wrong password, disabled account (disable a demo user in the console, re-enable after), update password (set a temporary password in the console), logout confirm. Save as `docs/design/dang-nhap-*.png`. Check: no sideways scroll at 390px, Vietnamese diacritics render in Inter.
- [ ] **Step 5: Run** `npm test` from `app/` and `scripts/e2e-ui.mjs` sign-in of one account (`ONLY=2280600001`). Expected: green.
- [ ] **Step 6: Commit** `feat(login): sign-in pages follow the app's design system`

---

### Task 2: Keycloak role, client, gateway route, env and seed

**Agent:** worker-sonnet implements (decisions are settled); review by worker-opus (permissions are high-risk).

**Files:**
- Modify: `platform/keycloak/realm-dxos.json`, `platform/keycloak/realm-sach.json`, `platform/apisix/apisix.yaml`, `scripts/init-env.sh`, `docker-compose.yml`, `app/compose.yml`, `app/sql/005_vai_tro.sql`, `app/sql/tests/005_vai_tro_test.sql`, `app/sql/tests-sach/001_sach_test.sql`, `README.md` ("Nâng cấp bản cài cũ"), `app/server/realm.test.js`

**Interfaces:**
- Produces: env `USERS_CLIENT_SECRET` in Keycloak and app; gateway `GET|POST|PUT /identity/<path>` → Keycloak `/admin/realms/dxos/<path>`, `403` unless `azp == "dxos-users"`; demo user `qt.hethong` (realm-dxos); `quan.tri` holds `quan-tri-he-thong` (realm-sach); `api.vai_tro` row `quan-tri-he-thong`.

- [ ] **Step 1: Write failing tests** in `realm.test.js`:
  - `both realms define quan-tri-he-thong` (role with the description from Global Constraints).
  - `dxos-users is a service client only`: `publicClient false`, `serviceAccountsEnabled true`, `standardFlowEnabled false`, `directAccessGrantsEnabled false`, `secret "${USERS_CLIENT_SECRET}"`.
  - `dxos-users service account has only user rights`: the user with `serviceAccountClientId: "dxos-users"` has `clientRoles["realm-management"]` ⊆ `["view-users","query-users","manage-users","view-realm"]` and includes the first three.
  - `dxos-bff has no realm-management rights`: no service-account user for `dxos-bff` with `clientRoles["realm-management"]`.
  - `admin events on without details`: `adminEventsEnabled true`, `adminEventsDetailsEnabled false`.
  - `qt.hethong holds only the new role` (demo) and `qt.quytrinh does not hold it`; `quan.tri holds it` (sach). Update `clean realm has a single administrator user` only if needed (it stays `['quan.tri']`).
- [ ] **Step 2: Run** `node --test server/realm.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** the realm changes in both files (keep `sach.clients` deep-equal to `demo.clients`). Gateway route `identity`: copy the `service-only` plugin config as `users-only` with `claims.azp ~= "dxos-users"` and message `"identity API is reserved for user administration"`; route `uri: /identity/*`, `proxy-rewrite regex_uri ["^/identity/(.*)", "/admin/realms/dxos/$1"]`, no header rewrite, upstream `keycloak:8080`. Add `USERS_CLIENT_SECRET` to the `init-env.sh` loop, to Keycloak's env in `docker-compose.yml` (`:?run scripts/init-env.sh`) and the app's env in `app/compose.yml`. SQL: add `('quan-tri-he-thong', 'Quản trị hệ thống', '')` to both seed lists of `005_vai_tro.sql`; update the two SQL tests' expected role lists. README: say installs before 2026-11-03 must re-import the realm (existing command) to get the role, `dxos-users` and `qt.hethong`.
- [ ] **Step 4: Run** `npm test` and `scripts/test-sql.sh` (or `test-sql-local.sh`). Expected: PASS.
- [ ] **Step 5: Prove on Docker** (spec §4.3 risk, stop and report if it fails): `scripts/init-env.sh`, re-import the realm, `docker compose up -d`. Then
  - `dxos-users` token: `curl -H "Authorization: Bearer $T" localhost:9080/identity/users?max=1` → `200` JSON array.
  - Same token on `localhost:9080/identity/roles/ban-giam-doc` → if `403`, add `view-realm` to the service account, re-import, retry, and note it in the realm client's `description`.
  - `dxos-bff` token and a demo user token on `/identity/users` → `403`.
  - `localhost:9080/identity/../../master/users` style paths do not reach realm `master` (expect `403`/`404`).
- [ ] **Step 6: Commit** `feat(identity): user administration role, dxos-users client and gateway route`

---

### Task 3: BFF user routes

**Agent:** worker-sonnet implements; review by worker-opus (permissions).

**Files:**
- Create: `app/server/users.js`, `app/server/users.test.js`
- Modify: `app/server/platform.js` (`verifyUser` returns `id: payload.sub`; add `usersToken`, `idp`), `app/server/index.js` (destructure `idp` from `{ ...platform, ...deps }`, register `userRoutes`)

**Interfaces:**
- Consumes: gateway `/identity/*` and `USERS_CLIENT_SECRET` from Task 2; `gw(token, '/data/vai_tro?select=ma')` for the role catalog.
- Produces:
  - `platform.idp(path: string, { method = 'GET', body } = {}) => Promise<{ status: number, body: any, headers: Headers }>`: calls `GATEWAY + '/identity' + path` with `usersToken()`; never throws on HTTP status (network errors do throw).
  - `export const SYSTEM_ADMIN = 'quan-tri-he-thong'` in `users.js`.
  - `export function userRoutes(app, { idp, gw, bffToken })` registering:
    - `GET /api/users?q=&page=` → `{ rows: [{ id, username, firstName, lastName, email, enabled, roles: string[] }], total: number }`, 20 per page.
    - `POST /api/users` body `{ username, firstName, lastName, email, roles }` → the created row.
    - `PUT /api/users/:id` body `{ firstName, lastName, email, roles }` → the updated row.
    - `POST /api/users/:id/enabled` body `{ enabled: boolean }` → `{ ok: true }`.
    - `POST /api/users/:id/password` body `{ password }` → `{ ok: true }`.

- [ ] **Step 1: Write failing tests** `users.test.js`, using `buildApp({ verifyUser, idp, gw, bffToken, logger })` with a fake `idp` holding users `{ id, username, enabled, roles }` and recording calls, and `gw` answering `/data/vai_tro` with `ban-giam-doc`, `nhan-vien`, `quan-tri-he-thong`:
  - `non-admin gets 403` on every route, message "Chỉ quản trị hệ thống được dùng chức năng này".
  - `list hides service accounts and foreign roles`: a `service-account-dxos-bff` user is absent; a user with `default-roles-dxos`+`nhan-vien` shows `roles: ['nhan-vien']`; `total` comes from `/users/count`.
  - `search text is encoded`: `q = 'Đặng %&#'` reaches idp as `search=` + `encodeURIComponent(q)`; `page=2` → `first=20&max=20`.
  - `create maps only catalog roles`: `roles: ['nhan-vien']` → POST `/users` then POST `/users/<id>/role-mappings/realm` with that role; `roles: ['realm-admin']` → `400` "Vai trò không hợp lệ", no POST `/users`.
  - `roles outside the catalog are kept`: editing a user holding `default-roles-dxos`, `nhan-vien` with `roles: ['ban-giam-doc']` → DELETE mapping only `nhan-vien`, POST only `ban-giam-doc`.
  - `self-protection`: caller id = target id → `enabled:false` → `400` "Không thể tự khóa hoặc tự gỡ quyền quản trị của mình"; PUT without `quan-tri-he-thong` → same `400`; PUT changing only `firstName` and keeping the role → `200`.
  - `service account is 404`: any mutation on a `service-account-*` id → `404`.
  - `missing user is 404`: idp answers `404` → `404` "Không tìm thấy người dùng".
  - `duplicate is 409`: idp answers `409` on create → `409` "Tên đăng nhập hoặc email đã được dùng".
  - `weak password is 400 and never logged`: idp answers `400` on `reset-password` → `400` "Mật khẩu chưa đạt yêu cầu của hệ thống"; the captured log stream does not contain the password; the request body sent to idp is `{ type: 'password', value, temporary: true }`.
  - `validation`: username `'A b'` or 2 chars or 61 chars → `400`; email `'x@'` → `400`; `empty email is allowed` (`''` creates with no email); password `''` or 129 chars → `400`; `q` over 100 chars → `400`; `page=0` or `page=x` → `400`.
  - `other Keycloak errors are 502` "Nền tảng từ chối yêu cầu".
- [ ] **Step 2: Run** `node --test server/users.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Role reps for mapping come from `idp('/roles/<name>')` (or `/roles` once per request if Task 2 granted `view-realm`; use whichever Task 2 proved). Role catalog read per request via `gw(await bffToken(), '/data/vai_tro?select=ma')`. Row roles: `idp('/users/<id>/role-mappings/realm')` for each row of the page in parallel. Create returns the id from the `Location` header. Use Fastify JSON schemas for body/query shape and length limits, `HttpError` for the messages above. Add `id` to `verifyUser`'s result.
- [ ] **Step 4: Run** `npm test`. Expected: PASS (including existing tests that build the app without `idp`: default to `platform.idp`).
- [ ] **Step 5: Commit** `feat(users): BFF routes to manage users and their roles`

---

### Task 4: User administration page

**Agent:** worker-sonnet, UI built from existing components.

**Files:**
- Create: `app/web/src/screens/Users.vue`
- Modify: `app/web/src/layout/nav.js`, `app/web/src/router.js`, `app/web/src/App.vue`, `app/web/dev/fixtures.js`, `app/web/dev/api.mock.js`, `app/web/dev/shots.mjs`, `app/web/src/router.test.js` (and the nav test that covers `navGroups`)

**Interfaces:**
- Consumes: Task 3 routes; `GET /api/roles` (`[{ ma, ten, phong_ban }]`); `api`, `apiError`, `toast`, `debounce` (from `screens/designer`), `UiTable`, `UiBadge`, `UiDialog`, `UiField`, `UiButton`, `UiPanel`.
- Produces: route name `users`, hash `nguoi-dung`; page key `users` in `pages()`.

- [ ] **Step 1: Write failing tests**:
  - router: `parseRoute('#/nguoi-dung')` → `{ name: 'users' }`.
  - nav: `navGroups({ roles: ['quan-tri-he-thong'], ... })` has item `users` in group "Quản lý"; with `['quan-tri-quy-trinh']` it does not.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `pages().users = { title: 'Người dùng', desc: 'Tài khoản, vai trò và trạng thái đăng nhập.', icon: '◎' }`; add it to `manage` when `roles.includes('quan-tri-he-thong')`; `App.vue` `allowed` sends users without the role to the overview, like `admin`.
  - `Users.vue` per spec §4.5: search (debounced 300 ms, reset to page 1), "Thêm người dùng", link "Mở console Keycloak" to `${kc.authServerUrl}/admin/dxos/console/` (new tab, `rel="noopener"`), server-paged `UiTable` (20/page), status badge "Đang hoạt động"/"Đã khóa", row actions "Sửa", "Đặt mật khẩu tạm", "Khóa"/"Mở khóa". Dialogs: add/edit (username disabled on edit; roles as checkboxes grouped by `phong_ban`, empty group label "Chung"); temporary password (note "Người dùng phải đổi mật khẩu ở lần đăng nhập sau"); lock confirm. On the row whose `id === kc.tokenParsed.sub`: lock action and the `quan-tri-he-thong` checkbox disabled with hint "Bạn không thể tự khóa hoặc tự gỡ quyền quản trị của mình". Success → `toast` and reload; `404` → toast the message and reload the list.
  - Mock: `kc.authServerUrl = 'http://localhost:8080'` in `api.mock.js`; `USERS.ht` (`qt.hethong`, roles `['quan-tri-he-thong']`, `sub` set); ~25 fixture users so paging shows; handlers for all five routes with `?empty=1` and `?fail=/users` honoured.
  - `shots.mjs`: screen `users` for `?as=ht`, including the add dialog, at both widths.
- [ ] **Step 4: Run** `npm test` (includes `design.test.js`, wording tests). Expected: PASS. Then `npm run dev:mock` and `node web/dev/shots.mjs users`: check no sideways scroll at 390px, the table, the dialogs, the empty and failure states.
- [ ] **Step 5: Commit** `feat(users): user administration page for system administrators`

---

### Task 5: End-to-end on Docker

**Agent:** worker-sonnet, scripted checks against the running stack.

**Files:**
- Modify: `scripts/e2e.sh`, `scripts/e2e-ui.mjs`

**Interfaces:**
- Consumes: everything above; demo account `qt.hethong`; the stack rebuilt (`docker compose up -d --build app`) after a realm re-import.

- [ ] **Step 1: Add to `e2e.sh`** (curl, same `check` helper): a `dxos-bff` token and a `sv1` user token on `$GW/identity/users` → `403`; `qt.hethong` on `GET /api/users` → `200`; `ctsv` on it → `403`; create `e2e.tam` with `nhan-vien` via the BFF (delete it first through the Keycloak admin CLI if it exists from an earlier run, so the script reruns); disable it → a password-grant sign-in for it fails; enable it; set a temporary password; `GET /api/users?q=e2e.tam` shows `enabled: true`, `roles: ["nhan-vien"]`.
- [ ] **Step 2: Add to `e2e-ui.mjs`**: account `qt.hethong` sees "Người dùng" and not "Quản lý quy trình"; then a browser flow: sign in as `qt.hethong`, open `#/nguoi-dung`, search `e2e.tam`, set a temporary password from the dialog, sign out, sign in as `e2e.tam` through the themed page, get the update-password page, set a new password, land on the overview. Screenshot each step into the shots dir when one is given.
- [ ] **Step 3: Run** `scripts/e2e.sh` then `node scripts/e2e-ui.mjs <an empty shots dir>`. Expected: no `FAIL` lines; existing checks still pass.
- [ ] **Step 4: Commit** `test(e2e): user administration and the themed sign-in flow`

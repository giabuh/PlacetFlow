<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design: units, unit approvers and roles in the app

Date: 2026-11-03 · Status: design approved in chat by the owner, awaiting review of this file

User-visible text below is Vietnamese because the product is Vietnamese.

## 1. Intent

A clean install still needs a technical person to set up an organization: units and their heads come from CSV
(`scripts/import-csv.sh ns_don_vi`), staff records from CSV (`ns_can_bo`), role labels from CSV (`vai_tro`), and every
new role is created in the Keycloak console. A unit head takes four steps in three places (create role, label it, set
`nhom_truong`, assign it).

Goal: a non-technical administrator sets up the organization inside the app: adds units, puts people in them, picks who
approves for each unit, and creates approval roles such as "Kế toán". No CSV, no Keycloak console, no script.

Success: on a clean install, using only the app's API, `scripts/e2e-sach.sh` builds what it builds today with CSV and
Keycloak REST (2 units, 4 people, 1 unit head), a request reaches the head's inbox, and after the head is changed the
pending task moves to the new head.

## 2. Decisions taken with the owner

| Question | Decision |
|---|---|
| Scope | Units + unit approvers, staff unit and title, role creation + labels. Out: budgets (`tc_dinh_muc`), custom data sources (SQL) |
| How a unit head is chosen | Pick people. The app keeps one fixed role per unit and changes only who holds it, so pending tasks follow the new head |
| Where a person gets a unit | In the add/edit dialog of the Users page |
| Keycloak right to create roles | Grant `manage-realm` to the `dxos-users` service account, with a gateway allowlist of the admin paths the BFF uses |
| Approvers reading codes | Fix in the display path: unit codes and approval-group codes are shown with their names |

## 3. Goals and non-goals

**Goals**
1. A holder of `quan-tri-he-thong` lists units, adds a unit, renames it, and picks 0 to 10 approvers for it.
2. The same person creates a role with a display name, renames any role label, and names roles that exist in Keycloak
   without a label.
3. The Users dialog sets a person's unit and title; the staff record follows the account's name.
4. Approvers see unit names and approval-group labels, not codes, without writing `gia_tri` in SQL.
5. No step order can leave a unit with fewer approvers than before a failed save.

**Non-goals**
- Deleting units or roles (deployed processes may name them).
- Budgets, custom data sources.
- Blocking a unit head from approving their own request (unchanged, documented in the guide).
- A per-unit page of members (the Users table gets a unit column instead).
- Bulk import from the screen (CSV through `scripts/import-csv.sh` stays the bulk path).

## 4. Model

- A unit (`nhan_su.don_vi`) has `nhom_truong`: the code of a Keycloak realm role. `api.can_bo` turns an empty value into
  `ban-giam-doc` (`app/sql/004_lien_thong.sql`). Processes read it at the lookup step and store the code as the task's
  candidate group; tasks are never claimed, anyone holding the role sees and completes the task
  (`app/server/index.js:101`).
- **Single source of truth:** a unit's approvers are the users who hold its role in Keycloak. Nothing stores a second
  copy; the Units page reads holders from Keycloak every time. A change made on the Users page (for roles the app does
  not manage) or in the console is shown as it is.
- **Unit role:** the role named by the unit's `nhom_truong`. The app creates `truong-<slug(ma_dv)>` when a unit without a
  role gets its first approver.
- **Protected roles:** `nhan-vien`, `ban-giam-doc`, `quan-tri-quy-trinh`, `quan-tri-he-thong`, `offline_access`,
  `uma_authorization`, and any role starting with `default-roles-`. Never a unit role, never created, assigned or removed
  by the new routes. Their labels may be edited.
- **Locked unit:** the unit's approvers are shown but cannot be changed from the app when its `nhom_truong` is
  - `system`: a protected role;
  - `shared`: also the `nhom_truong` of another unit;
  - `unsupported`: not matching `^[a-z0-9_-]{1,60}$` (the gateway allowlist cannot address it).
  The page says why and that holders of that role are changed on the Users page.
- **Managed unit role:** the role of a unit whose `locked` is null. Only the Units page adds or removes it; the Users
  page shows it disabled. Roles of locked units stay assignable on the Users page like any labeled role.
- **Staff record:** `nhan_su.can_bo` row with `ma_cb` = username. Its `ho_ten` is read live by the verification page
  (`app/sql/003_ledger.sql:218`), so the app never deletes a staff record: a person can be moved, not removed.
- **Token lag:** roles travel in the access token (Keycloak default lifespan 5 minutes, the realm does not change it; the
  web app refreshes it). A new approver sees tasks within about 5 minutes or right after signing in again; a removed one
  can still act for up to about 5 minutes. Documented in the guide; same as role changes on the Users page today.

## 5. BFF

### 5.1 New module `app/server/org.js`

Registered in `index.js` next to `userRoutes`, with `{ idp, gw, bffToken }`. Every route: `quan-tri-he-thong` or `403`
"Chỉ quản trị hệ thống được dùng chức năng này"; schema validation failure `400` "Dữ liệu chưa hợp lệ" (same guard
and Keycloak error mapping as `users.js`; share them by exporting from `users.js` rather than copying).

`slug(text)`: NFD, strip combining marks, `đ`/`Đ` → `d`, lowercase, runs of anything outside `[a-z0-9]` → `-`, trim
`-`, cut to 40 characters. An empty result becomes `don-vi` (units) or `vai-tro` (roles). A taken code gets `-2`, `-3`,
… (checked against `nhan_su.don_vi` for units, Keycloak roles for roles).

| Route | Does |
|---|---|
| `GET /api/units` | All units (`/data/ns_don_vi`), member counts (`/data/ns_can_bo?select=don_vi`, counted in the BFF), and for each unit whose role matches the code pattern its holders (`GET /roles/<role>/users?briefRepresentation=true&max=50`, parallel). Returns `{ rows: [{ ma, ten, role, approvers: [{ id, username, name, enabled }], members, locked, roleMissing }], fallback }` where `locked` is `null`, `system`, `shared` or `unsupported`, `roleMissing` is true when Keycloak answers `404` for the role, and `fallback` is `ban-giam-doc`'s label |
| `POST /api/units` | Body `{ ten, ma?, approvers }`. `ma` omitted → `slug(ten)` made unique; given → must match `^[a-z0-9]+(-[a-z0-9]+)*$`, up to 40, and be free (`409` "Mã đơn vị đã được dùng"). Inserts the unit with `nhom_truong` null, then sets approvers (5.2) if any. Returns the row |
| `PUT /api/units/:ma` | Body `{ ten, approvers? }`. `404` "Không tìm thấy đơn vị" if absent. Renames if `ten` changed (and relabels the unit role, 5.3), then sets approvers (5.2) when `approvers` is present and differs from the current holders. `approvers` absent leaves them as they are; the screen omits it for a locked unit. Returns the row |
| `GET /api/role-admin` | Labeled roles (`/data/vai_tro`) with holder counts (`GET /roles/<ma>/users?first=0&max=101`, shown as "100+" above 100; roles failing the code pattern get `null`), each with `kind`: `unit` (a managed unit role, with `unit: ma_dv`), `system` (protected) or `custom` (anything else, including roles of locked units). Plus `unlabeled`: Keycloak roles (`GET /roles`) with no `vai_tro` row, minus protected ones |
| `POST /api/role-admin` | Body `{ ten, phong_ban }`. Code `slug(ten)` made unique against Keycloak roles. Creates the role (`POST /roles`), then upserts the label. Returns the row |
| `PUT /api/role-admin/:ma` | Body `{ ten, phong_ban }`. `404` if Keycloak has no such role; `400` "Vai trò của đơn vị đổi tên ở trang Đơn vị" for a unit role. Upserts the label (this is also "Đặt tên" for an unlabeled role) |

Validation at the boundary: `ten` 1–100 characters after trim, no control characters; `phong_ban` 0–80; `approvers` an
array of at most 10 Keycloak UUIDs, no duplicates; `:ma` a string up to 100 (CSV codes may not match the new pattern).

### 5.2 Setting a unit's approvers

All checks run before any change:
- the unit is not locked (`400` with the reason: "Vai trò duyệt của đơn vị này là vai trò hệ thống" / "… dùng chung với
  đơn vị <tên>" / "… có mã không hỗ trợ", each followed by "; đổi người giữ vai trò này ở trang Người dùng");
- every approver exists, is not a service account (`404` "Không tìm thấy người dùng") and is enabled (`400` "Tài khoản
  đã khóa không thể làm người duyệt").

**Non-empty list** (in this order):
1. Role: the unit's `nhom_truong`, or when null `truong-<slug(ma)>`; if that code is protected or another unit's role,
   append `-2`, `-3`, …. `GET /roles/<role>`; on `404` create it (`POST /roles`, description "Người duyệt của đơn vị
   <ma>"); a `409` from a concurrent create is success.
2. Label: upsert `vai_tro` `{ ma: role, ten: "Trưởng <ten>", phong_ban: <ten> }`.
3. Add the role to wanted users who do not hold it.
4. Write `nhom_truong` = role if it differs.
5. Remove the role from holders not in the list.

A failure after the first change is answered `502` "Mới lưu được một phần, hãy bấm Lưu lại" (Keycloak detail to the
log). Every step is idempotent, so saving again completes it. At any point between steps the set of holders is a superset
of either the old or the new list.

**Empty list** with a role set:
1. Count pending tasks for the role (`POST /workflow/query/tasks` `{ candidateGroup: role, size: 1 }`, read `total`).
   More than 0 → `409` "Còn <n> việc đang chờ người duyệt của <đơn vị> này. Hãy chọn người duyệt mới, hoặc đợi xử lý
   xong rồi bỏ trống." (the unit word from the terms dictionary).
2. Write `nhom_truong` = null (new requests go to `ban-giam-doc`).
3. Remove the role from every holder. The role and its label stay, so picking people later reuses them.

### 5.3 Renaming a unit

Update `ten`. If the unit has an unlocked role, upsert its label to "Trưởng <new ten>" / `phong_ban` <new ten>. The code
never changes.

### 5.4 Changes to `app/server/users.js`

- `GET /api/users`: each row gains `unit` (`ma_dv` or `null`) and `title` (`chuc_vu` or `''`), read for the page's
  usernames in one `/data/ns_can_bo?ma_cb=in.(…)` call (values double-quoted and escaped for PostgREST).
- `POST` and `PUT /api/users`: optional `unit` (string or `null`) and `title` (string up to 100).
  - `unit` absent: the staff record is not touched, except `ho_ten` follows a name change when a record exists.
  - `unit` a code: must exist (`400` "Đơn vị không tồn tại"); `title` required non-empty; upsert `ns_can_bo`
    `{ ma_cb: username, ho_ten, don_vi, chuc_vu }` (`bo_mon` not sent, so an imported value is kept).
  - `unit` `null` while a record exists: `400` "Người đã có hồ sơ chỉ chuyển được sang đơn vị khác, không bỏ trống
    được".
  - `ho_ten` = `lastName firstName` trimmed, or the username when both are empty.
  - On `POST`, a staff-record failure after the account was created answers `502` "Đã tạo tài khoản nhưng chưa lưu đơn
    vị, hãy mở Sửa để lưu lại".
- Managed unit roles (section 4) are never added or removed by `POST`/`PUT /api/users`: they are dropped from the
  wanted list and excluded from removal. The screen shows them disabled. Roles of locked units, `ban-giam-doc`
  included, are assigned here as before.

### 5.5 Approvers read names, not codes

New `withOrgLabels(sources, units, roles)` beside `linkedData` in `app/server/linked.js`: returns a copy of the source
registry where
- a column keyed `don_vi` gains `gia_tri` entries `ma_dv → ten` for every unit,
- each column listed in the source's `cot_nhom_duyet` gains `ma → ten` for every `vai_tro` row,
and an explicit `gia_tri` entry always wins. Applied only where people read values: the task view
(`index.js:353`) and the leader's quota labels (`index.js:744`). `loadSources`, lookups, the designer catalog and the
assistant's prompts are unchanged.

### 5.6 A task already handled

`allowedTask` (`index.js:95`) maps Flowable's `404` for the task to `404` "Việc này đã được xử lý hoặc không còn chờ
duyệt" instead of the generic "Nền tảng từ chối yêu cầu".

### 5.7 Audit log

Every mutation in `org.js` and `users.js` logs one info line with the caller's username and what changed (unit code,
users added/removed, role code, user id). Never a password.

## 6. Keycloak and gateway

### 6.1 Realm files (`realm-dxos.json` and `realm-sach.json`)

- `service-account-dxos-users` gains `realm-management` `manage-realm` (needed for `POST /roles`; Keycloak 26.0 has no
  narrower right). Update the client description with the full list and why.
- `dxos-bff` still has no `realm-management` role.
- `README.md` "Nâng cấp bản cài cũ" and the guide give the one-off command for running installs:
  `kcadm.sh add-roles -r dxos --uusername service-account-dxos-users --cclientid realm-management --rolename manage-realm`
  (after `kcadm.sh config credentials` against `master`, as the guide already shows).

### 6.2 Gateway allowlist (`platform/apisix/apisix.yaml`)

The `service-only` pre-function already checks `azp == dxos-users` for `/identity/`. Add, for `/identity/` only, a
method + path check on `ctx.var.uri` (no query string); anything else answers `403` `{ message = "identity path not
allowed" }`:

| Methods | Path (after `/identity`) |
|---|---|
| GET, POST | `/users`, `/roles` |
| GET | `/users/count`, `/roles/<code>`, `/roles/<code>/users` |
| GET, PUT | `/users/<uuid>` |
| PUT | `/users/<uuid>/reset-password` |
| GET, POST, DELETE | `/users/<uuid>/role-mappings/realm` |

`<uuid>` is `[0-9a-f-]{36}`, `<code>` is `[a-z0-9_-]{1,60}`. Before writing the pattern, the implementer lists every
`idp(` call in `users.js` and `org.js` and checks each one matches; the list above is the expected result.

## 7. Interface

- `nav.js`: pages `units` (title `T('donVi')`, desc `` `Các ${t('donVi')}, người duyệt và số người.` ``, icon `▣`) and
  `roles` (title "Vai trò", desc "Nhóm duyệt và tên hiển thị của vai trò.", icon `◇`), in "Quản lý" after `users`,
  shown only with `quan-tri-he-thong`; `crumbOf` lists them as manage pages. `router.js`: `units` → `don-vi`, `roles` →
  `vai-tro`. `App.vue` mounts them like `Users`.
- `screens/Units.vue` (existing components only: `UiPanel`, `UiTable`, `UiButton`, `UiBadge`, `UiAlert`, `UiDialog`,
  `UiField`):
  - Table: Tên · Người duyệt (names; a disabled account shows a red "Đã khóa" badge; empty shows "<fallback> duyệt") ·
    Số người · Thao tác "Sửa". "Thêm <đơn vị>" button.
  - Dialog: Tên (required); Mã (on add only, optional, placeholder "Tự sinh từ tên"; shown read-only on edit); Người
    duyệt: a search box (debounced, `GET /api/users?q=`, first 20 results) whose results add a removable chip, at most
    10; hint "Để trống: <fallback> duyệt". A locked unit shows the chips read-only with the reason. `roleMissing` shows
    "Vai trò duyệt chưa có trong hệ thống; chọn người duyệt để tạo lại".
- `screens/Roles.vue`: table Tên hiển thị · Nhóm · Số người giữ · Loại ("Của <đơn vị> <tên>", "Hệ thống", "Tự tạo") ·
  "Sửa tên" (hidden for unit roles). "Thêm vai trò" dialog: Tên hiển thị, Nhóm. Section "Chưa có tên hiển thị" listing
  `unlabeled` codes with "Đặt tên". Assigning people stays on the Users page.
- `screens/Users.vue`: dialog gains Đơn vị (select from `GET /api/units`; "Chưa thuộc <đơn vị> nào" offered only when
  the person has no record) and Chức vụ (text, default "Nhân viên", required when a unit is chosen); the table gains
  an Đơn vị column (unit name); managed unit roles (from `GET /api/units`: `role` of rows with `locked` null) in the
  role checklist are checked/unchecked as held, disabled, with "Đổi ở trang <Đơn vị>".
- Results via `toast`, errors via `apiError`. Wording fits any organization; `wording-guard` and `school-words` stay
  green.
- Dev mock (`app/web/dev`): fixtures for both pages and the new Users fields, `?empty=1` and `?fail=` cases, gallery
  shots at 1280px and 390px.

## 8. Documentation

- `docs/guides/dung-cho-to-chuc.md`: Steps 5–6 become the screens (Người dùng, Đơn vị, Vai trò); CSV stays as "Nhập
  hàng loạt" with its table; note the ~5-minute token lag; the `manage-realm` upgrade command.
- `README.md:117` and `docs/guides/them-quy-trinh.md`: drop the instruction to add `gia_tri` labels in SQL for unit and
  approval-group codes; say a text column named `don_vi` and the `cot_nhom_duyet` columns are labeled automatically.

## 9. Testing

Every test command runs under the memory cap (`systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0`).

| What | How |
|---|---|
| Step order, partial failure leaves a superset, idempotent re-save, locked reasons, pending-task refusal, disabled/service-account approvers, max 10, rename relabels, unique codes, slug of Vietnamese text | `app/server/org.test.js`, Keycloak and PostgREST mocked at the fetch level like `users.test.js` |
| Users: unit/title write, no-blank rule, name sync, partial-failure message, unit roles never added or removed | extend `app/server/users.test.js` |
| `withOrgLabels`: fills codes, explicit labels win, only `don_vi` and `cot_nhom_duyet` columns | extend `app/server/linked.test.js` |
| Task already handled message | extend the task route tests |
| Realm files: `manage-realm` on `dxos-users`, still nothing on `dxos-bff` | extend `app/server/realm.test.js` |
| Gateway: `dxos-users` token on `GET /identity/clients`, `PUT /identity` and `DELETE /identity/roles/x` gets `403`; allowed paths work | `scripts/e2e.sh` |
| Clean install built through the app: as `quan.tri`, create 2 units, 4 users with unit and title, 1 approver; a request reaches the head; change the head, the pending task is visible to the new head and refused to the old one (after a fresh token); empty the approvers with a pending task → `409` | `scripts/e2e-sach.sh` replaces its CSV + Keycloak REST setup; it may still set permanent passwords through Keycloak REST (the app only sets temporary ones); one CSV import stays to prove the bulk path |
| UI: add a unit with an approver, add a user in it, the user submits, the head sees the task | `scripts/e2e-ui.mjs` |
| Nav and routes | `router.test.js` / nav tests |

E2E on Docker is required before merging: the admin API rights and the gateway allowlist only show up there.

## 10. Risks

| Risk | Handling |
|---|---|
| A leaked `dxos-users` secret now also reaches realm settings of `dxos` | Gateway allowlist for the app path; the secret lives only in `.env` and the app container, like `BFF_CLIENT_SECRET`; documented in the guide |
| `GET /roles/<name>/users` needs a right the service account lacks | Verified first in E2E; if so, add the smallest `realm-management` role that works and record it in the client description |
| Gateway pattern blocks a call the BFF makes | 6.2's implementer check plus E2E of every route |
| Two administrators edit one unit at once | Last write wins; rare; accepted |
| Role changes take up to ~5 minutes to reach a signed-in user | Documented; same as the Users page |
| A head's account is later disabled on the Users page | Units page shows the red badge; not blocked |

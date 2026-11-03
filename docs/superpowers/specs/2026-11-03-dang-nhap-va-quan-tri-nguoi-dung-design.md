<!-- SPDX-License-Identifier: Apache-2.0 -->
# Design: our own sign-in page and a user administration page

Date: 2026-11-03 · Status: design approved in chat by the owner, awaiting review of this file

User-visible text below is Vietnamese because the product is Vietnamese.

## 1. Intent

Two screens still look like Keycloak: the sign-in page and the user list (Keycloak admin console). The owner wants both
in the product's own look, without breaking the contest's rules:

- Tier 1 must provide Identity/SSO and must have no UI of its own; Tier 2 apps carry the UI.
- Bundled libraries must not be modified.

So Keycloak stays the identity provider and keeps its console for operators. We change only how sign-in looks (a theme,
which is Keycloak's extension point) and add a user administration page to the Tier 2 app, which calls Keycloak's admin
REST API through the BFF and the gateway.

Order: **part 1** sign-in theme, then **part 2** user administration (its temporary-password flow lands on part 1's
pages).

## 2. Goals and non-goals

**Goals**
1. Every Keycloak page a user meets while signing in (sign in, wrong password, disabled account, forced password change,
   logout confirm, Google button when configured) follows `docs/design/he-thong-giao-dien.md`.
2. A holder of the new role `quan-tri-he-thong` lists, searches, creates, edits, disables/enables users, assigns roles and
   sets a temporary password, from the app, in Vietnamese.
3. No Tier 2 code ever sees a user's password except the temporary one an administrator types.
4. The admin API is reachable only through the gateway and only by a dedicated client with the smallest rights that work.

**Non-goals**
- Deleting users (disabling keeps the approval history intact).
- Groups, sessions, identity providers, realm or client settings, password policy: these stay in the Keycloak console.
- A login form inside the Vue app (direct grant): it would break SSO, Google sign-in and MFA.
- Keycloakify or any new build tool.
- Showing the organization's name on the sign-in page (unchanged decision: the realm is imported once, a renamed
  organization would not follow).
- Email-based password reset (no SMTP in the stack).

## 3. Part 1: sign-in theme

### 3.1 Approach

Keep `platform/keycloak/themes/dxos/login` with `parent=keycloak.v2`. Add our own stylesheet on top of the parent's and
override FreeMarker templates only where CSS cannot reach (expected: none or `template.ftl` for the page frame; the
implementer records any override and why).

Files:
- `theme.properties`: add our stylesheet after the parent's styles (the implementer verifies the exact `styles=` value
  the parent uses in Keycloak 26.0 and keeps the parent's files in the list).
- `resources/css/dxos.css`: the look.
- `resources/fonts/`: Inter variable woff2, latin and vietnamese subsets, copied from `@fontsource-variable/inter`
  (already a dependency). Add `LICENSES/OFL-1.1.txt` and a `REUSE.toml` entry for those files. No font from an external
  server.

### 3.2 Look

From `docs/design/he-thong-giao-dien.md`:
- Page background `paper`, one white card with an `ash` border and the `card` radius, centred, max width 400px; on a
  390px screen the card fills the width with 16px margins and nothing scrolls sideways.
- Inter; heading `text-page` weight 600 ("Đăng nhập"), labels `text-small` 500, body `text-body`.
- Inputs 40px high, `smoke` border, `input` radius; focus `charcoal` border plus the `ring` shadow.
- Primary button `ink` background, white text, full width; links `blue`; errors `red` text on `red-tint`; info/warning
  `amber` on `amber-tint`.
- Hide Keycloak branding (logo, realm-name header from the parent).
- Vietnamese messages stay in `messages_vi.properties`; any new or changed text goes there too, worded for any
  organization (no school words).

### 3.3 Keeping values in step

`dxos.css` declares the tokens it uses as CSS variables at `:root`. A test (`app/web/src/login-theme.test.js`) reads
the `@theme` block of `app/web/src/theme.css` and fails if any shared token in `dxos.css` has a different value.
`design.test.js` does not scan the theme (it holds raw values by design).

### 3.4 Checks

- Screenshots at 1280px and 390px of: sign in; wrong password; disabled account; "update password" after a temporary
  password; logout confirm. Saved under `docs/design/` next to the other shots, and looked at by the main session.
- `scripts/e2e-ui.mjs` (or `e2e.sh`, whichever already signs in through the page) still signs in: the field ids
  `username`, `password`, `kc-login` must not change.

## 4. Part 2: user administration

### 4.1 Flow

```
Vue page /users ──► BFF /api/users… ──► gateway /identity/* ──► Keycloak /admin/realms/dxos/*
 (user token)       checks role,         only azp == dxos-users     client dxos-users,
                    whitelists roles                                service account
```

### 4.2 Keycloak (both `realm-dxos.json` and `realm-sach.json`)

- Realm role `quan-tri-he-thong`, description "Quản trị người dùng và phân quyền".
  - `realm-sach.json`: give it to `quan.tri`.
  - `realm-dxos.json`: new demo user `qt.hethong` (Quản trị hệ thống) with only this role, password
    `${DEMO_USER_PASSWORD}` like the others; `qt.quytrinh` does not get it (separation of duties).
- Confidential client `dxos-users`: `serviceAccountsEnabled: true`, standard flow and direct grant off, secret
  `${USERS_CLIENT_SECRET}`. Its service-account user gets `realm-management` client roles `view-users`, `query-users`,
  `manage-users`; add `view-realm` only if role lookup by name fails without it (the implementer proves which in E2E
  and writes the final list in the realm file comment/description).
- `dxos-bff` gets none of these rights: a leaked workflow secret must not manage users.
- `adminEventsEnabled: true`, `adminEventsDetailsEnabled: false` (the details would carry request bodies): every change
  made from the app is logged in the console's Events tab with the service account as actor.
- `scripts/init-env.sh` generates `USERS_CLIENT_SECRET`; `docker-compose.yml` passes it to Keycloak and the app.
- `README.md` "Nâng cấp bản cài cũ": say that installs from before this date must re-import the realm to get the role,
  the client and `qt.hethong`.

### 4.3 Gateway (`platform/apisix/apisix.yaml`)

Route `identity`, uri `/identity/*`, rewritten to `/admin/realms/dxos/$1` on `keycloak:8080`. Same pattern as
`service-only`, but the claim check requires `azp == "dxos-users"`; the bearer token is passed through unchanged
(Keycloak checks it again and applies the service account's rights). Only realm `dxos` is reachable; nothing under
`/admin/realms/master` or other realms.

Risk to verify first: Keycloak must accept a token issued as `http://localhost:8080/realms/dxos` on a request that
arrives as `keycloak:8080` (`KC_HOSTNAME_BACKCHANNEL_DYNAMIC` is already on). If it does not, stop and report before
building on it.

### 4.4 BFF

New module `app/server/users.js` (routes plus rules), registered in `index.js` like the other route modules.
`platform.js` gains `usersToken()` (same cache as `bffToken`) and `verifyUser` also returns `id: payload.sub`.

Every route requires `quan-tri-he-thong` (`403`, "Chỉ quản trị hệ thống được dùng chức năng này").

| Route | Does |
|---|---|
| `GET /api/users?q=&page=` | Keycloak `GET /users?search=&first=&max=20&briefRepresentation=true` plus `/users/count?search=`; for each row of the page, its realm role mappings (parallel, 20 at most). Drops service-account users (`username` starting `service-account-`). Returns `{ rows: [{ id, username, firstName, lastName, email, enabled, roles: [ma] }], total }`; `roles` keeps only roles in `api.vai_tro`. |
| `POST /api/users` | Body `{ username, firstName, lastName, email, roles }`. Creates the user (enabled, email not verified), then maps roles. Returns the new row. |
| `PUT /api/users/:id` | Body `{ firstName, lastName, email, roles }`. Updates the profile, then adds/removes the difference in roles. Username is not editable. |
| `POST /api/users/:id/enabled` | Body `{ enabled }`. |
| `POST /api/users/:id/password` | Body `{ password }`. `PUT /reset-password` with `temporary: true`. |

Rules, all checked in the BFF before calling Keycloak:
- Roles given or removed must be `ma` values of `api.vai_tro`; anything else is `400` "Vai trò không hợp lệ". Roles not in
  `vai_tro` that a user already has (e.g. `default-roles-dxos`) are never removed.
- The caller cannot disable themself, nor remove `quan-tri-he-thong` from themself (`400`, "Không thể tự khóa hoặc tự gỡ
  quyền quản trị của mình").
- A service-account user id is refused (`404`, as if it did not exist).
- Input validated at the boundary: username 3–60 chars `[a-z0-9._-]`; names up to 100 chars; email required, email-shaped; password
  non-empty, up to 128 chars; `q` up to 100 chars; `page` a positive integer.
- Keycloak errors map to Vietnamese: `409` → "Tên đăng nhập hoặc email đã được dùng"; `400` on password → "Mật khẩu chưa
  đạt yêu cầu của hệ thống" (Keycloak's message goes to the log, not the answer); anything else → existing
  "Nền tảng từ chối yêu cầu" with `502`. These calls use their own error mapping, not `gw()`'s, because `gw()` turns
  `409`/`400` into `502`.
- The temporary password is never logged, never echoed back.

### 4.5 Interface

- `nav.js`: page `users` ("Người dùng", "Tài khoản, vai trò và trạng thái đăng nhập.", icon `◎`), in the "Quản lý" group,
  shown only with `quan-tri-he-thong`. `router.js` route `/users`; a user without the role who opens it sees the same
  refusal as other admin pages.
- `screens/Users.vue`, using existing components only:
  - Top: search input (debounced, reusing the designer's `debounce`), "Thêm người dùng" button, and a quiet link
    "Mở console Keycloak" (`${KEYCLOAK_URL}/admin/dxos/console/`, new tab) for advanced settings.
  - `UiTable`: Tên đăng nhập, Họ tên, Email, Vai trò (Vietnamese names from `/api/roles`, unknown codes shown as codes),
    Trạng thái (`UiBadge`: "Đang hoạt động" green / "Đã khóa" red), row actions "Sửa", "Đặt mật khẩu tạm", "Khóa"/"Mở
    khóa". Server-side paging, 20 per page.
  - Add/edit in a `UiDialog`: fields from `UiField`, roles as a checkbox list grouped by `phong_ban`. Username disabled
    when editing.
  - "Đặt mật khẩu tạm": dialog with one password field and the note "Người dùng phải đổi mật khẩu ở lần đăng nhập sau".
  - "Khóa": confirm dialog. Own row: lock and own-admin-role checkbox disabled, with a hint.
  - Results via `toast`; errors via `apiError`.
- Wording fits any organization (no school words); `wording-guard`/`school-words` tests must stay green.
- Dev mock (`app/web/dev`): user `?as=ht` with the role, fixtures for the user list and the mutations, `?empty=1` and
  `?fail=/users` covered; gallery shots at 1280px and 390px.

### 4.6 Data

`app/sql/005_vai_tro.sql` seeds the roles both realms share (it already holds `quan-tri-quy-trinh` with an empty
`phong_ban`): add `('quan-tri-he-thong', 'Quản trị hệ thống', '')` in both of its seed lists, idempotent like the rest.
Update `app/sql/tests/005_vai_tro_test.sql` and `app/sql/tests-sach/001_sach_test.sql` (it asserts the exact role list).

## 5. Testing

| What | How |
|---|---|
| Role gate, whitelist, self-protection, service-account hiding, validation, error mapping, password never logged | `app/server/users.test.js` with Keycloak mocked at the fetch level |
| Realm files: role, client, service-account rights, admin events, `qt.hethong`; `dxos-bff` has no realm-management roles | extend `app/server/realm.test.js` |
| Gateway: a `dxos-bff` or user token on `/identity/*` gets `403`; `dxos-users` reaches only realm `dxos` | E2E step in `scripts/e2e.sh` |
| Full flow: `qt.hethong` creates a user with a role, edits, disables (sign-in refused), enables, sets a temporary password, the new user signs in through the themed page, is forced to change password, then sees the app with that role | E2E on Docker, `scripts/e2e-ui.mjs` |
| Theme tokens in step | `app/web/src/login-theme.test.js` |
| Nav and route visibility | `router.test.js` / nav tests |

E2E on Docker is required before merging: the admin API's rights and the issuer check only show up there.

## 6. Risks

| Risk | Handling |
|---|---|
| Admin API rejects tokens because of issuer/hostname | Verified first (4.3); stop and report if it fails |
| `manage-users` lets the client map any realm role, including future powerful ones | BFF whitelist against `api.vai_tro`; the client cannot touch `realm-management` client roles because the BFF never calls client-role endpoints |
| Parent theme's markup changes across Keycloak versions | Image is pinned (`keycloak:26.0`); CSS only targets stable PatternFly classes and Keycloak ids |
| Old installs lack the role/client | README re-import step (4.2) |

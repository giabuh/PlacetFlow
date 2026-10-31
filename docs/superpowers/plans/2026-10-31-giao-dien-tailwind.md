<!-- SPDX-License-Identifier: Apache-2.0 -->
# Giao diện mới bằng Tailwind — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đổi toàn bộ giao diện `app/web` sang phong cách bảng điều khiển sáng (thanh bên 240px + thanh trên), dựng trên token Tailwind v4 và bộ component dùng chung để các lần chỉnh sau bám theo một chuẩn.

**Architecture:** Token nằm duy nhất ở `@theme` trong `web/src/theme.css` (bảng màu, bo góc, bóng mặc định của Tailwind bị tắt). Thành phần lặp lại là component Vue trong `web/src/ui/`; khung trang trong `web/src/layout/`; mỗi màn hình một tệp trong `web/src/screens/`. `App.vue` giữ dữ liệu và `run()` (cung cấp qua `provide`), màn hình nhận props và phát sự kiện. Một chế độ `mock` của Vite thay `api.js` bằng dữ liệu giả để xem và chụp giao diện mà không cần Keycloak; chế độ này không vào bản build.

**Tech Stack:** Vue 3.5, Vite 7, `tailwindcss` 4.x + `@tailwindcss/vite` 4.x (MIT), `@fontsource-variable/inter` 5.x (OFL-1.1), `node:test`, Playwright có sẵn trên máy (chỉ cho script chụp ảnh, không thành dependency).

**Spec:** [docs/superpowers/specs/2026-10-31-giao-dien-tailwind-design.md](../specs/2026-10-31-giao-dien-tailwind-design.md)

## Global Constraints

- Mỗi tệp mới có dòng `SPDX-License-Identifier` (giá trị `Apache-2.0`) theo cú pháp comment của tệp; `reuse lint` phải đạt.
- Code, định danh, comment, commit message bằng tiếng Anh; chữ hiện cho người dùng bằng tiếng Việt.
- Commit một dòng dạng `feat(web): ...` / `chore(web): ...`, mỗi task một commit; `git add` theo đường dẫn cụ thể (không `-A`, `.`).
- Không đổi lời gọi API, điều kiện hiển thị hay hành vi nghiệp vụ (spec §6). Không đổi gì trong `app/server/`.
- Không vue-router, không thư viện component, không bộ icon; biểu tượng là ký tự Unicode.
- Template chỉ dùng class sinh từ token: không mã màu `#…`, không `rgb(`/`rgba(`, không giá trị tùy ý `-[…]` ngoài `theme.css` (Task 1 có test chặn).
- Không tải tài nguyên ngoài lúc chạy: không Google Fonts, không CDN.
- Không dùng nhận diện của trang mẫu: không gradient cầu vồng, không tên sản phẩm mẫu. Không commit các tệp tham chiếu của người dùng.
- Không thêm phần tử trông như thật mà không hoạt động (thẻ "so với kỳ trước", chuông, ⌘K, ô chọn ngày, ô chọn dòng, bộ lọc, sắp xếp).
- Giữ `aria-*`, `role="alert"`/`role="status"`, `label for` hiện có; mục điều hướng đang chọn có `aria-current="page"`.
- Dữ liệu giả chỉ nằm trong `app/web/dev/`, chỉ dùng ở `vite --mode mock`; `npm run build` không chứa chúng.

## Review Focus

1. **Chữ tiếng Việt dài** (tiêu đề đề nghị 200 ký tự, tên quy trình dài, nhận xét AI nhiều dòng) phải xuống dòng trong ô bảng, khối bảng trên điện thoại và thanh bên, không đẩy trang cuộn ngang ở 390px. Kiểm tra: fixture có tiêu đề dài + `shots.mjs` khẳng định `scrollWidth <= innerWidth` mỗi trang (Task 2, chạy lại ở mỗi task màn hình).
2. **Danh sách rỗng và số 0**: không có quy trình, không có việc, bảng rỗng ⇒ hiện câu trống; nhóm "Quản lý" ẩn; nút "Duyệt N hồ sơ hợp lệ" và "+ Tạo đề nghị" ẩn. Kiểm tra: test `navGroups` (Task 3) + fixture `?empty=1` trong ảnh chụp (Task 2).
3. **Bấm hai lần khi đang tải**: mọi nút gửi/duyệt/thu hồi phải khóa khi `busy` như hiện nay. Kiểm tra: `UiButton` truyền `disabled`; mỗi task màn hình giữ `:disabled="!!busy"` ở đúng các nút đang có (đối chiếu diff).
4. **Tìm kiếm có dấu và đổi trang**: "duyet" tìm ra "Duyệt"; tìm làm số trang giảm thì trang hiện tại kẹp về trang cuối. Kiểm tra: test `filterRows`, `pageOf` (Task 3).
5. **Esc và focus**: Esc đóng lớp trên cùng trước (hộp thoại trước ngăn kéo), focus trở về nút đã mở. Kiểm tra: bước bàn phím trong `shots.mjs` (Task 10) và Task 6.

---

## Cấu trúc file

| Đường dẫn (trong `app/`) | Trách nhiệm |
|---|---|
| `web/src/theme.css` | Tạo mới. `@import "tailwindcss"`, `@theme` (token), `@layer base`. |
| `web/src/style.css` | Xóa ở Task 12. |
| `web/src/design.test.js` | Tạo mới. Chặn giá trị viết cứng trong template. |
| `web/src/ui/status.js`, `ui/table.js` (+ `*.test.js`) | Hàm thuần: tông trạng thái, tìm kiếm + phân trang. |
| `web/src/ui/classes.js` | Chuỗi class dùng chung cho ô nhập (`control`). |
| `web/src/ui/toast.js` | Hàng đợi toast (`toasts`, `toast()`). |
| `web/src/ui/Ui*.vue` | `UiButton`, `UiPanel`, `UiStatCard`, `UiBadge`, `UiTable`, `UiField`, `UiAlert`, `UiDialog`, `UiToastStack`. |
| `web/src/layout/nav.js` (+ test) | Trang, nhóm điều hướng, đường dẫn, chữ viết tắt. |
| `web/src/layout/AppShell.vue`, `Sidebar.vue`, `Topbar.vue` | Khung trang. |
| `web/src/run.js` | Khóa `provide/inject` cho `run()`. |
| `web/src/screens/*.vue` | `NewRequest`, `MyRequests`, `Tasks`, `TaskDetail`, `Documents`, `Insights`, `Admin`. `web/src/Documents.vue`, `web/src/Admin.vue` chuyển vào đây. |
| `web/src/App.vue`, `Fields.vue`, `main.js`, `verify.js`, `../web/index.html`, `../web/verify.html` | Sửa. |
| `web/dev/api.mock.js`, `web/dev/fixtures.js` | Dữ liệu giả cho chế độ `mock`. |
| `web/dev/gallery.html`, `web/dev/gallery.js`, `web/dev/Gallery.vue` | Trang trưng bày component (chỉ ở dev). |
| `web/dev/shots.mjs` | Chụp ảnh mọi màn hình ở 1440 và 390px + kiểm tra cuộn ngang, bàn phím. |
| `vite.config.js`, `package.json`, `../.gitignore`, `../.github/workflows/ci.yml`, `../README.md`, `../CHANGELOG.md`, `../docs/design/he-thong-giao-dien.md` | Sửa / tạo mới. |

---

### Task 1: Nền Tailwind, token và test chặn giá trị viết cứng

**Files:**
- Modify: `app/package.json`, `app/package-lock.json`, `app/vite.config.js`
- Create: `app/web/src/theme.css`, `app/web/src/design.test.js`

**Interfaces:**
- Produces: tên token (class) mà mọi task sau dùng: màu `canvas paper paper-soft ash smoke ink charcoal slate steel fog silver blue blue-deep blue-tint green green-tint amber amber-tint red red-deep red-tint violet`; cỡ chữ `text-micro` 11, `text-small` 12, `text-body` 14, `text-title` 15, `text-heading` 18, `text-page` 24, `text-stat` 30; độ đậm `font-normal|medium|semibold`; bo `rounded-pill|card|lg|button|input`; bóng `shadow-subtle|ring|pop`; điểm gãy `sm` 520px, `md` 760px, `lg` 1100px; bề rộng `max-w-page` 1200px, `max-w-dialog` 420px, `max-w-verify` 560px, `w-toast` 320px.

- [ ] **Step 1: Cài thư viện**

Run: `cd app && npm install -D tailwindcss@^4.3.3 @tailwindcss/vite@^4.3.3 @fontsource-variable/inter@^5.3.0`
Expected: `package.json` có ba mục mới trong `devDependencies`.

- [ ] **Step 2: Viết test chặn giá trị viết cứng** (`web/src/design.test.js`)

Duyệt đệ quy `web/src`, lấy mọi tệp `.vue` và `.js` trừ `*.test.js`. Với mỗi tệp:

```js
test('templates use theme tokens only', () => {
  for (const [file, text] of sources()) {
    assert.doesNotMatch(text, /#[0-9a-fA-F]{3,8}\b/, `${file}: hex colour`)
    assert.doesNotMatch(text, /\brgba?\(/, `${file}: rgb() colour`)
    assert.doesNotMatch(text, /[a-z]-\[[^\]]+\]/, `${file}: arbitrary Tailwind value`)
  }
})
```

- [ ] **Step 3: Sửa script test** trong `app/package.json`: `"test": "node --test server/*.test.js web/src/*.test.js web/src/*/*.test.js"`

Run: `cd app && npm test`
Expected: PASS (template hiện tại chưa có mã màu). Nếu `web/src/*/*.test.js` chưa khớp tệp nào làm node báo lỗi, tạm để `web/src/*.test.js` và thêm lại ở Task 3.

- [ ] **Step 4: Tạo `web/src/theme.css`** (giá trị chép nguyên từ spec §5.2–5.3)

```css
/* SPDX-License-Identifier: Apache-2.0 */
/* The only place for design values; see docs/design/he-thong-giao-dien.md. */
@import "tailwindcss" source("..");

@theme {
  --color-*: initial;
  --color-canvas: #ffffff;  --color-paper: #f5f5f5;  --color-paper-soft: #fafafa;
  --color-ash: #e5e5e5;     --color-smoke: #d4d4d4;
  --color-ink: #0a0a0a;     --color-charcoal: #171717; --color-slate: #404040;
  --color-steel: #525252;   --color-fog: #737373;      --color-silver: #a3a3a3;
  --color-blue: #2563eb;    --color-blue-deep: #1e40af; --color-blue-tint: #eaf2ff;
  --color-green: #15803d;   --color-green-tint: #dcfce7;
  --color-amber: #b45309;   --color-amber-tint: #fef3c7;
  --color-red: #dc2626;     --color-red-deep: #b91c1c; --color-red-tint: #fee2e2;
  --color-violet: #7c3aed;
  --color-transparent: transparent; --color-current: currentColor;

  --font-*: initial;
  --font-sans: "Inter Variable", ui-sans-serif, system-ui, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

  --text-*: initial;
  --text-micro: 11px;   --text-micro--line-height: 1.5;
  --text-small: 12px;   --text-small--line-height: 1.5;
  --text-body: 14px;    --text-body--line-height: 1.43;
  --text-title: 15px;   --text-title--line-height: 1.4;
  --text-heading: 18px; --text-heading--line-height: 1.4;
  --text-page: 24px;    --text-page--line-height: 1.33;
  --text-stat: 30px;    --text-stat--line-height: 1.2;

  --font-weight-*: initial;
  --font-weight-normal: 400; --font-weight-medium: 500; --font-weight-semibold: 600;

  --radius-*: initial;
  --radius-pill: 9999px; --radius-lg: 16px; --radius-card: 12px; --radius-button: 8px; --radius-input: 6px;

  --shadow-*: initial;
  --shadow-subtle: 0 1px 2px rgba(0, 0, 0, 0.05);
  --shadow-ring: 0 0 0 3px rgba(0, 0, 0, 0.06);
  --shadow-pop: 0 10px 28px rgba(0, 0, 0, 0.08);

  --breakpoint-*: initial;
  --breakpoint-sm: 520px; --breakpoint-md: 760px; --breakpoint-lg: 1100px;

  --container-page: 1200px; --container-dialog: 420px; --container-verify: 560px;
  --width-toast: 320px;
}

@layer base {
  body { margin: 0; background: var(--color-canvas); color: var(--color-charcoal);
         font-family: var(--font-sans); font-size: var(--text-body); line-height: var(--text-body--line-height); }
  :focus-visible { outline: 2px solid var(--color-blue); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { *, ::before, ::after { transition: none !important; animation: none !important; } }
}
```

- [ ] **Step 5: Thêm plugin** trong `app/vite.config.js`: `import tailwindcss from '@tailwindcss/vite'`, `plugins: [vue(), tailwindcss()]`. Chưa nhập `theme.css` ở đâu (Task 2 và Task 6 nhập).

- [ ] **Step 6: Kiểm tra**

Run: `cd app && npm test && npm run build`
Expected: test PASS, build thành công.

- [ ] **Step 7: Commit**

```bash
git add app/package.json app/package-lock.json app/vite.config.js app/web/src/theme.css app/web/src/design.test.js
git commit -m "chore(web): add Tailwind v4 with the design tokens and a hard-coded value check"
```

---

### Task 2: Chế độ xem thử (mock), trang trưng bày và script chụp ảnh

**Files:**
- Create: `app/web/dev/api.mock.js`, `app/web/dev/fixtures.js`, `app/web/dev/gallery.html`, `app/web/dev/gallery.js`, `app/web/dev/Gallery.vue`, `app/web/dev/shots.mjs`
- Modify: `app/vite.config.js`, `app/package.json`, `.gitignore`

**Interfaces:**
- Produces:
  - `npm run dev:mock` (`vite --mode mock`); ở chế độ này mọi import khớp `/^(\.{1,2}\/)+api\.js$/` được thay bằng `web/dev/api.mock.js`.
  - `api.mock.js` xuất `kc` (`tokenParsed`, `token`, `init()`, `updateToken()`, `logout()`) và `api(path, opts)` cùng chữ ký với `web/src/api.js`.
  - Tham số URL: `?as=sv|ctsv|admin` (người đăng nhập), `?empty=1` (mọi danh sách rỗng), `?fail=<đường dẫn>` (`api()` ném `Error('Lỗi thử nghiệm')` với path đó).
  - `node web/dev/shots.mjs [tên-màn-hình…]` chụp vào `web/dev/shots/<as>-<màn>-<rộng>.png` và in `OK`/`FAIL` cho từng kiểm tra.
  - Trang `http://localhost:5173/dev/gallery.html` (chỉ dev) để Task 4 thêm component.

- [ ] **Step 1: Viết `fixtures.js`** theo đúng hình dạng API thật (đọc `server/index.js`):
  - người dùng: `sv` = `{ name: 'Nguyễn Văn An', preferred_username: '2280600001', realm_access: { roles: ['sinh-vien'] } }`; `ctsv` = `canbo.ctsv`, vai trò `['ctsv']`; `admin` = vai trò `['ctsv', 'quan-tri-quy-trinh']`.
  - `/processes`: 3 quy trình (`xac-nhan-sinh-vien`, `duyet-de-cuong`, `duyet-to-trinh`), mỗi cái có `fields` gồm enum, chuỗi, số và `attachment`.
  - `/requests`: 12 dòng (để có 2 trang), đủ các trạng thái: `Đã duyệt`, `Từ chối`, đang chờ, có `guidance.nextAction` `supplement`/`documents`/`wait`, có `escalation`, có `aiVerdict` đủ 4 giá trị; **một dòng tiêu đề 200 ký tự có dấu**.
  - `/tasks` (7 dòng, 3 dòng `aiVerdict: 'hop-le'`), `/handled` (2 dòng, 1 dòng có `issueError`), `/tasks/<id>` (có `details`, `ai`, `changes`, `revisions`, `form` với `decision` enum có `bo-sung`), `/documents` (5 dòng: `hop-le`, `het-han`, `da-thu-hoi`, `can_revoke` đúng/sai, `student_changed`), `/insights/processes`, `/insights` (3 nhóm), `/admin/processes` (3 dòng).
  - POST trả kết quả hợp lý (`/tasks/batch` → `{ done: [...3], skipped: [] }`, `/admin/processes` → `{ key, decisions: [...] }`, …).
  - `?empty=1` làm mọi danh sách là `[]`.

- [ ] **Step 2: Viết `api.mock.js`**: chọn người dùng theo `?as` (mặc định `ctsv`), trả fixture theo `path` sau 150 ms; POST/sửa dữ liệu trong bộ nhớ (thu hồi đổi `status` thành `da-thu-hoi`, duyệt hàng loạt bỏ các dòng khỏi `/tasks`). Đường dẫn chưa có fixture ném `Error('Chưa có dữ liệu giả cho ' + path)`.

- [ ] **Step 3: Sửa `vite.config.js`** thành `defineConfig(({ mode }) => ({ ... }))`; khi `mode === 'mock'` thêm `resolve.alias: [{ find: /^(\.{1,2}\/)+api\.js$/, replacement: resolve('web/dev/api.mock.js') }]`. `build.rollupOptions.input` giữ nguyên (không có tệp `dev/`). Thêm script `"dev:mock": "vite --mode mock"`.

- [ ] **Step 4: Trang trưng bày rỗng**: `gallery.html` + `gallery.js` (nhập `@fontsource-variable/inter`, `../src/theme.css`, mount `Gallery.vue`); `Gallery.vue` hiện bảng màu token (ô màu + tên) và thang chữ. Bảng màu viết bằng class (`bg-canvas`, `bg-paper`…), không mã màu.

- [ ] **Step 5: Viết `shots.mjs`** (Playwright lấy bằng `createRequire(import.meta.url)('playwright')`; báo rõ nếu không có):
  - đọc `BASE` từ biến môi trường, mặc định `http://localhost:5173`;
  - với mỗi `as` trong `sv`, `ctsv`, `admin` và mỗi bề rộng `1440×900`, `390×844`: mở `/?as=…`, bấm từng mục thanh bên theo tên truy cập (`getByRole('link'|'button', { name })` — trước Task 6 là tab cũ), chụp toàn trang;
  - mỗi trang kiểm tra `document.documentElement.scrollWidth <= innerWidth` (in `FAIL cuộn ngang` nếu sai);
  - chụp thêm `?empty=1` và `?fail=/documents` cho `ctsv`;
  - trang kiểm chứng: `page.route('**/public/verify/**')` trả lần lượt 4 trạng thái (`hop-le`, `het-han`, `da-thu-hoi`, `khong-ton-tai`), mở `/verify.html`, chụp;
  - thoát mã 1 nếu có `FAIL`.

- [ ] **Step 6: Bỏ qua ảnh**: thêm `app/web/dev/shots/` vào `.gitignore`.

- [ ] **Step 7: Kiểm tra**

Run: `cd app && (npm run dev:mock &) && sleep 3 && node web/dev/shots.mjs; npm run build && ! grep -rl "Nguyễn Văn An" dist/`
Expected: ảnh của giao diện cũ được tạo (lỗi cuộn ngang lúc này chỉ ghi nhận, chưa phải sửa); `dist/` không chứa dữ liệu giả. Dừng máy chủ dev sau khi xong.

- [ ] **Step 8: Commit**

```bash
git add app/web/dev app/vite.config.js app/package.json .gitignore
git commit -m "chore(web): mock mode, component gallery and screenshot script for UI review"
```

---

### Task 3: Hàm thuần — trạng thái, tìm kiếm/phân trang, điều hướng

**Files:**
- Create: `app/web/src/ui/status.js`, `app/web/src/ui/status.test.js`, `app/web/src/ui/table.js`, `app/web/src/ui/table.test.js`, `app/web/src/layout/nav.js`, `app/web/src/layout/nav.test.js`

**Interfaces:**
- Produces:
  - `toneOf(kind: 'request'|'verdict'|'document', value): 'good'|'wait'|'bad'|'neutral'` — với `'request'`, `value` là dòng `{ done, status }`.
  - `VERDICT_LABEL` (chuyển từ `App.vue`: `hop-le` Hợp lệ, `can-luu-y` Cần lưu ý, `khong-kha-dung` AI không khả dụng, `khong-du-dieu-kien` Không đủ điều kiện), `DOCUMENT_LABEL` (chuyển từ `Documents.vue`).
  - `plain(text: string): string` — chữ thường, bỏ dấu, `đ`→`d`.
  - `filterRows(rows, query: string, fields: (row) => (string|null|undefined)[]): rows`.
  - `pageOf(rows, page: number, size: number): { rows, page, pages, from, to, total }` (`from`/`to` đánh số từ 1; rỗng thì `from = to = 0`, `pages = 1`).
  - `PAGES: Record<'new'|'mine'|'tasks'|'docs'|'insights'|'admin', { title, desc, icon }>`.
  - `navGroups({ roles: string[], taskCount: number, hasInsights: boolean }): { label: string, items: { id, title, icon, count? }[] }[]`.
  - `crumbOf(tab: string, taskName?: string): string`.
  - `initials(name: string): string`.

- [ ] **Step 1: Viết test**

```js
// status.test.js
test('request tone', () => {
  assert.equal(toneOf('request', { done: true, status: 'Đã duyệt' }), 'good')
  assert.equal(toneOf('request', { done: true, status: 'Từ chối' }), 'bad')
  assert.equal(toneOf('request', { done: false, status: 'Phòng CTSV duyệt' }), 'wait')
})
test('verdict and document tone', () => {
  assert.deepEqual(['hop-le', 'can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung', undefined].map((v) => toneOf('verdict', v)),
    ['good', 'wait', 'bad', 'neutral', 'neutral'])
  assert.deepEqual(['hop-le', 'het-han', 'da-thu-hoi', 'la'].map((v) => toneOf('document', v)), ['good', 'wait', 'bad', 'neutral'])
})

// table.test.js
const rows = [{ t: 'Duyệt đề cương' }, { t: 'Giấy xác nhận' }, { t: null }]
test('search ignores case and diacritics', () => {
  assert.deepEqual(filterRows(rows, 'duyet', (r) => [r.t]), [rows[0]])
  assert.deepEqual(filterRows(rows, '  ', (r) => [r.t]), rows)
  assert.deepEqual(filterRows(rows, 'ĐỀ CƯƠNG', (r) => [r.t]), [rows[0]])
})
test('page is clamped and numbered from 1', () => {
  const many = Array.from({ length: 23 }, (_, i) => i)
  assert.deepEqual(pageOf(many, 3, 10), { rows: [20, 21, 22], page: 3, pages: 3, from: 21, to: 23, total: 23 })
  assert.equal(pageOf(many, 9, 10).page, 3)
  assert.equal(pageOf(many, 0, 10).page, 1)
  assert.deepEqual(pageOf([], 1, 10), { rows: [], page: 1, pages: 1, from: 0, to: 0, total: 0 })
})

// nav.test.js
test('student sees the workspace group only', () => {
  const groups = navGroups({ roles: ['sinh-vien'], taskCount: 0, hasInsights: false })
  assert.deepEqual(groups.map((g) => g.label), ['Không gian'])
  assert.deepEqual(groups[0].items.map((i) => i.id), ['new', 'mine', 'tasks', 'docs'])
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').count, undefined)
})
test('manager group follows roles and insights', () => {
  const groups = navGroups({ roles: ['ctsv', 'quan-tri-quy-trinh'], taskCount: 7, hasInsights: true })
  assert.deepEqual(groups[1], { label: 'Quản lý', items: [
    { id: 'insights', title: 'Vướng mắc', icon: PAGES.insights.icon },
    { id: 'admin', title: 'Quản lý quy trình', icon: PAGES.admin.icon }] })
  assert.equal(groups[0].items.find((i) => i.id === 'tasks').count, 7)
})
test('crumbs and initials', () => {
  assert.equal(crumbOf('tasks'), 'Không gian / Việc cần xử lý')
  assert.equal(crumbOf('tasks', 'Phòng CTSV duyệt'), 'Việc cần xử lý / Phòng CTSV duyệt')
  assert.equal(crumbOf('admin'), 'Quản lý / Quản lý quy trình')
  assert.equal(initials('Nguyễn Văn An'), 'NA')
  assert.equal(initials('canbo.ctsv'), 'C')
})
```

- [ ] **Step 2: Chạy test, thấy FAIL**

Run: `cd app && npm test`
Expected: FAIL (module chưa có).

- [ ] **Step 3: Viết ba module.** `PAGES` chép nguyên:

| id | title | desc | icon |
|---|---|---|---|
| `new` | Tạo đề nghị | Chọn quy trình, điền biểu mẫu và kiểm tra trước khi gửi. | `＋` |
| `mine` | Đề nghị của tôi | Theo dõi trạng thái và bổ sung hồ sơ khi được yêu cầu. | `↗` |
| `tasks` | Việc cần xử lý | Hồ sơ đang chờ bạn duyệt hoặc bổ sung. | `✓` |
| `docs` | Văn bản | Văn bản đã cấp: tải bản PDF, thu hồi khi cần. | `▤` |
| `insights` | Vướng mắc | Những điểm hồ sơ thường phải bổ sung hoặc bị từ chối. | `◉` |
| `admin` | Quản lý quy trình | Triển khai quy trình mới và xem các quy trình đang chạy. | `⚙` |

`count` chỉ có ở `tasks` khi `taskCount > 0`. `initials`: chữ cái đầu của từ đầu và từ cuối (tách theo khoảng trắng), in hoa; một từ thì một chữ.

- [ ] **Step 4: Chạy test, thấy PASS**

Run: `cd app && npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/web/src/ui/status.js app/web/src/ui/status.test.js app/web/src/ui/table.js app/web/src/ui/table.test.js app/web/src/layout/nav.js app/web/src/layout/nav.test.js app/package.json
git commit -m "feat(web): status tones, table search and paging, navigation model"
```

---

### Task 4: Component dùng chung và trang trưng bày

**Files:**
- Create: `app/web/src/ui/UiButton.vue`, `UiPanel.vue`, `UiStatCard.vue`, `UiBadge.vue`, `UiTable.vue`, `UiField.vue`, `UiAlert.vue`, `UiDialog.vue`, `UiToastStack.vue`, `ui/toast.js`, `ui/classes.js`
- Modify: `app/web/dev/Gallery.vue`

**Interfaces:**
- Consumes: token (Task 1), `filterRows`, `pageOf` (Task 3).
- Produces (props · emits · slots):
  - `UiButton` — `variant: 'primary'|'secondary'|'danger'|'link' = 'secondary'`, `size: 'md'|'sm' = 'md'`, `type = 'button'`, `disabled`; slot mặc định. Hình dạng spec §5.4.
  - `UiPanel` — `title?`, `description?`, `flush: boolean`; slot `actions`, mặc định, `footer`. Có `title` thì render `<h3>`; `aria-labelledby` trỏ vào tiêu đề.
  - `UiStatCard` — `label`, `value: string|number`, `note?`.
  - `UiBadge` — `tone: 'good'|'wait'|'bad'|'neutral'|'info' = 'neutral'`; slot. Lớp màu: good `bg-green-tint text-green`, wait `bg-amber-tint text-amber`, bad `bg-red-tint text-red-deep`, neutral `bg-paper text-steel`, info `bg-blue-tint text-blue-deep`.
  - `UiTable` — `columns: { key, label, class?, primary?: boolean, actions?: boolean }[]`, `rows`, `rowKey: string | (row) => string`, `search?: (row) => string[]`, `searchLabel = 'Tìm kiếm…'`, `pageSize = 10`, `empty: string`; slot `cell-<key>` với `{ row }` (mặc định in `row[key]`). Có `search` thì có hàng điều khiển (ô tìm, "N kết quả"); đổi từ khóa thì về trang 1. Phân trang chỉ hiện khi `pages > 1`. Từ `md` trở lên là `<table>` (`hidden md:table`); dưới `md` là danh sách khối (`md:hidden`) theo spec §5.4: cột `primary` trên cùng không nhãn, cột thường thành dòng "nhãn: giá trị" (nhãn 11px `fog`), cột `actions` cuối khối. Hai cách hiển thị render cùng slot `cell-<key>`.
  - `UiField` — `id`, `label`, `required`, `hint?`, `wide`; slot cho ô nhập. Dấu bắt buộc `<span class="text-red" aria-label="bắt buộc">*</span>`.
  - `classes.js` — `export const control` (ô nhập/chọn cao 40px: `h-10 w-full rounded-input border border-smoke bg-canvas px-2.5 text-body text-charcoal focus:border-charcoal focus:shadow-ring focus:outline-none`), `export const area` (như `control` nhưng `h-auto py-2`).
  - `UiAlert` — `tone: 'error'|'info'`; error có `role="alert"`, info có `role="status"`.
  - `UiDialog` — `open`, `title`, `description?`, `danger`, `confirmLabel`, `confirmDisabled`, `busy`; emits `close`, `confirm`; slot mặc định. Mở: focus ô nhập đầu tiên (không có thì nút xác nhận); Esc, bấm nền, nút Hủy → `close`; đóng thì trả focus về phần tử đang focus lúc mở. `role="dialog"` (`alertdialog` khi `danger`), `aria-modal="true"`. Esc chỉ đóng hộp thoại (gọi `stopPropagation`) để lớp dưới không đóng theo.
  - `toast.js` — `toasts` (reactive array), `toast({ title, message?, tone = 'good' })` tự xóa sau 4200 ms; `UiToastStack` render vùng `aria-live="polite"`.

- [ ] **Step 1: Viết các component** theo bảng hình dạng spec §5.4 và Interfaces ở trên.

- [ ] **Step 2: Thêm vào `Gallery.vue`** mỗi component, đủ biến thể: 4 nút × 2 cỡ + trạng thái `disabled`; 5 nhãn; thẻ số liệu; panel có/không `flush`, có `actions` và `footer`; bảng 23 dòng có tìm kiếm, có cột `primary` và `actions` (một dòng chữ dài 200 ký tự); ô nhập/chọn/textarea trong `UiField`; 2 cảnh báo; nút mở hộp thoại `danger` có ô lý do; nút bắn toast.

- [ ] **Step 3: Kiểm tra**

Run: `cd app && npm test && npm run build`, rồi mở `http://localhost:5173/dev/gallery.html` (đang chạy `npm run dev:mock`) bằng Playwright ở 1440 và 390px, chụp ảnh.
Expected: test PASS (gồm `design.test.js`); ảnh khớp hình dạng spec §5.4; ở 390px bảng thành các khối, trang không cuộn ngang; Tab qua các nút thấy viền focus xanh; Esc đóng hộp thoại và focus về nút mở.

- [ ] **Step 4: Commit**

```bash
git add app/web/src/ui app/web/dev/Gallery.vue
git commit -m "feat(web): shared UI components on the design tokens, shown in the gallery"
```

---

### Task 5: Tách màn hình khỏi `App.vue` (chưa đổi giao diện)

**Files:**
- Create: `app/web/src/run.js`, `app/web/src/screens/NewRequest.vue`, `MyRequests.vue`, `Tasks.vue`, `TaskDetail.vue`, `Insights.vue`
- Move: `app/web/src/Documents.vue` → `app/web/src/screens/Documents.vue`, `app/web/src/Admin.vue` → `app/web/src/screens/Admin.vue` (`git mv`)
- Modify: `app/web/src/App.vue`

**Interfaces:**
- Produces:
  - `run.js`: `export const RUN = Symbol('run')`, `export const RELOAD = Symbol('reload')`. `App.vue` `provide(RELOAD, reloads)` với `reloads` là `ref(0)`; nút "Làm mới" gọi `refresh()` rồi tăng `reloads`. `Documents`, `Admin`, `Insights` `watch(inject(RELOAD), load)` để tải lại đúng API chúng gọi khi mở (spec §5.5). `App.vue` `provide(RUN, run)` với `run(label: string, fn: () => Promise<void>): Promise<void>` (giữ nguyên thân hiện tại: xóa `error`, đặt `busy`, bắt lỗi vào `error`). Màn hình lấy bằng `inject(RUN)` và nhận `busy` qua props.
  - `NewRequest` — props `processes`, `busy`; emits `submitted`. Giữ `selected`, `values`, `prompt`, `preflight`, `check`, `draft`, `upload`, `submit` (hiện có).
  - `MyRequests` — props `requests`, `busy`; emits `open-task(id)`, `go-docs`.
  - `Tasks` — props `tasks`, `handled`, `busy`; emits `open-task(id)`, `changed` (sau duyệt hàng loạt).
  - `TaskDetail` — props `task`, `busy`; emits `back`, `done`. Giữ `taskValues`, `clarify`, `decide`, `download`, `isReview`.
  - `Insights` — props `processes` (`insightProcesses`), `busy`; emits `open-task(id)`. Tự tải khi mount và khi đổi quy trình.
  - `Documents`, `Admin` — props `busy`; bỏ `run`/`busy`/`error` riêng, dùng `inject(RUN)` (lỗi hiện ở chỗ lỗi chung của `App.vue`).
  - `App.vue` giữ: `tab`, `task`, `error`, `busy`, `processes`, `requests`, `tasks`, `handled`, `insightProcesses`, `refresh`, `openTask`.

- [ ] **Step 1: Chuyển template và logic** của từng tab sang màn hình tương ứng, giữ nguyên class cũ và mọi điều kiện `v-if`/`:disabled`.

- [ ] **Step 2: Kiểm tra không đổi hành vi**

Run: `cd app && npm test && npm run build`; chạy `npm run dev:mock` và `node web/dev/shots.mjs`.
Expected: build đạt; ảnh từng tab giống ảnh Task 2 (cùng giao diện cũ); ở tab Văn bản, bấm "Làm mới" gọi lại `/documents` (ghi log trong `api.mock.js`); trong `?as=ctsv`: bấm "Duyệt 3 hồ sơ hợp lệ" thì danh sách việc còn 4; mở một việc rồi "Quay lại" về danh sách; `?fail=/documents` hiện lỗi ở tab Văn bản.

- [ ] **Step 3: Commit**

```bash
git add app/web/src/run.js app/web/src/screens app/web/src/App.vue
git commit -m "refactor(web): one component per screen, shared run() through provide/inject"
```

---

### Task 6: Khung trang — thanh bên, thanh trên, ngăn kéo điện thoại

**Files:**
- Create: `app/web/src/layout/AppShell.vue`, `Sidebar.vue`, `Topbar.vue`
- Modify: `app/web/src/App.vue`, `app/web/src/main.js`, `app/web/index.html`

**Interfaces:**
- Consumes: `PAGES`, `navGroups`, `crumbOf`, `initials` (Task 3); `UiButton`, `UiAlert`, `UiToastStack` (Task 4).
- Produces: `AppShell` — props `groups`, `current` (id tab), `title`, `desc`, `crumb`, `busy`, `user: { name, username }`, `canStart: boolean`, `error`; emits `navigate(id)`, `refresh`, `create`, `logout`; slot mặc định (nội dung trang), slot `page-actions` (bên phải hàng tiêu đề trang).

- [ ] **Step 1: `main.js`** nhập `@fontsource-variable/inter` và `./theme.css` thay `./style.css`. `index.html`: `<title>Trình duyệt số · DX-OS</title>` giữ nguyên, không thêm `<link>` ngoài.

- [ ] **Step 2: Viết `Sidebar.vue`, `Topbar.vue`, `AppShell.vue`** theo spec §5.5. Điểm cố định:
  - mục điều hướng là `<button>` trong `<nav aria-label="Chức năng">`, mục đang chọn `aria-current="page"`;
  - menu người dùng: nút "•••" có `aria-expanded`, menu đóng khi bấm ngoài hoặc Esc;
  - dưới `md`: thanh bên là ngăn kéo (`fixed`, dịch ra ngoài màn hình khi đóng), nút ☰ ở thanh trên có `aria-label="Mở menu"`, nền phủ `bg-ink/32`; chọn mục, bấm nền phủ hoặc Esc thì đóng;
  - `busy` hiện trong thanh trên với `role="status"`; `error` hiện bằng `UiAlert` dưới hàng tiêu đề trang;
  - "+ Tạo đề nghị" chỉ khi `canStart`, ẩn dưới `sm`.

- [ ] **Step 3: `App.vue`** bọc màn hình trong `AppShell`: `groups = navGroups({ roles, taskCount: tasks.length, hasInsights: insightProcesses.length > 0 })`, `canStart = processes.length > 0`, `crumb = crumbOf(tab, task?.name)`, `create` → `tab = 'new'`, `logout` → `kc.logout()`. Bỏ hàng tab cũ và `masthead`.

- [ ] **Step 4: Sửa `shots.mjs`** điều hướng bằng nút thanh bên (`getByRole('button', { name: PAGES[id].title })`; ở 390px mở ☰ trước); thêm kiểm tra: ở 390px mở ngăn kéo rồi Esc → ngăn kéo đóng.

- [ ] **Step 5: Kiểm tra**

Run: `cd app && npm test && npm run build`; `node web/dev/shots.mjs` (với `npm run dev:mock`).
Expected: test PASS; không `FAIL`; ảnh `sv`: chỉ nhóm "Không gian", không có số đếm; `admin`: có nhóm "Quản lý" với 2 mục; `?empty=1`: không có nút "+ Tạo đề nghị".

- [ ] **Step 6: Commit**

```bash
git add app/web/src/layout app/web/src/App.vue app/web/src/main.js app/web/index.html app/web/dev/shots.mjs
git commit -m "feat(web): sidebar and top bar shell with a mobile drawer"
```

---

### Task 7: Tạo đề nghị (danh mục và biểu mẫu)

**Files:**
- Modify: `app/web/src/screens/NewRequest.vue`, `app/web/src/Fields.vue`

**Interfaces:**
- Consumes: `UiPanel`, `UiButton`, `UiBadge`, `UiField`, `control`, `area`, `toneOf`, `VERDICT_LABEL`.

- [ ] **Step 1: Danh mục và biểu mẫu** theo spec §5.6 "Tạo đề nghị". `Fields.vue` dùng `UiField` cho mỗi trường; giữ `id="f-<id>"` (liên kết từ kết quả kiểm tra trỏ tới), `required`, `accept`, `inputmode`, sự kiện `upload`. Kết quả kiểm tra trước khi gửi: `UiBadge` với `toneOf('verdict', preflight.verdict)`, chữ `VERDICT_LABEL`, hoặc tông `wait` "Cần bổ sung thông tin" khi thiếu trường; giữ `aria-live="polite"`.

- [ ] **Step 2: Kiểm tra**

Run: `cd app && npm test && npm run build`; `node web/dev/shots.mjs new`.
Expected: không `FAIL`; ở 390px lưới trường 1 cột, khối "Điền giúp" xếp dọc; bấm "Kiểm tra trước khi gửi" với trường bắt buộc trống → danh sách liên kết trường thiếu; sửa một trường thì kết quả biến mất; "Gửi đề nghị" chuyển sang "Đề nghị của tôi".

- [ ] **Step 3: Commit**

```bash
git add app/web/src/screens/NewRequest.vue app/web/src/Fields.vue
git commit -m "feat(web): new request catalog and form on the shared components"
```

---

### Task 8: Đề nghị của tôi và Việc cần xử lý

**Files:**
- Modify: `app/web/src/screens/MyRequests.vue`, `app/web/src/screens/Tasks.vue`

**Interfaces:**
- Consumes: `UiPanel`, `UiTable`, `UiBadge`, `UiButton`, `toast`, `toneOf`, `VERDICT_LABEL`.

- [ ] **Step 1: `MyRequests`** theo spec §5.6. Tìm theo `[r.title, r.process]`. Nhãn trạng thái: đã xong → `r.status`; đang chạy → "Đang chờ " + `r.status`. Câu trống: "Bạn chưa gửi đề nghị nào." Cột Đề nghị là `primary`, cột Hành động là `actions`; ô chữ dài dùng class `wrap-anywhere`.

- [ ] **Step 2: `Tasks`** theo spec §5.6: hai panel; tìm theo `[t.title, t.initiator]`; nút duyệt hàng loạt ở slot `actions`, kết quả qua `toast({ title: 'Đã duyệt ' + done.length + ', bỏ qua ' + skipped.length })` rồi `emit('changed')`. Câu trống: "Không có việc nào đang chờ bạn." Cột Hồ sơ là `primary`, cột Hành động là `actions`.

- [ ] **Step 3: Kiểm tra**

Run: `cd app && npm test && npm run build`; `node web/dev/shots.mjs mine tasks`.
Expected: không `FAIL` (dòng tiêu đề 200 ký tự xuống dòng, không cuộn ngang trang); `?as=sv` "Đề nghị của tôi" có 2 trang, tìm "tu choi" ra các dòng "Từ chối"; nút "Bổ sung" mở màn hình hồ sơ; "Xem văn bản" sang Văn bản.

- [ ] **Step 4: Commit**

```bash
git add app/web/src/screens/MyRequests.vue app/web/src/screens/Tasks.vue
git commit -m "feat(web): request and task lists as searchable tables"
```

---

### Task 9: Màn hình một hồ sơ (duyệt / bổ sung)

**Files:**
- Modify: `app/web/src/screens/TaskDetail.vue`

**Interfaces:**
- Consumes: `UiPanel`, `UiBadge`, `UiAlert`, `UiButton`, `Fields`, `toneOf`, `VERDICT_LABEL`.

- [ ] **Step 1: Trình bày** theo spec §5.6 "Màn hình một hồ sơ". Giữ nguyên điều kiện `isReview`, nút "Soạn câu hỏi bổ sung" chỉ khi `decision` có `bo-sung`, câu nhắc khi chọn `bo-sung`, nhãn nút "Xác nhận"/"Gửi bổ sung".

- [ ] **Step 2: Kiểm tra**

Run: `cd app && npm test && npm run build`; `node web/dev/shots.mjs tasks` (script mở thêm một việc và chụp).
Expected: không `FAIL`; đường dẫn ở thanh trên là "Việc cần xử lý / <tên bước>"; "Soạn câu hỏi bổ sung" điền ý kiến và chọn "Yêu cầu bổ sung"; "Xác nhận" về danh sách.

- [ ] **Step 3: Commit**

```bash
git add app/web/src/screens/TaskDetail.vue app/web/dev/shots.mjs
git commit -m "feat(web): review and supplement screen on the shared components"
```

---

### Task 10: Văn bản và hộp thoại thu hồi

**Files:**
- Modify: `app/web/src/screens/Documents.vue`, `app/web/dev/shots.mjs`

**Interfaces:**
- Consumes: `UiPanel`, `UiTable`, `UiBadge`, `UiButton`, `UiDialog`, `toast`, `toneOf`, `DOCUMENT_LABEL`.

- [ ] **Step 1: Bảng và hộp thoại** theo spec §5.6 "Văn bản". Tìm theo `[d.doc_type_label, d.full_name, d.holder_id]`. `UiDialog` tiêu đề "Thu hồi văn bản", mô tả là loại văn bản + người nhận, ô "Lý do thu hồi" bắt buộc `maxlength="500"`, `confirmLabel="Xác nhận thu hồi"`, `confirmDisabled` khi lý do trống hoặc `busy`. Thành công: đóng, tải lại, `toast({ title: 'Đã thu hồi văn bản' })`. Câu trống: "Chưa có văn bản nào."

- [ ] **Step 2: Kiểm tra bàn phím trong `shots.mjs`**: ở `?as=ctsv`, mở "Thu hồi", khẳng định ô lý do đang focus; nhấn Esc → hộp thoại đóng và focus ở nút "Thu hồi"; ở 390px với ngăn kéo đã đóng, lặp lại và khẳng định ngăn kéo vẫn đóng.

- [ ] **Step 3: Kiểm tra**

Run: `cd app && npm test && npm run build`; `node web/dev/shots.mjs docs`.
Expected: không `FAIL`; thu hồi với lý do → nhãn "Đã thu hồi" tông đỏ và toast; nút xác nhận khóa khi lý do trống.

- [ ] **Step 4: Commit**

```bash
git add app/web/src/screens/Documents.vue app/web/dev/shots.mjs
git commit -m "feat(web): documents table with a revoke dialog"
```

---

### Task 11: Vướng mắc và Quản lý quy trình

**Files:**
- Modify: `app/web/src/screens/Insights.vue`, `app/web/src/screens/Admin.vue`, `app/web/src/App.vue` (slot `page-actions` cho ô chọn quy trình)

**Interfaces:**
- Consumes: `UiPanel`, `UiStatCard`, `UiBadge`, `UiTable`, `UiAlert`, `UiButton`, `toast`, `control`.

- [ ] **Step 1: `Insights`** theo spec §5.6: ô chọn quy trình (`<label>` "Quy trình" + `select` dùng `control`) ở hàng tiêu đề trang; 3 `UiStatCard`; trạng thái AI không khả dụng/không có nhóm giữ nguyên câu chữ hiện tại.

- [ ] **Step 2: `Admin`** theo spec §5.6: tải gói, kết quả qua `toast({ title: 'Đã triển khai ' + result.key, message: 'Luật: ' + result.decisions.join(', ') })`, lỗi qua `run` (lỗi chung). Cột Khóa dùng `font-mono`.

- [ ] **Step 3: Kiểm tra**

Run: `cd app && npm test && npm run build`; `node web/dev/shots.mjs insights admin`.
Expected: không `FAIL`; 3 thẻ số liệu xếp 1 cột ở 390px; đổi quy trình thì tải lại; tải gói giả → toast và bảng tải lại.

- [ ] **Step 4: Commit**

```bash
git add app/web/src/screens/Insights.vue app/web/src/screens/Admin.vue app/web/src/App.vue
git commit -m "feat(web): insights and process administration on the shared components"
```

---

### Task 12: Trang kiểm chứng công khai và bỏ `style.css`

**Files:**
- Modify: `app/web/verify.html`, `app/web/src/verify.js`
- Delete: `app/web/src/style.css`
- Modify: `app/web/src/design.test.js`

**Interfaces:**
- Consumes: token (Task 1). Không dùng Vue.

- [ ] **Step 1: Thêm test** vào `design.test.js`:

```js
test('the old stylesheet is gone', () => {
  assert.equal(existsSync(new URL('./style.css', import.meta.url)), false)
})
```

Run: `cd app && npm test` → FAIL.

- [ ] **Step 2: Trang kiểm chứng** theo spec §5.6. `verify.js` nhập `@fontsource-variable/inter` và `./theme.css`; class đặt bằng `className` từ một bảng hằng ở đầu tệp (`VERDICT_CLASS` theo trạng thái, `MATCH_CLASS.ok/bad`, `DROP_IDLE`/`DROP_OVER`); chữ vẫn chỉ qua `textContent`. Giữ: thông báo khi không có `crypto.subtle`, thả tệp ở bất cứ đâu, so cả `pdf_sha256` và `source_sha256`.

- [ ] **Step 3: Xóa `style.css`** (`git rm`), chạy lại test.

Run: `cd app && npm test && npm run build && grep -rL "style.css" web/src/main.js web/src/verify.js`
Expected: PASS; build đạt; không còn import `style.css`.

- [ ] **Step 4: Kiểm tra ảnh**: `node web/dev/shots.mjs verify` → 4 trạng thái đúng màu tint, ở 390px không cuộn ngang.

- [ ] **Step 5: Commit**

```bash
git add app/web/verify.html app/web/src/verify.js app/web/src/design.test.js
git rm app/web/src/style.css
git commit -m "feat(web): restyle the public verification page and drop the old stylesheet"
```

---

### Task 13: Tài liệu chuẩn, README, CHANGELOG, CI

**Files:**
- Create: `docs/design/he-thong-giao-dien.md`
- Modify: `README.md`, `CHANGELOG.md`, `.github/workflows/ci.yml`

- [ ] **Step 1: `docs/design/he-thong-giao-dien.md`** (tiếng Việt, có SPDX): mục đích; bảng token (màu, chữ, bo góc, bóng, điểm gãy, bề rộng) đúng như `theme.css`; nên/không nên (spec §2 phản mục tiêu + quy tắc: viền `ash` thay bóng, một màu nhấn `blue`, `silver` không cho chữ cần đọc, chỉ các bo góc đã khai báo); danh sách component `ui/` với props và khi nào dùng; "Muốn đổi giao diện thì sửa ở đâu" (spec §5.1); cách xem thử: `npm run dev:mock`, `/dev/gallery.html`, `node web/dev/shots.mjs`.

- [ ] **Step 2: README** — dòng thư viện: thêm `tailwindcss`, `@tailwindcss/vite` (MIT); thêm câu về font Inter (SIL OFL-1.1, bản quyền The Inter Project Authors, cài qua npm, đóng vào bản build, không nằm trong kho mã); mục phát triển: thêm `npm run dev:mock` và liên kết tới tài liệu hệ thống giao diện.

- [ ] **Step 3: CHANGELOG** `[Unreleased]`: `Changed` — "Giao diện mới: thanh bên và thanh trên, bảng có tìm kiếm và phân trang, hộp thoại thu hồi; token Tailwind và component dùng chung." `Added` — "Tài liệu hệ thống giao diện `docs/design/he-thong-giao-dien.md`, chế độ xem thử `npm run dev:mock` và trang trưng bày component."

- [ ] **Step 4: CI** — sau bước `npm test` thêm `npm run build` (cùng thư mục `app`).

- [ ] **Step 5: Kiểm tra**

Run: `reuse lint && cd app && npm test && npm run build`
Expected: REUSE compliant; test và build đạt.

- [ ] **Step 6: Commit**

```bash
git add docs/design/he-thong-giao-dien.md README.md CHANGELOG.md .github/workflows/ci.yml
git commit -m "docs: design system guide, libraries and changelog for the new UI"
```

---

### Task 14: Cổng chất lượng

- [ ] **Step 1:** `reuse lint`, `cd app && npm test && npm run build` — tất cả đạt.
- [ ] **Step 2:** `node web/dev/shots.mjs` đủ mọi màn hình, 3 vai trò, 2 bề rộng, `?empty=1`, `?fail=/documents`, trang kiểm chứng — không `FAIL`. `grep -rn "text-silver" app/web/src` chỉ ra nhãn nhóm thanh bên.
- [ ] **Step 2b (chặn):** Gửi người dùng bộ ảnh 1440px của `ctsv` và 390px của `sv`. Người dùng đặt cạnh trang mẫu và duyệt; chỉnh theo góp ý (có thể một vòng) trước khi push.
- [ ] **Step 3:** Đối chiếu danh sách hành vi spec §6 trong chế độ mock, đánh dấu từng mục.
- [ ] **Step 4:** Nếu có đủ hệ thống (`docker compose up`): chạy `scripts/e2e.sh`, đăng nhập thật bằng `canbo.ctsv` và một sinh viên, đi một vòng gửi → duyệt → tải PDF → kiểm chứng. Không có thì ghi rõ trong báo cáo là chưa chạy.
- [ ] **Step 5:** Sau khi người dùng duyệt: `git push -u origin feat/da-quy-trinh`.

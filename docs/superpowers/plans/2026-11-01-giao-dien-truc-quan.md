<!-- SPDX-License-Identifier: Apache-2.0 -->
# Phần C — Giao diện trực quan — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đường dẫn mở thẳng, Tổng quan theo vai trò có số liệu thật, theo dõi tiến trình hồ sơ, thẻ "Dữ liệu liên thông", hộp việc có bộ lọc, danh mục theo phòng ban, thanh bên sinh từ BPMN, quản lý quy trình theo nhóm.

**Architecture:** Mọi logic nằm trong hàm thuần có test (`server/progress.js`, `linked.js`, `overview.js`, `ownership.js`; `web/src/router.js`, `inbox.js`). `server/index.js` chỉ gọi Flowable/PostgREST rồi gọi hàm thuần. Giao diện thêm màn hình mới trong `web/src/screens/` và component mới trong `web/src/ui/`. Chạy theo đợt: đợt 1 và đợt 3b chạy song song trong worktree riêng, các tệp không chồng nhau.

**Tech Stack:** Node 22 (Fastify 5, `node:test`), Flowable REST 7.1.0, PostgreSQL 17 + PostgREST, Vue 3.5, Vite 7, Tailwind v4 (token có sẵn), Playwright có sẵn trên máy (chỉ để kiểm tra).

**Spec:** [docs/superpowers/specs/2026-11-01-giao-dien-truc-quan-design.md](../specs/2026-11-01-giao-dien-truc-quan-design.md) — đọc cả mục 9 (quyết định sau rà soát).

## Global Constraints

- Mỗi tệp mới có dòng `SPDX-License-Identifier` (giá trị `Apache-2.0`) theo cú pháp comment của tệp; `reuse lint` phải đạt.
- Code, định danh, comment, commit message bằng tiếng Anh; chữ hiện cho người dùng bằng tiếng Việt.
- Commit một dòng `feat(scope): …` / `fix(scope): …`; `git add` theo đường dẫn cụ thể (không `-A`, `.`).
- Flowable: chỉ endpoint ở spec §3, được dùng mọi tham số có trong tài liệu Flowable của endpoint đó (spec §9.1).
- Lọc quyền ở BFF trước khi trả dữ liệu; không tin bộ lọc từ trình duyệt. Người gửi không bao giờ nhận `linked`.
- Không số liệu giả, không ước đoán: thiếu dữ liệu thì `null` và giao diện ghi rõ; không `NaN`, không `Infinity`.
- Giao diện: chỉ class token (test `web/src/design.test.js`), component dùng chung trong `web/src/ui/`, không thư viện mới, không vue-router, biểu đồ SVG viết tay.
- Migration chạy lại an toàn; bảng mới `REVOKE ALL … FROM app_user, app_service` rồi `GRANT SELECT … TO app_service` như `api.nguon_du_lieu`.
- Biến văn bản đã cấp của quy trình là `documentId` (spec ghi `issuedDocumentId` là nhầm).
- Ngày của số liệu tính theo giờ Việt Nam (`Asia/Ho_Chi_Minh`).
- Mỗi task chạy `cd app && npm test` (task có giao diện chạy thêm `npm run build`) xanh trước khi commit.

## Review Focus

1. **Lộ dữ liệu ngoài quyền**: mở timeline của hồ sơ người khác (403), người gửi gọi `/api/tasks/:id` của bước bổ sung (không có `linked`), người duyệt nhóm động thấy hồ sơ phòng khác trong Tổng quan. Test ở Task 5 (`overview` phạm vi người duyệt), Task 10 (timeline 403, `linked` vắng), Task 11.
2. **Cài mới, không có lịch sử**: mọi số bằng 0, `trend` null, `avgHours`/`aiWarnRate` null, biểu đồ hiện câu trống. Test ở Task 5 (`summarize` với mảng rỗng) và Task 13 (fixture `?empty=1`).
3. **Vòng lặp trong BPMN và bước làm nhiều lần**: `planSteps` dừng, không trùng bước `next/maybe`, tiến độ đếm một lần. Test ở Task 3.
4. **Múi giờ**: hồ sơ lúc 23:30 UTC thuộc ngày Việt Nam hôm sau. Test ở Task 5 (`vnDay`).
5. **Đường dẫn**: đường dẫn lạ, trang ngoài quyền, mã việc 403, Back sau khi xác nhận hồ sơ. Test ở Task 7 (`parseRoute`) và Task 18 (`shots.mjs`).

---

## Hợp đồng chung (mọi task dùng đúng tên và hình dạng này)

### API của BFF (mới hoặc đổi)

```
GET  /api/roles                       → [{ ma, ten, phong_ban }]
GET  /api/processes                   → [{ id, key, name, fields, description, department, starters: string[],
                                           steps: [{ id, name, state: 'next'|'maybe' }], document: string|null }]
GET  /api/tasks                       → [{ id, name, taskDefinitionKey, createTime, title, initiator, aiVerdict, escalation,
                                           processKey, process }]
GET  /api/tasks/:id                   → (như cũ) + linked: Linked[] + rule: { ok, reasons: string[] } | null
                                        (bước bổ sung: linked = [], rule = null)
GET  /api/requests/:pid/timeline      → { processInstanceId, process, title, status, done, taskId: string|null,
                                           documentId: string|null, steps: Step[], progress: { at, of } | null,
                                           events: [{ at, text }] }      (403 nếu không phải người khởi tạo)
GET  /api/overview?days=7|30|90       → Overview (dưới)                 (days khác → 400)
GET  /api/admin/processes             → [{ key, name, version, deployedAt, running, managers: string[] }] (chỉ quy trình mình quản lý)
POST /api/admin/processes             → 403 { message } khi ownership từ chối (ownership.uploadRefusal)
GET  /public/verify/:id               → (như cũ) + template_label
```

`Linked = { name, source, department, found, fields: [{ label, value }] }`
`Step = { id, name, state: 'done'|'current'|'next'|'maybe', by?, byName?, at?, decision?, comment? }`

```
Overview = {
  view: 'admin'|'leader'|'reviewer'|'requester', days, limited: boolean,
  cards: [{ id, label, value: number, note: string|null, trend: { pct: number|null, prev: number } | null }],
  chart: null
       | { kind: 'lines', labels: string[] /* YYYY-MM-DD */, series: [{ id: 'incoming'|'handled', label, values: number[] }] }
       | { kind: 'bars', rows: [{ key, name, approved, rejected, running }] },
  progress: [{ processInstanceId, title, process, current, at, of }] | null,      // requester
  table: [{ key, name, running, approved, rejected, avgHours: number|null, aiWarnRate: number|null }] | null,
  quotas: [{ unit, used, limit, left }] | null,                                  // leader
  activity: [{ at, text }]                                                       // ≤ 8, mới nhất trước
}
```

### Thẻ số liệu (id · nhãn) theo góc nhìn

| view | thẻ |
|---|---|
| requester | `running` Đề nghị đang xử lý · `supplement` Cần tôi bổ sung · `validDocs` Văn bản còn hiệu lực · `finished` Đề nghị kết thúc trong kỳ (trend) |
| reviewer | `waiting` Việc đang chờ tôi (note `"<n> việc quá 3 ngày"` khi n > 0) · `quick` AI đánh giá "Hợp lệ", duyệt nhanh được · `handled` Tôi đã xử lý trong kỳ (trend) · `issued` Văn bản nhóm tôi cấp trong kỳ (trend) |
| leader, admin | `running` Hồ sơ đang chạy · `stale` Hồ sơ chờ quá 3 ngày · `finished` Hồ sơ kết thúc trong kỳ (trend) · `issued` Văn bản đã cấp trong kỳ (trend) |

### Khai báo BPMN mới

`moTa` (≤ 300 ký tự) · `phongBan` (≤ 80 ký tự) · `quanLyNhom` (khớp `/^[a-z0-9-]+(,[a-z0-9-]+)*$/`).
`processMeta(objects) → { description, department, managers: string[] }` trong `server/definition.js`.

### Điều hướng giao diện

Tên route và đường dẫn: `overview` `#/tong-quan`, `catalog` `#/quy-trinh`, `start` `#/quy-trinh/:key`, `mine` `#/de-nghi`,
`track` `#/de-nghi/:id`, `tasks` `#/viec` (query `quy-trinh`, `ai`), `task` `#/viec/:id`, `docs` `#/van-ban`,
`insights` `#/vuong-mac`, `admin` `#/quan-ly`. `App.vue` `provide(NAVIGATE, (name, params?, query?) => void)` và
`provide(ROUTE, ref<{ name, params, query }>)` (khóa trong `web/src/run.js`).

### Tài khoản thử (Keycloak và `?as=` của chế độ mock)

| mock `as` | tài khoản | vai trò |
|---|---|---|
| `sv` | 2280600001 | sinh-vien |
| `ctsv` | canbo.ctsv | ctsv |
| `admin` | qt.quytrinh | quan-tri-quy-trinh, ctsv |
| `qtdt` | qt.daotao (mới) | quan-tri-quy-trinh, phong-dao-tao |
| `lead` | bgd.hieutruong | ban-giam-doc |
| `tp` | tp.hcth | nhan-vien, tp-hcth |

---

## Thứ tự chạy

| Đợt | Task | Chạy |
|---|---|---|
| 1 | 1, 2, 3, 4, 5, 6, 7, 8, 9 | Song song, mỗi task một worktree; tệp không chồng nhau |
| 2 | 10 → 11 | Tuần tự (cùng sửa `server/index.js`) |
| 3a | 12 | Một mình (sửa `App.vue`, `nav.js`, `run.js`, tạo màn hình rỗng) |
| 3b | 13, 14, 15, 16, 17 | Song song, mỗi task một worktree; mỗi task một màn hình |
| 4 | 18 → 19 | Tuần tự |

Trong worktree: nếu chưa có `app/node_modules` thì `ln -s /home/user/olp-2026-os/app/node_modules app/node_modules`.
Máy chủ dev mock của từng task đợt 3b chạy ở cổng riêng (`npx vite --mode mock --port <cổng>` trong `app/`): Task 13
5181, 14 5182, 15 5183, 16 5184, 17 5185.

---

### Task 1: Bảng vai trò và tài khoản thử

**Files:**
- Create: `app/sql/005_vai_tro.sql`, `app/sql/tests/005_vai_tro_test.sql`
- Modify: `platform/keycloak/realm-dxos.json`

**Interfaces:**
- Produces: bảng `api.vai_tro (ma text PRIMARY KEY, ten text NOT NULL, phong_ban text NOT NULL DEFAULT '')`, đọc qua PostgREST `/data/vai_tro` bằng token dịch vụ.

- [ ] **Step 1: Viết test SQL** theo kiểu `app/sql/tests/004_lien_thong_test.sql` (đọc tệp đó và cách CI chạy SQL test trong `.github/workflows/ci.yml`): bảng có đúng 11 dòng; `ten` của `tp-hcth` là `Trưởng phòng Hành chính - Tổng hợp`; `app_user` không `SELECT` được; `app_service` `SELECT` được; chạy `005_vai_tro.sql` lần hai không lỗi và vẫn 11 dòng.
- [ ] **Step 2: Chạy test SQL, thấy FAIL** (bảng chưa có). Dùng PostgreSQL cục bộ nếu có (`ls /usr/lib/postgresql/*/bin`); không có thì ghi rõ trong báo cáo là chưa chạy được và chỉ kiểm cú pháp bằng `psql --help` không đủ — báo `DONE_WITH_CONCERNS`.
- [ ] **Step 3: Viết `005_vai_tro.sql`**: `CREATE TABLE IF NOT EXISTS`, `COMMENT ON TABLE api.vai_tro IS 'Nhãn vai trò Keycloak để hiện trên giao diện'`, `INSERT … ON CONFLICT (ma) DO UPDATE SET ten = EXCLUDED.ten, phong_ban = EXCLUDED.phong_ban`, quyền như `api.nguon_du_lieu`, `NOTIFY pgrst, 'reload schema'`. Mười một dòng: `ten` chép đúng `description` của từng vai trò trong `realm-dxos.json`; `phong_ban`:

| ma | phong_ban |
|---|---|
| sinh-vien, nhan-vien, quan-tri-quy-trinh, giang-vien | (rỗng) |
| ctsv | Phòng Công tác sinh viên |
| phong-dao-tao | Phòng Đào tạo |
| ban-giam-doc | Ban Giám đốc |
| tbm-cntt | Bộ môn Công nghệ phần mềm |
| tbm-qtkd | Bộ môn Quản trị kinh doanh |
| tp-hcth | Phòng Hành chính - Tổng hợp |
| tp-qtvt | Phòng Quản trị - Vật tư |

- [ ] **Step 4: Chạy test SQL, thấy PASS.**
- [ ] **Step 5: Realm**: thêm `"ctsv"` vào `realmRoles` của `qt.quytrinh`; thêm người dùng `qt.daotao` chép cấu trúc của `qt.quytrinh` (cùng cách đặt mật khẩu), họ tên "Quản trị Đào tạo", `realmRoles: ["default-roles-dxos", "quan-tri-quy-trinh", "phong-dao-tao"]`. Sửa bằng văn bản, không chạy `jq` cả tệp (giữ định dạng). Kiểm tra JSON hợp lệ: `node -e "JSON.parse(require('fs').readFileSync('platform/keycloak/realm-dxos.json','utf8'))"`.
- [ ] **Step 6: Commit**

```bash
git add app/sql/005_vai_tro.sql app/sql/tests/005_vai_tro_test.sql platform/keycloak/realm-dxos.json
git commit -m "feat(sql): role label registry and a process admin for the training office"
```

---

### Task 2: Khai báo BPMN mới (`moTa`, `phongBan`, `quanLyNhom`)

**Files:**
- Modify: `app/server/validate.js`, `app/server/validate.test.js`, `app/server/definition.js`, `app/server/definition.test.js`, `app/processes/xac-nhan-sinh-vien.bpmn20.xml`, `app/processes/duyet-de-cuong.bpmn20.xml`, `app/processes/duyet-to-trinh.bpmn20.xml`

**Interfaces:**
- Produces: `processMeta(objects: Record<string,string>) → { description: string, department: string, managers: string[] }` (exported from `server/definition.js`; `managers` tách theo dấu phẩy, bỏ khoảng trắng, bỏ phần rỗng; khai báo vắng → `''`/`[]`).

- [ ] **Step 1: Test** trong `validate.test.js` (dùng hàm dựng BPMN `bpmn(body, { objects })` sẵn có):
  - nhận `moTa`, `phongBan`, `quanLyNhom="ctsv,phong-dao-tao"`;
  - từ chối `moTa` dài 301 ký tự (thông báo chứa `moTa`), `phongBan` 81 ký tự, `quanLyNhom="ctsv, ${x}"` (thông báo chứa `quanLyNhom`).
  Trong `definition.test.js`: `processMeta({ moTa: 'Mô tả', phongBan: 'Phòng Đào tạo', quanLyNhom: ' ctsv , phong-dao-tao ,' })` → `{ description: 'Mô tả', department: 'Phòng Đào tạo', managers: ['ctsv', 'phong-dao-tao'] }`; `processMeta({})` → `{ description: '', department: '', managers: [] }`.
- [ ] **Step 2: Chạy `npm test`, thấy FAIL.**
- [ ] **Step 3: Sửa** `DATA_OBJECT` thêm `moTa|phongBan|quanLyNhom`; ba kiểm tra độ dài/mẫu (thông báo tiếng Việt: `moTa tối đa 300 ký tự`, `phongBan tối đa 80 ký tự`, `quanLyNhom phải là danh sách nhóm cố định, cách nhau bằng dấu phẩy`); `quanLyNhom` dùng lại hằng `GROUPS` sẵn có. Viết `processMeta`.
- [ ] **Step 4: BPMN đóng gói sẵn** thêm ba `dataObject` (cùng kiểu với các `dataObject` đang có trong tệp):

| Tệp | moTa | phongBan | quanLyNhom |
|---|---|---|---|
| xac-nhan-sinh-vien | Sinh viên xin giấy xác nhận đang học để vay vốn, hoãn nghĩa vụ quân sự hoặc đi xe buýt. Hồ sơ được đối chiếu với dữ liệu Phòng Đào tạo và Phòng CTSV; giấy có mã QR để bên nhận kiểm tra. | Phòng Công tác sinh viên | ctsv |
| duyet-de-cuong | Giảng viên gửi đề cương học phần. Trưởng bộ môn phụ trách học phần duyệt chuyên môn, Phòng Đào tạo ban hành; phiếu ban hành có mã QR, đối chiếu được với tệp đề cương gốc. | Phòng Đào tạo | phong-dao-tao |
| duyet-to-trinh | Nhân viên gửi tờ trình chi. Cấp duyệt được chọn theo ngưỡng và định mức còn lại của đơn vị; phiếu phê duyệt có mã QR. | Phòng Kế hoạch - Tài chính | ban-giam-doc |

- [ ] **Step 5: Chạy `npm test`, thấy PASS** (test hiện có đọc ba BPMN thật qua bộ kiểm tra cũng phải xanh).
- [ ] **Step 6: Commit** `feat(processes): describe each process, its owning office and its managing group`

---

### Task 3: Các bước của hồ sơ (`server/progress.js`)

**Files:**
- Create: `app/server/progress.js`, `app/server/progress.test.js`

**Interfaces:**
- Consumes: `parseXml`, `byTag`, `NS` từ `server/definition.js`.
- Produces:
  - `flowGraph(doc) → { start: string, nodes: Map<id, { id, kind, name, review, supplement, issue }>, next: Map<id, id[]> }` — `kind` là localName; `review` = userTask có `formProperty id="decision"`; `supplement` = userTask có `flowable:assignee="${initiator}"`; `issue` = serviceTask có `flowable:topic="issue-document"`; cạnh gồm `sequenceFlow` và `attachedToRef → boundaryEvent`; `start` là startEvent không có `*EventDefinition`.
  - `planSteps(graph, { trail = [], current = null, ended = false, approved = false } = {}) → Step[]`.
  - `progressOf(steps) → { at, of } | null` (null khi không có bước `current`).

- [ ] **Step 1: Test với ba BPMN thật** (`readFileSync(new URL('../processes/<tệp>', import.meta.url))` → `parseXml` → `flowGraph`). `ids = (steps) => steps.map((s) => [s.id, s.state])`:

```js
// from start (catalog)
assert.deepEqual(ids(planSteps(xn)), [['ctsvReview', 'next'], ['issue', 'next']])
assert.deepEqual(ids(planSteps(dc)), [['tbmReview', 'next'], ['pdtReview', 'next'], ['issue', 'next']])
assert.deepEqual(ids(planSteps(tt)), [['tpReview', 'maybe'], ['bgdReview', 'maybe'], ['issue', 'next']])
// waiting at a step: loops back through supplement / failed issue are not walked
assert.deepEqual(ids(planSteps(tt, { current: 'tpReview' })), [['tpReview', 'current'], ['bgdReview', 'maybe'], ['issue', 'next']])
assert.deepEqual(ids(planSteps(tt, { current: 'bgdReview' })), [['bgdReview', 'current'], ['issue', 'next']])
const tbmOk = { step: 'Trưởng bộ môn duyệt', by: 'tbm.cntt', byName: 'Lê Văn C', at: '2026-10-30T02:00:00Z', decision: 'duyet', comment: '' }
assert.deepEqual(ids(planSteps(dc, { trail: [tbmOk], current: 'pdtReview' })), [['tbmReview', 'done'], ['pdtReview', 'current'], ['issue', 'next']])
// a step done twice (bổ sung then duyệt) shows twice but counts once
const ask = { step: 'Phòng CTSV duyệt', by: 'canbo.ctsv', at: '2026-10-29T01:00:00Z', decision: 'bo-sung', comment: 'Ghi rõ phường' }
const ok = { ...ask, at: '2026-10-30T01:00:00Z', decision: 'duyet', comment: '' }
assert.deepEqual(ids(planSteps(xn, { trail: [ask], current: 'supplement' })), [['ctsvReview', 'done'], ['supplement', 'current'], ['ctsvReview', 'next'], ['issue', 'next']])
assert.deepEqual(ids(planSteps(xn, { trail: [ask, ok], ended: true, approved: true })), [['ctsvReview', 'done'], ['ctsvReview', 'done'], ['issue', 'done']])
assert.deepEqual(ids(planSteps(xn, { trail: [{ ...ask, decision: 'tu-choi' }], ended: true })), [['ctsvReview', 'done']])
// done steps carry the trail fields
assert.equal(planSteps(dc, { trail: [tbmOk], current: 'pdtReview' })[0].byName, 'Lê Văn C')
// progress: distinct done + current + next; maybe excluded
assert.deepEqual(progressOf(planSteps(dc, { trail: [tbmOk], current: 'pdtReview' })), { at: 2, of: 3 })
assert.deepEqual(progressOf(planSteps(tt, { current: 'tpReview' })), { at: 1, of: 2 })
assert.equal(progressOf(planSteps(xn, { trail: [ask, ok], ended: true, approved: true })), null)
```

Thêm một test với BPMN tự dựng có vòng lặp thuần (A → gateway → A) để chắc `planSteps` dừng.
- [ ] **Step 2: Chạy, thấy FAIL.**
- [ ] **Step 3: Viết `progress.js`.** Thuật toán (spec §5.4, §9.4):
  - `done`: mỗi dòng `trail` → bước có `id` là userTask review đầu tiên có `name === step` (không có thì `trail-<i>`), mang `by, byName, at, decision, comment`.
  - Hồ sơ đã kết thúc: thêm bước cấp văn bản `done` nếu `approved` và đồ thị có nút `issue`; không có `current/next/maybe`.
  - Chưa kết thúc: `current` (nếu có trong `nodes`) là bước `current`. Điểm xuất phát `from = current ?? nút của dòng trail cuối ?? start`.
  - Duyệt BFS từ các nút kế tiếp của `from`: không vào nút `supplement`, không đi tiếp sau nút `issue`, không đi qua `endEvent`; thu các nút `review` và nút `issue` theo thứ tự BFS, bỏ `current`, không trùng.
  - Đích = nút `issue` nếu có, không thì endEvent id `end-approved`. Nút S là `next` khi bỏ S thì từ `from` không tới được đích (cùng luật duyệt); ngược lại `maybe`. Nút `issue` luôn là `next` khi tới được.
  - `progressOf`: `of` = số id khác nhau trong (id của bước `done` trừ `issue`) ∪ {id bước `current`} ∪ (id các bước `next`); `at` = số id khác nhau của bước `done` + 1; không có bước `current` → `null`.
- [ ] **Step 4: Chạy, thấy PASS** (`npm test` toàn bộ).
- [ ] **Step 5: Commit** `feat(app): plan the steps of a request from its BPMN and approval trail`

---

### Task 4: Dữ liệu liên thông (`server/linked.js`)

**Files:**
- Create: `app/server/linked.js`, `app/server/linked.test.js`

**Interfaces:**
- Consumes: `parseLookups` từ `server/definition.js`.
- Produces: `linkedData(objects, vars, sources) → Linked[]`; `ruleOf(vars) → { ok, reasons } | null`.

- [ ] **Step 1: Test** với `SOURCES` của `server/test-sources.js` (đọc tệp để biết view có sẵn; thêm view `hoc_phan` và `dinh_muc_con_lai` vào test cục bộ nếu thiếu):

```js
const objects = { lookup_1_hp: 'hoc_phan:ma_hp=maHocPhan', lookup_2_dm: 'dinh_muc_con_lai:don_vi=cb_don_vi' }
const vars = { hp_found: true, hp_ma_hp: 'INT3306', hp_ten_hp: 'Phát triển ứng dụng web', hp_so_tin_chi: 3, hp_bo_mon: 'cntt', hp_so_clo: 5,
  hp_nhom_truong_bo_mon: 'tbm-cntt', dm_found: false, ruleOk: false, ruleReasons: 'Hết định mức; Thiếu chữ ký' }
const [hp, dm] = linkedData(objects, vars, sources)
assert.deepEqual({ ...hp, fields: hp.fields.slice(0, 3) }, { name: 'hp', source: 'Danh mục học phần', department: 'Phòng Đào tạo', found: true,
  fields: [{ label: 'Mã học phần', value: 'INT3306' }, { label: 'Tên học phần', value: 'Phát triển ứng dụng web' }, { label: 'Số tín chỉ', value: '3' }] })
assert.deepEqual(dm, { name: 'dm', source: 'Định mức ngân sách còn lại', department: 'Phòng Kế hoạch - Tài chính', found: false, fields: [] })
assert.equal(linkedData({ lookup_1_dm: 'dinh_muc_con_lai:don_vi=x' }, { dm_found: true, dm_han_muc: 150000000 }, sources)[0].fields[1].value, '150.000.000')
assert.equal(linkedData({ lookup_1_sv: 'students:student_id=initiator' }, { sv_found: true, sv_disciplined: false }, sources)[0].fields.find((f) => f.label === 'Đang bị kỷ luật').value, 'Không')
assert.equal(linkedData({ lookup_1_sv: 'students:student_id=initiator' }, { sv_found: true, sv_class_name: '' }, sources)[0].fields.find((f) => f.label === 'Lớp').value, '—')
assert.deepEqual(ruleOf(vars), { ok: false, reasons: ['Hết định mức', 'Thiếu chữ ký'] })
assert.deepEqual(ruleOf({ ruleOk: true, ruleReasons: '' }), { ok: true, reasons: [] })
assert.equal(ruleOf({}), null)
assert.deepEqual(linkedData({ lookup_1_x: 'khong_dang_ky:a=b' }, {}, sources), [])
```

- [ ] **Step 2: Chạy, thấy FAIL.**
- [ ] **Step 3: Viết `linked.js`**: số dùng `new Intl.NumberFormat('vi-VN').format`; đúng/sai → `Có`/`Không` (cả chuỗi `'true'`); chuỗi rỗng hoặc vắng → `—`; view chưa đăng ký thì bỏ qua; `ruleOk` nhận cả `true`/`'true'`; `ruleReasons` tách theo `'; '`.
- [ ] **Step 4: Chạy, thấy PASS.**
- [ ] **Step 5: Commit** `feat(app): describe looked-up department data with its source labels`

---

### Task 5: Số liệu Tổng quan (`server/overview.js`)

**Files:**
- Create: `app/server/overview.js`, `app/server/overview.test.js`

**Interfaces:**
- Produces:
  - `DAYS = [7, 30, 90]`
  - `chooseView(roles, reviewerProcessCount) → 'admin'|'leader'|'reviewer'|'requester'` (`quan-tri-quy-trinh` → admin; `ban-giam-doc` → leader; `reviewerProcessCount > 0` → reviewer; còn lại requester).
  - `periodBounds(now: Date, days) → { from: Date, prevFrom: Date, to: Date }` (`to = now`, `from = now − days`, `prevFrom = now − 2·days`).
  - `vnDay(isoOrDate) → 'YYYY-MM-DD'` theo `Asia/Ho_Chi_Minh`.
  - `summarize(input) → Overview` với `input`:

```
{ view, username, roles, days, now: Date, limited: boolean,
  processes: [{ key, name }],                         // phạm vi; requester: []
  instances: [{ id, processKey, startTime, endTime|null, endActivityId|null, initiator, title, aiVerdict,
                trail: [{ step, by, byName?, group, at, decision }], revisions: [{ at }] }],
  tasks:     [{ id, processKey, aiVerdict, review: boolean, createTime }],   // việc đang mở trong phạm vi (requester/reviewer: của mình)
  documents: [{ id, process_key, issuer_group, holder_id, issued_at, status, doc_type_label }],
  docEvents: [{ document_id, kind: 'cap'|'thu-hoi', at }],
  quotas:    [{ don_vi, han_muc, da_duyet, con_lai }] | null,
  progress:  [{ processInstanceId, title, process, current, at, of }] | null }
```

  Định nghĩa: "trong kỳ" = `from < t ≤ to`, "kỳ trước" = `prevFrom < t ≤ from`. Thẻ theo bảng ở Hợp đồng chung; định nghĩa từng số:
  - requester: `running` = instance không có `endTime`; `supplement` = task `!review`; `validDocs` = document `holder_id === username && status === 'hop-le'`; `finished` = instance có `endTime` trong kỳ.
  - reviewer: `waiting` = task `review`; note đếm task `review` có `createTime` < `now − 72h`; `quick` = task `review && aiVerdict === 'hop-le'`; `handled` = dòng trail `by === username` có `at` trong kỳ; `issued` = document `issuer_group ∈ roles`, `issued_at` trong kỳ.
  - leader/admin: `running` = instance không có `endTime`; `stale` = task `review` có `createTime` < `now − 72h`; `finished` = instance kết thúc trong kỳ; `issued` = document `process_key ∈ processes`, `issued_at` trong kỳ.
  - `trend = { prev, pct: prev > 0 ? Math.round((cur − prev) / prev · 100) : null }`; `limited` ⇒ mọi `trend = null`.
  - `chart`: reviewer → `lines`, `labels` = `days` ngày Việt Nam liên tiếp kết thúc ở `vnDay(now)`; `incoming` = instance bắt đầu ngày đó; `handled` = dòng trail của mình ngày đó. leader/admin → `bars` theo quy trình: `approved`/`rejected` = kết thúc trong kỳ ở `end-approved`/`end-rejected`, `running` = đang chạy; sắp theo tổng giảm dần. requester → `null`.
  - `table` (không cho requester): theo quy trình `running`, `approved`, `rejected` như trên; `avgHours` = trung bình giờ (1 chữ số thập phân) của instance kết thúc trong kỳ, không có → `null`; `aiWarnRate` = `Math.round(100 · số bắt đầu trong kỳ có aiVerdict ∈ {can-luu-y, khong-du-dieu-kien} / số bắt đầu trong kỳ)`, mẫu 0 → `null`.
  - `quotas`: leader → `{ unit: nhãn của don_vi, used: da_duyet, limit: han_muc, left: con_lai }` (nhãn theo `gia_tri` của cột `don_vi` của `dinh_muc_con_lai` trong `api.nguon_du_lieu`, input `unitLabels`; mã chưa có nhãn hiện nguyên mã); khác → `null`.
  - `progress`: requester → `input.progress`; khác → `null`.
  - `activity` (≤ 8, mới nhất trước; tên người = `byName || by`, như `trailLine` của `overview.js`; động từ `duyet` "đã duyệt", `tu-choi` "đã từ chối", `bo-sung` "yêu cầu bổ sung"):
    - requester: `Bạn gửi "<title>"` (startTime); `<step>: <tên> <động từ>` (trail); `Bạn bổ sung "<title>"` (revisions); `"<title>" đã kết thúc` (endTime).
    - khác: `<tên> <động từ> "<title>"` (trail của instance trong phạm vi); `Đã cấp văn bản "<doc_type_label>"` / `Đã thu hồi văn bản "<doc_type_label>"` (docEvents của documents đã truyền vào; không có nhãn thì `Đã cấp văn bản` / `Đã thu hồi văn bản`).

- [ ] **Step 1: Test** (`now = new Date('2026-10-31T12:00:00Z')`, dựng instance/task bằng hàm nhỏ trong test):
  - `vnDay('2026-10-30T23:30:00Z') === '2026-10-31'`; `periodBounds(now, 7).from.toISOString() === '2026-10-24T12:00:00.000Z'`.
  - `chooseView(['quan-tri-quy-trinh','ctsv'], 3) === 'admin'`, `(['ban-giam-doc'], 0) === 'leader'`, `(['tp-hcth'], 1) === 'reviewer'`, `(['sinh-vien'], 0) === 'requester'`.
  - Mảng rỗng mọi góc nhìn: mọi `value === 0`, mọi `trend.pct === null`, `table` các `avgHours/aiWarnRate === null`, không có `NaN` (kiểm bằng `JSON.stringify` không chứa `null` ở `value` và không chứa `NaN`).
  - reviewer: hai dòng trail của mình trong kỳ, một ở kỳ trước → `handled.value === 2`, `trend = { prev: 1, pct: 100 }`; task `createTime` 4 ngày trước → note `"1 việc quá 3 ngày"`; `chart.labels.length === 30` với `days=30`, nhãn cuối `'2026-10-31'`.
  - leader: instance kết thúc `end-approved` trong kỳ sau 10 giờ và một `end-rejected` sau 20 giờ → `table[0]` `{ approved: 1, rejected: 1, avgHours: 15 }`; `aiWarnRate` 50 khi 1/2 có `can-luu-y`; `quotas[0]` đổi tên trường đúng.
  - `limited: true` → mọi `trend === null`.
  - `activity` tối đa 8, sắp mới nhất trước, dùng `byName` khi có.
- [ ] **Step 2: Chạy, thấy FAIL.**
- [ ] **Step 3: Viết `overview.js`** (thuần, không gọi mạng).
- [ ] **Step 4: Chạy, thấy PASS.**
- [ ] **Step 5: Commit** `feat(app): role-based overview figures computed from process history`

---

### Task 6: Quyền quản lý quy trình (`server/ownership.js`)

**Files:**
- Create: `app/server/ownership.js`, `app/server/ownership.test.js`

**Interfaces:**
- Produces: `ADMIN_ROLE = 'quan-tri-quy-trinh'`; `manages(roles, managers) → boolean`; `uploadRefusal({ roles, key, deployedManagers: string[] | null, uploadedManagers: string[], label = (g) => g }) → string | null`.

- [ ] **Step 1: Test**

```js
assert.equal(manages(['quan-tri-quy-trinh', 'ctsv'], ['ctsv']), true)
assert.equal(manages(['quan-tri-quy-trinh'], ['ctsv']), false)
assert.equal(manages(['quan-tri-quy-trinh'], []), true)            // undeclared: any admin (older BPMN)
assert.equal(manages(['ctsv'], ['ctsv']), false)                   // not an admin
const label = (g) => ({ ctsv: 'Cán bộ Công tác sinh viên' }[g] ?? g)
assert.equal(uploadRefusal({ roles: ['quan-tri-quy-trinh', 'phong-dao-tao'], key: 'xac-nhan-sinh-vien', deployedManagers: ['ctsv'], uploadedManagers: ['phong-dao-tao'], label }),
  'Quy trình xac-nhan-sinh-vien do nhóm Cán bộ Công tác sinh viên quản lý')
assert.equal(uploadRefusal({ roles: ['quan-tri-quy-trinh', 'ctsv'], key: 'xac-nhan-sinh-vien', deployedManagers: ['ctsv'], uploadedManagers: ['phong-dao-tao'] }), null) // owner may hand it over
assert.equal(uploadRefusal({ roles: ['quan-tri-quy-trinh', 'ctsv'], key: 'moi', deployedManagers: null, uploadedManagers: ['ban-giam-doc'], label }),
  'Quy trình mới chỉ được giao cho nhóm bạn thuộc về (ban-giam-doc)')
assert.equal(uploadRefusal({ roles: ['quan-tri-quy-trinh', 'ctsv'], key: 'moi', deployedManagers: null, uploadedManagers: [] }), null)
assert.equal(uploadRefusal({ roles: ['quan-tri-quy-trinh', 'ctsv'], key: 'moi', deployedManagers: null, uploadedManagers: ['ctsv', 'ban-giam-doc'] }), null)
```

- [ ] **Step 2: Chạy, thấy FAIL.** **Step 3: Viết.** **Step 4: Chạy, thấy PASS.**
- [ ] **Step 5: Commit** `feat(app): process managers and who may upload a new version`

---

### Task 7: Bộ điều hướng hash và bộ lọc hộp việc (web, hàm thuần)

**Files:**
- Create: `app/web/src/router.js`, `app/web/src/router.test.js`, `app/web/src/inbox.js`, `app/web/src/inbox.test.js`

**Interfaces:**
- Produces:
  - `ROUTES = { overview: 'tong-quan', catalog: 'quy-trinh', start: 'quy-trinh/:key', mine: 'de-nghi', track: 'de-nghi/:id', tasks: 'viec', task: 'viec/:id', docs: 'van-ban', insights: 'vuong-mac', admin: 'quan-ly' }`
  - `parseRoute(hash) → { name, params, query }`; `routeOf(name, params = {}, query = {}) → string`.
  - `AI_FILTERS = [['', 'Tất cả'], ['hop-le', 'Hợp lệ'], ['can-luu-y', 'Cần lưu ý'], ['khong-du-dieu-kien', 'Không đủ điều kiện'], ['khong-kha-dung', 'AI không khả dụng']]`
  - `filterTasks(tasks, { process = '', ai = '' } = {}) → tasks`; `processCounts(tasks) → [{ key, name, count }]` (sắp theo `name`, `localeCompare(…, 'vi')`).

- [ ] **Step 1: Test**

```js
assert.deepEqual(parseRoute('#/viec?quy-trinh=duyet-to-trinh&ai=hop-le'), { name: 'tasks', params: {}, query: { 'quy-trinh': 'duyet-to-trinh', ai: 'hop-le' } })
assert.deepEqual(parseRoute('#/viec/abc%2F1'), { name: 'task', params: { id: 'abc/1' }, query: {} })
assert.deepEqual(parseRoute('#/de-nghi/pi-1'), { name: 'track', params: { id: 'pi-1' }, query: {} })
assert.deepEqual(parseRoute(''), { name: 'overview', params: {}, query: {} })
assert.deepEqual(parseRoute('#/khong-co'), { name: 'overview', params: {}, query: {} })
assert.equal(routeOf('task', { id: 'abc/1' }), '#/viec/abc%2F1')
assert.equal(routeOf('tasks', {}, { 'quy-trinh': 'x', ai: '' }), '#/viec?quy-trinh=x')
for (const h of ['#/tong-quan', '#/quy-trinh/duyet-de-cuong', '#/viec?ai=can-luu-y']) assert.equal(routeOf(...Object.values(parseRoute(h))), h)
const tasks = [{ id: 1, processKey: 'a', process: 'Bê', aiVerdict: 'hop-le' }, { id: 2, processKey: 'b', process: 'An', aiVerdict: 'can-luu-y' }, { id: 3, processKey: 'a', process: 'Bê' }]
assert.deepEqual(filterTasks(tasks, { process: 'a' }).map((t) => t.id), [1, 3])
assert.deepEqual(filterTasks(tasks, { ai: 'hop-le' }).map((t) => t.id), [1])
assert.deepEqual(filterTasks(tasks).map((t) => t.id), [1, 2, 3])
assert.deepEqual(processCounts(tasks), [{ key: 'b', name: 'An', count: 1 }, { key: 'a', name: 'Bê', count: 2 }])
```

- [ ] **Step 2: Chạy, thấy FAIL.** **Step 3: Viết** (không phụ thuộc DOM hay Vue). **Step 4: Chạy, thấy PASS.**
- [ ] **Step 5: Commit** `feat(web): hash routes and inbox filters`

---

### Task 8: Component mới (thẻ số có xu hướng, biểu đồ, thanh tiến trình)

**Files:**
- Modify: `app/web/src/ui/UiStatCard.vue`, `app/web/dev/Gallery.vue`
- Create: `app/web/src/ui/UiLineChart.vue`, `app/web/src/ui/UiBarList.vue`, `app/web/src/ui/UiStepper.vue`

**Interfaces:**
- Produces:
  - `UiStatCard` thêm prop `trend: { pct: number|null, prev: number } | null` và `compareLabel = 'so với kỳ trước'`. `pct > 0`: nhãn pill `bg-green-tint text-green` "↗ {pct}%"; `pct < 0`: `bg-red-tint text-red-deep` "↘ {|pct|}%"; `pct === 0`: `bg-paper text-steel` "0%"; theo sau chữ `compareLabel` (`text-micro text-fog`). `pct === null`: dòng "Kỳ trước: {prev}". `trend` null: không hiện gì (giữ `note` như cũ).
  - `UiLineChart` props `labels: string[]` (YYYY-MM-DD), `series: [{ id, label, values: number[] }]` (tối đa 2; nét thứ nhất `stroke-blue` có vùng tô `fill-blue-tint`, nét thứ hai `stroke-green`), `ariaLabel: string`. SVG `viewBox="0 0 760 240"`, `preserveAspectRatio="none"`, lưới ngang 4 đường `stroke-ash`; trục X hiện tối đa 6 nhãn `dd/mm`; chú giải phía trên có tổng của mỗi nét; tất cả bằng 0 → câu "Chưa có dữ liệu trong kỳ" thay biểu đồ; `<svg role="img" :aria-label>` và một `<table class="sr-only">` liệt kê từng ngày.
  - `UiBarList` props `rows: [{ key, label, segments: [{ value, tone: 'good'|'bad'|'wait'|'info', label }] }]`, `empty: string`. Mỗi dòng: nhãn + tổng; thanh xếp chồng cao 8px, bo `rounded-pill`, độ dài tỉ lệ với dòng lớn nhất (style `width: <n>%` là dữ liệu, được phép); màu đặc `bg-green`/`bg-red`/`bg-amber`/`bg-blue`; chú giải màu dưới cùng; mỗi đoạn có `title` "<label>: <value>".
  - `UiStepper` props `steps: Step[]`. Từ `md` trở lên xếp ngang, dưới `md` xếp dọc; mỗi bước là `<li>` trong `<ol>`, bước `current` có `aria-current="step"`; chấm tròn `size-7`: `done` `bg-green-tint text-green` "✓", `current` `bg-blue text-canvas`, `next` viền `border-ash`, `maybe` viền đứt `border-dashed border-smoke`; dưới tên bước: `done` → "<byName || by> · dd/mm HH:MM" và nhãn quyết định (`duyet` "Đã duyệt", `tu-choi` "Từ chối", `bo-sung` "Yêu cầu bổ sung"); `current` → "Đang chờ"; `maybe` → "Nếu cần"; chữ trạng thái cho trình đọc màn hình (`sr-only`).

- [ ] **Step 1: Viết các component** theo Interfaces.
- [ ] **Step 2: Thêm vào `Gallery.vue`**: thẻ có `trend` dương/âm/0/`pct: null`; biểu đồ 30 ngày có dữ liệu và một biểu đồ toàn 0; danh sách cột 3 dòng; thanh tiến trình với 5 trạng thái (một bước `done` hai lần).
- [ ] **Step 3: Kiểm tra**: `cd app && npm test && npm run build`; chạy `npx vite --mode mock --port 5180` rồi chụp `http://localhost:5180/dev/gallery.html` ở 1440 và 390px bằng Playwright (script đặt trong `/tmp`); trang không cuộn ngang; xem ảnh.
- [ ] **Step 4: Commit** `feat(web): trend on stat cards, line chart, bar list and stepper components`

---

### Task 9: Dữ liệu giả cho các API mới

**Files:**
- Modify: `app/web/dev/fixtures.js`, `app/web/dev/api.mock.js`

**Interfaces:**
- Consumes: Hợp đồng chung (hình dạng API, thẻ, tài khoản).
- Produces: chế độ mock trả đúng hình dạng mọi API mới cho 6 giá trị `?as=`, kèm `?empty=1`.

- [ ] **Step 1: `USERS`** thêm `qtdt`, `lead`, `tp` theo bảng tài khoản (họ tên: "Quản trị Đào tạo", "Nguyễn Hiệu Trưởng", "Phạm Trưởng Phòng").
- [ ] **Step 2: Dữ liệu**:
  - `roles()` 11 dòng như Task 1.
  - `processes` thêm `description`, `department`, `starters`, `steps`, `document` cho ba quy trình (theo Task 2 và kết quả `planSteps` từ đầu ở Task 3; `document`: "Giấy xác nhận sinh viên", "Phiếu ban hành đề cương học phần", "Phiếu phê duyệt tờ trình") và thêm một quy trình thứ tư `de-nghi-khac` không có `department` (nhóm "Khác").
  - Mỗi task trong `tasks()` có `processKey`, `process`; người `tp` có 3 việc `tpReview` của "Duyệt tờ trình"; người `qtdt` có 2 việc `pdtReview`.
  - `taskDetail(id)` thêm `linked` (một thẻ "Phòng Đào tạo · Hồ sơ sinh viên" tìm thấy, một thẻ "Sổ văn bản · Giấy xác nhận còn hiệu lực trong học kỳ") và `rule: { ok: false, reasons: ['Đã dùng hết 1 giấy vay vốn trong học kỳ'] }`; việc `task-supp` có `linked: []`, `rule: null`.
  - `timeline(pid)` cho từng đề nghị của `sv`: một hồ sơ đang ở CTSV sau một lượt bổ sung, một đã cấp, một bị từ chối, một tờ trình ở Trưởng phòng có bước Ban Giám đốc `maybe`.
  - `overview(view, days)` cho bốn góc nhìn, đủ trường của `Overview`; số theo kỳ nhân với `days / 30`; một thẻ có `trend: { prev: 0, pct: null }`; `lines` có `labels` đúng `days` ngày; leader có `quotas` 3 đơn vị; `?empty=1` → mọi số 0, `chart` của reviewer toàn 0, `activity: []`.
  - `adminProcesses` có `managers`; `qtdt` chỉ thấy `duyet-de-cuong`.
- [ ] **Step 3: `api.mock.js`**: thêm route `/roles`, `/overview?days=` (400 với days lạ: ném `Error('Khoảng thời gian không hợp lệ')`), `/requests/<id>/timeline` (id lạ → `Error('Không tìm thấy hồ sơ')`; `?as=` khác `sv` → `Error('Bạn không có quyền xem hồ sơ này')`), `/tasks` và `/tasks/:id` mới; tải gói ở `/admin/processes` bởi `qtdt` với tệp tên bắt đầu `xac-nhan-sinh-vien` → `Error('Quy trình xac-nhan-sinh-vien do nhóm Cán bộ Công tác sinh viên quản lý')`. Góc nhìn chọn như `chooseView`: `admin`/`qtdt` → admin, `lead` → leader, `ctsv`/`tp` → reviewer, `sv` → requester.
- [ ] **Step 4: Kiểm tra**: `cd app && npm test && npm run build` (dữ liệu giả không vào `dist/`: `! grep -rl "Phạm Trưởng Phòng" dist/`); chạy `npx vite --mode mock --port 5186` và gọi thử bằng Playwright (`page.evaluate(() => import('/dev/api.mock.js').then((m) => m.api('/overview?days=7')))` với `?as=lead`) để chắc hình dạng đúng.
- [ ] **Step 5: Commit** `chore(web): sample data for the overview, timeline, linked data and process ownership`

---

### Task 10: BFF — vai trò, danh mục, hộp việc, dữ liệu liên thông, theo dõi hồ sơ

**Files:**
- Modify: `app/server/index.js`, `app/server/documents.js`, `app/server/workflow.test.js`

**Interfaces:**
- Consumes: Task 1 (`/data/vai_tro`), Task 2 (`processMeta`), Task 3 (`flowGraph`, `planSteps`, `progressOf`), Task 4 (`linkedData`, `ruleOf`).
- Produces: `GET /api/roles`, `GET /api/processes` mới, `GET /api/tasks` mới, `GET /api/tasks/:id` mới, `GET /api/requests/:pid/timeline`, `template_label` ở `/public/verify/:id`, `TEMPLATE_LABEL` exported từ `server/documents.js`, trail mới có `byName`.

- [ ] **Step 1: Test** trong `workflow.test.js` (dùng `fixture()` sẵn có, giả lập `gw` theo đường dẫn như các test hiện có):
  - `GET /api/tasks/t1` (việc duyệt) trả `linked` có thẻ `students` và `rule` từ `ruleOk/ruleReasons`; việc bổ sung (`assignee === initiator`) trả `linked: []`, `rule: null`.
  - `GET /api/requests/p1/timeline` của người khởi tạo trả `steps` (bước `ctsvReview` `current`) và `progress: { at: 1, of: 2 }`; người khác → 403.
  - `GET /api/processes` trả `description`, `department`, `managers` không lộ ra, `steps` có `ctsvReview`, `document: 'Giấy xác nhận sinh viên'`.
  - Hoàn tất một việc duyệt ghi dòng trail có `byName` bằng `name` của người dùng (thêm `name` vào `state.user` của fixture).
  - `/public/verify/:id` có `template_label`.
- [ ] **Step 2: Chạy, thấy FAIL.**
- [ ] **Step 3: Sửa `index.js`**:
  - `verifyUser` mang `name` từ token (`payload.name ?? payload.preferred_username`) vào `req.user`; `completeTask` thêm `byName: user.name` vào dòng trail.
  - `/api/roles`: `gw(svc, '/data/vai_tro?order=ma')`.
  - `/api/processes`: với mỗi định nghĩa khởi tạo được, đọc `resourcedata` một lần → `processMeta(dataObjects(doc))`, `starters` = nhóm `candidate` của identitylinks, `steps = planSteps(flowGraph(doc)).filter(s => s.state !== 'current').map(({ id, name, state }) => ({ id, name, state }))`, `document = TEMPLATE_LABEL[objects.documentTemplate] ?? null`.
  - `/api/tasks`: `processKey = processDefinitionId.split(':')[0]`; `process` = tên định nghĩa mới nhất của khóa đó (một lần gọi `repository/process-definitions?latest=true&size=100`).
  - `/api/tasks/:id`: khi `isReview(form)`: `linked = linkedData(objects, v, await loadSources(gw, svc))`, `rule = ruleOf(v)`; không thì `[]`/`null`. `objects` từ `resourcedata` của `pi.processDefinitionId`.
  - `/api/requests/:pid/timeline`: kiểm `initiator === req.user.username` (403 `Bạn không có quyền xem hồ sơ này`); ghép `hist` (`history/historic-process-instances/:pid`), biến (`history/historic-variable-instances`), việc đang mở (`runtime/tasks?processInstanceId`), đồ thị từ `resourcedata` của `hist.processDefinitionId` → `planSteps(graph, { trail, current: task?.taskDefinitionKey, ended: !!hist.endTime, approved: hist.endActivityId === 'end-approved' })`; `progress = progressOf(steps)`; `events`: "Gửi đề nghị" (startTime), "Bổ sung hồ sơ" (mỗi revision), "<step>: <byName || by> <động từ>" (`trailLine`) (mỗi dòng trail, như Task 5), "Đã cấp văn bản" (khi `documentId` có, at = `endTime`), sắp theo thời gian tăng dần; `status`/`done`/`taskId` như `/api/requests`.
  - `documents.js`: `export const TEMPLATE_LABEL` (spec §9.5); `/public/verify/:id` thêm `template_label: TEMPLATE_LABEL[doc.template] ?? null`.
- [ ] **Step 4: Chạy `npm test`, thấy PASS.**
- [ ] **Step 5: Commit** `feat(app): catalog details, inbox process names, linked data and request timelines in the BFF`

---

### Task 11: BFF — Tổng quan và quyền quản lý quy trình

**Files:**
- Modify: `app/server/index.js`, `app/server/workflow.test.js`

**Interfaces:**
- Consumes: Task 2 (`processMeta`), Task 3 (`planSteps`, `progressOf` cho tiến độ của người gửi), Task 5 (`summarize`, `chooseView`, `periodBounds`, `DAYS`), Task 6 (`manages`, `uploadRefusal`), Task 10 (trail có `byName`, `TEMPLATE_LABEL`).
- Produces: `GET /api/overview?days=`, `GET /api/admin/processes` lọc theo quyền và có `managers`, `POST /api/admin/processes` từ chối theo `uploadRefusal`.

- [ ] **Step 1: Test** trong `workflow.test.js`:
  - `days=15` → 400.
  - `quan-tri-quy-trinh, phong-dao-tao` gọi `GET /api/admin/processes` chỉ nhận `duyet-de-cuong` (gw giả trả ba định nghĩa có `quanLyNhom` khác nhau).
  - tải BPMN `xac-nhan-sinh-vien` bởi `quan-tri-quy-trinh, phong-dao-tao` → 403 với thông báo của `uploadRefusal`; `deployPackage` không được gọi.
  - người duyệt `tp-hcth` (không nhóm cố định) chỉ nhận số liệu của hồ sơ có `approvers` chứa mình hoặc đang chờ mình: gw giả trả 2 instance tờ trình, một có `approvers=,tp.hcth,`, một không → `table[0].running` đếm 1.
  - người gửi nhận `view: 'requester'`, `progress` từ `progressOf`.
- [ ] **Step 2: Chạy, thấy FAIL.**
- [ ] **Step 3: Sửa `index.js`**:
  - Phạm vi: định nghĩa mới nhất → `processMeta`; admin: `manages`; leader: tất cả; reviewer: hợp của nhóm duyệt cố định (`reviewGroups`) chứa vai trò của mình (toàn quy trình) và các khóa của việc đang chờ mình / hồ sơ có `approvers` chứa mình (chỉ các hồ sơ đó, spec §9.2); requester: hồ sơ của mình (dùng lại phần dựng của `/api/requests`).
  - Instance mỗi quy trình: `POST /workflow/query/historic-process-instances` ba lần, mỗi lần `size: 1000`, `includeProcessVariables: true`, `processDefinitionKey`: (a) `startedAfter: prevFrom`, (b) `finishedAfter: prevFrom`, (c) `finished: false`; gộp theo `id`; `limited` khi `total > 1000` ở bất kỳ lần nào. Biến → `{ title, aiVerdict, initiator, approvers, trail: parseTrail(approvalTrail), revisions: parseRevisions(revisionHistory) }`.
  - Việc mở: admin/leader `POST /workflow/query/tasks` `{ processDefinitionKey, includeProcessVariables: true, size: 1000 }` mỗi quy trình; reviewer/requester: như `/api/tasks`; `review = !(task.assignee && task.assignee === vars.initiator)`.
  - Văn bản: `gw(svc, '/data/documents?select=id,process_key,issuer_group,holder_id,issued_at,process_instance_id,doc_type,template&issued_at=gt.<prevFrom>')`, sự kiện `'/data/document_events?select=document_id,kind,at&at=gt.<prevFrom>'`; lọc theo phạm vi; `doc_type_label` qua `docLabels/labelOf` sẵn có; `status` cho requester lấy từ `/data/document_list` bằng token người dùng.
  - `quotas`: leader `gw(svc, '/data/dinh_muc_con_lai')`.
  - `GET /api/admin/processes`: lọc bằng `manages`, thêm `managers`.
  - `POST /api/admin/processes`: trước `deployPackage`, đọc `process id` và `quanLyNhom` của tệp BPMN tải lên, `quanLyNhom` của phiên bản đang triển khai (nếu khóa đã có), nhãn từ `/data/vai_tro`; `uploadRefusal(...)` khác null → 403.
- [ ] **Step 4: Chạy `npm test`, thấy PASS.**
- [ ] **Step 5: Commit** `feat(app): role-based overview and process ownership in the BFF`

---

### Task 12: Điều hướng hash, thanh bên "Quy trình", màn hình rỗng

**Files:**
- Modify: `app/web/src/App.vue`, `app/web/src/run.js`, `app/web/src/layout/nav.js`, `app/web/src/layout/nav.test.js`, `app/web/src/layout/Sidebar.vue`, `app/web/src/layout/AppShell.vue`, `app/web/src/screens/NewRequest.vue`, `app/web/dev/shots.mjs`
- Create: `app/web/src/screens/Overview.vue`, `app/web/src/screens/RequestTrack.vue`, `app/web/src/screens/Catalog.vue` (mỗi tệp chỉ có tiêu đề "Đang làm" trong `UiPanel`; Task 13, 14, 17 viết nội dung)

**Interfaces:**
- Consumes: Task 7 (`parseRoute`, `routeOf`), Task 9 (mock `/roles`, `/processes` mới).
- Produces:
  - `run.js` thêm `NAVIGATE`, `ROUTE`.
  - `PAGES` thêm `overview: { title: 'Tổng quan', desc: 'Số liệu và việc nổi bật theo vai trò của bạn.', icon: '⌂' }`, `catalog: { title: 'Danh mục quy trình', desc: 'Các quy trình bạn được gửi, nhóm theo phòng ban.', icon: '▦' }`, `track: { title: 'Theo dõi hồ sơ', desc: 'Các bước đã qua, bước hiện tại và bước còn lại.', icon: '↗' }`; `tasks.title` đổi thành `Hộp việc`; mục `new` bỏ khỏi thanh bên (thay bằng nhóm "Quy trình").
  - `navGroups({ roles, taskCount, hasInsights, processes })` → nhóm "Không gian" (`overview`, `mine`, `tasks`, `docs`), nhóm "Quy trình" (mỗi quy trình `{ id: 'start:<key>', title: name, icon: '◦' }` + `{ id: 'catalog', title: 'Tất cả quy trình', icon: PAGES.catalog.icon }`; ẩn khi `processes` rỗng), nhóm "Quản lý" như cũ.
  - `crumbOf(route, extra?)` theo route mới (ví dụ `Hộp việc / Phòng CTSV duyệt`, `Quy trình / Duyệt đề cương học phần`).
  - Khối đơn vị dưới logo: dòng 1 "Trình duyệt số", dòng 2 nhãn `ten` của một vai trò người dùng có trong `/api/roles` (không tính vai trò dựng sẵn của Keycloak): ưu tiên vai trò có `phong_ban`, rồi theo thứ tự của `/api/roles` (không có nhãn → mã vai trò).

- [ ] **Step 1: Test** `nav.test.js` cập nhật theo `navGroups` mới (có/không có quy trình, id `start:<key>`), `crumbOf` mới.
- [ ] **Step 2: Chạy, thấy FAIL.** **Step 3: Viết.**
  - `App.vue`: `route = ref(parseRoute(location.hash))`, lắng nghe `hashchange`; `navigate(name, params, query)` đặt `location.hash = routeOf(...)`; ánh xạ route → màn hình (`start` → `NewRequest` với `processKey`, `task` → tải `/api/tasks/:id` khi id đổi, lỗi thì hiện lỗi chung và nút "Về hộp việc"); trang ngoài quyền (`admin` không có vai trò, `insights` khi `insightProcesses` rỗng sau lần tải đầu) → `location.replace('#/tong-quan')`; `document.title = '<tiêu đề> · DX-OS'`; giữ `KeepAlive` cho `NewRequest` và giữ ý kiến đang soạn khi bấm lại "Hộp việc" (Task trước đã có, đừng làm mất).
  - `NewRequest` nhận prop `processKey`: có thì chọn sẵn quy trình đó (không có trong danh sách → câu "Bạn không được gửi quy trình này" + nút về danh mục); "Quay lại" → `navigate('catalog')`.
  - Sau khi gửi đề nghị → `navigate('mine')`; sau khi xác nhận một việc → `navigate('tasks', {}, query cũ)`; mọi nút mở việc → `navigate('task', { id })`.
  - `shots.mjs`: hàm `go()` đổi sang mở đường dẫn (`page.goto(BASE + '/?as=…' + routeOf(...))`) cho phần chụp màn hình; giữ nguyên các kiểm tra hành vi đang có (cập nhật tên "Việc cần xử lý" → "Hộp việc").
- [ ] **Step 4: Kiểm tra**: `npm test && npm run build`; `node web/dev/shots.mjs` không `FAIL`; thử bằng Playwright: mở thẳng `#/viec`, `#/van-ban`; F5 giữ trang; Back quay lại trang trước; `#/quan-ly` với `?as=sv` về `#/tong-quan`.
- [ ] **Step 5: Commit** `feat(web): hash routes, process group in the sidebar and role label`

---

### Task 13: Màn Tổng quan

**Files:**
- Modify: `app/web/src/screens/Overview.vue`

**Interfaces:**
- Consumes: `Overview` từ `/api/overview?days=`; `UiStatCard` (trend), `UiLineChart`, `UiBarList`, `UiTable`, `UiPanel`, `UiBadge` (Task 8); `NAVIGATE` (Task 12); mock (Task 9).

- [ ] **Step 1: Viết màn hình** (spec §5.3):
  - Hàng tiêu đề có ô chọn khoảng thời gian (`7 ngày`, `30 ngày`, `90 ngày`; nhớ trong `sessionStorage`, bọc `try/catch`); đổi thì tải lại; `RELOAD` tải lại.
  - Lời chào "Chào buổi sáng/chiều/tối, <tên>" theo giờ máy, câu phụ "Số liệu <n> ngày gần nhất" (+ " · tính trên 1000 hồ sơ gần nhất" khi `limited`).
  - 4 `UiStatCard` (lưới 4 cột ≥ `lg`, 2 cột ≥ `sm`, 1 cột dưới) với `trend` và `compareLabel` "so với <n> ngày trước".
  - Lưới hai cột ≥ `lg` (2 : 1): trái là `UiLineChart` (reviewer), `UiBarList` (leader/admin; đoạn `approved` good "Đã duyệt", `rejected` bad "Từ chối", `running` info "Đang chạy"), hoặc bảng "Đề nghị đang chạy" (requester; cột Đề nghị, Bước hiện tại, Tiến độ "bước a/b", bấm dòng → `navigate('track', { id })`); phải là "Hoạt động gần đây" (thời gian tương đối bằng `Intl.RelativeTimeFormat('vi')`, rỗng → "Chưa có hoạt động").
  - `UiPanel` "Theo quy trình" với `UiTable` các cột của `table` (`avgHours` → "<n> giờ" hoặc "—", `aiWarnRate` → "<n>%" hoặc "—").
  - leader: `UiPanel` "Định mức theo đơn vị" với `UiBarList` (đoạn `used` wait "Đã dùng", `left` good "Còn lại"; tiền định dạng `vi-VN` + " đ").
- [ ] **Step 2: Kiểm tra** trên mock (cổng 5181): `?as=sv|ctsv|tp|lead|admin` và `?empty=1`, 1440/820/390px, không cuộn ngang, ảnh xem đúng; `npm test && npm run build`.
- [ ] **Step 3: Commit** `feat(web): role-based overview screen`

---

### Task 14: Màn Theo dõi hồ sơ

**Files:**
- Modify: `app/web/src/screens/RequestTrack.vue`, `app/web/src/screens/MyRequests.vue`

**Interfaces:**
- Consumes: `/api/requests/:pid/timeline`; `UiStepper`, `UiPanel`, `UiBadge`, `UiButton` (Task 8); `NAVIGATE`, `ROUTE` (Task 12).

- [ ] **Step 1: Viết** (spec §5.4): `UiPanel` tiêu đề là `title`, mô tả `process`, nhãn trạng thái (`toneOf('request', …)`), dòng "Bước a/b" khi có `progress`; `UiStepper`; danh sách `events` (thời gian `dd/mm/yyyy HH:MM`); nút "Bổ sung" (`taskId` có) → `navigate('task', { id: taskId })`, "Xem văn bản" (`documentId` có) → `navigate('docs')`; "Quay lại" → `navigate('mine')`; lỗi 403/không tìm thấy hiện qua lỗi chung.
- [ ] **Step 2: `MyRequests.vue`**: tiêu đề mỗi dòng thành nút liên kết (`UiButton variant="link"`) mở `#/de-nghi/<process_instance_id>`; nút hành động giữ như cũ.
- [ ] **Step 3: Kiểm tra** trên mock (cổng 5182) `?as=sv`: mở 4 hồ sơ mẫu, 1440/390px; bàn phím tới được nút; `npm test && npm run build`.
- [ ] **Step 4: Commit** `feat(web): request tracking with steps and history`

---

### Task 15: Màn duyệt — Dữ liệu liên thông

**Files:**
- Modify: `app/web/src/screens/TaskDetail.vue`

**Interfaces:**
- Consumes: `linked`, `rule` của `/api/tasks/:id`; `UiPanel`, `UiBadge`.

- [ ] **Step 1: Viết** (spec §5.5): ≥ `lg` lưới hai cột (`lg:grid-cols-3`, trái `lg:col-span-2`); cột phải `aside aria-label="Dữ liệu liên thông"`: thẻ "Kiểm tra theo luật" (`rule.ok` → `UiBadge good` "Đạt"; không → `UiBadge bad` "Không đạt" + danh sách lý do; `rule` null → không hiện), mỗi thẻ `linked` (tiêu đề "<department> · <source>", `found` false → "Không tìm thấy dữ liệu", có → `dl` hai cột nhãn/giá trị), ý kiến AI chuyển sang cột phải. Dưới `lg`, cột phải hiện trước biểu mẫu quyết định (dùng thứ tự `order-*` của Tailwind). Bước bổ sung (không `isReview`) giữ bố cục một cột.
- [ ] **Step 2: Kiểm tra** trên mock (cổng 5183): `?as=ctsv` mở một việc, `?as=sv` mở `task-supp` (không có cột phải); 1440/390px; `npm test && npm run build`.
- [ ] **Step 3: Commit** `feat(web): show linked department data and rule results on the review screen`

---

### Task 16: Hộp việc có bộ lọc

**Files:**
- Modify: `app/web/src/screens/Tasks.vue`

**Interfaces:**
- Consumes: `filterTasks`, `processCounts`, `AI_FILTERS` (Task 7); `ROUTE`, `NAVIGATE` (Task 12); `processKey`, `process` của `/api/tasks`.

- [ ] **Step 1: Viết** (spec §5.6): hàng lọc trong `UiPanel` "Việc đang chờ" (trên bảng): `select` quy trình ("Tất cả quy trình (N)", mỗi quy trình "<name> (count)") và `select` nhãn AI (`AI_FILTERS`), cả hai dùng `control`, có `label`; đổi thì `navigate('tasks', {}, { 'quy-trinh', ai })`; bảng dùng `filterTasks(tasks, route.query)`; thêm cột "Quy trình"; nút "Duyệt N hồ sơ hợp lệ" đếm và gửi chỉ các việc **đang hiện** có `aiVerdict === 'hop-le'`.
- [ ] **Step 2: Kiểm tra** trên mock (cổng 5184) `?as=ctsv`: lọc theo quy trình rồi duyệt hàng loạt chỉ gửi các id đang hiện (đọc log `[mock] POST /tasks/batch` và kiểm body bằng `page.on('console')`); F5 giữ bộ lọc; 1440/390px; `npm test && npm run build`.
- [ ] **Step 3: Commit** `feat(web): inbox filters by process and AI label`

---

### Task 17: Danh mục quy trình, trang kiểm chứng, lỗi quyền ở Quản lý quy trình

**Files:**
- Modify: `app/web/src/screens/Catalog.vue`, `app/web/src/screens/Admin.vue`, `app/web/verify.html`, `app/web/src/verify.js`

**Interfaces:**
- Consumes: `/api/processes` mới, `/api/roles`, `/api/admin/processes` mới, `template_label`; `NAVIGATE`.

- [ ] **Step 1: Danh mục** (spec §5.7): nhóm theo `department` (rỗng → "Khác", nhóm "Khác" cuối), mỗi nhóm một tiêu đề `text-title`; thẻ: ô chữ cái đầu như danh mục cũ, tên, `description`, "Ai được gửi: <nhãn vai trò, phân cách bằng dấu phẩy>", "Các bước: <tên bước> → … (bước `maybe` thêm "(nếu cần)")", "Văn bản: <document ?? 'Không cấp văn bản'>", nút `primary sm` "Gửi đề nghị" → `navigate('start', { key })`.
- [ ] **Step 2: Quản lý quy trình**: bảng thêm cột "Nhóm quản lý" (nhãn vai trò; rỗng → "Mọi quản trị"); lỗi 403 khi tải lên hiện như lỗi chung (đã có) — kiểm tra thông báo đọc được.
- [ ] **Step 3: Trang kiểm chứng**: `h1` đổi thành "Kiểm tra văn bản"; ngay dưới khối trạng thái hiện `template_label` (`text-title font-semibold`), chỉ khi có.
- [ ] **Step 4: Kiểm tra** trên mock (cổng 5185): `?as=sv` danh mục 4 quy trình với nhóm "Khác"; `?as=qtdt` Quản lý chỉ thấy đề cương, tải tệp `xac-nhan-sinh-vien.bpmn20.xml` hiện lỗi quyền; trang kiểm chứng 4 trạng thái; `npm test && npm run build`.
- [ ] **Step 5: Commit** `feat(web): process catalog by office, ownership on the admin page, document type on verification`

---

### Task 18: Kiểm tra giao diện tổng hợp, E2E, tài liệu

**Files:**
- Modify: `app/web/dev/shots.mjs`, `scripts/e2e.sh`, `README.md`, `CHANGELOG.md`, `docs/guides/them-quy-trinh.md`, `docs/architecture.md`, `docs/design/he-thong-giao-dien.md`, `docs/superpowers/specs/2026-10-30-nang-cap-da-quy-trinh-design.md`

- [ ] **Step 1: `shots.mjs`**: thêm màn `overview`, `catalog`, `track` vào danh sách chụp; thêm `lead`, `tp`, `qtdt` vào vòng chụp; kiểm tra hành vi mới (mỗi kiểm tra in `OK`/`FAIL`):
  - mở thẳng `#/viec?quy-trinh=duyet-to-trinh` (`?as=tp`) thấy đúng 3 việc; F5 giữ bộ lọc;
  - duyệt hàng loạt khi đang lọc chỉ gửi id đang hiện;
  - Back sau khi xác nhận một việc quay về `#/viec` với bộ lọc cũ;
  - `#/quan-ly` với `?as=sv` về `#/tong-quan`; `#/khong-co` về `#/tong-quan`;
  - thanh bên `?as=sv` có nhóm "Quy trình" 4 mục + "Tất cả quy trình"; `?as=ctsv` không có nhóm đó;
  - Tổng quan `?empty=1` của `ctsv` hiện "Chưa có dữ liệu trong kỳ";
  - các bề rộng 1440/820/390 không cuộn ngang ở mọi màn mới.
- [ ] **Step 2: Chạy** `node web/dev/shots.mjs` → không `FAIL`.
- [ ] **Step 3: `scripts/e2e.sh`** thêm khối theo kiểu sẵn có: `/api/overview?days=30` cho `2280600001` (requester), `canbo.ctsv` (reviewer), `bgd.hieutruong` (leader, có `quotas`), `qt.quytrinh` (admin); timeline của hồ sơ đã qua hai bước đề cương (`steps` có `tbmReview` `done`); `/api/tasks/:id` của việc `pdtReview` có `linked` chứa `"department":"Phòng Đào tạo"`; `qt.daotao` tải BPMN `xac-nhan-sinh-vien` nhận 403. Kiểm cú pháp `bash -n scripts/e2e.sh`.
- [ ] **Step 4: Tài liệu**:
  - README: tính năng mới (Tổng quan, theo dõi hồ sơ, dữ liệu liên thông, danh mục, quản lý theo nhóm), bảng tài khoản thêm `qt.daotao`, đoạn "Thêm vai trò" (thêm dòng vào `api.vai_tro`).
  - `them-quy-trinh.md`: `moTa`, `phongBan`, `quanLyNhom` và luật tải lên.
  - `architecture.md`: luồng số liệu Tổng quan (Flowable lịch sử + sổ văn bản → `overview.js`).
  - `he-thong-giao-dien.md`: `UiLineChart`, `UiBarList`, `UiStepper`, `trend` của `UiStatCard`.
  - Định hướng chung §7: bỏ câu "Giữ phong cách công văn…", ghi "Đã làm theo spec 2026-11-01; sơ đồ chỉ xem chuyển sang phần E".
  - CHANGELOG `[Unreleased]`: `Added` các tính năng; `Changed` "Việc cần xử lý" → "Hộp việc", trang kiểm chứng ghi loại văn bản, `qt.quytrinh` thêm vai trò `ctsv`.
- [ ] **Step 5: Kiểm tra** `reuse lint && cd app && npm test && npm run build`.
- [ ] **Step 6: Commit** `docs: overview, tracking, linked data and process ownership`

---

### Task 19: Cổng chất lượng

- [ ] **Step 1:** `reuse lint`, `cd app && npm test && npm run build`, `node web/dev/shots.mjs` — tất cả đạt.
- [ ] **Step 2:** Đối chiếu spec §2 mục tiêu 1–9 và §6 với mock, đánh dấu từng mục.
- [ ] **Step 3:** Ghi rõ: E2E (`scripts/e2e.sh`) và các tham số Flowable mới (spec §9.1) chưa chạy được trong môi trường này; cần chạy trên máy có Docker trước khi gộp nhánh.
- [ ] **Step 4:** Push `feat/da-quy-trinh`.

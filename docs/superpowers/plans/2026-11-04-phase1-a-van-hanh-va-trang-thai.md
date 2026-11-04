<!-- SPDX-License-Identifier: Apache-2.0 -->
# Phase 1-A: một lệnh dựng, một lệnh đặt lại demo, trang Trạng thái hệ thống — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người mới clone repo chạy `./scripts/up.sh` là có hệ thống demo kèm danh sách tài khoản; `./scripts/reset-demo.sh --yes` đưa máy demo về trạng thái sạch mà không tải lại model AI; người có vai trò `quan-tri-he-thong` mở trang **Trạng thái hệ thống** thấy sức khỏe 6 dịch vụ lõi đo trực tiếp.

**Lộ trình:** `docs/superpowers/plans/2026-11-04-00-lo-trinh-den-06-12.md`, mục K3 và K4.

**Tech Stack:** bash, Docker Compose v2.20+, Node 22 + Fastify 5, Vue 3 + Tailwind 4 (token trong `theme.css`), `node:test`.

---

## Quy tắc nhánh

- Điều kiện: PR **Gia cố Tầng 1** (`feat/gia-co-tang-1`) đã merge vào `dev`. Plan này cần các thứ Tầng 1 đã thêm: healthcheck, `up --wait`, cổng duy nhất `:9080`, `PUBLIC_URL`, route `/healthz`, và vai trò `admin` không còn đặc quyền trong code.
- Nhánh `feat/van-hanh-trang-thai` tạo từ `dev`, PR vào `dev`. Mỗi task một commit (Conventional Commits).
- Không push, không merge, không rebase, không force, không `git reset --hard`. Commit chỉ `git add` từng đường dẫn, cấm `git add -A` / `git add .` / `git commit -a`.
- README và CHANGELOG mô tả thay đổi này đi cùng PR code.

## Bối cảnh

- `app/sql/migrate.sh` chạy theo lớp: `app/sql/*.sql` (nền), `app/sql/demo/` (khi `DEMO_DATA` khác `false`), `app/sql/to-chuc/` (của tổ chức). Dữ liệu demo **chỉ đến từ lớp `demo`**. Đặt lại demo nghĩa là xóa volume dữ liệu rồi dựng lại, không cần script tự gieo dữ liệu.
- Volume: `pgdata` (PostgreSQL, gồm cả DB của Keycloak và Flowable), `jwks`, `s3data`, `ollama` (model AI khoảng 2,5 GB, **giữ lại**). Tên thật có tiền tố project: `dxos_` (`name: dxos` trong `docker-compose.yml`), trừ khi `.env` đặt `COMPOSE_PROJECT_NAME`.
- Realm Keycloak nằm trong `pgdata`: xóa `pgdata` thì lần dựng sau nhập lại realm từ `KEYCLOAK_REALM_FILE` (mặc định `realm-dxos.json`, bản sạch là `realm-sach.json`).
- `scripts/doctor.sh` thoát với mã 1 khi có mục hỏng. `scripts/init-env.sh` chỉ thêm giá trị còn thiếu vào `.env`.
- Quyền quản trị hệ thống: `SYSTEM_ADMIN = 'quan-tri-he-thong'` và `isSystemAdmin` trong `app/server/users.js`. Các trang Người dùng / Đơn vị / Vai trò đã dùng cách kiểm này. Tầng 1 đã gỡ `SUPER_ADMIN` khỏi `isSystemAdmin`. Nếu chưa gỡ thì dừng lại hỏi leader.
- Trang sẵn có cho sức khỏe **quy trình** (việc tự động bị kẹt, việc chờ lâu): `app/web/src/screens/admin-health.js` trên trang Quản lý quy trình. Trang mới là sức khỏe **dịch vụ**, hai thứ không trùng nhau.
- DXOS có `app/server/health.js` (đọc tham khảo: `git -C ../DXOS show demo/hop-nhat:app/server/health.js`). Lấy ý **chạy song song, mỗi kiểm tra có hạn giờ, chỉ trả các trường cho phép**. **Không** import `llm.js` như DXOS: ở CORE-DX `llm.js` là tệp đóng băng của bộ đánh giá AI. Kiểm AI bằng cách gọi thẳng `LLM_URL`.
- **FROZEN_FILES** (`app/eval/proposal.js:19-22`): không sửa. Không thêm dependency npm.
- Router: `app/web/src/router.js` (`ROUTES`). Thanh bên: `app/web/src/layout/nav.js` (`pages()`, `navGroups()`), chặn trang ở `App.vue` (`allowed`). Màn hình theo chuẩn `docs/design/he-thong-giao-dien.md`. Mock: `app/web/dev/api.mock.js` + `fixtures.js`. `web/dev/parity.test.js` bắt mock phải khớp BFF.

## Bản đồ tệp

| Tệp | Thay đổi | Task |
|---|---|---|
| `scripts/up.sh` (mới) | init-env → doctor → `up -d --build --wait` → in địa chỉ và tài khoản | 1 |
| `scripts/reset-demo.sh` (mới) | Xác nhận → `down` → xóa `pgdata`, `jwks`, `s3data` → `up.sh` | 1 |
| `app/server/scripts.test.js` (mới) | Kiểm tĩnh hai script: SPDX, LF, `set -euo pipefail`, chế độ thực thi trong git, không xóa volume `ollama` | 1 |
| `app/server/status.js` (mới) | Hàm thuần: danh sách kiểm tra, chạy song song có hạn giờ, lọc trường trả về | 2 |
| `app/server/status.test.js` (mới) | Test cho `status.js` và route | 2 |
| `app/server/index.js` | Đăng ký route `GET /api/admin/status` (chỉ `quan-tri-he-thong`) | 2 |
| `app/web/src/router.js`, `layout/nav.js`, `App.vue` | Route `system: 'he-thong'`, mục thanh bên "Trạng thái hệ thống", chặn trang | 3 |
| `app/web/src/screens/SystemStatus.vue` (mới) | Màn hình | 3 |
| `app/web/dev/api.mock.js`, `fixtures.js` | Dữ liệu mock của route mới | 3 |
| `scripts/e2e-ui.mjs`, `scripts/e2e.sh` | Mở trang mới; kiểm quyền 403 | 4 |
| `README.md`, `CHANGELOG.md`, `docs/DEVELOPMENT_SETUP.md`, `docs/demo-script.md` | Hướng dẫn `up.sh`, `reset-demo.sh`, trang mới | 4 |

---

### Task 0: Mốc ban đầu

- [ ] Tạo nhánh `feat/van-hanh-trang-thai` từ `dev`. Chạy `cd app && npm test && npm run build`, rồi `docker compose up -d --wait`, `./scripts/smoke.sh`. Ghi số pass/fail/skip vào báo cáo. Có lỗi thì dừng, báo leader.

### Task 1: `up.sh` và `reset-demo.sh`

**Files:** `scripts/up.sh`, `scripts/reset-demo.sh`, `app/server/scripts.test.js`.

- [ ] **Step 1: Test tĩnh (FAIL trước).** `app/server/scripts.test.js` theo mẫu `governance.test.js` (bỏ qua khi không có gốc repo). Với mỗi script:
  - dòng 2 là `# SPDX-License-Identifier: Apache-2.0`;
  - không có `\r`;
  - có `set -euo pipefail`;
  - `git ls-files -s <tệp>` cho chế độ `100755`.

  Riêng `reset-demo.sh`: không chứa chuỗi `ollama` trong lệnh xóa volume; không có `down -v`.
- [ ] **Step 2: `scripts/up.sh`.**
  ```bash
  #!/usr/bin/env bash
  # SPDX-License-Identifier: Apache-2.0
  # One command from a fresh clone to a running demo: .env, host check, build, wait until healthy, then the addresses.
  set -euo pipefail
  cd "$(dirname "$0")/.."
  ./scripts/init-env.sh
  if [ "${SKIP_DOCTOR:-}" != 1 ]; then ./scripts/doctor.sh || { echo "Sửa các mục trên rồi chạy lại (bỏ qua: SKIP_DOCTOR=1)."; exit 1; }; fi
  set -a; . ./.env; set +a
  docker compose up -d --build --wait
  ```
  Sau đó in:
  - địa chỉ `${PUBLIC_URL:-http://localhost:9080}`;
  - dòng "Quản trị Keycloak (chỉ trên máy này): http://127.0.0.1:8081/auth/admin";
  - danh sách tài khoản đọc từ realm đang dùng: `jq -r '.users[] | select(.username | startswith("service-account") | not) | .username' "${KEYCLOAK_REALM_FILE:-./platform/keycloak/realm-dxos.json}"`. Không gõ tay danh sách: realm đổi thì danh sách đổi theo.
  - cách xem mật khẩu: `grep '^DEMO_USER_PASSWORD=' .env`. **Không in mật khẩu ra màn hình.**
- [ ] **Step 3: `scripts/reset-demo.sh`.**
  - Tham số `--yes`/`-y` bỏ qua hỏi; không có thì hỏi `[y/N]`.
  - `project=${COMPOSE_PROJECT_NAME:-dxos}` (đọc `.env` trước).
  - `docker compose down --remove-orphans`, rồi `docker volume rm -f "${project}_pgdata" "${project}_jwks" "${project}_s3data"`, rồi `./scripts/up.sh`.
  - Không xóa `${project}_ollama`. Không đụng `.env`.
  - Chú thích đầu tệp nói rõ: mọi hồ sơ, văn bản đã cấp, tài khoản thêm sau khi cài sẽ mất; realm được nạp lại từ tệp.
  - **Không** gieo dữ liệu bằng SQL hay curl gắn cứng tên hồ sơ (cách DXOS làm). Dữ liệu demo đến từ `app/sql/demo/`.
- [ ] **Step 4:** `git update-index --chmod=+x scripts/up.sh scripts/reset-demo.sh`. Chạy `npm test` → xanh.
- [ ] **Step 5: Thử thật.** `./scripts/reset-demo.sh --yes; echo $?` → `0`. Sau đó:
  - `docker volume ls` vẫn còn `dxos_ollama`;
  - `./scripts/smoke.sh` xanh;
  - đăng nhập `2280600001` thấy dữ liệu demo như lúc mới cài.

  Ghi thời gian chạy vào báo cáo.
- [ ] **Step 6: Commit** `feat(scripts): up.sh brings the stack up and lists the demo accounts; reset-demo.sh restores demo data, keeps the AI model`.

### Task 2: API `GET /api/admin/status`

**Files:** `app/server/status.js`, `app/server/status.test.js`, `app/server/index.js`.

Kết quả trả về (mỗi dịch vụ một dòng, theo thứ tự cố định):

```json
{ "checkedAt": "2026-11-10T08:00:00.000Z",
  "services": [
    { "id": "identity", "label": "Định danh (Keycloak)", "ok": true, "ms": 42 },
    { "id": "gateway", "label": "Cổng API (APISIX)", "ok": true, "ms": 8 },
    { "id": "data", "label": "Dữ liệu (PostgreSQL + PostgREST)", "ok": true, "ms": 15 },
    { "id": "workflow", "label": "Quy trình (Flowable)", "ok": true, "ms": 60 },
    { "id": "storage", "label": "Lưu trữ tệp (SeaweedFS)", "ok": true, "ms": 11 },
    { "id": "ai", "label": "AI", "ok": false, "ms": 3000, "note": "Không phản hồi trong 3 giây" }
  ] }
```

| id | Cách kiểm (trong mạng Docker, không qua trình duyệt) | Đạt khi |
|---|---|---|
| `identity` | `GET ${KEYCLOAK_URL}/realms/dxos/.well-known/openid-configuration` | 200 |
| `gateway` | `GET ${GATEWAY_URL}/data/` **không** gửi token | 401: cổng chạy **và** còn chặn khi không có token. Trả 200 là hỏng nặng, `note` phải nói rõ |
| `data` | `gw(await bffToken(), '/data/')` | không ném lỗi |
| `workflow` | `gw(await bffToken(), '/workflow/management/engine')` | không ném lỗi; `note` = tên và phiên bản engine Flowable trả về |
| `storage` | `HEAD ${S3_URL}/` | status < 500 |
| `ai` | Nhà cung cấp theo `LLM_PROVIDER`. `ollama`: `GET ${LLM_URL}/models`, đạt khi danh sách có `LLM_MODEL`; chưa có thì `ok:false`, `note:"Đang tải model …"`. `anthropic`: **không gọi API trả phí**, chỉ báo `ok` theo việc có `ANTHROPIC_API_KEY`, `note:"Cấu hình có khóa, chưa gọi thử"` | như cột trái |

- [ ] **Step 1: Test (FAIL trước)**, trong `status.test.js`:
  - `runChecks` chạy song song: 6 kiểm tra mỗi cái 100 ms xong trong dưới 300 ms;
  - một kiểm tra treo bị cắt ở hạn giờ (tham số, mặc định 3000 ms), `ok:false`, `note` tiếng Việt;
  - một kiểm tra ném lỗi có URL/stack thì đầu ra **không** chứa URL, stack hay thông điệp gốc. Chỉ có `id`, `label`, `ok`, `ms`, `note`; `note` lấy từ danh sách câu cho phép;
  - `gateway` trả 200 thì `ok:false`;
  - route: không có token → 401; token không có `quan-tri-he-thong` → 403; có vai trò → 200 đúng 6 dòng đúng thứ tự;
  - gọi 2 lần trong 5 giây thì lần 2 dùng kết quả nhớ tạm (đếm số lần gọi gateway giả).
- [ ] **Step 2: `status.js`.** Các hàm thuần nhận `fetch`/`gw`/env qua tham số để test được. Hạn giờ dùng `AbortSignal.timeout`. Nhớ tạm 5 giây trong bộ nhớ tiến trình. Không import `llm.js`, `agent.js`, `screening.js`.
- [ ] **Step 3: Route** trong `index.js`: `app.get('/api/admin/status', ...)`, kiểm `isSystemAdmin(req.user.roles)`, sai thì 403 với câu tiếng Việt đã có cho trang Người dùng. Đặt cạnh các route quản trị khác, không dồn thêm logic vào `index.js`: chỉ gọi hàm của `status.js`.
- [ ] **Step 4:** `npm test` xanh. `docker compose up -d --build --wait`, rồi lấy token `quan-tri-he-thong` (tài khoản `qt.hethong` của realm demo; `admin` cũng được vì có vai trò gộp) gọi `curl localhost:9080/api/admin/status | jq`. Ghi kết quả vào báo cáo. Thử `docker compose stop storage`, gọi lại thấy `storage` `ok:false`, rồi `start` lại.
- [ ] **Step 5: Commit** `feat(server): /api/admin/status measures the six core services for system administrators`.

### Task 3: Trang Trạng thái hệ thống

**Files:** `app/web/src/screens/SystemStatus.vue`, `router.js`, `layout/nav.js`, `layout/nav.test.js`, `App.vue`, `router.test.js`, `web/dev/api.mock.js`, `web/dev/fixtures.js`.

- [ ] **Step 1: Test (FAIL trước).**
  - `router.test.js`: `#/he-thong` → `system`.
  - `nav.test.js`: mục `system` chỉ xuất hiện với vai trò `quan-tri-he-thong`, nằm trong nhóm quản lý cạnh Người dùng / Đơn vị / Vai trò.
  - `crumbOf` của trang là `Quản lý / Trạng thái hệ thống`.
  - `parity.test.js` vẫn xanh sau khi thêm mock.
- [ ] **Step 2: Màn hình.**
  - Tiêu đề "Trạng thái hệ thống", mô tả "Sức khỏe các dịch vụ lõi, đo lúc bạn mở trang."
  - Bảng 6 dòng: Dịch vụ | Trạng thái (nhãn `good` "Hoạt động" / `bad` "Không phản hồi", dùng `UiBadge` và tone sẵn có) | Thời gian phản hồi (`… ms`) | Ghi chú.
  - Dòng trên bảng: "Đo lúc HH:mm:ss" + nút **Đo lại**. Không tự làm mới liên tục; nhiều nhất 1 lần mỗi 5 giây, khớp với nhớ tạm của server.
  - Một dòng chú thích dưới bảng: "Sức khỏe từng quy trình (việc tự động bị kẹt, việc chờ lâu) xem ở Quản lý quy trình." Liên kết sang trang `admin` chỉ hiện khi người xem có `quan-tri-quy-trinh`.
  - Chỉ dùng component trong `app/web/src/ui/` và token trong `theme.css`; `design.test.js` phải xanh.
  - Ở 390 px bảng chuyển thành danh sách thẻ hoặc cuộn ngang trong thẻ (theo cách `UiTable` đang làm). Không cuộn ngang cả trang.
- [ ] **Step 3: Chặn trang.** `App.vue` `allowed`: `system` cần `quan-tri-he-thong`. Người không có vai trò mở `#/he-thong` thì về Tổng quan (như các trang quản trị khác).
- [ ] **Step 4:** `npm test`, `npm run build`, `npm run dev:mock` mở được trang.
- [ ] **Step 5: Commit** `feat(web): Trạng thái hệ thống page for system administrators`.

### Task 4: E2E, tài liệu, nghiệm thu

- [ ] **Step 1:** `scripts/e2e.sh` thêm 3 kiểm tra: không token → 401; `2280600001` → 403; `qt.hethong` → 200 và đủ 6 `id`. `scripts/e2e-ui.mjs` mở `#/he-thong` bằng tài khoản quản trị hệ thống ở 1440 và 390 px (không lỗi trang, không cuộn ngang). Có chụp ảnh thì chụp luôn.
- [ ] **Step 2: Tài liệu.**
  - README: mục "Cài đặt và chạy" đưa `./scripts/up.sh` lên đầu (giữ cách cũ ở dòng dưới); thêm `./scripts/reset-demo.sh` kèm cảnh báo mất dữ liệu.
  - Mô tả trang Trạng thái hệ thống trong danh sách tính năng.
  - `docs/DEVELOPMENT_SETUP.md`, `docs/demo-script.md`: dùng `up.sh`, đặt lại demo trước buổi trình bày bằng `reset-demo.sh --yes`.
  - CHANGELOG mục "Chưa phát hành".
- [ ] **Step 3: Nghiệm thu trên máy sạch.** `./scripts/reset-demo.sh --yes`, rồi `npm test`, `npm run build`, `smoke.sh`, `e2e.sh`, `node scripts/e2e-ui.mjs`. Tất cả xanh.
- [ ] **Step 4: Commit** `docs: up.sh, reset-demo.sh and the system status page`.
- [ ] **Step 5: Báo cáo** (ghi vào tệp leader chỉ định khi giao việc):

```
## Báo cáo Phase 1-A
1. Nhánh, danh sách commit (hash + tiêu đề).
2. Bảng lệnh kiểm tra: lệnh | kết quả thật (số pass/fail/skip, mã HTTP, thời gian reset-demo).
3. Output thật của curl /api/admin/status lúc mọi dịch vụ chạy, và lúc đã dừng storage.
4. Ảnh chụp trang ở 1440 và 390 px (đường dẫn).
5. Shortcut, chỗ chưa làm, tệp sửa ngoài bản đồ tệp + lý do.
```

---

## Leader sẽ kiểm gì

- `reset-demo.sh --yes` trên máy đang chạy: model AI không tải lại, dữ liệu về như mới, tài khoản thêm sau khi cài biến mất (đúng như cảnh báo).
- Gọi `/api/admin/status` bằng token sinh viên, token `ctsv`, token không hợp lệ.
- Dừng từng dịch vụ (`storage`, `ollama`, `flowable`) xem trang báo đúng dòng hỏng, các dòng khác vẫn đo được, trang không treo quá hạn giờ.
- Đầu ra của API không lộ URL nội bộ, stack hay khóa API.
- `up.sh` không in mật khẩu.

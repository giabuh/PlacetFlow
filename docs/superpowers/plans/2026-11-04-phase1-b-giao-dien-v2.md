<!-- SPDX-License-Identifier: Apache-2.0 -->
# Phase 1-B: Giao diện V2 cho mọi màn hình và trang đăng nhập — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mọi màn hình của app và trang đăng nhập Keycloak theo bản phác thảo nhóm đã duyệt (`docs/design/giao-dien-v2-ban-phac-thao.png`, "Bản phác thảo V2 · Tông sáng tinh gọn"):
- nền sáng, viền mảnh;
- **màu nhấn xanh dương** thay nút đen;
- **không icon trang trí**;
- **4 màu trạng thái thống nhất**;
- thẻ bước nằm trên sơ đồ quy trình;
- trang chi tiết việc hai cột với thanh quyết định ở đáy.

Màn hình phải dùng được ở 390 px, kiểm axe không có lỗi serious/critical, và chỉ hiện dữ liệu thật.

**Lộ trình:** `docs/superpowers/plans/2026-11-04-00-lo-trinh-den-06-12.md`, mục 2b (bảng ánh xạ từng phần của bản phác thảo vào tệp) và K6.

**Tech Stack:** Vue 3, Tailwind 4 (`@theme` trong `app/web/src/theme.css`), Keycloak 26 theme `keycloak.v2` + CSS, Playwright (cài toàn cục), axe-core (cài toàn cục, không vào `package.json`), `node:test`.

---

## Quy tắc nhánh

- Điều kiện: PR Gia cố Tầng 1 và PR Phase 1-A đã merge vào `dev` (trang Trạng thái hệ thống cũng phải theo V2).
- Nhánh `feat/giao-dien-v2` tạo từ `dev`, PR vào `dev`. Mỗi task một commit. `docs/design/he-thong-giao-dien.md` và ảnh chụp mới đi cùng PR này (tài liệu mô tả đúng code).
- Không push, merge, rebase, force, `reset --hard`. Commit chỉ `git add` từng đường dẫn, cấm `git add -A` / `.` / `commit -a`.

## Bối cảnh (đọc trước khi sửa)

- **Chuẩn giao diện hiện tại:** `docs/design/he-thong-giao-dien.md`.
  - Token chỉ nằm trong `theme.css` (`@theme`), bảng màu mặc định của Tailwind đã tắt.
  - `app/web/src/design.test.js` chặn mã màu `#…`, `rgb()`, giá trị tùy ý `w-[13px]`, `bg-(--x)` và kích thước vượt bước 80. Cần giá trị mới thì **thêm token**, không viết thẳng.
- **Token xanh đã có:** `--color-blue #2563eb`, `--color-blue-deep #1e40af`, `--color-blue-tint #eaf2ff`, cùng `green`, `amber`, `red` (mỗi màu có bản `-tint`). Nút chính hiện là `bg-ink` (`app/web/src/ui/UiButton.vue:11`). Logo, ô chữ cái tổ chức và avatar ở `layout/Sidebar.vue` cũng dùng `bg-ink`.
- **Màu trạng thái:** `app/web/src/ui/status.js`, tone `good` / `wait` / `bad` / `neutral`. Mọi nhãn trạng thái đi qua đây.
- **Icon trang trí:** `layout/nav.js` gắn `icon` cho từng trang (`⌂ ▦ ＋ ↗ ✓ ▤ ◉ ⚙ ◎ ▣ ◇ ✎`), `Sidebar.vue:54` in ra.
- **Màn liên quan nhiều nhất:**
  - `screens/RequestTrack.vue` (`UiStepper` + `FlowDiagram` + lịch sử);
  - `screens/TaskDetail.vue` (đã hai cột từ `lg`: hồ sơ + quyết định bên trái, kiểm luật + dữ liệu liên thông + AI bên phải);
  - `screens/Overview.vue`, `screens/Catalog.vue`;
  - `layout/AppShell.vue`, `Sidebar.vue`, `Topbar.vue`.
- **Từ ngữ của tổ chức:** chữ trên giao diện đi qua `t()` / `T()` (`app/web/src/terms.js`), ví dụ `t('deNghi')`, `T('hopViec')`. `scripts/wording-guard.mjs` chặn từ của trường học lọt vào bản sạch. Câu mới phải dùng `t()` cho các danh từ đó.
- **Mock và ảnh:**
  - `npm run dev:mock` (dữ liệu trong `web/dev/fixtures.js`, `api.mock.js`);
  - `node web/dev/shots.mjs` chụp mọi màn vào `web/dev/shots/`;
  - `web/dev/parity.test.js` bắt mock khớp BFF;
  - `web/dev/gallery.html` là trang trưng bày component.
- **Trang đăng nhập:**
  - `platform/keycloak/themes/dxos/login/`: `parent=keycloak.v2`, CSS `resources/css/dxos.css` (180 dòng), `messages_vi.properties`;
  - `app/web/src/login-theme.test.js` **ép token trong `dxos.css` bằng đúng token trong `theme.css`**: đổi màu ở app thì phải đổi ở trang đăng nhập trong cùng commit;
  - ảnh hiện có: `docs/design/dang-nhap-*.png`.
- **Dữ liệu thật:** số trên bản phác thảo (24, 142, 94,2%, 3,4 giờ, thanh định mức) **chỉ là minh họa**. Màn hình chỉ hiện số mà `/api/overview` và các API hiện có trả về. Muốn thêm chỉ số phải có trong BFF, có test, và có trong mock.
- **FROZEN_FILES** (`app/eval/proposal.js:19-22`): không sửa (không tệp web nào trong danh sách, nhưng `forms.js`, `templates.js` của server thì có). Không thêm dependency npm.

## Quyết định thiết kế (đã chốt, không tự đổi)

| Mục | Quyết định |
|---|---|
| Màu nhấn | Nút chính, mục thanh bên đang chọn, bước đang xử lý, liên kết: `blue` / `blue-deep` / `blue-tint`. `ink` chỉ còn cho chữ đậm, không làm nền nút |
| Tone trạng thái (thêm vào `status.js`) | `current` = xanh dương (bước đang chờ người); `system` = xám, viền đứt (bước hệ thống tự chạy: tra cứu, luật, AI, cấp văn bản); `good` = xanh lá (xong/đã duyệt); `wait` = cam (cổng điều kiện, cần bổ sung, chờ lâu); `bad` = đỏ (chỉ Từ chối/Thu hồi/lỗi); `neutral` = xám nhạt (chưa tới) |
| Icon | Bỏ mọi ký tự icon ở thanh bên, tiêu đề, nút. Giữ: dấu ✓ trong thẻ bước đã xong, chấm xanh bước hiện tại, số thứ tự bước chưa tới (đều mang thông tin) |
| Thanh bên | Khối logo "DX" nền xanh + tên sản phẩm; khối tổ chức + nhãn vai trò; 3 nhóm "Công việc", "Thiết kế & vận hành", "Quản trị hệ thống" (mục nào không có quyền thì ẩn, nhóm rỗng thì ẩn); số đếm cạnh mục **chỉ khi API có số đó** (Hộp việc: `taskCount` sẵn có; Danh mục: số quy trình được gửi); thẻ người dùng ở đáy |
| Các quy trình được gửi | Bỏ danh sách từng quy trình khỏi thanh bên (nhóm "Quy trình" hiện tại), dồn vào trang Danh mục quy trình |
| Thanh trên | Breadcrumb bên trái; bên phải 1–2 nút của trang (ví dụ "Làm mới", "+ Tạo đề nghị" theo từ của tổ chức) |
| Theo dõi hồ sơ | Dãy **thẻ bước** ngang (mỗi thẻ: trạng thái + thời điểm/người, tên bước, dòng phụ) thay `UiStepper` dọc; ở 390 px thành danh sách dọc. Dưới là `FlowDiagram` trong thẻ có chú giải 4 loại (bước đang dừng / hệ thống tự động / người duyệt / cổng điều kiện). Lịch sử xử lý giữ nguyên dưới cùng |
| Chi tiết việc | Giữ thứ tự DOM hiện tại. Cột trái: các ô thông tin dạng thẻ nhỏ, khối "người gửi đã bổ sung" nền `amber-tint`. Cột phải: các thẻ "Kiểm tra theo luật", dữ liệu liên thông, "Gợi ý thẩm định" có viền trái màu theo tone. Thanh quyết định ở đáy cột trái; ở 390 px **dính đáy màn hình** |
| Trang đăng nhập | Cùng token; nền `paper`, thẻ trắng viền `ash`, nút xanh; tiêu đề là tên tổ chức (nếu Keycloak cho lấy từ realm display name) hoặc "DX-OS"; câu chữ tiếng Việt trong `messages_vi.properties`. Ưu tiên chỉ sửa CSS; FTL chỉ khi CSS không làm được, và phải ghi lý do |
| Chế độ tối | **Không làm** trong plan này |

---

### Task 0: Mốc ban đầu và ảnh "trước"

- [ ] Tạo nhánh `feat/giao-dien-v2` từ `dev`. `cd app && npm test && npm run build` → ghi số.
- [ ] `npm run dev:mock` (nền), rồi `node web/dev/shots.mjs`. Chép `web/dev/shots/` sang thư mục báo cáo dưới tên `truoc/`. **Không commit ảnh "trước".**
- [ ] Đọc `docs/design/he-thong-giao-dien.md`, mở `docs/design/giao-dien-v2-ban-phac-thao.png`, liệt kê trong báo cáo các chỗ màn hiện tại khác bản phác thảo (gạch đầu dòng ngắn).

### Task 1: Token, nút, màu trạng thái, bỏ icon

**Files:** `app/web/src/theme.css`, `app/web/src/ui/UiButton.vue`, `app/web/src/ui/status.js`, `app/web/src/ui/status.test.js`, `app/web/src/ui/UiBadge.vue`, `app/web/src/layout/nav.js`, `layout/nav.test.js`, `layout/Sidebar.vue`, `platform/keycloak/themes/dxos/login/resources/css/dxos.css`, `docs/design/he-thong-giao-dien.md`.

- [ ] **Step 1: Test (FAIL trước).**
  - `status.test.js`: có tone `current` và `system`; một hàm `stepTone(step)` (đặt trong `status.js`) trả `good` cho bước xong, `current` cho bước đang chờ người, `system` cho bước tự động (dựa vào trường mà timeline của BFF đã có, đọc `RequestTrack.vue`/`UiStepper.vue` để biết tên trường), `wait` cho cổng điều kiện, `bad` cho từ chối, `neutral` cho bước chưa tới.
  - `nav.test.js`: không mục nào còn `icon`; nhóm đúng 3 nhãn theo quyết định; danh sách từng quy trình không còn trong thanh bên.
- [ ] **Step 2: Token.** Nếu cần màu xám cho bước hệ thống thì dùng `fog`/`ash`/`paper` sẵn có. Chỉ thêm token mới khi thật sự thiếu (ví dụ một sắc cam cho viền), và thêm cả vào `dxos.css` để `login-theme.test.js` xanh.
- [ ] **Step 3: Nút.** `UiButton` `primary`: `border-blue bg-blue text-canvas hover:bg-blue-deep`. Rà `git grep -n "bg-ink" app/web/src`: mọi chỗ dùng `ink` làm nền nút, logo hay avatar đổi sang `blue`. Riêng ô dấu hiệu nếu tài liệu chuẩn quy định khác thì ghi lý do trong báo cáo.
- [ ] **Step 4: Bỏ icon.** Xóa `icon` khỏi `pages()` và mọi nơi in ra.
- [ ] **Step 5: Tài liệu chuẩn.** Cập nhật `he-thong-giao-dien.md`:
  - màu nhấn xanh;
  - bảng tone mới;
  - quy tắc "không icon trang trí";
  - dòng nhắc bản phác thảo V2 là tham chiếu.
- [ ] **Step 6:** `npm test`, `npm run build` xanh. **Commit** `feat(web): V2 tokens — blue accent, step tones, no decorative icons`.

### Task 2: Ba màn mẫu và CỔNG DUYỆT

**Files:** `layout/Sidebar.vue`, `layout/Topbar.vue`, `layout/AppShell.vue`, `layout/nav.js`, `screens/RequestTrack.vue`, `ui/` (component mới cho thẻ bước nếu cần, ví dụ `UiStepCards.vue` có test), `screens/TaskDetail.vue`, `platform/keycloak/themes/dxos/login/**`, `web/dev/fixtures.js` (chỉ khi mock thiếu dữ liệu để hiện đủ trạng thái).

- [ ] **Step 1:** Khung trang (thanh bên, thanh trên) theo bảng quyết định.
- [ ] **Step 2:** **Theo dõi hồ sơ** theo bảng quyết định. Thẻ bước dùng dữ liệu timeline thật; bước "nếu cần" (chưa chắc xảy ra) hiện viền đứt và dòng điều kiện.
- [ ] **Step 3:** **Chi tiết việc** theo bảng quyết định. Không đổi logic quyết định, không đổi thứ tự DOM, không đổi tên trường gửi về BFF.
- [ ] **Step 4:** **Trang đăng nhập** (CSS trước). Dựng stack (`docker compose up -d --wait`), mở `http://localhost:9080`, chụp ở 1440 và 390 px: đăng nhập, sai mật khẩu, đổi mật khẩu (giống bộ ảnh `docs/design/dang-nhap-*.png` hiện có).
- [ ] **Step 5:** Chụp ảnh mock 3 màn ở 1440 và 390 px, mỗi màn ít nhất 2 trạng thái:
  - Theo dõi hồ sơ: một hồ sơ đang chờ duyệt, một hồ sơ đã có văn bản;
  - Chi tiết việc: việc duyệt có kết quả luật và dữ liệu liên thông, việc bổ sung.

  Lưu vào thư mục báo cáo `mau/`.
- [ ] **Step 6:** `npm test`, `npm run build` xanh. **Commit** `feat(web): V2 shell, request tracking, task detail and login page`.
- [ ] **Step 7: DỪNG.** Ghi báo cáo đợt (mục 1–3 của mẫu ở Task 6) kèm đường dẫn ảnh `mau/`, rồi **chờ người dùng duyệt**. Không làm Task 3 trước khi có duyệt. Góp ý của người dùng sẽ được leader viết thành mục "Bổ sung" ở cuối plan này.

### Task 3: Tổng quan và Danh mục

**Files:** `screens/Overview.vue`, `screens/Catalog.vue`, component trong `ui/` nếu cần, mock tương ứng.

- [ ] **Step 1: Tổng quan.**
  - Các thẻ số theo kiểu bản phác thảo (nhãn nhỏ, số lớn, nhãn so với kỳ trước), dùng **đúng** các số `/api/overview` đang trả cho từng vai trò.
  - Thanh định mức đơn vị chỉ hiện với vai trò mà API đã trả định mức (Ban Giám đốc). Không có thì không hiện.
  - Không thêm số mới vào giao diện nếu BFF chưa có.
- [ ] **Step 2: Danh mục.** Mỗi quy trình một thẻ:
  - tên, mô tả;
  - chuỗi bước dạng chip (lấy từ dữ liệu danh mục đang có);
  - "Ai được gửi", "Đơn vị";
  - nút "Gửi {t('deNghi')}".
- [ ] **Step 3:** `npm test`, `npm run build`, ảnh mock. **Commit** `feat(web): V2 overview and process catalog`.

### Task 4: Các màn còn lại

**Files:** `screens/MyRequests.vue`, `Tasks.vue`, `Documents.vue`, `NewRequest.vue`, `Insights.vue`, `Admin.vue`, `UploadPreview.vue`, `Designer.vue` + `screens/designer/*`, `Users.vue`, `Units.vue`, `Roles.vue`, `Settings.vue`, `SystemStatus.vue`, trang kiểm chứng công khai (`verify.js` và trang HTML của nó).

- [ ] **Step 1:** Rà từng màn theo 4 điểm:
  - nút chính xanh, không còn nền đen;
  - nhãn trạng thái đi qua `status.js`;
  - không icon trang trí;
  - bảng và thẻ đúng khoảng cách của chuẩn.

  Không đổi chức năng.
- [ ] **Step 2:** Trang kiểm chứng công khai `/v/<mã>`: kết quả *Hợp lệ* / *Hết hạn* / *Đã thu hồi* / *Không xác minh được* dùng đúng tone `good` / `wait` / `bad` / `bad`, chữ to dễ đọc trên điện thoại.
- [ ] **Step 3:** `npm test`, `npm run build`, `node web/dev/shots.mjs` (mọi màn, không cuộn ngang). **Commit** `feat(web): V2 across the remaining screens and the public verification page`.

### Task 5: 390 px và kiểm a11y bằng axe

**Files:** `scripts/e2e-ui.mjs`, các màn cần sửa.

- [ ] **Step 1:** Ở 390 px: thanh bên là ngăn kéo (đã có); thẻ bước thành danh sách dọc; chi tiết việc một cột, thanh quyết định dính đáy; bảng không làm cả trang cuộn ngang.
- [ ] **Step 2: axe.** Trong `scripts/e2e-ui.mjs`, nạp `@axe-core/playwright` theo cùng cách đang nạp Playwright (từ `npm root -g`; thiếu thì in hướng dẫn `npm i -g @axe-core/playwright` và thoát mã 2). Chạy axe trên mọi trang đã mở, ở cả 1440 và 390 px, với các thẻ `wcag2a`, `wcag2aa`. Lỗi `serious` hoặc `critical` thì tính là FAIL, in ra trang, quy tắc và phần tử. Không thêm gì vào `app/package.json`.
- [ ] **Step 3:** Sửa đến khi 0 lỗi serious/critical (thường gặp: tương phản chữ `fog`/`silver` trên nền trắng, nút chỉ có ký tự, thiếu nhãn ô nhập). Nếu đổi token để đủ tương phản thì đổi cả `dxos.css`.
- [ ] **Step 4:** Trên stack thật: `node scripts/e2e-ui.mjs <thư mục báo cáo>/sau` → xanh, axe 0 lỗi nặng. **Commit** `test(web): axe accessibility check at 1440 and 390 px; V2 mobile fixes`.

### Task 6: Tài liệu, ảnh, nghiệm thu

- [ ] **Step 1:**
  - Thay ảnh `docs/design/dang-nhap-*.png` bằng ảnh mới, cùng tên tệp.
  - Thêm 2–3 ảnh màn chính vào `docs/design/` (ví dụ `v2-theo-doi-ho-so.png`, `v2-chi-tiet-viec.png`), dùng trong README nếu README đang có ảnh.
  - Ảnh nằm trong `docs/design/*.png` đã được `REUSE.toml` khai báo.
- [ ] **Step 2:** `docs/design/he-thong-giao-dien.md` khớp code cuối cùng. CHANGELOG mục "Chưa phát hành".
- [ ] **Step 3: Nghiệm thu trên máy sạch.** `./scripts/reset-demo.sh --yes`, rồi `npm test`, `npm run build`, `smoke.sh`, `e2e.sh`, `node scripts/e2e-ui.mjs`. Riêng realm sạch: `KEYCLOAK_REALM_FILE=./platform/keycloak/realm-sach.json` + `e2e-sach.sh` + `node scripts/wording-guard.mjs`. Tất cả xanh.
- [ ] **Step 4: Commit** `docs: V2 design guide, login and screen captures`.
- [ ] **Step 5: Báo cáo:**

```
## Báo cáo Phase 1-B
1. Nhánh, danh sách commit (hash + tiêu đề).
2. Bảng lệnh kiểm tra: lệnh | kết quả thật (số pass/fail/skip, số lỗi axe theo mức).
3. Ảnh: thư mục truoc/, mau/, sau/ (1440 và 390 px).
4. Token đã thêm hoặc đổi (tên, giá trị, lý do).
5. Chỗ khác bản phác thảo có chủ ý (ví dụ số liệu không có trong API nên không hiện) + lý do.
6. Shortcut, chỗ chưa làm, tệp sửa ngoài plan + lý do.
```

---

## Leader sẽ kiểm gì

- So ảnh `sau/` với bản phác thảo: màu nhấn, không icon, thẻ bước, hai cột, thanh quyết định.
- Tìm số giả: mỗi con số trên Tổng quan phải truy được về một trường của `/api/overview` (đọc mock và BFF).
- `git grep -n "bg-ink" app/web/src`: còn chỗ nào thì phải có lý do.
- `design.test.js`, `login-theme.test.js`, `parity.test.js`, `wording-guard.mjs` (realm sạch) xanh.
- Mở trên điện thoại thật qua `PUBLIC_URL` LAN: duyệt một việc, xem theo dõi hồ sơ, quét QR.
- Thứ tự DOM của Chi tiết việc không đổi (trình đọc màn hình đọc hồ sơ → dữ liệu → quyết định).

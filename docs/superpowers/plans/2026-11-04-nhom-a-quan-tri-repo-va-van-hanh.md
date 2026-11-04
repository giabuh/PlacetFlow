<!-- SPDX-License-Identifier: Apache-2.0 -->
# Nhóm A: Chuẩn hóa Hồ sơ Quản trị Nguồn mở (PoF), Công cụ Chẩn đoán & Tài liệu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tích hợp trọn vẹn các tài sản Nhóm A từ dự án cũ (`C:\TepD\HUTECH\OLP\DXOS`) sang dự án chính `CORE-DX` (`C:\TepD\HUTECH\OLP\olp-2026-os`, repo `https://github.com/giabuh/CORE-DX.git`) gồm: bộ tệp quản trị cộng đồng đạt chuẩn GitHub Community Standards & VFOSSA PoF (50/50 điểm), công cụ chẩn đoán môi trường `scripts/doctor.sh`, kiểm thử tự động `app/server/governance.test.js`, và bộ tài liệu hướng dẫn đã chuẩn hóa theo kiến trúc Đa quy trình của `CORE-DX`, đảm bảo **0% xung đột** với 1.314 bài test hiện có.

**Architecture:** Toàn bộ thay đổi nằm ở lớp cấu hình quản trị gốc (`.editorconfig`, `NOTICE`, `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `REUSE.toml`, `LICENSES/`, `.github/`), lớp vận hành (`scripts/doctor.sh`), lớp tài liệu (`docs/`), kèm 1 tệp kiểm thử tự động mới (`app/server/governance.test.js`) để khóa chặt tính toàn vẹn của hồ sơ nguồn mở (chặn sót SPDX header, chặn xuống dòng CRLF và chặn sót link repo cũ). Không chạm vào bất kỳ tệp nào trong 21 tệp khóa băm `FROZEN_FILES` của `app/eval/proposal.js`.

**Tech Stack:** Node 22 ESM (`node:test`), Bash (LF), GitHub Actions / Dependabot / Issue Forms YAML, REUSE 3.2 (`SPDX-License-Identifier`), Markdown.

**Spec:** `C:\Users\ASUS\Downloads\so-sanh-codebase-dxos.md` (Mục 8 & Mục 10).

## Global Constraints

- Không cài thêm bất kỳ dependency nào vào `app/package.json` hay `app/package-lock.json` (giữ nguyên mã băm `sourceSha256` trong `app/eval/proposal-freeze.json`).
- Mọi tệp tạo mới hoặc chỉnh sửa bắt buộc dùng ký tự xuống dòng **LF (`\n`)**, tuyệt đối không có `\r\n` (CRLF).
- Mọi tệp văn bản/mã nguồn mới phải có dòng `SPDX-License-Identifier: Apache-2.0` ở đầu tệp (`<!-- SPDX-License-Identifier: Apache-2.0 -->` cho `.md`, `# SPDX-License-Identifier: Apache-2.0` cho `.yml` / `.sh` / `.editorconfig`, `// SPDX-License-Identifier: Apache-2.0` cho `.js`), riêng `CODE_OF_CONDUCT.md` dùng `<!-- SPDX-License-Identifier: CC-BY-4.0 -->` kèm tệp toàn văn `LICENSES/CC-BY-4.0.txt`.
- Mọi đường dẫn GitHub trong `.github/ISSUE_TEMPLATE/*`, `SECURITY.md`, `CONTRIBUTING.md` phải trỏ về **`https://github.com/giabuh/CORE-DX`** (tuyệt đối không còn sót `thanhheo7749-ui/dx-os` hay `anhnguyen888/olp-2026-os`, ngoại trừ dòng ghi công kế thừa hợp lệ trong `NOTICE`).
- Toàn bộ `cd app && npm test && npm run build` phải xanh ở cuối mỗi Task. Không tự ý `git push`.

## File Structure

| Tệp | Trách nhiệm |
|---|---|
| `app/server/governance.test.js` (mới) | Kiểm thử tự động: xác nhận đủ bộ tệp cộng đồng PoF, đủ giấy phép trong `LICENSES/`, `REUSE.toml` hợp lệ, không sót link repo cũ, không dính CRLF và `scripts/doctor.sh` hợp lệ. |
| `NOTICE` (mới, lấy từ `DXOS`) | Ghi nhận bản quyền Apache-2.0, nguồn gốc từ repo mẫu của mentor và giấy phép CC-BY-4.0 của `CODE_OF_CONDUCT.md`. |
| `CODE_OF_CONDUCT.md` (mới, lấy từ `DXOS`) | Quy tắc ứng xử Contributor Covenant v2.1, trỏ kênh báo cáo về `https://github.com/giabuh/CORE-DX/security/advisories/new`. |
| `LICENSES/CC-BY-4.0.txt` (mới, lấy từ `DXOS`) | Toàn văn giấy phép Creative Commons Attribution 4.0 International cho `CODE_OF_CONDUCT.md` và ảnh tài liệu. |
| `.editorconfig` (mới, lấy từ `DXOS`) | Cưỡng chế `charset = utf-8`, `end_of_line = lf`, `indent_size = 2` cho mọi trình soạn thảo của 2 thành viên. |
| `REUSE.toml` (cập nhật) | Bổ sung khai báo bản quyền cho `NOTICE` và `docs/design/*.png` để `fsfe/reuse-action@v5` xanh 100%. |
| `SECURITY.md` & `CONTRIBUTING.md` (hợp nhất) | Hợp nhất ưu điểm của cả `DXOS` (bảng phiên bản hỗ trợ, quy trình Issue → Nhánh → PR → Review chéo 2 người, bảng đặt tên nhánh) và `CORE-DX` (kiến trúc đa quy trình, bảng lệnh kiểm thử, ràng buộc AI & Mốc sổ ghi). |
| `.github/dependabot.yml` (mới, lấy từ `DXOS`) | Cấu hình kiểm tra phụ thuộc hàng tuần cho `npm` (`/app`), `docker-compose` (`/`) và `github-actions` (`/`). |
| `.github/PULL_REQUEST_TEMPLATE.md` (mới, lấy từ `DXOS`) | Mẫu Pull Request chuẩn có `Closes #`, loại thay đổi, các lệnh test (`npm test`, `reuse lint`, `smoke.sh`, `e2e.sh`) và checklist bản quyền/bảo mật. |
| `.github/ISSUE_TEMPLATE/{bug_report,feature_request,documentation,config}.yml` | Bộ 4 mẫu Issue YAML Form hoàn chỉnh, đổi toàn bộ URL sang `https://github.com/giabuh/CORE-DX`. |
| `scripts/doctor.sh` (mới, lấy từ `DXOS`) | Script kiểm tra điều kiện máy chủ (Docker >= 24, Compose >= 2.20, RAM >= 3GB, Disk >= 5GB, cổng 9080/8080/8000, GPU NVIDIA) tương thích Linux và Windows Git Bash. |
| `docs/CODE_STYLE_GUIDE.md`, `docs/DEVELOPMENT_SETUP.md`, `docs/demo-script.md` (mới, từ `DXOS` chuẩn hóa sang `CORE-DX`) | Bộ tài liệu hướng dẫn cài đặt, quy ước mã nguồn và kịch bản trình diễn khớp 100% với tính năng Đa quy trình & Trình thiết kế 6 bước của `CORE-DX`. |

---

### Task 1: Viết bài kiểm thử gác cổng Quản trị Nguồn mở (`app/server/governance.test.js`) và hoàn thiện bộ tệp Gốc (`NOTICE`, `CODE_OF_CONDUCT.md`, `.editorconfig`, `LICENSES/CC-BY-4.0.txt`, `REUSE.toml`, `SECURITY.md`, `CONTRIBUTING.md`)

**Files:**
- Create: `app/server/governance.test.js`
- Create: `NOTICE`
- Create: `CODE_OF_CONDUCT.md`
- Create: `LICENSES/CC-BY-4.0.txt`
- Create: `.editorconfig`
- Modify: `REUSE.toml`
- Modify: `SECURITY.md`
- Modify: `CONTRIBUTING.md`
- Test: `app/server/governance.test.js`

**Interfaces:**
- Consumes: Cấu trúc thư mục gốc `../../` tính từ `app/server/governance.test.js` (tự động `skip` khi chạy trong Docker build context nơi chỉ có thư mục `app/`, giống hệt mẫu `app/server/realm.test.js`).
- Produces: Bộ tệp gốc đạt 100% tiêu chuẩn PoF và bài test `app/server/governance.test.js` chạy tự động trong `npm test`.

- [ ] **Step 1: Tạo bài kiểm thử `app/server/governance.test.js` (TDD — chạy sẽ FAIL trước khi thêm tệp)**

Viết tệp `app/server/governance.test.js`:

```javascript
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const skip = existsSync(new URL('docker-compose.yml', root)) ? false : 'repo root is outside the Docker build context'
const read = (rel) => readFileSync(new URL(rel, root), 'utf8')

const REQUIRED_ROOT_FILES = [
  'LICENSE',
  'NOTICE',
  'CODE_OF_CONDUCT.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CHANGELOG.md',
  'README.md',
  'REUSE.toml',
  '.editorconfig',
  'LICENSES/Apache-2.0.txt',
  'LICENSES/OFL-1.1.txt',
  'LICENSES/CC-BY-4.0.txt',
  '.github/dependabot.yml',
  '.github/PULL_REQUEST_TEMPLATE.md',
  '.github/ISSUE_TEMPLATE/bug_report.yml',
  '.github/ISSUE_TEMPLATE/feature_request.yml',
  '.github/ISSUE_TEMPLATE/documentation.yml',
  '.github/ISSUE_TEMPLATE/config.yml',
  'scripts/doctor.sh',
]

test('all open-source governance and community standard files exist with LF line endings', { skip }, () => {
  for (const rel of REQUIRED_ROOT_FILES) {
    assert.equal(existsSync(new URL(rel, root)), true, `missing required file: ${rel}`)
    const content = read(rel)
    assert.equal(content.includes('\r\n'), false, `${rel} contains CRLF line endings`)
  }
})

test('governance and template files point to giabuh/CORE-DX and never leak old repo URLs', { skip }, () => {
  const checked = [
    'CODE_OF_CONDUCT.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    '.github/PULL_REQUEST_TEMPLATE.md',
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
    '.github/ISSUE_TEMPLATE/documentation.yml',
    '.github/ISSUE_TEMPLATE/config.yml',
  ]
  for (const rel of checked) {
    const text = read(rel)
    assert.equal(text.includes('thanhheo7749-ui/dx-os'), false, `${rel} still references thanhheo7749-ui/dx-os`)
    assert.equal(text.includes('anhnguyen888/olp-2026-os'), false, `${rel} still references anhnguyen888/olp-2026-os`)
  }
  assert.equal(read('SECURITY.md').includes('https://github.com/giabuh/CORE-DX/security/advisories/new'), true)
  assert.equal(read('.github/ISSUE_TEMPLATE/config.yml').includes('https://github.com/giabuh/CORE-DX'), true)
})

test('REUSE.toml covers NOTICE and every new governance YAML/script carries an SPDX header', { skip }, () => {
  assert.equal(read('REUSE.toml').includes('"NOTICE"'), true, 'REUSE.toml must annotate NOTICE')
  const spdxFiles = [
    '.editorconfig',
    'CODE_OF_CONDUCT.md',
    'CONTRIBUTING.md',
    'SECURITY.md',
    '.github/dependabot.yml',
    '.github/PULL_REQUEST_TEMPLATE.md',
    '.github/ISSUE_TEMPLATE/bug_report.yml',
    '.github/ISSUE_TEMPLATE/feature_request.yml',
    '.github/ISSUE_TEMPLATE/documentation.yml',
    '.github/ISSUE_TEMPLATE/config.yml',
    'scripts/doctor.sh',
  ]
  for (const rel of spdxFiles) {
    assert.match(read(rel), /SPDX-License-Identifier:\s*(Apache-2\.0|CC-BY-4\.0)/, `${rel} lacks SPDX header`)
  }
})
```

- [ ] **Step 2: Chạy thử `node --test server/governance.test.js` để xác nhận bài test FAIL đúng như kỳ vọng**

Chạy tại `C:\TepD\HUTECH\OLP\olp-2026-os\app`:
```powershell
node --test server/governance.test.js
```
Kết quả kỳ vọng: FAIL (`missing required file: NOTICE`).

- [ ] **Step 3: Tạo `NOTICE`, `CODE_OF_CONDUCT.md`, `.editorconfig`, `LICENSES/CC-BY-4.0.txt` và cập nhật `REUSE.toml`, `SECURITY.md`, `CONTRIBUTING.md`**

1. Sao chép `C:\TepD\HUTECH\OLP\DXOS\LICENSES\CC-BY-4.0.txt` sang `C:\TepD\HUTECH\OLP\olp-2026-os\LICENSES\CC-BY-4.0.txt` (đảm bảo LF).
2. Tạo `NOTICE` tại thư mục gốc:
```text
DX-OS Open-Core (CORE-DX)
Copyright 2026 DX-OS Open-Core contributors

This product is licensed under the Apache License, Version 2.0 (see LICENSE).

The initial platform foundation comes from the mentor's reference repository
olp-2026-os (GitHub: anhnguyen888/olp-2026-os), licensed under Apache-2.0.

Third-party platform services (Keycloak, Apache APISIX, PostgreSQL, PostgREST,
SeaweedFS, Flowable REST, Ollama) run from their official container images and
are not bundled in source form.

CODE_OF_CONDUCT.md is adapted from the Contributor Covenant, version 2.1
(https://www.contributor-covenant.org), licensed under CC-BY-4.0.
```
3. Sao chép `CODE_OF_CONDUCT.md` và `.editorconfig` từ `C:\TepD\HUTECH\OLP\DXOS` sang `C:\TepD\HUTECH\OLP\olp-2026-os`, cập nhật mục Enforcement trong `CODE_OF_CONDUCT.md` trỏ rõ tới `https://github.com/giabuh/CORE-DX/security/advisories/new`.
4. Cập nhật `REUSE.toml` tại thư mục gốc để bao phủ `NOTICE` và `docs/design/*.png`:
```toml
# SPDX-License-Identifier: Apache-2.0
# Declares licenses for files that cannot carry a comment header (https://reuse.software).
version = 1

# Copyright for every file without editing each one; licences come from file headers or the entry below.
[[annotations]]
path = "**"
precedence = "aggregate"
SPDX-FileCopyrightText = "2026 DX-OS Open-Core contributors"

[[annotations]]
path = ["**/*.json", "**/*.csv", ".gitignore", "**/.dockerignore", "NOTICE"]
SPDX-FileCopyrightText = "2026 DX-OS Open-Core contributors"
SPDX-License-Identifier = "Apache-2.0"

[[annotations]]
path = ["app/eval/fixtures/**", "docs/design/*.png"]
SPDX-FileCopyrightText = "2026 DX-OS Open-Core contributors"
SPDX-License-Identifier = "Apache-2.0"

[[annotations]]
path = "platform/keycloak/themes/dxos/login/resources/fonts/**"
SPDX-FileCopyrightText = "2016 The Inter Project Authors"
SPDX-License-Identifier = "OFL-1.1"
```
5. Hợp nhất `SECURITY.md` và `CONTRIBUTING.md` với link `https://github.com/giabuh/CORE-DX` (kết hợp quy trình làm việc nhóm `Issue -> Nhánh -> PR -> Review chéo -> Merge` của `DXOS` với bảng lệnh kiểm thử của `CORE-DX`).

---

### Task 2: Thêm cấu hình GitHub (`.github/dependabot.yml`, `.github/PULL_REQUEST_TEMPLATE.md`, 4 mẫu `.github/ISSUE_TEMPLATE/*.yml`) và công cụ `scripts/doctor.sh`

**Files:**
- Create: `.github/dependabot.yml`
- Create: `.github/PULL_REQUEST_TEMPLATE.md`
- Create: `.github/ISSUE_TEMPLATE/documentation.yml`
- Create: `.github/ISSUE_TEMPLATE/config.yml`
- Modify: `.github/ISSUE_TEMPLATE/bug_report.yml`
- Modify: `.github/ISSUE_TEMPLATE/feature_request.yml`
- Create: `scripts/doctor.sh`
- Test: `app/server/governance.test.js`

**Interfaces:**
- Consumes: Cấu hình `.env` của `CORE-DX`.
- Produces: Bộ mẫu `.github/` hoàn chỉnh và script `./scripts/doctor.sh` chạy được trên cả Linux và Windows Git Bash.

- [ ] **Step 1: Tạo `.github/dependabot.yml` và `.github/PULL_REQUEST_TEMPLATE.md` có dòng `SPDX-License-Identifier: Apache-2.0`**

1. `.github/dependabot.yml`:
```yaml
# SPDX-License-Identifier: Apache-2.0
version: 2
updates:
  - package-ecosystem: npm
    directory: /app
    schedule:
      interval: weekly
    open-pull-requests-limit: 5
    ignore:
      - dependency-name: "*"
        update-types: ["version-update:semver-major"]
  - package-ecosystem: docker-compose
    directory: /
    schedule:
      interval: weekly
    ignore:
      - dependency-name: "*"
        update-types: ["version-update:semver-major"]
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
```
2. `.github/PULL_REQUEST_TEMPLATE.md`:
```markdown
<!-- SPDX-License-Identifier: Apache-2.0 -->
## Thay đổi

<!-- Mô tả ngắn gọn PR này giải quyết vấn đề gì và cách thực hiện. -->

Closes #

## Loại thay đổi

- [ ] Tính năng mới (`feat`)
- [ ] Sửa lỗi (`fix`)
- [ ] Cải tổ mã nguồn (`refactor`)
- [ ] Tài liệu (`docs`)
- [ ] Kiểm thử, CI, cấu hình (`test` / `ci` / `chore`)

## Đã kiểm thử

- [ ] `cd app && npm test && npm run build` (1.314+ unit, parity & design tests)
- [ ] `./scripts/smoke.sh` và `./scripts/test-sql.sh` (nếu sửa Tầng 1 hoặc `app/sql/`)
- [ ] `./scripts/e2e.sh` hoặc `node ./scripts/e2e-ui.mjs` (nếu sửa luồng nghiệp vụ hoặc giao diện)

## Checklist Nguồn mở (PoF)

- [ ] Đã cập nhật mục `[Unreleased]` trong `CHANGELOG.md` (nếu thay đổi hướng tới người dùng)
- [ ] Mọi tệp mới đều có dòng `SPDX-License-Identifier: Apache-2.0` và xuống dòng chuẩn `LF`
- [ ] Không chứa khóa bí mật, `.env`, `node_modules/` hay `dist/`
```

- [ ] **Step 2: Cập nhật 4 tệp trong `.github/ISSUE_TEMPLATE/` trỏ về `https://github.com/giabuh/CORE-DX`**

1. Trong `.github/ISSUE_TEMPLATE/bug_report.yml` và `feature_request.yml`: đổi mọi URL `https://github.com/anhnguyen888/olp-2026-os/...` thành `https://github.com/giabuh/CORE-DX/...` và bổ sung vùng `Trình thiết kế quy trình 6 bước (Designer)` vào dropdown.
2. Tạo `.github/ISSUE_TEMPLATE/documentation.yml` và `.github/ISSUE_TEMPLATE/config.yml` (có `# SPDX-License-Identifier: Apache-2.0` ở dòng 1, trỏ link sang `https://github.com/giabuh/CORE-DX/security/advisories/new` và `https://github.com/giabuh/CORE-DX/tree/main/docs`).

- [ ] **Step 3: Chuyển `scripts/doctor.sh` từ `DXOS` sang `CORE-DX` và chỉnh tên cổng/container cho khớp**

Tạo `scripts/doctor.sh` kiểm tra:
1. Docker Engine `>= 24`
2. Docker Compose `>= 2.20`
3. RAM trống `>= 3072 MB` (hoặc tổng RAM `>= 4096 MB` trên Git Bash)
4. Ổ đĩa trống `>= 5 GB`
5. Các cổng `9080` (APISIX), `8080` (Keycloak), `8000` (App) — báo xanh nếu đang trống hoặc đang do chính container của dự án giữ
6. GPU NVIDIA runtime (tùy chọn, báo rõ fallback CPU nếu chưa có)

- [ ] **Step 4: Chạy `node --test server/governance.test.js` và chạy thử `./scripts/doctor.sh`**

Chạy:
```powershell
cd C:\TepD\HUTECH\OLP\olp-2026-os\app
node --test server/governance.test.js
& "C:\Program Files\Git\bin\bash.exe" ../scripts/doctor.sh
```
Kết quả kỳ vọng: `governance.test.js` PASS (3/3 tests) và `doctor.sh` in tích xanh `✓` cho toàn bộ 6 hạng mục.

---

### Task 3: Chuẩn hóa và Tích hợp Bộ Tài liệu Hướng dẫn từ `DXOS` sang `docs/` của `CORE-DX`

**Files:**
- Create: `docs/CODE_STYLE_GUIDE.md`
- Create: `docs/DEVELOPMENT_SETUP.md`
- Create: `docs/demo-script.md`
- Modify: `docs/architecture.md` (nhúng sơ đồ kiến trúc `docs/design/so-do-kien-truc-dxos.png`)
- Modify: `app/server/governance.test.js` (bổ sung kiểm tra các tệp `docs/` mới)

**Interfaces:**
- Consumes: Nội dung gốc từ `C:\TepD\HUTECH\OLP\DXOS\docs\{CODE_STYLE_GUIDE,DEVELOPMENT_SETUP,demo-script}.md` và thông tin thực tế của `CORE-DX`.
- Produces: Bộ tài liệu đầy đủ cho giám khảo và người đóng góp mới.

- [ ] **Step 1: Mở rộng `app/server/governance.test.js` để kiểm tra sự tồn tại, SPDX header và LF của `docs/CODE_STYLE_GUIDE.md`, `docs/DEVELOPMENT_SETUP.md`, `docs/demo-script.md`, `docs/design/so-do-kien-truc-dxos.png`**

Thêm các tệp này vào danh sách kiểm tra trong `app/server/governance.test.js`. Chạy `node --test server/governance.test.js` để thấy FAIL.

- [ ] **Step 2: Tạo `docs/CODE_STYLE_GUIDE.md`, `docs/DEVELOPMENT_SETUP.md`, `docs/demo-script.md` và cập nhật `docs/architecture.md`**

1. `docs/CODE_STYLE_GUIDE.md`: Quy chuẩn mã nguồn Node 22 ESM, Vue 3 + Tailwind v4 design tokens (`theme.css`), quy tắc từ điển thuật ngữ tổ chức (`useTerms()`), quy tắc SQL migration idempotent (`NOTIFY pgrst, 'reload schema';`) và quy chuẩn header `SPDX-License-Identifier: Apache-2.0`.
2. `docs/DEVELOPMENT_SETUP.md`: Hướng dẫn dựng môi trường trên Linux và Windows (lưu ý `core.autocrlf false` và `COMPOSE_PATH_SEPARATOR=:`), cách chạy chế độ Mock UI (`npm run dev:mock`), cách chạy 5 tầng kiểm thử và xử lý sự cố bằng `./scripts/doctor.sh`.
3. `docs/demo-script.md`: Kịch bản thuyết trình 10 phút trước Ban Giám khảo OLP 2026 đi qua 5 điểm sáng giá nhất của `CORE-DX`:
   - Phần 1: Kiến trúc Tầng 1 Headless Zero-Trust (`./scripts/smoke.sh`).
   - Phần 2: Luồng cấp Giấy xác nhận sinh viên + AI sàng lọc + Kiểm chứng QR công khai + **Mốc sổ ghi chống sửa CSDL (`./scripts/demo-sua-so.sh`)**.
   - Phần 3: **Trình thiết kế quy trình 6 bước trên Web (`Designer.vue`)** + AI gợi ý quy trình + Chạy thử luật DMN + Triển khai nóng không cần viết code.
   - Phần 4: Quản trị Đơn vị, Vai trò, Người dùng & Chế độ triển khai sạch (`--sach`) cho doanh nghiệp/tổ chức bất kỳ.
4. Nhúng hình `design/so-do-kien-truc-dxos.png` vào `docs/architecture.md`.

- [ ] **Step 3: Chạy toàn bộ Kịch bản Kiểm thử Tầng 0 + Tầng 1 để xác nhận 0% xung đột**

```powershell
cd C:\TepD\HUTECH\OLP\olp-2026-os\app
npm test
npm run build
```
Kết quả kỳ vọng: Toàn bộ **1.317 / 1.317 tests PASS** (1.314 test cũ + 3 test mới trong `governance.test.js`), `vite build` thành công, 0 lỗi CRLF, 0 lỗi SPDX.

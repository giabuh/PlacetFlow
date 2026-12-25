<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hướng dẫn Chấm thi & Trình diễn Sản phẩm (Dành cho Ban giám khảo)

Tài liệu đối chiếu nhanh cho Hội đồng Chấm thi **Olympic Tin học Sinh viên Việt Nam (OLP) 2026 — Khối Phần mềm Nguồn mở (DX-OS Open-Core)**.

---

## 1. Tổng quan Dự án

| Hạng mục | Nội dung |
|---|---|
| **Dự án & Chủ đề** | **PlacetFlow** — Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở (**DX-OS Open-Core**, OLP 2026) |
| **Giấy phép** | **Apache-2.0** (100% lõi chuẩn OSI, tuân thủ **REUSE 3.3**) |
| **Tầng 1 (Headless Core)** | Keycloak 26 (SSO/Passkey), Apache APISIX (Zero-Trust Gateway), PostgreSQL 17 + PostgREST (RLS), SeaweedFS (S3), Flowable 7.1 (BPMN/DMN) |
| **Tầng 2 (Ứng dụng H–P–D–I)** | Vẽ & chạy quy trình không viết mã, Dữ liệu tổ chức EKG, **Tờ căn cứ quyết định** niêm phong **SHA-256 + QR**, nhận xét của AI *Human-in-the-loop* (Ollama tại chỗ là tùy chọn, bật bằng profile `ollama`) |
| **Bốn nguyên lý thiết kế (i)–(iv)** | Lõi mặc định cộng các profile tùy chọn: kho Parquet `lake`, cảm biến và bản sao số `noi`, quét mã độc `scan` ([ARCHITECTURE.md](../ARCHITECTURE.md#nguyên-lý-thiết-kế-dx-os-i-iv)). Không bật thì cài mặc định không đổi |
| **Tầng 3 (Mở rộng cắm–rút)** | Gói ngành 0 dòng SQL (Doanh nghiệp / Trường đại học), Kho **PlacetFlow Hub** (20 plugin ký số Ed25519 trên PlacetFlow Hub; thư mục `catalog/` trong kho mã chỉ chứa 2 plugin), Cổng **MCP 39 công cụ** |

![Màn hình duyệt hồ sơ với phần Cần xem trước khi quyết định trên PlacetFlow](../design/anh-duyet-ho-so.png)

> **Nguyên lý cốt lõi:** Mỗi quyết định duyệt một đề nghị chi, và mỗi bước đòi passkey, tạo một **Tờ căn cứ** (*ai duyệt, theo Điều nào của quy chế, trên số liệu nào*) niêm phong trong sổ ghi chỉ thêm; các quyết định khác không được niêm phong ([LIMITATIONS.md](../LIMITATIONS.md)). Sổ chứng minh hồ sơ không bị sửa sau khi ký. Xem chi tiết: [Bốn nguyên lý kỹ thuật của đề](../ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề).

---

## 2. Yêu cầu Môi trường

| Thành phần | Yêu cầu | Kiểm tra nhanh |
|---|---|---|
| **Hệ điều hành** | Linux (Ubuntu 22.04+), macOS, hoặc Windows (Git Bash / WSL2) | `./scripts/doctor.sh` |
| **Công cụ** | `docker` 24+, `docker compose` v2.20+, `bash`, `curl`, `jq`, Node.js 22.18+ | `./scripts/doctor.sh` |
| **Phần cứng** | Tối thiểu **4 GB RAM** *(khuyến nghị 8 GB nếu bật Ollama)*, trống **5 GB** đĩa | `./scripts/doctor.sh` |

---

## 3. Khởi chạy 1 Lệnh (Quick Start)

Chạy 3 lệnh sau tại thư mục gốc repository. Lần đầu mất khoảng 10 phút; `./scripts/up.sh` hỏi chọn bản cài 1/2/3 (bấm Enter để lấy 1, doanh nghiệp mẫu); cảnh báo "install scripts blocked" của `npm ci` là bình thường:

```bash
# 1. Kiểm tra máy: Docker, Compose, RAM, ổ đĩa, cổng, công cụ
./scripts/doctor.sh

# 2. Một lệnh: sinh .env, dựng Tầng 1 + Tầng 2 từ mã nguồn, nạp doanh nghiệp mẫu
./scripts/up.sh

# 3. Kiểm tra dịch vụ lõi và quy tắc chặn zero-trust (smoke test)
./scripts/smoke.sh
```

### Chọn chế độ AI (tùy chọn ở mục 3 tệp `.env`, chạy lại `./scripts/up.sh`)

| Chế độ | Biến trong `.env` | Ghi chú |
|---|---|---|
| **A · Tại chỗ (tùy chọn, bật profile)** | `COMPOSE_PROFILES=ollama`, `LLM_PROVIDER=ollama` | Không cần API key, dữ liệu ở lại máy chủ (~2,5 GB lần đầu) |
| **B · Claude** | `LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY` | Gửi ngữ cảnh ra ngoài; có số đo holdout tại [Mô hình AI](../../README.md#mô-hình-ai) |
| **C · Chuẩn OpenAI** | `LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | Dùng với ChatGPT, Gemini, OpenRouter… *(tắt hết AI thì luật DMN vẫn chạy đủ)* |

### Đổi bộ mẫu & Địa chỉ truy cập

| Mục | Lệnh / Địa chỉ | Ghi chú |
|---|---|---|
| **Đổi bộ mẫu** | `./scripts/reset-demo.sh --goi mac-dinh` *(hoặc `--goi truong`)* | Lần đầu `./scripts/up.sh` hỏi chọn bộ Doanh nghiệp, Trường học hay bản sạch (`quan.tri`) |
| **Trang chính chung** | [http://localhost:9080](http://localhost:9080) | Web App, API APISIX & SSO Keycloak (`/auth`) |
| **Quản trị Keycloak** | [http://127.0.0.1:8081/auth/admin](http://127.0.0.1:8081/auth/admin) | Chỉ mở cục bộ trên máy chủ |

### Tài khoản dùng thử trên bản trực tuyến

Bản trực tuyến [https://placetflow.hutech.online:8443](https://placetflow.hutech.online:8443) công khai đúng ba tài khoản không có quyền quản trị, đủ đi Hồi 1 đúng như [DEMO_SCRIPT.md](../DEMO_SCRIPT.md): `nv.mkt` gửi, `tp.mkt` duyệt, `giamdoc` mở Nhật ký quyết định. Dữ liệu có thể được đặt lại bất kỳ lúc nào.

| Tài khoản | Vai trò | Mật khẩu |
|---|---|---|
| `nv.mkt` | Nhân viên Marketing (người gửi đề nghị) | `placet@123` |
| `tp.mkt` | Trưởng phòng Marketing (người duyệt, xem Tác động nếu duyệt) | `placet@123` |
| `giamdoc` | Ban Giám đốc (mở Nhật ký quyết định, in Tờ căn cứ) | `placet@123` |

Các hồi cần quản trị (Hồi 2 đến 4) chạy trên bản tự cài (mật khẩu ở `DEMO_USER_PASSWORD` trong `.env`).

---

## 4. Kịch bản Trình diễn & Chấm thi (Showcase Scenario)

Bản cài mặc định là **doanh nghiệp mẫu** (mật khẩu tài khoản thử: biến `DEMO_USER_PASSWORD` trong `.env`). Toàn bộ luồng đi theo **4 Hồi** — xem đầy đủ lời thoại & đường lui tại [DEMO_SCRIPT.md](../DEMO_SCRIPT.md).

```mermaid
flowchart LR
  H1["Hồi 1 · Tờ căn cứ<br/>nv.mkt → tp.mkt → giamdoc<br/>Căn cứ + Nhật ký SHA-256 + QR"]
  H2["Hồi 2 · Quy chế đổi<br/>qt.quytrinh<br/>So sánh Điều 4 + Mô phỏng"]
  H3["Hồi 3 · Thủ tục mới<br/>qt.quytrinh<br/>AI vẽ BPMN/DMN + Chạy thử"]
  H4["Hồi 4 · Kho cộng đồng<br/>PlacetFlow Hub<br/>Tải gói + Plugin ký số Ed25519"]
  H1 --> H2 --> H3 --> H4
```

### Hồi 1: Tờ căn cứ của một quyết định

| Bước | Tài khoản | Thao tác | Kết quả cần thấy |
|---|---|---|---|
| **1** | `nv.mkt` | **Tạo đề nghị › Đề nghị mua sắm**: Thiết bị · `25000000` · MST `9900100003` → **Gửi đề nghị** (trang nêu điểm cần xem lại thì đọc rồi **Vẫn gửi**) | Hồ sơ qua bước kiểm tra tự động rồi tới người duyệt |
| **2** | `tp.mkt` | **Việc cần làm** → mở đề nghị → đọc **Cần xem trước khi quyết định** → **Duyệt** rồi xác nhận | Hiện ngân sách còn lại, tiền lệ & cảnh báo liên phòng |
| **3** | `giamdoc` | **Nhật ký quyết định** → mở dòng mới nhất → **Cách kiểm tra** → **In tờ căn cứ** | Có **Theo quy chế nào** (*Bước này*), dòng "Bản ghi còn nguyên" (SHA-256), bản in kèm QR |
| **4** | `nv.mkt` | **Đề nghị của tôi** → **Xem Phiếu phê duyệt** (PDF) → quét QR hoặc mở `/v/<mã phiếu>` | Trang công khai (không cần đăng nhập) báo **Còn hiệu lực** |

![Một bản ghi của Nhật ký quyết định: ai quyết định, đã thấy gì và theo quy chế nào](../design/anh-hop-den-sha256.png)

### Hồi 2: Quy chế đổi, hệ thống báo trước

| Tài khoản | Thao tác | Kết quả cần thấy |
|---|---|---|
| `qt.quytrinh` | **Quản lý quy trình › Quy chế** → mở *Quy chế chi tiêu nội bộ* → **Đăng phiên bản mới** (`app/data/doanh-nghiep/quy-che-chi-tieu-v2.txt`), **Xem trước**, đăng → **So sánh với bản trước** → ở Điều 4 bấm **Mô phỏng thay đổi › Chạy mô phỏng** | Các liên kết bị ảnh hưởng tự đổi nhãn **Cần xem lại**; mô phỏng báo bao nhiêu hồ sơ năm nay đổi người duyệt mà chưa ghi hay đổi gì |

### Hồi 3: Thủ tục mới, nói bằng lời

| Tài khoản | Thao tác | Kết quả cần thấy |
|---|---|---|
| `qt.quytrinh` | **Quản lý quy trình › Tạo quy trình** → **Để AI vẽ theo mô tả** → **Vẽ giúp tôi** → làm các việc còn lại ghi ở dòng dưới cùng (chọn ai được gửi) → **Chạy thử** → **Đưa vào sử dụng** | Sinh trọn biểu mẫu, quy tắc DMN và sơ đồ BPMN **không viết mã**; `nv.mkt` gửi thử thấy đúng nhóm duyệt |

![Sơ đồ của một quy trình, với nút Chạy thử và Đưa vào sử dụng](../design/anh-khung-ve-full.png)

### Hồi 4: Kho cộng đồng

| Bước | Nơi thao tác | Thao tác & Kết quả |
|---|---|---|
| **1 · Tải gói ngành** | Kho cộng đồng (`hub/README.md`) | Tìm `"mua sắm"` → mở gói **Doanh nghiệp thương mại** (xem sơ đồ) → **Tải gói** → vào **Tên tổ chức › Mở thiết lập** (`quan.tri`), chọn các tệp giải nén và xem trước |
| **2 · Cài plugin ký số** | `.env` + **Tiện ích mở rộng** | Khai báo `PLUGIN_CATALOGS` & `PLUGIN_TRUSTED_KEYS` ([Cấu hình](CONFIGURATION.md)) → cài `mst-check` từ Danh mục *(máy ngoại tuyến nhập `/catalog/bundle.json`)* |

### Kịch bản phụ

Bộ mẫu trường đại học (`./scripts/init-env.sh --truong`, tài khoản `2280600001`, `canbo.ctsv`), đồ thị tri thức, dữ liệu của các phòng, lý do hay bị trả lại, tác động của một thay đổi và xuất chuẩn mở: xem các mục *Kịch bản phụ* trong [DEMO_SCRIPT.md](../DEMO_SCRIPT.md).

![Tra cứu tổ chức: một mục và mọi thứ liên quan mà người xem được phép thấy](../design/anh-ekg-do-thi.png)

### Bảng chấm 100 điểm: xem ở đâu

| Hạng mục (điểm) | Xem ở | Lệnh hoặc tệp kiểm tra |
|---|---|---|
| Vòng bán kết: kho mã nguồn công khai (5) | Kho GitHub `giabuh/PlacetFlow` | `git log --oneline`; [README.md](../../README.md) |
| Giấy phép OSI (10) | [LICENSE](../../LICENSE) (Apache-2.0), [NOTICE](../../NOTICE), [REUSE.toml](../../REUSE.toml), [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) | `node scripts/third-party.mts --check` |
| Bản phát hành (5) | [CHANGELOG.md](../../CHANGELOG.md), thẻ phát hành trên GitHub | `git tag` |
| Dựng từ mã nguồn (10) | Mục 3 của tài liệu này | `./scripts/up.sh`, rồi `./scripts/smoke.sh` |
| Thư viện nguồn mở (10) | [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md), bảng Công nghệ trong [README.md](../../README.md) | `app/package.json`, `docker-compose.yml` |
| Tài liệu (10) | [Mục lục tài liệu](../README.md), [ARCHITECTURE.md](../ARCHITECTURE.md), [ADR](../adr/) | `npm --prefix app test` (`app/test/governance.test.ts` kiểm tra SPDX, liên kết & `API_REFERENCE.md`) |
| Chung kết: độc đáo (10) | [PROBLEM.md](../PROBLEM.md), Hồi 1 và 2 ở trên | Nhật ký quyết định, Quy chế nối luật |
| Chung kết: hoàn thiện (10) | Mục 5 bên dưới, [LIMITATIONS.md](../LIMITATIONS.md) | `npm --prefix app test`, `./scripts/e2e-doanh-nghiep.sh` |
| Chung kết: thân thiện (10) | [USER_GUIDE.md](../USER_GUIDE.md), Hồi 3 ở trên | `node scripts/e2e-ui.mts` (1440px & 390px, kiểm tra trợ năng) |
| Chung kết: bền vững (10) | [CONFIGURATION.md](CONFIGURATION.md), [UPGRADING.md](UPGRADING.md), [DEPLOY_FOR_ORGANIZATION.md](DEPLOY_FOR_ORGANIZATION.md) | `./scripts/init-env.sh --sach "<Tên đơn vị>"` |
| Chung kết: trình diễn và cộng đồng (10) | [DEMO_SCRIPT.md](../DEMO_SCRIPT.md), [CONTRIBUTING.md](../../CONTRIBUTING.md), [.github/](../../.github/) | Mẫu Issues; đóng góp gói ngành & PlacetFlow Hub |

> Nền dữ liệu (cấu trúc, định nghĩa thống nhất, nguồn có thẩm quyền, quản trị tập trung): xem [bảng Nền dữ liệu](../ARCHITECTURE.md#nền-dữ-liệu). Bảng trên chỉ trỏ tới bằng chứng; điểm do Ban giám khảo quyết định.

---

## 5. Chạy Bộ Kiểm thử Tự động (Automated Verification)

```bash
# 1. Kiểm thử đơn vị, tích hợp, giao diện và quản trị (Unit, Parity, Design, Governance)
npm --prefix app test

# 2. Kiểm thử tính hợp lệ của cơ sở dữ liệu, RLS và sổ cái SQL
./scripts/test-sql.sh

# 3. Kiểm thử toàn trình E2E doanh nghiệp mẫu & đồ thị tri thức
node --test app/test/ekg-demo.test.ts
./scripts/e2e-doanh-nghiep.sh

# 4. Kiểm thử E2E bộ mẫu trường (khi cài --truong) và Chat nội bộ (COMPOSE_PROFILES=chat)
./scripts/e2e.sh
./scripts/e2e-tro-ly-chat.sh
```

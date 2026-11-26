<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hướng dẫn Chấm thi & Trình diễn Sản phẩm (Dành cho Ban giám khảo)

Tài liệu phục vụ Ban giám khảo Hội đồng Chấm thi Olympic Tin học Sinh viên Việt Nam (OLP) 2026 - Khối Phần mềm Nguồn mở.

---

## 1. Tổng quan Dự án
- **Tên dự án:** PlacetFlow (Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở).
- **Chủ đề OLP 2026:** Xây dựng hệ điều hành doanh nghiệp số (DX-OS).
- **Giấy phép:** Apache-2.0 (OSI-approved).
- **Kiến trúc:**
  - **Tầng 1 (Core Platform):** Keycloak (SSO/IAM), Apache APISIX (API Gateway), PostgreSQL + PostgREST (Dữ liệu & Auto API), SeaweedFS (S3 Blob Storage), Flowable Engine (Động cơ BPMN/DMN).
  - **Tầng 2 (Ứng dụng quy trình):** vẽ, chạy và duyệt quy trình nội bộ trên giao diện web; văn bản PDF có mã QR kiểm chứng, sổ ghi nối chuỗi băm, AI sàng lọc chịu quản trị (mô hình mặc định chạy trên máy chủ, Claude là lựa chọn bật thêm). Bản demo cài sẵn một doanh nghiệp mẫu; bộ mẫu trường đại học là ví dụ thứ hai. Điểm cốt lõi: mỗi quyết định duyệt có một **Tờ căn cứ** (ai duyệt, theo Điều nào của quy chế, trên số liệu nào), niêm phong trong sổ ghi chỉ thêm. Sổ cho biết hồ sơ không bị sửa, không cho biết quyết định đúng.

- **Bốn nguyên lý kỹ thuật của đề:** [bảng nguyên lý, nơi thể hiện, phần còn thiếu](../ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề).

---

## 2. Yêu cầu Môi trường
- **Hệ điều hành:** Linux (Ubuntu 22.04+ khuyến nghị), macOS, hoặc Windows (Git Bash hoặc WSL2).
- **Công cụ:**
  - `docker` (phiên bản 24+) và `docker compose` (v2.20+).
  - `bash`, `curl`, `jq`, Node.js 22+ (để nạp dữ liệu mẫu).
  - Bộ nhớ RAM tối thiểu: 4 GB (khuyến nghị 8 GB); ổ đĩa trống 5 GB.
  - `./scripts/doctor.sh` kiểm tra hết các yêu cầu trên.

---

## 3. Khởi chạy 1 Lệnh (Quick Start)
Thực thi các lệnh sau tại thư mục gốc của repository:

```bash
# 1. Kiểm tra máy: Docker, Compose, RAM, ổ đĩa, cổng, công cụ
./scripts/doctor.sh

# 2. Một lệnh: sinh .env với mật khẩu ngẫu nhiên, dựng Tầng 1 và Tầng 2, nạp dữ liệu mẫu (mặc định: doanh nghiệp mẫu)
./scripts/up.sh

# 3. Kiểm tra trạng thái hoạt động của các dịch vụ lõi (smoke test)
./scripts/smoke.sh
```

Chọn AI ở mục 3 của `.env` (`./scripts/init-env.sh` chép sẵn), bỏ dấu `#` của đúng một khối rồi chạy lại `./scripts/up.sh`: **A** mô hình chạy trên máy chủ (`COMPOSE_PROFILES=ollama`, không cần khóa, lần đầu tải khoảng 2,5 GB), **B** Claude (`LLM_PROVIDER=anthropic` và `ANTHROPIC_API_KEY`), hoặc **C** một dịch vụ theo chuẩn OpenAI như ChatGPT, Gemini, OpenRouter (`LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`). B và C gửi dữ liệu tới nhà cung cấp; số đo chất lượng chỉ có cho A và B ([Mô hình AI](../../README.md#mô-hình-ai)). Không chọn khối nào thì tính năng AI báo "không khả dụng" và luật DMN vẫn chạy.

Ở lần chạy đầu trên terminal, `./scripts/up.sh` hỏi `Chọn bản cài` (demo Doanh nghiệp mặc định, demo Trường học, hoặc bản sạch chỉ có tài khoản `quan.tri` và hỏi thêm tên đơn vị); đổi sau bằng `./scripts/reset-demo.sh` (hỏi lại và xóa dữ liệu demo; `--goi mac-dinh` hoặc `--goi truong` bỏ qua câu hỏi). Mở địa chỉ ra sẽ thấy trang giới thiệu PlacetFlow với nút "Đăng nhập" ở góc trên bên phải.

Hệ thống sẽ sẵn sàng phục vụ tại:
- **Một điểm vào chung (Ứng dụng Web, Cổng API APISIX & Đăng nhập Keycloak `/auth`):** [http://localhost:9080](http://localhost:9080)
- **Trang quản trị Keycloak (chỉ mở được trên máy chủ):** [http://127.0.0.1:8081/auth/admin](http://127.0.0.1:8081/auth/admin)

---

## 4. Kịch bản Trình diễn & Chấm thi (Showcase Scenario)

Bản cài mặc định là doanh nghiệp mẫu. Mật khẩu mọi tài khoản: biến `DEMO_USER_PASSWORD` trong `.env`. Một sợi chỉ qua ba hồi: đề nghị mua sắm 25 triệu đồng của Phòng Marketing. Kịch bản đủ lời thoại, thời gian và đường lui: [DEMO_SCRIPT.md](../DEMO_SCRIPT.md).

### Hồi 1: Tờ căn cứ của một quyết định
1. Đăng nhập `nv.mkt`, **Tạo đề nghị** › **Đề nghị mua sắm**: Loại chi **Thiết bị**, Số tiền `25000000`, Mã số thuế nhà cung cấp `9900100003`; **Kiểm tra trước khi gửi**, **Gửi đề nghị**.
2. Đăng nhập `tp.mkt`, **Hộp việc**, mở đề nghị: đọc bảng **Tác động nếu duyệt**, chọn **Duyệt**, **Xác nhận**.
3. Đăng nhập `giamdoc`, **Thiết kế & vận hành › Hộp đen quyết định**, mở dòng vừa có: mục **Căn cứ quy chế** liệt kê các Điều khoản mà quy trình thực thi (bước vừa quyết định mang nhãn **Bước này**); mục **Kiểm tra với sổ ghi** có ba dòng **Đạt**. Bấm **In tờ căn cứ**: bản in **Tờ căn cứ quyết định** có mã QR mở hồ sơ trong hệ thống (cần đăng nhập).
4. Đăng nhập `nv.mkt`, **Đề nghị của tôi**, mở đề nghị vừa duyệt, bấm **Xem văn bản** để mở phiếu phê duyệt (PDF); quét QR hoặc mở `http://localhost:9080/v/<mã phiếu>`: **Hợp lệ**.

### Hồi 2: Quy chế đổi, hệ thống báo trước
Đăng nhập `qt.quytrinh`, **Quản lý quy trình › Quy chế**, mở "Quy chế chi tiêu nội bộ", **Đăng phiên bản mới** với nội dung `app/data/doanh-nghiep/quy-che-chi-tieu-v2.txt`, **So sánh với bản trước** (Điều 4 đổi, các quy trình bị ảnh hưởng), các liên kết hiện **Cần xem lại**; ở Điều 4 bấm **Mô phỏng thay đổi**, **Chạy mô phỏng**: bao nhiêu đề nghị năm nay đổi người duyệt. Không có gì được ghi lại hay triển khai.

### Hồi 3: Thủ tục mới, nói bằng lời
`qt.quytrinh`, **Quản lý quy trình › Quy trình**, **Tạo quy trình**, mô tả thủ tục ở ô **Mô tả bằng lời, AI vẽ giúp**, **Vẽ giúp tôi**, bấm chip "Còn N việc trước khi triển khai" để mở **Việc cần làm** và sửa bằng **Đi tới** hoặc **Sửa giúp tôi** (nhóm được gửi: **Để mọi người cùng gửi**), **▶ Chạy thử**, **Triển khai bản mới**; rồi `nv.mkt` gửi một đề nghị và xem **Đề nghị của tôi** để thấy nó chờ nhóm duyệt nào (do khối **Duyệt** khai báo). Không viết mã.

### Hồi 4: Kho cộng đồng
Mở kho cộng đồng (`hub/README.md`), tìm "mua sắm" ở ô tìm kiếm, mở gói **Doanh nghiệp thương mại** (xem sơ đồ quy trình) rồi **Tải gói**; trong PlacetFlow, `quan.tri` mở **Gói ngành**, chọn các tệp đã giải nén để xem trước. Rồi thêm danh mục của kho vào `PLUGIN_CATALOGS` và khóa vào `PLUGIN_TRUSTED_KEYS` ([Cấu hình](CONFIGURATION.md)), mở trang **Plugin › Danh mục** và cài `mst-check` từ đó. Máy không ra mạng dùng `/catalog/bundle.json` của kho, nhập ở trang Plugin.

### Kịch bản phụ
Bộ mẫu trường đại học (`./scripts/init-env.sh --truong`, tài khoản `2280600001`, `canbo.ctsv`), đồ thị tri thức, liên thông dữ liệu, bài học, tác động thay đổi, bản sao số: các mục "Kịch bản phụ" trong [DEMO_SCRIPT.md](../DEMO_SCRIPT.md).

### Bảng chấm 100 điểm: xem ở đâu

| Hạng mục (điểm) | Xem ở | Lệnh hoặc tệp kiểm tra |
|---|---|---|
| Vòng bán kết: kho mã nguồn công khai (5) | Kho GitHub `giabuh/PlacetFlow` | `git log --oneline`; [README.md](../../README.md) |
| Giấy phép OSI (10) | [LICENSE](../../LICENSE) (Apache-2.0), [NOTICE](../../NOTICE), [REUSE.toml](../../REUSE.toml), [THIRD_PARTY_LICENSES.md](../THIRD_PARTY_LICENSES.md) | `node scripts/third-party.mjs --check` |
| Bản phát hành (5) | [CHANGELOG.md](../../CHANGELOG.md), thẻ phát hành trên GitHub | `git tag` |
| Dựng từ mã nguồn (10) | Mục 3 của tài liệu này | `./scripts/up.sh`, rồi `./scripts/smoke.sh` |
| Thư viện nguồn mở (10) | [THIRD_PARTY_LICENSES.md](../THIRD_PARTY_LICENSES.md), bảng Công nghệ trong [README.md](../../README.md) | `app/package.json`, `docker-compose.yml` |
| Tài liệu (10) | [Mục lục tài liệu](../README.md), [ARCHITECTURE.md](../ARCHITECTURE.md), [ADR](../adr/) | `npm --prefix app test`: `app/test/governance.test.js` kiểm tra các tệp quản trị và SPDX, liên kết tương đối và tiêu đề trong tài liệu còn tồn tại, và `docs/API_REFERENCE.md` liệt kê đúng các route máy chủ đăng ký |
| Chung kết: độc đáo (10) | [PROBLEM.md](../PROBLEM.md), hồi 1 và 2 ở trên | Hộp đen quyết định, Quy chế |
| Chung kết: hoàn thiện (10) | Mục 5 của tài liệu này, [LIMITATIONS.md](../LIMITATIONS.md) | `npm --prefix app test`, `./scripts/e2e-doanh-nghiep.sh` |
| Chung kết: thân thiện (10) | [USER_GUIDE.md](../USER_GUIDE.md), hồi 3 ở trên | `node scripts/e2e-ui.mjs` (mọi màn ở 1440 và 390 px, kiểm tra trợ năng) |
| Chung kết: bền vững (10) | [CONFIGURATION.md](CONFIGURATION.md), [UPGRADING.md](UPGRADING.md), [DEPLOY_FOR_ORGANIZATION.md](DEPLOY_FOR_ORGANIZATION.md) | `./scripts/init-env.sh --sach "<Tên đơn vị>"` |
| Chung kết: trình diễn và cộng đồng (10) | [DEMO_SCRIPT.md](../DEMO_SCRIPT.md), [CONTRIBUTING.md](../../CONTRIBUTING.md), [.github/](../../.github/) | Mẫu Issues; đóng góp gói ngành |

Nền dữ liệu (cấu trúc, định nghĩa thống nhất, nguồn có thẩm quyền, quản trị tập trung): [bảng Nền dữ liệu](../ARCHITECTURE.md#nền-dữ-liệu).

Bảng chỉ trỏ tới nơi bằng chứng nằm; điểm do Ban giám khảo quyết định.

---

## 5. Chạy Bộ Kiểm thử Tự động (Automated Verification)
Để kiểm tra độ tin cậy và sự tuân thủ kỹ thuật của dự án:

```bash
# Chạy kiểm thử đơn vị và tích hợp (Unit & Integration tests)
npm --prefix app test

# Chạy kiểm thử tính hợp lệ của cơ sở dữ liệu và sổ cái SQL
./scripts/test-sql.sh

# Chạy kiểm thử toàn trình End-to-End của bộ mẫu trường (cần bản cài --truong)
./scripts/e2e.sh

# Đồ thị tri thức: chốt số liệu demo (chạy từ app/), và e2e trên bản cài doanh nghiệp mẫu (bản mặc định)
node --test test/ekg-demo.test.js
./scripts/e2e-doanh-nghiep.sh

# Trợ lý trong Chat nội bộ (cần COMPOSE_PROFILES=chat)
./scripts/e2e-tro-ly-chat.sh
```

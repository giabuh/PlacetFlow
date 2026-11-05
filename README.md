<!-- SPDX-License-Identifier: Apache-2.0 -->
<h1 align="center">DX-OS Open-Core</h1>

<p align="center">
  Hệ điều hành chuyển đổi số trên lõi nguồn mở: nộp đề nghị, duyệt theo luật, cấp văn bản có mã QR mà bên thứ ba tự kiểm chứng được.
</p>

<p align="center">
  <a href="https://github.com/giabuh/CORE-DX/issues/new?template=bug_report.yml">Báo lỗi</a>
  ·
  <a href="https://github.com/giabuh/CORE-DX/issues/new?template=feature_request.yml">Đề xuất tính năng</a>
  ·
  <a href="./docs/">Tài liệu</a>
  ·
  <a href="./docs/guides/JUDGING_GUIDE.md">Hướng dẫn chấm thi</a>
</p>

<p align="center">
  <a href="https://github.com/giabuh/CORE-DX/actions/workflows/ci.yml"><img src="https://github.com/giabuh/CORE-DX/actions/workflows/ci.yml/badge.svg?branch=dev" alt="CI"/></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0"/></a>
  <a href="./REUSE.toml"><img src="https://img.shields.io/badge/REUSE-3.3-green.svg" alt="REUSE"/></a>
  <img src="https://img.shields.io/badge/Keycloak-26-4d4d4d" alt="Keycloak 26"/>
  <img src="https://img.shields.io/badge/Flowable-7.1-4d4d4d" alt="Flowable 7.1"/>
  <img src="https://img.shields.io/badge/Vue-3-42b883" alt="Vue 3"/>
</p>

Bài dự thi OLP Phần mềm Nguồn mở 2026: *Xây dựng Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở*.

## Điểm nổi bật

- **Văn bản kiểm chứng được:** PDF có mã QR; quét là biết *Hợp lệ*, *Hết hạn* hay *Đã thu hồi*. Sổ ghi nối chuỗi băm SHA-256, sửa sổ là bị phát hiện.
- **AI chịu quản trị:** luật DMN quyết định đủ điều kiện; AI chỉ nâng cảnh báo, không bao giờ tự duyệt hay từ chối.
- **Quy trình mới không viết mã:** vẽ trên khung vẽ, AI vẽ giúp từ lời mô tả, chạy thử ngay trên sơ đồ, nạp và xuất gói BPMN/DMN.
- **Dữ liệu liên thông có phân quyền:** người duyệt thấy dữ liệu tra từ các phòng ban; người gửi không bao giờ thấy.
- **Một lần đăng nhập cho mọi ứng dụng:** trang **Ứng dụng** mở DX-OS, Chat nội bộ (Mattermost) và trang tài khoản Keycloak mà không hỏi lại mật khẩu; bot DX-OS báo việc mới vào kênh của phòng duyệt và báo kết quả cho người gửi.
- **Một cổng vào zero-trust:** mọi truy cập qua APISIX `:9080`, kiểm token Keycloak trước khi tới dữ liệu và quy trình.
- **Một lệnh là chạy:** `./scripts/up.sh` dựng cả hai tầng và chờ đến khi sẵn sàng.
- **Dùng được ngoài trường học:** chế độ sạch cho mọi tổ chức, tự đổi tên và từ ngữ.

<details>
<summary><b>Mục lục</b></summary>

- [DX-OS là gì?](#dx-os-là-gì)
- [Chạy nhanh](#chạy-nhanh)
- [Công nghệ](#công-nghệ)
- [Kiến trúc](#kiến-trúc)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Lệnh thường dùng](#lệnh-thường-dùng)
- [Dùng cho ai](#dùng-cho-ai)
- [Mô hình AI](#mô-hình-ai)
- [Tài liệu](#tài-liệu)
- [Đóng góp](#đóng-góp)
- [Giấy phép](#giấy-phép)

</details>

## DX-OS là gì?

Ở nhiều trường, đăng ký giấy xác nhận đã trực tuyến nhưng sinh viên vẫn phải đến nhận bản in, và bên nhận (ngân hàng chính sách, Ban Chỉ huy quân sự phường) không có cách tự kiểm tra giấy thật hay giả. DX-OS cấp văn bản PDF có mã QR mà ai cũng quét để kiểm chứng, và để mỗi phòng ban tự dựng quy trình duyệt của mình trên cùng một lõi.

- **Tầng 1, nền tảng dịch vụ lõi (không có giao diện):** định danh/SSO, cổng API, dữ liệu có cấu trúc và phi cấu trúc, động cơ quy trình.
- **Tầng 2, ứng dụng duyệt và cấp văn bản:** giao diện web, BFF, worker AI và trang kiểm chứng công khai.

Bài toán, điểm mới và nguồn trích dẫn: [docs/PROBLEM.md](docs/PROBLEM.md).

## Chạy nhanh

Cần Docker 24+, Docker Compose v2.20+, khoảng 10 GB RAM trống, `curl` và `jq`.

```bash
git clone https://github.com/giabuh/CORE-DX.git && cd CORE-DX
./scripts/up.sh                  # sinh .env, kiểm tra máy, dựng và chờ healthy, in địa chỉ và tài khoản
```

Để bật AI, điền `ANTHROPIC_API_KEY` vào `.env` rồi chạy `docker compose up -d` (hoặc dùng model tại chỗ, xem [Mô hình AI](#mô-hình-ai)). Mở **http://localhost:9080**, mật khẩu mọi tài khoản thử là `DEMO_USER_PASSWORD` trong `.env`:

| Tài khoản | Thử gì |
|---|---|
| `2280600001` | Sinh viên: xin giấy xác nhận, nhờ AI điền giúp, tải PDF có QR |
| `canbo.ctsv` | Cán bộ CTSV: hộp việc, dữ liệu liên thông, duyệt và thu hồi giấy |
| `qt.quytrinh` | Quản trị quy trình: khung vẽ (**Quản lý quy trình** → **Tạo quy trình**), AI vẽ, ▶ Chạy thử, triển khai |
| `qt.hethong` | Quản trị hệ thống: người dùng, đơn vị, vai trò, trạng thái hệ thống |
| `admin` | Mọi chức năng trên một tài khoản |

Bật Chat nội bộ (tùy chọn, cần thêm khoảng 1 GB RAM): thêm dòng `COMPOSE_PROFILES=chat` vào `.env` rồi chạy lại `./scripts/up.sh`, sau đó mở trang **Ứng dụng** → **Chat**. Chi tiết: [Chat nội bộ](docs/guides/CONFIGURATION.md#chat-nội-bộ-mattermost).

Danh sách đủ các tài khoản và môi trường phát triển: [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md). Máy đã cài bản cũ: [docs/guides/UPGRADING.md](docs/guides/UPGRADING.md).

## Công nghệ

**Tầng 1**

| Dịch vụ lõi | Thành phần | Giấy phép |
|---|---|---|
| Định danh, SSO | Keycloak 26 | Apache-2.0 |
| Cổng API zero-trust | Apache APISIX 3.11 | Apache-2.0 |
| Dữ liệu có cấu trúc + API tự sinh | PostgreSQL 17 + pgvector, PostgREST 12 | PostgreSQL, MIT |
| Dữ liệu phi cấu trúc (S3) | SeaweedFS 3.80 | Apache-2.0 |
| Quy trình BPMN, luật DMN | Flowable REST 7.1 | Apache-2.0 |
| Chat nội bộ (tùy chọn, profile `chat`) | Mattermost Team Edition 12.0 | MIT (bản dựng Team Edition) |

**Tầng 2**

| Thành phần | Dùng để |
|---|---|
| Vue 3, Tailwind CSS 4, keycloak-js | Giao diện web |
| Node.js, Fastify | BFF: kiểm quyền từng việc, gọi Tầng 1, sinh PDF và QR (pdf-lib, qrcode) |
| Claude Haiku hoặc Ollama `qwen3:4b-instruct` | Điền giúp, sàng lọc, AI vẽ quy trình |

## Kiến trúc

<img src="docs/design/so-do-kien-truc-dxos.png" alt="Sơ đồ kiến trúc hệ thống DX-OS: Tầng 1 Keycloak, APISIX, PostgreSQL, SeaweedFS, Flowable; Tầng 2 Vue, BFF Fastify, worker AI, trang kiểm chứng QR" width="100%">

Mọi lời gọi từ bên ngoài đi qua cổng `:9080`; cổng của ứng dụng và Keycloak không mở ra ngoài. Luồng token, đường đi của một văn bản từ lúc xin đến lúc quét QR: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Lý do chọn từng thành phần: [docs/adr/](docs/adr/).

## Cấu trúc thư mục

```
CORE-DX/
├── app/
│   ├── server/        # BFF Fastify: API, worker AI, sinh PDF, khung vẽ quy trình
│   ├── web/           # Giao diện Vue 3 (src/), dữ liệu giả và script chụp ảnh (dev/)
│   ├── processes/     # Quy trình mẫu BPMN + DMN, triển khai lúc khởi động
│   ├── sql/           # Bảng, view và RLS (demo/: dữ liệu mẫu của trường)
│   └── eval/          # Bộ đo sàng lọc AI và trợ lý gợi ý quy trình
├── platform/          # Cấu hình Keycloak, APISIX, PostgreSQL
├── scripts/           # up.sh, reset-demo.sh, smoke.sh, e2e.sh, import-csv.sh…
├── docs/              # Kiến trúc, ADR, hướng dẫn, thiết kế giao diện
└── docker-compose.yml # Tầng 1 (app/compose.yml thêm Tầng 2)
```

## Lệnh thường dùng

```bash
./scripts/up.sh                 # dựng cả hệ thống
./scripts/smoke.sh              # kiểm tra dịch vụ lõi và quy tắc chặn của cổng
./scripts/e2e.sh                # chạy trọn luồng qua API
node scripts/e2e-ui.mjs         # mở mọi màn ở 1440 và 390 px, kèm kiểm tra trợ năng axe (cần Playwright)
./scripts/reset-demo.sh         # đưa dữ liệu demo về như mới cài (xóa mọi hồ sơ; giữ .env và model AI)
./scripts/import-csv.sh dt_sinh_vien app/data/students-sample.csv   # nạp danh sách sinh viên
cd app && npm test              # unit test
docker compose down             # dừng
```

## Dùng cho ai

**Người gửi**
- Xem danh mục quy trình theo phòng ban, có chuỗi bước và văn bản sẽ nhận.
- Mô tả bằng lời để AI điền biểu mẫu, kiểm tra rồi mới gửi.
- Theo dõi hồ sơ: ai duyệt, lúc nào, đang chờ bước nào.

**Người duyệt**
- Hộp việc lọc theo quy trình và nhãn AI; duyệt hàng loạt chỉ áp cho hồ sơ "Hợp lệ".
- Thấy dữ liệu tra từ các phòng ban và kết quả luật ngay trong hồ sơ.
- Thu hồi văn bản kèm lý do.

**Quản trị**
- Vẽ quy trình trên khung vẽ ([hướng dẫn](docs/guides/ADD_A_PROCESS.md)), nhờ **✦ AI vẽ quy trình**, **▶ Chạy thử** trên sơ đồ, **⇅ Nạp / Xuất** gói, triển khai có kiểm tra phiên bản.
- Quản lý người dùng, đơn vị, vai trò; đổi tên và từ ngữ của tổ chức; xem trạng thái sáu dịch vụ lõi.

**Bên nhận văn bản**
- Quét QR là mở trang công khai, không cần đăng nhập; thả tệp PDF để đối chiếu với sổ.

## Mô hình AI

Mặc định là **Claude Haiku 5.5** qua API của Anthropic. **Khi đó dữ liệu rời máy chủ:** mô tả, mục đích, ghi chú, dữ liệu phòng ban mà bước sàng lọc tra được và chữ trong tệp PDF được gửi tới Anthropic. Muốn mọi thứ ở lại máy chủ: đặt `LLM_PROVIDER=ollama` và chạy `docker compose --profile ollama up -d` (nên có GPU NVIDIA từ 4 GB VRAM).

Trên bộ đối chứng chưa dùng để chỉnh prompt, sàng lọc đúng 54/54 ca và trợ lý vẽ quy trình hợp lệ 12/12 ca. Cách đo và giới hạn: [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md).

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [Hướng dẫn chấm thi](docs/guides/JUDGING_GUIDE.md) | Dành cho Ban giám khảo: chạy, trình diễn, kiểm thử |
| [Kịch bản demo 10 phút](docs/demo-script.md), [15 phút](docs/guides/kich-ban-demo-15-phut.md) | Thuyết trình; đứng máy kèm đường lui |
| [Kiến trúc](docs/ARCHITECTURE.md), [ADR](docs/adr/) | Luồng token, luồng một văn bản; quyết định công nghệ |
| [Cấu hình](docs/guides/CONFIGURATION.md) | Tệp cấu hình, tên và từ ngữ, vai trò, nạp dữ liệu |
| [Thêm quy trình](docs/guides/ADD_A_PROCESS.md) | Tệp BPMN + bảng luật DMN |
| [Dùng cho tổ chức khác](docs/guides/DEPLOY_FOR_ORGANIZATION.md) | Triển khai sạch, không dữ liệu mẫu |
| [Đăng nhập Google](docs/guides/SSO_GOOGLE.md) | SSO bằng Google Workspace |
| [Mô hình AI và kết quả đo](docs/AI_EVALUATION.md) | Dữ liệu gửi đi, bộ đo, giới hạn |
| [Hạn chế đã biết](docs/LIMITATIONS.md) | Những gì bản hiện tại chưa làm |
| [Hệ thống giao diện](docs/design/DESIGN_SYSTEM.md) | Token, component, cách xem thử |
| [Môi trường phát triển](docs/DEVELOPMENT_SETUP.md), [Quy ước mã](docs/CODE_STYLE_GUIDE.md) | Cài đặt, test, quy ước |

## Đóng góp

Báo lỗi và đề xuất qua [Issues](https://github.com/giabuh/CORE-DX/issues) (có mẫu sẵn). Đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước khi gửi pull request. Lịch sử thay đổi: [CHANGELOG.md](CHANGELOG.md).

## Giấy phép

[Apache License 2.0](LICENSE). Thư viện và font của bên thứ ba (đều là giấy phép nguồn mở được OSI phê duyệt) ghi trong [NOTICE](NOTICE); các dịch vụ Tầng 1 chạy từ image Docker chính thức của từng dự án.

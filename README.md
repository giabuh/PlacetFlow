<!-- SPDX-License-Identifier: Apache-2.0 -->
<p align="center"><img src="docs/brand/logo.svg" width="96" alt="Logo PlacetFlow"/></p>

<h1 align="center">PlacetFlow</h1>

<p align="center">
  🇻🇳 <b>Tiếng Việt</b> · 🇬🇧 <a href="./README_EN.md">English</a>
</p>

<p align="center">
  PlacetFlow cho người duyệt xem trước tác động ngân sách và tiền lệ của một đề nghị, rồi lưu lại căn cứ tại thời điểm họ quyết định.
</p>

<p align="center">
  <a href="https://placetflow.hutech.online:8443">Dùng thử trực tuyến</a> ·
  <a href="#chạy-nhanh">Chạy nhanh</a> ·
  <a href="https://giabuh.github.io/PlacetFlow/">Trang tài liệu</a> ·
  <a href="./docs/guides/JUDGING_GUIDE.md">Hướng dẫn chấm thi</a> ·
  <a href="https://github.com/giabuh/PlacetFlow/issues/new?template=bug_report.yml">Báo lỗi</a>
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0"/></a>
  <a href="./REUSE.toml"><img src="https://img.shields.io/badge/REUSE-3.3-green.svg" alt="REUSE 3.3"/></a>
  <img src="https://img.shields.io/badge/Keycloak-26-4d4d4d" alt="Keycloak 26"/>
  <img src="https://img.shields.io/badge/Flowable-7.1-4d4d4d" alt="Flowable 7.1"/>
  <img src="https://img.shields.io/badge/Vue-3-42b883" alt="Vue 3"/>
</p>

Bài dự thi OLP Phần mềm Nguồn mở 2026 — *Xây dựng Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở (DX-OS Open-Core)*.

- **Dùng thử trực tuyến:** [https://placetflow.hutech.online:8443](https://placetflow.hutech.online:8443) · **Trang tài liệu:** [https://giabuh.github.io/PlacetFlow/](https://giabuh.github.io/PlacetFlow/) *(hoặc tự cài bằng 1 lệnh Docker ở mục [Chạy nhanh](#chạy-nhanh))*.

**Tài khoản dùng thử trên bản trực tuyến** (chỉ ba tài khoản công khai, không có quyền quản trị: người gửi, trưởng phòng duyệt, Ban Giám đốc; dữ liệu có thể được đặt lại bất kỳ lúc nào):

| Tài khoản | Vai trò | Mật khẩu |
|---|---|---|
| `nv.mkt` | Nhân viên Marketing (người gửi đề nghị) | DEMO_PASSWORD_TBD |
| `tp.mkt` | Trưởng phòng Marketing (người duyệt, xem Tác động nếu duyệt) | DEMO_PASSWORD_TBD |
| `giamdoc` | Ban Giám đốc (mở Hộp đen quyết định, in Tờ căn cứ) | DEMO_PASSWORD_TBD |

<p align="center">
  <img src="docs/design/anh-duyet-ho-so.png" alt="Trưởng phòng duyệt đề nghị mua sắm kèm bảng tác động ngân sách và tiền lệ"/>
  <br/>
  <sub>Luồng mua sắm: xem trước tác động ngân sách, tiền lệ chi tiêu và dữ liệu phòng ban trước khi ký duyệt</sub>
</p>

<details>
<summary><b>Xem thêm 4 màn hình chính</b></summary>

<table>
  <tr>
    <td width="50%"><img src="docs/design/anh-tong-quan.png" alt="Tổng quan lãnh đạo"/><br/><sub>Tổng quan lãnh đạo: số liệu 30 ngày và việc cần xử lý</sub></td>
    <td width="50%"><img src="docs/design/anh-khung-ve.png" alt="Khung vẽ quy trình"/><br/><sub>Khung vẽ không viết mã: mô tả thành BPMN/DMN chạy thử được</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/design/anh-phieu-mua-hang.png" alt="Liên thông hai chiều"/><br/><sub>Liên thông hai chiều: phiếu thay đổi dữ liệu giữa các phòng</sub></td>
    <td width="50%"><img src="docs/design/anh-tro-ly.png" alt="Trợ lý hỏi đáp"/><br/><sub>Trợ lý hỏi đáp theo quyền xem, kèm trích dẫn tới từng hồ sơ</sub></td>
  </tr>
</table>

</details>

<details>
<summary><b>Mục lục</b></summary>

- [Bản đồ DX-OS & Plugin cắm/rút](#bản-đồ-dx-os--plugin-cắmrút)
- [Chạy nhanh](#chạy-nhanh)
- [Kiến trúc & Công nghệ](#kiến-trúc--công-nghệ)
- [Cấu trúc thư mục & Lệnh thường dùng](#cấu-trúc-thư-mục--lệnh-thường-dùng)
- [Mô hình AI](#mô-hình-ai)
- [Tài liệu, Đóng góp & Giấy phép](#tài-liệu-đóng-góp--giấy-phép)

</details>

## Bản đồ DX-OS & Plugin cắm/rút

PlacetFlow tách **Tầng 1** (dịch vụ lõi không giao diện) khỏi **Tầng 2** (4 không gian **H–P–D–I**) và mở rộng nghiệp vụ ở **Tầng 3** bằng gói ngành (`app/goi/`) cùng plugin ngoài lõi (`plugins/`).

| Không gian | PlacetFlow thể hiện |
|---|---|
| **[H] Con người số** | SSO Keycloak, xác nhận passkey, cổng ứng dụng và Chat Mattermost tùy chọn (nhắc quá hạn theo quyền xử lý, trợ lý chat). |
| **[P] Quy trình số** | Khung vẽ BPMN 2.0 / DMN 1.3 không viết mã, chạy thử tại chỗ, chặn tự duyệt, và **Quy chế nối luật** (đổi Điều → báo *Cần xem lại* + mô phỏng). |
| **[D] Dữ liệu số** | Đồ thị EKG phân quyền tận dòng (RLS), xuất **W3C JSON-LD 1.1** và **ETSI NGSI-LD**; **Hộp đen quyết định** (có outbox phục hồi) niêm phong **SHA-256** và cấp PDF có mã **QR**. |
| **[I] Trí tuệ số** | Trợ lý AI *Human-in-the-loop*: suy luận trên dữ liệu được xem, soạn/sửa nháp nhiều lượt, duyệt nhanh 3 trạng thái, đề xuất sửa biểu mẫu — không tự duyệt hay triển khai. |

**Ví dụ plugin cắm/rút (`mst-check`):** [Kiểm tra mã số thuế](plugins/mst-check/README.md) chạy ngoài lõi (Python), kéo việc `external-worker` qua môi giới `pluginBroker` (`/api/plugin/jobs/*`) bằng client `plugin-mst-check`, chỉ đọc `mstNcc` của luồng mua sắm. Quản trị bật/tắt ngay tại **Quản trị › Plugin** (danh mục ký số Ed25519 ở `catalog/`) không sửa mã lõi; khi tắt, khung vẽ tự ẩn khối và chặn triển khai.

Chi tiết: [Kiến trúc & 4 nguyên lý kỹ thuật](docs/ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề) · [Bài toán](docs/PROBLEM.md) · [ADR 0001–0015](docs/adr/) · [4 nguyên lý thiết kế (i)–(iv) và cách bật từng profile](docs/ARCHITECTURE.md#nguyên-lý-thiết-kế-dx-os-i-iv).

## Chạy nhanh

**Yêu cầu:** Docker 24+, Compose v2.20+, 4 GB RAM (8 GB nếu bật Ollama), 5 GB đĩa, `curl`, `jq`, Node.js 22.18+. Kiểm máy trước bằng `./scripts/doctor.sh`. Lần chạy đầu mất khoảng 10 phút (kéo image, dựng và nạp dữ liệu mẫu).

```bash
git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow
./scripts/up.sh       # sinh .env, dựng từ mã nguồn Tầng 1 + Tầng 2, nạp doanh nghiệp mẫu (hỏi chọn 1/2/3: bấm Enter để lấy 1)
./scripts/smoke.sh    # kiểm dịch vụ lõi và quy tắc chặn zero-trust
```

`up.sh` hỏi một câu chọn bản cài: **1** Demo doanh nghiệp (mặc định), **2** Demo trường học, **3** Bản sạch (chỉ tài khoản `quan.tri`). Cảnh báo "install scripts blocked" của `npm ci` khi dựng là bình thường, không ảnh hưởng kết quả.

Mở **[http://localhost:9080](http://localhost:9080)** (mật khẩu tài khoản thử là `DEMO_USER_PASSWORD` trong `.env`).

**Thử luồng mua sắm (2 phút):** `nv.mkt` gửi **Đề nghị mua sắm** → `tp.mkt` xem **Tác động nếu duyệt** và duyệt → `giamdoc` mở **Hộp đen quyết định** và bấm **In tờ căn cứ**.

| Tài khoản | Vai trò | Thử nhanh |
|---|---|---|
| `nv.mkt` | Nhân viên Marketing | Gửi đề nghị mua sắm, nhờ trợ lý soạn nháp |
| `tp.mkt` | Trưởng phòng Marketing | Xem tác động ngân sách, duyệt hoặc duyệt nhanh |
| `giamdoc` | Ban Giám đốc | Duyệt vượt cấp, mở Hộp đen, đồ thị EKG, JSON-LD |
| `qt.quytrinh` | Quản trị quy trình | Quy chế nối luật, Khung vẽ, **▶ Chạy thử** |
| `qt.hethong` | Quản trị hệ thống | Người dùng, đơn vị, vai trò, **Plugin**, trạng thái lõi |

<details>
<summary><b>Tài khoản khác, bộ mẫu trường đại học và cài sạch</b></summary>

- Tài khoản doanh nghiệp khác: `nv.kho`, `tp.kho`, `nv.mh`, `tp.mh` (xác nhận phiếu thay đổi nhà cung cấp), `ketoan`, `admin`.
- Đổi bộ mẫu hoặc cài sạch: `./scripts/reset-demo.sh --goi doanh-nghiep`, `./scripts/reset-demo.sh --goi truong` (`2280600001`, `canbo.ctsv`, `bgd.hieutruong`), hoặc `./scripts/init-env.sh --sach "<Tên đơn vị>"`.
- Bật Chat nội bộ Mattermost (~1 GB RAM): thêm `COMPOSE_PROFILES=chat` vào `.env` rồi chạy lại `./scripts/up.sh`.
- Chi tiết: [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md) · [docs/guides/UPGRADING.md](docs/guides/UPGRADING.md).

</details>

## Kiến trúc & Công nghệ

![Sơ đồ kiến trúc PlacetFlow](docs/design/so-do-kien-truc.svg)

*Mọi truy cập qua cổng APISIX `:9080`; dữ liệu và AI mặc định ở lại trên máy chủ. [Kiến trúc chi tiết →](docs/ARCHITECTURE.md) · [ADR →](docs/adr/)*

| Tầng | Thành phần nguồn mở | Vai trò |
|---|---|---|
| **Tầng 1 — Định danh & Cổng** | Keycloak 26, Apache APISIX 3.11 | SSO, passkey, kiểm JWT zero-trust, tách danh tính người / dịch vụ / plugin ([0001](docs/adr/0001-keycloak.md), [0002](docs/adr/0002-apisix.md)) |
| **Tầng 1 — Dữ liệu & Tệp** | PostgreSQL 17 + pgvector, PostgREST 12, SeaweedFS 3.80 | OLTP, RLS tận dòng, sổ cái SHA-256, S3 ([0003](docs/adr/0003-postgrest.md), [0004](docs/adr/0004-seaweedfs.md), [0007](docs/adr/0007-so-ghi-postgresql.md), [0008](docs/adr/0008-moc-so-ghi.md)) |
| **Tầng 1 — Quy trình** | Flowable 7.1 | BPMN 2.0 / DMN 1.3, external-worker cho plugin ([0005](docs/adr/0005-flowable.md)) |
| **Tầng 2 — Add-on tùy chọn** (`app/compose.yml`, mỗi cái một profile) | Mattermost 12.0.2 (`chat`), Node-RED 4.1 (`noi`), ClamAV 1.4 (`scan`), DuckDB 2.0.1 (`lake`), plugin ngoài lõi (`plugin-mst`) | Chat nhắc việc, nguồn cảm biến mô phỏng, quét mã độc tệp tải lên, kho Parquet cho lịch sử; mặc định không chạy cái nào |
| **Tầng 2 — Ứng dụng & AI** | TypeScript (`strict`), Vue 3 (`<script setup lang="ts">`), Tailwind CSS 4, Node.js 22.18+, Fastify 5, Ollama `qwen3:4b-instruct` | Web, khung vẽ, BFF chạy `.ts`/`.mts` trực tiếp trên Node 22.18+, Hộp đen, EKG, PDF/QR, AI tại chỗ ([0006](docs/adr/0006-ollama-qwen3.md), [0009](docs/adr/0009-hop-den-quyet-dinh.md), [0010](docs/adr/0010-ban-sao-so.md)) |

## Cấu trúc thư mục & Lệnh thường dùng

```text
PlacetFlow/
├── app/               # Tầng 2: BFF (server/), Vue 3 (web/), gói ngành (goi/), BPMN/DMN (processes/), SQL (sql/), bộ đo AI (eval/)
├── platform/          # Tầng 1: Keycloak, APISIX, PostgreSQL
├── plugins/           # Plugin ngoài lõi: mst-check (Python), mau-node (Node.js / TypeScript)
├── catalog/           # Danh mục plugin chính thức có chữ ký Ed25519
├── website/           # Trang tài liệu VitePress (GitHub Pages)
├── scripts/           # up.sh, doctor.sh, smoke.sh, reset-demo.sh, e2e-*.sh, plugin-*.mts, third-party.mts
├── docs/              # Tài liệu, ADR (0001–0015), JSON Schema & OpenAPI (schema/)
└── docker-compose.yml # Dựng Tầng 1 (app/compose.yml thêm Tầng 2)
```

```bash
./scripts/up.sh                 # dựng hệ thống từ mã nguồn
./scripts/smoke.sh              # kiểm dịch vụ lõi và cổng zero-trust
./scripts/e2e-doanh-nghiep.sh   # e2e doanh nghiệp mẫu
./scripts/e2e-plugin.sh         # e2e vòng đời và môi giới plugin
./scripts/reset-demo.sh         # đặt lại dữ liệu demo (giữ model AI)
cd app && npm test              # unit, parity, design và governance test
cd app && npm run typecheck     # kiểm tra kiểu TypeScript (app, scripts, plugins)
docker compose down             # dừng hệ thống
```

## Mô hình AI

Mô hình **tại chỗ qua Ollama** (`LLM_PROVIDER=ollama`, `qwen3:4b-instruct`, ~2,5 GB lần đầu) là lựa chọn mặc định về cấu hình nhưng **container Ollama là tùy chọn, không bật sẵn**: bật bằng `COMPOSE_PROFILES=ollama`; khi đó không cần khóa API và không gửi dữ liệu ra ngoài. Chưa bật profile `ollama` thì tính năng AI báo "không khả dụng", luật DMN vẫn chạy bình thường. Chọn chế độ ở mục 3 của [`.env.example`](.env.example), áp dụng bằng `docker compose up -d --wait app`:

| Chế độ | Biến trong `.env` | Phạm vi |
|---|---|---|
| **Tại chỗ (tùy chọn, bật profile)** | `COMPOSE_PROFILES=ollama`, `LLM_PROVIDER=ollama` | Mọi tác vụ chạy trên máy chủ; thêm `COMPOSE_PROFILES=embed` + `EMBED_MODEL=bge-m3` (MIT, ~1,2 GB) cho `pgvector` nội bộ |
| **Haiku riêng cho Trợ lý web** | Giữ `LLM_PROVIDER=ollama`, thêm `WEB_ASSISTANT_LLM_PROVIDER=anthropic`, `WEB_ASSISTANT_LLM_MODEL=claude-haiku-5-5`, `ANTHROPIC_API_KEY` (tùy chọn `WEB_ASSISTANT_ANTHROPIC_EFFORT`) | Chỉ Trợ lý web (hỏi đáp, soạn/sửa nháp, phân loại việc, soạn yêu cầu bổ sung) dùng Haiku; sàng lọc, AI vẽ, bản tin và Mattermost vẫn chạy Ollama. Bỏ trống `WEB_ASSISTANT_LLM_*` để kế thừa hệ thống |
| **Dự phòng / toàn bộ Claude** | `LLM_FALLBACK=anthropic` (chỉ gọi khi Ollama lỗi, gắn nhãn **Dùng AI ngoài**) hoặc `LLM_PROVIDER=anthropic` | Gửi ngữ cảnh tới Anthropic ở các lượt dùng Claude |
| **Chuẩn OpenAI** | `LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | OpenAI, Gemini, OpenRouter, Groq… (chưa có bộ số đo riêng) |

Số đo tóm tắt — đánh giá hồ sơ: Ollama 20/22, Haiku 54/54; hỏi đáp: Ollama tập chỉnh 32/32, Haiku 10/12 (kèm bộ đối chiếu 12 tình huống Trợ lý web); AI vẽ quy trình: Ollama 9/10, Haiku 12/12. Chi tiết: [docs/guides/CONFIGURATION.md](docs/guides/CONFIGURATION.md) · [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md).

**Làm việc qua Claude hoặc ChatGPT (tùy chọn):** bật `MCP_ENABLED=1`, người dùng nối trợ lý AI của mình vào PlacetFlow, đăng nhập bằng tài khoản của mình và xem việc, gửi, duyệt bằng lời dưới đúng quyền của họ; việc ghi chạy hai bước, việc tác động cao chỉ có đường dẫn sang web. [Cách nối →](docs/guides/CONFIGURATION.md#cửa-mcp-claude-chatgpt)

## Tài liệu, Đóng góp & Giấy phép

Mục lục đầy đủ: [docs/README.md](docs/README.md).

| Tài liệu | Nội dung |
|---|---|
| [Hướng dẫn chấm thi](docs/guides/JUDGING_GUIDE.md) | Bảng điểm BTC, chạy nhanh, kiểm thử |
| [Lộ trình trải nghiệm nhanh](docs/DEMO_SCRIPT.md) | Đi trọn một luồng mua sắm từ gửi đến đối chiếu QR |
| [Kiến trúc](docs/ARCHITECTURE.md) & [ADR](docs/adr/) | Luồng token, Hộp đen, EKG, plugin ngoài lõi |
| [Hướng dẫn sử dụng](docs/USER_GUIDE.md) & [Viết plugin](docs/guides/VIET_PLUGIN.md) | Vai trò người dùng và phát triển plugin |
| [Tài liệu API](docs/API_REFERENCE.md) & [Triển khai sạch](docs/guides/DEPLOY_FOR_ORGANIZATION.md) | Route BFF, cài `--sach` và HTTPS |

- **Đóng góp, Lộ trình & Bảo mật:** [Issues](https://github.com/giabuh/PlacetFlow/issues) · [ROADMAP.md](ROADMAP.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md).
- **Giấy phép:** **[Apache License 2.0](LICENSE)**, tuân thủ **[REUSE 3.3](REUSE.toml)** ([LICENSES/](LICENSES/)). Phần chép ngoài: `CC-BY-4.0` (`CODE_OF_CONDUCT.md`), `OFL-1.1` (font Inter / Be Vietnam Pro), `ISC` (icon Lucide). **Kê khai giấy phép** (thư viện, image Docker, mô hình AI): [NOTICE](NOTICE) · [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md). Giới hạn đã biết: [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

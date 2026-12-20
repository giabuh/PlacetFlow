<!-- SPDX-License-Identifier: Apache-2.0 -->
<p align="center"><img src="docs/brand/logo.svg" width="96" alt="Logo PlacetFlow"/></p>

<h1 align="center">PlacetFlow</h1>

<p align="center">
  🇻🇳 <b>Tiếng Việt</b> · 🇬🇧 <a href="./README_EN.md">English</a>
</p>

<p align="center"><b>Nền tảng chuyển đổi số lõi nguồn mở.</b></p>

<p align="center">
  PlacetFlow – Nền tảng chuyển đổi số lõi nguồn mở, cho phép tổ chức linh hoạt kiến tạo và số hóa quy trình theo đặc thù nghiệp vụ và nhu cầu thực tế, chuyển từ vận hành thủ công sang hệ sinh thái vận hành số với dữ liệu liên thông, khả năng mở rộng không ngừng, tích hợp đồ thị tri thức doanh nghiệp (EKG) giúp kết nối tri thức, phân tích tác động, hỗ trợ ra quyết định có căn cứ và lưu giữ bằng chứng minh bạch, có thể truy xuất và kiểm chứng.
</p>

<p align="center">
  <a href="https://github.com/giabuh/PlacetFlow/actions/workflows/ci.yml"><img src="https://github.com/giabuh/PlacetFlow/actions/workflows/ci.yml/badge.svg" alt="Trạng thái CI"/></a>
  <a href="https://github.com/giabuh/PlacetFlow/releases"><img src="https://img.shields.io/github/v/release/giabuh/PlacetFlow?label=b%E1%BA%A3n%20ph%C3%A1t%20h%C3%A0nh" alt="Bản phát hành mới nhất"/></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0"/></a>
  <a href="./REUSE.toml"><img src="https://img.shields.io/badge/REUSE-3.3-green.svg" alt="REUSE 3.3"/></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Docker%20Compose-v2.20%2B-2496ED?logo=docker&logoColor=white" alt="Docker Compose v2.20+"/>
  <img src="https://img.shields.io/badge/Node.js-22.18%2B-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 22.18+"/>
  <img src="https://img.shields.io/badge/Vue-3-42b883?logo=vuedotjs&logoColor=white" alt="Vue 3"/>
  <img src="https://img.shields.io/badge/PostgreSQL-17%20%2B%20pgvector-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 17 + pgvector"/>
  <img src="https://img.shields.io/badge/Keycloak-26-4d4d4d?logo=keycloak" alt="Keycloak 26"/>
  <img src="https://img.shields.io/badge/Flowable-7.1-4d4d4d" alt="Flowable 7.1"/>
  <img src="https://img.shields.io/badge/Ollama-qwen3%3A4b-000000?logo=ollama" alt="Ollama qwen3:4b"/>
</p>

<p align="center">
  <a href="https://placetflow.hutech.online:8443"><b>Dùng thử trực tuyến</b></a> ·
  <a href="#dành-cho-giám-khảo">Dành cho giám khảo</a> ·
  <a href="#chạy-nhanh">Chạy nhanh</a> ·
  <a href="https://giabuh.github.io/PlacetFlow/">Trang tài liệu</a> ·
  <a href="#giới-hạn-đã-biết">Giới hạn đã biết</a>
</p>

<p align="center">
  <a href="https://placetflow.hutech.online:8443">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.png"/>
      <img src="docs/brand/banner.png" alt="PlacetFlow, nền tảng chuyển đổi số lõi nguồn mở: từ vận hành thủ công đến vận hành số, có căn cứ từng bước. Một dòng quy trình đi qua đồ thị tri thức doanh nghiệp (quy chế, ngân sách, phòng ban, nhà cung cấp, thiết bị IT/OT) và kết thúc ở dấu niêm phong PLACET kiểm chứng được bằng SHA-256"/>
    </picture>
  </a>
</p>

Doanh nghiệp nhỏ duyệt chi qua chat, email và chữ ký tay; mỗi phòng giữ dữ liệu ở một phần mềm riêng, nên người ký thường không thấy đủ căn cứ. PlacetFlow là một lõi DX-OS đặt lên trên các phần mềm đang có, không bắt bỏ chúng: quy trình, dữ liệu liên thông và bằng chứng nằm chung một nền. Khi bật thêm phân hệ tùy chọn **Kênh khách hàng** trong **Cài đặt**, các luồng tiếp nhận và tư vấn khách từ Facebook/Messenger cũng đi qua chính lõi EKG, Quy chế, quy trình BPMN/DMN và Hộp đen SHA-256 này. Bộ mẫu đi kèm gồm doanh nghiệp và trung tâm đào tạo; đổi sang ngành khác là đổi gói dữ liệu (`app/goi/`), không đổi mã.

<table>
  <tr>
    <td width="33%" valign="top"><b>01 · Thấy trước khi ký</b><br/><br/>Trợ lý soi giá so với các lần mua trước, ngân sách còn lại và quan hệ nhà cung cấp giữa các phòng; hỗ trợ đọc ảnh/PDF báo giá và sinh mã VietQR sau khi duyệt. Mọi con số do cơ sở dữ liệu tính, bấm vào là thấy nguồn.</td>
    <td width="33%" valign="top"><b>02 · Khóa căn cứ sau khi ký</b><br/><br/>Mỗi quyết định (duyệt chi, duyệt bài hay chốt tư vấn khách) được ghi vào hộp đen nối chuỗi SHA-256. Văn bản cấp ra có mã QR: ai cũng quét để kiểm, sửa 1 byte là bị phát hiện.</td>
    <td width="33%" valign="top"><b>03 · Nối dữ liệu các phòng</b><br/><br/>Dữ liệu từ Excel hay phần mềm riêng của từng phòng được quy về một đồ thị tổ chức (EKG), có nguồn gốc. Hai phòng ghi lệch thì lập phiếu cho chủ dữ liệu xác nhận, không tự ghi đè.</td>
  </tr>
</table>

AI chỉ chuẩn bị, người quyết định: trợ lý không tự gửi, không tự duyệt và không tự sửa quy trình.

## Dành cho giám khảo

1. **Mở bản chạy sẵn:** <https://placetflow.hutech.online:8443>. Tài khoản thử và mật khẩu được gửi kèm hồ sơ.
2. **Đi một vòng vận hành nội bộ (5 phút):** nhân viên gửi **Đề nghị mua sắm** (có thể đọc ảnh/PDF báo giá bằng Vision AI) → trưởng phòng xem gợi ý và *Tác động nếu duyệt* rồi quyết → xem mã **VietQR** thanh toán, giám đốc mở *Hộp đen quyết định* và quét mã QR trên văn bản đã cấp. Từng bước ở [Lộ trình trải nghiệm nhanh](docs/DEMO_SCRIPT.md).
3. **Thử phân hệ mở rộng Kênh khách hàng (khi bật trong Cài đặt):** mở **Kênh khách hàng** → bấm **Thử chat** hỏi giá (trả đúng giá EKG) rồi nhắn *"giảm cho em 30% nhé"* (tự mở hồ sơ vào **Việc cần xử lý** theo bảng DMN chia khách sửa được trên **Khung vẽ**) → tư vấn viên bấm **Nhận khách** (trả lời tự động tạm dừng), xem gợi ý trích Quy chế từ Trợ lý hỗ trợ và **Chốt** → đối chiếu khối bằng chứng hội thoại trong **Hộp đen quyết định** (`verify_ledger = ok`).
4. **Tự cài bằng Docker:** mục [Chạy nhanh](#chạy-nhanh).
5. **Tài liệu kỹ thuật & đối chiếu:** [Hướng dẫn chấm thi](docs/guides/JUDGING_GUIDE.md) · số đo AI ở [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md) · việc chưa làm ở [Giới hạn đã biết](#giới-hạn-đã-biết).

## Ảnh màn hình

**Tài khoản dùng thử trên bản trực tuyến** (chỉ ba tài khoản công khai, không có quyền quản trị: người gửi, trưởng phòng duyệt, Ban Giám đốc; dữ liệu có thể được đặt lại bất kỳ lúc nào):

| Tài khoản | Vai trò | Mật khẩu |
|---|---|---|
| `nv.mkt` | Nhân viên Marketing (người gửi đề nghị) | `placet@123` |
| `tp.mkt` | Trưởng phòng Marketing (người duyệt, xem Tác động nếu duyệt) | `placet@123` |
| `giamdoc` | Ban Giám đốc (mở Hộp đen quyết định, in Tờ căn cứ) | `placet@123` |

<p align="center">
  <img src="docs/design/anh-duyet-ho-so.png" alt="Trưởng phòng duyệt đề nghị mua sắm kèm gợi ý của trợ lý và bảng tác động ngân sách"/>
  <br/>
  <sub>Trưởng phòng mở một đề nghị: gợi ý của trợ lý ở trên, tác động ngân sách ở bên phải</sub>
</p>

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

<details>
<summary><b>Mục lục</b></summary>

- [Dành cho giám khảo](#dành-cho-giám-khảo)
- [Ảnh màn hình](#ảnh-màn-hình)
- [Bản đồ DX-OS & Plugin cắm/rút](#bản-đồ-dx-os--plugin-cắmrút)
- [Chạy nhanh](#chạy-nhanh)
- [Kiến trúc & Công nghệ](#kiến-trúc--công-nghệ)
- [Cấu trúc thư mục & Lệnh thường dùng](#cấu-trúc-thư-mục--lệnh-thường-dùng)
- [Mô hình AI](#mô-hình-ai)
- [Giới hạn đã biết](#giới-hạn-đã-biết)
- [Tài liệu](#tài-liệu)
- [Đóng góp](#đóng-góp)
- [Giấy phép](#giấy-phép)

</details>

## Bản đồ DX-OS & Plugin cắm/rút

PlacetFlow tách **Tầng 1** (dịch vụ lõi không giao diện) khỏi **Tầng 2** (4 không gian **H–P–D–I**) và mở rộng nghiệp vụ ở **Tầng 3** bằng gói ngành (`app/goi/`) cùng plugin ngoài lõi (`plugins/`).

| Không gian | PlacetFlow thể hiện |
|---|---|
| **[H] Con người số** | SSO Keycloak, xác nhận passkey, cổng ứng dụng, tiếp quản hội thoại khách 1-1 ngay trong hộp việc và Chat Mattermost tùy chọn (nhắc quá hạn theo quyền xử lý, trợ lý chat). |
| **[P] Quy trình số** | Khung vẽ BPMN 2.0 / DMN 1.3 không viết mã (kể cả duyệt bài và chia khách theo chi nhánh/sản phẩm), chạy thử tại chỗ, chặn tự duyệt, và **Quy chế nối luật** (đổi Điều → báo *Cần xem lại* + mô phỏng). |
| **[D] Dữ liệu số** | Đồ thị EKG phân quyền tận dòng (RLS), xuất **W3C JSON-LD 1.1** và **ETSI NGSI-LD**; **Hộp đen quyết định** (có outbox phục hồi) niêm phong **SHA-256** và cấp PDF có mã **QR**. |
| **[I] Trí tuệ số** | Trợ lý AI *Human-in-the-loop*: suy luận trên dữ liệu được xem, soạn/sửa nháp nhiều lượt, duyệt nhanh 3 trạng thái, đọc báo giá Vision, đề xuất sửa biểu mẫu và hỗ trợ tư vấn viên bám Quy chế — không tự duyệt hay triển khai. |

**Ví dụ plugin cắm/rút (`mst-check`):** [Kiểm tra mã số thuế](plugins/mst-check/README.md) chạy ngoài lõi (Python), kéo việc `external-worker` qua môi giới `pluginBroker` (`/api/plugin/jobs/*`) bằng client `plugin-mst-check`, chỉ đọc `mstNcc` của luồng mua sắm. Quản trị bật/tắt ngay tại **Quản trị › Plugin** (danh mục ký số Ed25519 ở `catalog/`) không sửa mã lõi; khi tắt, khung vẽ tự ẩn khối và chặn triển khai.

**Phân hệ tùy chọn — Kênh khách hàng (`#/truyen-thong`):** bật/tắt bằng một công tắc trong **Cài đặt** (khi tắt thì ẩn khỏi thanh bên và bỏ qua webhook). Khi bật, phân hệ cắm trực tiếp vào 4 trụ lõi sẵn có:
- **Soạn bài & duyệt đăng có căn cứ:** soạn 3 bước từ dữ liệu EKG (gộp 1 bài hoặc tách riêng thành từng bản thảo), dựng poster từ ảnh thực tế, soi Quy chế chống bịa giá/ưu đãi/từ cấm rồi trình duyệt trên Flowable và đăng qua Facebook Graph API v21.0 (hoặc chế độ **Sandbox** khi diễn tập).
- **Tiếp nhận & tư vấn trên hộp việc lõi:** trả lời tự động bám EKG (hỗ trợ bong bóng chọn nhanh theo ngữ cảnh bài đăng, chia sẻ SĐT 1 chạm, chống lặp khi tương tác nhiều bài); khi khách để lại SĐT, xin giảm giá ngoài bảng giá chuẩn hoặc muốn gặp người thì mở **một hồ sơ duy nhất** chia theo bảng luật DMN sang **Việc cần xử lý** (giao diện 3 cột có Trợ lý hỗ trợ trích Quy chế, chặn 2 người cùng nhận, tự dừng bot khi nhân viên nhắn kể cả từ ứng dụng Facebook).
- **Chăm sóc tự động & niêm phong Hộp đen:** chạy lịch chăm sóc sau tư vấn (nhắc trong 24 giờ hoặc lịch theo dõi có mở việc gọi lại; tự dừng khi khách từ chối/chốt) và khóa khối bằng chứng `kenhKhach` (`traLoiTuDong` kèm căn cứ EKG, `biChan`, `baiId`, `chamSoc`) vào `api.hop_den` nối chuỗi SHA-256.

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
| `giamdoc` | Ban Giám đốc | Duyệt vượt cấp, mở Hộp đen, đồ thị EKG, JSON-LD, bật/tắt Kênh khách hàng trong Cài đặt |
| `qt.quytrinh` | Quản trị quy trình | Quy chế nối luật, Khung vẽ BPMN/DMN, **▶ Chạy thử** |
| `qt.hethong` | Quản trị hệ thống | Người dùng, đơn vị, vai trò, **Plugin**, trạng thái lõi |

<details>
<summary><b>Tài khoản khác, gói ngành (Doanh nghiệp / Đào tạo / Trường học), cấu hình Facebook và cài sạch</b></summary>

- Tài khoản doanh nghiệp khác: `nv.kho`, `tp.kho`, `nv.mh`, `tp.mh` (xác nhận phiếu thay đổi nhà cung cấp), `ketoan`, `admin`.
- Đổi bộ mẫu hoặc cài sạch: `./scripts/reset-demo.sh --goi doanh-nghiep`, `./scripts/reset-demo.sh --goi truong` (`2280600001`, `canbo.ctsv`, `bgd.hieutruong`), cài gói ngành **Đào tạo** (`app/goi/dao-tao/`) trong **Cài đặt › Cài gói ngành**, hoặc `./scripts/init-env.sh --sach "<Tên đơn vị>"`.
- **Kênh khách hàng (tùy chọn trong `.env`):** mặc định chạy chế độ **Sandbox** không cần khóa Facebook; để nối Fanpage thật và Gemini AI, điền `GEMINI_API_KEY`, `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN`, `FB_APP_SECRET`, `FB_VERIFY_TOKEN` trong `.env` (xem [`.env.example`](.env.example)), trỏ Webhook HTTPS về `/webhook/facebook` và chuyển sang **Facebook thật** trong **Cài đặt**.
- Bật Chat nội bộ Mattermost (~1 GB RAM): thêm `COMPOSE_PROFILES=chat` vào `.env` rồi chạy lại `./scripts/up.sh`.
- Chi tiết: [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md) · [docs/guides/UPGRADING.md](docs/guides/UPGRADING.md).

</details>

## Kiến trúc & Công nghệ

![Sơ đồ kiến trúc PlacetFlow](docs/design/so-do-kien-truc.svg)

*Mọi truy cập qua cổng APISIX `:9080`; dữ liệu và AI mặc định ở lại trên máy chủ (hoặc kết nối thêm Gemini/Facebook khi quản trị cấu hình khóa). [Kiến trúc chi tiết →](docs/ARCHITECTURE.md) · [ADR →](docs/adr/)*

| Tầng | Thành phần nguồn mở | Vai trò |
|---|---|---|
| **Tầng 1 — Định danh & Cổng** | Keycloak 26, Apache APISIX 3.11 | SSO, passkey, kiểm JWT zero-trust, nhận Webhook có chữ ký HMAC, tách danh tính người / dịch vụ / plugin ([0001](docs/adr/0001-keycloak.md), [0002](docs/adr/0002-apisix.md)) |
| **Tầng 1 — Dữ liệu & Tệp** | PostgreSQL 17 + pgvector, PostgREST 12, SeaweedFS 3.80 | OLTP, RLS tận dòng, sổ cái SHA-256, tệp S3 ([0003](docs/adr/0003-postgrest.md), [0004](docs/adr/0004-seaweedfs.md), [0007](docs/adr/0007-so-ghi-postgresql.md), [0008](docs/adr/0008-moc-so-ghi.md)) |
| **Tầng 1 — Quy trình** | Flowable 7.1 | BPMN 2.0 / DMN 1.3, external-worker cho plugin & tác vụ tự động ([0005](docs/adr/0005-flowable.md)) |
| **Tầng 2 — Add-on tùy chọn** (`app/compose.yml`, mỗi cái một profile) | Mattermost 12.0.2 (`chat`), Node-RED 4.1 (`noi`), ClamAV 1.4 (`scan`), DuckDB 2.0.1 (`lake`), plugin ngoài lõi (`plugin-mst`) | Chat nhắc việc, nguồn cảm biến mô phỏng, quét mã độc tệp tải lên, kho Parquet cho lịch sử; mặc định không chạy cái nào |
| **Tầng 2 — Ứng dụng & AI** | TypeScript (`strict`), Vue 3 (`<script setup lang="ts">`), Tailwind CSS 4, Node.js 22.18+, Fastify 5, Ollama `qwen3:4b-instruct` (kèm Gemini/Claude/OpenAI tùy chọn) | Web, Khung vẽ, Hộp đen, EKG, Kênh khách hàng, PDF/QR & VietQR ([0006](docs/adr/0006-ollama-qwen3.md), [0009](docs/adr/0009-hop-den-quyet-dinh.md), [0010](docs/adr/0010-ban-sao-so.md)) |

## Cấu trúc thư mục & Lệnh thường dùng

```text
PlacetFlow/
├── app/               # Tầng 2: BFF (server/), Vue 3 (web/), gói ngành (goi/), BPMN/DMN (processes/), SQL (sql/001–040), bộ đo AI (eval/)
├── platform/          # Tầng 1: Keycloak, APISIX, PostgreSQL
├── plugins/           # Plugin ngoài lõi: mst-check (Python), mau-node (Node.js / TypeScript), vietqr-tao-ma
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

Mặc định PlacetFlow không gọi dịch vụ AI nào ra ngoài. Chọn một trong ba chế độ ở [`.env.example`](.env.example), áp dụng bằng `docker compose up -d --wait app`:

| Chế độ | Biến trong `.env` | Phạm vi |
|---|---|---|
| **Tại chỗ (mặc định nếu bật profile)** | `COMPOSE_PROFILES=ollama`, `LLM_PROVIDER=ollama` | Mọi tác vụ chạy trên máy chủ; thêm `COMPOSE_PROFILES=embed` + `EMBED_MODEL=bge-m3` (MIT, ~1,2 GB) cho `pgvector` nội bộ |
| **Haiku riêng cho Trợ lý web** | Giữ `LLM_PROVIDER=ollama`, thêm `WEB_ASSISTANT_LLM_PROVIDER=anthropic`, `WEB_ASSISTANT_LLM_MODEL=claude-haiku-5-5`, `ANTHROPIC_API_KEY` (tùy chọn `WEB_ASSISTANT_ANTHROPIC_EFFORT`) | Chỉ Trợ lý web (hỏi đáp, soạn/sửa nháp, phân loại việc, soạn yêu cầu bổ sung) dùng Haiku; sàng lọc, AI vẽ, bản tin và Mattermost vẫn chạy Ollama. Bỏ trống `WEB_ASSISTANT_LLM_*` để kế thừa hệ thống |
| **Dự phòng / toàn bộ Claude** | `LLM_FALLBACK=anthropic` (chỉ gọi khi Ollama lỗi, gắn nhãn **Dùng AI ngoài**) hoặc `LLM_PROVIDER=anthropic` | Gửi ngữ cảnh tới Anthropic ở các lượt dùng Claude |
| **Chuẩn OpenAI / Gemini (tùy chọn)** | `LLM_PROVIDER=openai` (`OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`) hoặc `GEMINI_API_KEY` (`GEMINI_TEXT_MODEL`, `GEMINI_IMAGE_MODEL`, `GEMINI_VISION_MODEL`) | OpenAI, Gemini, OpenRouter, Groq… (dùng cho hỏi đáp, đọc báo giá Vision và phân hệ Kênh khách hàng khi quản trị cấu hình khóa) |

Số đo tóm tắt — đánh giá hồ sơ: Ollama 20/22, Haiku 54/54; hỏi đáp: Ollama tập chỉnh 32/32, Haiku 10/12 (kèm bộ đối chiếu 12 tình huống Trợ lý web); AI vẽ quy trình: Ollama 9/10, Haiku 12/12. Chi tiết: [docs/guides/CONFIGURATION.md](docs/guides/CONFIGURATION.md) · [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md).

**Làm việc qua Claude hoặc ChatGPT (tùy chọn):** bật `MCP_ENABLED=1`, người dùng nối trợ lý AI của mình vào PlacetFlow, đăng nhập bằng tài khoản của mình và xem việc, gửi, duyệt bằng lời dưới đúng quyền của họ; việc ghi chạy hai bước, việc tác động cao chỉ có đường dẫn sang web. [Cách nối →](docs/guides/CONFIGURATION.md#cửa-mcp-claude-chatgpt)

## Giới hạn đã biết

Những việc PlacetFlow chưa làm được hoặc chưa kiểm, nêu thẳng để người dùng tự cân nhắc:

- **Một bản cài cho một tổ chức.** Chưa tách nhiều tổ chức trên cùng một bản cài (multi-tenancy). Cài gói ngành chỉ thêm hoặc cập nhật, không xóa dữ liệu đang có, nên đổi ngành nghĩa là dựng một bản cài sạch.
- **Kênh Facebook thật yêu cầu Fanpage quản trị và HTTPS công khai.** Webhook nhận bình luận/Messenger thời gian thực đòi hỏi tên miền hoặc đường hầm HTTPS công khai; khi không cấu hình, phân hệ Kênh khách hàng vẫn chạy đầy đủ ở chế độ Sandbox.
- **Hộp đen chặn sửa, nhưng người quản trị cơ sở dữ liệu vẫn vượt được.** Bảng hộp đen và sổ văn bản có trigger chỉ thêm: mọi lệnh sửa hay xóa đều bị từ chối, kể cả SQL gõ thẳng vào cơ sở dữ liệu. Chỉ người có quyền quản trị cơ sở dữ liệu mới tắt được trigger để sửa bảng; khi đó chuỗi SHA-256 và mốc đầu sổ in trên mã QR làm lộ ngay. Văn bản PDF chưa mang chữ ký số PAdES.
- **Mức 3 của liên thông đang ở bản thử.** Gửi kết quả đã duyệt sang phần mềm của phòng (qua Node-RED, có ký số) đã chạy với phần mềm mẫu, chưa có plugin cho phần mềm kế toán thật.
- **AI đo trên bộ câu của đội.** Các con số ở [Mô hình AI](#mô-hình-ai) đo trên bộ câu trong `app/eval/`, chưa trên dữ liệu của doanh nghiệp thật. AI tại chỗ trên máy yếu chậm hơn: soạn một đề nghị mất khoảng 10 giây, vẽ một quy trình khoảng 20 giây.
- **Dữ liệu mẫu là tổ chức giả định.** PlacetFlow chưa chạy ở doanh nghiệp thật.
- **Chưa có ứng dụng di động gốc.** Trên Windows, chạy qua Docker Desktop kết hợp PowerShell, Git Bash hoặc WSL2.

Hướng đi tiếp: [ROADMAP.md](ROADMAP.md).

## Tài liệu

Trang tài liệu có ô tìm kiếm: **<https://giabuh.github.io/PlacetFlow/>**, dựng từ `docs/` bằng VitePress. Mục lục đầy đủ theo người đọc: [docs/README.md](docs/README.md).

| Bắt đầu từ | Nội dung |
|---|---|
| [Hướng dẫn chấm thi](docs/guides/JUDGING_GUIDE.md) | Đối chiếu bảng điểm BTC, chạy nhanh, lệnh kiểm thử |
| [Lộ trình trải nghiệm nhanh](docs/DEMO_SCRIPT.md) | Đi trọn một luồng mua sắm từ gửi đến đối chiếu QR |
| [Kiến trúc](docs/ARCHITECTURE.md) | Luồng token, Hộp đen, đồ thị EKG, plugin ngoài lõi, bốn nguyên lý của đề |
| [Quyết định kiến trúc (ADR)](docs/adr/) | Vì sao chọn Keycloak, APISIX, Flowable, Ollama, JSON-LD và các lựa chọn khác |
| [Hướng dẫn sử dụng](docs/USER_GUIDE.md) | Từng vai: nhân viên, trưởng phòng, giám đốc, quản trị |
| [Viết plugin](docs/guides/VIET_PLUGIN.md) | Hợp đồng plugin ngoài lõi, ký số Ed25519 |
| [Tài liệu API](docs/API_REFERENCE.md) | Các route của BFF |
| [Triển khai cho tổ chức](docs/guides/DEPLOY_FOR_ORGANIZATION.md) | Cài sạch `--sach`, tên miền và HTTPS |
| [Mô hình AI và kết quả đo](docs/AI_EVALUATION.md) | Chọn model, dữ liệu nào rời máy chủ, các lần đo |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Hướng đi tiếp và lịch sử thay đổi |

## Đóng góp

- Báo lỗi và đề xuất tính năng ở [Issues](https://github.com/giabuh/PlacetFlow/issues/new/choose), có sẵn mẫu.
- Đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước khi gửi pull request, và theo [Quy tắc ứng xử](CODE_OF_CONDUCT.md).
- Báo lỗ hổng bảo mật theo [SECURITY.md](SECURITY.md), không đăng chi tiết khai thác trong Issues thường.

## Giấy phép

<details>
<summary><b>Mã nguồn theo Apache License 2.0. Bấm để xem giấy phép của thành phần, mô hình AI, font và icon.</b></summary>

- **Mã nguồn của đội:** [Apache License 2.0](LICENSE), tuân thủ [REUSE 3.3](REUSE.toml); văn bản từng giấy phép ở [LICENSES/](LICENSES/).
- **Thành phần Tầng 1** (dùng qua image Docker chính thức, không sửa mã thượng nguồn): Keycloak, Apache APISIX, Flowable, SeaweedFS (Apache-2.0); PostgREST (MIT); PostgreSQL (PostgreSQL License).
- **Add-on tùy chọn của Tầng 2** (mỗi cái một profile, image chính thức, không sửa): Node-RED (Apache-2.0), Mattermost Team Edition (bản dựng MIT), ClamAV (GPL-2.0, chạy như dịch vụ riêng), DuckDB (MIT).
- **Mô hình AI:** Ollama (MIT) chạy `qwen3:4b-instruct` (Apache-2.0); mô hình nhúng tùy chọn `bge-m3` (MIT); tích hợp tùy chọn Gemini / Anthropic / OpenAI qua khóa API.
- **Phần chép ngoài:** `CC-BY-4.0` ([CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)), `OFL-1.1` (font Inter, Be Vietnam Pro), `ISC` (icon Lucide).
- **Thư viện npm và image Docker**, kèm phiên bản và giấy phép: [NOTICE](NOTICE) · [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md) (sinh tự động, CI kiểm).

</details>

<div align="center">
  <br/>
  <img src="docs/brand/logo.svg" alt="" width="32"/>
  <p><b>Nền tảng chuyển đổi số lõi nguồn mở.</b></p>
  <p><a href="https://github.com/giabuh/PlacetFlow/issues/new/choose">Báo lỗi</a> · <a href="CONTRIBUTING.md">Đóng góp</a> · <a href="https://github.com/giabuh/PlacetFlow#readme">Lên đầu trang</a></p>
</div>

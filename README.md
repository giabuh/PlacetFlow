<!-- SPDX-License-Identifier: Apache-2.0 -->
<p align="center"><img src="docs/brand/logo.svg" width="112" alt="Logo dự án"/></p>

<h1 align="center">PlacetFlow</h1>

<p align="center">
  Mỗi chữ ký đều có căn cứ: nền tảng duyệt chi cho doanh nghiệp nhỏ trên lõi nguồn mở, mỗi quyết định có một tờ ghi ai duyệt, theo Điều nào của quy chế, trên số liệu nào, niêm phong trong sổ ghi chỉ thêm.
</p>

<p align="center">
  <a href="https://github.com/giabuh/PlacetFlow/issues/new?template=bug_report.yml">Báo lỗi</a>
  ·
  <a href="https://github.com/giabuh/PlacetFlow/issues/new?template=feature_request.yml">Đề xuất tính năng</a>
  ·
  <a href="./docs/README.md">Tài liệu</a>
  ·
  <a href="./docs/guides/JUDGING_GUIDE.md">Hướng dẫn chấm thi</a>
</p>

<p align="center">
  <a href="https://github.com/giabuh/PlacetFlow/actions/workflows/ci.yml"><img src="https://github.com/giabuh/PlacetFlow/actions/workflows/ci.yml/badge.svg?branch=dev" alt="CI"/></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0"/></a>
  <a href="./REUSE.toml"><img src="https://img.shields.io/badge/REUSE-3.3-green.svg" alt="REUSE"/></a>
  <img src="https://img.shields.io/badge/Keycloak-26-4d4d4d" alt="Keycloak 26"/>
  <img src="https://img.shields.io/badge/Flowable-7.1-4d4d4d" alt="Flowable 7.1"/>
  <img src="https://img.shields.io/badge/Vue-3-42b883" alt="Vue 3"/>
</p>

Bài dự thi OLP Phần mềm Nguồn mở 2026: *Xây dựng Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở*.

## Điểm nổi bật

- **Tờ căn cứ cho mỗi quyết định:** duyệt xong, hồ sơ quyết định ghi ai duyệt, lúc nào, số liệu người duyệt đã thấy và các Điều khoản quy chế mà quy trình thực thi; in được thành một tờ có mã QR mở lại hồ sơ trong hệ thống (cần đăng nhập). Sổ ghi nối chuỗi băm SHA-256: sửa sổ là bị phát hiện. Sổ cho biết hồ sơ không bị sửa, không cho biết quyết định đúng.
- **Quy chế nối với luật chạy được:** quy chế tách thành từng Điều, mỗi Điều nối với dòng luật DMN hoặc bước duyệt thực thi nó; đăng phiên bản mới thì liên kết bị ảnh hưởng báo *Cần xem lại* và có thể **Mô phỏng thay đổi** trên các đề nghị năm nay trước khi triển khai.
- **AI làm giúp, người quyết định:**
  - **Trợ lý suy luận trước mắt:** gõ một câu như "Mua 5 laptop khoảng 80 triệu được không?". Trợ lý đọc từng bước trên dữ liệu (ngân sách, các lần mua trước, lý do hay bị trả), mỗi bước hiện thành một chấm trên dây chuyền, rồi soạn sẵn đề nghị. Người gửi tự bấm Gửi.
  - **Gợi ý cho người duyệt:** kết luận một câu kèm căn cứ (giá so với lịch sử, ngân sách sau khoản này, ai có thẩm quyền). Người duyệt vẫn bấm Xác nhận, và Hộp đen ghi lại họ có làm theo gợi ý hay không.
  - **Hôm nay anh/chị cần biết:** lãnh đạo thấy hồ sơ đang kẹt, ngân sách sắp cạn, liên hệ trùng. Mỗi thẻ có nút nhắc qua Chat hoặc giao tạm cho người khác, luôn hỏi xác nhận trước.
  - **Quy trình tự cải tiến:** lý do bị trả lặp lại thành đề xuất sửa biểu mẫu. Người quản trị mở bản nháp trên khung vẽ và tự triển khai.
- **AI là một lớp, không phải nền:** dữ liệu có đơn vị sở hữu, quy trình có luật và phân quyền, còn AI chỉ gọi được vài công cụ cố định bằng quyền của chính người dùng. Mô hình mặc định chạy trên máy chủ (Ollama), Claude là lựa chọn bật thêm; đổi model không đổi dữ liệu hay quy trình. Nhật ký trợ lý ghi ai hỏi gì, AI hay luật trả lời. AI không bao giờ tự duyệt, từ chối hay triển khai.
- **Quy trình mới không viết mã:** vẽ trên khung vẽ, AI vẽ giúp từ lời mô tả, chạy thử ngay trên sơ đồ, nạp và xuất gói BPMN/DMN.
- **Giấy tờ phát ra kiểm chứng được:** PDF có mã QR; quét là biết *Hợp lệ*, *Hết hạn* hay *Đã thu hồi*.
- **Dữ liệu liên thông có phân quyền:** người duyệt thấy dữ liệu tra từ các phòng ban; người gửi không bao giờ thấy.
- **Một cổng vào zero-trust:** mọi truy cập qua APISIX `:9080`, kiểm token Keycloak trước khi tới dữ liệu và quy trình. Một lần đăng nhập cho mọi ứng dụng, kể cả Chat nội bộ (Mattermost) tùy chọn.
- **Một lệnh là chạy:** `./scripts/up.sh` dựng cả hai tầng và chờ đến khi sẵn sàng, mặc định với doanh nghiệp mẫu.
- **Một lõi cho mọi tổ chức:** một ngành chỉ là dữ liệu (phòng ban, nhân sự, định mức, từ ngữ, quy trình) gói trong một thư mục, không thêm SQL hay mã nguồn. Repo kèm doanh nghiệp mẫu, gói công ty thương mại và bộ mẫu trường đại học.

Bốn nguyên lý kỹ thuật của đề và nơi từng nguyên lý được thể hiện: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề).

<details>
<summary><b>Mục lục</b></summary>

- [PlacetFlow là gì?](#placetflow-là-gì)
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

## PlacetFlow là gì?

Một khoản chi được duyệt; vài tháng sau không ai chứng minh được ai đã duyệt, theo Điều nào của quy chế, trên những số liệu nào. PlacetFlow, một hệ điều hành chuyển đổi số (DX-OS) nguồn mở, đưa thủ tục chi lên một lõi chung: người vận hành vẽ quy trình trên khung vẽ hoặc nạp gói BPMN/DMN; hệ thống sinh biểu mẫu, chuyển hồ sơ theo luật tới đúng người duyệt, tra dữ liệu của các phòng ban, niêm phong từng quyết định cùng các Điều khoản quy chế và số liệu lúc đó, và cấp văn bản PDF có mã QR.

Bản cài mặc định là một công ty thương mại mẫu: bảy phòng ban, một năm chi tiêu, quy chế chi tiêu 6 Điều đã nối với luật, và ba quy trình chi (tạm ứng, mua sắm, thanh toán). Gói [`app/goi/doanh-nghiep/`](app/goi/doanh-nghiep/) là một công ty thương mại khác, cài được lên hệ thống trống. Bộ mẫu trường đại học (giấy xác nhận sinh viên, đề cương, tờ trình) là ví dụ thứ hai. Chế độ sạch (`./scripts/init-env.sh --sach "<Tên đơn vị>"`) dựng hệ thống trống cho tổ chức của bạn; quy trình của ngành khác vẽ trên khung vẽ hoặc tải lên như bình thường.

<table>
  <tr>
    <td colspan="2"><img src="docs/design/anh-tong-quan.png" alt="Tổng quan của lãnh đạo: bốn thẻ số liệu 30 ngày và bốn việc cần biết hôm nay gồm nhà cung cấp trùng liên hệ nội bộ, số tài khoản lệch giữa các nguồn và hồ sơ quá hạn"/><br/><sub>Tổng quan của lãnh đạo: số liệu 30 ngày và các việc cần xử lý ngay trong ngày</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/design/anh-duyet-ho-so.png" alt="Trưởng phòng duyệt đề nghị mua máy in: gợi ý của trợ lý so sánh với mức chi thường lệ, chi tiết hồ sơ và bảng tác động ngân sách nếu duyệt"/><br/><sub>Duyệt đề nghị chi: đối chiếu mức chi thường lệ, dữ liệu phòng ban và tác động ngân sách nếu duyệt</sub></td>
    <td width="50%"><img src="docs/design/anh-khung-ve.png" alt="Khung vẽ quy trình với bản nháp do AI dựng từ mô tả bằng lời, gồm các khối luật, sàng lọc, rẽ nhánh phân cấp duyệt và ghi chú kiểm lại của trợ lý"/><br/><sub>Khung vẽ quy trình: mô tả bằng lời thành bản nháp có tra dữ liệu, luật và phân cấp duyệt</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/design/anh-phieu-mua-hang.png" alt="Phiếu thay đổi dữ liệu PT-000001 ở trạng thái Đã khớp đặt cạnh phần mềm Phòng Mua hàng mô phỏng vừa nhận dòng nhà cung cấp mới"/><br/><sub>Liên thông hai chiều: hồ sơ duyệt xong gửi phiếu thay đổi sang phần mềm phòng ban và đối chiếu khớp</sub></td>
    <td width="50%"><img src="docs/design/anh-tro-ly.png" alt="Trợ lý nổi trên trang Tổng quan trả lời câu hỏi ngân sách Phòng Marketing còn bao nhiêu kèm số liệu đối chiếu và nút chỉ thẳng vào mục tương ứng trên màn hình"/><br/><sub>Trợ lý hỏi đáp trên dữ liệu được phép xem, đối chiếu số liệu và chỉ thẳng vào mục trên màn hình</sub></td>
  </tr>
</table>

- **Tầng 1, nền tảng dịch vụ lõi (không có giao diện):** định danh/SSO, cổng API, dữ liệu có cấu trúc và phi cấu trúc, động cơ quy trình.
- **Tầng 2, ứng dụng quy trình:** giao diện web, BFF, khung vẽ quy trình, worker AI và trang kiểm chứng công khai.

Bài toán, điểm mới và nguồn trích dẫn (số liệu khảo sát trích qua báo): [docs/PROBLEM.md](docs/PROBLEM.md).

## Chạy nhanh

Cần Docker 24+, Docker Compose v2.20+, ít nhất 4 GB RAM trống (8 GB nếu chạy mô hình AI trên máy bằng Ollama), 5 GB ổ đĩa trống, `curl`, `jq` và Node.js 22+ (để nạp dữ liệu mẫu). `./scripts/doctor.sh` kiểm tra hết các yêu cầu này.

```bash
git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow
./scripts/up.sh                  # sinh .env, kiểm tra máy, dựng và chờ healthy, in địa chỉ và tài khoản
./scripts/reset-demo.sh --goi doanh-nghiep   # chuyển sang gói công ty thương mại (xóa dữ liệu demo hiện có)
```

`up.sh` trên máy mới dựng **doanh nghiệp mẫu** (`DEMO_ORG` mặc định là `doanh-nghiep`); bảng dưới là tài khoản của bản cài đó. Muốn bộ mẫu trường đại học thay vào, chạy `./scripts/init-env.sh --truong` trước `./scripts/up.sh` (tài khoản ở mục [Bộ mẫu trường đại học](#bộ-mẫu-trường-đại-học)). Mật khẩu mọi tài khoản thử là `DEMO_USER_PASSWORD` trong `.env`. Mở **http://localhost:9080**.

Ở lần chạy đầu trên terminal, `./scripts/up.sh` hỏi `Chọn bản cài` (demo Doanh nghiệp mặc định, demo Trường học, hoặc bản sạch chỉ có tài khoản `quan.tri` và hỏi thêm tên đơn vị); đổi sau bằng `./scripts/reset-demo.sh` (hỏi lại và xóa dữ liệu demo; `--goi mac-dinh` hoặc `--goi truong` bỏ qua câu hỏi). Mở địa chỉ ra sẽ thấy trang giới thiệu PlacetFlow với nút "Đăng nhập" ở góc trên bên phải.

Trên cơ sở dữ liệu mới, `up.sh` còn chạy `scripts/seed-demo.mjs`: mỗi tài khoản thử có sẵn đề nghị ở đủ trạng thái (chờ duyệt, chờ bổ sung, đã duyệt, bị từ chối) và người duyệt có việc đang chờ, tạo qua quy trình thật nên chứng từ, hộp đen và đồ thị tri thức đều khớp. Chạy lại: `node --env-file=.env scripts/seed-demo.mjs --force`.

AI: mặc định chạy ngay trên máy chủ (`qwen3:4b-instruct` qua Ollama), **không cần khóa API**; tải xong model ở lần đầu (~2,5 GB) thì chạy **không cần mạng** và không gửi dữ liệu ra ngoài. Bật bằng `COMPOSE_PROFILES=ollama` trong `.env` rồi chạy lại `./scripts/up.sh`; chưa bật thì các tính năng AI báo "không khả dụng" và luật DMN vẫn chạy bình thường. Muốn dùng AI ngoài thì chọn trong mục 3 của `.env` (`init-env.sh` chép sẵn ba khối): Claude, hoặc một dịch vụ theo chuẩn OpenAI như ChatGPT, Gemini, OpenRouter. Xem [Mô hình AI](#mô-hình-ai).

| Tài khoản | Vai trò | Thử gì |
|---|---|---|
| `nv.mkt` | Nhân viên Marketing (`nhan-vien`) | Gửi đề nghị tạm ứng, mua sắm, thanh toán |
| `tp.mkt` | Trưởng phòng Marketing (`nhan-vien`, `tp-mkt`) | Duyệt tạm ứng, mua sắm của phòng mình; xem bảng **Tác động nếu duyệt** |
| `giamdoc` | Ban Giám đốc (`ban-giam-doc`, `nhan-vien`) | Duyệt chi vượt cấp trưởng phòng; mở **Hộp đen quyết định** và Tờ căn cứ; trang **Vận hành**, đồ thị tri thức |
| `nv.kho` | Nhân viên Kho vận (`nhan-vien`) | Gửi đề nghị của Kho vận |
| `tp.kho` | Trưởng Kho vận (`nhan-vien`, `tp-kho`) | Duyệt đề nghị của Kho vận (Nhân sự xếp người này vào Mua hàng, cố ý lệch) |
| `nv.mh` | Nhân viên Mua hàng (`nhan-vien`) | Gửi đăng ký nhà cung cấp mới |
| `tp.mh` | Trưởng phòng Mua hàng (`nhan-vien`, `tp-mh`) | Duyệt đăng ký nhà cung cấp; xác nhận phiếu thay đổi dữ liệu và xử lý dữ liệu lệch của Phòng Mua hàng |
| `ketoan` | Kế toán trưởng (`nhan-vien`, `ke-toan`, `tp-ktoan`) | Đối chiếu sổ chi cũ và hạn mức; xử lý dữ liệu lệch của Phòng Kế toán |
| `qt.quytrinh` | Quản trị quy trình (`quan-tri-quy-trinh`, `nhan-vien`, `qt-tai-chinh`) | Quy chế (**Quản lý quy trình › Quy chế**), khung vẽ, triển khai, chạy thử ba quy trình chi; trang **Bài học** |
| `qt.hethong` | Quản trị hệ thống (`quan-tri-he-thong`) | Người dùng, đơn vị, vai trò, trạng thái hệ thống |
| `admin` | Toàn quyền (`admin`) | Mọi chức năng trên một tài khoản |

Từ đó: `nv.mkt` gửi một đề nghị mua sắm, `tp.mkt` duyệt, `giamdoc` mở **Hộp đen quyết định** và bấm **In tờ căn cứ**. Từng bước: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

Bật Chat nội bộ (tùy chọn, cần thêm khoảng 1 GB RAM): thêm dòng `COMPOSE_PROFILES=chat` vào `.env` rồi chạy lại `./scripts/up.sh`, sau đó mở trang **Ứng dụng** → **Chat**. Chi tiết: [Chat nội bộ](docs/guides/CONFIGURATION.md#chat-nội-bộ-mattermost).

### Bộ mẫu trường đại học

`./scripts/init-env.sh --truong` rồi `./scripts/up.sh` (trên volume trống) chạy bộ mẫu trường thay cho doanh nghiệp. Gói công ty thương mại trong `app/goi/doanh-nghiep/` là một bản cài khác, có tài khoản riêng: `./scripts/reset-demo.sh --goi doanh-nghiep` (xóa dữ liệu demo hiện có).

| Tài khoản | Thử gì |
|---|---|
| `2280600001` | Sinh viên: xin giấy xác nhận, nhờ AI điền giúp, tải PDF có QR |
| `canbo.ctsv` | Cán bộ CTSV: hộp việc, dữ liệu liên thông, duyệt và thu hồi giấy |
| `qt.quytrinh` | Quản trị quy trình: khung vẽ (**Quản lý quy trình › Quy trình** → **Tạo quy trình**), AI vẽ, ▶ Chạy thử, triển khai |
| `bgd.hieutruong` | Lãnh đạo: tổng quan, trang **Vận hành**, cài đặt tên và từ ngữ của tổ chức |
| `qt.hethong` | Quản trị hệ thống: người dùng, đơn vị, vai trò, trạng thái hệ thống |
| `admin` | Mọi chức năng trên một tài khoản |

Danh sách đủ các tài khoản và môi trường phát triển: [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md). Máy đã cài bản cũ: [docs/guides/UPGRADING.md](docs/guides/UPGRADING.md). Mẫu cấu hình (chỉ để đọc, `up.sh` tự sinh `.env`): [.env.example](.env.example).

## Công nghệ

**Tầng 1**

| Dịch vụ lõi | Thành phần | Giấy phép |
|---|---|---|
| Định danh, SSO | Keycloak 26 | Apache-2.0 |
| Cổng API zero-trust | Apache APISIX 3.11 | Apache-2.0 |
| Dữ liệu có cấu trúc + API tự sinh | PostgreSQL 17 + pgvector, PostgREST 12 | PostgreSQL, MIT |
| Dữ liệu phi cấu trúc (S3) | SeaweedFS 3.80 | Apache-2.0 |
| Quy trình BPMN, luật DMN | Flowable REST 7.1 | Apache-2.0 |
| Chat nội bộ (tùy chọn, profile `chat`) | Mattermost Team Edition 12.0.2 | MIT (bản dựng sẵn, dùng nguyên bản; mã nguồn AGPL-3.0) |

**Tầng 2**

| Thành phần | Dùng để |
|---|---|
| Vue 3, Tailwind CSS 4, keycloak-js | Giao diện web |
| Node.js, Fastify | BFF: kiểm quyền từng việc, gọi Tầng 1, sinh PDF và QR (pdf-lib, qrcode) |
| Ollama `qwen3:4b-instruct` (mặc định, tại chỗ), Claude Haiku hoặc dịch vụ chuẩn OpenAI (bật thêm) | Điền giúp, sàng lọc, AI vẽ quy trình |

## Kiến trúc

![Sơ đồ kiến trúc PlacetFlow: nguồn của các phòng ban qua ba mức kết nối vào silo PostgreSQL; đồng bộ và hợp nhất thành đồ thị tri thức theo từ vựng chuẩn W3C, liên kết mờ qua cổng xác nhận; trợ lý đọc đồ thị bằng công cụ cố định thành tờ căn cứ cho người duyệt; Ollama chạy trên máy chủ; mọi quyết định niêm phong vào sổ cái SHA-256](docs/design/so-do-kien-truc.svg)

*Mọi truy cập đi qua cổng APISIX `:9080`; dữ liệu và AI mặc định ở lại trên máy chủ. [Kiến trúc chi tiết →](docs/ARCHITECTURE.md) · [Hồ sơ quyết định (ADR) →](docs/adr/)*

| Trụ cột kiến trúc | Cơ chế bảo chứng | Quyết định (ADR) |
|---|---|---|
| **Một cổng zero-trust `:9080`** | APISIX kiểm JWT mọi lối vào; tách 3 danh tính. | [ADR 0001](docs/adr/0001-keycloak.md) · [ADR 0002](docs/adr/0002-apisix.md) |
| **Phân quyền tận dòng (RLS)** | PostgreSQL lọc từng dòng dữ liệu theo người đang hỏi. | [ADR 0003](docs/adr/0003-postgrest.md) |
| **Quy trình chuẩn, AI kiểm soát** | Luật DMN quyết định điều kiện; AI không tự duyệt. | [ADR 0005](docs/adr/0005-flowable.md) |
| **AI chạy trên máy chủ** | Mặc định Ollama qwen3:4b không mạng; Claude hoặc dịch vụ chuẩn OpenAI chỉ khi bật trong `.env`. | [ADR 0006](docs/adr/0006-ollama-qwen3.md) |
| **Đồ thị EKG & liên thông** | Nối dữ liệu phòng ban, tính tác động, phát phiếu ký. | [ADR 0010](docs/adr/0010-ban-sao-so.md) |
| **Sổ cái SHA-256 & Hộp đen** | Chặn sửa xóa, niêm phong căn cứ, kiểm QR công khai. | [0004](docs/adr/0004-seaweedfs.md) · [0007](docs/adr/0007-so-ghi-postgresql.md) · [0008](docs/adr/0008-moc-so-ghi.md) · [0009](docs/adr/0009-hop-den-quyet-dinh.md) |

## Cấu trúc thư mục

```
PlacetFlow/
├── app/
│   ├── server/        # BFF Fastify: index.js lắp ráp; requests/, documents/, workflow/, org/, insights/, sources/,
│   │                  # canvas/, builder/, ai/, ekg/, tro-ly/, goi/, system/, integrations/, infra/ theo miền
│   ├── web/           # Giao diện Vue 3 (src/), dữ liệu giả và script chụp ảnh (dev/)
│   ├── goi/           # Gói ngành: cài bằng scripts/cai-goi.sh hoặc ở màn Cài đặt, không có SQL (doanh-nghiep/)
│   ├── examples/      # Mẫu để thử: quy trình rời, bộ tệp của một công ty mới (cong-ty-moi/) và dữ liệu mẫu liên thông cho công ty đó (lien-thong-mau.sql)
│   ├── processes/     # Quy trình BPMN + DMN triển khai lúc khởi động (doanh-nghiep/: doanh nghiệp mẫu; gốc: bộ mẫu trường)
│   ├── sql/           # Bảng, view và RLS (demo/doanh-nghiep/: dữ liệu doanh nghiệp mẫu; demo/: bộ mẫu trường)
│   └── eval/          # Bộ đo sàng lọc AI và trợ lý gợi ý quy trình
├── platform/          # Cấu hình Keycloak, APISIX, PostgreSQL
├── scripts/           # up.sh, reset-demo.sh, cai-goi.sh, smoke.sh, e2e.sh, import-csv.sh…
├── docs/              # Tài liệu, mục lục ở docs/README.md
└── docker-compose.yml # Tầng 1 (app/compose.yml thêm Tầng 2)
```

## Lệnh thường dùng

```bash
./scripts/up.sh                 # dựng cả hệ thống
./scripts/smoke.sh              # kiểm tra dịch vụ lõi và quy tắc chặn của cổng
./scripts/e2e.sh                # chạy trọn luồng qua API (bộ mẫu trường; cần bản cài --truong)
./scripts/e2e-goi.sh            # chạy trọn luồng của gói công ty thương mại
./scripts/e2e-doanh-nghiep.sh   # chạy trọn luồng của doanh nghiệp mẫu (bản cài mặc định)
node scripts/e2e-ui.mjs         # mở mọi màn ở 1440 và 390 px, kèm kiểm tra trợ năng axe (cần Playwright)
./scripts/reset-demo.sh         # đưa dữ liệu demo về như mới cài (xóa mọi hồ sơ; giữ model AI); --goi truong|doanh-nghiep để đổi bộ mẫu
./scripts/import-csv.sh tc_so_chi_cu app/data/doanh-nghiep/so-chi-cu.csv   # nạp sổ chi cũ của Phòng Tài chính từ CSV
cd app && npm test              # unit test
docker compose down             # dừng
```

## Dùng cho ai

**Người gửi**
- Xem danh mục quy trình theo phòng ban, có chuỗi bước và văn bản sẽ nhận.
- Mô tả bằng lời để AI điền biểu mẫu, kiểm tra rồi mới gửi.
- Theo dõi hồ sơ bằng thanh bước: đã qua, đang chờ ai, việc mình cần bổ sung. Luồng nội bộ và nhãn AI không hiện cho người gửi.

**Người duyệt**
- Hộp việc lọc theo quy trình và nhãn AI; duyệt hàng loạt chỉ áp cho hồ sơ "Hợp lệ".
- Thấy dữ liệu tra từ các phòng ban và kết quả luật ngay trong hồ sơ.
- Thu hồi văn bản kèm lý do.
- Lãnh đạo và quản trị quy trình mở **Hộp đen quyết định**: Tờ căn cứ của từng quyết định, in được.
- Xem những điểm hồ sơ hay phải bổ sung hoặc bị từ chối ở quy trình mình duyệt.

**Người vận hành quy trình**
- Vẽ quy trình trên khung vẽ ([hướng dẫn](docs/guides/ADD_A_PROCESS.md)), nhờ **✦ AI vẽ quy trình**, **▶ Chạy thử** trên sơ đồ, **⇅ Nạp / Xuất** gói, triển khai có kiểm tra phiên bản.

**Lãnh đạo**
- Tổng quan theo kỳ, mỗi con số mở được thành các bản ghi làm nên nó, trang **Vận hành** (hồ sơ đang ở bước nào, chờ bao lâu).
- Đổi tên tổ chức và từ ngữ trên giao diện.

**Quản trị hệ thống**
- Quản lý người dùng, đơn vị, vai trò; xem trạng thái sáu dịch vụ lõi.

**Bên nhận văn bản**
- Quét QR là mở trang công khai, không cần đăng nhập; thả tệp PDF để đối chiếu với sổ.

Chi tiết từng vai trò và ai thấy màn hình nào: [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

## Mô hình AI

Mặc định là **mô hình chạy trên máy chủ** (`LLM_PROVIDER=ollama`, `qwen3:4b-instruct`): **không cần khóa API, không cần mạng sau lần đầu tải model, và không có dữ liệu nào rời máy chủ.** Container Ollama nằm sau profile compose `ollama` nên `./scripts/up.sh` trên máy mới không nặng thêm; bật bằng cách thêm `COMPOSE_PROFILES=ollama` vào `.env` rồi chạy lại `./scripts/up.sh` (lần đầu tải model khoảng 2,5 GB; nên có GPU NVIDIA từ 4 GB VRAM, chưa đo trên máy chỉ có CPU; có thể chậm hơn nhiều; nối bằng dấu phẩy với profile khác, ví dụ `chat,ollama`). Chưa bật profile thì các tính năng AI báo "không khả dụng", luật DMN vẫn quyết định cấp duyệt và người duyệt tự đọc hồ sơ.

**Chọn AI trong `.env`.** `./scripts/init-env.sh` chép sẵn mục 3 của [`.env.example`](.env.example) vào `.env` với ba khối đã ghi chú; bỏ dấu `#` của đúng một khối rồi chạy `./scripts/up.sh` (đổi khi đang chạy: sửa `.env` rồi `docker compose up -d --wait app`, lệnh `restart` không đọc lại `.env`):

| Khối | Đặt trong `.env` | Cần | Dữ liệu |
|---|---|---|---|
| A. Trên máy chủ (mặc định) | `COMPOSE_PROFILES=ollama`, `LLM_PROVIDER=ollama` | không khóa, mạng chỉ ở lần tải model | ở lại máy chủ |
| B. Claude | `LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY` (tùy chọn `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT`) | khóa API, mạng | gửi tới Anthropic |
| C. Dịch vụ chuẩn OpenAI | `LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | khóa API, mạng | gửi tới nhà cung cấp đã chọn |

Khối C dùng được cho mọi dịch vụ nhận `POST /chat/completions` kiểu OpenAI và có gọi công cụ (tool/function calling): OpenAI (`https://api.openai.com/v1`, mặc định khi bỏ trống `OPENAI_BASE_URL`), Gemini (`https://generativelanguage.googleapis.com/v1beta/openai`), OpenRouter (`https://openrouter.ai/api/v1`), Groq... Khóa gửi qua tiêu đề `Authorization: Bearer`; máy chủ không gửi `temperature` (một số model suy luận chỉ nhận giá trị mặc định). Thiếu khóa hoặc tên model thì log ghi cảnh báo lúc khởi động, trang **Trạng thái hệ thống** báo thiếu, và các tính năng AI báo "không khả dụng". **Chất lượng của khối C chưa được đo**: cùng lời nhắc và cùng bước kiểm tra, sửa lỗi phía sau, nhưng số đo dưới đây chỉ có cho A và B.

**Claude còn dùng được theo hai chế độ** (cần `ANTHROPIC_API_KEY` và kết nối mạng):

- **Chỉ dự phòng khi AI tại chỗ hỏng (`LLM_FALLBACK=anthropic`, giữ `LLM_PROVIDER=ollama`):** mô hình trên máy chủ vẫn làm chính. Chỉ khi một lượt gọi tại chỗ lỗi, quá thời gian chờ, vẫn sai định dạng sau lần hỏi lại theo lược đồ, hoặc một phần của **AI vẽ quy trình** bị bước kiểm tra loại bỏ hoàn toàn, máy chủ mới thử lại đúng lượt đó bằng Claude và hiện nhãn **Dùng AI ngoài** cạnh kết quả. Các lượt chạy xong trên máy chủ không gửi gì ra ngoài; chỉ ở đúng lượt có nhãn **Dùng AI ngoài**, nội dung của lượt gọi đó mới gửi tới Anthropic. Mất mạng, thiếu khóa hoặc Claude cũng lỗi thì giữ kết quả tại chỗ.
- **Dùng hẳn Claude (`LLM_PROVIDER=anthropic`):** mọi lượt gọi AI đi thẳng tới Anthropic. Chỉ đặt `ANTHROPIC_API_KEY` mà không đặt `LLM_PROVIDER` hay `LLM_FALLBACK` (hoặc đặt `LLM_FALLBACK` mà thiếu khóa) thì máy chủ vẫn chỉ dùng mô hình tại chỗ và ghi cảnh báo vào log.

**Dữ liệu rời máy chủ khi một lượt gọi đi qua AI ngoài** (mọi lượt ở chế độ `LLM_PROVIDER=anthropic` hoặc `LLM_PROVIDER=openai`, hoặc riêng lượt có nhãn **Dùng AI ngoài** ở chế độ `LLM_FALLBACK=anthropic`):

- **Đánh giá hồ sơ:** mô tả, mục đích, ghi chú của hồ sơ; dữ liệu phòng ban bước sàng lọc tra được; chữ trong tệp PDF nếu quy trình bật đọc tệp.
- **Hỏi đáp và trợ lý:** câu hỏi và các dữ kiện trích từ đồ thị.
- **Tóm tắt tác động:** chữ của các yếu tố tác động.
- **AI vẽ quy trình, quy chế, đề xuất sửa quy trình:** lời mô tả quy trình, điều khoản quy chế, bài học vướng mắc, nhãn danh mục.
- **Gợi ý liên thông:** tên cột và dạng dữ liệu, không có giá trị dòng.
- **Gợi ý gói cài:** `mo-ta.txt`, phòng ban, chức vụ, định mức, không có họ tên.

Hỏi đáp trên đồ thị tri thức có thêm tìm kiếm theo nghĩa: đặt `EMBED_MODEL` (ví dụ `embeddinggemma`) và `COMPOSE_PROFILES=embed` (nối bằng dấu phẩy với profile khác, ví dụ `chat,embed`) để model nhúng chạy trên máy chủ cùng Ollama; để trống thì chỉ tìm theo từ khóa. Việc vector hóa không đưa dữ liệu ra ngoài; chỉ model chat nhận câu hỏi và các dữ kiện được trích.

**Về số đo:**

| Chức năng | AI trên máy chủ (`qwen3:4b-instruct`) | Claude Haiku 5.5 |
|---|---|---|
| Đánh giá hồ sơ (mẫu hồ sơ trường học) | đối chứng 20/22, tập chỉnh 32/32 (miền sinh viên) | đối chứng 54/54 (sinh viên, đề cương, tờ trình) |
| Hỏi đáp | tập chỉnh 32/32 (phần lớn do đường tắt bằng mã) | đối chứng 10/12 (mã ngày 09/11) |
| AI vẽ quy trình | tập chỉnh: hợp lệ 9/10, nhóm duyệt 9/10, đúng cả bốn 6/10 | đối chứng: hợp lệ 12/12, đúng cả bốn 9/12 |

Tập chỉnh là bộ câu đã dùng khi sửa prompt và mã nên số thường cao hơn thực tế; đối chứng là bộ chạy một lần, chưa dùng để chỉnh. Chưa đo: AI trên máy chủ với bộ đối chứng hỏi đáp và vẽ quy trình, hai miền đề cương và tờ trình, máy chỉ có CPU. Tệp kết quả, cách đo và giới hạn: [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md).

## Tài liệu

Mục lục đầy đủ theo người đọc: [docs/README.md](docs/README.md).

| Tài liệu | Nội dung |
|---|---|
| [Hướng dẫn chấm thi](docs/guides/JUDGING_GUIDE.md) | Dành cho Ban giám khảo: chạy, trình diễn, kiểm thử |
| [Kịch bản demo 15 phút](docs/DEMO_SCRIPT.md) | Thuyết trình và đứng máy, kèm đường lui |
| [Kiến trúc](docs/ARCHITECTURE.md), [ADR](docs/adr/) | Luồng token, luồng một văn bản; quyết định công nghệ |
| [Hướng dẫn sử dụng](docs/USER_GUIDE.md) | Việc của từng vai trò, ai thấy màn hình nào |
| [Tài liệu API](docs/API_REFERENCE.md) | Mọi route, ai được gọi, dữ liệu vào và ra |
| [Dùng cho tổ chức khác](docs/guides/DEPLOY_FOR_ORGANIZATION.md) | Triển khai sạch, không dữ liệu mẫu |

## Đóng góp

Báo lỗi và đề xuất qua [Issues](https://github.com/giabuh/PlacetFlow/issues) (có mẫu sẵn). Đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước khi gửi pull request. Lịch sử thay đổi: [CHANGELOG.md](CHANGELOG.md).

## Giấy phép

PlacetFlow phát hành theo **[Apache License 2.0](LICENSE)**. Đây là giấy phép duy nhất của dự án; mã nguồn và tài liệu do nhóm viết đều theo giấy phép này.

Thư mục [LICENSES/](LICENSES/) chứa nguyên văn mọi giấy phép có mặt trong kho, theo quy ước [REUSE](https://reuse.software): mỗi tệp ghi giấy phép của nó ở dòng `SPDX-License-Identifier`, tệp không ghi được thì khai trong [REUSE.toml](REUSE.toml). Vì thế GitHub có thể liệt kê vài giấy phép cạnh Apache-2.0. Các giấy phép còn lại chỉ áp dụng cho phần chép từ bên ngoài:

| Giấy phép | Chỉ áp dụng cho |
|---|---|
| CC-BY-4.0 | `CODE_OF_CONDUCT.md`, chuyển thể từ Contributor Covenant 2.1 |
| OFL-1.1 | Hai tệp font Inter của giao diện đăng nhập Keycloak; font Be Vietnam Pro nhúng trong sơ đồ kiến trúc |
| ISC | Dữ liệu icon Lucide trong `NavIcon.vue`, `file-kind.js`, `landing.html` và sơ đồ kiến trúc |

Thư viện npm và font cài qua npm ghi trong [NOTICE](NOTICE); các dịch vụ Tầng 1 chạy từ image Docker chính thức của từng dự án. Danh sách đủ thư viện và image kèm giấy phép: [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md).

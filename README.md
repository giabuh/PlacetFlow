<!-- SPDX-License-Identifier: Apache-2.0 -->
# DX-OS Open-Core

Bài dự thi OLP Phần mềm Nguồn mở 2026: *Xây dựng Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở*.

- **Tầng 1 – Nền tảng dịch vụ lõi (headless, không có UI):** định danh/SSO, cổng API, dữ liệu có cấu trúc và phi cấu trúc, động cơ quy trình.
- **Tầng 2 – Ứng dụng duyệt và cấp văn bản:** người gửi nộp đề nghị, luật DMN xét điều kiện trên dữ liệu tra từ các phòng ban, AI chỉ nâng mức cảnh báo, người duyệt quyết định, văn bản PDF có mã QR để bên thứ ba kiểm chứng. Quy trình mới tạo bằng trình thiết kế sáu bước, không viết mã.

**Mục lục:** [Vấn đề](#vấn-đề-giải-quyết) · [Chạy thử](#chạy-thử-trong-5-phút) · [Kiến trúc](#kiến-trúc) · [Tính năng](#tính-năng) · [AI](#mô-hình-ai) · [Tài liệu](#tài-liệu) · [Hạn chế](#hạn-chế-đã-biết)

## Vấn đề giải quyết

Hệ thống trả lời ba câu hỏi mà một Phòng Công tác sinh viên (CTSV) sẽ đặt ra.

**1. Nỗi đau cụ thể là gì?** Ngay cả trường đã số hóa vẫn còn hai khoảng trống. Thứ nhất, đăng ký trực tuyến nhưng giấy vẫn phải đến nhận bản in: HUTECH hướng dẫn "3 bước" đăng nhập, đăng ký, nhận giấy tại cơ sở đã chọn, bản giấy nhận "sau tối đa 02 ngày làm việc" [1]. Thứ hai, bên nhận (ngân hàng chính sách xã hội, Ban Chỉ huy quân sự phường) không có cách nào tự kiểm tra giấy thật hay giả, trong khi giấy tờ giả để trốn nghĩa vụ quân sự là có thật [2]; phía trường cũng phải kiểm tra từng hồ sơ bằng tay. Đã có trường đưa việc quản lý và tra cứu văn bằng, chứng chỉ lên hệ thống trực tuyến (Đại học Kinh tế Quốc dân [3]); dự án làm điều tương tự cho giấy xác nhận sinh viên, kèm kiểm chứng bằng mã QR.

**2. Có gì mới?**

1. **Giấy tờ kiểm chứng được:** giấy PDF có mã QR; quét là mở trang công khai báo *Hợp lệ*, *Hết hạn* hoặc *Đã thu hồi*, chỉ lộ họ tên viết tắt và 4 số cuối MSSV. Mỗi cấp và thu hồi là một dòng trong sổ chỉ thêm, nối chuỗi băm SHA-256, không sửa được. Mỗi giấy còn in và nhúng trong QR một *mốc sổ ghi* (số thứ tự và mã băm dòng cuối sổ lúc cấp), và trình duyệt người kiểm tra nhớ mốc đầu sổ lần quét trước; sổ bị viết lại thì trang báo *Không xác minh được* ([ADR 0008](docs/adr/0008-moc-so-ghi.md)).
2. **AI sàng lọc chịu quản trị:** luật cứng (bảng DMN trên dữ liệu phòng ban) quyết định đủ điều kiện; AI đọc nội dung và tệp mà từng quy trình khai báo, chỉ nâng mức cảnh báo, không bao giờ tự duyệt hay từ chối; cán bộ CTSV quyết định.
3. **Một file BPMN là một dịch vụ mới:** form, danh mục và quyền khởi tạo sinh từ file, không sửa mã ([hướng dẫn](docs/guides/them-quy-trinh.md)).

**3. Có dễ triển khai không?** Một lệnh cài (`./scripts/up.sh`), nạp danh sách sinh viên từ CSV, có hướng dẫn đăng nhập bằng Google Workspace ([sso-google.md](docs/guides/sso-google.md)) và quy trình mẫu cho CTSV. Đối tượng là các trường nhỏ, cao đẳng không có đội IT: hệ thống HEMIS của Bộ đã quản lý 470 cơ sở đào tạo, nhưng nhiều trường vẫn duy trì các hệ thống rời rạc, và mô hình dùng chung nền tảng giữa các trường chưa phát triển mạnh [4]. Cùng lõi này chạy được cả trường học lẫn doanh nghiệp.

Nguồn (truy cập 26/10/2026):

1. HUTECH, [Hướng dẫn 3 bước thực hiện giấy xác nhận sinh viên trực tuyến](https://www.hutech.edu.vn/homepage/tin-hutech/14627824-huong-dan-3-buoc-thuc-hien-giay-xac-nhan-sinh-vien-truc-tuyen).
2. Tuổi Trẻ TP.HCM, [video về giấy tờ giả dùng để trốn nghĩa vụ quân sự](https://www.facebook.com/tuoitreTPHCMyeunuoc/videos/1039239621581382/) (Facebook).
3. Đại học Kinh tế Quốc dân, [Hệ thống quản lý văn bằng chứng chỉ](https://vbcc.neu.edu.vn/).
4. Nguyễn Duy Hiệu, [Chuyển đổi số trong các trường đại học công lập: Thực trạng và giải pháp](https://nghiencuu.tapchikinhtetaichinh.vn/chuyen-doi-so-trong-cac-truong-dai-hoc-cong-lap-thuc-trang-va-giai-phap-170527.html), Tạp chí Kinh tế - Tài chính (470 cơ sở trên HEMIS, bảng 1, và hai nhận định trích từ bài này).

## Chạy thử trong 5 phút

Cần Docker 24+ và Docker Compose v2.20+, khoảng 10 GB RAM trống, `curl` và `jq`.

```bash
./scripts/up.sh      # sinh .env, kiểm tra máy, dựng và chờ mọi dịch vụ healthy, in địa chỉ và tài khoản
```

Để bật AI, điền `ANTHROPIC_API_KEY` vào `.env` rồi chạy `docker compose up -d` (hoặc dùng model tại chỗ, xem [Mô hình AI](#mô-hình-ai)). Mở **http://localhost:9080**. Mật khẩu mọi tài khoản thử là `DEMO_USER_PASSWORD` trong `.env`.

| Tài khoản | Vai trò |
|---|---|
| `2280600001` Nguyễn Văn An | Sinh viên, bình thường |
| `2280600002` | Sinh viên, đang bảo lưu |
| `2280600003` | Sinh viên, đã dùng lượt vay vốn |
| `canbo.ctsv` | Cán bộ Phòng CTSV |
| `gv.an`, `gv.binh` | Giảng viên (bộ môn Công nghệ phần mềm; Quản trị kinh doanh) |
| `tbm.cntt` | Giảng viên, Trưởng bộ môn Công nghệ phần mềm |
| `pdt.lan` | Chuyên viên Phòng Đào tạo |
| `nv.hcth`, `nv.qtvt` | Nhân viên Phòng Hành chính - Tổng hợp; Phòng Quản trị - Vật tư |
| `tp.hcth`, `tp.qtvt` | Trưởng phòng Hành chính - Tổng hợp; Trưởng phòng Quản trị - Vật tư |
| `bgd.hieutruong` | Ban Giám đốc |
| `qt.quytrinh` | Quản trị quy trình của nhóm CTSV (vai trò `quan-tri-quy-trinh`, `ctsv`; cũng duyệt được hồ sơ CTSV) |
| `qt.daotao` | Quản trị quy trình của Phòng Đào tạo (vai trò `quan-tri-quy-trinh`, `phong-dao-tao`) |
| `qt.hethong` | Quản trị hệ thống (vai trò `quan-tri-he-thong`: quản lý Đơn vị, Người dùng, Vai trò, Trạng thái hệ thống) |
| `admin` | Tài khoản thử tổng hợp (vai trò composite `admin` gồm `quan-tri-he-thong`, `quan-tri-quy-trinh`, `ban-giam-doc` và các vai trò mẫu của trường) |

Các lệnh khác:

| Lệnh | Dùng để |
|---|---|
| `./scripts/smoke.sh` | Kiểm tra dịch vụ lõi và các quy tắc chặn của cổng |
| `./scripts/e2e.sh`, `node scripts/e2e-ui.mjs` | Chạy trọn luồng qua API; mở mọi màn ở 1440 và 390 px, kèm kiểm tra trợ năng axe (cần Playwright) |
| `./scripts/reset-demo.sh` | Đưa dữ liệu demo về như mới cài, giữ `.env` và model AI. **Xóa mọi hồ sơ, văn bản và tài khoản thêm sau khi cài** |
| `docker compose down` | Dừng |

Trang quản trị Keycloak chỉ mở từ chính máy chủ: http://127.0.0.1:8081/auth/admin (user `admin`, mật khẩu `KEYCLOAK_ADMIN_PASSWORD`). Phát triển giao diện và chạy test: [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md). Máy đã cài bản cũ: [Nâng cấp bản cài cũ](docs/guides/nang-cap.md).

## Kiến trúc

| Dịch vụ lõi | Thành phần | Giấy phép |
|---|---|---|
| Định danh, SSO | Keycloak 26 | Apache-2.0 |
| Cổng API (zero-trust) | Apache APISIX 3.11 | Apache-2.0 |
| Dữ liệu có cấu trúc + API tự sinh | PostgreSQL 17 + pgvector, PostgREST 12 | PostgreSQL, MIT |
| Dữ liệu phi cấu trúc (S3) | SeaweedFS 3.80 | Apache-2.0 |
| Quy trình (BPMN) | Flowable REST 7.1 | Apache-2.0 |

Mọi lời gọi từ bên ngoài đi qua điểm vào duy nhất ở cổng `:9080` (cổng `:8000` của ứng dụng và `:8080` của Keycloak không mở ra ngoài; riêng trang quản trị Keycloak chỉ gắn vào `127.0.0.1:8081` trên chính máy chủ):

| Đường dẫn | Chuyển tới |
|---|---|
| `/data/*` | PostgREST, schema `api` (bắt buộc token; PostgREST tự kiểm tra lại token và áp row-level security theo claim `role`) |
| `/workflow/*` | Flowable REST API, **chỉ nhận token của dịch vụ nền tảng** (`dxos-bff`) |
| `/workflow-jobs/*` | Flowable external worker API (agent AI lấy việc ở đây), chỉ dịch vụ nền tảng (`dxos-bff`) |
| `/identity/*` | Keycloak Admin REST của realm `dxos` (chỉ các đường dẫn người dùng/vai trò trong danh sách cho phép), **chỉ nhận token của `dxos-users`** |
| `/auth/realms/dxos`, `/auth/realms/dxos/*`, `/auth/resources/*` | Keycloak SSO và tài nguyên theme đăng nhập của realm `dxos`; mọi đường dẫn khác dưới `/auth` (kể cả `/auth/admin*`, `/auth/realms/master*` và tham số ma trận `;`) bị chặn (`403`) ngay tại cổng |
| `/*` (ưu tiên thấp nhất) | Ứng dụng Tầng 2 (`app:8000` nội bộ: giao diện Vue, `/api/*`, `/v/*`, `/public/verify/*`) |

Sơ đồ ba lớp, luồng token và đường đi của một văn bản từ lúc xin đến lúc quét QR: [docs/architecture.md](docs/architecture.md). Lý do chọn từng thành phần: [docs/adr/](docs/adr/).

## Tính năng

**Người gửi**
- **Danh mục quy trình:** các quy trình được gửi, nhóm theo phòng ban, có chuỗi bước và văn bản sẽ nhận.
- **Điền giúp:** mô tả bằng lời, AI điền biểu mẫu, người gửi kiểm tra rồi mới gửi.
- **Theo dõi hồ sơ:** bước đã qua (ai, khi nào, quyết định gì), bước đang chờ, bước còn lại, kèm sơ đồ.

**Người duyệt**
- **Hộp việc** lọc theo quy trình và nhãn AI; **duyệt hàng loạt** chỉ áp cho hồ sơ "Hợp lệ" đang hiện, BFF kiểm quyền từng việc.
- **Dữ liệu liên thông:** dữ liệu tra từ các phòng ban hiện ngay trong hồ sơ, ghi rõ nguồn, kèm kết quả luật. Người gửi không bao giờ nhận dữ liệu này.
- **Sàng lọc AI chịu quản trị:** bảng luật DMN quyết định đủ điều kiện; AI đọc nội dung và tệp mà quy trình khai báo, chỉ nâng cảnh báo, không tự duyệt hay từ chối. AI không chạy thì bộ hẹn giờ đẩy hồ sơ sang người duyệt.

**Văn bản kiểm chứng được**
- PDF A4 có mã QR, lưu trong SeaweedFS; mỗi lần cấp và thu hồi là một dòng trong sổ chỉ thêm, nối chuỗi băm SHA-256 ([ADR 0007](docs/adr/0007-so-ghi-postgresql.md)).
- Trang công khai `/v/<mã>` không cần đăng nhập: *Hợp lệ*, *Hết hạn*, *Đã thu hồi*; thả tệp PDF để so băm với sổ. Mốc sổ ghi trên giấy và trên máy người kiểm tra giúp phát hiện sổ bị viết lại ([ADR 0008](docs/adr/0008-moc-so-ghi.md)).

**Quản trị**
- **Trình thiết kế quy trình** (**Quản lý quy trình** → **Tạo quy trình**): sáu bước (thông tin, mục cần điền, nguồn dữ liệu, luật, cấp duyệt, AI và văn bản), sơ đồ cập nhật khi sửa, **Chạy thử** tô đường đi trên sơ đồ, **Triển khai** có kiểm tra phiên bản; trợ lý gợi ý điền sẵn từ mô tả bằng lời.
- **Tải BPMN/DMN** viết tay qua bộ kiểm tra theo danh sách cho phép ([hướng dẫn](docs/guides/them-quy-trinh.md)); mỗi nhóm quản trị chỉ sửa quy trình của nhóm mình.
- **Tổng quan** theo vai trò, **Cài đặt** tên và từ ngữ của tổ chức, **Người dùng**, **Đơn vị**, **Vai trò**, **Trạng thái hệ thống** (đo sáu dịch vụ lõi).
- Dùng cho tổ chức không phải trường học: chế độ sạch không dữ liệu mẫu ([hướng dẫn](docs/guides/dung-cho-to-chuc.md)).

Quy trình mẫu có sẵn trong bản demo:

| Quy trình | Người gửi | Dữ liệu tra | Người duyệt | Văn bản |
|---|---|---|---|---|
| `xac-nhan-sinh-vien` Giấy xác nhận sinh viên | Sinh viên | Hồ sơ sinh viên, số giấy còn hiệu lực trong học kỳ | Phòng CTSV | Giấy xác nhận (QR) |
| `duyet-de-cuong` Duyệt đề cương học phần | Giảng viên | Danh mục học phần, hồ sơ giảng viên | Trưởng bộ môn của học phần, rồi Phòng Đào tạo | Phiếu ban hành đề cương, kèm băm tệp đề cương |
| `duyet-to-trinh` Duyệt tờ trình | Nhân viên | Đơn vị của người gửi, định mức còn lại | Trưởng phòng; vượt ngưỡng hoặc vượt định mức thì Ban Giám đốc | Phiếu phê duyệt |

## Mô hình AI

Mặc định là **Claude Haiku 5.5** qua API của Anthropic (`ANTHROPIC_API_KEY` trong `.env`). **Khi đó dữ liệu rời máy chủ:** mô tả, mục đích, ghi chú, dữ liệu phòng ban mà bước sàng lọc tra được và chữ trong tệp PDF được gửi tới Anthropic. Muốn mọi thứ ở lại máy chủ: đặt `LLM_PROVIDER=ollama` và chạy `docker compose --profile ollama up -d` (model `qwen3:4b-instruct`, Apache-2.0; nên có GPU NVIDIA từ 4 GB VRAM, lần đầu tải khoảng 2,5 GB).

Dù dùng model nào, AI chỉ nâng cảnh báo và gợi ý; mất AI thì luật vẫn quyết định và hồ sơ ghi "Trợ lý AI không khả dụng".

Kết quả đo trên bộ đối chứng chưa dùng để chỉnh prompt (`claude-haiku-5-5`): sàng lọc 22/22 (giấy xác nhận), 16/16 (đề cương), 16/16 (tờ trình); trợ lý gợi ý quy trình 12/12 hợp lệ, 10/12 đúng ý. Cách đo, giới hạn và các lần chạy: [docs/danh-gia-ai.md](docs/danh-gia-ai.md).

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [docs/guides/huong-dan-cham-thi.md](docs/guides/huong-dan-cham-thi.md) | Dành cho Ban giám khảo: chạy, trình diễn, kiểm thử |
| [docs/demo-script.md](docs/demo-script.md), [docs/guides/kich-ban-demo-15-phut.md](docs/guides/kich-ban-demo-15-phut.md) | Kịch bản thuyết trình 10 phút; kịch bản đứng máy 15 phút có đường lui |
| [docs/architecture.md](docs/architecture.md), [docs/adr/](docs/adr/) | Kiến trúc, luồng token; các quyết định công nghệ |
| [docs/guides/cau-hinh.md](docs/guides/cau-hinh.md) | Tệp cấu hình, tên và từ ngữ của tổ chức, thêm vai trò, nạp danh sách sinh viên |
| [docs/guides/them-quy-trinh.md](docs/guides/them-quy-trinh.md) | Thêm quy trình bằng tệp BPMN + bảng luật DMN |
| [docs/guides/dung-cho-to-chuc.md](docs/guides/dung-cho-to-chuc.md) | Triển khai sạch cho tổ chức khác |
| [docs/guides/sso-google.md](docs/guides/sso-google.md) | Đăng nhập bằng Google Workspace |
| [docs/guides/nang-cap.md](docs/guides/nang-cap.md) | Nâng cấp bản cài cũ |
| [docs/danh-gia-ai.md](docs/danh-gia-ai.md) | Mô hình AI, dữ liệu gửi đi, kết quả đo và giới hạn |
| [docs/design/he-thong-giao-dien.md](docs/design/he-thong-giao-dien.md) | Hệ thống giao diện: token, component, cách xem thử |
| [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md), [docs/CODE_STYLE_GUIDE.md](docs/CODE_STYLE_GUIDE.md), [CONTRIBUTING.md](CONTRIBUTING.md) | Môi trường phát triển, quy ước mã, cách đóng góp |
| [CHANGELOG.md](CHANGELOG.md) | Lịch sử thay đổi |

## Báo lỗi và đóng góp

Dùng mục Issues của kho mã nguồn (có mẫu báo lỗi và đề xuất tính năng). Xem [CONTRIBUTING.md](CONTRIBUTING.md) trước khi gửi pull request.

## Giấy phép

Apache License 2.0, xem [LICENSE](LICENSE). Các thành phần bên thứ ba được dùng qua image Docker chính thức của từng dự án, không đóng gói kèm mã nguồn.
Thư viện JavaScript của Tầng 2 (khai báo trong `app/package.json`, cài qua npm): Fastify, @fastify/static, @fastify/rate-limit, jose, pdf-lib, @pdf-lib/fontkit, qrcode, @xmldom/xmldom, Vue, Vite, @vitejs/plugin-vue, tailwindcss, @tailwindcss/vite (MIT); keycloak-js, pdfjs-dist, @anthropic-ai/sdk (Apache-2.0; riêng @anthropic-ai/sdk chỉ được gọi khi bật `LLM_PROVIDER=anthropic`).

### Font giao diện

Giao diện dùng font Inter (gói `@fontsource-variable/inter`), giấy phép SIL OFL-1.1, bản quyền The Inter Project Authors. Font cài qua npm và được Vite đóng vào bản build; không nằm trong kho mã nguồn và không tải từ máy chủ ngoài lúc chạy.

### Font giấy xác nhận

Giấy PDF nhúng font Noto Serif (Regular, Bold), giấy phép SIL OFL-1.1 (OSI phê duyệt), bản quyền The Noto Project Authors. Font không nằm trong kho mã nguồn: `app/Dockerfile` tải từ kho chính thức [notofonts/notofonts.github.io](https://github.com/notofonts/notofonts.github.io) theo commit cố định và kiểm tra `sha256sum -c`.
Chạy test ngoài Docker: đặt `FONT_PATH` và `FONT_BOLD_PATH` tới font TTF có tiếng Việt. Mặc định là `/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf` (`fonts-noto-core` trên Debian/Ubuntu), nếu không có thì test bị bỏ qua. Ví dụ: `cd app && FONT_PATH=/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf FONT_BOLD_PATH=/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf npm test`.
Tên in trên giấy: tên đã lưu ở màn hình **Cài đặt**, nếu chưa lưu thì `ORG_NAME`. Tên được niêm phong trong sổ cùng giấy.

## Hạn chế đã biết

- SeaweedFS chưa bật xác thực S3, chỉ truy cập được trong mạng Docker và từ máy chủ. Cần bật trước khi đưa lên Internet.
- Ai đăng nhập mà biết khóa ngẫu nhiên của tệp đính kèm thì tải được tệp đó.
- Keycloak chạy chế độ `start-dev` (HTTP).
- Chưa đưa lên Internet (HTTPS, tên miền, Keycloak production): QR chỉ quét được trong cùng mạng với `PUBLIC_URL`.
- Giấy chưa có chữ ký số (PAdES); tính xác thực đến từ sổ ghi và trang kiểm chứng. Chuỗi băm phát hiện sửa dữ liệu nhưng không ngăn được quản trị viên CSDL dựng lại cả chuỗi ([ADR 0007](docs/adr/0007-so-ghi-postgresql.md)); mốc sổ ghi trên giấy và trên máy người kiểm tra giúp bắt việc đó, trong giới hạn sau ([ADR 0008](docs/adr/0008-moc-so-ghi.md)):
  - Người có quyền quản trị CSDL có thể thay các hàm kiểm tra (`api.check_anchors`) để luôn báo khớp; khi đó chỉ kiểm toán độc lập phát hiện được (bản sao CSDL, nạp hàm từ mã nguồn, so với mốc trên các giấy thu thập được). Mốc cũng không phát hiện việc thêm một giấy giả mới.
  - Xóa dòng thu hồi chỉ bị phát hiện khi máy kiểm tra đã nhớ mốc sau dòng đó, hoặc có người quét một giấy cấp sau dòng đó. Máy chưa từng quét thì không có gì để so: trong một lần chạy thật, sau khi sổ bị viết lại, một thiết bị chưa từng quét mở đường dẫn QR của chính giấy đó vẫn thấy HỢP LỆ, vì mốc in trên giấy có trước dòng bị xóa.
  - Người chỉ có quyền CSDL và để nguyên hàm kiểm tra bị phát hiện khi một giấy cấp sau dòng bị sửa được quét, hoặc khi một máy đã nhớ mốc sau dòng đó quét bất kỳ giấy nào.
  - Người chiếm máy chủ sửa được mã kiểm tra để luôn báo khớp; chỉ kiểm toán độc lập (bản sao CSDL, `api.check_anchors`, mốc trên các giấy thu thập được) phát hiện được.
  - Khôi phục bản sao lưu cũ hơn giấy đã phát làm các giấy cấp sau đó báo KHÔNG XÁC MINH ĐƯỢC; sổ khi đó thật sự đã mất dòng.
  - Mốc dài 128 bit; giấy cấp trước khi có mốc không kèm mốc.
- Có bốn mẫu văn bản (giấy xác nhận sinh viên, phiếu ban hành đề cương, phiếu phê duyệt, phiếu xác nhận chung); mẫu mới cần thêm vào `app/server/documents.js` và danh sách cho phép trong `app/server/validate.js`.

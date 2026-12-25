<!-- SPDX-License-Identifier: Apache-2.0 -->
# Changelog

Định dạng theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), đánh số theo [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Rút lại, sửa và gửi lại đề nghị.** Người gửi xem lại nội dung đã gửi, rút lại khi chưa ai xử lý, và gửi lại từ nội dung cũ khi bị từ chối. Trang của đề nghị nói ai đang xem và người gửi có cần làm gì không.
- **Sổ dữ liệu nhắc trước hạn và chia sẻ cho nhiều nhóm (SQL 055).** Nhắc đúng ngày, trước 7, 14 hoặc 30 ngày; dòng quá hạn hiện ở Trang chính. Mỗi sổ mở được cho nhiều nhóm cùng xem.
- **Ngân sách năm của mọi đơn vị trên một trang** cho Kế toán và Ban Giám đốc; trưởng đơn vị xem ngân sách của đơn vị mình. Trợ lý trả lời được "các phòng đã tiêu bao nhiêu, còn bao nhiêu".
- **Mã rút gọn của văn bản** (VB-năm-8 ký tự) in cạnh mã QR và tìm được ở mọi danh sách. Trang kiểm tra công khai vẫn chỉ nhận mã dài.
- **Trưởng đơn vị xem được các dòng lấy từ phần mềm của đơn vị mình** (chỉ xem, trừ dữ liệu cá nhân).

- **Gói Một cửa phường và gói Phòng khám (`app/goi/mot-cua-phuong/`, `app/goi/benh-vien/`).** Hai gói ngành có dịch vụ công khai gọi theo số thứ tự: hộ tịch và chứng thực (một bước tại quầy), khám bệnh (tiếp đón, phòng khám theo loại khám, xét nghiệm khi được chỉ định, khám lại được ưu tiên, gọi xen kẽ với người mới đến). Gói Phòng khám chỉ gồm tệp của gói.
- **Gói khai nhóm riêng (`goi.json` `vaiTro`) và quy trình vẽ trên khung vẽ (`processes/canvas/`).** Cài gói tạo các nhóm còn thiếu trước khi tạo người dùng; `scripts/e2e-goi-cong-khai.mts` đi hết mọi dịch vụ công khai của một gói đã cài.
- **Bảng luật và rẽ nhánh đọc được mục nhân viên nhập ở bước trước** (mục bắt buộc); mức ưu tiên (`uuTien`) được tính lại giữa quy trình.

### Changed

- **Giao diện làm lại để ai cũng dùng được ngay** ([PHASE_14.md](docs/product-rediscovery/PHASE_14.md)). Một khung cho mọi trang, điện thoại có thanh dưới; Trang chính mở đầu bằng **Cần bạn làm**; người duyệt đọc điều nặng nhất trước và ba nút quyết định luôn trong tầm tay; quy trình soạn bằng danh sách bước, chạy thử trước khi dùng; **Người và đơn vị** là một trang; ngày luôn viết ngày/tháng/năm.
- **Duyệt một hồ sơ không đạt quy tắc phải ghi vì sao.** Máy chủ trả 400 khi thiếu lý do; người chỉ được xem một phần hồ sơ cũng được báo là có quy tắc không đạt.
- **Quyền `admin` (Toàn quyền) không cấp hay bỏ được trong ứng dụng nữa**, chỉ trong Keycloak.
- **Đăng xuất đưa về trang đầu.**
- **Tên người đáng tin và trang Tài khoản và mật khẩu.** Quyết định, nhật ký quyết định và tin nhắn ghi tên theo danh sách nhân sự, không theo tên người dùng tự đặt; chỉ người quản trị sửa được họ tên và email. Trang **Tài khoản và mật khẩu** (thay **Passkey của tôi**) để đổi mật khẩu và đăng ký vân tay hoặc khuôn mặt; mật khẩu có ít nhất 8 ký tự, nhập sai 10 lần thì tạm khóa; tệp tải lên phải đúng loại đã khai ([UPGRADING.md](docs/guides/UPGRADING.md)).
- **Không có mô hình AI thì không nói tới AI, và không việc nào phải chờ.** `LLM_PROVIDER=off` là mặc định của bản cài mới; model không kết nối được thì các lượt sau báo ngay; số liệu tác động và bản tin hiện trước, câu của AI đến sau; kết quả kiểm tra ghi rõ từ quy tắc hay từ AI. Mức tác động tính theo phần của chính hồ sơ; nhật ký quyết định chỉ ghi số liệu đã hiện trên màn hình người duyệt ([UPGRADING.md](docs/guides/UPGRADING.md)).
- **Câu hỏi gửi trợ lý không còn nằm trong địa chỉ.** `GET /api/tro-ly/suy-luan` thành `POST` với thân JSON; nhật ký của máy chủ và nhật ký truy cập của cổng chỉ ghi đường dẫn, không ghi phần sau dấu `?`. Phải khởi động lại cổng ([UPGRADING.md](docs/guides/UPGRADING.md)).
- **Bước ghi dữ liệu và cấp văn bản chỉ phát hành được khi bước duyệt cuối trên mọi đường tới đó trả lời Duyệt.** Đường hết giờ, từ chối và yêu cầu bổ sung không còn được tính là đã duyệt, và người gửi sửa lại thì phải duyệt lại; gói tải lên cũng được kiểm. Bản đang chạy không đổi, trang quản trị quy trình đánh dấu bản nào cần sửa.
- **Gửi lại một đề nghị không tạo hồ sơ thứ hai** ở mọi quy trình (cùng `requestId`); nội dung đã sửa thì được báo là chưa gửi, kèm hồ sơ đầu. Hồ sơ gửi hỏng không còn nằm trong số liệu và **Vừa diễn ra**; hồ sơ không ai quyết định ghi **Đã hủy**, hồ sơ xong mà không ai phải duyệt ghi **Hoàn thành**; đồ thị tri thức, phiếu thay đổi dữ liệu và cấp lại văn bản theo giới hạn mục được xem của từng bước. SQL và máy chủ phải nâng cấp cùng nhau, xem [Nâng cấp](docs/guides/UPGRADING.md#nhánh-super-upgrade--thử-nghiệm-trước-khi-phát-hành).
- **Trang Liên thông dữ liệu gọn lại (`app/web/src/features/ekg/`).** Hai thẻ **Tình hình** và **Cấu hình nguồn** (chỉ quản trị hệ thống); dải tóm tắt (việc chờ, ba mức kết nối, bản ghi đã liên kết, đối soát ngân sách); việc đang chờ có lọc theo loại, người xử lý, số ngày chờ và **Mở việc** cho người được giao; bản đồ có dạng **Sơ đồ** / **Bảng**, nhãn đường nối không còn đè lên khối; phiếu thay đổi dữ liệu là một danh sách với thanh bốn bước, phần **Cài đặt** gộp **Bỏ qua xác nhận** và **Gửi tự động**; nguồn dữ liệu và từ điển dữ liệu thành danh sách gập lại.
- **Chuyển số sang nơi khác** chỉ trong cùng một bước (ví dụ sang phòng khám khác); bước lấy nhóm theo bảng luật có hàng chờ ngay từ đầu ngày.

## [2.0.4] - 2026-12-03

### Changed

- **Trang giới thiệu (landing):** cuộn liền mạch theo từng mục (thanh tiến độ, mục đang xem trên thanh điều hướng, khung **Xem sản phẩm** ghim khi cuộn và cắt phóng đúng vùng đang nói); hàng số liệu đầu trang chỉ còn số thật; mục Kiến trúc khớp 2.0.3 (câu hỏi "Chọn bản cài" của `scripts/up.sh`, phần bật thêm `bge-m3`, ClamAV, DuckDB, Node-RED). Tôn trọng `prefers-reduced-motion`. (#231)
- **README:** banner nền tảng mới, có bản sáng và bản tối đổi theo giao diện GitHub của người xem; câu giới thiệu viết lại theo phần About của kho; logo PlacetFlow trong con dấu của banner. (#232, #235)
- **Khung vẽ, hộp thoại Biểu mẫu người gửi:** bố cục 3 cột, biểu tượng SVG thay cho emoji, nút gạt Bắt buộc, tờ xem trước có chỉ mục và khung mô phỏng cho ô thiết bị (`FormBuilder.vue`, `FieldPreview.vue`, `FieldKindIcon.vue`). (#233)

### Fixed

- **`docs/PROBLEM.md`:** số liệu khảo sát chuyển đổi số dẫn đúng theo bài gốc (tên rào cản, năm báo cáo, đơn vị và cỡ mẫu khảo sát). (#234)

## [2.0.3] - 2026-12-03

### Added

- **Kho dữ liệu lịch sử Parquet (profile `lake`, tùy chọn).** DuckDB 2.0.1 cứ `LAKE_EVERY` xuất sổ chi, văn bản đã cấp và sự kiện sổ ghi ra Parquet trên SeaweedFS (bucket `lake`, chia `year=`/`month=`), qua vai trò chỉ-đọc `lake_reader` (`app/sql/032_lake.sql`); `./scripts/lake-query.sh` xem chi theo phòng theo tháng. `init-env.sh` thêm `LAKE_DB_PASSWORD` vào `.env` cũ.
- **Quét mã độc tệp tải lên (profile `scan`, tùy chọn).** ClamAV 1.4 chạy như dịch vụ riêng; tải tệp, CSV liên thông và gói plugin bị từ chối (422) khi nhiễm, `SCAN_FAIL=closed` từ chối khi không quét được. Một số đầu vào không được quét, xem [LIMITATIONS.md](docs/LIMITATIONS.md).
- **Số liệu cảm biến và bản sao số thiết bị (`OT_INGEST_SECRET`, profile `noi`).** `POST /ot/chi-so` nhận số liệu ký HMAC-SHA256, lưu chuỗi thời gian, mở một đề nghị kèm tệp bằng chứng khi vượt ngưỡng; trang **Đồ thị tổ chức › Thiết bị · Bản sao số** (`GET /api/thiet-bi`, `GET /api/thiet-bi/truc-tiep`) cập nhật trực tiếp (`app/sql/033_*.sql`).
- **Mục "Nguyên lý thiết kế DX-OS (i)-(iv)" trong [ARCHITECTURE.md](docs/ARCHITECTURE.md)**, ba tài khoản dùng thử công khai trên bản trực tuyến (không có quyền quản trị), khai báo giấy phép đủ thành phần mới (ClamAV, DuckDB, bge-m3) trong [NOTICE](NOTICE) và [THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md).
- **Cổng tài liệu (VitePress):** trang chủ mới, căn lại tỷ lệ cột bảng, chữ PlacetFlow ở chân trang sắc nét hơn, bỏ số đếm kiểm thử và mục chấm thi khỏi cổng tài liệu sản phẩm.

### Changed

- **Tầng 1 (`docker-compose.yml`) chỉ còn lõi không giao diện:** Mattermost, Node-RED và plugin mẫu chuyển sang `app/compose.yml` (cùng profile, cùng volume). Dịch vụ lõi có `restart: unless-stopped`.
- **Tệp đính kèm đi qua cổng APISIX:** route `/storage` chỉ nhận token dịch vụ `placetflow-bff`; giới hạn 600 yêu cầu/phút tính theo từng người gọi (trước là mỗi IP) và trả 429 khi vượt. **Nâng cấp:** chạy lại `./scripts/up.sh` (tự khởi động lại cổng); dựng tay thì thêm `docker compose restart gateway` ([UPGRADING.md](docs/guides/UPGRADING.md)).
- **Mô hình nhúng mặc định đổi từ `embeddinggemma` (Gemma Terms) sang `bge-m3` (MIT, ~1,2 GB):** lần đồng bộ sau nhúng lại các đề nghị đang mở; trong lúc đó tìm theo nghĩa lùi về từ khóa.
- **Màn hình đồng ý của Keycloak dùng mẫu gốc cộng một script nhỏ** (`oauth-switch.js`) thay cho bản sao có sửa của `login-oauth-grant.ftl`.
- **Sửa mô tả sai lệch với mã:** Hộp đen quyết định có outbox bền; chỉ đề nghị chi và bước passkey được niêm phong; `deploy.yml` tự triển khai khi push vào `prod`; "20 plugin" là số trên PlacetFlow Hub (danh mục `catalog/` trong kho có 2); số ADR là 15; liên kết Keep a Changelog; thông tin liên hệ chuyển sang báo cáo lỗ hổng riêng tư và GitHub Discussions của kho.
- `docs/THIRD_PARTY_LICENSES.md` đổi tên thành `docs/THIRD_PARTY_NOTICES.md`: GitHub không còn hiện hai thẻ "License" trên trang kho.
- README: banner, mục "Dành cho giám khảo", "Ảnh màn hình" mở sẵn, "Giới hạn đã biết", phần cuối tách thành Tài liệu, Đóng góp, Giấy phép.

### Fixed

- **Định dạng tệp xuất bản sao số JSON-LD / NGSI-LD (`ban-sao-routes.ts`, `api.mock.ts`).** Xuất JSON có xuống dòng và thụt lề 2 khoảng trắng (`JSON.stringify(doc, null, 2)`) thay vì dồn 1 dòng duy nhất, giúp đọc trực tiếp dễ dàng trong trình soạn thảo.
- **Hiển thị gợi ý mục biểu mẫu và mở thẳng mục AI đề xuất trên khung vẽ (`Fields.vue`, `FormBuilder.vue`, `Inspector.vue`, `BaiHoc.vue`, `Canvas.vue`).** Truyền `hint` ra biểu mẫu gửi/xem trước, bổ sung ô chỉnh sửa **Gợi ý** trong `FormBuilder.vue` và hiển thị dưới từng mục ở bảng chi tiết khối khởi tạo; khi bấm **Mở trên khung vẽ** từ đề xuất AI ở trang Vướng mắc/Bài học, khung vẽ tự khôi phục bản nháp và mở thẳng `FormBuilder` tại đúng mục vừa sửa hoặc thêm mới.
- **Tệp đính kèm trên biểu mẫu (`Fields.vue`, `NewRequest.vue`, `TaskDetail.vue`).** Thêm nút **Xóa tệp** và **Đổi tệp** bên cạnh tệp đã tải lên (xóa giá trị biểu mẫu và đặt lại ô chọn tệp để chọn lại ngay cả cùng một tệp), đồng thời nối lại sự kiện `@upload` cho bước bổ sung hồ sơ trong `TaskDetail.vue`.

## [2.0.2] - 2026-12-02

### Changed

- Số phiên bản trong `app/package.json` và `hub/package.json` khớp với bản phát hành (2.0.2); `/api/version` và cửa MCP báo đúng số này.
- `docs/THIRD_PARTY_LICENSES.md` liệt kê thêm thư viện của trang tài liệu (`website/package-lock.json`).
- Bản phát hành đính kèm mã nguồn dạng `.tar.gz` kèm tệp `.sha256`.

### Fixed

- Bỏ hai chỗ trỏ tới tài liệu nội bộ không có trong kho (`scripts/thu-thang/README.md`, chú thích `app/sql/015_quy_che.sql`).

## [2.0.1] - 2026-11-30

### Added

- **Kho cộng đồng PlacetFlow (`hub/`).** Cloudflare Worker, D1 và giao diện Vue cho cộng đồng đăng plugin và gói quy trình, doanh nghiệp tìm, xem và tải về. Đăng nhập bằng GitHub, kiểm bản kê khai và gói bằng đúng bộ kiểm của lõi, người duyệt duyệt hoặc từ chối, thu hồi được. Mục đã duyệt được ký Ed25519 thành `/catalog/index.json` mà lõi đọc sẵn (`PLUGIN_CATALOGS`, `PLUGIN_TRUSTED_KEYS`), kèm gói ngoại tuyến `/catalog/bundle.json`. Trang Plugin của lõi có nút mở kho. Hướng dẫn triển khai, đổi khóa và kiểm duyệt ở `hub/README.md`; `hub/scripts/seed.mjs` nạp dữ liệu mẫu, `hub/scripts/e2e-core.sh` kiểm với lõi đang chạy. Không đổi định dạng danh mục hay chữ ký của lõi, không có SQL mới cho lõi.
- **18 plugin cộng đồng chạy ngoại tuyến (`plugins/`).** Kiểm tra định dạng CCCD, email, chuẩn hoá họ tên, bỏ dấu tiếng Việt; đọc số tiền bằng chữ, tính VAT, quy đổi ngoại tệ theo tỷ giá nhập tay, tính trả góp, khấu hao đường thẳng, trích bảo hiểm của người lao động theo tỷ lệ cấu hình; cộng ngày làm việc, kiểm hạn, kiểm tuổi, tính phép năm theo Điều 113-114 BLLĐ 2019; định tuyến duyệt theo số tiền, kiểm hạn mức, chọn báo giá thấp nhất; tạo chuỗi VietQR. Mỗi plugin có bản kê khai, `logic.mjs` thuần kèm kiểm thử, vòng nhận việc và Dockerfile theo mẫu `mau-node`; không gọi ra mạng. Mức luật định (tỷ lệ, mức trần, tỷ giá, ngày nghỉ âm lịch) do quản trị viên nhập, plugin không giữ con số pháp lý nào. `hub/scripts/seed.mjs` giờ đăng mọi plugin trong `plugins/`, lấy thẻ từ dòng "Thẻ:" của README.
- **Phóng to khung trợ lý web (`Mở rộng` / `Thu nhỏ`) và tinh chỉnh danh mục khả năng.** Khung trợ lý nổi có thêm nút **Mở rộng** cạnh nút đóng để mở hộp thoại căn giữa tối đa 860×760px (cột hội thoại tối đa 760px, `--container-chat-wide`) với nền tối mờ dịu, màn hình chào kèm lưới gợi ý khi hội thoại trống và khung nhập hợp nhất; nút đổi sang **Thu nhỏ** để quay lại đúng vị trí khung 384px trước đó.
  - Chuyển kích thước giữ nguyên cuộc trò chuyện, chữ đang gõ cùng vị trí con trỏ, và giữ đúng một luồng SSE đang chạy. Phím `Esc` thu nhỏ khi đang mở rộng, bấm lần hai mới đóng khung.
  - Các gợi ý câu hỏi tự xuống dòng ở cả khung nhỏ và khung lớn để đọc đủ nội dung; trên điện thoại khung bám `visualViewport` để ô nhập luôn nằm trên bàn phím ảo và chỉ vùng tin nhắn cuộn.
  - Khi hỏi nhiều chức năng kèm việc ngoài quyền, câu trả lời giữ nguyên thứ tự người dùng đã hỏi và rút gọn lời mở đầu. Không có SQL mới.

- **Trợ lý web soạn và sửa bản nháp đề nghị qua nhiều lượt hội thoại.** Người dùng đi từ nút **Soạn đề nghị** hoặc gõ thẳng nhu cầu (ví dụ *"Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu"*) đều nhận thẻ bản nháp gọn trong khung chat gồm các mục đã điền, danh sách mục bắt buộc còn thiếu, hướng dẫn điền tay khi model gặp lỗi và nút **Mở bản nháp**.
  - Khi đang có bản nháp trong cuộc trò chuyện, câu sửa từng mục (ví dụ *"Bổ sung lý do là kho chỉ còn một hộp dự phòng"*, *"Đổi số tiền thành 2 triệu"*, *"Đổi loại chi thành Thiết bị"*) cập nhật đúng trường yêu cầu (`deNghi.sua`) và giữ nguyên số tiền cùng các mục khác; nếu yêu cầu có thể áp vào nhiều mục, trợ lý hỏi lại kèm các lựa chọn bấm được.
  - **Mở bản nháp** mở đúng biểu mẫu với dữ liệu mới nhất kể cả khi biểu mẫu của quy trình đó đã mở sẵn trước đó; chưa phát sinh hồ sơ cho tới khi người dùng tự bấm **Gửi đề nghị**. **Trò chuyện mới** tách ngữ cảnh bản nháp cũ; nhu cầu nghiệp vụ khác vẫn tạo bản nháp riêng. Không có SQL mới.

- **Trợ lý web trả lời rõ về khả năng theo quyền và điều kiện duyệt nhanh.** Khi người dùng hỏi chung ("Bạn làm được gì?"), hỏi đích danh một hay nhiều chức năng ("Hiện tại bạn có thể giúp tôi duyệt đề nghị và tạo đề nghị được không?"), hoặc hỏi điều kiện duyệt nhanh ("Khi nào hồ sơ được duyệt nhanh?"), trợ lý trên web trả lời thẳng từ danh mục khả năng chung ở máy chủ (`app/server/tro-ly/kha-nang.js`) mà không gọi model và không quét Hộp việc.
  - Câu hỏi chung hiện tối đa 3 chức năng phù hợp nhất với màn hình và quyền tài khoản hiện tại kèm nút **Xem thêm N chức năng** để mở toàn bộ danh mục người đó được dùng. Câu hỏi đích danh hiện đúng các mục được hỏi theo thứ tự, tách rõ phần chưa được phân quyền hoặc ngoài phạm vi hỗ trợ (không gắn nút thao tác khi thiếu quyền).
  - Bấm **Soạn đề nghị** trên thẻ khả năng hiện ngay câu gợi mở trong hội thoại, đưa con trỏ về ô nhập mà vẫn giữ nguyên chữ đang gõ, kèm một gợi ý chỉ điền vào ô nhập để người dùng chỉnh rồi gửi; gửi trực tiếp nhu cầu chi tiêu ở lượt tiếp theo đi thẳng vào luồng soạn bản nháp đề nghị hiện có.
  - Câu hỏi "Khi nào hồ sơ được duyệt nhanh?" và nút **Xem điều kiện** dùng chung 4 điều kiện theo đúng thứ tự (quyền bước duyệt và tách xác nhận liên thông, nhãn **AI sàng lọc: Hợp lệ** cùng loại trừ lỗi/Cao/Nghiêm trọng, quy tắc số dư ngân sách `< 0` và `= 0` khi có số liệu, người dùng xem và máy chủ kiểm lại ở bước xác nhận); chỉ quét Hộp việc khi người dùng bấm xem danh sách thật.
  - Không đổi nghiệp vụ duyệt nhanh hay luồng Mattermost hiện có; không có SQL mới.
- **Danh mục plugin có chữ ký.** Trang Plugin có thêm danh mục: duyệt, xem trước và cài plugin từ danh mục Ed25519 (`PLUGIN_CATALOGS`, `PLUGIN_TRUSTED_KEYS`, `PLUGIN_CATALOG_HTTP_HOSTS`), cài từ link không chữ ký sau khi xác nhận, nhập gói ngoại tuyến, gỡ cài đặt, tự tắt plugin bị thu hồi, và lệnh `docker run` kèm khối compose cho ảnh ghim sha256 (BFF không chạy container). Bản bị thu hồi hiện nhãn `bi-thu-hoi` ở danh mục đã cài nó; cài bản sửa xong trang nhắc thay container rồi mới bật lại; thẻ Đã cài đếm số lần chạy bằng bản bị thu hồi kèm mã hồ sơ. Bản kê khai có `author`, `runtime.image`, `minCore`; `GET /api/version`. Danh mục chính thức ở `catalog/` (khóa `338724b62ee33b61`, `scripts/init-env.sh` thêm khóa vào `.env` mới), công cụ `scripts/plugin-ky.mjs` và `scripts/plugin-kiem.mjs`, mẫu `plugins/mau-node` ([ADR 0014](docs/adr/0014-danh-muc-plugin.md)).
- **Năng lực thiết bị: ảnh chụp, chữ ký tay, vị trí, quét mã, và duyệt bằng vân tay / Face ID (passkey).** Bốn kiểu mục mới ở biểu mẫu (`photo`, `signature`, `location`, `scan`), người điền chụp, vẽ, lấy vị trí hoặc quét ngay trên trình duyệt; ở khối duyệt có ô "Yêu cầu xác nhận bằng vân tay / Face ID (passkey)". Lõi không cần plugin cho các việc này ([ADR 0013](docs/adr/0013-nang-luc-thiet-bi.md)).
  - Mục thiết bị chỉ ở biểu mẫu bắt đầu, bước sửa lại và bước nhân viên; BPMN vẫn là `type="string"` với loại ghi ở `dataObject` `deviceFields`, bước passkey ghi ở `passkeySteps`. Ảnh được nén lại thành JPEG ngay trên máy (xóa EXIF); BFF kiểm lại dạng, khoảng và khóa tệp của mọi giá trị.
  - Duyệt bằng passkey: Keycloak hỏi lại passkey ở mức xác thực 2; hộp đen ghi mức xác thực, thời điểm, mã băm ảnh và nét ký, giá trị vị trí và mã quét (không ghi ảnh). Bước passkey luôn niêm phong, kể cả quy trình không có tiền.
  - Trang **Passkey của tôi** để đăng ký passkey, route `GET /api/me/passkey`, `scripts/setup-passkey.sh` (do `up.sh` chạy). Chỉ dẫn ở [Thêm một quy trình](docs/guides/ADD_A_PROCESS.md#mục-thiết-bị-ảnh-chữ-ký-tay-vị-trí-quét-mã), [Bật HTTPS](docs/guides/DEPLOY_FOR_ORGANIZATION.md#bật-https), [Cấu hình passkey](docs/guides/CONFIGURATION.md#xác-thực-bằng-passkey-vân-tay--face-id). Hạn chế đã biết ở [LIMITATIONS.md](docs/LIMITATIONS.md#thiết-bị-và-passkey). Nét ký và xác nhận bằng passkey là "bằng chứng xác nhận", không phải chữ ký số. Các trang Keycloak hỏi passkey hiện tiếng Việt.
  - `KEYCLOAK_ADMIN_URL` và `KEYCLOAK_ADMIN_PORT` (tùy chọn) chọn địa chỉ quản trị Keycloak của `scripts/setup-plugin.sh`.

- **Plugin: khối mới cho khung vẽ, do cộng đồng viết và chạy ngoài lõi.** Plugin là một bản kê khai `plugin.json` (JSON Schema 2020-12, SPDX, SemVer) cộng một dịch vụ tự chạy; quản trị hệ thống cài từ trang Plugin, người vẽ kéo khối vào sơ đồ, và BFF làm môi giới việc nên plugin không bao giờ gọi Flowable ([ADR 0012](docs/adr/0012-plugin-ngoai-loi.md), sửa đổi ADR 0005).
  - Mỗi plugin một client Keycloak `plugin-<id>`; token plugin chỉ dùng được ở `/api/plugin/*`, và route đó chỉ nhận token plugin của plugin đang bật. Plugin chỉ nhận `config` và `inputs` đã khai, kết quả bị kiểm theo bản kê khai, mọi lần chạy ghi vào nhật ký.
  - Gói ngành có thể đòi plugin (`plugins` trong `goi.json`). Cài lại cùng phiên bản lớn là nâng cấp; đổi phiên bản lớn bị chặn khi còn quy trình dùng bản cũ.
  - Cổng chỉ cho `placetflow-users` đọc, tạo và xóa (gỡ cài đặt) client `plugin-*`; `scripts/setup-plugin.sh` (gọi từ `scripts/up.sh`) cấp thêm quyền cho realm đã có.
  - Plugin mẫu `plugins/mst-check` (Python, thư viện chuẩn, profile `plugin-mst`) kiểm chữ số kiểm tra của mã số thuế, kèm quy trình mẫu `kiem-tra-nha-cung-cap`; kiểm cả đường đi bằng `scripts/e2e-plugin.sh`. Hệ số kiểm lấy từ nguồn bên thứ ba, không phải văn bản chính thức.
  - Tài liệu: [Viết một plugin](docs/guides/VIET_PLUGIN.md), `docs/schema/plugin.schema.json`, `docs/schema/plugin-api.openapi.yaml`. Hạn chế đã biết ở [LIMITATIONS.md](docs/LIMITATIONS.md#plugin).

- **Chọn AI theo chuẩn OpenAI: ChatGPT, Gemini, OpenRouter...** Ngoài model trên máy chủ và Claude, `.env` nay chọn được bất kỳ dịch vụ nào theo chuẩn OpenAI có gọi công cụ (`LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`); dữ liệu gửi tới nhà cung cấp đã chọn, chất lượng chưa được đo. `.env.example` chia thành bốn mục theo thứ tự cài đặt, mục 3 có ba khối chọn AI (A trên máy chủ, B Claude, C chuẩn OpenAI) và `scripts/init-env.sh` chép mục này vào `.env` mới. Trang Trạng thái hệ thống báo thiếu khóa hoặc tên model.

- **Đề nghị mua sắm kiểm mã số thuế nhà cung cấp và khép kín với Đăng ký nhà cung cấp mới.** Trên bản demo doanh nghiệp, bước tra dữ liệu đọc view `api.mh_ncc_mst` hợp nhất danh sách nội bộ `mua_hang.ncc` (ưu tiên khi trùng mã) với nguồn nhà cung cấp ngoài đã được Phòng Mua hàng xác nhận và khóa theo mã số thuế (như `ngoai_nha_cung_cap` sau khi phiếu thay đổi báo **Đã khớp**); khi nguồn ngoài đang kích hoạt nhưng làm mới thất bại và mã tra vắng mặt trong bản lưu cũ, bước tra báo lỗi nguồn thay vì kết luận nhà cung cấp chưa đăng ký. Bổ sung ánh xạ khóa `mst → vendor` cho Khung vẽ và Bài học; gói `app/goi/doanh-nghiep` giữ nguyên vì không đi kèm nguồn nhà cung cấp.

- **Thu hồi có loại lý do, cấp lại văn bản đã thu hồi.** Thu hồi chọn một loại lý do (Cấp nhầm, Thông tin trên văn bản sai, Hết nhu cầu sử dụng, Lý do khác; trang kiểm chứng công khai chỉ hiện loại) kèm ghi chú nội bộ. Nhóm đã cấp bấm **Cấp lại** để cấp một lần văn bản mới từ dữ liệu của đề nghị, sửa các mục sai: không qua duyệt lại, số tiền không được tăng, đơn vị giữ nguyên, ngân sách được kiểm lại. Sổ ghi nối hai văn bản và ghi ai cấp lại, đổi gì; mã băm cũ vẫn kiểm đúng.
- **Cửa MCP (Tầng 3):** nối Claude (claude.ai, Claude Code) hoặc ChatGPT vào PlacetFlow, đăng nhập bằng tài khoản của mình và làm việc hằng ngày bằng lời, dưới đúng quyền của người đó. Tắt mặc định, bật bằng `MCP_ENABLED=1`.
  - `/mcp` (streamable HTTP, không giữ phiên) trong app Fastify, qua cổng và Keycloak sẵn có; client công khai `placetflow-mcp` (PKCE, màn hình đồng ý, token không mang vai trò) do `scripts/setup-mcp.sh` tạo, `up.sh` chạy khi bật. Đường dẫn metadata `/.well-known/oauth-protected-resource*`.
  - Mười một công cụ làm việc hằng ngày (đọc: `hom_nay`, `danh_muc_de_nghi`, `ho_so_cua_toi`, `viec_cho_duyet`, `xem_ho_so`, `van_hanh`; chuẩn bị: `chuan_bi_gui`, `chuan_bi_duyet`, `chuan_bi_tra_lai`, `chuan_bi_bo_sung` (người gửi trả lời hồ sơ bị trả lại, có thẻ và mã; bổ sung cần tệp vẫn làm trên web); xác nhận: `xac_nhan`) và ba công cụ cho quản trị quy trình thiết kế quy trình mới. Mọi công cụ gọi các route `/api` sẵn có bằng token web của chính người đó. Việc ghi chạy hai bước (thẻ và mã dùng một lần, 5 phút); duyệt chỉ qua điều kiện duyệt nhanh, việc tác động cao chỉ có đường dẫn sang web. Điều kiện duyệt nhanh dùng chung với thẻ "duyệt nhanh" của trợ lý trong ứng dụng: việc của quy trình có mức tác động mà chưa đọc được ngân sách nay bị để lại với lý do "Chưa đọc được ngân sách, hãy xem riêng" (trước đây vẫn được duyệt nhanh không qua kiểm ngân sách), đơn vị không có hạn mức ngân sách thì giữ nguyên.
  - Token MCP bị từ chối ở `/api` (BFF) và `/data` (cổng); `/mcp` giới hạn 60 yêu cầu mỗi phút mỗi người; `aiLimit` tính theo người đăng nhập. Mỗi lần gọi là một dòng nhật ký `kenh = 'mcp'` (SQL 030); quyết định chi tiền qua MCP mang dấu trong hộp đen, trang Hộp đen hiện "Quyết định qua MCP".
  - Quản trị quy trình thiết kế quy trình mới từ cuộc trò chuyện: `danh_muc_thiet_ke`, `soan_quy_trinh` (ba phần, qua cùng bộ sửa và bộ kiểm của trợ lý trong ứng dụng), `chay_thu_quy_trinh` (1-12 ca mẫu). Kết quả là bản nháp phía máy chủ (`api.ban_nhap_quy_trinh`, SQL 031; `GET/POST /api/admin/canvas/nhap`, `GET/DELETE /api/admin/canvas/nhap/:id`) mở trên khung vẽ ở `#/khung-ve?ban-nhap=<mã>` và liệt kê ở trang quản lý quy trình; không có đường tới triển khai.
  - Ô **Kết nối trợ lý AI** trên trang Ứng dụng. `scripts/e2e-mcp.mjs` kiểm đăng nhập trọn đường; `smoke.sh` thêm ba phép kiểm cửa.
  - Tài liệu: [ADR 0015](docs/adr/0015-mcp.md), [Cửa MCP](docs/ARCHITECTURE.md), [Cấu hình](docs/guides/CONFIGURATION.md#cửa-mcp-claude-chatgpt), [Hạn chế](docs/LIMITATIONS.md).

- **Cửa MCP, vòng 2: làm gần hết việc từ Claude hay ChatGPT.** Thêm 25 công cụ (tổng 39): 16 công cụ đọc (đã duyệt còn chạy, văn bản, tổng quan, bài học, bản tin rủi ro, hộp đen, đồ thị, tổ chức theo ngày, liên thông, quy chế, quản trị và mô tả quy trình, sức khỏe hệ thống, người và đơn vị, plugin, nhật ký trợ lý), nhắc người duyệt trong cuộc trò chuyện và 8 công cụ thẻ web.
  - `tools/list` lọc theo vai trò của người gọi (không phải quy tắc quyền, route vẫn kiểm). Giá trị nhạy cảm (e-mail, điện thoại, tài khoản, mã số thuế, CCCD, MSSV) bị che trong kết quả chat; số tiền và mã không bị che.
  - Việc quản trị là **thẻ web**: công cụ chỉ chuẩn bị, người mở `#/xac-nhan/<mã>`, đọc đủ giá trị và bấm Xác nhận. `GET /api/the/:id`, `POST /api/the/:id/xac-nhan`, `POST /api/the/:id/bo`; thẻ gắn người, dùng một lần, 30 phút, tối đa 20, trong bộ nhớ. Một danh sách duy nhất các route tầng MCP được gọi (`server/mcp/reach.js`) và một bài kiểm giữ việc đặt mật khẩu, bí mật plugin, cài plugin bằng địa chỉ ngoài tầm với.
  - Việc cần passkey và trường thiết bị chỉ có đường dẫn sang web; `xac_nhan` báo thêm các việc chưa xác nhận của lô duyệt.
  - Tài liệu: tunnel Cloudflare có tên và bản cài VPS riêng trong [Cấu hình](docs/guides/CONFIGURATION.md#cửa-mcp-claude-chatgpt); giới hạn mới trong [Hạn chế](docs/LIMITATIONS.md); [ADR 0015](docs/adr/0015-mcp.md).

- **Từ điển dữ liệu** trên trang Liên thông (quản trị hệ thống): mỗi khái niệm dùng chung cho biết nguồn nào mang nó, nguồn nào là gốc, quy trình nào đọc nó, kèm cảnh báo khi chưa có hay có nhiều nguồn gốc. Khối **Ngân sách đã dùng** so số của sổ ghi với số của đồ thị theo từng đơn vị (**Khớp**, **Lệch**). `GET /api/admin/lien-thong/nguon` trả thêm `tuDien`. Bảng **Nền dữ liệu** trong [ARCHITECTURE.md](docs/ARCHITECTURE.md#nền-dữ-liệu) ghi đang chạy, nơi xem và phần chưa có. Không có SQL mới.
- Trang giới thiệu PlacetFlow trước khi đăng nhập, theo tổ chức đang chạy (tên, từ ngữ, bộ mẫu); `up.sh` hỏi chọn bộ mẫu ở lần chạy đầu, `reset-demo.sh` hỏi lại và có `--goi mac-dinh` để về bộ mẫu doanh nghiệp.
- **Trợ lý làm giúp người duyệt.** Trên Hộp việc, một hồ sơ đang mở hoặc Tổng quan, câu nhờ làm việc không còn chỉ được trả lời: trợ lý chuẩn bị sẵn một thẻ để người duyệt xem lại, và không có gì chạy cho tới khi họ bấm xác nhận.
  - Bốn việc: **duyệt nhanh nhóm hồ sơ** (chỉ hồ sơ AI đánh giá Hợp lệ, tác động dưới Cao, không vượt ngân sách; thẻ liệt kê từng hồ sơ, tổng tiền và những hồ sơ bị để lại kèm lý do), **soạn ý kiến trả lại hoặc từ chối** theo đúng lý do người duyệt nói, **xếp việc nên làm trước** kèm lý do, **nhắc người đang giữ / giao tạm** hồ sơ kẹt.
  - Mã đọc câu trước (`tro-ly/dan-duong.js`); câu mã không chắc mới đưa model chọn trong đúng các việc trên, rồi mã kiểm lại từng tham số (số tiền, tên người phải có trong câu). Claude chỉ được hỏi khi bật `LLM_FALLBACK=anthropic`, và câu trả lời được gắn nhãn AI ngoài.
  - Xác nhận đi qua các route có sẵn (`/api/tasks/batch`, ô quyết định của hồ sơ, `/api/ban-tin/nhac`, `/api/ban-tin/giao-tam`), nên mọi kiểm tra quyền và điều kiện vẫn chạy lại. Hộp đen ghi thêm `troLy { viec, cau }` khi quyết định do trợ lý chuẩn bị.
  - Thẻ trong trợ lý nổi: bỏ chọn một hồ sơ thì nút duyệt nhanh đếm lại số và tổng tiền; ý kiến trả lại chỉ được điền vào ô quyết định (viền tím) và người duyệt tự bấm Xác nhận; thứ tự gợi ý chỉ sắp lại Hộp việc trên màn hình, có nút **Bỏ sắp xếp**; nhắc gửi từng dòng; giao tạm hỏi lý do khi câu nói chưa có. Hộp việc hiện chip **Có N hồ sơ duyệt nhanh được, xem?** khi có từ 2 hồ sơ.
  - Route mới `GET /api/tro-ly/goi-y-viec`; `huong` cho `POST /api/tasks/:id/clarification`; `?gon=1` cho `GET /api/ban-tin`.
  - Bộ đo `scripts/eval-tro-ly-viec.sh` (30 câu dev, 15 câu holdout chưa chạy). Bộ dev ngày 12/11: chỉ mã 25/30 việc đúng; mã cùng Ollama `qwen3:4b-instruct` 28/30 việc đúng, 11/12 tham số đúng (`app/eval/results/tro-ly-viec-*-2026-11-12-2.json`).

- **AI tại chỗ làm chính và dự phòng AI ngoài tùy chọn (`LLM_FALLBACK=anthropic`).**
  - Mọi chỗ gọi một công cụ trên Ollama đều tự hỏi lại một lần kèm lược đồ JSON khi model trả lời bằng chữ thường (trước đây chỉ Hỏi đáp có bước này).
  - Tùy chọn `LLM_FALLBACK=anthropic` kèm `ANTHROPIC_API_KEY` (khi `LLM_PROVIDER` là `ollama` hoặc để trống): model trên máy chủ vẫn làm chính; chỉ khi một lượt gọi lỗi, quá thời gian chờ, vẫn sai định dạng sau lần hỏi lại theo lược đồ, hoặc một phần của **AI vẽ quy trình** bị bước kiểm tra loại bỏ hoàn toàn (`failedParts`), máy chủ mới thử lại đúng lượt đó bằng Claude, ghi log chức năng và lý do (không ghi nội dung) và hiện nhãn **Dùng AI ngoài** trên màn hình (Hỏi đáp, trợ lý nổi, đánh giá hồ sơ, kiểm tra bản nháp, tóm tắt tác động, AI vẽ quy trình). Tắt biến này, thiếu khóa hoặc mất mạng thì chỉ dùng kết quả tại chỗ.
  - **AI vẽ quy trình** trên model 4B tại chỗ: khai báo đủ kiểu JSON cho lược đồ công cụ phần 2, ẩn danh sách mã vai trò sau cột `[nhóm duyệt]` để model chọn `from_column` thay vì chép cả danh sách vào `group`, tự suy cột khóa duy nhất cho nguồn dùng chung và đọc nhóm duyệt theo tên bước hoặc đơn vị duy nhất; `scripts/eval-proposal.sh` nhận `LLM_PROVIDER` cho tập chỉnh.

- **Liên thông dữ liệu: phiếu thay đổi dữ liệu.** Một thay đổi vào dữ liệu phòng ban là một phiếu (`PT-…`) có vòng đời: Chờ xác nhận, Đang áp dụng, Đã gửi, Đã khớp, Bị từ chối, Gửi lỗi, Quá hạn sau 7 ngày. PlacetFlow không tự ghi; nó đọc lại nguồn và tự đóng phiếu khi thấy giá trị mới.
  - Khối **Ghi vào dữ liệu phòng ban** trên khung vẽ (chỉ sau bước duyệt cuối, trên nhánh tới "Được duyệt"; **Vẽ giúp tôi** đề xuất được khối này) và mẫu demo **Đăng ký nhà cung cấp mới**.
  - Phiếu từ dữ liệu lệch: **Sửa theo phòng gốc** / **Phòng tôi đúng**; lệch chưa rõ phòng gốc thì quản trị hệ thống chọn giá trị đúng.
  - Trưởng phòng chủ nguồn đồng ý trong Hộp việc, hoặc bật **áp ngay** cho phiếu từ hồ sơ đã duyệt; mức 1 có việc "Sửa trong tệp rồi tải bản mới", mức 2 "Sửa trong phần mềm của phòng"; mức 3 gửi có chữ ký tới địa chỉ nhận của nguồn do quản trị hệ thống đặt (2xx đã ghi, `409` từ chối, thử lại tối đa 8 lần).
  - Danh sách phiếu trên trang Liên thông, trạng thái phiếu trên dòng dữ liệu lệch, mốc "Đã cập nhật vào dữ liệu …" trên hồ sơ, ba thẻ bản tin (gửi lỗi, quá hạn, bị từ chối). SQL 027; route mới `GET /api/lien-thong/phieu`, `PUT /api/lien-thong/nguon/:view/ap-ngay`, `PUT /api/admin/lien-thong/nguon/:view/dich`.
  - Demo: Node-RED (profile `noi`) đóng vai phần mềm Phòng Mua hàng; với `DEMO=1` app đọc link `http://nodered:1880` và tự dựng nguồn "Nhà cung cấp" của nó lúc khởi động.

- **Liên thông dữ liệu: ba mức kết nối và nguồn từ tệp.** Trang Liên thông hiện ba mức (Tải tệp, Tự đọc, Tự đọc và ghi) kèm số nguồn mỗi mức. Phần **Dữ liệu của phòng tôi**: trưởng đơn vị thả tệp CSV, xem trước 5 dòng đầu và lỗi theo dòng, tự đăng ký nguồn của đơn vị (AI gợi ý nghĩa cột), giao một nhân viên tải các bản sau; mỗi bản cho thấy số dòng thêm, bớt, sửa so với bản trước, và nguồn đã đăng ký phải giữ đúng các cột. Bản tin nhắc khi tệp chưa đăng ký hoặc quá 30 ngày chưa cập nhật. Gói cài đặt nhận thêm `nguon-*.csv` khai trong `goi.json`. `GET /api/lien-thong/cua-toi`, `POST /api/lien-thong/tep/xem-truoc`, `POST /api/lien-thong/tep`, `PUT /api/lien-thong/tep/:slug/phu-trach`, `GET /api/lien-thong/tep/:slug/mau`; `GET /api/lien-thong/quyen` trả thêm `banDo`; `api.nguon_ngoai` thêm `kieu`, `don_vi`, `phu_trach` và `api.nguon_ngoai_ban` (SQL 026).

- **Quy trình tự cải tiến** ở **Vận hành › Vướng mắc**: **✦ Trợ lý đề xuất sửa** đề xuất một thay đổi cho biểu mẫu gửi (mục bắt buộc, câu gợi ý, mục mới hoặc dòng luật) kèm lý do bằng số lần bị trả; **Mở trên khung vẽ** mở bản nháp đã sửa sẵn để người quản trị kiểm tra và tự triển khai. `POST /api/bai-hoc/de-xuat`. Dấu **✦ AI** thống nhất ở những chỗ AI viết (câu trả lời, tóm tắt bản tin, tóm tắt tác động, nghĩa cột, biểu mẫu trợ lý điền sẵn). Khung suy luận thành dây chuyền chấm tròn: đường màu chạy tới bước đang làm, bấm một chấm để xem dữ liệu bước đó tìm thấy. Không có SQL mới.

- **Trợ lý suy luận trước mắt**: hỏi trên web hiện từng bước trợ lý đang đọc kèm một đồ thị nhỏ sáng dần. Câu định chi tiền ("Mua 5 laptop khoảng 80 triệu được không?") luôn đọc ngân sách của đơn vị, các khoản cùng loại đã duyệt và lý do hay bị trả, rồi hiện **Gợi ý của trợ lý** (kết luận do luật tính, chip, thanh ngân sách, chấm giá) và bản nháp đề nghị trong các quy trình người hỏi được gửi, kèm phần còn thiếu, các bước duyệt và Điều quy chế liên quan. **Mở biểu mẫu đã điền** mở biểu mẫu đã điền sẵn; người hỏi tự bấm Gửi. Nút **Hỏi trợ lý** có ở mọi trang. Dữ liệu mẫu thêm ba lần Marketing mua laptop cuối 2025. `GET /api/tro-ly/suy-luan` (SSE); câu trả lời của `POST /api/tro-ly` có thêm `chi`. Không có SQL mới.

- **Hôm nay anh/chị cần biết** trên Tổng quan của Ban Giám đốc và trưởng đơn vị: tối đa 5 thẻ, mỗi thẻ một con số, kết luận tối đa 12 từ và nút. **Nhắc người duyệt** gửi tin Chat (mỗi người tối đa một lần mỗi ngày); **Giao tạm cho…** (Ban Giám đốc) giao hồ sơ quá hạn cho người trợ lý gợi ý, bắt buộc lý do, người nhận thấy và quyết định được trong Hộp việc; **Đã kiểm tra** cho mục chỉ Ban Giám đốc thấy. Không nút nào gửi khi chưa xác nhận. Các khối số liệu thu vào **Số liệu chi tiết**. Hộp đen giữ gợi ý của trợ lý cạnh quyết định và đếm số lần người duyệt làm theo. `GET /api/ban-tin` trả thêm `the`; `POST /api/ban-tin/nhac`, `GET|POST /api/ban-tin/giao-tam`, `POST /api/ban-tin/da-kiem-tra`, `GET /api/hop-den/theo-goi-y`; `api.giao_tam`, `api.ban_tin_da_xem` (SQL 025).
- **Gợi ý của trợ lý** ở trang duyệt: dòng tóm tắt hồ sơ, kết luận tối đa 12 từ, tối đa 4 chip lý do có căn cứ, thanh ngân sách, so giá với các khoản cùng loại đã duyệt (trung vị 12 tháng; từ +10% là lưu ý, từ +30% gợi ý trả lại). Kết luận do luật đọc từ các yếu tố tác động, không gọi AI; hai nút chỉ chọn sẵn quyết định, người duyệt vẫn bấm **Xác nhận**. Chi tiết cũ nằm dưới khung gợi ý. `GET /api/tasks/:id/impact` trả thêm `goiY`.
- **Tờ căn cứ** cho mỗi quyết định duyệt một đề nghị chi: trang bản ghi của **Hộp đen quyết định** có thêm mục **Căn cứ quy chế**, liệt kê các Điều quy chế mà quy trình thực thi lúc quyết định (theo liên kết đã xác nhận, phiên bản mới nhất của từng quy chế), đã niêm phong cùng hồ sơ trong sổ ghi. Nút **In tờ căn cứ** in một tờ có tiêu đề, mã QR và dòng kiểm. Tờ nêu các Điều quy trình thực thi, không nói dòng bảng luật nào đã khớp cho đề nghị đó; sổ ghi cho thấy hồ sơ không bị sửa, không cho thấy quyết định đúng hay sai.
  - `GET /api/hop-den/:seq` thêm `qr` (PNG data URL của `<PUBLIC_URL>/#/hop-den/<seq>`, mở trong hệ thống và cần đăng nhập, không có route công khai mới), `body.quyChe` và `body.quyCheLoi`. Bản ghi niêm phong trước đó không có `quyChe` và vẫn mở và kiểm được. Không đổi SQL, không thêm thư viện.
  - Đọc quy chế lỗi thì `quyChe: null`, `quyCheLoi: true` và quyết định vẫn hoàn tất.
- Bảng đối chiếu bốn nguyên lý kỹ thuật của đề ở [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề): mỗi nguyên lý ghi tệp đang chạy, nơi xem và phần chưa có; phần chưa có lặp lại ở [LIMITATIONS.md](docs/LIMITATIONS.md). Chỉ ghi lại những gì kho mã nguồn có, không thêm tính năng.
- [CONTRIBUTING.md](CONTRIBUTING.md) có mục "Đóng góp một gói ngành": gói là thư mục dữ liệu (`app/goi/<tên>/`), không cần mã hay SQL.
- Khung vẽ thiết kế lại: khung vẽ toàn màn hình, bảng khối bên trái thu gọn được, ngăn bên phải chỉ hiện khi chọn một thứ. Mốc cố định **Người gửi nộp hồ sơ** (bấm để dựng **Biểu mẫu người gửi** ba cột, trường **Tiêu đề** luôn có) và các kết quả **Được duyệt**, **Bị từ chối** (đổi tên, thêm được, kết quả cuối không xóa được). Thêm khối bằng ⊕ trên đường nối hoặc ở cổng "Chưa nối", kéo thả lên đường nối hay gần cổng trống tự nối, thả ra chỗ trống thì thành khối "Chưa nối vào luồng". Thẻ khối hiện thiết lập (tối đa 4 dòng). Rẽ nhánh và **Quy tắc tính** sửa bằng câu "Nếu … thì …" (ô chọn biến chỉ liệt kê dữ liệu có chắc trên mọi đường đi; **Xem dạng bảng** giữ bảng cũ). Chip **Còn N việc trước khi triển khai** mở danh sách việc có **Đi tới** và **Sửa giúp tôi**. **Chạy thử** điền biểu mẫu mẫu rồi chạy ngay trên khung vẽ, nhánh nêu lý do chọn, có **Chạy lại**. Màn hình bắt đầu có **Bắt đầu từ mẫu** mở các quy trình mẫu đi kèm thành bản nháp mới. Đổi tên khối: Luật thành Quy tắc tính, Bổ sung thành Trả lại người gửi sửa, Bắt đầu thành Người gửi nộp hồ sơ, Kết thúc thành Kết quả. Không có SQL mới.
- Nguồn dữ liệu từ link CSV: ở **Liên thông dữ liệu**, quản trị hệ thống bấm **Thêm nguồn từ link CSV** (tên, phòng ban, link HTTPS, token tuỳ chọn). Dữ liệu thành view `api.ngoai_<slug>` trong danh mục và được đăng ký như mọi nguồn khác; đọc lại mỗi 30 phút và khi bấm **Làm mới**, lỗi thì giữ dữ liệu cũ. Chặn địa chỉ nội bộ ở lúc kết nối, không theo chuyển hướng, tối đa 10 giây, 2 MB, 5.000 dòng, 40 cột; token chỉ máy chủ giữ. `POST /api/admin/lien-thong/csv`, `POST /api/admin/lien-thong/csv/:slug/lam-moi`; `api.nguon_ngoai`, `api.nguon_ngoai_nap` (SQL 021).
- Webhook ra: khi `.env` có `WEBHOOK_URL` (HTTPS) và `WEBHOOK_SECRET`, PlacetFlow gửi sự kiện `ho-so.can-duyet`, `ho-so.can-bo-sung`, `ho-so.ket-thuc` và `ban-tin.muc-moi` sang hệ thống khác, ký bằng `X-PlacetFlow-Signature` (HMAC-SHA256), không kèm số điện thoại, email hay số tài khoản. Mỗi sự kiện ghi một lần vào `api.webhook_outbox` (SQL 020), gửi lại tối đa 8 lần; chạy cả khi Chat tắt. Trang **Trạng thái hệ thống** có dòng **Webhook**. Profile compose `noi` chạy Node-RED với flow mẫu kiểm chữ ký và ghi `nhat-ky.csv` ([Cấu hình](docs/guides/CONFIGURATION.md#webhook-ra)).
- Bản tin rủi ro (`GET /api/ban-tin`): trùng liên hệ nhà cung cấp–nhân viên, dữ liệu lệch, ngân sách sắp cạn, tài sản sắp hết hạn, việc duyệt quá hạn, lọc theo người xem. Dữ liệu mẫu liên thông cho công ty vận tải: `app/examples/lien-thong-mau.sql`.
  - Khối **Cần chú ý hôm nay** ở đầu trang Tổng quan.
  - Qua Chat: 7:30 sáng gửi kênh Ban giám đốc và kênh trưởng mỗi đơn vị, chỉ mục chưa báo trong 7 ngày; quản trị gửi ngay bằng `POST /api/admin/ban-tin/gui`; `api.ban_tin_da_gui` (SQL 019). Tin việc mới của đề nghị chi ghi mức tác động.
- Thanh bên gọn hơn: nhóm "Thiết kế & vận hành" từ tối đa 12 mục xuống 4 (**Quản lý quy trình**, **Bản đồ vận hành**, **Đồ thị tổ chức**, **Hộp đen quyết định**); các trang cũ thành thẻ dưới mục (Quy trình, Quy chế, Tác động thay đổi; Hồ sơ đang chạy, Vướng mắc, Bài học; Toàn cảnh, Theo ngày, Liên thông dữ liệu). Quyền xem không đổi và địa chỉ `#/…` cũ vẫn mở đúng thẻ. Nhóm "Quản trị hệ thống" đổi tên thành "Quản trị" và có thêm **Cài đặt**. Mỗi dòng ở danh sách quy trình có link **Tác động** mở Tác động thay đổi cho quy trình đó.
- Tác động thay đổi: trang **Tác động thay đổi** cho biết một thay đổi của quy trình (bản nháp trên khung vẽ hoặc hai phiên bản đã triển khai) chạm bước, dòng luật, Điều quy chế, đề nghị đang chạy và đơn vị nào; mục **Đường đi thực tế** so lối thiết kế của một phiên bản với lối các đề nghị đã đi, kèm các bước lặp và giờ trung bình mỗi bước. Không có SQL mới.
  - `GET /api/thay-doi`, `GET /api/thay-doi/:key`, `POST /api/thay-doi/:key/nhap`, `GET /api/thay-doi/:key/duong-di`.
- Bản sao số: trang **Bản sao số** cho lãnh đạo và quản trị quy trình khám phá đồ thị tri thức (tìm không dấu, mở nút, thêm lân cận vào hình tối đa 300 mục, xem như tại một ngày), tải về JSON-LD (ORG, PROV-O, FOAF, DCAT, SKOS, Dublin Core) hoặc NGSI-LD mà không lộ mã người; quyền xem do row-level security quyết định (quản trị quy trình không thấy ngân sách). Màn hình trình chiếu (`#/trinh-dien`) là màn hình toàn khung: quy trình và bước sáng lên khi đề nghị được gửi hoặc quyết định, kèm dòng chữ chạy. Không bảng, không loại nút, không phụ thuộc mới.
  - `GET /api/ban-sao/khung`, `/tim`, `/nut`, `/xuat`, `/truc-tiep` (SSE); `api.ekg_ban_sao_khung`, `_tim`, `_nut`, `_xuat` (SQL 017); [ADR 0010](docs/adr/0010-ban-sao-so.md).
- Quy chế nội bộ thành đồ thị: trang **Quy chế** tách quy chế thành các Điều (dán chữ hoặc PDF có chữ), nối từng Điều với dòng luật hoặc bước duyệt thực thi nó (AI hoặc từ khóa đề xuất, người xác nhận), cho biết Điều nào chưa có luật thực thi, so sánh phiên bản mới với bản trước và liệt kê quy trình, số đề nghị đang chạy bị ảnh hưởng. Liên kết nhớ mã băm nên Điều hoặc dòng luật đổi thì hiện "Cần xem lại". Đồ thị có thêm nút `Policy`, `Clause` và cạnh `hasClause`, `enforcedBy`. Doanh nghiệp mẫu có sẵn quy chế chi tiêu bản 1 với 8 liên kết; bản 2 ở `app/data/doanh-nghiep/quy-che-chi-tieu-v2.txt`.
  - `GET/POST /api/quy-che`, `GET /api/quy-che/:ma`, `/so-sanh`, `/ung-vien`, `POST /api/quy-che/:ma/de-xuat`, `/lien-ket`; `api.quy_che`, `api.quy_che_dieu`, `api.quy_che_lien_ket` (SQL 015).
- Bài học từ đề nghị bị trả về: trang **Bài học** gom lý do từ chối và yêu cầu bổ sung của một quy trình trong 12 tháng thành bài học (từ 3 đề nghị trở lên), quản trị ẩn được với người gửi; biểu mẫu hiện tối đa 3 lưu ý theo loại chi đã chọn (không chặn việc gửi); bài học gắn với loại chi và mức tiền thì đề xuất một dòng cho bảng lý do, quản trị kiểm tra và triển khai bằng các route của khung vẽ.
  - `GET /api/bai-hoc`, `POST /api/bai-hoc/an`, `POST /api/bai-hoc/luat`, `GET /api/bai-hoc/canh-bao`; `api.ekg_bai_hoc_nguon`, `api.bai_hoc`, `api.bai_hoc_luu` (SQL 014).
  - Doanh nghiệp mẫu: vai trò `qt-tai-chinh` của `qt.quytrinh` (bản cài cũ: [UPGRADING.md](docs/guides/UPGRADING.md)) và một bài học có chủ ý trong sổ chi cũ (SC-0571…SC-0580).
- Hộp đen quyết định: mỗi lần duyệt, từ chối hoặc yêu cầu bổ sung một đề nghị chi, bảng tác động người duyệt vừa thấy được niêm phong vào sổ ghi băm (dòng `quyet-dinh`, dòng cũ không đổi); trang **Hộp đen quyết định** cho người quyết định, lãnh đạo và quản trị quy trình xem lại nội dung và kết quả kiểm, trang theo dõi của người gửi báo "Đã niêm phong". Trang **Tổ chức theo ngày** cho lãnh đạo xem đơn vị, người đứng đầu, hạn mức, đã duyệt, đang chờ tại một ngày trong quá khứ và những gì đã đổi từ đó.
  - `GET /api/hop-den`, `GET /api/hop-den/:seq`, `GET /api/theo-ngay`, trường `seals` của `GET /api/requests/:pid/timeline`; `api.hop_den`, `api.ghi_hop_den`, `api.kiem_hop_den`, `api.ekg_tai_ngay` (SQL 013); [ADR 0009](docs/adr/0009-hop-den-quyet-dinh.md).
- Nguồn gốc số liệu: nút **Nguồn** trên mỗi thẻ, mỗi số của bảng theo quy trình và mỗi dòng định mức ở trang **Tổng quan** mở cách tính, kỳ, nơi lấy dữ liệu và tối đa 50 bản ghi làm nên số đó; định mức còn có phép kiểm tra tổng.
  - `GET /api/overview/nguon-goc`, `api.dinh_muc_nguon` (chỉ dịch vụ gọi).
- Hỏi đáp trên đồ thị tri thức: trang **Hỏi đáp** trả lời câu hỏi bằng lời thường kèm trích dẫn mở được, chỉ từ dữ liệu người hỏi được xem; tìm đề nghị tương tự theo nghĩa bằng model nhúng chạy trên máy chủ (`EMBED_MODEL`, `COMPOSE_PROFILES=embed`) và mục đề nghị tương tự trong bảng **Tác động nếu duyệt**.
  - `POST /api/hoi-dap`, `GET /api/hoi-dap/quyen`, `GET /api/hoi-dap/nut/:key`, `GET /api/tasks/:id/tuong-tu`.
- Cài gói ngành ngay trong **Cài đặt**: chọn tệp, xem trước lỗi theo từng dòng và phần sẽ thay đổi, cài qua các route quản trị có sẵn, người mới nhận mật khẩu tạm hiện một lần. AI đọc `mo-ta.txt` cùng phòng ban, chức vụ, định mức (không gửi họ tên) để đề xuất quy trình nên vẽ trước và nhận xét cách bố trí; bấm **Vẽ trên khung vẽ** mở khung vẽ và AI vẽ luôn, nút quay lại và triển khai đưa về Cài đặt, người xem lại rồi mới triển khai; thẻ đề xuất theo dõi bản vẽ đến khi triển khai. Tiến độ cài gói được giữ qua các trang, thẻ và lần tải lại (trừ mật khẩu lần đầu). Bản AI vẽ còn lỗi thì danh sách lỗi tự mở; thiếu người được gửi thì sửa bằng một nút. Bộ tệp thử: `app/examples/cong-ty-moi/`.
- Gói ngành: `app/goi/doanh-nghiep/` dựng một công ty thương mại (phòng ban, nhân sự, định mức, từ ngữ, ba quy trình); `scripts/cai-goi.sh` cài gói qua các route quản trị có sẵn, `scripts/reset-demo.sh --goi` chọn bộ mẫu, `scripts/e2e-goi.sh` kiểm tra trọn luồng.
- Đồ thị tri thức doanh nghiệp:
  - Schema `ekg` với đồng bộ, `api.ekg_slice` và `api.ekg_ngan_sach`.
  - `GET /api/tasks/:id/impact` và `POST /api/admin/ekg/sync`.
  - Bảng **Tác động nếu duyệt**, cột "Tác động" và bộ lọc "Mức tác động" trong Hộp việc.
  - Ý nghĩa của trường trên khung vẽ.
  - Đăng ký đồ thị cho doanh nghiệp mẫu và bài kiểm tra chốt số liệu demo.
- Doanh nghiệp mẫu: `DEMO_ORG=doanh-nghiep` (`scripts/init-env.sh --doanh-nghiep`) nạp realm Keycloak riêng, dữ liệu rời rạc của các phòng theo cách đặt tên riêng và sổ chi cũ một năm, ba quy trình chi (tạm ứng, mua sắm, thanh toán) và `scripts/e2e-doanh-nghiep.sh`; chế độ trường vẫn là mặc định, không đổi.
- Bảng nền `tc_so_chi_cu` (sổ chi cũ của Tài chính, nhập bằng `scripts/import-csv.sh`): các dòng đã duyệt của năm hiện tại được trừ vào `dinh_muc_con_lai`, nên định tuyến, kiểm tra khi cấp văn bản và đồ thị cùng thấy một số dư.
- Cổng ứng dụng (Tầng 3) là trang đầu tiên sau đăng nhập: các ô có icon mở PlacetFlow, Chat và trang tài khoản bằng cùng một lần đăng nhập.
- Chat nội bộ (Mattermost Team Edition, bật bằng `COMPOSE_PROFILES=chat`) sau `/chat`, đăng nhập bằng tài khoản Keycloak; `scripts/setup-chat.sh` chuẩn bị client, quản trị và bot.
- Bot PlacetFlow: báo việc chờ duyệt vào kênh riêng của từng phòng duyệt (mỗi hồ sơ một luồng), nhắn riêng cho người gửi khi cần bổ sung, được duyệt hoặc bị từ chối; tin được ghi vào hàng đợi trước khi gửi nên không mất khi Chat tạm dừng.
- Khung vẽ quy trình (**Quản lý quy trình** → **Tạo quy trình** hoặc **Mở**), thay biểu mẫu sáu bước làm trình thiết kế duy nhất:
  - Vẽ bằng khối (bảng khối, ngăn thiết lập, kiểm tra liên tục với nút sửa nhanh, **Bản đồ dữ liệu**, ghi chú, hoàn tác và làm lại, **Tự xếp**); triển khai có kiểm tra phiên bản, bản nháp khôi phục được, quy trình viết tay mở ở chế độ chỉ xem; chỉ vẽ trên máy tính.
  - **✦ AI vẽ quy trình** (trợ lý ba lượt vẽ khối, kèm ghi chú và tiêu chí AI gợi ý), **▶ Chạy thử** có hoạt ảnh và lý do ở chỗ rẽ nhánh, **⇅ Nạp / Xuất** gói `.zip` hoặc tệp BPMN và DMN rời với bước nối lại tham chiếu chưa khớp, thẻ **Tổ chức đã sẵn sàng chưa?** (`GET /api/admin/canvas-readiness`).
  - Các route `/api/admin/canvas/{process,check,try,deploy,export,import,remap,from-spec}`; bản nháp của biểu mẫu cũ được chuyển sang khung vẽ một lần khi mở.
  - Tài liệu: README, hướng dẫn thêm quy trình (có mục nạp và xuất gói), hướng dẫn dùng cho tổ chức khác (thứ tự Đơn vị → Vai trò → Người dùng → Quy trình) và kịch bản demo.
- Bước nhập liệu của phòng ban (bước người dùng có nhóm, không có `decision`): thành viên nhóm hoàn thành, giá trị hiện cho bước duyệt sau, người gửi thấy bước trên tiến trình; quy trình tải lên tay có bước như vậy (trước đây kẹt) nay hoàn thành được.
- BPMN tải lên được kèm ghi chú `textAnnotation` / `association`.
- Gợi ý cho từng mục của biểu mẫu: người thiết kế viết trên khung vẽ, người điền thấy dưới ô nhập (khi gửi, khi bổ sung, ở bước nhân viên). Lưu trong BPMN ở dataObject `goiYMuc`, đi theo gói khi nạp và xuất.
- Mục lục tài liệu theo người đọc (`docs/README.md`), hướng dẫn sử dụng theo vai trò (`docs/USER_GUIDE.md`), tài liệu API (`docs/API_REFERENCE.md`, test giữ khớp với các route của server), danh sách giấy phép bên thứ ba sinh từ lock file (`docs/THIRD_PARTY_LICENSES.md`, CI kiểm bằng `node scripts/third-party.mjs --check`), mẫu cấu hình `.env.example`; test kiểm mọi liên kết trong tài liệu.
- Trợ lý trong Mattermost: nhắn riêng hoặc @placetflow để hỏi, lệnh /hoi và /tro-giup có gợi ý; trả lời bằng quyền của người hỏi (token exchange của Keycloak), dữ liệu riêng chỉ gửi tin nhắn riêng.

### Fixed

- **"Xem trên bản đồ" mở Google Maps theo vùng Việt Nam thay cho OpenStreetMap.** OpenStreetMap ghi quần đảo Hoàng Sa là "西沙区" và vẽ ranh giới hành chính của Trung Quốc quanh đó; Google Maps vùng Việt Nam ghi quần đảo Hoàng Sa, quần đảo Trường Sa và Biển Đông.
- **Ảnh, nét ký và tệp đính kèm chỉ đọc được theo hồ sơ.** Trước đây ai đăng nhập mà biết khóa tệp là tải được. Nay `GET /api/files/:id/:name` chỉ trả tệp cho người đã tải lên, hoặc cho người đang giữ một việc mở của hồ sơ (`?task=<mã việc>`) khi khóa là tệp đính kèm, ảnh hoặc nét ký của chính hồ sơ đó; còn lại trả `404 Không tìm thấy tệp`. Khi gửi đề nghị, hoàn thành việc hay gửi bổ sung, mỗi tệp phải do chính người gửi tải lên hoặc đã có trong hồ sơ, nếu không trả `400 Tệp đính kèm không hợp lệ, hãy tải lại tệp`; tải quy chế từ tệp cũng chỉ nhận tệp của chính người quản trị. Tệp tải lên trước bản này không ghi người tải: vẫn xem được qua việc của hồ sơ, nhưng không gắn mới được (biểu mẫu đang mở lúc nâng cấp cần tải lại tệp). Không có SQL mới.
- **AI vẽ bước "xác nhận bằng passkey" thì bật ô passkey thật.** Trước đây AI chỉ ghi chữ passkey (hoặc vân tay / Face ID) vào tên bước duyệt mà không bật ô "Yêu cầu xác nhận bằng vân tay / Face ID", nên tên bước hứa một việc hệ thống không đòi.
- **Bản cài cho tổ chức chạy Keycloak thật và có mật khẩu quản trị riêng.** `KEYCLOAK_MODE=start` trong `.env` chạy Keycloak ở chế độ production sau proxy HTTPS (mặc định vẫn `start-dev`); gateway giữ `X-Forwarded-Proto` và `X-Forwarded-Port` do proxy gửi, nên địa chỉ token và cookie là https. `quan.tri` có mật khẩu riêng `QUAN_TRI_PASSWORD` (`.env` mới tự sinh; `.env` cũ vẫn dùng `DEMO_USER_PASSWORD`), mọi script đăng nhập bằng `quan.tri` đọc biến này. [Triển khai cho tổ chức](docs/guides/DEPLOY_FOR_ORGANIZATION.md) chạy `scripts/up.sh` và có mục proxy HTTPS.
- **Script tìm đúng hệ thống đang chạy.** `smoke.sh`, `import-csv.sh`, `deploy-process.sh` lấy địa chỉ từ `PLACETFLOW_URL`, `PUBLIC_URL` rồi `GATEWAY_PORT`, và báo biến cần đặt thay vì thoát lặng lẽ; `smoke.sh` đọc `STORAGE_PORT`.
- **Cảnh báo trước khi khóa người đang duyệt.** Khóa tài khoản người là người duyệt của một đơn vị hoặc còn việc đang chờ trả `409 DANG_DUYET` kèm tên đơn vị và số việc, và chưa khóa; trang Người dùng hiện cảnh báo, nút **Vẫn khóa** và đường sang trang Đơn vị để đổi người duyệt trước.
- **Người gửi thấy hồ sơ đã chờ bao lâu.** Trang theo dõi đề nghị ghi "Đang chờ … từ … (n ngày)", gắn nhãn **Quá hạn** sau 3 ngày (cùng ngưỡng với Tổng quan), và ghi "Hệ thống đang kiểm tra hồ sơ" khi bước nền đang chạy; gửi đề nghị hoặc gửi bổ sung xong có thông báo "Đã gửi …".
- **[Hướng dẫn vận hành](docs/guides/VAN_HANH.md):** quy trình nâng cấp chung, khởi động lại Keycloak, xoay secret plugin chạy ngoài compose, ghi chú khôi phục. `doctor.sh` kiểm thêm hệ thống đang chạy (dịch vụ, gateway, realm) khi stack đã bật, chỉ cảnh báo, không chặn `up.sh`.
- **Hộp việc không còn dừng ở 100 việc mới nhất.** Người duyệt có hơn 100 việc trước đây không mở được những việc cũ nhất, kể cả việc quá hạn, và trợ lý đếm thiếu theo; nay BFF đọc lần lượt từng trang của Flowable (tối đa 2000 việc mỗi nhóm).
- **Bước nền chạy liền khi có hàng chờ.** Bộ lấy việc nền ngủ 3 giây sau mỗi việc, nên khi nhiều người gửi cùng lúc thì hồ sơ phải chờ 1–4 phút mới tới người duyệt; nay vừa xong một việc là lấy việc tiếp ngay, chỉ ngủ khi không còn việc hoặc khi lỗi.
- **Khung vẽ: bảng điều kiện không có dòng nào bị chặn trước khi triển khai.** Bảng rỗng từng qua bước kiểm tra và triển khai, rồi Flowable từ chối chạy (502) nên hồ sơ thật kẹt ở "đang được xử lý" không có việc; nay danh sách kiểm tra báo lỗi chặn `table-empty` (cùng đường kiểm tra mà route triển khai dùng, nên máy chủ cũng từ chối).
- **AI vẽ quy trình: bỏ luật có con số mô tả không nêu.** Model nhỏ hay tự thêm luật như "số giờ > 20" khi mô tả không có số 20; luật đó chặn bước cấp. Nay luật như vậy bị bỏ, kèm ghi chú để người dựng thêm lại nếu cần.
- **Khung vẽ: Chạy thử báo khi bước cấp cần lý do duyệt ngoại lệ.** Khi bảng điều kiện khớp dữ liệu thử, bước cấp ghi "Cần lý do duyệt ngoại lệ: …" thay vì "Đã cấp" (bước cấp thật chỉ cho qua khi người duyệt ghi lý do đó).
- **AI vẽ: luật nhắc lại ngưỡng phân cấp, ở cả hai phía, bị bỏ.** "Dưới 5 triệu chỉ cần trưởng phòng duyệt" không còn sinh luật `số tiền < 5 triệu` chặn mọi hồ sơ nhỏ khi cấp, trừ khi mô tả có chữ cảnh báo/từ chối ngay quanh con số đó. Bước gọi tên vai trò bằng phần đầu tên ("Trưởng kho" cho "Trưởng Kho vận") nay nhận đúng nhóm duyệt khi chỉ một vai trò mở đầu như vậy.

- **Khung vẽ: AI vẽ đúng người duyệt cho trưởng phòng của người gửi, ba mức cộng dồn và rẽ nhánh theo mục chọn.** "Trưởng phòng" không kèm tên phòng (hay "trưởng phòng của người gửi") nay là trưởng đơn vị của chính người gửi: phần sửa thêm nguồn hồ sơ cá nhân có cột nhóm duyệt, lấy người duyệt theo cột đó và thêm bước Ban Giám đốc khi không tìm thấy dữ liệu; "Trưởng phòng Mua hàng" vẫn là vai trò cố định. Ba ngưỡng cộng dồn ("dưới 5 triệu trưởng phòng; từ 5 triệu thêm kế toán trưởng; từ 30 triệu thêm giám đốc") ra đúng người duyệt ở từng mức, nhờ `escalateIf` theo `capDuyet` nay nhận một danh sách mức (mỗi mức một luồng hay một dòng rẽ nhánh, không thêm loại khối hay phần tử BPMN) và khung vẽ bỏ qua luôn bước chỉ dành cho mức cao hơn khi không chuyển cấp. Chọn người duyệt theo mục chọn ("hàng để bán thì Trưởng kho, vật tư nội bộ thì Kế toán") ra một bước mỗi nhánh thay vì cả chuỗi. Trường hợp "từ 5 đến dưới 30 triệu" được viết lại thành ngưỡng `>=`, luật chỉ nhắc lại một khoảng ngưỡng hay một lựa chọn của phân cấp bị bỏ. Bộ đo dev thêm `d-dev-14` đến `d-dev-16` và danh mục `enterprise`; holdout không chạy lại.
- **Khung vẽ: AI vẽ đúng ngưỡng duyệt.** "Dưới 20 triệu trưởng phòng duyệt, từ 20 triệu trở lên thêm giám đốc" (hay theo số ngày) nay ra đúng phân cấp: lời nhắc có ví dụ JSON cho `routing`, phần sửa suy ra cấp được thêm, sửa `>`/`>=` theo chữ của mô tả, bỏ luật chỉ nhắc lại ngưỡng, và ghi chú khi mô tả đòi duyệt song song, quy trình con, thông báo hay hẹn giờ. Bộ đo dev thêm 3 ca ngưỡng và kiểm đường đi (`expect.walks`).
- **Khung vẽ: hoàn tác ở mọi nơi trên trang** (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y, nút **↶ Hoàn tác** / **↷ Làm lại**), thẻ thông tin khối không còn dính chữ và tự đóng khi khối bị xóa, mở mẫu ở mức phóng to đọc được, danh sách Việc cần làm nằm trên thẻ Trợ lý ghi chú.
- **Quy trình có khóa dài hơn 25 ký tự** mất khóa trong mã định nghĩa của Flowable (chỉ còn UUID), nên hộp việc hiện mã thay cho tên và bảng tác động trả 404. Khóa quy trình nay tối đa 22 ký tự ở mọi đường triển khai; khung vẽ rút gọn khóa sinh từ tên dài; mọi chỗ đọc khóa từ mã định nghĩa dùng chung `keyOf`.
- Nạp gói trên khung vẽ từ chối tệp .zip lớn hơn 3 MB trước khi đọc.
- **Lọc đúng bước duyệt trước khi đề xuất duyệt nhanh và hiển thị trung thực ba trạng thái kết quả trên thẻ trợ lý.**
  - `GET /api/tasks` xác định trường `review` bằng đúng logic `isReview(form)` của `POST /api/tasks/batch` (đọc XML định nghĩa một lần theo từng quy trình, tránh gọi chi tiết từng việc); cả ba đường giới thiệu hồ sơ duyệt nhanh của trợ lý (`chuan-bi.js`, `viec-cho.js`, `duong-tat.js`) và nút duyệt hàng loạt trên Hộp việc (`inbox.js`) đều dùng chung kết luận đủ điều kiện (`danhGiaDuyetNhanh`), chỉ nhận bước đã xác nhận là bước duyệt (`review === true`), loại trừ hồ sơ `impactFailed: true` và chỉ mô tả `"tác động Thấp"` hoặc `"trong ngân sách"` khi thực sự có số liệu tương ứng. Các bước như **Bổ sung** vẫn hiện trong Hộp việc để người gửi mở xử lý, nhưng không còn lọt vào danh sách duyệt nhanh; nếu thiếu dữ kiện xác nhận bước thì đóng an toàn và hướng người dùng mở hồ sơ.
  - Thẻ **Duyệt nhanh** (`TheLamGiup.vue`) phân biệt rõ ba trạng thái kết quả theo đúng số hồ sơ đã chọn khi bấm xác nhận: duyệt hết hiện xanh `✓ Đã duyệt X/Y hồ sơ.`, duyệt một phần hiện vàng `Đã duyệt X/Y hồ sơ.` kèm tên và lý do của từng hồ sơ bị bỏ qua (không hiện tích xanh), duyệt được 0 hiện đỏ `Chưa duyệt được hồ sơ nào.`; khi một hồ sơ mất phản hồi sau `POST complete` hoặc đối chiếu xung đột bị lỗi (`unconfirmed`), giữ nguyên số đã xác nhận (ví dụ `"Đã xác nhận duyệt 1/2 hồ sơ. Một hồ sơ cần làm mới Hộp việc để kiểm tra."`) hoặc `"Chưa xác nhận được kết quả. Hãy làm mới Hộp việc để kiểm tra."`, ẩn liên kết cũ của hồ sơ đã xong/đã đóng/chưa xác nhận và hiện nút **Làm mới Hộp việc**. Kết quả có cấu trúc được lưu theo cuộc trò chuyện để giữ nguyên khi đóng/mở lại khung chat; thẻ cũ chỉ có chuỗi văn bản được hiển thị trung tính không tích xanh.
  - `POST /api/tasks/batch` trả `{ done, skipped, unconfirmed? }`, hoàn tất kiểm tra quyền cho toàn bộ danh sách trước lần gọi `completeTask` đầu tiên (nếu có bất kỳ việc nào không thuộc quyền thì trả `403` và `0` lượt duyệt, kể cả khi trong lô có việc đã đóng); `allowedTask` đọc `/tasks/:id` trước rồi mới đọc `/identitylinks` để tránh nhầm lỗi đọc quyền với việc đã được xử lý; khi đọc biểu mẫu gặp `404` ở `batch` hoặc trong `completeTask`, đối chiếu lại đúng `/tasks/:id` trước khi gửi `complete` (`404` → `skipped` với `closed: true`, task còn mở → báo lỗi đọc biểu mẫu và giữ `Mở ↗`, đối chiếu lỗi → `skipped` với `refresh: true` hướng dẫn làm mới mà không gắn `closed`); với `409` hoặc xung đột giao dịch lúc `complete`, chỉ gắn `closed: true` khi đọc lại `/tasks/:id` xác nhận `404` (task còn mở thì giữ trong `skipped` không có `closed: true` để người dùng mở kiểm tra; đối chiếu lỗi thì đưa vào `unconfirmed`).

- **Giảm cảnh báo nhầm "Cần lưu ý" của sàng lọc AI trên Đề nghị mua sắm.** Chỉnh đồng nhất `ai.criteria` và `ai.normal` trong cả `app/processes/doanh-nghiep/specs/mua-sam.json` và `app/goi/doanh-nghiep/processes/specs/mua-sam.json` rồi sinh lại XML (giữ nguyên `screening.js`): yêu cầu chỉ ra chi tiết cụ thể ở nhóm 1 và nhóm 3, không gắn ví dụ mồi vào tên một loại chi cụ thể, xét cả tiêu đề khi thuyết minh ngắn và phân biệt món đang mua với thiết bị sử dụng món đó, đối chiếu cả tổng tiền viết bằng chữ với số tiền khai báo ở nhóm 2 trong khi bỏ qua đơn giá/số lượng/thông số kỹ thuật. Bộ dev `app/eval/screening-doanh-nghiep.json` mở rộng từ 16 lên 32 ca (`22` hợp lệ, `10` cần lưu ý; cả `32/32` qua luật và gọi LLM `qwen3:4b-instruct`, `LLM_FALLBACK` tắt): từ nền `25/32` (`78,1%`, `6/22` cảnh báo nhầm, recall `9/10`) cải thiện lên `31/32` (`96,9%`, `1/22` cảnh báo nhầm, recall `10/10`) và `29/32` (`90,6%`, `3/22` cảnh báo nhầm, recall `10/10`) qua hai lượt liên tiếp (`app/eval/results/screening-doanh-nghiep-mua-sam-2026-11-20-{6,7}.json`); số liệu là trên bộ dev, cần bộ đối chứng độc lập mới để đo chốt.

- **Cấp lại văn bản lần hai giữ nguyên các mục đã sửa ở lần cấp lại trước.** Bản cấp lại mới ghi kèm giá trị các trường có thể sửa vào `metadata.values` của dòng mới (không đụng tới dòng cũ nên chuỗi băm `api.verify_ledger()` giữ nguyên); khi thu hồi rồi cấp lại tiếp, hộp **Cấp lại** điền sẵn đúng giá trị in trên văn bản bị thay thế, ghi `"Sửa: …"` theo chênh lệch so với văn bản đó và vẫn kiểm trần số tiền theo mức đã duyệt ban đầu ở cả BFF lẫn `api.reissue_document`.

- **Tải PDF văn bản lưu đúng mã văn bản thay vì chuỗi ngẫu nhiên.** Trên trang **Văn bản** (`#/van-ban`), nút **Tải PDF** tải thẳng tệp theo mã văn bản (`VB-2026-….pdf`) kèm nút **Xem PDF** mở trong thẻ mới; trang theo dõi đề nghị của người nhận (`#/de-nghi/:id`) giữ **Xem văn bản** và thêm **Tải PDF** cùng quy tắc đặt tên; mọi object URL tạo khi tải hoặc mở PDF đều được thu hồi bằng `URL.revokeObjectURL`.

- **Sàng lọc AI của Đề nghị mua sắm không còn chấm "Cần lưu ý" cho mọi hồ sơ nhỏ, nên duyệt nhanh dùng được trên demo doanh nghiệp.** Hai nguyên nhân: model 4B tại chỗ đem định mức của đơn vị ("đã duyệt, còn lại, ngưỡng") so với số tiền đề nghị dù không tiêu chí nào cần số đó, và gắn nhóm "không khớp loại chi" cho mọi hồ sơ mà thuyết minh không nói rõ mục đích. Bỏ `context: ["dm"]` khỏi bản thiết kế Mua sắm (và Mua sắm, Tạm ứng trong `app/goi/doanh-nghiep`); tiêu chí nhóm 1 nói rõ "không thể thuộc loại chi đã chọn" kèm ví dụ, thêm hai trường hợp bình thường. Cấp duyệt vẫn đọc định mức như cũ. Bộ đo mới `app/eval/screening-doanh-nghiep.json` (16 ca dev, chưa có holdout): bản cũ 6/16 (ca sạch 0/10), bản mới 15/16 ở cả hai lần chạy (ca sạch 9/10, ca cần lưu ý 6/6; `app/eval/results/screening-doanh-nghiep-mua-sam-2026-11-15-{5,3,4}.json`).

- Điều kiện claim của cổng (cả cổng `service-only` của `/workflow`, `/identity`…) chỉ đọc `Authorization: Bearer …`: scheme viết thường `bearer` hay header `X-Access-Token` bỏ qua cổng (chữ ký vẫn chặn token giả). Nay cổng đọc mọi token ở `Authorization` (không phân biệt hoa thường) và `X-Access-Token`. Sau bộ chấm TLS, route `auth` chuyển tiếp https/443 để Keycloak công bố địa chỉ https.
- **Hỏi đáp hiểu câu định chi trên mọi trang**: "mua máy in khoảng 45tr được không và làm sao" trên Hộp việc giờ được đọc là câu định chi ("tr", "k" là đơn vị tiền; "làm sao", "thế nào", "cần gì" là câu hỏi), trừ khi câu nói về chính trang đang mở ("hồ sơ này").

- Trợ lý suy luận trước mắt và tóm tắt tác động trên model nhỏ tại chỗ: khi model lập kế hoạch bỏ trống `chi` ở câu hỏi có được chi hay phải làm gì, mã tự đọc món chi, số tiền và đơn vị/loại chi duy nhất từ câu hỏi để chạy đủ ba bước đọc cố định và soạn nháp đề nghị; bước kiểm số của tóm tắt tác động coi cách viết tiền có đơn vị (`12 triệu`, `12 tr`, `12 triệu đồng`) bằng đúng `12.000.000` khi đối chiếu với dữ kiện.
- `scripts/reset-demo.sh` xoá cả volume tệp của Chat (`mmdata`): cơ sở dữ liệu Chat đã bị xoá cùng `pgdata`, nên tệp đính kèm cũ thành tệp mồ côi.
- Bấm duyệt hai lần: lần thừa báo việc đã được xử lý thay vì lỗi nền tảng.
- Dữ liệu mẫu doanh nghiệp: bản quyền TS-003 của Kho hết hạn 24 ngày sau ngày cài (trước đây cố định 25/11/2026), nên yếu tố "Kho đang giữ tài sản này, nhiều khả năng là gia hạn" và mục bản tin của nó hiện trên mọi bản cài mới; `scripts/e2e-doanh-nghiep.sh` kiểm yếu tố này khi TS-003 còn hạn trong cơ sở dữ liệu.
- Tải lên quy trình có nhóm duyệt chưa tồn tại bị từ chối ngay, thay vì hồ sơ kẹt về sau; tải lại đúng gói đang chạy không sinh phiên bản mới.
- Gửi hồ sơ với mã tệp không do hệ thống cấp bị từ chối ngay, thay vì hồ sơ quay lại người duyệt mãi ở bước cấp văn bản.
- Gói công ty thương mại: số tiền phải lớn hơn 0, Ban Giám đốc có định mức; `smoke.sh` chạy được trên bản sạch.
- `GET /api/files` chỉ nhận mã tệp do `POST /api/files` cấp: trước đó người đã đăng nhập có thể tải giấy của người khác và liệt kê bucket.
- Keycloak khóa tạm tài khoản sau 10 lần sai mật khẩu và yêu cầu mật khẩu từ 8 ký tự, ở cả hai realm (bản đã cài cần đặt lại hoặc chỉnh trong trang quản trị Keycloak, vì realm chỉ được nạp một lần).
- Tên người viết họ trước ở mọi nơi; hộp việc hiện việc mới nhất lên đầu; thời gian xử lý dưới 1 giờ hiện theo phút.
- Đồ thị tri thức và liên thông dữ liệu:
  - Quyết định của trưởng đơn vị trong lúc đồng bộ đang đọc không bị mở lại; quyết định gặp sự cố tạm thời được thử lại tới khi ghi xong, không mất sau vài phút.
  - Việc xác nhận mà nội dung đã đóng hoặc đã bị bỏ rời khỏi hộp việc khi hoàn tất.
  - Tên view và cột khóa được có chữ số; cột khóa không được là số điện thoại, email hay số tài khoản; nghĩa cột phải là chữ.
  - Doanh nghiệp mẫu không ghi đè sổ nguồn liên thông mỗi lần khởi động: đăng ký và nguồn gốc đổi trong ứng dụng được giữ.
  - Đồng bộ đọc đủ mọi hồ sơ và bước đang chờ của quy trình chi, và một lần đồng bộ không tải được một quy trình thì thất bại, thay vì bỏ quy trình đó khỏi đồ thị.
  - Bảng tác động: định mức có hạn mức 0 coi như chưa có định mức; hồ sơ thiếu số tiền hoặc đơn vị hợp lệ trả `422`; dấu trừ trước số được bước chặn số nhận đúng; hồ sơ liên hệ dùng chung gọi theo nguồn, không hiện giá trị khóa.
  - Hộp việc: mức không tính được hiện "Chưa tính được" và không được duyệt hàng loạt; việc hệ thống hiện người gửi "Hệ thống".
  - Bản đồ liên thông: việc nhà cung cấp và dữ liệu lệch có tiêu đề cố định, không còn tên hay giá trị hồ sơ; hai nguồn gốc ghi khác nhau thì dữ liệu lệch không giao cho ai; mục bản đồ không biến mất khi kiểm tra quyền lỗi thoáng qua; chọn nguồn bị khóa khi AI đang đề xuất.
- Bước bổ sung không qua quyết định `bo-sung` so với giá trị hiện tại; trường số được ghi đúng kiểu sau khi bổ sung.
- `scripts/init-env.sh` không còn dính giá trị mới vào dòng cuối của `.env` khi tệp không kết thúc bằng dấu xuống dòng.
- **Bản sao số:** nhà cung cấp và loại chi nối vào đơn vị đã trả tiền (qua ngân sách các đề nghị đã trừ vào), theo quyền xem dòng của người hỏi, nên không còn đứng riêng một góc trên khung đồ thị.

### Changed

- **Chuyển toàn bộ mã nguồn sang TypeScript chế độ nghiêm ngặt (`strict: true`) trên `app/`, `hub/`, `plugins/`, `scripts/` và `website/`.** Máy chủ BFF, các kịch bản `scripts/` và mẫu plugin Node chạy thẳng `.ts`/`.mts` trên **Node.js 22.18+** bằng cơ chế gỡ kiểu gốc (`erasableSyntaxOnly`, `verbatimModuleSyntax`, không cần bước biên dịch); giao diện Vue 3 dùng `<script setup lang="ts">`, giữ nguyên hành vi runtime và giao thức plugin HTTP độc lập ngôn ngữ. Bổ sung `npm run typecheck` trên CI (`app/`, `hub/`, `website/`) cùng bài kiểm gác cổng `app/test/typescript.test.ts` (chặn `@ts-nocheck`, `@ts-ignore`, `any` không lý do và tệp `.js`/`.mjs` ngoài ngoại lệ).
- **Luồng đăng nhập Keycloak đổi sang `placetflow-buoc-them`** (bản sao luồng `browser` thêm hai nhánh theo mức xác thực; mức 2 hỏi lại passkey). Đăng nhập thường (mật khẩu hoặc Google) không đổi. `scripts/up.sh` chạy `scripts/setup-passkey.sh` sau `setup-plugin.sh`; hoàn tác bằng `./scripts/setup-passkey.sh --undo` (gắn lại luồng `browser`, luồng tùy biến vẫn còn).
- `scripts/setup-plugin.sh` nhận `KEYCLOAK_ADMIN_URL` / `KEYCLOAK_ADMIN_PORT` thay cho cổng 8081 cố định và in địa chỉ nó dùng.

- **Danh sách “Việc cần làm” trên khung vẽ dẫn thẳng tới đúng chỗ cần sửa theo định danh bản nháp.** Các việc được tách thành **Bắt buộc trước khi triển khai** và **Lưu ý — không chặn triển khai**; thẻ bắt buộc đầu tiên mở rộng với tên đối tượng, ảnh hưởng ngắn khi vận hành, gợi ý mục tương thích đang có trong bản nháp (như nguồn tra ngân sách), mục **Chi tiết kỹ thuật** thu gọn và nút đi thẳng tới đúng nơi sửa; các thẻ còn lại thu gọn chỉ hiện tiêu đề và nút mở cho tới khi bấm mở rộng. Phía máy chủ bổ sung metadata định vị tùy chọn (`table`, `row`, `field`, `var`, `node`, `entryId`) trên các finding bảng luật, biểu mẫu, sổ định mức, sàng lọc và nhập gói để phân biệt đúng đối tượng kể cả khi trùng tên hoặc đổi tên: bấm một dòng sẽ mở đúng mục trong **Biểu mẫu người gửi / bước nhập liệu / trả lại sửa**, đúng dòng nguồn trong **Nguồn dữ liệu**, đúng dòng bảng luật hoặc nhánh (kể cả khối đang thu gọn), đúng cạnh/cổng/đường đi, đúng bước sàng lọc/cấp văn bản/ghi dữ liệu, đúng ô quyền gửi/quản lý/duyệt hoặc đúng mục nhập gói chưa ghép. Hành động sửa nhanh hiện tên việc thật kèm tác động quyền khi triển khai và giữ hoàn tác; nút **Đã hiểu** chỉ hiện cho cảnh báo vốn cho phép (`not-found-unhandled`). Khi đích đã bị xóa hoặc thông báo cũ mơ hồ, danh sách giữ nguyên và báo **Kiểm tra lại bản nháp**; mở rồi đóng mà chưa sửa giữ nguyên số việc và kết quả kiểm tra cũ về muộn không ghi đè bản mới hơn. Không đổi SQL hay quy tắc chặn triển khai.
- **Phiếu phê duyệt PDF ghi tên người thật.** Phiếu in thêm người đề nghị (họ tên và mã) cùng đơn vị của họ, và bước duyệt in họ tên người duyệt thay cho mã nhóm; tài khoản không có hồ sơ nhân viên (sinh viên, tài khoản lạ) vẫn in mã như trước. Phiếu không còn in "Định mức còn lại lúc duyệt", một con số nội bộ trên giấy có thể đưa cho nhà cung cấp. Bản demo doanh nghiệp và gói `app/goi/doanh-nghiep` mặc định không in quốc hiệu; Cài đặt vẫn bật lại được.
- **AI vẽ quy trình** dễ thấy hơn: trong lúc AI làm, thẻ tiến độ ra giữa khung vẽ (khung vẽ mờ đi phía sau), viền tím sáng chạy quanh, mỗi phần có dấu Xong, Đang làm, Chưa làm; xong thì thẻ mờ dần và ẩn trong lúc các khối hiện lên, viên **Đang vẽ … khối** cũng sáng viền. Phần nào lỗi hoặc bấm **Dừng** thì thẻ ở lại giữa, thôi sáng, kèm nút như trước. Máy bật giảm chuyển động: viền tím đứng yên, thẻ đóng ngay khi xong.
- Trang duyệt một hồ sơ: nội dung hồ sơ, kiểm tra theo luật và dữ liệu liên thông luôn mở sẵn dưới **Gợi ý của trợ lý**, bỏ nút **Chi tiết hồ sơ**. Khi đã có khung gợi ý, câu hỏi bổ sung chỉ soạn bằng **Trả lại kèm câu hỏi đã soạn**; nút **Soạn câu hỏi bổ sung** trong khung **Quyết định** chỉ còn ở quy trình không có khung gợi ý.
- **Tên sản phẩm đổi thành PlacetFlow** ở mọi chỗ người dùng thấy: tiêu đề trang, thanh bên, Cổng ứng dụng, trang kiểm tra văn bản, trang đăng nhập, Chat (tên site, nút đăng nhập, tên đội và tên hiển thị của bot), tin nhắn, tên tổ chức mẫu, tài liệu hướng dẫn, NOTICE và REUSE. Bot trong Chat đổi tài khoản thành `placetflow` (chạy lại `scripts/setup-chat.sh`); tổ chức đang chạy giữ tên cũ tới khi nạp lại dữ liệu mẫu.
- **Định danh kỹ thuật cũng đổi sang `placetflow`, không giữ tên cũ** (bot không còn hiểu `@dxos`): realm Keycloak `placetflow` (tệp `platform/keycloak/realm-placetflow.json`), client `placetflow-web`, `placetflow-bff`, `placetflow-users`, `placetflow-chat`, `placetflow-gateway`, giao diện đăng nhập `placetflow`, biến `PLACETFLOW_URL`, header webhook `X-PlacetFlow-Signature` / `X-PlacetFlow-Event` / `X-PlacetFlow-Delivery`, không gian tên `https://placetflow.local/...` và tiền tố `placetflow:` trong BPMN/DMN, định dạng khung vẽ `placetflow-canvas/1`, bot chat `@placetflow`. Tên dự án Compose đổi thành `placetflow` nên volume cũ không còn được dùng; xem [UPGRADING.md](docs/guides/UPGRADING.md).

- **Model AI mặc định đổi về model chạy trên máy chủ**: `LLM_PROVIDER` mặc định là `ollama` (trước là `anthropic`); container model vẫn nằm sau profile `ollama`, nên `./scripts/up.sh` mới không nặng thêm, và không bật profile thì các việc AI báo "không khả dụng". Claude chỉ chạy khi `.env` có `LLM_PROVIDER=anthropic` và `ANTHROPIC_API_KEY`. Có khóa mà không có `LLM_PROVIDER` thì máy chủ dùng model tại chỗ và ghi một cảnh báo ở lần gọi AI đầu. **Bản cài đang dựa vào mặc định cũ phải thêm `LLM_PROVIDER=anthropic` vào `.env` để giữ Claude** ([UPGRADING.md](docs/guides/UPGRADING.md)). Mã băm đóng băng của bộ đo đề xuất quy trình được ghi lại vì mặc định đổi.
- Kênh Chat của mỗi vai trò mang tên `<phòng ban> · <tên vai trò>`, nên hai vai trò cùng phòng không còn trùng tên kênh; bot đổi tên các kênh cũ khi đồng bộ.
- Mỗi trang trả lời câu hỏi của một vai trò:
  - **Tổng quan** chỉ cho lãnh đạo, quản trị quy trình và người duyệt; nhân viên thường mở thì về **Đề nghị của tôi**.
  - **Văn bản** chỉ cho nhóm đã cấp văn bản (`GET /api/documents/quyen`). Người nhận bấm **Xem văn bản** trên trang theo dõi để mở thẳng PDF.
  - **Hộp đen quyết định** chỉ hiện cho Ban giám đốc và quản trị quy trình, khớp với quyền của máy chủ (trước đây người duyệt thấy mục nhưng bị từ chối).
  - **Vai trò** thành thẻ của **Người dùng**.
  - Trên trang theo dõi, lãnh đạo có liên kết **Xem niêm phong số N** sang Hộp đen.
- Hub **Bản đồ vận hành** đổi tên thành **Vận hành** và còn 2 thẻ: **Hồ sơ đang chạy**, **Vướng mắc**.
  - **Vướng mắc** giờ là trang bài học (luật cố định, đếm mọi đề nghị trong 12 tháng). Người duyệt của quy trình chỉ xem; quản trị quy trình ẩn được bài học và đưa vào luật. Địa chỉ `#/bai-hoc` cũ mở thẻ này.
  - **Hồ sơ đang chạy** có nút **Đường đi thực tế** cho lãnh đạo và quản trị quy trình.
- **Tác động thay đổi** không còn là thẻ riêng:
  - Triển khai bản mới cho một quy trình đã có thì hộp xác nhận hiện thay đổi chạm bao nhiêu bước, dòng luật, Điều quy chế và đề nghị đang chạy, chi tiết thu gọn bên dưới. Không tính được thì báo và vẫn cho triển khai.
  - Link **Tác động** ở danh sách quy trình mở hộp thoại so phiên bản đang chạy với phiên bản trước. `#/thay-doi` mở danh sách quy trình.
  - Hub **Quản lý quy trình** còn 2 thẻ: Quy trình, Quy chế.
- **Theo ngày** và **Hỏi đáp** không còn là trang riêng:
  - Chọn một ngày đã qua ở **Toàn cảnh** thì có thêm khối đơn vị, người đứng đầu, hạn mức tại ngày đó cạnh hôm nay, và các thay đổi từ ngày đó. `#/theo-ngay` mở Toàn cảnh, giữ ngày nếu có.
  - Ô **Hỏi về số liệu** nằm trên **Tổng quan**. `#/hoi-dap` mở Tổng quan. API không đổi.
  - Hub **Đồ thị tổ chức** còn 2 thẻ: Toàn cảnh, Liên thông dữ liệu.
- Mỗi mục của bản tin rủi ro mở đúng chỗ xử lý: trùng liên hệ mở nút trên **Toàn cảnh**, dữ liệu lệch cuộn tới **Việc đang chờ xác nhận**, ngân sách mở nguồn định mức của đơn vị đó, việc quá hạn lọc **Vận hành** theo quy trình.
- **Doanh nghiệp mẫu là bản demo mặc định** (`DEMO_ORG=doanh-nghiep`, realm `realm-doanh-nghiep.json`); demo trường học chọn bằng `scripts/init-env.sh --truong` hoặc `reset-demo.sh --goi truong`. Bản cài trường cũ thêm `DEMO_ORG=truong` vào `.env` ([UPGRADING.md](docs/guides/UPGRADING.md)); nếu quên, `app-migrate` dừng và báo, không nạp doanh nghiệp lên dữ liệu trường. CI chạy test SQL trên demo trường như trước.
- Doanh nghiệp mẫu: `qt.quytrinh` (vai trò mới `qt-tai-chinh`) quản lý ba quy trình chi, nên dùng được khung vẽ trên chúng và thấy bảng vận hành của chúng.
- Duyệt hàng loạt bỏ qua hồ sơ mức Cao trở lên.
- `validate.js` nhận đối tượng dữ liệu `fieldMeanings`; mã băm đóng băng của bộ đo AI được ghi lại.
- Một quy trình có thể có nhiều điểm kết thúc `end-approved…` / `end-rejected…`; đề nghị kết thúc duyệt ở quy trình không cấp văn bản báo "đã được duyệt".
- Đọc tối đa 1000 biến lịch sử của một đề nghị (trước là 100: đề nghị nhiều biến có thể bị ẩn khỏi danh sách).
- Lưu ý: định nghĩa dùng tính năng mới (nhiều điểm kết thúc, bước nhập liệu) cần BFF từ bản này trở đi.
- Tài liệu đặt tên theo chuẩn: `docs/ARCHITECTURE.md`, `PROBLEM.md`, `AI_EVALUATION.md`, `LIMITATIONS.md`, `design/DESIGN_SYSTEM.md`, `guides/JUDGING_GUIDE.md`, `CONFIGURATION.md`, `DEPLOY_FOR_ORGANIZATION.md`, `ADD_A_PROCESS.md`, `SSO_GOOGLE.md`, `UPGRADING.md`. Hai kịch bản demo gộp thành `docs/DEMO_SCRIPT.md` theo đúng màn hình hiện tại. README và bài toán viết theo hướng doanh nghiệp, quy trình của trường là ví dụ cài sẵn. Bỏ 16 ảnh chụp màn hình cũ không tài liệu nào dùng.
- Server Tầng 2 chia theo miền (`app/server/requests`, `documents`, `workflow`, `org`, `insights`, `system`, `integrations`); `index.js` chỉ còn lắp ráp. Không đổi API.
- Ô hỏi trên Tổng quan đi qua trợ lý: có giới hạn theo người, hàng đợi AI và nhật ký câu hỏi theo quyền (`/api/tro-ly`).

### Removed

- Trang **Người then chốt / Thử vắng mặt** (`#/vang-mat`), `GET /api/vang-mat`, `GET /api/vang-mat/thu` và SQL 016 (`api.ekg_quyet_dinh_theo_nguoi`); số 016 bỏ trống, các bản di trú khác giữ nguyên.
- `GET /api/insights` và lời gọi AI `summarizeObstacles` (nhóm vướng mắc từ tối đa 12 hồ sơ). Thẻ Vướng mắc dùng bài học theo luật cố định.
- Biểu mẫu sáu bước của trình thiết kế (`Designer.vue` và các tệp chỉ phục vụ nó) và bốn route `/api/admin/builder/{spec,preview,deploy,try}`; khung vẽ thay thế. `/api/admin/builder/{catalog,suggest}` giữ lại. Địa chỉ `#/thiet-ke` và `#/thiet-ke/<khóa>` vẫn mở được, chuyển sang `#/khung-ve`. Không quay lại được BFF cũ hơn bản này nếu đã triển khai định nghĩa dùng nhiều điểm kết thúc hoặc bước nhập liệu của phòng ban (xem Changed).
- Bot @dxos trả lời bằng số liệu viết cứng cùng khung kiểm toán trên Tổng quan; `POST /api/hoi-dap` (thay bằng `/api/tro-ly`).

### Security

- **Bước passkey do BFF ép, không phải giao diện web.** Token phải mang `acr` mức passkey và `auth_time` trong 300 giây, mỗi lần chạm chỉ quyết định một lần; không đủ thì `401 CAN_XAC_THUC_PASSKEY` và không ghi gì. Duyệt hàng loạt và trợ lý không duyệt thay được bước này. Tập lần chạm đã dùng nằm trong bộ nhớ (xem LIMITATIONS).
- **`POST /api/files` kiểm byte đầu của ảnh:** thân `image/jpeg` và `image/png` phải đúng JPEG và PNG, nếu không thì `400`.
- **Cổng `/identity` cho `placetflow-users` đọc thêm đúng một đường, `GET /users/<uuid>/credentials`** (BFF chỉ trả `registered`).
- **Giá trị thiết bị (ảnh, nét ký, vị trí, mã quét) không tới model ngôn ngữ, webhook, plugin hay văn bản đã cấp**; khung vẽ chặn gắn chúng vào sàng lọc AI hoặc `reads` của plugin.
- **Cổng `/identity` kiểm cả thân yêu cầu.** Tạo vai trò chỉ nhận `name` và `description`, nên token `placetflow-users` không tạo được vai trò gộp quyền quản trị Keycloak (`manage-realm`, `manage-users`) để gán cho người khác. Tạo và sửa người dùng chỉ nhận các trường hồ sơ mà BFF gửi, không nhận mật khẩu, nhóm hay thuộc tính.
- **Chặn tự duyệt.** Người gửi không quyết định được ở bước duyệt hồ sơ của chính mình (`403`, ở duyệt hàng loạt và trợ lý duyệt nhanh thì bị để lại); việc ở lại cho người khác trong nhóm, không tự chuyển cấp. `GET /api/tasks` và `GET /api/tasks/:id` có thêm `ownRequest`.
- Bước người dùng khai báo `comment` hoặc `exceptionNote` phải có `decision`; nguồn dữ liệu cá nhân chỉ tra theo người gửi (hoặc cột của nguồn đã tra từ người gửi), cả trên đường tải lên.
- Cổng /workflow và /identity chỉ nhận token tài khoản dịch vụ; /noi-bo không mở ra ngoài.

## [1.1.1] - 2026-11-05

### Removed

- Kế hoạch và đặc tả làm việc nội bộ (`docs/superpowers/`) không còn nằm trong kho mã nguồn và gói phát hành; tài liệu cho người dùng và quyết định thiết kế vẫn ở `docs/` và `docs/adr/`.

## [1.1.0] - 2026-11-05

### Added
- Tìm nhanh (`Ctrl+K` / `Cmd+K` và nút trên thanh trên): tìm không phân biệt dấu qua việc cần xử lý, đề nghị của mình, quy trình được gửi, văn bản được thấy và trang được mở.

- Vận hành và trạng thái hệ thống (Phase 1-A):
  - `scripts/up.sh`: khởi động trọn hệ thống bằng một lệnh (`.env`, kiểm tra môi trường bằng `doctor.sh`, dựng và chờ mọi dịch vụ healthy), rồi in địa chỉ truy cập và danh sách tài khoản đọc động từ tệp realm mà không bao giờ in mật khẩu ra màn hình.
  - `scripts/reset-demo.sh`: đặt lại dữ liệu demo về trạng thái mới cài (`pgdata`, `jwks`, `s3data`), giữ nguyên tệp `.env` và volume mô hình AI (`dxos_ollama`) để không phải tải lại mô hình; hỗ trợ `--yes`/`-y`.
  - API `GET /api/admin/status` và trang **Trạng thái hệ thống** (`#/he-thong`, dành cho `quan-tri-he-thong`): đo song song 6 dịch vụ lõi (`identity`, `gateway`, `data`, `workflow`, `storage`, `ai`) với hạn giờ 3 giây, nhớ tạm 5 giây và thông điệp tiếng Việt theo danh sách cho phép (không lộ URL nội bộ, khóa hay stack).
- Gia cố Tầng 1 và gộp một điểm vào duy nhất qua cổng APISIX (`:9080`):
  - Tài khoản thử `admin` trong bản demo (`platform/keycloak/realm-dxos.json`, `app/sql/demo/002_vai_tro_truong.sql`) dùng vai trò composite `admin` của Keycloak (bao gồm `quan-tri-he-thong`, `quan-tri-quy-trinh`, `ban-giam-doc` và các vai trò nghiệp vụ mẫu) thay vì rẽ nhánh bỏ qua kiểm tra quyền trong mã nguồn; bản triển khai sạch giữ nguyên 4 vai trò chuẩn.
  - Healthcheck cho `keycloak` (`:9000/auth/health/ready`), `flowable`, `storage`, `gateway`, `app` và điều kiện phụ thuộc `service_healthy` / `service_completed_successfully` để `docker compose up -d --wait` chỉ trả về khi toàn bộ hệ thống đã sẵn sàng.

### Changed

- **Thay đổi về dữ liệu ra ngoài:** mô hình AI mặc định đổi từ Ollama tại chỗ sang Claude Haiku 5.5 (`LLM_PROVIDER=anthropic`, `ANTHROPIC_MODEL=claude-haiku-5-5`): lời nhắc và dữ liệu phòng ban mà bước sàng lọc đọc được gửi tới Anthropic, cần `ANTHROPIC_API_KEY`. Muốn giữ mọi dữ liệu trong máy chủ: đặt `LLM_PROVIDER=ollama` và chạy `docker compose --profile ollama up -d` (dịch vụ `ollama`, `ollama-pull` giờ chỉ chạy với profile này).
- Giao diện V2 (bảng điều khiển sáng, tối giản):
  - Một màu nhấn xanh dương (`blue`: `#2563eb`), bỏ icon trang trí trên thanh bên/nút/tiêu đề; 6 tone trạng thái (`current`, `system`, `good`, `wait`, `bad`, `neutral`) có chấm đầu nhãn và kiểu viền phân biệt; `fog` đổi sang `#666666` đạt chuẩn tương phản WCAG 2.1 AA trên mọi nền nhạt.
  - Thanh bên gom thành 3 nhóm (**Công việc**, **Thiết kế & vận hành**, **Quản trị hệ thống**); các quy trình được gửi gom vào mục **Danh mục quy trình** kèm số đếm thay vì liệt kê từng quy trình trên thanh bên.
  - **Theo dõi hồ sơ**: dải thẻ tiến độ (`UiStepCards`) kèm hộp sơ đồ các bước (`FlowDiagram`, bước hệ thống tự chạy vẽ nét đứt) và chú giải 4 trạng thái trong cùng một thẻ chính.
  - **Chi tiết việc cần duyệt**: bố cục 2 cột (trái: nội dung đề nghị, lịch sử bổ sung với giá trị mới tô xanh trên nền vàng nhạt, quyết định; phải: kiểm tra theo luật, dữ liệu liên thông theo phòng ban, gợi ý AI).
  - **Tổng quan** và **Danh mục quy trình**: thanh ngang định mức đơn vị (`UiQuotaList`) cho Ban Giám đốc; thẻ quy trình hiện dải bước đánh số kèm nhãn "nếu cần" và nhãn văn bản cấp ra.
  - **Văn bản đã cấp**, **Hộp việc**, **Đề nghị của tôi**, **Trạng thái hệ thống**, **Trình thiết kế quy trình** (Chạy thử tô đường đi trên sơ đồ) và trang đăng nhập Keycloak đồng bộ token Giao diện V2; `scripts/e2e-ui.mjs` kiểm tra thêm `@axe-core/playwright` (`wcag2a`, `wcag2aa`) ở 1440px và 390px.
- **Thay đổi không tương thích:** Gộp một điểm vào duy nhất ở cổng `:9080` (APISIX phục vụ cả giao diện, `/api/*`, `/v/*`, `/public/verify/*` và `/auth/realms/dxos/*`). Cổng `:8000` của ứng dụng và `:8080` của Keycloak không còn mở ra ngoài; `PUBLIC_URL` mặc định đổi từ `http://localhost:8000` sang `http://localhost:9080`, và Keycloak chạy dưới đường dẫn `/auth` với issuer cố định `${PUBLIC_URL}/auth/realms/dxos`. Bản cài cũ cần nhập lại realm (hoặc cập nhật `redirectUris`/`webOrigins` và `frontendUrl`) và đổi `PUBLIC_URL` sang `:9080`; giấy cấp trước đó có mã QR trỏ `:8000` sẽ không mở được nữa.
- Trình duyệt và Vite dev proxy gọi Keycloak tại `${location.origin}/auth` thay vì cổng `:8080` riêng.

### Security

- Trang quản trị Keycloak chỉ gắn vào `127.0.0.1:8081/auth/admin` trên chính máy chủ; cổng công khai `:9080` chỉ cho phép danh sách trắng `/auth/realms/dxos`, `/auth/realms/dxos/*` và `/auth/resources/*`, từ chối mọi đường dẫn khác dưới `/auth` (kể cả `/auth/admin*`, `/auth/realms/master*` và tham số ma trận `;` → `403`).
- BFF bật `trustProxy: true` khi đứng sau APISIX để giới hạn tốc độ (`30 lượt/phút` ở `/public/verify`) tính theo IP thật của máy khách.

## [1.0.0] - 2026-11-04

### Added

- Trợ lý gợi ý quy trình trên trình thiết kế: mô tả bằng tiếng Việt, trợ lý điền sẵn biểu mẫu; người quản trị đọc lại, sửa, chạy thử và triển khai. Trợ lý không triển khai, không bật AI và không chọn nhóm quản lý.
- Phần E1, nền của trình thiết kế quy trình: `ProcessSpec` kiểm tra bằng schema theo từng bước, bộ sinh BPMN/DMN, ba quy trình đóng sẵn sinh lại từ `app/processes/specs/` với prompt giữ nguyên từng byte; các route `/api/admin/builder/{catalog,spec,preview,try,deploy}`; danh sách quy trình báo bước tự động bị kẹt và bước duyệt chờ quá 3 ngày.
- Phần E2, trình thiết kế quy trình: biểu mẫu sáu bước (**Quản lý quy trình** → **Tạo quy trình**) với sơ đồ, chạy thử, triển khai có kiểm tra phiên bản và bản nháp khôi phục được; sơ đồ quy trình trên trang đề nghị, bước hiện tại có vòng xanh; chỉ báo bước bị kẹt trên danh sách quy trình; biểu mẫu gửi đề nghị theo phiên bản mới của quy trình mà vẫn giữ những gì đã điền.
- Trang đăng nhập tiếng Việt.
- Bản sạch không còn chữ của trường: đúng 3 vai trò, 2 nguồn dữ liệu, 2 mẫu văn bản; vai trò và nguồn của trường chuyển sang `app/sql/demo/`, bản demo giữ nguyên từng byte những gì AI đọc.
- Màn hình **Cài đặt** cho `ban-giam-doc`: tên tổ chức, 10 từ ngữ, công tắc quốc hiệu, khôi phục mặc định. Tên được niêm phong trong sổ cùng từng giấy mới.
- Nguồn dữ liệu riêng trong `app/sql/to-chuc/`. Nhãn vai trò và nguồn đã đổi không còn bị ghi đè khi khởi động lại.
- Ghim lời nhắc AI (`app/eval/prompt-freeze.json`) và bộ kiểm tra từ ngữ trên bản sạch (`scripts/wording-guard.mjs`).
- Tầng 1 chạy bằng một lệnh `docker compose up -d`: Keycloak, APISIX, PostgreSQL + PostgREST, SeaweedFS, Flowable.
- Cổng APISIX bắt buộc access token Keycloak cho `/data` và `/workflow`.
- `scripts/init-env.sh` sinh bí mật ngẫu nhiên; `scripts/smoke.sh` kiểm tra Tầng 1.
- Tầng 2 "Trình duyệt số": web Vue 3, BFF Node, biểu mẫu sinh từ BPMN, quy trình "Đề nghị mua sắm" (đã gỡ, xem Removed).
- Agent AI (Ollama, qwen3:4b-instruct): điền form từ lời mô tả; thẩm định như một bước external-worker trong BPMN (phần thẩm định đã gỡ, xem Removed).
- Quy trình mẫu "Đăng ký công tác" (đã gỡ, xem Removed) và `scripts/deploy-process.sh` để triển khai quy trình mới không sửa code.
- Phân quyền theo dòng (RLS) cho đề nghị; tài khoản thử theo vai trò; `scripts/e2e.sh` kiểm tra trọn luồng.
- Giấy xác nhận sinh viên kiểm chứng được cho Phòng CTSV:
  - Hồ sơ sinh viên `api.students` (RLS: sinh viên chỉ thấy dòng của mình, CTSV thấy tất cả), hàm luật `check_eligibility` (đang học, không kỷ luật, hạn mức 1 giấy `vay-von`/`nvqs` mỗi học kỳ, hạn dùng 30 ngày không quá cuối học kỳ), 30 sinh viên mẫu và 3 tài khoản thử `2280600001`..`2280600003` cùng `canbo.ctsv`.
  - Sổ ghi giấy tờ chỉ thêm trong PostgreSQL, nối chuỗi băm SHA-256, trigger chặn sửa/xóa; `api.verify_ledger()` kiểm tra cả chuỗi; dịch vụ `dxos-bff` ghi sổ qua vai trò `app_service`.
  - Quy trình `xac-nhan-sinh-vien`: sàng lọc bằng luật SQL và AI (AI chỉ đọc ghi chú và nâng cảnh báo, không tự duyệt/từ chối; có bước chặn cố định chống tiêm lệnh), cán bộ CTSV duyệt, ngoại lệ phải ghi lý do; quyền khởi tạo theo `flowable:candidateStarterGroups`.
  - Giấy PDF A4 có mã QR (font Noto Serif, OFL-1.1), cấp giấy, danh sách giấy của sinh viên/CTSV, thu hồi kèm lý do.
  - Trang kiểm chứng công khai `/v/<mã giấy>` (Hợp lệ / Hết hạn / Đã thu hồi, họ tên viết tắt, 4 số cuối MSSV, đối chiếu SHA-256 của PDF), địa chỉ công khai đọc từ `PUBLIC_URL`.
  - Duyệt hàng loạt hồ sơ hợp lệ ("Duyệt N hồ sơ hợp lệ").
  - `scripts/import-csv.sh` nạp CSV vào bảng của schema `api`; CSV mẫu `app/data/students-sample.csv`.
  - Bộ đánh giá sàng lọc `scripts/eval-screening.sh` với tập chỉnh prompt (32 ca) và tập đối chứng (22 ca); kết quả trong README.
  - CI GitHub Actions (unit test, `reuse lint`, smoke Tầng 1 và kiểm thử SQL), tuân thủ REUSE.
- Tài liệu và cộng đồng: `docs/architecture.md`, bảy ADR trong `docs/adr/`, hướng dẫn thêm quy trình và đăng nhập Google, `CONTRIBUTING.md`, mẫu issue báo lỗi và đề xuất tính năng.
- Lõi đa quy trình (phần A):
  - Silo dữ liệu phòng ban (`dao_tao`, `ctsv`, `nhan_su`, `tai_chinh`) và view liên thông trong `api` đăng ký ở `api.nguon_du_lieu` (`students`, `han_muc_giay`, `can_bo`, `hoc_phan`, `dinh_muc_con_lai`); bước `lookup` khai báo trong BPMN.
  - Bảng luật DMN thay hàm luật SQL; khóa DMN ghim theo băm nội dung (`<khóa>__<băm>`), hồ sơ đang chạy giữ luật cũ; kiểm tra trước khi gửi chạy cùng bảng DMN.
  - Bộ kiểm tra BPMN/DMN theo danh sách cho phép (không script, lớp Java, listener, biểu thức tùy ý; giới hạn kích thước và độ sâu).
  - Sổ văn bản dùng chung (`holder_id`, nhóm cấp, quy trình, mẫu, metadata, băm tệp gốc; chặn vượt định mức dưới khóa sổ) và mẫu văn bản chung `phieu-xac-nhan-chung`, `ban-hanh-de-cuong`, `phieu-phe-duyet`; trang kiểm chứng đối chiếu được cả tệp gốc.
  - Quy trình "Duyệt đề cương học phần" (giảng viên → trưởng bộ môn của học phần → Phòng Đào tạo) và "Duyệt tờ trình" (trưởng phòng hoặc Ban Giám đốc theo ngưỡng và định mức còn lại; tự chuyển cấp khi định mức vừa bị dùng hết), kèm 9 vai trò và 10 tài khoản thử.
  - Trang "Quản lý quy trình" (vai trò `quan-tri-quy-trinh`): xem quy trình đã triển khai, tải BPMN + DMN qua bộ kiểm tra.
  - Mục "Đã xử lý, đang chờ bước sau" cho người duyệt; nhãn "Tự động chuyển cấp"; vết duyệt nhiều cấp in trên văn bản; thu hồi theo nhóm đã cấp; tổng hợp vướng mắc theo từng quy trình.
- Tài liệu hệ thống giao diện `docs/design/he-thong-giao-dien.md`, chế độ xem thử `npm run dev:mock` (dữ liệu giả, không cần Keycloak), trang trưng bày component và script chụp ảnh giao diện.
- Giao diện trực quan (phần C):
  - Trang **Tổng quan** theo vai trò (`GET /api/overview?days=7|30|90`): người gửi, người duyệt, Ban Giám đốc (thêm định mức còn lại theo đơn vị, ghi tên đơn vị theo `gia_tri` của `api.nguon_du_lieu`), quản trị quy trình; thẻ số liệu có so sánh với kỳ trước, biểu đồ đường và thanh SVG viết tay, bảng theo quy trình, hoạt động mới nhất. Số liệu đọc từ lịch sử Flowable và sổ văn bản, ngày theo giờ Việt Nam; quá 1000 hồ sơ thì ghi rõ và bỏ so sánh.
  - Trang **Theo dõi hồ sơ** (`#/de-nghi/<mã>`, `GET /api/requests/:pid/timeline`): các bước đã qua (ai, khi nào, quyết định), bước đang chờ, bước còn lại hoặc "nếu cần", các mốc; chỉ người gửi xem được (người khác 403, mã không có 404 "Không tìm thấy hồ sơ").
  - **Dữ liệu liên thông** trong chi tiết hồ sơ của người duyệt: mỗi tra cứu một thẻ ghi phòng ban và nguồn, mã đổi thành nhãn theo `gia_tri` của `api.nguon_du_lieu`, kết quả luật điều kiện; người gửi không nhận dữ liệu này.
  - **Danh mục quy trình** (`#/quy-trinh`) nhóm theo phòng ban, kèm mô tả, người được gửi, các bước và văn bản sẽ cấp; nhóm "Quy trình" trên thanh bên.
  - Hộp việc lọc theo quy trình và nhãn AI, bộ lọc nằm trong địa chỉ (`#/viec?quy-trinh=…&ai=…`); mọi trang mở thẳng bằng địa chỉ, giữ khi tải lại, Back quay về trang trước.
  - **Quản lý quy trình theo nhóm:** dataObject `moTa`, `phongBan`, `quanLyNhom` trong BPMN; mỗi quản trị viên chỉ thấy và chỉ tải lại quy trình của nhóm mình, quy trình mới chỉ giao cho nhóm mình thuộc về. Tài khoản thử `qt.daotao` (quản trị quy trình của Phòng Đào tạo).
  - Bảng nhãn vai trò `api.vai_tro` (`GET /api/roles`): giao diện hiện tên vai trò thay cho mã; dòng đơn vị dưới logo ưu tiên vai trò thuộc một phòng ban.
  - Component `UiLineChart`, `UiBarList`, `UiStepper`, `trend` của `UiStatCard`; hàm định dạng dùng chung `format.js`.
  - Kiểm tra giao diện (`web/dev/shots.mjs`) cho các màn mới và mọi tài khoản thử; `scripts/e2e.sh` kiểm Tổng quan theo vai trò, theo dõi hồ sơ, dữ liệu liên thông và quyền tải quy trình theo nhóm.
- Tùy chọn dùng Claude của Anthropic thay cho model tại chỗ (`LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT` trong `.env`), qua SDK chính thức `@anthropic-ai/sdk`; tắt sẵn, model tại chỗ vẫn là mặc định.
- Mốc sổ ghi (số thứ tự và 32 ký tự hex đầu của mã băm dòng cuối sổ) in trên giấy và nhúng trong QR; trang kiểm chứng nhớ mốc đầu sổ trong trình duyệt và hiện trạng thái "Không xác minh được" khi sổ bị viết lại ([ADR 0008](docs/adr/0008-moc-so-ghi.md)).
- `scripts/demo-sua-so.sh`: kịch bản demo viết lại sổ như quản trị viên CSDL rồi hoàn tác; `scripts/test-sql-local.sh`: chạy test SQL không cần cả hệ thống (PostgreSQL cài sẵn hoặc container tạm).
- `scripts/e2e-ui.mjs`: kiểm giao diện trên hệ thống đang chạy (đăng nhập Keycloak thật, 7 tài khoản thử, mọi màn ở 1440 và 390 px).
- Triển khai sạch cho tổ chức không phải trường:
  - `DEMO_DATA=false`: `app-migrate` bỏ qua `app/sql/demo/`, ứng dụng không tự triển khai `app/processes/` và từ chối khởi động nếu thiếu `ORG_NAME`.
  - Realm sạch `platform/keycloak/realm-sach.json` (cùng client, ba vai trò, một người dùng `quan.tri`) và `scripts/init-env.sh --sach "<Tên đơn vị>"`.
  - View nhập liệu `api.ns_don_vi`, `api.ns_can_bo`, `api.tc_dinh_muc` cho `scripts/import-csv.sh`.
  - Quy trình mẫu trung tính `app/examples/de-nghi-chung/` (BPMN, DMN, CSV đơn vị và cán bộ), kiểm bởi `app/server/example.test.js`.
  - Người gửi không có trong danh sách nhân sự đi tới Ban Giám đốc (`gwApprover`), không treo; `api.vai_tro` nhập được qua `scripts/import-csv.sh vai_tro` (`app_service` có quyền ghi); `api.can_bo` coi nhóm trưởng rỗng như chưa có trưởng.
  - `scripts/e2e-sach.sh` kiểm một hệ thống sạch từ nhập CSV đến giấy kiểm chứng được; hướng dẫn `docs/guides/dung-cho-to-chuc.md`.
- Sàng lọc AI theo từng quy trình (phần B):
  - Tiêu chí khai báo trong BPMN: `screeningCriteria`, `screeningNormal`, `screeningFields`, `screeningContext`, `screeningAttachment`; tổ chức khác tự viết được tiêu chí, không sửa mã. Thay cho cờ `aiNoteReview`: BPMN còn khai cờ này bị từ chối khi tải lại.
  - Duyệt đề cương: AI đọc chữ trong tệp PDF (trích trong luồng riêng, tối đa 50 trang, 20 giây; rút gọn còn 6000 ký tự theo đề mục). Tệp không đọc được đi tới người duyệt với nhãn `can-luu-y`.
  - Duyệt tờ trình: AI đối chiếu hạng mục, số tiền trong thuyết minh, dấu hiệu chia nhỏ và mua sắm cá nhân. View thêm `api.hoc_phan.chuan_dau_ra`, `api.dinh_muc_con_lai.so_to_trinh_7_ngay`, `to_trinh_7_ngay`.
  - Bộ đánh giá chạy được mọi quy trình, có tệp mẫu, ghi đè dữ liệu tra cứu và báo cáo theo miền; `scripts/eval-screening.sh` không ghi đè kết quả cũ.
  - Trích chữ PDF có giám sát bộ nhớ: mỗi lần một tệp, tối đa 2 tệp chờ, bộ nhớ tiến trình tăng quá 512 MB thì dừng và coi tệp là không đọc được; hàng đợi đầy thì nhãn là `khong-kha-dung`; lấy tối đa 1.000.000 ký tự. Dịch vụ `app` có `mem_limit: 2g` và `restart: on-failure:5`.
  - `api.requests` chỉ BFF ghi được: token người dùng chỉ còn đọc dòng của mình. Tiêu đề trong `to_trinh_7_ngay` được gộp khoảng trắng; giá trị đối chiếu có câu nhắm vào hệ thống/AI được ẩn thành `[đã ẩn]` trước khi gửi model, việc đọc hồ sơ vẫn chạy. Quy trình khai `screeningAttachment` mà hồ sơ không có tệp cũng nhận `can-luu-y`.
  - **Khi nâng cấp:** định nghĩa đã triển khai còn cờ `aiNoteReview` làm mọi hồ sơ mới nhận `khong-kha-dung` cho tới khi được tải lại với các khai báo `screening*`.

### Fixed

- Bước kiểm tra trước của sàng lọc AI không còn coi “duyệt lương” là câu nhắm vào hệ thống.
- Ký tự độ rộng bằng không không còn giấu một câu khỏi bước kiểm tra trước của sàng lọc AI.
- `scripts/e2e.sh` lấy token cho `tp.hcth` trước khi kiểm tra trưởng phòng HCTH không thấy hồ sơ của QTVT.
- Cổng APISIX chỉ nghe IPv4, nên khởi động được trên máy tắt IPv6.
- Giấy PDF nhúng nguyên font. Trước đây bộ cắt font làm trống phần lớn glyph của Noto Serif ghim trong image Docker, khi mở bằng Poppler, Ghostscript và PDFium (bộ dựng PDF của Chrome, thử qua thư viện pypdfium2). Mỗi PDF nay nặng khoảng 0,5 MB thay vì khoảng 20 KB. Giấy cấp trước bản sửa giữ nguyên tệp cũ, vì mã băm của tệp đã niêm phong trong sổ, nên muốn đọc được phải cấp lại.

### Changed

- Gửi đề nghị trên phiên bản không còn mới nhất trả 409; biểu mẫu tự nạp bản mới và giữ các mục còn dùng được.
- Bộ kiểm tra BPMN từ chối trường trùng từ khóa JUEL, trường `decision`, `comment`, `exceptionNote` trên biểu mẫu của người gửi, `flowable:assignee` khác `${initiator}`, tên tệp và khóa DMN bắt đầu bằng `nhap_`. Quy trình đã triển khai không bị ảnh hưởng.
- `002_students.sql` đổi thành `002_silos.sql`; `api.students` là view ghép từ silo Phòng Đào tạo và Phòng CTSV. CSV sinh viên nhập vào `api.dt_sinh_vien`.
- `scripts/deploy-process.sh` tải gói (1 BPMN + các DMN) qua API của ứng dụng bằng tài khoản quản trị quy trình, không gọi thẳng Flowable.
- Bước duyệt, quyền xem việc, thu hồi và tổng hợp vướng mắc không còn gắn cứng với `ctsv`: bước duyệt là `userTask` có trường `decision`, nhóm lấy từ `candidateGroups`.
- Tab "Giấy tờ" đổi thành "Văn bản".
- `ORG_NAME` thay `SCHOOL_NAME` (vẫn đọc `SCHOOL_NAME` nếu chưa đặt `ORG_NAME`), API công khai trả `org_name`; trang kiểm chứng ghi "đơn vị cấp" thay cho "trường", và người nhận không phải cán bộ hay sinh viên không còn hiện như sinh viên.
- "Việc cần xử lý" đổi thành "Hộp việc".
- Trang kiểm chứng ghi loại văn bản (`template_label`).
- `qt.quytrinh` thêm vai trò `ctsv`: quản trị các quy trình của nhóm CTSV.
- Văn bản đã cấp và chi tiết hồ sơ hiện nhãn của lựa chọn thay cho mã, số theo kiểu Việt Nam (`12.500.000`).
- Mỗi vòng duyệt bắt đầu với ô quyết định trống (không giữ quyết định của vòng trước).
- Quy trình không có tên được hiện và cấp văn bản dưới khóa của nó.
- Địa chỉ không thuộc trang nào được thay bằng `#/tong-quan`; Danh mục và thanh bên chỉ có quy trình người dùng được gửi (cả ở chế độ xem thử).
- Giao diện mới: thanh bên và thanh trên cùng, bảng có tìm kiếm và phân trang (thành khối xếp dọc trên điện thoại), hộp thoại thu hồi, thông báo ngắn sau mỗi thao tác; dựng trên token Tailwind v4 và component dùng chung. Nút "Làm mới" tải lại cả màn hình đang mở. Font giao diện Inter, không tải từ máy chủ ngoài.
- Nhãn vai trò `nhan-vien` đổi từ "Nhân viên gửi tờ trình" thành "Nhân viên".
- Dữ liệu mẫu của trường chuyển từ `002_silos.sql` và `004_lien_thong.sql` sang `app/sql/demo/`, chỉ nạp khi `DEMO_DATA` không phải `false`.

### Removed

- Hàm luật SQL `api.check_eligibility` (thay bằng bảng DMN `xac-nhan-sinh-vien.dieu-kien.dmn`) và cột bí danh `student_id` của `api.document_list`.
- Luồng "Đề nghị mua sắm" và mọi thứ chỉ phục vụ luồng này: quy trình `de-nghi-mua-sam` và `dang-ky-cong-tac`, bảng `api.budgets`, worker thẩm định `ai-review`, client `dxos-agent` và `AGENT_CLIENT_SECRET`, vai trò `truong-phong`/`ke-toan` và các tài khoản thử tương ứng (vai trò `nhan-vien` được thêm lại cho quy trình "Duyệt tờ trình").

### Security

- `/workflow` và `/workflow-jobs` chỉ nhận token của dịch vụ nền tảng `dxos-bff`; người dùng không gọi thẳng Flowable được.

[Unreleased]: https://github.com/giabuh/PlacetFlow/compare/v2.0.4...HEAD
[2.0.4]: https://github.com/giabuh/PlacetFlow/compare/v2.0.3...v2.0.4
[2.0.3]: https://github.com/giabuh/PlacetFlow/compare/v2.0.2...v2.0.3
[2.0.2]: https://github.com/giabuh/PlacetFlow/compare/v2.0.1...v2.0.2
[2.0.1]: https://github.com/giabuh/PlacetFlow/compare/v1.1.1...v2.0.1
[1.1.1]: https://github.com/giabuh/PlacetFlow/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/giabuh/PlacetFlow/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/giabuh/PlacetFlow/releases/tag/v1.0.0

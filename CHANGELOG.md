<!-- SPDX-License-Identifier: Apache-2.0 -->
# Changelog

Định dạng theo [Keep a Changelog](https://keepachangelog.com/vi/1.1.0/), đánh số theo [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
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

### Changed
- `002_students.sql` đổi thành `002_silos.sql`; `api.students` là view ghép từ silo Phòng Đào tạo và Phòng CTSV. CSV sinh viên nhập vào `api.dt_sinh_vien`.
- `scripts/deploy-process.sh` tải gói (1 BPMN + các DMN) qua API của ứng dụng bằng tài khoản quản trị quy trình, không gọi thẳng Flowable.
- Bước duyệt, quyền xem việc, thu hồi và tổng hợp vướng mắc không còn gắn cứng với `ctsv`: bước duyệt là `userTask` có trường `decision`, nhóm lấy từ `candidateGroups`.
- Tab "Giấy tờ" đổi thành "Văn bản".
- Giao diện mới: thanh bên và thanh trên cùng, bảng có tìm kiếm và phân trang (thành khối xếp dọc trên điện thoại), hộp thoại thu hồi, thông báo ngắn sau mỗi thao tác; dựng trên token Tailwind v4 và component dùng chung. Nút "Làm mới" tải lại cả màn hình đang mở. Font giao diện Inter, không tải từ máy chủ ngoài.

### Removed
- Hàm luật SQL `api.check_eligibility` (thay bằng bảng DMN `xac-nhan-sinh-vien.dieu-kien.dmn`) và cột bí danh `student_id` của `api.document_list`.
- Luồng "Đề nghị mua sắm" và mọi thứ chỉ phục vụ luồng này: quy trình `de-nghi-mua-sam` và `dang-ky-cong-tac`, bảng `api.budgets`, worker thẩm định `ai-review`, client `dxos-agent` và `AGENT_CLIENT_SECRET`, vai trò `truong-phong`/`ke-toan` và các tài khoản thử tương ứng (vai trò `nhan-vien` được thêm lại cho quy trình "Duyệt tờ trình").

### Security
- `/workflow` và `/workflow-jobs` chỉ nhận token của dịch vụ nền tảng `dxos-bff`; người dùng không gọi thẳng Flowable được.

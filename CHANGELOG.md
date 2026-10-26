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

### Removed
- Luồng "Đề nghị mua sắm" và mọi thứ chỉ phục vụ luồng này: quy trình `de-nghi-mua-sam` và `dang-ky-cong-tac`, bảng `api.budgets`, worker thẩm định `ai-review`, client `dxos-agent` và `AGENT_CLIENT_SECRET`, vai trò `nhan-vien`/`truong-phong`/`ke-toan` và các tài khoản thử tương ứng. Sản phẩm chỉ còn "Giấy xác nhận sinh viên".

### Security
- `/workflow` và `/workflow-jobs` chỉ nhận token của dịch vụ nền tảng `dxos-bff`; người dùng không gọi thẳng Flowable được.

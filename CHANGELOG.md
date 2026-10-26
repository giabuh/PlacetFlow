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

### Removed
- Luồng "Đề nghị mua sắm" và mọi thứ chỉ phục vụ luồng này: quy trình `de-nghi-mua-sam` và `dang-ky-cong-tac`, bảng `api.budgets`, worker thẩm định `ai-review`, client `dxos-agent` và `AGENT_CLIENT_SECRET`, vai trò `nhan-vien`/`truong-phong`/`ke-toan` và các tài khoản thử tương ứng. Sản phẩm chỉ còn "Giấy xác nhận sinh viên".

### Security
- `/workflow` và `/workflow-jobs` chỉ nhận token của dịch vụ nền tảng `dxos-bff`; người dùng không gọi thẳng Flowable được.

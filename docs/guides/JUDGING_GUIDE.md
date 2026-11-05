<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hướng dẫn Chấm thi & Trình diễn Sản phẩm (Dành cho Ban giám khảo)

Tài liệu phục vụ Ban giám khảo Hội đồng Chấm thi Olympic Tin học Sinh viên Việt Nam (OLP) 2026 - Khối Phần mềm Nguồn mở.

---

## 1. Tổng quan Dự án
- **Tên dự án:** DX-OS Open-Core (Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở).
- **Chủ đề OLP 2026:** Xây dựng hệ điều hành doanh nghiệp số (DX-OS).
- **Giấy phép:** Apache-2.0 (OSI-approved).
- **Kiến trúc:**
  - **Tầng 1 (Core Platform):** Keycloak (SSO/IAM), Apache APISIX (API Gateway), PostgreSQL + PostgREST (Dữ liệu & Auto API), SeaweedFS (S3 Blob Storage), Flowable Engine (Động cơ BPMN/DMN).
  - **Tầng 2 (Ứng dụng quy trình):** vẽ, chạy và duyệt quy trình nội bộ trên giao diện web; văn bản PDF có mã QR kiểm chứng, sổ ghi nối chuỗi băm, AI sàng lọc chịu quản trị. Bản demo cài sẵn bộ quy trình của một trường đại học làm ví dụ.

---

## 2. Yêu cầu Môi trường
- **Hệ điều hành:** Linux (Ubuntu 22.04+ khuyến nghị) hoặc macOS / Windows (WSL2).
- **Công cụ:**
  - `docker` (phiên bản 24+) và `docker compose` (v2+).
  - `bash`, `curl`, `jq`.
  - Bộ nhớ RAM tối thiểu: 4 GB (khuyến nghị 8 GB).

---

## 3. Khởi chạy 1 Lệnh (Quick Start)
Thực thi các lệnh sau tại thư mục gốc của repository:

```bash
# 1. Khởi tạo cấu hình môi trường và sinh mật khẩu ngẫu nhiên
./scripts/init-env.sh

# 2. Khởi chạy toàn bộ nền tảng Tầng 1 và Ứng dụng Tầng 2
docker compose up -d --wait

# 3. Kiểm tra trạng thái hoạt động của các dịch vụ lõi (smoke test)
./scripts/smoke.sh
```

Hệ thống sẽ sẵn sàng phục vụ tại:
- **Điểm vào duy nhất (Ứng dụng Web, Cổng API APISIX & Đăng nhập Keycloak `/auth`):** [http://localhost:9080](http://localhost:9080)
- **Trang quản trị Keycloak (chỉ mở được trên máy chủ):** [http://127.0.0.1:8081/auth/admin](http://127.0.0.1:8081/auth/admin)

---

## 4. Kịch bản Trình diễn & Chấm thi (Showcase Scenario)

### Bước 1: Sinh viên nộp yêu cầu cấp Giấy xác nhận
1. Truy cập [http://localhost:9080](http://localhost:9080).
2. Đăng nhập bằng tài khoản Sinh viên:
   - **Tài khoản:** `2280600001`
   - **Mật khẩu:** Xem biến `DEMO_USER_PASSWORD` trong file `.env` (hoặc mật khẩu mặc định cấu hình).
3. Vào **Tạo đề nghị**, chọn **Giấy xác nhận sinh viên**, chọn loại giấy (ví dụ *Vay vốn ngân hàng chính sách xã hội*) và nhập mục đích, hoặc mô tả bằng lời rồi bấm **Điền giúp**.
4. Bấm **Kiểm tra trước khi gửi**, rồi **Gửi đề nghị**. Mở hồ sơ ở **Đề nghị của tôi** để theo dõi các bước: đã qua, đang chờ ai, bước còn lại.

### Bước 2: AI sàng lọc và Cán bộ CTSV phê duyệt
1. Đăng xuất và đăng nhập bằng tài khoản Cán bộ CTSV (`canbo.ctsv`).
2. Vào mục **Hộp việc**, mở hồ sơ vừa gửi:
   - dữ liệu tra từ Phòng Đào tạo và Phòng CTSV (tình trạng học tập, lượt giấy đã cấp);
   - kết quả luật điều kiện (bảng DMN);
   - nhãn AI và lý do. AI chỉ nâng mức cảnh báo, không tự duyệt hay từ chối.
3. Chọn **Duyệt**, ghi ý kiến nếu cần, bấm **Xác nhận**. Hệ thống cấp giấy ngay sau bước duyệt.

### Bước 3: Kiểm chứng Giấy tờ có mã QR công khai
1. Đăng nhập lại `2280600001`, vào **Văn bản**, bấm **Tải PDF**: giấy xác nhận có mã QR và mốc sổ ghi. Giấy chưa có chữ ký số ([LIMITATIONS.md](../LIMITATIONS.md)).
2. Dùng camera điện thoại hoặc mở trang kiểm chứng công khai tại:
   `http://localhost:9080/v/<mã-giấy>`
3. Quét mã QR hoặc tải tệp PDF lên:
   - Hệ thống đối chiếu mã băm SHA-256 trên sổ cái liên hoàn (append-only ledger).
   - Hiển thị kết quả: **Hợp lệ**, thời điểm cấp và trạng thái giấy tờ.

Kịch bản đầy đủ 15 phút (thêm khung vẽ quy trình doanh nghiệp, thu hồi, phát hiện sửa sổ ghi): [DEMO_SCRIPT.md](../DEMO_SCRIPT.md).

---

## 5. Chạy Bộ Kiểm thử Tự động (Automated Verification)
Để kiểm tra độ tin cậy và sự tuân thủ kỹ thuật của dự án:

```bash
# Chạy kiểm thử đơn vị và tích hợp (Unit & Integration tests)
npm --prefix app test

# Chạy kiểm thử tính hợp lệ của cơ sở dữ liệu và sổ cái SQL
./scripts/test-sql.sh

# Chạy kiểm thử toàn trình End-to-End
./scripts/e2e.sh
```

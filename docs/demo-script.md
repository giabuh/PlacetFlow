<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kịch bản Thuyết trình & Demo 10 Phút (OLP PMNM 2026)

Tài liệu này là kịch bản bấm giờ chuẩn 10 phút giúp đội trình bày trọn vẹn giá trị cốt lõi của **DX-OS Open-Core (CORE-DX)** trước Ban Giám khảo: từ nền tảng Tầng 1 Headless Zero-Trust, luồng xử lý đa quy trình kết hợp Luật DMN + AI Sàng lọc Nội bộ, Văn bản PDF/QR có Mốc sổ ghi chống sửa CSDL, cho tới Trình thiết kế quy trình 6 bước không cần viết code và chế độ triển khai sạch (`--sach`) cho mọi tổ chức.

---

## Chuẩn bị Trước Giờ Lên Sân khấu (3 phút trước khi gọi tên)

1. Mở sẵn terminal tại thư mục dự án, đặt lại dữ liệu demo sạch (giữ `.env` và mô hình AI) hoặc khởi động và kiểm tra sức khỏe hạ tầng:
   ```bash
   ./scripts/reset-demo.sh --yes   # đặt lại dữ liệu demo về như mới cài, giữ model AI (hoặc ./scripts/up.sh nếu chỉ cần bật)
   ./scripts/smoke.sh
   ```
2. Lấy mật khẩu demo để dán nhanh:
   ```bash
   grep DEMO_USER_PASSWORD .env
   ```
3. Mở sẵn 3 cửa sổ trình duyệt tại `http://localhost:9080` (dùng chế độ Ẩn danh hoặc 3 profile khác nhau):
   - **Cửa sổ 1 (Người gửi):** Đăng nhập sẵn `2280600001` (Sinh viên Nguyễn Văn An).
   - **Cửa sổ 2 (Cán bộ duyệt & Thiết kế quy trình):** Đăng nhập sẵn `qt.quytrinh` (Lê Minh Châu — có cả quyền `ctsv` và `quan-tri-quy-trinh`).
   - **Cửa sổ 3 (Quản trị hệ thống / Ban Giám đốc):** Đăng nhập sẵn `admin` (hoặc `qt.hethong` / `bgd.hieutruong`).

---

## Phút 0:00 – 1:30 | Mở đầu: Bài toán & Kiến trúc 2 Tầng Zero-Trust

- **Thông điệp chính:**
  - Các đơn vị (trường học, bệnh viện, doanh nghiệp SME) thường có hàng chục thủ tục nội bộ nhưng dữ liệu bị chia cắt theo từng phòng ban, hoặc phải viết phần mềm riêng cho từng thủ tục.
  - **CORE-DX** tách bạch **Tầng 1 Headless Zero-Trust** (Keycloak 26, APISIX 3.11, PostgreSQL 17 + PostgREST 12 RLS, SeaweedFS S3, Flowable 7.1) và **Tầng 2 Đa quy trình**: *Một gói BPMN 2.0 + DMN 1.3 chính là một dịch vụ số hoàn chỉnh*.
- **Thao tác trên màn hình:**
  - Chiếu sơ đồ kiến trúc `docs/design/so-do-kien-truc-dxos.png`.
  - Chạy `./scripts/smoke.sh` trên terminal (mất 3 giây): chỉ cho giám khảo thấy APISIX chặn thẳng yêu cầu không token (`401`), chặn token người dùng gọi trực tiếp vào `/workflow` (`403`) và chống cả token giả mạo `azp="dxos-bff"`.

---

## Phút 1:30 – 4:30 | Kịch bản 1: Điền nháp AI, Sàng lọc Hồ sơ & Cấp Văn bản QR Có Mốc Sổ Ghi

- **Bước 1 (Cửa sổ 1 — Sinh viên `2280600001`):**
  - Vào **Tạo đề nghị** → chọn **Giấy xác nhận sinh viên**.
  - Gõ vào ô **Trợ lý AI điền giúp**: *"Em cần xin giấy xác nhận sinh viên để làm thủ tục vay vốn ngân hàng chính sách tại địa phương"*.
  - Bấm **Điền vào biểu mẫu** → AI tự chọn loại giấy *Vay vốn tín dụng sinh viên* và điền lý do.
  - Bấm **Kiểm tra trước khi gửi** (`preflight`) → Gửi đề nghị. Mở màn **Theo dõi tiến độ** để thấy sơ đồ quy trình tự động chạy qua bước *Tra cứu dữ liệu* → *Kiểm tra điều kiện (DMN)* → *AI sàng lọc*.
- **Bước 2 (Cửa sổ 2 — Cán bộ `qt.quytrinh`):**
  - Mở **Hộp việc**: chỉ cho giám khảo thấy cán bộ nhận được **Dữ liệu liên thông từ Phòng Đào tạo & Phòng CTSV** (tình trạng học tập, hạn mức giấy đã cấp), **Kết quả luật DMN** (*Đủ điều kiện*) và **Nhãn AI sàng lọc** (*Hợp lệ* — kèm nguyên tắc: *AI chỉ nâng mức cảnh báo, tuyệt đối không tự duyệt hay từ chối*).
  - Bấm **Duyệt** → Hệ thống tự động sinh văn bản **PDF A4 tiếng Việt** có đóng dấu mã **QR** và ghi vào sổ ghi chuỗi băm SHA-256 (`api.document_events`).
- **Bước 3 (Kiểm chứng công khai & Chống sửa sổ ghi — Điểm ăn tiền ADR 0008):**
  - Mở trang kiểm chứng công khai `/v/<id>` (không cần đăng nhập): chỉ lộ tên viết tắt `Nguyễn V. A.` và 4 số cuối MSSV `0001`. Kéo-thả tệp PDF vừa tải vào ô kiểm tra → báo **Tệp PDF khớp mã băm SHA-256** và **Mốc sổ ghi hợp lệ**.
  - *(Nếu giám khảo hỏi "Nếu DBA vào PostgreSQL tắt trigger sửa CSDL thì sao?"):* Chạy `./scripts/demo-sua-so.sh` để chứng minh **Mốc sổ ghi (`<seq>.<hash32>`)** in trên mã QR giấy phát hiện ngay lập tức hành vi sửa lịch sử và计算 lại chuỗi băm!

---

## Phút 4:30 – 7:30 | Kịch bản 2: Trình Thiết kế Quy trình 6 Bước (No-Code + AI Gợi ý + Chạy thử DMN)

- **Thao tác tại Cửa sổ 2 (`qt.quytrinh`):**
  - Vào **Quản lý quy trình** → bấm **Thiết kế quy trình mới** (`Designer.vue`).
  - Bấm **Trợ lý AI gợi ý quy trình**, nhập mô tả tiếng Việt: *"Quy trình đề nghị mua sắm thiết bị dưới 20 triệu do Trưởng phòng duyệt, từ 20 triệu trở lên chuyển Ban Giám đốc duyệt"*.
  - Đi qua **6 bước trực quan**:
    1. **Thông tin chung** (Tên, đơn vị phụ trách, nhóm được gửi).
    2. **Biểu mẫu người gửi** (Tự động sinh các trường biểu mẫu).
    3. **Nguồn dữ liệu & Luật từ chối sớm (DMN)** (Chọn nguồn tra cứu liên thông phòng ban).
    4. **Sàng lọc AI** (Khai báo tiêu chí để AI kiểm tra hồ sơ/tệp PDF).
    5. **Các bước duyệt & Điều kiện chuyển cấp** (Sơ đồ quy trình tự vẽ trực tiếp bằng `FlowDiagram.vue` ngay khi chỉnh!).
    6. **Văn bản đầu ra & Chạy thử (Dry-run)**: Nhập thử số tiền `25.000.000` ngay trên trình duyệt để xem luồng duyệt tự rẽ nhánh sang *Ban Giám đốc*, sau đó bấm **Triển khai quy trình** — quy trình mới hoạt động ngay lập tức mà không cần viết 1 dòng code!

---

## Phút 7:30 – 10:00 | Kịch bản 3: Quản trị Tổ chức & Chế độ Triển khai Sạch (`--sach`) cho Mọi Đơn vị

- **Thao tác tại Cửa sổ 3 (`qt.hethong` / `bgd.hieutruong`):**
  - Mở trang **Trạng thái hệ thống (`SystemStatus.vue`, `#/he-thong`)**: chỉ cho giám khảo thấy 6 dịch vụ lõi (Định danh Keycloak, Cổng API APISIX, Dữ liệu PostgreSQL + PostgREST, Quy trình Flowable, Lưu trữ tệp SeaweedFS, AI) đều báo **Hoạt động** kèm thời gian phản hồi thực tế tính bằng mili-giây.
  - Mở các màn hình **Đơn vị (`Units.vue`)**, **Vai trò (`Roles.vue`)**, **Người dùng (`Users.vue`)**: tạo mới một phòng ban, gán người duyệt đại diện và tạo tài khoản đồng bộ trực tiếp giữa Keycloak và PostgreSQL qua tuyến `/identity` được bảo vệ bởi APISIX.
  - Mở màn hình **Cài đặt (`Settings.vue`)**: đổi tên tổ chức sang một Doanh nghiệp/Cơ quan và đổi từ điển thuật ngữ (*đề nghị → phiếu yêu cầu*, *phòng ban → bộ phận*) — toàn bộ giao diện cập nhật tức thì nhờ cơ chế `useTerms()`.
  - Kết luận: Cùng một lõi **CORE-DX**, chạy `./scripts/init-env.sh --sach` là bất kỳ trường đại học, sở ngành hay doanh nghiệp SME nào cũng có ngay hệ điều hành chuyển đổi số nội bộ an toàn, minh bạch và mở rộng không giới hạn.

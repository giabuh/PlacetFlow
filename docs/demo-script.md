<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kịch bản Thuyết trình & Demo 10 Phút (OLP PMNM 2026)

Tài liệu này là kịch bản bấm giờ chuẩn 10 phút giúp đội trình bày trọn vẹn giá trị cốt lõi của **DX-OS Open-Core (CORE-DX)** trước Ban Giám khảo: từ nền tảng Tầng 1 Headless Zero-Trust, luồng xử lý đa quy trình kết hợp Luật DMN + AI Sàng lọc Nội bộ, Văn bản PDF/QR có Mốc sổ ghi chống sửa CSDL, cho tới khung vẽ quy trình trực quan không cần viết code và chế độ triển khai sạch (`--sach`) cho mọi tổ chức.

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
   - **Cửa sổ 2 (Cán bộ duyệt & Vẽ quy trình):** Đăng nhập sẵn `qt.quytrinh` (Lê Minh Châu — có cả quyền `ctsv` và `quan-tri-quy-trinh`).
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

## Phút 4:30 – 7:30 | Kịch bản 2: Khung vẽ Quy trình (No-Code + AI vẽ giúp + Chạy thử + Triển khai)

- **Thao tác tại Cửa sổ 2 (`qt.quytrinh`):**
  1. **Tổ chức đã sẵn sàng chưa?** Vào **Quản lý quy trình** → **Tạo quy trình**. Khung vẽ trống hiện thẻ bắt đầu và thẻ **Tổ chức đã sẵn sàng chưa?** với các dòng ✓ và ⚠ (đơn vị, trưởng đơn vị, người dùng, vai trò có người giữ).
  2. **AI vẽ.** Ở ô **✦ Mô tả bằng lời, AI vẽ giúp** nhập: *"Quy trình đề nghị mua sắm thiết bị dưới 20 triệu do Trưởng phòng duyệt, từ 20 triệu trở lên chuyển Ban Giám đốc duyệt"*, bấm **Vẽ giúp tôi**. Các khối hiện lên từng khối một; chỗ trợ lý muốn nhắc hiện huy hiệu tím và thẻ **Trợ lý ghi chú**.
  3. **Sửa lỗi và cảnh báo.** Thanh dưới ghi `⚠ n lỗi` (ví dụ chưa chọn ai được gửi, vì trợ lý không tự chọn: chọn nhóm có cả tài khoản của Cửa sổ 1). Bấm vào để mở **Lỗi và cảnh báo**, nhảy tới khối, dùng nút sửa nhanh hoặc tự sửa ở ngăn bên phải. Mở **Bản đồ dữ liệu** để chỉ biến `soTien` đi từ khối nào tới khối nào. Khi hết lỗi, nút ghi **Sẵn sàng triển khai**.
  4. **Chạy thử.** Bấm **▶ Chạy thử**, nhập số tiền `25.000.000`: chấm sáng chạy qua đường rẽ nhánh sang *Ban Giám đốc*, chỗ rẽ nhánh nêu lý do so sánh; bấm **Từng bước** để đi chậm. Nhập `15.000.000` để thấy nhánh còn lại.
  5. **Triển khai.** Bấm **Triển khai bản mới**: quy trình hoạt động ngay mà không cần viết một dòng code.
  6. **Một hồ sơ chạy thật.** Sang **Cửa sổ 1**, vào **Tạo đề nghị**, chọn quy trình vừa triển khai, gửi với số tiền `25.000.000`; ở **Cửa sổ 3** đăng nhập `bgd.hieutruong` thấy việc trong **Hộp việc**.

- **Kịch bản phụ: nạp gói có sẵn trên bản `--sach`** (sau `./scripts/init-env.sh --sach "<Tên đơn vị>"` và `docker compose up -d --wait`):
  1. Đăng nhập `quan.tri`, **Quản lý quy trình** → **Tạo quy trình**, thẻ **Tổ chức đã sẵn sàng chưa?** báo ⚠ vì tổ chức còn trống: bấm vào dòng đó để sang **Đơn vị** và **Người dùng** thêm dữ liệu.
  2. Quay lại khung vẽ, bấm **⇧ Nạp gói có sẵn** (hoặc **⇅ Nạp / Xuất**), thả `app/examples/de-nghi-chung/de-nghi-chung.bpmn20.xml` cùng `de-nghi-chung.dieu-kien.dmn`.
  3. Tham chiếu chưa khớp (vai trò hay nguồn dữ liệu không có trong tổ chức) hiện chấm "?" đỏ: chọn giá trị thay thế trong hộp thoại, rồi mở lên khung vẽ.
  4. **▶ Chạy thử**, **Triển khai bản mới**, rồi gửi một đề nghị để thấy nó chạy. **Xuất gói** tải lại gói `.zip` của quy trình vừa triển khai.

---

## Phút 7:30 – 10:00 | Kịch bản 3: Quản trị Tổ chức & Chế độ Triển khai Sạch (`--sach`) cho Mọi Đơn vị

- **Thao tác tại Cửa sổ 3 (`qt.hethong` / `bgd.hieutruong`):**
  - Mở trang **Trạng thái hệ thống (`SystemStatus.vue`, `#/he-thong`)**: chỉ cho giám khảo thấy 6 dịch vụ lõi (Định danh Keycloak, Cổng API APISIX, Dữ liệu PostgreSQL + PostgREST, Quy trình Flowable, Lưu trữ tệp SeaweedFS, AI) đều báo **Hoạt động** kèm thời gian phản hồi thực tế tính bằng mili-giây.
  - Mở các màn hình **Đơn vị (`Units.vue`)**, **Vai trò (`Roles.vue`)**, **Người dùng (`Users.vue`)**: tạo mới một phòng ban, gán người duyệt đại diện và tạo tài khoản đồng bộ trực tiếp giữa Keycloak và PostgreSQL qua tuyến `/identity` được bảo vệ bởi APISIX.
  - Mở màn hình **Cài đặt (`Settings.vue`)**: đổi tên tổ chức sang một Doanh nghiệp/Cơ quan và đổi từ điển thuật ngữ (*đề nghị → phiếu yêu cầu*, *phòng ban → bộ phận*) — toàn bộ giao diện cập nhật tức thì nhờ cơ chế `useTerms()`.
  - Kết luận: Cùng một lõi **CORE-DX**, chạy `./scripts/init-env.sh --sach` là bất kỳ trường đại học, sở ngành hay doanh nghiệp SME nào cũng có ngay hệ điều hành chuyển đổi số nội bộ an toàn, minh bạch và mở rộng không giới hạn.

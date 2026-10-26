<!-- SPDX-License-Identifier: Apache-2.0 -->
# Đóng góp

Cảm ơn bạn đã quan tâm. Dự án là bài dự thi OLP Phần mềm Nguồn mở 2026, giấy phép Apache-2.0; mọi đóng góp được nhận theo cùng giấy phép đó.

## Bắt đầu

```bash
./scripts/init-env.sh && docker compose up -d     # dựng toàn bộ hệ thống
cd app && npm install && npm test                 # unit test của Tầng 2
```

Đọc [docs/architecture.md](docs/architecture.md) trước để biết việc nào thuộc Tầng 1 (`docker-compose.yml`, `platform/`) và việc nào thuộc Tầng 2 (`app/`). **Logic riêng của Phòng CTSV không được đưa vào Tầng 1.** Muốn thêm một dịch vụ mới cho CTSV, xem [hướng dẫn thêm quy trình](docs/guides/them-quy-trinh.md): thường chỉ cần một file BPMN và một hàm SQL.

Việc phù hợp cho người mới có nhãn `good first issue` ở mục Issues: thêm quy trình mẫu, bổ sung ca vào bộ đánh giá `app/eval/`, sửa tài liệu, thêm kiểm thử.

## Quy ước

- **Định danh** (biến, hàm, bảng, cột, id BPMN) viết bằng tiếng Anh; **nội dung hiển thị** cho người dùng và tài liệu viết bằng tiếng Việt, văn phong trang trọng, ngắn gọn.
- **Giấy phép:** mỗi tệp mới có dòng SPDX-License-Identifier với giá trị `Apache-2.0` ở đầu (chú thích HTML trong `.md`, `#` trong `.yml`/`.sh`, `--` trong `.sql`, `//` trong `.js`). Tệp JSON, CSV khai báo trong `REUSE.toml`. Kiểm tra bằng `pipx run reuse lint`. Thành phần mới phải có giấy phép được OSI phê duyệt; không đưa mã nguồn của dự án khác vào kho.
- **Kiểu mã:** JavaScript ESM (Node 22), thụt lề 2 khoảng trắng, không dấu chấm phẩy, nháy đơn. Ưu tiên tạo đối tượng mới thay vì sửa tại chỗ. Hàm ngắn, xử lý lỗi rõ ràng, kiểm tra dữ liệu ở biên hệ thống.
- **SQL:** migration trong `app/sql/NNN_*.sql` phải chạy lại được nhiều lần và kết thúc bằng `NOTIFY pgrst, 'reload schema';`. Kiểm thử SQL đặt ở `app/sql/tests/`.
- **Ràng buộc sản phẩm:** AI chỉ nâng mức cảnh báo, không bao giờ tự duyệt hay từ chối; trang kiểm chứng công khai chỉ lộ họ tên viết tắt và 4 số cuối MSSV. Thay đổi làm trái hai điều này sẽ không được nhận.
- Không commit `.env`, bí mật hay dữ liệu thật của sinh viên.

## Kiểm thử trước khi gửi

| Lệnh | Khi nào |
|---|---|
| `cd app && npm test` | Luôn luôn |
| `pipx run reuse lint` | Luôn luôn |
| `./scripts/test-sql.sh` | Có đổi `app/sql/` (cần hệ thống đang chạy) |
| `./scripts/smoke.sh` | Có đổi Tầng 1 |
| `./scripts/e2e.sh` | Có đổi BFF, BPMN hoặc luồng cấp giấy (cần model AI, mất vài phút) |
| `./scripts/eval-screening.sh screening-holdout.json` | Có đổi prompt hoặc bước sàng lọc; không dùng bộ đối chứng để chỉnh prompt |

CI trên GitHub chạy unit test, `reuse lint`, và smoke Tầng 1 cùng kiểm thử SQL; CI không có GPU nên không chạy e2e và bộ đánh giá.

## Gửi thay đổi

1. Mở issue trước cho thay đổi lớn để thống nhất hướng.
2. Tạo nhánh từ `main`, mỗi commit một việc, thông điệp dạng `<loại>: <mô tả>` với loại là `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `ci`.
3. Mở pull request nêu: thay đổi gì, vì sao, đã chạy kiểm thử nào. Thay đổi hành vi cần kèm kiểm thử; thay đổi kiến trúc cần cập nhật `docs/` và thêm ADR nếu là lựa chọn công nghệ.
4. Cập nhật mục `[Unreleased]` trong [CHANGELOG.md](CHANGELOG.md) khi thay đổi người dùng thấy được.

## Báo lỗi, đề xuất

Dùng mẫu trong mục Issues. Lỗ hổng bảo mật: không đăng công khai, hãy dùng "Report a vulnerability" ở tab Security của kho mã (báo riêng tư).

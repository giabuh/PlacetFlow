# Tạo tiện ích có nhiều thao tác

Dùng Node.js từ 22.18 và chạy các lệnh sau ở thư mục gốc của PlacetFlow. Chọn một đường dẫn chưa tồn tại. Bộ tạo mẫu sẽ từ chối ghi đè.

```bash
node scripts/plugin-sdk.mts ../asset-calendar
node --test ../asset-calendar/logic.test.mts
node scripts/plugin-kiem.mts ../asset-calendar/plugin.json
node scripts/plugin-thu.mts ../asset-calendar/plugin.json --port 0 --operation nextDate --config interval=1 --input '{"lastDate":"2028-02-28"}'
node scripts/plugin-thu.mts ../asset-calendar/plugin.json --port 0 --operation classify --input '{"deadline":"2028-02-29","asOf":"2028-02-29"}'
```

Thư mục mới chạy độc lập bằng thư viện chuẩn của Node. Hai lệnh cuối khởi động máy chủ thử trên máy của bạn, cấp thông tin đăng nhập giả và kiểm tra phản hồi bằng cùng bộ kiểm tra với máy chủ chính. Chỉ chạy mã bạn đã xem xét. Công cụ thử chạy tiến trình với quyền của người dùng hiện tại.

## Nối hai thao tác trên khung vẽ

1. Chọn **Tính ngày bảo trì**, gắn cột ngày bảo trì gần nhất vào `lastDate` và nhập chu kỳ theo ngày. Ngày 28/02/2028 cộng một ngày trả về `deadline` bằng `2028-02-29`.
2. Nối cổng **Đã tính** với **Kiểm tra hạn bảo trì**. Gắn kết quả `deadline` vào cột đầu vào cùng tên và chọn ngày kiểm tra `asOf`. Dùng ngày theo định dạng YYYY-MM-DD.
3. Nối **Đã đến hạn** với bước xử lý và **Chưa đến hạn** với bước kết thúc. Số ngày còn lại bằng 0 vào đúng hạn, âm khi trễ hạn. Thử cả hai nhánh. Mô phỏng dùng ví dụ `tryResult` trong bản kê khai. Công cụ thử ở trên chạy mã thật.

## Thay bằng nghiệp vụ riêng

Đổi mã, tên, phiên bản và danh sách thao tác trong `plugin.json`. Mỗi thao tác cần mô tả cấu hình, dữ liệu đọc, dữ liệu ghi, cổng ra và ví dụ. Đối chiếu [schema 2](../schema/plugin-v2.schema.json) và [giao thức nhận việc](../schema/plugin-api.openapi.yaml). Viết hàm xử lý trong `logic.mts` và cập nhật `logic.test.mts`. Giữ khớp phiên bản đầy đủ giữa bản kê khai và hàm xử lý. Thiếu phiên bản hoặc gặp thao tác lạ phải báo lỗi. Chỉ trả về cổng đã khai báo cùng đúng các giá trị đã cam kết. Không ghi dữ liệu đầu vào, khóa hoặc mật khẩu vào lỗi.

Mẫu tính toán không có tác dụng phụ. Với thao tác gọi dịch vụ khác, lưu mã tác vụ và kết quả ở nơi bền vững, đối soát khi mất phản hồi trước khi gửi lại. Danh sách `egress` khai báo nhu cầu kết nối. Đơn vị vận hành phải giới hạn mạng của tiến trình thực tế.

## Cài tại đơn vị

Gửi bản kê khai để xét duyệt trên Hub kèm địa chỉ mã nguồn hoặc ảnh container do bạn phát hành. Quản trị viên cài bản kê khai và cấp thông tin riêng cho tiến trình theo [hướng dẫn vận hành](VIET_PLUGIN.md). Cấp `PLACETFLOW_URL`, `KEYCLOAK_TOKEN_URL`, `PLUGIN_CLIENT_ID` và `PLUGIN_CLIENT_SECRET` qua môi trường vận hành rồi chạy `node main.mts` trong thư mục đã tạo. Không đưa bí mật vào Hub. Xác minh tiến trình nhận được việc trước khi xuất bản cho nhân viên.

Bộ thử của dự án gồm `node --test scripts/sdk.test.mts` và `bash docs/product-rediscovery/proof/sdk.sh`. Bộ thử này không đăng tiện ích lên Hub hay xác minh nhà cung cấp danh tính thật.

Khi nhận việc, tiến trình do SDK tạo gửi phiên bản từ bản kê khai qua tiêu đề HTTP `X-PlacetFlow-Version`. Trước khi cài gói có thao tác schema 2, máy chủ cần nhận một lần hỏi việc thành công với phiên bản khớp trong 90 giây gần nhất. Sau khi khởi động lại máy chủ hoặc thay bản cài, hãy chờ tiến trình hỏi việc lại. Thông tin này do tiến trình tự khai báo và không chứng minh nguồn gốc của mã.

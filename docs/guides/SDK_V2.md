<!-- SPDX-License-Identifier: Apache-2.0 -->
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

## Nối hai thao tác trong trình soạn quy trình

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

# Đóng gói ứng dụng và mẫu trang

Một ứng dụng là quy trình cùng các trang của nó, chia sẻ bằng một tệp `application.json`. Một mẫu trang là bố cục các khối, chia sẻ bằng `resource.json`. Cả hai chỉ là dữ liệu: không chứa mã chạy, mật khẩu, địa chỉ dịch vụ hay mã nội bộ của nơi tạo.

Ví dụ đầy đủ nằm ở [docs/examples/nghi-phep](../examples/nghi-phep/): ứng dụng Nghỉ phép có hai bước, một trang duyệt đã chỉnh, một trang danh sách riêng và một mẫu trang dùng được với ứng dụng đó.

## Tạo gói

Cách nhanh nhất là dựng ứng dụng trong trình soạn quy trình, mở **⋯ › Nhập và xuất** rồi bấm **Xuất gói ứng dụng**. Để viết tay, chép thư mục ví dụ ra ngoài rồi sửa. Khai báo `$schema` không được nhận trong tệp, nên hãy gắn schema trong trình soạn thảo: [application-v3.schema.json](../schema/application-v3.schema.json) cho ứng dụng và [page-layout.schema.json](../schema/page-layout.schema.json) cho mẫu trang.

| Phần của `application.json` | Nội dung |
| --- | --- |
| `id`, `version`, `name`, `description` | Mã viết thường nối bằng gạch ngang, phiên bản ba số, tên và mô tả |
| `graph` | Quy trình: các bước, trường, nhánh và các trang trong `process.workspace` |
| `slots` | Vị trí nhóm. Mọi chỗ trong `graph` cần một nhóm đều ghi mã vị trí, kèm tên và `use` để người đọc tệp dễ hiểu. Hub và màn hình cài đặt không tin `use`: việc nhóm được làm luôn đọc từ `graph` |
| `registers` | Cấu trúc các sổ ứng dụng dùng, chỉ có cột, không có dòng dữ liệu |
| `requirements` | Tiện ích kèm phiên bản, nguồn dữ liệu kèm cột và quy trình được nút trong trang mở tới |

Từ mã TypeScript, hàm `pack` trong `app/server/studio/package.ts` đổi một quy trình đang dùng thành gói: nhóm, sổ, nguồn dữ liệu và quy trình liên kết được thay bằng vị trí trống.

Mẫu trang chọn `use: "page"` cho cả trang hoặc `use: "blocks"` cho một nhóm khối. Mẫu không nhận biểu mẫu, mã sổ, quy trình liên kết, bộ lọc bước hay quyền xem, vì những thứ đó thuộc về từng ứng dụng. Nút chỉ mở được trang `home`, `create` hoặc `record`.

Trình sửa trang chưa có nút thêm mẫu trang. Hàm `placeLayout` trong `app/server/studio/page-resource.ts` thêm mẫu vào một ứng dụng với mã khối mới và trả về các trường mà quy trình đích không có.

## Kiểm tra

```bash
node scripts/sdk/validate.mts docs/examples/nghi-phep/application.json docs/examples/nghi-phep/resource.json
```

Lệnh chạy trên máy của bạn, không gửi gì đi, và dùng cùng bộ kiểm tra với PlacetFlow và Hub. Tệp đạt được tóm tắt theo trang, nhóm, sổ và tiện ích. Tệp lỗi được liệt kê chỗ cần sửa, kèm tên trang và khối nếu lỗi nằm ở đó. Lỗi cấu trúc được báo trước; sửa xong thì chạy lại để thấy các lỗi còn lại. Mã thoát là 0 khi mọi tệp đạt, 1 khi có tệp cần sửa và 2 khi gọi sai cách.

JSON Schema bắt lỗi tên trường, kiểu và giới hạn ngay khi soạn. Lệnh trên còn kiểm tra những gì schema không diễn đạt được: vị trí nhóm có được khai báo và sử dụng, trang có trỏ tới trường và bước có thật, nội dung có email, số điện thoại, số tài khoản, khóa truy cập hay địa chỉ mạng, và phép so sánh với tài khoản của một người. Khi xuất từ trình soạn quy trình, mã nhóm của tổ chức dùng làm mã lựa chọn được đổi thành mã trung tính, còn mã nằm trong điều kiện hay giá trị ghi cố định thì bị từ chối. Tệp viết tay không được kiểm tra chỗ này, vì tệp không cho biết tổ chức có những nhóm nào. Công cụ không nhận ra tên người trong nhãn, nên hãy đọc lại toàn bộ chữ trước khi chia sẻ.

## Xem trước

Chạy Hub trên máy theo [hướng dẫn của Hub](../../hub/README.md) rồi đăng gói vào đó. Trang chi tiết của ứng dụng hiện sơ đồ, từng trang với các khối, việc mỗi vị trí nhóm được làm, những gì ứng dụng ghi, gửi ra ngoài hoặc xóa, sổ và tiện ích cần có. Trang chi tiết của mẫu trang hiện bố cục các khối.

Để thử ứng dụng thật, bấm **Tạo quy trình**, mở **Mở từ tệp** rồi bấm **Cài từ gói**, trên một máy chủ thử. Chọn `application.json`, chọn nhóm, tạo hoặc chọn sổ rồi mở bản nháp. Chưa có gì được đưa vào sử dụng ở bước này. Bản nháp nằm trong trình duyệt cho tới khi bạn bấm **Lưu**. Phần chưa nối, như nguồn dữ liệu hay tiện ích chưa cài, được liệt kê để làm tiếp trong trình soạn quy trình.

## Đăng lên Hub

1. Mở **Đăng lên**, chọn loại gói quy trình và thả `application.json` hoặc `resource.json`. Mỗi gói chỉ có một tệp này.
2. Nhập mã và phiên bản đúng như trong tệp, chọn từ một đến ba nhãn.
3. Gửi kiểm duyệt. Gói xuất hiện công khai sau khi được duyệt.

## Cập nhật

Sửa tệp, tăng `version`, giữ nguyên `id`, kiểm tra lại rồi đăng như một phiên bản mới. Phiên bản phải cao hơn mọi bản đã duyệt.

Nơi đã cài không tự đổi theo. Cài phiên bản mới tạo một bản nháp riêng, không ghi đè ứng dụng đang chạy, hồ sơ đang mở hay dữ liệu trong sổ. Khi cài lại, chọn sổ đang dùng thay vì tạo sổ mới. Vì vậy hãy thêm cột mới vào cuối danh sách cột của sổ và đừng đổi thứ tự các cột cũ: ứng dụng ghi theo vị trí cột.

## Khi sửa định dạng

Người phát triển PlacetFlow đổi định dạng gói hoặc mẫu trang cần chạy `node scripts/sdk/schema.mts` để ghi lại hai tệp schema. Bộ thử `app/server/studio/__tests__/schema.test.ts` báo lỗi khi schema và bộ kiểm tra không còn khớp.

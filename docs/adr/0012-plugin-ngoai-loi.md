<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0012: Plugin chạy ngoài lõi

Trạng thái: chấp nhận. Sửa đổi ADR [0005](0005-flowable.md): worker của Flowable có thể chạy ở ngoài, nhưng chỉ qua BFF.

## Bối cảnh

Cộng đồng cần thêm khối mới cho khung vẽ (gửi Zalo, đồng bộ kế toán, kiểm mã số thuế, đọc máy vân tay cắm USB) mà không phải tách nhánh mã lõi và không làm yếu những gì lõi cam kết. Trước đây một loại khối nằm cứng ở khoảng 20 chỗ (bảng khối, hình dạng, bộ mã hóa, kiểm tra, chạy thử, kiểm duyệt) và `TOPICS` trong `app/server/workflow/validate.js` là tập cố định, nên người ngoài không thêm được.

Hai ràng buộc cũ vẫn đúng: Flowable chỉ BFF được gọi (ADR 0002, 0005; `/workflow-jobs` của cổng không lọc theo topic và lộ mọi biến của quy trình), và danh sách phần tử và biểu thức được phép của bộ kiểm duyệt BPMN không nới ra.

## Quyết định

- **Plugin là một bản kê khai (`plugin.json`) cộng một dịch vụ tự chạy** (ngôn ngữ nào cũng được, container riêng hoặc máy văn phòng). Lõi đọc bản kê khai để hiện khối; dịch vụ không có mặt trong tiến trình BFF. Bản kê khai theo JSON Schema 2020-12 (`docs/schema/plugin.schema.json`), API theo OpenAPI 3.1 (`docs/schema/plugin-api.openapi.yaml`), `license` là mã SPDX, `version` theo SemVer.
- **BFF làm môi giới.** Plugin không bao giờ gọi Flowable. Nó gọi `/api/plugin/jobs/acquire`, `/complete`, `/fail` của BFF bằng token riêng; BFF lấy việc từ Flowable thay nó, chỉ trao đúng `config` và `inputs` mà khối khai báo, kiểm kết quả theo bản kê khai rồi mới hoàn thành việc. Plugin không thấy mã quy trình, người gửi hay biến nào khác. Môi giới không giữ trạng thái trong bộ nhớ: mỗi lần hoàn thành hay báo lỗi, BFF đọc lại việc từ Flowable và chỉ nhận khi `lockOwner` đúng là `plugin-<id>`.
- **Plugin kéo việc, không bị đẩy.** Chạy được sau NAT (máy văn phòng cắm thiết bị) và cùng mô hình với external worker của Flowable.
- **Mỗi plugin một client Keycloak** `plugin-<id>` (bí mật, chỉ client credentials, không vai trò nào). Token có `azp` bắt đầu bằng `plugin-` chỉ được nhận ở `/api/plugin/*`; `/api/plugin/*` chỉ nhận loại token đó của plugin đang cài và đang bật. Mọi route `/api` khác trả 403 cho token plugin trước khi vào xử lý.
- **Một loại khối chung `plugin` trên khung vẽ**, không phải một loại cho mỗi plugin. Topic là `plugin.<id>.v<phiên bản lớn>`, nên nâng phiên bản lớn là một topic khác và bị chặn khi còn quy trình đang dùng bản cũ. Chỉ topic của plugin đang bật mới qua được bộ kiểm duyệt (`pluginTopics`); biến `pl_` và `plugin_` là tên dành riêng nên biểu mẫu không giả được kết quả plugin.
- **Cài từ trang quản trị**, không phải thư mục cộng một tập lệnh. Gỡ cài đặt chưa có; tắt plugin là đủ.

## Phương án đã cân nhắc

- **Cho plugin gọi thẳng `/workflow-jobs`:** cổng không lọc theo topic và mọi biến quy trình lộ ra; phá ADR 0005.
- **Đẩy việc tới plugin (webhook):** không chạy được sau NAT, và BFF phải giữ địa chỉ và bí mật của từng plugin.
- **Mỗi plugin một loại khối riêng trong mã lõi:** chính là việc phải tránh.
- **JSON-LD cho bản kê khai:** mô tả dữ liệu liên kết, không phải hợp đồng giao tiếp.
- **Plugin chạy trong tiến trình BFF (nạp mã):** mã cộng đồng chạy với quyền của BFF; trái nguyên lý 4c.

## Giấy phép

Không thêm phụ thuộc mới. Plugin mẫu `plugins/mst-check` chỉ dùng thư viện chuẩn Python, giấy phép Apache-2.0.

## Hệ quả

Giữ nguyên:
- Danh sách phần tử và biểu thức được phép của `validatePackage`; plugin không gửi được BPMN hay XML.
- Flowable chỉ BFF được gọi. Hộp đen vẫn chỉ niêm phong quyết định của người. AI không vẽ hay triển khai khối plugin.

Thay đổi:
- ADR 0005: worker không nhất thiết chạy trong BFF; worker ngoài đi qua môi giới của BFF.
- `validatePackage` nhận thêm `pluginTopics`; các đường triển khai truyền tập hiện tại.
- Gói ngành có thể đòi plugin (`plugins: [{ id, minVersion }]` trong `goi.json`) nhưng không bao giờ cài plugin.

Chi phí và rủi ro:
- Tài khoản dịch vụ `placetflow-users` có thêm hai quyền quản trị client (`view-clients`, `manage-clients`) trong `realm-management`, để BFF tạo client `plugin-<id>`. `scripts/setup-plugin.sh` cấp quyền này cho realm đã có từ trước (file realm chỉ nhập một lần) và `scripts/up.sh` gọi nó.
- Cổng APISIX giới hạn đường `/identity` về đúng client `plugin-*`: `GET /clients` chỉ nhận `?clientId=plugin-*`; `POST /clients` bị kiểm thân (`id` bằng `clientId`, tiền tố `plugin-`, các cờ khóa chặt cố định); chỉ `service-account-user` và `client-secret` của client `plugin-*` mới truy cập được. BFF cũng từ chối mọi client không bắt đầu bằng `plugin-`.
- `id` plugin tối đa 29 ký tự, vì client được tạo với `id` bằng `clientId` là `plugin-<id>` và cột `client.id` của Keycloak là varchar(36).
- Client `plugin-<id>` đã có sẵn trong Keycloak mà chưa khóa chặt (công khai, có luồng đăng nhập, không phải client dịch vụ) bị từ chối khi cài; quản trị viên phải sửa hoặc xóa client đó rồi cài lại. Khi client đã có thì cài trả `secret: null` kèm thông báo, và quản trị viên bấm "Cấp lại secret".
- `egress` chỉ là khai báo để quản trị viên đọc; lõi không ép được (xem [LIMITATIONS.md](../LIMITATIONS.md)). Quản trị viên chịu trách nhiệm tin hay không tin một plugin.
- Plugin ngoại tuyến thì việc nằm chờ ở Flowable và hồ sơ hiện đang chờ ở bước đó.

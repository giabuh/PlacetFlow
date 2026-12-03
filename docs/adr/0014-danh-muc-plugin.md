<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0014: Danh mục plugin có chữ ký

Trạng thái: chấp nhận. Bổ sung ADR [0012](0012-plugin-ngoai-loi.md): cách tìm, cài và gỡ plugin; cơ chế môi giới việc không đổi.

## Bối cảnh

ADR 0012 cho cài plugin bằng cách dán `plugin.json`. Cộng đồng cần một nơi phát hành mà quản trị viên tin được: biết ai đã ký, bản nào bị thu hồi, và cài được cả khi máy không ra Internet. BFF không được chạy container (không giữ quyền Docker), và danh mục là mã do người ngoài viết, nên không được tin chỉ vì lấy về được qua https.

## Quyết định

- **Danh mục là thư mục tĩnh**: `index.json` (schema 1, tối đa 1 MB, 500 plugin, 500 mục thu hồi) liệt kê từng `(id, version)` kèm sha256 của `plugin.json`; `index.json.sig` là một dòng `<keyId> <chữ ký Ed25519 base64>`. Nơi lưu là git hoặc máy chủ tĩnh bất kỳ; công cụ `scripts/plugin-ky.mts` (`keygen`, `build`, `sign`, `bundle`).
- **Tin theo khóa, không theo địa chỉ.** `PLUGIN_TRUSTED_KEYS` liệt kê khóa công khai được tin; danh mục ký bằng khóa khác bị từ chối. `PLUGIN_CATALOGS` liệt kê địa chỉ; trống thì không có danh mục trực tuyến. `catalog/` trong repo là danh mục chính thức, `init-env.sh` thêm khóa của nó vào `.env` mới.
- **Chống lùi và hết hạn.** `index.json` có `generatedAt` và `expires`; bản cũ hơn bản đã lưu hoặc đã hết hạn bị từ chối. Bản kê khai lấy về phải khớp sha256 trong index, tối đa 64 KB.
- **Lấy về có hàng rào.** Chỉ https (http cho tên máy trong `PLUGIN_CATALOG_HTTP_HOSTS`), từ chối địa chỉ nội bộ và vòng lặp (dùng lại bộ chặn của `ekg/nguon-ngoai.ts`), không theo chuyển hướng; tên máy trong `PLUGIN_CATALOG_HTTP_HOSTS` được dùng http và bỏ qua kiểm địa chỉ nội bộ (cho bản sao trong LAN), nên chỉ quản trị viên liệt kê máy do mình quản lý; hết thời gian sau 10 giây, `If-None-Match` với ETag đã lưu.
- **Lịch tải lại.** Khi BFF khởi động và mỗi 24 giờ; mở trang Plugin tải lại nếu quá 10 phút (mốc trong bộ nhớ, mất khi khởi động lại). Danh mục bị bỏ khỏi `PLUGIN_CATALOGS` bị xóa ở lần tải lại bắt buộc kế tiếp.
- **Thu hồi.** Index đã kiểm chữ ký mà thu hồi `(id, version)` đang cài và đang bật thì plugin bị tắt với `disabled_reason = "Bị thu hồi: <lý do>"` và ghi một dòng `rejected` vào nhật ký chạy.
- **Cài từ danh mục, từ link, hoặc gói ngoại tuyến.** Cài từ link không có chữ ký phải có `confirmUnsigned: true` sau cảnh báo. Gói ngoại tuyến (≤ 4 MB) được kiểm chữ ký như index trực tuyến.
- **BFF không chạy container.** Sau khi cài, trang đưa ra lệnh `docker run` và khối compose dựng từ `runtime.image` (ghim `@sha256:`), `read_only`, `cap_drop: [ALL]`, `no-new-privileges`. Secret không bao giờ nằm trong lệnh do máy chủ sinh; người cài dán vào.
- **Gỡ cài đặt.** `DELETE /api/admin/plugins/:id` chỉ khi plugin đã tắt và không quy trình nào đang dùng topic; xóa client Keycloak `plugin-<id>`, đặt `removed_at`, giữ nhật ký chạy. Cài lại cùng `id` tạo client mới.
- **Phiên bản lõi tối thiểu.** Bản kê khai có `minCore`; `GET /api/version` cho trang biết phiên bản lõi.

## Phương án đã cân nhắc

- **Tin theo địa chỉ https (không ký):** lộ bản sao hay máy chủ tĩnh bị chiếm là cài được mã độc.
- **cosign không khóa (keyless):** cần Internet và dịch vụ ngoài khi kiểm; để sau.
- **BFF tự chạy container:** BFF phải giữ quyền Docker; phá cách ly của ADR 0012.
- **Tự động cập nhật:** quản trị viên phải đọc bản xem trước trước khi nhận bản mới; không làm.

## Giấy phép

Không thêm phụ thuộc mới: chữ ký dùng `node:crypto`.

## Hệ quả

Chi phí và rủi ro:
- Một khóa người duy trì cho danh mục chính thức. Mất khóa phải phát hành khóa mới và chờ người dùng cập nhật `PLUGIN_TRUSTED_KEYS`; khóa lộ thì kẻ có khóa ký được mọi plugin.
- Bản kê khai của gói ngoại tuyến nằm trong dòng danh mục ở cơ sở dữ liệu, nên gói nhập vào tính vào dung lượng.
- Cổng `/identity` cho thêm đúng `DELETE ^/clients/plugin-<id>$` để gỡ cài đặt.
- Thu hồi chỉ có tác dụng khi hệ thống tải lại được index.
- `egress` vẫn chỉ là lời khai; ký số chứng nhận người phát hành, không chứng nhận mã an toàn.
- `GET /api/version` mở cho người đã đăng nhập, không lộ gì ngoài số phiên bản.

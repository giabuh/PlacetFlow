<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0002: Apache APISIX làm cổng API

Trạng thái: chấp nhận

## Bối cảnh

Mọi lời gọi vào dữ liệu và quy trình phải đi qua một điểm duy nhất có kiểm tra token (zero trust ở biên). Riêng Flowable chạy với quyền quản trị, nên chỉ dịch vụ nền tảng được gọi; người dùng cuối không được gọi thẳng.

## Quyết định

Dùng APISIX 3.11 ở chế độ standalone: tuyến đường nằm trong `platform/apisix/apisix.yaml`, không cần etcd và không bật Admin API. Plugin `openid-connect` (`bearer_only`, kiểm tra chữ ký bằng JWKS của Keycloak) bảo vệ cả ba tuyến `/data`, `/workflow`, `/workflow-jobs`. Hai tuyến Flowable thêm một hàm kiểm tra claim `azp = placetflow-bff` rồi mới đổi header `Authorization` sang tài khoản quản trị Flowable. `limit-count` giới hạn 600 yêu cầu mỗi phút theo địa chỉ nguồn.

## Phương án đã cân nhắc

- **Kong (bản OSS) hoặc Traefik:** làm được việc tương tự; APISIX có sẵn `openid-connect` kiểm tra JWKS và cho phép chèn đoạn Lua nhỏ để kiểm tra claim mà không viết plugin.
- **Nginx tự cấu hình:** kiểm tra JWT phải tự ghép module, khó đọc với người không quen.
- **Kiểm tra token ngay trong BFF:** BFF vẫn làm (`verifyUser`), nhưng PostgREST và Flowable cũng cần được che, nên chọn một cổng chung.

## Giấy phép

Apache-2.0.

## Hệ quả

- Thêm đường dẫn hay đổi chính sách là sửa một tệp YAML, không đụng vào mã ứng dụng.
- Chế độ standalone đọc tệp YAML lúc khởi động: đổi tuyến phải khởi động lại `gateway`.
- Hàm Lua kiểm tra `azp` giải mã payload JWT; chữ ký vẫn do `openid-connect` kiểm tra nên token giả `azp` bị từ chối.

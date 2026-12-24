<!-- SPDX-License-Identifier: Apache-2.0 -->
# Vận hành

Việc hay gặp khi hệ thống đã chạy: nâng lên bản mới, khởi động lại Keycloak, xoay secret của plugin, khôi phục. Mọi lệnh chạy ở thư mục gốc của kho, trên máy có `.env`. Các lệnh `docker compose` dưới đây dùng tên dự án mặc định `placetflow` (`name:` trong `docker-compose.yml`; đặt `COMPOSE_PROJECT_NAME` trong `.env` nếu muốn đổi); máy có nhiều dự án thì kiểm trước: `docker compose config --format json | jq -r .name`.

## Kiểm nhanh hệ thống đang chạy

`./scripts/doctor.sh` kiểm máy (Docker, RAM, ổ đĩa, cổng, công cụ). Khi hệ thống đang chạy, nó kiểm thêm: mọi container khỏe, cổng vào (`PLACETFLOW_URL`, mặc định `http://localhost:9080`) trả lời, realm Keycloak trả lời. Phần này chỉ cảnh báo (không làm `up.sh` dừng, để chạy lại khi cần phục hồi); hệ thống chưa chạy thì bỏ qua. Kiểm sâu hơn: `PLACETFLOW_URL=<địa chỉ> ./scripts/smoke.sh` (không đặt thì smoke.sh gọi `http://localhost:9080`, có thể là một dự án khác trên máy).

## Nâng lên bản mới

1. Sao lưu: `./scripts/sao-luu.sh` (vài giây). Bản sao nằm ở `sao-luu/<ngày-giờ>/`, có cả `.env`: giữ ở chỗ chỉ quản trị đọc được.
2. Kéo mã: `git pull`. Đọc [UPGRADING.md](UPGRADING.md) và `CHANGELOG.md` xem có bước riêng cho bản này không.
3. **Đợi storage khỏe.** Ngay sau sao lưu, dịch vụ `storage` còn `unhealthy` khoảng 20 giây (nó bị tạm dừng lúc sao lưu). Chạy `up` lúc đó sẽ lỗi `dependency failed to start: container ...-storage-1 is unhealthy`. Không hỏng gì: đợi rồi chạy lại. Kiểm bằng `docker compose ps storage`.
4. Dựng lại: `docker compose up -d --build --wait --force-recreate app`. Thiếu `--force-recreate` thì khi Compose thấy cấu hình không đổi nó không tạo lại container, bản mới không được dùng dù ảnh đã dựng lại. Ứng dụng ngừng khoảng 10 đến 15 giây; lúc khởi động, `app-migrate` chạy lại mọi tệp SQL (các dòng `already exists, skipping` là bình thường, chạy lại an toàn). Đổi cả dịch vụ khác (Keycloak, cổng) thì bỏ chữ `app` ở cuối lệnh.
5. Kiểm: `./scripts/doctor.sh`, rồi `PLACETFLOW_URL=<địa chỉ> ./scripts/smoke.sh`.

Hỏng bản mới: khôi phục về bản sao lưu ở bước 1 (mục cuối) rồi `git checkout` về bản cũ.

## Khởi động lại Keycloak

`docker compose restart keycloak`. Lệnh trả về ngay; trong khoảng 6 giây sau đó trang đăng nhập báo lỗi (HTTP 500/502) rồi tự lành, không cần làm gì. Người đang làm việc không bị đăng xuất: phiên và `refresh_token` nằm trong Postgres, cấp trước khi khởi động lại vẫn đổi được. Nên khởi động lại ngoài giờ cao điểm; lỗi kéo dài quá 30 giây thì xem `docker compose logs --tail 50 keycloak`.

## Xoay secret của plugin

Cấp lại secret ở trang quản trị Plugin (nút "Cấp lại secret"; secret mới chỉ hiện một lần). Secret cũ bị Keycloak từ chối ngay cho lần đăng nhập mới. **Nhưng container đang chạy vẫn làm việc bình thường cho đến khi token đã lấy hết hạn**, nên dễ tưởng đã xong: tới lúc đó hoặc khi khởi động lại, plugin gặp `HTTP 401` (log: `backing off 6s/12s/24s`), và hồ sơ của khối plugin đứng ở "Đang xử lý" mà không ai được báo. Vì vậy cập nhật secret cho dịch vụ ngay sau khi xoay:

- Plugin mẫu `mst-check` chạy trong Compose: sửa `PLUGIN_MST_SECRET` trong `.env`, rồi `docker compose --profile plugin-mst up -d plugin-mst` (tạo lại container; không cần `up.sh`).
- Plugin chạy tay bằng `docker run` (ví dụ `kiem-stk`): Docker không đổi được biến môi trường của container đang có, nên xóa và chạy lại với cùng tham số, chỉ đổi secret: `docker rm -f <tên container>`, rồi `docker run -d --name <tên container> --restart unless-stopped --network <dự án>_default -e PLACETFLOW_URL=http://gateway:9080 -e KEYCLOAK_TOKEN_URL=http://keycloak:8080/auth/realms/placetflow/protocol/openid-connect/token -e PLUGIN_CLIENT_ID=plugin-<id> -e PLUGIN_CLIENT_SECRET=<secret mới> <ảnh>`. Container chạy trong mạng Docker nên không dùng `localhost:<cổng>` (đó là máy chủ, không phải máy của container): vào cổng qua `gateway` trong mạng `<dự án>_default` như trên (xem tên mạng bằng `docker network ls`). Ghi lệnh `docker run` vào sổ vận hành của bạn: hệ thống không giữ nó.
- Việc đang chờ được chạy ở lần thử lại kế tiếp (chờ tối đa 30 giây); tổng cộng khoảng một phút kể từ lúc cập nhật. Việc không mất.
- Khi dịch vụ plugin dừng, hồ sơ cũng đứng ở "Đang xử lý" (có thể nhiều phút) và tự chạy tiếp vài giây sau khi dịch vụ bật lại; trang **Theo dõi tiến độ** chưa báo "đang đợi plugin". Thay bản plugin cũng làm như trên: dựng ảnh mới, xóa container cũ, chạy lại với cùng tham số.

## Khôi phục

`./scripts/khoi-phuc.sh <thư mục sao lưu>` thay mọi dữ liệu bằng bản sao lưu; trước đó nó tự sao lưu trạng thái hiện tại vào `sao-luu/truoc-khoi-phuc-<ngày-giờ>/` để quay lại được. Cần biết:

- Nếu `.env` hiện tại khác `.env` trong bản sao lưu (ví dụ đã xoay secret plugin sau bản sao lưu), lệnh bắt chọn `--env sao-luu` hoặc `--env hien-tai` khi chạy không hỏi (`--yes`). Chọn `sao-luu` thì mật khẩu khớp cơ sở dữ liệu; secret plugin về giá trị lúc sao lưu, nên **cập nhật lại secret của plugin chạy tay** như mục trên nếu đã xoay sau thời điểm đó.
- Cuối lệnh nó chạy `smoke.sh`; đặt `PLACETFLOW_URL=<địa chỉ>` nếu cổng không phải `9080`.
- Giấy cấp sau thời điểm sao lưu báo KHÔNG XÁC MINH ĐƯỢC ([LIMITATIONS.md](../LIMITATIONS.md)).

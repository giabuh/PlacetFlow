<!-- SPDX-License-Identifier: Apache-2.0 -->
# Gia cố Tầng 1: một cổng vào duy nhất, khóa trang quản trị, healthcheck

Ngày: 04/11/2026. Trạng thái: leader đã chốt trong hội thoại, chờ agent thực thi.
Nguồn: mục 5, 7 và 10 của `so-sanh-codebase-dxos.md` (04/11/2026); cách làm đã chạy được ở nhánh `demo/hop-nhat` của repo DXOS.

## 1. Mục tiêu

Hôm nay CORE-DX mở ba cổng ra máy chủ: APISIX `:9080`, Keycloak `:8080` (cả trang quản trị) và ứng dụng `:8000`.
Hai cổng sau đi vòng qua cổng zero-trust: ai trong mạng LAN cũng mở được trang quản trị Keycloak, và rate-limit
của cổng không áp cho ứng dụng (lỗi #3 trong bảng đánh giá).

Sau thay đổi này:

- **Một cổng vào duy nhất** `:9080`: `/auth` → Keycloak, `/data` `/workflow*` `/identity` như cũ, `/` → ứng dụng (web, `/api`, trang kiểm chứng `/v/<mã>`).
- **Trang quản trị Keycloak và realm `master` không ra mạng**: cổng trả 403 cho `/auth/admin*` và `/auth/realms/master*`;
  quản trị viên vào bằng `http://127.0.0.1:8081/auth/admin` chỉ trên chính máy chủ.
- **Healthcheck cho mọi dịch vụ chạy lâu**, `docker compose up -d --wait` trả về 0 khi cả hệ thống sẵn sàng.
- **`PUBLIC_URL` là địa chỉ duy nhất** người dùng thấy: issuer của token, link đăng nhập, mã QR đều theo nó.
  Đổi sang IP LAN là điện thoại đăng nhập và quét QR được.
- Gỡ phần "toàn quyền" viết trong code của vai trò `admin`, giữ tài khoản `admin` để test bằng composite role của Keycloak.

Thành công khi: trên máy sạch, `./scripts/init-env.sh && docker compose up -d --wait` xong thì
`smoke.sh`, `e2e.sh`, `e2e-sach.sh`, `e2e-ui.mjs` và `npm test` đều xanh; `curl localhost:8080` và `curl localhost:8000`
không kết nối được; `curl localhost:9080/auth/admin/` trả 403.

## 2. Quyết định

| Câu hỏi | Quyết định | Vì sao |
|---|---|---|
| Keycloak ra ngoài qua đâu? | Qua APISIX, đường dẫn `/auth` (`KC_HTTP_RELATIVE_PATH=/auth`) | Cùng origin với app: không cần CORS, một địa chỉ cho điện thoại |
| Issuer của token | Cố định `${PUBLIC_URL}/auth/realms/dxos` (`KC_HOSTNAME=${PUBLIC_URL}/auth`), dịch vụ bên trong gọi `keycloak:8080/auth` nhờ `KC_HOSTNAME_BACKCHANNEL_DYNAMIC=true` | DXOS dùng `KC_HOSTNAME_STRICT=false` nên issuer đổi theo Host của request: vào bằng IP LAN thì token bị BFF từ chối. Issuer cố định thì vào bằng localhost hay IP đều ra cùng một issuer |
| Trang quản trị Keycloak | Cổng host `127.0.0.1:8081` + `KC_HOSTNAME_ADMIN=http://127.0.0.1:8081/auth`; APISIX chặn `/auth/admin*` và `/auth/realms/master*` | Console admin và realm master (tài khoản admin gốc) không được lộ ra LAN. Route `/identity` của trang Người dùng đi trong mạng Docker nên không bị ảnh hưởng |
| Ứng dụng ra ngoài qua đâu? | APISIX route `/` (ưu tiên thấp nhất) → `app:8000`, **không** gắn plugin `openid-connect` | Web tĩnh và trang kiểm chứng công khai phải mở được khi chưa đăng nhập; BFF tự kiểm token cho `/api/*` như hiện nay |
| Rate-limit của app sau cổng | `Fastify({ trustProxy: 1 })` | Sau cổng, mọi request đến từ IP của APISIX: giới hạn 30 lượt/phút của `/public/verify` thành giới hạn chung cho cả thế giới. `1` = chỉ tin một chặng (APISIX), lấy địa chỉ APISIX nối vào cuối `X-Forwarded-For`; `true` sẽ tin giá trị client tự gửi |
| Cổng `:9080` | Giữ cố định, không thêm biến `DXOS_PORT` | Ít biến hơn; `PUBLIC_URL` đã đủ cho LAN |
| Giá trị mặc định `PUBLIC_URL` | `http://localhost:9080` (trước là `:8000`) | Cổng 8000 không còn mở |
| Tài khoản `admin` để test | Giữ vai trò composite `admin` và user `admin` **chỉ trong `realm-dxos.json`** (realm demo). Gỡ mọi nhánh `SUPER_ADMIN_ROLE` trong code, gỡ `admin` khỏi `realm-sach.json` | Composite role đã mở rộng thành mọi vai trò con trong token, nên user `admin` vẫn thấy và làm được mọi màn mà không cần code đặc biệt. Code hiện tại cho `admin` quyết thay mọi task và **lấy thêm vai trò từ `req.body.spec.managers`** (dữ liệu client gửi): bỏ. Realm sạch là bản giao cho tổ chức thật, không mang tài khoản demo toàn quyền |

## 3. Ngoài phạm vi (ghi rõ để agent không tự làm)

| Hạng mục | Lý do để sau |
|---|---|
| Client `dxos-agent` riêng cho AI | Ở CORE-DX worker AI chạy chung tiến trình BFF, không đọc `/data`, và chỉ cần `/workflow-jobs`. API external-job của Flowable không chia quyền theo topic, nên một client riêng ở đây không thu hẹp được gì. Làm cùng Plan AI cloud, khi agent có công cụ đọc dữ liệu dưới RLS |
| Xác thực S3 (SeaweedFS), kiểm `aud` của token, HTTPS/tên miền | Rủi ro thấp trong bảng đánh giá; plan riêng |
| Mattermost `/chat`, portal | Plan riêng (không gian H) |
| Đổi cổng 9080, nhiều instance | Không cần cho demo |

## 4. Tác động và nâng cấp

- Giấy đã cấp trước thay đổi có QR trỏ `http://localhost:8000/v/<mã>`: link đó chết. Trên máy demo: `reset`/cấp lại giấy.
  Ghi vào CHANGELOG và mục "Nâng cấp bản cài cũ" của README.
- Realm chỉ được nạp khi volume Keycloak trống: bản cài cũ phải nhập lại realm (redirect URI và web origin đổi).
- Mọi script và tài liệu đang dùng `localhost:8080` / `localhost:8000` đổi sang `localhost:9080` (`/auth` cho Keycloak),
  riêng lời gọi API quản trị Keycloak (realm master, `kcadm`) dùng `127.0.0.1:8081/auth`.

## 5. Kiểm thử

- Unit: `npm test` xanh, thêm test cho route `/healthz` và cho cấu hình rate-limit sau proxy (`trustProxy`).
- `realm.test.js`: `admin` không có trong realm sạch; redirect URI chứa `${PUBLIC_URL}/*`.
- `smoke.sh` thêm: `/auth/admin/` 403, `/auth/realms/master/` 403, `/` 200, `localhost:8080` và `localhost:8000` không kết nối được,
  `/auth/realms/dxos/.well-known/openid-configuration` có `issuer` = `${PUBLIC_URL}/auth/realms/dxos`.
- CI (chỉ Tầng 1) vẫn xanh: route `/` trỏ tới `app` không làm APISIX lỗi khi không có service `app`.
- E2E: `e2e.sh`, `e2e-sach.sh` (realm sạch), `e2e-ui.mjs` ở 1440 và 390 px qua `:9080`.
- Thử tay: đặt `PUBLIC_URL=http://<IP-LAN>:9080`, dựng lại, đăng nhập từ điện thoại, quét QR một giấy mới cấp.

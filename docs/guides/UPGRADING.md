<!-- SPDX-License-Identifier: Apache-2.0 -->
# Nâng cấp bản cài cũ

Các bước cho máy đã cài bản trước. Bản cài mới không cần đọc trang này.

## Model AI mặc định đổi về model chạy trên máy chủ (11/2026)

Mặc định của `LLM_PROVIDER` nay là `ollama` (model tại chỗ), không còn là `anthropic` (Claude). Bản cài từng dựa vào mặc định cũ, tức `.env` có `ANTHROPIC_API_KEY` mà không có `LLM_PROVIDER`, phải thêm `LLM_PROVIDER=anthropic` vào `.env` để tiếp tục dùng Claude:

```bash
echo 'LLM_PROVIDER=anthropic' >> .env
docker compose up -d --wait app
```

Không thêm thì máy chủ dùng model tại chỗ và ghi một cảnh báo ở lần gọi AI đầu (`ANTHROPIC_API_KEY is set but LLM_PROVIDER is not`). Khi container model chưa chạy (profile `ollama` chưa bật), các việc AI báo "không khả dụng", luật vẫn quyết định và không có gì bị hỏng. Muốn dùng model tại chỗ thì thêm `COMPOSE_PROFILES=ollama` vào `.env` (nối bằng dấu phẩy với profile khác); lần đầu tải khoảng 2,5 GB. Không có dữ liệu nào bị đổi.

## Doanh nghiệp mẫu thành bản demo mặc định (11/2026)

Bản demo mặc định nay là doanh nghiệp mẫu (`DEMO_ORG=doanh-nghiep`, realm `realm-doanh-nghiep.json`). Máy đang chạy demo trường học mà `.env` chưa có `DEMO_ORG` thì thêm hai dòng, rồi chạy lại như thường:

```bash
echo 'DEMO_ORG=truong' >> .env
grep -q '^KEYCLOAK_REALM_FILE=' .env || echo 'KEYCLOAK_REALM_FILE=./platform/keycloak/realm-dxos.json' >> .env
docker compose up -d --build --wait
```

Quên bước này thì `app-migrate` dừng với thông báo "Cơ sở dữ liệu đang chứa demo trường học…" và ứng dụng không khởi động; không có dữ liệu nào bị đổi. Muốn chuyển hẳn sang doanh nghiệp mẫu thì chạy `./scripts/reset-demo.sh --yes` (xóa dữ liệu demo hiện có) mà không thêm hai dòng trên.

`--import-realm` chỉ nhập realm khi chưa có; bản cài trước 01/11/2026 cần nhập lại để có vai trò và tài khoản mới (`qt.daotao`, vai trò `ctsv` của `qt.quytrinh`; mật khẩu demo không đổi).

```bash
docker compose stop keycloak
docker compose run --rm keycloak import --file /opt/keycloak/data/import/realm-dxos.json --override true
docker compose up -d --wait keycloak gateway app
```

**Cẩn thận:** lệnh trên ghi đè realm nên xóa các tài khoản được thêm sau khi cài. Bản cài đã có người dùng thật thì dùng cách bên dưới.

Bản cài trước 03/11/2026 cần thêm vai trò `quan-tri-he-thong`, client `dxos-users` (trang Người dùng). Cách không xóa gì: chạy `scripts/init-env.sh` (chỉ thêm giá trị còn thiếu, có `USERS_CLIENT_SECRET`), `docker compose up -d --wait`, rồi nhập từng phần vào realm đang chạy (bỏ qua mục đã có):

```bash
set -a; . ./.env; set +a
KC=http://127.0.0.1:8081/auth
T=$(curl -s -d client_id=admin-cli -d grant_type=password -d username=admin --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" $KC/realms/master/protocol/openid-connect/token | jq -r .access_token)
REALM=${KEYCLOAK_REALM_FILE:-./platform/keycloak/realm-dxos.json}
jq --arg s "$USERS_CLIENT_SECRET" '{ifResourceExists: "SKIP",
  roles: {realm: [.roles.realm[] | select(.name == "quan-tri-he-thong")]},
  clients: [.clients[] | select(.clientId == "dxos-users") | .secret = $s],
  users: [.users[] | select(.serviceAccountClientId == "dxos-users")]}' "$REALM" |
  curl -s -X POST -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d @- $KC/admin/realms/dxos/partialImport
```

Bản cài trước 03/11/2026 cũng cần cho `dxos-users` quyền `manage-realm` để trang Đơn vị và Vai trò tạo được vai trò. Sau lệnh trên chạy thêm (cùng shell):

```bash
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh config credentials --server http://127.0.0.1:8080/auth --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh add-roles -r dxos --uusername service-account-dxos-users --cclientid realm-management --rolename manage-realm
docker compose up -d --build --wait app && docker compose restart gateway
```

Phần nhập chỉ có vai trò, client và tài khoản dịch vụ của client; tài khoản demo `qt.hethong` và `admin` có sẵn ở bản demo cài mới. Sau đó vào trang quản trị Keycloak (`http://127.0.0.1:8081/auth/admin`, realm `dxos`): gán vai trò `quan-tri-he-thong` cho người sẽ quản trị người dùng, và bật **Realm settings → Events → Admin events settings → Save events** (không bật Include representation). Nếu secret của `dxos-users` đã có từ trước và khác `USERS_CLIENT_SECRET`, đặt lại ở Clients → dxos-users → Credentials.

**Bản cài trước khi gộp một điểm vào cổng `:9080`:** cần (1) nhập lại realm (theo lệnh `keycloak import` ở đầu mục, hoặc cập nhật trên realm đang chạy theo lệnh dưới), (2) đổi `PUBLIC_URL` trong `.env` sang cổng `:9080` (ví dụ `http://localhost:9080` hoặc `http://<IP-LAN>:9080`) rồi chạy `docker compose up -d --build --wait`. Lưu ý: (3) giấy cấp trước đó có mã QR trỏ tới cổng `:8000` cũ sẽ không mở được nữa vì cổng `:8000` không còn mở ra ngoài. Để cập nhật trên realm đang chạy mà không xóa người dùng:

```bash
set -a; . ./.env; set +a
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh config credentials --server http://127.0.0.1:8080/auth --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
CID=$(docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh get clients -r dxos -q clientId=dxos-web --fields id --format csv --noquotes | tr -d '\r')
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh update "clients/$CID" -r dxos -s 'redirectUris=["http://localhost:9080/*","http://localhost:5173/*"]' -s 'webOrigins=["http://localhost:9080","http://localhost:5173"]'
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh update realms/dxos -s "attributes.frontendUrl=${PUBLIC_URL:-http://localhost:9080}/auth"
docker compose restart jwks postgrest gateway app
```

## Bật Chat nội bộ (từ 05/11/2026)

Không cần nhập lại realm. Thêm dòng `COMPOSE_PROFILES=chat` vào `.env`, rồi chạy `./scripts/up.sh`. Lệnh tự thêm các giá trị còn thiếu vào `.env`, tạo database `mattermost`, thêm client `dxos-chat` vào Keycloak đang chạy và tạo bot. Xem [Chat nội bộ](CONFIGURATION.md#chat-nội-bộ-mattermost).

## Bài học từ đề nghị bị trả về (doanh nghiệp mẫu)

Realm doanh nghiệp có thêm vai trò `qt-tai-chinh` (nhóm quản lý ba quy trình chi), gán cho `qt.quytrinh`; không nhập lại thì `qt.quytrinh` không quản lý quy trình nào và trang **Bài học** trống. Không xóa gì (cùng shell với `.env` đã nạp như các lệnh trên):

```bash
KCADM="docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh"
$KCADM config credentials --server http://127.0.0.1:8080/auth --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
$KCADM create roles -r dxos -s name=qt-tai-chinh -s 'description=Quản trị quy trình tài chính'
$KCADM add-roles -r dxos --uusername qt.quytrinh --rolename qt-tai-chinh
$KCADM add-roles -r dxos --uusername admin --rolename qt-tai-chinh
```

Rồi `docker compose up -d --build --wait app`: khi khởi động, ba quy trình chi có nhóm quản lý mới nên được triển khai thành phiên bản mới. `qt.quytrinh` đăng nhập lại để nhận vai trò.

## Đổi giữa doanh nghiệp mẫu và demo trường học

Mỗi bộ mẫu có realm Keycloak và tài khoản riêng, mà Keycloak chỉ nhập realm một lần. Vì vậy muốn đổi một bản cài sẵn có sang bộ mẫu kia phải chạy `./scripts/reset-demo.sh --yes` (xóa volume). Không bao giờ đặt `DEMO_ORG` trên bản cài đang giữ dữ liệu thật.

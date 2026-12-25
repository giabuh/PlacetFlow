<!-- SPDX-License-Identifier: Apache-2.0 -->
# Nâng cấp bản cài cũ

Các bước cho máy đã cài bản trước. Bản cài mới không cần đọc trang này. Quy trình chung (sao lưu, kéo mã, dựng lại bằng `--force-recreate`, kiểm) nằm ở [Vận hành](VAN_HANH.md); trang này chỉ ghi bước riêng của từng thay đổi.

## Nhánh super-upgrade · thử nghiệm trước khi phát hành

Giữ bản sao của toàn bộ hệ thống và kiểm tra trên môi trường riêng trước khi nâng cấp. Chạy các migration theo thứ tự đến 055 bằng công cụ nâng cấp của dự án. Chỉ mục mới phục vụ danh sách đề nghị có thể chặn ghi trong lúc tạo. Với bảng lớn, lên lịch bảo trì hoặc nhờ quản trị cơ sở dữ liệu tạo trước cùng chỉ mục bằng `CREATE INDEX CONCURRENTLY` ngoài giao dịch. Kiểm tra chỉ mục hợp lệ trước khi tiếp tục.

Trong **Quản lý quy trình**, kiểm tra bản nháp bằng từng vai, thử liên kết khách đã hết hạn và mở một việc của phiên bản trước. Khi quay về bản phát hành cũ, xem lại liên kết công khai và kiểm tra các việc đang chạy. Thao tác này chỉ đổi phiên bản dùng cho lượt khởi tạo tiếp theo. Dữ liệu và cấu trúc bảng vẫn giữ nguyên.

**SQL và máy chủ ứng dụng phải lên cùng nhau.** Bản này sửa cả hai đầu: SQL 048 thêm cột `ended`, hàm `register_ended` và đổi câu trả lời của `register_reserve`, `register_retry`; SQL 049 thêm bảng `request_start` để gửi lại một đề nghị không tạo hồ sơ thứ hai (thiếu nó thì mọi lần gửi đều lỗi; đã chạy bản 049 trước đó thì chạy lại, vì `request_reserve` nay nhận thêm dấu của nội dung đã gửi); SQL 009 và 022 đổi phần đọc đồ thị tri thức. Chạy `docker compose stop app`, rồi `./scripts/up.sh`: script chạy migration xong mới bật bản mới. Chạy lẫn bản cũ với bản mới thì việc gửi hồ sơ vào sổ có thể bị từ chối nhầm.

SQL 055 chuyển nhóm được xem của mỗi sổ dữ liệu từ cột `reader` sang `readers` (nhiều nhóm). Mọi sổ giữ đúng nhóm đang có. Yêu cầu chia sẻ gửi qua API phải dùng `readers: []`; dạng cũ `reader` bị trả 400.

**Quy trình mẫu có bản mới.** Ở bản cài có dữ liệu mẫu, các quy trình mẫu được cập nhật khi khởi động (đề nghị tạm ứng kèm được giấy tờ, câu chữ dễ hiểu hơn). Bản sửa tay của một quy trình mẫu vẫn nằm trong **Phiên bản**; hồ sơ đang mở vẫn theo bản cũ.

**Tên người và mật khẩu.** `./scripts/up.sh` chạy thêm `scripts/setup-accounts.sh`: từ đó chỉ người quản trị sửa được họ tên và email, mật khẩu mới cần ít nhất 8 ký tự, và nhập sai 10 lần thì tài khoản tạm khóa. Nếu tự dựng thì chạy script này một lần. Quyết định mới ghi tên theo danh sách nhân sự, người chưa có trong danh sách hiện bằng tên đăng nhập: xem lại **Người và đơn vị** để ai duyệt hồ sơ cũng có đơn vị. Trước đó ai cũng tự đổi được tên của mình, nên hãy xem lại họ tên trong **Người dùng**. Bản ghi đã niêm phong giữ nguyên và vẫn kiểm tra được. Tệp tải lên có đuôi tên hoặc nội dung khác loại đã khai (ví dụ tệp bất kỳ mang tên `.pdf`) nay bị từ chối. Xem [Cấu hình](CONFIGURATION.md#tài-khoản-và-mật-khẩu).

**Nhật ký của cổng không còn ghi phần sau dấu `?` của địa chỉ.** Cổng chỉ đọc `platform/apisix/config.yaml` lúc khởi động: `./scripts/up.sh` tự khởi động lại cổng, còn tự dựng thì chạy thêm `docker compose restart gateway`. Kiểm bằng lệnh dưới; dòng in ra phải có `"GET /healthz"` và không có `thu-nhat-ky`:

```bash
curl -s "http://localhost:9080/healthz?q=thu-nhat-ky" >/dev/null; sleep 4; docker compose logs --since 10s gateway | grep /healthz
```

Nhật ký ghi trước đó, của cả cổng và ứng dụng, vẫn giữ chữ người dùng đã gõ (câu hỏi gửi trợ lý, từ khóa tìm người và hồ sơ); hệ thống không tự xóa, người vận hành quyết định giữ hay xóa, kể cả bản đã chuyển sang nơi lưu nhật ký khác. Vẫn còn trong nhật ký mới: tên tệp, mã công khai (phiếu, văn bản) và khóa nút đồ thị nằm trong đường dẫn; nhật ký lỗi của nginx vẫn ghi cả địa chỉ khi một dịch vụ phía sau lỗi, và nội dung lỗi mà dịch vụ trả về có thể nhắc lại giá trị đã gửi.

**Thu hẹp quyền ghi vào sổ.** Quyền một quy trình ghi vào sổ chỉ rộng thêm khi xuất bản, không tự hẹp lại. Muốn bớt cột: chủ sổ mở **Sổ dữ liệu**, phần **Quy trình được ghi vào sổ**, bấm **Ngừng cho phép** ở quy trình đó, rồi chính chủ sổ xuất bản lại quy trình. Giữa hai việc này hồ sơ mới của quy trình không gửi được, hồ sơ đang chạy vẫn đi tiếp.

**Không dùng AI thì đặt `LLM_PROVIDER=off`.** `.env` cũ giữ nguyên: không đặt `LLM_PROVIDER` vẫn là model tại chỗ (`ollama`). Bản cài chưa từng bật model nên thêm dòng `LLM_PROVIDER=off` vào `.env` rồi chạy `docker compose up -d app`; `.env` mới có sẵn dòng này. Nhãn của lần kiểm tra trước khi duyệt nay nói đúng nguồn: **Đạt quy tắc** khi chỉ có quy tắc, **Không thấy vấn đề** khi AI đã đọc nội dung; hồ sơ cũ được đọc theo câu đã ghi.

**Mức tác động tính theo phần của chính hồ sơ.** Các đề nghị khác đang chờ không còn cộng vào tỷ lệ dùng ngân sách của từng hồ sơ; khi riêng chúng đã nhiều hơn phần còn lại thì đó là một yếu tố riêng, mức Trung bình. Duyệt hàng loạt tự cộng các khoản trong cùng lượt và dừng khi ngân sách không còn đủ.

**Nhật ký quyết định ghi số liệu có trên màn hình lúc quyết định.** Bản ghi mới có `hienThi` (`da-hien`, `chua-hien`, `khong-khop`, `khong-ro`); khi bảng tác động chưa hiện thì `impact` là `null` và số máy chủ tính nằm ở `tinhToan`. `daGui: true` nghĩa là máy chủ đã gửi số liệu cho người quyết định dù trang không xác nhận đã hiện. Bản ghi cũ giữ nguyên và vẫn kiểm tra được. Bên ngoài đang đọc `noi_dung.impact` cần nhận được `null`.

**Từ dùng khi hồ sơ kết thúc.** Hồ sơ dừng ở điểm kết thúc có mã khác `end-approved…` và `end-rejected…` nay ghi **Đã hủy**, trước đây ghi Từ chối. Webhook `ho-so.ket-thuc` cũng gửi `outcome: cancelled`: bên nhận chỉ biết `approved` và `rejected` cần thêm trường hợp này. Quy trình đã triển khai không phải sửa; khi tải tệp lên lại, hệ thống nêu tên từng điểm kết thúc như vậy. Hồ sơ dừng ở `end-approved…` chỉ ghi **Đã duyệt** khi có bước duyệt đã quyết định, còn lại ghi **Hoàn thành**; webhook vẫn gửi `approved` cho cả hai.

**Người gửi rút lại được đề nghị.** Khi chưa ai xử lý, trang theo dõi có nút **Rút lại đề nghị**. Hồ sơ như vậy ghi **Đã rút lại**, và webhook `ho-so.ket-thuc` gửi `outcome: withdrawn`: bên nhận cần thêm trường hợp này.

**Ghi dữ liệu và cấp văn bản chỉ sau khi có người duyệt.** Trước đây một quy trình vẫn phát hành được khi đường hết giờ, từ chối hoặc yêu cầu bổ sung của bước duyệt dẫn tới bước ghi dữ liệu hay cấp văn bản, hoặc khi người gửi sửa lại sau khi đã duyệt rồi hồ sơ đi thẳng tới đó; gói tải lên còn không bị kiểm bước cấp văn bản. Nay cả trình soạn quy trình và gói tải lên đều từ chối, và nêu tên bước cùng đường ra phải nối lại. Bản đã triển khai vẫn chạy như cũ, kể cả với hồ sơ mới, cho tới khi được phát hành lại. Trang quản trị quy trình ghi **Cần sửa** ở những bản đang dùng cần sửa mà nhóm bạn quản lý: bấm **Xem điểm cần sửa** để đọc lý do rồi mở trong trình soạn quy trình. Bước nhập của nhân viên nằm sau bước duyệt mà nhập lại một mục đã duyệt chỉ bị cảnh báo, có nêu tên mục.

Gói tải lên có hai bước này còn phải giữ mỗi hồ sơ đi đúng một đường: một điểm bắt đầu; chỉ rẽ nhánh mới được chia đường (hoặc các đường ra so quyết định với những giá trị khác nhau); hẹn giờ phải dừng bước đang chờ; mục quyết định phải ghi được, bắt buộc và chọn từ danh sách. Thuộc tính `default` đặt ngoài rẽ nhánh bị từ chối ở mọi gói. Bản đã triển khai theo kiểu cũ vẫn chạy và vẫn nhận hồ sơ mới, nên bước ghi hoặc cấp văn bản của nó vẫn có thể chạy khi chưa ai duyệt cho tới khi bạn sửa: những bản này có cùng dấu **Cần sửa**. Bản nào trình soạn quy trình chỉ cho xem thì hộp thoại **Xem điểm cần sửa** cho tải tệp hiện tại về và nhận tệp BPMN đã sửa: hệ thống kiểm tra tệp, cho biết sẽ thay bản nào rồi mới tải lên. Ứng dụng không quay về được bản cũ không còn qua kiểm tra; hãy sửa trong bản nháp rồi xuất bản.

**Quy trình có bước giới hạn mục được xem.** Đồ thị tri thức, phiếu thay đổi dữ liệu và biểu mẫu cấp lại văn bản nay theo giới hạn đó. Lần đồng bộ đầu tiên thay nội dung đang dùng; phiếu đã tạo giữ tiêu đề cũ, và các phiên bản cũ trong đồ thị vẫn còn nội dung (đọc được khi xem lại một ngày trước đó). Hệ thống không tự xóa các phiên bản cũ này; người vận hành quyết định. Không xóa thì ai được xem hồ sơ trong đồ thị vẫn đọc được, ở một ngày trước lần đồng bộ đó, những mục nay đã giới hạn. Nếu trước khi nâng cấp đã có quy trình như vậy và không chấp nhận điều đó, sao lưu, đợi đồng bộ xong rồi chạy một lần lệnh dưới đây. Lệnh xóa phiên bản cũ của mọi hồ sơ và quyết định, không riêng quy trình có giới hạn: không xem lại được chúng ở những ngày trước, và chỉ khôi phục được từ bản sao lưu. Hồ sơ, văn bản và dữ liệu hiện tại trong đồ thị không đổi:

```sql
DELETE FROM ekg.node WHERE valid_to IS NOT NULL AND (key LIKE 'Request:pi:%' OR key LIKE 'Decision:pi:%');
```

Trong **Sổ dữ liệu**, kiểm tra nhóm được xem và chỉnh sửa. Sau khi nhập mẫu từ Hub, gán quyền và kiểm tra lịch trước khi bật. Khi khôi phục, đối chiếu mã thiết bị, các dòng liên kết, người duyệt, lịch sử và số lần thông báo trước khi bật lại tiến trình chạy lịch. Xem [kết quả thử khôi phục và giới hạn](../product-rediscovery/PHASE_6.md).

## Cổng lưu trữ tệp, giới hạn theo người dùng, kho Parquet và quét mã độc (12/2026)

Sau `git pull`, chạy lại `./scripts/up.sh`: script này dựng lại ứng dụng và khởi động lại cổng đang chạy (cổng đọc `platform/apisix/apisix.yaml` chỉ lúc khởi động). Nếu tự dựng bằng `docker compose up -d --build --force-recreate app` thì phải chạy thêm `docker compose restart gateway`, nếu không route `/storage` rơi vào ứng dụng và `app` thoát sau khoảng 5 phút chờ nền tảng. `./scripts/up.sh` tự thêm `LAKE_DB_PASSWORD` vào `.env` cũ (không đổi giá trị nào khác). Bốn thay đổi này đều không bắt buộc bật gì thêm: `lake`, `scan` và số liệu cảm biến là profile tùy chọn ([ARCHITECTURE.md](../ARCHITECTURE.md#nguyên-lý-thiết-kế-dx-os-i-iv)). Mô hình nhúng mặc định đổi sang `bge-m3`; nếu đã đặt `EMBED_MODEL=embeddinggemma` thì giữ nguyên. Chat, Node-RED và plugin mẫu nay khai trong `app/compose.yml`, nên `.env` cần `COMPOSE_FILE=docker-compose.yml:app/compose.yml` (bản cài do `init-env.sh` sinh đã có).

## Đổi tên DX-OS thành PlacetFlow (12/11/2026)

Bản này đổi mọi tên kỹ thuật và không đọc tên cũ. Bản cài cũ cần dựng lại:

1. Trong `.env`: đổi `DXOS_URL` thành `PLACETFLOW_URL`; nếu có `KEYCLOAK_REALM_FILE=./platform/keycloak/realm-dxos.json` thì đổi thành `realm-placetflow.json`; bên nhận webhook đổi URL `/dxos` và header `X-DXOS-*` thành `X-PlacetFlow-*`.
2. Tên dự án Compose đổi thành `placetflow`, nên dữ liệu trong volume `dxos_*` không được dùng nữa. Dựng lại từ đầu: `docker compose -p dxos down -v`, rồi `scripts/init-env.sh` và `docker compose up -d`.
3. Quy trình BPMN/DMN tự viết bên ngoài kho cần đổi `https://dxos.local/` thành `https://placetflow.local/` và tiền tố `dxos:` thành `placetflow:`. Tệp trình soạn quy trình `dxos-canvas/1` đã lưu không mở được nữa.

## Danh mục plugin (23/11/2026)

Không bắt buộc làm gì: `.env` cũ vẫn chạy, chỉ chưa có danh mục. `scripts/init-env.sh` chỉ thêm khóa chính thức vào `.env` mới, không đụng `.env` đã có. Muốn dùng danh mục chính thức, thêm tay hai dòng này vào `.env` rồi chạy `docker compose up -d app`:

```bash
PLUGIN_TRUSTED_KEYS=338724b62ee33b61:BDbgmpuswtIytOczFyIBGAW2mZNrLzY7diprrDb25c4=
PLUGIN_CATALOGS=https://raw.githubusercontent.com/giabuh/PlacetFlow/main/catalog/index.json
```

Chi tiết: [Cấu hình](CONFIGURATION.md#danh-mục-plugin).

## Chọn AI theo khối và dịch vụ chuẩn OpenAI (23/11/2026)

Không bắt buộc làm gì: `.env` cũ vẫn chạy như trước. Muốn dùng ChatGPT, Gemini hay dịch vụ khác theo chuẩn OpenAI, thêm vào `.env` rồi chạy `docker compose up -d --wait app`:

```bash
LLM_PROVIDER=openai
OPENAI_API_KEY=<khóa>
OPENAI_BASE_URL=https://api.openai.com/v1   # hoặc https://generativelanguage.googleapis.com/v1beta/openai cho Gemini
OPENAI_MODEL=<tên model>
```

`.env.example` nay chia thành bốn mục, mục 3 là ba khối chọn AI. `scripts/init-env.sh` chép mục 3 vào `.env` khi tệp chưa có nó và chưa đặt `LLM_PROVIDER`; với `.env` cũ chưa đặt `LLM_PROVIDER`, các dòng chép thêm đều là ghi chú nên không đổi gì.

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
grep -q '^KEYCLOAK_REALM_FILE=' .env || echo 'KEYCLOAK_REALM_FILE=./platform/keycloak/realm-placetflow.json' >> .env
docker compose up -d --build --wait
```

Quên bước này thì `app-migrate` dừng với thông báo "Cơ sở dữ liệu đang chứa demo trường học…" và ứng dụng không khởi động; không có dữ liệu nào bị đổi. Muốn chuyển hẳn sang doanh nghiệp mẫu thì chạy `./scripts/reset-demo.sh --yes` (xóa dữ liệu demo hiện có) mà không thêm hai dòng trên.

`--import-realm` chỉ nhập realm khi chưa có; bản cài trước 01/11/2026 cần nhập lại để có vai trò và tài khoản mới (`qt.daotao`, vai trò `ctsv` của `qt.quytrinh`; mật khẩu demo không đổi).

```bash
docker compose stop keycloak
docker compose run --rm keycloak import --file /opt/keycloak/data/import/realm-placetflow.json --override true
docker compose up -d --wait keycloak gateway app
```

**Cẩn thận:** lệnh trên ghi đè realm nên xóa các tài khoản được thêm sau khi cài. Bản cài đã có người dùng thật thì dùng cách bên dưới.

Bản cài trước 03/11/2026 cần thêm vai trò `quan-tri-he-thong`, client `placetflow-users` (trang Người dùng). Cách không xóa gì: chạy `scripts/init-env.sh` (chỉ thêm giá trị còn thiếu, có `USERS_CLIENT_SECRET`), `docker compose up -d --wait`, rồi nhập từng phần vào realm đang chạy (bỏ qua mục đã có):

```bash
set -a; . ./.env; set +a
KC=http://127.0.0.1:8081/auth
T=$(curl -s -d client_id=admin-cli -d grant_type=password -d username=admin --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" $KC/realms/master/protocol/openid-connect/token | jq -r .access_token)
REALM=${KEYCLOAK_REALM_FILE:-./platform/keycloak/realm-placetflow.json}
jq --arg s "$USERS_CLIENT_SECRET" '{ifResourceExists: "SKIP",
  roles: {realm: [.roles.realm[] | select(.name == "quan-tri-he-thong")]},
  clients: [.clients[] | select(.clientId == "placetflow-users") | .secret = $s],
  users: [.users[] | select(.serviceAccountClientId == "placetflow-users")]}' "$REALM" |
  curl -s -X POST -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d @- $KC/admin/realms/placetflow/partialImport
```

Bản cài trước 03/11/2026 cũng cần cho `placetflow-users` quyền `manage-realm` để trang Đơn vị và Vai trò tạo được vai trò. Sau lệnh trên chạy thêm (cùng shell):

```bash
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh config credentials --server http://127.0.0.1:8080/auth --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh add-roles -r placetflow --uusername service-account-placetflow-users --cclientid realm-management --rolename manage-realm
docker compose up -d --build --wait app && docker compose restart gateway
```

Phần nhập chỉ có vai trò, client và tài khoản dịch vụ của client; tài khoản demo `qt.hethong` và `admin` có sẵn ở bản demo cài mới. Sau đó vào trang quản trị Keycloak (`http://127.0.0.1:8081/auth/admin`, realm `placetflow`): gán vai trò `quan-tri-he-thong` cho người sẽ quản trị người dùng, và bật **Realm settings → Events → Admin events settings → Save events** (không bật Include representation). Nếu secret của `placetflow-users` đã có từ trước và khác `USERS_CLIENT_SECRET`, đặt lại ở Clients → placetflow-users → Credentials.

**Bản cài trước khi gộp một điểm vào cổng `:9080`:** cần (1) nhập lại realm (theo lệnh `keycloak import` ở đầu mục, hoặc cập nhật trên realm đang chạy theo lệnh dưới), (2) đổi `PUBLIC_URL` trong `.env` sang cổng `:9080` (ví dụ `http://localhost:9080` hoặc `http://<IP-LAN>:9080`) rồi chạy `docker compose up -d --build --wait`. Lưu ý: (3) giấy cấp trước đó có mã QR trỏ tới cổng `:8000` cũ sẽ không mở được nữa vì cổng `:8000` không còn mở ra ngoài. Để cập nhật trên realm đang chạy mà không xóa người dùng:

```bash
set -a; . ./.env; set +a
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh config credentials --server http://127.0.0.1:8080/auth --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
CID=$(docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh get clients -r placetflow -q clientId=placetflow-web --fields id --format csv --noquotes | tr -d '\r')
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh update "clients/$CID" -r placetflow -s 'redirectUris=["http://localhost:9080/*","http://localhost:5173/*"]' -s 'webOrigins=["http://localhost:9080","http://localhost:5173"]'
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh update realms/placetflow -s "attributes.frontendUrl=${PUBLIC_URL:-http://localhost:9080}/auth"
docker compose restart jwks postgrest gateway app
```

## Bật Chat nội bộ (từ 05/11/2026)

Không cần nhập lại realm. Thêm dòng `COMPOSE_PROFILES=chat` vào `.env`, rồi chạy `./scripts/up.sh`. Lệnh tự thêm các giá trị còn thiếu vào `.env`, tạo database `mattermost`, thêm client `placetflow-chat` vào Keycloak đang chạy và tạo bot. Xem [Chat nội bộ](CONFIGURATION.md#chat-nội-bộ-mattermost).

## Bài học từ đề nghị bị trả về (doanh nghiệp mẫu)

Realm doanh nghiệp có thêm vai trò `qt-tai-chinh` (nhóm quản lý ba quy trình chi), gán cho `qt.quytrinh`; không nhập lại thì `qt.quytrinh` không quản lý quy trình nào và trang **Bài học** trống. Không xóa gì (cùng shell với `.env` đã nạp như các lệnh trên):

```bash
KCADM="docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh"
$KCADM config credentials --server http://127.0.0.1:8080/auth --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
$KCADM create roles -r placetflow -s name=qt-tai-chinh -s 'description=Quản trị quy trình tài chính'
$KCADM add-roles -r placetflow --uusername qt.quytrinh --rolename qt-tai-chinh
$KCADM add-roles -r placetflow --uusername admin --rolename qt-tai-chinh
```

Rồi `docker compose up -d --build --wait app`: khi khởi động, ba quy trình chi có nhóm quản lý mới nên được triển khai thành phiên bản mới. `qt.quytrinh` đăng nhập lại để nhận vai trò.

## Đổi giữa doanh nghiệp mẫu và demo trường học

Mỗi bộ mẫu có realm Keycloak và tài khoản riêng, mà Keycloak chỉ nhập realm một lần. Vì vậy muốn đổi một bản cài sẵn có sang bộ mẫu kia phải chạy `./scripts/reset-demo.sh --yes` (xóa volume). Không bao giờ đặt `DEMO_ORG` trên bản cài đang giữ dữ liệu thật.

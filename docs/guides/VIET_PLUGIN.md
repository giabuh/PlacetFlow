<!-- SPDX-License-Identifier: Apache-2.0 -->

[Tạo tiện ích nhiều thao tác với SDK v2](SDK_V2.md)

# Viết một plugin

Một plugin có thể cung cấp nhiều khối trong trình soạn quy trình quy trình. Tác giả khai báo các thao tác trong `plugin.json` và chạy một dịch vụ riêng bằng ngôn ngữ tùy chọn. Lõi đọc bản kê khai để hiện từng khối. Khi quy trình chạy tới khối, dịch vụ của bạn lấy việc từ BFF, xử lý rồi trả kết quả. Lý do thiết kế ở [ADR 0012](../adr/0012-plugin-ngoai-loi.md). Ví dụ đầy đủ: [`plugins/mst-check`](../../plugins/mst-check/README.md) (Python, chỉ dùng thư viện chuẩn). Mẫu để bắt đầu: [`plugins/mau-node`](../../plugins/mau-node/README.md) (Node.js 22.18+, TypeScript chạy trực tiếp, chỉ dùng thư viện chuẩn).

## Các bước làm một plugin

1. **Mẫu.** Chép `plugins/mau-node` thành `plugins/<tên-của-bạn>`, đổi `id`, `title` và các mục `reads`, `writes`, `ports` trong `plugin.json`, rồi sửa `logic.mts` (phần thuần, không mạng) và `logic.test.mts`. Chạy `node --test plugins/<tên>/logic.test.mts`.
2. **Kiểm bản kê khai** (không cần mạng, không cần hệ thống): `node scripts/plugin-kiem.mts plugins/<tên>/plugin.json`. Lệnh chạy đúng bộ kiểm mà BFF chạy lúc cài, in từng lỗi bằng tiếng Việt và thoát mã 1 nếu có lỗi.
3. **Chạy thử tại chỗ**: `node scripts/plugin-thu.mts plugins/<tên>/plugin.json --input '{"soDienThoai":"0912 345 678"}'` (thêm `--config tênMục=giáTrị` cho mỗi mục `config` muốn đặt, lặp lại được; `--timeout <ms>`, mặc định 30000; `--port <cổng>` hoặc biến `PLUGIN_THU_PORT`, mặc định 18765). Lệnh dựng một máy chủ giả tại `http://127.0.0.1:18765` (cổng mặc định) thay cho Keycloak và `/api/plugin/jobs/*`, chạy `main.mts` (hoặc `main.mjs`) của bạn, đưa cho nó một việc với dữ liệu vào đã cho, rồi kiểm kết quả đúng như BFF (cổng, khóa `writes`, kiểu, độ dài; dùng chung mã với `broker.ts`). Kết quả được chấp nhận thì thoát mã 0; cổng hay khóa ghi không khai báo, hoặc dịch vụ không hoàn thành trong thời hạn, thì in lý do và thoát mã 1. Mẫu bằng ngôn ngữ khác vẫn chạy thử được nếu có `main.mts` hoặc `main.mjs`; nếu không, tự chạy dịch vụ với `PLACETFLOW_URL=http://127.0.0.1:18765` và `KEYCLOAK_TOKEN_URL=http://127.0.0.1:18765/token`; nhớ đặt cả `PLUGIN_CLIENT_ID` và `PLUGIN_CLIENT_SECRET` bất kỳ.
4. **Đóng ảnh container** và ghi lại digest: `docker buildx build --push -t <kho>/<tên>:1.0.0 plugins/<tên> --metadata-file meta.json` (digest nằm ở `containerimage.digest` trong `meta.json`), hoặc sau khi đẩy ảnh lên thì `docker inspect --format '{{index .RepoDigests 0}}' <kho>/<tên>:1.0.0`. Rồi thêm vào `plugin.json` (mẫu `mau-node` không có sẵn mục này vì chưa có ảnh nào để ghim): `"runtime": { "image": "<kho>/<tên>@sha256:<64 chữ số hex>" }`, cùng `"author": { "name": "Tên bạn" }`, `homepage`, `repository` nếu muốn. `runtime.image` chỉ nhận dạng có digest (`^[a-z0-9./_:-]+@sha256:[0-9a-f]{64}$`, tối đa 300 ký tự); không có thẻ `:latest`. Chạy lại `plugin-kiem`.
5. **Xuất bản**: gửi pull request vào danh mục chính thức, thêm đúng một tệp `catalog/plugins/<id>/<phiên bản>/plugin.json` (cùng cấu trúc `plugins/<id>/<phiên bản>/plugin.json` với mọi danh mục); không sửa `index.json` hay `index.json.sig`, người duy trì dựng và ký lại. Các mục người duyệt kiểm có trong [`catalog/README.md`](../../catalog/README.md). Hoặc tự dựng một danh mục có ký (mục 6).
6. **Quản trị viên cài từ danh mục** ở trang Plugin (mục 5). Ảnh container do quản trị viên tự chạy: lõi không bao giờ chạy container, và đoạn lệnh chạy hiện ra không chứa bí mật.

### Viết plugin Node bằng TypeScript (và giữ độc lập ngôn ngữ)

Mẫu [`plugins/mau-node`](../../plugins/mau-node/README.md) dùng TypeScript chạy trực tiếp trên **Node.js 22.18+** (không cần bước biên dịch): `main.mts` giữ vòng nhận việc, `logic.mts` chứa phần xử lý thuần, `logic.test.mts` kiểm thử bằng `node --test`, và `Dockerfile` dùng ảnh `node:22-alpine`.

Khi viết plugin trong kho mã, nhập hợp đồng kiểu `PluginJob` và `PluginCompletion` (hoặc `PluginAcquireResponse` trong `main.mts`) từ `app/server/plugins/types.ts` bằng `import type`. Ở thời điểm chạy, Node 22.18+ tự xóa toàn bộ dòng `import type`, nên ảnh Docker chỉ cần chép `main.mts` và `logic.mts` mà không phụ thuộc vào thư mục `app/`:

```ts
import type { PluginJob, PluginCompletion } from '../../app/server/plugins/types.ts'

export function handle(job: PluginJob): PluginCompletion {
  const so = String(job.inputs.soDienThoai ?? '')
  return { port: so ? 'hopLe' : 'khongHopLe', writes: { soChuan: so } }
}
```

**Giao thức HTTP độc lập ngôn ngữ:** Hợp đồng giữa lõi và plugin chỉ đi qua API HTTP JSON (`/api/plugin/jobs/*`). Plugin cộng đồng viết bằng JavaScript thuần (`main.mjs` — `scripts/plugin-thu.mts` nhận cả `main.mts` lẫn `main.mjs`) hay bất kỳ ngôn ngữ nào khác (như Python trong [`plugins/mst-check`](../../plugins/mst-check/README.md)) tiếp tục hoạt động bình thường, không bắt buộc dùng TypeScript.

## 1. Bản kê khai `plugin.json`

Bản kê khai lấy từ `plugins/mst-check/plugin.json`. Khóa viết bằng tiếng Anh, chữ người dùng đọc (nhãn, mô tả) bằng tiếng Việt có dấu. Lược đồ: [`docs/schema/plugin.schema.json`](../schema/plugin.schema.json) (JSON Schema 2020-12); ghi nó vào `"$schema"` để trình soạn thảo kiểm giúp.

```json
{
  "$schema": "https://raw.githubusercontent.com/giabuh/PlacetFlow/main/docs/schema/plugin.schema.json",
  "schema": 1,
  "id": "mst-check",
  "version": "1.0.0",
  "license": "Apache-2.0",
  "title": "Kiểm tra mã số thuế",
  "description": "Kiểm chữ số kiểm tra của mã số thuế doanh nghiệp",
  "config": [
    { "id": "allowBranch", "label": "Chấp nhận mã chi nhánh 13 số", "type": "enum", "options": [
      { "value": "yes", "label": "Có" }, { "value": "no", "label": "Không" }], "required": true }
  ],
  "reads":  [{ "id": "taxCode", "label": "Mã số thuế", "type": "string" }],
  "writes": [{ "id": "normalized", "label": "Mã số thuế đã chuẩn hoá", "type": "string" }],
  "ports":  [{ "id": "valid", "label": "Hợp lệ" }, { "id": "invalid", "label": "Không hợp lệ" }],
  "tryResult": { "port": "valid", "writes": { "normalized": "0101234567" } },
  "egress": []
}
```

| Trường | Ý nghĩa và giới hạn |
|---|---|
| `schema` | Ví dụ này dùng `1` cho một thao tác. Dùng `2` khi khai báo danh sách thao tác. |
| `id` | Mã plugin: chữ thường, số, gạch ngang (`^[a-z0-9]+(-[a-z0-9]+)*$`), tối đa 29 ký tự (client Keycloak `plugin-<id>` phải vừa 36 ký tự). Đổi `id` là một plugin khác. |
| `version` | SemVer 2.0 (`1.0.0`). Cùng phiên bản lớn thì nâng cấp thẳng; đổi phiên bản lớn là topic khác (xem mục 6). |
| `license` | Mã SPDX (ví dụ `Apache-2.0`, `MIT`). |
| `title`, `description` | Tên hiện trên khối (tối đa 60 ký tự) và mô tả (tối đa 300). |
| `config` | Cài đặt người vẽ điền trên từng khối. Mỗi mục có `id`, `label`, `type` (`string`, `long` hoặc `enum`; `enum` cần 1 đến 30 `options` dạng `{ value, label }`), `required`. Tối đa 20 mục. |
| `reads` | Dữ liệu khối nhận. Người vẽ gắn mỗi mục với một trường của quy trình. Kiểu `string` hoặc `long`. Tối đa 20 mục. |
| `writes` | Dữ liệu khối trả lại, để các bước sau dùng. Kiểu `string` hoặc `long`. Tối đa 20 mục; `id` không được là `port`. |
| `ports` | Các cổng ra của khối (1 đến 5), mỗi cổng `id` và `label` (tối đa 40 ký tự). Quy trình rẽ nhánh theo cổng. |
| `tryResult` | Kết quả giả khi chạy thử trong trình soạn quy trình: một cổng có trong `ports` và đúng các `writes` đã khai, đúng kiểu. Chạy thử không bao giờ gọi plugin. |
| `egress` | Tối đa 20 tên máy chủ (không có `http://`, không có đường dẫn) mà dịch vụ sẽ gửi dữ liệu tới. Lõi hiện cho quản trị viên đọc nhưng không ép được. Hãy khai thật. |

`id` của mục trong `config`, `reads`, `writes` bắt đầu bằng chữ cái, chỉ gồm chữ và số, tối đa 40 ký tự, không trùng nhau trong cùng danh sách. Cả tệp tối đa 64 KB và không được có khóa lạ ở bất cứ đâu. Xem trước trên trang quản trị (mục 5) cho biết mọi lỗi bằng tiếng Việt.

### Một plugin có nhiều thao tác

Với [schema 2](../schema/plugin-v2.schema.json), khai báo từ 1 đến 20 phần tử trong `operations`. Mỗi phần tử có `id` riêng trong gói, `kind` là `action` và một `title` để người dùng tìm trong trình soạn quy trình. Đặt `config`, `reads`, `writes`, `ports` và `tryResult` trong từng thao tác. Các thông tin chung như phiên bản, giấy phép và đích gửi dữ liệu thuộc về gói.

Ví dụ [Đào tạo](../../app/server/plugins/__tests__/fixtures/training-tools.json) tạo hai khối. **Kiểm tra mã học viên** nhận mã, đọc định dạng và trả một trong hai nhánh. **Tính học phí** nhận số buổi và đơn giá. Xem [hàm xử lý](../product-rediscovery/proof/canvas/logic.mts) và chạy lệnh sau từ thư mục gốc để thử cả hai bằng dịch vụ mẫu và máy chủ cục bộ.

```sh
bash docs/product-rediscovery/proof/canvas/plugin.sh
```

Khi thử gói của bạn bằng `scripts/plugin-thu.mts`, thêm `--operation <id>` và đặt `main.mts` hoặc `main.mjs` cạnh bản kê khai. Dịch vụ nhận thêm `job.operation` và `job.version`. Hãy kiểm tra cả hai trước khi xử lý. Nếu không nhận ra thao tác, báo lỗi và dừng việc đó. Kết quả phải khớp với cổng và dữ liệu đầu ra của đúng thao tác đã chọn.

Mỗi khối dùng schema 2 lưu cả mã thao tác và phiên bản đầy đủ. Hệ thống chặn thay bản kê khai đang được quy trình đã triển khai sử dụng, kể cả khi chỉ đổi phiên bản nhỏ. Quy tắc theo phiên bản lớn trong mục 6 áp dụng cho schema 1.

## 2. Vòng nhận việc

Dịch vụ của bạn đăng nhập Keycloak bằng client `plugin-<id>` (client credentials), rồi gọi API plugin của BFF qua cổng với `Authorization: Bearer <token>`. API đầy đủ: [`docs/schema/plugin-api.openapi.yaml`](../schema/plugin-api.openapi.yaml) (OpenAPI 3.1). Mỗi plugin tối đa 120 lượt gọi mỗi phút; thân yêu cầu tối đa 256 KB.

Lấy token (dịch vụ mẫu gọi địa chỉ nội bộ của Keycloak trong mạng Docker, `http://keycloak:8080/auth/realms/placetflow/protocol/openid-connect/token`; realm đặt `frontendUrl` nên claim `iss` vẫn đúng):

```
curl -s "$KEYCLOAK_TOKEN_URL" -d grant_type=client_credentials \
  -d client_id=plugin-mst-check --data-urlencode "client_secret=$PLUGIN_CLIENT_SECRET"
```

Làm mới token trước khi hết hạn; gặp `401` thì lấy token mới rồi thử lại một lần.

**Nhận việc** `POST /api/plugin/jobs/acquire` (gửi thân `{}`). Trả tối đa một việc, khóa cho plugin trong 5 phút:

```json
{ "jobs": [ { "jobId": "7d2f5a90-...", "config": { "allowBranch": "yes" }, "inputs": { "taxCode": "0300588569" } } ] }
```

Không có việc thì `{ "jobs": [] }`: chờ vài giây rồi hỏi lại. `config` chỉ có các `id` bạn khai trong `config`; `inputs` chỉ có các `id` bạn khai trong `reads`, giá trị là trường của hồ sơ mà người vẽ đã gắn (`null` nếu trường trống). Bạn không nhận mã quy trình, người gửi hay biến nào khác.

**Hoàn thành** `POST /api/plugin/jobs/{jobId}/complete`:

```json
{ "port": "valid", "writes": { "normalized": "0300588569" } }
```

Thân phải có đúng hai khóa `port` và `writes`; `port` là một `id` trong `ports`; `writes` có đúng các `id` đã khai, đúng kiểu (chữ tối đa 2000 ký tự, số nguyên an toàn). Thành công trả `{ "ok": true }` và hồ sơ đi tiếp theo cổng đó. Sai bản kê khai thì `400` với lý do bằng tiếng Việt, ví dụ:

```json
{ "message": "port không nằm trong danh sách ports của plugin" }
```

và việc bị báo lỗi (thử lại sau 1 phút), BFF ghi một lần chạy `rejected`. Việc không thuộc plugin (đang khóa bởi plugin khác, hoặc đã hết khóa) thì `403`.

**Báo lỗi** `POST /api/plugin/jobs/{jobId}/fail` với `{ "message": "Máy chủ thuế không trả lời" }` (1 đến 500 ký tự): việc được trả lại, thử lại sau 1 phút, mỗi lần bớt một lượt thử; hết lượt thì Flowable đặt việc vào hàng việc chết (dead letter). Đừng đưa dữ liệu nhạy cảm vào `message`.

Khi dịch vụ ngoại tuyến, việc nằm chờ ở Flowable và hồ sơ hiện đang chờ ở bước đó. Nhật ký chạy của plugin (xem trang quản trị) ghi mỗi lần hoàn thành (`done`), bị từ chối (`rejected`) và báo lỗi (`failed`, kể cả khi BFF không chuẩn bị được dữ liệu); lần nhận việc thành công không ghi dòng nào. Mã `mst-check/main.py` (Python) và `mau-node/main.mts` (Node) là vòng lặp mẫu: nhận việc, kiểm, hoàn thành; gặp lỗi mạng thì chờ 6, 12, 24 rồi 30 giây.

## 3. Thử trong trình soạn quy trình

Plugin đã cài và bật sẽ hiện ở nhóm **Plugin** trong bảng khối, kèm nhãn `id@version`. Kéo khối vào sơ đồ, điền `config`, gắn mỗi mục `reads` với một trường của biểu mẫu. Chạy thử trong trình soạn quy trình không gọi dịch vụ của bạn: bước plugin ghi `tryResult.writes` và đi theo cổng `tryResult.port`, và người chạy thử có thể chọn cổng khác để thử nhánh còn lại. Vì vậy hãy đặt `tryResult` có nghĩa với người xem. Triển khai bị chặn khi plugin chưa cài hoặc đang tắt (`plugin-missing`), phiên bản lớn khác với khối (`plugin-major`), một mục `reads` chưa gắn hoặc sai kiểu (`plugin-input`), hay thiếu `config` bắt buộc (`plugin-config`).

Khi quy trình thật chạy, kết quả nằm ở biến `pl_<mãBước>_port` và `pl_<mãBước>_<writeId>`. Các tên bắt đầu bằng `pl_` và `plugin_` là của hệ thống; trường biểu mẫu không được dùng.

## 4. Quy tắc an toàn

Plugin **nhận**:
- Chỉ `config` và `inputs` đã khai (mục 2). Không có mã quy trình, người gửi, tệp đính kèm hay biến khác.

Plugin **được ghi**:
- Chỉ qua `complete`, và chỉ đúng `port` và `writes` đã khai. Tệp đính kèm không phải đầu vào của plugin.
- Plugin không gửi được BPMN hay XML, không gọi Flowable và không có quyền người dùng nào: token plugin chỉ dùng được ở `/api/plugin/*`, token người dùng không dùng được ở đó.

Bí mật:
- Secret của client chỉ hiện một lần lúc cài. Giữ nó trong biến môi trường hay kho bí mật của nơi chạy dịch vụ, không đưa vào git, không ghi log; log chỉ nên có mã việc và kết quả, không có dữ liệu của hồ sơ (mẫu `mst-check` làm đúng như vậy).
- Lộ secret thì quản trị viên bấm "Cấp lại secret" ở trang quản trị; secret cũ ngừng dùng được cho lần đăng nhập mới.
- `egress` là lời khai, lõi không ép được. Quản trị viên nên đọc nó trước khi cài và chỉ cài plugin mình tin.

Về thuật toán của plugin mẫu: các hệ số kiểm chữ số kiểm tra của mã số thuế trong `mst.py` lấy từ một công cụ của bên thứ ba, không phải văn bản chính thức. Thông tư chỉ nói chữ số thứ 10 là số kiểm tra mà không công bố thuật toán; đầu `mst.py` ghi rõ nguồn. Đừng xem kết quả "hợp lệ" của mẫu là xác nhận của cơ quan thuế.

## 5. Cài và vận hành

Quản trị hệ thống mở trang Plugin, dán hoặc tải lên `plugin.json`, đọc bản xem trước (dữ liệu nhận, dữ liệu ghi, cổng, `egress`, giấy phép, lỗi), rồi cài. Lần đầu, trang hiện `clientId` và `secret` một lần với nút chép. Một số điểm cần biết:
- Client Keycloak `plugin-<id>` đã có sẵn mà chưa khóa chặt (có luồng đăng nhập, công khai, hoặc không phải client dịch vụ) thì cài bị từ chối; sửa hoặc xóa client đó rồi cài lại.
- Client đã có sẵn và đã khóa chặt thì cài thành công nhưng `secret` là `null` kèm thông báo: bấm "Cấp lại secret".
- Cùng `id` và cùng phiên bản lớn thì cài lại là nâng cấp, giữ client và secret.
- Tắt plugin: trang cho biết các quy trình đang dùng. Gỡ cài đặt chỉ được khi plugin đã tắt và không còn quy trình nào dùng; lõi xóa luôn client Keycloak `plugin-<id>`.

Chạy dịch vụ mẫu: xem [README của mst-check](../../plugins/mst-check/README.md) và [Cấu hình](CONFIGURATION.md#plugin-mẫu-kiểm-mã-số-thuế).

## 6. Nâng cấp và xuất bản

- **SemVer.** Thêm cổng hay trường tùy chọn là bản nhỏ; đổi hoặc bỏ cổng, `reads`, `writes` là bản lớn. Topic của khối là `plugin.<id>.v<phiên bản lớn>`. Cài phiên bản lớn mới bị chặn (`409`, kèm danh sách quy trình) khi còn quy trình đã triển khai dùng bản lớn cũ.
- **Giấy phép.** Ghi `license` bằng mã SPDX và thêm tiêu đề SPDX vào tệp mã nguồn của bạn.
- **Danh mục.** Một danh mục là thư mục có `index.json` (lược đồ 1: `name`, `generatedAt`, `expires`, `plugins` kèm `sha256` của từng `plugin.json`, `revoked`), `index.json.sig`, và các bản kê khai ở `plugins/<id>/<phiên bản>/plugin.json`. Quản trị viên khai địa chỉ `index.json` trong `PLUGIN_CATALOGS` (cách nhau bằng dấu phẩy). Hệ thống chỉ nhận https; http chỉ khi tên máy nằm trong `PLUGIN_CATALOG_HTTP_HOSTS`; không theo chuyển hướng, từ chối địa chỉ nội bộ (máy chủ khai trong `PLUGIN_CATALOG_HTTP_HOSTS` được dùng địa chỉ LAN riêng 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, fc00::/7, nhưng loopback, link-local và địa chỉ metadata vẫn bị chặn; địa chỉ IPv6 viết trong ngoặc vuông), chờ tối đa 10 giây mỗi lần tải. Trang Plugin làm mới danh mục tối đa 10 phút một lần (có nút làm mới ngay) và hiện từng bản với trạng thái `chua-cai`, `da-cai`, `co-ban-moi`, `cu-hon` (cũ hơn bản đang dùng, không cài được), `nguon-khac` (đã cài từ nguồn khác, phải xác nhận thay nguồn) hoặc `bi-thu-hoi`. Danh mục hết hạn (`expires`) hoặc cũ hơn bản đã lưu thì bị từ chối. Máy không ra mạng dùng gói ngoại tuyến (bên dưới); cài thẳng từ địa chỉ một `plugin.json` không ký cũng được nhưng phải xác nhận rõ, và dán hoặc tải `plugin.json` lên vẫn dùng được.
- **Ký số.** `index.json.sig` có một dòng `<keyId> <chữ ký Ed25519 base64>`. Hệ thống chỉ tin khóa khai trong `PLUGIN_TRUSTED_KEYS`: `<keyId>:<khóa công khai thô 32 byte, base64>`, nhiều khóa cách nhau bằng dấu phẩy. Chữ ký sai, `keyId` lạ hoặc không có khóa nào cấu hình thì danh mục bị từ chối và không cài được gì từ đó.
- **Mức tin.** Mỗi mục có `trust` là `chinh-thuc`, `da-kiem` hoặc `cong-dong`. Giá trị do người phát hành danh mục tự đặt trong `catalog.json` và chỉ hiện cho quản trị viên như một nhãn, không phải bảo đảm; điều thật sự được kiểm là chữ ký và mã băm sha256 của bản kê khai.
- **Thu hồi.** Thêm `{ "id": "<id>", "versions": ["1.0.0"], "reason": "<lý do>", "at": "2026-11-24T00:00:00Z" }` vào `revoked.json` (tệp là một danh sách JSON `[ ... ]`; `at` là thời điểm UTC dạng ISO 8601, bắt buộc), xóa thư mục `plugins/<id>/<phiên bản bị thu hồi>` (một bản không được vừa liệt kê vừa bị thu hồi, `build` sẽ từ chối), dựng và ký lại. Sau khi làm mới và kiểm được chữ ký, bản bị thu hồi không còn trong danh sách bản của danh mục, nhưng nếu nó đang cài từ chính danh mục này thì mục của nó ở tab Danh mục vẫn hiện trạng thái `bi-thu-hoi` kèm lý do (thu hồi của danh mục khác không tính). Nếu nó đang bật thì bị tắt với lý do `Bị thu hồi: <reason>` (ghi cả vào nhật ký chạy, hiện ở thẻ Đã cài) và không bật lại được. Thẻ Đã cài cũng ghi "n lần chạy bằng bản bị thu hồi" kèm mã các hồ sơ đã đi qua bản đó, lấy từ nhật ký chạy, để người duyệt tìm lại. Quản trị viên cập nhật lên bản sửa từ cùng danh mục: plugin vẫn tắt, câu trả lời của lệnh cài có `replaceContainer: true` và trang nhắc phải thay container cũ (có thể vẫn đang chạy) bằng lệnh chạy hiện ra, rồi bấm Bật. Hệ thống không tự bật lại vì lõi không chạy được container.
- **Công cụ `scripts/plugin-ky.mts`** (chỉ dùng thư viện chuẩn):
  - `keygen <thư mục>`: tạo cặp khóa Ed25519, ghi khóa riêng `<keyId>.key` (PKCS8 PEM, quyền 600) vào thư mục và in một dòng cho `.env`, ví dụ `PLUGIN_TRUSTED_KEYS=338724b62ee33b61:BDbgmpuswtIytOczFyIBGAW2mZNrLzY7diprrDb25c4=` (`keyId` là 16 chữ số hex). Thư mục phải nằm ngoài kho git, lệnh từ chối nếu không; đừng đưa khóa riêng vào git.
  - `build <thư mục danh mục>`: duyệt `plugins/<id>/<phiên bản>/plugin.json`, kiểm từng bản kê khai (`id` và `version` phải khớp tên thư mục), giữ `revoked.json`, ghi `index.json` với `sha256`; `generatedAt` là bây giờ, `expires` sau 365 ngày.
  - `sign <thư mục danh mục> <tệp khóa>`: ghi `index.json.sig`; chỉ ký khi `index.json` hợp lệ; tệp khóa phải ở quyền 600 (`keygen` đã đặt sẵn).
  - `verify <thư mục danh mục> <dòng PLUGIN_TRUSTED_KEYS>`: kiểm như hệ thống kiểm lúc tải danh mục (chữ ký bằng khóa đã cho, luật của `index.json`, hạn dùng, sha256 của từng bản kê khai trong thư mục); không có đối số thứ hai thì đọc biến môi trường `PLUGIN_TRUSTED_KEYS`. Chạy trước khi đưa danh mục lên máy chủ.
  - `bundle <thư mục danh mục> <ra.json>`: gói ngoại tuyến gồm index, chữ ký và các bản kê khai (tối đa 4 MB); quản trị viên tải lên ở trang Plugin.
- **`catalog.json`.** Tệp tùy chọn `<thư mục danh mục>/catalog.json` đặt tên và tác giả cho cả danh mục: `{ "name": "Danh mục của tôi", "author": { "name": "Tên bạn" }, "trust": "cong-dong" }`. Không có tệp thì `name` là "Danh mục plugin", `author.name` là "Không rõ", `trust` là `cong-dong`.
- **Tự dựng danh mục.** `keygen`, đặt `catalog.json` và các bản kê khai, `build`, `sign`, đưa cả thư mục lên máy chủ https, rồi thêm địa chỉ `index.json` vào `PLUGIN_CATALOGS` và dòng khóa vào `PLUGIN_TRUSTED_KEYS`. Phải dựng và ký lại trước `expires`. Giới hạn: `index.json` tối đa 1 MB, 500 plugin, 500 mục thu hồi; bản kê khai tối đa 64 KB. Danh mục chính thức và cách gửi plugin: [`catalog/README.md`](../../catalog/README.md); thiết kế: [ADR 0014](../adr/0014-danh-muc-plugin.md).
- **Đăng lên kho cộng đồng.** Ngoài danh mục chính thức, bạn có thể đăng plugin hoặc gói quy trình lên kho cộng đồng PlacetFlow (xem [`hub/README.md`](../../hub/README.md)): đăng nhập bằng GitHub, tải `plugin.json` (hoặc các tệp của gói) lên, hệ thống kiểm bằng đúng bộ kiểm của lõi và báo lỗi tiếng Việt. Người duyệt xem rồi duyệt; mục đã duyệt vào danh mục có ký của kho. Mỗi người tối đa 20 lần tải lên mỗi 24 giờ; chỉ chủ tên được đăng bản mới, và bản mới phải cao hơn mọi bản đã duyệt. Doanh nghiệp tin kho này bằng cách thêm địa chỉ danh mục và khóa của kho vào `PLUGIN_CATALOGS`, `PLUGIN_TRUSTED_KEYS` ([Cấu hình](CONFIGURATION.md)).
- **Gói ngành** có thể đòi plugin trong `goi.json` (`plugins: [{ "id": "mst-check", "minVersion": "1.0.0" }]`). Xem trước và cài gói báo lỗi cho từng plugin chưa cài, đang tắt hoặc thấp hơn `minVersion`; gói không bao giờ tự cài plugin.

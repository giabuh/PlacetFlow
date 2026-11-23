<!-- SPDX-License-Identifier: Apache-2.0 -->
# Viết một plugin

Plugin là một khối mới trên khung vẽ quy trình, do cộng đồng viết và chạy ở ngoài lõi: một bản kê khai `plugin.json` cộng một dịch vụ tự chạy (ngôn ngữ nào cũng được, container riêng hoặc máy văn phòng). Lõi đọc bản kê khai để hiện khối; khi quy trình chạy tới khối, dịch vụ của bạn lấy việc từ BFF, làm, rồi trả kết quả. Lý do thiết kế ở [ADR 0012](../adr/0012-plugin-ngoai-loi.md). Ví dụ đầy đủ: [`plugins/mst-check`](../../plugins/mst-check/README.md) (Python, chỉ dùng thư viện chuẩn). Mẫu để bắt đầu: [`plugins/mau-node`](../../plugins/mau-node/README.md) (Node 20, chỉ dùng thư viện chuẩn).

## 0. Quy trình làm một plugin

1. **Mẫu.** Chép `plugins/mau-node` thành `plugins/<tên-của-bạn>`, đổi `id`, `title` và các mục `reads`, `writes`, `ports` trong `plugin.json`, rồi sửa `logic.mjs` (phần thuần, không mạng) và `logic.test.mjs`. Chạy `node --test plugins/<tên>/logic.test.mjs`.
2. **Kiểm bản kê khai** (không cần mạng, không cần hệ thống): `node scripts/plugin-kiem.mjs plugins/<tên>/plugin.json`. Lệnh chạy đúng bộ kiểm mà BFF chạy lúc cài, in từng lỗi bằng tiếng Việt và thoát mã 1 nếu có lỗi.
3. **Chạy thử tại chỗ**: `node scripts/plugin-thu.mjs plugins/<tên>/plugin.json --input '{"soDienThoai":"0912 345 678"}'` (thêm `--config '{...}'` nếu có `config`, `--timeout <ms>`, mặc định 30000). Lệnh dựng một máy chủ giả tại `http://127.0.0.1:18765` thay cho Keycloak và `/api/plugin/jobs/*`, chạy `main.mjs` của bạn, đưa cho nó một việc với dữ liệu vào đã cho, rồi kiểm kết quả đúng như BFF (cổng, khóa `writes`, kiểu, độ dài; dùng chung mã với `broker.js`). Kết quả được chấp nhận thì thoát mã 0; cổng hay khóa ghi không khai báo, hoặc dịch vụ không hoàn thành trong thời hạn, thì in lý do và thoát mã 1. Mẫu bằng ngôn ngữ khác vẫn chạy thử được nếu có `main.mjs`; nếu không, tự chạy dịch vụ với `PLACETFLOW_URL=http://127.0.0.1:18765` và `KEYCLOAK_TOKEN_URL=http://127.0.0.1:18765/token`.
4. **Đóng ảnh container** và ghi lại digest: `docker build -t <tên> plugins/<tên>`, đẩy lên kho ảnh rồi lấy dạng `<tên-ảnh>@sha256:<64 chữ số hex>`. Bản kê khai khai ảnh ở `runtime.image` và chỉ nhận dạng có digest (`^[a-z0-9./_:-]+@sha256:[0-9a-f]{64}$`, tối đa 300 ký tự).
5. **Xuất bản**: gửi pull request vào kho danh mục cộng đồng, hoặc tự dựng một danh mục có ký (mục 6).
6. **Quản trị viên cài từ danh mục** ở trang Plugin (mục 5).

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
| `schema` | Luôn là `1`. |
| `id` | Mã plugin: chữ thường, số, gạch ngang (`^[a-z0-9]+(-[a-z0-9]+)*$`), tối đa 29 ký tự (client Keycloak `plugin-<id>` phải vừa 36 ký tự). Đổi `id` là một plugin khác. |
| `version` | SemVer 2.0 (`1.0.0`). Cùng phiên bản lớn thì nâng cấp thẳng; đổi phiên bản lớn là topic khác (xem mục 6). |
| `license` | Mã SPDX (ví dụ `Apache-2.0`, `MIT`). |
| `title`, `description` | Tên hiện trên khối (tối đa 60 ký tự) và mô tả (tối đa 300). |
| `config` | Cài đặt người vẽ điền trên từng khối. Mỗi mục có `id`, `label`, `type` (`string`, `long` hoặc `enum`; `enum` cần 1 đến 30 `options` dạng `{ value, label }`), `required`. Tối đa 20 mục. |
| `reads` | Dữ liệu khối nhận. Người vẽ gắn mỗi mục với một trường của quy trình. Kiểu `string` hoặc `long`. Tối đa 20 mục. |
| `writes` | Dữ liệu khối trả lại, để các bước sau dùng. Kiểu `string` hoặc `long`. Tối đa 20 mục; `id` không được là `port`. |
| `ports` | Các cổng ra của khối (1 đến 5), mỗi cổng `id` và `label` (tối đa 40 ký tự). Quy trình rẽ nhánh theo cổng. |
| `tryResult` | Kết quả giả khi chạy thử trên khung vẽ: một cổng có trong `ports` và đúng các `writes` đã khai, đúng kiểu. Chạy thử không bao giờ gọi plugin. |
| `egress` | Tối đa 20 tên máy chủ (không có `http://`, không có đường dẫn) mà dịch vụ sẽ gửi dữ liệu tới. Lõi hiện cho quản trị viên đọc nhưng không ép được. Hãy khai thật. |

`id` của mục trong `config`, `reads`, `writes` bắt đầu bằng chữ cái, chỉ gồm chữ và số, tối đa 40 ký tự, không trùng nhau trong cùng danh sách. Cả tệp tối đa 64 KB và không được có khóa lạ ở bất cứ đâu. Xem trước trên trang quản trị (mục 5) cho biết mọi lỗi bằng tiếng Việt.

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

Khi dịch vụ ngoại tuyến, việc nằm chờ ở Flowable và hồ sơ hiện đang chờ ở bước đó. Nhật ký chạy của plugin (xem trang quản trị) ghi mỗi lần hoàn thành (`done`), bị từ chối (`rejected`) và báo lỗi (`failed`, kể cả khi BFF không chuẩn bị được dữ liệu); lần nhận việc thành công không ghi dòng nào. Mã `mst-check/main.py` (Python) và `mau-node/main.mjs` (Node) là vòng lặp mẫu: nhận việc, kiểm, hoàn thành; gặp lỗi mạng thì chờ 6, 12, 24 rồi 30 giây.

## 3. Thử trên khung vẽ

Plugin đã cài và bật sẽ hiện ở nhóm **Plugin** trong bảng khối, kèm nhãn `id@version`. Kéo khối vào sơ đồ, điền `config`, gắn mỗi mục `reads` với một trường của biểu mẫu. Chạy thử trên khung vẽ không gọi dịch vụ của bạn: bước plugin ghi `tryResult.writes` và đi theo cổng `tryResult.port`, và người chạy thử có thể chọn cổng khác để thử nhánh còn lại. Vì vậy hãy đặt `tryResult` có nghĩa với người xem. Triển khai bị chặn khi plugin chưa cài hoặc đang tắt (`plugin-missing`), phiên bản lớn khác với khối (`plugin-major`), một mục `reads` chưa gắn hoặc sai kiểu (`plugin-input`), hay thiếu `config` bắt buộc (`plugin-config`).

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
- Tắt plugin: trang cho biết các quy trình đang dùng. Chưa có gỡ cài đặt.

Chạy dịch vụ mẫu: xem [README của mst-check](../../plugins/mst-check/README.md) và [Cấu hình](CONFIGURATION.md#plugin-mẫu-kiểm-mã-số-thuế).

## 6. Nâng cấp và xuất bản

- **SemVer.** Thêm cổng hay trường tùy chọn là bản nhỏ; đổi hoặc bỏ cổng, `reads`, `writes` là bản lớn. Topic của khối là `plugin.<id>.v<phiên bản lớn>`. Cài phiên bản lớn mới bị chặn (`409`, kèm danh sách quy trình) khi còn quy trình đã triển khai dùng bản lớn cũ.
- **Giấy phép.** Ghi `license` bằng mã SPDX và thêm tiêu đề SPDX vào tệp mã nguồn của bạn.
- **Danh mục.** Plugin được phát hành qua danh mục: một thư mục `plugins/<id>/<phiên bản>/plugin.json` cùng tệp `index.json` liệt kê từng phiên bản kèm mã băm sha256, và `revoked.json` cho các bản bị thu hồi. Quản trị viên khai địa chỉ danh mục trong `PLUGIN_CATALOGS` và trang Plugin hiện từng bản với trạng thái chưa cài, đã cài, có bản mới hay bị thu hồi; bản bị thu hồi mà đang bật thì bị tắt kèm lý do. Muốn cài bằng tay vẫn có thể dán hoặc tải lên `plugin.json`.
- **Ký số.** Danh mục có chữ ký Ed25519 trong `index.json.sig` (một dòng `<keyId> <chữ ký base64>`). Hệ thống chỉ tin khóa công khai khai trong `PLUGIN_TRUSTED_KEYS` (`<keyId>:<khóa công khai thô 32 byte, base64>`, cách nhau bằng dấu phẩy); mức tin là `chinh-thuc`, `da-kiem` hoặc `cong-dong`. Công cụ `scripts/plugin-ky.mjs` làm việc ký: `keygen <thư mục>` sinh khóa và in dòng `.env` cho khóa công khai, `build <thư mục danh mục>` kiểm từng bản kê khai rồi ghi `index.json`, `sign <thư mục danh mục> <tệp khóa>` ghi `index.json.sig`, `bundle <thư mục danh mục> <ra.json>` tạo gói dùng ngoại tuyến. Giữ tệp khóa riêng ngoài git.
- **Tự dựng danh mục.** Chạy `plugin-ky.mjs build` rồi `sign`, đặt cả thư mục lên một máy chủ https (máy chủ http chỉ dùng được nếu tên nằm trong `PLUGIN_CATALOG_HTTP_HOSTS`), thêm địa chỉ vào `PLUGIN_CATALOGS` và khóa công khai vào `PLUGIN_TRUSTED_KEYS`. Giới hạn: `index.json` tối đa 1 MB, 500 plugin, 500 mục thu hồi; mỗi bản kê khai tối đa 64 KB; gói ngoại tuyến tối đa 4 MB.
- **Gói ngành** có thể đòi plugin trong `goi.json` (`plugins: [{ "id": "mst-check", "minVersion": "1.0.0" }]`). Xem trước và cài gói báo lỗi cho từng plugin chưa cài, đang tắt hoặc thấp hơn `minVersion`; gói không bao giờ tự cài plugin.

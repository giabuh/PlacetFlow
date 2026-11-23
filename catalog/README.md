<!-- SPDX-License-Identifier: Apache-2.0 -->
# Danh mục plugin chính thức

Thư mục này là danh mục plugin do nhóm PlacetFlow ký. Trang quản trị Plugin đọc `index.json`, kiểm chữ ký trong `index.json.sig`, rồi cho cài từng plugin. Cách viết plugin: [Viết một plugin](../docs/guides/VIET_PLUGIN.md); quyết định thiết kế: [ADR 0014](../docs/adr/0014-danh-muc-plugin.md).

## Khóa chính thức

| | |
|---|---|
| Mã khóa (`keyId`) | `338724b62ee33b61` |
| Khóa công khai (Ed25519, 32 byte, base64) | `BDbgmpuswtIytOczFyIBGAW2mZNrLzY7diprrDb25c4=` |
| Dòng cho `.env` | `PLUGIN_TRUSTED_KEYS=338724b62ee33b61:BDbgmpuswtIytOczFyIBGAW2mZNrLzY7diprrDb25c4=` |

`scripts/init-env.sh` thêm dòng này vào `.env` mới (không đổi `.env` đã có). Để dùng danh mục này, đặt thêm `PLUGIN_CATALOGS=https://raw.githubusercontent.com/giabuh/PlacetFlow/main/catalog/index.json`. Khóa riêng nằm ở máy người duy trì, không nằm trong repo.

## Gửi một plugin

Mở pull request thêm `plugins/<id>/<phiên bản>/plugin.json` (không sửa các tệp `index.json`, `index.json.sig`: người duy trì dựng và ký lại sau khi nhận). Người duyệt kiểm:

1. **Bản kê khai:** `node scripts/plugin-kiem.mjs <plugin.json>` không báo lỗi; `id`, `version` (SemVer), `author` hợp lệ; phiên bản mới không trùng phiên bản đã phát hành.
2. **Giấy phép:** `license` là mã SPDX, mã nguồn plugin công khai và dùng được theo giấy phép đó.
3. **Ảnh container:** `runtime.image` ghim bằng sha256 (`...@sha256:<64 ký tự hex>`), ảnh dựng lại được từ mã nguồn công khai.
4. **Dữ liệu:** mỗi mục trong `reads` và `writes` có lý do rõ ràng; plugin không đòi nhiều hơn việc nó làm.
5. **Egress:** mọi máy chủ plugin gọi ra đều được liệt kê trong `egress`. Danh sách này chỉ là lời khai (xem [LIMITATIONS.md](../docs/LIMITATIONS.md#plugin)), nên người duyệt đọc mã để đối chiếu.

## Dựng và ký lại danh mục

```bash
node scripts/plugin-ky.mjs build catalog          # ghi index.json (đọc catalog.json, plugins/, revoked.json)
node scripts/plugin-ky.mjs sign catalog <tệp-khóa-riêng>   # ghi index.json.sig
```

`index.json` hết hạn sau một năm kể từ lúc dựng; dựng và ký lại trước hạn. Thu hồi một bản: thêm `{ "id": "<id>", "versions": ["<phiên bản>"], "reason": "<lý do>", "at": "<thời điểm UTC ISO 8601, ví dụ 2026-11-24T00:00:00Z>" }` vào `revoked.json`, dựng và ký lại; mọi hệ thống làm mới danh mục sẽ tắt bản đó và ghi lý do.

## Tự dựng bản sao

Sao chép cả thư mục này lên máy chủ của bạn (https; http chỉ khi tên máy nằm trong `PLUGIN_CATALOG_HTTP_HOSTS`), giữ nguyên `index.json` và `index.json.sig` để chữ ký còn đúng, rồi đặt `PLUGIN_CATALOGS` trỏ tới `index.json` của bản sao. Danh mục riêng: tạo khóa bằng `node scripts/plugin-ky.mjs keygen <thư mục>`, dựng và ký bằng khóa đó, thêm dòng `PLUGIN_TRUSTED_KEYS` do lệnh in ra.

## Gói ngoại tuyến

Máy không ra được Internet vẫn cài được plugin: ở máy có mạng chạy

```bash
node scripts/plugin-ky.mjs bundle catalog catalog-bundle.json
```

rồi tải `catalog-bundle.json` (tối đa 4 MB) lên ở trang quản trị Plugin, mục danh mục. Gói chứa `index.json`, chữ ký và các bản kê khai; hệ thống kiểm chữ ký như với danh mục trực tuyến.

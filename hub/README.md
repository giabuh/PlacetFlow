<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kho mẫu PlacetFlow (Hub)

Một Cloudflare Worker cùng D1 và giao diện Vue: cộng đồng đăng quy trình, ứng dụng, mẫu sổ và tiện ích mở rộng (plugin); doanh nghiệp tìm, xem và tải về. Mục đã duyệt được ký thành danh mục `index.json` đúng định dạng lõi PlacetFlow đã đọc được ([ADR 0014](../docs/adr/0014-danh-muc-plugin.md)). Hub không chạy plugin và không cài gì thay doanh nghiệp.

## Chạy tại máy

```bash
cd hub
npm install
node ../scripts/plugin-ky.mts keygen ~/khoa-hub          # thư mục phải nằm ngoài kho git; in dòng PLUGIN_TRUSTED_KEYS=<keyId>:<khóa công khai>
cp .dev.vars.example .dev.vars                           # điền SESSION_SECRET, HUB_KEY_ID (keyId vừa in), HUB_MAINTAINERS (id GitHub, cách nhau bằng dấu phẩy), HUB_SIGNING_KEY (nội dung tệp .key, xuống dòng viết thành \n)
npx wrangler d1 migrations apply placetflow-hub --local
npm run dev                                              # build giao diện rồi chạy wrangler dev tại http://localhost:8787
```

Với `HUB_TEST_LOGIN=1`, mở `http://localhost:8787/auth/test?id=<id>&login=<tên>` để đăng nhập không cần GitHub (chỉ nhận máy `localhost`). Dữ liệu mẫu: `node scripts/seed.mts http://localhost:8787 "hub_s=<cookie>"` với cookie của một id trong `HUB_MAINTAINERS` (lấy từ phản hồi của `/auth/test`); chạy lại không đăng trùng. Tài khoản người duyệt không bị giới hạn 20 lần tải lên mỗi ngày.

Xem nhanh không cần Cloudflare: `npm run build`, rồi `node --import ./test/resolve-hub.mts test/serve.mts 5338` chạy kho trên cơ sở dữ liệu trong bộ nhớ.

## Triển khai lần đầu (người chủ làm, không có gì tự triển khai)

1. `npx wrangler login`; `npx wrangler d1 create placetflow-hub` rồi ghi `database_id` vào `wrangler.jsonc`; `npx wrangler d1 migrations apply placetflow-hub --remote`.
2. Tạo GitHub OAuth app với callback `https://<worker>.workers.dev/auth/callback`.
3. `wrangler secret put` cho `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`, `HUB_SIGNING_KEY`; đặt biến `HUB_KEY_ID`, `HUB_MAINTAINERS`, `HUB_NAME` trong `wrangler.jsonc`. Để `HUB_TEST_LOGIN` trống.
4. `npm run deploy` (= `vite build && wrangler deploy`), rồi chạy `node scripts/seed.mts https://<worker>.workers.dev "hub_s=<cookie người duyệt>"`.

Doanh nghiệp muốn tin kho này thì thêm vào `.env` của lõi: `PLUGIN_CATALOGS=https://<worker>.workers.dev/catalog/index.json` và dòng `<keyId>:<khóa công khai>` (lấy ở `/api/trust`) vào `PLUGIN_TRUSTED_KEYS`.

## Đổi khóa ký

1. `node ../scripts/plugin-ky.mts keygen <thư mục ngoài kho>`.
2. `wrangler secret put HUB_SIGNING_KEY` với khóa mới, đổi `HUB_KEY_ID` rồi triển khai lại.
3. Đăng nhập bằng tài khoản người duyệt và bấm **Ký lại danh mục** ở trang Kiểm duyệt (`POST /api/review/resign` bên dưới).
4. Doanh nghiệp thêm khóa mới vào `PLUGIN_TRUSTED_KEYS` rồi khởi động lại BFF; khóa cũ bỏ đi khi không còn dùng.

## Hướng dẫn kiểm duyệt

Trước khi bấm **Duyệt**, mở mục chờ và đọc phần cảnh báo, rồi kiểm:

- **Quyền và đường ra mạng của plugin.** `reads`, `writes`, `ports` đúng với mô tả; `egress` liệt kê đủ máy chủ plugin gọi tới và không đòi gì thừa. Hub không ép được `egress`: đó chỉ là lời khai.
- **Mã nguồn.** `repository` có thật, mở được và khớp với mô tả. Thiếu cả `repository` lẫn `runtime.image` là cảnh báo, không phải lỗi: kho vẫn hiện tiện ích nhưng ghi **Chưa cài được** và không đưa các bước cài. Nên hỏi lại người đăng.
- **Ảnh container.** `runtime.image` ghim bằng digest `sha256` và ảnh đó có thật; không có thẻ `:latest`.
- **Gói quy trình.** Không có dữ liệu cá nhân (họ tên, số điện thoại, email, mã số thuế thật); `nhan-vien.csv` chỉ có dòng tiêu đề và cột `truong` của `don-vi.csv` để trống. Hub chỉ kiểm cấu trúc: người duyệt phải xem các sơ đồ quy trình trong trang xem trước và các plugin gói đòi (`needs`).
- **Ứng dụng (`application.json`).** Hub nhận định dạng 1, 2 và 3. Định dạng 3 mang cả quy trình, trang, cấu trúc sổ và tiện ích cần có; nhóm, sổ, nguồn dữ liệu của nơi tạo được thay bằng vị trí trống. Việc mỗi vị trí nhóm được làm và những gì ứng dụng ghi, gửi ra ngoài hay xóa được đọc từ quy trình, không lấy theo lời của người đăng. Hub từ chối tệp còn email, số điện thoại, số tài khoản, khóa truy cập, địa chỉ mạng hay phép so sánh với tài khoản của một người, nhưng không nhận ra tên người trong nhãn và lời hướng dẫn: hãy đọc các trang ở phần xem trước.
- **Mẫu trang (`resource.json`, `kind: "page"`).** Chỉ gồm bố cục các khối. Hub từ chối biểu mẫu, mã sổ, quy trình liên kết, bộ lọc bước và quyền xem trang. Đọc nhãn và lời ghi chú ở phần **Mẫu trông như thế nào**.
- **Tên và phiên bản.** Tên không giả mạo mục chính thức; phiên bản cao hơn mọi bản đã duyệt.

Bị từ chối hay thu hồi thì ghi lý do 5–500 ký tự; thu hồi một plugin ký lại danh mục ngay và lõi của doanh nghiệp tự tắt plugin ở lần làm mới kế tiếp.

## Chạy kiểm thử

Một lần một bộ chạy, có giới hạn bộ nhớ:

```bash
cd hub
systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 600 node --import ./test/resolve-hub.mts --test "test/**/*.test.ts" 2>&1 | tail -20
```

Kiểm tra các màn hình bằng trình duyệt (sau `npm run build`): `docs/product-rediscovery/proof/hub.mts`. `src/web/theme.css` chép nguyên khối `@theme` và lớp `base` của `app/web/src/theme.css`; `test/theme.test.ts` báo lỗi khi hai tệp lệch nhau.

Kiểm tra từ đầu đến cuối với lõi đang chạy: `CORE_DIR=<thư mục lõi> scripts/e2e-core.sh` (cần `wrangler dev --ip 0.0.0.0` đã nạp dữ liệu mẫu). Script tạm sửa `.env` của lõi, dựng lại container `app` (khoảng một phút ngừng phục vụ) và khôi phục rồi dựng lại lần nữa khi thoát.

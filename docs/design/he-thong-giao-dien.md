<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hệ thống giao diện

Chuẩn giao diện của ứng dụng "Trình duyệt số" (`app/web`). Mọi lần chỉnh giao diện bám theo tài liệu này.

Phong cách: bảng điều khiển sáng, tối giản. Nền trắng, viền mảnh thay cho đổ bóng, chữ Inter, một màu nhấn xanh.
Khung trang gồm thanh bên 240px và thanh trên cùng.

## Muốn đổi giao diện thì sửa ở đâu

| Muốn đổi | Sửa ở | Ghi chú |
|---|---|---|
| Màu, cỡ chữ, độ đậm, bo góc, đổ bóng, điểm gãy, bề rộng | `app/web/src/theme.css`, khối `@theme` | Một nơi duy nhất. Đổi giá trị ở đây, mọi màn hình đổi theo. |
| Hình dạng một loại nút, thẻ, bảng, nhãn, hộp thoại | Component trong `app/web/src/ui/` | Mọi màn hình dùng chung component này. |
| Màu của một trạng thái (Đã duyệt, Từ chối...) | `app/web/src/ui/status.js` | Một trạng thái chỉ có một màu ở mọi nơi. |
| Mục điều hướng, tiêu đề và mô tả trang | `app/web/src/layout/nav.js` | |
| Bố cục một màn hình | `app/web/src/screens/*.vue` | Chỉ ghép component và class bố cục, không đặt giá trị riêng. |

Test `app/web/src/design.test.js` quét mọi tệp `.vue`, `.js` và hai trang HTML. Nó chặn mã màu `#…`, `rgb()`, giá trị
tùy ý dạng `w-[13px]`, cách viết biến CSS `bg-(--x)` và kích thước vượt bước 80 (320px) như `w-317`. Cần một giá trị
mới thì thêm token vào `@theme`, đừng viết thẳng vào template.

## Token

Bảng màu, bo góc và đổ bóng mặc định của Tailwind đã bị tắt. Template chỉ dùng được các token dưới đây.

### Màu

| Token (class `bg-…`, `text-…`, `border-…`) | Giá trị | Dùng cho |
|---|---|---|
| `canvas` | `#ffffff` | Nền trang, thẻ, popover; chữ trên nền đậm |
| `paper` | `#f5f5f5` | Nền phụ, nền hover |
| `paper-soft` | `#fafafa` | Hàng tiêu đề bảng, khối phụ không viền |
| `ash` | `#e5e5e5` | Viền mặc định của thẻ, bảng, đường chia |
| `smoke` | `#d4d4d4` | Viền ô nhập, viền nhấn mạnh |
| `ink` | `#0a0a0a` | Nền nút chính, ô dấu hiệu |
| `charcoal` | `#171717` | Chữ thân, tiêu đề |
| `slate`, `steel` | `#404040`, `#525252` | Chữ phụ |
| `fog` | `#737373` | Chữ mờ, mô tả, nhãn nhỏ |
| `silver` | `#a3a3a3` | Chỉ cho nhãn nhóm thanh bên và chi tiết trang trí |
| `blue` | `#2563eb` | Màu nhấn duy nhất: liên kết, mục đang chọn, biểu tượng |
| `blue-deep`, `blue-tint` | `#1e40af`, `#eaf2ff` | Chữ và nền của mục đang chọn |
| `green`, `green-tint` | `#15803d`, `#dcfce7` | Trạng thái tốt |
| `amber`, `amber-tint` | `#b45309`, `#fef3c7` | Trạng thái chờ, cần lưu ý, chuyển cấp |
| `red`, `red-deep`, `red-tint` | `#dc2626`, `#b91c1c`, `#fee2e2` | Nút nguy hiểm, lỗi, trạng thái xấu |
| `violet` | `#7c3aed` | Dự phòng cho nhãn phân loại |

### Chữ

Font Inter (biến thể variable, có tiếng Việt), cài qua npm và đóng vào bản build. Không tải từ máy chủ ngoài.

| Class | Cỡ | Dùng cho |
|---|---|---|
| `text-micro` | 11px | Nhãn nhỏ, chú thích, tiêu đề cột bảng |
| `text-small` | 12px | Mô tả phụ, nhãn ô nhập |
| `text-body` | 14px | Chữ thân (mặc định) |
| `text-title` | 15px | Tiêu đề thẻ |
| `text-heading` | 18px | Tiêu đề thanh trên |
| `text-page` | 24px | Tiêu đề trang |
| `text-stat` | 30px | Số lớn trên thẻ số liệu, kết luận kiểm chứng (kèm `tracking-stat`) |

Độ đậm: `font-normal` 400 cho chữ thân, `font-medium` 500 cho nút và nhãn nhấn mạnh, `font-semibold` 600 cho tiêu đề.

### Bo góc, đổ bóng, điểm gãy, bề rộng

- Bo góc: `rounded-pill` (nhãn, ảnh đại diện), `rounded-card` 12px (thẻ), `rounded-lg` 16px (khối lớn, hộp thoại),
  `rounded-button` 8px (nút, mục điều hướng), `rounded-input` 6px (ô nhập).
- Đổ bóng: `shadow-subtle` (nút chính), `shadow-ring` (ô nhập khi focus), `shadow-pop` (popover, hộp thoại, ngăn kéo).
  Thẻ không có bóng.
- Điểm gãy: `sm` 520px, `md` 760px (dưới mức này thanh bên thành ngăn kéo, bảng thành khối xếp dọc), `lg` 1100px.
- Bề rộng: `max-w-page` 1200px, `max-w-dialog` 420px, `max-w-verify` 560px, `w-toast` 320px.
- Khoảng cách theo bước 4px của Tailwind (`p-4` = 16px, `p-4.5` = 18px).

## Nên và không nên

- Viền `ash` 1px định hình khối; không dùng bóng đậm để nâng thẻ.
- Mỗi màn hình có nhiều nhất một nút `primary`. Màu `blue` chỉ để nhấn, không làm nền lớn.
- Không dùng `silver` cho chữ cần đọc (tương phản thấp).
- Chỉ dùng các bo góc đã khai báo.
- Không thêm phần tử trông như thật mà không hoạt động: số "so với kỳ trước" không có dữ liệu, chuông không có thông
  báo, ô chọn ngày không lọc gì.
- Không dùng logo, tên hay hình ảnh của sản phẩm khác.
- Giữ `label for`, `aria-*`, `role="alert"` cho lỗi và viền focus bàn phím.

## Component (`app/web/src/ui/`)

| Component | Thuộc tính chính | Khi nào dùng |
|---|---|---|
| `UiButton` | `variant`: `primary`, `secondary`, `danger`, `link`, `link-danger`; `size`: `md`, `sm`; `disabled` | Mọi nút. `danger` cho bước không hoàn tác; `link-danger` cho liên kết như "Thu hồi". |
| `UiPanel` | `title`, `description`, `flush`; slot `actions`, `footer` | Khung của mọi khối nội dung. `flush` khi thẻ chứa bảng. |
| `UiTable` | `columns` (`primary`, `actions`), `rows`, `rowKey`, `search`, `pageSize`, `empty`; slot `cell-<key>` | Danh sách. Tìm kiếm và phân trang trên dữ liệu đã tải. Dưới 760px mỗi dòng là một khối. |
| `UiBadge` | `tone`: `good`, `wait`, `bad`, `neutral`, `info` | Trạng thái. Lấy `tone` từ `toneOf()` trong `status.js`. |
| `UiStatCard` | `label`, `value`, `note` | Một con số thật. Không có dòng tăng/giảm. |
| `UiField` + `control`/`area` (`classes.js`) | `id`, `label`, `required`, `hint`, `wide` | Ô nhập, ô chọn, vùng văn bản. |
| `UiAlert` | `tone`: `error`, `info` | Thông báo nằm trên trang. Lỗi dùng `error` (`role="alert"`). |
| `UiDialog` | `open`, `title`, `description`, `danger`, `confirmLabel`, `confirmDisabled`, `busy` | Xác nhận một hành động, ví dụ thu hồi. Trang phía sau bị khóa (`inert`), Esc đóng, focus trở về nút đã mở hoặc nút đầu tiên còn lại trong dòng đó. Lỗi của hành động hiện bằng `UiAlert` ngay trong hộp thoại. |
| `toast()` + `UiToastStack` | `title`, `message`, `tone` | Báo một hành động đã xong. Lỗi thì dùng `UiAlert`, không dùng toast. |

Khung trang nằm ở `app/web/src/layout/`: `AppShell.vue`, `Sidebar.vue`, `Topbar.vue`. Trang kiểm chứng công khai
(`verify.html`, `verify.js`) không dùng Vue nhưng dùng cùng token.

## Xem thử

```bash
cd app && npm install && npm run dev:mock
```

Lệnh trên chạy giao diện với dữ liệu giả, không cần Keycloak hay BFF (http://localhost:5173). Tham số URL:
`?as=sv|ctsv|admin` chọn người đăng nhập, `?empty=1` để mọi danh sách rỗng, `?fail=/documents` làm một đường dẫn API
báo lỗi. Dữ liệu giả nằm trong `app/web/dev/` và không vào bản build.

- `http://localhost:5173/dev/gallery.html`: trang trưng bày mọi token và component. Thêm component mới thì thêm vào đây.
- `node web/dev/shots.mjs [màn hình…]`: chụp mọi màn hình ở 1440px và 390px vào `app/web/dev/shots/`, kiểm tra trang
  không cuộn ngang, Esc đóng ngăn kéo và hộp thoại, focus trở về đúng chỗ. Cần Playwright cài sẵn trên máy.

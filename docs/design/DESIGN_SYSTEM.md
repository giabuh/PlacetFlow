<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hệ thống giao diện

Chuẩn giao diện của ứng dụng "Trình duyệt số" (`app/web`). Mọi lần chỉnh giao diện bám theo tài liệu này.

Phong cách (Giao diện V2): bảng điều khiển sáng, tối giản. Nền trắng, viền mảnh thay cho đổ bóng, chữ Inter, một màu
nhấn xanh dương, không icon trang trí. Khung trang gồm thanh bên 240px và thanh trên cùng.

Tham chiếu hình ảnh: bản phác thảo V2 (`docs/design/giao-dien-v2-ban-phac-thao.png`). Số liệu trên bản phác thảo chỉ là
minh họa; màn hình thật chỉ hiện số mà API trả về.

## Muốn đổi giao diện thì sửa ở đâu

| Muốn đổi | Sửa ở | Ghi chú |
|---|---|---|
| Màu, cỡ chữ, độ đậm, bo góc, đổ bóng, điểm gãy, bề rộng | `app/web/src/theme.css`, khối `@theme` | Một nơi duy nhất. Đổi giá trị ở đây, mọi màn hình đổi theo. |
| Hình dạng một loại nút, thẻ, bảng, nhãn, hộp thoại | Component trong `app/web/src/ui/` | Mọi màn hình dùng chung component này. |
| Màu của một trạng thái (Đã duyệt, Từ chối...) | `app/web/src/ui/status.js` | Một trạng thái chỉ có một màu ở mọi nơi. |
| Mục điều hướng, tiêu đề và mô tả trang | `app/web/src/layout/nav.js` | |
| Bố cục một màn hình | `app/web/src/features/*/*.vue` (khung vẽ: `features/canvas/Canvas.vue` cùng `components/`) | Chỉ ghép component và class bố cục, không đặt giá trị riêng. |

Test `app/web/src/__tests__/design.test.js` quét mọi tệp `.vue`, `.js` và hai trang HTML. Nó chặn mã màu `#…`, `rgb()`, giá trị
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
| `ink` | `#0a0a0a` | Chữ đậm nhất; nền lớp phủ mờ sau hộp thoại (`bg-ink/32`). Không làm nền nút |
| `charcoal` | `#171717` | Chữ thân, tiêu đề |
| `slate`, `steel` | `#404040`, `#525252` | Chữ phụ |
| `fog` | `#666666` | Chữ mờ, mô tả, nhãn nhỏ (đạt tương phản AA ≥ 4,5:1 trên cả các nền nhạt như `amber-tint`) |
| `silver` | `#a3a3a3` | Chỉ cho chi tiết trang trí, không cho chữ cần đọc |
| `blue` | `#2563eb` | Màu nhấn duy nhất: nút chính, liên kết, mục đang chọn, bước đang chờ người, ô logo |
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
| `text-heading` | 18px | Tiêu đề thanh trên; tiêu đề nhóm trong một trang (nhóm phòng ban của danh mục quy trình, lời chào ở Tổng quan) |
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
- Viền `border-2` chỉ dùng cho vòng trạng thái của `UiStepCards` / `UiStepper`; khối và ô nhập vẫn viền 1px.
- Màu không bao giờ là cách duy nhất để báo trạng thái: kèm hình dạng (dấu ✓, vòng liền, vòng đứt, chấm), chữ, hoặc chữ ẩn
  cho trình đọc màn hình (`sr-only`).
- Không icon trang trí: không ký tự hay hình vẽ cạnh mục thanh bên, tiêu đề hay nút. Chỉ giữ ký hiệu mang thông tin:
  dấu ✓ của bước đã xong, chấm của bước đang chờ, số thứ tự của bước chưa tới.

## Màu trạng thái

Mọi nhãn trạng thái lấy tone từ `app/web/src/ui/status.js` (`TONES`, `toneOf`, `stepTone`), hiện bằng `UiBadge`.

| Tone | Màu | Nghĩa |
|---|---|---|
| `current` | xanh dương | Bước đang chờ một người xử lý |
| `system` | xám, viền đứt | Bước hệ thống tự chạy: tra cứu, kiểm luật, AI, cấp văn bản |
| `good` | xanh lá | Đã xong, đã duyệt, hợp lệ |
| `wait` | cam | Cổng điều kiện, bước "nếu cần", cần bổ sung, chờ lâu, hết hạn |
| `bad` | đỏ | Chỉ cho từ chối, thu hồi, lỗi |
| `neutral` | xám nhạt | Chưa tới, không rõ |

## Thanh bên

Ba nhóm, nhóm không có mục nào người dùng được mở thì ẩn: **Công việc** (Tổng quan, Hộp việc, Danh mục quy trình, Đề
nghị của tôi, Văn bản), **Thiết kế & vận hành** (Quản lý quy trình, Vướng mắc, Cài đặt), **Quản trị hệ thống** (Người
dùng, Đơn vị, Vai trò, Trạng thái hệ thống). Số cạnh một mục chỉ hiện khi API có số đó: Hộp việc đếm việc đang chờ,
Danh mục đếm quy trình người dùng được gửi. Các quy trình được gửi nằm trong trang Danh mục, không liệt kê trên thanh
bên. Khối thương hiệu **DX-OS** ở đầu thanh bên và nút **Ứng dụng** trên thanh trên (từ 640px trở lên) mở lại Cổng ứng dụng (`#/`).

## Cổng ứng dụng (Tầng 3)

Trang đầu tiên sau khi đăng nhập (`#/`, `Apps.vue`), hiển thị toàn màn hình ngoài `AppShell` (`max-w-portal` 960px). Đầu trang có logo **DX-OS** kèm tên tổ chức và nút **Đăng xuất**; phần giữa gồm lời chào `Chào {tên hiển thị}` và lưới ô ứng dụng từ `/api/apps` (3 cột ≥1100px, 2 cột ≥520px, 1 cột trên điện thoại). Mỗi ô là một thẻ liên kết (`<a>`) có icon nhận diện 48×48 (`AppIcon.vue`), tên, mô tả; ô `workspace` hiện huy hiệu số việc chờ duyệt khi lớn hơn 0; ô mở ứng dụng ngoài (`external: true`) có `target="_blank" rel="noopener"` và dấu `↗`.

## Tìm nhanh

Mở bằng `Ctrl+K` / `Cmd+K` ở bất kỳ màn hình nào hoặc nút **Tìm nhanh** trên thanh trên (`QuickSearch.vue`, hàm dựng và lọc ở `app/web/src/ui/quick-search.js`). Hộp thoại theo mẫu WAI-ARIA `combobox` + `listbox`, tìm không phân biệt dấu và chữ hoa/thường (`plain()` của `table.js`), di chuyển bằng `↑`/`↓`, `Enter` mở mục đang chọn, `Esc` đóng và trả focus về phần tử trước đó (`useModal` trong `modal.js`).

Nguồn dữ liệu được tìm theo thứ tự nhóm cố định (tối đa 5 mục mỗi nhóm, 20 mục tổng): **Việc** (`/api/tasks`), **Đề nghị** (`/api/requests`, `/api/handled`), **Văn bản** (`/api/documents`, tải lười lần đầu mở hộp tìm và làm mới khi bấm **Làm mới**), **Quy trình** (`/api/processes` người dùng được gửi) và **Trang** (`navGroupsFor` của `nav.js`). Khi ô tìm trống, hộp gợi ý các trang người dùng được mở; chọn một văn bản mở `#/van-ban?q=<mã>` và điền sẵn ô lọc. Giới hạn phạm vi: hộp tìm chỉ tìm trên dữ liệu mà BFF đã trả cho chính người đang đăng nhập, không có route tìm kiếm toàn cục nên không thấy hồ sơ hay văn bản ngoài quyền của mình.

## Bản đồ vận hành

Màn hình `#/van-hanh` (`Operations.vue`, hàm phụ trợ ở `app/web/src/features/insights/operations-view.js`) thuộc nhóm **Thiết kế & vận hành**, dành cho Ban Giám đốc, quản trị quy trình và người duyệt có mặt trên các quy trình đang chạy. Đầu trang có ô chọn quy trình (`?quy-trinh=<key>`, mặc định quy trình đầu tiên) và dòng tóm tắt `role="status"` ghi `{open} hồ sơ đang mở · {overdue} hồ sơ chờ quá {overdueHours / 24} ngày` (đổi sang màu `red` kèm chấm trạng thái khi `overdue > 0`). Bên dưới là dải cột Kanban theo thứ tự bước của quy trình (`lg:flex-row lg:overflow-x-auto`, mỗi cột `lg:w-72`; dưới `1100px` xếp dọc từng cột, trang không cuộn ngang): cột duyệt (`review`), cột chờ người gửi bổ sung (`supplement`) và cột hệ thống tự động (`auto`, nền `paper-soft` viền đứt). Mỗi thẻ hồ sơ hiện tiêu đề, người gửi, thời gian chờ tại bước (`waitText`), nhãn kết luận AI (`UiBadge`) và viền trái `border-l-2 border-l-red` kèm nhãn `Quá {n} ngày` khi `overdue === true`.

## Component (`app/web/src/ui/`)

| Component | Thuộc tính chính | Khi nào dùng |
|---|---|---|
| `UiButton` | `variant`: `primary`, `secondary`, `danger`, `link`, `link-danger`; `size`: `md`, `sm`; `disabled` | Mọi nút. `danger` cho bước không hoàn tác; `link-danger` cho liên kết như "Thu hồi". |
| `AppIcon` | `name`: `workspace`, `chat`, `account`, `app` | Icon nhận diện ứng dụng trên Cổng ứng dụng (Tầng 3), vẽ bằng SVG nội tuyến nét 2px (`aria-hidden="true"`). |
| `UiPanel` | `title`, `description`, `flush`; slot `actions`, `footer` | Khung của mọi khối nội dung. `flush` khi thẻ chứa bảng. |
| `UiTable` | `columns` (`primary`, `actions`), `rows`, `rowKey`, `search`, `searchLabel`, `pageSize`, `empty`, `v-model:query`; slot `cell-<key>`, `toolbar` | Danh sách. Tìm kiếm và phân trang trên dữ liệu đã tải. `v-model:query` cho màn hình đọc chữ đang tìm (Hộp việc chỉ duyệt hàng loạt các dòng đang hiện); slot `toolbar` đặt bộ lọc của màn hình cùng hàng với ô tìm. Bảng rộng hơn thẻ thì cuộn ngang trong thẻ, mép phải có dải mờ báo còn cột bị che cho tới khi cuộn hết. Dưới 760px mỗi dòng là một khối. |
| `UiBadge` | `tone`: `current`, `system`, `good`, `wait`, `bad`, `neutral` (và `info` đồng nghĩa với `current`) | Trạng thái có chấm `size-1.5` phía trước (`border-dashed` khi `tone="system"`). Lấy `tone` từ `toneOf()` / `stepTone()` trong `status.js`. |
| `UiStatCard` | `label`, `value`, `note`, `trend` (`{ pct, prev }`), `compareLabel` (mặc định "so với kỳ trước") | Một con số thật. `trend` thêm mức đổi so với kỳ trước: nhãn xanh `↗ n%` khi tăng, đỏ `↘ n%` khi giảm, xám `0%`; mũi tên ẩn với trình đọc màn hình, thay bằng chữ ẩn "Tăng"/"Giảm". `pct` là `null` khi kỳ trước không có gì để so thì chỉ ghi "Kỳ trước: n". Không có `trend` thì không có dòng này, không bịa số. |
| `UiLineChart` | `labels` (ngày `YYYY-MM-DD`), `series` (tối đa 2: `{ id, label, values }`), `ariaLabel` | Số theo ngày trong kỳ (Tổng quan của người duyệt: hồ sơ đến và đã xử lý). SVG viết tay, dãy thứ nhất xanh có nền nhạt, dãy thứ hai xanh lá; ngày dưới trục là HTML (tối đa 6 mốc). Trình đọc màn hình nhận `ariaLabel` và một bảng đủ mọi ngày. Ít hơn 2 ngày hoặc toàn số 0 thì thay bằng câu "Chưa có dữ liệu trong kỳ". |
| `UiQuotaList` | `rows` (`{ unit, label, approved, remaining, limit }`), `empty` | Định mức theo đơn vị ở trang Tổng quan Ban Giám đốc: tên đơn vị, đã dùng / hạn mức và còn lại (`money()`), thanh ngang theo tỷ lệ `approved / limit` (`bg-blue` khi ≤ 80%, `bg-amber` khi > 80%). |
| `UiBarList` | `rows` (`{ key, label, segments: [{ label, value, tone }] }`), `empty`, `format` | Thanh xếp chồng, một dòng một thanh: độ dài theo tổng của dòng so với dòng lớn nhất, đoạn màu theo `tone` (`good`, `bad`, `wait`, `info`). `format` viết tổng và từng đoạn (ví dụ `money` của `format.js` cho định mức); độ rộng vẫn tính trên số gốc. Mỗi đoạn có `title`, số được nhắc lại bằng chữ ẩn, có chú giải theo màu. |
| `UiStepCards` | `steps` (`{ id, name, state, by?, byName?, at?, decision? }`), `graph` (tùy chọn) | Dải thẻ tiến độ của một hồ sơ (trang Theo dõi hồ sơ): ngang từ 760px, dọc bên dưới. Mỗi bước một thẻ theo `stepTone(step, node)`: `done` dấu ✓ xanh lá và nhãn "Đã xong · HH:MM", `current` chấm xanh dương (bước người duyệt) hoặc chấm xám viền đứt (bước hệ thống tự chạy), `maybe` số thứ tự và nhãn "Nếu cần", `next` số thứ tự và nhãn "Chưa tới". Trước tên bước có chữ ẩn nói trạng thái. |
| `UiStepper` | `steps` (`{ id, name, state, by?, byName?, at?, decision? }`, `state`: `done`, `current`, `next`, `maybe`) | Dải bước dạng chấm nối dây (dự phòng/trưng bày trong gallery). |
| `UiField` + `control`/`area` (`classes.js`) | `id`, `label`, `required`, `hint`, `wide`, `error`; slot prop `attrs` (gắn lên ô nhập: `aria-invalid`, `aria-describedby`) | Ô nhập, ô chọn, vùng văn bản. `control`, `area` là chuỗi class cho thẻ gốc (`input`, `select`, `textarea`): khi focus viền đậm lên và có `shadow-ring`; khi focus bằng bàn phím (`:focus-visible`) có thêm viền xanh 2px của `theme.css`, giống nút. Đừng tắt viền focus này. |
| `UiFormSteps` | `steps` (`{ id, name, errors }`), `current`, `checked` (mặc định tắt); phát `select` | Các bước của một biểu mẫu dài, đi lại tự do (bản xem trước gói tải lên, `features/workflow/UploadPreview.vue`). Mỗi bước là một nút có `aria-current="step"`, số thứ tự trong vòng tròn, số lỗi ghi bằng chữ ("2 lỗi"); bước không lỗi chỉ hiện "✓" xanh (kèm chữ ẩn "không có lỗi") khi `checked` bật, tức là biểu mẫu đã được kiểm. Dưới 760px là một hàng cuộn trong khung của nó. Khác `UiStepCards`, vốn chỉ để đọc. |
| `FlowDiagram` | `graph`, `current`, `walk` (`{ path, current }`), `direction` (`down`, `right`), `fit`, `toggle`, `label` | Sơ đồ một quy trình, SVG viết tay từ `flow-layout.js`: 160px mỗi bước, 120px mỗi nút trong một lớp. Với `fit`, hình co theo bề rộng khung; với `toggle`, có nút chuyển hướng Dọc/Ngang; với `walk` (trên khung Chạy thử của trình thiết kế), tô đường đi dự kiến và đánh số các bước đi qua. Bước hệ thống tự chạy vẽ nét đứt trên nền `paper`. |
| `CanvasAssistant` (`features/canvas/components/`) | `send`, `hasContent`, `start`; phát `handoff`, `close` | Khung "Gợi ý bằng trợ lý" ở bên cạnh bảng vẽ: ô mô tả, tiến độ ba phần, **Dừng**, **Thử lại bước này**. `start` là mô tả gõ sẵn ở thẻ bắt đầu, chạy ngay không hỏi lại. Hỏi trước khi thay bản vẽ đang có (`hasContent`, `UiDialog`); xong thì phát `handoff` để màn hình đổi sơ đồ. |
| `AssistantNotes` (`features/canvas/components/`) | `notes` (`{ step, kind, code, params }`); phát `read` | Khung ghi chú của trợ lý trên bảng vẽ, mỗi ghi chú một dòng; **Đã đọc** đóng khung. |
| `UiAlert` | `tone`: `error`, `info` | Thông báo nằm trên trang. Lỗi dùng `error` (`role="alert"`). |
| `UiDialog` | `open`, `title`, `description`, `danger`, `confirmLabel`, `confirmDisabled`, `busy` | Xác nhận một hành động, ví dụ thu hồi. Trang phía sau bị khóa (`inert`), Esc đóng, focus trở về nút đã mở hoặc nút đầu tiên còn lại trong dòng đó. Lỗi của hành động hiện bằng `UiAlert` ngay trong hộp thoại. Trong lúc `busy`, nút Hủy, Esc và bấm ra ngoài đều không đóng hộp thoại. |
| `toast()` + `UiToastStack` | `title`, `message`, `tone` | Báo một hành động đã xong. Lỗi thì dùng `UiAlert`, không dùng toast. |

Ngày giờ và số trên mọi màn hình viết qua `app/web/src/core/format.js`, không tự gọi `toLocaleString`:

| Hàm | Kết quả |
|---|---|
| `dateTime(at)`, `shortDateTime(at)`, `date(at)` | `dd/mm/yyyy HH:MM`, `dd/mm HH:MM`, `dd/mm/yyyy`, luôn theo giờ Việt Nam (`Asia/Ho_Chi_Minh`) dù máy đặt múi giờ nào |
| `vietnamHour(at)` | Giờ (0-23) ở Việt Nam, ví dụ để chọn lời chào |
| `ago(at)` | "5 phút trước", "hôm qua" |
| `number(n, digits)`, `money(n)`, `hours(n)` | Số kiểu Việt Nam (`1.234`; `20,5`), `50.000.000 đ`, `20,5 giờ` |

Giá trị không dùng được thì trả `''` (ngày) hoặc `—` (tiền, giờ), không bao giờ hiện "Invalid Date" hay "NaN".

Khung trang nằm ở `app/web/src/layout/`: `AppShell.vue`, `Sidebar.vue`, `Topbar.vue`, `QuickSearch.vue`. Trang kiểm chứng công khai
(`verify.html`, `features/documents/verify.js`) không dùng Vue nhưng dùng cùng token.

## Xem thử

```bash
cd app && npm install && npm run dev:mock
```

Lệnh trên chạy giao diện với dữ liệu giả, không cần Keycloak hay BFF (http://localhost:5173). Tham số URL:
`?as=sv|ctsv|admin|qtdt|lead|tp` chọn người đăng nhập (sinh viên, cán bộ CTSV, quản trị quy trình CTSV, quản trị quy trình Phòng Đào tạo, Ban Giám đốc, trưởng phòng HCTH), `?empty=1` để mọi danh sách rỗng, `?fail=/documents` làm một đường dẫn API
báo lỗi. Dữ liệu giả nằm trong `app/web/dev/` và không vào bản build.

- `http://localhost:5173/dev/gallery.html`: trang trưng bày mọi token và component. Thêm component mới thì thêm vào đây.
- `node web/dev/shots.mjs [màn hình…]`: chụp mọi màn hình của mọi tài khoản thử ở 1440px và 390px vào
  `app/web/dev/shots/`, kiểm tra trang không cuộn ngang (các màn Tổng quan, Danh mục, Theo dõi hồ sơ thêm 820px), Esc
  đóng ngăn kéo và hộp thoại, focus trở về đúng chỗ, bộ lọc Hộp việc nằm trong địa chỉ, địa chỉ lạ về `#/tong-quan`.
  Mỗi kiểm tra in `OK`, `FAIL` hoặc `SKIP` (kiểm tra không chạy được trên dữ liệu này, được nêu lại ở dòng tổng kết).
  Cần Playwright cài sẵn trên máy. Dữ liệu giả giữ đúng hình dạng của BFF thật nhờ `web/dev/__tests__/parity.test.js` (chạy trong
  `npm test`).

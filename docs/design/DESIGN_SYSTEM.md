<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hệ thống giao diện

Chuẩn giao diện của ứng dụng web (`app/web`). Trang kho mẫu (`hub/`) dùng cùng token và cùng component. Mọi lần chỉnh giao diện bám theo tài liệu này.

Nguyên tắc: người đọc là nhân viên văn phòng, không phải kỹ thuật viên. Mỗi màn hình trả lời một câu hỏi, có nhiều nhất một nút chính, và không bao giờ hiện mã khi đã có tên. Chỉ có một giao diện (sáng); không còn vùng giữ giao diện cũ.

## Muốn đổi giao diện thì sửa ở đâu

| Muốn đổi | Sửa ở | Ghi chú |
|---|---|---|
| Màu, cỡ chữ, bo góc, đổ bóng, điểm gãy, bề rộng | `app/web/src/theme.css`, khối `@theme` | Một nơi duy nhất. Sửa xong chép khối `@theme` và `@layer base` sang `hub/src/web/theme.css`; `hub/test/theme.test.ts` kiểm hai bên giống nhau. |
| Hình dạng nút, thẻ, bảng, nhãn, hộp thoại | Component trong `app/web/src/ui/` | Mọi màn hình dùng chung. |
| Màu của một trạng thái | `app/web/src/ui/status.ts` | Một trạng thái chỉ có một màu ở mọi nơi. |
| Mục điều hướng, tên và mô tả trang, tên cũ để tìm nhanh | `app/web/src/layout/nav.ts` | Trang con đứng thành tab dưới một mục: hàm `hubs()`. |
| Từ gọi chung ("đề nghị", "hồ sơ", "quy trình"…) | `app/server/org/terms.ts` | Trong màn hình gọi qua `t()` và `T()` của `core/terms.ts`, không viết thẳng. |
| Bố cục một màn hình | `app/web/src/features/*/*.vue` | Chỉ ghép component và class bố cục. |

Các test giữ chuẩn này:

- `app/web/src/__tests__/design.test.ts` chặn mã màu viết thẳng, giá trị tùy ý `w-[13px]`, bóng khác `shadow-overlay`, hiệu ứng xuất hiện, từ gọi chung viết thẳng, icon không có, và component `Ui*.vue` thiếu trong trang trưng bày. Test này cũng đo độ tương phản của các cặp màu chữ và nền.
- `app/test/retired-words.test.ts` chặn từ đã bỏ ("khung vẽ", "hộp đen", "liên thông", "xuất bản"…) quay lại trong chữ người dùng đọc: màn hình, thông báo của máy chủ, trợ lý, tệp quy trình, dữ liệu mẫu, kho mẫu. Danh sách từ thay thế nằm ngay trong test.

## Token

Bảng màu, bo góc, đổ bóng và cỡ chữ mặc định của Tailwind đã bị tắt; template chỉ dùng được các token trong `theme.css`.

### Màu

| Token | Dùng cho |
|---|---|
| `canvas`, `paper`, `paper-soft` | Nền thẻ; nền phụ và hàng tiêu đề bảng; nền ứng dụng |
| `ash` | Viền thẻ, đường chia |
| `field` | Viền của mọi thứ người dùng gõ vào hoặc bấm (đạt 3:1) |
| `smoke` | Viền đậm của khối, đường vẽ trong sơ đồ |
| `charcoal`, `ink` | Chữ chính, tiêu đề |
| `slate`, `steel`, `fog` | Chữ phụ, nhạt dần. `fog` là chữ nhạt nhất được phép |
| `silver` | Chỉ để trang trí, không cho chữ cần đọc |
| `blue`, `blue-deep`, `blue-tint` | Hành động, liên kết và thứ đang chọn; không dùng cho trạng thái tốt |
| `green`, `amber`, `red` (và `-tint`) | Trạng thái tốt, cần chú ý, xấu |
| `violet` | Đang chờ AI |
| `sidebar-*` | Thanh bên (nền sáng, chữ đậm) |

### Chữ

Chữ thân là Be Vietnam Pro (`font-sans`), tiêu đề và số lớn là Plus Jakarta Sans (`font-display`). Phông đóng vào bản build, không tải từ máy chủ ngoài.

| Class | Cỡ | Dùng cho |
|---|---|---|
| `text-label` | 12px | Nhãn rất nhỏ |
| `text-micro` | 13px | Chú thích |
| `text-small` | 14px | Mô tả phụ |
| `text-body` | 15px | Chữ thân (mặc định) |
| `text-title` | 16px | Tiêu đề thẻ |
| `text-heading` | 19px | Tiêu đề nhóm |
| `text-page` | 26px | Tên trang |
| `text-stat` | 28px | Số lớn |
| `text-hero` | 32 đến 52px | Dòng lớn của trang giới thiệu, số đang gọi ở quầy |
| `text-cd-*`, `text-hall-*` | theo máy | Trang của người dân và máy lấy số; màn hình sảnh |

### Bo góc, bóng, điểm gãy

- Bo góc 12px cho thẻ và hộp thoại (`rounded-card`), 8px cho nút và ô nhập (`rounded-button`, `rounded-input`), tròn cho nhãn (`rounded-pill`).
- Chỉ thứ nổi trên trang mới có bóng: `shadow-overlay` cho hộp thoại, ngăn, menu và thông báo nổi.
- Điểm gãy: `sm` 520px, `md` 760px (dưới mức này thanh bên thành ngăn kéo và có thanh dưới cùng), `lg` 1100px, `dock` 1280px (trợ lý đứng cạnh trang thay vì phủ lên).
- Chuyển động dài 140ms và tắt khi người dùng chọn giảm chuyển động. Không có hiệu ứng khi trang mở ra.

## Khung trang

- **Thanh bên** rộng 240px, thu còn 72px bằng Ctrl+B. Bốn nhóm: việc hằng ngày, Ứng dụng, Quản lý, Hệ thống; nhóm không có mục nào mở được thì ẩn. Nút **Tạo đề nghị** đứng trên danh sách. Tài khoản, Kết nối trợ lý AI và Chat nằm trong menu có tên người dùng, cuối thanh.
- **Thanh trên** cao 60px: thu gọn thanh bên, ô tìm (Ctrl+K), làm mới, **Trợ lý** (Ctrl+J).
- **Thanh dưới cùng** trên điện thoại: Trang chính, Việc cần làm, Tạo (khi có thứ để gửi), Đề nghị. Nó ẩn khi trang có thanh nút riêng.
- **Trợ lý** là một cột rộng 400px cạnh trang từ 1280px trở lên, phủ lên trang khi hẹp hơn.
- **Tìm nhanh** chỉ tìm trong dữ liệu đã trả cho chính người dùng, không phân biệt dấu, và tìm được cả tên cũ của trang.

## Quy ước

- Mỗi màn hình có nhiều nhất một nút `primary`. Mọi việc phụ nằm trong `UiMenu` (⋯), việc hủy đứng cuối.
- Động từ thống nhất: **Xử lý** mở một việc đang chờ, **Xem** mở thứ khác; **Lưu** và **Hủy** trong biểu mẫu, **Đóng** khi chưa gõ gì; **Xóa** là mất hẳn, **Gỡ** là bỏ khỏi danh sách; **Thử lại** sau khi lỗi.
- Lỗi nói chuyện gì xảy ra và phải làm gì tiếp. Chữ của dịch vụ bên trong chỉ đứng sau "Chi tiết kỹ thuật".
- Trạng thái luôn có chữ, không chỉ có màu. Icon lấy từ `UiIcon`, không dùng ký tự Unicode thay icon.
- Không để thẻ trong thẻ, không viền một cạnh, không phần tử trông như thật mà không hoạt động.
- Giữ `label for`, `aria-*`, `role="alert"` cho lỗi. Vòng focus, con trỏ, vùng chọn và chữ số thẳng cột đã có trong `theme.css`, không viết lại.

## Màu trạng thái

Mọi nhãn trạng thái lấy tone từ `ui/status.ts` (`TONES`, `toneOf`, `stepTone`) và hiện bằng `UiBadge`.

| Tone | Nghĩa |
|---|---|
| `current` | Đang chờ một người xử lý |
| `system` | Bước hệ thống tự làm |
| `good` | Đã xong, đã duyệt, còn hiệu lực |
| `wait` | Cần bổ sung, cần xem kỹ, chờ lâu, hết hạn |
| `bad` | Từ chối, thu hồi, lỗi |
| `neutral` | Chưa tới, không rõ |

## Component (`app/web/src/ui/`)

Xem từng cái ở mọi trạng thái trong trang trưng bày (mục Xem thử).

### Trang

| Component | Khi nào dùng |
|---|---|
| `UiPageHeader` | Tên trang, mô tả, đường về, nút. Khung trang tự vẽ; chỉ tự dùng ở màn hình `ownHeader` |
| `UiPanel` | Khung của một khối. `flush` khi bên trong là danh sách hoặc bảng |
| `UiActionBar` | Thanh nút ở cuối cột nội dung, mỗi trang một thanh. Nó đứng ngoài thẻ `<form>` nên nút gửi cần thuộc tính `form`. `narrow` khi trang chỉ có một cột ô nhập. Dùng cho quyết định duyệt, gửi và lưu. Trang cài đặt luôn hiện nút Lưu; chưa đổi gì thì nút mờ và có câu nói vậy |
| `UiTabs` | Các phần của một trang |
| `UiFilterTabs` | Lọc một danh sách, có số đếm; cuộn ngang trên điện thoại, hoặc xuống dòng khi có `wrap`. Từ hai bộ lọc trở lên thì gập sau nút Lọc trên điện thoại và ghi số bộ lọc đang bật |
| `UiSegment` | Cùng một thứ, xem cách khác (2 đến 4 lựa chọn) |
| `UiDisclosure` | Chi tiết gập lại |

### Hành động

| Component | Khi nào dùng |
|---|---|
| `UiButton` | `primary`, `secondary`, `quiet`, `danger`, `quiet-danger`; cỡ `md` 40px, `sm` 32px; `loading`, `href` |
| `UiIconButton` | Nút chỉ có icon; bắt buộc có `label` |
| `UiMenu` | Nút ⋯ của trang hoặc của một dòng |
| `UiIcon` | Icon Lucide theo tên. Thiếu icon thì thêm vào `ICONS` |

### Danh sách và số liệu

| Component | Khi nào dùng |
|---|---|
| `UiRow` | Một dòng trong `<ul>`: tên, trạng thái, thông tin phụ, một nút. `locked` khi người đọc chỉ theo dõi, không mở được; ai mở được thì nói một lần ở đầu danh sách |
| `UiTable`, `UiPager` | Bảng có tìm, sắp xếp, phân trang; trên điện thoại mỗi dòng thành một khối |
| `UiEmpty` | Danh sách rỗng: nói vì sao rỗng và làm gì tiếp |
| `UiBadge`, `UiCount` | Trạng thái bằng chữ; số đếm |
| `UiStatStrip` | Bốn hoặc năm con số trên một dải |
| `UiBarList`, `UiQuotaList` | So sánh theo thanh; định mức theo đơn vị |
| `UiStepCards` | Các bước của một hồ sơ, xếp dọc: ai đã làm gì, đang ở đâu, còn gì. Ý kiến và lý do vẫn duyệt chỉ hiện cho người đã ghi |
| `FlowDiagram` | Hình của một quy trình, chỉ để xem |

Sơ đồ quan hệ ở **Tra cứu tổ chức** (`features/ban-sao/QuanHe.vue`) là hình tĩnh: một mục ở giữa và tối đa 12 mục quanh nó, đứng dưới danh sách. Tên dài được cắt theo bề rộng đo được (`cutToWidth` trong `ui/graph-draw.ts`).

### Biểu mẫu

| Component | Khi nào dùng |
|---|---|
| `UiField` | Nhãn, gợi ý và lỗi quanh một ô có cùng `id`; cũng hiện lỗi do chính ô bên trong báo. Ô gốc dùng class `input`, `textarea` của `ui/classes.ts` |
| `UiDate` | Mọi ngày người dùng nhập: gõ và đọc ngày/tháng/năm, giá trị là `YYYY-MM-DD`. Không dùng `type="date"`. Kiểm bằng `dateError()` trước khi gửi |
| `UiTime` | Giờ trong ngày, chọn từng nửa giờ, luôn viết 08:00. Không dùng `type="time"` |
| `UiSelect` | Danh sách chọn, gõ chữ đầu để tìm, không cần dấu |
| `UiCombobox` | Ô gõ có gợi ý khi danh sách quá dài để chọn: gõ tên, chọn một dòng. Luôn có một lối ra khi không tìm thấy |
| `UiFormSteps` | Các bước của một biểu mẫu dài |

### Trên trang

| Component | Khi nào dùng |
|---|---|
| `UiDialog` | Một câu hỏi ngắn hoặc biểu mẫu ngắn |
| `UiSheet` | Một việc làm cạnh trang: ngăn bên phải trên màn hình rộng, kéo từ dưới lên trên điện thoại |
| `UiAlert` | Thông báo ở lại trên trang: `error`, `wait`, `good`, `info` |
| `toast()` | Việc vừa xong. Lỗi thì dùng `UiAlert` |
| `UiInfo`, `UiNotice` | Giải thích sau nút ⓘ; ghi chú ngắn của trợ lý |
| `UiWordDiff` | Một câu trước và sau khi sửa, đánh dấu chữ khác nhau |

Hộp thoại và ngăn giữ focus bên trong, đóng bằng Esc, trả focus về chỗ cũ, và không đóng khi đang gửi. Danh sách dùng chung tải lỗi thì hiện `layout/ListProblem.vue` phía trên.

Ngày giờ và số viết qua `app/web/src/core/format.ts` (`dateTime`, `date`, `ago`, `number`, `money`, `hours`), luôn theo giờ Việt Nam. Giá trị không dùng được trả `''` hoặc `—`, không bao giờ hiện "Invalid Date" hay "NaN".

## Soạn quy trình

Một quy trình có ba mục: **Các bước** (danh sách đọc được bằng lời, sửa ngay tại chỗ), **Sơ đồ** (cùng quy trình, vẽ thành hình) và **Giao diện** (các trang của ứng dụng). Mọi mẫu mở ra ở **Các bước**. Trang dùng hết chiều rộng, thanh bên thu lại; trên điện thoại chỉ xem được. Nhập và xuất, Phiên bản, Sửa JSON nằm trong nút ⋯. Màu và hình của khối trong sơ đồ nằm ở cuối `theme.css` (`.blk-*`), cùng token với phần còn lại.

## Xem thử

```bash
cd app && npm install && npm run dev:mock
```

Lệnh trên chạy giao diện với dữ liệu giả ở http://localhost:5173, không cần Keycloak hay máy chủ. Tham số địa chỉ: `?as=sv|ctsv|tp|admin|qtdt|lead|ht|goi` chọn người đăng nhập, `?empty=1` để mọi danh sách rỗng, `?many=1` và `?long=1` cho nhiều việc và tên dài, `?fail=/documents` làm một đường dẫn báo lỗi. Dữ liệu giả nằm trong `app/web/dev/`, không vào bản build, và giữ đúng hình dạng của máy chủ thật nhờ `web/dev/__tests__/parity.test.ts`.

- `http://localhost:5173/dev/gallery.html`: trang trưng bày mọi component. Thêm component mới thì thêm vào đây.
- `node web/dev/shots.mts [màn hình…]`: chụp các màn hình ở 1440px và 390px, kiểm tra trang không cuộn ngang và cách dùng bàn phím. Cần Playwright cài sẵn trên máy.

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Thiết kế: Giao diện mới bằng Tailwind theo hệ thống giao diện chung

Ngày: 31/10/2026 · Trạng thái: đã duyệt

## 1. Ý định và lý do

Giao diện "Trình duyệt số" (`app/web`) hiện theo hướng "công văn": nền giấy ngà, chữ serif, dấu đỏ, một cột 920px
với hàng tab. Người dùng chọn chuyển sang phong cách bảng điều khiển SaaS sáng, tối giản: nền trắng, viền mảnh,
chữ Inter, một màu nhấn xanh, khung trang gồm thanh bên trái và thanh trên cùng.

Mục tiêu chính không chỉ là đổi màu. **Giao diện phải dựng sao cho các lần chỉnh sau bám theo một chuẩn duy nhất**:
màu, chữ, khoảng cách, bo góc nằm ở một nơi; thành phần lặp lại có một cách viết; có tài liệu chuẩn để người sau
đối chiếu.

Nguồn tham chiếu người dùng cung cấp (không đưa vào kho mã, xem mục 3): một tệp mô tả hệ thống giao diện
(`DESIGN.md`), một trang mẫu (`index.html`, `styles.css`, `script.js`) và ảnh chụp trang mẫu. Mọi giá trị cần dùng
đã chép vào tài liệu này, người làm không cần các tệp đó.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu**

- Mọi màn hình hiện có đổi sang phong cách mới: Tạo đề nghị (danh mục và biểu mẫu), Đề nghị của tôi, Việc cần xử lý
  (danh sách, đã xử lý, màn hình duyệt/bổ sung), Văn bản, Vướng mắc, Quản lý quy trình, và trang kiểm chứng công khai
  `/v/<mã>`.
- Khung trang mới: thanh bên 240px và thanh trên cùng, theo bố cục trang mẫu.
- Token giao diện khai báo một lần trong Tailwind `@theme`; thành phần lặp lại là component Vue dùng chung.
- Tài liệu chuẩn `docs/design/he-thong-giao-dien.md` cho các lần chỉnh sau.

**Không làm lần này** (để sau, xem mục 9)

- Trang Tổng quan có thẻ số liệu, biểu đồ, hoạt động gần đây; API thống kê ở BFF.
- Thanh bên sinh từ BPMN; quyền quản lý quy trình theo nhóm.
- Tìm kiếm toàn cục ⌘K, chuông thông báo, chọn ngày, bộ lọc nâng cao, chọn nhiều dòng, sắp xếp cột.
- Chế độ tối.
- Thay đổi văn bản PDF cấp ra (vẫn Noto Serif, `app/server/documents.js` không đổi).

**Phản mục tiêu** (làm vậy là hỏng dù chạy được)

- Có nút, ô, số liệu trông như thật nhưng không hoạt động hoặc dùng số giả (ví dụ thẻ "so với kỳ trước" không có dữ
  liệu, chuông thông báo không có thông báo).
- Đổi hành vi nghiệp vụ: luồng gửi, duyệt, bổ sung, duyệt hàng loạt, thu hồi, kiểm chứng phải giữ nguyên lời gọi API
  và kết quả.
- Giảm khả năng truy cập so với hiện nay: mất `aria-*`, `role="alert"`, nhãn `label for`, viền focus bàn phím.
- Tải tài nguyên từ bên ngoài lúc chạy (Google Fonts, CDN). Hệ thống cài tại chỗ, có thể chạy trong mạng nội bộ.
- Dùng nhận diện thương hiệu của sản phẩm làm mẫu: logo gradient cầu vồng, tên, hình ảnh.
- Giá trị màu, cỡ chữ, bo góc viết cứng trong template (`bg-[#2563eb]`, `rounded-[10px]`) thay vì dùng token.

## 3. Ràng buộc

- Giữ Vue 3 + Vite 7 hiện có. Không thêm vue-router hay thư viện component; chuyển trang vẫn bằng biến `tab`.
- Thư viện mới (cài qua npm, devDependencies, không đưa vào kho mã), đều nguồn mở, tương thích Apache-2.0:
  - `tailwindcss` 4.x và `@tailwindcss/vite` 4.x (MIT);
  - `@fontsource-variable/inter` 5.x (font Inter, SIL OFL-1.1). Vite đóng font vào `dist/` lúc build.
- Thể lệ OLP 2026: ghi thư viện mới vào danh sách thư viện trong README, ghi chú giấy phép font như đang làm với
  Noto Serif; mọi tệp mới có dòng SPDX; `reuse lint` phải đạt.
- Các tệp tham chiếu của người dùng (`DESIGN.md`, trang mẫu) **không** commit: không rõ giấy phép và mang tên sản phẩm
  khác. Tài liệu chuẩn trong `docs/design/` viết lại bằng tiếng Việt, dùng tên token của dự án.
- Trang kiểm chứng (`verify.html` + `verify.js`) giữ đặc tính hiện tại: không dùng Vue, không đăng nhập, mọi chữ đặt
  bằng `textContent`. Nó dùng chung CSS Tailwind (cùng token) với ứng dụng.
- Giao diện dùng được ở bề rộng 390px (điện thoại) đến 1440px trở lên.

## 4. Các cách đã cân nhắc

| Cách | Nội dung | Được | Mất |
|---|---|---|---|
| A | CSS thuần tách `tokens.css` + `components.css`, giữ class hiện có | Sửa ít template, không thêm thư viện, giữ cách viết cũ | Phải tự duy trì bộ class thành phần |
| **B (đã chọn)** | Tailwind v4: token trong `@theme`, template viết bằng class tiện ích, thành phần lặp lại là component Vue | Token bắt buộc qua tên class, dễ đối chiếu với `DESIGN.md` (có sẵn khối `@theme`), cách viết phổ biến cho người đóng góp sau | Thêm 3 gói build, viết lại toàn bộ template, lượng thay đổi lớn |
| C | Chép nguyên `styles.css` của mẫu | Giống mẫu nhanh nhất | CSS đã nén, giá trị viết cứng, tên class theo sản phẩm khác; khó chỉnh về sau, trái mục tiêu |

Người dùng chọn B. Cách B không vi phạm tiêu chí chấm điểm OLP (đã đối chiếu: giấy phép MIT/OFL, cài qua npm, công cụ
build nguồn mở). Rủi ro chính là lượng template viết lại; mục 7 đặt cách kiểm tra để giảm rủi ro này.

## 5. Thiết kế

### 5.1 Nơi chứa chuẩn

| Tệp | Vai trò |
|---|---|
| `app/web/src/theme.css` | `@import "tailwindcss";`, khối `@theme` chứa toàn bộ token (mục 5.2), lớp `@layer base` tối thiểu (mục 5.3). Là tệp CSS duy nhất của ứng dụng; thay `style.css`. |
| `app/web/src/ui/*.vue` | Component dùng chung (mục 5.4). |
| `app/web/src/layout/*.vue` | Khung trang: `AppShell.vue`, `Sidebar.vue`, `Topbar.vue`. |
| `docs/design/he-thong-giao-dien.md` | Tài liệu chuẩn: bảng token, quy tắc nên/không nên, danh sách component và khi nào dùng, quy trình "muốn đổi giao diện thì sửa ở đâu". |

Quy tắc chỉnh về sau (ghi vào tài liệu chuẩn): đổi màu, chữ, bo góc, đổ bóng thì sửa `@theme`; đổi hình dạng một loại
nút hay thẻ thì sửa component trong `ui/`; template màn hình chỉ ghép component và class bố cục.

### 5.2 Token (`@theme`)

Bảng màu mặc định của Tailwind bị tắt (`--color-*: initial;`) để template chỉ dùng được màu trong hệ thống. Tương tự
cho bo góc (`--radius-*: initial;`) và đổ bóng (`--shadow-*: initial;`).

**Màu**

| Token | Giá trị | Dùng cho |
|---|---|---|
| `canvas` | `#ffffff` | Nền trang, nền thẻ, nền popover |
| `paper` | `#f5f5f5` | Nền phụ, nền hover, khối lồng trong thẻ |
| `paper-soft` | `#fafafa` | Hàng tiêu đề bảng, khối phụ không viền |
| `ash` | `#e5e5e5` | Viền mảnh của thẻ, bảng, đường chia: viền mặc định |
| `smoke` | `#d4d4d4` | Viền ô nhập, viền nhấn mạnh |
| `ink` | `#0a0a0a` | Nền nút chính, chữ nhấn mạnh cao |
| `charcoal` | `#171717` | Chữ thân, tiêu đề (màu chữ mặc định) |
| `slate` | `#404040` | Chữ cấp ba, hover điều hướng |
| `steel` | `#525252` | Chữ phụ |
| `fog` | `#737373` | Chữ mờ, gợi ý, nhãn nhỏ (đạt tương phản 4.7:1) |
| `silver` | `#a3a3a3` | Chỉ cho chi tiết trang trí và nhãn nhóm thanh bên; không dùng cho chữ cần đọc |
| `blue` | `#2563eb` | Màu nhấn duy nhất: liên kết, trạng thái đang chọn, điểm nhấn số liệu, biểu tượng |
| `blue-deep` | `#1e40af` | Chữ trên nền xanh nhạt (mục đang chọn của thanh bên) |
| `blue-tint` | `#eaf2ff` | Nền mục đang chọn của thanh bên, nền biểu tượng nhỏ |
| `green` | `#15803d` | Chữ trạng thái tốt |
| `green-tint` | `#dcfce7` | Nền nhãn trạng thái tốt |
| `amber` | `#b45309` | Chữ trạng thái chờ, cần lưu ý |
| `amber-tint` | `#fef3c7` | Nền nhãn trạng thái chờ |
| `red` | `#dc2626` | Nút nguy hiểm, chữ lỗi |
| `red-deep` | `#b91c1c` | Chữ nhãn trạng thái xấu |
| `red-tint` | `#fee2e2` | Nền nhãn trạng thái xấu, nền thông báo lỗi |
| `violet` | `#7c3aed` | Dự phòng cho nhãn phân loại; chưa dùng |

**Chữ**

- `--font-sans`: `"Inter Variable", ui-sans-serif, system-ui, sans-serif`. `--font-mono`: `ui-monospace,
  SFMono-Regular, Menlo, Consolas, monospace` (không tải font mono riêng).
- Cỡ chữ nền của ứng dụng là 14px (mật độ bảng điều khiển). Thang dùng: 11 (nhãn nhỏ, chú thích), 12 (chữ trong
  bảng, mô tả phụ), 14 (thân), 15 (tiêu đề thẻ), 18 (tiêu đề thanh trên), 24 (tiêu đề trang), 30 (số lớn trên thẻ số
  liệu). Khai báo thành token `--text-*` cùng `line-height`.
- Độ đậm: 400 thân, 500 nút và nhãn nhấn mạnh, 600 tiêu đề. Không dùng 700.

**Khoảng cách, bo góc, đổ bóng**

- Khoảng cách theo bước 4px (giữ `--spacing: 4px` của Tailwind).
- Bo góc: `pill` 9999px (nhãn, huy hiệu, ảnh đại diện tròn), `card` 12px (thẻ), `lg` 16px (thẻ lớn, khối phụ),
  `button` 8px (nút, mục điều hướng, ô tìm kiếm), `input` 6px (ô nhập). Không dùng giá trị khác.
- Đổ bóng: `subtle` `0 1px 2px rgba(0,0,0,.05)` (nút chính), `ring` `0 0 0 3px rgba(0,0,0,.06)` (ô nhập khi focus),
  `pop` `0 10px 28px rgba(0,0,0,.08)` (popover, hộp thoại, ngăn kéo thanh bên điện thoại). Thẻ không có bóng; viền
  `ash` 1px là thứ định hình khối.

### 5.3 Lớp nền (`@layer base`)

Chỉ đặt những gì không thể gắn bằng class trên từng phần tử: màu chữ và nền của `body`, font mặc định, viền focus bàn
phím chung (`:focus-visible` vòng 2px màu `blue`, cách 2px) và lớp `sr-only` (Tailwind có sẵn). Không dùng `@apply`
để tạo class thành phần; thành phần là component Vue.

### 5.4 Component dùng chung (`app/web/src/ui/`)

| Component | Biến thể, thuộc tính | Hình dạng |
|---|---|---|
| `UiButton` | `variant`: `primary` (nền `ink`, chữ trắng), `secondary` (nền trắng, viền `ash`, hover `paper`), `danger` (nền `red`, chữ trắng), `link` (chữ `blue`, không nền); `size`: `md` cao 36px, `sm` cao 32px; truyền tiếp `type`, `disabled` | Bo `button`, chữ 14px/500, ngang 14px; `disabled` mờ 55% |
| `UiPanel` | slot `header` (tiêu đề 15px/600 + mô tả 12px `fog`), slot `actions` (góc phải tiêu đề), slot mặc định, slot `footer` (viền trên, nút căn phải) ; `flush` bỏ đệm thân để chứa bảng | Nền trắng, viền `ash`, bo `card`, đệm 18px |
| `UiStatCard` | `label`, `value`, `note` | Thẻ viền `ash`, bo `card`, đệm 16px; nhãn 14px `fog`; số 30px/600, khoảng cách chữ -0.03em, cách nhãn 16px; ghi chú 11px `fog`. **Không** có dòng tăng/giảm và nút "•••" |
| `UiBadge` | `tone`: `good`, `wait`, `bad`, `neutral`, `info` | Bo `pill`, chữ 11px/500, chấm tròn 5px cùng màu chữ ở đầu, đệm 4px × 8px |
| `UiTable` | `columns`, `rows`, slot cho từng ô, `searchable` (ô tìm theo hàm do màn hình truyền vào), `pageSize` (mặc định 10), slot `empty` | Hàng tiêu đề nền `paper-soft`, chữ 11px in hoa `fog`; ô đệm 12px × 16px, đường chia `ash`; ô tìm kiếm và "N kết quả" ở hàng điều khiển; phân trang dưới cùng ("Hiển thị a–b trên n", nút ←, số trang, →) |
| `UiField` | dùng trong `Fields.vue`: nhãn, dấu bắt buộc, ô nhập/chọn/tệp, gợi ý | Nhãn 12px/500; ô cao 40px, viền `smoke`, bo `input`; focus viền `charcoal` + bóng `ring`; dấu `*` màu `red` |
| `UiAlert` | `tone`: `error` (`role="alert"`), `info` (`role="status"`) | Khối nền `red-tint`/`paper`, viền trái 3px cùng tông, bo `button` |
| `UiDialog` | `open`, tiêu đề, mô tả, slot thân, nút hủy/xác nhận, `danger` | Như hộp thoại xác nhận của mẫu: phủ nền `rgba(10,10,10,.32)`, hộp trắng rộng tối đa 420px, bo `lg`, bóng `pop`; Esc và bấm nền để đóng; trả focus về nút đã mở |
| `UiToast` (+ hàm `toast()`) | `title`, `message`, `tone` | Góc phải dưới, rộng 320px (điện thoại: toàn bề ngang trừ lề), tự ẩn sau 4,2 giây, có nút đóng; vùng chứa `aria-live="polite"` |

Bảng `UiTable` chỉ tìm kiếm và phân trang **trên dữ liệu đã tải** (không đổi API). Không có ô chọn, bộ lọc, sắp xếp.

Trên điện thoại (< 760px) `UiTable` không cuộn ngang mà hiện mỗi dòng thành một khối xếp dọc, cách nhau bằng đường chia
`ash`: cột đánh dấu `primary` ở trên cùng, không nhãn; các cột còn lại thành dòng "nhãn: giá trị" (nhãn 11px `fog`);
cột hành động (đánh dấu `actions`) ở cuối khối, nút xếp ngang. Hai cách hiển thị dùng chung slot ô, màn hình chỉ khai
báo cột một lần. (Quyết định của người viết tài liệu: sinh viên dùng điện thoại nhiều nhất, và bảng của họ có ô nhiều dòng.)

Ánh xạ trạng thái sang `UiBadge` (đặt ở một nơi, ví dụ `ui/status.js`, để mọi màn hình dùng chung):

| Tông | Trạng thái |
|---|---|
| `good` | Đã duyệt, Hợp lệ (văn bản), AI "Hợp lệ" |
| `wait` | Đang chờ …, Hết hạn, AI "Cần lưu ý", Yêu cầu bổ sung |
| `bad` | Từ chối, Đã thu hồi, AI "Không đủ điều kiện" |
| `neutral` | AI "không khả dụng", trạng thái chưa biết |

### 5.5 Khung trang

**Thanh bên** (`Sidebar.vue`, rộng 240px, cố định bên trái, viền phải `ash`, đệm 16px × 12px)

1. Dấu hiệu và tên: ô vuông 28px nền `ink`, bo `button`, chữ "DX" trắng 11px/600; cạnh đó chữ "DX-OS" 18px/600.
   Không dùng gradient.
2. Khối đơn vị (không bấm được, không có mũi tên): ô 30px nền `ink` chữ cái đầu, dòng 1 "Trình duyệt số", dòng 2
   "Không gian Quy trình số" 11px `fog`. Viền `ash`, bo `button`.
3. Nhóm "Không gian" (nhãn 11px in hoa `silver`): Tạo đề nghị, Đề nghị của tôi, Việc cần xử lý (số việc đang chờ ở
   cuối dòng, 11px `fog`), Văn bản.
4. Nhóm "Quản lý" (chỉ hiện khi có ít nhất một mục): Vướng mắc (khi `insightProcesses` không rỗng), Quản lý quy trình
   (vai trò `quan-tri-quy-trinh`).
5. Cuối thanh: thẻ người dùng (ô tròn chữ viết tắt họ tên, họ tên, tên đăng nhập 11px `fog`, nút "•••"). Bấm mở menu
   nhỏ có "Đăng xuất" (chữ `red`); menu đóng khi bấm ra ngoài hoặc Esc.

Mục điều hướng: cao 36px, bo `button`, chữ 14px, biểu tượng ký tự 16px bên trái như mẫu; hover nền `paper`; mục đang
chọn nền `blue-tint` chữ `blue-deep`, có `aria-current="page"`. Thanh bên là `<nav aria-label="Chức năng">`.

**Thanh trên** (`Topbar.vue`, cao 72px, dính đầu trang, nền trắng 94% có làm mờ nền, viền dưới `ash`, đệm ngang 28px)

- Trái: đường dẫn 11px `fog` ("Không gian / Việc cần xử lý"; khi đang mở một hồ sơ: "Việc cần xử lý / <tên bước>")
  và tiêu đề trang 18px/600.
- Phải: trạng thái đang tải (chữ 12px `fog`, `role="status"`, thay cho dòng `busy` hiện nay); nút `secondary` "Làm
  mới" tải lại dữ liệu chung **và** dữ liệu riêng của màn hình đang mở (Văn bản, Vướng mắc, Quản lý quy trình tự tải
  dữ liệu; hiện nay nút này không tải lại chúng). Chỉ gọi lại đúng các API màn hình đó vốn gọi khi mở; nút `primary` "+ Tạo đề nghị" (chỉ khi người dùng khởi tạo được ít nhất một quy trình; mở danh mục).

**Vùng nội dung**: đệm 28px, rộng tối đa 1200px, căn giữa. Đầu mỗi trang là hàng tiêu đề như hàng chào của mẫu:
tiêu đề 24px/600 và một câu mô tả 14px `fog`; bên phải có thể có nút hành động của trang. Lỗi chung (`error`) hiện
bằng `UiAlert` ngay dưới hàng tiêu đề.

**Điện thoại (< 760px)**: thanh bên ẩn, mở bằng nút ☰ ở thanh trên thành ngăn kéo có bóng `pop` và nền phủ; chọn mục
thì đóng; Esc đóng. Đệm nội dung 14px. Nút "+ Tạo đề nghị" ẩn dưới 520px (vẫn vào được từ thanh bên).

### 5.6 Từng màn hình

Mọi màn hình giữ nguyên dữ liệu, lời gọi API và điều kiện hiện có; chỉ đổi cách trình bày.

**Tạo đề nghị**
- Danh mục: lưới thẻ (tối thiểu 240px mỗi cột). Thẻ là nút: viền `ash`, bo `card`, đệm 16px, ô biểu tượng 32px nền
  `blue-tint` chữ `blue` mang chữ cái đầu tên quy trình, tên 15px/600, dòng phụ "N trường · khóa" 12px `fog`; hover
  nền `paper`.
- Biểu mẫu: `UiPanel` có tiêu đề là tên quy trình, mô tả "Mẫu đề nghị". Khối "Điền giúp" là khối phụ nền `paper-soft`
  bo `lg`, ô văn bản và nút `secondary` "Điền giúp" cùng hàng (điện thoại: xếp dọc). Lưới trường 2 cột (điện thoại 1
  cột), trường văn bản dài chiếm 2 cột như hiện nay. "Kiểm tra trước khi gửi" là nút `secondary`. Kết quả kiểm tra là
  khối viền `ash` bo `card` có `UiBadge` theo kết quả, danh sách trường thiếu dạng liên kết `blue`. Chân thẻ: `link`
  "Quay lại" bên trái, `primary` "Gửi đề nghị" bên phải.

**Đề nghị của tôi**: `UiPanel flush` chứa `UiTable`, tìm theo tiêu đề và tên quy trình. Cột: Đề nghị (tiêu đề 12px/500;
dòng phụ "quy trình · ngày giờ" 11px `fog`; dưới đó, khi có: nhận xét AI, "Tự động chuyển cấp", ý kiến, tóm tắt hướng
dẫn, mỗi dòng 12px), Trạng thái (`UiBadge`: đã xong theo `status`; đang chạy tông `wait` "Đang chờ <bước>"), Hành
động (nút `secondary sm` "Bổ sung" hoặc "Xem văn bản" khi hướng dẫn có hành động đó, nếu không để trống). Bảng rỗng:
"Bạn chưa gửi đề nghị nào."

**Việc cần xử lý**
- `UiPanel flush` "Việc đang chờ" chứa `UiTable`, tìm theo tiêu đề và người đề nghị. Nút `primary sm` "Duyệt N hồ sơ
  hợp lệ" ở góc phải tiêu đề thẻ, chỉ hiện khi N > 0; kết quả "Đã duyệt x, bỏ qua y" báo bằng `toast`. Cột: Hồ sơ
  (tiêu đề; "bước · từ người đề nghị"; dòng chuyển cấp nếu có), AI (`UiBadge`), Hành động (`secondary sm` "Mở").
- `UiPanel flush` thứ hai "Đã xử lý, đang chờ bước sau", chỉ hiện khi có dữ liệu. Cột: Hồ sơ, Đang chờ (`UiBadge
  wait`), Ghi chú (chuyển cấp, lỗi cấp văn bản màu `red`).
- Màn hình một hồ sơ: `UiPanel` tiêu đề là tên bước, mô tả "quy trình · người đề nghị". Thông tin hồ sơ là lưới 2 cột
  nhãn 12px `fog` / giá trị 14px/500; tệp đính kèm là nút `link`. Nhận xét AI là khối phụ nền `paper-soft` bo `lg` có
  `UiBadge` và dòng "AI chỉ góp ý. Quyết định thuộc về bạn." 11px `fog`. Lỗi cấp văn bản dùng `UiAlert error`. Phần
  "Người gửi đã bổ sung" và "Lịch sử bổ sung" giữ cấu trúc, khối viền `ash` bo `card`. "Soạn câu hỏi bổ sung" là nút
  `secondary`. Chân thẻ: `link` "Quay lại", `primary` "Xác nhận"/"Gửi bổ sung".

**Văn bản**: `UiPanel flush` chứa `UiTable`, tìm theo loại văn bản, họ tên, mã người nhận. Cột: Văn bản (loại; người
nhận khi khác người xem; cảnh báo hồ sơ thay đổi màu `amber`), Ngày cấp, Có giá trị đến, Trạng thái (`UiBadge`), Hành
động (`secondary sm` "Tải PDF"; `link` chữ `red` "Thu hồi" khi `can_revoke`). Thu hồi mở `UiDialog danger` có ô "Lý
do thu hồi" bắt buộc; nút xác nhận khóa khi lý do trống; thành công thì đóng hộp thoại, tải lại danh sách và `toast`.

**Vướng mắc**: hàng tiêu đề có ô chọn quy trình ở bên phải. Ba `UiStatCard` (Hồ sơ được xem, Cần bổ sung, Đã từ chối)
trong lưới 3 cột (điện thoại 1 cột). Dòng phạm vi 12px `fog`. Mỗi nhóm vướng mắc là một `UiPanel`: tiêu đề kèm
`UiBadge neutral` "N hồ sơ", gợi ý, khối `details` "Xem minh chứng từ hồ sơ" với trích dẫn viền trái `ash`.

**Quản lý quy trình**: `UiPanel` "Triển khai quy trình" (ô chọn tệp, mô tả kiểm tra an toàn, nút `primary` "Kiểm tra
và triển khai"; kết quả báo bằng `toast`, lỗi bằng `UiAlert`). `UiPanel flush` "Quy trình đã triển khai" chứa
`UiTable` (Khóa dạng `font-mono`, Tên, Phiên bản, Triển khai, Đang chạy), không cần tìm kiếm.

**Trang kiểm chứng `/v/<mã>`**: không có thanh bên. Trang một cột rộng tối đa 560px căn giữa, đệm trên 48px. Đầu trang
là dấu hiệu DX-OS (như thanh bên) và nhãn "Kiểm tra tính xác thực" 11px in hoa `fog`, tiêu đề "Giấy xác nhận sinh
viên" 24px/600. Khối kết luận là thẻ viền `ash` bo `lg`, chữ trạng thái 30px/600 căn giữa trên nền tint theo tông
(Hợp lệ: `green-tint`/`green`; Hết hạn: `amber-tint`/`amber`; Đã thu hồi, Không tồn tại: `red-tint`/`red-deep`).
Thông tin là lưới 2 cột như màn hình hồ sơ. Vùng thả tệp: viền đứt `smoke`, bo `card`, khi kéo tệp vào viền liền
`blue` nền `blue-tint`. Kết quả đối chiếu: khớp chữ `green`, sai chữ `red`. Class gắn từ `verify.js` vẫn qua
`className`, chữ vẫn qua `textContent`.

### 5.7 Font

- `main.js` và `verify.js` nhập `@fontsource-variable/inter` (gồm bộ ký tự tiếng Việt) và `theme.css`.
- README, mục thư viện: thêm `tailwindcss`, `@tailwindcss/vite` (MIT); thêm một câu về font giao diện Inter (SIL
  OFL-1.1, bản quyền The Inter Project Authors), cài qua npm và đóng vào bản build, không nằm trong kho mã.
- `index.html`, `verify.html` không có thẻ `<link>` tới máy chủ font bên ngoài.

### 5.8 Thay đổi ngoài thư mục `web`

- `app/package.json`: ba devDependencies mới; `app/vite.config.js`: thêm plugin `tailwindcss()`.
- `.github/workflows/ci.yml`: thêm `npm run build` sau `npm test` để bắt lỗi build giao diện (quyết định của người
  viết tài liệu; CI hiện chỉ chạy unit test).
- `CHANGELOG.md`, mục `[Unreleased]` → `Changed`: giao diện mới, khung thanh bên; `Added`: tài liệu hệ thống giao diện.

## 6. Hành vi giữ nguyên (danh sách đối chiếu)

Người làm đánh dấu từng mục sau khi xong:

- Gửi đề nghị, Điền giúp (chỉ điền ô trống), Kiểm tra trước khi gửi (kết quả mất hiệu lực khi sửa biểu mẫu), tải tệp
  đính kèm.
- Mở việc, duyệt/từ chối/yêu cầu bổ sung, Soạn câu hỏi bổ sung (chặn khi biểu mẫu vừa bị sửa), gửi bổ sung, duyệt
  hàng loạt chỉ hồ sơ AI "Hợp lệ".
- Danh sách "Đã xử lý, đang chờ bước sau"; nhãn "Tự động chuyển cấp"; lỗi cấp văn bản.
- Văn bản: tải PDF, thu hồi có lý do, chỉ nhóm đã cấp mới thấy nút thu hồi.
- Vướng mắc: đổi quy trình thì tải lại; mở hồ sơ từ minh chứng.
- Quản lý quy trình: tải gói, báo kết quả và lỗi, danh sách tải lại.
- Kiểm chứng: 4 trạng thái, đối chiếu băm tệp PDF và tệp gốc, thông báo khi không có HTTPS, thả tệp ở bất cứ đâu trên
  trang.
- Mục quản lý chỉ hiện với đúng vai trò; đăng xuất.

## 7. Kiểm tra

- `npm test` và `npm run build` đạt; `reuse lint` đạt.
- Ảnh chụp bằng Playwright từng màn hình ở 1440px và 390px. Người làm không có trang mẫu: tài liệu này là nguồn duy
  nhất. **Người dùng** đặt ảnh cạnh trang mẫu để duyệt bằng mắt; đây là bước chặn trước khi push, có thể kéo theo
  một vòng chỉnh. Ứng dụng cần Keycloak để vào; cách dựng dữ liệu cho ảnh chụp do người làm chọn (mục 8).
- Bàn phím: đi hết thanh bên và một biểu mẫu bằng Tab, thấy viền focus; Esc đóng hộp thoại, menu, ngăn kéo.
- Tương phản: chữ cần đọc không dùng `silver`.
- Tìm trong `app/web/src` không còn mã màu `#`, `rgb(` hay giá trị `[...]` tùy ý ngoài `theme.css`.
- Nếu có môi trường đủ: chạy `scripts/e2e.sh` (chỉ gọi API, phải đạt như trước).

## 8. Để người làm quyết định

- Cách chia nhỏ template trong `App.vue` (tách từng màn hình thành component riêng hay giữ chung), miễn dùng các
  component ở mục 5.4.
- Ký tự biểu tượng cho từng mục điều hướng (theo kiểu ký tự Unicode của mẫu, không thêm bộ icon).
- Cách lấy ảnh chụp không cần cả hệ thống (ví dụ trang thử dùng dữ liệu giả, hoặc chặn mạng trong Playwright), miễn
  không đưa dữ liệu giả vào bản build chính.
- Hiệu ứng chuyển động nhỏ (hover, mở ngăn kéo, toast), tắt khi `prefers-reduced-motion`.

## 9. Để sau

Theo thứ tự đã bàn với người dùng: trang Tổng quan theo vai trò (thẻ số liệu, biểu đồ, hoạt động gần đây) và API
thống kê; thanh bên có nhóm "Quy trình" sinh từ BPMN; khai báo nhóm quản lý trong BPMN và giới hạn quyền tải phiên
bản mới; tìm kiếm toàn cục, thông báo, bộ lọc và chọn nhiều dòng trong bảng.

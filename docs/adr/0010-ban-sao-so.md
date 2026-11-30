<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0010: Bản sao số

Trạng thái: chấp nhận

## Bối cảnh

Đồ thị tri thức giữ mọi sự kiện kèm nguồn và thời gian hiệu lực nhưng chưa có gì đọc nó như một tổng thể, xuất ra chuẩn mở hay cho thấy nó chuyển động. Yêu cầu: lãnh đạo khám phá đồ thị, tải về theo W3C ORG và PROV-O hoặc NGSI-LD, và một màn hình trình chiếu sáng lên khi đề nghị đi qua.

## Quyết định

- **Đọc bằng quyền của người dùng.** Bốn hàm `api.ekg_ban_sao_*` (`app/sql/017_ekg_ban_sao.sql`) không phải `SECURITY DEFINER`, gọi bằng token người dùng nên row-level security của `ekg.node` và `ekg.edge` quyết định ai thấy ngân sách; màn hình không lọc lại. Cạnh `sharesContact` không bao giờ ra khỏi hàm.
- **Xuất ra tệp bằng hàm thuần.** `app/server/ekg/ban-sao.ts` ánh xạ loại nút và loại cạnh sang thuật ngữ ORG, PROV-O, FOAF, DCAT, SKOS, Dublin Core, và JSON-LD hoặc NGSI-LD. Chỉ xuất các trường trong danh sách cho phép; mã Person, Vendor, Record được băm có khóa bằng bí mật của máy chủ, không đảo ngược được nếu thiếu bí mật đó. Phân trang theo khóa 5000 dòng, trần 5000 nút và 20000 cạnh.
- **Đẩy sự kiện bằng SSE qua `fetch`.** `EventSource` không gửi được header `Authorization: Bearer` mà `/api` cần, nên trình duyệt đọc thân phản hồi `text/event-stream` bằng `fetch` (`stream.ts`) và tự nối lại theo 1, 2, 4, 8, 16, 30 giây. Máy chủ gửi `: ping` mỗi 15 giây để cổng và proxy không cắt, và tự đóng sau 15 phút hoặc khi token hết hạn.
- **Trung tâm sự kiện trong tiến trình.** `app/server/ekg/live.ts` chỉ giữ danh sách người nghe trong bộ nhớ (tối đa 50, mỗi người 3), không bảng, không hàng đợi, không phụ thuộc mới. Ba chỗ phát: gửi đề nghị, quyết định, và `dong-bo` khi đồng bộ đồ thị thật sự đổi. Sự kiện chỉ mang quy trình, bước, kết quả.

## Phương án đã cân nhắc

- **WebSocket hoặc EventSource:** cần thêm thư viện hoặc không gửi được token.
- **Hàng đợi hoặc `LISTEN/NOTIFY` giữa nhiều tiến trình:** nhiều thành phần hơn mức một bản cài cần; xem hệ quả.
- **Hàm đọc `SECURITY DEFINER` rồi lọc trong ứng dụng:** dễ lộ ngân sách nếu bộ lọc sót.

## Giấy phép

Không thêm thành phần mới.

## Hệ quả

- Trung tâm sự kiện nằm trong một tiến trình BFF; chạy nhiều bản BFF thì màn hình chỉ nghe được sự kiện của bản mình nối vào (mức `dong-bo` vẫn đến sau lần đồng bộ).
- Luồng không phát lại sự kiện đã lỡ: sau khi nối lại, màn hình tải lại khung.
- Ánh xạ ORG và PROV-O là cách diễn giải; thuật ngữ `placetflow:` là của riêng dự án.

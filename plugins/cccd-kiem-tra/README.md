<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: kiem-tra-du-lieu, nhan-su

# Kiểm tra định dạng số CCCD (`cccd-kiem-tra`)

Kiểm định dạng số căn cước công dân 12 số theo cấu trúc: mã tỉnh 001-096, chữ số thứ 4 cho giới tính và thế kỷ sinh, hai chữ số năm sinh. **Chỉ kiểm định dạng, không tra cứu** cơ sở dữ liệu nào, nên "đúng định dạng" chưa có nghĩa số đó đang tồn tại.

| Loại | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `soCccd` | Số CCCD (bỏ khoảng trắng, dấu chấm) |
| Ghi | `soChuan` | Số 12 chữ số, rỗng nếu sai |
| Ghi | `gioiTinh` | `Nam`, `Nữ` hoặc rỗng |
| Ghi | `namSinh` | Năm sinh, 0 nếu sai |
| Cổng | `hopLe`, `khongHopLe` | Đúng / sai định dạng |

Chạy thử tại chỗ (cổng riêng của bạn):

```
node scripts/plugin-thu.mjs plugins/cccd-kiem-tra/plugin.json --port 18801 --input '{"soCccd":"079203012345"}'
```

Plugin chạy hoàn toàn ngoại tuyến, không gọi mạng (`egress` rỗng). Cách chạy thật: xem [Viết một plugin](../../docs/guides/VIET_PLUGIN.md).

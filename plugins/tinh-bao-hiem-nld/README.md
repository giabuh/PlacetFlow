<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: nhan-su, ke-toan

# Tính bảo hiểm người lao động đóng (`tinh-bao-hiem-nld`)

Tính phần BHXH, BHYT, BHTN trừ vào lương của người lao động. **Tỷ lệ và mức trần do quản trị viên đặt theo quy định hiện hành; plugin không giữ con số pháp lý nào** nên không tự lỗi thời khi quy định đổi. Chạy ngoại tuyến.

Cơ sở tính BHXH và BHYT là `min(lương, mucTranBhxhBhyt)`; cơ sở tính BHTN là `min(lương, mucTranBhtn)`. Mỗi khoản làm tròn đến đồng, `tongTru` là tổng ba khoản.

| | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `luongDongBh` | Lương đóng bảo hiểm (đồng), từ 0 |
| Cấu hình | `tyLeBhxh`, `tyLeBhyt`, `tyLeBhtn` | Tỷ lệ theo ‱ (800 = 8%), từ 0 đến 10000 |
| | `mucTranBhxhBhyt`, `mucTranBhtn` | Mức trần lương đóng (đồng), lớn hơn 0 |
| Ghi | `bhxh`, `bhyt`, `bhtn`, `tongTru` | Số đồng |
| Cổng | `xong`, `khongHopLe` | Không hợp lệ khi lương âm hoặc không nguyên, hoặc cấu hình sai |

## Chạy thử

```
node scripts/plugin-thu.mts plugins/tinh-bao-hiem-nld/plugin.json --input '{"luongDongBh":10000000}' --config tyLeBhxh=800 --config tyLeBhyt=150 --config tyLeBhtn=100 --config mucTranBhxhBhyt=36000000 --config mucTranBhtn=90000000
```

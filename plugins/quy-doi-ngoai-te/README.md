<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: ke-toan, mua-sam

# Quy đổi ngoại tệ sang đồng (`quy-doi-ngoai-te`)

Đổi số tiền ngoại tệ sang đồng. **Tỷ giá là số quản trị viên tự nhập ở khối, không phải tỷ giá trực tuyến**; plugin không gọi mạng và không giữ tỷ giá nào. Số tiền ngoại tệ là số đơn vị nguyên.

| | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `soTien` | Số tiền ngoại tệ, số nguyên từ 0 |
| Cấu hình | `maTienTe` | USD, EUR, JPY, CNY, KRW, SGD, THB, AUD hoặc GBP |
| | `tyGia` | Số đồng cho 1 đơn vị ngoại tệ, lớn hơn 0 |
| Ghi | `soTienVnd` | `soTien × tyGia` |
| | `dienGiai` | Ví dụ `1.000 USD × 25.400 đ = 25.400.000 đ` |
| Cổng | `xong`, `khongHopLe` | Không hợp lệ khi số âm, không nguyên, cấu hình sai hoặc kết quả vượt giới hạn số nguyên an toàn |

## Chạy thử

```
node scripts/plugin-thu.mts plugins/quy-doi-ngoai-te/plugin.json --input '{"soTien":1000}' --config maTienTe=USD --config tyGia=25400
```

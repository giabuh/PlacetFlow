<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: ke-toan, thong-bao

# Tạo mã VietQR chuyển khoản (`vietqr-tao-ma`)

Dựng chuỗi VietQR (chuẩn NAPAS, EMVCo, người bán trưng mã) cho chuyển khoản vào một tài khoản ngân hàng, kèm CRC16/CCITT-FALSE. Plugin chỉ ghi ra chuỗi; vẽ chuỗi thành ảnh QR là việc của bước sau. Chạy ngoại tuyến, không kiểm tài khoản có thật hay không.

| | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `soTaiKhoan` | Số tài khoản nhận, 6 đến 19 chữ số |
| | `soTien` | Số tiền (đồng), từ 0; 0 là để người chuyển tự nhập |
| | `noiDung` | Tuỳ chọn; bỏ dấu, chỉ giữ chữ, số, khoảng trắng, tối đa 50 ký tự |
| Cấu hình | `maNganHang` | Mã BIN 6 chữ số của ngân hàng (ví dụ 970436) |
| Ghi | `chuoiQr` | Chuỗi VietQR |
| Cổng | `xong`, `khongHopLe` | Không hợp lệ khi tài khoản, BIN hoặc số tiền sai dạng |

## Chạy thử

```
node scripts/plugin-thu.mts plugins/vietqr-tao-ma/plugin.json --input '{"soTaiKhoan":"1234567890","soTien":50000,"noiDung":"Thanh toán đơn 12"}' --config maNganHang=970436
```

<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: ke-toan, mua-sam

# Kiểm tra hạn mức còn lại (`kiem-tra-han-muc`)

So số tiền đề nghị chi với hạn mức còn lại mà quy trình đưa vào. Plugin không tự tra hạn mức ở đâu cả. Chạy ngoại tuyến.

| | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `soTienDeNghi` | Số tiền đề nghị (đồng), lớn hơn 0 |
| | `hanMucConLai` | Hạn mức còn lại (đồng), từ 0 |
| Ghi | `conLaiSauChi` | Hạn mức trừ số đề nghị; âm khi vượt |
| | `soTienVuot` | Phần vượt, từ 0 |
| Cổng | `trongHanMuc` | Số đề nghị không lớn hơn hạn mức còn lại |
| | `vuotHanMuc` | Số đề nghị lớn hơn hạn mức còn lại |
| | `khongHopLe` | Thiếu số, không phải số nguyên, đề nghị không dương hoặc hạn mức âm |

## Chạy thử

```
node scripts/plugin-thu.mts plugins/kiem-tra-han-muc/plugin.json --input '{"soTienDeNghi":3000000,"hanMucConLai":10000000}'
```

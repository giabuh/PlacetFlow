<!-- SPDX-License-Identifier: Apache-2.0 -->
Thẻ: mua-sam

# Chọn báo giá thấp nhất (`chon-bao-gia`)

Chọn báo giá rẻ nhất trong tối đa 3 báo giá. Giá bằng 0 hoặc thiếu tên nhà cung cấp được xem là không có báo giá. Bằng giá thì lấy báo giá có số thứ tự nhỏ hơn. Chạy ngoại tuyến.

| | Mã | Ý nghĩa |
|---|---|---|
| Nhận | `nhaCungCap1`..`3`, `gia1`..`3` | Tên nhà cung cấp và giá (đồng) |
| Cấu hình | `soBaoGiaToiThieu` | 1, 2 hoặc 3 |
| | `chenhLechToiDa` | Chênh lệch tối đa cho phép (%), số nguyên từ 0 |
| Ghi | `nhaCungCapChon`, `giaChon` | Báo giá rẻ nhất |
| | `chenhLechPhanTram` | làm tròn((cao nhất − thấp nhất) / thấp nhất × 100); 0 khi chỉ có một báo giá |
| Cổng | `chon` | Đủ báo giá và chênh lệch không quá mức tối đa |
| | `chenhLechLon` | Chênh lệch lớn hơn mức tối đa (vẫn ghi báo giá rẻ nhất) |
| | `thieuBaoGia` | Ít báo giá hơn mức tối thiểu |
| | `khongHopLe` | Giá âm hoặc không phải số nguyên, hoặc cấu hình sai |

## Chạy thử

```
node scripts/plugin-thu.mjs plugins/chon-bao-gia/plugin.json --input '{"nhaCungCap1":"Công ty An Phát","gia1":9500000,"nhaCungCap2":"Công ty Bình Minh","gia2":9975000,"nhaCungCap3":"","gia3":0}' --config soBaoGiaToiThieu=2 --config chenhLechToiDa=20
```

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Bộ chạy thử vận hành một tháng (`scripts/thu-thang/`)

Công cụ cho đợt thử vận hành của "Công ty TNHH Thương mại An Phát" (60 người, 6 đơn vị) trên ngăn xếp riêng `placetflow-thu`
(cổng `http://localhost:19080`). Không thêm gói npm; chỉ cần Node. Kết quả ghi ra một thư mục `--out` (không đưa vào git).

## Thứ tự chạy

```bash
OUT=/đường/dẫn/thư-mục-kết-quả
# 1. Công ty giả: nhan-vien.csv (cột của `import-csv.sh ns_can_bo`), don-vi.csv (`ns_don_vi`), cong-ty.json
node scripts/thu-thang/cong-ty.mjs --seed 2411 --out $OUT
scripts/import-csv.sh ns_don_vi $OUT/don-vi.csv && scripts/import-csv.sh ns_can_bo $OUT/nhan-vien.csv
# Tài khoản đăng nhập vẫn phải tạo ở trang Người dùng (mật khẩu = DEMO_USER_PASSWORD).

# 2. Xem kế hoạch của một ngày (không gọi API)
node scripts/thu-thang/ke-hoach.mjs --seed 2411 --ngay 4 --cong-ty $OUT/cong-ty.json

# 3. Chạy khô: lấy token của nv.mkt và tp.mkt, đọc danh mục quy trình và hộp việc, in kế hoạch; không ghi gì
node scripts/thu-thang/chay-ngay.mjs --ngay 4 --kho --out $OUT

# 4. Chạy thật một ngày
node scripts/thu-thang/chay-ngay.mjs --ngay 4 --seed 2411 --base http://localhost:19080 --cong-ty $OUT/cong-ty.json --out $OUT

# 5. Tổng hợp
node scripts/thu-thang/tong-hop.mjs --out $OUT --ngay 4     # tong-hop-ngay-4.md
node scripts/thu-thang/tong-hop.mjs --out $OUT              # mọi ngày + tong-hop-thang.md
```

Mật khẩu lấy từ biến môi trường `DEMO_USER_PASSWORD`, không có thì đọc `.env` của worktree; không bao giờ in ra hay ghi vào nhật ký.
Cùng `--seed` và `--ngay` thì kế hoạch giống hệt (dùng để chạy lại ngày 8–20 sau khi khôi phục).

## Mỗi việc làm gì

| loại | gọi API |
|---|---|
| `submit` | `GET /api/processes` (danh mục của người đó), tải ảnh/chữ ký/tệp qua `POST /api/files`, `POST /api/requests` |
| `approve`, `reject`, `request-change` | `GET /api/tasks`, `GET /api/tasks/:id`, `POST /api/tasks/:id` với `decision` = `duyet` / `tu-choi` / `bo-sung`; chọn việc cũ nhất trong hộp việc theo `taskHint` |
| `revise` | `GET /api/requests`, `GET /api/tasks/:id`, `POST /api/tasks/:id` cho đề nghị đang chờ bổ sung |
| `comment` | `GET /api/requests/:id/timeline` (theo dõi đề nghị của mình; API không có bình luận rời) |

Trường thiết bị theo `docs/superpowers/specs/2026-11-23-thiet-bi-design.md`: ảnh = JPEG nhỏ hợp lệ (mỗi ảnh một đoạn chú thích khác nhau),
chữ ký = PNG nhỏ, vị trí = quanh TP. Hồ Chí Minh kèm độ chính xác và thời điểm, mã quét = chuỗi ngắn.

Việc không làm được (người đó không được bắt đầu quy trình, hộp việc không có việc phù hợp, bước không có lựa chọn "từ chối") ghi là
`bỏ qua: …`, tổng hợp đếm riêng; việc lỗi được ghi và ngày vẫn chạy tiếp. Thoát 0 khi ngày đã chạy; thoát 1 chỉ khi bộ công cụ không chạy
được (không có token nào, không đọc được tệp công ty, thiếu mật khẩu).

## Bước cần passkey

Khi `GET /api/tasks/:id` báo `needsPasskey: true`, `chay-ngay.mjs` gọi `passkey.mjs`: một trình duyệt Playwright (một ngữ cảnh một lúc) với
bộ xác thực ảo CDP (`WebAuthn.addVirtualAuthenticator`, ctap2/internal, khóa thường trú, đã xác minh người dùng), đăng nhập, lần đầu thì đăng ký
passkey ở trang "Passkey của tôi", rồi quyết định ngay trên giao diện để web tự xác thực lại (step-up). Khóa ảo của mỗi người lưu ở
`<out>/passkey/<người>.json` và nạp lại ở lần sau. Playwright lấy từ `PLAYWRIGHT_DIR` (mặc định thư mục `drive-thu` trong scratchpad), không nằm trong repo.

## Nhật ký

`<out>/ngay-N.jsonl`, mỗi dòng một lời gọi: `at, user, action, method, path, status, ms, error` (không có nội dung gửi, không có query), thêm
`process` và `main: true` (lời gọi quyết định của một việc). Chạy khô ghi `ngay-N-kho.jsonl` để không lẫn vào tổng hợp.

## Kiểm thử

```bash
cd app && flock /tmp/claude-1000/pf-test.lock systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 600 node --test '../scripts/thu-thang/__tests__/*.test.mjs'
```

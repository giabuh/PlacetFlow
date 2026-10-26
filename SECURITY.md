<!-- SPDX-License-Identifier: Apache-2.0 -->
# Chính sách bảo mật

## Báo lỗ hổng

Không đăng lỗ hổng bảo mật trong Issues hay Pull request công khai. Hãy báo riêng tư qua tính năng **Private vulnerability reporting** của GitHub: tab **Security** của kho mã, nút **Report a vulnerability** (https://github.com/anhnguyen888/olp-2026-os/security/advisories/new).

Nên gửi kèm: thành phần bị ảnh hưởng (BFF, cổng APISIX, SQL, trang kiểm chứng...), các bước tái hiện, mức ảnh hưởng và phiên bản/commit đã thử.

## Phạm vi

Dự án là bản thử nghiệm (PoC) cho cuộc thi OLP Phần mềm Nguồn mở 2026, chạy trong mạng LAN; chỉ nhánh `main` được hỗ trợ. Mật khẩu mẫu sinh bởi `scripts/init-env.sh` và tài khoản thử trong realm chỉ dùng cho demo, không phải lỗ hổng.

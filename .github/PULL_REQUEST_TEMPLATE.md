<!-- SPDX-License-Identifier: Apache-2.0 -->
## Thay đổi

<!-- Mô tả ngắn gọn PR này giải quyết vấn đề gì và cách thực hiện. -->

Closes #

## Loại thay đổi

- [ ] Tính năng mới (`feat`)
- [ ] Sửa lỗi (`fix`)
- [ ] Cải tổ mã nguồn (`refactor`)
- [ ] Tài liệu (`docs`)
- [ ] Kiểm thử, CI, cấu hình (`test` / `ci` / `chore`)

## Đã kiểm thử

- [ ] `cd app && npm test && npm run build` (1.314+ unit, parity & design tests)
- [ ] `./scripts/smoke.sh` và `./scripts/test-sql.sh` (nếu sửa Tầng 1 hoặc `app/sql/`)
- [ ] `./scripts/e2e.sh` hoặc `node ./scripts/e2e-ui.mts` (nếu sửa luồng nghiệp vụ hoặc giao diện)

## Checklist Nguồn mở (PoF)

- [ ] Đã cập nhật mục `[Unreleased]` trong `CHANGELOG.md` (nếu thay đổi hướng tới người dùng)
- [ ] Mọi tệp mới đều có dòng <!-- REUSE-IgnoreStart -->`SPDX-License-Identifier: Apache-2.0`<!-- REUSE-IgnoreEnd --> và xuống dòng chuẩn `LF`
- [ ] Không chứa khóa bí mật, `.env`, `node_modules/` hay `dist/`

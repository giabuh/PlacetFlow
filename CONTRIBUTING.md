<!-- SPDX-License-Identifier: Apache-2.0 -->
# Đóng góp cho DX-OS Open-Core (CORE-DX)

Cảm ơn bạn đã quan tâm đóng góp cho **DX-OS Open-Core** (`https://github.com/giabuh/CORE-DX`). Dự án tham gia OLP Phần mềm Nguồn mở 2026 theo giấy phép **Apache-2.0**; mọi đóng góp đều đi theo quy trình chuẩn: **Issue → Nhánh → Pull Request → Kiểm thử CI → Review chéo → Merge**.

## Mục lục

- [Quy tắc ứng xử](#quy-tắc-ứng-xử)
- [Bắt đầu nhanh](#bắt-đầu-nhanh)
- [Quy trình làm việc nhóm](#quy-trình-làm-việc-nhóm)
- [Đặt tên nhánh và commit](#đặt-tên-nhánh-và-commit)
- [Quy ước mã nguồn & Kiến trúc](#quy-ước-mã-nguồn--kiến-trúc)
- [Kiểm thử trước khi gửi PR](#kiểm-thử-trước-khi-gửi-pr)
- [Phát hành (Release)](#phát-hành-release)
- [Báo lỗi và bảo mật](#báo-lỗi-và-bảo-mật)

## Quy tắc ứng xử

Mọi thành viên và người đóng góp đều tuân thủ [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Bắt đầu nhanh

Cần Docker 24+, Docker Compose v2.20+, Git, Node.js 22+, `curl` và `jq`. Chi tiết cài đặt cho Linux và Windows xem tại [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md).

```bash
./scripts/doctor.sh                               # kiểm tra điều kiện môi trường máy chủ
./scripts/init-env.sh && docker compose up -d     # dựng toàn bộ Tầng 1 + Tầng 2
./scripts/smoke.sh                                # kiểm tra 12 điểm khói Tầng 1 Zero-Trust
cd app && npm ci && npm test && npm run build     # chạy hơn 1.314 bài kiểm thử và build giao diện
```

Đọc [docs/architecture.md](docs/architecture.md) trước để nắm rõ ranh giới giữa **Tầng 1 Headless Core** (`docker-compose.yml`, `platform/`) và **Tầng 2 Ứng dụng Đa quy trình** (`app/`). Muốn thêm quy trình mới, xem [docs/guides/them-quy-trinh.md](docs/guides/them-quy-trinh.md) hoặc dùng trực tiếp **Trình thiết kế quy trình 6 bước** trên giao diện Web.

## Quy trình làm việc nhóm

1. **Mở hoặc nhận một Issue** trên GitHub ([Issues](https://github.com/giabuh/CORE-DX/issues)), ghi rõ tiêu chí hoàn thành, gắn nhãn (`enhancement`, `bug`, `documentation`, `security`...) và Milestone.
2. **Tạo nhánh từ `dev` mới nhất** (đặt `git config core.autocrlf false` trên Windows). `main` chỉ nhận bản phát hành; tài liệu độc lập (spec, plan, hướng dẫn) commit thẳng lên nhánh `doc`, không mở nhánh riêng:
   ```bash
   git switch dev && git pull origin dev
   git switch -c feat/<ten-viec>
   ```
3. **Commit nhỏ, mỗi commit một việc** theo chuẩn Conventional Commits.
4. **Cập nhật mục `[Unreleased]`** trong [CHANGELOG.md](CHANGELOG.md) nếu thay đổi tác động tới người dùng.
5. **Mở Pull Request** vào `dev` theo mẫu `.github/PULL_REQUEST_TEMPLATE.md`, ghi `Closes #<số-issue>`.
6. **Review chéo & Merge:** Đợi GitHub Actions CI (`unit`, `reuse`, `platform`) xanh hoàn toàn, ít nhất **1 thành viên khác** kiểm tra mã nguồn và **Approve**, sau đó gộp bằng **Create a merge commit** (không dùng Squash, để giữ lịch sử commit của từng thành viên). Nhánh tự xóa sau khi gộp.

## Đặt tên nhánh và commit

| Loại công việc | Mẫu tên nhánh | Ví dụ thông điệp Commit (Conventional Commits) |
|---|---|---|
| Tính năng mới | `feat/<ten-viec>` | `feat(builder): hỗ trợ chạy thử bảng luật DMN trên trình duyệt` |
| Sửa lỗi | `fix/<ten-loi>` | `fix(web): tránh đè nhãn vòng lặp trên sơ đồ quy trình` |
| Tài liệu độc lập | commit thẳng lên `doc` (không mở nhánh) | `docs(guides): bổ sung hướng dẫn triển khai chế độ sạch --sach` |
| Kiểm thử | `test/<ten-kiem-thu>` | `test(e2e): kiểm thử tạo đơn vị và vai trò qua giao diện` |
| Cấu hình, CI | `ci/<viec>`, `chore/<viec>` | `chore(governance): chuẩn hóa bộ tệp cộng đồng và doctor.sh` |

## Quy ước mã nguồn & Kiến trúc

Chi tiết xem tại [docs/CODE_STYLE_GUIDE.md](docs/CODE_STYLE_GUIDE.md). Các nguyên tắc bắt buộc:
- **Định danh** (biến, hàm, bảng, cột, id BPMN) viết bằng tiếng Anh hoặc không dấu theo quy ước của module; **nội dung hiển thị** cho người dùng và tài liệu viết bằng tiếng Việt trang trọng, ngắn gọn.
- **Từ điển thuật ngữ tổ chức (`useTerms()`):** Trên các màn hình `.vue`, không viết cứng các từ trong từ điển (`hồ sơ`, `đề nghị`, `văn bản`, `quy trình`, `người gửi`, `người duyệt`, `người nhận`, `đơn vị`, `phòng ban`, `hộp việc`); phải gọi qua helper từ điển để mọi tổ chức đổi nhãn được (`app/web/src/design.test.js` kiểm tra tự động).
- **Hệ thống giao diện (`theme.css`):** Mọi màn hình và component dùng token của Tailwind v4 trong `app/web/src/theme.css`; không dùng mã màu `#hex`, `rgb()` hay class tùy ý `[...]` trong template.
- **Giấy phép REUSE/SPDX:** Mỗi tệp mới phải có dòng <!-- REUSE-IgnoreStart -->`SPDX-License-Identifier: Apache-2.0` ở đầu tệp<!-- REUSE-IgnoreEnd --> (`<!-- -->` trong `.md`/`.vue`, `#` trong `.yml`/`.sh`, `--` trong `.sql`, `//` trong `.js`) và dùng ký tự xuống dòng **LF (`\n`)**.
- **SQL Migration:** Các tệp trong `app/sql/NNN_*.sql` phải chạy lại được nhiều lần (idempotent) và kết thúc bằng `NOTIFY pgrst, 'reload schema';`.
- **Ràng buộc an toàn:** AI chỉ nâng mức cảnh báo, tuyệt đối không tự duyệt hay từ chối; trang kiểm chứng công khai (`/v/:id`) chỉ hiển thị tên viết tắt và 4 ký tự cuối của mã định danh.

## Kiểm thử trước khi gửi PR

| Lệnh kiểm thử | Khi nào cần chạy |
|---|---|
| `./scripts/doctor.sh` | Khi kiểm tra môi trường máy chủ lần đầu hoặc khi gặp lỗi cổng/Docker |
| `cd app && npm test && npm run build` | **Luôn luôn** (kiểm tra >1.314 unit tests, parity tests, design guards, governance tests và Vite build) |
| `pipx run reuse lint` (hoặc job `reuse` trên CI) | **Luôn luôn** khi thêm tệp mới |
| `./scripts/test-sql.sh` | Khi thay đổi `app/sql/` (cần container `postgres` đang chạy) |
| `./scripts/smoke.sh` | Khi thay đổi Tầng 1 (`docker-compose.yml`, `platform/`) |
| `./scripts/e2e.sh` & `node ./scripts/e2e-ui.mjs` | Khi thay đổi BFF, BPMN/DMN, luồng cấp văn bản hoặc giao diện Web |

## Phát hành (Release)

1. Chuyển mục `[Unreleased]` trong [CHANGELOG.md](CHANGELOG.md) thành `[X.Y.Z] - YYYY-MM-DD` qua một Pull Request.
2. Gắn annotated tag trên `main`: `git tag -a vX.Y.Z -m "CORE-DX vX.Y.Z" && git push origin vX.Y.Z`.
3. Xuất gói mã nguồn sạch và tệp băm SHA-256 đính kèm vào GitHub Release:
   ```bash
   git archive --format=tar.gz --prefix=core-dx-X.Y.Z/ vX.Y.Z > core-dx-X.Y.Z.tar.gz
   sha256sum core-dx-X.Y.Z.tar.gz > core-dx-X.Y.Z.tar.gz.sha256
   ```

## Báo lỗi và bảo mật

- Báo lỗi hoặc đề xuất tính năng qua [GitHub Issues](https://github.com/giabuh/CORE-DX/issues).
- Lỗ hổng bảo mật: tuyệt đối không đăng công khai, hãy báo riêng tư theo hướng dẫn tại [SECURITY.md](SECURITY.md).

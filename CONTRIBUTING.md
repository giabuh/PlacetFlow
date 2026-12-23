<!-- SPDX-License-Identifier: Apache-2.0 -->
# Đóng góp cho PlacetFlow

Cảm ơn bạn đã quan tâm đóng góp cho **PlacetFlow** (`https://github.com/giabuh/PlacetFlow`). Dự án tham gia OLP Phần mềm Nguồn mở 2026 theo giấy phép **Apache-2.0**; mọi đóng góp đều đi theo quy trình chuẩn: **Issue → Nhánh → Pull Request → Kiểm thử CI → Review chéo → Merge**.

## Mục lục

- [Quy tắc ứng xử](#quy-tắc-ứng-xử)
- [Bắt đầu nhanh](#bắt-đầu-nhanh)
- [Quy trình làm việc nhóm](#quy-trình-làm-việc-nhóm)
- [Đặt tên nhánh và commit](#đặt-tên-nhánh-và-commit)
- [Quy ước mã nguồn & Kiến trúc](#quy-ước-mã-nguồn--kiến-trúc)
- [Đóng góp một gói ngành](#đóng-góp-một-gói-ngành)
- [Kiểm thử trước khi gửi PR](#kiểm-thử-trước-khi-gửi-pr)
- [Phát hành (Release)](#phát-hành-release)
- [Báo lỗi và bảo mật](#báo-lỗi-và-bảo-mật)

## Quy tắc ứng xử

Mọi thành viên và người đóng góp đều tuân thủ [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Bắt đầu nhanh

Cần Docker 24+, Docker Compose v2.20+, Git, Node.js 22.18+, `curl` và `jq`. Chi tiết cài đặt cho Linux và Windows xem tại [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md).

```bash
./scripts/doctor.sh                               # kiểm tra điều kiện môi trường máy chủ
./scripts/init-env.sh && docker compose up -d     # dựng toàn bộ Tầng 1 + Tầng 2
./scripts/smoke.sh                                # kiểm tra các điểm khói Tầng 1 Zero-Trust
cd app && npm ci && npm test && npm run typecheck && npm run build  # chạy unit test, typecheck và build
```

Đọc [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) trước để nắm rõ ranh giới giữa **Tầng 1 Headless Core** (`docker-compose.yml`, `platform/`) và **Tầng 2 Ứng dụng Đa quy trình** (`app/`). Muốn thêm quy trình mới, xem [docs/guides/ADD_A_PROCESS.md](docs/guides/ADD_A_PROCESS.md) hoặc vẽ trực tiếp trên **khung vẽ quy trình** của giao diện Web.

## Quy trình làm việc nhóm

1. **Mở hoặc nhận một Issue** trên GitHub ([Issues](https://github.com/giabuh/PlacetFlow/issues)), ghi rõ tiêu chí hoàn thành, gắn nhãn phù hợp. Mẫu Issue tự gắn `bug` hoặc `enhancement`; kho chưa dùng Milestone và nhãn `security` (lỗ hổng không đi qua Issue công khai).
2. **Tạo nhánh từ `dev` mới nhất** (đặt `git config core.autocrlf false` trên Windows). `main` chỉ nhận bản phát hành.
   ```bash
   git switch dev && git pull origin dev
   git switch -c feat/<ten-viec>
   ```
   Tài liệu độc lập (hướng dẫn, tài liệu người dùng, chính sách) đi trên nhánh `doc`, không mở nhánh riêng: đưa `doc` lên bằng `dev` trước khi viết, rồi mở Pull Request từ `doc` vào `dev` như mọi thay đổi khác. Dòng README hay CHANGELOG mô tả một thay đổi mã thì đi cùng Pull Request của mã đó. Kế hoạch, đặc tả và ghi chú làm việc nội bộ không đưa lên repo.
   ```bash
   git switch doc && git pull origin doc && git merge --ff-only origin/dev
   ```
3. **Commit theo chuẩn Conventional Commits.** Trong lúc làm, commit tùy ý; **trước khi mở Pull Request, gộp nhánh thành một commit** (hoặc vài commit khi các phần thật sự độc lập, ví dụ mã và tài liệu), tiêu đề nêu thay đổi, phần thân liệt kê các ý chính.
   ```bash
   git fetch origin && git reset --soft $(git merge-base HEAD origin/dev) && git commit
   ```
4. **Cập nhật mục `[Unreleased]`** trong [CHANGELOG.md](CHANGELOG.md) nếu thay đổi tác động tới người dùng.
5. **Mở Pull Request** vào `dev` theo mẫu `.github/PULL_REQUEST_TEMPLATE.md`, ghi `Closes #<số-issue>`.
6. **Review chéo & Merge:** Đợi GitHub Actions CI (`unit`, `reuse`, `platform`) xanh hoàn toàn, ít nhất **1 thành viên khác** kiểm tra mã nguồn và **Approve**, sau đó gộp bằng **Create a merge commit** (nhánh đã được gộp gọn ở bước 3, nên lịch sử `dev` giữ một commit cho mỗi thay đổi kèm tên người làm). Xóa nhánh `feat/*`, `fix/*` sau khi gộp; nhánh `doc` thì giữ lại.

## Đặt tên nhánh và commit

| Loại công việc | Mẫu tên nhánh | Ví dụ thông điệp Commit (Conventional Commits) |
|---|---|---|
| Tính năng mới | `feat/<ten-viec>` | `feat(builder): hỗ trợ chạy thử bảng luật DMN trên trình duyệt` |
| Sửa lỗi | `fix/<ten-loi>` | `fix(web): tránh đè nhãn vòng lặp trên sơ đồ quy trình` |
| Tài liệu độc lập | nhánh `doc` (không mở nhánh riêng), Pull Request `doc` → `dev` | `docs(guides): bổ sung hướng dẫn triển khai chế độ sạch --sach` |
| Kiểm thử | `test/<ten-kiem-thu>` | `test(e2e): kiểm thử tạo đơn vị và vai trò qua giao diện` |
| Cấu hình, CI | `ci/<viec>`, `chore/<viec>` | `chore(governance): chuẩn hóa bộ tệp cộng đồng và doctor.sh` |

## Quy ước mã nguồn & Kiến trúc

Chi tiết xem tại [docs/CODE_STYLE_GUIDE.md](docs/CODE_STYLE_GUIDE.md). Các nguyên tắc bắt buộc:
- **Định danh** (biến, hàm, bảng, cột, id BPMN) viết bằng tiếng Anh hoặc không dấu theo quy ước của module; **nội dung hiển thị** cho người dùng và tài liệu viết bằng tiếng Việt trang trọng, ngắn gọn.
- **Từ điển thuật ngữ tổ chức (`useTerms()`):** Trên các màn hình `.vue`, không viết cứng các từ trong từ điển (`hồ sơ`, `đề nghị`, `văn bản`, `quy trình`, `người gửi`, `người duyệt`, `người nhận`, `đơn vị`, `phòng ban`, `hộp việc`); phải gọi qua helper từ điển để mọi tổ chức đổi nhãn được (`app/web/src/__tests__/design.test.ts` kiểm tra tự động).
- **Hệ thống giao diện (`theme.css`):** Mọi màn hình và component dùng token của Tailwind v4 trong `app/web/src/theme.css`; không dùng mã màu `#hex`, `rgb()` hay class tùy ý `[...]` trong template.
- **Giấy phép REUSE/SPDX:** Mỗi tệp mới phải có dòng <!-- REUSE-IgnoreStart -->`SPDX-License-Identifier: Apache-2.0` ở đầu tệp<!-- REUSE-IgnoreEnd --> (`<!-- -->` trong `.md`/`.vue`, `#` trong `.yml`/`.sh`, `--` trong `.sql`, `//` trong `.ts`/`.mts`) và dùng ký tự xuống dòng **LF (`\n`)**.
- **SQL Migration:** Các tệp trong `app/sql/NNN_*.sql` phải chạy lại được nhiều lần (idempotent) và kết thúc bằng `NOTIFY pgrst, 'reload schema';`. Hàm đổi cột trả về cần `DROP FUNCTION IF EXISTS` trước `CREATE`. Thử nâng cấp bằng `./scripts/test-sql-upgrade.sh <commit cũ>`.
- **Ràng buộc an toàn:** AI chỉ nâng mức cảnh báo, tuyệt đối không tự duyệt hay từ chối; trang kiểm chứng công khai (`/v/:id`) chỉ hiển thị tên viết tắt và 4 ký tự cuối của mã định danh.

## Đóng góp một gói ngành

Đơn vị đóng góp dễ nhất là **gói ngành**: một thư mục dữ liệu mô tả một loại tổ chức, không có mã nguồn và không có SQL. Gói nằm ở `app/goi/<tên>/` (mẫu có sẵn: `app/goi/doanh-nghiep/`):

| Tệp | Nội dung |
|---|---|
| `goi.json` | `orgName`, `terms` (từ ngữ của tổ chức), `printNationalHeader`, `vaiTro` (nhóm riêng của gói, ví dụ quầy, phòng, máy lấy số: `[{ "ma": "quay-ho-tich", "ten": "Quầy Hộ tịch" }]`; `ma` là `ten` viết không dấu, nối bằng dấu gạch ngang) |
| `don-vi.csv` | `ma_dv,ten,truong` (đơn vị và tên đăng nhập của người đứng đầu, có thể để trống) |
| `nhan-vien.csv` | `ma,ho_ten,don_vi,chuc_vu,vai_tro` (vai trò cách nhau bằng dấu cách) |
| `dinh-muc.csv` | `don_vi,han_muc,nguong_truong_phong` (hạn mức của năm hiện tại; không bắt buộc) |
| `mo-ta.txt` | tổ chức bằng lời của bạn, để AI gợi ý quy trình nên vẽ trước (không bắt buộc) |
| `processes/` | quy trình dạng `<khóa>.bpmn20.xml` và các `<khóa>.*.dmn`. Bản nguồn để `scripts/build-bundled.mts` dựng lại nằm ở `processes/specs/` (bản đặc tả) hoặc `processes/canvas/` (sơ đồ khung vẽ; quy trình công khai, gọi theo số thứ tự dùng dạng này) |

Các cột và quy tắc chi tiết nằm ở đầu `scripts/cai-goi.sh` và `app/server/goi/parse.ts`. Không đưa mật khẩu hay khóa vào gói; test bắt chữ của trường học lẫn vào gói.

Kiểm gói trước khi gửi PR:

1. `cd app && npm test`: `app/test/goi.test.ts` chạy cho mọi thư mục trong `app/goi/` (tiêu đề cột đúng, quy trình qua bộ kiểm duyệt, BPMN khớp bản đặc tả hoặc sơ đồ khung vẽ, mỗi nhóm nhận việc có người giữ, không lẫn chữ của trường học).
2. Cài thử trên bản sạch: `./scripts/reset-demo.sh --goi <tên>` dựng bản cài sạch (xóa hồ sơ và tài khoản thêm sau khi cài) rồi cài gói bằng `scripts/cai-goi.sh app/goi/<tên>` (cần Docker đang chạy; `cai-goi.sh` chạy lại an toàn).
3. Gói có dịch vụ công khai: `node scripts/e2e-goi-cong-khai.mts app/goi/<tên>` lấy số, gọi số và làm hết từng bước của mọi dịch vụ, bằng chính tài khoản của gói (chạy trong giờ mở cửa khai trong quy trình). `./scripts/e2e-goi.sh` kiểm gói doanh nghiệp từ đầu đến cuối và trỏ cố định tới `app/goi/doanh-nghiep`.

Gói chỉ đổi dữ liệu và quy trình. Nhóm riêng của gói khai trong `goi.json` (`vaiTro`); việc gói cần thêm mã hay bảng dữ liệu mới là dấu hiệu cần mở Issue thay vì sửa trong gói. Gói `app/goi/benh-vien/` là ví dụ một ngành khác được thêm chỉ bằng tệp.

## Kiểm thử trước khi gửi PR

| Lệnh kiểm thử | Khi nào cần chạy |
|---|---|
| `./scripts/doctor.sh` | Khi kiểm tra môi trường máy chủ lần đầu hoặc khi gặp lỗi cổng/Docker |
| `cd app && npm test && npm run typecheck && npm run build` | **Luôn luôn** (unit tests, parity tests, design guards, TypeScript guards, kiểm tra kiểu cho `app/` + `scripts/` + `plugins/`, governance tests và Vite build) |
| `cd hub && npm run typecheck` & `cd website && npm run typecheck` | **Luôn luôn** (kiểm tra kiểu TypeScript cho `hub/` và `website/`; chạy thêm `npm test && npm run build` trong `hub/` khi sửa kho cộng đồng) |
| `pipx run reuse lint` (hoặc job `reuse` trên CI) | **Luôn luôn** khi thêm tệp mới |
| `./scripts/test-sql.sh` | Khi thay đổi `app/sql/` (cần container `postgres` đang chạy) |
| `./scripts/smoke.sh` | Khi thay đổi Tầng 1 (`docker-compose.yml`, `platform/`) |
| `./scripts/e2e.sh` & `node ./scripts/e2e-ui.mts` | Khi thay đổi BFF, BPMN/DMN, luồng cấp văn bản hoặc giao diện Web |

## Phát hành (Release)

1. Chuyển mục `[Unreleased]` trong [CHANGELOG.md](CHANGELOG.md) thành `[X.Y.Z] - YYYY-MM-DD` qua một Pull Request.
2. Gắn annotated tag trên `main`: `git tag -a vX.Y.Z -m "PlacetFlow vX.Y.Z" && git push origin vX.Y.Z`.
3. Xuất gói mã nguồn sạch và tệp băm SHA-256 đính kèm vào GitHub Release:
   ```bash
   git archive --format=tar.gz --prefix=placetflow-X.Y.Z/ vX.Y.Z > placetflow-X.Y.Z.tar.gz
   sha256sum placetflow-X.Y.Z.tar.gz > placetflow-X.Y.Z.tar.gz.sha256
   ```

## Báo lỗi và bảo mật

- Báo lỗi hoặc đề xuất tính năng qua [GitHub Issues](https://github.com/giabuh/PlacetFlow/issues); hỏi đáp và thảo luận ở [GitHub Discussions](https://github.com/giabuh/PlacetFlow/discussions).
- Lỗ hổng bảo mật: tuyệt đối không đăng công khai, hãy báo riêng tư theo hướng dẫn tại [SECURITY.md](SECURITY.md).

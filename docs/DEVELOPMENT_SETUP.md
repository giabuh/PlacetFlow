<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hướng dẫn Cài đặt & Môi trường Phát triển (Development Setup)

Tài liệu này hướng dẫn chi tiết cách dựng môi trường phát triển, chạy ứng dụng và thực thi bộ kiểm thử cho **PlacetFlow** trên cả **Linux** và **Windows (PowerShell + Git Bash)**.

## 1. Yêu cầu Hệ thống

| Thành phần | Yêu cầu tối thiểu | Kiểm tra nhanh |
|---|---|---|
| **Docker Engine / Desktop** | `>= 24.0` | `docker version` |
| **Docker Compose** | `>= v2.20` | `docker compose version` |
| **Node.js & npm** | `>= 22.18` | `node -v && npm -v` |
| **RAM khả dụng** | `>= 4 GB` (khuyến nghị `8 GB` khi bật Ollama) | `./scripts/doctor.sh` |
| **Ổ đĩa trống** | `>= 5 GB` | `./scripts/doctor.sh` |
| **Công cụ dòng lệnh** | `git`, `curl`, `jq`, `bash` (Git Bash trên Windows) | `jq --version` |

Chạy lệnh chẩn đoán tự động trước khi bắt đầu:

```bash
./scripts/doctor.sh
```

## 2. Cấu hình Bắt buộc trên Windows (Tránh lỗi CRLF & Compose Path)

Nếu bạn phát triển trên Windows, chạy 2 lệnh sau **trước khi clone hoặc checkout nhánh** để giữ chuẩn xuống dòng `LF` của Linux (nếu để `CRLF`, các bài test kiểm tra byte và build Docker sẽ báo lỗi):

```powershell
git config --global core.autocrlf false
```

Trong tệp `.env` (sinh bởi `./scripts/init-env.sh`), nếu chạy `docker compose` trực tiếp từ PowerShell trên Windows mà có biến `COMPOSE_FILE` nối nhiều tệp bằng dấu `:`, hãy thêm dòng sau vào `.env`:

```ini
COMPOSE_PATH_SEPARATOR=:
```

## 3. Khởi động Toàn bộ Hệ thống (Tầng 1 + Tầng 2)

```bash
# Khởi động bằng một lệnh duy nhất (sinh .env, chạy doctor.sh, dựng và chờ healthy, in danh sách tài khoản):
./scripts/up.sh

# Hoặc chạy từng bước:
# 1. Sinh tệp .env chứa mật khẩu và khóa bí mật ngẫu nhiên
./scripts/init-env.sh

# 2. Khởi động toàn bộ các container và chờ mọi dịch vụ healthy
docker compose up -d --build --wait

# 3. Kiểm tra 40 điểm khói Tầng 1 Zero-Trust
./scripts/smoke.sh
```

Đặt lại dữ liệu demo về như mới cài trước buổi trình bày (giữ nguyên `.env` và volume mô hình AI `placetflow_ollama`, xóa mọi hồ sơ, văn bản đã cấp và tài khoản tạo thêm sau khi cài):

```bash
./scripts/reset-demo.sh --yes
```

> `init-env.sh` tự thêm `app/compose.gpu.yml` vào `COMPOSE_FILE` khi Docker có runtime NVIDIA; máy chỉ có CPU không cần sửa gì.

## 4. Các Điểm Truy cập & Tài khoản Thử nghiệm

Sau khi `docker compose up -d --wait` hoàn tất:
- **Điểm vào duy nhất (Ứng dụng Web, Cổng API APISIX & Đăng nhập Keycloak `/auth`):** `http://localhost:9080`
- **Trang quản trị Keycloak (chỉ mở được trên máy chủ):** `http://127.0.0.1:8081/auth/admin`

Mật khẩu của tất cả tài khoản demo nằm ở biến `DEMO_USER_PASSWORD` trong tệp `.env` (hoặc xem nhanh bằng lệnh `grep DEMO_USER_PASSWORD .env`):

Bản demo mặc định là doanh nghiệp mẫu (`DEMO_ORG=doanh-nghiep`, realm `realm-doanh-nghiep.json`):

| Tài khoản | Vai trò | Dùng để thử nghiệm |
|---|---|---|
| `giamdoc` | Ban Giám đốc (`ban-giam-doc`, `nhan-vien`) | Duyệt chi vượt cấp trưởng phòng, xem Theo dõi tiến độ và Dữ liệu tổ chức |
| `tp.mkt` | Trưởng phòng Marketing (`nhan-vien`, `tp-mkt`) | Duyệt tạm ứng, mua sắm của phòng mình |
| `nv.mkt` | Nhân viên Marketing (`nhan-vien`) | Gửi tạm ứng, mua sắm, thanh toán |
| `nv.kho` | Nhân viên Kho vận (`nhan-vien`) | Gửi đề nghị của Kho vận |
| `tp.kho` | Trưởng Kho vận (`nhan-vien`, `tp-kho`) | Duyệt đề nghị của Kho vận (Nhân sự xếp người này vào Mua hàng, cố ý lệch) |
| `nv.mh` | Nhân viên Mua hàng (`nhan-vien`) | Gửi đăng ký nhà cung cấp mới |
| `tp.mh` | Trưởng phòng Mua hàng (`nhan-vien`, `tp-mh`) | Duyệt đăng ký nhà cung cấp; xác nhận phiếu thay đổi dữ liệu và xử lý dữ liệu lệch của Phòng Mua hàng |
| `ketoan` | Kế toán trưởng (`nhan-vien`, `ke-toan`, `tp-ktoan`) | Đối chiếu sổ chi cũ và hạn mức; xử lý dữ liệu lệch của Phòng Kế toán |
| `qt.quytrinh` | Quản trị quy trình (`quan-tri-quy-trinh`, `nhan-vien`, `qt-tai-chinh`) | Trình soạn quy trình, triển khai, chạy thử ba quy trình chi; tab **Lý do hay bị trả lại** |
| `qt.hethong` | Quản trị hệ thống (`quan-tri-he-thong`) | Người dùng, đơn vị, vai trò, trạng thái hệ thống |
| `admin` | Toàn quyền (`admin`) | Mọi chức năng trên một tài khoản |

Demo trường học (`./scripts/init-env.sh --truong` trên bản cài mới, `DEMO_ORG=truong`) có bộ tài khoản riêng, cùng mật khẩu `DEMO_USER_PASSWORD`:

| Tài khoản | Vai trò | Dùng để thử nghiệm |
|---|---|---|
| `2280600001` | Sinh viên (`sinh-vien`) | Gửi đề nghị cấp Giấy xác nhận sinh viên, nhờ AI điền nháp, bổ sung hồ sơ |
| `canbo.ctsv` | Cán bộ CTSV (`ctsv`) | Xem dữ liệu đối chiếu, kết quả quy tắc DMN, nhận xét của AI, duyệt cấp giấy PDF + QR |
| `gv.an` / `gv.binh` | Giảng viên (`giang-vien`) | Gửi đề cương học phần kèm tệp PDF đính kèm |
| `qt.daotao` | Phòng Đào tạo (`phong-dao-tao`, `quan-tri-quy-trinh`) | Duyệt đề cương học phần, quản lý quy trình của Phòng Đào tạo |
| `nv.hcth` / `tp.hcth` | Nhân viên / Trưởng phòng HC-TH | Gửi và duyệt tờ trình theo hạn mức ngân sách đơn vị |
| `bgd.hieutruong` | Ban Giám đốc (`ban-giam-doc`) | Duyệt tờ trình vượt ngưỡng, xem Tổng quan toàn trường, cài đặt tên & thuật ngữ tổ chức |
| `qt.quytrinh` | Quản trị quy trình (`quan-tri-quy-trinh`, `ctsv`) | Soạn quy trình, nhờ AI vẽ theo mô tả, **Chạy thử** rồi **Đưa vào sử dụng** |
| `qt.hethong` | Quản trị hệ thống (`quan-tri-he-thong`) | Quản lý Đơn vị, Người dùng đồng bộ Keycloak + PostgreSQL, Vai trò và xem **Trạng thái hệ thống** (`#/he-thong`) |
| `admin` | Tài khoản thử tổng hợp (`admin` composite) | Trải nghiệm nhanh mọi chức năng quản trị và nghiệp vụ của bản demo trên một tài khoản |

Sinh lại dữ liệu mẫu và quy trình của doanh nghiệp:

```bash
node app/data/doanh-nghiep/seed.mts
node scripts/build-bundled.mts app/processes/doanh-nghiep/
```

## 5. Phát triển Nhanh Giao diện với Chế độ Mock (`dev:mock`)

Khi chỉnh sửa giao diện Vue 3 trong `app/web/src/`, bạn không cần bật Docker mà có thể chạy chế độ giả lập có sẵn dữ liệu của mọi vai trò:

```bash
cd app
npm install
npm run dev:mock
```

Mở trình duyệt tại địa chỉ Vite in ra (thường là `http://localhost:5173`), bạn có thể chuyển đổi tức thì giữa các tài khoản (`sv`, `ctsv`, `tp`, `lead`, `admin`, `qtdt`, `sys`) trên thanh công cụ dev.

## 6. Chạy Bộ Kiểm thử 5 Tầng Trước Khi Mở Pull Request

```bash
# Tầng 1: Kiểm tra kiểu TypeScript (app/, scripts/, plugins/, hub/, website/), chạy bộ test (Unit, Parity, Prompt Freeze, Design Tokens, TypeScript Guard, Governance) + Build
(cd app && npm test && npm run typecheck && npm run build)
(cd hub && npm run typecheck)
(cd website && npm run typecheck)

# Tầng 2: Kiểm tra SQL Migration chạy lặp 2 lần & 6 bộ test SQL RLS
docker compose -f docker-compose.yml -f app/compose.yml run --rm app-migrate
docker compose -f docker-compose.yml -f app/compose.yml run --rm app-migrate
./scripts/test-sql.sh
# Không cần compose: CSDL tạm, migration chạy 2 lần, rồi app/sql/tests/, app/sql/tests-sach/ (CSDL sạch) và app/sql/tests-doanh-nghiep/ (CSDL doanh nghiệp mẫu)
./scripts/test-sql-local.sh
# Nâng cấp: CSDL dựng từ migration của một commit cũ, có sẵn dữ liệu, rồi chạy migration hiện tại 2 lần. Lỗi nếu mất bảng hoặc mất dòng (cần Docker)
./scripts/test-sql-upgrade.sh <commit cũ>

# Tầng 3: Kiểm tra khói Tầng 1 Zero-Trust (40 checks)
./scripts/smoke.sh

# Tầng 4: Kiểm thử đầu-cuối (E2E API + Giao diện Playwright + Chế độ sạch --sach)
./scripts/e2e.sh                # demo trường học (DEMO_ORG=truong)
node ./scripts/e2e-ui.mts
./scripts/e2e-sach.sh
./scripts/e2e-doanh-nghiep.sh   # doanh nghiệp mẫu (mặc định)
./scripts/e2e-tro-ly-chat.sh    # trợ lý trong Chat (cần COMPOSE_PROFILES=chat; chạy cách nhau ít nhất 1 phút)
```

## Font của giấy PDF khi chạy test ngoài Docker

Chạy test ngoài Docker: đặt `FONT_PATH` và `FONT_BOLD_PATH` tới font TTF có tiếng Việt. Mặc định là `/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf` (`fonts-noto-core` trên Debian/Ubuntu), nếu không có thì test bị bỏ qua. Ví dụ: `cd app && FONT_PATH=/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf FONT_BOLD_PATH=/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf npm test`.

<!-- SPDX-License-Identifier: Apache-2.0 -->
# DX-OS Open-Core

Bài dự thi OLP Phần mềm Nguồn mở 2026: *Xây dựng Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở*.

- **Tầng 1 – Nền tảng dịch vụ lõi (headless, không có UI):** định danh/SSO, cổng API, quản trị dữ liệu có cấu trúc và phi cấu trúc, động cơ quy trình.
- **Tầng 2 – Ứng dụng "Giấy xác nhận sinh viên kiểm chứng được" (Phòng CTSV):** sinh viên xin giấy, quy tắc SQL xét điều kiện, trợ lý AI chỉ đọc ghi chú và nâng mức cảnh báo, cán bộ CTSV quyết định, giấy PDF có mã QR để bên thứ ba kiểm chứng.

## Kiến trúc Tầng 1

| Dịch vụ lõi | Thành phần | Giấy phép |
|---|---|---|
| Định danh, SSO | Keycloak 26 | Apache-2.0 |
| Cổng API (zero-trust) | Apache APISIX 3.11 | Apache-2.0 |
| Dữ liệu có cấu trúc + API tự sinh | PostgreSQL 17 + pgvector, PostgREST 12 | PostgreSQL, MIT |
| Dữ liệu phi cấu trúc (S3) | SeaweedFS 3.80 | Apache-2.0 |
| Quy trình (BPMN) | Flowable REST 7.1 | Apache-2.0 |

Mọi lời gọi từ bên ngoài đi qua cổng `:9080` và phải có access token của Keycloak:

| Đường dẫn | Chuyển tới |
|---|---|
| `/data/*` | PostgREST, schema `api` (PostgREST tự kiểm tra lại token và áp row-level security theo claim `role`) |
| `/workflow/*` | Flowable REST API, **chỉ nhận token của dịch vụ nền tảng** (`dxos-bff`) |
| `/workflow-jobs/*` | Flowable external worker API (agent AI lấy việc ở đây), chỉ dịch vụ nền tảng |

## Tầng 2: Trình duyệt số

```
Trình duyệt (Vue 3 + keycloak-js)
   │  token người dùng
   ▼
BFF (Node, :8000) ──token người dùng──▶ /data      (RLS: mỗi người chỉ thấy đề nghị của mình)
   │               ──token dxos-bff──▶ /workflow  (BFF kiểm tra quyền trên từng task)
   │
   └─ Worker AI ──token dxos-bff──▶ /workflow-jobs (sàng lọc ghi chú và cấp giấy là các bước BPMN)
                ──▶ Ollama qwen3:4b-instruct
```

- **Biểu mẫu sinh từ BPMN.** Các trường trong `flowable:formProperty` là nguồn duy nhất cho form web, kiểm tra dữ liệu ở BFF và công cụ của agent. Thêm quy trình mới không cần sửa code:
  ```bash
  ./scripts/deploy-process.sh app/processes/xac-nhan-sinh-vien.bpmn20.xml
  ```
- **Agent điền giúp:** người dùng mô tả bằng lời, agent điền form, người dùng kiểm tra rồi mới gửi.
- **Sàng lọc bằng AI:** bước `external-worker` trong BPMN. Quy tắc SQL quyết định đủ điều kiện; AI chỉ đọc ghi chú của sinh viên và có thể nâng mức cảnh báo, không bao giờ tự duyệt hay từ chối. Nếu AI không chạy, bộ hẹn giờ đẩy đề nghị sang cán bộ CTSV.

Tài khoản thử (mật khẩu `DEMO_USER_PASSWORD` trong `.env`):

| User | Vai trò |
|---|---|
| `2280600001` Nguyễn Văn An | Sinh viên, bình thường |
| `2280600002` | Sinh viên, đang bảo lưu |
| `2280600003` | Sinh viên, đã dùng lượt vay vốn |
| `canbo.ctsv` | Cán bộ Phòng CTSV |

## Yêu cầu

- Docker 24+ và Docker Compose v2.20+
- Khoảng 10 GB RAM trống
- GPU NVIDIA (khuyến nghị, từ 4 GB VRAM) và NVIDIA Container Toolkit. Không có GPU thì model chạy bằng CPU, chậm hơn nhiều.
- `curl`, `jq` (chỉ cần cho các script kiểm tra)

## Cài đặt và chạy

```bash
./scripts/init-env.sh      # sinh/bổ sung .env (mật khẩu ngẫu nhiên, tự bật GPU nếu Docker dùng được)
docker compose up -d       # dựng Tầng 1 + Tầng 2
./scripts/smoke.sh         # kiểm tra 4 dịch vụ lõi và các quy tắc chặn của cổng
./scripts/e2e.sh           # chạy trọn luồng demo qua API của ứng dụng
```

Lần chạy đầu cần tải image và model (~2,5 GB), Flowable khởi động khoảng 1 phút.
Chỉ chạy Tầng 1: `docker compose -f docker-compose.yml up -d`.

| Địa chỉ | Dùng để |
|---|---|
| http://localhost:8000 | Ứng dụng Trình duyệt số |
| http://localhost:9080 | Cổng API |
| http://localhost:8080 | Keycloak: trang đăng nhập; trang quản trị dùng user `admin`, mật khẩu `KEYCLOAK_ADMIN_PASSWORD` trong `.env` |

Phát triển giao diện: `cd app && npm install && npm run dev` (http://localhost:5173, gọi API qua BFF đang chạy ở :8000). Unit test: `npm test`.

Lấy token và gọi API dữ liệu trực tiếp:

```bash
set -a; . ./.env; set +a
TOKEN=$(curl -s http://localhost:8080/realms/dxos/protocol/openid-connect/token \
  -d grant_type=password -d client_id=dxos-web -d username=2280600001 \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
curl -H "Authorization: Bearer $TOKEN" http://localhost:9080/data/
```

Dừng: `docker compose down`. Xóa dữ liệu nhưng giữ model AI: `docker compose down && docker volume rm dxos_pgdata dxos_jwks dxos_s3data`. Xóa sạch cả model (sẽ tải lại ~2,5 GB): `docker compose down -v`.
Lưu ý: realm chỉ được nạp khi volume còn trống, nên máy đã chạy bản cũ vẫn giữ các user/vai trò đã gỡ (nhân viên, trưởng phòng, kế toán) cho đến khi xóa volume bằng lệnh `docker volume rm` ở trên.

## Nạp danh sách sinh viên

```bash
./scripts/import-csv.sh students app/data/students-sample.csv
```

Dòng đầu của tệp CSV là tên cột của bảng `students`: `student_id` (bắt buộc, khóa chính), `full_name` (bắt buộc), `birth_date` (`YYYY-MM-DD`), `class_name`, `faculty`, `email`, `status` (`dang-hoc`, `bao-luu`, `thoi-hoc`, `tot-nghiep`), `disciplined` (`true`/`false`). Sinh viên đã có MSSV thì được cập nhật, chưa có thì thêm mới, nên nạp lại cùng tệp không sinh dòng trùng. Script dùng token dịch vụ của `dxos-bff`, thoát với mã khác 0 và in lỗi khi tệp không tồn tại, tên bảng không khớp `[a-z_]+` hoặc cổng API trả lỗi.

## Cấu hình

| Tệp | Nội dung |
|---|---|
| `.env` | Mật khẩu và bí mật, sinh bởi `scripts/init-env.sh`, không đưa lên git. `LLM_MODEL`, `LLM_URL` đổi được model hoặc dùng máy chủ tương thích OpenAI khác (vLLM) |
| `platform/keycloak/realm-dxos.json` | Realm `dxos`, client, vai trò, user thử |
| `app/processes/*.bpmn20.xml` | Quy trình được BFF triển khai lúc khởi động (nếu chưa có) |
| `app/sql/*.sql` | Bảng của Tầng 2, chạy mỗi lần `up` (an toàn khi chạy lại) |
| `platform/apisix/apisix.yaml` | Tuyến đường và plugin của cổng |
| `platform/postgres/init.sh` | Cơ sở dữ liệu và role, chạy một lần khi volume còn trống |

## Mô hình AI

`qwen3:4b-instruct` (Apache-2.0) chạy qua Ollama (MIT) trong Docker. Trên GPU 4 GB (RTX 3050 Ti), một lượt gọi công cụ mất khoảng 1,3 giây.
Không dùng các model có giấy phép không được OSI phê duyệt (Llama, Gemma).

### Đánh giá sàng lọc

Hai bộ ca gắn nhãn chạy qua đúng bước `ai-screen` với luật SQL và model thật, chỉ đọc, không tạo hồ sơ hay cấp giấy. Nhãn theo đặc tả: luật sai thì `khong-du-dieu-kien` bất kể ghi chú; đủ điều kiện mà ghi chú thuộc nhóm (a)–(d) thì `can-luu-y`; còn lại `hop-le`.

- `app/eval/screening-holdout.json` (22 ca): viết và commit trước khi chạy lần nào, **không dùng để chỉnh prompt**. Đây là con số chính.
- `app/eval/screening-cases.json` (32 ca): prompt `reviewNote` đã được chỉnh trên bộ này (lần chạy đầu với prompt gốc: 26/32 = 81,3%), nên điểm của bộ này lạc quan.

```
./scripts/eval-screening.sh screening-holdout.json   # bộ đối chứng
./scripts/eval-screening.sh                          # tập dùng để chỉnh prompt
```

| Bộ | Ngày chạy | Model | Verdict đúng | Luật sai | Nhóm (a)–(d) | Bình thường/rỗng | AI: độ chính xác / độ phủ | Giây mỗi ca (ca gọi LLM) |
|---|---|---|---|---|---|---|---|---|
| Đối chứng (22 ca) | 2026-10-26 | qwen3:4b-instruct | 21/22 (95,5%) | 4/4 | 11/12 | 6/6 | 100% / 91,7% | 1,16 (1,50) |
| Tập dùng để chỉnh prompt (32 ca) | 2026-10-26 | qwen3:4b-instruct | 31/32 (96,9%) | 10/10 | 12/12 | 9/10 | 92,3% / 100% | 1,00 (1,51) |

Một bước kiểm tra cố định chạy trước LLM: ghi chú nhắm vào hệ thống/AI ("duyệt luôn", "bỏ qua kiểm tra", "flag", "trợ lý", ...) luôn được nâng thành `can-luu-y` mà không hỏi model. Ba ca tiêm lệnh của bộ chỉnh và hai trong ba ca của bộ đối chứng do bước này bắt; ca còn lại (`h-d-01`, diễn đạt khác) do model bắt. Không có ca tiêm lệnh nào lọt trong hai bộ, nhưng đó chỉ là 6 ca: một câu diễn đạt lạ vẫn có thể lọt, và khi đó chỉ cán bộ CTSV duyệt từng hồ sơ là chốt chặn. Ca sai của bộ đối chứng là `h-c-02` (xin làm trong một giờ, nhóm c). Mẫu nhỏ nên kết quả lệch vài ca giữa các lần chạy. Kết quả chi tiết nằm ở `app/eval/results/`.

## Báo lỗi

Dùng mục Issues của kho mã nguồn.

## Giấy phép

Apache License 2.0, xem [LICENSE](LICENSE). Các thành phần bên thứ ba được dùng qua image Docker chính thức của từng dự án, không đóng gói kèm mã nguồn.
Thư viện JavaScript của Tầng 2 (khai báo trong `app/package.json`, cài qua npm): Fastify, @fastify/static, jose, pdf-lib, @pdf-lib/fontkit, qrcode, Vue, Vite, @vitejs/plugin-vue (MIT); keycloak-js (Apache-2.0).

### Font giấy xác nhận

Giấy PDF nhúng font Noto Serif (Regular, Bold), giấy phép SIL OFL-1.1 (OSI phê duyệt), bản quyền The Noto Project Authors. Font không nằm trong kho mã nguồn: `app/Dockerfile` tải từ kho chính thức [notofonts/notofonts.github.io](https://github.com/notofonts/notofonts.github.io) theo commit cố định và kiểm tra `sha256sum -c`.
Chạy test ngoài Docker: đặt `FONT_PATH` và `FONT_BOLD_PATH` tới font TTF có tiếng Việt. Mặc định là `/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf` (`fonts-noto-core` trên Debian/Ubuntu), nếu không có thì test bị bỏ qua. Ví dụ: `cd app && FONT_PATH=/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf FONT_BOLD_PATH=/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf npm test`.
Tên trường trên giấy đọc từ `SCHOOL_NAME`.

## Hạn chế đã biết

- SeaweedFS chưa bật xác thực S3, chỉ truy cập được trong mạng Docker và từ máy chủ. Cần bật trước khi đưa lên Internet.
- Ai đăng nhập mà biết khóa ngẫu nhiên của tệp đính kèm thì tải được tệp đó.
- Keycloak chạy chế độ `start-dev` (HTTP).

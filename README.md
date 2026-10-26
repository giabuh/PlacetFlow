<!-- SPDX-License-Identifier: Apache-2.0 -->
# DX-OS Open-Core

Bài dự thi OLP Phần mềm Nguồn mở 2026: *Xây dựng Hệ điều hành Chuyển đổi số bằng Công nghệ Lõi nguồn mở*.

- **Tầng 1 – Nền tảng dịch vụ lõi (headless, không có UI):** định danh/SSO, cổng API, quản trị dữ liệu có cấu trúc và phi cấu trúc, động cơ quy trình.
- **Tầng 2 – Ứng dụng minh họa (đang phát triển):** trình – duyệt đề nghị [P], có trợ lý AI thẩm định [I].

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
| `/workflow/*` | Flowable REST API |

## Yêu cầu

- Docker 24+ và Docker Compose v2
- Khoảng 6 GB RAM trống
- `curl`, `jq` (chỉ cần cho script kiểm tra)

## Cài đặt và chạy

```bash
./scripts/init-env.sh      # sinh .env với mật khẩu ngẫu nhiên (không ghi đè nếu đã có)
docker compose up -d       # dựng toàn bộ Tầng 1
./scripts/smoke.sh         # kiểm tra 4 dịch vụ lõi và cổng chặn truy cập không có token
```

Lần chạy đầu cần tải image và chờ Flowable khởi động khoảng 1 phút.

| Địa chỉ | Dùng để |
|---|---|
| http://localhost:9080 | Cổng API |
| http://localhost:8080 | Keycloak: trang đăng nhập; trang quản trị dùng user `admin`, mật khẩu `KEYCLOAK_ADMIN_PASSWORD` trong `.env` |

Tài khoản thử: `demo` / `DEMO_USER_PASSWORD` trong `.env`.

Lấy token và gọi API:

```bash
set -a; . ./.env; set +a
TOKEN=$(curl -s http://localhost:8080/realms/dxos/protocol/openid-connect/token \
  -d grant_type=password -d client_id=dxos-web -d username=demo \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
curl -H "Authorization: Bearer $TOKEN" http://localhost:9080/data/
```

Dừng: `docker compose down`. Xóa sạch dữ liệu: `docker compose down -v`.

## Cấu hình

| Tệp | Nội dung |
|---|---|
| `.env` | Mật khẩu và bí mật, sinh bởi `scripts/init-env.sh`, không đưa lên git |
| `platform/keycloak/realm-dxos.json` | Realm `dxos`, client, user thử |
| `platform/apisix/apisix.yaml` | Tuyến đường và plugin của cổng |
| `platform/postgres/init.sh` | Cơ sở dữ liệu và role, chạy một lần khi volume còn trống |

## Mô hình AI (cho Tầng 2)

`qwen3:4b-instruct` (Apache-2.0) chạy qua Ollama. Trên GPU 4 GB (RTX 3050 Ti), một lượt gọi công cụ mất khoảng 1,3 giây.
Không dùng các model có giấy phép không được OSI phê duyệt (Llama, Gemma).

## Báo lỗi

Dùng mục Issues của kho mã nguồn.

## Giấy phép

Apache License 2.0, xem [LICENSE](LICENSE). Các thành phần bên thứ ba được dùng qua image Docker chính thức của từng dự án, không đóng gói kèm mã nguồn.

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Chính sách bảo mật

## Phiên bản được hỗ trợ

Chỉ nhánh `main` và bản phát hành mới nhất trên trang [Releases](https://github.com/giabuh/PlacetFlow/releases) được cập nhật bản vá bảo mật.

| Phiên bản | Hỗ trợ bảo mật |
|---|---|
| `main` / bản phát hành mới nhất | ✅ Có |
| Các bản phát hành cũ hơn | ❌ Không |

## Báo lỗ hổng

**Không đăng lỗ hổng bảo mật trong Issues hay Pull Request công khai.** Hãy báo riêng tư qua tính năng **Private vulnerability reporting** của GitHub tại tab **Security → [Report a vulnerability](https://github.com/giabuh/PlacetFlow/security/advisories/new)**.

Nên gửi kèm:
- Thành phần bị ảnh hưởng (cổng APISIX, Keycloak, PostgREST RLS, BFF, bộ kiểm duyệt BPMN/DMN `validate.ts`, trang kiểm chứng QR, sổ ghi chuỗi băm...).
- Các bước tái hiện chi tiết.
- Mức độ ảnh hưởng và phiên bản/commit đã thử (`git rev-parse --short HEAD`).

Đội phát triển phản hồi trong vòng 3 ngày làm việc và thông báo lại khi bản vá được phát hành. Câu hỏi chung về bảo mật (không phải lỗ hổng) đặt ở [GitHub Discussions](https://github.com/giabuh/PlacetFlow/discussions); kho không dùng địa chỉ e-mail liên hệ.

## Mô hình bảo vệ hiện có

- **Cổng API Zero-Trust (Apache APISIX):** Mọi lời gọi vào Tầng 1 đi qua APISIX và được xác thực chữ ký JWT của Keycloak.
- **Tách biệt danh tính người dùng và dịch vụ nền tảng:**
  - Tuyến `/data/*` nhận JWT người dùng và chuyển tới PostgREST để cưỡng chế **Row-Level Security (RLS)** tại PostgreSQL.
  - Tuyến `/workflow/*` và `/workflow-jobs/*` chỉ nhận token của dịch vụ nền tảng `placetflow-bff`, từ chối mọi token người dùng.
  - Tuyến `/identity/*` chỉ nhận token của `placetflow-users` và giới hạn theo danh sách trắng (method + path) tại biên cổng.
- **Kiểm duyệt tĩnh quy trình BPMN/DMN (`app/server/workflow/validate.ts`):** Chặn XXE (`<!DOCTYPE`, `<!ENTITY`), `<scriptTask>`, `flowable:class`, `flowable:delegateExpression`, listener và biểu thức JUEL tùy ý trước khi gửi tới Flowable.
- **AI chịu quản trị:** Trích xuất PDF chạy trong Worker Thread giới hạn bộ nhớ (`pdftext.ts`), lọc ký tự độ rộng bằng 0 và ẩn câu lệnh Prompt Injection; AI chỉ gắn nhãn cảnh báo, không bao giờ tự duyệt hay từ chối.
- **Sổ ghi chuỗi băm SHA-256 & Mốc sổ ghi (ADR 0008):** Bảng `api.document_events` chặn `UPDATE`/`DELETE` bằng trigger và in mốc `<seq>.<hash32>` vào mã QR trên giấy để phát hiện ngay cả khi quản trị viên CSDL sửa lịch sử.

- **Nguồn từ link CSV (`app/server/ekg/nguon-ngoai.ts`):** máy chủ chỉ gọi link HTTPS; mọi địa chỉ IP mà tên miền phân giải ra được kiểm ngay lúc mở kết nối, nên link trỏ vào loopback, mạng nội bộ, link-local hay 0.0.0.0/8 bị chặn, kể cả khi tên miền đổi địa chỉ giữa hai lần phân giải. Không đi theo chuyển hướng, tối đa 10 giây và 2 MB. Token của link nằm ở `api.nguon_ngoai`, chỉ dịch vụ BFF đọc được và không bao giờ được trả về giao diện.

## Phạm vi & Hạn chế đã biết

- Dự án phục vụ cuộc thi OLP Phần mềm Nguồn mở 2026; mật khẩu mẫu sinh tự động bởi `./scripts/init-env.sh` và các tài khoản demo trong realm chỉ dùng cho môi trường thử nghiệm, không phải lỗ hổng.
- Token của nguồn link CSV được lưu dạng rõ trong PostgreSQL (chỉ vai trò `app_service` đọc được). Link Google Sheets "Công bố lên web" công khai với bất kỳ ai có link: chỉ dùng cho dữ liệu không nhạy cảm.
- SeaweedFS trong cấu hình demo dùng mạng nội bộ Docker: ứng dụng đi qua route `/storage` của cổng bằng token dịch vụ, nhưng cổng S3 `8333` vẫn không xác thực; khi triển khai thực tế trên Internet cần bật xác thực S3 và TLS cho toàn bộ các điểm cuối.
- Quét mã độc tệp tải lên (profile `scan`) là tùy chọn, chỉ theo chữ ký và không phủ mọi đầu vào ([LIMITATIONS.md](docs/LIMITATIONS.md)).

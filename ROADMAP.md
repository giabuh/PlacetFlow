<!-- SPDX-License-Identifier: Apache-2.0 -->
# Lộ trình phát triển (Roadmap)

Tài liệu này tổng hợp những gì PlacetFlow đã hoàn thành ở bản dự thi **OLP Phần mềm Nguồn mở 2026** và các hướng phát triển tiếp theo trên cùng lõi nguồn mở Apache-2.0. Giới hạn kỹ thuật chi tiết của bản hiện tại được ghi trung thực tại [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Đã hoàn thành (bản dự thi OLP PMNM 2026)

- **Tầng 1 — Lõi nguồn mở chuẩn OSI:** Keycloak 26 (SSO, RBAC, Passkey), Apache APISIX 3.11 (một cổng Zero-Trust duy nhất), PostgreSQL 17 + pgvector & PostgREST 12 (RLS tận dòng, đồ thị EKG, sổ cái SHA-256), Flowable 7.1 (BPMN 2.0, DMN 1.3, `external-worker`), SeaweedFS 3.80 (S3), Ollama `qwen3:4b-instruct` tại chỗ (tùy chọn, profile `ollama`) và Mattermost 12 tùy chọn.
- **Tầng 2 — 4 không gian H–P–D–I:**
  - **Đồ thị tổ chức (EKG) & Liên thông 3 mức:** nối dữ liệu liên phòng không bắt bỏ phần mềm cũ (CSV → tự đọc → đọc/ghi có phiếu xác nhận), xuất chuẩn **W3C JSON-LD 1.1** (`0` blank node) và **ETSI NGSI-LD** kèm màn hình **Xem tệp** (`#/xem-tep`).
  - **Tác động nếu duyệt & Hộp đen quyết định:** tính tác động liên phòng bằng SQL + RLS, niêm phong ảnh chụp căn cứ vào chuỗi băm **SHA-256** (có outbox phục hồi `hop-den-outbox`), cấp PDF kèm mã **QR** xác minh công khai tại `/xac-minh`.
  - **Quy chế nối luật, Khung vẽ BPMN/DMN & Vướng mắc:** biên dịch trực tiếp ra BPMN 2.0 / DMN 1.3 không khóa chân, **Chạy thử** tại chỗ, gom lý do bị trả lại thành đề xuất sửa luật (người quản trị duyệt triển khai).
  - **Trợ lý AI *Human-in-the-loop*:** lớp kiểm chéo số liệu chống bịa, soạn/sửa bản nháp nhiều lượt, duyệt nhanh 3 trạng thái, tùy chọn tách riêng Claude Haiku cho Trợ lý web, và nhắc người duyệt quá hạn qua Mattermost.
- **Tầng 3 — Mở rộng cắm–rút:** Gói ngành (`app/goi/` cho Doanh nghiệp mẫu, Trường đại học, và bản sạch `--sach`) cùng **Plugin ngoài lõi** (`mst-check`, `pluginBroker`, danh mục ký số **Ed25519**).
- **Kỷ luật mã nguồn mở:** tuân thủ **REUSE 3.3**, 15 tài liệu [ADR](docs/adr/), `third-party.mts --check`, bộ đo AI *holdout* công khai và kiểm thử tự động trong CI.

## Ngắn hạn (sau OLP 2026, sau `v2.0.2`)

- **Hoàn thiện gói ngành thứ hai (Trường đại học):** mở rộng bộ biểu mẫu, quy chế và dữ liệu mẫu trên cùng lõi mà không sửa mã nền.
- **Mở rộng danh mục plugin Tầng 3:**
  - Plugin **tra cứu mã số thuế trực tuyến** từ nguồn mở/cơ quan thuế (bổ sung cho `mst-check` hiện kiểm cấu trúc).
  - Mở rộng vùng quét ClamAV (profile `scan` đã quét tệp tải lên, CSV liên thông và gói plugin) sang CSV xem trước, CSV theo link, thân BPMN/XML và PDF do hệ thống tạo.
- **Chuỗi văn bản thay thế:** liên kết văn bản bị thu hồi sang mã văn bản thay thế trên trang `/xac-minh`.
- **Tự động phát hành SBOM:** sinh và đính kèm **CycloneDX SBOM** cùng mã kiểm tra `SHA-256` trong quy trình Release.

## Trung và dài hạn

- **Hoàn thiện hồ dữ liệu phân tích (OLAP / Kho lạnh):** profile `lake` đã sao ba bảng đã đóng ra Parquet; còn lại lịch xóa/lưu trữ khỏi PostgreSQL, mã hóa hoặc xác thực S3 cho kho, và thêm bảng.
- **Ký số pháp lý & neo độc lập bên ngoài:** hỗ trợ ký số PDF theo chuẩn PAdES/CA và neo mốc đầu chuỗi sổ cái sang kho chứng thực độc lập ngoài hệ thống.
- **Bản sao số thời gian thực:** trang thiết bị đã nhận số liệu cảm biến ký HMAC (bản minh họa, doanh nghiệp mẫu); còn lại giao thức công nghiệp (MQTT, OPC UA), cơ sở dữ liệu chuỗi thời gian, màn hình quản trị thiết bị và NGSI-LD broker.
- **Ứng dụng di động & Hệ sinh thái cộng đồng:** đóng gói ứng dụng di động bổ trợ cho trải nghiệm web di động + Passkey hiện nay, mở rộng đầu nối kế toán Mức 3 cùng cộng đồng đóng góp gói ngành và plugin.

---

Đề xuất ý tưởng mới hoặc tham gia đóng góp tại [GitHub Issues](https://github.com/giabuh/PlacetFlow/issues) và [CONTRIBUTING.md](CONTRIBUTING.md).

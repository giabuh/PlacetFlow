<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kiến trúc

Hệ thống chia thành ba lớp. Mọi logic của Phòng CTSV nằm ở Tầng 2; Tầng 1 giữ tổng quát và không biết "giấy xác nhận sinh viên" là gì.

```mermaid
flowchart TB
  subgraph Client["Lớp người dùng"]
    SV["Sinh viên (trình duyệt)"]
    CB["Cán bộ CTSV (trình duyệt)"]
    TP["Bên nhận: ngân hàng, phường (quét QR, không đăng nhập)"]
  end
  subgraph T2["Tầng 2: ứng dụng CTSV (app/)"]
    WEB["Web Vue 3 + keycloak-js"]
    BFF["BFF Fastify :8000<br/>kiểm tra token, quyền từng task,<br/>/public/verify, /v/:id"]
    WK["Worker lookup + ai-screen + issue-document<br/>(Flowable external worker, chạy trong BFF)"]
    LLM["Ollama + qwen3:4b-instruct"]
    SQL["app/sql: silo phòng ban, view liên thông,<br/>documents, document_events"]
    BPMN["app/processes/*.bpmn20.xml + *.dmn"]
  end
  subgraph T1["Tầng 1: nền tảng lõi (headless)"]
    KC["Keycloak: định danh, SSO"]
    GW["APISIX :9080: cổng API, kiểm tra token"]
    PG[("PostgreSQL 17 + PostgREST<br/>schema api, row-level security")]
    FL["Flowable REST: động cơ BPMN + DMN"]
    S3[("SeaweedFS: S3")]
  end
  SV --> WEB
  CB --> WEB
  TP -->|"GET /v/{mã}"| BFF
  WEB --> BFF
  WEB -->|"đăng nhập"| KC
  BFF -->|"/data (token người dùng)"| GW
  BFF -->|"/workflow (token dxos-bff)"| GW
  WK -->|"/workflow-jobs (token dxos-bff)"| GW
  BFF --> S3
  WK --> LLM
  GW --> PG
  GW --> FL
  KC -. "JWKS" .-> GW
  KC -. "JWKS" .-> PG
  BPMN -->|"triển khai"| FL
  SQL --> PG
```

## Luồng token

Chỉ có hai loại danh tính cầm token: người dùng và dịch vụ nền tảng `dxos-bff`.

| Danh tính | Lấy token thế nào | Gọi được gì | Ai chặn |
|---|---|---|---|
| Người dùng (`sinh-vien`, `ctsv`) | Đăng nhập Keycloak, client `dxos-web` (PKCE). Token có claim `role = app_user` | `/data/*` (PostgREST) với row-level security: sinh viên chỉ thấy dòng của mình, `ctsv` thấy tất cả. Không gọi được `/workflow*` | APISIX: `/workflow*` từ chối token có `azp` khác `dxos-bff` (403) |
| `dxos-bff` | Client credentials, client `dxos-bff`. Token có claim `role = app_service` | `/workflow/*`, `/workflow-jobs/*`, và `/data/*` với vai trò `app_service` (ghi sổ, nạp CSV, gọi hàm luật) | Chỉ BFF và các script `scripts/*.sh` giữ `BFF_CLIENT_SECRET` |
| Không đăng nhập | Không có token | `GET /v/{mã}` và `GET /public/verify/{mã}` do BFF phục vụ. BFF tự gọi hàm `verify_document` bằng token `dxos-bff`, giới hạn 30 lần/phút | BFF: chỉ trả họ tên viết tắt, 4 số cuối MSSV, không có trang liệt kê |

PostgREST đăng nhập bằng role `authenticator` rồi chuyển sang role ghi trong claim `role` của token (`anon`, `app_user`, `app_service`). Claim này do mapper `postgrest-role` của từng client Keycloak đặt.
BFF kiểm tra quyền trên từng task Flowable (`allowedTask`) vì Flowable chỉ biết một tài khoản quản trị duy nhất.

## Luồng một giấy xác nhận, từ lúc xin đến lúc quét QR

```mermaid
sequenceDiagram
  autonumber
  actor SV as Sinh viên
  participant BFF
  participant FL as Flowable
  participant DB as PostgreSQL (api)
  participant AI as Ollama
  actor CB as Cán bộ CTSV
  actor TP as Bên nhận
  SV->>BFF: Gửi form (loại giấy, mục đích, ghi chú)
  BFF->>FL: Khởi tạo xac-nhan-sinh-vien (initiator = MSSV)
  FL-->>BFF: Việc lookup (external worker)
  BFF->>DB: Tra view students, han_muc_giay (khai báo lookup_* trong BPMN)
  BFF->>FL: Hoàn thành lookup (sv_*, hm_*)
  FL->>FL: Bảng DMN xacNhanSV_dieuKien__<băm> -> danh sách lý do
  FL-->>BFF: Việc ai-screen (external worker)
  BFF->>AI: Đọc ghi chú (sau bước chặn cố định)
  AI-->>BFF: flag, reason
  Note over BFF: verdict = luật, AI chỉ nâng thành can-luu-y
  BFF->>FL: Hoàn thành ai-screen (aiVerdict, aiReview)
  CB->>BFF: Xem hàng việc, duyệt từng hồ sơ hoặc "Duyệt N hồ sơ hợp lệ"
  BFF->>FL: Hoàn thành ctsvReview (decision = duyet)
  FL-->>BFF: Việc lookup lần hai, rồi chạy lại bảng DMN
  FL-->>BFF: Việc issue-document
  BFF->>BFF: Lý do mới mà không có lý do ngoại lệ thì không cấp
  BFF->>BFF: Sinh PDF A4 có QR, tính SHA-256
  BFF->>BFF: Lưu PDF vào SeaweedFS (documents/{id}.pdf)
  BFF->>DB: issue_document -> dòng documents + sự kiện cap (chuỗi băm)
  SV->>BFF: Tải PDF từ "Văn bản"
  TP->>BFF: Quét QR -> /v/{id}
  BFF->>DB: verify_document
  BFF-->>TP: HỢP LỆ / HẾT HẠN / ĐÃ THU HỒI (họ tên viết tắt, 4 số cuối MSSV)
  CB->>BFF: Thu hồi kèm lý do
  BFF->>DB: revoke_document -> sự kiện thu-hoi nối vào chuỗi
```

Các điểm cần nhớ:

- **Luật quyết định, AI không quyết định.** Bảng DMN điều kiện trả danh sách lý do. Có lý do thì verdict là `khong-du-dieu-kien`; nếu đủ điều kiện mà ghi chú đáng lưu ý thì `can-luu-y`; còn lại `hop-le`. AI không hạ được mức cảnh báo và không duyệt hay từ chối. Khi AI lỗi, verdict vẫn có từ luật, kèm ghi chú "AI không khả dụng". Hẹn giờ 2 phút trong BPMN đẩy hồ sơ sang cán bộ nếu worker không chạy.
- **Cán bộ luôn là người quyết định.** Hồ sơ không qua luật vẫn đến cán bộ; duyệt ngoại lệ cần ghi lý do và được ghi vào sổ. Trước khi cấp, quy trình tra dữ liệu và chạy bảng luật lại; nếu không còn đạt, hồ sơ quay về cán bộ kèm lý do.
- **Sổ ghi chỉ thêm.** `api.documents` và `api.document_events` có trigger chặn `UPDATE`, `DELETE`, `TRUNCATE`. Mỗi sự kiện chứa SHA-256 của sự kiện trước; sự kiện `cap` còn niêm phong cả dòng giấy. `api.verify_ledger()` duyệt cả chuỗi và báo sự kiện đầu tiên bị phá. Xem [ADR 0007](adr/0007-so-ghi-postgresql.md).
- **Trạng thái giấy suy ra, không lưu.** `hop-le`, `het-han`, `da-thu-hoi` tính từ sự kiện mới nhất và hạn dùng. Trang kiểm chứng còn cho thả file PDF để so SHA-256 với sổ (file không rời khỏi trình duyệt).
- **Một file BPMN là một dịch vụ.** Form, danh mục và quyền khởi tạo (`flowable:candidateStarterGroups`) đều đọc từ BPMN. Xem [hướng dẫn thêm quy trình](guides/them-quy-trinh.md).

## Lõi đa quy trình

Mọi quy trình (giấy xác nhận sinh viên, duyệt đề cương, duyệt tờ trình) chạy cùng một luồng chuẩn và cùng ba worker; chỗ khác nhau nằm trong BPMN và DMN:

```
start ─▶ lookup ─▶ DMN điều kiện ─▶ (DMN cấp duyệt) ─▶ ai-screen ─▶ người duyệt ─┬─ duyet ─▶ lookup ─▶ DMN lại ─▶ issue-document ─▶ end-approved
  ▲                                                                              ├─ tu-choi ─▶ end-rejected
  └──────────────────────────────── bổ sung (assignee = initiator) ◀─────────────┘─ bo-sung
```

**Silo → view → lookup → DMN → người duyệt → sổ ghi.** Dữ liệu của mỗi phòng nằm ở schema riêng (`dao_tao`, `ctsv`, `nhan_su`, `tai_chinh`), API không đọc thẳng được. Lớp điều phối chỉ thấy các view trong `api` đã đăng ký ở `api.nguon_du_lieu` (`students`, `han_muc_giay`, `can_bo`, `hoc_phan`, `dinh_muc_con_lai`). BPMN khai báo cần tra gì (`lookup_<n>_<ten> = view:cột=biến`); worker `lookup` tra và đặt biến `<ten>_found`, `<ten>_<cột>`, luôn đủ mọi cột kể cả khi không có dòng. Bảng DMN đọc các biến đó: bảng `COLLECT` cho lý do không đạt, bảng `FIRST` cho rẽ nhánh (ví dụ tờ trình vượt định mức còn lại thì lên Ban Giám đốc). Nhóm duyệt có thể lấy từ dữ liệu (`candidateGroups="${cb_nhom_truong_don_vi}"`). Người duyệt quyết định; vết duyệt (`approvalTrail`), người duyệt cuối và nhóm của họ đi vào văn bản. `issue-document` vẽ mẫu văn bản BPMN khai báo và ghi sổ chung `api.documents` với `holder_id`, `issuer_group`, `process_key`, `template`, `metadata` (đơn vị, số tiền) và băm tệp gốc. Định mức còn lại của một đơn vị tính trực tiếp từ sổ, và `issue_document` chặn vượt định mức dưới khóa của sổ (trừ khi nhóm cấp là Ban Giám đốc), nên hai lượt duyệt cùng lúc không tiêu trùng một khoản.

**Kiểm tra và ghim.** Mọi gói BPMN/DMN (đóng sẵn trong `app/processes/` hay tải lên ở trang Quản lý quy trình) đi qua bộ kiểm tra theo danh sách cho phép (`app/server/validate.js`): không script, lớp Java, listener hay biểu thức tùy ý. Bộ triển khai (`app/server/deploy.js`) đổi mỗi khóa DMN thành `<khóa>__<băm nội dung>` và sửa BPMN theo đó, deploy DMN qua DMN API rồi mới tới BPMN: hồ sơ đang chạy giữ bảng luật nó bắt đầu với.

## Địa chỉ công khai

URL trong mã QR và dòng "Kiểm tra tại" của PDF lấy từ biến `PUBLIC_URL` (mặc định `http://localhost:8000`) tại thời điểm cấp giấy. Đổi `PUBLIC_URL` không làm đổi QR của các giấy đã cấp. Đưa lên Internet (HTTPS, tên miền, Keycloak production, bật xác thực S3) chưa nằm trong phạm vi hiện tại.

## Quyết định công nghệ

| ADR | Chủ đề |
|---|---|
| [0001](adr/0001-keycloak.md) | Keycloak cho định danh và SSO |
| [0002](adr/0002-apisix.md) | APISIX làm cổng API |
| [0003](adr/0003-postgrest.md) | PostgreSQL + PostgREST cho dữ liệu có cấu trúc |
| [0004](adr/0004-seaweedfs.md) | SeaweedFS cho dữ liệu phi cấu trúc |
| [0005](adr/0005-flowable.md) | Flowable cho động cơ quy trình |
| [0006](adr/0006-ollama-qwen3.md) | Ollama + Qwen3-4B cho trợ lý AI |
| [0007](adr/0007-so-ghi-postgresql.md) | Sổ ghi trong PostgreSQL thay vì ImmuDB |

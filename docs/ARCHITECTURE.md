<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kiến trúc

Hệ thống chia thành ba lớp. Mọi logic nghiệp vụ nằm ở Tầng 2; Tầng 1 giữ tổng quát (headless) và hoàn toàn độc lập với từng quy trình cụ thể.

![Sơ đồ kiến trúc PlacetFlow: nguồn của các phòng ban vào silo, đồng bộ và hợp nhất thành đồ thị tri thức theo từ vựng chuẩn W3C, trợ lý đọc đồ thị thành tờ căn cứ cho người duyệt, mọi quyết định niêm phong vào sổ cái](design/so-do-kien-truc.svg)

Bản vẽ chi tiết đầy đủ các miền và cơ chế bảo chứng: [design/so-do-kien-truc-chi-tiet.png](design/so-do-kien-truc-chi-tiet.png) (nguồn: [design/so-do-kien-truc-chi-tiet.html](design/so-do-kien-truc-chi-tiet.html)). Sơ đồ tổng quan [design/so-do-kien-truc.svg](design/so-do-kien-truc.svg) là một tệp tự chứa (phông Be Vietnam Pro và icon Lucide nhúng sẵn, mũi tên chuyển động, tắt khi máy bật giảm chuyển động): sửa chữ và vị trí ngay trong tệp. Xuất lại ảnh tĩnh [design/so-do-kien-truc.png](design/so-do-kien-truc.png) dùng khi trình chiếu: `node -e "import{pathToFileURL}from'node:url';import{createRequire}from'node:module';import{execSync}from'node:child_process';const{chromium}=createRequire(execSync('npm root -g').toString().trim()+'/')('playwright'),b=await chromium.launch(),p=await(await b.newContext({viewport:{width:1800,height:1080},reducedMotion:'reduce'})).newPage();await p.goto(pathToFileURL('docs/design/so-do-kien-truc.svg').href);await p.waitForTimeout(500);await p.screenshot({path:'docs/design/so-do-kien-truc.png'});await b.close()"`.

```mermaid
flowchart TB
  subgraph Client["Lớp người dùng"]
    SV["Nhân viên gửi đề nghị (trình duyệt)"]
    CB["Người duyệt: trưởng phòng, Ban Giám đốc (trình duyệt)"]
    TP["Bên nhận: nhà cung cấp, kế toán, kiểm toán<br/>(quét QR, không đăng nhập)"]
  end
  subgraph T2["Tầng 2: ứng dụng quy trình (app/)"]
    WEB["Web Vue 3 + keycloak-js"]
    BFF["BFF Fastify (app:8000 nội bộ)<br/>kiểm tra token, quyền từng task,<br/>/public/verify, /v/:id"]
    WK["Worker lookup + ai-screen + issue-document<br/>(Flowable external worker, chạy trong BFF)"]
    LLM["Ollama + qwen3:4b-instruct (profile ollama)<br/>hoặc Claude qua API (tùy chọn)"]
    SQL["app/sql: silo phòng ban, view liên thông,<br/>sổ ghi, đồ thị tri thức (ekg)"]
    BPMN["app/processes/*.bpmn20.xml + *.dmn"]
  end
  subgraph T1["Tầng 1: nền tảng lõi (headless)"]
    KC["Keycloak /auth: định danh, SSO<br/>(quản trị chỉ ở 127.0.0.1:8081)"]
    GW["APISIX :9080: điểm vào cho mọi lưu lượng,<br/>cổng API, kiểm tra token"]
    PG[("PostgreSQL 17 + PostgREST<br/>schema api, row-level security")]
    FL["Flowable REST: động cơ BPMN + DMN"]
    S3[("SeaweedFS: S3")]
  end
  SV --> GW
  CB --> GW
  TP -->|"GET /v/{mã}"| GW
  GW --> WEB
  GW --> BFF
  GW -->|"/auth/realms/placetflow/*"| KC
  BFF -->|"/data đọc (token người dùng), ghi đề nghị (token placetflow-bff)"| GW
  BFF -->|"/workflow (token placetflow-bff)"| GW
  BFF -->|"/identity (token placetflow-users)"| GW
  WK -->|"/workflow-jobs (token placetflow-bff)"| GW
  BFF --> S3
  WK --> LLM
  GW --> PG
  GW --> FL
  KC -. "JWKS" .-> GW
  KC -. "JWKS" .-> PG
  BPMN -->|"triển khai"| FL
  SQL --> PG
```

## Mã BFF theo miền

`app/server/index.ts` chỉ lắp ráp: tạo Fastify, gắn xác thực và bắt lỗi, dựng đối tượng `ctx` dùng chung (gọi cổng `gw`, token `bffToken`, từ ngữ của tổ chức `w`/`W`, giới hạn AI `aiLimit`…), rồi gọi route của từng miền. Mỗi miền là một thư mục có `routes.ts` xuất `xxxRoutes(app, ctx)`; phần đọc dùng chung giữa các miền là hàm tạo nhận `ctx` và trả về các hàm (`definitions(ctx)`, `requestAccess(ctx)`…), gắn vào `ctx` trước khi đăng ký route.

| Thư mục | Nội dung |
|---|---|
| `requests/` | Tạo đề nghị, AI soạn và kiểm tra trước khi gửi, gửi và theo dõi đề nghị, hàng việc, duyệt từng việc hoặc theo lô, tệp đính kèm, quyền trên task (`allowedTask`), sàng lọc hồ sơ bằng AI (`screening.ts`) |
| `documents/` | Văn bản đã cấp, sổ ghi và mốc chuỗi băm, worker cấp văn bản, trang kiểm chứng công khai |
| `workflow/` | Đọc định nghĩa đã triển khai, quản trị quy trình (danh sách, tác động của phiên bản), sức khỏe quy trình, worker; lõi BPMN: đọc khai báo (`bpmn.ts`), biểu mẫu (`forms.ts`), kiểm duyệt (`validate.ts`), triển khai (`deploy.ts`), luật DMN (`rules.ts`), mẫu (`templates.ts`), tiến độ (`progress.ts`), quyền quản lý quy trình (`ownership.ts`) |
| `builder/` | Trình thiết kế quy trình và trợ lý AI của nó: sinh BPMN/DMN (`build.ts`), route trình dựng (`routes.ts`), danh mục (`catalog.ts`), chạy thử (`try.ts`), gợi ý của trợ lý (`suggest.ts`, `proposal.ts`, `proposal-prompts.ts`, `proposal-repair.ts`), bản đặc tả (`spec.ts`, `spec-normalize.ts`) |
| `sources/` | Nguồn dữ liệu liên thông: tra cứu (`lookup.ts`) và thẻ dữ liệu liên quan (`linked.ts`) |
| `ai/` | Gọi model (`llm.ts`), AI soạn biểu mẫu và các việc AI dùng chung (`agent.ts`) |
| `infra/` | Bộ chuyển đổi hạ tầng: xác thực token, token dịch vụ, gọi cổng và kho tệp (`platform.ts`), trích chữ PDF trong luồng riêng (`pdftext.ts`, `pdftext-worker.ts`) |
| `org/` | Người đang đăng nhập, vai trò, tên và từ ngữ của tổ chức; quản lý đơn vị (`units.ts`) và người dùng (`users.ts`), luật thuần về đơn vị và vai trò (`model.ts`) |
| `insights/` | Tổng quan theo vai trò, lý do hay bị trả lại, trang Theo dõi tiến độ |
| `system/` | Trạng thái các dịch vụ lõi cho quản trị hệ thống |
| `integrations/` | Chat nội bộ, bot thông báo, webhook ra (`webhook.ts`), Trang chính |
| `canvas/` | Trình soạn quy trình: bộ mã hóa hai chiều gói BPMN/DMN ↔ sơ đồ, bộ kiểm tra, chạy thử, nhập/xuất zip, mức sẵn sàng của tổ chức, route `/api/admin/canvas/` |
| `requests/device.ts`, `requests/step-up.ts` | Kiểm giá trị mục thiết bị ở biên tin cậy (`device.ts`: dạng, khoảng, khóa tệp có thật) và luật xác thực lại bằng passkey ở BFF (`step-up.ts`: `acr`, `auth_time` trong 300 giây, một lần chạm một quyết định); xem [ADR 0013](adr/0013-nang-luc-thiet-bi.md) |
| `plugins/` | Plugin chạy ngoài lõi: kiểm bản kê khai (`manifest.ts`), sổ plugin và nhật ký chạy (`registry.ts`), client Keycloak `plugin-<id>` (`keycloak.ts`), route quản trị `/api/admin/plugins` (`routes.ts`) và môi giới việc `/api/plugin/jobs/*` (`broker.ts`); danh mục có chữ ký Ed25519: kiểm chữ ký (`signing.ts`), kiểm index (`catalog-index.ts`), tải và thu hồi (`catalog.ts`), lệnh chạy (`run-snippet.ts`), danh mục chính thức ở `catalog/`, xem [ADR 0014](adr/0014-danh-muc-plugin.md); xem [ADR 0012](adr/0012-plugin-ngoai-loi.md) |
| `ekg/` | Đồ thị tri thức doanh nghiệp: đọc nguồn (`sources.ts`), dựng đồ thị (`project.ts`, `resolve.ts`), đồng bộ (`sync.ts`), tác động khi duyệt (`impact.ts`, `thresholds.ts`), câu tóm tắt (`narrate.ts`), đề xuất nghĩa cột của nguồn (`mapping.ts`), so khớp tên và dữ liệu lệch (`quality.ts`), xác nhận liên thông (`lien-thong.ts`, `lien-thong-routes.ts`), nguồn từ link CSV (`nguon-ngoai.ts`), hỏi đáp (`hoi-dap.ts`, `hoi-dap-routes.ts`), vector hóa đề nghị (`embed.ts`), route (`routes.ts`) |
| `tro-ly/` | Trợ lý hỏi đáp cho web và chat: tách lệnh (`lenh.ts`), hàng đợi AI (`hang-doi.ts`), nhật ký (`nhat-ky.ts`), nối Hỏi đáp (`tro-ly.ts`), route (`routes.ts`) |

Gốc `app/server/` nay chỉ còn `index.ts` (lắp ráp) và `errors.ts` (lỗi trả cho người dùng, `HttpError`). Bộ so khớp từ ngữ của trường nằm ở `app/eval/school-words.ts`, sổ nguồn dùng cho kiểm thử ở `app/test/support/test-sources.ts` (không vào ảnh chạy). `FROZEN_FILES` trong `app/eval/proposal.ts` khóa bằng mã băm các tệp của bộ đo AI (kể cả `builder/`, `ai/`, `workflow/bpmn.ts`, `workflow/forms.ts`, `workflow/validate.ts`, `workflow/templates.ts`, `requests/screening.ts`, `errors.ts`, `eval/school-words.ts`), nên mỗi lần dời các tệp này phải ghi lại `app/eval/proposal-freeze.json`.

## Luồng token

Mọi truy cập từ trình duyệt và bên ngoài đi qua một cổng APISIX (`:9080`). Token của realm `placetflow` có issuer cố định `${PUBLIC_URL}/auth/realms/placetflow` (đặt qua `frontendUrl` của realm và biến `TOKEN_ISSUER` của BFF/PostgREST), dù token được cấp qua lời gọi từ trình duyệt ở `:9080/auth` hay từ container nội bộ `keycloak:8080/auth`. Có ba danh tính cầm token: người dùng, dịch vụ `placetflow-bff` và dịch vụ `placetflow-users`. Khi bật cửa MCP có thêm token của ứng dụng khách AI (dòng cuối bảng).

| Danh tính | Lấy token thế nào | Gọi được gì | Ai chặn |
|---|---|---|---|
| Người dùng (`nhan-vien`, `tp-mkt`, `ban-giam-doc`, …) | Đăng nhập Keycloak qua `/auth`, client `placetflow-web` (PKCE). Token có claim `role = app_user` | `/data/*` (PostgREST) với row-level security: người gửi chỉ thấy đề nghị và văn bản của mình, nhóm cấp văn bản thấy văn bản nhóm đã cấp. Không gọi được `/workflow*` hay `/identity*` | APISIX: `/workflow*` từ chối token có `azp` khác `placetflow-bff` (403); `/identity*` từ chối `azp` khác `placetflow-users` (403) |
| `placetflow-bff` | Client credentials, client `placetflow-bff`. Token có claim `role = app_service` | `/workflow/*`, `/workflow-jobs/*`, và `/data/*` với vai trò `app_service` (ghi sổ, nạp CSV, gọi hàm luật) | Chỉ BFF và các script `scripts/*.sh` giữ `BFF_CLIENT_SECRET` |
| `placetflow-users` | Client credentials, client `placetflow-users` | `/identity/*` (Keycloak Admin REST của realm `placetflow`) để BFF quản lý người dùng, vai trò và client `plugin-*` (thêm `view-clients`, `manage-clients`; cổng chỉ cho đường của client `plugin-*`, kể cả xóa `DELETE /clients/plugin-<id>` khi gỡ cài đặt) | Chỉ BFF giữ `USERS_CLIENT_SECRET`; APISIX chỉ cho phép đúng cặp phương thức + URI trong danh sách cho phép, và thân của lệnh tạo vai trò, tạo hoặc sửa người dùng chỉ được mang các khóa BFF gửi (không vai trò gộp, không mật khẩu, nhóm hay thuộc tính, không tên `service-account-*`) |
| `plugin-<id>` (mỗi plugin một client) | Client credentials, client `plugin-<id>`, không có vai trò nào | Chỉ `/api/plugin/jobs/*` của BFF (qua cổng, token Keycloak) | Chỉ dịch vụ plugin giữ secret; token plugin bị mọi route `/api` khác từ chối (403), xem [ADR 0012](adr/0012-plugin-ngoai-loi.md) |
| Không đăng nhập | Không có token | `GET /v/{mã}` và `GET /public/verify/{mã}` đi qua APISIX tới BFF. BFF tự gọi hàm `verify_document` bằng token `placetflow-bff`, giới hạn 30 lần/phút theo địa chỉ IP thật từ APISIX (`trustProxy: true`) | BFF: chỉ trả loại văn bản, đơn vị, họ tên người nhận và hạn dùng (bộ mẫu trường: họ tên viết tắt, 4 số cuối MSSV), không có trang liệt kê; APISIX chỉ mở `/auth/realms/placetflow*` và `/auth/resources/*`, chặn mọi đường dẫn khác dưới `/auth` và tham số `;` (403) |
| Ứng dụng khách AI (Claude, ChatGPT), chỉ khi `MCP_ENABLED=1` | Đăng nhập Keycloak qua `/auth`, client công khai `placetflow-mcp` (PKCE, có màn hình đồng ý). Token có `aud` = `${PUBLIC_URL}/mcp` và `azp` = `placetflow-mcp`, không mang vai trò nào và không có claim `role` | `/mcp` và không gì khác | BFF: `/api/*` trả `403` cho mọi token có `azp` = `placetflow-mcp`, cả khi cửa MCP tắt; APISIX: `/data/*` trả `403` cho token đó; Keycloak: API tài khoản từ chối vì token không có audience `account` |

PostgREST đăng nhập bằng role `authenticator` rồi chuyển sang role ghi trong claim `role` của token (`anon`, `app_user`, `app_service`). Claim này do mapper `postgrest-role` của từng client Keycloak đặt.
BFF kiểm tra quyền trên từng task Flowable (`allowedTask`) vì Flowable chỉ biết một tài khoản quản trị chung cho mọi người dùng.

## Luồng một đề nghị mua sắm, từ lúc gửi đến lúc quét QR

Ví dụ của doanh nghiệp mẫu: `nv.mkt` (Phòng Marketing) xin mua thiết bị 25 triệu đồng, `tp.mkt` duyệt. Bộ mẫu trường đi đúng luồng này với quy trình `xac-nhan-sinh-vien`.

```mermaid
sequenceDiagram
  autonumber
  actor NV as Nhân viên (nv.mkt)
  participant BFF
  participant FL as Flowable
  participant DB as PostgreSQL (api, ekg)
  participant AI as Ollama
  actor TP as Trưởng phòng (tp.mkt)
  actor BN as Bên nhận
  NV->>BFF: Gửi biểu mẫu (loại chi, số tiền, mã số thuế nhà cung cấp, thuyết minh)
  BFF->>FL: Khởi tạo mua-sam (initiator = nv.mkt)
  FL-->>BFF: Việc lookup (external worker)
  BFF->>DB: Tra view can_bo, dinh_muc_con_lai (khai báo lookup_* trong BPMN)
  BFF->>FL: Hoàn thành lookup (cb_*, dm_*)
  FL->>FL: DMN muaSam_dieuKien -> lý do không đạt, muaSam_capDuyet -> cấp duyệt
  FL-->>BFF: Việc ai-screen (external worker)
  BFF->>AI: Đọc thuyết minh theo tiêu chí khai báo (sau bước chặn cố định)
  AI-->>BFF: flag, reason
  Note over BFF: verdict = luật, AI chỉ nâng thành can-luu-y
  BFF->>FL: Hoàn thành ai-screen (aiVerdict, aiReview)
  TP->>BFF: Mở hồ sơ trong Hộp việc
  BFF->>DB: Tác động nếu duyệt: ngân sách, khoản cùng loại, nhà cung cấp (đồ thị tri thức)
  TP->>BFF: Duyệt, Xác nhận
  BFF->>DB: ghi_hop_den: niêm phong bảng tác động người duyệt đã thấy (dòng quyet-dinh)
  BFF->>FL: Hoàn thành tpReview (decision = duyet)
  FL-->>BFF: lookup lần hai, chạy lại hai bảng DMN (vượt cấp thì sang Ban Giám đốc)
  FL-->>BFF: Việc issue-document
  BFF->>BFF: Lý do mới mà không ghi vì sao vẫn duyệt thì không cấp
  BFF->>DB: Đọc dòng cuối sổ (mốc)
  BFF->>BFF: Sinh phiếu phê duyệt PDF có QR kèm mốc, tính SHA-256
  BFF->>BFF: Lưu PDF vào SeaweedFS (documents/{id}.pdf)
  BFF->>DB: issue_document -> dòng documents + sự kiện cap (chuỗi băm), vượt định mức thì không cấp, hồ sơ sang Ban Giám đốc
  NV->>BFF: Đề nghị của tôi › Xem Phiếu phê duyệt
  BN->>BFF: Quét QR -> /v/{id}?moc=... (trình duyệt gửi thêm nho = mốc đã nhớ)
  BFF->>DB: verify_document (kiểm moc, nho)
  BFF-->>BN: HỢP LỆ / HẾT HẠN / ĐÃ THU HỒI (loại văn bản, đơn vị, người nhận, hạn dùng)
  BFF-->>BN: hoặc KHÔNG XÁC MINH ĐƯỢC (không kèm thông tin văn bản)
  TP->>BFF: Thu hồi kèm lý do (nhóm đã cấp)
  BFF->>DB: revoke_document -> sự kiện thu-hoi nối vào chuỗi
```

Các điểm cần nhớ:

- **Luật quyết định, AI không quyết định.** Bảng DMN điều kiện trả danh sách lý do. Có lý do thì verdict là `khong-du-dieu-kien`; nếu đủ điều kiện mà nội dung thuộc một nhóm tiêu chí của quy trình thì `can-luu-y`; còn lại `hop-le`. AI không hạ được mức cảnh báo và không duyệt hay từ chối. Khi AI lỗi, verdict vẫn có từ luật, kèm ghi chú "AI không khả dụng". Hẹn giờ 2 phút trong BPMN đẩy hồ sơ sang người duyệt nếu worker không chạy.
- **Đọc tệp đính kèm.** Worker trích chữ PDF trong luồng riêng (`app/server/infra/pdftext.ts`) vì BFF chạy HTTP và worker chung một tiến trình: tệp là của người gửi, nên khóa, định dạng và cấu trúc đều không được tin. Mỗi lần chỉ trích một tệp, tối đa 2 tệp chờ; luồng bị dừng sau 20 giây hoặc khi bộ nhớ của tiến trình tăng quá 512 MB (bộ đệm giải nén của pdf.js nằm ngoài giới hạn heap của luồng). Quá thời gian, quá bộ nhớ hoặc hỏng thì hồ sơ đến người duyệt với nhãn `can-luu-y`. Hàng đợi đầy không phải lỗi của tệp, nên hồ sơ nhận `khong-kha-dung`.
- **Người duyệt luôn là người quyết định.** Hồ sơ không qua luật vẫn đến người duyệt; muốn vẫn duyệt thì phải ghi vì sao, lý do được ghi vào sổ. Máy chủ từ chối quyết định duyệt thiếu lý do này. Người duyệt ở bước bị giới hạn mục được xem chỉ biết hồ sơ không đạt quy tắc, không biết lý do cụ thể. Trước khi cấp, quy trình tra dữ liệu và chạy bảng quy tắc lại; nếu không còn đạt, hồ sơ quay về người duyệt kèm lý do.
- **Sổ ghi chỉ thêm.** `api.documents` và `api.document_events` có trigger chặn `UPDATE`, `DELETE`, `TRUNCATE`. Mỗi sự kiện chứa SHA-256 của sự kiện trước; sự kiện `cap` còn niêm phong cả dòng giấy. `api.verify_ledger()` duyệt cả chuỗi và báo sự kiện đầu tiên bị phá. Xem [ADR 0007](adr/0007-so-ghi-postgresql.md). Để việc viết lại sổ khó giấu hơn, mỗi giấy in và nhúng trong QR một mốc (số thứ tự và mã băm dòng cuối sổ lúc cấp), trình duyệt người kiểm tra nhớ mốc đầu sổ, và `verify_document` so cả hai bằng `api.check_anchors`; không khớp thì trả "không xác minh được". Xem [ADR 0008](adr/0008-moc-so-ghi.md), gồm các giới hạn.

- **Dòng `quyet-dinh` (nhật ký quyết định).** Sổ có thêm loại sự kiện `quyet-dinh` không gắn văn bản (`document_id` rỗng; ràng buộc chỉ loại này mới rỗng). Mã băm của nội dung đã niêm phong nằm trong `reason` (`quyet-dinh|<mã tiến trình>|<mã việc>|<quy trình>|<quyết định>|<bam>`), vốn đã được băm, nên hàm băm, `verify_ledger`, `check_anchors` và trang kiểm chứng công khai không đổi và các dòng cũ băm đúng như trước. Nội dung nằm ở `api.hop_den` (chỉ thêm, chỉ dịch vụ đọc); `api.ghi_hop_den` ghi nội dung và dòng sổ trong một giao dịch, `api.kiem_hop_den` kiểm ba điều: nội dung khớp mã băm, dòng sổ khớp bản ghi (và băm lại đúng), chuỗi nguyên vẹn đến dòng đó. Dòng này không bao giờ hiện ở trang công khai. Xem [ADR 0009](adr/0009-hop-den-quyet-dinh.md).
- **Trạng thái giấy suy ra, không lưu.** `hop-le`, `het-han`, `da-thu-hoi` tính từ sự kiện mới nhất và hạn dùng. Trang kiểm chứng còn cho thả file PDF để so SHA-256 với sổ (file không rời khỏi trình duyệt).
- **Một file BPMN là một dịch vụ.** Form, danh mục và quyền khởi tạo (`flowable:candidateStarterGroups`) đều đọc từ BPMN. Xem [hướng dẫn thêm quy trình](guides/ADD_A_PROCESS.md).

## Lõi đa quy trình

Mọi quy trình (tạm ứng, mua sắm, thanh toán của doanh nghiệp mẫu; giấy xác nhận, đề cương, tờ trình của bộ mẫu trường) chạy cùng một luồng chuẩn và cùng ba worker; chỗ khác nhau nằm trong BPMN và DMN:

```
start ─▶ lookup ─▶ DMN điều kiện ─▶ (DMN cấp duyệt) ─▶ ai-screen ─▶ người duyệt ─┬─ duyet ─▶ lookup ─▶ DMN lại ─▶ issue-document ─▶ end-approved
  ▲                                                                              ├─ tu-choi ─▶ end-rejected
  └──────────────────────────────── bổ sung (assignee = initiator) ◀─────────────┘─ bo-sung
```

**Silo → view → lookup → DMN → người duyệt → sổ ghi.** Dữ liệu của mỗi phòng nằm ở schema riêng (doanh nghiệp mẫu: `nhan_su`, `tai_chinh`, `mua_hang`, `ke_toan`, `kho`; bộ mẫu trường thêm `dao_tao`, `ctsv`), API không đọc thẳng được. Lớp điều phối chỉ thấy các view trong `api` đã đăng ký ở `api.nguon_du_lieu` (`can_bo`, `dinh_muc_con_lai`, `mh_ncc`, `kt_doi_tuong`, `kho_tai_san`…; bộ mẫu trường: `students`, `han_muc_giay`, `hoc_phan`). BPMN khai báo cần tra gì (`lookup_<n>_<ten> = view:cột=biến`); worker `lookup` tra và đặt biến `<ten>_found`, `<ten>_<cột>`, luôn đủ mọi cột kể cả khi không có dòng. Bảng DMN đọc các biến đó: bảng `COLLECT` cho lý do không đạt, bảng `FIRST` cho rẽ nhánh (ví dụ đề nghị mua sắm vượt cấp trưởng phòng thì lên Ban Giám đốc). Nhóm duyệt có thể lấy từ dữ liệu (`candidateGroups="${cb_nhom_truong_don_vi}"`). Người duyệt quyết định; vết duyệt (`approvalTrail`), người duyệt cuối và nhóm của họ đi vào văn bản. `issue-document` vẽ mẫu văn bản BPMN khai báo và ghi sổ chung `api.documents` với `holder_id`, `issuer_group`, `process_key`, `template`, `metadata` (đơn vị, số tiền) và băm tệp gốc. Định mức còn lại của một đơn vị tính trực tiếp từ sổ, và `issue_document` chặn vượt định mức dưới khóa của sổ (trừ khi nhóm cấp là Ban Giám đốc), nên hai lượt duyệt cùng lúc không tiêu trùng một khoản.

**Kiểm tra và ghim.** Mọi gói BPMN/DMN (đóng sẵn trong `app/processes/` hay nạp qua **Tạo quy trình → Mở từ tệp** hoặc `scripts/deploy-process.sh`) đi qua bộ kiểm tra theo danh sách cho phép (`app/server/workflow/validate.ts`): không script, lớp Java, listener hay biểu thức tùy ý. Bộ triển khai (`app/server/workflow/deploy.ts`) đổi mỗi khóa DMN thành `<khóa>__<băm nội dung>` và sửa BPMN theo đó, deploy DMN qua DMN API rồi mới tới BPMN: hồ sơ đang chạy giữ bảng quy tắc nó bắt đầu với.

**Trình soạn quy trình → BPMN.** Trình thiết kế là trình soạn quy trình (`app/web/src/features/canvas/`: `Canvas.vue`, `components/`, `forms/`, `model/`). Trạng thái của nó chỉ nằm ở một nơi: sơ đồ khối (graph, JSON `placetflow-canvas/1`), kèm lịch sử hoàn tác trong `model/graph-state.ts`. Lỗi, bảng dữ liệu và sơ đồ đều suy ra từ sơ đồ này; giao diện không tự kiểm tra hay chuẩn hóa lại mà hỏi máy chủ. Gói BPMN/DMN là nguồn sự thật, không có bản thứ hai: bộ mã hóa hai chiều (`app/server/canvas/codec.ts`) có `packageToGraph` (`canvas/read.ts`, đọc cả gói đóng sẵn lẫn gói tải lên, và ghi chú điều không biểu diễn được như `placetflow:spec` nhúng) và `graphToPackage` (`canvas/write.ts`, không sinh `placetflow:spec`; vị trí khối lưu ở BPMN DI). `canvas/routes.ts` đăng ký các route dưới `/api/admin/canvas/`: `GET process/:key` (nạp gói thành sơ đồ), `check` (cổng hình dạng `canvas/shape.ts` rồi bộ kiểm tra `canvas/check.ts` gồm cấu trúc, luật và luồng dữ liệu, không ghi gì lên nền tảng), `try` (chạy thử, `canvas/try.ts`), `deploy`, `export` (zip, `canvas/zip.ts`), `import` và `remap` (`canvas/import.ts`), `from-spec`, và `GET canvas-readiness`. Mã web không import gì từ `app/server`. `deploy` đi qua `deployChecked` (`builder/routes.ts`, dùng chung với đường tải lên: bộ kiểm tra `workflow/validate.ts`, quyền sở hữu, `baseVersion`/409) rồi `deployPackage`, nên mọi đường triển khai vẫn qua `deployPackage`. BPMN luôn quyết định lúc chạy; sơ đồ chỉ là thứ trình soạn quy trình đọc ra từ gói. `normalizeSpec` (`app/server/builder/spec-normalize.ts`, không import gì) điền mã cho bản đặc tả; nay nó do `from-spec`, trợ lý, `canvas/model.ts` và `builder/build.ts` dùng, không còn biểu mẫu nào dùng chung. `validateSpec` (`app/server/builder/spec.ts`) kiểm tra đầu ra của trợ lý, `build` (`app/server/builder/build.ts`) sinh BPMN và DMN thuần cho các tệp đóng sẵn và `packageFiles`, không đọc nhãn trong sổ nguồn. Sơ đồ chỉ đọc (xem trước tải lên, theo dõi hồ sơ) do `flow-layout.ts` (hàm thuần, xếp lớp và định tuyến nét) tính vị trí, `FlowDiagram` chỉ vẽ SVG từ kết quả đó; trình soạn quy trình cũng dùng `FlowDiagram` ở chế độ xem sơ đồ.

## Đồ thị tri thức doanh nghiệp

Mỗi phòng giữ hồ sơ của mình; đồ thị nối chúng lại bằng khóa chính xác để người duyệt một khoản chi thấy một bức tranh của cả tổ chức.

**Dữ liệu nằm ở đâu.** Schema `ekg` (`app/sql/009_ekg.sql`). Mỗi dòng có thời gian hiệu lực (`valid_from`/`valid_to`) và nguồn; dòng cũ được đóng chứ không xóa. RLS theo phạm vi (scope): khóa được đọc theo dòng mới nhất của nó (`ekg.key_readable`), nên khi phạm vi của một khóa siết lại thì các phiên bản cũ của khóa đó cũng bị ẩn. PostgREST không phơi `ekg`; chỉ các hàm và view `api.ekg_*` của dịch vụ chạm tới nó (đồng bộ, lát đồ thị, sổ nguồn, đề xuất và quyết định liên thông, bản đồ) và `api.ekg_ngan_sach`. Các hàm `api.ekg_hoi_*` (`app/sql/011_ekg_hoi_dap.sql`) cũng đọc `ekg`, nhưng bằng token của người dùng, dưới row-level security.

**Trưởng đơn vị đọc đề nghị của đơn vị mình.** `ekg.readable` (009) còn cho người dùng đọc một nút `Request` của đơn vị mà nút `Unit` đang mở có `props.head` là vai trò họ giữ; việc kiểm tra do `ekg.heads_unit` làm (SECURITY DEFINER, vì chính sách trên `ekg.node` không đọc được `ekg.node` dưới RLS của nó). Lý do: nhóm ứng viên của bước trưởng đơn vị là động nên không phạm vi nào cấp sẵn được; trưởng đơn vị vốn đã xử lý các đề nghị đó trong quy trình. `ekg.de_xuat` và `ekg.lien_ket` chỉ dịch vụ đọc được, người dùng không đọc trực tiếp hay qua view.

**Đồng bộ.**

- BFF đọc Keycloak, Flowable, sổ chi cũ và các view đăng ký ở `api.ekg_nguon` (`sources.ts`).
- `project.ts` dựng cả đồ thị và gửi trong một lời gọi tới `api.ekg_sync`.
- Phép so sánh chạy trong SQL dưới khóa tư vấn (advisory lock); dòng không còn thì được đóng, không xóa.
- Đồng bộ chạy lúc khởi động, mỗi 5 phút, sau mỗi đề nghị hoặc quyết định (`touch()`, không bao giờ làm hỏng đề nghị đó), và khi gọi `POST /api/admin/ekg/sync`.
- Bộ hẹn giờ chỉ bắt đầu ở khối chính của `index.ts`, không ở `buildApp`.

**Hợp nhất hồ sơ.** Tự động chỉ theo khóa chính xác: mã số thuế và tài khoản ngân hàng cho nhà cung cấp; mã nhân viên, tên đăng nhập và email cho người (`resolve.ts`). Cùng số điện thoại hay email liên hệ chỉ là dấu hiệu (`sharesContact`), không bao giờ làm hai hồ sơ nhập một; bảng tác động gọi hồ sơ liên hệ theo tên nguồn, không bao giờ theo giá trị khóa của nó. Nhà cung cấp dựng từ bất kỳ nguồn cá nhân nào là nút hạn chế (`restricted`), và bảng tác động không liệt kê hồ sơ của nguồn cá nhân. Tên gõ tay chỉ được nối khi trưởng đơn vị xác nhận (mục "Liên thông dữ liệu").

**Bảng tác động được tính thế nào.**

- `api.ekg_slice` đọc một lát đồ thị có giới hạn quanh đề nghị; `impact.ts` tính bốn chiều: ngân sách, tiền lệ, dấu hiệu cần kiểm tra, ảnh hưởng về sau. Ngưỡng nằm ở `thresholds.ts`. Định mức có hạn mức 0 được coi như chưa có định mức.
- Mức chung là mức của yếu tố cao nhất, không cộng có trọng số.
- `narrate.ts` nhờ model diễn đạt tóm tắt từ chữ của các yếu tố; bước chặn số kiểm tra mọi số, phần trăm và ngày trong câu trả lời, và câu mẫu cố định hiện thay khi có số lạ hoặc model không trả lời.
- Route `GET /api/tasks/:id/impact` chỉ trả cho người xử lý bước duyệt; người gửi không thấy mức. `syncError` trong câu trả lời chỉ là đúng/sai; chi tiết lỗi nằm ở nhật ký máy chủ. Hồ sơ chưa có số tiền hoặc đơn vị chịu chi hợp lệ trả `422`; trong Việc cần làm, mức không tính được hiện "Chưa tính được" và không được duyệt hàng loạt.
- Mức chỉ để tham khảo, không đổi định tuyến.

**Nhật ký quyết định.** Khi người duyệt quyết định một đề nghị chi (duyệt, từ chối, yêu cầu bổ sung; từng cái hay hàng loạt), `completeTask` (`requests/access.ts`) nhờ `ekg.sealFor` tính lại bảng tác động cho chính người đó bằng cùng hàm `impactOf` (không có câu tóm tắt AI) trước khi gọi Flowable, tức đồ thị như họ thấy chứ không như sau khi quyết định được đồng bộ. Chỉ sau khi Flowable nhận, BFF gọi `api.ghi_hop_den`. Ghi lỗi chỉ ghi nhật ký (`decision black box not recorded`), không làm hỏng quyết định; không đọc được đồ thị thì nội dung có trường `loi` và vẫn được niêm phong. **Tờ căn cứ.** Cùng nội dung niêm phong còn có `quyChe`: các Điều của quy chế mà quy trình này thực thi lúc quyết định, lấy từ liên kết đã xác nhận (`api.quy_che_lien_ket`, trạng thái `dong-y`) với phiên bản mới nhất của từng quy chế (`app/server/ekg/can-cu.ts`, gọi trong `sealFor` ở `app/server/ekg/service.ts`). Mỗi Điều mang mã quy chế, phiên bản, `ref`, tiêu đề, nội dung (cắt ở 2000 ký tự), mã băm và các mục tiêu nối tới (dòng quy tắc hoặc bước duyệt, có đánh dấu bước này và tình trạng "cần xem lại"). Không có liên kết nào được xác nhận thì `quyChe` là danh sách rỗng; đọc lỗi thì `quyChe: null` kèm `quyCheLoi: true` và quyết định vẫn hoàn tất. Bản ghi niêm phong trước khi có mục này không có trường `quyChe` và vẫn mở và kiểm được. Danh sách này là các Điều quy trình thực thi, không nói dòng bảng quy tắc nào đã khớp cho đề nghị đó, vì hệ thống chạy bảng quy tắc qua `dmn-rule/execute` và không giữ lịch sử khớp. `GET /api/hop-den/:seq` thêm `qr`, ảnh PNG của địa chỉ `<PUBLIC_URL>/#/hop-den/<số dòng>`; quét mở bản ghi trong hệ thống và vẫn cần đăng nhập (không có route công khai mới). Trang bản ghi (`app/web/src/features/ekg/HopDen.vue`, `CanCu.vue`) in được thành một tờ bằng nút **In tờ căn cứ**. Sổ ghi chỉ cho thấy nội dung không bị sửa sau khi niêm phong, không cho biết quyết định đó đúng hay sai. Người đọc bản ghi: người quyết định, `ban-giam-doc`, và `quan-tri-quy-trinh` quản lý quy trình đó (như phạm vi của Tổng quan); người khác nhận danh sách rỗng hoặc `404`. Người gửi chỉ thấy "Bản ghi còn nguyên" hoặc "Bản ghi không khớp" trên trang theo dõi (`seals`), không thấy nội dung. Từ bước AI làm giúp, bản niêm phong giữ thêm `impact.goiY` (mức, kết luận, chip của gợi ý lúc đó); `GET /api/hop-den/theo-goi-y` đếm số lần người duyệt làm theo (duyệt khi gợi ý `ok` hay `luu-y`, trả lại hoặc từ chối khi `chan`) trên các bản ghi người xem đọc được.

**Tổ chức theo ngày.** `api.ekg_tai_ngay` (`app/sql/013_hop_den.sql`, bằng token người dùng, dưới row-level security) trả từng đơn vị tại một ngày: tên và người đứng đầu theo phiên bản có hiệu lực ngày đó, hạn mức theo phiên bản ngân sách có hiệu lực cuối ngày, tổng đã duyệt, tổng đang chờ và số đề nghị. Trạng thái một đề nghị tại ngày d đọc từ các ngày ghi trên nó (`submittedAt`, `decidedAt`, `status`), nên đúng cả với lịch sử nhập vào; tiền chỉ hiện khi người gọi đọc được ngân sách đơn vị đó, ngược lại là rỗng. Giới hạn: ngân sách tính từ 1/1 của năm (`validFrom` do `project.ts` đặt); cấu trúc khác (đơn vị, người đứng đầu, quy trình) chỉ có từ lần đồng bộ đầu nên trước đó màn hình ghi "chưa ghi nhận trước dd/mm/yyyy"; cạnh không được đọc; phần "Thay đổi từ ngày đó" liệt kê tối đa 50 thay đổi thật (không kể tạo mới); quy tắc phạm vi áp dụng là của hôm nay chứ không của ngày đó.

**Lý do hay bị trả lại (bài học).** Tab cùng tên của trang Theo dõi tiến độ, `GET /api/bai-hoc`: quản trị quy trình xem quy trình nhóm mình quản lý và được ẩn, đưa vào quy tắc; nhóm duyệt cố định của quy trình chỉ xem (`quanTri: false`). Bản trước nhờ AI (`summarizeObstacles`) nhóm tối đa 12 hồ sơ; nay bỏ, vì luật cố định đếm được mọi đề nghị trong năm. `api.ekg_bai_hoc_nguon` (`app/sql/014_bai_hoc.sql`, bằng token dịch vụ vì quản trị quy trình không có quyền đọc đề nghị) trả các đề nghị của một quy trình trong 365 ngày qua kèm lý do từ chối và bổ sung. `app/server/ekg/bai-hoc.ts` (hàm thuần) gom lý do theo từ (Jaccard ≥ 0,6); một nhóm cần lý do từ ít nhất 3 đề nghị khác nhau mới thành bài học. Chỉ lựa chọn của quản trị (ẩn, luật đã áp dụng) được lưu, ở `api.bai_hoc`. Route ở `ekg/bai-hoc-routes.ts`: `GET /api/bai-hoc` và hai `POST` cho `quan-tri-quy-trinh` quản lý quy trình đó; `GET /api/bai-hoc/canh-bao` cho người được gửi quy trình, chỉ trả chữ, số lần và mã loại chi (tối đa 10, hiện tối đa 3 ở biểu mẫu). Khi bài học gắn với một loại chi (≥ 3 đề nghị, ≥ 50% đề nghị cùng loại từ mức tối thiểu bị trả về vì lý do đó) trang đề xuất một dòng cho bảng lý do; `features/bai-hoc/rule.ts` thêm dòng vào đồ thị trình soạn quy trình rồi trang gọi chính các route kiểm tra và triển khai của trình soạn quy trình (cùng quyền, giới hạn tần suất và kiểm tra phiên bản). `POST /api/bai-hoc/luat` chỉ ghi nhận luật sau khi đọc lại bảng quyết định đã triển khai và thấy dòng đó. Luật chỉ đặt trên hai trường bắt buộc có ý nghĩa Loại chi và Số tiền, vì trường tùy chọn để trống không được gửi cho Flowable. **Quy trình tự cải tiến** (`POST /api/bai-hoc/de-xuat`, `ekg/bai-hoc-de-xuat.ts`): model chọn một thay đổi biểu mẫu gửi cho bài học (`luat` là đề xuất luật ở trên, `sua_muc` một mục đã có thành bắt buộc hoặc có gợi ý, `muc_moi` một mục mới); mã chỉ giữ mục có thật, kiểu trình soạn quy trình cho phép (một mục tệp duy nhất `attachment`) và lý do có số thuộc bài học. Không gì được ghi: web (`features/bai-hoc/de-xuat.ts`) áp thay đổi vào mục bắt đầu của đồ thị trình soạn quy trình và để thành bản nháp trình soạn quy trình của quy trình (`placetflow.canvas.<người>.<khóa>`), trình soạn quy trình mời vẽ tiếp, và việc triển khai đi qua cùng bộ kiểm tra như mọi lần vẽ.

**Bản sao số.** Bốn hàm `api.ekg_ban_sao_khung`, `_tim`, `_nut`, `_xuat` (`app/sql/017_ekg_ban_sao.sql`) đọc đồ thị bằng token người dùng, không `SECURITY DEFINER`, nên quản trị quy trình không thấy ngân sách và không ai thấy cạnh `sharesContact`. `khung` trả tối đa 150 nút theo thứ tự lấp (Organization, Unit, Process, Budget …) cùng số liên kết chưa vẽ (`an`); `tim` bỏ dấu, tối đa 20 dòng; `nut` tối đa 60 liên kết; `xuat` phân trang theo khóa 5000 dòng. Ứng dụng không còn vẽ cả tổ chức nên không route nào gọi `khung`; hàm vẫn nằm trong cơ sở dữ liệu. `khung`, `nut` và `xuat` nhận `ngay` để đọc theo phiên bản có hiệu lực ngày đó; `tim` không nhận `ngay` và chỉ tìm trong các nút đang mở. `app/server/ekg/ban-sao.ts` (hàm thuần) ánh xạ sang JSON-LD (ORG, PROV-O, FOAF, DCAT, SKOS, Dublin Core) hoặc NGSI-LD, chỉ giữ trường trong danh sách cho phép và băm có khóa (bí mật của máy chủ) mã Person, Vendor, Record; `ban-sao-routes.ts` ghép trang, trần 5000 nút và 20000 cạnh, giới hạn 6 lần xuất mỗi phút. `GET /api/ban-sao/truc-tiep` là luồng SSE: sự kiện đầu `chao` (phiên bản và giờ đồng bộ, đọc bằng token dịch vụ), sau đó `gui`, `quyet-dinh`, `dong-bo` từ `app/server/ekg/live.ts` (trong bộ nhớ, tối đa 50 người xem, 3 mỗi người), `: ping` mỗi 15 giây, đóng sau 15 phút hoặc khi token hết hạn. Quản trị quy trình chỉ nghe quy trình mình quản lý; lãnh đạo nghe tất cả. Trang `#/ban-sao` (Tra cứu tổ chức) tìm và liệt kê, `#/ban-sao/<khóa>` mở một mục với sơ đồ tĩnh của nó và tối đa 12 mục quanh nó; `#/trinh-dien` (Hoạt động trực tiếp) lấy số của hôm nay từ `GET /api/ban-sao/hom-nay` và đọc luồng bằng `fetch` (`stream.ts`) vì `EventSource` không gửi được token; luồng chỉ báo khi nào đọc lại số. Xem [ADR 0010](adr/0010-ban-sao-so.md).

**LLM không bao giờ truy vấn đồ thị.** Mọi con số và mức do mã tất định tính; model chỉ nhận mức và chữ của các yếu tố.

**Luật chỉ đọc một chỉ số**: view `api.ekg_ngan_sach` (chỉ khoản chi đã duyệt), đăng ký trong sổ nguồn.

**Hỏi đáp và tìm đề nghị tương tự.**

- Câu hỏi đến qua `POST /api/tro-ly` (trợ lý: hàng đợi, giới hạn theo người, nhật ký, xem mục Trợ lý); model chỉ chọn tối đa 3 bước trong 4 công cụ cố định (`tim_ho_so`, `tong_hop`, `ngan_sach`, `xem`); mã kiểm tra lại kế hoạch theo danh mục, rồi gọi các hàm SQL `api.ekg_hoi_*` (`app/sql/011_ekg_hoi_dap.sql`) bằng token của người hỏi, nên quyền xem do row-level security của đồ thị quyết định, không do prompt. Model không viết truy vấn. Ngoại lệ duy nhất là `api.ekg_hoi_ngan_sach`, hàm SECURITY DEFINER đọc cho người dùng: nó kiểm tra quyền đọc ngân sách bằng claims của người gọi và chỉ trả tổng.
- Model nhận một danh sách dữ kiện cho phép (không có người gửi, không có khóa nhà cung cấp) và trả lời kèm trích dẫn; câu trả lời chỉ được giữ khi mỗi trích dẫn là một dữ kiện đã đưa và mọi con số có trong dữ kiện. Nếu không, hiện câu trả lời mẫu dựng từ kết quả tìm.
- Thẻ một nút (`GET /api/hoi-dap/nut/:key`) đọc cũng bằng token người dùng; nút Người (Person) không được mở.
- Tìm theo nghĩa: `embed.ts` vector hóa nội dung từng đề nghị mở bằng model nhúng chạy trên máy chủ (Ollama, `EMBED_MODEL`), lưu ở `ekg.van_ban` (pgvector) sau mỗi lần đồng bộ; vector được dựng lại khi nội dung (mã băm) hoặc model đổi. Khi `EMBED_MODEL` trống, bảng tác động không hiện mục đề nghị tương tự và việc tìm theo từ khóa; khi model lỗi, dòng giữ vector cũ hoặc chưa có vector và được thử lại ở lần đồng bộ sau.

## Quy chế nội bộ

Quy chế tách thành các Điều, mỗi Điều nối với dòng quy tắc (DMN) hoặc bước duyệt đang thực thi nó, do một người xác nhận.

- **Dữ liệu.** SQL 015 (`app/sql/015_quy_che.sql`): `api.quy_che` (phiên bản mới nhất), `api.quy_che_dieu` (các Điều của từng phiên bản, kèm mã băm `bam`), `api.quy_che_lien_ket` (liên kết, lưu mã băm của Điều và của đích lúc xác nhận). Bảng chỉ dịch vụ đọc; ghi qua `api.quy_che_luu` và `api.quy_che_lien_ket_luu` (SECURITY DEFINER), vai trò do BFF kiểm tra.
- **Lõi thuần** `app/server/ekg/quy-che.ts`: `splitClauses` tách theo "Điều N" và khoản "N."; `diffVersions` so hai phiên bản theo mã băm; `candidatesOf` dựng ứng viên `luat:<quy trình>:<khóa bảng luật>#<mã dòng>` và `buoc:<quy trình>:<mã bước>` từ DMN và BPMN đã triển khai; `keywordProposals` và `createQuyCheAi` đề xuất liên kết; `linkState` cho `ok`, `xem-lai` hoặc `mat`.
- **Mã băm** `bamOf`: md5 của văn bản sau khi chuẩn hóa NFC, chữ thường, gộp khoảng trắng, giữ dấu. Đổi chữ thì đổi mã băm; liên kết đã xác nhận mà Điều hoặc dòng quy tắc đổi mã thì hiện **Cần xem lại**; dòng quy tắc không còn thì **Quy tắc không còn**.
- **Route** `quy-che-routes.ts`: đăng phiên bản (từ chữ dán hoặc PDF qua bộ đọc tệp của sàng lọc), xem, so sánh, đề xuất, xác nhận, ứng viên ([API_REFERENCE.md](API_REFERENCE.md)). Phiên bản mới giống hệt bản mới nhất thì không tạo gì. Ảnh hưởng của bản mới là các quy trình có liên kết đã xác nhận tới Điều đổi hoặc bị bỏ, cùng số đề nghị đang chạy.
- **Đề xuất.** AI chọn tối đa 3 ứng viên trong danh sách thật (id ngoài danh sách bị bỏ); AI lỗi thì rơi về từ khóa. Đề xuất lưu là `de-xuat` và không có hiệu lực cho đến khi người xác nhận; không ghi đè liên kết người đã chốt.
- **Đồ thị.** `project.ts` thêm nút `Policy:<mã>`, `Clause:<mã>:<Điều>` (chỉ phiên bản mới nhất), cạnh `hasClause` và `enforcedBy` (tới nút `Rule` hoặc `Step`). Chỉ liên kết `dong-y` có đích còn tồn tại mới thành cạnh. Đăng phiên bản mới và xác nhận liên kết gọi `touch()` để đồng bộ.
- **Dữ liệu mẫu.** `seed.mts` ghi quy chế bản 1 và 8 liên kết đã xác nhận vào `app/sql/demo/doanh-nghiep/004_quy_che.sql`, chỉ khi quy chế chưa có (khởi động lại không ghi đè bản 2).

## Tác động thay đổi

Cho biết thay đổi của quy trình chạm vào đâu (trong hộp xác nhận **Đưa vào sử dụng**, và từ **⋯ › Xem lần thay đổi gần nhất** của danh sách quy trình), và so lối thiết kế với lối các đề nghị thật sự đã đi (Theo dõi tiến độ). Không có SQL và không có loại nút đồ thị mới: mọi thứ đọc từ Flowable và PostgREST lúc hỏi.

- **Lõi thuần** `app/server/ekg/thay-doi.ts`: `shapeOf` dựng hình của một phiên bản (bước, cạnh, ứng viên và dòng quy tắc, dùng `candidatesOf` của quy chế); `diffShapes` cho bước (`them`, `bo`, `doi`, `giu`) và dòng quy tắc (thêm một dòng lên trên thì các dòng sau là `doi-cho`, không phải `doi`); `clauseEffects` cho liên kết quy chế ok → `xem-lai` hoặc `mat` (kèm `dichMoi` khi chữ vẫn còn dưới mã khác) và dòng quy tắc mới chưa có Điều (`chuaCoDieu`). `app/server/ekg/duong-di.ts`: `pathsOf` đếm cạnh đã đi so với cạnh thiết kế, bước chưa ai đi qua, bước bị lặp và giờ trung bình mỗi bước.
- **Route** `thay-doi-routes.ts` ([API_REFERENCE.md](API_REFERENCE.md)): hai phiên bản đã triển khai (`tu`, `den`) hoặc bản nháp trình soạn quy trình. Bản nháp được so với phiên bản mới nhất; `baseVersion` chỉ để đánh dấu bản nháp cũ (`cu: true`) và trả lời `truoc.phienBan` là phiên bản mới nhất. Bản nháp dựng bằng `prepareGraph` và `graphToPackage` của trình soạn quy trình; lỗi ở đó là `400 Bản nháp chưa hoàn chỉnh, hãy mở bản nháp để sửa các điểm được báo`. Chỉ người quản lý quy trình được gửi bản nháp, dù có vai trò nào khác: ban giám đốc nhận `403 Chỉ quản trị quy trình được dùng chức năng này`.
- **Đang chạy.** Đọc đề nghị mở và việc mở từ Flowable (mỗi lần tối đa 1000, `limited` khi vượt mức đó); đơn vị chỉ có với quy trình chi tiền (có số tiền và đơn vị chịu chi) và chỉ đếm đề nghị đã có cả hai. `thayDoiKhac` là `true` khi không thấy đổi bước hay dòng nào nhưng `meaningOf` của hai bên khác nhau; `null` khi `meaningOf` báo lỗi ở một bên.
- **Đường đi thực tế** (tab **Thời gian từng bước**). Đọc lịch sử hoạt động của Flowable theo trang 1000 dòng, tối đa 10 trang (`limited` khi còn nữa), sắp theo mã bản ghi hoạt động để các trang không xô lệch; dòng đọc trùng được bỏ.
- **Web** `features/thay-doi/TacDong.vue` (bảng tác động, dùng trong `canvas/components/DeployDialog.vue` và hộp thoại của `workflow/Admin.vue`), `DuongDi.vue` (đường đi thực tế, dùng trong `insights/Operations.vue`) và `thay-doi.ts` (hàm thuần: tóm tắt, nhãn). Trình soạn quy trình gửi bản nháp đang mở tới `POST /api/thay-doi/:key/nhap` khi người dùng bấm triển khai một quy trình đã có; lỗi không chặn việc triển khai.

## Liên thông dữ liệu

Đồ thị chỉ đọc nguồn đã được đơn vị sở hữu xác nhận, và chỉ nối hai hồ sơ không chung khóa khi người có trách nhiệm đồng ý.

**Ba mức kết nối.** PlacetFlow chạy đủ khi chưa có nguồn nào; phòng ban nào đưa dữ liệu vào thì người duyệt có thêm căn cứ, và phòng ban đó vẫn là chủ dữ liệu. Mức 1 **Tải tệp**: phòng làm trên Excel tự tải tệp .xlsx hoặc CSV (mục dưới). Mức 2 **Tự đọc**: phần mềm của phòng được IT nối một lần, bằng view trong cơ sở dữ liệu hoặc link CSV, và PlacetFlow đọc lại theo lịch. Mức 3 **Tự đọc và ghi**: phiếu thay đổi dữ liệu được gửi có chữ ký tới địa chỉ nhận riêng của nguồn; phần mềm của phòng tự ghi, PlacetFlow không ghi thẳng vào dữ liệu của phòng. Trang Dữ liệu của phòng ghi mức của từng nguồn bằng lời: Tải tệp, Tự cập nhật, Tự cập nhật hai chiều (`features/ekg/DuLieuPhong.vue`).

**Nguồn từ tệp (mức 1).** Trưởng đơn vị (hoặc quản trị hệ thống) thêm nguồn bằng một tệp .xlsx hoặc CSV, rồi giao một nhân viên của đơn vị tải các bản sau. `api.nguon_ngoai` (SQL 026) có `kieu = 'tep'`, `don_vi` sở hữu và `phu_trach`; mỗi lần tải là một dòng trong `api.nguon_ngoai_ban` (số bản, người tải, lúc tải, số dòng thêm, bớt, sửa so với bản trước). Tệp được nạp bằng cùng `api.nguon_ngoai_nap` của link CSV nên đăng ký, xác nhận và đồ thị không đổi. Tệp .xlsx được đọc ngay trong trình duyệt (`web/src/core/excel.ts`, mở zip bằng `fflate`) và gửi lên dạng CSV, nên máy chủ không mở tệp nén nào. Trước khi lưu, `POST /api/lien-thong/tep/xem-truoc` đọc tệp và trả 5 dòng đầu, khác biệt với bản trước và danh sách lỗi theo dòng (`ekg/nguon-tep.ts`): khóa trống hay trùng, mã số thuế không đủ 10 hoặc 13 chữ số ở cột đã được xác nhận là mã số thuế. Nguồn đã đăng ký phải giữ đúng các cột; muốn đổi cột thì bỏ đăng ký rồi đăng ký lại để trưởng đơn vị xác nhận lại nghĩa cột. `POST /api/lien-thong/tep/goi-y` đề xuất nghĩa các cột khi tệp chưa được lưu, và `POST /api/lien-thong/tep` nhận tệp cùng nghĩa đó trong một lần. Trưởng đơn vị tự đăng ký tệp của đơn vị mình thì chính họ là người phải xác nhận, nên việc xác nhận được hoàn tất ngay dưới tên họ; quản trị hệ thống đăng ký thì trưởng đơn vị vẫn xác nhận. Máy chủ luôn ghi đơn vị sở hữu là đơn vị của tệp. Bản tin nhắc trưởng đơn vị khi tệp đã tải mà chưa đăng ký, hoặc quá 30 ngày chưa có bản mới. Gói cài đặt (`goi.json` mục `nguon`, tệp `nguon-*.csv`) nạp sẵn các tệp này ở trạng thái chờ đăng ký.

**Đăng ký nguồn.** Quản trị hệ thống chọn một view trong danh mục `api.nguon_du_lieu` ở thẻ **Cấu hình dữ liệu** của Dữ liệu tổ chức. AI đề xuất loại thực thể, cột khóa, nghĩa của từng cột và đơn vị sở hữu (`mapping.ts`); khi AI không trả lời, quy tắc theo tên cột đề xuất thay. Model chỉ nhận tên cột và dạng dữ liệu của tối đa 50 dòng, không nhận giá trị nào. Cột khóa không được là số điện thoại, email hay số tài khoản. Quản trị viên sửa rồi gửi: nguồn nằm ở `api.ekg_nguon` với trạng thái `cho-xac-nhan` và chưa vào đồ thị. Nguồn gốc của một khóa (`goc`, ví dụ mã số thuế và số tài khoản của Mua hàng) đổi được về sau mà không cần xác nhận lại.

**Nguồn từ link CSV.** Phòng ban không có cơ sở dữ liệu riêng vẫn nối được dữ liệu: quản trị hệ thống dán một link CSV (Google Sheets công bố lên web, API xuất CSV trên Internet; tệp trên máy chủ nội bộ thì dùng mức 1 vì link chỉ được ra Internet) kèm token tuỳ chọn. `ekg/nguon-ngoai.ts` đọc link và `api.nguon_ngoai_nap` (SQL 021) tạo bảng `nguon_ngoai.<slug>` (cột `text`, tên chuẩn hoá thành `[a-z0-9_]`), thay toàn bộ dữ liệu trong một giao dịch, tạo view `api.ngoai_<slug>` và đưa nó vào danh mục với `ngoai = true`. Từ đó nguồn được đăng ký như mọi view khác. Link được đọc lại mỗi 30 phút và khi bấm **Làm mới**; đọc lỗi thì giữ dữ liệu cũ và ghi lỗi để bản đồ hiện. Link được gọi từ bên trong mạng của tổ chức nên chỉ được ra Internet: chỉ HTTPS, mọi địa chỉ IP mà tên miền phân giải ra được kiểm ngay lúc kết nối (chặn loopback, mạng nội bộ, link-local, 0.0.0.0/8 và các dải IPv6 tương ứng), không đi theo chuyển hướng, tối đa 10 giây, 2 MB, 5.000 dòng, 40 cột. Link và token nằm ở `api.nguon_ngoai`, chỉ BFF đọc được; giao diện chỉ thấy "có token".

**Xác nhận qua quy trình hệ thống.** `xac-nhan-lien-thong` (`app/processes/he-thong/`) được triển khai lúc khởi động ở mọi chế độ. Nó không hiện trong danh mục, trang quản lý, theo dõi vận hành hay trình soạn quy trình, và không gói tải lên hay quy trình vẽ nào dùng được khóa của nó. Mỗi đề xuất mở một việc cho nhóm trưởng của đơn vị sở hữu:

- xác nhận nguồn: duyệt, hoặc trả lại kèm ý kiến;
- xác nhận nhà cung cấp cho một tên gõ tay: đồng ý một ứng viên, hoặc "không phải";
- xử lý dữ liệu lệch: "Sửa theo giá trị đúng" (mã `da-sua`, tạo phiếu cho phòng lệch), hoặc "Phòng tôi đúng" (mã `chap-nhan`) kèm lý do; lệch chưa rõ phòng gốc giao nhóm `quan-tri-he-thong`, người này chọn giá trị đúng (`giaTriDung`);
- xác nhận phiếu thay đổi dữ liệu (`confirmTicket`): "Đồng ý thay đổi" hoặc "Không đồng ý" kèm lý do;
- áp dụng phiếu sau khi được đồng ý, theo mức của nguồn (cổng `byLevel`): mức 1 `applyFile` "Sửa trong tệp rồi tải bản mới" (người phụ trách nguồn qua `candidateUsers` và nhóm trưởng; nguồn chưa có người phụ trách thì chỉ nhóm trưởng), mức 2 `applyOwn` "Sửa trong phần mềm của phòng"; mức 3 không có việc. BFF xóa phiên chạy khi phiếu khớp.

Trước khi hoàn tất việc, BFF kiểm tra điều biểu mẫu không kiểm được (đề xuất còn mở, ứng viên nằm trong danh sách gợi ý, có ý kiến hoặc lý do). Bước `apply` (worker `ekg-lien-thong`) ghi quyết định bằng `api.ekg_quyet_dinh`, hàm này chỉ nhận quyết định từ đúng phiên chạy đã mở việc đó. Worker thử lại quyết định lỗi mỗi phút cho tới khi CSDL nhận (quyết định chỉ áp dụng một lần); quyết định mà CSDL cố ý từ chối (phiên chạy khác, quyết định không hợp lệ) được ghi nhật ký và kết thúc việc. Hoàn tất một việc xác nhận mà đề xuất đã đóng hoặc đã bị bỏ thì phiên chạy của việc đó bị xóa, nên việc còn sót lại do một lần đóng lỗi rời khỏi mục Việc cần làm.

**Phiếu thay đổi dữ liệu.** Mọi thay đổi vào dữ liệu phòng ban là một dòng `api.phieu_du_lieu` (SQL 027; mã `PT-` + id 6 chữ số): nguồn, thao tác `them` hoặc `sua`, một cột khóa và giá trị, các cột cũ → mới, lý do kèm liên kết (hồ sơ hoặc chỗ lệch), mức (`tep`, `tu-doc`, `ghi`). `khoa_van_tay` duy nhất chống tạo trùng khi worker chạy lại. Trạng thái `cho-xac-nhan` → `dang-ap-dung` → (`da-gui`) → `da-khop`, hoặc `tu-choi`, `gui-loi`, chỉ đổi qua `api.phieu_chuyen`, hàm này kiểm cặp chuyển và ghi người, lúc vào `api.phieu_du_lieu_nhat_ky`; "quá hạn" là phiếu còn mở sau 7 ngày (`thresholds.ts`), suy ra chứ không lưu. `api.nguon_ghi` giữ mỗi nguồn công tắc "áp ngay" (chỉ trưởng phòng sở hữu đổi) và địa chỉ nhận + khóa bí mật (chỉ quản trị hệ thống đặt, chỉ BFF đọc; API chỉ trả `coDiaChi`).

- *Từ hồ sơ.* Khối `write` trong trình soạn quy trình thành service task topic `ghi-du-lieu` với cấu hình JSON trong data object `ghi_<id bước>` (nguồn, thao tác, cột khóa và trường chứa giá trị, 1–20 cột). Khối chỉ được đứng sau bước duyệt cuối trên nhánh tới "Được duyệt" (kiểm ở trình soạn quy trình, mã `write-path`, và ở gói tải lên, cùng một phép dò `workflow/approved-way.ts`: bước duyệt cuối trên mọi đường tới khối phải trả lời Duyệt, nên đường hết giờ, từ chối hay yêu cầu bổ sung không tính, và bước người gửi sửa lại chấm dứt lần duyệt trước; bước nhập sau khi duyệt ghi đè được mục đã duyệt thì chỉ cảnh báo, mã `approved-change`; phép dò này chỉ đúng khi hồ sơ đi một đường và `decision` chỉ do bước duyệt ghi, nên `workflow/single-path.ts` liệt kê các dạng được phép ở gói tải lên và từ chối mọi dạng khác; bước cấp văn bản theo cùng luật, mã `issue-path`). Worker (`ekg/phieu.ts`, `fromRequest`) tạo phiếu rồi cho hồ sơ đi tiếp; ô khóa trống thì không tạo phiếu. Áp ngay tắt thì phiếu mở việc xác nhận cho trưởng phòng chủ nguồn.
- *Từ dữ liệu lệch.* Phiếu được tạo lúc trưởng phòng quyết định (`fromConflict`), luôn qua xác nhận; chỗ lệch có phiếu đang mở không bị mở lại ở lần đồng bộ sau.
- *Gửi mức 3* (`ekg/phieu-gui.ts`): thân phiếu được ký sẵn khi phiếu chuyển sang `dang-ap-dung` (`gui_than`), hàng đợi nằm trên chính dòng phiếu (`gui_lan`, `gui_sau`, `gui_loi`), ký và thử lại như webhook; 2xx → `da-gui` và đọc lại nguồn ngay (link CSV đọc lại, nguồn khác đồng bộ lại), `409` → `tu-choi` kèm lời nhắn, hết 8 lần → `gui-loi`.
- *Kiểm khớp.* Sau mỗi lần đồng bộ đồ thị (`sync.ts` hook `verify`, vốn chạy sau mọi lần tải tệp, đọc link và đọc theo lịch), mỗi phiếu đang mở đọc dòng của nó trong nguồn; đủ giá trị mới (trường mang nghĩa so sau chuẩn hóa như đồ thị) thì phiếu `da-khop`, ghi phiên bản nguồn (`bản <số>` hoặc `đọc lúc …`) và xóa việc áp dụng còn mở.
- *Hiển thị.* `GET /api/lien-thong/phieu` liệt kê phiếu theo nguồn; trang gộp phiếu và dữ liệu lệch thành một danh sách có trạng thái bằng lời (`web/src/features/ekg/viec.ts`); một dòng lệch và phiếu đang mở của nó là một dòng; việc người xem làm được đứng trên cùng, kèm `viecId` của bước; trang theo dõi hồ sơ có mốc "Đã cập nhật vào dữ liệu …" hoặc "… không áp dụng thay đổi …"; bản tin có ba thẻ `phieuGuiLoi` (quản trị hệ thống), `phieuQuaHan` (đơn vị chủ nguồn), `phieuTuChoi` (đơn vị gốc).
- *Demo.* Với `DEMO=1`, link `http://nodered:1880` được đọc qua HTTP (chỉ host và cổng này), và `ekg/demo-mua-hang.ts` lúc khởi động thêm, đăng ký, xác nhận nguồn "Nhà cung cấp (phần mềm Mua hàng)" của Node-RED và đặt địa chỉ nhận của nó, để mẫu "Đăng ký nhà cung cấp mới" được triển khai.

**So khớp tên và dữ liệu lệch** (`quality.ts`, sau mỗi lần đồng bộ).

- Tên được bỏ dấu và bỏ các từ chỉ loại hình doanh nghiệp, rồi so theo tỷ lệ từ trùng: ít nhất 75% và 2 từ, tối đa 3 ứng viên (`thresholds.ts`). Nguồn cá nhân không được so khớp.
- Không có gì được nối tự động. Liên kết chỉ có khi trưởng đơn vị đồng ý; nó nằm ở `ekg.lien_ket` kèm người xác nhận, và `project.ts` vẽ thành cạnh `suppliedBy` (tài sản) hoặc `sameAs` (nhà cung cấp không có khóa) mang `confirmedBy`.
- Hai nguồn ghi khác nhau mã số thuế hoặc số tài khoản của cùng một nhà cung cấp là dữ liệu lệch (nguồn cá nhân bị loại khỏi phép so này). Việc sửa giao cho đơn vị có giá trị khác nguồn gốc; không có nguồn gốc, hoặc các bản ghi của nguồn gốc ghi khác nhau, thì dữ liệu lệch không giao cho ai và chỉ hiện trên bản đồ với "Chưa có nguồn gốc".

**Đối chiếu sau đồng bộ.** `lien-thong.ts` gửi danh sách đề xuất đang đúng tới `api.ekg_de_xuat_dong_bo`. Đề xuất mới mở việc; đề xuất không còn đúng thì tự đóng và hủy việc của nó; "đã sửa" được kiểm lại ở lần đồng bộ sau và mở lại nếu dữ liệu vẫn lệch. Đề xuất được quyết định sau khi lần đồng bộ bắt đầu đọc nguồn thì lần đó không mở lại (`readAt`); lần đồng bộ do quyết định ấy kích hoạt xét nó trên dữ liệu mới.

**Tác động.** Hai yếu tố mới đọc từ lát đồ thị: tài sản một đơn vị khác đang giữ từ cùng nhà cung cấp và còn hạn (`anomaly.assetHeld`, gợi ý gia hạn khi còn dưới 30 ngày, nếu không thì nhắc kiểm tra mua trùng), và khóa lệch giữa các phòng (`anomaly.dataConflict`, mức Cao, không kèm giá trị).

**Ai thấy gì.** Bản đồ (`GET /api/lien-thong/ban-do`) dành cho quản trị hệ thống, quản trị quy trình, ban giám đốc và trưởng các đơn vị; nó chỉ có số đếm và tiêu đề; việc nhà cung cấp và dữ liệu lệch mang tiêu đề cố định theo loại, không có tên hồ sơ hay giá trị. Giá trị đầy đủ của một khóa lệch chỉ hiện trong việc của trưởng đơn vị phải sửa.

## Bản tin rủi ro

Những điều cần chú ý hôm nay, đọc từ đồ thị mà không cần ai mở hồ sơ (`GET /api/ban-tin`). Luật chọn mục và mức; AI chỉ viết câu tóm tắt.

1. **Một lần đọc có giới hạn.** `api.ekg_ban_tin` (`app/sql/018_ban_tin.sql`, chỉ `app_service` gọi) trả về các cạnh `sharesContact` giữa nhà cung cấp và hồ sơ nhân sự (chỉ đuôi số), dữ liệu lệch đang mở (tên phòng, không giá trị), chỉ số ngân sách năm nay (`api.ekg_ngan_sach`) và tài sản hết hạn trong 30 ngày tới (không bao giờ là hồ sơ `restricted`).
2. **Luật chọn mục** (`server/ekg/ban-tin.ts`, ngưỡng ở `thresholds.ts`): mỗi mục có mức, câu, đường dẫn chứng minh và đơn vị liên quan. Việc duyệt quá hạn đọc từ hàng việc của Flowable.
3. **Lọc theo người xem.** Ban giám đốc thấy mọi mục; trưởng một đơn vị thấy mục của đơn vị mình và việc quá hạn của nhóm mình; người khác nhận danh sách rỗng.
4. **Câu tóm tắt** qua `narrate.ts` với prompt riêng cho lãnh đạo; bộ kiểm tra số giữ nguyên: số, phần trăm hay ngày nào không có trong các mục thì hiện câu cố định.
5. **Thẻ và nút** (`server/tro-ly/the-ban-tin.ts`): mỗi mục mang `facts`; `theOf` biến mục thành thẻ một con số, kết luận tối đa 12 từ và các nút, chỉ bằng luật. Nút chạy qua `server/ekg/ban-tin-routes.ts` và chỉ tác động lên mục người bấm đang thấy: **Nhắc** ghi một dòng vào `api.chat_outbox` (khoá theo người, mục và ngày nên bấm lại trong ngày không nhắc lại) kèm các việc được nhắc; việc đó hiện "Ban Giám đốc nhắc lúc …" cho người được nhắc (`server/requests/reminders.ts`), và Chat gửi thêm tin nhắn khi bật; **Giao tạm** (Ban Giám đốc) thêm người được chọn làm ứng viên cá nhân của việc trong Flowable (identity link `candidate` kiểu user), ghi `api.giao_tam` (SQL 025) và báo qua Chat; `allowedTask` và Việc cần làm nhận cả ứng viên cá nhân, người đó quyết định với nhóm đầu tiên của việc. **Đã kiểm tra** ghi `api.ban_tin_da_xem`; `readBulletin` bỏ các mục đó ở web và ở Chat.

| Dấu hiệu | Nguồn | Mức | Ai thấy |
|---|---|---|---|
| `sharedContact`: nhà cung cấp có cùng điện thoại, email hoặc số tài khoản với một nhân viên | cạnh `sharesContact` | Cao | Chỉ Ban giám đốc; là dấu hiệu cần kiểm tra, không phải kết luận |
| `dataConflict`: hai phòng ghi khác nhau mã số thuế hoặc số tài khoản | đề xuất `xung-dot` đang mở | Trung bình, Cao khi treo từ 7 ngày | Ban giám đốc và đơn vị phải sửa |
| `budgetRunOut`: với tốc độ chi 90 ngày, ngân sách hết sớm hơn cuối năm quá 30 ngày | `api.ekg_ngan_sach` | Cao | Ban giám đốc và đơn vị |
| `warrantySoon`: tài sản hết hạn trong 30 ngày | hồ sơ có `expiresAt` | Trung bình | Ban giám đốc và đơn vị sở hữu nguồn |
| `overdue`: hồ sơ chờ duyệt quá 3 ngày, gộp theo bước | hàng việc Flowable | Trung bình, Cao khi chờ từ 7 ngày | Ban giám đốc và nhóm đang giữ việc |

**Bản tin qua Chat.** Khi Chat bật, bot (`server/integrations/chat-notify.ts`) gửi bản tin lúc 7:30 giờ Việt Nam: kênh `ban-giam-doc` nhận mọi mục, kênh của vai trò trưởng mỗi đơn vị (`ns_don_vi.nhom_truong`) nhận mục của đơn vị đó. Chỉ gửi mục kênh chưa được báo trong 7 ngày (`api.ban_tin_da_gui`, SQL 019); mục còn mở được nhắc lại sau 7 ngày. Không có mục mới thì không gửi. Tin đi qua `chat_outbox` như mọi tin khác, với khóa `ban-tin:<ngày>:<kênh>`, nên máy chủ khởi động lại trong buổi sáng không gửi lần hai. Tin bản tin không dùng AI. Quản trị hệ thống gửi ngay bằng `POST /api/admin/ban-tin/gui`. Tin "Việc mới" của đề nghị chi ghi thêm mức tác động (tính cho kênh, không cho riêng ai); Chat không có nút Duyệt, người duyệt mở việc để xem bảng tác động trước khi quyết định.

## Trợ lý

Một bộ máy cho mọi cửa hỏi (ô "Hỏi" trên web và Chat nội bộ). Người hỏi luôn là người đã đăng nhập: không trường nào trong yêu cầu chỉ định người khác.

- Lệnh `/` dạng luật trả lời ngay, không gọi AI (`/tro-giup`; các lệnh tra hạn mức, quy chế, việc, đề nghị đến ở bản sau).
- Câu tự do và `/hoi` qua hàng đợi AI (`server/tro-ly/hang-doi.ts`): tối đa 2 câu chạy cùng lúc, 20 câu chờ, mỗi người 5 câu một phút; quá giới hạn trả 429 kèm số giây chờ, hàng đợi đầy trả 503. Lệnh luật không qua hàng đợi nên lúc đông vẫn trả lời được.
- Câu hỏi đến Hỏi đáp bằng token người hỏi, nên row-level security của đồ thị quyết định dữ liệu.
- **Suy luận trước mắt** (`POST /api/tro-ly/suy-luan`, luồng SSE): `hoiDap.ask` nhận `onStep` và phát từng bước kèm loại bước (`loai`: hiểu câu, công cụ đã chạy, viết câu trả lời, soạn đề nghị) và các nút đồ thị bước đó đọc được; web hiện các bước theo thứ tự, bấm một bước thì hiện dữ liệu bước đó tìm thấy (`web/src/features/tro-ly/BuocSuyLuan.vue`). Kế hoạch của model có thêm `chi` khi người hỏi định chi tiền; mã kiểm `chi` theo danh mục và chỉ nhận số tiền có trong câu (`moneyIn`), rồi tự đặt ba bước cố định: ngân sách của đơn vị, các khoản cùng loại đã duyệt mới nhất, lý do hay bị trả. `server/tro-ly/chi.ts` đọc các dòng đó bằng luật (ngưỡng ở `thresholds.ts`) thành gợi ý cùng dạng với trang duyệt; kết luận của luật là dữ kiện đầu tiên model đọc khi viết. `server/tro-ly/de-nghi.ts` chọn quy trình trong danh mục người hỏi được gửi (model chọn trong các mã có sẵn, không chắc thì so từ trong tên), điền biểu mẫu bằng `draftForm` và kèm các Điều quy chế đã đồng ý liên kết. Bản nháp chỉ đi tới biểu mẫu (sessionStorage `placetflow.nhap`), người hỏi bấm Gửi.
- Nhật ký `api.tro_ly_nhat_ky` (`app/sql/024_tro_ly.sql`): mỗi câu một dòng (người, phòng ban theo hồ sơ và vai trò trưởng đơn vị lúc hỏi, cửa hỏi, cách trả lời, kết quả, thời gian đo thật). Quyền đọc nằm trong view `api.tro_ly_nhat_ky_xem`: Ban Giám đốc và quản trị hệ thống đọc mọi dòng cùng câu trả lời, trưởng đơn vị đọc câu hỏi của đơn vị mình không kèm câu trả lời, người khác không đọc được. Dòng quá 180 ngày bị xóa.

**Trợ lý trong Chat.** Bot `placetflow` (`server/tro-ly/chat.ts`) đọc tin mới qua WebSocket của Mattermost. Có ba cách hỏi: nhắn riêng cho bot, gõ `@placetflow` trong một kênh, hoặc dùng lệnh `/` (`/hoi`, `/tro-giup`; Mattermost tự gợi ý lệnh khi gõ `/`). Bot nhận ra người viết (tên trong Chat cùng mã SSO của Keycloak, `server/tro-ly/danh-tinh.ts`) rồi lấy token của chính người đó bằng token exchange của Keycloak (`audience=placetflow-web`; chỉ `placetflow-bff` được cấp quyền này, do `scripts/setup-chat.sh` cấp; tính năng preview của Keycloak 26.0), nên người hỏi thấy đúng những gì họ thấy trên web. Câu trả lời có dữ liệu riêng chỉ đi bằng tin nhắn riêng; trong kênh, luồng chỉ nhận dòng báo đã trả lời riêng. Câu hỏi được gắn ⏳ khi đang tra, ✅ khi xong, ⚠️ khi không trả lời được. Mattermost gọi lệnh `/` vào `/noi-bo/chat/lenh`: route này chỉ mở trong mạng Docker (cổng công khai trả 404) và kiểm token của lệnh. Cấu hình `service-only` của APISIX (`/workflow`, `/identity`) giờ chỉ nhận token của tài khoản dịch vụ. Kiểm đầu-cuối: `scripts/e2e-tro-ly-chat.sh`.

## Trợ lý gợi ý quy trình

Trong trình soạn quy trình, **Để AI vẽ theo mô tả** (chỉ hiện khi tạo mới, `components/CanvasAssistant.vue`) chỉ vẽ sẵn sơ đồ; mọi thứ sau đó đi qua các route của trình soạn quy trình như khi người tự vẽ. Luồng:

1. Trình duyệt gửi mô tả ba lần theo thứ tự (thông tin chung và mục cần điền; nguồn dữ liệu và luật; cấp duyệt) tới `POST /api/admin/builder/suggest` (`builder/suggest.ts`), mỗi lần kèm bản đặc tả dở dang của lần trước (`model/assistant.ts`).
2. Máy chủ đọc danh mục (nhãn nguồn, cột, vai trò, mẫu văn bản, không đọc dòng dữ liệu), hỏi mô hình đúng một lần cho phần đó, sửa đáp án theo danh sách cho phép (`builder/proposal.ts`, `builder/proposal-repair.ts`) rồi ghép vào bản đặc tả dở dang. Chỉ các trường nằm trong danh sách được chép; điều mô hình viết ngoài danh sách bị bỏ.
3. Phần lỗi giữ nguyên bản đặc tả và báo `failed`; các phần sau vẫn chạy trừ khi phần đầu lỗi hoặc mô hình không trả lời.
4. Bản đặc tả gửi tới `POST /api/admin/canvas/from-spec`: `normalizeSpec` rồi `specToGraph` (`canvas/spec.ts`, độ lượng: phần thiếu hoặc không vẽ được thì bỏ kèm ghi chú). Máy chủ trả sơ đồ cùng ghi chú gắn vào từng khối và tiêu chí đề xuất; trình duyệt thay sơ đồ trong trình soạn quy trình, giữ nguyên nhóm quản lý hiện có, và lưu ghi chú cạnh bản nháp (`goiY`). Người sửa, chạy thử và triển khai qua các route của trình soạn quy trình, vốn không biết gì về trợ lý. Bản nháp biểu mẫu cũ chưa lưu được đổi sang trình soạn quy trình khi mở (`model/old-draft.ts`, cũng qua `from-spec`).

**Mô hình ngoài ngồi cùng ghế.** Qua cửa MCP ([Cửa MCP](#cửa-mcp-tầng-3)), quản trị quy trình có thể để Claude hay ChatGPT làm vai mô hình trong cùng luồng này: ba công cụ gửi ba phần với đúng hình tham số mà mô hình trong ứng dụng dùng (`PARAMETERS` ở `builder/proposal-prompts.ts`), và đi qua cùng `repairPart`, `from-spec`, `check` và `try-batch`. Khác biệt: mô hình ngoài không nhận lời nhắc của ứng dụng mà nhận mô tả công cụ, và phần nào bị bỏ hoàn toàn thì bản nháp vẫn giữ (ghi chú `part_failed`) để gửi lại phần đó. Kết quả không về trình duyệt mà vào một bản nháp phía máy chủ (`api.ban_nhap_quy_trinh`, chỉ vai dịch vụ, tối đa 20 bản mỗi người, bản quá 30 ngày bị xóa khi có lần ghi; chỉ quy trình mới) mở trong trình soạn quy trình qua `#/khung-ve?ban-nhap=<mã>` như một thiết kế từ AI ngoài. Triển khai vẫn là cái bấm của người trên web.

**Quy tắc không triển khai.** Trợ lý không có đường tới `deploy`: không gọi route triển khai, không đặt nhóm quản lý, ai được gửi, `missingOk`, sổ ngân sách hay bật AI; tiêu chí đề xuất nằm bên cạnh sơ đồ. Sơ đồ phát ra từ trợ lý và từ bàn tay người qua cùng một bộ kiểm tra. Bộ kiểm tra chung: `checkGraph` trong `app/server/canvas/check.ts`.

## Cửa MCP (Tầng 3)

Cửa MCP cho một người trong tổ chức thêm PlacetFlow làm connector trong Claude (claude.ai, Claude Code) hoặc ChatGPT, đăng nhập bằng tài khoản PlacetFlow của mình rồi làm việc hằng ngày bằng lời: cùng việc Tầng 2 làm trên màn hình, dưới cùng quyền. Cửa chỉ tồn tại khi `MCP_ENABLED=1` (mặc định tắt); tắt thì các route không được đăng ký và trả `404`.

```
Claude.ai / ChatGPT / Claude Code
        │ HTTPS, bearer token với aud = ${PUBLIC_URL}/mcp, azp = placetflow-mcp
        ▼
APISIX ── /auth/realms/placetflow* ──► Keycloak (client placetflow-mcp)
        │ /mcp, /.well-known/oauth-protected-resource*   (tuyến bắt tất cả sẵn có)
        ▼
app (Fastify)
  server/mcp/  kiểm token → người → đổi sang token web của chính người đó (tokenFor, có nhớ)
        │ app.inject với token web đó
        ▼
  các route /api/* sẵn có → Flowable, PostgREST (row-level security), hộp đen
```

Đường đi của token:

1. **Đăng nhập.** Ứng dụng khách đọc `/.well-known/oauth-protected-resource/mcp` để biết máy chủ cấp token là Keycloak, rồi đăng nhập với client `placetflow-mcp` mà người dùng gõ mã một lần. Client này công khai, chỉ có luồng chuẩn với PKCE S256, bắt màn hình đồng ý, không mang vai trò nào (`fullScopeAllowed: false`, bỏ scope `roles`); chỉ các địa chỉ chuyển hướng đã đăng ký (claude.ai, chatgpt.com, `localhost`) nhận được token. Không có đăng ký client tự động: Keycloak 26.0 giữ nguyên.
2. **Vào cửa.** `/mcp` chỉ nhận token khi chữ ký đúng (cùng JWKS với `/api`), issuer là `TOKEN_ISSUER`, `aud` có `${PUBLIC_URL}/mcp` và `azp` là `placetflow-mcp`. Sai một điều kiện: `401` kèm `WWW-Authenticate: Bearer resource_metadata="…"`.
3. **Làm thay người đó.** Mỗi lần gọi công cụ, máy chủ đổi `sub` của token MCP lấy token web của chính người ấy (đổi token cũ của Keycloak, `tokenFor`; nhớ theo người đến trước hạn 30 giây) rồi gọi các route `/api/*` sẵn có bằng `app.inject`. Không có quy tắc quyền nào viết lại: nếu route từ chối thì người đó không có quyền. Đổi token lỗi (tài khoản bị khóa) thì công cụ báo "Chưa xác nhận được tài khoản của bạn, hãy kết nối lại.".

Danh sách công cụ là danh sách cho phép: cái gì không có công cụ thì không với tới được từ ứng dụng khách AI, dù đã đăng nhập hợp lệ. Có 39 công cụ, bảng theo vai trò ở [API_REFERENCE.md](API_REFERENCE.md#cửa-mcp): 11 công cụ việc hằng ngày (đọc, chuẩn bị, xác nhận), 3 công cụ thiết kế quy trình mới từ cuộc trò chuyện (xem [Trợ lý gợi ý quy trình](#trợ-lý-gợi-ý-quy-trình)), 16 công cụ đọc rộng hơn (đã duyệt còn chạy, văn bản, tổng quan, bài học, bản tin rủi ro, nhật ký quyết định, đồ thị, liên thông, quy chế, quản trị quy trình, hệ thống, người và đơn vị, plugin, nhật ký trợ lý), nhắc người duyệt (thẻ chat) và 8 công cụ thẻ web. `tools/list` được lọc theo vai trò của người gọi (chỉ để dễ dùng, route vẫn kiểm quyền); route mà tầng này được gọi nằm ở một chỗ, `server/mcp/reach.ts`.

**Ghi theo hai bước.** Công cụ `chuan_bi_*` chỉ dựng một thẻ (việc sẽ làm, việc bị để lại và vì sao) và một mã dùng một lần; `xac_nhan` chạy đúng thẻ đó. Thẻ nằm trong bộ nhớ của app, gắn với người chuẩn bị, dùng một lần, sống 5 phút, mỗi người tối đa 5 thẻ mở (thẻ cũ nhất bị bỏ); khởi động lại là mất thẻ. Duyệt từ cuộc trò chuyện chỉ đi qua điều kiện của duyệt nhanh trên web (bước duyệt, AI đánh giá Hợp lệ, tác động tính được và không Cao hay Nghiêm trọng, trong ngân sách); `xac_nhan` chạy lại phép chọn đó và chỉ duyệt các việc còn đủ điều kiện, nêu từng việc bị bỏ kèm lý do. Người gửi cũng trả lời được hồ sơ bị trả lại từ cuộc trò chuyện: `chuan_bi_bo_sung` dựng thẻ có ý kiến người duyệt và giá trị cũ, mới của từng trường sửa, `xac_nhan` gửi lại đúng các giá trị đó; chỉ bổ sung cần tệp đính kèm là phải làm trên web. Việc tác động cao, việc tác động không tính được và mọi việc của quy trình hệ thống không có quyết định nào từ cuộc trò chuyện: chỉ có đường dẫn sang web. Máy chủ không phân biệt được ai nói "xác nhận", người hay mô hình, nên chặn nằm ở giới hạn của thẻ, không ở hộp thoại của ứng dụng khách ([LIMITATIONS.md](LIMITATIONS.md)).

**Dấu vết.** Mỗi lần gọi công cụ ghi một dòng vào `api.tro_ly_nhat_ky` với `kenh = 'mcp'` (tên công cụ và mã việc, không có nội dung người viết), giữ 180 ngày. Quyết định chi tiền mà nhật ký quyết định niêm phong mang thêm dấu `troLy.kenh = 'mcp'`; trang Nhật ký quyết định hiện "Quyết định qua MCP". Giới hạn: 60 yêu cầu mỗi phút cho mỗi người ở `/mcp`; `aiLimit` của các route AI cũng tính theo người đăng nhập thay vì theo địa chỉ, để người dùng MCP (cùng đi qua `app.inject`) không dùng chung một thùng.

**Thẻ web (việc quản trị).** Công cụ `chuan_bi_*` của lớp quản trị không chạy gì: nó đọc hiện trạng, dựng thẻ (`lines` do máy chủ suy ra từ `calls`) và trả đường dẫn `${PUBLIC_URL}/#/xac-nhan/<mã>`. Người đăng nhập mở trang `web/src/features/mcp/`, đọc giá trị đầy đủ và bấm **Xác nhận**; `POST /api/the/:id/xac-nhan` đánh dấu đã dùng, kiểm lại từng lời gọi với các cặp đường dẫn mà loại thẻ cho phép, rồi chạy tuần tự bằng `app.inject` với token web của người đó, dừng ở lời gọi lỗi đầu tiên. Thẻ gắn người, dùng một lần, sống 30 phút, tối đa 20 thẻ mở, nằm trong bộ nhớ app. Token MCP không gọi được các route này.

**Che giá trị nhạy cảm.** `server/mcp/che.ts` che từng giá trị (e-mail, điện thoại, tài khoản, mã số thuế, CCCD, MSSV) trước khi vào kết quả công cụ; số tiền và mã mô hình phải gửi lại không bị che; trang thẻ web hiện đủ.

Lý do chọn và các phương án khác: [ADR 0015](adr/0015-mcp.md).

## AI trong PlacetFlow

AI trong PlacetFlow chỉ đề xuất, tóm tắt và diễn đạt. Năm điều giữ cho mọi chỗ dùng AI:

- **AI không quyết định.** Duyệt, từ chối, định tuyến (bảng DMN), triển khai quy trình, nối hai hồ sơ và đưa một nguồn vào đồ thị đều do luật hoặc người làm. Mọi đề xuất của AI chờ người xem lại.
- **AI không tự truy vấn dữ liệu.** Mã chọn và gửi đúng phần AI cần; ở Hỏi đáp, AI chỉ chọn trong bốn công cụ cố định và mã chạy chúng bằng token của người hỏi.
- **Mã kiểm mọi câu trả lời** (kiểu, danh sách cho phép, độ dài, con số, trích dẫn). Câu trả lời không qua thì bị bỏ, và chỗ đó rơi về cách làm không AI (câu mẫu, luật, tìm theo từ khóa).
- **Gửi ít nhất có thể.** Không gửi giá trị liên hệ đầy đủ, không gửi dòng dữ liệu khi chỉ cần tên cột.
- **Mỗi người tối đa 10 lời gọi AI mỗi phút** (`aiLimit` ở `app/server/index.ts`). Model chat theo `LLM_PROVIDER`: `off` không dùng AI (bản cài mới); `ollama` (khi không đặt), model chạy trên máy chủ (bật bằng profile `ollama`). Địa chỉ model không kết nối được thì được nhớ lại, các lượt sau báo ngay thay vì chờ, và máy chủ thử lại mỗi 15 giây (`ai/reach.ts`). `GET /api/config` trả `ai` để màn hình chỉ mời dùng AI khi dùng được; `anthropic` (`claude-haiku-5-5`) chỉ chạy khi đặt `LLM_PROVIDER=anthropic` cùng `ANTHROPIC_API_KEY`, và khi đó chữ gửi tới Anthropic; `openai` gọi một dịch vụ theo chuẩn OpenAI (`OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_API_KEY`, ví dụ ChatGPT, Gemini, OpenRouter) qua cùng `POST /chat/completions` mà Ollama dùng, có thêm khóa `Bearer`, và chữ gửi tới nhà cung cấp đó. `LLM_FALLBACK=anthropic` (cùng khóa, khi `LLM_PROVIDER` là `ollama`) cũng gửi chữ tới Anthropic, nhưng chỉ ở những lượt model tại chỗ lỗi. Chỉ có khóa mà không có `LLM_PROVIDER` thì máy chủ vẫn dùng model tại chỗ và ghi một cảnh báo. Model nhúng (`EMBED_MODEL`) luôn chạy trên máy chủ.

| Chỗ dùng | AI làm gì | AI nhận | Mã kiểm gì, ai quyết | Khi AI lỗi | Đã đo |
|---|---|---|---|---|---|
| Trợ lý vẽ quy trình (`builder/proposal.ts`, `builder/suggest.ts`) | Đề xuất biểu mẫu, bảng quy tắc, bước duyệt từ mô tả | Mô tả và nhãn trong danh mục (nguồn, cột, vai trò, mẫu văn bản), không dòng dữ liệu | Bước sửa giữ phần hợp lệ; không triển khai, không chọn người quản lý hay người được gửi. Người quản trị kiểm tra rồi triển khai | Báo lỗi, "Thử lại bước này" | Có ([AI_EVALUATION.md](AI_EVALUATION.md)) |
| Sàng lọc hồ sơ (`requests/screening.ts`) | Cảnh báo "cần lưu ý" | Các trường và dữ liệu tra cứu quy trình khai báo; tệp tối đa 50 trang, 6000 ký tự | Bảng DMN quyết định đủ điều kiện; AI không duyệt hay từ chối; bước chặn cố định bắt câu nhắm vào hệ thống | Hồ sơ vẫn đến người duyệt với nhãn "AI không khả dụng", không được duyệt hàng loạt | Có |
| Soạn đề nghị từ lời (`ai/agent.ts` `draftForm`) | Điền biểu mẫu từ câu người gửi viết | Câu đó, tên và kiểu các trường | Số phải là số nguyên, lựa chọn phải nằm trong danh sách, chữ có giới hạn độ dài; người gửi xem lại trước khi gửi | `422`, người gửi tự điền | Chưa |
| Lời đề nghị làm rõ (`ai/agent.ts` `suggestClarification`) | Soạn nháp yêu cầu bổ sung cho người duyệt | Tối đa 20 trường của hồ sơ (bỏ tệp, người gửi, mã sinh viên, email) và nhận xét của sàng lọc | Tối đa 2000 ký tự; người duyệt sửa rồi mới gửi | `422`, người duyệt tự viết | Chưa |
| Tóm tắt tác động (`ekg/narrate.ts`) | 2-3 câu từ các yếu tố | Mức và chữ của yếu tố; liên hệ chỉ còn 3 số cuối | Mọi số, phần trăm, ngày phải có trong các yếu tố | Câu mẫu từ yếu tố cao nhất | Chưa |
| Hỏi đáp (`ekg/hoi-dap.ts`) | Lập kế hoạch tối đa 3 bước, viết câu trả lời | Câu hỏi, danh mục người hỏi được xem (nhà cung cấp mang bí danh), dữ kiện cho phép | Kế hoạch kiểm theo danh mục; dữ liệu đọc bằng token người hỏi (row-level security); trích dẫn và con số phải nằm trong dữ kiện | Câu trả lời mẫu từ một lần tìm | Chưa |
| Tìm theo nghĩa (`ekg/embed.ts`) | Vector hóa nội dung đề nghị | Chữ của đề nghị, trên máy chủ (Ollama), không rời máy | Chỉ xếp hạng, không quyết định gì | Tìm theo từ khóa | Chưa |
| Nghĩa cột khi đăng ký nguồn (`ekg/mapping.ts`) | Đề xuất loại thực thể, cột khóa, nghĩa cột, đơn vị | Tên, nhãn, kiểu cột và dạng dữ liệu của tối đa 50 dòng, không giá trị | Kiểm theo từ vựng; không lưu gì; quản trị sửa, trưởng đơn vị sở hữu duyệt | Luật theo tên cột | Chưa |
| Liên kết quy chế (`ekg/quy-che.ts`) | Chọn tối đa 3 dòng quy tắc hay bước duyệt cho một Điều | Chữ của Điều và danh sách ứng viên thật | Mã ngoài danh sách bị bỏ; lưu là đề xuất, chỉ có hiệu lực khi người xác nhận | Đề xuất theo từ khóa | Chưa |
| Gợi ý khi cài gói ngành (`goi/de-xuat.ts`) | Gợi ý quy trình nên vẽ trước, nhận xét cách bố trí | `mo-ta.txt`, phòng ban, chức vụ, định mức, không họ tên | Chỉ trả chữ, không có đường tới triển khai; người vẽ và triển khai trong trình soạn quy trình | Không có gợi ý | Chưa |
| Thiết kế quy trình từ cửa MCP (`mcp/tools/thiet-ke.ts`, `canvas/nhap`) | Mô hình ngoài gửi ba phần của quy trình mới, rồi chạy thử 1-12 ca mẫu | Người dùng nhận danh mục thiết kế (nhãn nguồn, cột, từ vựng, vai trò, mẫu văn bản; không dòng dữ liệu, không tên người) và mô tả của chính họ | Cùng `repairPart`, `from-spec` và `check` với trợ lý trong ứng dụng; chỉ `quan-tri-quy-trinh`; không có đường tới triển khai | Công cụ báo phần nào cần gửi lại; bản nháp vẫn giữ | Chưa |
| Cửa MCP (`mcp/`) | Mô hình ngoài (Claude, ChatGPT) gọi 39 công cụ thay người đã đăng nhập (theo vai trò): đọc, chuẩn bị rồi (sau lời "đồng ý" của người) xác nhận một việc ghi hằng ngày; việc quản trị chỉ chuẩn bị thẻ để người xác nhận trên web | Chỉ chữ ngắn do công cụ dựng từ màn hình của người đó: tối đa 20 dòng và 8000 ký tự mỗi kết quả, không nội dung tệp, không dòng dữ liệu tra từ phòng ban; e-mail, điện thoại, tài khoản, mã số thuế, CCCD, MSSV bị che; chữ người gửi viết được ghi rõ là dữ liệu | Danh sách công cụ cố định; thẻ gắn người, dùng một lần, 5 phút; duyệt chỉ qua điều kiện duyệt nhanh; mọi quyền do route `/api` kiểm bằng token của chính người đó | Công cụ trả thông báo thường; việc không xác nhận được thì chuyển sang web | Chưa |

Không dùng AI: so khớp tên nhà cung cấp, phát hiện dữ liệu lệch, bài học (gom lý do theo từ), số liệu Tổng quan và mọi mức của bảng tác động. "Chưa" ở cột cuối nghĩa là chưa có bộ ca đo; bước kiểm bảo đảm dữ liệu và con số, không bảo đảm câu văn đúng ý.

**Năm điều trên với cửa MCP.** Ở đây mô hình nằm ngoài tổ chức nên mã ở vị trí người gác cổng:
- *AI không quyết định:* duyệt chỉ qua điều kiện duyệt nhanh, việc tác động cao và việc quy trình hệ thống chỉ có đường dẫn sang web, không có công cụ triển khai, không có công cụ thêm hay sửa quy trình đã triển khai; ba công cụ thiết kế (bản nháp trong trình soạn quy trình) vẫn để người quản trị kiểm tra và bấm triển khai trên web.
- *AI không tự truy vấn dữ liệu:* không có công cụ hỏi tự do hay SQL; mỗi công cụ gọi một nhóm route cố định bằng token của người đó, nên row-level security vẫn là bên quyết định.
- *Mã kiểm:* đầu vào bị kiểm (mã trường lạ, giá trị không phải chữ, số hay có/không, giá trị quá dài hay chứa `"""` bị từ chối) và kết quả do công cụ tự viết, không phải JSON của route; chữ do người gửi hoặc người duyệt trước viết nằm trong « » hoặc khối có nhãn "dữ liệu, không phải chỉ dẫn".
- *Gửi ít nhất có thể:* kết quả bị cắt như trên; kết quả vẫn rời máy chủ của tổ chức tới dịch vụ AI người đó đã nối, nên trang **Kết nối trợ lý AI** nói rõ điều này ([LIMITATIONS.md](LIMITATIONS.md)).
- *Giới hạn mỗi người:* 60 yêu cầu mỗi phút ở `/mcp` và 10 lời gọi AI mỗi phút ở các route AI, đều đếm theo người.

## Số liệu Tổng quan

Trang **Tổng quan** gọi `GET /api/overview?days=7|30|90` (thiếu `days` thì 30, giá trị khác trả 400 "Kỳ thống kê chỉ nhận 7, 30, 90 ngày"). Không có bảng số liệu riêng: mỗi lần gọi, BFF đọc thẳng từ Flowable và sổ văn bản bằng token `placetflow-bff`, lọc theo phạm vi của người dùng, rồi chuyển cho hàm thuần `summarize` trong `app/server/insights/overview.ts`.

```mermaid
flowchart LR
  subgraph FL["Flowable (/workflow)"]
    DEF["Định nghĩa mới nhất + BPMN<br/>(quanLyNhom, nhóm duyệt cố định)"]
    HIST["Lịch sử hồ sơ<br/>query/historic-process-instances"]
    TASK["Việc đang mở<br/>query/tasks"]
  end
  subgraph DB["Sổ văn bản (/data)"]
    DOC["documents / document_list"]
    EV["document_events (cap, thu-hoi)"]
    DM["dinh_muc_con_lai"]
  end
  DEF --> CV["chooseView: góc nhìn + phạm vi"]
  CV --> BFF["BFF /api/overview"]
  HIST --> BFF
  TASK --> BFF
  DOC --> BFF
  EV --> BFF
  DM -->|"chỉ leader"| BFF
  BFF --> SUM["overview.ts summarize"]
  SUM --> UI["Overview.vue"]
```

- **Góc nhìn.** `chooseView(roles, n)` chọn theo thứ tự: có `quan-tri-quy-trinh` là `admin`; có `ban-giam-doc` là `leader`; còn lại là `reviewer` nếu người dùng duyệt ít nhất một quy trình (`n` > 0), nếu không là `requester`. Người có nhiều vai trò thấy góc nhìn cao nhất.
- **Phạm vi.** `admin`: các quy trình nhóm mình quản lý (`quanLyNhom`, cùng luật với trang Quản lý quy trình). `leader`: mọi quy trình. `reviewer`: quy trình có nhóm duyệt cố định mà người dùng thuộc về (thấy cả quy trình), cộng quy trình có việc duyệt đang chờ họ hoặc họ đã từng duyệt (chỉ thấy các hồ sơ đó). `requester`: hồ sơ có `initiator` là chính họ, kiểm lại sau khi đọc.
- **Đọc gì.** Lịch sử hồ sơ bắt đầu hoặc kết thúc từ đầu kỳ trước (để so sánh), cộng mọi hồ sơ còn mở; việc đang mở của phạm vi (người duyệt: việc của nhóm mình và việc giao đích danh). Với người gửi, BFF đọc thêm việc đang mở và BPMN của từng hồ sơ đang chạy để tính tiến độ "bước a/b". Văn bản: người gửi đọc mọi văn bản của mình qua `document_list` (bằng token của chính họ, kèm trạng thái); góc nhìn khác đọc văn bản cấp từ đầu kỳ trước cộng văn bản cũ hơn có sự kiện trong thời gian đó (để thu hồi hiện trong hoạt động), người duyệt chỉ giữ văn bản do nhóm mình cấp. `leader` đọc thêm `dinh_muc_con_lai` cho khối định mức.
- **Tính gì.** `summarize` chỉ đếm những gì được truyền vào: thẻ số liệu theo góc nhìn, xu hướng so với kỳ trước (`pct` là `null` khi kỳ trước bằng 0), biểu đồ (đường theo ngày cho người duyệt, thanh theo quy trình cho `leader`/`admin`), bảng theo quy trình (thời gian xử lý trung bình, tỉ lệ AI cảnh báo, `null` khi không có gì để chia), tiến độ của người gửi và 8 hoạt động mới nhất. Ngày tính theo giờ Việt Nam (`Asia/Ho_Chi_Minh`); không có `NaN`, `Infinity` hay số ước đoán.
- **Nguồn gốc số liệu.** `GET /api/overview/nguon-goc?days=&so=&quyTrinh=&donVi=` trả một số liệu kèm các bản ghi làm nên nó. Route dùng lại đúng các lần đọc, phạm vi và bộ lọc của `/api/overview` (`loadOverview`), rồi `lineageOf` trong `overview.ts` lấy thành phần từ cùng danh sách mà `summarize` đếm, nên số trong hộp "Nguồn" và số trên thẻ cùng một phép tính. Trả tối đa 50 mục mới nhất (`more` là số còn lại), không bao giờ có mã văn bản; liên kết chỉ là `#/viec/<id>` hoặc `#/de-nghi/<id>`. Số liệu không có trên trang của người gọi, hoặc quy trình, đơn vị ngoài phạm vi: 404. Với `quota.used` (chỉ `leader`), BFF gọi thêm `api.dinh_muc_nguon` (chỉ dịch vụ gọi được, không cấp cho người dùng): trả các phiếu phê duyệt còn hiệu lực và dòng đã duyệt của sổ chi cũ trong năm, cùng điều kiện lọc với `api.dinh_muc_con_lai`, mỗi danh sách tối đa 200 dòng mới nhất và `total` là tổng đầy đủ. `check.matches` so `total` với số đã dùng; bài kiểm tra SQL `012_nguon_goc_test.sql` giữ cho hai tổng bằng nhau.
- **`limited`.** Mỗi truy vấn lịch sử và việc lấy tối đa 1000 dòng. Khi Flowable báo tổng lớn hơn, `limited = true`: số liệu tính trên 1000 hồ sơ gần nhất, giao diện ghi rõ "tính trên 1000 hồ sơ gần nhất" và mọi xu hướng bị bỏ (`trend = null`) thay vì so hai kỳ không đầy đủ.

## Địa chỉ công khai

Biến `PUBLIC_URL` (mặc định `http://localhost:9080`) là địa chỉ điểm vào chung của hệ thống, issuer cố định của token Keycloak (`${PUBLIC_URL}/auth/realms/placetflow`), audience của cửa MCP (`${PUBLIC_URL}/mcp`), và địa chỉ trong mã QR cùng dòng "Kiểm tra tại" của PDF tại thời điểm cấp giấy. Đổi `PUBLIC_URL` không làm đổi QR của các giấy đã cấp.

Một bản cài chỉ có một địa chỉ. claude.ai và ChatGPT gọi từ đám mây của họ, nên muốn nối chúng phải đặt `PUBLIC_URL` là một địa chỉ HTTPS công khai. Hiện nay (phát triển và trình diễn) địa chỉ đó là một tunnel Cloudflare đặt trước cổng APISIX; triển khai trên máy chủ riêng với tên miền (HTTPS, Keycloak chế độ production) là việc làm sau. Claude Code chạy với `PUBLIC_URL=http://localhost:9080` mà không cần Internet.

Vì cả hệ thống dùng chung một `PUBLIC_URL`, khi tunnel đang mở thì không chỉ `/mcp` mà cả ứng dụng web, `/api`, `/data` và trang đăng nhập Keycloak đều tới được từ Internet. Chủ dự án chấp nhận điều này cho phát triển và trình diễn. Cửa MCP làm gì để giảm rủi ro:

- `scripts/setup-mcp.sh` bật phát hiện dò mật khẩu (brute-force detection) của realm.
- Token MCP bị từ chối ở `/api` (BFF) và `/data` (cổng), và Keycloak từ chối nó ở API tài khoản.
- `/mcp` bị giới hạn 60 yêu cầu mỗi phút cho mỗi người; client MCP đặt `consentRequired`, nên Keycloak hỏi đồng ý ở lần kết nối đầu của mỗi người (đã kiểm: hỏi một lần, gỡ ứng dụng thì token làm mới hết hiệu lực).
- Cổng đọc mọi token ở `Authorization` (không phân biệt hoa thường của scheme) và `X-Access-Token` khi áp các điều kiện claim.

Điều vẫn yếu khi mở ra Internet: Keycloak chạy `start-dev`; client `placetflow-web` còn cho phép luồng mật khẩu (các script dùng); cổng không lọc nội dung; chưa bật xác thực S3. Chi tiết và phần chưa kiểm: [LIMITATIONS.md](LIMITATIONS.md).

Địa chỉ của một bản cài được cố định ở lần chạy đầu (`frontendUrl` của realm, địa chỉ chuyển hướng của client web), trong khi tunnel nhanh của Cloudflare đổi địa chỉ ở mỗi lần khởi động. Vì vậy dùng một tên máy không đổi (tunnel có tên trên tên miền của tổ chức); cách làm và chỗ dùng tunnel nhanh cho bản cài bỏ đi: [CONFIGURATION.md](guides/CONFIGURATION.md).

Tên tổ chức, 10 từ ngữ và công tắc quốc hiệu nằm trong một dòng của `api.cau_hinh`, chỉ BFF đọc và ghi; `PUT /api/admin/config` dành cho `ban-giam-doc`. `loadConfig` giữ 30 giây và không bao giờ làm hỏng một route. Riêng bước `issue` đọc mới, và thêm `org_name` vào `metadata` của văn bản: chuỗi băm phủ `metadata`, nên giấy và trang kiểm chứng luôn cùng một tên, và các dòng cũ không đổi băm. Vai trò và nguồn của trường nằm trong `app/sql/demo/`; nguồn riêng của tổ chức nằm trong `app/sql/to-chuc/`, được git bỏ qua. Nếu đọc cấu hình lỗi ở bước `issue`, `issue` bị từ chối và đề nghị quay về người duyệt, không thử lại.

## Nền dữ liệu

Bốn yêu cầu của trụ cột nền dữ liệu, ghi những gì kho mã nguồn có. Ba mức kết nối nói ở mục [Liên thông dữ liệu](#liên-thông-dữ-liệu).

| Yêu cầu | Đang chạy | Xem ở đâu | Chưa có |
|---|---|---|---|
| Có cấu trúc | Dữ liệu mỗi phòng nằm trong schema riêng, công bố qua view `api` (`app/sql/004_lien_thong.sql`); nguồn CSV thành view `ngoai_<slug>` (`app/server/ekg/nguon-ngoai.ts`) | `#/lien-thong` | Ứng dụng không tạo hay sửa view của phòng ban |
| Định nghĩa thống nhất | Bộ khái niệm dùng chung (`app/server/ekg/concepts.ts`); cột của nguồn gắn với khái niệm, trưởng đơn vị sở hữu xác nhận; từ điển liệt kê từng khái niệm kèm nguồn và quy trình đọc nó (`app/server/ekg/tu-dien.ts`, `app/web/src/features/ekg/TuDien.vue`) | `#/lien-thong/cau-hinh`, phần Từ điển dữ liệu (quản trị hệ thống) | Bộ khái niệm cố định trong mã; hai danh mục mô tả cột của một view riêng rẽ |
| Nguồn có thẩm quyền | Mỗi khóa có thể được quản trị hệ thống đặt nguồn gốc (`goc`); khi đã có nguồn gốc, giá trị lệch giữa phòng ban giao cho đơn vị lệch xử lý (`app/server/ekg/quality.ts`); từ điển cảnh báo khi mã số thuế hay số tài khoản nhà cung cấp chưa có hoặc có nhiều nguồn gốc; khối Ngân sách đã dùng đặt hai cách tính cạnh nhau | `#/lien-thong/cau-hinh` | Kiểm nguồn gốc và giá trị lệch chỉ cho mã số thuế và số tài khoản nhà cung cấp; khối ngân sách so số, không chỉ ra đề nghị gây lệch |
| Quản trị tập trung, không gom một cơ sở dữ liệu | Dữ liệu ở lại phòng ban; PlacetFlow giữ đăng ký nguồn, nghĩa cột và nguồn gốc (`api.ekg_nguon`, `app/sql/009_ekg.sql`); đồ thị chỉ đọc view, ba mức kết nối | `#/lien-thong`, `#/ban-sao` | Độ mới chỉ có theo từng nguồn CSV hay tệp và một mốc đồng bộ đồ thị |

## Bốn nguyên lý kỹ thuật của đề

Bảng này ghi những gì kho mã nguồn có, không thêm tính năng nào. Mỗi ô "Đang chạy" nêu tệp có thật; ô "Chưa có" nêu phần chưa làm, và cũng nằm ở [LIMITATIONS.md](LIMITATIONS.md).

| Nguyên lý của đề | Đang chạy | Xem ở đâu | Chưa có |
|---|---|---|---|
| 1. Tách dữ liệu theo vòng đời và tốc độ; lịch sử đưa về kho dữ liệu lớn (data lake) | Dữ liệu giao dịch ở PostgreSQL (`app/sql/`), tệp ở SeaweedFS (dịch vụ `storage` trong `docker-compose.yml`), tiến trình ở Flowable. Lịch sử chỉ thêm: sổ ghi `api.document_events`, nhật ký quyết định `api.hop_den` (`app/sql/003_ledger.sql`, `app/sql/013_hop_den.sql`). Đồ thị tri thức giữ phiên bản theo ngày nên đọc được tổ chức tại một ngày cũ (`api.ekg_tai_ngay`). Luồng sự kiện trực tiếp ở trong bộ nhớ (`app/server/ekg/live.ts`). Tùy chọn (profile `lake`): DuckDB xuất lịch sử đã đóng ra Parquet trên SeaweedFS ([mục dưới](#nguyên-lý-thiết-kế-dx-os-i-iv)) | `#/ban-sao` (chọn một ngày đã qua), `#/hop-den`, `#/trinh-dien` | Mặc định (không bật `lake`) không có kho dữ liệu lớn: lịch sử nằm cùng PostgreSQL. Profile `lake` chỉ sao ra Parquet ba bảng, không xóa hay chuyển dữ liệu khỏi PostgreSQL (chưa có lịch xóa/lưu trữ) và tệp Parquet có mã người giữ văn bản trên S3 chưa xác thực. Luồng trực tiếp mất khi máy chủ khởi động lại |
| 2. Hội tụ dữ liệu IT và OT | Phía IT: dữ liệu rời của các phòng ban nối thành view liên thông (`app/sql/004_lien_thong.sql`); nguồn đọc từ link CSV HTTPS, có chặn địa chỉ nội bộ (`app/server/ekg/nguon-ngoai.ts`); nhập CSV (`scripts/import-csv.sh`); webhook ra có chữ ký (`app/server/integrations/webhook.ts`) kèm ví dụ Node-RED (`platform/node-red/flows.json`, profile `noi`). Tùy chọn (profile `noi` và `OT_INGEST_SECRET`): số liệu cảm biến ký HMAC vào `POST /ot/chi-so`, chuỗi thời gian trong PostgreSQL, ngưỡng mở đề nghị, trang `#/thiet-bi` | `#/lien-thong`; `COMPOSE_PROFILES=noi` rồi mở `http://localhost:1880` ([CONFIGURATION.md](guides/CONFIGURATION.md)) | Phía OT là bản minh họa: cảm biến mô phỏng bằng Node-RED, không có giao thức công nghiệp (MQTT, OPC UA, Modbus) hay cơ sở dữ liệu chuỗi thời gian chuyên dụng (dùng bảng PostgreSQL, giữ 7 ngày); thiết bị và ngưỡng chỉ có ở doanh nghiệp mẫu, thêm bằng SQL |
| 3. Luồng dữ liệu, dòng dõi (lineage), nguồn gốc và chất lượng | Mỗi số liệu trên Tổng quan mở được các bản ghi đứng sau nó (`GET /api/overview/nguon-goc`, `app/server/insights/routes.ts`; số đã dùng của đơn vị lấy từ `api.dinh_muc_nguon`, `app/sql/012_nguon_goc.sql`). Mỗi nút đồ thị mang nguồn (`nguon`) và xuất được sang JSON-LD có PROV-O (`GET /api/ban-sao/xuat`). Sổ ghi băm chuỗi, `api.verify_ledger()` duyệt cả chuỗi; mỗi quyết định chi được niêm phong cùng bảng tác động và các Điều quy chế (Tờ căn cứ). Chất lượng: gợi ý nối nhà cung cấp theo từ và phát hiện giá trị khóa lệch giữa phòng ban, do trưởng đơn vị sở hữu xác nhận (`app/server/ekg/quality.ts`) | `#/tong-quan` (bấm một số liệu), `#/ban-sao` (thẻ một nút), `#/lien-thong`, `#/hop-den` | Dòng dõi chỉ ở mức bản ghi và nút, chưa tới từng cột qua từng bước biến đổi; chưa xuất theo chuẩn dòng dõi (như OpenLineage); kiểm chất lượng chỉ gồm hai việc trên, chưa có bộ quy tắc chất lượng tùy chọn |
| 4a. Zero-Trust | APISIX đứng trước mọi API Tầng 1 và bắt buộc token Keycloak (`openid-connect`, `bearer_only`), giới hạn 600 lượt/phút mỗi người gọi (khóa theo `sub` của token; tài khoản dịch vụ BFF được miễn; không có token thì theo IP), vượt thì trả 429; tệp ở SeaweedFS chỉ đi qua route `/storage`, chỉ nhận token dịch vụ BFF; `/auth` chỉ mở realm `placetflow` và `/workflow`, `/identity` chỉ cho định danh dịch vụ (`platform/apisix/apisix.yaml`). BFF kiểm token ở mọi `/api/*`; dữ liệu đọc bằng token người dùng dưới row-level security. Plugin có client Keycloak riêng `plugin-<id>`: token plugin chỉ được nhận ở `/api/plugin/*` và mọi route `/api` khác trả 403 cho nó; cổng chỉ cho BFF tạo, đọc và xóa client `plugin-*` (`/identity`); plugin không bao giờ gọi Flowable, BFF làm môi giới (`app/server/plugins/broker.ts`, ADR 0012). Bước duyệt đòi passkey do BFF ép: token phải mang `acr` mức passkey và `auth_time` trong 300 giây, mỗi bộ `(id người dùng, sid, auth_time)` dùng một lần (lượt chạm được trả lại khi ghi quyết định sang Flowable lỗi); Keycloak luôn hỏi lại passkey ở mức 2 (`scripts/setup-passkey.sh`, ADR 0013); `GET /api/me/passkey` đọc thông tin xác thực của đúng người đang đăng nhập qua cổng `/identity` | `./scripts/smoke.sh` (kiểm cổng và token); `GET /api/admin/status`, màn `#/he-thong` | Keycloak còn chạy `start-dev` (HTTP); SeaweedFS chưa bật xác thực S3 (xem [LIMITATIONS.md](LIMITATIONS.md)) |
| 4b. GitOps | Cấu hình nằm trong git: `docker-compose.yml`, `platform/apisix/apisix.yaml`, realm Keycloak, `app/processes/`, `app/sql/`. Quy trình mới đi qua đường tải lên có kiểm duyệt (`scripts/deploy-process.sh`) | `git log` của các tệp trên | Chưa có bộ điều phối đối chiếu liên tục (kiểu Argo CD hay Flux): `.github/workflows/deploy.yml` chỉ đẩy một chiều, chạy `up.sh` rồi tạo lại cổng mỗi khi có push vào nhánh `prod`, không tự phát hiện lệch |
| 4c. Cách ly mã độc ở rìa | Bộ kiểm duyệt BPMN/DMN tải lên chỉ nhận danh sách phần tử và biểu thức cho phép, từ chối script, lớp Java và lời gọi phương thức (`app/server/workflow/validate.ts`). Tệp PDF đính kèm được trích chữ trong luồng riêng, dừng sau 20 giây hoặc khi vượt 512 MB; lỗi thì hồ sơ đến người duyệt với nhãn `can-luu-y` (`app/server/infra/pdftext.ts`). Ảnh và nét ký tải lên bị kiểm byte đầu của JPEG và PNG (`app/server/index.ts`). Khối plugin không gửi được BPMN hay XML: chỉ `config` và `inputs` đã khai trong bản kê khai đi tới dịch vụ, kết quả bị kiểm theo bản kê khai (cổng, kiểu, độ dài) và biến `pl_`, `plugin_` là tên dành riêng; `egress` của plugin chỉ là lời khai, không được ép. Tùy chọn (profile `scan` và `SCAN_URL`): ClamAV quét tệp ở biên ứng dụng và từ chối tệp nhiễm (422) trước khi lưu | `cd app && npm test` (`app/server/workflow/__tests__/validate.test.ts`, `app/server/infra/__tests__/pdftext.test.ts`) | Các kiểm tra này nằm ở BFF, không nằm ở cổng: APISIX không soi nội dung (không có WAF) và không có môi trường cách ly riêng. Quét ClamAV là tùy chọn, chỉ theo chữ ký, và không phủ CSV xem trước, CSV theo link của quản trị, thân BPMN/XML, danh sách tệp gói ngành, PDF do hệ thống tạo; gói plugin được quét dưới dạng JSON nên một chữ ký bị mã hóa có thể lọt |
| 4d. Tự phục hồi | Container `app` tự khởi động lại khi lỗi, tối đa 5 lần, và có healthcheck (`app/compose.yml`: `restart: on-failure:5`, `/healthz`). Các dịch vụ Tầng 1 có `restart: unless-stopped` (trừ `jwks` chạy một lần) và healthcheck, khởi động theo thứ tự `depends_on` (`docker-compose.yml`). Worker lỗi thì hồ sơ vẫn đến người duyệt thay vì kẹt; đồng bộ đồ thị chạy lại theo hẹn giờ | `docker compose ps` (cột trạng thái health); `GET /api/admin/status` | Docker Compose chỉ khởi động lại khi tiến trình thoát, không khởi động lại container báo unhealthy. Chưa có bộ điều phối hay quy trình xử lý sự cố tự động |

## Nguyên lý thiết kế DX-OS (i)-(iv)

Đề thi nêu bốn nguyên lý thiết kế (mục 4). Bảng dưới nối từng nguyên lý với thành phần có thật; phần tùy chọn nằm sau một profile compose và **không chạy trong bản cài mặc định** (vẫn trong 4 GB RAM). Bật bằng cách thêm profile vào `COMPOSE_PROFILES` trong `.env` rồi chạy lại `./scripts/up.sh`; biến và giá trị mặc định ở cuối [`.env.example`](../.env.example). Phần chưa làm nằm ở [LIMITATIONS.md](LIMITATIONS.md).

| Nguyên lý | Thành phần | Cách bật | Ghi nhận |
|---|---|---|---|
| (i) Tách theo vòng đời và tốc độ | Giao dịch nóng ở PostgreSQL. Profile `lake`: vòng lặp DuckDB (`platform/lake/`) cứ `LAKE_EVERY` (mặc định 1 giờ) xuất sổ chi `tai_chinh.so_chi_cu`, `api.documents` và `api.document_events` đã đóng (cũ hơn `LAKE_AFTER_DAYS`, mặc định 0) ra Parquet, bucket `lake` trên SeaweedFS, khóa `<bảng>/year=YYYY/month=MM/data0.parquet`. Vai trò `lake_reader` chỉ đọc đúng ba bảng (`app/sql/032_lake.sql`) | `COMPOSE_PROFILES=lake`; `LAKE_DB_PASSWORD` do `init-env.sh` sinh (bản cài cũ: chạy lại `./scripts/up.sh`); xem thử bằng `./scripts/lake-query.sh` (chi theo phòng theo tháng) | Đã chạy thật: số dòng Parquet khớp PostgreSQL (703 / 18 / 90), chạy lại không nhân đôi tệp. Lần dựng đầu tải DuckDB và hai phần mở rộng (cần mạng lúc dựng) |
| (ii) Hội tụ IT và OT | Cảm biến → Node-RED (`noi`) → APISIX → BFF kiểm chữ ký HMAC-SHA256 ở `POST /ot/chi-so` → chuỗi thời gian trong PostgreSQL (giữ 7 ngày) → luật ngưỡng → một đề nghị thật trong Flowable qua đường gửi đề nghị thường (kèm tệp bằng chứng) → trang **Dữ liệu tổ chức › Thiết bị** (`#/thiet-bi`) cập nhật trực tiếp (SSE) và dẫn tới đề nghị đó | `COMPOSE_PROFILES=noi` và `OT_INGEST_SECRET` (để trống thì cửa nhận đóng, 404); thiết bị và ngưỡng là dòng `api.ot_thiet_bi`, `api.ot_nguong` | Đã chạy thật với bộ mô phỏng Node-RED: vượt ngưỡng liên tiếp chỉ mở một đề nghị, chữ ký sai bị từ chối (401). Chỉ có ở doanh nghiệp mẫu |
| (iii) Quản trị dữ liệu, dòng dõi và chất lượng | Có từ trước: nguồn gốc từng số liệu trên Tổng quan, PROV-O trong JSON-LD, sổ ghi chuỗi băm, Tờ căn cứ, kiểm giá trị khóa lệch ([bảng nguyên lý](#bốn-nguyên-lý-kỹ-thuật-của-đề)). Kho Parquet ở (i) cho phân tích lịch sử bên ngoài PostgreSQL | Không cần bật | Dòng dõi ở mức bản ghi và nút, chưa tới từng cột |
| (iv) Zero-Trust, GitOps, kiểm dịch ở biên, tự phục hồi | Cổng APISIX: ứng dụng chỉ đọc ghi tệp qua route `/storage` bằng token dịch vụ `placetflow-bff` (cổng S3 8333 vẫn mở trên 127.0.0.1 của máy chủ cho công cụ cục bộ như `smoke.sh`, và job `lake` nội bộ ghi thẳng vào storage); giới hạn 600 yêu cầu/phút theo từng người gọi, vượt thì 429. Profile `scan`: ClamAV (`clamav/clamav:1.4`, dịch vụ riêng) quét tệp tải lên, tệp CSV liên thông và gói plugin ở biên ứng dụng. GitOps: `.github/workflows/deploy.yml`. Tự phục hồi: `restart: unless-stopped` cho dịch vụ Tầng 1 | `COMPOSE_PROFILES=scan`, `SCAN_URL=tcp://clamav:3310`, `SCAN_FAIL=closed` (mặc định; `open` thì vẫn lưu và ghi cảnh báo) | Đã chạy thật: EICAR bị từ chối (422), không lưu tệp; tắt ClamAV thì từ chối có thông báo (503); log ghi tên tệp, người dùng, chữ ký |

**Tắt một profile:** bỏ nó khỏi `COMPOSE_PROFILES` trong `.env` rồi dừng container của nó, ví dụ `docker compose stop lake clamav nodered && docker compose rm -f lake clamav nodered` (bỏ profile khỏi `.env` không tự dừng container đang chạy). Xóa sạch bản cài kèm mọi profile: `COMPOSE_PROFILES=lake,scan,noi,chat,ollama,embed,plugin-mst docker compose down -v` (`down -v` không kèm profile bỏ sót container và volume của profile). Lần đầu bật `embed`, `up.sh` báo sẵn sàng khi mô hình còn đang tải; véc-tơ xuất hiện ở lần đồng bộ kế tiếp (tối đa 5 phút, hoặc ngay khi có đề nghị mới).

Quét mã độc là ở biên ứng dụng sau cổng, không phải ở cổng, vì APISIX không có plugin quét tệp. Không quét: CSV xem trước, CSV theo link của quản trị, thân BPMN/XML, danh sách tệp của gói ngành và PDF do hệ thống tạo.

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
| [0008](adr/0008-moc-so-ghi.md) | Mốc sổ ghi trên giấy và trên máy người kiểm tra |
| [0009](adr/0009-hop-den-quyet-dinh.md) | Nhật ký quyết định trong sổ ghi |
| [0010](adr/0010-ban-sao-so.md) | Bản sao số: đọc bằng quyền người dùng, xuất chuẩn mở, SSE qua `fetch` |
| [0011](adr/0011-khung-ve-tap-con-bpmn.md) | Trình soạn quy trình chỉ biểu diễn một tập con BPMN |
| [0012](adr/0012-plugin-ngoai-loi.md) | Plugin chạy ngoài lõi, qua môi giới |
| [0013](adr/0013-nang-luc-thiet-bi.md) | Năng lực thiết bị và duyệt bằng passkey |
| [0014](adr/0014-danh-muc-plugin.md) | Danh mục plugin ký số |
| [0015](adr/0015-mcp.md) | Cửa MCP: client Keycloak đăng ký sẵn, nằm trong app, ghi hai bước có chặn; vòng 2: lọc theo vai trò, che giá trị, thẻ web cho việc quản trị |

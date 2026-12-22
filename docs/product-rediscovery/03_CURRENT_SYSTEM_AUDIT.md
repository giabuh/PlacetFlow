# PlacetFlow hiện có thể làm gì khi Lan quay lại?

Ngày 20-12-2026. Đối chiếu mã [main 297f3f1e](https://github.com/giabuh/PlacetFlow/tree/297f3f1e92d69883beab9a107fa2b9c493a230bc) theo yêu cầu. Đã đối chiếu git ls-remote với origin/main. Mọi đường dẫn nguồn bên dưới tính từ gốc commit này trừ nơi ghi dev. Không suy diễn từ tên thư mục rằng chức năng đã hoạt động trong thực tế.

## Phạm vi và phương pháp

Máy đang ở dev 12fcfe10, sạch lúc bắt đầu. Hai nhánh có 8 và 11 commit riêng, chênh 211 tệp. Đã kiểm kê cây main bằng git ls-tree, 1.599 tệp theo dõi, gồm 1.215 trong app, 122 trong plugins, 57 scripts, 56 docs, 52 hub, 40 website, 19 platform, 7 catalog, phần còn lại là cấu hình và tệp gốc. Có 404 tệp đuôi .test.ts trên toàn repo. Đọc sâu các đường chạy dưới đây, đối chiếu docs/PROBLEM.md, ARCHITECTURE.md, LIMITATIONS.md, ROADMAP.md và ADR liên quan. Chưa rà từng dòng của mọi tệp, mọi plugin, website hay Hub.

Mục tiêu cũ rất cụ thể. docs/PROBLEM.md:8–45 ưu tiên tái hiện lý do của một quyết định. ROADMAP.md:6 ghi phạm vi thi OLP. Chưa có bằng chứng rằng mọi năng lực thuộc phạm vi thi đều là dư thừa. Ví dụ, sau khi tăng giá học phí vẫn cần biết mức phí lúc Lan đăng ký.

## Lần theo một hồ sơ

~~~mermaid
flowchart TD
  V[Vue · khung vẽ và biểu mẫu] --> G[Kiểm tra sơ đồ và gói]
  G --> P[BPMN và DMN gắn phiên bản]
  P --> F[Flowable]
  U[Người gửi] --> A[Fastify kiểm tra danh tính và quyền]
  A -->|1. Tạo lần chạy cùng biến| F
  A -->|2. Lập chỉ mục| R[PostgREST · api.requests]
  F --> H[Việc chờ xử lý]
  H --> A
  F --> W[Worker tra cứu hoặc gửi phiếu thay đổi]
  W --> S[Nguồn phòng ban]
  S -->|Đồng bộ và đối chiếu| E[EKG và trạng thái phiếu]
~~~

1. **Thiết kế.** app/web/src/features/canvas/components/FormBuilder.vue:19–30 nhận graph và node. app/server/canvas/model.ts:37 khai báo 14 loại khối kể cả plugin, khác con số 13 tại docs/adr/0011*. app/server/canvas/routes.ts:200–227,333–370 biến sơ đồ thành gói, kiểm tra và chạy thử. app/server/workflow/validate.ts kiểm danh sách cho phép. app/server/canvas/try.ts dùng quyết định nháp. Chạy thử không đủ chứng minh tác động thực của dịch vụ ngoài.
2. **Phiên bản.** app/server/workflow/deploy.ts:32–49, pinDecisions đổi khóa DMN theo nội dung và cập nhật tham chiếu. app/server/requests/routes.ts:253–261 đọc đúng định nghĩa theo lịch sử. Đây là điểm tựa cho việc giữ luật cũ. Chưa chứng minh nâng cấu trúc sổ, khôi phục bố cục riêng hoặc chuyển hồ sơ đang chạy. app/sql/031_ban_nhap_quy_trinh.sql lưu nháp từ trợ lý theo chủ sở hữu, khác phạm vi bản nháp trình duyệt trong docs/LIMITATIONS.md.
3. **Gửi.** app/server/workflow/forms.ts:9 chuyển trường thành biến. app/server/requests/routes.ts:172–198 tạo instance trước rồi ghi chỉ mục. Nếu ghi lỗi, hệ thống cố xóa instance và ghi log nếu xóa lỗi. Suy luận cần thử mất phản hồi ở cả hai điểm, tránh lặp đăng ký hoặc để việc không có dòng chỉ mục. Đây là rủi ro triển khai, chưa quan sát sự cố. app/sql/001_app.sql:4–30 đặt khóa duy nhất theo lần chạy, RLS theo người gửi và quyền ghi cho dịch vụ.
4. **Đọc lại.** app/server/requests/routes.ts:207–236 lấy tối đa 50 đề nghị mới rồi tra lịch sử. Không thể lấy đây làm danh sách toàn bộ học viên. app/sql/002_silos.sql:10–26,69–89 đã có hồ sơ sinh viên độc lập. app/sql/demo/003_nguon_truong.sql:16–39 và app/processes/specs/xac-nhan-sinh-vien.json:81–94 minh họa tra hồ sơ và số giấy. Có dữ liệu lâu dài nhưng cấu trúc ví dụ được định nghĩa sẵn.
5. **Một người nhiều lượt.** app/server/sources/lookup.ts:39–73 lấy tối đa hai dòng và từ chối khi có nhiều hơn một, có kiểm thử ở __tests__/lookup.test.ts:77–79. Thử hàm readLookupRow với nguồn giả cho một mã lượt trả một dòng, mã không tồn tại trả rỗng, hai lượt cùng mã học viên báo lỗi. Giữ quy tắc này cho tra cứu đơn trị. Bổ sung cách đọc danh sách theo quan hệ có phân trang và quyền riêng, hoặc dùng view tổng hợp nếu chỉ cần đếm. Đừng chữa bằng cách lấy dòng đầu.
6. **Ghi.** app/server/ekg/phieu.ts:251–268,304–324 tạo phiếu, có nhánh áp ngay, rồi kiểm tra nguồn qua verify. Đã gửi phiếu chưa chứng minh nguồn cập nhật. app/sql/021_nguon_ngoai.sql:57–75 và 026_nguon_tep.sql:16–27 có cơ chế thay ảnh chụp và ghi lịch sử lần nạp. D02 đòi hỏi bảo toàn định danh, đối chiếu và nhập lại an toàn, kể cả khi Excel tháng sau thiếu dòng cũ.
7. **Phân quyền.** app/server/infra/platform.ts:75–109 xác minh JWT, phân biệt client plugin. workflow/ownership.ts:4–12 quản trị quy trình theo nhóm quản lý nếu được khai báo. requests/catalog.ts:2–8 không có nhóm khởi tạo thì mở cho mọi người trong ngữ cảnh đã đăng nhập. requests/access.ts:91–109,129–135,214 xét người nhận, ứng viên, quyền khởi tạo và xác thực bổ sung. Không suy ra người được xếp lớp được xem số tiền. Cần thử cả danh sách, tìm kiếm, tải tệp, API, báo cáo và xuất dữ liệu.
8. **Giao diện.** app/web/src/App.vue:277–313 và core/router.ts:4–40 gắn màn hình Vue theo route. app/server/integrations/apps.ts:8–17,42–43 là liên kết theo vai. Chưa tìm thấy đường để trưởng vận hành tự thiết kế trang học viên kèm các lượt và lưu tùy chỉnh khi xuất bản lại. Đây là khoảng trống sản phẩm, không phải lý do bỏ Vue.
9. **Chạy nền.** app/server/index.ts:450–455 cấu hình retry khác nhau cho tra cứu, AI, văn bản và ghi dữ liệu. workflow/workers.ts:47–96 xử lý lỗi. integrations/webhook.ts:102–167 cùng app/sql/020_webhook.sql:7–22 hỗ trợ hàng đợi gửi, thất bại và hẹn thử lại. Cần kiểm tra nơi nhận chống gửi lặp, thời điểm phát sự kiện và cách người vận hành xử lý lỗi.
10. **Đồ thị.** app/server/ekg/concepts.ts:6–28 cố định loại, khóa và quy tắc đối chiếu. project.ts:198–208 bỏ qua quy trình ngoài nhóm chi ở phần chiếu đề nghị đang chạy. Phạm vi này không áp cho toàn đồ thị. app/sql/009_ekg.sql:77–97,142–158 là nguồn tham khảo về phạm vi và lịch sử. Không dùng suy luận trùng tên để gộp người.

## Khuyến nghị sơ bộ, chưa thực hiện thay đổi

| Nhóm | Đối tượng và bằng chứng bổ sung | Giữ giá trị nào, kiểm tra gì trước khi quyết định |
|---|---|---|
| KEEP | Kiểm thử tra cứu, kiểm gói, cố định DMN ở mục 1–5 | Giữ như chuẩn hồi quy. Thử cùng hồ sơ qua hai lần xuất bản. |
| REUSE | FormBuilder, chạy thử, phân nhóm quản trị, webhook ở trên | Tách giao diện khỏi định dạng chạy. Thử cùng một trường xuất hiện ở ba vai. |
| REUSE | app/server/ekg/hop-den-outbox.ts:2–13, app/sql/003_ledger.sql:5–16 | Dùng lại mẫu đối soát khi chưa rõ kết quả, lưu căn cứ quyết định. Không bắt mọi thao tác phát hành PDF. |
| REFACTOR | app/server/index.ts:415–455, app/compose.yml:48–61 | HTTP và worker cùng tiến trình. Đo tải và khởi động lại giữa chừng trước khi tách dịch vụ. Tách khởi tạo demo khỏi đường vận hành. |
| REFACTOR | app/server/plugins/broker.ts:2–24, manifest.ts, hub/src/worker/catalog.ts, hub/wrangler.jsonc | Giữ hợp đồng đầu vào/đầu ra tối thiểu. Thử plugin lỗi, ngừng cấp quyền, nâng phiên bản. Chưa cần Hub trực tuyến để ghi danh. |
| REPLACE | Dùng chỉ mục đề nghị làm điểm tìm chính, màn hình cố định cho mọi ngành | Thay giả định bằng sổ có trang riêng và lịch sử liên kết. Giữ hộp việc cho người thi hành. |
| REMOVE | Phụ thuộc dữ liệu thi trong trải nghiệm đầu, app/sql/migrate.sh:13–26, app/server/index.ts:415–421 | Đề xuất gỡ khỏi đường bắt đầu mặc định, giữ bộ mẫu để thử. Không xóa mã. |
| RESEARCH | AI, MCP, EKG nâng cao, thiết bị, lake | app/server/ai/agent.ts:2–4 tạo nháp, requests/routes.ts:156–165 cho gửi khi AI không kiểm được, canvas/nhap.ts dựng theo phần. Đo giá trị bổ sung khi so với mẫu không AI. Chưa kiểm chứng ngoại tuyến toàn hệ thống. |
| RESEARCH | docker-compose.yml:8–132 và app/compose.yml | PostgreSQL, Keycloak, APISIX, PostgREST, Flowable, SeaweedFS cùng ứng dụng. Ollama, chat, Node-RED có profile. Đo tài nguyên, phục hồi và nâng cấp bản cài tối thiểu trước khi kết luận quá nặng. |

**Đối chứng dev.** [034_phieu.sql](https://github.com/giabuh/PlacetFlow/blob/12fcfe109b83f3e3b19d9b53979026189c041841/app/sql/034_phieu.sql#L2-L48) có phiếu riêng, gắn lần chạy tùy lúc, khóa theo dịch vụ và ngày. app/vite.config.ts có trang phục vụ riêng. Học cách tách định danh nghiệp vụ khỏi lần chạy. Không bê quy tắc một lượt đang mở mỗi ngày sang đào tạo, vì Lan có thể đăng ký hai khóa trong ngày.

## Kiểm chứng có thể lặp lại

Node 22.23.1. Thư mục tạm riêng, không chép .env. Dùng npm ci --ignore-scripts --no-audit --no-fund trong app. Trên bản git archive của commit trên, npm run typecheck và npm run build trả 0. Vite cảnh báo hai gói lớn, CanvasBoard 580,69 kB và main 589,81 kB sau thu gọn, trước gzip. Đây chưa phải số đo độ trễ thực tế.

Lần đầu npm test trên archive có 4.599 đạt, 4 lỗi, 1 bỏ qua. Hai kiểm tra governance và một scripts gọi git ls-files, plugin-ky.test.ts:54–56 kiểm tra từ chối sinh khóa trong cây Git. Bản archive thiếu .git. Đã chạy lại toàn bộ cùng commit trong clone tạm có Git, không sửa test.

~~~bash
audit_dir=$(mktemp -d)
rtk git clone --no-hardlinks . "$audit_dir/main"
cd "$audit_dir/main"
rtk git checkout --detach 297f3f1e92d69883beab9a107fa2b9c493a230bc
cd app
rtk npm ci --ignore-scripts --no-audit --no-fund
rtk npm test
~~~

Kết quả clone là **4.603 đạt, 0 lỗi, 1 bỏ qua** trong 155,3 giây. app/eval/__tests__/proposal.test.ts:179 bỏ qua có điều kiện theo mốc đóng băng và holdout. Có tệp app/eval/results/proposal-holdout-2026-11-03.json nên điều kiện HOLDOUT_DONE đúng.

Trong cùng clone, scripts/test-sql-local.sh chạy đạt 32 tệp SQL (30 trường, 1 sạch, 1 doanh nghiệp) cùng kiểm tra chạy lại migration trên PostgreSQL pgvector:pg17 tạm. Script kết thúc với SQL tests passed, không còn container thử. Trong hub, npm test đạt 79/79, npm run typecheck và npm run build trả 0. Không triển khai Hub.

Chưa chạy toàn stack Docker, đăng nhập Keycloak, E2E Flowable, thử tải, nâng cấp thực tế hay phục hồi. Kết quả không xác nhận bảo mật hoặc khả năng tự triển khai.

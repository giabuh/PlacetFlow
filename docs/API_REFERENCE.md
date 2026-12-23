<!-- SPDX-License-Identifier: Apache-2.0 -->
# Tài liệu API

API của BFF (Tầng 2, `app/server/`). Giao diện web chỉ gọi các route này; dữ liệu và quy trình ở Tầng 1 (`/data`, `/workflow`, `/storage`) chỉ BFF gọi bằng token dịch vụ. Danh sách dưới đây khớp với các route server đăng ký: test `docs/API_REFERENCE.md lists exactly the routes the server registers` trong `app/test/governance.test.ts` báo lỗi khi thêm hay bỏ một route mà không sửa tài liệu.

## Quy ước chung

- **Địa chỉ:** mọi lời gọi đi qua cổng APISIX `http://<máy chủ>:9080`. Cổng của ứng dụng không mở ra ngoài.
- **Xác thực:** route `/api/*` cần `Authorization: Bearer <access token>` do Keycloak realm `placetflow` cấp (client `placetflow-web`). Thiếu hoặc sai token: `401`. Token của cửa MCP (`azp` = `placetflow-mcp`) bị từ chối với `403 Token của cửa MCP không dùng được ở đây`, cả khi cửa MCP tắt. `/public/*`, `/v/:id`, `/dich-vu`, `/dich-vu/:ma`, `/phieu/:maXem`, `/man-hinh` và `/healthz` không cần đăng nhập; `/noi-bo/chat/lenh` chỉ Mattermost gọi, kiểm bằng token của lệnh.
- **Lỗi:** JSON `{ "message": "..." }` bằng tiếng Việt, viết cho người dùng đọc. Lỗi `5xx` không lộ chi tiết bên trong (`Lỗi hệ thống, vui lòng thử lại`). Khung vẽ trả thêm `findings` khi sơ đồ có lỗi. Bước duyệt đòi passkey mà token chưa đủ trả `401 { code: "CAN_XAC_THUC_PASSKEY", message: "Bước này cần xác nhận bằng vân tay / Face ID." }` (trường `code` chỉ có ở lỗi này và ở `400` mã `NGUON_KHAC` khi cài plugin); giao diện xác thực lại rồi gửi lại.
- **Từ ngữ:** thông điệp dùng từ ngữ của tổ chức (đặt ở **Cài đặt**), nên "hồ sơ", "quy trình", "văn bản" có thể đổi tên.
- **Giới hạn tần suất:** các route gọi AI 10 lần/phút (`aiLimit` trong `index.ts`); `/public/verify/:id` và `/public/to-chuc` 30 lần/phút theo địa chỉ IP; khung vẽ và gợi ý quy trình có giới hạn riêng theo tài khoản (`limitOf` trong `canvas/routes.ts`, `TRY_LIMIT`, `SUGGEST_LIMIT`). Vượt giới hạn: `429`.
- **Vai trò** ghi theo mã trong Keycloak: `quan-tri-quy-trinh` (người vận hành quy trình), `quan-tri-he-thong` (quản trị hệ thống), `ban-giam-doc` (lãnh đạo). "Nhóm duyệt" là vai trò được giao một bước duyệt trong BPMN (`candidateGroups`).

## Đề nghị và việc

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/processes` | Người đăng nhập; chỉ thấy quy trình mình được gửi (`candidateStarterGroups`) | | Danh mục: `id`, `key`, `name`, `fields` (mục có gợi ý mang thêm `hint`), `description`, `department`, `starters`, `steps`, `document`. Không bao giờ có quy trình hệ thống |
| `POST /api/agent/draft` | Người được gửi quy trình đó | `{ processId, text }` (tối đa 2000 ký tự) | Bản nháp các trường do AI điền; người gửi kiểm tra rồi mới gửi. `400` thiếu mô tả, `403` không được gửi |
| `POST /api/agent/preflight` | Người được gửi quy trình đó | `{ processId, values }` | Kiểm tra trước khi gửi: `missing`, `rule` (kết quả luật DMN), `ai` (`{ flag, reason, aiNgoai? }` khi quy trình có sàng lọc AI), `verdict`, `nextSteps`. `409` biểu mẫu đã cũ |
| `POST /api/requests` | Người được gửi quy trình đó | `{ processId, values, requestId? }` | Tạo hồ sơ, trả dòng `requests` mới. Cùng một người gửi lại cùng `requestId` (uuid) thì nhận hồ sơ đã tạo, không tạo hồ sơ thứ hai, kể cả khi giá trị gửi lên đã khác; không có `requestId` thì mỗi lần gửi là một hồ sơ. Giới hạn: hai máy chủ ứng dụng nhận hai lần gửi cùng lúc, hoặc máy chủ khởi động lại trong 2 phút sau một lần mất câu trả lời, vẫn có thể tạo hai hồ sơ. Quy trình lưu hồ sơ vào sổ dữ liệu không có giới hạn này (lần gửi được giữ chỗ trong SQL), và kết quả có thêm `record: { code, created, differences }` (`differences: [{ field, name }]` là các cột sổ giữ nội dung khác, không kèm giá trị); mã lỗi `start-uncertain` (`502`) và `start-pending` (`409`) nghĩa là gửi lại với cùng `requestId`, `record-*` (`409`) là sổ từ chối: `record-conflict` là cùng `requestId` nhưng nội dung khác (hồ sơ lưu vào sổ) hoặc quy trình khác (xem danh sách của mình trước khi gửi mới), `record-many` là người gửi đã có 100 hồ sơ chưa xong thêm dòng mới vào sổ này. `400` thiếu trường bắt buộc, giá trị mục thiết bị sai (xem [Giá trị mục thiết bị](#giá-trị-mục-thiết-bị)), `403`, `409` quy trình vừa được cập nhật; `403` với quy trình hệ thống |
| `GET /api/requests` | Người đăng nhập; chỉ hồ sơ do mình gửi | | 50 hồ sơ gần nhất: `status` (đã kết thúc thì là `Đã duyệt`, `Từ chối`, hoặc `Đã hủy` khi không ai quyết định), `guidance` (việc cần làm tiếp), `comment`, `taskId` khi đang chờ chính mình bổ sung. Không có nhãn AI hay kết quả luật |
| `GET /api/requests/:pid/timeline` | Chỉ người gửi hồ sơ | | `steps` (các bước: `done`, `current`, `next`, `maybe`; cờ `issue`, `supplement`), `progress`, `events`, `seals: [{ seq, at, decision, ok }]` (niêm phong quyết định, không kèm nội dung). `events` có cả mốc phiếu thay đổi dữ liệu của hồ sơ (đã gửi tới, đã cập nhật vào, hoặc phòng không áp dụng vào dữ liệu của phòng). Không trả sơ đồ luồng nội bộ. `403`, `404` |
| `GET /api/studio/mine` | Tài khoản hiện tại | | `{ account, items }`: tối đa 100 đăng ký mới nhất của chính mình; `account` là mã tài khoản để nhận liên kết đăng ký, `null` khi không có ứng dụng ghi danh nào đang dùng |
| `GET /api/studio/mine/:id` | Tài khoản đã gửi | Mã yêu cầu | Tên trang đã chia sẻ, khóa học, phiên bản, thời điểm và trạng thái. 404 nếu không phải chủ yêu cầu |
| `GET /api/studio` | Nhóm ghi danh | | Ứng dụng đang hoạt động, mã, phiên bản và ba nhãn ghi danh của bản đang dùng trong `labels` |
| `POST /api/studio/:id/students` | Nhóm ghi danh của bản hiện hành | `{ revision, phone }` | Các học viên trùng số trong sổ này, chỉ trả tên và mã. Trả 404 khi không có quyền hoặc bản đang dùng đổi trong lúc tra cứu. Trả 409 với mã `intake-changed` khi người có quyền mở bản cũ |
| `POST /api/studio/:id/enroll` | Như trên | `{ revision, request, phone, name, fee, student?, create?, interest? }` | Mã ghi danh, học viên và lần chạy. Khi có interest, kiểm tra số điện thoại và nhận yêu cầu một lần trong cùng giao dịch. Giữ nguyên UUID request khi thử lại. 404 khi không có quyền. 409 khi bản đã đổi, cần chọn người hoặc đối soát |
| `GET /api/tasks` | Người đăng nhập | | Việc của các nhóm mình thuộc và việc giao riêng cho mình (bổ sung), kèm `aiVerdict` để lọc, `review` (`true`/`false`/`null` theo `isReview(form)`), `impactLevel` (mức tác động nếu duyệt, `null` khi đồ thị không tính cho quy trình đó) và `impactFailed` (true khi không tính được mức: đồ thị không đọc được, số tiền hoặc đơn vị không hợp lệ; việc như vậy không được duyệt hàng loạt) |
| `GET /api/tasks/:id` | Người được giao hoặc thuộc nhóm của việc | | `form` (ở bước nhân viên và bước bổ sung, mục có gợi ý mang thêm `hint`), `details`, `mode` (`review`, `staff`, `supplement`), `processKey` (khóa quy trình của việc), `ownRequest` (true khi người xem là người gửi hồ sơ ở bước duyệt, không được tự duyệt), `staffData` (mục đã nhập ở các bước trước; ở bước nhân viên chỉ có trong ứng dụng, và chỉ gồm mục bước đó được đọc), `expense` (có số tiền và đơn vị chịu chi, tức là `/impact` có câu trả lời), `ghi`. Bước duyệt có thêm `linked` (dữ liệu tra từ phòng ban), `rule`, `ruleReasons`, `ai` (`{ verdict, review, aiNgoai? }`), và `ghi` (`[{ nguon, phongBan, thaoTac: 'them' \| 'sua' }]`, các khối ghi dữ liệu của quy trình duyệt, rỗng nếu không có hoặc là quy trình hệ thống); bước bổ sung của người gửi có `ai: null`, không có dữ liệu phòng ban. `403`, `404` việc đã xử lý |
| `POST /api/tasks/:id` | Như trên; bước bổ sung chỉ người gửi | `{ values: { decision, comment, ... }, troLy? }` | `{ ok: true }`. `400` yêu cầu bổ sung mà không nêu nội dung, `403` (kể cả khi người duyệt chính là người gửi hồ sơ; ở `POST /api/tasks/batch` việc đó vào `skipped`), `401` mã `CAN_XAC_THUC_PASSKEY` khi bước đòi passkey mà token không do passkey cấp, quá 300 giây hoặc lần chạm đã dùng (không ghi gì; yêu cầu có `troLy` thì `403`), `409` đã bổ sung 50 lần. Việc xác nhận liên thông: `400` trả lại không có ý kiến, chấp nhận khác biệt không có lý do, hoặc nhà cung cấp ngoài danh sách gợi ý, `400 Quyết định không hợp lệ cho việc này` khi quyết định không thuộc các lựa chọn của việc; `409` nội dung đã được xử lý, `404` không còn nội dung cần xác nhận (cả hai xóa việc khỏi hộp việc) |
| `POST /api/tasks/:id/clarification` | Người duyệt của bước có lựa chọn "bổ sung" | `{ huong? }` | Câu hỏi bổ sung AI gợi ý từ nội dung hồ sơ, theo ý người duyệt `huong` (tối đa 300 ký tự, sai kiểu hoặc dài quá: `400`). `403` bước không có yêu cầu bổ sung |
| `GET /api/tasks/:id/impact` | Người được giao hoặc thuộc nhóm của việc, ở bước duyệt hoặc bước của phòng ban | `?gon=1` | `gon=1`: không gọi AI, `summary` là `null`. `{ level, summary: { text, by, aiNgoai? }, budget, factors, graph, goiY: { muc, ketLuan, nut, chips: [{ ma, chieu, muc, nhan, canCu, lienQuan }], nganSach, gia }, syncedAt, syncError }` (`syncError` là true/false, chi tiết lỗi chỉ ở nhật ký máy chủ): tác động nếu duyệt. `goiY`: gợi ý của trợ lý cho người duyệt, do luật đọc từ các yếu tố tác động (không gọi AI); `muc` ok \| luu-y \| chan \| chua-kiem-tra, `nut` là nút nên đặt trước (duyet \| tra-lai), người duyệt vẫn chọn. `404` bước bổ sung, hoặc quy trình không có số tiền và đơn vị chịu chi; `422` hồ sơ chưa có số tiền hoặc đơn vị chịu chi hợp lệ; `503` chưa đọc được đồ thị |
| `GET /api/tasks/:id/tuong-tu` | Như `GET /api/tasks/:id/impact` | | `{ items: [{ key, label, amount, status, statusLabel, submittedAt, similarity }], search }`: tối đa 3 đề nghị có nội dung gần giống (độ giống từ 0,5), đọc bằng quyền của người gọi; `search: 'off'` khi chưa bật embedding. `404` như route impact, `502` chưa tra cứu được đồ thị |
| `POST /api/tasks/batch` | Người duyệt | `{ ids: [...] (1–100), values, troLy? }` | `{ done, skipped, unconfirmed? }`; kiểm quyền cho toàn bộ danh sách trước lần hoàn tất đầu tiên (`403` từ chối cả lô nếu có bất kỳ việc nào ngoài quyền); `troLy` `{ viec, cau }` (khi trợ lý chuẩn bị quyết định, `cau` tối đa 300 ký tự, sai dạng: `400` trước khi xử lý) chỉ được ghi vào hộp đen của quyết định, không vào quy trình (cả ở `POST /api/tasks/:id`); chỉ duyệt hồ sơ AI gắn "Hợp lệ" ở bước duyệt và có mức tác động dưới Cao, còn lại vào `skipped` kèm lý do (`closed: true` chỉ khi có bằng chứng việc đã đóng; `refresh: true` khi đọc biểu mẫu `404` và việc đối chiếu task lỗi để hướng dẫn làm mới mà không gắn `closed`); việc mất phản hồi sau `complete` hoặc lỗi khi đối chiếu xung đột `409` vào `unconfirmed` (chỉ có khi khác rỗng) để người dùng làm mới Hộp việc kiểm tra; việc xác nhận liên thông luôn vào `skipped`; bước giới hạn dữ liệu được đọc luôn vào `skipped` với một câu chung, không nói kết quả AI hay mức tác động; bước đòi passkey luôn vào `skipped` với `Bước này cần xác nhận bằng passkey, hãy duyệt từng hồ sơ.`; bước có quy tắc đọc luôn vào `skipped` với một câu chung, không nói kết quả AI hay mức tác động |
| `GET /api/handled` | Người đăng nhập | | Hồ sơ mình đã duyệt mà còn đang chạy: đang chờ bước nào. Tiêu đề, lý do chuyển cấp và lỗi cấp văn bản theo quy tắc đọc của các bước mình đã xử lý |
| `POST /api/files` | Người đăng nhập | Thân là nội dung tệp (PDF, PNG, JPEG, TXT, tối đa 10 MB), tên ở header `x-file-name` | `{ key }` để gắn vào biểu mẫu; tệp ghi người tải lên. `400` sai loại, quá lớn, hoặc thân `image/jpeg` / `image/png` không bắt đầu bằng byte đầu của JPEG (`FF D8 FF`) hay PNG (`89 50 4E 47 0D 0A 1A 0A`) (`Tệp không đúng định dạng ảnh`). Ảnh chụp và nét ký tay của mục thiết bị tải lên bằng route này |
| `GET /api/files/:id/:name` | Người đã tải tệp lên; hoặc, với `?task=<mã việc>`, người đang giữ việc mở đó khi khóa là tệp đính kèm (`attachment`), ảnh hoặc nét ký của chính hồ sơ (khóa nằm trong mục khác không tính) | `task` (tùy chọn) | Nội dung tệp. `404 Không tìm thấy tệp` cho người khác, việc đã đóng, không phải của mình hay mã việc sai (như khi không có tệp). Văn bản đã cấp không đọc được qua route này. Gửi đề nghị, hoàn thành việc và gửi bổ sung chỉ nhận tệp do chính người gửi tải lên hoặc đã có trong hồ sơ, nếu không trả `400 Tệp đính kèm không hợp lệ, hãy tải lại tệp` |

### Ứng dụng tạo từ quy trình

Mỗi quy trình đang triển khai là một ứng dụng. Trang, trường và hồ sơ đã lọc theo người xem trước khi trả; kiểu dữ liệu ở `app/server/workspaces/types.ts`. Người không liên quan nhận `404` như khi mã không tồn tại. Một người có nhiều vai trò trên hồ sơ thì thấy phần gộp của các vai trò đó. Cách trình bày (`giaoDien`) không cấp quyền.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/workspaces` | Người đăng nhập; chỉ ứng dụng mình được gửi, đang có việc, đã gửi hoặc đã xử lý hồ sơ, hoặc quản lý | | `[{ key, name, subject, create, palette, waiting, canStart, manage }]`. `waiting` là số việc mình xử lý được. Không có quy trình hệ thống; quy trình không đọc được bị bỏ qua. `canStart` chỉ đúng khi `POST /api/requests` nhận bản đó: `false` với quy trình công khai (hồ sơ bắt đầu bằng số thứ tự), khi bản mới nhất (với ứng dụng đã phát hành: bản đang dùng) tạm ngưng hoặc không còn, và khi sổ lưu hồ sơ không còn hoặc chủ sổ chưa cho phép |
| `GET /api/workspaces/:key` | Như trên | | Thêm `definition` (bản dùng cho hồ sơ mới), `open`, `steps`, `pages`, và `record` (`{ register, code, fields }`) khi mình được gửi và hồ sơ thuộc một dòng của sổ dữ liệu mà chủ sổ đang cho phép. Bỏ trang mà `audience` không có mình, trang tạo khi không được gửi, trang của bước mình không xử lý; bỏ trường không được đọc ở mọi khối, cùng khối phụ thuộc trường đó; bỏ khối sổ dữ liệu mà mình không mở được sổ. Người quản lý thấy mọi trang. `404`, `503` chưa đọc được định nghĩa |
| `GET /api/workspaces/:key/records` | Như trên | `scope` (`all`, `mine`, `waiting`, `done` là đã kết thúc), `stage` (mã bước, `approved`, `rejected`, `cancelled` là kết thúc mà không có quyết định; nhiều giá trị: lặp tham số hoặc cách nhau dấu phẩy), `q` (tối đa 200 ký tự), `limit` (1–2000, mặc định 50), `offset` | `{ rows, total, counts, truncated }`, mới nhất trước. `counts` đếm theo `scope`, trước `stage` và `q`. `q` chỉ tìm trong giá trị mình đọc được. `values` có đủ trường được đọc, `null` khi chưa nhập; lựa chọn trả nhãn, tệp trả tên, ảnh và chữ ký trả số lượng, không bao giờ trả khóa tệp. Bước `auto` là hệ thống đang xử lý. Hồ sơ bị gỡ vì gửi lỗi giữa chừng không xuất hiện ở đâu. Mỗi truy vấn đọc tối đa 2000 hồ sơ, quá thì `truncated: true`. `400` tham số sai |
| `GET /api/workspaces/:key/measure` | Như trên | `by` (`stage`, `month`, `field`; bỏ trống thì chỉ có tổng), `field` (bắt buộc và chỉ dùng với `by=field`), `sum` (mã trường số), `scope`, `stage` như trên | `{ groups: [{ key, name, count, sum }], count, sum, truncated }`, tính trên đúng các hồ sơ mình thấy ở `records`. `sum` là `null` khi không yêu cầu. Hồ sơ mà mình không đọc được trường được hỏi, hoặc trường không phải số, không được tính vào nhóm hay tổng nào. Tháng theo giờ Việt Nam, khóa `YYYY-MM`. `by=stage` theo thứ tự quy trình, kể cả bước chưa có hồ sơ, các kết thúc đứng sau cùng. `by=field` trả 20 nhóm lớn nhất (theo `sum` nếu có, không thì `count`), phần còn lại gộp vào nhóm có khóa ` rest` (bắt đầu bằng dấu cách), hồ sơ chưa điền có khóa rỗng. `400` tham số sai, hoặc trường không có hay mình không bao giờ được đọc |
| `GET /api/workspaces/:key/records/:id` | Người gửi, người đang giữ việc, người đã xử lý, người quản lý của hồ sơ | | `{ row, events }`. Người gửi thấy các trường ở biểu mẫu gửi; người xử lý thấy theo quyền đọc của bước, theo định nghĩa của chính hồ sơ; người quản lý thấy tất cả trừ dữ liệu cá nhân. `events`: người gửi và người quản lý thấy tên người quyết định; người xử lý không thấy tên người khác. Mỗi lần hoàn thành một bước có một dòng, kể cả bước của nhân viên (không kèm tên). Không kèm ý kiến. Người đã xử lý vẫn thấy hồ sơ khi bước đó được người khác làm lại; việc hoàn thành trước khi hệ thống ghi tên vào từng việc (`lastCompleter`, không bao giờ trả ra) thì chỉ người làm sau cùng thấy. `404` |

### Giá trị mục ngày

Mục ngày có `type: "date"` trong mọi biểu mẫu và trong trường của `GET /api/workspaces/:key`. Giá trị gửi lên, được lưu và trả về ở `records` là chuỗi `YYYY-MM-DD`; ngày không có thật bị từ chối với `400` kèm tên mục. `details` và `staffData` của một việc ghi sẵn `dd/mm/yyyy`. `q` tìm được theo cả hai cách viết.

### Giá trị mục thiết bị

Biểu mẫu bắt đầu và biểu mẫu việc (`GET /api/processes`, `GET /api/tasks/:id`) thêm `device: "photo" | "signature" | "location" | "scan"` vào mục có kiểu thiết bị; `GET /api/tasks/:id` ở bước duyệt thêm `needsPasskey` (true khi bước đòi passkey). Giá trị gửi lên và được lưu (tối đa 2000 ký tự); BFF kiểm lại và trả `400` kèm tên mục khi sai:

| Kiểu | Dạng giá trị | Kiểm tra |
|---|---|---|
| `photo` | Mảng JSON 1 đến 5 khóa tệp, không trùng | Mỗi khóa đúng dạng khóa tệp và có trong kho (HEAD) |
| `signature` | Một khóa tệp `.png` | Như trên |
| `location` | JSON `{ lat, lng, acc, at }` | `lat` trong [-90, 90], `lng` trong [-180, 180], `acc` trong [0, 100000], `at` thời điểm ISO; lưu lại đúng bốn khóa này. Giá trị mới hoặc đổi phải có `at` trong khoảng từ 24 giờ trước đến 5 phút sau; giá trị không đổi mang sang bước sau thì giữ nguyên |
| `scan` | Chuỗi 1 đến 500 ký tự | Không ký tự điều khiển |

Tải tệp lên là `POST /api/files` (byte đầu của JPEG và PNG được kiểm). Giá trị thiết bị không bao giờ có trong thân webhook, câu gửi cho model, đầu vào plugin hay văn bản đã cấp.

**Quy tắc đọc ngoài màn hình việc.** Tin Chat, webhook, lời nhắc, danh sách giao tạm, hàng chờ gọi số, Bản đồ vận hành và Tổng quan đều theo quy tắc đọc (`taskFields`) của đúng phiên bản quy trình mà hồ sơ đang chạy (`app/server/workspaces/shown.ts`). Tiêu đề không được xem hiện thành tên hồ sơ của ứng dụng kèm mã ngắn, ví dụ "Đơn mua, mã 9f3a21bc"; kết quả AI và mức tác động bị bỏ. Người quản lý quy trình và người gửi hồ sơ không bị giới hạn. Người không đứng ở bước nào (ban giám đốc, sự kiện webhook `ho-so.ket-thuc`) chỉ thấy mục mà mọi bước đều được đọc. Không đọc được định nghĩa thì ẩn.

**Kết quả của hồ sơ.** Hồ sơ kết thúc là được duyệt, bị từ chối hoặc đã hủy (rút lại, hết giờ, bị gỡ khi đang chạy); một hàm quyết định cho mọi nơi (`outcomeOf` trong `app/server/workflow/progress.ts`). Webhook `ho-so.ket-thuc` gửi `outcome` là `approved`, `rejected` hoặc `cancelled` (xem [Cấu hình](guides/CONFIGURATION.md)). Hồ sơ bị gỡ vì gửi dở dang không được báo qua tin Chat hay webhook.

## Văn bản và kiểm chứng

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/documents` | Người đăng nhập; người nhận thấy văn bản của mình, nhóm đã cấp thấy văn bản nhóm mình cấp (RLS của view `api.document_list`) | | Danh sách văn bản kèm `doc_type_label`, `can_revoke` |
| `GET /api/documents/quyen` | Người đăng nhập | | `{ capPhat }`: người dùng có thuộc một nhóm đã cấp văn bản không (trang Văn bản chỉ hiện cho các nhóm này) |
| `GET /api/documents/:id/pdf` | Người thấy văn bản đó | | Tệp PDF. `404` không thấy văn bản hoặc văn bản không có file PDF |
| `POST /api/documents/:id/revoke` | Người thuộc nhóm đã cấp văn bản | `{ loai, ghiChu }`: `loai` là một trong Cấp nhầm / Thông tin trên văn bản sai / Hết nhu cầu sử dụng / Lý do khác; ghi chú nội bộ tối đa 400 ký tự | `{ ok: true }`; ghi một dòng thu hồi vào sổ ghi, lý do `"<loai>: <ghiChu>"`. Trang kiểm chứng chỉ hiện loại. `400`, `403`, `409` đã thu hồi |
| `GET /api/documents/:id/cap-lai` | Người thuộc nhóm đã cấp văn bản | — | `{ fields: [{ id, name, type, required, enumValues, value }] }`: các mục của đề nghị được sửa khi cấp lại (trừ tệp đính kèm và đơn vị chịu ngân sách), giá trị như lúc cấp. Chỉ có mục mà bước của người gọi được xem trong phiên bản quy trình của hồ sơ. `403`, `409` chưa thu hồi hoặc đã cấp lại |
| `POST /api/documents/:id/cap-lai` | Người thuộc nhóm đã cấp văn bản | `{ values, ghiChu }`: mục đã sửa; lý do cấp lại tối đa 300 ký tự | `{ id }` văn bản mới, thay văn bản đã thu hồi; không chạy lại các bước duyệt. Số tiền không được tăng, định mức được kiểm lại. `400` cũng khi sửa mục không được xem. Văn bản in ra vẫn theo mẫu, đủ các mục như lần cấp đầu. `400`, `403`, `409` (đã cấp lại, định mức không đủ) |
| `GET /public/verify/:id` | Bất kỳ ai | Tham số tùy chọn `moc` (mốc sổ ghi in trong QR), `nho` (mốc trình duyệt nhớ từ lần quét trước) | `status`: `hop-le`, `het-han`, `da-thu-hoi`, `khong-ton-tai`, `khong-xac-minh`; tên viết tắt và 4 ký tự cuối của mã người nhận, ngày cấp, hạn dùng, tên tổ chức. Trả `Cache-Control: no-store` |
| `GET /v/:id` | Bất kỳ ai | | Trang kiểm chứng (HTML) mà mã QR trỏ tới; trang gọi `/public/verify/:id` và cho thả PDF để đối chiếu mã băm |
| `GET /dich-vu` | Bất kỳ ai | | Trang công dân (HTML, dựng từ `web/dich-vu.html`): danh sách dịch vụ công khai đang mở |
| `GET /dich-vu/:ma` | Bất kỳ ai | | Trang công dân (HTML, dựng từ `web/dich-vu.html`): biểu mẫu lấy số của dịch vụ `:ma` |
| `GET /phieu/:maXem` | Bất kỳ ai | | Trang công dân (HTML, dựng từ `web/dich-vu.html`): trạng thái số thứ tự theo mã xem `:maXem` |
| `GET /man-hinh` | Bất kỳ ai | Tham số `dv=<mã>[,<mã>]`: các dịch vụ hiện trên màn hình | Màn hình sảnh (HTML): số đang được gọi tại các quầy |
| `GET /public/to-chuc` | Bất kỳ ai | | `{ orgName, terms, mau }` cho trang giới thiệu trước khi đăng nhập: tên tổ chức, từ ngữ trên màn hình, bộ mẫu đang chạy (`doanh-nghiep`, `truong`, hoặc `null` trên bản cài sạch). 30 lần/phút theo địa chỉ IP |

## Đăng ký khóa học cho khách

Biểu mẫu gắn với một bản đã xuất của Studio. Thay đổi trang công khai tạo liên kết mới. Chuyển bản hoặc khôi phục phiên bản trước sẽ đóng liên kết. Mở lại trang giữ tiêu đề và danh sách khóa học để quản trị viên kiểm tra trước khi công khai. Tối đa 1.000 yêu cầu chờ mỗi ứng dụng.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /ghi-danh/:page` | Bất kỳ ai | Mã trang | Trang HTML đăng ký |
| `GET /public/ghi-danh/:page` | Bất kỳ ai, 120 lần/phút theo IP | Mã trang | Trang mở trả `{ heading, courses }`. Trang hạn chế chỉ trả `{ mode }`. 404 khi đã đóng hoặc hết hạn |
| `POST /public/ghi-danh/:page/unlock` | Người có liên kết riêng, mật khẩu hoặc OTP | `{ secret }` | `{ form, session }`. Chuyển session trong X-Intake-Session khi gửi. 403 khi sai, 429 khi tạm khóa |
| `GET /api/studio/customer/:page` | Tài khoản được chỉ định | | Tiêu đề và danh sách khóa học |
| `POST /api/studio/customer/:page` | Tài khoản được chỉ định | `{ request, name, phone, course }` | `{ received: true }`. Tài khoản lấy từ phiên đăng nhập |
| `POST /public/ghi-danh/:page` | Bất kỳ ai, 15 lần/phút theo IP | `{ request, name, phone, course }`. Dùng lại UUID request khi thử lại | `{ received: true }`. 400 khi có trường lạ hoặc dữ liệu sai, 404 khi đã đóng, 429 khi đầy |
| `GET /api/admin/studio/:id/guest` | Chủ ứng dụng có quyền quản lý bản đang dùng | | `{ active, page, preset }`. Trang đang mở có mã chia sẻ. Khi đóng, cấu hình lần trước nằm trong preset |
| `POST /api/admin/studio/:id/guest` | Như trên | `{ revision, base, previous, page, access? }`. access có mode (public, link, password, otp, customer), minutes và password hoặc recipient nếu cần. previous là mã liên kết hiện tại hoặc null. page gồm heading và courses, gửi null để đóng | `{ active, page, secret? }`. Chỉ trả secret lúc tạo liên kết riêng hoặc OTP. 409 khi phiên bản hoặc liên kết đã đổi |
| `POST /api/studio/:id/interests` | Nhóm ghi danh hiện tại | `{ revision }` | 50 yêu cầu cũ nhất đang chờ, gồm mã, tên, điện thoại, khóa học và thời điểm gửi |
| `POST /api/studio/:id/dismiss` | Như trên | `{ revision, interest }` | `{ dismissed: true }`. Xóa tên và điện thoại khỏi yêu cầu chờ, 409 nếu đã xử lý |

## Dịch vụ công khai và hàng chờ

Quy trình bật công khai (khai báo `congKhai`) cấp số thứ tự cho người dân không cần đăng nhập; cán bộ gọi số ở quầy. Lỗi có thêm `code`: `ngoai-gio`, `het-so`, `trung`, `tu-choi`, `thu-lai` (cần lấy thử thách mới rồi gửi lại; ở quầy: bấm gọi lại), `da-goi`, `dang-goi`, `chua-goi-lai`, `khong-co-so`, `truong:<mã mục>` (mục nhập sai). Giá trị cá nhân không bao giờ có trong câu trả lời hay nhật ký.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /public/dich-vu` | Bất kỳ ai | | `{ dichVu }`: mỗi dịch vụ có `ma`, `ten`, `moCua`, `gioMo`, `gioDong`, `conTuXa` |
| `GET /public/dich-vu/:ma` | Bất kỳ ai | | Chi tiết dịch vụ: các mục phải nhập (`truong`), từ ngữ (`tu`) và thử thách chống lạm dụng (`thu`). `404` không có dịch vụ |
| `POST /public/dich-vu/:ma/phieu` | Bất kỳ ai; 30 lần/phút theo địa chỉ IP | `{ values, thu: { challenge, nonce } }` | `201` `{ so, maXem, uuTien }`; `maXem` chỉ trao một lần. `400` mục sai (`truong:<mã>`) hoặc `thu-lai`, `409` với mã `trung`, `het-so`, `ngoai-gio` (ngoài giờ mở cửa) hoặc `tu-choi` |
| `GET /public/phieu/:maXem` | Người giữ mã xem | | Trạng thái số: `so`, `trangThai`, `uuTien`, `truoc` (số người trước), `uocTinhPhut`, `quay` khi được gọi, `buoc` khi quy trình nhiều bước. `404` |
| `POST /public/phieu/:maXem/huy` | Người giữ mã xem; 30 lần/phút theo địa chỉ IP | | `{ ok: true }`; `409` `da-goi` khi số đã được gọi hoặc đã đóng |
| `GET /public/man-hinh` | Bất kỳ ai | `?dv=a,b` (mã dịch vụ, tối đa 20) | Màn hình sảnh: `{ goi, capNhat }`, tối đa 5 số mới gọi, chỉ số và quầy. `400` thiếu `dv` |
| `GET /api/dich-vu/:ma` | Người thuộc nhóm được gửi quy trình đó | | Như `GET /public/dich-vu/:ma` nhưng không có `thu`. `403` không được cấp số |
| `POST /api/dich-vu/:ma/phieu` | Như trên (máy tại quầy hoặc ki-ốt) | `{ values }` | `201` `{ so, maXem, uuTien }`; `200` `{ so, uuTien, daCo: true }` khi định danh đó đã giữ số. `403`, lỗi mục như trên |
| `GET /api/hang-cho` | Người đăng nhập | | Hàng của các nhóm mình thuộc (kể cả hàng chưa có ai chờ): `nhom`, `dangGoi` (số mình đang gọi), `cho` (tối đa 20 số đầu, theo thứ tự gọi) |
| `POST /api/hang-cho/goi` | Người thuộc nhóm của hàng | `{ quay }` (tối đa 40 ký tự) | `{ task }`: số vừa gọi, hoặc `null` khi hàng trống. Mỗi người một lần gọi tại một thời điểm. `409` `dang-goi` khi còn giữ một số, `409` `thu-lai` khi nhiều quầy gọi cùng lúc |
| `POST /api/hang-cho/:taskId/goi-lai` | Người đã gọi số đó | | `{ task }` với `goiLai` tăng 1 và giờ gọi mới. `403`, `404` |
| `POST /api/hang-cho/:taskId/vang` | Người đã gọi số đó | | `{ ok: true }`, kết thúc hồ sơ với kết quả `vang`. `409` `chua-goi-lai` khi chưa gọi lại lần nào, `409` `khong-co-so` với hồ sơ nội bộ |
| `POST /api/hang-cho/:taskId/tra-ve` | Người đã gọi số đó | | `{ ok: true }`: số trở lại hàng |
| `POST /api/hang-cho/:taskId/chuyen` | Người đã gọi số đó | `{ nhom }` | `{ ok: true }`: chuyển sang hàng khác của cùng bước (ví dụ phòng khám khác); bước lấy nhóm theo biến thì biến đó đổi theo. `400` khi nhóm không phải một hàng khác của bước này |
| `POST /api/hang-cho/:taskId/uu-tien` | Người đã gọi số đó | `{ lyDo }`: `nguoi-cao-tuoi`, `khuyet-tat`, `mang-thai`, `tre-nho` hoặc `khac` | `{ ok: true }`; ghi sổ rồi nâng ưu tiên. `400` lý do ngoài danh sách |
| `POST /api/hang-cho/:taskId/doi-chieu` | Người đã gọi số đó | `{ so }`: số căn cước quét được | `{ khop }`; chỉ lưu kết quả, không lưu số. `409` `khong-co-so` khi hồ sơ không có định danh |

## Quản lý quy trình

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/admin/processes` | `quan-tri-quy-trinh`; chỉ quy trình nhóm mình quản lý | | Phiên bản, ngày triển khai, số hồ sơ đang chạy, nhóm quản lý, tình trạng |
| `POST /api/admin/processes` | `quan-tri-quy-trinh`, với quy trình mới hoặc do nhóm mình quản lý | Gói tệp BPMN và DMN (tối đa 3 MB) | Triển khai bản mới; `warnings` nêu từng điểm kết thúc có mã khác `end-approved…`, `end-rejected…` (hồ sơ dừng ở đó ghi **Đã hủy**), không chặn. `400` gói không hợp lệ, `403` quy trình của nhóm khác; `400` khi khóa dành cho quy trình hệ thống |
| `POST /api/admin/processes/preview` | `quan-tri-quy-trinh` | Gói tệp như trên | Xem trước khi triển khai: các bước, sơ đồ, bản sẽ thay và số hồ sơ đang chạy, cảnh báo, có mở được trên khung vẽ không |
| `GET /api/admin/processes/:key/deadletters` | `quan-tri-quy-trinh` quản lý quy trình đó | | Danh sách việc tự động bị kẹt (Flowable dead-letter jobs) của quy trình để quản trị viên xem và thử chạy lại. `403` |
| `POST /api/admin/deadletters/:jobId/retry` | `quan-tri-quy-trinh` quản lý quy trình sở hữu việc đó | | `{ ok: true, id, processInstanceId, elementId }`: chuyển việc kẹt về hàng đợi hoạt động để thử chạy lại (không tạo lại bước duyệt hay đổi thẩm quyền). `403`, `404` |
| `GET /api/admin/builder/catalog` | `quan-tri-quy-trinh` | | Nguồn dữ liệu, vai trò và mẫu văn bản dùng được khi vẽ quy trình |
| `POST /api/admin/builder/suggest` | `quan-tri-quy-trinh` | `{ description, part: 1–3, partial }` | Một phần gợi ý quy trình từ mô tả bằng lời (có thêm `aiNgoai: true` khi phần đó chuyển sang dùng AI ngoài). `429` khi model đang bận (Ollama) hoặc vượt 12 lần/phút |
| `POST /api/admin/goi/xem-truoc` | Đủ `quan-tri-he-thong`, `ban-giam-doc`, `quan-tri-quy-trinh` | `{ files: [{ name, content }] }` (tối đa 3 MB): `don-vi.csv`, `nhan-vien.csv`, có thể thêm `dinh-muc.csv`, `goi.json`, `mo-ta.txt`, tệp BPMN và DMN | Đọc gói, không ghi gì: lỗi theo từng dòng, cảnh báo, phần nào mới, phần nào cập nhật |
| `POST /api/admin/goi/cai` | Như trên | Như trên | Cài qua các route quản trị có sẵn: `{ ok, done, accounts, message }`. `accounts` có mật khẩu lần đầu của người mới, chỉ trả một lần. `400` khi gói còn lỗi |
| `POST /api/admin/goi/de-xuat` | Như trên | Như trên | AI đọc mô tả, phòng ban, chức vụ và định mức (không gửi họ tên, email), trả `{ processes, notes }`; không ghi gì. Cùng tệp thì trả từ bộ nhớ. `429` khi model đang bận (Ollama) hoặc vượt 6 lần/phút |

## Khung vẽ

Mọi route khung vẽ cần `quan-tri-quy-trinh`; sửa quy trình đã có cần thuộc nhóm quản lý của nó.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/admin/canvas/process/:key` | Nhóm quản lý quy trình | | Sơ đồ của bản đang chạy để mở trên khung vẽ. `403` quy trình của nhóm khác |
| `GET /api/admin/studio` | Quản trị quy trình | | Các bản nháp của tôi. `edited` cho biết bản nháp có nội dung chưa xuất bản |
| `GET /api/admin/studio/:id` | Quản trị sở hữu bản nháp | | JSON nguồn, revision và active |
| `POST /api/admin/studio/preview` | Quản trị quy trình | `{ manifest }` | Kiểm tra gói mà không cài đặt |
| `POST /api/admin/studio` | Quản trị quy trình | `{ manifest? }` | Tạo nháp mới từ mẫu hoặc gói, chưa cấp quyền |
| `POST /api/admin/studio/:id/save` | Quản trị sở hữu bản nháp | `{ source, revision, base? }` | Lưu nếu phiên bản còn khớp, trả 409 khi có xung đột |
| `GET /api/admin/studio/:id/export` | Quản trị sở hữu bản nháp | | application.json cùng các thành phần bắt buộc |
| `POST /api/admin/studio/:id/suggest` | Chủ bản nháp quản lý bản đang dùng | `{ source, revision, base, goal }` | Gợi ý nhãn và trang tiếp theo, giải thích gói và liệt kê lỗi. Không lưu bản nháp. |
| `POST /api/admin/studio/:id/impact` | Chủ bản nháp có quyền quản lý bản đang dùng | `{ source, revision, base?, scope? }` | So sánh với bản đang dùng hoặc mẫu gốc, trả `{ active, blocked, findings, groups, scope }`. Không lưu hay triển khai. Trả 409 nếu bản nháp đã đổi |
| `POST /api/admin/studio/:id/publish` | Chủ bản nháp thuộc nhóm quản lý | `{ revision, base?, scope? }` | Xuất bản `all` (mặc định), `page` hoặc `mobile`. Hai phạm vi sau cần base khớp bản đang dùng. Chỉ impact nhận `auto` để đề xuất phạm vi |
| `GET /api/admin/studio/:id/releases` | Như trên | | Danh sách bản đã xuất, bản hiện tại và mã lần xuất bản đang chờ |
| `POST /api/admin/studio/:id/recover` | Như trên | `{ revision, token }` | Đối chiếu lần triển khai đang chờ và kích hoạt nếu khớp. Không gửi lại |
| `POST /api/admin/studio/:id/cancel` | Như trên | `{ revision, token }` | Hủy lần xuất bản đang chờ, giữ bản hiện tại |
| `POST /api/admin/studio/:id/migration-preview` | Chủ bản nháp quản lý cả hai bản | `{ revision, base, target }` | So sánh việc đang mở ở bản target với bản đang dùng. Chỉ đọc số lượng và bước, không chuyển việc |
| `POST /api/admin/studio/:id/rollback` | Chủ bản nháp quản lý cả hai bản | `{ revision, base, target }` | Chuyển lần ghi danh mới sang bản đã xuất, giữ lại bản nháp và các lần chạy cũ |
| `POST /api/admin/canvas/check` | `quan-tri-quy-trinh` | `{ graph, baseVersion }` | Lỗi và cảnh báo (`findings`), bản đồ dữ liệu. Mã `app-*` là lỗi trang ứng dụng, `record-*` là lỗi liên kết với sổ dữ liệu |
| `POST /api/admin/canvas/deploy` | Nhóm quản lý (hoặc người tạo quy trình mới) | `{ graph, baseVersion }` | Triển khai bản mới. `400` khi khóa dành cho quy trình hệ thống (`Khóa quy trình "<key>" dành cho quy trình hệ thống`), `409` có người vừa triển khai bản khác (kèm `version`) |
| `POST /api/admin/canvas/export` | `quan-tri-quy-trinh` | `{ graph, baseVersion }` | Gói `.zip` BPMN và DMN |
| `POST /api/admin/canvas/try` | `quan-tri-quy-trinh` | Sơ đồ và giá trị thử, `inspect: true` để xem từng bước. Phát lại dùng `{ graph, baseVersion, id, index, mode, port? }` | Mô phỏng, không gọi plugin. Chỉ dữ liệu mẫu được phát lại với `step` hoặc `continue` |
| `POST /api/admin/canvas/test-plugin` | Quản trị có quyền thử kết nối, được quản lý luồng | `{ graph, baseVersion, id, index, confirm: true }` | Gửi một lần đến kết nối thử do máy chủ cấu hình, chỉ nhận dữ liệu mẫu của bước đã chọn |
| `GET /api/registers` | Đăng nhập | — | Các sổ được phép mở |
| `POST /api/registers` | Quản trị quy trình | `{ name, fields, parent }` | Tạo sổ riêng, có thể liên kết sổ cùng chủ |
| `GET /api/registers/:id` | Chủ sổ hoặc nhóm được cấp quyền | — | Cột, dòng và mã liên kết được phép xem |
| `POST /api/registers/:id` | Nhóm được sửa hoặc chủ sổ | `{ revision, action, ... }` | preview, insert, edit. Chỉ chủ sổ được share và confirm. Sổ từ Hub hỗ trợ upgrade với template và choices, detach và restore-template cho chủ sổ |
| `POST /api/registers/:id` | Người được sửa gửi yêu cầu, chủ sổ xét duyệt | `{ revision, action, id, column, reason, confirm: true }` | Cột `lifecycle` hỗ trợ `request-retirement`, `approve-retirement`, `decline-retirement`. Duyệt xong không thể đổi lại trạng thái |
| `POST /api/registers/:id/match` | Người được gửi quy trình đang được phép ghi vào sổ | `{ processId, code, fields }`, `code` không được trống | Tối đa 5 dòng có mã hoặc nội dung gần giống: `[{ code, fields }]`. `fields` theo mã trường của biểu mẫu tạo mới, chỉ gồm giá trị người hỏi đã nhập mà dòng đó cũng có, không cho biết nội dung khác của dòng. Tối đa 30 lần mỗi phút mỗi người |
| `GET /api/registers/:id/rows/:row/cases` | Người xem được sổ | — | 20 hồ sơ mới nhất của dòng: `{ cases, more }`. Hồ sơ người đó chưa được xem chỉ có ngày bắt đầu; tiêu đề theo quy tắc đọc |
| `GET /api/registers/:id/workflows` | Chủ sổ | — | Các quy trình được ghi vào sổ, cột được ghi và ngày cho phép |
| `DELETE /api/registers/:id/workflows/:key` | Chủ sổ | — | Ngừng cho phép: không gửi được hồ sơ mới, hồ sơ đang mở vẫn tiếp tục. Chủ sổ xuất bản lại là cho phép lại |
| `GET /api/registers/:id/inspection` | Chủ sổ | — | Cấu hình và phiên bản lịch kiểm tra |
| `POST /api/registers/:id/inspection` | Chủ sổ | `{ version, config }` | Cột nhóm, cột ngày, lịch và các kết nối được cấp quyền. Đặt config bằng null để tắt |
| `POST /api/registers/:id/inspection/resolve` | Chủ sổ | `{ version, revision, item, day, action }` | Thử lại một dòng chưa khớp nhóm (retry) hoặc bỏ qua kỳ hiện tại (skip) |
| `POST /api/registers/:id/inspection/:origin` | Người có quyền sửa | `{ day, occurrence }` | manual, api hoặc webhook. Hai nguồn sau phải đúng mã ứng dụng đã cấp quyền |
| `POST /api/plugin/registers/:id/inspection` | Tiện ích được cấp quyền | `{ day, occurrence }` | Chỉ phiên bản đang bật và khớp cấu hình |
| `GET /api/registers/notices` | Nhóm phụ trách được phép mở sổ | — | Tối đa 100 thiết bị đến hạn, không kèm ghi chú |
| `POST /api/admin/canvas/try-batch` | `quan-tri-quy-trinh` | Sơ đồ và 1-12 bộ giá trị thử | Đường đi của từng bộ giá trị thử, không đọc hồ sơ nào |
| `POST /api/admin/canvas/import` | `quan-tri-quy-trinh` | Gói tệp BPMN và DMN (tối đa 3 MB) | Sơ đồ đọc từ gói và các tham chiếu chưa khớp với tổ chức |
| `POST /api/admin/canvas/nhap` | `quan-tri-quy-trinh` | `{ nhap?, phan, noiDung }` | Gửi phần 1-3 của bản nháp quy trình mới (soạn từng phần bằng mã sửa của trợ lý trong ứng dụng); đủ ba phần thì trả thêm kết quả kiểm tra. `404` bản nháp của người khác |
| `GET /api/admin/canvas/nhap` | `quan-tri-quy-trinh` | Không có | Các bản nháp của chính mình, mới nhất trước |
| `GET /api/admin/canvas/nhap/:id` | `quan-tri-quy-trinh` | Không có | `{ spec, notes, aiCriteria, ghi }` của một bản nháp để mở trên khung vẽ |
| `DELETE /api/admin/canvas/nhap/:id` | `quan-tri-quy-trinh` | Không có | Xóa bản nháp |
| `GET /api/admin/canvas/templates` | `quan-tri-quy-trinh` | Không có | Danh sách quy trình mẫu: mã, tên, mô tả |
| `GET /api/admin/canvas/templates/:id` | `quan-tri-quy-trinh` | Không có | Sơ đồ của một quy trình mẫu, chưa có mã quy trình |
| `POST /api/admin/canvas/remap` | `quan-tri-quy-trinh` | `{ graph, mapping }` | Sơ đồ sau khi thay các tham chiếu chưa khớp |
| `POST /api/admin/canvas/from-spec` | `quan-tri-quy-trinh` | `{ spec, notes, aiCriteria, ghi? }` | Sơ đồ dựng từ đặc tả (kết quả của trợ lý gợi ý); mỗi khối ghi dữ liệu trong `ghi` (tối đa 3) được vẽ ngay trước kết quả được duyệt. `400` `ghi` không hợp lệ |
| `GET /api/admin/canvas-readiness` | `quan-tri-quy-trinh` | | Tổ chức đã đủ đơn vị, trưởng đơn vị, người dùng, vai trò có người giữ chưa |

## Plugin

Hợp đồng cho người viết plugin: [`docs/schema/plugin-api.openapi.yaml`](schema/plugin-api.openapi.yaml) (OpenAPI 3.1) và [Viết một plugin](guides/VIET_PLUGIN.md). Token có `azp` bắt đầu bằng `plugin-` chỉ được nhận ở `/api/plugin/*` và các route đó chỉ nhận loại token này (của plugin đang cài và đang bật); mọi route `/api` khác trả `403` cho token plugin. Mỗi route plugin tối đa 120 lượt/phút theo plugin, thân tối đa 256 KB.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `POST /api/admin/plugins/preview` | `quan-tri-he-thong` | `{ manifest }` | `{ manifest, problems, warnings, upgrade }`; `upgrade` là `{ from, major }` khi `id` đã cài (`major` true khi đổi phiên bản lớn). Không ghi gì |
| `POST /api/admin/plugins` | `quan-tri-he-thong` | `{ manifest, replaceSource? }` | Cài hoặc nâng cấp: `{ plugin, clientId, secret }`; `secret` chỉ hiện ở lần cài đầu, là `null` kèm `message` khi client Keycloak đã có sẵn (dùng `/secret`). Thêm `replaceContainer: true` khi cài đè lên plugin đã bị tắt vì thu hồi: plugin vẫn tắt, người cài phải thay container cũ rồi bật tay. `400` kèm `problems`; `400` mã `NGUON_KHAC` khi plugin đã cài từ nguồn khác (gửi lại kèm `replaceSource: true` để thay nguồn); `409` khi bản này cũ hơn bản đang dùng; `409` kèm `usedBy` khi còn quy trình dùng phiên bản lớn cũ, hoặc client `plugin-<id>` đã có mà chưa khóa chặt |
| `POST /api/admin/plugins/:id/enable` | `quan-tri-he-thong` | | `{ plugin, usedBy }`. `404` plugin chưa cài |
| `POST /api/admin/plugins/:id/disable` | `quan-tri-he-thong` | | Như trên; `usedBy` là các quy trình đã triển khai đang dùng plugin |
| `POST /api/admin/plugins/:id/secret` | `quan-tri-he-thong` | | Cấp lại secret: `{ clientId, secret }`, chỉ hiện một lần. `404` plugin chưa cài |
| `GET /api/admin/plugins` | `quan-tri-he-thong` | | Các plugin đã cài kèm `usedBy` (quy trình đang dùng), `runs` (20 lần chạy gần nhất) và `revokedRuns` (`{ count, truncated, requestIds, versions }`: các lần chạy đã xong (`done`, không tính lần lỗi hay bị từ chối) bằng phiên bản mà danh mục nguồn đã thu hồi, `requestIds` là mã quy trình trong nhật ký chạy; chỉ đếm 500 lần gần nhất, `truncated: true` khi chạm mức đó. Cài thủ công hoặc qua URL thì đối chiếu với mọi danh mục đáng tin; `count: 0` (không phải `null`) khi danh mục nguồn không còn được cấu hình hoặc tin cậy; `null` khi không đọc được nhật ký hoặc danh mục) |
| `GET /api/admin/plugins/catalog` | `quan-tri-he-thong` | | `{ catalogs: [{ url, name, keyId, generatedAt, fetchedAt, error }], entries }`; mỗi mục có `state` (`chua-cai`, `da-cai`, `co-ban-moi`, `cu-hon`, `nguon-khac`, `bi-thu-hoi`; bản đang cài bị chính danh mục nguồn thu hồi luôn hiện `bi-thu-hoi`, kể cả khi index không còn liệt kê nó hoặc đã hết hạn), `reason`, `installedVersion`, `installedSource`. Làm mới danh mục tối đa 10 phút một lần |
| `POST /api/admin/plugins/catalog/refresh` | `quan-tri-he-thong` | | Làm mới ngay: `{ results, catalogs, entries }` |
| `POST /api/admin/plugins/catalog/import` | `quan-tri-he-thong` | `{ index, signature, manifests }` | Nhập gói ngoại tuyến (tối đa 4 MB), kiểm chữ ký như danh mục trực tuyến: `{ catalog }`. `400` khi chữ ký sai, hết hạn, cũ hơn bản đã lưu hoặc thiếu bản kê khai |
| `POST /api/admin/plugins/catalog/preview` | `quan-tri-he-thong` | `{ id, version, catalog? }` | Như `preview`, kèm `catalog`; `400` khi sha256 không khớp hoặc bản đã bị thu hồi |
| `POST /api/admin/plugins/catalog/install` | `quan-tri-he-thong` | `{ id, version, catalog?, replaceSource? }` | Như `POST /api/admin/plugins` (kể cả `replaceContainer`), nguồn `catalog`, thêm `run` (`{ docker, compose, note }`, không chứa secret) |
| `POST /api/admin/plugins/url/preview` | `quan-tri-he-thong` | `{ url }` | Như `preview` cho bản kê khai ở một địa chỉ, `warnings` nhắc plugin chưa ký |
| `POST /api/admin/plugins/url/install` | `quan-tri-he-thong` | `{ url, confirmUnsigned: true, replaceSource? }` | Cài như trên, nguồn `url`; `400` khi thiếu `confirmUnsigned` |
| `DELETE /api/admin/plugins/:id` | `quan-tri-he-thong` | | Gỡ cài đặt: xóa client Keycloak `plugin-<id>`, ẩn plugin, giữ lịch sử chạy. `409` kèm `usedBy` khi plugin còn bật hoặc quy trình còn dùng; `502` khi Keycloak không xóa được (plugin giữ nguyên) |
| `POST /api/plugin/jobs/acquire` | Plugin (token `plugin-<id>`) | | `{ jobs: [{ jobId, config, inputs }] }`, tối đa một việc, khóa 5 phút. Chỉ có `config` và `inputs` đã khai. `403` plugin chưa cài hoặc đang tắt, `429` |
| `POST /api/plugin/jobs/:jobId/complete` | Plugin | `{ port, writes }` | `{ ok: true }`. `400` kết quả không khớp bản kê khai (việc bị báo lỗi, ghi lần chạy `rejected`), `403` việc không thuộc plugin, `404`, `413`, `429` |
| `POST /api/plugin/jobs/:jobId/fail` | Plugin | `{ message }` (1 đến 500 ký tự) | `{ ok: true }`; việc được thử lại sau 1 phút cho tới khi hết lượt. `400`, `403`, `404`, `413`, `429` |

## Tổ chức

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/me` | Người đăng nhập | | `{ username, roles }` |
| `GET /api/me/passkey` | Người đăng nhập (chỉ đọc của chính mình) | | `{ registered: boolean }`: người này đã đăng ký passkey (thông tin xác thực loại `webauthn-passwordless` trong Keycloak) chưa. Giao diện hỏi trước khi xác thực lại, vì Keycloak không mời đăng ký khi thiếu passkey. `503 Chưa kiểm tra được passkey` khi Keycloak không đọc được |
| `GET /api/roles` | Người đăng nhập | | Vai trò: `ma`, `ten`, `phong_ban` (vai trò có `phong_ban` là nhóm duyệt) |
| `GET /api/config` | Người đăng nhập | | Tên tổ chức, từ ngữ, tùy chọn in quốc hiệu |
| `PUT /api/admin/config` | `ban-giam-doc` | `{ orgName, terms, printNationalHeader }` | Cấu hình sau khi lưu. `400` giá trị không hợp lệ, `403` |
| `GET /api/units` | `quan-tri-he-thong` | | Đơn vị: tên, vai trò trưởng đơn vị, người duyệt, số người |
| `POST /api/units` | `quan-tri-he-thong` | `{ ten, approvers, ma? }` | Đơn vị mới; tự tạo vai trò trưởng đơn vị `truong-<mã>` |
| `PUT /api/units/:ma` | `quan-tri-he-thong` | `{ ten, approvers }` | Đơn vị sau khi sửa |
| `GET /api/role-admin` | `quan-tri-he-thong` | | Vai trò, tên hiển thị, người giữ |
| `POST /api/role-admin` | `quan-tri-he-thong` | `{ ten, phong_ban }` | Vai trò mới (Keycloak và bảng `vai_tro`); `phong_ban` khác rỗng là nhóm duyệt |
| `PUT /api/role-admin/:ma` | `quan-tri-he-thong` | `{ ten, phong_ban }` | Vai trò sau khi sửa |
| `GET /api/users` | `quan-tri-he-thong` | `?q=&page=` | Tài khoản, vai trò, trạng thái |
| `POST /api/users` | `quan-tri-he-thong` | Tài khoản, họ tên, email, vai trò, đơn vị, chức danh | Tài khoản mới (Keycloak và danh bạ cán bộ) |
| `PUT /api/users/:id` | `quan-tri-he-thong` | Họ tên, email, vai trò, đơn vị, chức danh | Tài khoản sau khi sửa. `400` tự bỏ vai trò quản trị của chính mình |
| `POST /api/users/:id/enabled` | `quan-tri-he-thong` | `{ enabled, force? }` | Khóa hoặc mở tài khoản. Khóa người đang là người duyệt của đơn vị hoặc còn việc mở: `409 { code: 'DANG_DUYET', message, units: [{ id, name }], openTasks }` và không đổi gì (`openTasks` là `null` khi chưa đếm được; `openTasksMore: true` khi đếm chạm mức 100 của một truy vấn, tức là còn nhiều hơn); gửi lại với `force: true` để khóa luôn. Mở khóa không kiểm tra. `400` tự khóa mình |
| `POST /api/users/:id/password` | `quan-tri-he-thong` | `{ password }` | Đặt lại mật khẩu (không ghi mật khẩu vào nhật ký) |

Các route tổ chức kiểm dữ liệu vào bằng JSON Schema: sai dạng trả `400`.

## Theo dõi vận hành

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/overview` | Người đăng nhập; số liệu theo vai trò | `?days=7\|30\|90` | Số liệu kỳ này và kỳ trước, việc nổi bật. `400` kỳ không hợp lệ |
| `GET /api/overview/nguon-goc` | Người đăng nhập; chỉ số liệu có trên trang tổng quan của vai trò mình (định mức: ban giám đốc) | `?days=7\|30\|90&so=<mã số liệu>&quyTrinh=<khóa>&donVi=<mã>` | Một số liệu với nguồn gốc: `{ metric, label, value, unit, rule, period, previous, ratio, limited, computedAt, sources, items, more, check }`; `items` tối đa 50 bản ghi mới nhất, `more` là số còn lại; `check` chỉ có ở `quota.used` (`{ sum, matches }`). `400` kỳ không hợp lệ; `404` không có số liệu này |
| `GET /api/insights/processes` | Người đăng nhập | | Quy trình mình duyệt ở một bước cố định (được xem tab Vướng mắc) |
| `GET /api/operations` | `ban-giam-doc`, nhóm quản lý hoặc nhóm duyệt của quy trình | | Quy trình mình theo dõi được |
| `GET /api/operations/:key` | Như trên | | Bản đồ vận hành: hồ sơ đang ở bước nào, chờ bao lâu. Người quản lý quy trình thấy đủ; với người khác, tiêu đề và đánh giá AI theo quy tắc đọc. `403` |

## Liên thông dữ liệu

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/lien-thong/quyen` | Người đăng nhập | | `{ xem, banDo, quanTri }`: có mở được trang không (cả người được giao tải tệp), có xem được bản đồ không, có đăng ký mọi nguồn được không |
| `GET /api/lien-thong/ban-do` | `quan-tri-he-thong`, `quan-tri-quy-trinh`, `ban-giam-doc`, trưởng một đơn vị | | `{ sources, links, open, state }`: số bản ghi và số đã liên kết mỗi nguồn, số thực thể hai nguồn cùng nói tới, việc đang chờ (kèm `unitName`; dữ liệu lệch chưa có nguồn gốc có `unit` rỗng; `title` của việc `gop` và `xung-dot` cố định theo loại, việc `nguon` giữ tên và phòng của nguồn; mỗi việc có `phieu: { id, ma, trangThai, quaHan } | null`, phiếu mới nhất của chỗ lệch; `taoLuc`; `nguoiXuLy` là nhãn người xử lý; `viecId` chỉ có khi người gọi làm được việc đó trong Hộp việc). Không có giá trị nào. `403` |
| `GET /api/ban-tin` | Người đăng nhập | `?gon=1` | `{ level, items, the, summary, syncedAt, syncError }`: những điều cần chú ý hôm nay. `ban-giam-doc` thấy mọi mục; trưởng một đơn vị thấy mục của đơn vị mình; `quan-tri-he-thong` thấy mục dành cho quản trị (`forAdmin`); người khác nhận danh sách rỗng. Mỗi mục `{ key, code, level, units, leadersOnly, forAdmin?, text, path, link }`, `code` là `sharedContact` (chỉ `ban-giam-doc`, chỉ đuôi số), `dataConflict`, `budgetRunOut`, `warrantySoon`, `overdue`, `staleFile`, `fileUnregistered`, `phieuGuiLoi` (phiếu thay đổi dữ liệu gửi lỗi, cho quản trị), `phieuQuaHan` (phiếu quá 7 ngày chưa khớp, cho đơn vị chủ nguồn), `phieuTuChoi` (phòng giữ giá trị của mình, cho đơn vị gốc trong 7 ngày), `phieuKhongApDung` (phần mềm phòng ban từ chối phiếu từ hồ sơ, cho đơn vị chủ nguồn trong 7 ngày). `summary` do AI viết và đã kiểm tra số, hoặc câu cố định Mục Ban Giám đốc đã đánh dấu đã kiểm tra không còn hiện. `the`: mỗi mục thành một thẻ `{ key, code, muc, so, nhanSo, ketLuan, nut, canCu, chiTiet }`, `muc` là `ok`, `luu-y`, `chan`; `ketLuan` tối đa 12 từ; `nut` là các nút `{ ma, nhan, link?, cau? }` với `ma` là `nhac`, `giao-tam` (chỉ `ban-giam-doc`), `da-kiem-tra`, `hoi`, `xem`. `gon=1`: không gọi AI, `summary` là `null` |
| `POST /api/ban-tin/nhac` | Người thấy mục trong bản tin của mình; giới hạn 20 lượt mỗi phút | `{ key }` | `{ daGui, trangThai, soHoSo, daNhacTruocDo, kenh, nguoiNhan: [{ username, ten, soHoSo }], daNhac, thongBao }`: xếp tối đa một tin nhắn riêng trên Mattermost (`chat_outbox`) mỗi ngày cho từng người duyệt có quyền xử lý hồ sơ quá hạn của mục `overdue` (trừ người bấm); nội dung DM chỉ tính và liệt kê các hồ sơ thuộc quyền người đó (tối đa 3 hồ sơ chờ lâu nhất + phần còn lại) kèm liên kết khớp màn hình đích (`Mở hồ sơ` khi 1 hồ sơ, `Mở Hộp việc tại bước này` khi lọc được cả `quy-trinh` và `buoc`, hoặc `Mở Hộp việc`). `soHoSo` là số hồ sơ phân biệt được bao phủ bởi các lời nhắc mới xếp hàng; `trangThai` là `da-xep-hang`, `da-xep-hang-mot-phan`, `da-nhac-hom-nay` hoặc `khong-co-nguoi-nhan`. `404` mục không còn trong bản tin, `409` Chat chưa bật, `422` mục không có hồ sơ đang chờ |
| `GET /api/ban-tin/giao-tam` | `ban-giam-doc` | `?key=` | `{ viec, goiY }`: các hồ sơ đang chờ của mục `overdue` `{ id, tieuDe, soNgay }` và người có thể giao tạm `{ username, ten, ly }`: cán bộ của đơn vị có nhóm trưởng giữ bước đó và người giữ `ban-giam-doc`, trừ người đang giữ nhóm và người bấm. `403`, `404`, `422` |
| `POST /api/ban-tin/giao-tam` | `ban-giam-doc`; giới hạn 20 lượt mỗi phút | `{ key, viec, username, lyDo }` | `{ daGiao }`: thêm `username` làm người duyệt thay của các hồ sơ đã chọn (người đó thấy hồ sơ trong Hộp việc và quyết định thay nhóm), ghi `api.giao_tam`, báo người nhận qua Chat khi Chat bật. `username` phải có trong `goiY`, `lyDo` 3 đến 500 ký tự. `403`, `404`, `422` |
| `POST /api/ban-tin/da-kiem-tra` | `ban-giam-doc`; giới hạn 20 lượt mỗi phút | `{ key, lyDo }` | `{ ok }`: đánh dấu một mục chỉ Ban Giám đốc thấy (ví dụ `sharedContact`) là đã kiểm tra, ghi `api.ban_tin_da_xem`; mục không còn trong bản tin và tin Chat. `403`, `404`, `422` mục không dành riêng cho Ban Giám đốc hoặc thiếu lý do |
| `GET /api/lien-thong/phieu` | Người xem được bản đồ liên thông; trưởng đơn vị chỉ thấy nguồn của đơn vị mình | | `{ nguon: [{ view, nhan, phongBan, donVi, muc, apNgay, coDiaChi, laChu, phieu: [{ id, ma, thaoTac, khoa: { cot, nhan, giaTri }, truong, lyDo, hoSo, trangThai, muc, quaHan, khopBan, khopLuc, loiNhan, guiLoi, nhatKy }] }] }`: phiếu thay đổi dữ liệu theo nguồn (500 phiếu mới nhất), không bao giờ có địa chỉ nhận hay khóa bí mật. `403` |
| `PUT /api/lien-thong/nguon/:view/ap-ngay` | Trưởng đơn vị sở hữu nguồn | `{ apNgay }` | `{ view, apNgay }`: phiếu từ hồ sơ đã duyệt được áp ngay hay chờ xác nhận từng phiếu (phiếu từ dữ liệu lệch luôn chờ). `400` tên nguồn sai; `403` |
| `PUT /api/admin/lien-thong/nguon/:view/dich` | `quan-tri-he-thong` | `{ diaChi, khoaBiMat }`; `diaChi` rỗng để tắt | `{ view, coDiaChi }`: địa chỉ nhận thay đổi (mức 3) và khóa ký `X-PlacetFlow-Signature`. `400` không HTTPS (HTTP chỉ khi `WEBHOOK_ALLOW_HTTP=true`), khóa không đủ 16–200 ký tự, nguồn tải tệp; `403`; `404` |
| `GET /api/admin/lien-thong/nguon` | `quan-tri-he-thong` | | `{ sources, candidates, units, links, concepts, tuDien }`: `tuDien` là `null` khi không dựng được (lỗi chỉ ghi nhật ký, danh sách vẫn trả), còn lại `{ khaiNiem: [{ ma, nhan, loai, loaiNhan, goc: [{ view, nhan, donVi }], nguon: [{ view, nhan, cot, nhanCot, donVi, trangThai, docLuc }], quyTrinh: [{ key, ten }], canhBao }], nganSach: [{ donVi, tenDonVi, soGhi, doThi, khop }] \| null, dongBoLuc }`: mỗi khái niệm một dòng; `canhBao` gồm `chua-co-goc` hay `nhieu-goc` (chỉ khái niệm mà các nguồn phải khớp nhau); `nganSach` so ngân sách đã dùng theo sổ ghi (`soGhi`) với theo đồ thị (`doThi`) từng đơn vị; `dongBoLuc` là lần đồng bộ đồ thị gần nhất, `null` khi đồ thị chưa đồng bộ lần nào hoặc không đọc được trạng thái. Còn: `links` là các nguồn từ link CSV (`slug, view, ten, phong_ban, url, coToken, docLuc, soDong, loi, loiLuc`; không bao giờ có token); nguồn đã đăng ký với trạng thái và ý kiến trả lại gần nhất, các view của danh mục chưa hoạt động (đăng ký đang chờ hoặc bị trả lại vẫn là ứng viên, để quản trị viên sửa và gửi lại), đơn vị (có trưởng hay chưa), nghĩa cột theo loại thực thể. `403` |
| `POST /api/admin/lien-thong/goi-y` | `quan-tri-he-thong`; trưởng phòng với nguồn tệp của phòng mình; giới hạn 10 lượt mỗi phút như các lời gọi AI khác | `{ view }` | Đề xuất `{ thuc_the, khoa, khai_niem, don_vi, ly_do, nguon, shapes }`, không lưu gì. `400` tên nguồn sai, `403`, `404` không có trong danh mục, `429` quá giới hạn lượt |
| `POST /api/admin/lien-thong/nguon` | `quan-tri-he-thong`; trưởng phòng với nguồn tệp của phòng mình (đơn vị sở hữu luôn là phòng đó) | `{ view, thuc_the, khoa, khai_niem, goc, don_vi, nguon?, ly_do? }` | `{ id, view, state: 'cho-xac-nhan' }` và mở việc xác nhận cho trưởng đơn vị sở hữu. `400` cột hay nghĩa không hợp lệ, cột khóa mang nghĩa số điện thoại, email hay số tài khoản, đơn vị không có trưởng; `403`; `404` không có trong danh mục; `409` nguồn đang hoạt động |
| `POST /api/admin/lien-thong/csv` | `quan-tri-he-thong` | `{ ten, phong_ban, url, token? }` | `{ slug, view, rows }`: đọc link ngay, tạo view `ngoai_<slug>` trong danh mục; đọc lỗi thì không lưu gì. `400` link không phải HTTPS, trỏ vào mạng nội bộ, chuyển hướng, quá 10 giây, quá 2 MB, 5.000 dòng hay 40 cột, không phải UTF-8; `403`; `409` đã có nguồn cùng tên |
| `POST /api/admin/lien-thong/csv/:slug/lam-moi` | `quan-tri-he-thong` | | `{ slug, rows, error }`: đọc lại; lỗi thì `rows: null`, giữ dữ liệu cũ và ghi lỗi. `403`, `404` |
| `GET /api/lien-thong/cua-toi` | Người đăng nhập | | `{ nguon: [{ slug, view, ten, phongBan, donVi, phuTrach, docLuc, soDong, dangKy, laTruong, banGanDay, columns }], donVi: [{ code, name }], nhanSu: [{ ma, ten, donVi }], concepts }`: `donVi` là các đơn vị người xem được thêm nguồn, `nhanSu` là nhân viên của các đơn vị đó (để giao người tải bản mới); `concepts` là các nghĩa cột theo loại, như form đăng ký dùng: các nguồn dạng tệp người xem trả lời cho (trưởng phòng sở hữu, người phụ trách; quản trị hệ thống thấy hết). `dangKy`: `chua-dang-ky`, `cho-xac-nhan`, `hoat-dong`; `banGanDay`: 5 lần tải gần nhất `{ so, tai_boi, tai_luc, so_dong, them, bot, sua }` |
| `POST /api/lien-thong/tep/xem-truoc` | Trưởng một đơn vị hoặc `quan-tri-he-thong` (nguồn mới); người trả lời cho nguồn đó (bản mới) | `{ slug?, csv }`, tối đa 3 MB | `{ columns, mau, soDong, khacBiet, cotDoi, problems }`: không lưu gì. `mau` là 5 dòng đầu; `khacBiet` `{ them, bot, sua }` so với bản đang dùng (theo cột khóa khi nguồn đã đăng ký); `cotDoi` `{ them, thieu }` khi các cột khác bản trước; `problems` là các câu lỗi chặn (cột khóa trống hoặc trùng, mã số thuế sai dạng, cột khác bản trước của nguồn đã đăng ký). `400` tệp rỗng, không phải UTF-8, quá 5.000 dòng hay 40 cột; `403` |
| `POST /api/lien-thong/tep` | Như trên; bản mới còn cho người phụ trách nguồn | `{ ten, don_vi, csv }` (nguồn mới) hoặc `{ slug, csv }` (bản mới) | `{ slug, view, rows, so, khacBiet }`: nạp tệp thành view `ngoai_<slug>` (nguồn mới vào danh mục, chờ đăng ký) và ghi phiên bản `so`. `400` tệp có lỗi (câu lỗi đầu và số lỗi còn lại), quá 2 MB, thiếu tên hay phòng; `403`; `404` không có nguồn tệp này; `409` đã có nguồn cùng tên |
| `PUT /api/lien-thong/tep/:slug/phu-trach` | Trưởng phòng sở hữu hoặc `quan-tri-he-thong` | `{ username }` | `{ slug, phuTrach }`. `400` người đó không thuộc phòng sở hữu; `403`; `404` |
| `GET /api/lien-thong/tep/:slug/mau` | Người trả lời cho nguồn | | Tệp CSV (UTF-8 có BOM) chỉ có dòng tiêu đề của bản đang dùng, để điền rồi tải lên. `400` tên sai; `403` |
| `PATCH /api/admin/lien-thong/nguon/:view` | `quan-tri-he-thong` | `{ goc }` | `{ view, goc }`, không cần xác nhận lại. `400`, `403`, `409` nguồn chưa hoạt động hoặc `goc` ngoài các nghĩa đã gán |
| `DELETE /api/admin/lien-thong/nguon/:view` | `quan-tri-he-thong` | | `{ view, removed: true }`: bỏ nguồn, các liên kết, đề xuất và việc đang mở của nó. `403`, `404` chưa đăng ký |
| `GET /api/tasks/:id/lien-thong` | Người được giao hoặc thuộc nhóm của việc | | Nội dung cần xác nhận theo loại: bảng nghĩa cột và dạng dữ liệu (`nguon`), hồ sơ và các ứng viên kèm lý do (`gop`), giá trị của từng phòng và nguồn gốc (`xung-dot`), phiếu thay đổi dữ liệu cần đồng ý hay áp dụng (`phieu`: `{ title, buoc, phieu, laChu, apNgay, id, loai, state }`). `403`, `404` việc của quy trình khác |

## Quy chế

Quy chế nội bộ tách thành các Điều, nối với dòng luật và bước duyệt. `quan-tri-quy-trinh` và `ban-giam-doc` được xem; chỉ `quan-tri-quy-trinh` được ghi; nối tới quy trình phải thuộc nhóm quản lý quy trình đó (`403 Quy trình này do nhóm khác quản lý`). Người khác nhận `403 Bạn không được xem quy chế`.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/quy-che` | `quan-tri-quy-trinh`, `ban-giam-doc` | | `{ items: [{ ma, ten, phienBan, soDieu, chuaThucThi, at }] }`: `chuaThucThi` là số Điều của bản mới nhất chưa có liên kết đã xác nhận |
| `POST /api/quy-che` | `quan-tri-quy-trinh` | `{ ten, ma?, text? \| fileKey? }`: đúng một trong `text` (tối đa 200 000 ký tự) và `fileKey` | `{ ma, phienBan, moi, soSanh: [{ ref, status, truoc, sau }] \| null }`. `400 Thiếu hoặc sai thông tin`, `400 Không tìm thấy Điều nào trong văn bản`, `400` kèm lý do không đọc được tệp, `503 Đang bận đọc tệp, hãy thử lại sau ít phút` |
| `GET /api/quy-che/ung-vien` | `quan-tri-quy-trinh` quản lý quy trình | `?quyTrinh=<khóa>` | `{ items: [{ id, loai, quyTrinh, dich, label, text }] }`: dòng luật và bước duyệt để nối tay. `404 Không tìm thấy quy trình` |
| `GET /api/quy-che/:ma` | Như `GET /api/quy-che`; người quản trị chỉ thấy liên kết của quy trình mình quản lý | `?phienBan=<n>` | `{ ma, ten, phienBan, phienBans, dieu: [{ ref, tieuDe, noiDung, lienKet: [{ loai, quyTrinh, quyTrinhTen, dich, nhan, trangThai, nguon, lyDo, tinhTrang }], moPhong }], chuaThucThi: [ref] }`: `moPhong` khi Điều của bản mới nhất nối (đã xác nhận) với dòng luật so số tiền với ngưỡng trưởng phòng hoặc định mức còn lại. `404 Không tìm thấy quy chế này` |
| `GET /api/quy-che/:ma/so-sanh` | Như trên | `?tu=<n>` (mặc định: bản liền trước) | `{ tu, den, dieu: [{ ref, status, tieuDe, anhHuong: [{ key, name, dangChay }] }] }`: quy trình bị ảnh hưởng và số đề nghị đang chạy. `400` |
| `POST /api/quy-che/:ma/de-xuat` | `quan-tri-quy-trinh`; giới hạn 10 lượt một phút | `{ ref }` | `{ lienKet: [...] }`: đề xuất lưu với `nguon` `ai` hoặc `tu-khoa`, không ghi đè liên kết đã chốt |
| `POST /api/quy-che/:ma/lien-ket` | `quan-tri-quy-trinh` quản lý quy trình | `{ ref, loai: luat\|buoc, quyTrinh, dich, trangThai: dong-y\|tu-choi }` | `{ lienKet: [...] }`: các liên kết của Điều đó. `400`, `403` |
| `GET /api/quy-che/:ma/mo-phong` | Như `GET /api/quy-che/:ma` | `?ref=<Điều>` | `{ ref, nam, phienBan, levers: [nguong\|hanMuc], goiY: { cu, moi, tuPhienBan } \| null, donVi: [{ donVi, ten, nguong, hanMuc, goiY }] }`: giá trị hiện tại của từng đơn vị năm nay; `goiY` là số tiền đổi giữa bản trước và bản mới nhất của Điều. `400 Điều này chưa nối với dòng luật nào mô phỏng được` |
| `POST /api/quy-che/:ma/mo-phong` | Như trên; mỗi người một lần chạy cùng lúc | `{ ref, thayDoi: [{ donVi, nguong?, hanMuc? }] }`: tối đa 50 đơn vị, số nguyên 0 đến 10^13 | Chỉ đọc. Chạy bảng luật đang triển khai hai lần (giá trị hiện tại, giá trị mới) cho mỗi đề nghị từ đầu năm: `{ ref, nam, soDeNghi, doiCap, len, ve, tien, vuotDinhMuc, theoThang: [{ thang, len, ve }], danhSach: [{ key, ngay, donVi, noiDung, soTien, tu, den, lyDo }] }` (tối đa 200 dòng). `400`, `422 Quá nhiều đề nghị để mô phỏng` (trên 2 000), `429` khi lần trước chưa xong, `502` khi một lời gọi bảng luật lỗi |

## Hỏi đáp

Mọi lần đọc đồ thị ở đây chạy bằng token của người hỏi, nên chỉ thấy những gì người đó được xem. Lỗi nền tảng: `502 Chưa tra cứu được đồ thị, hãy thử lại sau`.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/hoi-dap/quyen` | Người đăng nhập | | `{ xem }`: đồ thị có quy trình chi tiền để hỏi đáp không; lỗi đọc thì `{ xem: false }` |
| `POST /api/tro-ly` | Người đăng nhập; mỗi người 5 câu hỏi AI một phút, tối đa 2 câu chạy cùng lúc và 20 câu chờ | `{ cauHoi }`: câu hỏi từ 3 đến 500 ký tự, hoặc lệnh `/hoi <câu hỏi>`, `/tro-giup` | `{ answer: { text, by: 'ai' \| 'mau' }, citations: [{ key, kind, kindLabel, label, line, open }], steps: [{ tool, label, count }], search: 'semantic' \| 'keyword' \| null, cach: 'luat' \| 'ai' \| 'dung-san', rieng, aiNgoai? }`: trợ lý trả lời bằng quyền của người hỏi và ghi một dòng nhật ký; `aiNgoai: true` khi lần trả lời dùng AI ngoài; lệnh luật không qua hàng đợi. `400`, `429` (hỏi quá nhanh, kèm số giây chờ), `502`, `503` (hàng đợi đầy) |
| `GET /api/tro-ly/suy-luan` | Như trên | `?cau=` | Luồng `text/event-stream` của cùng câu hỏi: mỗi bước một sự kiện `buoc` `{ ma, loai, trangThai, nhan, chiTiet?, nut? }` (`loai` là `hieu`, tên công cụ, `viet` hoặc `de-nghi`) (`trangThai` là `dang`, `xong` hoặc `loi`; `nut` là các nút đồ thị bước đó đọc `{ key, kind, nhan }`), rồi `ket-qua` là câu trả lời như `POST /api/tro-ly` cộng `deNghi`, hoặc `loi` `{ message }`. Câu định chi tiền (`chi` khác null) luôn đọc ngân sách của đơn vị, các lần chi cùng loại đã duyệt và lý do hay bị trả; `chi.goiY` là chip ngân sách, giá, thẩm quyền, lý do. `deNghi` `{ requestId, processId, key, name, values, conThieu, buocDuyet, dieu, boi, aiNgoai? }` là bản nháp đề nghị trong các quy trình người hỏi được gửi, chưa gửi đi (`requestId` đi kèm khi gửi bản nháp đó qua `POST /api/requests`; mỗi lần sửa bản nháp có mã mới); `null` khi không phải câu định chi hoặc không có quy trình phù hợp. Câu ngắn hoặc dài quá: `400` trước khi mở luồng. Với `&trang=hop-viec`, `trang=ho-so&id=` hoặc `trang=tong-quan`, câu nhờ làm việc (duyệt nhanh nhóm hồ sơ, trả lại hoặc từ chối hồ sơ đang mở, xếp việc, nhắc, giao tạm) không qua Hỏi đáp: một bước `lam-giup` rồi `ket-qua` có `cach: 'lam-giup'` và `hanhDong` `{ viec, tieuDe, muc, boQua, tong?, xacNhan, phu?, mau?, troLy }`, là thẻ để người hỏi xem lại. Không có gì chạy cho tới khi người hỏi xác nhận; `xacNhan` nêu route có sẵn mà nút xác nhận gọi (`url`, `body`, `cach` là `mot-lan`, `tung-dong`, `dien` hoặc `sap-xep`) |
| `GET /api/tro-ly/goi-y-viec` | Như trên | `?trang=hop-viec` | `{ cau, nhan }` khi có từ 2 hồ sơ duyệt nhanh được, ngược lại `{}` |
| `GET /api/tro-ly/nhat-ky/quyen` | Người đăng nhập | | `{ xem }`: người này đọc được nhật ký trợ lý không (Ban Giám đốc, quản trị hệ thống, trưởng đơn vị); lỗi đọc thì `{ xem: false }` |
| `GET /api/tro-ly/nhat-ky` | Ban Giám đốc, quản trị hệ thống, trưởng đơn vị | query `donVi` (mã), `kenh` (`web` \| `rieng` \| `kenh` \| `lenh` \| `mcp`), `ketQua` | `{ items: [{ id, at, username, ho_ten, don_vi, kenh, kenh_ten, lenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms }], thongKe: { tong, theoLuat, trungViMs, p95Ms, chuaTraLoi } }`: 100 dòng mới nhất theo quyền (trưởng đơn vị: câu hỏi của đơn vị mình, `tra_loi` rỗng); số liệu 7 ngày. `400`, `403` |
| `GET /api/hoi-dap/nut/:key` | Người đăng nhập | khóa tối đa 300 ký tự | `{ key, kind, kindLabel, label, facts: [{ name, value }], links: [{ edge, edgeLabel, key, kind, kindLabel, label }] }`: thẻ của một nút được trích dẫn. `404 Không có dữ liệu này hoặc bạn không được xem`, `502` |
| `GET /api/hop-den` | Người đăng nhập; chỉ thấy bản ghi của mình, `ban-giam-doc` thấy hết, `quan-tri-quy-trinh` thấy của quy trình mình quản lý | `?cursor=<seq>` | `{ items: [{ seq, at, processInstanceId, process, title, decision, by: { username, name }, level }], next }`: hộp đen quyết định, mới nhất trước, 30 dòng một trang; người không được xem nhận danh sách rỗng. `400` |
| `GET /api/hop-den/theo-goi-y` | Như trên | | `{ coGoiY, theo }`: trong các bản ghi người xem đọc được, số quyết định có gợi ý của trợ lý (`body.impact.goiY`, mức `ok`, `luu-y` hoặc `chan`) và số lần người duyệt làm theo: duyệt khi gợi ý `ok`/`luu-y`, trả lại hoặc từ chối khi gợi ý `chan`. Bản ghi trước khi có gợi ý hoặc gợi ý `chua-kiem-tra` không được đếm |
| `GET /api/hop-den/cho` | `ban-giam-doc`, `quan-tri-he-thong` (xem hết), `quan-tri-quy-trinh` (chỉ quy trình mình quản lý hoặc quyết định của mình) | | `{ pending, reconciling, total, oldestAt, oldestAgeMs, lastRecoveredAt, items }`: danh sách bản ghi niêm phong Hộp đen đang chờ ghi bù/đối chiếu sau sự cố mạng hoặc mất phản hồi. `403` |
| `GET /api/hop-den/:seq` | Như trên | | `{ seq, at, processInstanceId, process, title, decision, by, step, body, qr, check: { bamKhop, soKhop, chuoiKhop, dauSo: { seq, hash } } }`: nội dung đã niêm phong (Tờ căn cứ) và kết quả kiểm. `qr` là ảnh PNG (data URL) của địa chỉ `<PUBLIC_URL>/#/hop-den/<seq>`: quét mở bản ghi trong hệ thống và vẫn cần đăng nhập, không có route công khai. `body.quyChe` là danh sách các Điều quy chế mà quy trình thực thi lúc quyết định, mỗi Điều `{ ma, ten, phienBan, ref, tieuDe, noiDung, bam, mucTieu: [{ loai: luat\|buoc, dich, nhan, buocNay, tinhTrang: ok\|xem-lai\|null }] }` (tối đa 30 Điều, `noiDung` cắt ở 2000 ký tự); `[]` khi quy trình chưa có liên kết nào được xác nhận; `body.quyChe` vắng ở bản ghi niêm phong trước khi có mục này. `body.quyCheLoi: true` (kèm `quyChe: null`) khi không đọc được quy chế lúc quyết định. Danh sách này là các Điều quy trình thực thi, không nói dòng bảng luật nào đã khớp. `404 Không tìm thấy hồ sơ quyết định này` (cả khi không được xem) |
| `GET /api/thay-doi` | `quan-tri-quy-trinh` (quy trình mình quản lý), `ban-giam-doc` (tất cả) | | `{ processes: [{ key, name, phienBan, phienBanCu: [n], dangChay }] }`: quy trình người xem được dùng, không có quy trình hệ thống. `403` |
| `GET /api/thay-doi/:key` | Như trên | `?tu=<n>&den=<n>` (mặc định: bản mới nhất so với bản liền trước) | `{ key, name, truoc, sau, buoc, luat, thayDoiKhac, dangChay, donVi, quyChe: { lienKet, chuaCoDieu }, limited }`: tác động của thay đổi lên bước, dòng luật, hồ sơ đang chạy, đơn vị và điều quy chế. `400 Thiếu hoặc sai thông tin`, `400 Chỉ có một phiên bản, chưa có gì để so`, `403 Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này`, `403 Quy trình này do nhóm khác quản lý`, `404 Không tìm thấy quy trình này`, `404 Không tìm thấy phiên bản này`, `502 Chưa đọc được dữ liệu thay đổi, hãy thử lại sau` |
| `POST /api/thay-doi/:key/nhap` | `quan-tri-quy-trinh` quản lý quy trình (ban giám đốc: `403 Chỉ quản trị quy trình được dùng chức năng này`) | `{ graph, baseVersion }`: bản nháp trên khung vẽ và phiên bản nó dựa vào | Như trên, so với phiên bản mới nhất; `sau: { loai: 'nhap', baseVersion, cu }`. `400 Bản nháp không đọc được`, `400 Bản nháp chưa hoàn chỉnh, hãy kiểm tra trên khung vẽ`, `400 Thiếu hoặc sai thông tin`, `403 Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này`, `403 Quy trình này do nhóm khác quản lý`, `404 Không tìm thấy quy trình này`, `404 Không tìm thấy phiên bản này`, `502` |
| `GET /api/thay-doi/:key/duong-di` | Như `GET /api/thay-doi` | `?phienBan=<n>` (mặc định: mới nhất) | `{ key, name, phienBan, soHoSo, soXong, canh, chuaDi, lapLai, thoiGian, limited }`: đường đi thực tế so với thiết kế, từ lịch sử hoạt động của Flowable (tối đa 10 trang 1000 dòng). `400 Thiếu hoặc sai thông tin`, `403 Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này`, `403 Quy trình này do nhóm khác quản lý`, `404 Không tìm thấy quy trình này`, `404 Không tìm thấy phiên bản này`, `502 Chưa đọc được dữ liệu thay đổi, hãy thử lại sau` |
| `GET /api/theo-ngay` | `ban-giam-doc`, `quan-tri-quy-trinh` (đồ thị đọc theo token của họ; vai khác `403`) | `?ngay=YYYY-MM-DD` | `{ ngay, homNay }`: tổ chức tại ngày đó và hôm nay (`api.ekg_tai_ngay`). `400 Ngày không hợp lệ`; `502` khi nền tảng lỗi |
| `GET /api/ban-sao/khung` | Chỉ `ban-giam-doc` và `quan-tri-quy-trinh` (`403 Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này`); đọc đồ thị bằng token của người dùng nên quyền xem theo từng dòng | `?ngay=YYYY-MM-DD` (không bắt buộc) | `{ ngay, nodes: [{ key, kind, label, an }], edges: [{ src, dst, kind }], limited }`: khung tối đa 150 nút, 2000 cạnh. `400 Thiếu hoặc sai thông tin`, `502 Chưa đọc được bản sao số, hãy thử lại sau` |
| `GET /api/ban-sao/tim` | Như trên | `?q=` (2-100 ký tự), `loai` (một loại nút, không bắt buộc) | `{ items: [{ key, kind, label }] }`: tối đa 20, không phân biệt dấu. `400 Thiếu hoặc sai thông tin`, `502` |
| `GET /api/ban-sao/nut` | Như trên | `?key=` (1-300 ký tự), `ngay` | `{ node: { key, kind, label, props, nguon: { kind, ref }, tu }, links: [{ canh, huong, key, kind, label }], total, limited }`: tối đa 60 liên kết. `400`, `404 Không tìm thấy mục này trong bản sao số` (cả khi không được xem), `502` |
| `GET /api/ban-sao/xuat` | Như trên; giới hạn 6 lần mỗi phút cho mỗi người dùng | `?dang=jsonld\|ngsi`, `ngay` | Tệp `application/ld+json` tải về (`ban-sao-<ngày>.jsonld`, NGSI-LD: `.ngsi.jsonld`): tối đa 5000 nút, 20000 cạnh, dữ liệu cá nhân được ẩn danh. `400 Thiếu hoặc sai thông tin`, `429`, `502 Chưa đọc được bản sao số, hãy thử lại sau` |
| `GET /api/ban-sao/truc-tiep` | Như trên | | Luồng `text/event-stream`: `chao { version, syncedAt }`, rồi `gui`, `quyet-dinh`, `dong-bo`; `: ping` mỗi 15 giây; đóng sau 15 phút hoặc khi token hết hạn. `403`, `503 Màn hình trực tiếp đang có quá nhiều người xem, hãy thử lại sau` |
| `GET /api/thiet-bi` | Chỉ `ban-giam-doc` và `quan-tri-quy-trinh` (`403` như `/api/ban-sao`); đọc bằng token dịch vụ | | `{ coSoLieu, thietBi: [{ id, ten, viTri, donVi, chiSo: [{ chiSo, ten, giaTri, donVi, luc, toiThieu, toiDa, vuot, lichSu: [{ luc, giaTri }], suCo: { mo, pid, tieuDe, taoLuc, loi } \| null }] }] }`: `lichSu` tối đa 60 điểm. `502` khi nền tảng lỗi |
| `GET /api/thiet-bi/truc-tiep` | Như trên | | Luồng `text/event-stream`: `chao {}`, rồi `ot { loai, at }` sau mỗi lô ghi được số liệu; `: ping` mỗi 15 giây; đóng sau 15 phút hoặc khi token hết hạn. `403`, `503 Màn hình trực tiếp đang có quá nhiều người xem, hãy thử lại sau` |
| `POST /ot/chi-so` | Thiết bị hoặc bộ mô phỏng Node-RED, không qua `/api`: header `X-PlacetFlow-Signature: sha256=<hex HMAC-SHA256 của thân với OT_INGEST_SECRET>`; tối đa 120 lần mỗi phút cho mỗi địa chỉ | `{ "chiSo": [{ thietBi, chiSo, giaTri, donVi?, luc }] }` (1-200 số liệu, 64 KB, `luc` trong 24 giờ trước đến 5 phút sau) | `202 { nhan, boQua }` (`boQua`: thiết bị lạ hoặc trùng). `400 Gói số liệu không hợp lệ`, `401 Sai chữ ký`, `404` khi `OT_INGEST_SECRET` trống, `429` |

## Bài học

Gom lý do trả về và yêu cầu bổ sung của một quy trình trong 365 ngày thành bài học (cần ít nhất 3 đề nghị khác nhau). Đồ thị được đọc bằng token dịch vụ, nên mỗi route tự kiểm tra ai được xem. Lỗi nền tảng: `502 Chưa đọc được bài học, hãy thử lại sau`.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/bai-hoc` | `quan-tri-quy-trinh` quản lý quy trình, hoặc nhóm duyệt cố định của quy trình (chỉ xem) | `?quyTrinh=<khóa>` (bỏ trống thì lấy quy trình đầu danh sách) | `{ processes: [{ key, name }], quyTrinh, quanTri, fields: { category, amount } \| null, reasonsTable, items: [{ ma, text, count, requests, tuChoi, boSung, units, categories, first, last, hidden, rule, proposal }] }`; `quanTri` cho biết người dùng được ẩn bài học và đưa vào luật. `403`, `404`, `400`, `502` |
| `POST /api/bai-hoc/an` | như trên | `{ quyTrinh, ma, an }` | `{ item }`: ẩn hoặc hiện bài học với người gửi. `404 Không tìm thấy bài học này`, `400`, `403`, `502` |
| `POST /api/bai-hoc/luat` | như trên | `{ quyTrinh, ma, version, text, category, min }` | `{ item }`: ghi nhận luật đã triển khai bằng khung vẽ, sau khi đọc lại bảng lý do của phiên bản mới nhất. `409 Phiên bản đang chạy chưa có luật này`, `404`, `400`, `403`, `502` |
| `POST /api/bai-hoc/de-xuat` | như trên | `{ quyTrinh, ma }` | `{ deXuat, version }`: một thay đổi biểu mẫu gửi cho bài học, chưa ghi gì. `deXuat` là `{ loai: 'luat', luat, lyDo, boi }` (đề xuất luật của bài học), `{ loai: 'sua_muc', muc, ten, batBuoc, goiY, lyDo, boi }` (một mục đã có: bắt buộc và/hoặc gợi ý) hoặc `{ loai: 'muc_moi', ten, kieu, batBuoc, goiY, lyDo, boi }`; `boi` là `ai` hoặc `luat` (AI không dùng được thì chỉ còn đề xuất luật); `null` khi không có gì để đề xuất. `version` là phiên bản đang chạy để mở bản nháp trên khung vẽ. Lý do của AI có số không thuộc bài học thì được thay bằng câu đếm |
| `GET /api/bai-hoc/canh-bao` | Người được khởi tạo quy trình | `?processId=<id định nghĩa>` | `{ fields, items: [{ text, count, categories }] }` tối đa 10 mục, không có khóa đề nghị, đơn vị, số tiền hay người. `400`, `403`, `502` |

## Cửa MCP

Chỉ có khi `MCP_ENABLED=1`; tắt thì `/mcp` và hai đường dẫn `/.well-known/oauth-protected-resource*` (bảng "Hệ thống và tích hợp") trả `404`. Kiến trúc và đường đi của token: [ARCHITECTURE.md](ARCHITECTURE.md).

- **Điểm vào:** `/mcp`, phương thức `POST` (streamable HTTP, không giữ phiên; `Accept` phải có cả `application/json` và `text/event-stream`). `GET` và `DELETE` trả `405` sau khi kiểm token.
- **Token:** `Authorization: Bearer` của client Keycloak `placetflow-mcp`, có `aud` = `${PUBLIC_URL}/mcp`. Thiếu hoặc sai: `401` kèm `WWW-Authenticate: Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp"` (thêm `error="invalid_token"` khi có gửi token). Token web của `/api` không vào được đây, và token MCP không vào được `/api` hay `/data`.
- **Giới hạn:** 60 yêu cầu mỗi phút cho mỗi người (tính cả `initialize` và `tools/list`); vượt giới hạn: `429` và một dòng nhật ký `gioi-han`.
- **Kết quả:** chữ tiếng Việt do công cụ dựng, không phải JSON của route; danh sách tối đa 20 dòng ("… còn N"), mỗi kết quả tối đa 8000 ký tự ("(đã cắt bớt)"). Route trả `403` hay `404` thành kết quả thường ("bạn không có quyền" hoặc "không có"); lỗi khác thành `isError: true` với câu thường.
- **Nhật ký:** mỗi lần gọi công cụ một dòng ở `api.tro_ly_nhat_ky`, `kenh = 'mcp'`, `lenh` là tên công cụ, `cau_hoi` chỉ có tên công cụ và mã. Xem bằng route nhật ký ở mục Hỏi đáp với `?kenh=mcp`; số liệu tuần của trang nhật ký không tính các dòng này.

Mười công cụ làm việc hằng ngày. Mọi công cụ đặt đủ bốn chú thích; công cụ đọc và chuẩn bị là `readOnlyHint: true`, `xac_nhan` là `readOnlyHint: false`, `destructiveHint: true`.

| Công cụ | Loại | Vào | Cho ra |
|---|---|---|---|
| `hom_nay` | Đọc | | Người đang đăng nhập và vai trò; số liệu tổng quan hợp vai trò; số việc chờ và năm việc đầu; đề nghị của họ đang chờ họ; mục rủi ro hôm nay nếu có |
| `danh_muc_de_nghi` | Đọc | | Các đề nghị họ được gửi: mã định nghĩa, tên, mô tả, các trường (mã, tên, kiểu, bắt buộc, lựa chọn, gợi ý) |
| `ho_so_cua_toi` | Đọc | `ma?` | Hồ sơ của họ kèm trạng thái và bước kế tiếp; có `ma` thì các bước của hồ sơ đó |
| `viec_cho_duyet` | Đọc | | Việc chờ duyệt: mã, tiêu đề, quy trình, người gửi, thời gian chờ, nhãn AI, mức tác động |
| `xem_ho_so` | Đọc | `viec` | Một việc: các trường, ghi chú sàng lọc, tác động và ngân sách, hồ sơ tương tự trước đây, quyết định bước này cho phép, ý kiến người duyệt trước. Không có tệp, không có dòng tra từ phòng ban (chỉ báo có và cho đường dẫn sang web) |
| `van_hanh` | Đọc | `quyTrinhKey?` | Quy trình họ được theo dõi; có khóa thì chỗ hồ sơ đang chờ, chờ bao lâu, bước quá hạn |
| `chuan_bi_gui` | Chuẩn bị | `quyTrinhId`, `giaTri` (mã trường → giá trị) | Thẻ gửi đề nghị và mã xác nhận; hoặc liệt kê trường bắt buộc còn thiếu. Từ chối: mã trường lạ, giá trị không phải chữ, số hay có/không, giá trị quá dài (trên 2000 ký tự) hoặc chứa `"""`, trường tệp bắt buộc (gửi trên web) |
| `chuan_bi_duyet` | Chuẩn bị | `viec?`, `quyTrinhKey?`, `duoi?`, `tren?` (đồng) | Thẻ duyệt nhanh: việc sẽ duyệt kèm lý do, việc để lại kèm lý do và đường dẫn web. Chỉ việc đủ điều kiện duyệt nhanh |
| `chuan_bi_tra_lai` | Chuẩn bị | `viec`, `quyetDinh` (`bo-sung` hoặc `tu-choi`), `yKien` (1-2000 ký tự) | Thẻ trả lại hoặc từ chối với ý kiến đúng nguyên văn. Không có mã (kèm đường dẫn web) khi bước không có quyết định đó, việc thuộc quy trình hệ thống, hoặc tác động cao hay không tính được; `duyet` bị từ chối |
| `chuan_bi_bo_sung` | Chuẩn bị | `viec`, `giaTri?` (mã trường → giá trị) | Bước bổ sung của chính người đó. Không có `giaTri`: ý kiến người duyệt và các trường sửa được kèm mã trường, không có mã. Có `giaTri`: thẻ ghi giá trị cũ → mới và mã xác nhận; việc gửi đi mang mọi trường sửa được như trên web. Không có mã (kèm đường dẫn web) khi việc không phải bước bổ sung, có trường tệp đính kèm bắt buộc hoặc được nêu trong `giaTri`; từ chối mã trường lạ, giá trị không hợp lệ (cùng giới hạn như `chuan_bi_gui`), trường bắt buộc còn trống |
| `xac_nhan` | Ghi | `ma` | Chạy đúng thẻ của chính người đó: gửi đề nghị, duyệt nhanh (chạy lại phép chọn, chỉ duyệt việc còn đủ điều kiện) trả lại hoặc bổ sung (đọc lại việc, chỉ gửi khi vẫn là bước bổ sung của người đó). Báo việc đã làm và việc bỏ qua kèm lý do |

Mã xác nhận có dạng "Mã xác nhận: <8 ký tự hex> (dùng một lần, trong 5 phút).". Ba công cụ nữa dành cho `quan-tri-quy-trinh` thiết kế một quy trình mới. Bản nháp lưu bằng bốn route `/api/admin/canvas/nhap` ở mục Khung vẽ.

| Công cụ | Loại | Vào | Cho ra |
|---|---|---|---|
| `danh_muc_thiet_ke` | Đọc | | Danh mục thiết kế dạng chữ: nguồn dữ liệu và cột (nhãn, kiểu, cột tra theo, cột chứa nhóm duyệt), từ vựng của cột có mã, vai trò mà một bước được ghi, mẫu văn bản. Không dòng dữ liệu, không tên người. Mô tả công cụ mang quy tắc định dạng của từng phần |
| `soan_quy_trinh` | Ghi bản nháp (`readOnlyHint: false`, `destructiveHint: false`) | `nhap?`, `phan` (1, 2 hoặc 3), `noiDung` (đối tượng theo mô tả công cụ cho từng phần) | Mã bản nháp, mã đã giữ (các phần sau phải dùng), điều bị bỏ hoặc đổi và vì sao, mã các bước duyệt; sau phần 3: lỗi và cảnh báo của bước kiểm tra (nhóm quản lý và người được gửi không tính là lỗi mà được liệt kê dưới "Chọn trên khung vẽ khi mở bản nháp"), khóa quy trình có mới không, và đường dẫn `${PUBLIC_URL}/#/khung-ve?ban-nhap=<mã>`. Phần bị bỏ hoàn toàn: bản nháp vẫn giữ, trả lời nói phần nào gửi lại |
| `chay_thu_quy_trinh` | Đọc | `nhap`, `ca` (1-12 ca, mỗi ca có giá trị biểu mẫu, tùy chọn giá trị tra và quyết định ở từng bước duyệt) | Mỗi ca: các bước đi qua, lý do nêu ra, kết quả. Bản nháp còn lỗi kiểm tra thì không thử được, công cụ trả các lỗi đó. Chỉ khi thử (không lưu), bản nháp chưa có nhóm quản lý thì dùng nhóm mặc định của khung vẽ (nhóm của người đó) và cho mọi người cùng gửi; câu trả lời nói rõ, người dùng chọn hai mục này trên khung vẽ trước khi triển khai. Dùng hạn mức khung vẽ theo phút của người đó (không có hạn mức riêng) |

Chỉ quy trình mới; bản nháp không bắt đầu từ quy trình đã triển khai. Triển khai là cái bấm của người trên khung vẽ.

**Công cụ theo vai trò (vòng 2).** Tổng 39 công cụ. `tools/list` được tính cho từng yêu cầu theo vai trò của người gọi; công cụ ẩn gọi theo tên trả như công cụ không có. Đây là bộ lọc cho dễ dùng, không phải quy tắc quyền: route vẫn kiểm. "Trưởng" là trưởng đơn vị. Kết quả vẫn là chữ ngắn do công cụ dựng; giá trị nhạy cảm bị che (xem [ADR 0015](adr/0015-mcp.md)).

| Công cụ | Loại | Ai thấy |
|---|---|---|
| `hom_nay`, `danh_muc_de_nghi`, `ho_so_cua_toi`, `viec_cho_duyet`, `xem_ho_so`, `van_hanh`, `chuan_bi_gui`, `chuan_bi_duyet`, `chuan_bi_tra_lai`, `chuan_bi_bo_sung`, `xac_nhan` | Đọc, chuẩn bị, xác nhận (chat) | Mọi người |
| `da_duyet_dang_chay`, `van_ban_cua_toi`, `tong_quan`, `bai_hoc_quy_trinh`, `hop_den`, `do_thi`, `nguoi_va_don_vi` | Đọc | Mọi người (route giới hạn phạm vi) |
| `ban_tin_rui_ro` | Đọc | Ban Giám đốc, trưởng, quản trị hệ thống |
| `nhat_ky_tro_ly` | Đọc | Ban Giám đốc, quản trị hệ thống, trưởng |
| `to_chuc_theo_ngay`, `quy_che` | Đọc | Ban Giám đốc, quản trị quy trình |
| `ban_do_lien_thong` | Đọc | Mọi người (người giữ việc xem đề xuất liên thông của việc mình; bản đồ và phiếu theo quyền của route) |
| `quy_trinh_quan_tri` | Đọc | Quản trị quy trình, Ban Giám đốc |
| `mo_ta_quy_trinh`, `danh_muc_thiet_ke`, `soan_quy_trinh`, `chay_thu_quy_trinh` | Đọc, bản nháp | Quản trị quy trình |
| `suc_khoe_he_thong`, `danh_muc_plugin` | Đọc | Quản trị hệ thống |
| `chuan_bi_nhac_duyet` | Chuẩn bị (thẻ chat, mã 5 phút) | Ban Giám đốc, trưởng |
| `chuan_bi_van_ban`, `chuan_bi_lien_thong` | Thẻ web | Mọi người (route kiểm quyền) |
| `chuan_bi_xu_ly_ban_tin`, `chuan_bi_cau_hinh` | Thẻ web | Ban Giám đốc |
| `chuan_bi_quy_che`, `chuan_bi_quy_trinh` | Thẻ web | Quản trị quy trình |
| `chuan_bi_to_chuc`, `chuan_bi_plugin` | Thẻ web | Quản trị hệ thống |

Không bao giờ là công cụ: đặt mật khẩu, bí mật của plugin, manifest dán hay cài plugin bằng địa chỉ, tải tệp lên, route gọi mô hình trong (Hỏi đáp, ánh xạ cột bằng AI, đề xuất liên kết quy chế), triển khai quy trình thô, route công khai và máy–máy.

**Thẻ web.** Công cụ thẻ web không chạy gì; nó trả chữ, đường dẫn `${PUBLIC_URL}/#/xac-nhan/<mã>` và nói rõ chưa làm gì, thẻ hết hạn sau 30 phút. Ba route dưới đây được đăng ký cùng cửa MCP (`MCP_ENABLED=1`), cần token web của người đăng nhập; token MCP nhận `403`. Thẻ gắn người tạo, dùng một lần, tối đa 20 thẻ mở mỗi người.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/the/:id` | Người đã chuẩn bị thẻ | | `{ id, kind, title, lines, calls: [{ method, path, body }], expiresAt }`. `404` khi thẻ không có, đã hết hạn, đã dùng hay của người khác |
| `POST /api/the/:id/xac-nhan` | Người đã chuẩn bị thẻ | | `{ results: [{ method, path, status, message }] }`: các lời gọi chạy tuần tự bằng token của người đó, dừng ở lời gọi không phải 2xx (các lời gọi sau có `status: null`). `404` như trên; `409` "Thẻ này không còn hợp lệ, không có gì được thực hiện." khi một lời gọi không còn nằm trong các đường dẫn loại thẻ cho phép, hay thẻ liên thông không trỏ tới việc của quy trình hệ thống. Thẻ bị đánh dấu đã dùng trước khi chạy, bấm hai lần không chạy hai lần |
| `POST /api/the/:id/bo` | Người đã chuẩn bị thẻ | | `204`; `404` như trên |

## Hệ thống và tích hợp

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/version` | Người đã đăng nhập | | `{ version }`: phiên bản lõi, để trang so với `minCore` của plugin |
| `GET /healthz` | Bất kỳ ai (Docker healthcheck) | | `{ ok: true }` |
| `GET /.well-known/oauth-protected-resource` | Bất kỳ ai; chỉ có khi `MCP_ENABLED=1` | | Mô tả cửa MCP cho ứng dụng khách: `resource`, `authorization_servers`, `scopes_supported` |
| `GET /.well-known/oauth-protected-resource/mcp` | Như trên | | Như trên (đường dẫn RFC 9728 cho tài nguyên `/mcp`) |
| `GET /api/admin/status` | `quan-tri-he-thong` | | Tình trạng và thời gian phản hồi của các dịch vụ lõi; dòng `webhook` (`on`, `lastSent`, `pending`, `failed`) |
| `POST /api/admin/ban-tin/gui` | `quan-tri-he-thong` | | `{ posts }`: gửi ngay sang Chat các mục bản tin rủi ro mà kênh chưa được báo trong 7 ngày (một tin cho kênh Ban giám đốc, một tin cho kênh của trưởng mỗi đơn vị có mục mới). `posts` là số tin đã xếp gửi, `0` khi không có mục mới. `403`, `409` Chat chưa bật, `502` |
| `POST /api/admin/ekg/sync` | `quan-tri-he-thong` | | `{ nodes, edges, inserted, closed, version, at }`: đồng bộ đồ thị tri thức ngay (sau khi nhập CSV). `403`, `502` chưa đồng bộ được |
| `GET /api/apps` | Người đăng nhập | | Các ứng dụng trên trang **Ứng dụng** theo vai trò; Chat chỉ hiện khi đang chạy |
| `GET /api/chat/user` | Mattermost gọi (máy chủ tới máy chủ) bằng token Keycloak của client `placetflow-chat` | | Thông tin người dùng theo định dạng Mattermost đọc được khi đăng nhập |
| `POST /noi-bo/chat/lenh` | Mattermost gọi trong mạng Docker khi có người gõ lệnh `/` của trợ lý (cổng công khai trả `404` cho `/noi-bo/*`); kiểm bằng token của lệnh mà Mattermost gửi kèm | form `token, user_id, channel_id, channel_name, command, text` | `{ response_type: 'ephemeral', text }`: trợ lý chỉ trả lời người gõ lệnh, bằng quyền của tài khoản công ty liên kết với tài khoản chat; lệnh AI (`/hoi`) trả `Đang tra cứu…` ngay rồi gửi câu trả lời sau. `401 Lệnh không hợp lệ` khi sai token |

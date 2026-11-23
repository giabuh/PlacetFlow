<!-- SPDX-License-Identifier: Apache-2.0 -->
# Tài liệu API

API của BFF (Tầng 2, `app/server/`). Giao diện web chỉ gọi các route này; dữ liệu và quy trình ở Tầng 1 (`/data`, `/workflow`, `/storage`) chỉ BFF gọi bằng token dịch vụ. Danh sách dưới đây khớp với các route server đăng ký: test `docs/API_REFERENCE.md lists exactly the routes the server registers` trong `app/test/governance.test.js` báo lỗi khi thêm hay bỏ một route mà không sửa tài liệu.

## Quy ước chung

- **Địa chỉ:** mọi lời gọi đi qua cổng APISIX `http://<máy chủ>:9080`. Cổng của ứng dụng không mở ra ngoài.
- **Xác thực:** route `/api/*` cần `Authorization: Bearer <access token>` do Keycloak realm `placetflow` cấp (client `placetflow-web`). Thiếu hoặc sai token: `401`. `/public/*`, `/v/:id` và `/healthz` không cần đăng nhập; `/noi-bo/chat/lenh` chỉ Mattermost gọi, kiểm bằng token của lệnh.
- **Lỗi:** JSON `{ "message": "..." }` bằng tiếng Việt, viết cho người dùng đọc. Lỗi `5xx` không lộ chi tiết bên trong (`Lỗi hệ thống, vui lòng thử lại`). Khung vẽ trả thêm `findings` khi sơ đồ có lỗi. Bước duyệt đòi passkey mà token chưa đủ trả `401 { code: "CAN_XAC_THUC_PASSKEY", message: "Bước này cần xác nhận bằng vân tay / Face ID." }` (trường `code` chỉ có ở lỗi này và ở `400` mã `NGUON_KHAC` khi cài plugin); giao diện xác thực lại rồi gửi lại.
- **Từ ngữ:** thông điệp dùng từ ngữ của tổ chức (đặt ở **Cài đặt**), nên "hồ sơ", "quy trình", "văn bản" có thể đổi tên.
- **Giới hạn tần suất:** các route gọi AI 10 lần/phút (`aiLimit` trong `index.js`); `/public/verify/:id` và `/public/to-chuc` 30 lần/phút theo địa chỉ IP; khung vẽ và gợi ý quy trình có giới hạn riêng theo tài khoản (`limitOf` trong `canvas/routes.js`, `TRY_LIMIT`, `SUGGEST_LIMIT`). Vượt giới hạn: `429`.
- **Vai trò** ghi theo mã trong Keycloak: `quan-tri-quy-trinh` (người vận hành quy trình), `quan-tri-he-thong` (quản trị hệ thống), `ban-giam-doc` (lãnh đạo). "Nhóm duyệt" là vai trò được giao một bước duyệt trong BPMN (`candidateGroups`).

## Đề nghị và việc

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/processes` | Người đăng nhập; chỉ thấy quy trình mình được gửi (`candidateStarterGroups`) | | Danh mục: `id`, `key`, `name`, `fields` (mục có gợi ý mang thêm `hint`), `description`, `department`, `starters`, `steps`, `document`. Không bao giờ có quy trình hệ thống |
| `POST /api/agent/draft` | Người được gửi quy trình đó | `{ processId, text }` (tối đa 2000 ký tự) | Bản nháp các trường do AI điền; người gửi kiểm tra rồi mới gửi. `400` thiếu mô tả, `403` không được gửi |
| `POST /api/agent/preflight` | Người được gửi quy trình đó | `{ processId, values }` | Kiểm tra trước khi gửi: `missing`, `rule` (kết quả luật DMN), `ai` (`{ flag, reason, aiNgoai? }` khi quy trình có sàng lọc AI), `verdict`, `nextSteps`. `409` biểu mẫu đã cũ |
| `POST /api/requests` | Người được gửi quy trình đó | `{ processId, values }` | Tạo hồ sơ, trả dòng `requests` mới. `400` thiếu trường bắt buộc, giá trị mục thiết bị sai (xem [Giá trị mục thiết bị](#giá-trị-mục-thiết-bị)), `403`, `409` quy trình vừa được cập nhật; `403` với quy trình hệ thống |
| `GET /api/requests` | Người đăng nhập; chỉ hồ sơ do mình gửi | | 50 hồ sơ gần nhất: `status`, `guidance` (việc cần làm tiếp), `comment`, `taskId` khi đang chờ chính mình bổ sung. Không có nhãn AI hay kết quả luật |
| `GET /api/requests/:pid/timeline` | Chỉ người gửi hồ sơ | | `steps` (các bước: `done`, `current`, `next`, `maybe`; cờ `issue`, `supplement`), `progress`, `events`, `seals: [{ seq, at, decision, ok }]` (niêm phong quyết định, không kèm nội dung). `events` có cả mốc phiếu thay đổi dữ liệu của hồ sơ (đã gửi tới, đã cập nhật vào, hoặc phòng không áp dụng vào dữ liệu của phòng). Không trả sơ đồ luồng nội bộ. `403`, `404` |
| `GET /api/tasks` | Người đăng nhập | | Việc của các nhóm mình thuộc và việc giao riêng cho mình (bổ sung), kèm `aiVerdict` để lọc và `impactLevel` (mức tác động nếu duyệt, `null` khi đồ thị không tính cho quy trình đó) và `impactFailed` (true khi không tính được mức: đồ thị không đọc được, số tiền hoặc đơn vị không hợp lệ; việc như vậy không được duyệt hàng loạt) |
| `GET /api/tasks/:id` | Người được giao hoặc thuộc nhóm của việc | | `form` (ở bước nhân viên và bước bổ sung, mục có gợi ý mang thêm `hint`), `details`, `mode` (`review`, `staff`, `supplement`), `processKey` (khóa quy trình của việc), `ownRequest` (true khi người xem là người gửi hồ sơ ở bước duyệt, không được tự duyệt), `staffData`, `ghi`. Bước duyệt có thêm `linked` (dữ liệu tra từ phòng ban), `rule`, `ruleReasons`, `ai` (`{ verdict, review, aiNgoai? }`), và `ghi` (`[{ nguon, phongBan, thaoTac: 'them' \| 'sua' }]`, các khối ghi dữ liệu của quy trình duyệt, rỗng nếu không có hoặc là quy trình hệ thống); bước bổ sung của người gửi có `ai: null`, không có dữ liệu phòng ban. `403`, `404` việc đã xử lý |
| `POST /api/tasks/:id` | Như trên; bước bổ sung chỉ người gửi | `{ values: { decision, comment, ... }, troLy? }` | `{ ok: true }`. `400` yêu cầu bổ sung mà không nêu nội dung, `403` (kể cả khi người duyệt chính là người gửi hồ sơ; ở `POST /api/tasks/batch` việc đó vào `skipped`), `401` mã `CAN_XAC_THUC_PASSKEY` khi bước đòi passkey mà token không do passkey cấp, quá 300 giây hoặc lần chạm đã dùng (không ghi gì; yêu cầu có `troLy` thì `403`), `409` đã bổ sung 50 lần. Việc xác nhận liên thông: `400` trả lại không có ý kiến, chấp nhận khác biệt không có lý do, hoặc nhà cung cấp ngoài danh sách gợi ý, `400 Quyết định không hợp lệ cho việc này` khi quyết định không thuộc các lựa chọn của việc; `409` nội dung đã được xử lý, `404` không còn nội dung cần xác nhận (cả hai xóa việc khỏi hộp việc) |
| `POST /api/tasks/:id/clarification` | Người duyệt của bước có lựa chọn "bổ sung" | `{ huong? }` | Câu hỏi bổ sung AI gợi ý từ nội dung hồ sơ, theo ý người duyệt `huong` (tối đa 300 ký tự, sai kiểu hoặc dài quá: `400`). `403` bước không có yêu cầu bổ sung |
| `GET /api/tasks/:id/impact` | Người được giao hoặc thuộc nhóm của việc, ở bước duyệt hoặc bước của phòng ban | `?gon=1` | `gon=1`: không gọi AI, `summary` là `null`. `{ level, summary: { text, by, aiNgoai? }, budget, factors, graph, goiY: { muc, ketLuan, nut, chips: [{ ma, chieu, muc, nhan, canCu, lienQuan }], nganSach, gia }, syncedAt, syncError }` (`syncError` là true/false, chi tiết lỗi chỉ ở nhật ký máy chủ): tác động nếu duyệt. `goiY`: gợi ý của trợ lý cho người duyệt, do luật đọc từ các yếu tố tác động (không gọi AI); `muc` ok \| luu-y \| chan \| chua-kiem-tra, `nut` là nút nên đặt trước (duyet \| tra-lai), người duyệt vẫn chọn. `404` bước bổ sung, hoặc quy trình không có số tiền và đơn vị chịu chi; `422` hồ sơ chưa có số tiền hoặc đơn vị chịu chi hợp lệ; `503` chưa đọc được đồ thị |
| `GET /api/tasks/:id/tuong-tu` | Như `GET /api/tasks/:id/impact` | | `{ items: [{ key, label, amount, status, statusLabel, submittedAt, similarity }], search }`: tối đa 3 đề nghị có nội dung gần giống (độ giống từ 0,5), đọc bằng quyền của người gọi; `search: 'off'` khi chưa bật embedding. `404` như route impact, `502` chưa tra cứu được đồ thị |
| `POST /api/tasks/batch` | Người duyệt | `{ ids: [...] (1–100), values, troLy? }` | `{ done, skipped }`; `troLy` `{ viec, cau }` (khi trợ lý chuẩn bị quyết định, `cau` tối đa 300 ký tự, sai dạng: `400` trước khi xử lý) chỉ được ghi vào hộp đen của quyết định, không vào quy trình (cả ở `POST /api/tasks/:id`); chỉ duyệt hồ sơ AI gắn "Hợp lệ" ở bước duyệt và có mức tác động dưới Cao, còn lại vào `skipped` kèm lý do; việc xác nhận liên thông luôn vào `skipped`; bước đòi passkey luôn vào `skipped` với `Bước này cần xác nhận bằng passkey, hãy duyệt từng hồ sơ.` |
| `GET /api/handled` | Người đăng nhập | | Hồ sơ mình đã duyệt mà còn đang chạy: đang chờ bước nào |
| `POST /api/files` | Người đăng nhập | Thân là nội dung tệp (PDF, PNG, JPEG, TXT, tối đa 10 MB), tên ở header `x-file-name` | `{ key }` để gắn vào biểu mẫu. `400` sai loại, quá lớn, hoặc thân `image/jpeg` / `image/png` không bắt đầu bằng byte đầu của JPEG (`FF D8 FF`) hay PNG (`89 50 4E 47 0D 0A 1A 0A`) (`Tệp không đúng định dạng ảnh`). Ảnh chụp và nét ký tay của mục thiết bị tải lên bằng route này |
| `GET /api/files/:id/:name` | Người đăng nhập có khóa tệp (`id` là UUID ngẫu nhiên do `POST /api/files` trả) | | Nội dung tệp. Văn bản đã cấp không đọc được qua route này |

### Giá trị mục thiết bị

Biểu mẫu bắt đầu và biểu mẫu việc (`GET /api/processes`, `GET /api/tasks/:id`) thêm `device: "photo" | "signature" | "location" | "scan"` vào mục có kiểu thiết bị; `GET /api/tasks/:id` ở bước duyệt thêm `needsPasskey` (true khi bước đòi passkey). Giá trị gửi lên và được lưu (tối đa 2000 ký tự); BFF kiểm lại và trả `400` kèm tên mục khi sai:

| Kiểu | Dạng giá trị | Kiểm tra |
|---|---|---|
| `photo` | Mảng JSON 1 đến 5 khóa tệp, không trùng | Mỗi khóa đúng dạng khóa tệp và có trong kho (HEAD) |
| `signature` | Một khóa tệp `.png` | Như trên |
| `location` | JSON `{ lat, lng, acc, at }` | `lat` trong [-90, 90], `lng` trong [-180, 180], `acc` trong [0, 100000], `at` thời điểm ISO; lưu lại đúng bốn khóa này. Giá trị mới hoặc đổi phải có `at` trong khoảng từ 24 giờ trước đến 5 phút sau; giá trị không đổi mang sang bước sau thì giữ nguyên |
| `scan` | Chuỗi 1 đến 500 ký tự | Không ký tự điều khiển |

Tải tệp lên là `POST /api/files` (byte đầu của JPEG và PNG được kiểm). Giá trị thiết bị không bao giờ có trong thân webhook, câu gửi cho model, đầu vào plugin hay văn bản đã cấp.

## Văn bản và kiểm chứng

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/documents` | Người đăng nhập; người nhận thấy văn bản của mình, nhóm đã cấp thấy văn bản nhóm mình cấp (RLS của view `api.document_list`) | | Danh sách văn bản kèm `doc_type_label`, `can_revoke` |
| `GET /api/documents/quyen` | Người đăng nhập | | `{ capPhat }`: người dùng có thuộc một nhóm đã cấp văn bản không (trang Văn bản chỉ hiện cho các nhóm này) |
| `GET /api/documents/:id/pdf` | Người thấy văn bản đó | | Tệp PDF. `404` không thấy văn bản hoặc văn bản không có file PDF |
| `POST /api/documents/:id/revoke` | Người thuộc nhóm đã cấp văn bản | `{ loai, ghiChu }`: `loai` là một trong Cấp nhầm / Thông tin trên văn bản sai / Hết nhu cầu sử dụng / Lý do khác; ghi chú nội bộ tối đa 400 ký tự | `{ ok: true }`; ghi một dòng thu hồi vào sổ ghi, lý do `"<loai>: <ghiChu>"`. Trang kiểm chứng chỉ hiện loại. `400`, `403`, `409` đã thu hồi |
| `GET /api/documents/:id/cap-lai` | Người thuộc nhóm đã cấp văn bản | — | `{ fields: [{ id, name, type, required, enumValues, value }] }`: các mục của đề nghị được sửa khi cấp lại (trừ tệp đính kèm và đơn vị chịu ngân sách), giá trị như lúc cấp. `403`, `409` chưa thu hồi hoặc đã cấp lại |
| `POST /api/documents/:id/cap-lai` | Người thuộc nhóm đã cấp văn bản | `{ values, ghiChu }`: mục đã sửa; lý do cấp lại tối đa 300 ký tự | `{ id }` văn bản mới, thay văn bản đã thu hồi; không chạy lại các bước duyệt. Số tiền không được tăng, định mức được kiểm lại. `400`, `403`, `409` (đã cấp lại, định mức không đủ) |
| `GET /public/verify/:id` | Bất kỳ ai | Tham số tùy chọn `moc` (mốc sổ ghi in trong QR), `nho` (mốc trình duyệt nhớ từ lần quét trước) | `status`: `hop-le`, `het-han`, `da-thu-hoi`, `khong-ton-tai`, `khong-xac-minh`; tên viết tắt và 4 ký tự cuối của mã người nhận, ngày cấp, hạn dùng, tên tổ chức. Trả `Cache-Control: no-store` |
| `GET /v/:id` | Bất kỳ ai | | Trang kiểm chứng (HTML) mà mã QR trỏ tới; trang gọi `/public/verify/:id` và cho thả PDF để đối chiếu mã băm |
| `GET /public/to-chuc` | Bất kỳ ai | | `{ orgName, terms, mau }` cho trang giới thiệu trước khi đăng nhập: tên tổ chức, từ ngữ trên màn hình, bộ mẫu đang chạy (`doanh-nghiep`, `truong`, hoặc `null` trên bản cài sạch). 30 lần/phút theo địa chỉ IP |

## Quản lý quy trình

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/admin/processes` | `quan-tri-quy-trinh`; chỉ quy trình nhóm mình quản lý | | Phiên bản, ngày triển khai, số hồ sơ đang chạy, nhóm quản lý, tình trạng |
| `POST /api/admin/processes` | `quan-tri-quy-trinh`, với quy trình mới hoặc do nhóm mình quản lý | Gói tệp BPMN và DMN (tối đa 3 MB) | Triển khai bản mới. `400` gói không hợp lệ, `403` quy trình của nhóm khác; `400` khi khóa dành cho quy trình hệ thống |
| `POST /api/admin/processes/preview` | `quan-tri-quy-trinh` | Gói tệp như trên | Xem trước khi triển khai: các bước, sơ đồ, bản sẽ thay và số hồ sơ đang chạy, cảnh báo, có mở được trên khung vẽ không |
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
| `POST /api/admin/canvas/check` | `quan-tri-quy-trinh` | `{ graph, baseVersion }` | Lỗi và cảnh báo (`findings`), bản đồ dữ liệu |
| `POST /api/admin/canvas/deploy` | Nhóm quản lý (hoặc người tạo quy trình mới) | `{ graph, baseVersion }` | Triển khai bản mới. `400` khi khóa dành cho quy trình hệ thống (`Khóa quy trình "<key>" dành cho quy trình hệ thống`), `409` có người vừa triển khai bản khác (kèm `version`) |
| `POST /api/admin/canvas/export` | `quan-tri-quy-trinh` | `{ graph, baseVersion }` | Gói `.zip` BPMN và DMN |
| `POST /api/admin/canvas/try` | `quan-tri-quy-trinh` | Sơ đồ và giá trị thử | Đường đi của một hồ sơ thử qua sơ đồ, không tạo hồ sơ thật |
| `POST /api/admin/canvas/try-batch` | `quan-tri-quy-trinh` | Sơ đồ và 1-12 bộ giá trị thử | Đường đi của từng bộ giá trị thử, không đọc hồ sơ nào |
| `POST /api/admin/canvas/import` | `quan-tri-quy-trinh` | Gói tệp BPMN và DMN (tối đa 3 MB) | Sơ đồ đọc từ gói và các tham chiếu chưa khớp với tổ chức |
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
| `POST /api/admin/plugins` | `quan-tri-he-thong` | `{ manifest, replaceSource? }` | Cài hoặc nâng cấp: `{ plugin, clientId, secret }`; `secret` chỉ hiện ở lần cài đầu, là `null` kèm `message` khi client Keycloak đã có sẵn (dùng `/secret`). `400` kèm `problems`; `400` mã `NGUON_KHAC` khi plugin đã cài từ nguồn khác (gửi lại kèm `replaceSource: true` để thay nguồn); `409` khi bản này cũ hơn bản đang dùng; `409` kèm `usedBy` khi còn quy trình dùng phiên bản lớn cũ, hoặc client `plugin-<id>` đã có mà chưa khóa chặt |
| `POST /api/admin/plugins/:id/enable` | `quan-tri-he-thong` | | `{ plugin, usedBy }`. `404` plugin chưa cài |
| `POST /api/admin/plugins/:id/disable` | `quan-tri-he-thong` | | Như trên; `usedBy` là các quy trình đã triển khai đang dùng plugin |
| `POST /api/admin/plugins/:id/secret` | `quan-tri-he-thong` | | Cấp lại secret: `{ clientId, secret }`, chỉ hiện một lần. `404` plugin chưa cài |
| `GET /api/admin/plugins` | `quan-tri-he-thong` | | Các plugin đã cài kèm `usedBy` (quy trình đang dùng) và `runs` (20 lần chạy gần nhất) |
| `GET /api/admin/plugins/catalog` | `quan-tri-he-thong` | | `{ catalogs: [{ url, name, keyId, generatedAt, fetchedAt, error }], entries }`; mỗi mục có `state` (`chua-cai`, `da-cai`, `co-ban-moi`, `bi-thu-hoi`) và `reason`. Làm mới danh mục tối đa 10 phút một lần |
| `POST /api/admin/plugins/catalog/refresh` | `quan-tri-he-thong` | | Làm mới ngay: `{ results, catalogs, entries }` |
| `POST /api/admin/plugins/catalog/import` | `quan-tri-he-thong` | `{ index, signature, manifests }` | Nhập gói ngoại tuyến (tối đa 4 MB), kiểm chữ ký như danh mục trực tuyến: `{ catalog }`. `400` khi chữ ký sai, hết hạn, cũ hơn bản đã lưu hoặc thiếu bản kê khai |
| `POST /api/admin/plugins/catalog/preview` | `quan-tri-he-thong` | `{ id, version }` | Như `preview`, kèm `catalog`; `400` khi sha256 không khớp hoặc bản đã bị thu hồi |
| `POST /api/admin/plugins/catalog/install` | `quan-tri-he-thong` | `{ id, version }` | Như `POST /api/admin/plugins`, nguồn `catalog`, thêm `run` (`{ docker, compose, note }`, không chứa secret) |
| `POST /api/admin/plugins/url/preview` | `quan-tri-he-thong` | `{ url }` | Như `preview` cho bản kê khai ở một địa chỉ, `warnings` nhắc plugin chưa ký |
| `POST /api/admin/plugins/url/install` | `quan-tri-he-thong` | `{ url, confirmUnsigned: true }` | Cài như trên, nguồn `url`; `400` khi thiếu `confirmUnsigned` |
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
| `POST /api/users/:id/enabled` | `quan-tri-he-thong` | `{ enabled }` | Khóa hoặc mở tài khoản |
| `POST /api/users/:id/password` | `quan-tri-he-thong` | `{ password }` | Đặt lại mật khẩu (không ghi mật khẩu vào nhật ký) |

Các route tổ chức kiểm dữ liệu vào bằng JSON Schema: sai dạng trả `400`.

## Theo dõi vận hành

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/overview` | Người đăng nhập; số liệu theo vai trò | `?days=7\|30\|90` | Số liệu kỳ này và kỳ trước, việc nổi bật. `400` kỳ không hợp lệ |
| `GET /api/overview/nguon-goc` | Người đăng nhập; chỉ số liệu có trên trang tổng quan của vai trò mình (định mức: ban giám đốc) | `?days=7\|30\|90&so=<mã số liệu>&quyTrinh=<khóa>&donVi=<mã>` | Một số liệu với nguồn gốc: `{ metric, label, value, unit, rule, period, previous, ratio, limited, computedAt, sources, items, more, check }`; `items` tối đa 50 bản ghi mới nhất, `more` là số còn lại; `check` chỉ có ở `quota.used` (`{ sum, matches }`). `400` kỳ không hợp lệ; `404` không có số liệu này |
| `GET /api/insights/processes` | Người đăng nhập | | Quy trình mình duyệt ở một bước cố định (được xem tab Vướng mắc) |
| `GET /api/operations` | `ban-giam-doc`, nhóm quản lý hoặc nhóm duyệt của quy trình | | Quy trình mình theo dõi được |
| `GET /api/operations/:key` | Như trên | | Bản đồ vận hành: hồ sơ đang ở bước nào, chờ bao lâu. `403` |

## Liên thông dữ liệu

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/lien-thong/quyen` | Người đăng nhập | | `{ xem, banDo, quanTri }`: có mở được trang không (cả người được giao tải tệp), có xem được bản đồ không, có đăng ký mọi nguồn được không |
| `GET /api/lien-thong/ban-do` | `quan-tri-he-thong`, `quan-tri-quy-trinh`, `ban-giam-doc`, trưởng một đơn vị | | `{ sources, links, open, state }`: số bản ghi và số đã liên kết mỗi nguồn, số thực thể hai nguồn cùng nói tới, việc đang chờ (kèm `unitName`; dữ liệu lệch chưa có nguồn gốc có `unit` rỗng; `title` của việc `gop` và `xung-dot` cố định theo loại, việc `nguon` giữ tên và phòng của nguồn; mỗi việc có `phieu: { id, ma, trangThai, quaHan } | null`, phiếu mới nhất của chỗ lệch). Không có giá trị nào. `403` |
| `GET /api/ban-tin` | Người đăng nhập | `?gon=1` | `{ level, items, the, summary, syncedAt, syncError }`: những điều cần chú ý hôm nay. `ban-giam-doc` thấy mọi mục; trưởng một đơn vị thấy mục của đơn vị mình; `quan-tri-he-thong` thấy mục dành cho quản trị (`forAdmin`); người khác nhận danh sách rỗng. Mỗi mục `{ key, code, level, units, leadersOnly, forAdmin?, text, path, link }`, `code` là `sharedContact` (chỉ `ban-giam-doc`, chỉ đuôi số), `dataConflict`, `budgetRunOut`, `warrantySoon`, `overdue`, `staleFile`, `fileUnregistered`, `phieuGuiLoi` (phiếu thay đổi dữ liệu gửi lỗi, cho quản trị), `phieuQuaHan` (phiếu quá 7 ngày chưa khớp, cho đơn vị chủ nguồn), `phieuTuChoi` (phòng giữ giá trị của mình, cho đơn vị gốc trong 7 ngày), `phieuKhongApDung` (phần mềm phòng ban từ chối phiếu từ hồ sơ, cho đơn vị chủ nguồn trong 7 ngày). `summary` do AI viết và đã kiểm tra số, hoặc câu cố định Mục Ban Giám đốc đã đánh dấu đã kiểm tra không còn hiện. `the`: mỗi mục thành một thẻ `{ key, code, muc, so, nhanSo, ketLuan, nut, canCu, chiTiet }`, `muc` là `ok`, `luu-y`, `chan`; `ketLuan` tối đa 12 từ; `nut` là các nút `{ ma, nhan, link?, cau? }` với `ma` là `nhac`, `giao-tam` (chỉ `ban-giam-doc`), `da-kiem-tra`, `hoi`, `xem`. `gon=1`: không gọi AI, `summary` là `null` |
| `POST /api/ban-tin/nhac` | Người thấy mục trong bản tin của mình; giới hạn 20 lượt mỗi phút | `{ key }` | `{ daGui }`: xếp một tin nhắn riêng trên Chat cho mỗi người duyệt bước của mục `overdue` (người giữ nhóm ứng viên và người được giao tạm), trừ người bấm. Mỗi người nhận tối đa một tin mỗi ngày cho một mục; bấm lại trong ngày trả `daGui: 0`. `404` mục không còn trong bản tin, `409` Chat chưa bật, `422` mục không có hồ sơ đang chờ |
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
| `GET /api/tro-ly/suy-luan` | Như trên | `?cau=` | Luồng `text/event-stream` của cùng câu hỏi: mỗi bước một sự kiện `buoc` `{ ma, loai, trangThai, nhan, chiTiet?, nut? }` (`loai` là `hieu`, tên công cụ, `viet` hoặc `de-nghi`) (`trangThai` là `dang`, `xong` hoặc `loi`; `nut` là các nút đồ thị bước đó đọc `{ key, kind, nhan }`), rồi `ket-qua` là câu trả lời như `POST /api/tro-ly` cộng `deNghi`, hoặc `loi` `{ message }`. Câu định chi tiền (`chi` khác null) luôn đọc ngân sách của đơn vị, các lần chi cùng loại đã duyệt và lý do hay bị trả; `chi.goiY` là chip ngân sách, giá, thẩm quyền, lý do. `deNghi` `{ processId, key, name, values, conThieu, buocDuyet, dieu, boi, aiNgoai? }` là bản nháp đề nghị trong các quy trình người hỏi được gửi, chưa gửi đi; `null` khi không phải câu định chi hoặc không có quy trình phù hợp. Câu ngắn hoặc dài quá: `400` trước khi mở luồng. Với `&trang=hop-viec`, `trang=ho-so&id=` hoặc `trang=tong-quan`, câu nhờ làm việc (duyệt nhanh nhóm hồ sơ, trả lại hoặc từ chối hồ sơ đang mở, xếp việc, nhắc, giao tạm) không qua Hỏi đáp: một bước `lam-giup` rồi `ket-qua` có `cach: 'lam-giup'` và `hanhDong` `{ viec, tieuDe, muc, boQua, tong?, xacNhan, phu?, mau?, troLy }`, là thẻ để người hỏi xem lại. Không có gì chạy cho tới khi người hỏi xác nhận; `xacNhan` nêu route có sẵn mà nút xác nhận gọi (`url`, `body`, `cach` là `mot-lan`, `tung-dong`, `dien` hoặc `sap-xep`) |
| `GET /api/tro-ly/goi-y-viec` | Như trên | `?trang=hop-viec` | `{ cau, nhan }` khi có từ 2 hồ sơ duyệt nhanh được, ngược lại `{}` |
| `GET /api/tro-ly/nhat-ky/quyen` | Người đăng nhập | | `{ xem }`: người này đọc được nhật ký trợ lý không (Ban Giám đốc, quản trị hệ thống, trưởng đơn vị); lỗi đọc thì `{ xem: false }` |
| `GET /api/tro-ly/nhat-ky` | Ban Giám đốc, quản trị hệ thống, trưởng đơn vị | query `donVi` (mã), `kenh` (`web` \| `rieng` \| `kenh` \| `lenh`), `ketQua` | `{ items: [{ id, at, username, ho_ten, don_vi, kenh, kenh_ten, lenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms }], thongKe: { tong, theoLuat, trungViMs, p95Ms, chuaTraLoi } }`: 100 dòng mới nhất theo quyền (trưởng đơn vị: câu hỏi của đơn vị mình, `tra_loi` rỗng); số liệu 7 ngày. `400`, `403` |
| `GET /api/hoi-dap/nut/:key` | Người đăng nhập | khóa tối đa 300 ký tự | `{ key, kind, kindLabel, label, facts: [{ name, value }], links: [{ edge, edgeLabel, key, kind, kindLabel, label }] }`: thẻ của một nút được trích dẫn. `404 Không có dữ liệu này hoặc bạn không được xem`, `502` |
| `GET /api/hop-den` | Người đăng nhập; chỉ thấy bản ghi của mình, `ban-giam-doc` thấy hết, `quan-tri-quy-trinh` thấy của quy trình mình quản lý | `?cursor=<seq>` | `{ items: [{ seq, at, processInstanceId, process, title, decision, by: { username, name }, level }], next }`: hộp đen quyết định, mới nhất trước, 30 dòng một trang; người không được xem nhận danh sách rỗng. `400` |
| `GET /api/hop-den/theo-goi-y` | Như trên | | `{ coGoiY, theo }`: trong các bản ghi người xem đọc được, số quyết định có gợi ý của trợ lý (`body.impact.goiY`, mức `ok`, `luu-y` hoặc `chan`) và số lần người duyệt làm theo: duyệt khi gợi ý `ok`/`luu-y`, trả lại hoặc từ chối khi gợi ý `chan`. Bản ghi trước khi có gợi ý hoặc gợi ý `chua-kiem-tra` không được đếm |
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

## Bài học

Gom lý do trả về và yêu cầu bổ sung của một quy trình trong 365 ngày thành bài học (cần ít nhất 3 đề nghị khác nhau). Đồ thị được đọc bằng token dịch vụ, nên mỗi route tự kiểm tra ai được xem. Lỗi nền tảng: `502 Chưa đọc được bài học, hãy thử lại sau`.

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/bai-hoc` | `quan-tri-quy-trinh` quản lý quy trình, hoặc nhóm duyệt cố định của quy trình (chỉ xem) | `?quyTrinh=<khóa>` (bỏ trống thì lấy quy trình đầu danh sách) | `{ processes: [{ key, name }], quyTrinh, quanTri, fields: { category, amount } \| null, reasonsTable, items: [{ ma, text, count, requests, tuChoi, boSung, units, categories, first, last, hidden, rule, proposal }] }`; `quanTri` cho biết người dùng được ẩn bài học và đưa vào luật. `403`, `404`, `400`, `502` |
| `POST /api/bai-hoc/an` | như trên | `{ quyTrinh, ma, an }` | `{ item }`: ẩn hoặc hiện bài học với người gửi. `404 Không tìm thấy bài học này`, `400`, `403`, `502` |
| `POST /api/bai-hoc/luat` | như trên | `{ quyTrinh, ma, version, text, category, min }` | `{ item }`: ghi nhận luật đã triển khai bằng khung vẽ, sau khi đọc lại bảng lý do của phiên bản mới nhất. `409 Phiên bản đang chạy chưa có luật này`, `404`, `400`, `403`, `502` |
| `POST /api/bai-hoc/de-xuat` | như trên | `{ quyTrinh, ma }` | `{ deXuat, version }`: một thay đổi biểu mẫu gửi cho bài học, chưa ghi gì. `deXuat` là `{ loai: 'luat', luat, lyDo, boi }` (đề xuất luật của bài học), `{ loai: 'sua_muc', muc, ten, batBuoc, goiY, lyDo, boi }` (một mục đã có: bắt buộc và/hoặc gợi ý) hoặc `{ loai: 'muc_moi', ten, kieu, batBuoc, goiY, lyDo, boi }`; `boi` là `ai` hoặc `luat` (AI không dùng được thì chỉ còn đề xuất luật); `null` khi không có gì để đề xuất. `version` là phiên bản đang chạy để mở bản nháp trên khung vẽ. Lý do của AI có số không thuộc bài học thì được thay bằng câu đếm |
| `GET /api/bai-hoc/canh-bao` | Người được khởi tạo quy trình | `?processId=<id định nghĩa>` | `{ fields, items: [{ text, count, categories }] }` tối đa 10 mục, không có khóa đề nghị, đơn vị, số tiền hay người. `400`, `403`, `502` |

## Hệ thống và tích hợp

| Route | Ai được gọi | Vào | Ra, lỗi chính |
|---|---|---|---|
| `GET /api/version` | Người đã đăng nhập | | `{ version }`: phiên bản lõi, để trang so với `minCore` của plugin |
| `GET /healthz` | Bất kỳ ai (Docker healthcheck) | | `{ ok: true }` |
| `GET /api/admin/status` | `quan-tri-he-thong` | | Tình trạng và thời gian phản hồi của các dịch vụ lõi; dòng `webhook` (`on`, `lastSent`, `pending`, `failed`) |
| `POST /api/admin/ban-tin/gui` | `quan-tri-he-thong` | | `{ posts }`: gửi ngay sang Chat các mục bản tin rủi ro mà kênh chưa được báo trong 7 ngày (một tin cho kênh Ban giám đốc, một tin cho kênh của trưởng mỗi đơn vị có mục mới). `posts` là số tin đã xếp gửi, `0` khi không có mục mới. `403`, `409` Chat chưa bật, `502` |
| `POST /api/admin/ekg/sync` | `quan-tri-he-thong` | | `{ nodes, edges, inserted, closed, version, at }`: đồng bộ đồ thị tri thức ngay (sau khi nhập CSV). `403`, `502` chưa đồng bộ được |
| `GET /api/apps` | Người đăng nhập | | Các ứng dụng trên trang **Ứng dụng** theo vai trò; Chat chỉ hiện khi đang chạy |
| `GET /api/chat/user` | Mattermost gọi (máy chủ tới máy chủ) bằng token Keycloak của client `placetflow-chat` | | Thông tin người dùng theo định dạng Mattermost đọc được khi đăng nhập |
| `POST /noi-bo/chat/lenh` | Mattermost gọi trong mạng Docker khi có người gõ lệnh `/` của trợ lý (cổng công khai trả `404` cho `/noi-bo/*`); kiểm bằng token của lệnh mà Mattermost gửi kèm | form `token, user_id, channel_id, channel_name, command, text` | `{ response_type: 'ephemeral', text }`: trợ lý chỉ trả lời người gõ lệnh, bằng quyền của tài khoản công ty liên kết với tài khoản chat; lệnh AI (`/hoi`) trả `Đang tra cứu…` ngay rồi gửi câu trả lời sau. `401 Lệnh không hợp lệ` khi sai token |

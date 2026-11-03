<!-- SPDX-License-Identifier: Apache-2.0 -->
# Định hướng: Nâng cấp DX-OS thành nền tảng điều phối đa quy trình (A–E)

Ngày: 30/10/2026 · Trạng thái: chờ duyệt bản viết

Đây là bản **định hướng** để bám theo khi làm từng phần; mỗi phần sẽ có spec chi tiết riêng trước khi lập plan (phần A đã có). Phần A đã thiết kế cùng đội qua từng mục. Phần B–E là quyết định của Claude theo các nguyên tắc đã chốt ở A, đánh dấu
**[Claude quyết]**. Các câu hỏi còn mở nằm ở mục 13.

## 1. Ý định và lý do

Nguồn: định hướng nâng cấp DX-OS (mục 4.1–4.4), đề thi, thể lệ và Quick guide OLP PMNM 2026.

Ứng dụng hiện chạy một quy trình (giấy xác nhận sinh viên). Lời hứa "một file BPMN là một dịch vụ mới" mới đúng một
nửa: luồng, form và quyền khởi tạo đã sinh từ BPMN, nhưng **luật** là hàm SQL viết tay, **tra hồ sơ** gắn cứng vào
`api.students`, và khoảng 15 chỗ trong BFF/giao diện gắn cứng `ctsv`, `ctsvReview`, `xac-nhan-sinh-vien`.

Bản nâng cấp biến ứng dụng thành **lớp điều phối đa quy trình** nối các "ốc đảo dữ liệu" của phòng ban:

| Phần | Nội dung | Không gian H-P-D-I |
|---|---|---|
| **A** | Lõi đa quy trình: silo dữ liệu + view liên thông, luật DMN, tra dữ liệu khai báo, bộ kiểm tra BPMN/DMN, sổ văn bản dùng chung, hai quy trình mới | [P] [D] |
| **B** | Sàng lọc AI theo tiêu chí khai báo của từng quy trình + eval đa miền | [I] |
| **C** | Giao diện trực quan: danh mục, theo dõi tiến trình, hộp việc có "dữ liệu liên thông", bảng điều hành | [H] [D] |
| **E** | Trình thiết kế quy trình dạng biểu mẫu (sinh BPMN + DMN) | [P] |
| **D** | Trợ lý AI gợi ý quy trình từ mô tả tiếng Việt, điền vào trình thiết kế | [I] |

Thứ tự: **A → B → C → E → D**. B và C cùng dựa trên A, làm song song được. D dựa trên E.

Về tờ trình: commit `e5a94d6` từng xóa luồng mua sắm vì "quá chung chung, khác gì e-Office". Bản nâng cấp giữ tờ trình
nhưng điểm khác biệt nằm ở chỗ e-Office không làm: định mức còn lại tính sống từ silo Tài chính và sổ ghi, rẽ nhánh theo
định mức, phiếu phê duyệt có QR kiểm chứng được.

## 2. Mục tiêu, không làm

**Mục tiêu**
1. Thêm quy trình mới = điền trình thiết kế (E) hoặc tải lên BPMN (+ DMN). SQL chỉ cần khi nối thêm **nguồn dữ liệu
   phòng ban** mới (một view + một dòng đăng ký).
2. Ba quy trình chạy trọn trên cùng lõi: xác nhận sinh viên (đã có, chuyển sang luật DMN), duyệt đề cương, duyệt tờ trình.
3. Dữ liệu phòng ban nằm trong schema riêng, không mở ra ngoài; lớp điều phối chỉ đọc qua view đã đăng ký trong `api`.
4. Mọi văn bản phát hành ghi vào **một** sổ bất biến và xác thực được trên `verify.html`; giấy đã cấp trước migration
   vẫn xác thực được.
5. Tải BPMN/DMN lên không mở đường chạy mã trên Flowable.
6. AI chỉ nâng mức cảnh báo, không bao giờ tự duyệt; mỗi miền có số liệu eval.
7. AI không bao giờ viết XML: AI điền cấu trúc dữ liệu của trình thiết kế, người xem lại, app sinh XML.

**Không làm**
- Trình vẽ BPMN/DMN tự do trong app: `bpmn-js`/`dmn-js` bắt giữ watermark bpmn.io (không thuộc danh sách OSI), và vẽ tự do
  cho phép thứ bộ kiểm tra sẽ từ chối.
- Nhánh song song, vòng lặp tùy ý, sub-process trong trình thiết kế (đi đường tải file nâng cao).
- Chữ ký số; đưa lên Internet (giữ như spec 26/10).

## 3. Ràng buộc chung

- Mỗi file mới có dòng `SPDX-License-Identifier` (giá trị `Apache-2.0`) (file dữ liệu/PDF mẫu khai trong `REUSE.toml`); cập nhật
  `CHANGELOG.md`, `README.md`, `docs/guides/them-quy-trinh.md`, `docs/architecture.md` theo từng phần.
- Thư viện mới chỉ dùng giấy phép OSI tương thích Apache-2.0; ghi vào README mục thư viện.
- Migration chạy lại nhiều lần an toàn (mỗi lần `docker compose up`).
- Không sửa dòng nào của `api.documents`/`api.document_events` (append-only).
- Flowable `flowable/flowable-rest:7.1.0`; LLM `qwen3:4b-instruct` qua Ollama như hiện tại.

## 4. Kết quả thử nghiệm DMN (30/10/2026, trên Flowable 7.1.0 đang chạy)

| Thử | Kết quả |
|---|---|
| Deploy `.bpmn` + `.dmn` chung một deployment (multipart hoặc `.bar`) | ❌ DMN chỉ lưu thành resource, không đăng ký vào DMN engine; chạy báo `No decision found for key` |
| Deploy `.dmn` riêng qua `dmn-api/dmn-repository/deployments`, rồi deploy BPMN | ✅ |
| `serviceTask flowable:type="dmn"`, hit policy COLLECT, tiếng Việt | ✅ Biến tên = khóa decision, giá trị là danh sách `[{reason: …}]`; rỗng khi không có lý do |
| Hit policy FIRST, so sánh số, ô điều kiện tham chiếu biến khác (`< so_tien`), cổng rẽ nhánh `${capDuyet == '…'}` | ✅ Cả 3 tình huống tờ trình rẽ đúng |
| Chạy DMN qua REST `POST dmn-api/dmn-rule/execute` (`decisionKey`, `inputVariables`) | ✅ Trả `resultVariables` (danh sách các dòng khớp) |
| Tham số `parentDeploymentId` khi deploy DMN | Bị bỏ qua; decision được tìm theo khóa, phiên bản mới nhất |

Hệ quả: luật chạy **bên trong BPMN** khi xử lý hồ sơ (hiện trên sơ đồ); "kiểm tra trước khi gửi" (preflight), eval và
"chạy thử" của trình thiết kế gọi cùng DMN qua REST. DMN deploy trước BPMN. Các deployment thử đã xóa.

---

## 5. Phần A — Lõi đa quy trình (đã duyệt, spec riêng)

Chi tiết: [2026-10-30-da-quy-trinh-design.md](2026-10-30-da-quy-trinh-design.md). Tóm tắt những gì B–E dựa vào:

- **Silo + view liên thông**: schema `dao_tao`, `ctsv`, `nhan_su`, `tai_chinh` không mở ra ngoài; view trong `api`
  (`students`, `can_bo`, `hoc_phan`, `dinh_muc_con_lai`); sổ đăng ký `api.nguon_du_lieu` (view, cột, nhãn tiếng Việt,
  phòng ban) là danh sách nguồn duy nhất được tra.
- **Luồng chuẩn khai báo trong BPMN**: `lookup` (dataObject `lookup_<n>_<ten>`) → DMN điều kiện (`screeningRule`) →
  DMN rẽ nhánh (tùy chọn) → `ai-screen` → các bước duyệt (userTask có `decision`, nhóm có thể lấy từ dữ liệu) →
  `lookup` + DMN lại → `issue-document` (`documentTemplate`).
- **Bộ kiểm tra BPMN/DMN** theo danh sách cho phép; API tải lên (DMN trước, BPMN sau) cho vai trò `quan-tri-quy-trinh`.
- **Luật được ghim theo nội dung**: máy chủ đổi khóa DMN thành `<khóa gốc>__<băm>` khi tải lên, nên hồ sơ đang chạy giữ
  luật lúc nộp; dữ liệu tra cứu luôn là dữ liệu sống.
- **Tra dữ liệu an toàn với DMN**: `lookup` luôn đặt đủ biến (mặc định theo kiểu); dòng luật đọc cột tra cứu phải chặn
  `<ten>_found == true` (đã thử: thiếu biến làm gãy instance).
- **`candidateGroups`**: danh sách nhóm tĩnh hoặc đúng một `${bien}`, không trộn.
- **Sổ văn bản dùng chung** cho 4 mẫu (`giay-xac-nhan`, `ban-hanh-de-cuong`, `phieu-phe-duyet` và mẫu chung
  `phieu-xac-nhan-chung` in mọi trường của form — mặc định cho quy trình mới), giữ nguyên băm cũ.
- **Ba quy trình**: xác nhận sinh viên (chuyển sang DMN), duyệt đề cương, duyệt tờ trình.

Bổ sung cho B–E vào view của A: `api.hoc_phan.chuan_dau_ra` (văn bản gộp các CLO, cho AI đọc) và
`api.dinh_muc_con_lai.so_phieu_7_ngay` (phát hiện chia nhỏ tờ trình). Cả hai làm ở phần B.

---

## 6. Phần B — Sàng lọc AI theo từng quy trình [Claude quyết]

Đã làm theo spec [2026-11-01](2026-11-01-sang-loc-ai-theo-quy-trinh-design.md), khác bản này ở các điểm ghi trong §3 của spec đó.

### 6.1 Tiêu chí khai báo (Rule-Driven Prompting)

Khung prompt cố định trong `screening.js` (dữ liệu không phải chỉ dẫn; mặc định không cảnh báo; chỉ cảnh báo khi nội
dung nói **rõ** một nhóm; nêu số nhóm; một câu tiếng Việt; gọi tool đúng một lần). Phần thay đổi theo quy trình khai báo
trong BPMN:

| `dataObject` | Nội dung |
|---|---|
| `screeningCriteria` | Các nhóm cần lưu ý, mỗi dòng một nhóm, kèm ví dụ ngắn. Ví dụ xác nhận sinh viên: chính là các nhóm (a)–(d) đang có |
| `screeningNormal` | (tùy chọn) các trường hợp bình thường, không cảnh báo |
| `screeningFields` | Trường văn bản cho AI đọc, mặc định `title,note` |
| `screeningContext` | Tên các nhóm biến `lookup` đưa vào làm hồ sơ đối chiếu, vd. `hp,cb` |
| `screeningAttachment` | `true` nếu AI đọc nội dung file `attachment` |

Không có `screeningCriteria` → không gọi LLM, nhãn chỉ theo luật (như phần A). Bộ chặn câu ra lệnh (`aimsAtSystem`)
giữ nguyên cho mọi quy trình. Kết quả vẫn chỉ nâng mức (`can-luu-y`), `verdictFrom` không đổi.

### 6.2 Đọc file đính kèm (đề cương)

- Trích văn bản PDF bằng `pdfjs-dist` (Apache-2.0) trong BFF, cắt 6000 ký tự đầu (giới hạn ngữ cảnh model 4B), bỏ
  ký tự `<>` như hiện tại. File không phải PDF hoặc không trích được → AI ghi "không đọc được tệp", nhãn `can-luu-y`.
- Tiêu chí đề cương: thiếu mục tiêu học phần; chuẩn đầu ra trong đề cương không khớp danh mục (`hp_chuan_dau_ra`);
  phân bổ giờ không tương ứng số tín chỉ; thiếu phương pháp đánh giá; nội dung không thuộc học phần đã chọn.
- Tiêu chí tờ trình: nội dung không khớp hạng mục; số tiền trong ghi chú khác số khai báo; dấu hiệu chia nhỏ để né
  ngưỡng (AI đọc `dm_so_phieu_7_ngay` và `dm_nguong_truong_phong` trong ngữ cảnh); mua sắm cá nhân.

### 6.3 Eval đa miền

- `eval/screening-cases.json` và `screening-holdout.json` thêm trường `process` (mặc định `xac-nhan-sinh-vien`) và
  `values` (giá trị form). `eval/screening.js` tổng quát: đọc BPMN mới nhất của quy trình, chạy `lookup` + DMN qua REST
  + `ai-screen`, so nhãn.
- Thêm cho mỗi miền mới ≥ 20 ca phát triển + ≥ 10 ca holdout, phủ: luật không đạt, bình thường, từng nhóm tiêu chí,
  câu ra lệnh. Đề cương mẫu là PDF sinh từ văn bản trong `eval/fixtures/` (khai trong `REUSE.toml`).
- Báo cáo theo miền: độ chính xác nhãn, precision/recall AI, thời gian trung bình. Ghi kết quả vào `eval/results/` và
  README. Xác nhận sinh viên không được kém kết quả 26/10.

---

## 7. Phần C — Giao diện trực quan [Claude quyết]

Đã làm theo spec [2026-11-01](2026-11-01-giao-dien-truc-quan-design.md); sơ đồ chỉ xem chuyển sang phần E. `App.vue` (325 dòng) tách thành màn hình riêng:
`Catalog.vue`, `Requests.vue`, `Inbox.vue`, `TaskDetail.vue`, `Documents.vue` (có sẵn), `Admin.vue`, `Dashboard.vue`;
điều hướng bằng hash (`#/hop-viec`) để mở thẳng được, không thêm router.

| Màn | Nội dung |
|---|---|
| **Danh mục quy trình** | Nhóm theo phòng ban (từ `documentation`/`dxos:spec` của BPMN), mỗi thẻ có mô tả, ai được gửi, các bước duyệt, có cấp văn bản hay không |
| **Theo dõi hồ sơ** | Thanh tiến trình các bước (userTask theo thứ tự trong BPMN + lịch sử Flowable): bước đã qua (ai, khi nào), bước hiện tại, bước còn lại; sơ đồ chỉ xem bằng `bpmn-visualization` (Apache-2.0) tô bước hiện tại khi BPMN có phần sơ đồ (DI) |
| **Hộp việc** | Lọc theo quy trình, nhãn AI; duyệt hàng loạt theo quy trình |
| **Chi tiết hồ sơ** | Trái: nội dung đơn, tệp. Phải: **"Dữ liệu liên thông"** — mỗi nhóm `lookup` hiện thành thẻ có nhãn phòng ban nguồn (từ `api.nguon_du_lieu`), vd. "Phòng Đào tạo · Học phần INT3306: 3 tín chỉ, 5 CLO"; kết quả luật DMN theo từng dòng; ý kiến AI |
| **Bảng điều hành** (vai trò duyệt, Ban Giám đốc) | Theo quy trình: số hồ sơ theo trạng thái, thời gian xử lý trung bình, tỉ lệ AI cảnh báo; định mức đã dùng/còn lại theo đơn vị. Biểu đồ cột SVG viết tay, không thêm thư viện |
| **Quản lý quy trình** | Danh sách + tải lên (A), nút mở trình thiết kế (E) |
| **verify.html** | Bố cục theo mẫu văn bản |

Yêu cầu: dùng được trên điện thoại (360 px), bàn phím, tương phản WCAG AA; kiểm tra bằng trình duyệt (ảnh chụp) cho mỗi
màn.

API mới: `GET /api/requests/:id/timeline` (bước + lịch sử), `GET /api/dashboard?processKey=` (số liệu tổng hợp từ lịch
sử Flowable và `api.dinh_muc_con_lai`, lọc theo nhóm người xem).

---

## 8. Phần E — Trình thiết kế quy trình [Claude quyết]

Xem thiết kế chốt: [Phần E](2026-11-01-trinh-thiet-ke-quy-trinh-design.md); không dùng DI, sơ đồ vẽ bằng SVG từ `flowGraph`.

### 8.1 Cấu trúc `ProcessSpec` (JSON, kiểm tra bằng schema)

```
{ key, name, description, department,
  starterGroups: [..],
  fields: [{ id, name, type: string|long|enum|file, required, values?: [{id,name}] }],
  lookups: [{ name, view, column, from }],                 // view/cột từ api.nguon_du_lieu
  rules: [{ when: [{ var, op, value | var }], reason }],   // → DMN COLLECT "<key>_dieuKien"
  routing?: { var: "capDuyet", cases: [{ when: [...], value, reason }], default },  // → DMN FIRST, kết quả capDuyet + lyDoChuyenCap
  approvals: [{ name, group | groupFrom, decisions: [duyet, tu-choi, bo-sung?], onlyIf?: { var, value } }],  // đúng MỘT trong group (1+ nhóm tĩnh) hoặc groupFrom (1 biến)
  ai?: { criteria: [..], normal?: [..], fields: [..], context: [..], attachment: bool },
  document?: { template } }                                // mặc định phieu-xac-nhan-chung
```

### 8.2 Bộ sinh (`app/server/builder.js`, hàm thuần)

`ProcessSpec` → BPMN (theo đúng khung luồng chuẩn của A (spec A §5.6): lookup → DMN → ai-screen → các bước duyệt → lookup → DMN →
issue-document), DMN điều kiện và DMN rẽ nhánh, phần sơ đồ DI theo **bố cục tuyến tính** (luồng chuẩn cố định: mỗi bước cách 160 px theo trục X, nhánh rẽ tách trục Y ±120 px; không dùng thuật toán dàn đồ thị tổng quát như Dagre/ELK), và `dxos:spec` chứa chính `ProcessSpec`
để mở lại. Bộ sinh tự thêm ô `<ten>_found == true` vào mọi dòng luật có đọc cột tra cứu, và sinh đoạn kiểm tra lại sau mỗi bước
duyệt (tra dữ liệu + DMN, không chạy lại AI) như tờ trình ở spec A §5.6. Đầu ra **luôn** qua bộ kiểm tra của A (spec A §5.3; E thêm `dxos:spec` vào danh sách cho phép) (test: mọi spec hợp lệ sinh ra XML hợp lệ). Ba quy trình mẫu được viết
lại thành `ProcessSpec` và sinh ra (giữ file sinh ra trong `app/processes/` để đọc/so sánh).

### 8.3 Giao diện trình thiết kế (6 bước)

1. Thông tin chung, ai được gửi. 2. Trường biểu mẫu. 3. Nguồn dữ liệu (chọn từ danh sách view có nhãn).
4. Luật (bảng giống bảng tính: điều kiện → lý do; biến chọn từ trường form + cột đã tra). 5. Các cấp duyệt, rẽ nhánh
tùy chọn. 6. AI và văn bản phát hành.

Cột bên: sơ đồ xem trước (`bpmn-visualization`). Nút **"Chạy thử"**: nhập giá trị mẫu → chạy `lookup` thật + DMN qua
REST (deploy DMN nháp dưới khóa `nhap_<key>_…`, xóa sau) → hiện lý do và nhánh duyệt. Nút **"Triển khai"** đi qua cùng
API tải lên của A. BPMN không có `dxos:spec` (tải từ công cụ ngoài) chỉ xem, không sửa trong trình thiết kế.

API: `GET /api/admin/builder/catalog` (nguồn dữ liệu, vai trò, mẫu văn bản), `POST /api/admin/builder/preview`
(spec → XML + lỗi + sơ đồ), `POST /api/admin/builder/try` (chạy thử).

---

## 9. Phần D — Trợ lý AI gợi ý quy trình [Claude quyết]

- Quản trị viên mô tả bằng tiếng Việt ("Sinh viên xin miễn giảm học phí, CTSV kiểm tra đối tượng chính sách, Phòng Tài
  chính duyệt…"). LLM gọi tool `propose_process` có tham số là **`ProcessSpec`** (8.1), không phải XML.
- Ngữ cảnh đưa cho LLM: danh sách nguồn dữ liệu (view, cột, nhãn), vai trò, mẫu văn bản, kiểu trường. Tham chiếu ngoài
  danh sách → bị loại khi kiểm tra.
- Model 4B dễ sai khi sinh cả cấu trúc lớn → chia 3 lượt gọi: (1) thông tin chung + trường biểu mẫu, (2) nguồn dữ liệu +
  luật, (3) các cấp duyệt + rẽ nhánh + tiêu chí AI. Mỗi lượt kiểm tra schema; lượt lỗi → giữ phần đã đúng, báo phần
  cần người điền.
- Kết quả **luôn mở trong trình thiết kế** để người xem lại, sửa, chạy thử rồi mới triển khai. Trợ lý không có quyền
  deploy.
- Phần mô tả được coi là dữ liệu (cùng khung chống chèn chỉ dẫn như các trợ lý hiện có).
- Eval: ≥ 10 mô tả mẫu (gồm 3 quy trình đang có) → đo tỉ lệ spec hợp lệ, đúng trường bắt buộc, đúng nguồn dữ liệu, đúng
  nhóm duyệt; ghi vào `eval/results/`.
- Thiết kế chi tiết và kết quả đo: [Phần D](2026-11-02-tro-ly-goi-y-quy-trinh-design.md); số đo ở mục "Trợ lý gợi ý quy trình" của README.

---

## 10. Lỗi và tình huống biên

| Tình huống | Xử lý |
|---|---|
| View trong `lookup_*` lỗi lúc chạy | Worker lỗi → `workerError`; hẹn giờ PT2M đẩy hồ sơ sang người duyệt (như hiện tại) |
| Đổi phiên bản DMN | Khóa ghim theo nội dung (spec A §5.4): hồ sơ đang chạy giữ luật lúc nộp. Trình thiết kế ghi rõ "hồ sơ đang chạy giữ luật cũ" khi số hồ sơ đang chạy > 0 |
| Hai tờ trình duyệt đồng thời | Khóa trong `issue_document` (spec A §5.7) |
| File đề cương bị thay sau khi gửi | `source_sha256` băm file đang lưu lúc cấp; key SeaweedFS không ghi đè |
| Nhóm trưởng rỗng | Luật DMN thêm lý do "chưa có trưởng"; `candidateGroups` rỗng thì không ai thấy, nên luật phải chặn trước |
| PDF đề cương lớn/không trích được | Cắt 6000 ký tự; không trích được → `can-luu-y` kèm lý do |
| LLM không khả dụng | Như hiện tại: nhãn theo luật + "AI không khả dụng"; trợ lý D báo lỗi, trình thiết kế vẫn dùng được tay |
| DMN nháp của "Chạy thử" | Khóa tiền tố `nhap_`, xóa sau khi chạy; dọn các bản sót khi khởi động |

## 11. Kiểm thử

- **A**: theo spec A §7.
- **Unit (node:test)**: `builder.js` (mọi spec mẫu → XML qua bộ kiểm tra; ba quy trình mẫu sinh lại khớp file), schema
  `ProcessSpec`, ghép prompt theo tiêu chí (B), trích PDF (B), timeline/dashboard (C).
- **E2E (`scripts/e2e.sh`)**: tạo một quy trình mới bằng trình thiết kế và chạy trọn; "Chạy thử" dọn DMN nháp.
- **Trình duyệt (Playwright)**: mỗi màn của C và trình thiết kế, cả khổ điện thoại.
- **Eval**: sàng lọc ba miền (B); trợ lý gợi ý quy trình (D).

## 12. Thứ tự làm (mỗi phần một spec chi tiết + một plan, mỗi lớp một commit)

Thứ tự xếp theo phụ thuộc kỹ thuật, không xếp theo hạn nộp (theo yêu cầu của đội). Phần E là khối lớn nhất; để giữ
gọn, bộ sinh dùng bố cục tuyến tính (8.2) và trình thiết kế chỉ hỗ trợ luồng chuẩn.

**A**: theo spec A §8.

**B**: khung prompt + `screening*` dataObject → đọc PDF → ca eval hai miền → chạy eval, ghi kết quả.

**C**: tách `App.vue` → timeline API + theo dõi hồ sơ → chi tiết hồ sơ "dữ liệu liên thông" → hộp việc → bảng điều
hành → danh mục → sơ đồ chỉ xem.

**E**: schema `ProcessSpec` → `builder.js` + sinh lại ba quy trình mẫu → API preview/try → giao diện 6 bước.

**D**: tool `propose_process` 3 lượt → nối vào trình thiết kế → eval.

## 13. Câu hỏi còn mở

1. **Sơ đồ khi BPMN không có DI**: các BPMN hiện tại không có phần sơ đồ. Phương án đề xuất: sinh lại ba quy trình mẫu
   bằng trình thiết kế (E) để có DI; trước khi có E, màn theo dõi chỉ dùng thanh tiến trình. Xem thiết kế chốt: [Phần E](2026-11-01-trinh-thiet-ke-quy-trinh-design.md); không dùng DI, sơ đồ vẽ bằng SVG từ `flowGraph`.
2. **Bảng điều hành ai xem được**: đề xuất người duyệt thấy quy trình nhóm mình tham gia, Ban Giám đốc thấy tất cả.
3. **Đọc PDF**: giới hạn 6000 ký tự có thể bỏ sót phần cuối đề cương (phương pháp đánh giá thường ở cuối). Phương án:
   trích theo mục (tìm tiêu đề "Mục tiêu", "Chuẩn đầu ra", "Đánh giá") thay vì cắt đầu — quyết khi làm B, dựa trên eval. **Đã quyết:** chia 6000 ký tự theo đề mục (spec phần B §6.1).
4. **Model cho trợ lý D**: `qwen3:4b-instruct` có thể không đủ cho sinh cấu trúc; nếu eval D dưới ngưỡng chấp nhận
   (đề xuất: ≥ 70% spec hợp lệ), cân nhắc model lớn hơn chỉ cho D (máy có GPU, `compose.gpu.yml`). **Đã đo:** `claude-haiku-5-5` đạt 12/12 spec hợp lệ trên bộ đối chứng, vượt ngưỡng 9/12; `qwen3:4b-instruct` chưa đo. Xem [Phần D](2026-11-02-tro-ly-goi-y-quy-trinh-design.md) §11.4 và README.

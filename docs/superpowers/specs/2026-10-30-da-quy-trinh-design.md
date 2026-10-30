<!-- SPDX-License-Identifier: Apache-2.0 -->
# Thiết kế: Lõi đa quy trình, dữ liệu liên thông và sổ văn bản dùng chung (Phần A)

Ngày: 30/10/2026 · Trạng thái: chờ duyệt bản viết · Định hướng chung A–E:
[2026-10-30-nang-cap-da-quy-trinh-design.md](2026-10-30-nang-cap-da-quy-trinh-design.md)

## 1. Ý định và lý do

Nguồn: định hướng nâng cấp DX-OS (file "Lộ trình nâng cấp", mục 4.1–4.4), đề thi, thể lệ và Quick guide OLP PMNM 2026.

Ứng dụng hiện chạy một quy trình (giấy xác nhận sinh viên). Lời hứa "một file BPMN là một dịch vụ mới" mới đúng một
nửa: luồng, form và quyền khởi tạo đã sinh từ BPMN, nhưng **luật** là hàm SQL viết tay, **tra hồ sơ** gắn cứng vào
`api.students`, và khoảng 15 chỗ trong BFF/giao diện gắn cứng `ctsv`, `ctsvReview`, `xac-nhan-sinh-vien`.

Phần A biến ứng dụng thành **lớp điều phối đa quy trình** nối các "ốc đảo dữ liệu" của phòng ban, và chứng minh bằng hai
quy trình mới chạy mà **không có dòng JS/Vue riêng nào cho luồng, form, luật hay quyền**. Văn bản phát hành dùng được mẫu
chung `phieu-xac-nhan-chung` (in mọi trường của form + các cấp đã duyệt); hai mẫu riêng cho đề cương và tờ trình là
phần làm đẹp tùy chọn, không phải điều kiện để quy trình chạy:

- **Duyệt đề cương học phần** (giáo dục, silo Đào tạo + Nhân sự).
- **Duyệt tờ trình** (dùng được cho SME, silo Tài chính + Nhân sự).

Ánh xạ H-P-D-I: luồng, rẽ nhánh và luật khai báo là [P]; view liên thông và định mức tính sống là [D]; AI sàng lọc
(phần B) là [I]; con người luôn là người duyệt cuối (human-in-the-loop).

Về tờ trình: commit `e5a94d6` từng xóa luồng mua sắm vì "quá chung chung, khác gì e-Office". Phần A giữ tờ trình nhưng
điểm khác biệt nằm ở chỗ e-Office không làm: định mức còn lại tính sống từ silo Tài chính và sổ ghi, rẽ nhánh theo
định mức, phiếu phê duyệt có QR kiểm chứng được.

## 2. Mục tiêu, không làm

**Mục tiêu**
1. Thêm quy trình mới = tải lên BPMN (+ DMN). SQL chỉ cần khi nối thêm **nguồn dữ liệu phòng ban** mới (một view + một
   dòng đăng ký).
2. Ba quy trình chạy trọn trên cùng lõi: xác nhận sinh viên (đã có, chuyển sang luật DMN), duyệt đề cương, duyệt tờ trình.
3. Dữ liệu phòng ban nằm trong schema riêng, không mở ra ngoài; lớp điều phối chỉ đọc qua view đã đăng ký trong `api`.
4. Mọi văn bản phát hành (giấy, phiếu ban hành đề cương, phiếu phê duyệt tờ trình) ghi vào **một** sổ bất biến và
   xác thực được trên `verify.html`; giấy đã cấp trước migration vẫn xác thực được.
5. Tải BPMN/DMN lên không mở đường chạy mã trên Flowable.

**Không làm trong phần A** (xem định hướng A–E)
- B: tiêu chí sàng lọc AI theo từng quy trình và eval cho hai miền mới. Phần A chỉ giữ AI cho xác nhận sinh viên.
- C: làm mới giao diện cho trực quan.
- D: AI Process Assistant.
- E: trình thiết kế quy trình dạng biểu mẫu. Phần A chỉ cung cấp API tải lên + bộ kiểm tra mà E dùng lại.
- Trình vẽ BPMN/DMN trong app: không dùng `bpmn-js`/`dmn-js` vì giấy phép bắt giữ watermark bpmn.io (không thuộc
  danh sách OSI).

## 3. Ràng buộc

- Mỗi file mới có dòng `SPDX-License-Identifier` (giá trị `Apache-2.0`); cập nhật `CHANGELOG.md`, `README.md`,
  `docs/guides/them-quy-trinh.md`, `docs/architecture.md`.
- Migration chạy lại nhiều lần an toàn (mỗi lần `docker compose up`).
- Không sửa dòng nào của `api.documents`/`api.document_events` (append-only).
- Flowable `flowable/flowable-rest:7.1.0` như hiện tại.

## 4. Kết quả thử nghiệm DMN (30/10/2026, trên Flowable 7.1.0 đang chạy)

| Thử | Kết quả |
|---|---|
| Deploy `.bpmn` + `.dmn` chung một deployment (multipart hoặc `.bar`) | ❌ DMN chỉ lưu thành resource, không đăng ký vào DMN engine; chạy báo `No decision found for key` |
| Deploy `.dmn` riêng qua `dmn-api/dmn-repository/deployments`, rồi deploy BPMN | ✅ |
| `serviceTask flowable:type="dmn"`, hit policy COLLECT, tiếng Việt | ✅ Biến tên = khóa decision, giá trị là danh sách `[{reason: …}]`; rỗng khi không có lý do |
| Hit policy FIRST, so sánh số, ô điều kiện tham chiếu biến khác (`< so_tien`), cổng rẽ nhánh `${capDuyet == '…'}` | ✅ Cả 3 tình huống tờ trình rẽ đúng |
| Chạy DMN qua REST `POST dmn-api/dmn-rule/execute` (`decisionKey`, `inputVariables`) | ✅ Trả `resultVariables`. (Đường dẫn `dmn-rule-service/…` theo tài liệu cũ không tồn tại) |
| Tham số `parentDeploymentId` khi deploy DMN | Bị bỏ qua; decision được tìm theo khóa, phiên bản mới nhất |
| COLLECT, `hp_found = false` và **không đặt** biến `hp_so_tin_chi` | ❌ Cả instance gãy: `Unknown property used in expression: #{hp_so_tin_chi != soTinChi}` |
| Đặt biến kiểu `null` | ❌ `Variable 'hp_so_tin_chi' has unsupported type: 'null'` |
| Đặt giá trị mặc định (`-1`) nhưng dòng luật không chặn `hp_found` | Chạy, nhưng sinh lý do sai ("Sai tín chỉ" khi không có học phần) |
| Giá trị mặc định + dòng luật chi tiết có ô `hp_found == true` | ✅ Chỉ ra "Không có học phần"; ca hợp lệ ra danh sách rỗng |
| `userTask flowable:candidateGroups="${grp}"` | ✅ Identity link đúng nhóm trong biến |
| Khóa DMN có hậu tố `spikeNul__ef56ab78` | ✅ Biến kết quả COLLECT mang đúng tên khóa có hậu tố |

Hệ quả thiết kế: khi xử lý hồ sơ, luật chạy **bên trong BPMN** (hiện trên sơ đồ, kiểm tra lại trước khi cấp văn bản bằng
cách chạy lại bước tra dữ liệu + DMN). "Kiểm tra trước khi gửi" (preflight) và eval gọi cùng DMN qua REST. DMN deploy
trước BPMN. Khóa DMN được **ghim theo nội dung** (5.4) để luật không trôi với hồ sơ đang chạy. Bước tra dữ liệu luôn đặt
đủ mọi cột với giá trị mặc định, và mọi dòng luật đọc cột tra cứu phải chặn bằng `<ten>_found == true` (5.2, 5.3).
Các deployment thử đã xóa.

## 5. Thiết kế

### 5.1 Dữ liệu liên thông (`app/sql/004_silos.sql`)

**Schema phòng ban** (không có trong `PGRST_DB_SCHEMAS`, chỉ owner đọc):

| Schema | Bảng |
|---|---|
| `dao_tao` | `sinh_vien(mssv, ho_ten, ngay_sinh, lop, khoa, email, tinh_trang)`, `hoc_phan(ma_hp, ten_hp, so_tin_chi, bo_mon)`, `chuan_dau_ra(ma_hp, ma_clo, noi_dung)`, `bo_mon(ma_bm, ten, nhom_truong)` |
| `ctsv` | `ho_so(mssv, bi_ky_luat, diem_ren_luyen)` |
| `nhan_su` | `can_bo(ma_cb, ho_ten, don_vi, bo_mon, chuc_vu)`, `don_vi(ma_dv, ten, nhom_truong)` |
| `tai_chinh` | `dinh_muc(don_vi, nam, han_muc, nguong_truong_phong)` |

`nhom_truong` là tên nhóm Keycloak của trưởng đơn vị/bộ môn (`tp-hcth`, `tbm-cntt`, …).

**View trong `api`** (thứ duy nhất lớp điều phối thấy):
- `api.students`: giữ **nguyên tên và cột** (`student_id, full_name, birth_date, class_name, faculty, email, status,
  disciplined`), ghép `dao_tao.sinh_vien` + `ctsv.ho_so`; thêm cột `so_giay_vay_von`, `so_giay_nvqs` (số giấy chưa
  thu hồi trong học kỳ, thay `quota_used` trong luật; cột số để DMN so sánh trực tiếp). Lọc như RLS cũ: sinh viên thấy
  dòng mình, `ctsv` thấy tất cả, `app_service` thấy tất cả (view `security_barrier`, owner-rights).
- `api.dt_sinh_vien`: view đơn bảng ghi được trên `dao_tao.sinh_vien` (tên cột tiếng Anh như CSV hiện có) cho
  `scripts/import-csv.sh` (upsert `ON CONFLICT` trên view đơn giản). Kỷ luật thuộc silo CTSV, không nhập qua đây.
- `api.can_bo`: cán bộ + `nhom_truong_don_vi` + `nhom_truong_bo_mon`.
- `api.hoc_phan`: học phần + `so_clo` (số chuẩn đầu ra) + `nhom_truong_bo_mon`.
- `api.dinh_muc_con_lai(don_vi, nam, han_muc, nguong_truong_phong, da_duyet, con_lai)`: chỉ năm hiện tại;
  `da_duyet` = tổng `metadata.so_tien` của văn bản `phieu-phe-duyet` chưa thu hồi của đơn vị trong năm (mục 5.7).

**Sổ đăng ký nguồn dữ liệu** `api.nguon_du_lieu(view, nhan, phong_ban, cot_khoa, cot jsonb)`: danh sách view được phép
tra (`cot` = tên cột + nhãn tiếng Việt + kiểu `text|number|boolean`). Worker `lookup` và bộ kiểm tra chỉ chấp nhận
view/cột có trong bảng này, nên BPMN không tra được `api.documents` hay view nội bộ khác bằng token dịch vụ. Các view đã
đăng ký trả cột bằng `coalesce` (không có NULL), vì Flowable không nhận biến kiểu `null`.

**Chuyển dữ liệu**: nếu `api.students` còn là bảng → chép sang `dao_tao.sinh_vien` + `ctsv.ho_so` (`ON CONFLICT DO
NOTHING`), bỏ khóa ngoại `api.documents.student_id → api.students`, xóa bảng, tạo view. Lần chạy sau thấy view thì bỏ
qua bước chép.

**Dữ liệu mẫu**: khoảng 10 học phần (2 bộ môn: CNTT, QTKD) kèm chuẩn đầu ra, trong đó 1 học phần chưa có chuẩn đầu ra;
cán bộ của 3 đơn vị (HCTH, QTVT, khoa CNTT); định mức năm hiện tại cho 2 đơn vị (1 đơn vị không có định mức).

`check_eligibility` bị xóa (luật chuyển sang DMN, mục 5.6).

### 5.2 Quy ước khai báo trong BPMN

| Khai báo | Ý nghĩa |
|---|---|
| `dataObject lookup_<n>_<ten> = "<view>:<cot>=<bien>"` | Bước `lookup` gọi `/data/<view>?<cot>=eq.<giá trị biến>`, lấy dòng đầu, đặt `<ten>_found` (boolean) và `<ten>_<cột>` cho **mọi cột khai trong `api.nguon_du_lieu`**, kể cả khi không tìm thấy (mặc định theo kiểu: `""`, `0`, `false`). Chạy theo thứ tự `<n>`, nên bước sau dùng được biến của bước trước. `ten` khớp `^[a-z_]+$`, biến cho phép camelCase; BFF tự dựng và mã hóa URL |
| Dòng luật DMN đọc `<ten>_<cột>` | Phải có ô `<ten>_found == true` trên cùng dòng (bộ kiểm tra bắt buộc), để giá trị mặc định không sinh lý do sai |
| `dataObject screeningRule = "<khóa DMN điều kiện>"` | Tên biến chứa danh sách lý do không đạt (rỗng = đạt). Dùng cho nhãn sàng lọc, chặn duyệt khi không đạt mà thiếu `exceptionNote` |
| `dataObject documentTemplate = "giay-xac-nhan" \| "ban-hanh-de-cuong" \| "phieu-phe-duyet" \| "phieu-xac-nhan-chung"` | Mẫu văn bản của bước `issue-document`; không khai → `phieu-xac-nhan-chung` |
| `userTask` có trường `decision` | Là **bước duyệt**: hiện nhãn sàng lọc, được duyệt hàng loạt (`decision = duyet`), ghi `lastApprover`, `lastApproverGroup` |
| Trường `decision` có giá trị `bo-sung` | Bật "soạn câu hỏi bổ sung" bằng AI |
| `userTask flowable:assignee="${initiator}"` | Bước người gửi bổ sung hồ sơ |
| `candidateGroups` | **Hoặc** danh sách nhóm tĩnh cách nhau bởi dấu phẩy (`phong-dao-tao` hay `ctsv,phong-dao-tao`), **hoặc** đúng một biến `${bien}` (vd. `${cb_nhom_truong_don_vi}`) để trưởng đơn vị chỉ thấy hồ sơ của đơn vị mình. Không trộn biến với nhóm tĩnh |
| Khóa DMN | Tác giả viết khóa gốc duy nhất toàn hệ thống: `<tenQuyTrinhCamel>_<muc>`, vd. `toTrinh_capDuyet`. `__` là dành riêng cho hậu tố phiên bản do máy chủ gắn (5.4) |

Topic worker: `lookup` (mới), `ai-screen`, `issue-document`.

### 5.3 Bộ kiểm tra BPMN/DMN (`app/server/validate.js`)

Tải BPMN lên = chạy mã trên Flowable nếu không chặn. Mọi BPMN/DMN (tải lên qua API **và** tự deploy lúc khởi động) qua
bộ kiểm tra theo **danh sách cho phép**:

- Phần tử BPMN được phép: `definitions, process, documentation, extensionElements, startEvent, endEvent, userTask,
  exclusiveGateway, sequenceFlow, conditionExpression, dataObject, boundaryEvent, timerEventDefinition,
  timeDuration, flowable:formProperty, flowable:value, flowable:field, flowable:string`, các phần tử sơ đồ
  `bpmndi:*, dc:*, di:*`, và `serviceTask` chỉ khi `flowable:type="external-worker"` với topic ∈ {`lookup`,
  `ai-screen`, `issue-document`} hoặc `flowable:type="dmn"` (chỉ field `decisionTableReferenceKey`, `sameDeployment`).
  Không có trong danh sách → từ chối.
- Bị từ chối rõ: `scriptTask`, `flowable:class`, `flowable:delegateExpression`, `flowable:expression`,
  `flowable:resultVariable` trên serviceTask, mọi listener, `callActivity`.
- Biểu thức `${…}` ở bất kỳ đâu phải khớp một trong: so sánh `${bien op hằng}` (op ∈ `== != < > <= >=`, hằng là chuỗi
  `'…'` không chứa `'`/`$`/`{`, số nguyên, `true`/`false`), hoặc `${bien}` **chiếm trọn** giá trị thuộc tính (assignee,
  candidateGroups). `candidateGroups` theo đúng một trong hai dạng ở 5.2.
- `lookup_*`: view/cột có trong `api.nguon_du_lieu`. Mọi `decisionTableReferenceKey` (khóa gốc, không chứa `__`) phải có
  trong các DMN tải lên cùng lần.
- DMN: chỉ `definitions, decision, decisionTable, input, inputExpression, output, rule, inputEntry, outputEntry,
  text, description`; `inputExpression` là tên biến; ô `inputEntry` là `-`, so sánh với hằng hoặc tên biến
  (`< so_tien`, `!= "dang-hoc"`, `== true`); `outputEntry` là hằng. Dòng nào có ô khác `-` trên input `<ten>_<cột>` thì
  input `<ten>_found` của dòng đó phải là `== true`.
- Giới hạn: mỗi file ≤ 256 KB; ≤ 10 file mỗi lần tải; khóa process khớp `^[a-z][a-z0-9-]*$`.
- Lỗi trả về tiếng Việt, nêu phần tử/biểu thức vi phạm.

Ba BPMN mẫu và các DMN đi kèm phải qua bộ kiểm tra (có test).

### 5.4 Lõi đa quy trình (BFF + giao diện)

| Hiện tại | Sau phần A |
|---|---|
| `isStaff = roles.includes('ctsv')` | Tab "Việc cần xử lý" luôn có; rỗng thì báo trống |
| `taskDefinitionKey === 'ctsvReview'` | Bước duyệt theo quy ước 5.2 (form có `decision`) |
| Kiểm tra `roles.includes('ctsv')` (duyệt hàng loạt, câu hỏi bổ sung) | Vai trò người dùng ∩ `candidateGroups` của chính task đó (identity links Flowable) |
| `ctsvReview_by` | `lastApprover`, `lastApproverGroup` (nhóm đầu tiên trong `candidateGroups` của task mà người duyệt thuộc về); giữ `<taskKey>_by` như cũ |
| Insights gắn `xac-nhan-sinh-vien`, nhóm `ctsv` | Tham số `processKey`; nhóm = vai trò của người xem |
| Thu hồi chỉ `ctsv` | Vai trò ∋ `issuer_group` của văn bản |
| Nhãn loại giấy lấy từ `xac-nhan-sinh-vien` mới nhất | Lấy từ quy trình gốc của văn bản (`process_key`) |
| Preflight gọi hàm SQL luật | Chạy `lookup` (cùng mã với worker) rồi DMN qua REST `dmn-rule/execute` |
| `readScreeningRule` chỉ nhận `^[a-z_]+$` | Nhận khóa DMN `^[a-zA-Z][a-zA-Z0-9_]*$` |
| `screening.js` luôn chạy `runRule` (SQL) + LLM | Đọc danh sách lý do từ biến `screeningRule` (DMN đã chạy trước). Quy trình chưa có tiêu chí AI (phần B) → không gọi LLM, nhãn chỉ theo luật (`hop-le`/`khong-du-dieu-kien`). Xác nhận sinh viên giữ AI đọc ghi chú như cũ |
| `issuing.js` gọi lại `runRule` | BPMN đã chạy lại `lookup` + DMN trước `issue-document`; worker đọc lý do từ biến, giữ quy tắc `exceptionNote` (`ruleBlock`) |
| `requestGuidance` viết "phòng CTSV", "giấy" | Dùng tên task đang chờ và tên mẫu văn bản |
| Giao diện: tiêu đề "Phòng CTSV duyệt" | Tên task từ BPMN |

**Worker `lookup`** (`app/server/lookup.js`): đọc các biến `lookup_*` của instance, chạy tuần tự, trả biến kết quả.
Luôn đặt `<ten>_found` và **mọi** cột khai trong `api.nguon_du_lieu`; không tìm thấy dòng hoặc giá trị `null` → mặc định
theo kiểu khai báo (`text` → `""`, `number` → `0`, `boolean` → `false`). Kiểu Flowable: `number` nguyên → `long`, có phần
thập phân → `double`. Lỗi gateway → để `startWorker` ghi `workerError` như hiện tại.

**Ghim phiên bản luật** (chống "trôi luật"): khi tải lên, máy chủ băm SHA-256 nội dung từng DMN, đổi `decision id` thành
`<khóa gốc>__<8 ký tự băm>` và thay mọi chỗ BPMN tham chiếu khóa gốc (`decisionTableReferenceKey`, giá trị
`screeningRule`) bằng khóa có hậu tố, rồi mới deploy. Hệ quả:
- Hồ sơ đang chạy giữ phiên bản BPMN của nó, nên giữ đúng DMN lúc nộp đơn, kể cả ở lần kiểm tra lại trước khi cấp văn
  bản. Hồ sơ mới dùng BPMN mới nhất và DMN mới.
- Tải lại DMN y hệt → cùng khóa, không sinh bản mới.
- Preflight và eval đọc khóa có hậu tố từ BPMN mới nhất.
- Dữ liệu tra cứu (định mức còn lại, tình trạng sinh viên) vẫn **luôn là dữ liệu sống**; chỉ luật được ghim.
- Không xóa DMN cũ khi còn định nghĩa BPMN tham chiếu.

**API quản lý quy trình** (vai trò `quan-tri-quy-trinh`):
- `GET /api/admin/processes`: khóa, tên, phiên bản, ngày deploy, số instance đang chạy.
- `POST /api/admin/processes` (multipart, 1 `.bpmn20.xml` + 0..N `.dmn`): kiểm tra (5.3) tất cả trước; deploy DMN qua
  route mới `/workflow-dmn/*` rồi BPMN. BPMN lỗi sau khi DMN đã deploy → trả lỗi nói rõ DMN đã lên (DMN mồ côi vô hại).
- Gateway: route `/workflow-dmn/*` → `/flowable-rest/dmn-api/*`, chỉ token dịch vụ như `/workflow/*`.
- Khởi động: tự deploy `app/processes/*.dmn` rồi `*.bpmn20.xml` (khóa chưa có), qua cùng bộ kiểm tra.
  `scripts/deploy-process.sh` nhận thêm file `.dmn`.

**Giao diện tối thiểu**: trang "Quản lý quy trình" (danh sách + tải lên + hiện lỗi kiểm tra); tab theo quy ước mới.

### 5.5 Vai trò và tài khoản (Keycloak `realm-dxos.json`)

Giữ `sinh-vien`, `ctsv` và tài khoản cũ. Thêm vai trò: `giang-vien`, `phong-dao-tao`, `nhan-vien`, `ban-giam-doc`,
`quan-tri-quy-trinh`, và nhóm trưởng theo đơn vị: `tbm-cntt`, `tbm-qtkd`, `tp-hcth`, `tp-qtvt`.

Tài khoản demo (username = `ma_cb` trong `nhan_su.can_bo`, mật khẩu `DEMO_USER_PASSWORD`): một giảng viên CNTT, một
giảng viên QTKD, trưởng bộ môn CNTT, cán bộ Phòng Đào tạo, nhân viên HCTH, nhân viên QTVT, trưởng phòng HCTH, trưởng
phòng QTVT, Ban Giám đốc, quản trị quy trình.

### 5.6 Ba quy trình

**Xác nhận sinh viên** (sửa): `start → lookup (sv: students:student_id=initiator) → DMN xacNhanSV_dieuKien →
ai-screen → ctsvReview → … → lookup → DMN → issue-document (giay-xac-nhan)`. Luật DMN: không tìm thấy; không đang
học; đang bị kỷ luật; `docType == "vay-von"` và `sv_so_giay_vay_von > 0` (tương tự `nvqs`).
Kết quả sàng lọc phải giống luật SQL cũ trên bộ eval hiện có.

**Duyệt đề cương** (`duyet-de-cuong`, người gửi `giang-vien`): form `maHocPhan, namHoc (enum), soTinChi (long),
title, note, attachment` (bắt buộc).
`lookup (cb: can_bo:ma_cb=initiator, hp: hoc_phan:ma_hp=maHocPhan) → DMN deCuong_dieuKien → ai-screen →
Trưởng bộ môn duyệt (candidateGroups ${hp_nhom_truong_bo_mon}; duyet/tu-choi/bo-sung) → Phòng Đào tạo duyệt
(phong-dao-tao) → lookup → DMN → issue-document (ban-hanh-de-cuong)`.
Luật: không có học phần; giảng viên không thuộc bộ môn phụ trách; số tín chỉ ≠ danh mục; học phần chưa có chuẩn đầu ra;
bộ môn chưa có trưởng.

**Duyệt tờ trình** (`duyet-to-trinh`, người gửi `nhan-vien`): form `title, hangMuc (enum: thiet-bi, van-phong-pham,
dich-vu, cong-tac-phi), soTien (long), note, attachment` (tùy chọn).
```
lookup → DMN dieuKien → DMN capDuyet → ai-screen → ◇ capDuyet
  ├─ truong-phong → Trưởng phòng duyệt ──(duyet)──► [Kiểm tra lại: lookup → DMN dieuKien → DMN capDuyet]
  │                                                   ◇ capDuyet == 'ban-giam-doc' → Ban Giám đốc
  │                                                   ◇ còn lại → issue-document
  └─ ban-giam-doc → Ban Giám đốc duyệt ──(duyet)──► lookup → DMN dieuKien → issue-document
issue-document: issued = false do 'dinh-muc:' → quay về [Kiểm tra lại] (không chạy lại ai-screen)
                issued = false lỗi khác     → về bước duyệt vừa xong (như quy trình hiện tại)
```
Nhóm Trưởng phòng là `${cb_nhom_truong_don_vi}`. Luật điều kiện: không tìm thấy cán bộ; đơn vị chưa có định mức năm nay;
đơn vị chưa có trưởng. Luật cấp duyệt (FIRST, hai cột kết quả `capDuyet`, `lyDoChuyenCap`):
`soTien > dm_con_lai` → `ban-giam-doc`, "Vượt định mức còn lại của đơn vị"; `soTien > dm_nguong_truong_phong` →
`ban-giam-doc`, "Vượt ngưỡng Trưởng phòng được duyệt"; còn lại `truong-phong`, "". Vượt định mức không phải lý do từ chối
mà là lý do lên cấp.

**Chuyển cấp sau khi Trưởng phòng đã duyệt** (định mức vừa bị tờ trình khác dùng): `ai-screen` chỉ chạy một lần sau khi
nộp; vòng quay lại chỉ gồm tra dữ liệu + DMN. Lý do chuyển cấp đến từ chính DMN (`lyDoChuyenCap`), không có mã riêng cho
tờ trình. Quy ước chung: bước duyệt có biến `lyDoChuyenCap` khác rỗng và đã có người duyệt trước đó → BFF gắn nhãn
**"Tự động chuyển cấp: <lý do>"**. Nhãn hiện ở thẻ hồ sơ của người gửi ("Đề nghị của tôi"), hộp việc Ban Giám đốc, và
danh sách "Đã xử lý" của Trưởng phòng (mục mới tối thiểu trong phần A: các việc mình đã duyệt mà hồ sơ chưa kết thúc,
kèm bước đang chờ). Phần C đưa lên dòng thời gian.

### 5.7 Sổ văn bản dùng chung (`app/sql/005_ledger_general.sql`)

Chỉ DDL (trigger append-only chỉ chặn DML), không sửa dòng cũ:
- Đổi tên `student_id` → `holder_id`; sửa `document_event_hash` dùng tên mới (giá trị giữ nguyên ⇒ băm giữ nguyên).
- Bỏ khóa ngoại sang `api.students`, bỏ `CHECK doc_type IN (…)` (thay bằng `doc_type <> ''`).
- Thêm cột NULL được: `process_key, template, issuer_group, metadata jsonb, source_sha256`. Hàm băm niêm phong thêm
  các cột này **sau** các cột cũ; `concat_ws` bỏ qua NULL nên chuỗi băm dòng cũ không đổi.
- `process_key` NULL được hiểu là `xac-nhan-sinh-vien` ở mọi view.
- `issue_document` nhận thêm các trường mới; giữ khóa `pg_advisory_xact_lock` và tính idempotent theo
  `process_instance_id`; `quota_used` chỉ áp cho `giay-xac-nhan`. Khi `metadata ? 'so_tien'`: tính lại `con_lai` trong
  transaction; vượt mà `issuer_group <> 'ban-giam-doc'` → `RAISE 'dinh-muc: …'` (worker trả `issued = false` kèm
  `issueError` dễ hiểu, BPMN quay về bước kiểm tra lại, DMN chuyển lên Ban Giám đốc). Đây là luật nghiệp vụ duy nhất
  trong hàm sổ ghi, có chú thích lý do (chỉ nơi này có khóa). Kiểm tra lại trong BPMN bắt phần lớn trường hợp trước khi
  tới đây; khóa này chỉ chặn tranh chấp trong cùng khoảnh khắc.
- `document_expiry` theo mẫu: giấy 30 ngày/hết học kỳ (như cũ); đề cương hết năm học (31/07 năm sau nếu cấp từ 01/08);
  phiếu 31/12 năm cấp.
- `verify_document`: thêm `process_key`, `template`, `source_sha256`; tên người giữ: sinh viên che như cũ, cán bộ lấy
  tên đầy đủ từ `api.can_bo`; không trả `metadata` (không lộ số tiền).
- `document_list`: người giữ thấy văn bản mình; thành viên `issuer_group` thấy văn bản nhóm mình cấp; `ctsv` thấy giấy
  xác nhận như cũ.

**Mẫu văn bản** (`documents.js`, đăng ký theo tên):

| Mẫu | Người giữ | Nội dung | Băm |
|---|---|---|---|
| `giay-xac-nhan` | sinh viên | như hiện tại | `pdf_sha256` |
| `ban-hanh-de-cuong` | giảng viên | học phần, số tín chỉ, các cấp đã duyệt, mã băm file đề cương gốc, QR | `pdf_sha256` (phiếu) + `source_sha256` (file gốc từ SeaweedFS) |
| `phieu-phe-duyet` | người gửi | nội dung, hạng mục, số tiền, đơn vị, định mức còn lại lúc duyệt, các cấp đã duyệt, QR | `pdf_sha256`; `metadata = {don_vi, so_tien}` |
| `phieu-xac-nhan-chung` | người gửi | tên quy trình, **mọi trường của form** theo thứ tự BPMN (nhãn + giá trị; tệp đính kèm in tên + mã băm), các cấp đã duyệt, QR | `pdf_sha256` (+ `source_sha256` nếu có tệp) |

Mẫu chung là mặc định khi BPMN không khai `documentTemplate`, nên mọi quy trình tạo mới (kể cả từ trình thiết kế ở phần
E) có văn bản QR ngay mà không viết JS. Văn bản dài: tự xuống dòng, sang trang; giá trị dài hơn 500 ký tự bị cắt kèm
dấu "…" (bản đầy đủ nằm trong hồ sơ). `doc_type` của mẫu chung là khóa quy trình.

Các cấp đã duyệt lấy từ lịch sử task Flowable (tên task, người, nhóm, thời gian, ý kiến).

**`verify.html`**: thả bất kỳ file nào → so với `pdf_sha256` hoặc `source_sha256`; hiện loại văn bản, đơn vị/học phần,
ngày cấp, trạng thái; không hiện số tiền.

## 6. Lỗi và tình huống biên

| Tình huống | Xử lý |
|---|---|
| View trong `lookup_*` không tồn tại / sai cột | Bộ kiểm tra chặn lúc tải lên; nếu vẫn lỗi lúc chạy → `workerError`, hẹn giờ PT2M đẩy hồ sơ sang người duyệt (như hiện tại) |
| DMN thiếu khi chạy | Bộ tải lên không cho BPMN tham chiếu khóa DMN chưa có; nếu vẫn thiếu, Flowable báo lỗi và API gửi đơn trả lỗi rõ |
| Đổi phiên bản DMN | Khóa ghim theo nội dung (5.4): hồ sơ đang chạy giữ luật lúc nộp, kể cả lần kiểm tra lại trước khi cấp; hồ sơ mới dùng luật mới |
| Thiếu dữ liệu tra cứu | `lookup` luôn đặt đủ biến với mặc định; dòng luật chi tiết bắt buộc chặn `<ten>_found == true` (đã thử: không có chặn thì instance gãy hoặc sinh lý do sai) |
| Hai tờ trình duyệt đồng thời | Kiểm tra lại trong BPMN + khóa trong `issue_document` (5.7); hồ sơ tự chuyển Ban Giám đốc kèm nhãn "Tự động chuyển cấp" (5.6) |
| File đề cương bị thay sau khi gửi | `source_sha256` băm file đang lưu lúc cấp; key SeaweedFS không ghi đè |
| Nhóm trưởng từ view rỗng (đơn vị không có trưởng) | DMN điều kiện có lý do "Đơn vị/bộ môn chưa có trưởng"; `candidateGroups` rỗng thì không ai thấy, nên luật phải chặn trước |

## 7. Kiểm thử

- **Unit (node:test)**: `validate.js` (BPMN/DMN hợp lệ, từng mẫu tấn công: scriptTask, `flowable:class`, listener,
  `${execution…}`, `${a.b()}`, chuỗi chứa `${`, view ngoài sổ đăng ký, `candidateGroups` trộn biến với nhóm tĩnh, dòng
  DMN đọc cột tra cứu mà thiếu ô `_found == true`, khóa DMN chứa `__`), ghim khóa DMN (cùng nội dung → cùng khóa; BPMN
  được thay đúng mọi chỗ tham chiếu), `lookup.js` (thứ tự, `_found`, mặc định theo kiểu khi không có dòng hoặc giá trị
  null, tên không hợp lệ), mẫu PDF (cả mẫu chung với form nhiều trường, giá trị dài), quy ước bước duyệt, quyền theo
  identity links, nhãn "Tự động chuyển cấp".
- **SQL (`sql/tests/`)**: view silo và lọc quyền; `nguon_du_lieu`; `dinh_muc_con_lai`; migration 005 trên sổ ghi có dữ
  liệu từ 003: `verify_ledger()` vẫn `ok`, `verify_document` id cũ không đổi; chặn vượt định mức; chuyển dữ liệu
  `api.students` chạy hai lần không nhân đôi.
- **E2E (`scripts/e2e.sh`)**: ba quy trình chạy trọn; tờ trình rẽ cả hai nhánh và nhánh vượt định mức khi duyệt đồng
  thời (hồ sơ thứ hai tự chuyển Ban Giám đốc, không chạy lại AI); đề cương: sửa một byte file gốc → xác thực báo không
  khớp; tải BPMN có `scriptTask` → bị từ chối; nhập CSV; preflight trả đúng lý do DMN; tải DMN mới khi có hồ sơ đang chờ
  cấp → hồ sơ đó vẫn theo luật cũ.
- **Eval**: chạy lại `scripts/eval-screening.sh` cho xác nhận sinh viên, kết quả không kém bản 2026-10-26.

## 8. Thứ tự làm (gợi ý cho plan)

1. Thử nghiệm còn thiếu: DMN FIRST có hai cột kết quả đặt được cả hai biến; `ALTER TABLE` + `concat_ws` giữ băm trên sổ
   ghi có dữ liệu thật. (`candidateGroups="${bien}"`, khóa DMN có hậu tố, biến thiếu/null đã thử ở mục 4.)
2. `004_silos.sql` + `nguon_du_lieu` + test SQL + nhập CSV.
3. `validate.js` + `lookup.js` + gateway route DMN + deploy DMN + preflight qua REST.
4. Chuyển xác nhận sinh viên sang lookup + DMN; bỏ chỗ gắn cứng (5.4); e2e + eval xanh.
5. `005_ledger_general.sql` + mẫu văn bản + `verify.html`.
6. Hai quy trình mới + Keycloak + dữ liệu mẫu + e2e.
7. Trang quản lý quy trình + tài liệu (`them-quy-trinh.md` viết lại theo DMN, README, CHANGELOG, architecture).

## 9. Điều chỉnh khi lập plan (30/10/2026)

Các điểm dưới đây phát hiện khi đọc code lúc lập plan ([plan phần A](../plans/2026-10-30-da-quy-trinh.md)) và đã làm theo cột "Plan".

| # | Spec | Plan | Lý do |
|---|---|---|---|
| 1 | File mới `004_silos.sql`, `005_ledger_general.sql` | Đổi tên `002_students.sql` → `002_silos.sql` (mọi silo); sửa `003_ledger.sql` tại chỗ; `004_lien_thong.sql` cho view cần sổ ghi | Mọi file chạy lại mỗi lần `up`: `002`/`003` cũ sẽ lỗi trên `api.students` dạng view và cột `holder_id` |
| 2 | Cột `so_giay_vay_von`, `so_giay_nvqs` trong `api.students` | View riêng `api.han_muc_giay`, tra bằng lookup thứ hai | `api.students` tạo ở `002`, trước bảng sổ ghi |
| 3 | DMN lý do "đơn vị/bộ môn chưa có trưởng" | View trả nhóm dự phòng (`phong-dao-tao`, `ban-giam-doc`); không tìm thấy học phần/cán bộ thì BPMN/DMN chuyển thẳng cấp trên | Task có `candidateGroups` rỗng không ai thấy, hồ sơ kẹt mãi |
| 4 | — | Đầu vào DMN chỉ được là trường **bắt buộc** của form, `initiator`, biến tra cứu; preflight chỉ chạy DMN khi đủ trường bắt buộc | Trường tùy chọn để trống không thành biến ⇒ DMN gãy (đã thử) |
| 5 | Tên lookup `^[a-z_]+$`; `nguon_du_lieu.cot_khoa` | Tên lookup `^[a-z]+$`; bỏ `cot_khoa` | Để `<ten>_<cột>` không mơ hồ; `cot_khoa` không ai dùng |
| 6 | `assignee="${bien}"` | Chỉ `${initiator}` | Chỉ có một cách dùng; hẹp hơn thì an toàn hơn |
| 7 | AI theo tiêu chí ở phần B | Cờ tạm `dataObject aiNoteReview = "true"` cho xác nhận sinh viên | Giữ AI cũ mà không gắn khóa quy trình vào JS; phần B thay bằng `screeningCriteria` |
| 8 | `metadata = {don_vi, so_tien}` | Lấy qua `dataObject ledgerAmount`, `ledgerUnit` (tên biến) | Không đưa tên biến của tờ trình vào JS |
| 9 | Lớp 5 riêng cho mẫu văn bản | Mẫu văn bản làm ở lớp 3; `ban-hanh-de-cuong`, `phieu-phe-duyet` là biến thể có tiêu đề của mẫu chung | Lớp 3 đã phải sửa `issuing.js`; ít mã hơn |
| 10 | "Đã xử lý" của Trưởng phòng | Biến quy trình `approvers` (`,u1,u2,`) + `approvalTrail` (JSON), không claim task | Claim rồi lỗi khi complete sẽ giấu task khỏi cả nhóm |
| 11 | Lỗi worker → `workerError` | Worker `lookup` báo `fail` cho Flowable (thử lại), không hoàn thành job | Hoàn thành job thiếu biến làm DMN phía sau gãy |
| 12 | Cấp lỗi khác → về bước duyệt vừa xong | Tờ trình: mọi lỗi cấp → Ban Giám đốc | Tránh vòng lặp kiểm tra lại ↔ cấp khi lỗi hệ thống kéo dài |
| 13 | Tải lên multipart | JSON `{files:[{name, content}]}`; `deploy-process.sh` gọi API này bằng tài khoản quản trị | Không thêm thư viện multipart; script không còn đi vòng qua bộ kiểm tra |
| 14 | Khởi động chỉ deploy khóa chưa có | Deploy lại gói đóng sẵn khi nội dung đổi (`deploymentName = <key>@<băm>`) | Bản cài cũ đã có `xac-nhan-sinh-vien` dùng hàm SQL |
| 15 | — | Nhập lại realm Keycloak cho bản cài cũ (`--import-realm` không ghi đè realm đã có) | Vai trò/tài khoản mới không tự xuất hiện |
| 16 | Hạn mẫu chung chưa nêu | `phieu-xac-nhan-chung` hết hạn 31/12 năm cấp | Cần một giá trị cho cột `expires_at NOT NULL` |

Phát hiện thêm khi kiểm thử trên engine Flowable 7.1.0: Flowable chọn schema DMN theo nút đầu tiên của tệp, nên một chú thích (dòng SPDX) đứng trước `<definitions>` làm tệp bị kiểm tra theo DMN 1.1 và bị từ chối. Bộ triển khai chỉ gửi phần tử gốc của mỗi tệp DMN; tệp trong kho mã giữ nguyên dòng SPDX.

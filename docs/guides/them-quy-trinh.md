<!-- SPDX-License-Identifier: Apache-2.0 -->
# Thêm một quy trình mới

Thêm một quy trình = một tệp BPMN + các bảng luật DMN, tải lên ở trang **Quản lý quy trình**. Không sửa JS, Vue hay SQL.

Ví dụ xuyên suốt: quy trình **"Duyệt tờ trình"** (khóa `duyet-to-trinh`), có sẵn trong kho mã ở [`app/processes/duyet-to-trinh.bpmn20.xml`](../../app/processes/duyet-to-trinh.bpmn20.xml), [`duyet-to-trinh.dieu-kien.dmn`](../../app/processes/duyet-to-trinh.dieu-kien.dmn) và [`duyet-to-trinh.cap-duyet.dmn`](../../app/processes/duyet-to-trinh.cap-duyet.dmn). Nhân viên gửi tờ trình kèm số tiền; hệ thống tra đơn vị của người gửi và định mức còn lại của đơn vị, luật DMN chọn cấp duyệt (Trưởng phòng hay Ban Giám đốc), người duyệt quyết định, hệ thống cấp phiếu phê duyệt có mã QR.

Cần có: hệ thống đang chạy (`docker compose up -d`, xem [README](../../README.md)), tài khoản có vai trò `quan-tri-quy-trinh` (tài khoản thử `qt.quytrinh`).

## Bước 1. Chọn nguồn dữ liệu

Quy trình chỉ đọc dữ liệu phòng ban qua các view đã đăng ký trong bảng `api.nguon_du_lieu`. Dữ liệu gốc nằm ở schema riêng của từng phòng (`dao_tao`, `ctsv`, `nhan_su`, `tai_chinh`); BPMN không chạm được vào đó.

| View | Phòng ban | Cột (kiểu) |
|---|---|---|
| `students` | Phòng Đào tạo + Phòng CTSV | `student_id`, `full_name`, `class_name`, `faculty`, `status` (text); `disciplined` (boolean) |
| `han_muc_giay` | Sổ văn bản | `student_id` (text); `so_giay_vay_von`, `so_giay_nvqs` (number) |
| `can_bo` | Phòng Tổ chức - Nhân sự | `ma_cb`, `ho_ten`, `don_vi`, `bo_mon`, `chuc_vu`, `nhom_truong_don_vi` (text) |
| `hoc_phan` | Phòng Đào tạo | `ma_hp`, `ten_hp`, `bo_mon`, `nhom_truong_bo_mon` (text); `so_tin_chi`, `so_clo` (number) |
| `dinh_muc_con_lai` | Phòng Kế hoạch - Tài chính | `don_vi` (text); `han_muc`, `nguong_truong_phong`, `da_duyet`, `con_lai` (number) |

`nhom_truong_*` là vai trò Keycloak của người đứng đầu; đơn vị hay bộ môn chưa có trưởng thì view trả nhóm cấp trên (`ban-giam-doc`, `phong-dao-tao`), nên bước duyệt không bao giờ có nhóm rỗng. `dinh_muc_con_lai` tính trực tiếp: định mức năm của Phòng Tài chính trừ các phiếu phê duyệt còn hiệu lực trong sổ văn bản.

Cần nguồn mới: thêm một view trong `app/sql/004_lien_thong.sql` và một dòng đăng ký vào `api.nguon_du_lieu` (tên view, nhãn, phòng ban, các cột kèm kiểu `text`/`number`/`boolean`). Đây là chỗ **duy nhất** cần viết SQL. View không được trả `NULL` (Flowable không có kiểu biến null): dùng `coalesce`.

## Bước 2. Khai báo trong BPMN

Mọi thứ khác nhau giữa các quy trình nằm trong `dataObject` của BPMN:

| dataObject | Giá trị | Ví dụ ở `duyet-to-trinh` |
|---|---|---|
| `lookup_<n>_<ten>` | `view:cột=biến`: tra một dòng của `view` có `cột` bằng giá trị biến. Chạy theo thứ tự `<n>`; kết quả là các biến `<ten>_found` và `<ten>_<cột>` | `lookup_1_cb` = `can_bo:ma_cb=initiator`, `lookup_2_dm` = `dinh_muc_con_lai:don_vi=cb_don_vi` |
| `screeningRule` | Khóa bảng DMN điều kiện (kết quả `reason`); rỗng = đạt | `toTrinh_dieuKien` |
| `documentTemplate` | Mẫu văn bản: `giay-xac-nhan`, `ban-hanh-de-cuong`, `phieu-phe-duyet`, `phieu-xac-nhan-chung` (mặc định) | `phieu-phe-duyet` |
| `ledgerAmount`, `ledgerUnit` | Tên biến số tiền và biến đơn vị ghi vào sổ, để trừ định mức | `soTien`, `cb_don_vi` |
| `aiNoteReview` | `true`: AI đọc mục đích và ghi chú, có thể nâng cảnh báo | (không dùng) |

`<ten>` chỉ gồm chữ thường `a-z`. Tra cứu sau dùng được cột của tra cứu trước (`lookup_2_dm` dùng `cb_don_vi`). Không có dòng nào khớp thì `<ten>_found = false` và mọi cột nhận giá trị mặc định (`''`, `0`, `false`).

Quy ước mà BFF và giao diện dựa vào:

| Quy ước | Ý nghĩa |
|---|---|
| `userTask` có trường `decision` (`duyet`, `tu-choi`, `bo-sung`) | Bước duyệt: ghi người duyệt, nhóm duyệt, vết duyệt; "Duyệt N hồ sơ hợp lệ" chỉ áp dụng cho bước này |
| Trường `comment`, `exceptionNote` | Ý kiến; lý do duyệt ngoại lệ (bắt buộc khi luật điều kiện không đạt mà vẫn duyệt) |
| `userTask` có `flowable:assignee="${initiator}"` | Bước bổ sung của người gửi (khi người duyệt chọn `bo-sung`) |
| `candidateGroups` | Danh sách nhóm cố định (`ban-giam-doc`) hoặc đúng một biến tra cứu (`${cb_nhom_truong_don_vi}`) |
| `flowable:candidateStarterGroups` trên `<process>` | Ai được khởi tạo |
| Trường `title`, `note`, `attachment` | Tiêu đề trong danh sách; ghi chú cho người duyệt; tệp đính kèm (băm SHA-256 của tệp gốc được ghi vào sổ) |
| Kết thúc `end-approved` | "Đã duyệt"; mọi kết thúc khác là "Từ chối" |

Luồng chuẩn:

```
start → lookup → DMN điều kiện → (DMN rẽ nhánh) → ai-screen → duyệt → lookup + DMN lại → issue-document → end-approved
                                                                  └─ bo-sung → bổ sung → lookup …
```

Bước `ai-screen` luôn có (nó gắn nhãn `hop-le` / `khong-du-dieu-kien` theo luật, AI chỉ chạy khi `aiNoteReview = true`), kèm bộ hẹn giờ 2 phút để hồ sơ vẫn đến người duyệt khi worker không chạy. Trước khi cấp, quy trình tra dữ liệu và chạy luật lại: dữ liệu có thể đã đổi trong lúc chờ duyệt. Bước `issue-document` trả `issued`; cổng sau nó đưa lỗi cấp về người duyệt (ở `duyet-to-trinh`: về Ban Giám đốc).

## Bước 3. Viết bảng luật DMN

- **Điều kiện:** hit policy `COLLECT`, một kết quả tên `reason` (chuỗi). Mỗi dòng khớp là một lý do không đạt; hồ sơ vẫn đến người duyệt, luật không tự từ chối thay người.
- **Rẽ nhánh:** hit policy `FIRST`, dòng đầu tiên khớp thắng; dòng cuối toàn `-` làm mặc định. Kết quả được dùng trong `conditionExpression` của BPMN (`${capDuyet == 'truong-phong'}`).
- **Ô điều kiện:** `-` (bỏ qua), hoặc `==`, `!=`, `<`, `>`, `<=`, `>=` với hằng (`"chuỗi"`, số, `true`/`false`) hay tên một biến (`< soTien`). Kết quả chỉ là hằng.
- **Đầu vào:** chỉ trường **bắt buộc** của form, `initiator`, hoặc cột tra cứu. Trường tùy chọn để trống thì không thành biến, bảng luật sẽ lỗi.
- **Cột tra cứu:** dòng nào đọc `<ten>_<cột>` phải có ô `<ten>_found == true` (khi không tìm thấy, cột là giá trị mặc định và sẽ khớp nhầm).

Ba dòng đầu của `toTrinh_capDuyet` (đầu vào: `cb_found`, `dm_found`, `dm_con_lai`, `dm_nguong_truong_phong`):

| `cb_found` | `dm_found` | `dm_con_lai` | `dm_nguong_truong_phong` | `capDuyet` | `lyDoChuyenCap` |
|---|---|---|---|---|---|
| `== false` | - | - | - | `"ban-giam-doc"` | `"Không xác định được đơn vị của người gửi"` |
| - | `== false` | - | - | `"ban-giam-doc"` | `"Đơn vị chưa có định mức năm nay"` |
| - | `== true` | `< soTien` | - | `"ban-giam-doc"` | `"Vượt định mức còn lại của đơn vị"` |

Khi một hồ sơ đã có người duyệt và lần kiểm tra lại chuyển nó lên cấp trên, giao diện hiện "Tự động chuyển cấp" kèm `lyDoChuyenCap`.

## Bước 4. Tải lên

Trên giao diện: đăng nhập `qt.quytrinh`, mục **Quản lý quy trình**, chọn tệp `.bpmn20.xml` cùng các tệp `.dmn` của nó, bấm **Kiểm tra và triển khai**. Hoặc bằng lệnh:

```bash
./scripts/deploy-process.sh app/processes/duyet-to-trinh.bpmn20.xml app/processes/duyet-to-trinh.*.dmn
```

Hệ thống kiểm tra gói, rồi **ghim** mỗi khóa DMN thành `<khóa>__<băm nội dung>` và sửa BPMN theo khóa đã ghim trước khi triển khai (DMN trước, BPMN sau). Hồ sơ đang chạy giữ luật nó bắt đầu với; tải bảng luật mới chỉ áp dụng cho hồ sơ mới. Tệp đặt trong `app/processes/` (tên `<khóa>.bpmn20.xml`, `<khóa>.<tên>.dmn`) được ứng dụng tự triển khai khi khởi động nếu nội dung đổi.

## Bộ kiểm tra từ chối gì

Flowable chạy được mã trong BPMN (script, lớp Java, biểu thức gọi phương thức), nên bộ kiểm tra chỉ nhận những gì DX-OS dùng. Bị từ chối:

- `scriptTask`, `callActivity`, `sendTask`, `businessRuleTask` và mọi phần tử ngoài danh sách cho phép.
- Thuộc tính `flowable:class`, `flowable:delegateExpression`, `flowable:expression`, listener (`executionListener`, `taskListener`), kể cả qua namespace khác (`activiti:`).
- `serviceTask` khác `external-worker` (topic `lookup`, `ai-screen`, `issue-document`) hoặc `dmn`.
- Biểu thức khác phép so sánh một biến với hằng (`${decision == 'duyet'}`) hoặc một biến trần (`${initiator}`).
- `dataObject` lạ, tra cứu vào view chưa đăng ký hay cột không có, trường form trùng tên biến của nền tảng.
- DOCTYPE, processing instruction, tệp lớn hơn 256 KB, lồng quá 32 cấp.

Thông báo lỗi bằng tiếng Việt chỉ rõ phần tử hoặc ô luật sai.

## Khi không thấy như mong đợi

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Tải lên báo lỗi | Đọc thông báo: bộ kiểm tra nêu phần tử, thuộc tính hoặc ô DMN bị từ chối. Lỗi "Flowable từ chối …" là nền tảng không nhận tệp (XML hợp lệ nhưng sai mô hình) |
| Quy trình không hiện trong "Tạo đề nghị" | Vai trò của bạn không nằm trong `candidateStarterGroups`; nhấn **Làm mới** |
| Hồ sơ đứng ở "Hồ sơ đang được xử lý" | Worker `lookup` lỗi và đang thử lại (mỗi phút, sau 3 lần thành job chết). Xem `docker compose logs app \| grep -E "worker failed\|lookup"` |
| DMN lỗi "Unknown property" | Bảng luật đọc một biến không có: thường là trường tùy chọn bị để trống, hoặc cột tra cứu viết sai tên |
| Không ai thấy việc | `candidateGroups` trỏ tới nhóm không ai có; kiểm tra vai trò trong Keycloak và giá trị `nhom_truong_*` của view |
| Mọi hồ sơ đều "Không đủ điều kiện" | Khóa tra cứu không khớp dữ liệu (`<ten>_found = false`): kiểm tra biến dùng làm khóa và dữ liệu trong silo |
| Hồ sơ có dòng "Trợ lý AI không khả dụng" | Ollama chưa tải xong model hoặc chưa chạy; luật vẫn quyết định, người duyệt tự đọc ghi chú |

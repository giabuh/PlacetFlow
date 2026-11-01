<!-- SPDX-License-Identifier: Apache-2.0 -->
# Thiết kế: Phần C — Giao diện trực quan

Ngày: 01/11/2026 · Trạng thái: đã duyệt · Định hướng chung:
[2026-10-30-nang-cap-da-quy-trinh-design.md](2026-10-30-nang-cap-da-quy-trinh-design.md) §7 (phần C, "Claude quyết") ·
Nền giao diện: [2026-10-31-giao-dien-tailwind-design.md](2026-10-31-giao-dien-tailwind-design.md)

## 1. Ý định và lý do

Chủ đề OLP 2026 là "Xây dựng hệ điều hành doanh nghiệp số (DX-OS)". Phần A đã biến ứng dụng thành lớp điều phối đa quy
trình nối dữ liệu các phòng ban. Nhưng người dùng chưa **nhìn thấy** điều đó:
- Người gửi không biết hồ sơ đang ở bước nào và còn mấy bước.
- Người duyệt không thấy dữ liệu đã được tra từ phòng ban nào.
- Lãnh đạo không có số liệu điều hành.
- Thanh bên không đổi khi triển khai quy trình mới.
- Mọi quản trị quy trình đều sửa được quy trình của phòng khác.

Phần C làm những điều đó hiện ra trên giao diện. Nó phục vụ trực tiếp ba tiêu chí chấm sản phẩm:
- **Hoàn thiện (8):** mọi bước của hồ sơ theo dõi được, mở thẳng được bằng đường dẫn.
- **Thân thiện (9):** mỗi vai trò vào là thấy việc của mình.
- **Nguyên gốc (7):** thẻ "Dữ liệu liên thông" cho thấy một hồ sơ được ghép từ dữ liệu của nhiều phòng ban. Một hệ thống
  văn phòng điện tử thông thường không làm được điều này.

Khung trang, token và component đã có từ bản giao diện Tailwind; phần C dùng lại, không đổi phong cách. Câu "giữ phong
cách công văn" ở §7 của định hướng chung đã lỗi thời và được sửa trong phần này.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu**

1. **Đường dẫn mở thẳng:** mỗi trang và mỗi hồ sơ có địa chỉ riêng dạng `#/…`. Nút Back và F5 giữ đúng chỗ.
2. **Tổng quan theo vai trò** là trang mặc định sau đăng nhập. Số liệu thật, chọn được khoảng thời gian.
3. **Theo dõi hồ sơ:** thanh tiến trình các bước (đã qua, hiện tại, còn lại), kèm lịch sử ai làm gì lúc nào.
4. **Dữ liệu liên thông:** màn duyệt hiện mỗi nhóm tra cứu thành một thẻ có nhãn phòng ban nguồn, kèm kết quả luật.
5. **Hộp việc** lọc được theo quy trình và theo nhãn AI. Duyệt hàng loạt áp dụng trong phạm vi đang lọc.
6. **Danh mục quy trình** nhóm theo phòng ban. Mỗi thẻ ghi: mô tả, ai được gửi, các bước duyệt, có cấp văn bản không.
7. **Thanh bên có nhóm "Quy trình"** sinh từ các BPMN mà người dùng được khởi tạo. Triển khai thêm BPMN thì thêm mục.
8. **Quản lý quy trình theo nhóm:**
   - BPMN khai báo nhóm quản lý của mình.
   - Quản trị chỉ thấy và chỉ tải phiên bản mới cho quy trình nhóm mình quản lý.
   - Số liệu của quản trị cũng giới hạn trong các quy trình đó.
9. **Trang kiểm chứng** ghi đúng loại văn bản: giấy xác nhận, quyết định ban hành đề cương, phiếu phê duyệt. Hiện trang
   luôn ghi "Giấy xác nhận sinh viên".

**Không làm lần này**
- Sơ đồ BPMN chỉ xem (`bpmn-visualization`). Ba BPMN hiện tại không có phần sơ đồ (DI). Theo câu hỏi mở số 1 của định
  hướng chung, sơ đồ đến cùng trình thiết kế (phần E), vì E sinh ra DI. Trước E, thanh tiến trình thay cho sơ đồ.
- Tìm kiếm toàn cục ⌘K, thông báo đẩy, chế độ tối.
- Sàng lọc AI theo tiêu chí riêng của từng quy trình (phần B), trình thiết kế (E), trợ lý gợi ý quy trình (D).

**Phản mục tiêu** (làm vậy là hỏng dù chạy được)
- Số liệu giả hoặc ước đoán. Thẻ "so với kỳ trước" chỉ hiện khi kỳ trước có dữ liệu thật.
- Người dùng thấy số liệu, hồ sơ hay dữ liệu phòng ban ngoài quyền của mình.
- Gắn cứng tên quy trình, bước, nhóm hay phòng ban trong code. Mọi thứ đọc từ BPMN và các bảng đăng ký.
- Thêm cách gọi Flowable chưa được kiểm chứng khi đã có cách đã dùng (xem mục 3).

## 3. Ràng buộc

- Giữ ràng buộc chung của định hướng (§3) và của bản giao diện Tailwind: token trong `theme.css`, component trong
  `ui/`, không giá trị viết cứng, không thư viện mới nếu không cần.
- Không thêm vue-router. Điều hướng hash viết tay, khoảng 60 dòng.
- Biểu đồ là SVG viết tay, không thêm thư viện biểu đồ.
- **Chỉ dùng các API Flowable REST mà BFF đang dùng.** Môi trường phát triển hiện không chạy được Flowable để thử API
  mới. Các API đó là:
  - `GET history/historic-process-instances` (có `processDefinitionKey`, sắp xếp, `size`, `startedAfter`);
  - `POST query/historic-process-instances` (có `variables`, `includeProcessVariables`);
  - `GET history/historic-variable-instances`;
  - `POST query/tasks` (có `candidateGroupIn`, `includeProcessVariables`);
  - `GET runtime/tasks`;
  - `GET repository/process-definitions` và `…/resourcedata`;
  - `GET repository/process-definitions/:id/identitylinks`.

  Lịch sử duyệt lấy từ biến `approvalTrail` mà BFF đã ghi ở mỗi bước duyệt (`step`, `by`, `group`, `at`, `decision`,
  `comment`). Lịch sử bổ sung lấy từ `revisionHistory`. Không cần truy vấn lịch sử task của Flowable.
- Mọi API mới lọc theo quyền **ở BFF**, trước khi trả dữ liệu. Không tin bộ lọc gửi từ trình duyệt.
- BPMN mới vẫn qua bộ kiểm tra theo danh sách cho phép. Ba khai báo mới thêm vào danh sách đó (mục 5.7).
- Migration chạy lại an toàn. Bảng mới có `REVOKE` / `GRANT` đúng như các bảng đăng ký hiện có.

## 4. Các cách đã cân nhắc

| Vấn đề | Cách chọn | Cách bỏ và lý do |
|---|---|---|
| Nguồn số liệu điều hành | Tính khi được hỏi, từ lịch sử Flowable (các API ở mục 3) và sổ văn bản; giới hạn 90 ngày và 1000 hồ sơ mỗi lần | Bảng tổng hợp do worker ghi: cần listener trong BPMN, trái với bộ kiểm tra. Đọc thẳng bảng nội bộ của Flowable: gắn vào chi tiết nội bộ, vỡ khi nâng cấp Flowable |
| Nhãn vai trò, nhóm ("tp-hcth" → "Trưởng phòng Hành chính - Tổng hợp") | Bảng đăng ký `api.vai_tro` trong PostgreSQL, giống `api.nguon_du_lieu` | Gọi API quản trị Keycloak: BFF phải giữ thêm mật khẩu quản trị. Viết sẵn trong giao diện: không đổi theo dữ liệu |
| Nhóm quản lý quy trình | Khai báo trong BPMN (`quanLyNhom`) và kiểm tra lúc tải lên | Ghi người tải lên vào tên bản triển khai: quy trình đóng gói sẵn không có người tải; đổi người là mất quyền |
| Các bước của hồ sơ | Đọc đồ thị BPMN (hàm thuần) và ghép với `approvalTrail` | Truy vấn lịch sử hoạt động của Flowable: API chưa kiểm chứng ở đây |
| Điều hướng | Hash viết tay | vue-router: thêm thư viện cho khoảng 10 đường dẫn |

## 5. Thiết kế

### 5.1 Đường dẫn

| Đường dẫn | Màn hình |
|---|---|
| `#/tong-quan` (mặc định) | Tổng quan theo vai trò |
| `#/quy-trinh` | Danh mục quy trình |
| `#/quy-trinh/<khóa>` | Biểu mẫu gửi đề nghị của quy trình đó |
| `#/de-nghi` | Đề nghị của tôi |
| `#/de-nghi/<mã quy trình chạy>` | Theo dõi một hồ sơ của tôi |
| `#/viec` | Hộp việc |
| `#/viec/<mã việc>` | Màn duyệt hoặc bổ sung một hồ sơ |
| `#/van-ban` | Văn bản |
| `#/vuong-mac` | Vướng mắc |
| `#/quan-ly` | Quản lý quy trình |

- Đường dẫn lạ, hoặc trang ngoài quyền (ví dụ `#/quan-ly` của người không phải quản trị), đưa về `#/tong-quan`.
- Mở thẳng `#/viec/<mã>` mà không có quyền thì hiện lỗi 403 của BFF và nút về hộp việc.
- Đổi trang thì đổi `document.title` thành "<Trang> · DX-OS". Nút Back của trình duyệt quay lại trang trước.
- Các trạng thái hiện có giữ nguyên: biểu mẫu đang điền giữ khi đổi trang; ý kiến đang soạn giữ khi bấm lại hộp việc.

### 5.2 Thanh bên

- Nhóm **"Không gian"**: Tổng quan, Đề nghị của tôi, Hộp việc (kèm số việc), Văn bản.
- Nhóm **"Quy trình"**:
  - Mỗi quy trình người dùng được khởi tạo là một mục, sinh từ `/api/processes`. Mục dẫn tới `#/quy-trinh/<khóa>`.
  - Mục cuối "Tất cả quy trình" dẫn tới danh mục.
  - Không được khởi tạo quy trình nào thì ẩn cả nhóm.
- Nhóm **"Quản lý"**: Vướng mắc, Quản lý quy trình, như hiện nay.
- Khối đơn vị dưới logo ghi nhãn vai trò chính lấy từ `api.vai_tro`. Ví dụ: "Cán bộ Công tác sinh viên".

### 5.3 Tổng quan theo vai trò

API: `GET /api/overview?days=7|30|90`. Mặc định 30 ngày. Giá trị khác bị từ chối (400).

BFF chọn **một** góc nhìn theo thứ tự ưu tiên: quản trị → lãnh đạo → người duyệt → người gửi. Người có nhiều vai trò
thấy góc nhìn cao nhất. Đề nghị riêng của họ vẫn ở "Đề nghị của tôi".

| Góc nhìn | Ai | Phạm vi quy trình |
|---|---|---|
| `admin` | có `quan-tri-quy-trinh` | các quy trình người đó quản lý (mục 5.7) |
| `leader` | có `ban-giam-doc` | mọi quy trình |
| `reviewer` | có việc đang chờ, hoặc đã từng duyệt, hoặc thuộc nhóm duyệt cố định của quy trình | các quy trình đó |
| `requester` | mọi người còn lại | đề nghị của chính họ |

Phạm vi của người duyệt là hợp của ba nguồn:
- nhóm duyệt cố định trong BPMN (`reviewGroups`, đã có);
- quy trình của các việc đang chờ họ (`query/tasks`);
- quy trình có tên họ trong biến `approvers`.

Nhờ vậy trưởng phòng được giao việc qua nhóm động (`${cb_nhom_truong_don_vi}`) vẫn thấy quy trình tờ trình.

**Bốn thẻ số liệu**

| Góc nhìn | Thẻ 1 | Thẻ 2 | Thẻ 3 (theo kỳ) | Thẻ 4 (theo kỳ) |
|---|---|---|---|---|
| requester | Đề nghị đang xử lý | Cần tôi bổ sung | Văn bản còn hiệu lực | Đề nghị hoàn tất trong kỳ |
| reviewer | Việc đang chờ tôi | AI đánh giá "Hợp lệ", duyệt nhanh được | Tôi đã xử lý trong kỳ | Văn bản nhóm tôi cấp trong kỳ |
| leader, admin | Hồ sơ đang chạy | Hồ sơ chờ quá 3 ngày | Hồ sơ hoàn tất trong kỳ | Văn bản đã cấp trong kỳ |

- Thẻ "theo kỳ" có dòng so sánh với kỳ trước liền kề cùng độ dài. Ví dụ: "↗ 12% so với 30 ngày trước". Kỳ trước bằng 0
  thì ghi "Kỳ trước: 0", không ghi phần trăm.
- Thẻ trạng thái hiện tại không có kỳ trước, nên ghi một dòng giải thích. Ví dụ: "3 việc quá 3 ngày".

**Biểu đồ** (SVG, có `role="img"` và `aria-label` tóm tắt số liệu; dưới biểu đồ có bảng số liệu ẩn cho trình đọc màn hình)
- reviewer: hai đường theo ngày, "Hồ sơ đến" và "Đã xử lý".
  - "Hồ sơ đến" là hồ sơ của các quy trình trong phạm vi, bắt đầu trong ngày đó.
  - "Đã xử lý" là các dòng `approvalTrail` do người đó ghi trong ngày.
- leader, admin: cột ngang theo quy trình, gồm số hồ sơ bắt đầu trong kỳ, chia hoàn tất, từ chối và đang chạy.
- leader: thêm khối "Định mức theo đơn vị" lấy từ `api.dinh_muc_con_lai`: thanh đã dùng / hạn mức, kèm số còn lại.
- requester: thay biểu đồ bằng bảng "Đề nghị đang chạy", mỗi dòng có tiến độ "bước 2/3" lấy từ mục 5.4.

**Bảng điều hành theo quy trình** (reviewer, leader, admin) gồm các cột:
- quy trình;
- đang chạy;
- hoàn tất trong kỳ;
- từ chối trong kỳ;
- thời gian xử lý trung bình (giờ, của hồ sơ kết thúc trong kỳ);
- tỉ lệ AI cảnh báo (`can-luu-y` hoặc `khong-du-dieu-kien`, trên tổng hồ sơ bắt đầu trong kỳ).

**Hoạt động gần đây**: tối đa 8 dòng, mới nhất trước, mỗi dòng có thời gian tương đối.
- requester: các mốc của đề nghị của mình (gửi, qua từng bước, được yêu cầu bổ sung, cấp văn bản).
- Các góc nhìn khác: dòng `approvalTrail` trong phạm vi (ví dụ "Trần Thị Bình duyệt 'Giấy xác nhận…'"), và sự kiện cấp
  hoặc thu hồi văn bản của nhóm mình (`api.document_events` nối `api.documents.issuer_group`).

**Giới hạn**: mỗi lần tính đọc tối đa 1000 hồ sơ mỗi quy trình trong kỳ. Vượt giới hạn thì trang ghi rõ "Số liệu tính
trên 1000 hồ sơ gần nhất".

### 5.4 Theo dõi hồ sơ

API `GET /api/requests/:processInstanceId/timeline`: chỉ người khởi tạo xem được (như `/api/requests`). Kết quả gồm:

```
{ process, title, status, done,
  steps: [{ id, name, state: 'done'|'current'|'next'|'maybe', by?, at?, decision?, comment? }],
  events: [{ at, text }] }
```

- Các bước là userTask duyệt trong BPMN. Không tính bước bổ sung của người gửi, vì bước đó hiện trong `events`. Có thêm
  bước cuối "Cấp <loại văn bản>" khi BPMN có `documentTemplate`.
- Hàm thuần `planSteps(graph, trail, currentTaskKey, ended)` trong `server/progress.js`:
  - đọc đồ thị luồng của BPMN;
  - bước `done` lấy từ `approvalTrail`, gồm cả các bước đã qua nhiều lần;
  - bước `current` là việc đang mở;
  - các bước còn lại đi được từ vị trí hiện tại:
    - `next` là bước nằm trên **mọi** đường tới kết thúc "đã duyệt" (bỏ bước đó thì không tới được kết thúc);
    - `maybe` là bước chỉ nằm trên một số đường, ví dụ Ban Giám đốc khi tờ trình chưa vượt ngưỡng.
- Hồ sơ đã kết thúc thì không có bước `next` hay `maybe`.
- `events` gồm: gửi đề nghị, mỗi lượt bổ sung (`revisionHistory`), mỗi quyết định duyệt, cấp văn bản (`issuedDocumentId`,
  nếu có).

Giao diện (`#/de-nghi/<mã>`):
- Thanh tiến trình theo chiều ngang trên màn rộng, dọc trên điện thoại.
- Bước đã qua có dấu ✓ màu `green`; bước hiện tại màu `blue` và có chữ "Đang chờ"; bước "có thể" có viền đứt.
- Dưới thanh tiến trình là danh sách `events`.
- Nút hành động như ở danh sách: "Bổ sung" khi đến lượt người gửi, "Xem văn bản" khi đã cấp.
- Trong "Đề nghị của tôi", bấm vào dòng thì mở trang theo dõi.

### 5.5 Màn duyệt: Dữ liệu liên thông

`GET /api/tasks/:id` trả thêm:
- `linked: [{ name, source, department, found, fields: [{ label, value }] }]`;
- `rule: { ok, reasons }`.

Hàm thuần `linkedData(vars, lookups, sources)` dựng `linked`:
- mỗi khai báo `lookup_<n>_<tên>` là một thẻ;
- `source` là `nhan`, `department` là `phong_ban` của view trong `api.nguon_du_lieu`;
- `fields` là các cột theo thứ tự đăng ký, nhãn lấy từ `cot.<cột>.nhan`, giá trị lấy từ biến `<tên>_<cột>`;
- số tiền định dạng có dấu chấm ngăn cách; giá trị đúng/sai hiện thành "Có" / "Không";
- `found = false` thì thẻ ghi "Không tìm thấy dữ liệu" và không hiện cột.

`rule` lấy từ kết quả bảng luật DMN đã có (`ruleOk`, `ruleReasons`).

Bố cục trên màn rộng (`lg`) chia hai cột:
- Trái: nội dung hồ sơ, tệp đính kèm, phần bổ sung, biểu mẫu quyết định.
- Phải:
  - thẻ "Kiểm tra theo luật": nhãn "Đạt", hoặc danh sách lý do không đạt;
  - các thẻ dữ liệu liên thông, tiêu đề dạng "Phòng Đào tạo · Danh mục học phần";
  - ý kiến AI.

Trên điện thoại, cột phải xếp lên trước biểu mẫu quyết định.

Người gửi không thấy `linked`: dữ liệu phòng ban chỉ dành cho người duyệt.

### 5.6 Hộp việc

- `/api/tasks` trả thêm `processKey` và `process` (tên quy trình).
- Hàng lọc phía trên bảng:
  - chọn quy trình, mỗi lựa chọn kèm số việc;
  - chọn nhãn AI: Tất cả, Hợp lệ, Cần lưu ý, Không đủ điều kiện, AI không khả dụng;
  - bộ lọc lưu trên đường dẫn: `#/viec?quy-trinh=<khóa>&ai=<nhãn>`.
- Nút "Duyệt N hồ sơ hợp lệ" chỉ tính các việc **đang hiện** sau khi lọc, đồng thời có nhãn AI "Hợp lệ".
- Thêm cột "Quy trình" (trên điện thoại là một dòng nhãn trong khối).

### 5.7 Danh mục, khai báo mới trong BPMN, quản lý theo nhóm

**Khai báo mới** (dataObject, thêm vào danh sách cho phép của bộ kiểm tra):

| dataObject | Nội dung | Kiểm tra |
|---|---|---|
| `moTa` | Một đoạn mô tả quy trình | ≤ 300 ký tự |
| `phongBan` | Phòng ban sở hữu, dùng để nhóm trong danh mục | ≤ 80 ký tự |
| `quanLyNhom` | Các nhóm quản lý, phân cách bằng dấu phẩy | Mỗi nhóm khớp mẫu tên nhóm cố định đang dùng cho `candidateStarterGroups` |

Ba quy trình đóng gói sẵn được khai báo:
- Xác nhận sinh viên: phòng ban "Phòng Công tác sinh viên", nhóm quản lý `ctsv`.
- Duyệt đề cương: phòng ban "Phòng Đào tạo", nhóm quản lý `phong-dao-tao`.
- Duyệt tờ trình: phòng ban "Phòng Kế hoạch - Tài chính", nhóm quản lý `ban-giam-doc`.

**Danh mục** (`#/quy-trinh`; `GET /api/processes` trả thêm các trường dưới):
- nhóm thẻ theo `phongBan`; quy trình không khai báo nằm nhóm "Khác";
- mỗi thẻ gồm:
  - tên và mô tả;
  - "Ai được gửi": nhãn vai trò của `candidateStarterGroups`;
  - "Các bước": tên các bước duyệt theo `planSteps` từ đầu quy trình, bước "có thể" ghi kèm "(nếu cần)";
  - "Văn bản": tên mẫu văn bản, hoặc "Không cấp văn bản".

**Quản lý theo nhóm**:
- Hàm `manages(user, quanLyNhom)` trả đúng khi người dùng có `quan-tri-quy-trinh` và **một trong hai** điều sau:
  - có ít nhất một nhóm trong `quanLyNhom`;
  - quy trình không khai báo `quanLyNhom` (tương thích với BPMN cũ).
- `GET /api/admin/processes` chỉ trả quy trình người đó quản lý.
- `POST /api/admin/processes`:
  - **Khóa đã có**: người tải lên phải quản lý **phiên bản đang triển khai**. Phiên bản mới có thể đổi `quanLyNhom`;
    đó là quyết định của người đang quản lý.
  - **Khóa mới**: `quanLyNhom` của tệp tải lên phải trống, hoặc chứa ít nhất một nhóm của người tải lên. Như vậy
    không ai tạo được quy trình rồi gán cho phòng khác quản lý.
  - Vi phạm trả lỗi 403 kèm câu giải thích: "Quy trình <khóa> do nhóm <nhãn> quản lý".
- Tài khoản thử:
  - `qt.quytrinh` thêm vai trò `ctsv`, quản lý xác nhận sinh viên;
  - thêm `qt.daotao` (`quan-tri-quy-trinh`, `phong-dao-tao`), quản lý đề cương;
  - tờ trình (nhóm `ban-giam-doc`) không quản trị nào trong hai người trên sửa được, dùng để trình diễn việc chặn.

**Bảng `api.vai_tro`**:
- Cột: `ma` (khóa), `ten`, `phong_ban`.
- Có sẵn 11 vai trò của realm. Đọc qua `GET /api/roles` cho mọi người đã đăng nhập.
- Thêm vai trò ở Keycloak mà chưa đăng ký thì giao diện hiện mã vai trò.
- README hướng dẫn thêm một dòng vào bảng khi thêm vai trò.

### 5.8 Trang kiểm chứng

- Tiêu đề trang đổi thành "Kiểm tra văn bản".
- Khối kết luận ghi loại văn bản (`doc_type_label`) ngay dưới nhãn trạng thái.
- Phần còn lại giữ như hiện nay.

### 5.9 Dữ liệu giả, tài liệu

- `app/web/dev/fixtures.js` và `api.mock.js` thêm dữ liệu cho mọi API mới, đủ 4 góc nhìn.
  - Thêm `?as=lead` (Ban Giám đốc), `?as=tp` (trưởng phòng, giao việc qua nhóm động) và `?as=qtdt` (quản trị Phòng Đào
    tạo).
  - Kèm một kỳ có kỳ trước bằng 0, và một quy trình không khai báo `phongBan`.
- `shots.mjs` chụp thêm các trang mới và kiểm tra hành vi:
  - đường dẫn mở thẳng, nút Back;
  - bộ lọc hộp việc nằm trên đường dẫn;
  - duyệt hàng loạt chỉ tính phần đang lọc;
  - thanh bên có nhóm "Quy trình".
- Cập nhật:
  - `README.md`: tính năng, bảng vai trò, tài khoản thử;
  - `docs/guides/them-quy-trinh.md`: `moTa`, `phongBan`, `quanLyNhom`, quyền tải lên;
  - `docs/architecture.md`: luồng số liệu Tổng quan;
  - `docs/design/he-thong-giao-dien.md`: component biểu đồ và thanh tiến trình;
  - định hướng chung §7: bỏ câu "giữ phong cách công văn", ghi phần đã làm;
  - `CHANGELOG.md`.

## 6. Hành vi giữ nguyên

Mọi mục ở danh sách §6 của spec giao diện Tailwind, cộng thêm:
- duyệt hàng loạt vẫn chỉ gửi việc có nhãn "Hợp lệ" (BFF kiểm tra lại như hiện nay);
- người gửi chỉ thấy đề nghị của mình;
- `GET /api/insights/*` không đổi quyền.

## 7. Kiểm tra

- **Unit (`node:test`)**, mỗi hàm thuần có test viết trước:
  - `planSteps`: ba BPMN thật; tờ trình có `maybe`; hồ sơ đã qua bổ sung; hồ sơ đã kết thúc;
  - `linkedData`: tìm thấy, không tìm thấy, định dạng số và đúng/sai;
  - `overview` (hàm tính từ dữ liệu đã tải): bốn góc nhìn, so kỳ trước, kỳ trước bằng 0, giới hạn 1000;
  - `manages` và luật tải lên: khóa mới, khóa có sẵn, đổi `quanLyNhom`;
  - bộ kiểm tra BPMN nhận `moTa`, `phongBan`, `quanLyNhom` và từ chối giá trị sai;
  - bộ điều hướng hash (`parseRoute`, `routeOf`);
  - bộ lọc hộp việc.
- **SQL**: `api.vai_tro` chạy lại được, quyền đúng (thêm vào `app/sql/tests`).
- **Giao diện**: `shots.mjs` trên dữ liệu giả, 1440 / 820 / 390px, không cuộn ngang, kiểm tra bàn phím; `npm test`,
  `npm run build`, `reuse lint`.
- **E2E (`scripts/e2e.sh`)**:
  - gọi `/api/overview` cho bốn tài khoản;
  - gọi timeline của một hồ sơ đã qua hai bước;
  - kiểm tra tải lên bị chặn 403 khi sai nhóm quản lý;
  - kiểm tra `linked` có thẻ "Phòng Đào tạo".

  Môi trường hiện tại không chạy được Docker, nên phần E2E phải chạy trên máy có Docker trước khi gộp nhánh.

## 8. Để người làm quyết định

- Cách chia thành phần giao diện mới, ví dụ `UiProgress`, `UiChart`, `UiBarList`. Thành phần nào dùng lại được thì
  thêm vào trang trưng bày.
- Thời gian tương đối ("2 giờ trước"): hàm tự viết, dùng `Intl.RelativeTimeFormat('vi')`.
- Thứ tự gọi API song song trong `/api/overview`, miễn đúng giới hạn và quyền.

## 9. Làm rõ sau rà soát (quyết định của người viết, đã ghi vào plan)

1. **API Flowable được dùng:** chỉ các endpoint ở mục 3, nhưng được dùng **mọi tham số có trong tài liệu Flowable** của
   chính endpoint đó. Cụ thể:
   - `POST query/historic-process-instances` với `processDefinitionKey`, `startedAfter`, `finishedAfter`, `finished`,
     `includeProcessVariables`, `size` tối đa 1000;
   - `POST query/tasks` với `processDefinitionKey` và `includeProcessVariables`.

   Tham số sai chỉ lộ ra khi chạy E2E trên Docker, nên E2E là bắt buộc trước khi gộp nhánh.
2. **Phạm vi người duyệt**, để không lộ hồ sơ ngoài quyền:
   - Với quy trình mà một vai trò của họ là **nhóm duyệt cố định**: thấy toàn bộ hồ sơ của quy trình đó.
   - Với quy trình chỉ đến qua nhóm động hoặc qua `approvers`: chỉ thấy các hồ sơ họ đã duyệt (`approvers`) hoặc đang
     chờ họ.
   - Số liệu, biểu đồ và hoạt động đều tính trên đúng tập hồ sơ đó.
3. **Định nghĩa số liệu:**
   - "Kết thúc trong kỳ" là hồ sơ có thời điểm kết thúc nằm trong kỳ, bất kể duyệt hay từ chối. Thẻ đổi tên thành
     "Hồ sơ kết thúc trong kỳ" và "Đề nghị kết thúc trong kỳ".
   - Biểu đồ cột và bảng tách "Đã duyệt" (kết thúc ở `end-approved`) và "Từ chối" (kết thúc ở `end-rejected`), đều
     theo thời điểm kết thúc. "Đang chạy" là số hiện tại.
   - Chọn 90 ngày thì đọc 180 ngày, để có kỳ trước.
   - Giới hạn 1000 tính cho mỗi truy vấn của mỗi quy trình. Chỉ cần một truy vấn chạm giới hạn thì `limited = true` và
     mọi dòng "so với kỳ trước" bị ẩn, vì không ước đoán số liệu.
   - "Chờ quá 3 ngày" là việc duyệt đang mở (không tính bước bổ sung của người gửi) có `createTime` cũ hơn 72 giờ.
4. **`planSteps`:**
   - Khi đi theo luồng, không đi vào bước bổ sung của người gửi, và dừng ở bước cấp văn bản. Vì vậy các đường quay lại
     (bổ sung, cấp lỗi) không làm hiện lại các bước đã qua.
   - Bước "bắt buộc" là bước nằm trên mọi đường tới bước cấp văn bản; nếu quy trình không cấp văn bản thì tới kết thúc
     `end-approved`.
   - Tiến độ "bước a/b":
     - b là số bước khác nhau đã xong, cộng bước hiện tại, cộng các bước `next` (bước `maybe` không tính);
     - a là số bước đã xong cộng 1;
     - một bước làm nhiều lần chỉ tính một.
5. **Tên loại văn bản:**
   - Bảng `TEMPLATE_LABEL` đặt cạnh `TITLES` trong `server/documents.js`, gồm:
     - `giay-xac-nhan`: "Giấy xác nhận sinh viên";
     - `phieu-xac-nhan-chung`: "Phiếu xác nhận kết quả xử lý";
     - `ban-hanh-de-cuong`: "Phiếu ban hành đề cương học phần";
     - `phieu-phe-duyet`: "Phiếu phê duyệt tờ trình".
   - Danh mục ghi tên này. Trang kiểm chứng ghi tên này ngay dưới nhãn trạng thái (`template_label` trong phản hồi
     công khai).
   - Bước cuối của thanh tiến trình dùng tên của bước cấp văn bản trong BPMN, ví dụ "Cấp giấy", "Ban hành đề cương".
6. **Danh mục** chỉ gồm các quy trình người dùng được khởi tạo, như `/api/processes`. Người không khởi tạo được quy
   trình nào thì không có mục danh mục và không có nhóm "Quy trình" trên thanh bên.
7. **Tên người:**
   - Các dòng `approvalTrail` mới lưu thêm `byName` (họ tên lấy từ token).
   - Giao diện hiện `byName` nếu có, không có thì hiện tên đăng nhập. Dòng cũ giữ nguyên.
   - Không tra họ tên từ dữ liệu phòng ban.

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Thêm một quy trình mới

Cách thường dùng: ở **Quản lý quy trình** bấm **Tạo quy trình**, chọn một mẫu hoặc tự thêm từng bước, bấm **Chạy thử** rồi **Đưa vào sử dụng**. Không viết tệp nào. Quy trình đang dùng có ngay các trang làm việc cho nhân viên (xem [Tạo và quản lý quy trình](../USER_GUIDE.md#tạo-và-quản-lý-quy-trình)). Phần còn lại của hướng dẫn này là đường nâng cao: tự viết một tệp BPMN + các bảng quy tắc DMN và nạp vào qua **Tạo quy trình → Mở từ tệp** (hoặc bằng lệnh). Cả hai đường không sửa JS, Vue hay SQL.

Quy trình đang dùng mở lại bằng cách bấm tên của nó; **⋯ › Sửa giao diện** mở các trang. Quy trình viết tay hay sửa tay cũng mở sửa được trong trình soạn quy trình. Chỉ gói có cấu trúc trình soạn quy trình chưa biểu diễn được mới mở ở chế độ chỉ xem: trình soạn quy trình vẽ sơ đồ của gói và nêu lý do. Địa chỉ cũ `#/thiet-ke` vẫn mở được và chuyển sang trình soạn quy trình.

Ví dụ xuyên suốt: quy trình **"Duyệt tờ trình"** (khóa `duyet-to-trinh`), có sẵn trong kho mã ở [`app/processes/duyet-to-trinh.bpmn20.xml`](../../app/processes/duyet-to-trinh.bpmn20.xml), [`duyet-to-trinh.dieu-kien.dmn`](../../app/processes/duyet-to-trinh.dieu-kien.dmn) và [`duyet-to-trinh.cap-duyet.dmn`](../../app/processes/duyet-to-trinh.cap-duyet.dmn). Nhân viên gửi tờ trình kèm số tiền; hệ thống tra đơn vị của người gửi và định mức còn lại của đơn vị, luật DMN chọn cấp duyệt (Trưởng phòng hay Ban Giám đốc), người duyệt quyết định, hệ thống cấp phiếu phê duyệt có mã QR.

Các tài khoản thử trong hướng dẫn này (`qt.quytrinh`, `qt.daotao`, `tp.qtvt`…) chỉ có trong bản demo của trường. Đơn vị khác xem [Dùng cho một tổ chức khác](DEPLOY_FOR_ORGANIZATION.md): ở đó người quản trị là `quan.tri` và quy trình mẫu trung tính nằm ở `app/examples/de-nghi-chung/`.

Cần có: hệ thống đang chạy (`docker compose up -d --wait`, xem [README](../../README.md)), tài khoản có vai trò `quan-tri-quy-trinh` và thuộc nhóm sẽ quản lý quy trình (tài khoản thử `qt.quytrinh` quản lý các quy trình của nhóm `ctsv`, `qt.daotao` quản lý các quy trình của nhóm `phong-dao-tao`; xem [Ai được tải lên](#ai-được-tải-lên)).

## Tạo trong trình soạn quy trình

Từng bước cho người dùng: [Hướng dẫn sử dụng](../USER_GUIDE.md#tạo-và-quản-lý-quy-trình). Phần này thêm những điều cần biết khi thiết kế.

1. **Bắt đầu.** Ở **Quản lý quy trình** bấm **Tạo quy trình**, gõ việc cần làm rồi chọn một mẫu, hoặc chọn **Để AI vẽ theo mô tả**, **Tự tạo từng bước**, **Mở từ tệp**. Mẫu hỏi ngay ai được gửi, ai duyệt, ai làm từng bước và báo trước đơn vị chưa có trưởng. Bấm tên quy trình ở góc trên để sửa tên, mô tả, phòng ban và nhóm quản lý.
2. **Ba mục.** **Các bước** đọc quy trình bằng lời và sửa ngay tại chỗ. **Sơ đồ** là cùng quy trình đó, vẽ thành hình; dùng khi cần nối lại đường đi, gom nhóm hoặc ghi chú. **Giao diện** là các trang của ứng dụng.
3. **Thêm bước.** Ở **Các bước** bấm **Thêm bước**. Ở **Sơ đồ** kéo từ bảng **Thêm bước** thả lên một đường nối, hoặc bấm nút cộng trên đường nối hay ở đường còn trống. Bước chưa nối ghi "Chưa nối với bước nào". Loại bước: Tra dữ liệu, Ghi vào dữ liệu phòng ban, Quy tắc, Chia trường hợp, Duyệt, Điền thêm thông tin, Trả lại người gửi sửa, Nhận xét trước khi duyệt, Cấp văn bản, và các tiện ích mở rộng đang bật.
4. **Sửa bước.** Bấm **Sửa** (hoặc bấm bước trong **Sơ đồ**). **Người gửi nộp hồ sơ** mở trình dựng biểu mẫu: loại mục, bản xem trước, thiết lập mục; mục **Tiêu đề** luôn có. Quy tắc và chia trường hợp viết bằng câu "Nếu … thì …", dòng còn lại luôn đứng cuối; danh sách chọn chỉ có dữ liệu mà bước đó chắc chắn có trên mọi đường đi.
5. **Đọc chỗ cần sửa.** Dòng dưới cùng ghi **Còn … việc trước khi đưa vào sử dụng**. Mỗi việc nói điều gì sẽ xảy ra với hồ sơ và phải bấm gì; chỗ nào sửa sẵn được thì có nút ghi rõ thao tác, hoàn tác được. **Bản đồ dữ liệu** liệt kê từng dữ liệu, bước tạo ra nó và các bước dùng nó.
6. **Chạy thử.** Khung bên phải có các kịch bản tự tạo từ quy trình: **Chạy hết**, hoặc **Chạy** từng kịch bản; **Sửa giá trị** đổi dữ liệu mẫu. Kịch bản không tự chạy được nằm ở nhóm **Cần điền tay**. Sau khi chạy, khung cho biết đường nào chưa đi qua. Chạy thử không gửi đề nghị thật và AI không chạy. Phải sửa hết lỗi mới chạy thử được.
7. **Đưa vào sử dụng.** Hộp xác nhận đọc lại quy trình bằng lời, nêu câu nào thay đổi, số hồ sơ đang mở vẫn theo bản cũ và các điểm cần lưu ý. Nếu người khác vừa đưa một bản khác vào sử dụng, bạn chọn **Giữ bản của tôi** hoặc **Mở bản mới**.
8. **Bản nháp.** Mỗi lần sửa, bản nháp được giữ trong trình duyệt; **Lưu** giữ nó trên máy chủ. Mỗi thẻ trình duyệt giữ bản nháp riêng nên hai thẻ không ghi đè nhau; trình duyệt giữ 10 bản nháp mới nhất của mỗi người. Còn bản nháp cũ thì lần sau trang hỏi bạn muốn làm tiếp, bỏ hay để lại.
9. **Sửa trên máy tính.** Trên điện thoại chỉ xem được các bước và các trang.

## Dùng trợ lý

Không bắt buộc: không có AI thì mọi việc trong trình soạn quy trình vẫn làm được. Trợ lý chỉ vẽ khi bạn tạo quy trình mới.

1. Bấm **Để AI vẽ theo mô tả**, viết ai gửi, cần điền gì, tra dữ liệu nào, quy tắc nào, ai duyệt theo thứ tự nào, rồi bấm **Vẽ giúp tôi**.
2. Trợ lý làm ba phần liền nhau rồi đặt các bước vào bản nháp. Bấm **Dừng** để thôi. Phần nào lỗi thì có nút **Thử lại bước này**, hoặc **Mở phần đã có** để lấy những gì đã xong.
3. Đọc lại, sửa, **Chạy thử** rồi mới **Đưa vào sử dụng**. Trợ lý không tự đưa vào sử dụng.

Mô tả và nhãn trong danh mục (nguồn dữ liệu, cột, vai trò, mẫu văn bản) được gửi tới mô hình đã cấu hình, không gửi dòng dữ liệu nào. Đừng đưa thông tin cá nhân hay bí mật vào mô tả.

Ghi chú của trợ lý có hai loại. Loại thứ nhất nhắc bạn xem lại điều trợ lý đã chọn: mỗi nguồn dữ liệu cá nhân và mỗi nhóm duyệt đều có ghi chú, vì người duyệt sẽ thấy dữ liệu của nguồn đó. Loại thứ hai báo chỗ trợ lý để trống vì không tìm được trong danh mục (ví dụ người duyệt gọi bằng một tên không khớp nhóm nào).

Một số thứ trợ lý cố ý không đặt:

- **Ai được gửi:** để trống cho tới khi bạn chọn. Để trống nghĩa là mọi người đều gửi được, nên đó phải là một lựa chọn rõ ràng.
- **Nhóm quản lý** (ai được sửa quy trình về sau): giữ mặc định; bạn chọn.
- **Nhóm duyệt:** để trống ở một cấp khi mô tả nêu một người hay chức danh mà danh mục không có nhóm nào khớp. Trợ lý không đoán.
- **AI ở bước nhận xét:** không được bật. Tiêu chí đề xuất hiện ở bước Nhận xét trước khi duyệt; chỉ bạn bật được AI ở đó.
- **Hai cấp đều duyệt.** Khi mô tả kiểu "trưởng đơn vị, nếu không có thì cấp trên" mà mô hình thiếu điều kiện "chỉ khi không tìm thấy", kết quả là hai cấp duyệt nối tiếp mọi hồ sơ. Muốn chỉ dùng cấp sau khi không tìm thấy, thêm một bước **Chia trường hợp** theo kết quả của bước Tra dữ liệu ngay trước bước Duyệt thứ hai.

## Nhập và xuất gói

Mở **Mở từ tệp** ở màn hình bắt đầu, hoặc nút **⋯** rồi **Nhập và xuất**.

- **Nhập.** Chọn hoặc thả một tệp `.zip`, hoặc các tệp `.bpmn20.xml` và `.dmn`. Hệ thống đọc gói, dựng thành các bước và liệt kê **Phần bị bỏ khi đọc** nếu có chỗ không biểu diễn được. Nguồn dữ liệu, nhóm hay mẫu văn bản không có ở hệ thống này thì chọn giá trị thay thế ngay trong hộp thoại, hoặc sửa sau; chưa khớp hết thì chưa chạy thử hay đưa vào sử dụng được.
- **Xuất.** **Tải gói quy trình về máy** tạo tệp .zip gồm tệp BPMN và các bảng DMN, chính là những tệp sẽ được đưa vào sử dụng. **Xuất gói ứng dụng** tạo `application.json`: quy trình cùng các trang, với nhóm và sổ thay bằng vị trí trống để nơi khác cài ([Đóng gói ứng dụng](SDK_V2.md#đóng-gói-ứng-dụng-và-mẫu-trang)).

## Gắn hồ sơ với một dòng của sổ dữ liệu

Khi một hồ sơ nói về một thứ có trong **Sổ dữ liệu** (một thiết bị, một khách hàng), ứng dụng có thể ghi hồ sơ vào đúng dòng đó: mã chưa có thì thêm dòng, mã đã có thì gắn hồ sơ vào dòng và giữ nguyên nội dung sổ. Chọn sổ, mục chứa mã và mục cho từng cột ở **Giao diện** > **Thiết lập ứng dụng** > **Lưu hồ sơ vào sổ dữ liệu**. Cùng thiết lập đó dạng JSON, trong `process.workspace`:

```json
{
  "registers": ["11111111-1111-4111-8111-111111111111"],
  "record": { "register": "11111111-1111-4111-8111-111111111111", "code": "sku", "columns": { "0": "title" } }
}
```

`register` là mã sổ và phải có trong `registers`. `code` là mục của biểu mẫu người gửi chứa mã dòng. `columns` nối thứ tự cột của sổ (từ 0) với một mục của biểu mẫu. Bấm **Kiểm tra thay đổi**, đọc danh sách khác biệt rồi **Áp dụng thay đổi**. Khi đưa vào sử dụng, PlacetFlow kiểm tra kiểu cột, cột bắt buộc và quyền của bạn với sổ. Sổ con (có mã liên kết tới sổ khác) chưa nhận hồ sơ được.

## Bước 1. Chọn nguồn dữ liệu

Quy trình chỉ đọc dữ liệu phòng ban qua các view đã đăng ký trong bảng `api.nguon_du_lieu`. Dữ liệu gốc nằm ở schema riêng của từng phòng (`dao_tao`, `ctsv`, `nhan_su`, `tai_chinh`); BPMN không chạm được vào đó. Bảng dưới là bản demo; bản sạch chỉ có `can_bo` và `dinh_muc_con_lai`, với nhãn trung tính.

| View | Phòng ban | Cột (kiểu) |
|---|---|---|
| `students` | Phòng Đào tạo + Phòng CTSV | `student_id`, `full_name`, `class_name`, `faculty`, `status` (text); `disciplined` (boolean) |
| `han_muc_giay` | Sổ văn bản | `student_id` (text); `so_giay_vay_von`, `so_giay_nvqs` (number) |
| `can_bo` | Phòng Tổ chức - Nhân sự | `ma_cb`, `ho_ten`, `don_vi`, `bo_mon`, `chuc_vu`, `nhom_truong_don_vi` (text) |
| `hoc_phan` | Phòng Đào tạo | `ma_hp`, `ten_hp`, `bo_mon`, `nhom_truong_bo_mon` (text); `so_tin_chi`, `so_clo` (number) |
| `dinh_muc_con_lai` | Phòng Kế hoạch - Tài chính | `don_vi` (text); `han_muc`, `nguong_truong_phong`, `da_duyet`, `con_lai` (number) |

`nhom_truong_*` là vai trò Keycloak của người đứng đầu; đơn vị hay bộ môn chưa có trưởng thì view trả nhóm cấp trên (`ban-giam-doc`, `phong-dao-tao`), nên bước duyệt không có nhóm rỗng với đơn vị chưa có trưởng; nhưng khi tra cứu không tìm thấy dòng nào (`<ten>_found = false`) thì cột nhóm là chuỗi rỗng, nên BPMN phải rẽ nhánh theo `<ten>_found` trước khi dùng nó làm `candidateGroups` (xem `gwApprover` ở `app/examples/de-nghi-chung/`). `dinh_muc_con_lai` tính trực tiếp: định mức năm của Phòng Tài chính trừ các phiếu phê duyệt còn hiệu lực trong sổ văn bản.

Cần nguồn mới: một tệp SQL trong `app/sql/to-chuc/`, theo mẫu ở [Dùng cho một tổ chức khác](DEPLOY_FOR_ORGANIZATION.md#thêm-nguồn-dữ-liệu-của-riêng-bạn). Đây là chỗ **duy nhất** cần viết SQL. View không được trả `NULL` (Flowable không có kiểu biến null): dùng `coalesce`.

Mỗi cột đăng ký là `{"nhan", "kieu", "thu_tu", "gia_tri"?}`:

| Khóa | Ý nghĩa |
|---|---|
| `nhan` | Nhãn cột người duyệt đọc trong phần **Dữ liệu đối chiếu** của hồ sơ |
| `kieu` | `text`, `number` (in theo kiểu Việt Nam, `12.500.000`) hoặc `boolean` (in "Có"/"Không") |
| `thu_tu` | Thứ tự hiện cột (jsonb không giữ thứ tự khóa); cột không có `thu_tu` đứng sau |
| `gia_tri` | Tùy chọn, cho cột `text` chứa mã: bảng `{mã: nhãn}` để người duyệt đọc nhãn thay cho mã, ví dụ cột `status` của `students` có `"dang-hoc": "Đang học"`, cột `loai` của một nguồn riêng có `"moi": "Mới"`. Cột text tên `don_vi` tự hiện tên đơn vị, và các cột trong `cot_nhom_duyet` tự hiện nhãn vai trò (trang Đơn vị và Vai trò), nên mã đơn vị và mã nhóm duyệt không cần khai `gia_tri`; một mục khai tay vẫn được ưu tiên. Nhãn cột `don_vi` của `dinh_muc_con_lai` cũng là tên đơn vị ở khối "Định mức theo đơn vị" của Tổng quan (Ban Giám đốc). Mã chưa có nhãn hiện nguyên mã |

Phần **Dữ liệu đối chiếu** chỉ hiện cho người duyệt (bước bổ sung của người gửi không có), mỗi tra cứu một thẻ có tiêu đề "phòng ban · tên nguồn". Tra cứu không tìm thấy dòng nào thì thẻ ghi "Không tìm thấy dữ liệu"; giá trị thiếu hiện "—", không đoán.

## Bước 2. Khai báo trong BPMN

Mọi thứ khác nhau giữa các quy trình nằm trong `dataObject` của BPMN:

| dataObject | Giá trị | Ví dụ ở `duyet-to-trinh` |
|---|---|---|
| `lookup_<n>_<ten>` | `view:cột=biến`: tra một dòng của `view` có `cột` bằng giá trị biến. Chạy theo thứ tự `<n>`; kết quả là các biến `<ten>_found` và `<ten>_<cột>` | `lookup_1_cb` = `can_bo:ma_cb=initiator`, `lookup_2_dm` = `dinh_muc_con_lai:don_vi=cb_don_vi` |
| `screeningRule` | Khóa bảng DMN điều kiện (kết quả `reason`); rỗng = đạt | `duyetToTrinh_dieuKien` |
| `documentTemplate` | Mẫu văn bản: `phieu-xac-nhan-chung` (mặc định), `phieu-phe-duyet`; bản demo có thêm `giay-xac-nhan`, `ban-hanh-de-cuong` | `phieu-phe-duyet` |
| `ledgerAmount`, `ledgerUnit` | Tên biến số tiền và biến đơn vị ghi vào sổ, để trừ định mức | `soTien`, `cb_don_vi` |
| `screeningCriteria` | Các nhóm cần lưu ý, mỗi dòng một nhóm, kèm ví dụ ngắn, tối đa 2000 ký tự. Không khai thì không gọi AI | "Nội dung không khớp hạng mục đã chọn (…)" |
| `screeningNormal` | Các trường hợp bình thường, mỗi dòng một trường hợp, tối đa 1000 ký tự (tùy chọn) | "Thuyết minh trống hoặc ngắn." |
| `screeningFields` | Trường biểu mẫu AI được đọc, cách nhau bằng dấu phẩy, mặc định `title,note`. Trường chọn đọc theo nhãn, trường số đọc có phân cách | `title,hangMuc,soTien,note` |
| `screeningContext` | Nhóm tra cứu dùng để đối chiếu. Không khai thì AI không thấy dữ liệu phòng ban | `dm` |
| `screeningAttachment` | `true`: AI đọc chữ trong tệp PDF của trường `attachment` (tùy chọn). Hồ sơ không có tệp luôn nhận `can-luu-y`, nên hãy đặt trường này là bắt buộc | (không dùng; `duyet-de-cuong` dùng `true`) |
| `moTa` | Mô tả ngắn hiện ở **Tạo đề nghị**, tối đa 300 ký tự | "Nhân viên gửi tờ trình chi. Cấp duyệt được chọn theo ngưỡng…" |
| `phongBan` | Phòng ban phụ trách, dùng để nhóm quy trình trong danh mục, tối đa 80 ký tự. Bỏ trống thì quy trình vào nhóm "Khác" | `Phòng Kế hoạch - Tài chính` |
| `quanLyNhom` | Các nhóm (vai trò Keycloak) quản lý quy trình, cách nhau bằng dấu phẩy, chữ thường, số và `-` (`ctsv`, `phong-dao-tao,ban-giam-doc`). Xem [Ai được tải lên](#ai-được-tải-lên) | `ban-giam-doc` |
| `goiYMuc` | Gợi ý hiện dưới ô nhập của một trường, mỗi dòng `mã_trường = gợi ý`, mỗi gợi ý tối đa 200 ký tự (tùy chọn). Bước bổ sung của người gửi và bước nhân viên dùng cùng gợi ý theo mã trường | `soTien = Số tiền trước VAT, đơn vị đồng` |
| `deviceFields` | Loại thiết bị của các mục `string`, JSON `{"<mã mục>":"photo\|signature\|location\|scan"}`, tối đa 50 mục, mỗi khóa là một mục chữ của quy trình. Trình soạn quy trình tự ghi; xem [Mục thiết bị](#mục-thiết-bị-ảnh-chữ-ký-tay-vị-trí-quét-mã) | `{"anhHoaDon":"photo","viTri":"location"}` |
| `dateFields` | Mã các mục `string` là ngày, mảng JSON, tối đa 50 mục. Trình soạn quy trình tự ghi khi chọn kiểu **Ngày**. Giá trị lưu là `YYYY-MM-DD` và phải là ngày có thật; người đọc thấy `dd/mm/yyyy`. Mục ngày không phải mục thiết bị: AI, plugin và văn bản đã cấp đọc được | `["tuNgay"]` |
| `passkeySteps` | Mã các bước duyệt đòi xác nhận bằng passkey, mảng JSON. Trình soạn quy trình tự ghi khi bật ô "Yêu cầu xác nhận bằng vân tay / Face ID (passkey)" | `["duyet_truong_phong"]` |

Độ dài của `moTa` và `phongBan` tính theo ký tự (chữ có dấu tính là một ký tự), không theo byte. `<ten>` chỉ gồm chữ thường `a-z`. Tra cứu sau dùng được cột của tra cứu trước (`lookup_2_dm` dùng `cb_don_vi`). Không có dòng nào khớp thì `<ten>_found = false` và mọi cột nhận giá trị mặc định (`''`, `0`, `false`).

Quy ước mà BFF và giao diện dựa vào:

| Quy ước | Ý nghĩa |
|---|---|
| `userTask` có trường `decision` (`duyet`, `tu-choi`, `bo-sung`) | Bước duyệt: ghi người duyệt, nhóm duyệt, vết duyệt; "Duyệt N hồ sơ hợp lệ" chỉ áp dụng cho bước này |
| Trường `comment`, `exceptionNote` | Ý kiến; lý do duyệt ngoại lệ (bắt buộc khi quy tắc điều kiện không đạt mà vẫn duyệt) |
| `userTask` có `flowable:assignee="${initiator}"` | Bước bổ sung của người gửi (khi người duyệt chọn `bo-sung`) |
| `candidateGroups` | Danh sách nhóm cố định (`ban-giam-doc`) hoặc đúng một biến tra cứu (`${cb_nhom_truong_don_vi}`) |
| `flowable:candidateStarterGroups` trên `<process>` | Ai được khởi tạo |
| Trường `title`, `note`, `attachment` | Tiêu đề trong danh sách; ghi chú cho người duyệt; tệp đính kèm (băm SHA-256 của tệp gốc được ghi vào sổ) |
| Kết thúc `end-approved` | "Đã duyệt"; mọi kết thúc khác là "Từ chối" |
| Trường kiểu `long` | Một **số lượng** (số tiền, số tín chỉ): chi tiết hồ sơ và văn bản đã cấp in theo kiểu Việt Nam (`12.500.000`). Năm học, mã số thì khai là `enum` hoặc `string`, nếu không sẽ in thành `2.026` |
| Trường kiểu `enum` | Chi tiết hồ sơ và văn bản đã cấp in nhãn của lựa chọn, không in mã |

Luồng chuẩn:

```
start → lookup → DMN điều kiện → (DMN rẽ nhánh) → ai-screen → duyệt → lookup + DMN lại → issue-document → end-approved
                                                                  └─ bo-sung → bổ sung → lookup …
```

Bước `ai-screen` luôn có (nó gắn nhãn `hop-le` / `khong-du-dieu-kien` theo luật, AI chỉ chạy khi có `screeningCriteria`), kèm bộ hẹn giờ 2 phút để hồ sơ vẫn đến người duyệt khi worker không chạy. Trước khi cấp, quy trình tra dữ liệu và chạy luật lại: dữ liệu có thể đã đổi trong lúc chờ duyệt. Bước `issue-document` trả `issued`; cổng sau nó đưa lỗi cấp về người duyệt (ở `duyet-to-trinh`: về Ban Giám đốc).

### Cách viết tiêu chí cho AI

- Mỗi dòng một nhóm, viết như nói với một người mới: điều gì đáng lưu ý, kèm một ví dụ. AI đánh số các nhóm theo thứ tự dòng và nêu số nhóm trong lý do.
- Dùng `screeningNormal` cho điều AI hay cảnh báo nhầm. Mặc định AI không cảnh báo, chỉ cảnh báo khi nội dung thể hiện rõ một nhóm.
- Điều so sánh được bằng số thì để bảng DMN làm; tiêu chí dành cho điều phải đọc hiểu. AI chỉ nâng mức cảnh báo, không bao giờ tự duyệt hay từ chối.
- Chỉ khai trong `screeningContext` dữ liệu tiêu chí thực sự cần: khi bật Claude, dữ liệu này rời khỏi máy chủ.
- Đo trước khi dùng: thêm ca vào `app/eval/screening-cases.json` rồi chạy `./scripts/eval-screening.sh screening-cases.json <khóa quy trình>`.

### Mục thiết bị: ảnh, chữ ký tay, vị trí, quét mã

Trong bộ soạn biểu mẫu của trình soạn quy trình, mỗi mục chọn thêm một trong bốn kiểu dưới đây. BPMN vẫn ghi `type="string"`; loại thiết bị nằm trong `dataObject` `deviceFields`, nên Flowable không thấy kiểu lạ.

| Kiểu | Người điền làm gì | Lưu trong biến quy trình (tối đa 2000 ký tự) |
|---|---|---|
| `photo` Ảnh chụp | Chụp bằng camera hoặc chọn ảnh từ máy, 1 đến 5 ảnh. Trình duyệt nén lại thành JPEG (cạnh dài tối đa 2560 px, chất lượng 0,85; xóa EXIF) rồi tải lên | Mảng JSON các khóa tệp, ví dụ `["<uuid>/anh-1.jpg"]` |
| `signature` Chữ ký tay | Vẽ trên ô ký bằng ngón tay hoặc chuột, tải lên dạng PNG; ô trống không phải giá trị | Một khóa tệp PNG |
| `location` Vị trí | Bấm "Lấy vị trí hiện tại"; không nhập tay được | JSON `{"lat":10.7769,"lng":106.7009,"acc":18,"at":"2026-11-23T08:00:00Z"}` (`acc` là sai số, mét) |
| `scan` Quét mã | Quét mã QR hoặc mã vạch bằng camera, hoặc gõ mã vào ô "Nhập mã" | Chuỗi đã giải mã, 1 đến 500 ký tự, không ký tự điều khiển |

Quy tắc:

- Mục thiết bị chỉ đặt được ở biểu mẫu bắt đầu, bước người gửi sửa lại và bước nhân viên ("Nhập thông tin"), không ở bước duyệt. Người duyệt cần chụp gì thì thêm một bước nhân viên trước bước duyệt. Người duyệt xem giá trị ngay trong màn hình duyệt: ảnh nhỏ bấm để xem đủ, nét ký, vị trí kèm sai số, thời điểm và liên kết bản đồ, mã đã quét.
- Một mã mục chỉ có một kiểu trong cả quy trình (hai biểu mẫu cùng dùng `anh` thì cùng là `photo`), và không được là `attachment`. Sai thì trình soạn quy trình báo lỗi cấu trúc.
- BFF kiểm lại mọi giá trị: ảnh phải là tệp đã tải lên thật, vị trí nằm trong khoảng hợp lệ và mới lấy trong 24 giờ qua (giá trị cũ mang sang bước sau thì giữ nguyên), mã quét đúng độ dài.
- Giá trị thiết bị không tới AI, webhook, plugin hay văn bản đã cấp. Mục thiết bị không chọn được vào `screeningFields` hay `reads` của plugin; trình soạn quy trình báo lỗi nếu cố gắn. AI vẽ quy trình không đề xuất mục thiết bị nhưng giữ nguyên mục có sẵn khi sửa.
- Nhật ký quyết định ghi cho quyết định ở bước duyệt: mã băm SHA-256 của từng ảnh và nét ký, giá trị của vị trí và mã quét. Ảnh không nằm trong niêm phong.
- **HTTPS:** chụp ảnh bằng "Chọn ảnh" và "Chụp ảnh" chạy cả qua HTTP. Xem trước camera khi quét mã, lấy vị trí và passkey cần HTTPS hoặc `localhost`: xem [Bật HTTPS](DEPLOY_FOR_ORGANIZATION.md#bật-https). Không có HTTPS thì quét mã chuyển sang ô nhập tay, vị trí báo "Cần mở hệ thống bằng HTTPS để lấy vị trí."
- **Dữ liệu cá nhân:** vị trí và ảnh có thể là dữ liệu cá nhân (xem [ADR 0013](../adr/0013-nang-luc-thiet-bi.md#nguồn)). Chỉ lấy khi người dùng bấm nút; hãy ghi mục đích thu thập trong mô tả quy trình (`moTa`).

### Bước duyệt cần xác nhận bằng passkey

Ở khối duyệt, chọn ô **Yêu cầu xác nhận bằng vân tay / Face ID (passkey)**; trình soạn quy trình ghi mã bước vào `passkeySteps`. Điều kiện:

1. Cài đặt Keycloak đã chạy `scripts/setup-passkey.sh` (do `up.sh` tự chạy; xem [CONFIGURATION.md](CONFIGURATION.md#xác-thực-bằng-passkey-vân-tay--face-id)).
2. Mỗi người duyệt đăng ký passkey một lần ở mục **Tài khoản và mật khẩu** trong menu tài khoản, trên thiết bị họ dùng để duyệt. Vân tay hay khuôn mặt không rời khỏi thiết bị; hệ thống chỉ nhận một chữ ký của thiết bị trả lời thách thức.
3. Khi duyệt, từ chối hoặc yêu cầu bổ sung ở bước này, trình duyệt chuyển sang trang xác nhận của Keycloak rồi quay lại đúng việc và gửi quyết định. Chưa có passkey thì hiện hộp thoại mời đăng ký.

Cần biết thêm:

- BFF kiểm lại: token phải do passkey cấp trong 5 phút qua, và một lần chạm chỉ quyết định một lần. Không qua được thì trả `401` mã `CAN_XAC_THUC_PASSKEY` và không ghi gì.
- Duyệt nhanh nhiều hồ sơ và trợ lý không duyệt thay được bước này; người duyệt mở từng hồ sơ.
- Bước passkey luôn được niêm phong trong nhật ký quyết định (mức xác thực, thời điểm), kể cả quy trình không có tiền.
- Nét ký tay và xác nhận bằng passkey là "bằng chứng xác nhận", không phải chữ ký số có giá trị như chữ ký trên giấy.
- Đổi tên miền hệ thống thì passkey đã đăng ký mất tác dụng. Hạn chế khác ở [LIMITATIONS.md](../LIMITATIONS.md#thiết-bị-và-passkey).
- Người duyệt mất hoặc đổi thiết bị phải nhờ quản trị viên xóa passkey cũ rồi đăng ký lại: xem [Người dùng mất thiết bị passkey](CONFIGURATION.md#người-dùng-mất-thiết-bị-passkey).
- Hoàn tác phía Keycloak: `./scripts/setup-passkey.sh --undo`. Quy trình đã có bước passkey khi đó vẫn đòi passkey nên không duyệt được cho đến khi chạy lại script.

## Bước 3. Viết bảng quy tắc DMN

- **Điều kiện:** hit policy `COLLECT`, một kết quả tên `reason` (chuỗi). Mỗi dòng khớp là một lý do không đạt; hồ sơ vẫn đến người duyệt, luật không tự từ chối thay người.
- **Rẽ nhánh:** hit policy `FIRST`, dòng đầu tiên khớp thắng; dòng cuối toàn `-` làm mặc định. Kết quả được dùng trong `conditionExpression` của BPMN (`${capDuyet == 'truong-phong'}`).
- **Ô điều kiện:** `-` (bỏ qua), hoặc `==`, `!=`, `<`, `>`, `<=`, `>=` với hằng (`"chuỗi"`, số, `true`/`false`) hay tên một biến (`< soTien`). Kết quả chỉ là hằng.
- **Đầu vào:** chỉ trường **bắt buộc** của form, `initiator`, hoặc cột tra cứu. Trường tùy chọn để trống thì không thành biến, bảng quy tắc sẽ lỗi.
- **Cột tra cứu:** dòng nào đọc `<ten>_<cột>` phải có ô `<ten>_found == true` (khi không tìm thấy, cột là giá trị mặc định và sẽ khớp nhầm).

Ba dòng đầu của `duyetToTrinh_capDuyet` (đầu vào: `cb_found`, `dm_found`, `dm_con_lai`, `dm_nguong_truong_phong`):

| `cb_found` | `dm_found` | `dm_con_lai` | `dm_nguong_truong_phong` | `capDuyet` | `lyDoChuyenCap` |
|---|---|---|---|---|---|
| `== false` | - | - | - | `"ban-giam-doc"` | `"Không xác định được đơn vị của người gửi"` |
| - | `== false` | - | - | `"ban-giam-doc"` | `"Đơn vị chưa có định mức năm nay"` |
| - | `== true` | `< soTien` | - | `"ban-giam-doc"` | `"Vượt định mức còn lại của đơn vị"` |

Khi một hồ sơ đã có người duyệt và lần kiểm tra lại chuyển nó lên cấp trên, giao diện hiện "Tự động chuyển cấp" kèm `lyDoChuyenCap`.

## Bước 4. Tải lên

Trên giao diện: đăng nhập bằng một quản trị viên của nhóm quản lý quy trình, mục **Quản lý quy trình**, bấm **Tạo quy trình**, chọn **Mở từ tệp**, chọn tệp `.bpmn20.xml` cùng các tệp `.dmn` của nó rồi **Đưa vào sử dụng**. `duyet-to-trinh` khai `quanLyNhom` = `ban-giam-doc`, nên tải lại nó cần một quản trị viên có cả vai trò `ban-giam-doc` (không có trong các tài khoản thử); với tài khoản thử, `qt.quytrinh` tải được `xac-nhan-sinh-vien` (nhóm `ctsv`), `qt.daotao` tải được `duyet-de-cuong` (nhóm `phong-dao-tao`). Hoặc bằng lệnh:

```bash
./scripts/deploy-process.sh app/processes/xac-nhan-sinh-vien.bpmn20.xml app/processes/xac-nhan-sinh-vien.*.dmn
ADMIN_USER=qt.daotao ./scripts/deploy-process.sh app/processes/duyet-de-cuong.bpmn20.xml app/processes/duyet-de-cuong.*.dmn
```

Lệnh đăng nhập bằng `ADMIN_USER` (mặc định `qt.quytrinh`), mật khẩu `ADMIN_PASSWORD` (mặc định `DEMO_USER_PASSWORD`).

Khóa quy trình (`<process id>`) chỉ gồm chữ thường, số và `-`, dài tối đa **22 ký tự**: Flowable đặt mã định nghĩa là `khóa:phiên bản:uuid` và nếu dài quá 64 ký tự thì bỏ hẳn khóa, mục Việc cần làm và cây tri thức không nhận ra quy trình. Trình soạn quy trình tự rút gọn khóa sinh từ tên dài (cắt theo từ, thêm 4 ký tự băm để hai tên dài không trùng khóa).

Hệ thống kiểm tra quyền tải lên, kiểm tra gói, rồi **ghim** mỗi khóa DMN thành `<khóa>__<băm nội dung>` và sửa BPMN theo khóa đã ghim trước khi triển khai (DMN trước, BPMN sau). Hồ sơ đang xử lý giữ quy tắc nó bắt đầu với; tải bảng quy tắc mới chỉ áp dụng cho hồ sơ mới. Tệp đặt trong `app/processes/` (tên `<khóa>.bpmn20.xml`, `<khóa>.<tên>.dmn`) được ứng dụng tự triển khai khi khởi động nếu nội dung đổi.

### Ai được tải lên

Mỗi quản trị viên (vai trò `quan-tri-quy-trinh`) chỉ thấy và chỉ thay được quy trình của nhóm mình. "Nhóm mình" là một trong các nhóm `quanLyNhom` mà tài khoản có vai trò; quy trình cũ không khai `quanLyNhom` thì mọi quản trị viên đều quản lý được. Khi tải lên, hệ thống đọc khóa `<process id>` của tệp BPMN rồi:

| Trường hợp | Quy tắc | Thông báo khi bị từ chối (403) |
|---|---|---|
| Không có vai trò `quan-tri-quy-trinh` | Từ chối mọi thao tác quản trị | "Chỉ quản trị quy trình được dùng chức năng này" |
| Khóa đã được triển khai | Nhóm quản lý **của phiên bản đã triển khai mới nhất** của khóa đó quyết định; phiên bản mới được khai nhóm khác (bàn giao quy trình) | "Quy trình `<khóa>` do nhóm `<nhãn nhóm>` quản lý" |
| Khóa mới | `quanLyNhom` của tệp phải có ít nhất một nhóm bạn thuộc về (hoặc bỏ trống) | "Quy trình mới chỉ được giao cho nhóm bạn thuộc về (`<nhãn nhóm>`)" |

Nhãn nhóm lấy từ `api.vai_tro`. Ví dụ: `qt.daotao` (nhóm `phong-dao-tao`) tải `xac-nhan-sinh-vien` (nhóm `ctsv`) nhận "Quy trình xac-nhan-sinh-vien do nhóm Cán bộ Công tác sinh viên quản lý". Trang **Quản lý quy trình** cũng chỉ liệt kê quy trình của nhóm mình, kèm nhóm quản lý.

## Bộ kiểm tra từ chối gì

Flowable chạy được mã trong BPMN (script, lớp Java, biểu thức gọi phương thức), nên bộ kiểm tra chỉ nhận những gì PlacetFlow dùng. Bị từ chối:

- `scriptTask`, `callActivity`, `sendTask`, `businessRuleTask` và mọi phần tử ngoài danh sách cho phép.
- Thuộc tính `flowable:class`, `flowable:delegateExpression`, `flowable:expression`, listener (`executionListener`, `taskListener`), kể cả qua namespace khác (`activiti:`).
- `serviceTask` khác `external-worker` (topic `lookup`, `ai-screen`, `issue-document`) hoặc `dmn`.
- Biểu thức khác phép so sánh một biến với hằng (`${decision == 'duyet'}`) hoặc một biến trần (`${initiator}`).
- `dataObject` lạ, tra cứu vào view chưa đăng ký hay cột không có, trường form trùng tên biến của nền tảng.
- Mã `dataObject` trùng mã một trường form hay tên một kết quả DMN (mỗi `dataObject` thành biến cùng tên, trường hay kết quả đó sẽ ghi đè nó).
- `moTa` dài quá 300 ký tự, `phongBan` quá 80 ký tự, `quanLyNhom` không phải danh sách nhóm cách nhau bằng dấu phẩy.
- Dòng `goiYMuc` không có dạng `mã_trường = gợi ý`, trỏ tới trường không có, hai dòng cho một trường, gợi ý dài quá 200 ký tự.
- DOCTYPE, processing instruction, tệp lớn hơn 256 KB, lồng quá 32 cấp.
- Trường có tên là từ khóa JUEL (`le`, `ne`, `eq`, `lt`, `gt`, `ge`, `div`, `mod`, `and`, `or`, `not`, `empty`, `null`, `true`, `false`, `instanceof`); `decision`, `comment`, `exceptionNote` trên biểu mẫu bắt đầu hoặc bước bổ sung của người gửi.
- `flowable:assignee` khác `${initiator}`. Tên tệp hoặc khóa DMN bắt đầu bằng `nhap_`: tên này dành cho bản chạy thử.

Thông báo lỗi bằng tiếng Việt chỉ rõ phần tử hoặc ô luật sai.

## Tệp sinh từ bản thiết kế

Tệp do bộ sinh viết mang bản thiết kế trong `process/extensionElements/placetflow:spec`. Khi tải lên, hệ thống dựng lại từ bản thiết kế đó: nếu BPMN không trùng từng byte hoặc DMN khác, quy trình vẫn được triển khai nhưng bỏ bản thiết kế và báo lý do, nên sửa tay rồi tải lên thì quy trình mất bản thiết kế nhưng vẫn mở được trong trình soạn quy trình. Khi đó kết quả tải lên có `specStripped` (lý do bằng chữ) (giao diện không hiện lý do); `specStripped` là `null` khi bản thiết kế được giữ.

Có thể gửi thẳng một bản thiết kế, không cần XML: `from-spec` đổi bản thiết kế thành sơ đồ khối, `deploy` kiểm tra rồi triển khai sơ đồ đó.

```bash
token=$(curl -s http://localhost:9080/auth/realms/placetflow/protocol/openid-connect/token -d grant_type=password -d client_id=placetflow-web -d username=quan.tri --data-urlencode "password=${QUAN_TRI_PASSWORD:-$DEMO_USER_PASSWORD}" | jq -r .access_token)
api=http://localhost:9080/api/admin/canvas
graph=$(jq -c '{spec: .}' app/examples/specs/minimal.json | curl -s -H "Authorization: Bearer $token" -H 'Content-Type: application/json' --data-binary @- $api/from-spec | jq -c .graph)
jq -nc --argjson graph "$graph" '{graph: $graph, baseVersion: null}' | curl -s -H "Authorization: Bearer $token" -H 'Content-Type: application/json' --data-binary @- $api/deploy | jq .
```

Mật khẩu `quan.tri` là `QUAN_TRI_PASSWORD` trong `.env` (nạp `.env` trước: `set -a; . ./.env; set +a`); `.env` tạo trước khi có dòng này thì lệnh tự dùng `DEMO_USER_PASSWORD`.

`baseVersion` là phiên bản đang sửa, `null` khi tạo mới; lệch phiên bản trả 409 kèm phiên bản mới hơn. Sơ đồ còn lỗi thì `deploy` từ chối và nêu lỗi.

## Hồ sơ dừng ở bước tự động

Trang Quản lý quy trình báo "bước tự động bị kẹt" khi bước tra dữ liệu lỗi hết số lần thử, thường do nguồn dữ liệu bị bỏ đăng ký. Khôi phục nguồn, rồi đưa bước đó chạy lại bằng service token qua cổng (trả 204):

```bash
GW=http://localhost:9080
svc=$(curl -s "$GW/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=client_credentials -d client_id=placetflow-bff --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
job=$(curl -s -H "Authorization: Bearer $svc" "$GW/workflow/management/deadletter-jobs?processInstanceId=<mã hồ sơ>" | jq -r '.data[0].id // empty')
curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $svc" -H 'Content-Type: application/json' -d '{"action":"move"}' "$GW/workflow/management/deadletter-jobs/$job"
```

## Khi không thấy như mong đợi

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Tải lên báo lỗi | Đọc thông báo: bộ kiểm tra nêu phần tử, thuộc tính hoặc ô DMN bị từ chối. Lỗi "Flowable từ chối …" là nền tảng không nhận tệp (XML hợp lệ nhưng sai mô hình) |
| Quy trình không hiện trong "Tạo đề nghị" | Vai trò của bạn không nằm trong `candidateStarterGroups`; nhấn **Làm mới** |
| Tải lên báo "Quy trình … do nhóm … quản lý" | Khóa đó thuộc nhóm khác; nhờ quản trị viên của nhóm đó tải, hoặc đổi khóa nếu đây là quy trình mới |
| Quy trình nằm trong nhóm "Khác" của danh mục | BPMN chưa khai `phongBan` |
| Hồ sơ đứng ở "Hồ sơ đang được xử lý" | Worker `lookup` lỗi và đang thử lại (mỗi phút, sau 3 lần thành job chết). Xem `docker compose logs app \| grep -E "worker failed\|lookup"` |
| DMN lỗi "Unknown property" | Bảng quy tắc đọc một biến không có: thường là trường tùy chọn bị để trống, hoặc cột tra cứu viết sai tên |
| Không ai thấy việc | `candidateGroups` trỏ tới nhóm không ai có; kiểm tra vai trò trong Keycloak và giá trị `nhom_truong_*` của view; hoặc `candidateGroups` lấy từ một tra cứu mà `<ten>_found = false` thì nhóm rỗng, BPMN phải rẽ nhánh theo `<ten>_found` trước |
| Mọi hồ sơ đều "Không đủ điều kiện" | Khóa tra cứu không khớp dữ liệu (`<ten>_found = false`): kiểm tra biến dùng làm khóa và dữ liệu trong silo |
| Hồ sơ có dòng "Nội dung chưa được đọc trước" | Chưa bật AI (`LLM_PROVIDER=off`), hoặc Ollama chưa tải xong model hoặc chưa chạy; luật vẫn quyết định, người duyệt tự đọc ghi chú |

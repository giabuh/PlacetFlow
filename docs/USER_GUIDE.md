<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hướng dẫn sử dụng

DX-OS hiện màn hình theo vai trò của người đăng nhập: mỗi người chỉ thấy các mục mình được dùng ở thanh bên. Một người có thể giữ nhiều vai trò. Các từ "đề nghị", "hồ sơ", "văn bản", "quy trình", "đơn vị"… theo từ ngữ tổ chức đặt ở **Cài đặt**, nên trên máy của bạn có thể khác với hướng dẫn này.

Sau khi đăng nhập, trang **Ứng dụng** mở DX-OS, Chat nội bộ (khi bật) và trang tài khoản Keycloak bằng cùng một lần đăng nhập.

## Vai trò và màn hình

Quy tắc lấy từ `app/web/src/layout/nav.js` và `app/web/src/App.vue`; server kiểm lại quyền ở từng route ([API_REFERENCE.md](API_REFERENCE.md)).

| Màn hình | Địa chỉ | Ai thấy |
|---|---|---|
| Tổng quan | `#/tong-quan` | `ban-giam-doc`, `quan-tri-quy-trinh` và người duyệt; số liệu theo vai trò. Người khác mở thì về **Đề nghị của tôi** |
| Hộp việc | `#/viec` | Người thuộc ít nhất một nhóm duyệt (vai trò có đơn vị). Người khác thấy cùng mục này với tên **Cần bổ sung**, chỉ chứa hồ sơ của chính họ đang chờ bổ sung |
| Danh mục quy trình, Tạo đề nghị | `#/quy-trinh` | Người được gửi ít nhất một quy trình |
| Đề nghị của tôi, Theo dõi | `#/de-nghi` | Mọi người đăng nhập; chỉ hồ sơ do mình gửi |
| Hỏi đáp | `#/hoi-dap` | Mọi người đăng nhập, khi đồ thị có quy trình chi tiền; chỉ thấy dữ liệu mình được xem |
| Văn bản | `#/van-ban` | Nhóm đã cấp văn bản; thấy văn bản nhóm mình cấp. Người nhận mở văn bản của mình bằng **Xem văn bản** trên trang theo dõi hồ sơ |
| Quản lý quy trình › Quy trình, Khung vẽ | `#/quan-ly`, `#/khung-ve` | `quan-tri-quy-trinh` |
| Hộp đen quyết định | `#/hop-den`, `#/hop-den/<số dòng>` | `ban-giam-doc` (thấy hết), `quan-tri-quy-trinh` (quy trình mình quản lý) |
| Quản lý quy trình › Tác động thay đổi | `#/thay-doi` | `ban-giam-doc`, `quan-tri-quy-trinh`; quản trị chỉ thấy quy trình nhóm mình quản lý, chỉ quản trị so được bản nháp |
| Đồ thị tổ chức › Theo ngày | `#/theo-ngay` | `ban-giam-doc`, `quan-tri-quy-trinh` |
| Vận hành › Người then chốt | `#/vang-mat` | `ban-giam-doc`, `quan-tri-quy-trinh`; chỉ dữ liệu của các quy trình mình theo dõi |
| Đồ thị tổ chức › Toàn cảnh, màn hình trình chiếu | `#/ban-sao`, `#/trinh-dien` | `ban-giam-doc`, `quan-tri-quy-trinh`; quản trị quy trình không thấy ngân sách và chỉ nghe quy trình mình quản lý |
| Vận hành › Hồ sơ đang chạy | `#/van-hanh` | `ban-giam-doc`, `quan-tri-quy-trinh`, hoặc người duyệt ở một bước của ít nhất một quy trình |
| Vận hành › Vướng mắc | `#/vuong-mac` (địa chỉ cũ `#/bai-hoc`) | Người duyệt ở một bước cố định của quy trình (chỉ xem); `quan-tri-quy-trinh` với quy trình nhóm mình quản lý (ẩn, đưa vào luật) |
| Quản trị › Cài đặt | `#/cai-dat` | `ban-giam-doc` |
| Quản trị › Người dùng, Đơn vị, Vai trò, Trạng thái hệ thống | `#/nguoi-dung`, `#/don-vi`, `#/vai-tro`, `#/he-thong` | `quan-tri-he-thong` |
| Quản lý quy trình › Quy chế | `#/quy-che` | `ban-giam-doc`, `quan-tri-quy-trinh` |
| Đồ thị tổ chức › Liên thông dữ liệu | `#/lien-thong` | Người mà máy chủ cho xem bản đồ liên thông (kể cả trưởng đơn vị) |
| Trang kiểm chứng | `/v/<mã văn bản>` | Bất kỳ ai, không cần đăng nhập |

Mở thẳng địa chỉ của màn hình mình không được dùng thì trình duyệt quay về trang **Ứng dụng**.

Cột đầu ghi vị trí trên thanh bên theo dạng **Mục › Thẻ**. Mục là một dòng ở thanh bên; thẻ là các tab trên đầu trang của mục đó, và thanh thẻ chỉ hiện khi bạn thấy từ hai thẻ trở lên. Mỗi người chỉ thấy các thẻ mình được mở; bấm một mục thì mở thẻ đầu tiên bạn thấy. Địa chỉ `#/…` cũ vẫn mở đúng thẻ.

## Người gửi

Nhân viên (hoặc sinh viên trong bản demo) gửi đề nghị và theo dõi kết quả.

1. **Tạo đề nghị:** mở **Danh mục quy trình**, chọn quy trình. Mỗi quy trình ghi rõ ai duyệt, qua những bước nào và văn bản sẽ nhận.
2. **Điền biểu mẫu:** tự điền, hoặc mô tả nhu cầu bằng lời rồi bấm **Điền giúp** để AI điền. AI chỉ điền nháp; bạn đọc lại và sửa trước khi gửi.
3. **Lưu ý từ các lần trước:** với quy trình đã có bài học, biểu mẫu hiện tối đa 3 lưu ý (lý do hay bị trả về, kèm số lần), theo loại chi bạn chọn. Lưu ý không chặn việc gửi.
4. **Kiểm tra trước khi gửi:** hệ thống báo trường còn thiếu, điều kiện chưa đạt và cảnh báo về nội dung, kèm việc nên làm. Bạn vẫn quyết định có gửi hay không.
5. **Gửi:** bấm nút gửi. Hồ sơ hiện ở **Đề nghị của tôi** với trạng thái và việc cần làm tiếp.
6. **Theo dõi:** bấm vào hồ sơ để xem thanh các bước: bước đã qua (ai xử lý, lúc nào), bước đang chờ, bước còn lại. Bạn không thấy luồng nội bộ, dữ liệu tra từ phòng ban hay nhãn AI; đó là thông tin cho người duyệt.
7. **Bổ sung khi được yêu cầu:** khi người duyệt trả hồ sơ, thanh bước ghi "Đang chờ bạn bổ sung" và có nút **Bổ sung ngay**. Trang bổ sung đưa yêu cầu của người duyệt lên đầu; sửa các trường rồi bấm **Gửi bổ sung**.
8. **Nhận văn bản:** khi được duyệt, mở **Văn bản**, bấm **Tải PDF**. Văn bản có mã QR để bên ngoài tự kiểm chứng.

## Người duyệt

Người thuộc một nhóm duyệt (ví dụ trưởng phòng, cán bộ phụ trách).

1. **Hộp việc** liệt kê hồ sơ đang chờ nhóm của bạn; lọc theo quy trình và theo nhãn AI.
2. Mở một hồ sơ để xem:
   - nội dung và tệp đính kèm người gửi nộp;
   - **Dữ liệu liên thông** tra từ các phòng ban (ví dụ tình trạng học tập, định mức còn lại);
   - kết quả luật điều kiện (bảng DMN): đạt, hoặc lý do chưa đạt;
   - nhãn AI ("Hợp lệ", "Cần lưu ý", "AI không khả dụng") và lý do. AI chỉ nâng mức cảnh báo, không tự duyệt hay từ chối; người duyệt quyết định.
3. Chọn duyệt, từ chối hoặc yêu cầu bổ sung, ghi ý kiến, bấm **Xác nhận**. Yêu cầu bổ sung phải nêu rõ cần bổ sung gì; **Soạn câu hỏi bổ sung** nhờ AI soạn sẵn câu hỏi từ nội dung hồ sơ để bạn sửa.
4. **Duyệt hàng loạt:** nút "Duyệt n hồ sơ hợp lệ" trong Hộp việc chỉ duyệt các hồ sơ AI gắn "Hợp lệ"; hồ sơ khác ở lại để đọc từng cái. Hồ sơ mức Cao hoặc Nghiêm trọng cũng ở lại, và hồ sơ mà việc tính mức tác động bị lỗi (cột "Tác động" báo "Chưa tính được") cũng ở lại. Hồ sơ "Chưa đủ dữ liệu" thì không bị chặn vì lý do này.
5. **Mức tác động:** với quy trình có số tiền và đơn vị chịu chi, **Hộp việc** có cột "Tác động" và bộ lọc "Mức tác động". Mở hồ sơ để thấy bảng **Tác động nếu duyệt**:
   - mức chung (Thấp, Trung bình, Cao, Nghiêm trọng) là mức của yếu tố cao nhất; "Chưa đủ dữ liệu" nghĩa là chưa đủ dữ liệu để xếp mức;
   - câu tóm tắt, ghi rõ do AI viết (mọi con số đã đối chiếu) hay là câu mẫu;
   - thanh ngân sách: đã duyệt, đang chờ, hồ sơ này, so với hạn mức;
   - các yếu tố theo bốn nhóm: Ngân sách, Tiền lệ, Dấu hiệu cần kiểm tra, Ảnh hưởng về sau; bấm một yếu tố để xem căn cứ sáng lên trong đồ thị nhỏ;
   - giờ đồ thị được cập nhật lần cuối.

   Mức chỉ để tham khảo và không đổi đường đi của hồ sơ; bạn quyết định. Người gửi không thấy mức này.
   Khi máy chủ có model nhúng, bảng còn liệt kê tối đa 3 **đề nghị có nội dung gần giống** trước đây, kèm số tiền, trạng thái và độ giống.
   **Hộp đen quyết định:** với đề nghị chi, mỗi lần bạn quyết định, hệ thống niêm phong bảng tác động bạn vừa thấy. Mở **Hộp đen quyết định** để xem lại: mức, ngân sách, từng yếu tố, phiên bản đồ thị và ba dòng kiểm (nội dung khớp mã băm, khớp sổ ghi, chuỗi sổ nguyên vẹn). Không khớp thì hiện cảnh báo đỏ.
6. **Thu hồi văn bản:** ở **Văn bản**, bấm **Thu hồi** trên văn bản nhóm bạn đã cấp, nhập lý do. Trang kiểm chứng báo "Đã thu hồi" ngay.
7. **Vận hành › Vướng mắc:** chọn một quy trình bạn duyệt để xem các lý do trả về hoặc từ chối lặp lại ở từ 3 đề nghị trở lên trong 12 tháng qua, kèm số lần, đơn vị và nhóm chi.

## Hỏi đáp

Mọi người đăng nhập đều dùng được mục **Hỏi đáp** khi đồ thị có quy trình chi tiền, không chỉ người duyệt. Gõ câu hỏi bằng lời thường về chi tiêu, ngân sách, nhà cung cấp. Câu trả lời ngắn, kèm các nút nguồn: bấm một nút để xem dữ liệu gốc và các nút liên quan. Chỉ thấy dữ liệu bạn được xem; ghi "Câu trả lời mẫu" nghĩa là AI không dùng được và đây là kết quả tìm thẳng.

## Người vận hành quy trình

Vai trò `quan-tri-quy-trinh`: dựng và sửa quy trình của nhóm mình quản lý.

1. **Quản lý quy trình › Quy trình** liệt kê quy trình của nhóm bạn: phiên bản, số hồ sơ đang chạy, tình trạng. Cột **Thao tác** có **Mở** và **Tác động** (xem phần Tác động thay đổi).
2. **Tạo quy trình** (nút trên trang Quy trình) mở khung vẽ. Thẻ **Tổ chức đã sẵn sàng chưa?** cho biết tổ chức đã đủ đơn vị, trưởng đơn vị, người dùng và vai trò có người giữ chưa.
3. Vẽ bằng các khối, hoặc mô tả bằng lời rồi bấm **Vẽ giúp tôi** để AI vẽ. Chỗ trợ lý muốn nhắc nằm ở thẻ **Trợ lý ghi chú**. Trợ lý không tự chọn ai được gửi và không triển khai.
4. Sửa theo **Lỗi và cảnh báo**; mở **Bản đồ dữ liệu** để xem mỗi trường đi từ khối nào tới khối nào.
5. **▶ Chạy thử** với giá trị mẫu để xem hồ sơ đi nhánh nào (bấm **Từng bước** để đi chậm). Chạy thử không tạo hồ sơ thật.
6. **Triển khai bản mới** khi thanh dưới báo **Sẵn sàng triển khai**. Hồ sơ đang chạy giữ phiên bản cũ.
7. **Ý nghĩa với đồ thị tri thức:** ở khối Nhập thông tin, mỗi trường có thể chọn "Ý nghĩa với đồ thị tri thức": Số tiền, Đơn vị chịu chi, Loại chi hoặc Nhà cung cấp (mã số thuế). Quy trình có bảng **Tác động nếu duyệt** khi biết số tiền và đơn vị chịu chi, từ các ý nghĩa này hoặc từ tờ trình của nó.
8. **Vận hành › Vướng mắc:** thẻ này gom lý do từ chối và yêu cầu bổ sung trong 12 tháng qua của một quy trình (từ 3 đề nghị trở lên). **Ẩn với người gửi** để lưu ý đó không hiện trên biểu mẫu. Khi bài học gắn với một loại chi và một mức tiền, **Đưa vào luật** mở hộp thoại: đọc luật bằng lời và bằng chứng, sửa chữ hoặc mức tối thiểu, bấm **Kiểm tra**, rồi **Triển khai phiên bản mới**. Chỉ khi quy trình có bảng lý do và hai trường Loại chi, Số tiền là bắt buộc.
9. **Doanh nghiệp mẫu:** `qt.quytrinh` (vai trò `qt-tai-chinh`) quản lý ba quy trình chi, nên thấy cả **Vận hành › Hồ sơ đang chạy** của chúng.
10. **Nạp gói có sẵn** và **Xuất gói** để chuyển quy trình (BPMN + DMN) giữa các hệ thống. Viết tệp bằng tay: [ADD_A_PROCESS.md](guides/ADD_A_PROCESS.md).

## Quy chế

Thẻ **Quản lý quy trình › Quy chế** cho `quan-tri-quy-trinh` và `ban-giam-doc`; chỉ `quan-tri-quy-trinh` được đăng và nối.

1. **Đăng quy chế:** nhập tên, dán nội dung hoặc chọn tệp PDF có chữ. Hệ thống tách theo "Điều N." (khoản "1." thành Điều N.1). PDF quét ảnh không đọc được: hãy dán nội dung.
2. Mở quy chế: mỗi Điều hiện các liên kết tới dòng luật hoặc bước duyệt. Khung **Chưa có luật thực thi** liệt kê Điều chưa có liên kết đã xác nhận.
3. **Đề xuất liên kết** cho AI chọn tối đa 3 ứng viên (không có AI thì dùng từ khóa); **Thêm liên kết** để chọn tay. Đề xuất chưa có hiệu lực: bấm **Xác nhận** hoặc **Từ chối**. Chỉ nối được tới quy trình nhóm bạn quản lý.
4. **Đăng phiên bản mới** rồi **So sánh với bản trước**: Điều thêm, bỏ, đổi, và quy trình bị ảnh hưởng kèm số đề nghị đang chạy. Liên kết của Điều đã đổi hiện **Cần xem lại**: đọc lại rồi **Xác nhận lại**.

## Tác động thay đổi

Thẻ **Quản lý quy trình › Tác động thay đổi** cho `quan-tri-quy-trinh` (quy trình nhóm mình quản lý) và `ban-giam-doc` (mọi quy trình, chỉ so hai phiên bản). Dùng trước khi triển khai để biết thay đổi chạm vào đâu. Ở **Quản lý quy trình › Quy trình**, link **Tác động** trên mỗi dòng mở thẳng thẻ này cho quy trình đó.

1. Chọn quy trình, rồi chọn **Bản nháp trên khung vẽ** (chỉ hiện khi trình duyệt này đang giữ bản nháp của bạn cho quy trình đó) hoặc **So hai phiên bản**. Bấm **Xem tác động**.
2. Đọc câu tóm tắt, rồi các bảng **Bước** (Mới, Bỏ, Đổi, Giữ; kèm số đề nghị đang chờ ở bước đó), **Luật** (dòng luật đổi, thêm, bỏ; dòng chỉ dời chỗ ghi **Dời chỗ**), **Quy chế** (Điều nối với bước hoặc dòng luật: **Khớp**, **Cần xem lại**, **Mất chỗ thực thi**; kèm dòng luật mới chưa có Điều) và **Đang chạy** (số đề nghị mở theo phiên bản, theo đơn vị, và số đang chờ ở bước đổi). Đề nghị đang chạy giữ phiên bản lúc gửi, không tự chuyển sang bản mới.
3. Bản nháp dựa trên phiên bản cũ hơn bản mới nhất thì có cảnh báo; kết quả vẫn so với bản mới nhất. Nếu thay đổi nằm ngoài bước và dòng luật (ví dụ điều kiện của đường đi), trang chỉ báo là có thay đổi khác.
4. **Đường đi thực tế:** chọn phiên bản, bấm **Xem đường đi**. Bảng cho biết mỗi bước chuyển đã được đi bao nhiêu lần, nằm trong hay ngoài thiết kế; kèm các bước chưa ai đi qua, các bước bị lặp (ví dụ vòng bổ sung) và giờ trung bình ở từng bước.

## Lãnh đạo

Vai trò `ban-giam-doc`.

1. **Tổng quan:** số hồ sơ, thời gian xử lý, so với kỳ trước (7, 30 hoặc 90 ngày). Nút **Nguồn** cạnh mỗi thẻ, mỗi số trong bảng theo quy trình và mỗi dòng định mức mở hộp "Nguồn của số liệu": cách tính, kỳ, nơi lấy dữ liệu, thời điểm tính và tối đa 50 bản ghi mới nhất làm nên số đó (bấm để mở hồ sơ hoặc việc). Với định mức, hộp còn ghi tổng các dòng có khớp số trên thẻ không. Người gửi và người duyệt cũng có nút này trên các thẻ của mình.
2. **Hộp đen quyết định** và **Đồ thị tổ chức › Theo ngày:** hộp đen liệt kê mọi quyết định duyệt, từ chối, bổ sung kèm tác động lúc đó và kết quả kiểm. Chọn một ngày ở **Theo ngày** để xem từng đơn vị tại ngày đó (người đứng đầu, hạn mức, đã duyệt, đang chờ, số đề nghị) cạnh hôm nay, và những thay đổi từ ngày đó. Ngày trước lần đồng bộ đầu tiên của đơn vị hiện "chưa ghi nhận trước …". Người gửi không đọc được nội dung đã niêm phong; trang theo dõi chỉ báo "Đã niêm phong" hoặc "Niêm phong không khớp".
3. **Vận hành › Người then chốt:** bảng "Người then chốt" cho biết mỗi vai trò duyệt có mấy người đang giữ (tài khoản đang bật): "Không ai giữ", "Một người" hoặc "Đủ người", cùng số việc đang chờ và số quyết định 90 ngày gần nhất; vai trò thiếu người có dòng gợi ý giao thêm người giữ. Bên dưới, chọn 1 đến 5 người, nhập số ngày (1 đến 30) và bấm **Thử**: trang nêu những đề nghị đang chờ sẽ tắc vì không còn ai được quyết định, những việc sẽ chuyển sang người khác, và số quyết định mới phải chờ thêm (ước theo 90 ngày gần nhất). Đây chỉ là giả định, không lưu gì.
4. **Đồ thị tổ chức › Toàn cảnh:** toàn cảnh tổ chức như đồ thị đang giữ. Gõ tên vào ô tìm (có dấu hay không đều được), bấm một kết quả để xem thông tin, nguồn và các liên kết; **Thêm các mục liên quan vào hình** vẽ thêm lân cận (hình tối đa 300 mục), **Xem dạng danh sách** là bản chữ của hình. Chọn một ngày để xem cấu trúc như lúc đó (lịch sử chỉ bắt đầu từ lần đồng bộ đầu của bản cài). **Tải JSON-LD** (ORG, PROV-O) và **Tải NGSI-LD** lưu những gì bạn được đọc; tệp không có tên đăng nhập hay mã người. **Mở màn hình trình chiếu** (`#/trinh-dien`) là màn hình toàn khung: khi có đề nghị được gửi hoặc quyết định, quy trình và bước tương ứng sáng lên và dòng chữ chạy ghi lại.
5. **Vận hành › Hồ sơ đang chạy:** mỗi quy trình, hồ sơ đang nằm ở bước nào, hồ sơ nào chờ quá lâu. Nút **Đường đi thực tế** so lối thiết kế của phiên bản đang chạy với lối các hồ sơ đã đi: cạnh ngoài thiết kế, cạnh chưa ai đi, bước lặp lại và giờ trung bình mỗi bước.
6. **Quản trị › Cài đặt:** tên tổ chức in trên văn bản, từ ngữ dùng trên giao diện (ví dụ "đề nghị" thành "phiếu yêu cầu"), có in quốc hiệu hay không.

## Quản trị

Vai trò `quan-tri-he-thong`.

1. **Người dùng:** **Thêm người dùng**, gán vai trò và đơn vị, khóa hoặc mở khóa, **Đặt mật khẩu tạm**.
2. **Đơn vị:** thêm đơn vị và chọn người duyệt. Đơn vị mới tự có vai trò trưởng đơn vị (`truong-<mã>`).
3. **Vai trò:** tên hiển thị và đơn vị của vai trò; vai trò có đơn vị là một nhóm duyệt.
4. **Trạng thái hệ thống:** các dịch vụ lõi còn hoạt động không và thời gian phản hồi, đo lúc mở trang.
5. **Quản trị › Cài đặt**, thẻ **Cài gói ngành** (cần đủ `quan-tri-he-thong`, `ban-giam-doc`, `quan-tri-quy-trinh`): dựng phòng ban, nhân sự, định mức từ tệp CSV, xem trước rồi mới ghi; tải cùng tệp lại chỉ thêm hoặc cập nhật. Mẫu: `app/examples/cong-ty-moi/`. CSV lưu dạng UTF-8; số tiền viết liền, không dấu chấm. Tiến độ được giữ trong trình duyệt của từng người, nên sang trang khác, mở thẻ khác hay tải lại trang vẫn ở đúng bước; riêng mật khẩu lần đầu không được lưu, chỉ hiện ở thẻ vừa cài, hãy tải danh sách ngay. Mỗi đề xuất của AI hiện trạng thái theo khung vẽ: đang vẽ, đã vẽ và còn việc gì, đã triển khai.
6. **Đồ thị tri thức:** sau khi nhập CSV vào view của một phòng, gọi `POST /api/admin/ekg/sync` để cập nhật đồ thị ngay, không chờ lần đồng bộ 5 phút ([API_REFERENCE.md](API_REFERENCE.md)).

## Bên nhận văn bản

Ngân hàng, cơ quan, đối tác nhận văn bản không cần tài khoản.

1. Quét mã QR trên văn bản. Trang kiểm chứng báo một trong các trạng thái: **Hợp lệ**, **Hết hạn**, **Đã thu hồi**, **Không tồn tại**, **Không xác minh được** (sổ ghi bị thay đổi sau lần kiểm tra trước).
2. Trang chỉ hiện tên viết tắt và 4 ký tự cuối của mã người nhận, ngày cấp, hạn dùng.
3. Thả tệp PDF nhận được vào trang để đối chiếu mã băm với bản gốc (cần HTTPS hoặc mở trên chính máy chủ).

## Tài khoản thử

Danh sách tài khoản của bản demo và cách lấy mật khẩu: [DEVELOPMENT_SETUP.md](DEVELOPMENT_SETUP.md).

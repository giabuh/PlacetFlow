<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hướng dẫn sử dụng

PlacetFlow hiện màn hình theo vai trò của người đăng nhập: mỗi người chỉ thấy các mục mình được dùng ở thanh bên. Một người có thể giữ nhiều vai trò. Các từ "đề nghị", "hồ sơ", "văn bản", "quy trình", "đơn vị"… theo từ ngữ tổ chức đặt ở **Cài đặt**, nên trên máy của bạn có thể khác với hướng dẫn này.

Sau khi đăng nhập, bạn vào cổng ứng dụng. Phần **Ứng dụng của bạn** liệt kê các ứng dụng bạn dùng được, **Công việc của tôi** liệt kê việc đang chờ, **Công cụ khác** mở Chat nội bộ (khi bật) và trang tài khoản Keycloak bằng cùng một lần đăng nhập. Nút **Cổng** ở đầu thanh bên đưa bạn quay lại đây.

## Vai trò và màn hình

Quy tắc lấy từ `app/web/src/layout/nav.ts` và `app/web/src/App.vue`; server kiểm lại quyền ở từng route ([API_REFERENCE.md](API_REFERENCE.md)).

| Màn hình | Địa chỉ | Ai thấy |
|---|---|---|
| Cổng ứng dụng | `#/` | Mọi người đăng nhập |
| Ứng dụng › tên ứng dụng | `#/ung-dung/<mã>` | Người được tạo hồ sơ, đang giữ việc, từng tham gia một hồ sơ của ứng dụng, hoặc thuộc nhóm quản lý |
| Tổng quan | `#/tong-quan` | `ban-giam-doc`, `quan-tri-quy-trinh` và người duyệt; số liệu theo vai trò. Người khác mở thì về **Đề nghị của tôi** |
| Hộp việc | `#/viec` | Người thuộc ít nhất một nhóm duyệt (vai trò có đơn vị). Người khác thấy cùng mục này với tên **Cần bổ sung**, chỉ chứa hồ sơ của chính họ đang chờ bổ sung |
| Danh mục quy trình, Tạo đề nghị | `#/quy-trinh` | Người được gửi ít nhất một quy trình |
| Đề nghị của tôi, Theo dõi | `#/de-nghi` | Mọi người đăng nhập; chỉ hồ sơ do mình gửi |
| Văn bản | `#/van-ban` | Nhóm đã cấp văn bản; thấy văn bản nhóm mình cấp. Người nhận mở hoặc tải văn bản của mình bằng **Xem văn bản** và **Tải PDF** trên trang theo dõi hồ sơ |
| Quản lý quy trình › Quy trình, Khung vẽ | `#/quan-ly`, `#/khung-ve` | `quan-tri-quy-trinh` |
| Hộp đen quyết định | `#/hop-den`, `#/hop-den/<số dòng>` | `ban-giam-doc` (thấy hết), `quan-tri-quy-trinh` (quy trình mình quản lý) |
| Đồ thị tổ chức › Toàn cảnh (kèm khối tổ chức tại một ngày), màn hình trình chiếu | `#/ban-sao`, `#/trinh-dien` (địa chỉ cũ `#/theo-ngay` mở Toàn cảnh) | `ban-giam-doc`, `quan-tri-quy-trinh`; quản trị quy trình không thấy ngân sách và chỉ nghe quy trình mình quản lý |
| Vận hành › Hồ sơ đang chạy | `#/van-hanh` | `ban-giam-doc`, `quan-tri-quy-trinh`, hoặc người duyệt ở một bước của ít nhất một quy trình |
| Vận hành › Vướng mắc | `#/vuong-mac` (địa chỉ cũ `#/bai-hoc`) | Người duyệt ở một bước cố định của quy trình (chỉ xem); `quan-tri-quy-trinh` với quy trình nhóm mình quản lý (ẩn, đưa vào luật) |
| Quản trị › Cài đặt | `#/cai-dat` | `ban-giam-doc` |
| Quản trị › Người dùng, Đơn vị, Vai trò, Trạng thái hệ thống | `#/nguoi-dung`, `#/don-vi`, `#/vai-tro`, `#/he-thong` | `quan-tri-he-thong` |
| Quản lý quy trình › Quy chế | `#/quy-che` | `ban-giam-doc`, `quan-tri-quy-trinh` |
| Đồ thị tổ chức › Liên thông dữ liệu | `#/lien-thong` | Người mà máy chủ cho xem bản đồ liên thông (kể cả trưởng đơn vị); người được giao tải tệp của đơn vị chỉ thấy phần **Dữ liệu của phòng tôi**. Trang có thẻ **Tình hình** cho mọi người; quản trị hệ thống có thêm thẻ **Cấu hình nguồn** |
| Trang kiểm chứng | `/v/<mã văn bản>` | Bất kỳ ai, không cần đăng nhập |

Mở thẳng địa chỉ của màn hình mình không được dùng thì trình duyệt quay về cổng ứng dụng.

Cột đầu ghi vị trí trên thanh bên theo dạng **Mục › Thẻ**. Mục là một dòng ở thanh bên; thẻ là các tab trên đầu trang của mục đó, và thanh thẻ chỉ hiện khi bạn thấy từ hai thẻ trở lên. Mỗi người chỉ thấy các thẻ mình được mở; bấm một mục thì mở thẻ đầu bạn thấy. Địa chỉ `#/…` cũ vẫn mở đúng thẻ.

## Dùng một ứng dụng

Một ứng dụng gom một quy trình với các trang để làm việc với nó: nhập kho, bảo trì thiết bị, nghỉ phép… Bạn không cần biết quy trình bên trong. Tên trang, chữ trên nút và cách bày do quản trị viên đặt, nên mỗi ứng dụng có thể khác nhau.

![Ứng dụng Nhập kho: số liệu, việc đang chờ và danh sách lô hàng](design/anh-ung-dung.png)

1. **Mở ứng dụng.** Bấm tên ứng dụng ở cổng hoặc ở nhóm **Ứng dụng** trên thanh bên. Con số cạnh tên là số việc đang chờ bạn. Nút trên thẻ ở cổng đưa thẳng tới việc cần làm: xử lý việc đang chờ, tạo mới, hoặc **Mở ứng dụng**.
2. **Tạo mới.** Bấm nút tạo ở góc phải (ví dụ "Tạo phiếu nhập"), điền biểu mẫu rồi gửi. Nếu ứng dụng gắn với một sổ dữ liệu, khi bạn nhập mã, khung **Đã có trong sổ** gợi ý các dòng có thể trùng: chọn dòng đúng để dùng mã của dòng đó, hoặc bấm **Đây là dòng mới**. Thông tin đang có trong sổ không bị ghi đè; sau khi gửi, trang báo mục nào sổ giữ giá trị cũ.
3. **Hoàn thành việc.** Bấm **Xử lý** ở danh sách việc, hoặc mở một mục rồi bấm **Xử lý**; tên bước đứng ngay bên cạnh. Trang chính hiện năm việc đầu, bấm **Xem cả … việc** để thấy hết. Trang của bước cho thấy thông tin các bước trước đã nhập mà bạn được xem, và các mục bạn cần điền. Điền xong thì bấm **Hoàn thành**; bước duyệt dùng nút **Xác nhận**. Nếu người khác trong nhóm vừa làm xong, trang báo bước không còn chờ bạn.
4. **Theo dõi.** Tìm theo tên hoặc lọc theo bước trong danh sách, bấm một mục để xem đang ở bước nào và lịch sử xử lý. Bạn chỉ thấy những mục mình tạo, đang giữ, từng xử lý hoặc quản lý.
5. **Bắt đầu việc liên quan.** Một nút trong trang có thể mở biểu mẫu của ứng dụng khác và điền sẵn vài mục. Đọc lại rồi mới gửi, hoặc bấm **Bỏ và điền từ đầu**.

**Hộp việc** và **Đề nghị của tôi** vẫn gom việc và đề nghị của mọi ứng dụng. Trang theo dõi có nút **Mở trong …** để quay về ứng dụng.

## Người gửi

Nhân viên (hoặc sinh viên trong bản demo) gửi đề nghị và theo dõi kết quả.

1. **Tạo đề nghị:** mở **Danh mục quy trình**, chọn quy trình. Mỗi quy trình ghi rõ ai duyệt, qua những bước nào và văn bản sẽ nhận.
2. **Điền biểu mẫu:** tự điền, hoặc mô tả nhu cầu bằng lời rồi bấm **Điền giúp** để AI điền. AI chỉ điền nháp; bạn đọc lại và sửa trước khi gửi.
3. **Lưu ý từ các lần trước:** với quy trình đã có bài học, biểu mẫu hiện tối đa 3 lưu ý (lý do hay bị trả về, kèm số lần), theo loại chi bạn chọn. Lưu ý không chặn việc gửi.
4. **Kiểm tra trước khi gửi:** hệ thống báo trường còn thiếu, điều kiện chưa đạt và cảnh báo về nội dung, kèm việc nên làm. Bạn vẫn quyết định có gửi hay không. Với **Đề nghị mua sắm** (doanh nghiệp mẫu): nếu mã số thuế chưa có, gửi **Đăng ký nhà cung cấp mới**. Khi phiếu thay đổi báo **Đã khớp**, quay lại đề nghị mua sắm và bấm **Kiểm tra trước khi gửi**.
5. **Gửi:** bấm nút gửi. Hồ sơ hiện ở **Đề nghị của tôi** với trạng thái và việc cần làm tiếp.
6. **Theo dõi:** bấm vào hồ sơ để xem thanh các bước: bước đã qua (ai xử lý, lúc nào), bước đang chờ, bước còn lại. Bạn không thấy luồng nội bộ, dữ liệu tra từ phòng ban hay nhãn AI; đó là thông tin cho người duyệt.
7. **Bổ sung khi được yêu cầu:** khi người duyệt trả hồ sơ, thanh bước ghi "Đang chờ bạn bổ sung" và có nút **Xử lý**. Trang bổ sung đưa yêu cầu của người duyệt lên đầu; sửa các trường rồi bấm **Gửi bổ sung**.
8. **Nhận văn bản:** khi được duyệt, mở đề nghị trong **Đề nghị của tôi** và bấm **Xem văn bản** (mở xem trong thẻ mới) hoặc **Tải PDF** (lưu tệp theo mã văn bản). Văn bản có mã QR để bên ngoài tự kiểm chứng.

## Người duyệt

Người thuộc một nhóm duyệt (ví dụ trưởng phòng, cán bộ phụ trách).

1. **Hộp việc** liệt kê hồ sơ đang chờ nhóm của bạn; lọc theo quy trình và theo nhãn AI.
2. Mở một hồ sơ: dòng đầu là hồ sơ gì, bao nhiêu tiền, của ai, đơn vị nào. Ngay dưới là **Gợi ý của trợ lý** (quy trình có số tiền và đơn vị chịu chi): một câu kết luận ("Có thể duyệt", "Nên duyệt, nhưng xem lại …", "Nên trả lại: …"), các chip lý do (bấm để xem căn cứ), thanh ngân sách và các lần mua cùng loại trước đây. Kết luận do luật đọc từ dữ liệu, không do AI đoán. Nút **Duyệt** và **Trả lại kèm câu hỏi đã soạn** chỉ chọn sẵn quyết định ở khung **Quyết định**; trợ lý không tự duyệt, bạn vẫn bấm **Xác nhận**. Bên dưới, luôn mở sẵn:
   - nội dung và tệp đính kèm người gửi nộp;
   - **Dữ liệu liên thông** tra từ các phòng ban (ví dụ tình trạng học tập, định mức còn lại);
   - kết quả luật điều kiện (bảng DMN): đạt, hoặc lý do chưa đạt;
   - nhãn AI ("Hợp lệ", "Cần lưu ý", "AI không khả dụng") và lý do. AI chỉ nâng mức cảnh báo, không tự duyệt hay từ chối; người duyệt quyết định.
3. Chọn duyệt, từ chối hoặc yêu cầu bổ sung, ghi ý kiến, bấm **Xác nhận**. Yêu cầu bổ sung phải nêu rõ cần bổ sung gì; **Trả lại kèm câu hỏi đã soạn** (ở khung Gợi ý của trợ lý) nhờ AI soạn sẵn câu hỏi từ nội dung hồ sơ để bạn sửa. Quy trình không có khung gợi ý thì dùng nút **Soạn câu hỏi bổ sung** trong khung **Quyết định**. Hồ sơ do chính bạn gửi thì bạn không tự duyệt, từ chối hay yêu cầu bổ sung được: trang hiện thông báo thay cho nút Xác nhận và việc ở lại cho người khác trong nhóm.
4. **Duyệt hàng loạt và duyệt nhanh qua trợ lý:** nút "Duyệt n hồ sơ hợp lệ" trong Hộp việc và thẻ **Duyệt nhanh** của trợ lý chỉ chọn các bước đã xác nhận là **bước duyệt** (không phải hồ sơ do chính bạn gửi) có nhãn AI "Hợp lệ", mức tác động dưới Cao và việc tính tác động không bị lỗi (cột "Tác động" báo "Chưa tính được" sẽ ở lại). Các bước không phải bước duyệt (như **Bổ sung** của chính bạn) vẫn hiện trong Hộp việc để mở và gửi bổ sung riêng, nhưng không vào danh sách duyệt nhanh; hồ sơ "Chưa đủ dữ liệu" thì không bị chặn vì lý do mức tác động. Sau khi bấm xác nhận trên thẻ duyệt nhanh, kết quả tách rõ ba trạng thái theo đúng số hồ sơ bạn đã tích chọn: duyệt hết hiện dấu xanh `✓ Đã duyệt X/Y hồ sơ.`, duyệt một phần hiện `Đã duyệt X/Y hồ sơ.` kèm tên và lý do của từng hồ sơ bị bỏ qua, duyệt được 0 hiện `Chưa duyệt được hồ sơ nào.`. Nếu hồ sơ vừa được người khác xử lý trước đó, thẻ ẩn liên kết mở bước cũ và hướng dẫn **Làm mới Hộp việc**; nếu mất phản hồi từ máy chủ, thẻ báo *"Chưa xác nhận được kết quả. Hãy làm mới Hộp việc để kiểm tra."*
5. **Mức tác động:** với quy trình có số tiền và đơn vị chịu chi, **Hộp việc** có cột "Tác động" và bộ lọc "Mức tác động". Mở hồ sơ để thấy bảng **Tác động nếu duyệt**:
   - mức chung (Thấp, Trung bình, Cao, Nghiêm trọng) là mức của yếu tố cao nhất; "Chưa đủ dữ liệu" nghĩa là chưa đủ dữ liệu để xếp mức;
   - câu tóm tắt, ghi rõ do AI viết (mọi con số đã đối chiếu) hay là câu mẫu;
   - thanh ngân sách: đã duyệt, đang chờ, hồ sơ này, so với hạn mức;
   - các yếu tố theo bốn nhóm: Ngân sách, Tiền lệ, Dấu hiệu cần kiểm tra, Ảnh hưởng về sau; bấm một yếu tố để xem căn cứ sáng lên trong đồ thị nhỏ;
   - giờ đồ thị được cập nhật lần cuối.

   Mức chỉ để tham khảo và không đổi đường đi của hồ sơ; bạn quyết định. Người gửi không thấy mức này.
   Khi máy chủ có model nhúng, bảng còn liệt kê tối đa 3 **đề nghị có nội dung gần giống** trước đây, kèm số tiền, trạng thái và độ giống.
   **Hộp đen quyết định:** với đề nghị chi, mỗi lần bạn quyết định, hệ thống niêm phong bảng tác động bạn vừa thấy. Mở **Hộp đen quyết định** để xem lại: mức, ngân sách, từng yếu tố, phiên bản đồ thị và mục **Căn cứ quy chế** (các Điều quy chế mà quy trình thực thi lúc quyết định, đã niêm phong cùng hồ sơ) và ba dòng kiểm (nội dung khớp mã băm, khớp sổ ghi, chuỗi sổ nguyên vẹn). Không khớp thì hiện cảnh báo đỏ. Ba dòng kiểm cho thấy hồ sơ không bị sửa sau khi niêm phong, không cho thấy quyết định đúng hay sai. Bản ghi có **Gợi ý của trợ lý** lúc đó thì hiện kết luận, các chip và dòng "Người duyệt theo gợi ý" hoặc "không theo gợi ý"; đầu danh sách có dòng "Người duyệt theo gợi ý của trợ lý n/m lần".

   **In tờ căn cứ:** trên trang một bản ghi, bấm **In tờ căn cứ** để in thành một tờ có tiêu đề **Tờ căn cứ quyết định**, mã QR và dòng kiểm. Máy chủ chỉ trả bản ghi cho chính người quyết định, `ban-giam-doc` và `quan-tri-quy-trinh` của quy trình đó (người khác nhận "không tìm thấy"). Người quyết định mở được bản ghi của chính mình, kể cả khi quét QR (sau khi đăng nhập); người không được đọc sẽ thấy thông báo lỗi của máy chủ. Trang danh sách **Hộp đen quyết định** vẫn chỉ hiện cho `ban-giam-doc` và `quan-tri-quy-trinh`. Người ngoài quét QR không xem được vì còn phải đăng nhập. Tờ liệt kê các Điều quy trình thực thi, không nói dòng bảng luật nào đã khớp cho đề nghị đó. Bản ghi niêm phong trước khi có mục này ghi "Hồ sơ này được niêm phong trước khi có mục căn cứ quy chế".
6. **Thu hồi và cấp lại văn bản:** ở **Văn bản**, bấm **Thu hồi** trên văn bản nhóm bạn đã cấp, chọn loại lý do và ghi chú nội bộ. Trang kiểm chứng báo "Đã thu hồi" ngay và chỉ hiện loại lý do. Văn bản thu hồi vì sai thông tin có nút **Cấp lại**: sửa các mục sai rồi cấp văn bản mới thay thế (một lần, không qua duyệt lại, số tiền không được tăng); hai văn bản dẫn tới nhau.
7. **Vận hành › Vướng mắc:** chọn một quy trình bạn duyệt để xem các lý do trả về hoặc từ chối lặp lại ở từ 3 đề nghị trở lên trong 12 tháng qua, kèm số lần, đơn vị và nhóm chi.

## Hỏi đáp

Hỏi về số liệu qua bong bóng trợ lý (biểu tượng chat ở góc dưới bên phải, kéo để đổi chỗ; trên điện thoại là nút ở thanh trên cùng), có trên mọi trang trừ khung vẽ, khi đồ thị có quy trình chi tiền (địa chỉ cũ `#/hoi-dap` mở Tổng quan). Có thể hỏi **"Bạn làm được gì?"** để xem tối đa 3 chức năng phù hợp nhất với trang và quyền tài khoản hiện tại kèm nút **Xem thêm N chức năng**, hoặc gọi tên một hay nhiều chức năng cụ thể (ví dụ *"Bạn có thể giúp tôi duyệt đề nghị và tạo đề nghị được không?"*) để chỉ xem đúng các mục đó kèm phần giới hạn quyền (nếu có). Hỏi **"Khi nào hồ sơ được duyệt nhanh?"** hoặc bấm **Xem điều kiện** để xem 4 điều kiện áp dụng mà không cần quét Hộp việc trước. Bấm **Soạn đề nghị** để mở gợi ý nhập nhu cầu ngay trong khung chat (giữ nguyên chữ bạn đang gõ), hoặc gõ thẳng nhu cầu chi tiêu để trợ lý soạn bản nháp kèm các mục còn thiếu; nhắn tiếp để bổ sung hay sửa từng mục trên bản nháp đó (trợ lý giữ nguyên các mục khác và hỏi lại nếu có nhiều cách hiểu), bấm **Trò chuyện mới** để tách ngữ cảnh cũ, hoặc bấm **Mở bản nháp** để nạp dữ liệu mới nhất vào biểu mẫu và tự bấm **Gửi đề nghị**.

Gõ câu hỏi bằng lời thường về chi tiêu, ngân sách, nhà cung cấp; hỏi được theo năm, tháng hoặc quý (tính theo ngày gửi, ví dụ "Quý 3 so với quý 2 đã chi bao nhiêu?") và hỏi lý do bị từ chối hoặc phải bổ sung hay gặp ("Vì sao đề nghị mua sắm hay bị trả lại?"). "Đã chi" là các đề nghị đã hoàn thành, gồm cả đề nghị của quy trình không cần ai duyệt; một đề nghị chỉ ghi **Đã duyệt** khi có bước duyệt đã quyết định. Câu trả lời ngắn, kèm các nút nguồn: bấm một nút để xem dữ liệu gốc và các nút liên quan. Chỉ thấy dữ liệu bạn được xem; ghi "Câu trả lời mẫu" nghĩa là AI không dùng được và đây là kết quả tìm thẳng.

Khung chat giữ cuộc trò chuyện: đóng khung, tải lại hay sang trang khác vẫn còn; **Trò chuyện mới** để xoá. Đăng xuất sẽ xoá cuộc trò chuyện khỏi trình duyệt này; nhật ký trợ lý trên máy chủ vẫn giữ câu hỏi và câu trả lời 180 ngày. Bấm **Mở rộng** cạnh nút đóng để phóng khung trợ lý phủ vùng làm việc với cột hội thoại căn giữa dễ đọc trên laptop và máy chiếu (bấm **Thu nhỏ** hoặc nhấn `Esc` lần đầu để về đúng vị trí khung nhỏ, nhấn `Esc` lần hai để đóng). Chuyển kích thước giữ nguyên chữ đang gõ, vị trí con trỏ và lượt trả lời đang chạy; các gợi ý tự xuống dòng đầy đủ ở cả hai cỡ khung. Khi hỏi, khung **Trợ lý đang suy luận** hiện các bước thành một dây chuyền chấm tròn: đường màu chạy tới bước đang làm, chấm đang làm nhấp nháy, chấm xong được tô màu, chấm cuối là câu trả lời. Mỗi loại bước có một màu riêng: tím là AI đọc câu hỏi hoặc viết câu trả lời, xanh lá là ngân sách, xanh dương là hồ sơ và số liệu, cam là lý do bị trả, vàng là soạn đề nghị, đỏ là bước chưa tra được. Bấm một chấm để xem bước đó làm gì và các dữ liệu nó tìm thấy.

Ở trang duyệt một hồ sơ và ở **Tổng quan**, trợ lý biết bạn đang xem gì (dòng **Đang xem: …** ở đầu khung chat) và đọc lại đúng những con số của trang đó theo quyền của bạn. Hỏi "Hồ sơ này có vượt ngân sách không?", "Hồ sơ này giống những hồ sơ nào đã duyệt?" hay "Con số Hồ sơ kết thúc tính thế nào?": câu trả lời dùng số trên trang và cách tính của nó. Nguồn nào là một mục trên trang có nút **↗**: bấm để khung chat thu lại, trang cuộn tới mục đó và viền sáng nó. Nút **↗** chỉ hiện khi bạn còn ở đúng trang và đúng hồ sơ đã hỏi. Ở khung **Gợi ý của trợ lý**, **Hỏi thêm về hồ sơ này** mở khung chat với các câu gợi ý cho hồ sơ đó.

Trợ lý nhớ lượt hỏi ngay trước: hỏi "Năm 2026 có bao nhiêu đề nghị bị từ chối?" rồi "Còn năm 2025?" là được; dòng **Hiểu là: …** cho biết trợ lý đã hiểu câu hỏi thành gì. Câu thiếu ý (ví dụ "Ngân sách còn bao nhiêu?" khi bạn xem được nhiều đơn vị) thì trợ lý hỏi lại kèm các lựa chọn để bấm; các lựa chọn lấy từ dữ liệu bạn được xem. Ở trang nào cũng hỏi được về việc đang chờ bạn: "Việc nào nên duyệt trước?", "Có việc nào làm vượt ngân sách không?"; thứ tự do hệ thống tính (vượt ngân sách hoặc tác động cao trước, rồi việc chờ lâu, cuối cùng việc duyệt nhanh được), bấm nguồn là việc để mở việc đó. Ở **Hộp việc**, "trang này" là danh sách việc của bạn. Khi AI không trả lời được, trợ lý đưa các câu gợi ý mà nó chắc chắn trả lời được để bạn bấm.

Hỏi trước khi chi tiền, ví dụ "Mua 5 laptop cho phòng Marketing khoảng 80 triệu được không?": trợ lý luôn đọc ngân sách của đơn vị, các khoản cùng loại đã hoàn thành và lý do đề nghị loại đó hay bị trả. Sau đó trợ lý đưa ra **Gợi ý của trợ lý**: kết luận, các chip (ngân sách sau khoản này, giá so với các lần trước, ai duyệt, lý do hay bị trả), thanh ngân sách và các chấm giá. Kết luận do luật tính, câu trả lời do AI viết và mọi con số đã được đối chiếu với dữ liệu. Nếu có quy trình bạn được gửi phù hợp, khung **Bản nháp** cho biết còn thiếu gì, hồ sơ sẽ qua những bước nào và theo điều quy chế nào. Bấm **Mở biểu mẫu đã điền** để mở biểu mẫu đã điền sẵn; bạn kiểm tra từng ô rồi tự bấm **Gửi đề nghị**. Trợ lý không gửi thay bạn.

Hỏi trong Chat nội bộ (khi bật):

- Nhắn riêng cho **PlacetFlow** (`placetflow`) để hỏi như hỏi ChatGPT.
- Gõ `@placetflow` kèm câu hỏi trong kênh đơn vị; câu trả lời có dữ liệu riêng được gửi bằng tin nhắn riêng.
- Gõ `/` để xem các lệnh (`/hoi`, `/tro-giup`).
- Tài khoản Chat phải đăng nhập bằng tài khoản công ty thì trợ lý mới trả lời.

## Người vận hành quy trình

Vai trò `quan-tri-quy-trinh`: dựng và sửa quy trình của nhóm mình quản lý. Muốn có trang làm việc riêng cho nhân viên, xem [Tạo và quản lý ứng dụng](#tạo-và-quản-lý-ứng-dụng).

1. **Quản lý quy trình › Quy trình** liệt kê ứng dụng và quy trình của nhóm bạn, kể cả bản nháp ứng dụng của riêng bạn: loại, tình trạng, nhóm quản lý, phiên bản, số hồ sơ đang chạy. Mỗi dòng có **Quy trình** (mở khung vẽ), **Giao diện** (mở các trang) và **Tác động** (hộp thoại so phiên bản đang chạy với phiên bản trước, xem phần Tác động thay đổi). Dòng có bước tự động bị dừng hiện thêm **Việc bị kẹt**: mở ra để xem lỗi và bấm **Thử chạy lại**.
2. **Tạo quy trình** (nút trên trang Quy trình) mở khung vẽ; mục **Mở quy trình mẫu** mở một quy trình mẫu có sẵn (ở bản doanh nghiệp: Đề nghị mua sắm, Đề nghị tạm ứng, Đề nghị thanh toán) thành bản nháp mới. Thẻ **Tổ chức đã sẵn sàng chưa?** cho biết tổ chức đã đủ đơn vị, trưởng đơn vị, người dùng và vai trò có người giữ chưa.
3. Vẽ trên khung vẽ toàn màn hình: bảng khối nằm bên trái (thu gọn được), nút **Hoàn tác** / **Làm lại** trên thanh công cụ (hoặc Ctrl+Z / Ctrl+Shift+Z) dùng được ở mọi nơi trên trang, ngăn bên phải chỉ hiện khi bạn chọn một thứ. Mốc **Người gửi nộp hồ sơ** có sẵn (không xóa được); bấm vào đó để dựng **Biểu mẫu người gửi** ba cột (loại trường, bản xem trước, thiết lập trường; **Tiêu đề** luôn có và bắt buộc). Hai kết quả **Được duyệt** và **Bị từ chối** có sẵn, đổi tên được; thêm bằng ⊕ **Kết quả**. Thêm khối bằng ⊕ trên đường nối (chèn vào giữa), ⊕ ở cổng "Chưa nối" (thêm và nối sẵn), hoặc kéo từ bảng khối thả lên đường nối hay gần cổng trống; thả ra chỗ trống thì khối có viền đứt "Chưa nối vào luồng". Khối rẽ nhánh và **Quy tắc tính** (trước đây là Luật) sửa bằng câu "Nếu … thì …". Khối **Trả lại người gửi sửa** (trước đây là Bổ sung) gửi hồ sơ về cho người gửi. Hoặc mô tả bằng lời rồi bấm **Vẽ giúp tôi** để AI vẽ. Chỗ trợ lý muốn nhắc nằm ở thẻ **Trợ lý ghi chú**. Trợ lý không tự chọn ai được gửi và không triển khai.
4. Chip **Còn N việc trước khi triển khai** (với ứng dụng là **… trước khi xuất bản**; hết lỗi thì ghi **N lưu ý**) ở thanh trạng thái mở danh sách **Việc cần làm**, tách thành **Bắt buộc trước khi triển khai** và **Lưu ý — không chặn triển khai**. Thẻ bắt buộc đầu tiên mở sẵn với tên đối tượng, giải thích ngắn ảnh hưởng tới người chạy quy trình, gợi ý mục tương thích trong bản nháp (nếu có), phần **Chi tiết kỹ thuật** thu gọn và nút đưa thẳng tới đúng mục biểu mẫu, dòng tra cứu, dòng bảng luật, nhánh, cạnh/cổng, quyền gửi/quản lý/duyệt hoặc mục nhập gói cần ghép; các thẻ khác thu gọn thành một dòng cho tới khi bạn mở rộng. Nút sửa nhanh hiện tên thao tác thật (kèm giải thích tác động quyền nếu đổi quyền, và hoàn tác được); nút **Đã hiểu** chỉ hiện với cảnh báo cho phép xác nhận. Nếu đối tượng vừa bị xóa hoặc đích chưa rõ, danh sách giữ nguyên kèm nút **Kiểm tra lại bản nháp**; chỉ mở rồi đóng mà chưa sửa thì số việc giữ nguyên. Mở **Bản đồ dữ liệu** để xem mỗi mục dữ liệu đi từ khối nào tới khối nào.
5. **▶ Chạy thử**: khung bên phải có các kịch bản tự tạo từ quy trình. Bấm **▶ Chạy hết**, hoặc **▶ Chạy** ở một kịch bản; **Sửa giá trị** để đổi dữ liệu mẫu. Kịch bản cần điền tay nằm ở nhóm riêng. Lần chạy diễn ra trên khung vẽ từng khối một và chỗ rẽ nhánh nêu lý do chọn nhánh (bấm **Từng bước** để đi chậm, **Chạy lại** để chạy lại). Sau khi chạy, khung cho biết đường nối nào chưa kịch bản nào đi qua. Chạy thử không tạo hồ sơ thật.
6. **Triển khai bản mới** khi thanh dưới báo **Sẵn sàng triển khai**. Với quy trình đã có, hộp xác nhận cho biết thay đổi chạm vào đâu trước khi bạn bấm **Triển khai**. Hồ sơ đang chạy giữ phiên bản cũ.
7. **Ý nghĩa của mục:** trong **Biểu mẫu người gửi**, mỗi mục có thể chọn ý nghĩa để đồ thị tri thức hiểu: Số tiền, Đơn vị chịu chi, Loại chi hoặc Nhà cung cấp (mã số thuế). Quy trình có bảng **Tác động nếu duyệt** khi biết số tiền và đơn vị chịu chi, từ các ý nghĩa này hoặc từ tờ trình của nó.
8. **Vận hành › Vướng mắc:** thẻ này gom lý do từ chối và yêu cầu bổ sung trong 12 tháng qua của một quy trình (từ 3 đề nghị trở lên). **Ẩn với người gửi** để lưu ý đó không hiện trên biểu mẫu. Khi bài học gắn với một loại chi và một mức tiền, **Đưa vào luật** mở hộp thoại: đọc luật bằng lời và bằng chứng, sửa chữ hoặc mức tối thiểu, bấm **Kiểm tra**, rồi **Triển khai phiên bản mới**. Chỉ khi quy trình có bảng lý do và hai trường Loại chi, Số tiền là bắt buộc. **✦ Trợ lý đề xuất sửa** (mọi bài học chưa thành luật): trợ lý đề xuất đúng một thay đổi cho biểu mẫu gửi để lý do đó không lặp lại (một mục đã có thành bắt buộc hoặc có câu gợi ý, thêm một mục mới, hay dòng luật ở trên), kèm lý do bằng số lần bị trả. **Mở trên khung vẽ** mở khung vẽ của quy trình với bản nháp đã sửa sẵn: bấm **Vẽ tiếp bản nháp**, xem lại, rồi tự **Triển khai bản mới** như mọi lần sửa. Trợ lý không triển khai; khi AI không dùng được, chỉ còn đề xuất dòng luật.
9. **Doanh nghiệp mẫu:** `qt.quytrinh` (vai trò `qt-tai-chinh`) quản lý ba quy trình chi, nên thấy cả **Vận hành › Hồ sơ đang chạy** của chúng.
10. **Ghi vào dữ liệu phòng ban:** khối này biến một hồ sơ đã duyệt thành một phiếu thay đổi dữ liệu gửi phòng chủ nguồn (thêm một dòng, hoặc sửa một dòng tìm theo một cột khóa). Trong ngăn thiết lập, chọn nguồn đã đăng ký, thao tác, cột khóa và trường biểu mẫu chứa giá trị khóa, rồi nối từng cột với một trường biểu mẫu hoặc một giá trị cố định (1 đến 20 cột). Khối chỉ đứng được sau bước duyệt cuối, trên đường dẫn tới **Được duyệt**; đặt sai chỗ thì danh sách việc trước khi triển khai báo lỗi. PlacetFlow không tự ghi: phiếu đi theo mức kết nối của nguồn (mục Phiếu thay đổi dữ liệu), còn hồ sơ đi tiếp ngay. **Vẽ giúp tôi** có thể tự đề xuất khối này khi mô tả nói kết quả cần vào dữ liệu của một phòng. Bản demo có thêm mẫu **Đăng ký nhà cung cấp mới** khi chạy cùng Node-RED (`DEMO=1`, xem [CONFIGURATION.md](guides/CONFIGURATION.md#liên-thông-dữ-liệu-mức-2-và-mức-3)).
11. **Nhập từ tệp** ở màn hình bắt đầu và **⇅ Nạp / Xuất** trên thanh công cụ (nút **Tải gói quy trình về máy**) để chuyển quy trình (BPMN + DMN) giữa các hệ thống; tệp .zip tối đa 3 MB, mỗi tệp trong gói tối đa 256 KB. Khung vẽ chỉ dùng một tập con BPMN ([ADR 0011](adr/0011-khung-ve-tap-con-bpmn.md)). Viết tệp bằng tay: [ADD_A_PROCESS.md](guides/ADD_A_PROCESS.md).

## Tạo và quản lý ứng dụng

Dành cho `quan-tri-quy-trinh`. Mỗi quy trình đang chạy đều có sẵn các trang: trang đầu, trang tạo mới, trang xem một hồ sơ và một trang cho mỗi bước có người làm. Bạn chỉ sửa trang khi cần bày khác đi. Trang chưa sửa tự đổi theo quy trình.

### Bắt đầu từ mẫu

1. Ở **Quản lý quy trình**, bấm **Tạo quy trình**. Phần **Tạo ứng dụng từ mẫu** có sẵn Tuyển sinh, Nhập kho, Cơ hội bán hàng, Tuyển dụng, Bảo trì thiết bị và Nghỉ phép. Chọn mẫu gần nhất với công việc của bạn; mọi bước, mục nhập và trang đều sửa được sau đó.
2. Chọn **Nhóm quản lý ứng dụng**, **Nhóm tạo hồ sơ** và nhóm cho từng bước. Tích **Cùng một nhóm cho mọi bước** nếu một nhóm làm hết. Bấm **Tạo bản nháp**.
3. Sửa ở hai phần, chuyển bằng nút **Quy trình** và **Giao diện** trên thanh công cụ.

Không có mẫu phù hợp thì vẽ từ đầu hoặc mô tả bằng lời như phần trên. Quy trình mới trở thành ứng dụng khi bạn sửa trang hoặc thiết lập ở **Giao diện**; lúc đó nút **Triển khai bản mới** đổi thành **Xuất bản**. Quy trình đã triển khai từ trước vẫn dùng **Triển khai bản mới** cho cả thay đổi trang.

Bản nháp được giữ trong trình duyệt. Bấm **Lưu bản nháp** để lưu lên máy chủ và mở lại được từ máy khác, ở phần **Ứng dụng của bạn** trên màn hình bắt đầu. Bản nháp và danh sách phiên bản chỉ người tạo mở được. Nếu bản trên máy chủ đã đổi ở nơi khác, PlacetFlow hỏi bạn giữ bản nào.

### Sửa trang

![Sửa trang: danh sách trang, bản xem trước và cài đặt trang](design/anh-sua-trang.png)

- **Trang** liệt kê mọi trang, ghi **Tự sinh** hay **Đã chỉnh**. **Thêm trang** tạo một trang riêng, ví dụ trang báo cáo. **Dùng lại bản tự sinh** bỏ phần đã chỉnh của một trang.
- **Thêm khối** có các nhóm Bố cục, Nội dung, Dữ liệu, Thao tác và Biểu mẫu. Bấm để thêm hoặc kéo vào trang. **Cấu trúc** cho thấy khối nào nằm trong khối nào. Di chuyển khối bằng cách kéo, bằng các nút **Lên**, **Xuống**, **Vào trong**, **Ra ngoài**, hoặc bằng phím Alt và mũi tên.
- Cài đặt của khối: tiêu đề, các mục hiện ra và nhãn của chúng, kiểu hiển thị (danh sách, bảng, bảng cột, lịch, thẻ), điều kiện **Chỉ hiện khi**, bề rộng và ẩn hiện theo máy tính, máy tính bảng, điện thoại. Xem thử từng cỡ bằng ba nút trên bản xem trước.
- Khối **Nút** tạo hồ sơ mới, mở một trang, hoặc bắt đầu quy trình khác. Khi bắt đầu quy trình khác từ trang đang mở một hồ sơ, bạn chọn mục nào được chuyển sang.
- **Nhóm thấy trang này** chỉ quyết định ai thấy trang. Với trang chính, trang tạo mới, trang hồ sơ và trang của bước, người có quyền mà không thuộc nhóm sẽ thấy bản tự sinh. Lựa chọn này và điều kiện hiện khối không cấp thêm quyền xem dữ liệu, cũng không thay cho phân quyền.
- **Thiết lập ứng dụng**: tên gọi của một mục (ví dụ "Lô hàng"), nhãn nút tạo mới, cách xem mặc định, mở một hồ sơ bằng trang riêng, khung bên cạnh hay hộp thoại, màu, các sổ dữ liệu và quy trình liên kết.
- **Lưu hồ sơ vào sổ dữ liệu**, ở cuối **Thiết lập ứng dụng**, gắn mỗi hồ sơ với một dòng của một sổ bạn quản lý. Bấm **Chọn sổ**, chọn **Mục chứa mã** (một mục chữ hoặc số bắt buộc của biểu mẫu tạo mới), rồi chọn mục điền vào từng cột. Cột trùng tên và cùng kiểu được chọn sẵn. Mỗi mã có một dòng: gửi lại cùng mã không tạo dòng thứ hai, và giá trị đang có trong sổ không bị ghi đè. Sổ không dùng được và cột còn thiếu có lý do ngay tại chỗ. **Bỏ liên kết** gỡ liên kết khỏi bản nháp; mọi thay đổi hoàn tác được.
- **Mẫu trang** dùng lại bố cục giữa các ứng dụng. Ở cài đặt của trang, bấm **Lưu trang làm mẫu** để tải `resource.json`; sổ đang chọn, nhóm, bộ lọc theo bước, giá trị trong điều kiện và liên kết tới quy trình khác không đi kèm. Ở nơi nhận, bấm **Dùng mẫu trang** cạnh **Thêm trang**, chọn tệp, xem các khối, ghép từng mục với mục của quy trình rồi bấm **Thêm trang**. Mục chưa ghép được bỏ khỏi các khối. Mẫu lấy từ trang của một bước hoặc trang xem hồ sơ là một nhóm khối và được thêm vào trang đang mở.

Khi quy trình đổi làm một trang trỏ tới bước hoặc mục không còn, trang đó ghi **Cần sửa**. **Sửa giúp** gỡ đúng các liên kết hỏng và giữ phần còn lại; hoàn tác được.

Khung vẽ và phần sửa trang cần màn hình từ cỡ máy tính bảng, và dùng thoải mái từ khoảng 1024 px chiều rộng. Ở 768 px, phần chi tiết của khối che gần hết bảng vẽ khi đang mở. Ứng dụng đã xuất bản dùng được trên điện thoại.

### Xuất bản

![Hộp thoại xuất bản: phạm vi và các mục cần lưu ý](design/anh-xuat-ban-ung-dung.png)

1. Bấm **Xuất bản**. PlacetFlow lưu bản nháp, so với bản đang dùng và liệt kê: **Cần sửa trước khi xuất bản**, **Cần lưu ý**, **Tự cập nhật**, **Giữ phần bạn đã chỉnh**. Mỗi dòng có nút mở đúng trang hoặc bước. Còn mục cần sửa thì chưa xuất bản được.
2. Chọn phạm vi. **Toàn bộ** áp dụng các bước, trang, nhóm và thiết lập. **Chỉ giao diện** chỉ áp dụng trang và thiết lập ứng dụng, dùng được từ lần xuất bản thứ hai.
3. Bấm **Xuất bản** trong hộp thoại. Hồ sơ tạo sau đó dùng bản mới; hồ sơ đang xử lý giữ các bước của bản cũ.

Mất kết nối giữa chừng thì bản cũ vẫn được dùng. Bấm **Xem và xử lý**, rồi **Kiểm tra và hoàn tất** hoặc **Hủy lần xuất bản**.

### Dùng lại bản trước

Bấm **Phiên bản**, chọn **Dùng lại bản …** ở bản muốn quay về. PlacetFlow cho biết nhóm nào quản lý, nhóm nào được tạo hồ sơ và bao nhiêu việc của bản đó đang mở. Xác nhận bằng **Dùng bản … cho hồ sơ mới**. Bản nháp và hồ sơ đang xử lý giữ nguyên.

### Cài và chia sẻ

**Cài một ứng dụng** tải từ Hub hoặc do nơi khác gửi:

1. Ở màn hình bắt đầu của khung vẽ, mở **Nhập từ tệp**, bấm **Cài từ gói ứng dụng** và chọn tệp ZIP hoặc `application.json`. Bạn thấy các bước, trang, vị trí nhóm, sổ và tiện ích cần có trước khi làm gì.
2. Chọn nhóm của bạn cho từng vị trí. Tên trong ngoặc kép do người làm gói đặt; dòng ngay dưới là việc nhóm được làm, đọc từ quy trình, ví dụ duyệt bước nào hay xem trang nào. **Dùng cho các vị trí còn trống** điền cùng một nhóm. Nhóm trùng tên chỉ được gợi ý, không tự chọn.
3. Với mỗi sổ, chọn **Tạo sổ mới** hoặc một sổ đang có. Sổ thiếu cột hoặc khác kiểu dữ liệu được giải thích từng cột. Nguồn dữ liệu và quy trình liên kết có thể **Để sau**.
4. Xem lại. Mục **Khi chạy, ứng dụng này** nêu những việc không có vị trí nào để chọn: mọi người đều tạo được hồ sơ, bước ghi vào nguồn dữ liệu, tiện ích, AI. Mục này cũng nêu bước có hẹn giờ, bước tự từ chối và trang không giới hạn nhóm. Bạn phải đánh dấu đồng ý từng dòng khi ứng dụng cho người ngoài tạo hồ sơ không cần đăng nhập, tự xóa hồ sơ đã kết thúc, hoặc có đường tới kết quả được duyệt mà không ai duyệt: bước hết giờ, nhánh đi vòng qua bước duyệt, hay câu trả lời khác “Duyệt”.
5. Bấm **Tạo bản nháp** (hoặc **Tạo sổ và bản nháp**). Nếu một sổ không tạo được, các sổ đã tạo được nêu tên và dùng lại khi bạn bấm lần nữa. Nếu đã đóng hộp thoại, mở lại cùng gói rồi chọn **Dùng sổ vừa tạo**.

Cài đặt chỉ tạo sổ bạn đã chọn và một bản nháp. Không có gì được xuất bản, cấp quyền hay chạy cho tới khi bạn bấm **Xuất bản**. Tiện ích còn thiếu không chặn bản nháp nhưng cần cài trước khi xuất bản. Gói định dạng 1 mở bằng nút **Ứng dụng bản trước**. Gói tạo từ phiên bản PlacetFlow mới hơn bị từ chối kèm lời nhắc cập nhật.

**Chia sẻ:** mở **⇅ Nạp / Xuất**, bấm **Xuất gói ứng dụng**, đặt mã gói và phiên bản, bấm **Xem nội dung gói**, đọc danh sách chữ người nhận sẽ thấy rồi **Tải application.json**. Tên nhóm, dòng dữ liệu và tài khoản của bạn không đi kèm. Tên bước, nhãn và lời hướng dẫn thì có. Gói bị từ chối, kèm chỗ cần sửa, khi còn email, số điện thoại, số tài khoản, địa chỉ mạng, khóa truy cập, mã nhóm của tổ chức hoặc phép so sánh với tài khoản của một người. Cách kiểm tra và đăng lên Hub: [SDK_V2.md](guides/SDK_V2.md#đóng-gói-ứng-dụng-và-mẫu-trang).

## Quy chế

Thẻ **Quản lý quy trình › Quy chế** cho `quan-tri-quy-trinh` và `ban-giam-doc`; chỉ `quan-tri-quy-trinh` được đăng và nối.

1. **Đăng quy chế:** nhập tên, dán nội dung hoặc chọn tệp PDF có chữ. Hệ thống tách theo "Điều N." (khoản "1." thành Điều N.1). PDF quét ảnh không đọc được: hãy dán nội dung.
2. Mở quy chế: mỗi Điều hiện các liên kết tới dòng luật hoặc bước duyệt. Khung **Chưa có luật thực thi** liệt kê Điều chưa có liên kết đã xác nhận.
3. **Đề xuất liên kết** cho AI chọn tối đa 3 ứng viên (không có AI thì dùng từ khóa); **Thêm liên kết** để chọn tay. Đề xuất chưa có hiệu lực: bấm **Xác nhận** hoặc **Từ chối**. Chỉ nối được tới quy trình nhóm bạn quản lý.
4. **Đăng phiên bản mới** rồi **So sánh với bản trước**: Điều thêm, bỏ, đổi, và quy trình bị ảnh hưởng kèm số đề nghị đang chạy. Liên kết của Điều đã đổi hiện **Cần xem lại**: đọc lại rồi **Xác nhận lại**.

## Tác động thay đổi

Không còn thẻ riêng; địa chỉ cũ `#/thay-doi` mở **Quản lý quy trình › Quy trình**.

1. **Khi triển khai:** bấm **Triển khai bản mới** cho một quy trình đã có. Hộp xác nhận cho biết bản nháp chạm bao nhiêu bước, dòng luật, Điều quy chế và đề nghị đang chạy. Mở **Xem tác động chi tiết** để xem các bảng:
   - **Bước:** Mới, Bỏ, Đổi, Giữ; kèm số đề nghị đang chờ ở bước đó.
   - **Luật:** dòng luật đổi, thêm, bỏ; dòng chỉ dời chỗ ghi **Dời chỗ**.
   - **Quy chế:** Điều nối với bước hoặc dòng luật, ghi **Khớp**, **Cần xem lại** hay **Mất chỗ thực thi**; kèm dòng luật mới chưa có Điều.
   - **Đang chạy:** số đề nghị mở theo phiên bản, theo đơn vị, và số đang chờ ở bước đổi.

   Quy trình mới thì không có phần này. Nếu không tính được tác động, hộp xác nhận báo lý do và bạn vẫn triển khai được. Đề nghị đang chạy giữ phiên bản lúc gửi, không tự chuyển sang bản mới.
2. **Sau khi triển khai:** ở **Quản lý quy trình › Quy trình**, link **Tác động** trên mỗi dòng mở hộp thoại so phiên bản đang chạy với phiên bản trước. Quy trình mới có một phiên bản thì hộp thoại báo chưa có gì để so.
3. Nếu thay đổi nằm ngoài bước và dòng luật (ví dụ điều kiện của đường đi), chỉ có dòng báo là còn thay đổi khác.
4. **Đường đi thực tế** nằm ở **Vận hành › Hồ sơ đang chạy** (xem phần Lãnh đạo).

## Lãnh đạo

Vai trò `ban-giam-doc`.

1. **Hôm nay anh/chị cần biết:** dưới hàng số liệu của **Tổng quan** là tối đa 5 thẻ, mỗi thẻ một nhãn màu kèm con số, một câu kết luận và các nút. Không nút nào tự chạy: nút gửi hay ghi gì đều mở hộp xác nhận trước.
   - **Nhắc người duyệt** (thẻ hồ sơ quá hạn): gửi tin Chat cho những người đang giữ bước đó; mỗi người được nhắc tối đa một lần mỗi ngày. Trưởng đơn vị cũng dùng được.
   - **Giao tạm cho…** (chỉ Ban Giám đốc): trợ lý gợi ý người cùng đơn vị với nhóm duyệt và người của Ban Giám đốc; bạn chọn người, chọn hồ sơ và ghi lý do. Người được giao thấy hồ sơ trong **Hộp việc**, quyết định thay nhóm, và nhận tin Chat. Lần giao được ghi lại.
   - **Đã kiểm tra** (chỉ Ban Giám đốc, với mục chỉ Ban Giám đốc thấy như nhà cung cấp trùng liên hệ với nhân viên): ghi lý do, mục rời bản tin.
   - **Hỏi trợ lý** mở khung trợ lý với câu hỏi điền sẵn, bạn bấm **Hỏi**; **Xem…** mở đúng chỗ xử lý. **▸ Chi tiết** hiện câu đầy đủ và căn cứ.
2. **Số liệu** luôn hiện, chọn kỳ 7, 30 hoặc 90 ngày ở góc trên: hàng bốn số lớn (so với kỳ trước), **Lưu lượng hồ sơ** (hồ sơ đến và kết thúc mỗi ngày), **Định mức năm**, **Vừa diễn ra** và bảng **Theo quy trình** (có tỷ lệ duyệt). Nút **Nguồn** cạnh mỗi thẻ, mỗi số trong bảng theo quy trình và mỗi dòng định mức mở hộp "Nguồn của số liệu": cách tính, kỳ, nơi lấy dữ liệu, thời điểm tính và tối đa 50 bản ghi mới nhất làm nên số đó (bấm để mở hồ sơ hoặc việc). Với định mức, hộp còn ghi tổng các dòng có khớp số trên thẻ không. Người gửi và người duyệt cũng có nút này trên các thẻ của mình.
3. **Hộp đen quyết định** và **tổ chức tại một ngày:** hộp đen liệt kê mọi quyết định duyệt, từ chối, bổ sung kèm tác động lúc đó và kết quả kiểm. Chọn một ngày đã qua ở ô **Xem tại ngày** của **Đồ thị tổ chức › Toàn cảnh** để xem thêm từng đơn vị tại ngày đó (người đứng đầu, hạn mức, đã duyệt, đang chờ, số đề nghị) cạnh hôm nay, và những thay đổi từ ngày đó. Ngày trước lần đồng bộ đầu tiên của đơn vị hiện "chưa ghi nhận trước …". Người gửi không đọc được nội dung đã niêm phong; trang theo dõi chỉ báo "Đã niêm phong" hoặc "Niêm phong không khớp".
4. **Đồ thị tổ chức › Toàn cảnh:** toàn cảnh tổ chức như đồ thị đang giữ. Gõ tên vào ô tìm (có dấu hay không đều được), bấm một kết quả để xem thông tin, nguồn và các liên kết; **Thêm các mục liên quan vào hình** vẽ thêm lân cận (hình tối đa 300 mục), **Xem dạng danh sách** là bản chữ của hình. Chọn một ngày để xem cấu trúc như lúc đó (lịch sử chỉ bắt đầu từ lần đồng bộ đầu của bản cài). **Tải JSON-LD** (ORG, PROV-O) và **Tải NGSI-LD** lưu những gì bạn được đọc; tệp không có tên đăng nhập hay mã người. **Mở màn hình trình chiếu** (`#/trinh-dien`) là màn hình toàn khung: khi có đề nghị được gửi hoặc quyết định, quy trình và bước tương ứng sáng lên và dòng chữ chạy ghi lại.
5. **Vận hành › Hồ sơ đang chạy:** mỗi quy trình, hồ sơ đang nằm ở bước nào, hồ sơ nào chờ quá lâu. Nút **Đường đi thực tế** so lối thiết kế của phiên bản đang chạy với lối các hồ sơ đã đi: cạnh ngoài thiết kế, cạnh chưa ai đi, bước lặp lại và giờ trung bình mỗi bước.
6. **Quản trị › Cài đặt:** tên tổ chức in trên văn bản, từ ngữ dùng trên giao diện (ví dụ "đề nghị" thành "phiếu yêu cầu"), có in quốc hiệu hay không.

## Dịch vụ công khai và gọi số

Dành cho nơi tiếp dân: bộ phận một cửa, phòng khám. Người dân không cần tài khoản.

**Người dân lấy số.** Mở `/dich-vu` trên điện thoại, chọn dịch vụ, nhập số căn cước và họ tên rồi bấm **Lấy số thứ tự**. Trang hiện số của mình, còn bao nhiêu người phía trước và tự cập nhật; khi được gọi, trang báo quầy cần đến. Một căn cước giữ một số cho mỗi dịch vụ trong ngày. Số căn cước không được lưu lại: hệ thống chỉ giữ một mã băm để chống trùng và năm sinh để xét ưu tiên; họ tên chỉ lưu dạng viết tắt.

**Lấy số tại chỗ.** Máy lấy số ở sảnh đăng nhập bằng tài khoản máy lấy số, mở dịch vụ từ **Danh mục**. Người dân nhập như trên, nhận số và có thể bấm **In số**. Nhân viên quầy cũng cấp số hộ được theo cách này.

**Màn hình sảnh.** Mở `/man-hinh?dv=<mã dịch vụ>` (nhiều dịch vụ cách nhau bằng dấu phẩy) trên màn hình lớn. Màn hình chỉ hiện số và quầy, không hiện tên.

**Nhân viên quầy.** Vào **Gọi số**, bấm **Gọi số tiếp theo**. Người ưu tiên (từ 75 tuổi, hoặc được đánh dấu) được gọi xen trước. Với số đang gọi:

- **Xong**: ghi kết quả và kết thúc lượt; quy trình nhiều bước thì số tự sang hàng của bước sau và giữ nguyên số.
- **Gọi lại**, rồi **Không đến** nếu người đó vắng.
- **Trả về hàng**: số quay lại hàng chờ.
- **Chuyển sang nơi khác**: chỉ hiện khi bước này có nhiều hàng (ví dụ nhiều phòng khám); người đó sang hàng kia và các bước sau cũng theo phòng mới.
- **Đánh dấu ưu tiên**: chọn lý do; lý do được ghi lại cùng tên người đánh dấu.
- **Đối chiếu căn cước**: nhập số trên thẻ để so với số đã khai khi lấy số.

**Người vẽ quy trình.** Trên khung vẽ, bật **Công khai** ở phần thông tin quy trình (mã dịch vụ, giờ mở cửa, số ngày lưu), đánh dấu mục số căn cước là **Căn cước công dân**, và tích **Gọi theo số thứ tự** ở mỗi bước làm tại quầy. Điều nhân viên nhập ở một bước (mục bắt buộc) dùng được cho bảng luật và rẽ nhánh phía sau: ví dụ tiếp đón chọn loại khám, bảng luật chọn phòng.

**Gói mẫu.** `./scripts/reset-demo.sh --goi mot-cua-phuong` (hộ tịch, chứng thực) và `--goi benh-vien` (khám bệnh nhiều bước) dựng bản cài sạch kèm tài khoản mẫu; lệnh này xóa dữ liệu đang có.

## Quản trị

Vai trò `quan-tri-he-thong`.

1. **Người dùng:** **Thêm người dùng**, gán vai trò và đơn vị, khóa hoặc mở khóa, **Đặt mật khẩu tạm**.
2. **Đơn vị:** thêm đơn vị và chọn người duyệt. Đơn vị mới tự có vai trò trưởng đơn vị (`truong-<mã>`).
3. **Vai trò:** tên hiển thị và đơn vị của vai trò; vai trò có đơn vị là một nhóm duyệt.
4. **Trạng thái hệ thống:** các dịch vụ lõi còn hoạt động không và thời gian phản hồi, đo lúc mở trang.
5. **Quản trị › Cài đặt**, thẻ **Cài gói ngành** (cần đủ `quan-tri-he-thong`, `ban-giam-doc`, `quan-tri-quy-trinh`): dựng phòng ban, nhân sự, định mức từ tệp CSV theo bốn bước, mỗi bước một màn: chọn tệp, kiểm tra dữ liệu, xem lại bản tóm tắt rồi cài, và cuối cùng AI đề xuất quy trình rồi vẽ từng quy trình trên một khung vẽ thu nhỏ ngay tại chỗ (mở trên khung vẽ là đúng bản đó, để chọn ai được gửi rồi triển khai); tải cùng tệp lại chỉ thêm hoặc cập nhật. Mẫu: `app/examples/cong-ty-moi/`. CSV lưu dạng UTF-8; số tiền viết liền, không dấu chấm. Tiến độ được giữ trong trình duyệt của từng người, nên sang trang khác, mở thẻ khác hay tải lại trang vẫn ở đúng bước; riêng mật khẩu lần đầu không được lưu, chỉ hiện ở thẻ vừa cài, hãy tải danh sách ngay. Mỗi đề xuất của AI hiện trạng thái theo khung vẽ: đang vẽ, đã vẽ và còn việc gì, đã triển khai.
6. **Từ điển dữ liệu:** ở `#/lien-thong`, thẻ **Cấu hình nguồn**, dưới danh sách nguồn. Khái niệm xếp theo loại (Người, Nhà cung cấp, …), mỗi loại một nhóm gập lại, kèm số khái niệm **chưa có gốc**; mở nhóm để xem nguồn nào mang từng khái niệm, nguồn nào là gốc và quy trình nào đọc nó. **Đối soát ngân sách** nằm ở dải tóm tắt đầu thẻ **Tình hình**: số đơn vị có số của sổ ghi khớp số của đồ thị; **Xem từng đơn vị** mở bảng theo đơn vị (**Khớp** hay **Lệch**, đơn vị lệch xếp trước). Lệch khi đồ thị chưa đồng bộ sau quyết định gần nhất, hoặc khi một quy trình duyệt khoản chi mà không cấp phiếu phê duyệt.
7. **Đồ thị tri thức:** sau khi nhập CSV vào view của một phòng, gọi `POST /api/admin/ekg/sync` để cập nhật đồ thị ngay, không chờ lần đồng bộ 5 phút ([API_REFERENCE.md](API_REFERENCE.md)).

## Bên nhận văn bản

Ngân hàng, cơ quan, đối tác nhận văn bản không cần tài khoản.

1. Quét mã QR trên văn bản. Trang kiểm chứng báo một trong các trạng thái: **Hợp lệ**, **Hết hạn**, **Đã thu hồi**, **Không tồn tại**, **Không xác minh được** (sổ ghi bị thay đổi sau lần kiểm tra trước).
2. Trang chỉ hiện tên viết tắt và 4 ký tự cuối của mã người nhận, ngày cấp, hạn dùng.
3. Thả tệp PDF nhận được vào trang để đối chiếu mã băm với bản gốc (cần HTTPS hoặc mở trên chính máy chủ).

## Làm việc qua Claude hoặc ChatGPT

Khi quản trị hệ thống bật cửa MCP, bạn thấy ô **Kết nối trợ lý AI** ở cổng ứng dụng. Nối Claude (claude.ai, Claude Code) hoặc ChatGPT vào PlacetFlow thì bạn làm việc hằng ngày bằng lời, với đúng quyền của tài khoản mình. Điều bạn không làm được trên PlacetFlow thì trợ lý cũng không làm được.

**Kết nối.**
1. Mở **Kết nối trợ lý AI**: trang cho địa chỉ máy chủ (kết thúc bằng `/mcp`) và mã client `placetflow-mcp`.
2. Trong Claude hoặc ChatGPT, thêm một connector tùy chọn với địa chỉ đó, mở phần nâng cao và gõ mã client (tên mục khác nhau giữa các phiên bản; các bước từng ứng dụng có trên trang). Claude Code: lệnh `claude mcp add` ở [Cấu hình](guides/CONFIGURATION.md#cửa-mcp-claude-chatgpt).
3. Đăng nhập bằng tài khoản PlacetFlow của bạn. Lần đầu có màn hình đồng ý hỏi có cho ứng dụng này làm việc thay bạn không; chỉ hỏi một lần.

Máy chủ phải có địa chỉ HTTPS công khai thì claude.ai và ChatGPT mới nối được; Claude Code nối được với bản chạy trên máy mình.

**Nói gì.** Cứ nói bằng lời thường:
- "Hôm nay của tôi": tóm tắt hợp vai trò của bạn (việc chờ, đề nghị của bạn, số liệu, rủi ro).
- Người gửi: "Tôi được gửi những đề nghị nào?", "Gửi đề nghị … với …", "Đề nghị của tôi đến đâu rồi?", "Bổ sung hồ sơ … bị trả lại"
- Người duyệt: "Có việc nào chờ tôi duyệt?", "Cho tôi xem hồ sơ …", "Duyệt nhanh các hồ sơ dưới 5 triệu", "Trả lại hồ sơ … vì thiếu …".
- Lãnh đạo và người vận hành: "Hồ sơ nào đang kẹt ở quy trình …?"

**Bước xác nhận.** Việc ghi chạy hai bước. Trước hết trợ lý chuẩn bị một **thẻ**: việc sẽ làm, việc bị để lại và vì sao, và một mã dùng một lần có hiệu lực 5 phút. Thẻ không đổi gì trong hệ thống. Bạn đọc thẻ, và chỉ khi bạn nói "đồng ý" thì trợ lý mới xác nhận. Lưu ý:
- Đọc kỹ thẻ, đặc biệt nguyên văn ý kiến trả lại hoặc giá trị đề nghị: đó là điều sẽ được gửi đi.
- Duyệt từ trợ lý chỉ áp cho hồ sơ mà duyệt nhanh trên web cũng cho duyệt. Hồ sơ tác động cao, hồ sơ không tính được tác động và việc của quy trình hệ thống không quyết định được từ trợ lý; trợ lý đưa đường dẫn để bạn mở trên web.
- Hồ sơ cần tệp đính kèm bắt buộc phải gửi trên web. Bổ sung hồ sơ bị trả lại cũng vậy khi cần đính kèm tệp; các bổ sung khác trợ lý hỏi bạn từng trường rồi chuẩn bị thẻ ghi giá trị cũ và mới.
- Nếu ứng dụng của bạn có chế độ tự động, trợ lý có thể xác nhận mà không hỏi lại bạn; hộp thoại xin phép của ứng dụng không phải là bảo đảm ([LIMITATIONS.md](LIMITATIONS.md)). Mọi lần gọi đều được ghi nhật ký, và quyết định chi tiền ghi vào Hộp đen với dấu "Quyết định qua MCP".
- Nội dung trợ lý đọc ra được gửi tới dịch vụ AI bạn đã chọn (Claude hoặc ChatGPT), kể cả giá trị người gửi đã gõ vào biểu mẫu (thông tin liên hệ và số tài khoản đã bị che; mẫu lạ trong ô chữ tự do vẫn có thể lọt).

**Việc rộng hơn, theo vai trò.** Trợ lý chỉ thấy các công cụ hợp vai trò của bạn. Ngoài việc hằng ngày, bạn nói được: "Tôi đã duyệt những gì còn đang chạy?", "Văn bản của tôi", "Tổng quan 30 ngày", "Bài học của quy trình …", "Hộp đen quyết định số …"; lãnh đạo hỏi bản tin rủi ro, quy chế và bức tranh theo ngày; quản trị hỏi về quy trình, liên thông dữ liệu, người và đơn vị, plugin. Email, điện thoại, tài khoản, mã số thuế, CCCD hiện chỉ còn vài ký tự cuối và MSSV 4 ký tự cuối; muốn xem đủ, mở đường dẫn sang web.

**Thẻ trong cuộc trò chuyện và thẻ trên web.**
- *Việc hằng ngày* (gửi, duyệt nhanh, trả lại, bổ sung, nhắc người duyệt) dùng thẻ trong cuộc trò chuyện như trên: bạn nói "đồng ý" trong vòng 5 phút.
- *Việc quản trị hay ảnh hưởng cả tổ chức* (đổi tên và từ ngữ của tổ chức, người dùng và đơn vị, plugin, quy chế, liên thông, thu hồi hay cấp lại văn bản, xử lý mục bản tin) luôn là **thẻ web**: trợ lý chỉ chuẩn bị rồi đưa đường dẫn. Chưa có gì thay đổi cho tới khi bạn mở đường dẫn (đăng nhập như bình thường), đọc đầy đủ giá trị, và bấm **Xác nhận** (hoặc **Bỏ**). Thẻ sống 30 phút, dùng một lần; trang hiện kết quả từng bước. Khởi động lại máy chủ thì thẻ mất, nhờ trợ lý chuẩn bị lại.

**Thiết kế quy trình mới (quản trị quy trình).** Mô tả quy trình bạn cần, ví dụ "đề nghị mua sắm, dưới 20 triệu một cấp duyệt, từ 20 triệu hai cấp". Trợ lý xem danh mục (nguồn dữ liệu, vai trò, mẫu văn bản) rồi gửi ba phần theo thứ tự: thông tin chung và mục cần điền; nguồn dữ liệu và luật; cấp duyệt. Phần nào bị bộ kiểm bỏ hay sửa thì trợ lý nói lại cho bạn. Rồi bảo trợ lý chạy thử vài ca mẫu (một dưới, một trên ngưỡng) để thấy hai đường đi khác nhau; chạy thử không đọc dữ liệu thật, dùng hạn mức khung vẽ theo phút của bạn, và tạm tính nhóm quản lý mặc định cùng mọi người được gửi (trợ lý nói rõ; bạn chọn hai mục này trên khung vẽ trước khi triển khai). Cuối cùng trợ lý đưa một đường dẫn mở **khung vẽ** với bản nháp, ghi rõ là thiết kế từ AI ngoài. Bạn xem sơ đồ, sửa, chạy thử, kiểm tra và tự bấm triển khai ở đó; trợ lý không triển khai được. Nếu bảng đang có bản nháp chưa lưu của bạn, khung vẽ hỏi trước khi thay. Các bản nháp từ trợ lý (tối đa 20, quá 30 ngày không đụng tới thì mất) nằm ở trang quản lý quy trình, mục **Bản nháp từ trợ lý AI**, để mở hay xóa mà không cần đường dẫn. Chỉ làm được với quy trình mới, không sửa quy trình đã triển khai.

**Ngắt kết nối.** Mở **Tài khoản của tôi** (Keycloak) › **Applications** (Ứng dụng) và gỡ "Trợ lý AI (Claude, ChatGPT)". Quyền đã cấp mất ngay; muốn nối lại thì đăng nhập và đồng ý lại. Quản trị hệ thống cũng gỡ được trong bảng điều khiển Keycloak.

## Thiết bị và bản sao số (Ban Giám đốc, quản trị quy trình)

Bật bằng profile `noi` và `OT_INGEST_SECRET` trong `.env` (cách bật: [ARCHITECTURE.md](ARCHITECTURE.md#nguyên-lý-thiết-kế-dx-os-i-iv)); chỉ có số liệu ở doanh nghiệp mẫu. Mở **Đồ thị tổ chức › Thiết bị · Bản sao số** (`#/thiet-bi`). Người khác vào trang này nhận 403.

- Mỗi thiết bị là một thẻ (ví dụ Kho hàng trung tâm, Phòng máy chủ), mỗi chỉ số có đường số liệu nhỏ, ngưỡng và nhãn **Trong ngưỡng** hay **Vượt ngưỡng**. Nhãn **Đang nhận trực tiếp** cho biết trang đang nghe số liệu mới.
- Bấm một chỉ số để mở biểu đồ lịch sử (tối đa 60 điểm gần nhất) kèm nhỏ nhất, lớn nhất, ngưỡng và lần đọc cuối.
- Khi một chỉ số vượt ngưỡng liên tiếp, hệ thống mở **một** đề nghị trong quy trình thường, kèm tệp bằng chứng (các lần đọc gần nhất); trang hiện liên kết tới đề nghị đó. Vượt tiếp thì cập nhật cùng đề nghị, không mở thêm.
- Thiết bị và ngưỡng hiện là dòng dữ liệu thêm bằng SQL, chưa có màn hình quản trị ([LIMITATIONS.md](LIMITATIONS.md)). Số liệu giữ 7 ngày.

## Tài khoản thử

Danh sách tài khoản của bản demo và cách lấy mật khẩu: [DEVELOPMENT_SETUP.md](DEVELOPMENT_SETUP.md). Bản trực tuyến chỉ công khai `nv.mkt` (người gửi) và `giamdoc` (người duyệt); mật khẩu và việc dữ liệu có thể đặt lại: [JUDGING_GUIDE.md](guides/JUDGING_GUIDE.md#tài-khoản-dùng-thử-trên-bản-trực-tuyến).

## Đưa dữ liệu của phòng vào (trưởng đơn vị)

Ở **Đồ thị tổ chức › Liên thông dữ liệu**, phần **Dữ liệu của phòng tôi**:

1. Bấm **Tải tệp lên**, thả tệp CSV (trong Excel: Tệp › Lưu thành › CSV UTF-8). Màn hình hiện 5 dòng đầu và số dòng; tệp Excel `.xlsx` được nhắc lưu lại thành CSV. Đặt tên nguồn rồi bấm **Thêm nguồn**.
2. Bấm **Đăng ký** trên dòng của nguồn. AI gợi ý mỗi cột nghĩa là gì; kiểm tra rồi **Gửi xác nhận**. Việc xác nhận vào **Hộp việc** của trưởng đơn vị; xác nhận xong, người duyệt dùng được dữ liệu này làm căn cứ.
3. Bấm **Chi tiết** trên dòng của nguồn và chọn **Người tải bản mới** là một nhân viên của đơn vị. Người đó mở cùng trang, bấm **Tải bản mới** và thấy trước số dòng thêm, bớt, sửa so với bản trước; dòng lỗi (khóa trống, trùng, mã số thuế sai) hiện từng dòng và chặn nút **Cập nhật dữ liệu**. **Tải tệp mẫu** cho tệp chỉ có dòng tiêu đề đúng các cột.

Mỗi dòng ghi **Tính đến ngày** của bản đang dùng; **Chi tiết** có năm lần tải gần nhất. Quá 30 ngày chưa có bản mới thì ngày chuyển màu đỏ và bản tin trên **Tổng quan** nhắc trưởng đơn vị.

## Phiếu thay đổi dữ liệu (trưởng đơn vị)

Một thay đổi vào dữ liệu của phòng bạn đến dưới dạng **phiếu** (mã `PT-000042`). Phiếu có khi một hồ sơ đã duyệt đi qua khối **Ghi vào dữ liệu phòng ban**, hoặc khi bạn quyết định một chỗ dữ liệu lệch. PlacetFlow không bao giờ tự sửa dữ liệu của phòng: phòng sửa (hoặc phần mềm của phòng tự ghi), rồi PlacetFlow đọc lại nguồn và tự đóng phiếu khi thấy giá trị mới.

| Trạng thái | Nghĩa là |
|---|---|
| Chờ xác nhận | Đang chờ trưởng phòng chủ nguồn đồng ý |
| Đang áp dụng | Đã đồng ý, phòng đang sửa trong tệp hoặc trong phần mềm của phòng |
| Đã gửi | Phần mềm của phòng đã nhận thay đổi (mức 3), chờ PlacetFlow đọc lại |
| Đã khớp | Lần đọc sau thấy đúng giá trị mới; phiếu đóng |
| Bị từ chối | Trưởng phòng không đồng ý, hoặc phần mềm của phòng từ chối (kèm lời nhắn) |
| Gửi lỗi | Không gửi được tới phần mềm của phòng sau nhiều lần thử; quản trị hệ thống được báo |
| Quá hạn | Phiếu chưa đóng sau 7 ngày (vẫn tự khớp nếu dữ liệu được sửa sau đó) |

1. **Xác nhận trong Hộp việc.** Việc **Xác nhận thay đổi dữ liệu** cho thấy dòng nào, cột nào, giá trị cũ và mới, lý do và liên kết tới hồ sơ gốc. Chọn **Đồng ý thay đổi**, hoặc **Không đồng ý** kèm lý do. Với dữ liệu lệch, việc **Xử lý dữ liệu lệch** có **Sửa theo giá trị đúng** (tạo phiếu cho chính phòng bạn) hoặc **Phòng tôi đúng** kèm lý do (phiếu bị từ chối, bản tin của trưởng phòng gốc nhắc kiểm tra lại). Dữ liệu lệch chưa rõ phòng gốc thì quản trị hệ thống chọn giá trị đúng, và mỗi phòng ghi khác nhận một phiếu chờ xác nhận.
2. **Làm theo mức kết nối của nguồn.** Mức 1 (tải tệp): việc **Sửa trong tệp rồi tải bản mới** vào hộp việc của người tải bản mới và của trưởng đơn vị; sửa tệp rồi bấm **Tải bản mới**. Mức 2 (tự đọc): việc **Sửa trong phần mềm của phòng**; sửa xong, PlacetFlow thấy giá trị mới ở lần đọc sau. Mức 3: phiếu tự gửi tới phần mềm của phòng, không có việc nào. Việc áp dụng tự biến mất khi phiếu khớp; chọn **Đã tải bản mới, chờ PlacetFlow kiểm lại** hoặc **Đã sửa, chờ PlacetFlow đọc lại** chỉ đóng việc, phiếu vẫn chờ PlacetFlow đọc lại mới thành **Đã khớp**.
3. **Bỏ qua xác nhận.** Ở **Liên thông dữ liệu › Phiếu thay đổi dữ liệu**, mở **Cài đặt**: công tắc **Bỏ qua xác nhận** của nguồn (mặc định tắt) bỏ bước xác nhận cho phiếu đến từ hồ sơ đã duyệt; phiếu từ dữ liệu lệch luôn chờ xác nhận.
4. **Theo dõi.** Cùng phần đó liệt kê mọi phiếu trong một danh sách (lọc **Đang mở** / **Đã đóng**). Mỗi phiếu có thanh bốn bước (có phiếu, trưởng phòng xác nhận, phòng sửa dữ liệu, tự đóng) cho biết phiếu đang ở đâu và ai làm tiếp; bấm vào phiếu để xem nhật ký từng mốc (ai, lúc nào); dòng **Dữ liệu lệch** trên bản đồ hiện mã và trạng thái phiếu của nó. Trang theo dõi hồ sơ gốc có mốc "Đã cập nhật vào dữ liệu …" khi phiếu khớp. Bản tin trên **Tổng quan** nhắc phiếu quá hạn, phiếu bị phòng khác từ chối và (với quản trị hệ thống) phiếu gửi lỗi.

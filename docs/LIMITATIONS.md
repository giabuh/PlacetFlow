<!-- SPDX-License-Identifier: Apache-2.0 -->
# Hạn chế đã biết

Những gì bản hiện tại chưa làm hoặc làm có giới hạn. Giới hạn riêng của AI: [AI_EVALUATION.md](AI_EVALUATION.md).

- Dữ liệu doanh nghiệp mẫu mang ngày 2025-11-01 … 2026-10-31, ngân sách cho 2026 và 2027. Sau 2027 phải dời ngày trong bộ sinh dữ liệu. Chuyển một bản cài giữa hai chế độ (trường và doanh nghiệp) cần volume trống.
- Đồ thị tri thức:
  - Hồ sơ tự hợp nhất chỉ theo khóa chính xác. Tên gõ tay chỉ được nối khi trưởng đơn vị sở hữu đồng ý một ứng viên. So khớp tên nhà cung cấp theo từ, không dùng AI hay embedding; chưa so khớp tên người, chưa xét dữ liệu lệch của người.
  - Ngưỡng cố định trong `app/server/ekg/thresholds.js`, tổ chức không tự sửa được.
  - Mức tác động chỉ để tham khảo và không đổi định tuyến.
  - Mỗi lần đồng bộ đọc đủ mọi hồ sơ và bước đang chờ của quy trình chi; danh sách tài khoản, người giữ vai trò và quy trình đã triển khai đọc tối đa 1000 dòng và cảnh báo khi còn nữa; gửi cả đồ thị trong một lời gọi và cảnh báo khi trên 5 MB.
  - Một bản cài là một tổ chức.
  - Hộp đen quyết định: niêm phong ghi sau khi Flowable nhận quyết định, không đúng một lần (chưa có outbox); ghi lỗi chỉ vào nhật ký nên có thể thiếu một bản ghi. `api.kiem_hop_den` duyệt cả sổ mỗi lần gọi. Chỉ đề nghị chi mới được niêm phong. Người có quyền quản trị CSDL vẫn viết lại được cả chuỗi và nội dung ([ADR 0009](adr/0009-hop-den-quyet-dinh.md)).
  - Thử vắng mặt: vắng mặt chỉ là giả định, ứng dụng không có dữ liệu nghỉ phép và không lưu gì. Dự báo là số quyết định 90 ngày gần nhất chia 90 nhân số ngày, tính mọi quyết định của người đó (kể cả ở vai trò có người khác cùng giữ) khi họ giữ một mình ít nhất một vai trò, nên có thể cao hơn thực tế. Cửa sổ 90 ngày tính lùi từ hôm nay trên dữ liệu mẫu cố định (sổ chi cũ kết thúc 28/10/2026), nên số liệu demo giảm dần theo ngày. Chỉ đọc 100 quy trình đầu tiên. Nhóm duyệt là biến (người đứng đầu đơn vị của người gửi) được đọc từ dữ liệu hiện tại của đề nghị. Người giữ vai trò đọc tối đa 50 mỗi vai trò. Việc của phiên bản cũ ở bước mà phiên bản mới nhất không còn không biết ai duyệt: việc chưa giao tính vào "chưa xác định được ai duyệt", việc đã giao cho người vắng vẫn là việc tắc (cột bước để trống). Flowable đọc tối đa 1000 mỗi quy trình, vượt thì trang ghi "chỉ đọc được một phần".
  - Tổ chức theo ngày: chỉ nút và dữ liệu có ngày; cạnh và cấu trúc (đơn vị, người đứng đầu, quy trình) chỉ có từ lần đồng bộ đầu, trước đó màn hình ghi "chưa ghi nhận trước …"; ngân sách tính từ 1/1 của năm. Đề nghị đọc theo phiên bản mới nhất của nó (trạng thái và ngày quyết định hiện nay), và các phiên bản cũ được xem theo quy tắc phạm vi của hôm nay.
  - Hỏi đáp: tối đa 3 bước tra cứu mỗi câu hỏi, chỉ trên đề nghị chi, ngân sách và các danh mục; không trả lời về một người cụ thể. Tìm theo nghĩa cần model nhúng chạy trên máy chủ (`EMBED_MODEL`); không có thì tìm theo từ khóa. Tìm tuần tự trên vector, chưa có chỉ mục (chậm dần khi trên khoảng 20.000 đề nghị).
  - Chỉ quy trình có số tiền và đơn vị chịu chi mới có bảng tác động.
  - Chỉ đăng ký được view đã có trong danh mục `api.nguon_du_lieu`. Ứng dụng không tạo hay sửa view của phòng ban, và không ghi ngược vào hệ thống của phòng ban. Dữ liệu lệch chỉ xét mã số thuế và số tài khoản của nhà cung cấp.
  - Một mục dữ liệu lệch được nhận ra qua các lần đồng bộ bằng dấu vân tay gồm cả các giá trị lệch. Khi giá trị của một mục đang mở đổi mà vẫn lệch (ví dụ một phòng sửa sang giá trị thứ ba), mục cũ tự đóng và việc của nó bị hủy, rồi một mục mới mở với việc mới, không mang ghi chú của mục cũ; mục cũ giữ lịch sử của nó. Mục đã "chấp nhận khác biệt" cũng thành mục mới cần xử lý khi giá trị đổi.
  - Khi hai nguồn gốc của cùng một khóa ghi khác nhau, hoặc một nguồn gốc tự ghi khác nhau, dữ liệu lệch chỉ hiện trên bản đồ và không giao cho ai. Quản trị hệ thống đặt một nguồn gốc duy nhất (`PATCH /api/admin/lien-thong/nguon/:view`, `goc`). Bản đồ hiện các mục này, và mọi việc xác nhận nhà cung cấp hay dữ liệu lệch, bằng tiêu đề cố định, không nêu loại khóa, tên hồ sơ hay giá trị nào.
  - Đề xuất đăng ký (`POST /api/admin/lien-thong/goi-y`) có thể chọn cột khóa mà bước đăng ký sẽ từ chối (cột số điện thoại, email hay số tài khoản); quản trị viên chọn cột khóa khác.
  - Bảng tác động gọi nguồn của một hồ sơ liên hệ dùng chung là "Phòng Nhân sự", vì lát đồ thị không mang đơn vị của hồ sơ đó.
  - Trưởng đơn vị không sửa bảng nghĩa ngay trong việc xác nhận, chỉ duyệt hoặc trả lại kèm ý kiến. Quản trị hệ thống sửa rồi gửi lại.
  - Bản đồ liên thông xếp các nguồn trên một vòng: khoảng 8 nguồn thì các khối còn không chồng lên nhau.
  - Dữ liệu mẫu: tài sản TS-003 hết hạn ngày 25/11/2026. Sau ngày đó, yếu tố "đang giữ tài sản" không còn hiện và `scripts/e2e-doanh-nghiep.sh` bỏ qua bước kiểm tra yếu tố này.
  - Ở doanh nghiệp mẫu (`DEMO_ORG=doanh-nghiep`), một nguồn mẫu mà quản trị viên đã gỡ sẽ có lại ở lần khởi động sau, ở trạng thái hoạt động và không cần xác nhận, vì mỗi lần khởi động đều chạy lại dữ liệu mẫu (`app/sql/demo/doanh-nghiep/003_ekg.sql`, `ON CONFLICT (view) DO NOTHING`) và dữ liệu mẫu chỉ bỏ qua các dòng đang có.
  - Bản cài doanh nghiệp có từ trước phần liên thông giữ dữ liệu mẫu cũ, vì dữ liệu mẫu chỉ được thêm khi chưa có. Dữ liệu lệch của Ánh Dương và vai trò Kế toán trưởng của `ketoan` chỉ có sau khi đặt lại dữ liệu demo. Keycloak chỉ nhập realm một lần, nên vai trò `tp-ktoan` mới của `ketoan` cũng chỉ tới bản cài có sẵn sau cùng lần đặt lại dữ liệu demo đó.
- SeaweedFS chưa bật xác thực S3, chỉ truy cập được trong mạng Docker và từ máy chủ. Cần bật trước khi đưa lên Internet.
- Ai đăng nhập mà biết khóa ngẫu nhiên của tệp đính kèm thì tải được tệp đó.
- Keycloak chạy chế độ `start-dev` (HTTP).
- Chưa đưa lên Internet (HTTPS, tên miền, Keycloak production): QR chỉ quét được trong cùng mạng với `PUBLIC_URL`.
- Giấy chưa có chữ ký số (PAdES); tính xác thực đến từ sổ ghi và trang kiểm chứng. Chuỗi băm phát hiện sửa dữ liệu nhưng không ngăn được quản trị viên CSDL dựng lại cả chuỗi ([ADR 0007](adr/0007-so-ghi-postgresql.md)); mốc sổ ghi trên giấy và trên máy người kiểm tra giúp bắt việc đó, trong giới hạn sau ([ADR 0008](adr/0008-moc-so-ghi.md)):
  - Người có quyền quản trị CSDL có thể thay các hàm kiểm tra (`api.check_anchors`) để luôn báo khớp; khi đó chỉ kiểm toán độc lập phát hiện được (bản sao CSDL, nạp hàm từ mã nguồn, so với mốc trên các giấy thu thập được). Mốc cũng không phát hiện việc thêm một giấy giả mới.
  - Xóa dòng thu hồi chỉ bị phát hiện khi máy kiểm tra đã nhớ mốc sau dòng đó, hoặc có người quét một giấy cấp sau dòng đó. Máy chưa từng quét thì không có gì để so: trong một lần chạy thật, sau khi sổ bị viết lại, một thiết bị chưa từng quét mở đường dẫn QR của chính giấy đó vẫn thấy HỢP LỆ, vì mốc in trên giấy có trước dòng bị xóa.
  - Người chỉ có quyền CSDL và để nguyên hàm kiểm tra bị phát hiện khi một giấy cấp sau dòng bị sửa được quét, hoặc khi một máy đã nhớ mốc sau dòng đó quét bất kỳ giấy nào.
  - Người chiếm máy chủ sửa được mã kiểm tra để luôn báo khớp; chỉ kiểm toán độc lập (bản sao CSDL, `api.check_anchors`, mốc trên các giấy thu thập được) phát hiện được.
  - Khôi phục bản sao lưu cũ hơn giấy đã phát làm các giấy cấp sau đó báo KHÔNG XÁC MINH ĐƯỢC; sổ khi đó thật sự đã mất dòng.
  - Mốc dài 128 bit; giấy cấp trước khi có mốc không kèm mốc.
- Có bốn mẫu văn bản (giấy xác nhận sinh viên, phiếu ban hành đề cương, phiếu phê duyệt, phiếu xác nhận chung); mẫu mới cần thêm vào `app/server/documents/documents.js` và danh sách cho phép trong `app/server/workflow/validate.js`.
- Khung vẽ chưa có: tra cứu gắn riêng cho từng khối (nguồn dữ liệu chọn chung cho cả quy trình), duyệt song song, thông báo, nhắc việc và quy trình con. Bảng luật của nhánh ẩn chỉ đọc được các biến mà DMN đọc được.
- Mẫu văn bản và nguồn dữ liệu vẫn do bộ phận CNTT tạo; mỗi quy trình có một khối Cấp văn bản và một khối Sàng lọc AI, tối đa 9 bảng luật.
- Cài gói ở màn Cài đặt: chỉ đọc CSV (chưa đọc Excel), tối đa 200 người một lần, chưa tạo được vai trò hay bảng dữ liệu mới, và một gói cài nhầm không tự gỡ được.
- Chưa có nút gỡ quy trình đã triển khai; có thể tải bản mới đè lên nhưng tên cũ vẫn còn trong danh mục.
- AI đề xuất quy trình từ tệp của tổ chức chưa có bài đo chất lượng riêng; đề xuất chỉ là chữ, người xem lại trên khung vẽ rồi mới triển khai.
- Trưởng đơn vị và Ban Giám đốc duyệt được đề nghị do chính mình gửi; hệ thống chưa chặn việc tự duyệt.
- "Không tìm thấy thì" ở khối Tra dữ liệu là cảnh báo, không bắt buộc chọn.
- Chỉ vẽ và sửa trên máy tính; trên điện thoại khung vẽ chỉ xem.
- Biểu mẫu có bốn kiểu trường: chữ, số, danh sách chọn và tệp. Chưa có kiểu ngày; ngày phải nhập như chữ nên luật không so sánh được ngày.
- Văn bản dùng mẫu chung (phiếu phê duyệt, phiếu xác nhận chung) ghi người duyệt ở từng bước bằng tên đăng nhập và mã nhóm (ví dụ `tp.hcth (tp-hcth)`), chưa ghi họ tên.

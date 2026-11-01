<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0008: Mốc sổ ghi trên giấy và trên máy người kiểm tra

Trạng thái: chấp nhận

## Bối cảnh

[ADR 0007](0007-so-ghi-postgresql.md) ghi rõ một điểm yếu: chuỗi băm, trigger và `api.verify_ledger()` cùng nằm trong một CSDL. Người có quyền quản trị PostgreSQL tắt trigger, xóa hoặc sửa một dòng (ví dụ dòng thu hồi), tính lại `prev_hash` và `hash` của mọi dòng sau bằng chính `api.document_event_hash` (hàm băm không có khóa bí mật), rồi bật lại trigger. Khi đó `verify_ledger()` vẫn báo `ok: true` và ngân hàng quét QR vẫn thấy "Hợp lệ". Cần neo đầu chuỗi ra ngoài CSDL, nhưng định hướng chung không cho đưa dữ liệu lên Internet và không thêm dịch vụ mới.

## Quyết định

Neo đầu chuỗi ở hai nơi người quản trị CSDL không với tới:

- **Giấy đã phát:** mỗi văn bản cấp từ nay in "mốc sổ ghi" gồm số thứ tự và 32 ký tự hex đầu (128 bit) của mã băm dòng cuối sổ ngay trước khi cấp, dạng `<seq>.<hash32>`. Mốc nằm cả trong QR.
- **Máy người kiểm tra:** mỗi lần quét, trình duyệt nhớ mốc đầu sổ lúc đó (không chứa thông tin cá nhân hay mã văn bản) và gửi kèm ở lần quét sau.

Việc so mốc làm bằng SQL trên máy chủ, như `verify_ledger`: `api.check_anchors` kiểm mốc, `api.verify_document` gọi nó trước khi trả trạng thái. Khi mốc không khớp, trang thay khung trạng thái bằng "KHÔNG XÁC MINH ĐƯỢC" và không hiện thông tin giấy. Không đổi cấu trúc bảng sổ; giấy cấp trước thay đổi này không có mốc và vẫn xác thực như cũ. `api.verify_ledger()` giữ nguyên hành vi (test chứng minh nó vẫn bị qua mặt). `scripts/demo-sua-so.sh` trình diễn việc viết lại sổ và hoàn tác.

Mốc trên giấy chỉ bảo vệ phần sổ trước khi giấy được in. Dòng thu hồi luôn nằm sau giấy bị thu hồi, nên riêng mốc trên giấy không bắt được việc xóa dòng thu hồi khi quét chính giấy đó; mốc nhớ trên máy lấp chỗ trống này.

## Phương án đã cân nhắc

| Vấn đề | Cách chọn | Cách bỏ và lý do |
|---|---|---|
| Nơi neo | Giấy đã phát và trình duyệt người kiểm tra | Repo git công khai: cần Internet. Ký bằng khóa trên máy chủ: người chiếm máy chủ lấy được khóa, phải quản lý két khóa |
| Ai tính lại chuỗi | SQL trên máy chủ, như `verify_ledger` | Trình duyệt tự tính: phải công khai nội dung sổ, mà nội dung có thông tin cá nhân. Chỉ công khai danh sách mã băm thì không chứng minh được nội dung |
| Độ dài mã băm trong mốc | 32 ký tự hex đầu (128 bit) | 64 ký tự: QR dày hơn ở khổ 110 pt mà không thêm an toàn đáng kể. 16 ký tự: 64 bit, chưa đủ xa tầm dò tìm |
| Mốc trên giấy cho phép bảo vệ dòng sau giấy | Thêm mốc nhớ trên máy | Chỉ mốc trên giấy: không bắt được việc xóa dòng thu hồi khi quét chính giấy bị thu hồi |
| Khi không khớp | Thay khung trạng thái bằng "KHÔNG XÁC MINH ĐƯỢC" | Giữ trạng thái, thêm dòng cảnh báo: sổ đã bị viết lại thì chính trạng thái "Hợp lệ" không đáng tin |

## Giấy phép

Không thêm thành phần mới (PostgreSQL License cho phần SQL, Apache-2.0 cho mã của dự án).

## Hệ quả

- **Chi phí kiểm tra.** Đo trên PostgreSQL 17 trong container, máy phát triển. Sổ 10.012 sự kiện, một nửa `cap` một nửa `thu-hoi`, các dòng ít cột có giá trị: trung vị 216 ms (208 đến 226 ms qua 9 lần chạy). Sổ 10.001 sự kiện toàn `cap`, đủ mọi cột: 338 đến 350 ms qua 5 lần chạy. **Mục tiêu 200 ms của thiết kế không đạt ở 10.000 dòng**; ngưỡng thất bại của test là 1 giây thì vẫn giữ. Chấp nhận vì: gần như toàn bộ thời gian nằm ở `api.document_event_hash` (`api.verify_ledger` tốn như nhau); một bản chép công thức vào thẳng truy vấn đo được khoảng 88 ms nhưng bị loại, vì sau này sửa một trong hai bản sẽ âm thầm làm hỏng mọi mốc đã phát; sổ chỉ lớn thêm vài nghìn dòng mỗi năm; và đường công khai giới hạn 30 lượt mỗi phút cho mỗi địa chỉ.
- **Giới hạn: người có quyền quản trị CSDL vẫn tắt được phép kiểm.** Mốc nằm ngoài CSDL, nhưng phép so (`api.check_anchors`, `api.verify_document`) nằm trong CSDL, nên người đó có thể thay các hàm này bằng `CREATE OR REPLACE FUNCTION` để luôn báo khớp; lần chạy migration kế tiếp mới ghi đè lại. Đã thử trên CSDL tạm: sau khi thay hàm, máy đã nhớ mốc thấy lại HỢP LỆ và `verify_ledger` vẫn báo nguyên vẹn. Vì vậy mốc bắt được người viết lại sổ mà để nguyên hàm kiểm tra; người sửa cả hàm chỉ bị phát hiện bằng kiểm toán độc lập: lấy bản sao CSDL, nạp `api.check_anchors` từ mã nguồn công khai, so với mốc trên các giấy thu thập được. Mốc cũng không phát hiện việc thêm mới: người có quyền CSDL vẫn thêm được một giấy giả bằng `issue_document`.
- **Giới hạn: người chỉ có quyền CSDL và để nguyên hàm kiểm tra** bị phát hiện khi một giấy cấp sau dòng bị sửa được quét, hoặc khi một máy đã nhớ mốc sau dòng đó quét bất kỳ giấy nào.
- **Giới hạn: xóa dòng thu hồi** chỉ bị phát hiện khi máy kiểm tra đã nhớ mốc sau dòng đó, hoặc có người quét một giấy cấp sau dòng đó. Máy chưa từng quét thì không có gì để so. Một lần chạy thật trên hệ thống đã cho thấy điều này: sau khi sổ bị viết lại, một thiết bị chưa từng quét mở chính đường dẫn QR của giấy đó và vẫn thấy HỢP LỆ, vì mốc in trên chính giấy này có trước dòng bị xóa. Người xem demo sẽ hỏi điều này; câu trả lời là mốc trên máy mới là thứ bắt được, còn máy mới chưa có mốc.
- **Giới hạn: người chiếm máy chủ** sửa được mã kiểm tra để luôn báo khớp. Chỉ kiểm toán độc lập phát hiện được: lấy bản sao CSDL, chạy `api.check_anchors` của mã nguồn công khai, so với mốc trên các giấy thu thập được.
- **Giới hạn: khôi phục bản sao lưu.** Khôi phục một bản sao lưu cũ hơn giấy đã phát làm mọi giấy cấp sau thời điểm sao lưu báo "KHÔNG XÁC MINH ĐƯỢC" (mốc của chúng trỏ tới dòng đã mất, hoặc dòng cùng số nhưng khác mã băm), và mốc trên giấy không có nút gỡ. Các máy đã nhớ mốc mới hơn cũng báo vậy cho đến khi bấm "Quên mốc đã nhớ trên máy này". Sổ khi đó thật sự đã mất dòng, nên đây là báo đúng, nhưng trường cần biết trước khi khôi phục.
- Mốc dài 128 bit; giấy cũ không có mốc. Cài lại hệ thống làm máy đã nhớ mốc báo "KHÔNG XÁC MINH ĐƯỢC" cho đến khi bấm "Quên mốc đã nhớ trên máy này".
- Ký số hoặc dịch vụ đóng dấu thời gian ngoài vẫn là hướng phát triển nếu sau này được phép dùng Internet.

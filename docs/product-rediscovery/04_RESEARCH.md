# Nghiên cứu sơ bộ · 20-12-2026

Câu hỏi so sánh là “sau khi vẽ luồng, trưởng vận hành còn phải định nghĩa gì để Lan có thể quay lại?” Tất cả liên kết dưới đây được tra cứu ngày trên. Mô tả tính năng là tài liệu nhà cung cấp, chưa đăng nhập thực nghiệm. Cột cuối là suy luận cần thử ở PlacetFlow, không phải kết luận sản phẩm kia thiếu tính năng.

## Base.vn và cách bàn giao

| Bằng chứng công khai | Áp dụng thử |
|---|---|
| [Base Workflow, phần hỏi đáp](https://base.vn/app/workflow) phân biệt công việc lặp có người phụ trách, thời hạn và lịch sử, [Request](https://base.vn/app/request) xử lý quyết định duyệt, Wework phục vụ công việc và dự án có kế hoạch. Một bước có thể dẫn tới dự án hoặc phê duyệt. | Hỏi người vận hành tại bước này cần quyết định, hoàn thành một việc, hay mở một nhóm việc. Không buộc họ chọn ứng dụng ngay từ đầu. Không ép mọi nhiệm vụ dự án phần mềm vào một thứ tự cố định. |
| [Hướng dẫn chuyển tiếp](https://help.base.vn/support/solutions/articles/63000257725-base-workflow-chuy%E1%BB%83n-ti%E1%BA%BFp-m%E1%BB%99t-nhi%E1%BB%87m-v%E1%BB%A5-t%E1%BB%AB-quy-tr%C3%ACnh-n%C3%A0y-sang-quy-tr%C3%ACnh-kh%C3%A1c) cho phép chọn bước, tự động hoặc thủ công, người nhận, người theo dõi và cách chuyển trường. | Bàn giao cả trách nhiệm lẫn phạm vi thông tin. Khi kế toán xác nhận, giáo vụ chỉ cần tình trạng đủ điều kiện. Người theo dõi bước cũ không mặc nhiên theo bước mới. |
| [Cập nhật tháng 12/2025](https://help.base.vn/support/solutions/articles/63000288109-base-workflow-c%E1%BA%ADp-nh%E1%BA%ADt-t%C3%ADnh-n%C4%83ng-th%C3%A1ng-12-2025) có trường vào và ra theo giai đoạn. [Nhập Excel](https://help.base.vn/support/solutions/articles/63000252562-base-workflow-nh%E1%BA%ADp-nhi%E1%BB%87m-v%E1%BB%A5-t%E1%BB%AB-file-excel-v%C3%A0o-1-quy-tr%C3%ACnh) hướng dẫn nạp nhiệm vụ. | Phân biệt ba thao tác khi nhận bảng cũ. Nhập sổ học viên, nhập lịch sử lượt học, khởi động việc còn mở. Không phát thông báo thu tiền cho lớp đã kết thúc. |
| [Câu chuyện Dermafirm do Base đăng](https://customers.base.vn/cong-ty-co-phan-labo-de-demafirm-cong-nghe-giup-chung-toi-giai-toa-ap-luc/) kể việc quên nhiệm vụ, chậm hẹn và nhiều giấy tờ, dùng Workflow cho chăm sóc khách và kho, Wework cho marketing. | Tín hiệu về việc lỡ bàn giao và nhu cầu phối hợp chi nhánh. Có thiên lệch chọn ca thành công, không dùng để tính tỷ lệ thị trường hoặc hiệu quả nhân quả. |

Chưa biết Base lưu một định danh chung hay bản sao khi chuyển tiếp, xử lý sửa ngược, xóa và phiên bản ra sao. Không suy diễn schema nội bộ từ hướng dẫn màn hình. Thử đối chứng sau này bằng đổi số liên hệ sau bàn giao và xem ai thấy thay đổi.

## Các cách hình thành ứng dụng

| Sản phẩm và người dùng suy ra từ tác vụ | Cơ chế theo nguồn | Bài học và phép thử |
|---|---|---|
| NocoBase · người xây ứng dụng nội bộ | [Quan hệ một–nhiều](https://docs.nocobase.com/data-sources/data-modeling/collection-fields/associations/o2m/) giữa bộ dữ liệu, [Approval](https://nocode.docs.nocobase.com/workflow/triggers/approval) gắn thao tác biểu mẫu, khối và người được phép khởi tạo. Trang này ghi Professional Edition+. [Import Pro](https://nocode.docs.nocobase.com/interface-builder/actions/types/import-pro) cảnh báo chi phí truy vấn khi cập nhật trùng từng dòng. | Học cách ghép khối với dữ liệu. Đo số lần người dùng phải hiểu quan hệ trước khi thấy kết quả. Đừng mặc định giấy phép cộng đồng có đủ các khối được giới thiệu. |
| Odoo · người tùy chỉnh nghiệp vụ đang có | [Studio 19](https://www.odoo.com/documentation/19.0/applications/studio/approval_rules.html) đặt điều kiện duyệt trên thao tác nút. [Nhập dữ liệu 19](https://www.odoo.com/documentation/19.0/applications/essentials/export_import_data.html) dùng External ID để giữ quan hệ khi nhập lại. | Hủy khoản đã thu cần quyền và xử lý riêng. Không cần biến mọi cập nhật điện thoại thành quy trình đầy đủ. Kiểm tra mã ngoại theo từng nguồn. Chưa xác nhận quyền dùng Studio trong từng gói. |
| Frappe Framework · người dựng ứng dụng | [DocType](https://docs.frappe.io/framework/user/en/basics/doctypes) mô tả dữ liệu và tạo trang danh sách, biểu mẫu. [Quyền](https://docs.frappe.io/framework/user/en/basics/users-and-permissions) theo vai, mức trường và giá trị liên kết. | Đối chứng trực tiếp với sinh sổ và trang. Cần thử ẩn ngôn ngữ DocType khỏi trưởng vận hành và đo chi phí nâng cấp tùy chỉnh. |
| ERPNext và Frappe Education · người vận hành chứng từ | [Workflow ERPNext](https://docs.frappe.io/erpnext/workflows) thay cách duyệt tài liệu. [Program Enrollment](https://docs.frappe.io/education/program-enrollment) lưu lần ghi danh theo người, chương trình và kỳ. [Timesheet](https://docs.frappe.io/erpnext/timesheets) liên hệ nhiều việc hoặc dự án. | Chứng từ có vòng đời riêng. Một hợp đồng chưa nghiệm thu hết dù một mốc đã hoàn tất. Cần chỉ rõ ai có quyền thay đổi trạng thái nghiệp vụ. |
| Microsoft Power Platform · người dựng ứng dụng theo mô hình | [Power Apps](https://learn.microsoft.com/en-us/power-apps/maker/model-driven-apps/app-building-steps) tách bảng, quan hệ, giao diện và vai trò khỏi luồng tùy chọn. [Business process flows](https://learn.microsoft.com/en-us/power-automate/custom-controls-business-process-flows) hướng dẫn theo giai đoạn. [Phát hiện trùng](https://learn.microsoft.com/en-us/power-platform/admin/detect-duplicate-data) có quy tắc so khớp. | Học cách tách điều hướng theo giai đoạn khỏi xử lý nền. Thử mở học viên khi chưa đăng ký và phân biệt trùng tiềm năng với trùng chắc chắn. |
| Budibase và Corteza · người dựng công cụ nội bộ | [Budibase](https://docs.budibase.com/docs/trigger) phân biệt thao tác từ dòng và sự kiện thay đổi dòng. [Corteza](https://docs.cortezaproject.org/corteza-docs/2019.12/admin/compose/index.html) mô tả trang danh sách và chi tiết ở bản lịch sử 2019.12. | Khi nạp lại Excel, ngăn tự động hóa chạy lặp. Kiểm tra trang tổng hợp và trang riêng trước khi đầu tư trình dựng tự do. Cần kiểm tra lại bản Corteza hiện hành. |

## Bằng chứng từ người sử dụng và giả thuyết

[Người dùng diễn đàn Frappe, 12-12-2022](https://discuss.frappe.io/t/workflow-select-specific-user-of-same-role-to-approve/98403) mô tả hai nhân viên kho cùng vai nhưng người thứ hai phải kiểm phiếu người đầu tạo. Đây là một phản hồi cá biệt. Khác biệt giữa “người khác cùng vai” và “đúng người được chỉ định” đáng kiểm thử. [Báo cáo NocoBase #8947](https://github.com/nocobase/nocobase/issues/8947) nêu lỗi sắp xếp theo cột liên kết. Chỉ dùng làm ca hồi quy, chưa xác nhận tái hiện hoặc tình trạng phiên bản.

Chưa phỏng vấn doanh nghiệp. Chưa có số liệu phân khúc, chi phí chuyển đổi, tỷ lệ bỏ dùng, mức sẵn sàng trả tiền hoặc chứng cứ Excel là vấn đề phổ biến ở trung tâm Việt Nam. Các tín hiệu dưới đây phải kiểm qua hiện vật đã ẩn danh và quan sát hành vi.

- **Trung tâm nhỏ** có thể phải nhập lại người cũ do bảng chia theo khóa. Xin xem cách họ tìm một người quay lại và xử lý hai người cùng số. Nếu đã có mã ổn định và tìm trong vài giây, chuyển trọng tâm sang bàn giao.
- **Đơn vị vừa, dịch vụ, nhiều chi nhánh** có thể chậm vì không rõ ai có quyền sửa. Đo thời gian từ đủ chứng từ đến nhận việc, số lần hỏi lại và kênh ngoài hệ thống.
- **Đơn vị lớn, sản xuất và duyệt phức tạp** có thể mắc ở phân tách trách nhiệm, truy vết và hệ thống có sẵn. Thử trường hợp phê duyệt thay, khóa sổ và thu hồi quyền. Một dự án cần tích hợp sâu không chứng minh mọi đơn vị cần cùng hạ tầng.
- **Công ty phần mềm** có thể giữ công việc kỹ thuật ở công cụ khác, vẫn thiếu liên kết nghiệm thu với hợp đồng. Nếu họ chỉ cần xuất báo cáo từ công cụ cũ, thử khả năng kết nối trước khi đề xuất thay thế.

### Buổi quan sát đề xuất

Tuyển ban đầu 5 trưởng vận hành ở ít nhất 3 trung tâm dùng bảng tính, kèm người trực tiếp làm kế toán và giáo vụ nếu được đồng ý. Đối chứng với 2 quản lý dự án gia công. Đây là mẫu định tính, chưa tuyển. Không thu tên, điện thoại hoặc chứng từ thật trong bản thử.

1. Lần gần nhất có học viên quay lại, anh/chị đã mở những gì, phải hỏi ai, mất bao lâu?
2. Chỉ cho xem một dòng khó đối chiếu đã che dữ liệu. Ai được kết luận là cùng một người? Khi sai thì sửa thế nào?
3. Lần gần nhất kế toán trả hồ sơ hoặc người phụ trách nghỉ, điều gì xảy ra với lớp và khoản thu?
4. Lần thay đổi quy định gần nhất áp dụng cho người đã đăng ký thế nào? Ai cập nhật biểu mẫu?
5. Công cụ nào từng bị bỏ dùng? Hãy kể công việc đầu tiên phải chuyển lại sang bảng tính và lý do.

Quan sát trước khi trình diễn. Ghi thao tác, thời gian chờ, lỗi, số lần cần giúp, lý do mất tin tưởng. Sau thử, hỏi họ có giao việc thật cho đồng nghiệp qua hệ thống không và bằng chứng gì còn thiếu. Nếu phần lớn không có quyền quyết định dữ liệu, mở lại D01 thay vì thêm hướng dẫn.

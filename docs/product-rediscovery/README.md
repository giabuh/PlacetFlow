# PlacetFlow · Khám phá lại sản phẩm

**Cập nhật 21-12-2026.** Nâng cấp trực tiếp PlacetFlow theo từng phần nhỏ. Dùng ghi danh học viên quay lại làm ca chính và quản lý thiết bị có lịch nhắc bảo trì làm ca đối chứng.

**Tài liệu triển khai** · [Đặc tả sản phẩm](PRODUCT_SPEC.md) · [Đặc tả kiến trúc](ARCHITECTURE_SPEC.md) · [Kế hoạch theo giai đoạn](IMPLEMENTATION_PLAN.md) · [Quyết định D00–D36](DECISIONS.md)

[Bản thử Studio cũ](prototype/studio.html) và [đánh giá trước đây](22_BUILDER_REVIEW.md) chỉ dùng để đối chiếu. Các mốc mới được kiểm chứng trong ứng dụng hiện tại.

[Tạo quy trình thủ công hoặc mô tả cho AI](prototype/bat-dau.html) · [Mở bản thử có hướng dẫn](prototype/ghi-danh.html) · [Bản cũ có Excel và kéo thả](prototype/ghi-danh-v1.html) · [Nhật ký quyết định](DECISIONS.md) · [Thuật ngữ](GLOSSARY.md) · [Bối cảnh thiết kế](PRODUCT.md)

## Đọc theo vấn đề

1. [Ai tự thiết kế và vì sao thử lần đăng ký thứ hai?](01_FIRST_DECISION.md)
2. [Mã hiện tại làm được gì, bằng chứng ở đâu?](03_CURRENT_SYSTEM_AUDIT.md)
3. [Nghiên cứu Base.vn và các cách tiếp cận khác, tín hiệu thị trường, bộ câu hỏi phỏng vấn](04_RESEARCH.md)
4. [Ứng viên nguồn mở và giấy phép theo phiên bản](07_OPEN_SOURCE.md)
5. [Tám tình huống, cách hình thành ứng dụng và giới hạn suy luận](08_SCENARIOS.md) · [Thử nghiệm dữ liệu độc lập](proof/records.py)
6. [So sánh năm hướng phát triển](20_OPTIONS.md)
7. [Lựa chọn công nghệ và thử tái sử dụng](21_STACK.md)
8. [Nên giữ phần nào của trình dựng khi đổi giao diện?](22_BUILDER_REVIEW.md)
9. [Quy trình, giao diện và gói cộng đồng](23_WORKFLOW_PAGES_HUB.md)
10. [Đánh giá thao tác kéo thả, kết nối và thiết kế trang](24_LOW_CODE_STUDIO.md)
11. [Nâng cấp tại chỗ, dữ liệu dùng chung và kết quả đo PostgreSQL](25_EXISTING_DATA.md)
12. [Sổ dữ liệu độc lập, quy trình theo lịch và gói Hub](26_REGISTERS_AND_SCHEDULES.md)
13. [Thử nghiệm Flowable 7.1.0 và giới hạn của PlacetFlow](27_ENGINE_REVIEW.md)
14. [JSON, Vue và React, ranh giới backend](28_ARCHITECTURE_CHOICES.md)
15. [Từ dữ liệu trong sổ đến node cộng đồng](29_NODE_CONTRACT.md)
16. [Từ quy trình đến trang public và nội bộ](30_WORKFLOW_PAGES.md)
17. [Thao tác của quản trị viên từ lúc tạo đến khi xuất bản](31_ADMIN_JOURNEY.md)
18. [Đề xuất phạm vi bản thử và tiêu chí kiểm chứng](32_FIRST_MILESTONE.md)

## Kiểm chứng trên nhánh super-upgrade

Xem [tiến độ từng giai đoạn](IMPLEMENTATION_PLAN.md), [kết quả kiểm thử và khôi phục](PHASE_6.md) và [kịch bản quan sát người dùng](USABILITY_STUDY.md).

## Thước đo đề xuất, chưa nghiệm thu

| Điều cần chứng minh | Phép thử và ngưỡng đề xuất |
|---|---|
| Dễ bắt đầu | Ít nhất 4/5 trưởng vận hành lần đầu tự dựng, thử và giải thích đúng luồng trong 30 phút, không có lập trình viên thao tác hộ. Đo cả lần cần trợ giúp. |
| Hình thành ứng dụng | Từ cấu hình của hai ca sâu tạo được biểu mẫu, sổ, trang liên kết, việc theo vai và một báo cáo đúng số liệu, không thêm mã riêng cho từng ngành ở phạm vi ca. |
| Liên thông và ngoại lệ | Thử 8 kịch bản, ít nhất 6/8 không cần mã riêng cho luồng chính. Liệt kê từng chỗ phải mở rộng. Mọi ca trùng không chắc chắn phải được cách ly hoặc xác nhận. |
| Tùy chỉnh và thay đổi | Giữ toàn bộ tùy chỉnh không xung đột, chặn mọi xung đột chưa giải quyết, không mất hồ sơ trong 20 lượt cũ chạy qua v2 và khi quay lại. |
| Phân quyền | Không có trường bị cấm xuất hiện qua giao diện, API, tìm kiếm, xuất tệp, nhật ký và báo cáo trong ma trận vai × đơn vị. Kiểm thử lại sau điều chuyển nhân viên. |
| Vận hành độc lập | Cài mới hai lần từ tài liệu trên máy sạch, tắt AI và ngắt truy cập nhà cung cấp sau cài đặt, chạy đủ hai ca. Sao lưu và khôi phục với số bản ghi, quan hệ, tệp và lịch sử khớp 100%. |
| Mở rộng và cộng đồng | Một người ngoài nhóm dùng hướng dẫn tạo bộ nối mẫu không sửa lõi, chạy được bộ kiểm hợp đồng và nâng một phiên bản. Xác minh giấy phép mọi thành phần phân phối. |

Ngưỡng phục vụ sàng lọc ban đầu, không phải cam kết chất lượng hay thống kê thị trường. Bản thử có hướng dẫn chỉ mô phỏng hai biến thể của một quy trình và không đủ để nghiệm thu khả năng tự dựng ứng dụng.

## Tiến độ và cách tiếp tục

- Đã xác minh main khác dev, kiểm tra các đường chạy chính, chạy test app, SQL, Hub, typecheck và build. Có bằng chứng tại báo cáo mã. Vòng đầu nghiên cứu 37 URL gồm tài liệu, mã, license và phản hồi. Chưa khảo sát hết danh sách gợi ý ở giai đoạn 2.
- D04 đã đổi theo yêu cầu ngày 21-12-2026. Nâng cấp trực tiếp dự án hiện tại. D05 chỉ ghi nhận thử nghiệm React. D08 cập nhật phạm vi người thiết kế trong D01 và D03.
- Bản thử có hướng dẫn ngày 20-12-2026 đã chạy cả hai nhánh trên Chrome ở 1280, 390 và 320 px, kiểm tra quay lại, chọn lớp và giữ lịch sử A1. Bản thử HTML cũ đã được thao tác tự động trong Chrome ở 1280, 390 và 320 px, thử nút và kéo thả, số trùng, hai hướng đối chiếu hợp lệ, nhập lại, đổi vai, trả về, hủy sau thu và chờ sổ ngoài. Không có tràn ngang ở các trạng thái đã đo. Chưa thử thiết bị cảm ứng thật hay trình đọc màn hình.
- D06 chốt hai cách tạo quy trình. D07 giữ kéo thả và nối bước, còn mở cách triển khai khung vẽ. D08 giới hạn việc thiết kế trong đội quản trị. D09–D10 xác nhận hướng tạo trang, giữ tùy chỉnh và chia sẻ qua Hub. Nhật ký quyết định ghi rõ những điểm còn mở.
- D11–D13 xác nhận trang dùng chung, sổ nội bộ và nguồn ngoài, tự động hóa, quy trình con, lập trình trong Studio và giao diện theo chủ đề. Cách lưu dữ liệu còn mở.
- D14–D16 xác nhận cách bắt đầu từ sổ hoặc quy trình, chạy tự động, cấu hình quyền ghi trước khi xuất bản và nâng cấp có kiểm soát.
- D17–D20 xác nhận ứng dụng, chia sẻ qua Hub, sửa dữ liệu theo quyền, nhiều điểm kích hoạt, khối quy trình và cài đặt vào bản nháp.
- D21–D23 chọn Flowable, định nghĩa JSON, hợp đồng node chung và bỏ yêu cầu chuyển dữ liệu demo. D24 giữ Vue làm nền tảng chính, giới hạn thử nghiệm React ở Page Builder và tổ chức backend Fastify thành các module trong cùng ứng dụng.
- D25–D27 xác nhận plugin nhiều loại khối, ánh xạ dữ liệu, xử lý danh sách, kết nối dùng chung, xử lý lỗi và chạy thử.
- D28–D30 xác nhận trình dựng trang dùng chung, hiển thị theo vai trò và thiết bị, sự kiện tương tác và rà soát ảnh hưởng trước khi xuất bản.
- D31–D33 xác nhận bốn cách thêm bước, mức chi tiết theo độ phóng đại, chỉnh trực quan và JSON trên cùng bản nháp, xuất bản có chọn lọc.
- D34–D36 bỏ giai đoạn dựng bản mẫu riêng, đưa Hub và giao diện nhân viên vào mốc đầu, mở rộng thiết kế theo từng giai đoạn và giữ AI tùy chọn.
- Chưa triển khai thay đổi vào ứng dụng, di chuyển dữ liệu hay phát hành.

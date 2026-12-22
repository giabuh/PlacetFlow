# Lựa chọn công nghệ để kiểm chứng · 20-12-2026

**Bổ sung ngày 21-12-2026.** [Thử nghiệm khung vẽ thực tế](22_BUILDER_REVIEW.md) trên dev đã nối được React với khung Vue hiện tại và dùng chung lịch sử. Cần so sánh chi phí sửa dần trên Vue trước khi ưu tiên chuyển khung vẽ sang React Flow. Thử nghiệm không chốt dùng hai framework lâu dài.

D04 đã đổi ngày 21-12-2026. Nâng cấp trực tiếp dự án hiện tại. Phần dưới ghi lại công nghệ của bản thử D05. Xem [nhật ký](DECISIONS.md).

## Hai phần có trách nhiệm khác nhau

~~~mermaid
flowchart TB
  U[Trưởng vận hành] --> Designer[React · thiết kế và xem trước]
  V[Nhân viên] --> Runtime[React · ứng dụng đã xuất bản]
  Designer --> API[Fastify · API và kiểm tra quyền]
  Runtime --> API
  API --> Def[Định nghĩa và phiên bản]
  API --> Data[Sổ và quan hệ]
  API --> Work[Việc và điều phối]
  Def --> PG[(PostgreSQL)]
  Data --> PG
  Work --> PG
  Work -. thử qua giao diện riêng .-> Engine[Flowable]
~~~

Hai giao diện có thể nằm trong cùng một ứng dụng. Định nghĩa đã công bố là đầu vào để giao diện dựng màn hình. Thêm một loại sổ thông thường không đòi hỏi build frontend mới. Không sinh hoặc thực thi mã JavaScript tùy ý từ thông tin do doanh nghiệp nhập.

## Frontend

**Chọn React + TypeScript + Vite + React Router ở Data Mode.** Trình dựng có nhiều tương tác sau đăng nhập. Máy chủ trả cấu hình, dữ liệu và những hành động được phép ở thời điểm truy cập. Một đường dẫn tổng quát như `/apps/:appId/records/:recordId` có thể mở sổ vừa xuất bản. Phục vụ tệp tĩnh cùng tên miền API, cấu hình trả trang ứng dụng khi mở lại liên kết sâu hợp lệ. Đổi lại phải tự tổ chức tải dữ liệu, báo lỗi, phân tách gói và điều hướng. [Hướng dẫn React](https://react.dev/learn/build-a-react-app-from-scratch) và [React Router](https://reactrouter.com/start/data/installation).

**Khi nào xét Next.js?** Next.js cũng dùng React. Có thể chạy ứng dụng tương tác với Next.js. Nếu cổng công khai cần nội dung theo từng tổ chức được kết xuất trên máy chủ, xem lại nhu cầu này. [Xuất tĩnh Next.js](https://nextjs.org/docs/app/guides/static-exports) có giới hạn với các đường dẫn động chưa biết lúc build và tính năng cần máy chủ. Hiện chưa có ca yêu cầu thêm một lớp server frontend vào phần vận hành.

**Khung vẽ.** Thử [React Flow](https://reactflow.dev/learn/advanced-use/accessibility) ở màn hình nâng cao và duy trì cách chỉnh sửa dạng danh sách bằng bàn phím. Mã chính main 297f3f1e có 65 tệp Vue trong app/web/src/features/canvas. Ngay cả model/blocks.ts cũng dùng shallowRef của Vue. Không dự kiến chép nguyên khung vẽ. Kiểm lại hợp đồng sơ đồ, ngữ nghĩa nhánh, vị trí, kiểm lỗi và các ca hồi quy độc lập với Vue. Chưa chọn thư viện giao diện hoặc thay thế khung vẽ hiện tại.

## Backend

**Chọn Node.js + TypeScript + Fastify và PostgreSQL.** Bắt đầu bằng một ứng dụng máy chủ được chia thành các phần theo nghiệp vụ, một quy trình phát hành. Giữ API độc lập với React để cùng phục vụ trình dựng, giao diện nhân viên và tích hợp. Tách công việc nền thành tiến trình khi có bằng chứng cần cô lập lỗi hoặc tải. Tránh yêu cầu Redis, Kafka hoặc cụm dịch vụ riêng khi chưa có nhu cầu.

- Fastify có sẵn trong main và cho phép thử các hàm TypeScript cũ độc lập. [NestJS với Fastify](https://docs.nestjs.com/techniques/performance) là phương án nếu nhóm cần quy ước module và tiêm phụ thuộc chặt hơn. Chưa thấy lợi ích đủ rõ để áp thêm lớp đó. Nếu ưu tiên nhúng Flowable trực tiếp vào JVM, đánh giá lại Java thay vì duy trì hai lõi nghiệp vụ.
- Phân biệt cấu trúc API do lập trình viên kiểm soát với cấu hình doanh nghiệp. [Fastify cảnh báo về schema không tin cậy](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/). Chỉ đăng ký schema API tĩnh đã kiểm soát. Với định nghĩa trường do người dùng tạo, diễn giải danh sách kiểu, ràng buộc và phép so sánh giới hạn. Áp dụng cùng kiểm tra cho cấu hình AI gợi ý.
- Dùng giao dịch và khóa duy nhất cho định danh, quan hệ và chống lặp. Thử lưu dữ liệu mở rộng bằng JSONB đối chiếu bảng có kiểu trước khi chọn. Chưa chốt ORM. Quyền phải kiểm ở máy chủ cho từng hành động, bản ghi và trường, bao gồm xuất tệp. [Row Security của PostgreSQL](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) có thể bổ sung giới hạn theo dòng, cần thử bằng quyền ứng dụng thực. Nó không tự giải quyết ẩn cột học phí.
- D03 yêu cầu xét thay đổi quyền trước xuất bản. Giao dịch công bố phải kiểm tra lại quyền người phát hành và đối chiếu đúng phiên bản đã duyệt. Thử gửi lại cùng yêu cầu sau mất kết nối. Nếu dùng Flowable qua API, phải kiểm tra riêng trường hợp giao dịch dữ liệu thành công nhưng khởi động quy trình thất bại. Không giả định giao dịch PostgreSQL bao trùm dịch vụ ngoài.

## Bằng chứng thử tái sử dụng

[Thử nghiệm độc lập](proof/reuse.mts) chạy với clone main 297f3f1e đã cài phụ thuộc app theo lockfile. Node 22.23.1 và Fastify 5.12.7 là phiên bản đã thử trong clone. Dùng Fastify.inject trong bộ nhớ, không lắng nghe cổng hoặc kết nối dữ liệu.

~~~bash
rtk node docs/product-rediscovery/proof/reuse.mts /path/to/isolated-main
~~~

Ba nhóm đạt. Hai cấu hình mẫu ghi danh và nghiệm thu chỉ trả biến được phép ghi, bỏ trường ngoài danh sách, từ chối thiếu trường và chuỗi toàn khoảng trắng. Khi chỉ gọi toVariables, chuỗi khoảng trắng trở thành chuỗi rỗng, còn validateDraft với partial=false rồi toVariables từ chối đúng như đường gửi cũ. Kiểm tra thứ ba xác nhận manages đòi quyền quản trị quy trình cùng nhóm quản lý đã khai báo. Đây là kiểm tra quyền cũ, chưa thi hành D03. Không kết luận lỗi production từ việc gọi một hàm riêng.

## Ngưỡng trước khi khuyến nghị triển khai

Thử hai cấu hình trên cùng bản build React và cùng API. Đổi từ ghi danh sang nghiệm thu không sửa mã màn hình cho các trường phổ thông. Đổi bố cục trong phạm vi được giao phải tự xuất bản được. Thêm quyền xem học phí qua cột liên kết phải bị giữ để duyệt. Không gửi trường bị cấm xuống trình duyệt. Thử mở liên kết trực tiếp, quyền bị thu hồi giữa phiên, nhập lặp, quay về cấu hình trước và xem lại lịch sử. Chưa thực hiện các thử nghiệm tích hợp này. Cần kiểm tra giấy phép, phiên bản hỗ trợ và phụ thuộc chính xác trước khi đóng gói.

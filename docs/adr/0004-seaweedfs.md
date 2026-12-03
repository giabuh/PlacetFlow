<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0004: SeaweedFS cho dữ liệu phi cấu trúc

Trạng thái: chấp nhận

## Bối cảnh

Cần chỗ lưu tệp: PDF giấy xác nhận đã cấp và tệp đính kèm của đề nghị. Giao diện nên là S3 để ứng dụng không phụ thuộc phần mềm lưu trữ cụ thể.

## Quyết định

Dùng SeaweedFS 3.80 chạy `server -s3` với một volume `placetflow_s3data`. BFF ghi và đọc qua API S3 bằng route `/storage` của cổng APISIX, chỉ nhận token dịch vụ `placetflow-bff` (token người dùng, plugin, MCP và không token bị từ chối); cổng S3 8333 vẫn mở trên `127.0.0.1` của máy chủ cho `smoke.sh`. PDF giấy lưu ở khóa `documents/<mã giấy>.pdf` và chỉ được phát qua `/api/documents/:id/pdf` sau khi kiểm tra quyền xem giấy.

## Phương án đã cân nhắc

- **MinIO và Garage:** cùng giao diện S3 nhưng theo AGPL-3.0, copyleft mạnh, ràng buộc khi cung cấp dịch vụ qua mạng; Apache-2.0 của SeaweedFS ít ràng buộc hơn cho trường và doanh nghiệp tự triển khai.
- **Lưu PDF trong PostgreSQL (bytea):** gọn hơn nhưng làm phình cơ sở dữ liệu và không tách được tầng phi cấu trúc mà đề thi yêu cầu.
- **Hệ thống tệp trên đĩa:** đơn giản nhưng không có giao diện S3.

## Giấy phép

Apache-2.0.

## Hệ quả

- Hiện chưa bật xác thực S3; chỉ an toàn khi cổng không ra khỏi máy chủ. Phải bật trước khi đưa lên Internet (README, "Hạn chế đã biết").
- Tệp đính kèm tải về chỉ được bảo vệ bằng khóa ngẫu nhiên và đăng nhập; chưa kiểm tra theo đề nghị sở hữu.
- Băm SHA-256 của PDF nằm trong sổ ghi, nên sửa tệp trong S3 sẽ bị trang kiểm chứng phát hiện khi đối chiếu.

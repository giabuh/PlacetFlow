<!-- SPDX-License-Identifier: Apache-2.0 -->
# Tài liệu PlacetFlow

Cổng tài liệu web: **[https://giabuh.github.io/PlacetFlow/](https://giabuh.github.io/PlacetFlow/)** · Chọn theo vai trò của bạn.

## Giám khảo

| Tài liệu | Nội dung |
|---|---|
| [Hướng dẫn chấm thi](guides/JUDGING_GUIDE.md) | Chạy hệ thống, trình diễn, kiểm thử; bảng 100 điểm trỏ tới bằng chứng |
| [Bài toán và điểm mới](PROBLEM.md) | Mỗi chữ ký đều có căn cứ: nỗi đau, Tờ căn cứ, nguồn trích dẫn |
| [Kiến trúc](ARCHITECTURE.md), [ADR](adr/) | Hai tầng, luồng token, đường đi của một văn bản; [bốn nguyên lý kỹ thuật của đề](ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề); lý do chọn công nghệ |
| [Kịch bản demo 15 phút](DEMO_SCRIPT.md) | Ba hồi trên doanh nghiệp mẫu (Tờ căn cứ, quy chế đổi, thủ tục mới), kịch bản phụ, đường lui |

## Người dùng

| Tài liệu | Nội dung |
|---|---|
| [Hướng dẫn sử dụng](USER_GUIDE.md) | Việc hằng ngày của từng vai trò, ai thấy màn hình nào |

## Quản trị và triển khai

| Tài liệu | Nội dung |
|---|---|
| [Dùng cho tổ chức khác](guides/DEPLOY_FOR_ORGANIZATION.md) | Triển khai sạch, không dữ liệu mẫu |
| [Cấu hình](guides/CONFIGURATION.md) | Tệp cấu hình, tên và từ ngữ, vai trò, nạp dữ liệu; mẫu [`.env.example`](../.env.example) |
| [Thêm quy trình](guides/ADD_A_PROCESS.md) | Khung vẽ, tệp BPMN và bảng luật DMN |
| [Viết một plugin](guides/VIET_PLUGIN.md) | Khối mới cho khung vẽ chạy ngoài lõi: bản kê khai, vòng nhận việc, an toàn; hợp đồng API ở [`schema/plugin-api.openapi.yaml`](schema/plugin-api.openapi.yaml) |
| [Đăng nhập Google](guides/SSO_GOOGLE.md) | SSO bằng Google Workspace |
| [Nâng cấp](guides/UPGRADING.md) | Máy đã cài bản cũ |
| [Vận hành](guides/VAN_HANH.md) | Nâng lên bản mới, khởi động lại Keycloak, xoay secret plugin, khôi phục, kiểm hệ thống đang chạy |

## Lập trình viên

| Tài liệu | Nội dung |
|---|---|
| [Môi trường phát triển](DEVELOPMENT_SETUP.md) | Cài đặt, tài khoản thử, chạy test |
| [Quy ước mã](CODE_STYLE_GUIDE.md) | Đặt tên, từ ngữ, giao diện, SPDX |
| [Tài liệu API](API_REFERENCE.md) | Mọi route, ai được gọi, dữ liệu vào và ra |
| [Hệ thống giao diện](design/DESIGN_SYSTEM.md) | Token, component, cách xem thử |
| [Mô hình AI và kết quả đo](AI_EVALUATION.md) | Dữ liệu gửi đi, bộ đo, giới hạn |
| [Hạn chế đã biết](LIMITATIONS.md) | Những gì bản hiện tại chưa làm |
| [Giấy phép bên thứ ba](THIRD_PARTY_LICENSES.md) | Thư viện npm và image Docker kèm giấy phép |

Đóng góp: [CONTRIBUTING.md](../CONTRIBUTING.md). Lộ trình: [ROADMAP.md](../ROADMAP.md). Lịch sử thay đổi: [CHANGELOG.md](../CHANGELOG.md). Bảo mật: [SECURITY.md](../SECURITY.md).

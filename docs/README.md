<!-- SPDX-License-Identifier: Apache-2.0 -->
# Tài liệu PlacetFlow

Cổng tài liệu web: **[https://giabuh.github.io/PlacetFlow/](https://giabuh.github.io/PlacetFlow/)** · Chọn lộ trình đọc theo vai trò của bạn.

```mermaid
flowchart LR
  U["Bạn là ai?"] --> J["Giám khảo OLP<br/>Chấm thi · Bài toán · Demo"]
  U --> E["Người dùng<br/>Hướng dẫn theo việc cần làm"]
  U --> O["Quản trị & Triển khai<br/>Cài sạch · .env · Vận hành"]
  U --> D["Lập trình viên<br/>Kiến trúc · API · Plugin · 15 ADR"]
```

## Giám khảo

| Tài liệu | Nội dung |
|---|---|
| [Hướng dẫn chấm thi](guides/JUDGING_GUIDE.md) | Chạy hệ thống, trình diễn 4 hồi, kiểm thử; bảng 100 điểm trỏ tới bằng chứng |
| [Bài toán và điểm mới](PROBLEM.md) | Mỗi chữ ký đều có căn cứ: nỗi đau, Tờ căn cứ, nguồn trích dẫn |
| [Kiến trúc](ARCHITECTURE.md), [ADR](adr/) | Kiến trúc 3 tầng, luồng token, đường đi văn bản; [bốn nguyên lý kỹ thuật](ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề); 15 ADR |
| [Kịch bản demo 15 phút](DEMO_SCRIPT.md) | Trình diễn trên doanh nghiệp mẫu, kịch bản phụ và đường lui |

## Người dùng

| Tài liệu | Nội dung |
|---|---|
| [Hướng dẫn sử dụng](USER_GUIDE.md) | Theo việc cần làm: gửi, duyệt, theo dõi, cấp và thu hồi văn bản, sổ dữ liệu; [tạo và quản lý quy trình](USER_GUIDE.md#tạo-và-quản-lý-quy-trình) |

## Quản trị và triển khai

| Tài liệu | Nội dung |
|---|---|
| [Dùng cho tổ chức khác](guides/DEPLOY_FOR_ORGANIZATION.md) | Triển khai sạch, không dữ liệu mẫu |
| [Cấu hình](guides/CONFIGURATION.md) | Tệp cấu hình, tên và từ ngữ, vai trò, nạp dữ liệu; mẫu [`.env.example`](../.env.example) |
| [Thêm quy trình](guides/ADD_A_PROCESS.md) | Trình soạn quy trình, tệp BPMN và bảng quy tắc DMN |
| [Viết một plugin](guides/VIET_PLUGIN.md) | Khối mới cho trình soạn quy trình chạy ngoài lõi; hợp đồng API ở [`schema/plugin-api.openapi.yaml`](schema/plugin-api.openapi.yaml) |
| [Đăng nhập Google](guides/SSO_GOOGLE.md) | SSO bằng Google Workspace |
| [Nâng cấp](guides/UPGRADING.md) | Máy đã cài bản cũ |
| [Vận hành](guides/VAN_HANH.md) | Nâng phiên bản, khởi động lại Keycloak, xoay secret plugin, khôi phục |

## Lập trình viên

| Tài liệu | Nội dung |
|---|---|
| [Môi trường phát triển](DEVELOPMENT_SETUP.md) | Cài đặt, tài khoản thử, chạy test |
| [Quy ước mã](CODE_STYLE_GUIDE.md) | Đặt tên, từ ngữ, giao diện, SPDX |
| [Tài liệu API](API_REFERENCE.md) | Mọi route, ai được gọi, dữ liệu vào và ra |
| [SDK: tiện ích, gói ứng dụng, mẫu trang](guides/SDK_V2.md) | Tạo, kiểm tra ngoại tuyến, xem trước và đăng lên Hub; ví dụ [`examples/nghi-phep`](examples/nghi-phep/) |
| [Hệ thống giao diện](design/DESIGN_SYSTEM.md) | Token, component, cách xem thử |
| [Mô hình AI và kết quả đo](AI_EVALUATION.md) | Dữ liệu gửi đi, bộ đo, giới hạn |
| [Hạn chế đã biết](LIMITATIONS.md) | Những gì bản hiện tại chưa làm |
| [Giấy phép bên thứ ba](THIRD_PARTY_NOTICES.md) | Thư viện npm và image Docker kèm giấy phép |

Đóng góp: [CONTRIBUTING.md](../CONTRIBUTING.md) · Lộ trình: [ROADMAP.md](../ROADMAP.md) · Lịch sử thay đổi: [CHANGELOG.md](../CHANGELOG.md) · Bảo mật: [SECURITY.md](../SECURITY.md).

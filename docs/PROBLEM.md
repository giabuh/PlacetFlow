<!-- SPDX-License-Identifier: Apache-2.0 -->
# Bài toán và điểm mới

> **Mỗi chữ ký đều có căn cứ.** Nhiều tháng sau khi một khoản chi đã duyệt, tổ chức vẫn trả lời được *ai đã duyệt, theo Điều nào của quy chế, trên những số liệu nào* — kèm một tờ chứng cứ kiểm chứng được.

---

## 1. Nỗi đau: duyệt xong, vài tháng sau không ai chứng minh được vì sao

Khi đề nghị mua sắm đi qua giấy, email hoặc tin nhắn, lúc ký người duyệt nắm được ngân sách và quy chế hiện hành. Nhưng vài tháng sau khi kiểm toán hay thanh tra thuế hỏi lại, **quy chế đã sửa, số ngân sách đã đổi, người duyệt đã quên**.

| Số liệu thực tế | Ý nghĩa với bài toán | Nguồn |
|---|---|---|
| **10 năm / 5 năm** | Chứng từ kế toán phải lưu tối thiểu 10 năm, tài liệu quản lý 5 năm — dài hơn rất nhiều so với trí nhớ người ký | Luật Kế toán 2015 [6], [5] |
| **48,8%** | Doanh nghiệp từng dùng một số giải pháp chuyển đổi số nhưng nay không dùng nữa vì chưa phù hợp | Báo cáo thường niên CĐS doanh nghiệp 2022 (Cục PTDN – USAID LinkSME, 1.000 DN) / Báo Đầu tư [7] |
| **60,1%** | Rào cản lớn nhất là **chi phí ứng dụng công nghệ số** | Báo cáo CĐS doanh nghiệp 2021 (Cục PTDN – USAID LinkSME, 1.300 DN) / Mekong ASEAN [8] |
| **52,3% & 23,4%** | Khó đổi thói quen (52,3%), thiếu nhân lực ứng dụng công nghệ (52,3%), lo rò rỉ dữ liệu cá nhân (23,4%) | Báo cáo CĐS doanh nghiệp 2021 [8] |

Từ đó PlacetFlow đặt đúng **4 yêu cầu**: tự chủ trên máy chủ doanh nghiệp bằng phần mềm nguồn mở · thêm thủ tục không cần đội lập trình · giữ thói quen quen thuộc (việc cần làm, duyệt, in giấy) · và để lại bằng chứng niêm phong.

---

## 2. Câu trả lời: Tờ căn cứ

```mermaid
flowchart LR
  R["Đề nghị chi"] --> C["Luật DMN + Đồ thị EKG<br/>+ AI kiểm chéo số"]
  C --> H["Người duyệt<br/>xem Tác động & ký"]
  H --> B["Hộp đen SHA-256<br/>niêm phong số liệu & Điều quy chế"]
  B --> P["Tờ căn cứ & PDF có mã QR"]
```

| Tờ căn cứ NIÊM PHONG những gì? | 3 điều Tờ căn cứ KHÔNG khẳng định |
|---|---|
| **Người quyết định:** ai duyệt/từ chối/bổ sung, vào lúc nào | Không chỉ ra dòng quy tắc cụ thể nào đã khớp với riêng đề nghị đó *(chỉ liệt kê các Điều quy trình thực thi)* |
| **Số liệu lúc ký:** mức tác động, ngân sách đã dùng & đang chờ, các yếu tố cần lưu ý, phiên bản đồ thị EKG | Sổ ghi chứng minh hồ sơ **không bị sửa** sau khi niêm phong — không khẳng định quyết định đó đúng hay sai |
| **Căn cứ quy chế:** tên quy chế, phiên bản, nguyên văn Điều khoản gắn với bước duyệt | Không thay ý kiến pháp lý của luật sư hay kế toán về tính hợp lệ của khoản chi |

> Trang hồ sơ in được thành **Tờ căn cứ quyết định** có mã QR mở lại hồ sơ trong hệ thống *(cần đăng nhập; bản ghi niêm phong trước khi có mục căn cứ quy chế vẫn mở kiểm tra bình thường)*.

![Một bản ghi của Nhật ký quyết định: ai quyết định, đã thấy gì và theo quy chế nào](design/anh-hop-den-sha256.png)

---

## 3. Điều làm cho Tờ căn cứ có thật

| # | Trụ cột | Cơ chế vận hành thật trong PlacetFlow | Bằng chứng & Tài liệu |
|---|---|---|---|
| **1** | **Quy chế nối luật chạy được** | Tách quy chế thành từng Điều nối thẳng dòng quy tắc DMN / bước duyệt; sửa quy chế → liên kết đổi nhãn **Cần xem lại** & **Mô phỏng thay đổi** trước khi triển khai | Bản mẫu có sẵn 6 Điều & 8 liên kết đã xác nhận |
| **2** | **Quy trình mới không viết mã** | Thêm từng bước trong trình soạn quy trình hoặc nhờ AI vẽ từ tiếng Việt, bấm **Chạy thử** trước khi đưa vào sử dụng; biểu mẫu & quyền gửi tự sinh từ quy trình | Đã kiểm thử thực tế quy trình *Đề nghị tạm ứng* không sửa mã ([ADD_A_PROCESS.md](guides/ADD_A_PROCESS.md), [LIMITATIONS.md](LIMITATIONS.md)) |
| **3** | **Giấy tờ kiểm chứng qua QR** | PDF gắn mã QR kiểm tra công khai (*Còn hiệu lực / Hết hạn / Đã thu hồi*, ẩn danh họ tên & 4 ký tự cuối); sổ chỉ thêm **SHA-256** kèm **mốc sổ ghi** phát hiện viết lại DB | [ADR 0008](adr/0008-moc-so-ghi.md) *(chưa có chữ ký số PAdES — xem [LIMITATIONS.md](LIMITATIONS.md))* |
| **4** | **Đồ thị tri thức liên phòng** | Nối dữ liệu rời rạc các phòng bằng khóa chính xác (không bỏ phần mềm cũ); người duyệt thấy ngân sách, tiền lệ & cảnh báo kèm nguồn gốc | Dữ liệu ở lại máy chủ tổ chức |
| **5** | **AI chịu quản trị** | Luật cứng DMN định cấp duyệt; AI chỉ diễn đạt & nâng cảnh báo, **không tự duyệt**; mặc định chạy **Ollama tại chỗ** *(bật Claude/OpenAI là tùy chọn)* | [AI_EVALUATION.md](AI_EVALUATION.md#tóm-tắt-tác-động-đồ-thị-tri-thức) |

![Dữ liệu tổ chức EKG nối dữ liệu liên phòng theo quyền RLS](design/anh-ekg-do-thi.png)

> Bốn nguyên lý kỹ thuật của đề và ánh xạ trong repository: [ARCHITECTURE.md](ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề).

---

## 4. Ví dụ thứ hai: trường đại học

Bộ mẫu **trường đại học** (giấy xác nhận sinh viên, đề cương, tờ trình) chứng minh cùng 1 lõi chạy được cho ngành khác mà không sửa mã:

| Khoảng trống thực tế ở trường học | PlacetFlow giải quyết |
|---|---|
| Đăng ký online nhưng vẫn phải chờ tối đa 2 ngày làm việc đến lấy bản giấy [1] | Duyệt xong tự cấp PDF có mã QR ngay trên cổng |
| Bên nhận (ngân hàng, phường) khó tự kiểm tra giấy thật/giả [2]; 470 trường trên HEMIS còn rời rạc [4] | Quét QR xác minh trực tuyến tương tự mô hình tra cứu văn bằng [3], dùng chung một nền tảng mở |

---

## 5. Có dễ triển khai không?

| Nhu cầu | Cách chạy | Tài liệu chi tiết |
|---|---|---|
| **Chạy thử doanh nghiệp mẫu** | `./scripts/up.sh` *(1 lệnh dựng trọn ngăn xếp)* | [JUDGING_GUIDE.md](guides/JUDGING_GUIDE.md) |
| **Cài sạch cho tổ chức khác** | `./scripts/init-env.sh --sach "<Tên đơn vị>"` → nạp nhân sự CSV, tự đổi tên & từ ngữ, hỗ trợ SSO Google Workspace | [DEPLOY_FOR_ORGANIZATION.md](guides/DEPLOY_FOR_ORGANIZATION.md) · [SSO_GOOGLE.md](guides/SSO_GOOGLE.md) |

---

## Nguồn

Truy cập 26/10/2026 (nguồn 1–4) và 10/11/2026 (nguồn 5–8):

1. HUTECH, [Hướng dẫn 3 bước thực hiện giấy xác nhận sinh viên trực tuyến](https://www.hutech.edu.vn/homepage/tin-hutech/14627824-huong-dan-3-buoc-thuc-hien-giay-xac-nhan-sinh-vien-truc-tuyen).
2. Tuổi Trẻ TP.HCM, [video về giấy tờ giả dùng để trốn nghĩa vụ quân sự](https://www.facebook.com/tuoitreTPHCMyeunuoc/videos/1039239621581382/) (Facebook).
3. Đại học Kinh tế Quốc dân, [Hệ thống quản lý văn bằng chứng chỉ](https://vbcc.neu.edu.vn/).
4. Nguyễn Duy Hiệu, [Chuyển đổi số trong các trường đại học công lập: Thực trạng và giải pháp](https://nghiencuu.tapchikinhtetaichinh.vn/chuyen-doi-so-trong-cac-truong-dai-hoc-cong-lap-thuc-trang-va-giai-phap-170527.html), Tạp chí Kinh tế - Tài chính (470 cơ sở trên HEMIS, bảng 1).
5. einvoice.vn, [Chi phí bị loại khi thanh tra thuế](https://einvoice.vn/tin-tuc/chi-phi-bi-loai-khi-thanh-tra-thue), 06/07/2026.
6. [Điều 41 Luật Kế toán 2015](https://hethongphapluat.com/luat-ke-toan-2015/dieu-41) (thời hạn lưu trữ tài liệu kế toán).
7. Báo Đầu tư, [Báo cáo thường niên chuyển đổi số doanh nghiệp 2022: chỉ có 22% doanh nghiệp làm chủ công nghệ](https://baodautu.vn/bao-cao-thuong-nien-chuyen-doi-so-doanh-nghiep-2022-chi-co-22-doanh-nghiep-lam-chu-cong-nghe-d184282.html), 17/02/2023.
8. Mekong ASEAN, [Chi phí đầu tư là rào cản lớn nhất đối với doanh nghiệp chuyển đổi số](https://mekongasean.vn/chi-phi-dau-tu-la-rao-can-lon-nhat-doi-voi-doanh-nghiep-chuyen-doi-so-5496.html), 20/07/2022.

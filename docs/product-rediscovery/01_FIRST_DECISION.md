# Ai cần tự làm được việc gì đầu tiên?

20-12-2026 · D01 · CONFIRMED · Đã chọn B · Dữ liệu minh họa, chưa có phỏng vấn.

Một học viên quay lại mua khóa thứ hai. Lần đăng ký cũ đã kết thúc. Nếu nhân viên vẫn phải tìm trong Excel để biết người này đã học gì, việc vẽ được sơ đồ mới giải quyết một phần công việc.

```mermaid
flowchart LR
  P["Lan · HV-017"] --> A["Đăng ký 01 · đã học xong"]
  P --> B["Đăng ký 02 · chờ xếp lớp"]
  B --> C["Kế toán xác nhận tiền"]
  B --> D["Giáo vụ xếp lớp"]
  E["Duy Anh · HV-018<br/>chung số gia đình"] -. "không tự gộp" .-> P
  C --> F["Giáo vụ chỉ biết đủ điều kiện"]
  F --> D
```

| Người thiết kế đầu tiên | Họ tự làm được gì? | Chi phí cho sản phẩm và hệ quả lâu dài |
|---|---|---|
| A · Nhân viên tuyến đầu | Từ phiếu đăng ký tạo luồng bàn giao cho giáo vụ | Bắt đầu nhanh. Nếu mỗi người tự tạo sổ, cần người xử lý trùng và hợp nhất quyền về sau. |
| B · Trưởng vận hành hiểu nghiệp vụ, không lập trình | Chọn sổ học viên dùng chung, tạo lượt đăng ký, giao hai bộ phận, thử bằng hai vai | Cần giúp họ nhận diện dữ liệu dùng chung và kiểm tra quyền. Có thể đo giá trị qua lần khách quay lại. |
| C · Chuyên viên triển khai | Nhập dữ liệu cũ, cấu hình liên kết, phân quyền và đóng gói mẫu cho nhiều chi nhánh | Hợp với dữ liệu phức tạp. Dễ lệ thuộc chuyên viên mỗi khi sửa quy trình, cần quản lý phiên bản mẫu. |

Đề xuất B. Thử lại ở công ty gia công bằng một khách hàng, hai hợp đồng và nhiều đợt nghiệm thu. Nếu người điều phối thực tế không có quyền định nghĩa dữ liệu hoặc không thể mời hai bộ phận cùng thử, C có thể hợp lý hơn. Nếu nhu cầu lặp lại chỉ là chuyển một phiếu trong một nhóm, A đáng ưu tiên.

Căn cứ kỹ thuật cho bài thử là giới hạn tra một dòng trong [lookup.ts](https://github.com/giabuh/PlacetFlow/blob/297f3f1e92d69883beab9a107fa2b9c493a230bc/app/server/sources/lookup.ts#L39-L73) và cách [Frappe Education tách lần ghi danh](https://docs.frappe.io/education/program-enrollment). Hai nguồn này không chứng minh ai là người mua hay người thiết kế thực tế.

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Cấu hình

Tệp cấu hình, tên và từ ngữ của tổ chức, vai trò, nạp danh sách sinh viên.

| Tệp | Nội dung |
|---|---|
| `.env` | Mật khẩu và bí mật, sinh bởi `scripts/init-env.sh`, không đưa lên git. `LLM_MODEL`, `LLM_URL` đổi được model hoặc dùng máy chủ tương thích OpenAI khác (vLLM); `LLM_PROVIDER=anthropic` cùng `ANTHROPIC_API_KEY` chuyển sang Claude ([Mô hình AI và kết quả đo](../danh-gia-ai.md)) |
| `.env`: `PUBLIC_URL`, `ORG_NAME` | `PUBLIC_URL` (mặc định `http://localhost:9080`) là địa chỉ điểm vào chung của hệ thống, issuer của token Keycloak (`${PUBLIC_URL}/auth/realms/dxos`), và địa chỉ in vào mã QR cùng dòng "Kiểm tra tính xác thực tại"; `ORG_NAME` là tên ban đầu của tổ chức (vẫn đọc `SCHOOL_NAME` nếu chưa đặt `ORG_NAME`). Giữ biến này, ứng dụng cần nó khi khởi động; đổi tên ở màn hình **Cài đặt**, và đừng sửa `ORG_NAME` sau khi đã cấp giấy đầu tiên, vì trang kiểm chứng dùng nó cho các giấy cấp trước khi tên được niêm phong trong sổ. Đổi xong chạy `docker compose up -d --wait` |
| `.env`: `DEMO_DATA`, `KEYCLOAK_REALM_FILE` | Mặc định là bản demo của trường (dữ liệu mẫu, realm `realm-dxos.json`). Đơn vị khác dùng `scripts/init-env.sh --sach "<Tên đơn vị>"` để chạy không dữ liệu mẫu, xem [Dùng cho một tổ chức khác](../guides/dung-cho-to-chuc.md) |
| `platform/keycloak/realm-dxos.json` | Realm `dxos`, client, vai trò, user thử |
| `app/processes/*.bpmn20.xml` | Quy trình được BFF triển khai lúc khởi động (nếu chưa có) |
| `app/sql/*.sql` | Bảng của Tầng 2, chạy mỗi lần `up` (an toàn khi chạy lại) |
| `platform/apisix/apisix.yaml` | Tuyến đường và plugin của cổng |
| `platform/postgres/init.sh` | Cơ sở dữ liệu và role, chạy một lần khi volume còn trống |


## Tên và từ ngữ của tổ chức

Dùng được ngay với các từ chuẩn, không cần cấu hình gì trước. Người có vai trò `ban-giam-doc` đổi tên tổ chức, 10 từ thường gặp (hồ sơ, đề nghị, văn bản, quy trình, người gửi, người duyệt, người nhận, đơn vị, phòng ban, hộp việc) và công tắc in quốc hiệu ở màn hình **Cài đặt**. Thay đổi chỉ áp dụng cho giấy cấp từ nay. Tên dài từ 1 đến 100 ký tự sau khi cắt khoảng trắng, không chứa ký tự không hiển thị gì và phải có ít nhất một chữ cái hoặc chữ số. Giới hạn:

- Văn bản do AI viết không đổi theo từ ngữ: màn hình có thể ghi "phiếu yêu cầu" trong khi lý do của AI ghi "hồ sơ"; lời nhắc của AI được giữ nguyên như đã đo.
- Trang đăng nhập không hiện tên tổ chức.
- Trang kiểm chứng công khai và các thông báo chỉ dành cho quản trị (`validate.js`, `ownership.js`, `deploy.js`) giữ từ mặc định.
- Ai giữ vai trò `ban-giam-doc` cũng điều khiển màn hình này, tức tên được niêm phong trên giấy mới.
- Nếu đọc cấu hình lỗi đúng lúc cấp giấy, bước `issue` bị từ chối và đề nghị quay về người duyệt; không có thử lại tự động.
- Hai cột "trong 7 ngày" của `dinh_muc_con_lai` chỉ đếm `duyet-to-trinh`, nên không được đăng ký cho tổ chức khác.
- Mã trên thẻ của người duyệt chỉ được đổi thành tên khi nằm ở cột `don_vi` (tên đơn vị) hoặc cột trong `cot_nhom_duyet` (nhãn vai trò); cột text khác hiện nguyên mã, trừ khi nguồn khai `gia_tri`.
- Bước ghi sổ ngân sách hay nâng cấp duyệt sau phê duyệt trên quy trình mới không tạo được trong biểu mẫu, ngoài mẫu cột đánh dấu.
- Người duyệt thấy mọi cột đã đăng ký của nguồn được chọn; biểu mẫu nói rõ điều này trước khi chọn.
- Không kiểm tra vai trò có người giữ hay chưa; danh sách quản trị báo các dấu hiệu kẹt.
- Trên bản demo không tài khoản nào mở được `duyet-to-trinh` trong trình thiết kế, vì không quản trị viên nào giữ `ban-giam-doc`.


## Thêm vai trò


Một vai trò (phòng ban, nhóm duyệt, nhóm quản lý quy trình) cần có ở hai nơi:

1. **Keycloak:** thêm vai trò vào `roles.realm` của `platform/keycloak/realm-dxos.json` (kèm `description`) và gán cho tài khoản (`realmRoles`), rồi nhập lại realm ([Nâng cấp bản cài cũ](nang-cap.md)); hoặc tạo trực tiếp ở trang quản trị Keycloak.
2. **Bảng nhãn `api.vai_tro`:** thêm một dòng `(ma, ten, phong_ban)` vào `app/sql/005_vai_tro.sql`: `ma` là mã vai trò, `ten` chép `description` của realm, `phong_ban` là phòng ban (để trống nếu không thuộc phòng nào). Tệp chạy lại mỗi lần `docker compose up -d`, an toàn khi chạy lại.

Giao diện hiện `ten` thay cho mã ở dòng đơn vị dưới logo (ưu tiên vai trò có `phong_ban`, ví dụ `tp.hcth` hiện "Trưởng phòng Hành chính - Tổng hợp"), người được gửi của danh mục quy trình, nhóm quản lý ở trang Quản lý quy trình và thông báo từ chối tải lên; vai trò thiếu dòng trong `api.vai_tro` hiện nguyên mã. Trang **Vai trò** (người có `quan-tri-he-thong`) tạo vai trò và đặt nhãn mà không cần SQL; vai trò duyệt của đơn vị do trang **Đơn vị** tạo. Người duyệt đọc tên đơn vị và nhãn vai trò thay cho mã ở cột `don_vi` và các cột `cot_nhom_duyet` của nguồn dữ liệu, tự động (xem [hướng dẫn](../guides/them-quy-trinh.md)).


## Nạp danh sách sinh viên


```bash
./scripts/import-csv.sh dt_sinh_vien app/data/students-sample.csv
```

Tệp đi vào silo của Phòng Đào tạo qua view `dt_sinh_vien`. Dòng đầu của tệp CSV là tên cột: `student_id` (bắt buộc, khóa chính), `full_name` (bắt buộc), `birth_date` (`YYYY-MM-DD`), `class_name`, `faculty`, `email`, `status` (`dang-hoc`, `bao-luu`, `thoi-hoc`, `tot-nghiep`). Kỷ luật là dữ liệu của Phòng CTSV (`ctsv.ho_so`), không nhập qua tệp này. Sinh viên đã có MSSV thì được cập nhật, chưa có thì thêm mới, nên nạp lại cùng tệp không sinh dòng trùng. Script dùng token dịch vụ của `dxos-bff`, thoát với mã khác 0 và in lỗi khi tệp không tồn tại, tên bảng không khớp `[a-z_]+` hoặc cổng API trả lỗi.


## Gọi thẳng API dữ liệu

Lấy token và gọi API dữ liệu trực tiếp:

```bash
set -a; . ./.env; set +a
TOKEN=$(curl -s http://localhost:9080/auth/realms/dxos/protocol/openid-connect/token \
  -d grant_type=password -d client_id=dxos-web -d username=2280600001 \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
curl -H "Authorization: Bearer $TOKEN" http://localhost:9080/data/
```

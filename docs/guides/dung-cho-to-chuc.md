<!-- SPDX-License-Identifier: Apache-2.0 -->
# Dùng cho một tổ chức khác

Hướng dẫn cho đơn vị muốn chạy bản riêng của DX-OS với dữ liệu và quy trình của mình, không phải bản demo của trường. Các lệnh dưới đây được kiểm bằng `scripts/e2e-sach.sh` trên một hệ thống mới dựng.

## Bạn nhận được gì, không nhận được gì

Nhận được: nền tảng trống (không sinh viên, không cán bộ mẫu, không quy trình nào được triển khai sẵn), một tài khoản quản trị `quan.tri` có ba vai trò `nhan-vien`, `ban-giam-doc`, `quan-tri-quy-trinh`, tên đơn vị của bạn in trên giấy và trang kiểm chứng, sổ ghi văn bản có chuỗi băm và mốc sổ, và một quy trình mẫu trung tính "Đề nghị chung" ([`app/examples/de-nghi-chung/`](../../app/examples/de-nghi-chung/)).

Không nhận được: dữ liệu nhân sự và định mức của bạn (bạn nhập), tài khoản đăng nhập của nhân viên (bạn tạo trong Keycloak), quy trình riêng (bạn viết theo [Thêm một quy trình mới](them-quy-trinh.md)), và đăng nhập từ máy khác (xem [Giới hạn hiện tại](#giới-hạn-hiện-tại)). Chế độ mặc định của kho mã vẫn là bản demo của trường; chế độ trong hướng dẫn này chỉ bật khi bạn làm theo các bước dưới.

## Bước 1. Tạo `.env`

```bash
scripts/init-env.sh --sach "Công ty Cổ phần Ánh Dương"
```

Lệnh sinh mật khẩu ngẫu nhiên như bản demo và thêm vào `.env` ba dòng: `DEMO_DATA=false` (không nạp dữ liệu mẫu trong `app/sql/demo/`, không triển khai `app/processes/`), `KEYCLOAK_REALM_FILE=./platform/keycloak/realm-sach.json` (realm sạch chỉ có `quan.tri`) và `ORG_NAME` (tên in trên giấy). Ứng dụng không khởi động nếu thiếu `ORG_NAME`.

Đặt thêm `PUBLIC_URL` trong `.env` thành địa chỉ mà điện thoại tới được (ví dụ `http://192.168.1.10:8000`) **trước khi cấp giấy đầu tiên**: địa chỉ này được in trên giấy và nhúng trong mã QR, giấy đã cấp không đổi được. Mặc định `http://localhost:8000` chỉ quét được trên chính máy chủ. Tên không được chứa `"`, `$`, dấu huyền hay `\`.

## Bước 2. Bắt đầu từ ổ đĩa trống

Phải dựng trên volume trống. Keycloak chỉ nạp realm một lần, khi cơ sở dữ liệu của nó còn trống, và các dòng dữ liệu mẫu đã nạp không bị xóa khi đổi `DEMO_DATA`. Nếu trước đó bạn đã chạy bản demo trên cùng thư mục, chạy:

```bash
docker compose down -v
```

Lệnh này **xóa toàn bộ dữ liệu** của hệ thống đó (cơ sở dữ liệu, tệp đính kèm, sổ ghi văn bản, người dùng Keycloak). Đừng chạy nó trên hệ thống đang dùng thật.

## Bước 3. Khởi động

```bash
docker compose up -d
```

Lần đầu mất vài phút (dựng image, Keycloak và Flowable khởi động). Mở `http://localhost:8000`.

## Bước 4. Đăng nhập và đổi mật khẩu quản trị

Đăng nhập bằng `quan.tri` và mật khẩu `DEMO_USER_PASSWORD` trong `.env`. Đổi mật khẩu này: vào Keycloak (`http://localhost:8080`, tài khoản `admin`, mật khẩu `KEYCLOAK_ADMIN_PASSWORD` trong `.env`), chọn realm **dxos**, **Users**, `quan.tri`, thẻ **Credentials**, **Reset password**, tắt **Temporary**. Mật khẩu trong `.env` vẫn là mật khẩu mà các script (`deploy-process.sh`, `e2e-sach.sh`) dùng, nên đổi cả hai nơi nếu bạn còn chạy chúng.

## Bước 5. Thêm người và vai trò

Làm trong Keycloak, realm **dxos**. Đây cũng chính là việc `scripts/e2e-sach.sh` làm qua REST API.

1. **Realm roles**, **Create role**: một vai trò cho mỗi người đứng đầu đơn vị. Tên vai trò phải đúng bằng cột `nhom_truong` của đơn vị trong bước 6 (ví dụ `tp-hanh-chinh`).
2. **Users**, **Add user**: tên đăng nhập **phải đúng bằng** mã cán bộ `ma_cb` ở bước 6 (ví dụ `nv.minh`); điền Email, First name, Last name và bật **Email verified**, như script làm.
3. Thẻ **Credentials**, **Set password**, tắt **Temporary**.
4. Thẻ **Role mapping**, **Assign role**: gán `nhan-vien` cho mọi người được gửi đề nghị; gán thêm vai trò của đơn vị cho người đứng đầu.

Nền tảng không chặn người duyệt tự duyệt đề nghị của chính mình: người đứng đầu có vai trò `nhan-vien` gửi đề nghị thì chính họ thấy và duyệt được việc đó. Nếu tổ chức cần tách hai việc, hãy dùng tài khoản khác nhau hoặc không gán `nhan-vien` cho người duyệt.

## Bước 6. Nhập đơn vị, cán bộ và định mức

Dữ liệu nhập qua `scripts/import-csv.sh <view> <tệp.csv>`; dòng đầu là tên cột, dòng đã có khóa chính thì được cập nhật, nên chạy lại an toàn.

| View | Bảng đích | Cột |
|---|---|---|
| `ns_don_vi` | đơn vị | `ma_dv`, `ten`, `nhom_truong` (vai trò Keycloak của người đứng đầu; để trống thì Ban Giám đốc duyệt) |
| `ns_can_bo` | cán bộ | `ma_cb` (trùng tên đăng nhập), `ho_ten`, `don_vi` (`ma_dv`), `bo_mon`, `chuc_vu` |
| `vai_tro` | nhãn vai trò | `ma` (tên vai trò Keycloak, như `tp-hanh-chinh`), `ten`, `phong_ban`: giao diện hiện nhãn thay cho mã vai trò. Vai trò chưa có nhãn hiện nguyên mã |
| `tc_dinh_muc` | định mức năm | `don_vi`, `nam`, `han_muc`, `nguong_truong_phong` (chỉ quy trình dùng định mức, như `duyet-to-trinh`, mới cần) |

Ví dụ với dữ liệu mẫu của "Công ty Cổ phần Ánh Dương":

```bash
scripts/import-csv.sh ns_don_vi app/examples/de-nghi-chung/don-vi.csv
scripts/import-csv.sh ns_can_bo app/examples/de-nghi-chung/can-bo.csv
scripts/import-csv.sh vai_tro app/examples/de-nghi-chung/vai-tro.csv
```

Họ tên trong `ho_ten` là tên in trên giấy và trang kiểm chứng. Nhóm duyệt của đề nghị lấy từ đơn vị của người gửi. Người gửi không có trong `ns_can_bo` (ví dụ chính `quan.tri`) thì đề nghị đi thẳng tới Ban Giám đốc, người duyệt thấy lý do "Người gửi chưa có trong danh sách nhân sự", và phải ghi lý do duyệt ngoại lệ mới duyệt được. Giấy cấp cho người đó có hiệu lực nhưng trang kiểm chứng không hiện tên họ.

## Bước 7. Triển khai quy trình

Quy trình mẫu: đăng nhập `quan.tri`, trang **Quản lý quy trình**, chọn `de-nghi-chung.bpmn20.xml` và `de-nghi-chung.dieu-kien.dmn`, **Kiểm tra và triển khai**; hoặc

```bash
ADMIN_USER=quan.tri scripts/deploy-process.sh app/examples/de-nghi-chung/de-nghi-chung.bpmn20.xml app/examples/de-nghi-chung/de-nghi-chung.*.dmn
```

Quy trình mẫu khai `quanLyNhom` = `ban-giam-doc`, một vai trò `quan.tri` có. Quy trình của bạn: viết theo [Thêm một quy trình mới](them-quy-trinh.md) và nhớ khai `quanLyNhom` là một nhóm mà người tải lên thuộc về. Tệp đặt trong `app/processes/` chỉ được tự triển khai khi `DEMO_DATA` không phải `false`; ở chế độ này hãy tải lên bằng trang web hoặc lệnh trên.

## Bước 8. Kiểm tra

```bash
scripts/e2e-sach.sh
```

Script đọc `.env`; nếu bạn đặt `DEMO_DATA`, `KEYCLOAK_REALM_FILE` hay `ORG_NAME` bằng biến môi trường thay cho `.env`, hãy đặt cùng giá trị khi chạy script. Script từ chối chạy nếu container ứng dụng không có `DEMO_DATA=false`. Nó kiểm: không còn dữ liệu demo, nhập CSV, triển khai quy trình mẫu, tạo người dùng qua Keycloak, một đề nghị chạy tới khi cấp giấy, giấy PDF có tên đơn vị và `Mốc sổ ghi`, trang kiểm chứng công khai (`org_name`, `holder_name`, mốc sổ khớp và mốc bị đổi thì không xác minh được), và sổ nguyên vẹn. Nó tạo thêm người dùng `nv.minh`, `tp.hung`, `nv.lan`, `nv.hoa`, vai trò `tp-hanh-chinh` và dữ liệu mẫu ở trên: chạy trên hệ thống để thử, không chạy trên hệ thống đã có người dùng thật, và chạy lại được nhiều lần.

## Giới hạn hiện tại

- **Đăng nhập chỉ chạy ngay trên máy chủ.** Địa chỉ Keycloak là `localhost` ở bốn nơi: giao diện (`app/web/src/api.js:5`), `KC_HOSTNAME` trong `docker-compose.yml`, `TOKEN_ISSUER` trong `app/compose.yml` và `redirectUris` của realm; Keycloak chạy `start-dev` qua HTTP. Chạy nhiều máy cần HTTPS và một địa chỉ Keycloak thật, hướng dẫn này không bao quát. Quét mã QR bằng điện thoại thì dùng được, qua `PUBLIC_URL` trong `.env` (địa chỉ máy chủ mà điện thoại tới được).
- **Một tổ chức cho mỗi bản cài.** Một cơ sở dữ liệu, một sổ ghi, một `ORG_NAME`, một realm.
- **AI chỉ chạy khi quy trình khai báo tiêu chí.** Quy trình mẫu không có `screeningCriteria`, nên hệ thống không gọi AI. Muốn bật, thêm các `dataObject` `screening*` theo [hướng dẫn](them-quy-trinh.md#cách-viết-tiêu-chí-cho-ai). Không cần sửa mã.
- **Mẫu văn bản và nguồn dữ liệu của trường vẫn có mặt nhưng trống.** Mẫu `giay-xac-nhan` và `ban-hanh-de-cuong`, nguồn `students`, `hoc_phan`, `han_muc_giay` chỉ dành cho trường; ở đây bảng của chúng rỗng. Quy trình của bạn dùng `phieu-xac-nhan-chung` hoặc `phieu-phe-duyet`.
- **Hạn giá trị của giấy cố định theo mẫu** trong `api.document_expiry` (`app/sql/003_ledger.sql`): hồ sơ chung và phiếu phê duyệt có giá trị đến hết 31/12 của năm cấp. Đổi hạn nghĩa là sửa hàm SQL này.
- **Vượt định mức cần nhóm tên đúng là `ban-giam-doc`** (`app/sql/003_ledger.sql`): phiếu có số tiền vượt định mức còn lại chỉ được ghi sổ khi do nhóm này duyệt, phiếu do nhóm khác duyệt bị sổ từ chối. Quy trình dùng định mức (như `duyet-to-trinh`) vì thế chuyển cấp lên đúng nhóm này.
- **Quốc hiệu cố định.** Mọi giấy in dòng "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM" và "Độc lập - Tự do - Hạnh phúc" (`app/server/documents.js`). Tổ chức không dùng mẫu này cần sửa mã.
- **Tiêu đề giấy cố định theo mẫu.** "PHIẾU XÁC NHẬN KẾT QUẢ XỬ LÝ" của `phieu-xac-nhan-chung` nằm trong `TITLES` của `app/server/documents.js`, BPMN không đổi được; tiêu đề hay bố cục mới cần sửa mã.
- **Vết duyệt in tên đăng nhập và mã nhóm**, ví dụ `Duyệt · tp.hung (tp-hanh-chinh)`, không phải họ tên hay nhãn vai trò.
- **`documentTemplate` = `giay-xac-nhan` qua được bộ kiểm tra nhưng lỗi lúc cấp.** Mẫu này đòi người gửi là sinh viên (`app/server/issuing.js`, tìm trong `students`), nên với nhân viên người duyệt nhận "Lỗi hệ thống khi cấp văn bản, vui lòng duyệt lại". Dùng `phieu-xac-nhan-chung` hoặc `phieu-phe-duyet`.
- **Mã đơn vị trong "Dữ liệu liên thông".** Nhãn của cột `don_vi` và `nhom_truong_don_vi` (`app/sql/004_lien_thong.sql`) là của trường demo. Kiểm trên hệ thống chạy với dữ liệu mẫu của hướng dẫn này, người duyệt thấy: Đơn vị = `hanh-chinh` (nguyên mã, không có nhãn); Nhóm duyệt của đơn vị = `tp-hanh-chinh` (nguyên mã) với đơn vị có trưởng, và "Ban Giám đốc" với đơn vị không có trưởng (nhãn của `ban-giam-doc`). Muốn hiện tên đơn vị hay nhóm của bạn phải sửa `gia_tri` trong `api.nguon_du_lieu`; điều đó cần sửa SQL.

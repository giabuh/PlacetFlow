<!-- SPDX-License-Identifier: Apache-2.0 -->
# Dùng cho một tổ chức khác

Hướng dẫn cho đơn vị muốn chạy bản riêng của PlacetFlow với dữ liệu và quy trình của mình, không phải bản demo của trường. Các lệnh dưới đây được kiểm bằng `scripts/e2e-sach.sh` trên một hệ thống mới dựng.

## Bạn nhận được gì, không nhận được gì

Nhận được: nền tảng trống (không sinh viên, không cán bộ mẫu, không quy trình nào được triển khai sẵn), một tài khoản quản trị `quan.tri` có bốn vai trò `nhan-vien`, `ban-giam-doc`, `quan-tri-quy-trinh`, `quan-tri-he-thong`, tên đơn vị của bạn in trên giấy và trang kiểm chứng, sổ ghi văn bản có chuỗi băm và mốc sổ, và một quy trình mẫu trung tính "Đề nghị chung" ([`app/examples/de-nghi-chung/`](../../app/examples/de-nghi-chung/)). Bản mới có đúng 4 vai trò, 2 nguồn dữ liệu (can_bo, dinh_muc_con_lai) và 2 mẫu văn bản (phieu-xac-nhan-chung, phieu-phe-duyet).

Không nhận được: dữ liệu nhân sự và định mức của bạn (bạn nhập), tài khoản đăng nhập của nhân viên (bạn tạo ở màn hình **Người dùng** hoặc trong Keycloak), quy trình riêng (bạn viết theo [Thêm một quy trình mới](ADD_A_PROCESS.md)), và triển khai lên Internet (xem [Giới hạn hiện tại](#giới-hạn-hiện-tại)). Chế độ mặc định của kho mã vẫn là bản demo của trường; chế độ trong hướng dẫn này chỉ bật khi bạn làm theo các bước dưới.

## Bước 1. Tạo `.env`

```bash
scripts/init-env.sh --sach "Công ty Cổ phần Ánh Dương"
```

Lệnh sinh mật khẩu ngẫu nhiên như bản demo và thêm vào `.env` ba dòng: `DEMO_DATA=false` (không nạp dữ liệu mẫu trong `app/sql/demo/`, không triển khai `app/processes/`), `KEYCLOAK_REALM_FILE=./platform/keycloak/realm-sach.json` (realm sạch chỉ có `quan.tri`) và `ORG_NAME` (tên in trên giấy). Ứng dụng không khởi động nếu thiếu `ORG_NAME`.

Đặt thêm `PUBLIC_URL` trong `.env` thành địa chỉ mà điện thoại tới được (ví dụ `http://192.168.1.10:9080`) **trước khi cấp giấy đầu tiên**: địa chỉ này là điểm vào chung của hệ thống, issuer của token Keycloak, và địa chỉ được in trên giấy cùng mã QR (giấy đã cấp không đổi được). Mặc định `http://localhost:9080` chỉ quét được trên chính máy chủ. Tên không được chứa `"`, `$`, dấu huyền hay `\`.

## Bước 2. Bắt đầu từ ổ đĩa trống

Phải dựng trên volume trống. Keycloak chỉ nạp realm một lần, khi cơ sở dữ liệu của nó còn trống, và các dòng dữ liệu mẫu đã nạp không bị xóa khi đổi `DEMO_DATA`. Nếu trước đó bạn đã chạy bản demo trên cùng thư mục, chạy:

```bash
docker compose down -v
```

Lệnh này **xóa toàn bộ dữ liệu** của hệ thống đó (cơ sở dữ liệu, tệp đính kèm, sổ ghi văn bản, người dùng Keycloak). Đừng chạy nó trên hệ thống đang dùng thật.

## Bước 3. Khởi động

Chạy thật cho người dùng thì thêm vào `.env` dòng `KEYCLOAK_MODE=start` (Keycloak chạy chế độ production thay cho `start-dev` của bản demo) trước lần khởi động đầu tiên. Ở chế độ này Keycloak vẫn nói HTTP bên trong; HTTPS do proxy ngược của đơn vị đặt trước cổng `9080` đảm nhận (mục **HTTPS qua proxy ngược** ngay dưới), và `PUBLIC_URL` là địa chỉ `https://` của proxy đó. `scripts/doctor.sh` cảnh báo khi chế độ và `PUBLIC_URL` không khớp nhau. Bỏ trống thì giữ `start-dev` như bản demo.

```bash
scripts/up.sh
```

Lệnh kiểm máy, dựng image, chờ mọi dịch vụ chạy rồi chạy các bước cài Keycloak còn lại (quyền cho plugin, Chat nếu bật). Lần đầu mất vài phút. Mở địa chỉ `PUBLIC_URL` (mặc định `http://localhost:9080`).

### HTTPS qua proxy ngược

TLS kết thúc ở một proxy ngược trên máy chủ, proxy chuyển tiếp vào cổng `9080`. Proxy phải giữ nguyên `Host` và gửi `X-Forwarded-Proto: https` cùng `X-Forwarded-Port` là cổng công khai (cổng giữ hai giá trị này cho Keycloak, để địa chỉ token và cookie là https). `PUBLIC_URL` phải là địa chỉ https: Keycloak ở `KEYCLOAK_MODE=start` lấy địa chỉ công khai từ đây và từ chối đăng nhập từ IP ngoài với lỗi "HTTPS required" khi nó là http. Ví dụ Caddy (`/etc/caddy/Caddyfile`, tên miền đã trỏ về máy chủ, cổng 80 và 443 mở; Caddy tự xin chứng chỉ, tự đặt `X-Forwarded-Proto`, giữ `Host` và chuyển tiếp WebSocket cho Chat):

```
pf.example.vn {
	reverse_proxy 127.0.0.1:9080 {
		header_up X-Forwarded-Port 443  # cổng công khai; đổi nếu không dùng 443
	}
}
```

Trong `.env`, trước lần khởi động đầu tiên: `PUBLIC_URL=https://pf.example.vn` (không có `/` ở cuối) và `KEYCLOAK_MODE=start`. Proxy khác (nginx...) cần làm đúng những việc trên, thêm `client_max_body_size 10m` và chuyển tiếp WebSocket. Chặn cổng `9080` từ bên ngoài ở tường lửa mạng (Docker mở cổng vượt qua `ufw`), để người dùng chỉ vào qua proxy.

## Bước 4. Đăng nhập và đổi mật khẩu quản trị

Đăng nhập bằng `quan.tri` và mật khẩu `QUAN_TRI_PASSWORD` trong `.env` (`init-env.sh` sinh riêng cho `.env` mới; `.env` tạo trước khi có dòng này thì vẫn là `DEMO_USER_PASSWORD`). Sau lần đăng nhập đầu tiên, đổi mật khẩu này: vào trang quản trị Keycloak (`http://127.0.0.1:8081/auth/admin`, hoặc địa chỉ trong `KC_ADMIN_URL` nếu đã đổi cổng; chỉ mở được trên chính máy chủ; tài khoản `admin`, mật khẩu `KEYCLOAK_ADMIN_PASSWORD` trong `.env`), chọn realm **placetflow**, **Users**, `quan.tri`, thẻ **Credentials**, **Reset password**, tắt **Temporary**. Rồi ghi mật khẩu mới vào dòng `QUAN_TRI_PASSWORD` của `.env`: các script đăng nhập bằng `quan.tri` (`deploy-process.sh`, `cai-goi.sh`, `e2e-sach.sh`, `smoke.sh`) đọc dòng này, nên chỉ đổi một nơi thì chúng không đăng nhập được. Các tài khoản khác không bị ảnh hưởng.

## Bước 5. Thêm đơn vị, người và vai trò trên màn hình

Đăng nhập bằng `quan.tri` (vai trò `quan-tri-he-thong`). Menu có ba trang; không cần vào Keycloak.

Làm theo thứ tự **Đơn vị → Vai trò → Người dùng → Quy trình**: vai trò duyệt do trang Đơn vị tạo, người dùng chọn đơn vị và vai trò đã có, và khung vẽ quy trình chỉ chọn được những vai trò và đơn vị đã tồn tại. Thứ tự này khớp với thẻ **Tổ chức đã sẵn sàng chưa?** ở bước 7.

1. **Đơn vị**, **Thêm đơn vị**: nhập tên (mã tự sinh từ tên, hoặc tự đặt một mã gồm chữ thường, số và dấu gạch nối; mã không đổi được sau khi tạo). Ô **Người duyệt** nhận 0 đến 10 người: tìm theo tên hoặc email rồi bấm chọn. Chọn người nào thì họ được gán một vai trò duyệt của đơn vị (hệ thống tự tạo, ví dụ `truong-hanh-chinh`, nhãn "Trưởng Phòng Hành chính"); để trống thì Ban Giám đốc duyệt. Muốn đổi người duyệt, mở **Sửa** và chọn lại. Bỏ trống hết người duyệt bị từ chối khi còn việc đang chờ họ; xử lý xong hoặc chọn người mới trước.
2. **Vai trò**: đặt tên hiển thị cho vai trò (giao diện hiện nhãn thay cho mã), thêm vai trò dùng riêng cho tổ chức (ví dụ "Kế toán" cho quy trình của bạn), và xem mỗi vai trò có bao nhiêu người giữ. Vai trò của đơn vị đổi tên ở trang Đơn vị. Gán người vào một vai trò thường: mở **Sửa** ở trang Người dùng.
3. **Người dùng**, **Thêm người dùng**: điền tên đăng nhập (tên này **phải đúng bằng** mã cán bộ `ma_cb`), họ tên, email, chọn `nhan-vien` cho mọi người được gửi đề nghị, chọn **đơn vị** và **chức vụ** nếu họ thuộc một đơn vị. Chọn đơn vị thì hệ thống tự ghi hồ sơ cán bộ, nên không cần nhập CSV cho những người này. Vai trò duyệt của đơn vị chỉ gán ở trang **Đơn vị**, ô vai trò đó trên trang Người dùng bị khóa. Nút **Đặt mật khẩu tạm** cho người dùng một mật khẩu để đăng nhập lần đầu; họ phải đổi ngay.

Thay đổi vai trò có hiệu lực với người dùng khi mã truy cập của họ được cấp lại, tối đa khoảng 5 phút; người đang đăng nhập có thể đăng nhập lại để thấy ngay.

Nền tảng không chặn người duyệt tự duyệt đề nghị của chính mình: người đứng đầu có vai trò `nhan-vien` gửi đề nghị thì chính họ thấy và duyệt được việc đó. Nếu tổ chức cần tách hai việc, hãy dùng tài khoản khác nhau hoặc không gán `nhan-vien` cho người duyệt.

Màn hình **Đơn vị** và **Vai trò** cần tài khoản dịch vụ `placetflow-users` có quyền `manage-realm` (để tạo vai trò). Bản mới có sẵn; bản cài cũ chạy một lần:

```bash
docker compose up -d keycloak
set -a; . ./.env; set +a
KC=/opt/keycloak/bin/kcadm.sh
docker compose exec -T keycloak $KC config credentials --server http://127.0.0.1:8080/auth --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
docker compose exec -T keycloak $KC add-roles -r placetflow --uusername service-account-placetflow-users --cclientid realm-management --rolename manage-realm
docker compose up -d --build --wait app
docker compose restart gateway
```

Cách làm trực tiếp trong Keycloak (realm **placetflow**, mục **Users** và **Realm roles**) vẫn dùng được; `scripts/e2e-sach.sh` chỉ dùng nó để đặt mật khẩu cố định cho các tài khoản kiểm thử.

## Bước 6. Nhập hàng loạt từ CSV (tùy chọn)

Khi đã có sẵn danh sách lớn, nhập CSV nhanh hơn gõ từng người. Dữ liệu nhập qua `scripts/import-csv.sh <view> <tệp.csv>`; dòng đầu là tên cột, dòng đã có khóa chính thì được cập nhật, nên chạy lại an toàn. Tài khoản đăng nhập vẫn tạo ở trang **Người dùng** hoặc trong Keycloak: CSV chỉ ghi dữ liệu nhân sự.

| View | Bảng đích | Cột |
|---|---|---|
| `ns_don_vi` | đơn vị | `ma_dv`, `ten`, `nhom_truong` (vai trò Keycloak của người đứng đầu; để trống thì Ban Giám đốc duyệt). Trang Đơn vị đọc cả đơn vị nhập từ CSV; vai trò hệ thống hoặc dùng chung hiện là "Cố định" |
| `ns_can_bo` | cán bộ | `ma_cb` (trùng tên đăng nhập), `ho_ten`, `don_vi` (`ma_dv`), `bo_mon`, `chuc_vu` |
| `vai_tro` | nhãn vai trò | `ma` (tên vai trò Keycloak), `ten`, `phong_ban`: giao diện hiện nhãn thay cho mã vai trò. Vai trò chưa có nhãn hiện nguyên mã (trang Vai trò đặt được nhãn) |
| `tc_dinh_muc` | định mức năm | `don_vi`, `nam`, `han_muc`, `nguong_truong_phong` (chỉ quy trình dùng định mức, như `duyet-to-trinh`, mới cần) |
| `tc_so_chi_cu` | sổ chi cũ | `ma`, `ngay`, `don_vi`, `nguoi_gui`, `quy_trinh`, `loai_chi`, `nha_cung_cap`, `so_tien`, `ket_qua` (`duyet`, `tu-choi` hoặc `bo-sung`), `ly_do`, `nguoi_duyet`; dòng `duyet` của năm hiện tại được trừ vào định mức |

Ví dụ với dữ liệu mẫu của "Công ty Cổ phần Ánh Dương":

```bash
scripts/import-csv.sh ns_don_vi app/examples/de-nghi-chung/don-vi.csv
scripts/import-csv.sh ns_can_bo app/examples/de-nghi-chung/can-bo.csv
scripts/import-csv.sh vai_tro app/examples/de-nghi-chung/vai-tro.csv
```

Họ tên trong `ho_ten` là tên in trên giấy và trang kiểm chứng. Nhóm duyệt của đề nghị lấy từ đơn vị của người gửi. Người gửi không có trong `ns_can_bo` (ví dụ chính `quan.tri`) thì đề nghị đi thẳng tới Ban Giám đốc, người duyệt thấy lý do "Người gửi chưa có trong danh sách nhân sự", và phải ghi lý do duyệt ngoại lệ mới duyệt được. Giấy cấp cho người đó có hiệu lực nhưng trang kiểm chứng không hiện tên họ.

## Bước 7. Triển khai quy trình

Quy trình mẫu: đăng nhập `quan.tri`, trang **Quản lý quy trình**, chọn `de-nghi-chung.bpmn20.xml` và `de-nghi-chung.dieu-kien.dmn`, **Xem trước**, đọc 6 bước, rồi **Triển khai**; hoặc

```bash
ADMIN_USER=quan.tri scripts/deploy-process.sh app/examples/de-nghi-chung/de-nghi-chung.bpmn20.xml app/examples/de-nghi-chung/de-nghi-chung.*.dmn
```

Quy trình mẫu khai `quanLyNhom` = `ban-giam-doc`, một vai trò `quan.tri` có. Quy trình của bạn: viết theo [Thêm một quy trình mới](ADD_A_PROCESS.md) và nhớ khai `quanLyNhom` là một nhóm mà người tải lên thuộc về. Tệp đặt trong `app/processes/` chỉ được tự triển khai khi `DEMO_DATA` không phải `false`; ở chế độ này hãy tải lên bằng trang web hoặc lệnh trên. Quy trình vẽ trên khung vẽ chỉ chọn được vai trò có một dòng `vai_tro` (khối Duyệt và khối Nhập thông tin): vai trò tạo thẳng trong Keycloak mà chưa có dòng này sẽ không được đề xuất; đặt tên cho nó ở trang **Vai trò**. Vai trò tạo ở trang Vai trò hoặc Đơn vị đã có dòng này.

Trước khi vẽ quy trình, mở **Quản lý quy trình** → **Tạo quy trình**: khung vẽ trống hiện thẻ **Tổ chức đã sẵn sàng chưa?** với các dòng ✓ và ⚠: có đơn vị chưa, mỗi đơn vị có trưởng chưa, mọi người dùng thuộc một đơn vị chưa, mọi vai trò có người giữ chưa (vai trò chưa ai giữ thì không ai nhận được việc). Dòng ⚠ dẫn tới trang **Đơn vị**, **Vai trò** hoặc **Người dùng** nếu bạn giữ `quan-tri-he-thong`; người khác thấy "Nhờ quản trị hệ thống". Thẻ cũng ghi quy trình mới sẽ do nhóm nào của bạn quản lý. Dữ liệu của thẻ không chứa tên đăng nhập của ai.

## Bước 8. Kiểm tra

```bash
scripts/e2e-sach.sh
```

Script đọc `.env`; nếu bạn đặt `DEMO_DATA`, `KEYCLOAK_REALM_FILE` hay `ORG_NAME` bằng biến môi trường thay cho `.env`, hãy đặt cùng giá trị khi chạy script. Script từ chối chạy nếu container ứng dụng không có `DEMO_DATA=false`. Nó kiểm: không còn dữ liệu demo, dựng đơn vị và người của ví dụ qua các màn hình (API của ứng dụng) rồi nhập CSV một lần, triển khai quy trình mẫu, đổi người duyệt khi còn đề nghị chờ, tạo vai trò riêng, hàng rào của cổng cho tài khoản `placetflow-users`, một đề nghị chạy tới khi cấp giấy, giấy PDF có tên đơn vị và `Mốc sổ ghi`, trang kiểm chứng công khai (`org_name`, `holder_name`, mốc sổ khớp và mốc bị đổi thì không xác minh được), và sổ nguyên vẹn, không còn từ ngữ của trường ở API, trang tĩnh, bundle, giấy và trang đăng nhập, và một lần đổi tên chỉ tới giấy mới. Nó tạo thêm người dùng `nv.minh`, `tp.hung`, `nv.lan`, `nv.hoa`, vai trò duyệt của đơn vị (`truong-hanh-chinh`, hoặc `tp-hanh-chinh` trên bản đã chạy bằng CSV) và dữ liệu mẫu ở trên: chạy trên hệ thống để thử, không chạy trên hệ thống đã có người dùng thật, và chạy lại được nhiều lần.

## Đổi tên và từ ngữ

Đăng nhập bằng tài khoản có vai trò `ban-giam-doc`, mở **Quản trị › Cài đặt**. Giữ `ORG_NAME` trong `.env`, vì ứng dụng cần nó khi khởi động, và đổi tên ở màn hình này. Đừng sửa `ORG_NAME` sau khi đã cấp giấy đầu tiên.

## Thêm nguồn dữ liệu của riêng bạn

Một nguồn là một tệp SQL trong `app/sql/to-chuc/`, thư mục được git bỏ qua và được nạp sau cùng, trên mọi bản cài. Ví dụ `app/sql/to-chuc/100_kho.sql`:

```sql
-- SPDX-License-Identifier: Apache-2.0
CREATE OR REPLACE VIEW api.kho AS
SELECT ma_hang, ten_hang, coalesce(so_luong, 0) AS so_luong FROM kho_hang.ton_kho;

-- Cột đầu tiên (thu_tu 1) phải là cột khóa: biểu mẫu tra dòng theo cột này.
INSERT INTO api.nguon_du_lieu (view, nhan, phong_ban, ca_nhan, cot_nhom_duyet, cot) VALUES ('kho', 'Tồn kho', 'Kho vận', false, '{}', '{
  "ma_hang": {"nhan": "Mã hàng", "kieu": "text", "thu_tu": 1},
  "ten_hang": {"nhan": "Tên hàng", "kieu": "text", "thu_tu": 2},
  "so_luong": {"nhan": "Số lượng", "kieu": "number", "thu_tu": 3}}')
ON CONFLICT (view) DO UPDATE SET nhan = excluded.nhan, phong_ban = excluded.phong_ban, ca_nhan = excluded.ca_nhan,
  cot_nhom_duyet = excluded.cot_nhom_duyet, cot = excluded.cot;

-- Bắt buộc: schema api mặc định cấp mọi quyền cho app_user trên thứ tạo trong đó, và một view chạy với quyền của chủ nó,
-- nên thiếu dòng này thì người dùng cuối đọc được dữ liệu qua PostgREST.
REVOKE ALL ON api.kho FROM app_user, anon;
GRANT SELECT ON api.kho TO app_service;
NOTIFY pgrst, 'reload schema';
```

`ca_nhan` cho biết nguồn chứa dữ liệu của từng người (mặc định `true`, phía an toàn); `cot_nhom_duyet` liệt kê các cột chứa tên nhóm duyệt (mặc định `{}`). Chạy `docker compose up -d` để nạp. View không được trả `NULL`, vì Flowable không có kiểu biến null: dùng `coalesce`. Một tệp lỗi sẽ dừng `app-migrate` và ứng dụng không khởi động.

## Bản sạch đang chạy từ trước

`can_bo` và `dinh_muc_con_lai` tự chuyển sang nhãn trung tính khi nâng cấp, trừ nhãn bạn đã đổi. Ba nguồn và tám vai trò của trường vẫn nằm lại, vì SQL không biết quy trình đã triển khai có còn dùng chúng không. Nếu chắc chắn không dùng, xóa một lần:

```bash
docker compose exec -T postgres psql -U postgres <<'SQL'
DELETE FROM api.nguon_du_lieu WHERE view IN ('students', 'han_muc_giay', 'hoc_phan');
DELETE FROM api.vai_tro WHERE ma IN ('sinh-vien', 'ctsv', 'giang-vien', 'phong-dao-tao', 'tbm-cntt', 'tbm-qtkd', 'tp-hcth', 'tp-qtvt');
SQL
```

## Trang đăng nhập tiếng Việt

Bản mới có sẵn. Bản đang chạy từ trước: Keycloak chỉ nạp realm một lần, nên chạy một lần:

```bash
docker compose up -d keycloak
set -a; . ./.env; set +a
KC=/opt/keycloak/bin/kcadm.sh
docker compose exec -T keycloak $KC config credentials --server http://127.0.0.1:8080/auth --realm master --user admin --password "$KEYCLOAK_ADMIN_PASSWORD"
docker compose exec -T keycloak $KC update realms/placetflow -s loginTheme=placetflow -s internationalizationEnabled=true -s defaultLocale=vi -s 'supportedLocales=["vi"]'
```

Kiểm tra: lệnh dưới in ra một số từ 1 trở lên. Địa chỉ cần tham số PKCE, thiếu thì Keycloak trả trang lỗi.

```bash
curl -s 'http://localhost:9080/auth/realms/placetflow/protocol/openid-connect/auth?client_id=placetflow-web&response_type=code&scope=openid&redirect_uri=http://localhost:9080/&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256' | grep -c 'Đăng nhập'
```

## Bật HTTPS

Các tính năng này chỉ chạy ở ngữ cảnh an toàn (HTTPS, hoặc `localhost`): xem trước camera khi quét mã, lấy vị trí, và đăng ký hay dùng passkey. Chọn ảnh hoặc chụp ảnh bằng "Chụp ảnh" / "Chọn ảnh" không cần HTTPS. Địa chỉ `http://<IP-LAN>:9080` không phải ngữ cảnh an toàn, và passkey không gắn được vào địa chỉ IP.

Hệ thống không kèm dịch vụ TLS. Đặt một proxy ngược có TLS trước cổng APISIX, ví dụ Caddy (tệp này nằm ngoài kho mã, chỉ là ví dụ):

```
<tên-máy> {
	reverse_proxy 127.0.0.1:9080
}
```

Rồi:

1. Đặt `PUBLIC_URL=https://<tên-máy>` trong `.env` và thêm `https://<tên-máy>/*` vào `redirectUris`, `https://<tên-máy>` vào `webOrigins` của client `placetflow-web` (như ở [Giới hạn hiện tại](#giới-hạn-hiện-tại)). `KC_PROXY_HEADERS=xforwarded` đã được đặt sẵn nên Keycloak tin tiêu đề của proxy.
2. Trong mạng nội bộ: dùng một tên máy (DNS của router hoặc tệp hosts), kèm chứng chỉ mà mọi thiết bị đều tin (chứng chỉ công khai, hoặc CA nội bộ cài vào từng thiết bị). Chứng chỉ tự ký chưa được tin khiến trình duyệt vẫn không cho định vị hay passkey.
3. Chọn tên máy cẩn thận ngay từ đầu: passkey gắn với tên máy, đổi tên sau này làm mất các passkey đã đăng ký.

Một profile compose `https` chưa có: xem [Giới hạn thiết bị và passkey](../LIMITATIONS.md#thiết-bị-và-passkey).

## Giới hạn hiện tại

- **Phần mô tả đưa cho trợ lý gợi ý quy trình đi tới mô hình đã cấu hình.** Mô tả và nhãn trong danh mục được gửi tới Ollama của bạn, tới Anthropic nếu đặt `LLM_PROVIDER=anthropic`, tới nhà cung cấp ở `OPENAI_BASE_URL` nếu đặt `LLM_PROVIDER=openai` (hoặc `LLM_FALLBACK=anthropic` cùng khóa API: chỉ những lượt model tại chỗ lỗi, có nhãn **Dùng AI ngoài**). Không gửi dòng dữ liệu nào, nhưng đừng đưa thông tin cá nhân hay bí mật vào mô tả. Model tại chỗ `qwen3:4b-instruct` (mặc định) chưa được đo cho trợ lý này; xem [Mô hình AI và kết quả đo](../AI_EVALUATION.md#trợ-lý-gợi-ý-quy-trình).
- **Vượt định mức cần vai trò `ban-giam-doc`** với mọi quy trình ghi sổ ngân sách, dù tổ chức đặt nhãn khác cho vai trò đó.
- **Mặc định đăng nhập từ máy chủ; mạng LAN cần đặt `PUBLIC_URL`, Internet cần HTTPS.** Giao diện gọi `${location.origin}/auth`, còn issuer của token và `frontendUrl` của realm `placetflow` theo biến `PUBLIC_URL` (`${PUBLIC_URL}/auth`). Quét mã QR hoặc đăng nhập từ máy khác trong mạng LAN dùng được khi đặt `PUBLIC_URL=http://<IP-LAN>:9080` trong `.env` và thêm `http://<IP-LAN>:9080/*` vào `redirectUris` cùng `http://<IP-LAN>:9080` vào `webOrigins` của client `placetflow-web`. Đưa lên Internet cần tên miền công khai, proxy HTTPS trước cổng `9080` và `KEYCLOAK_MODE=start` (bước 3, mục **HTTPS qua proxy ngược**).
- **Một tổ chức cho mỗi bản cài.** Một cơ sở dữ liệu, một sổ ghi, một tên tổ chức, một realm.
- **AI chỉ chạy khi quy trình khai báo tiêu chí.** Quy trình mẫu không có `screeningCriteria`, nên hệ thống không gọi AI. Muốn bật, thêm các `dataObject` `screening*` theo [hướng dẫn](ADD_A_PROCESS.md#cách-viết-tiêu-chí-cho-ai). Không cần sửa mã.
- **Hạn giá trị của giấy cố định theo mẫu** trong `api.document_expiry` (`app/sql/003_ledger.sql`): hồ sơ chung và phiếu phê duyệt có giá trị đến hết 31/12 của năm cấp. Đổi hạn nghĩa là sửa hàm SQL này.
- **Vượt định mức cần nhóm tên đúng là `ban-giam-doc`** (`app/sql/003_ledger.sql`): phiếu có số tiền vượt định mức còn lại chỉ được ghi sổ khi do nhóm này duyệt, phiếu do nhóm khác duyệt bị sổ từ chối. Quy trình dùng định mức (như `duyet-to-trinh`) vì thế chuyển cấp lên đúng nhóm này.
- **Tiêu đề giấy cố định theo mẫu.** "PHIẾU XÁC NHẬN KẾT QUẢ XỬ LÝ" của `phieu-xac-nhan-chung` nằm trong `TITLES` của `app/server/documents/documents.ts`, BPMN không đổi được; tiêu đề hay bố cục mới cần sửa mã.
- **Vết duyệt in tên đăng nhập và mã nhóm**, ví dụ `Duyệt · tp.hung (tp-hanh-chinh)`, không phải họ tên hay nhãn vai trò.

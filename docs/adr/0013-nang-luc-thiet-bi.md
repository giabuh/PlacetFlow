<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0013: Năng lực thiết bị và duyệt bằng passkey

Trạng thái: chấp nhận. Bổ sung cho ADR [0012](0012-plugin-ngoai-loi.md): thiết bị chạy trong trình duyệt là việc của lõi, thiết bị ở văn phòng vẫn là plugin.

## Bối cảnh

Một bước xử lý đôi khi cần bằng chứng từ chính thiết bị trong tay người dùng: ảnh hiện trường hoặc hóa đơn, nét ký tay, nơi họ đang đứng, mã quét được, hoặc "đúng người này đã duyệt" (vân tay, Face ID). Trình duyệt làm được tất cả mà không cần plugin, và không việc nào được làm yếu những gì lõi cam kết: gói quy trình luôn qua `validatePackage`, Flowable chỉ BFF được gọi, hộp đen chỉ niêm phong quyết định của người, AI không vẽ khối mới.

## Quyết định

| Quyết định | Lý do |
|---|---|
| Lõi có bốn kiểu mục thiết bị cố định: `photo`, `signature`, `location`, `scan`; không phải plugin | Chúng chạy trong trình duyệt của người dùng, mà ADR 0012 cấm mã ngoài trong giao diện chính; bốn kiểu này phủ bộ mục của các ứng dụng thu thập số liệu hiện trường (ODK, KoboToolbox: ảnh, chữ ký, tọa độ, mã vạch) |
| BPMN giữ `type="string"`; loại thiết bị nằm trong một `dataObject` của quy trình tên `deviceFields` (`{"<mã mục>":"<loại>"}`) | Flowable từ chối kiểu biểu mẫu lạ lúc triển khai; cùng cách với `fieldMeanings` và `plugin_<id>` |
| Ảnh được nén lại thành JPEG ngay trong trình duyệt trước khi tải lên | Xóa EXIF (tọa độ, số máy), sửa chiều ảnh, đổi HEIC của iPhone thành JPEG, giới hạn dung lượng; máy chủ vẫn chỉ nhận PDF, PNG, JPEG, TXT |
| Vân tay / Face ID là xác thực lại bằng passkey (WebAuthn) qua Keycloak, theo từng bước duyệt (`confirm: "passkey"`, `dataObject` `passkeySteps`) | Sinh trắc học không rời thiết bị (thiết bị chỉ ký một thách thức); Keycloak đã là nơi đăng nhập và ghi kết quả vào token (`acr`, `auth_time`) mà BFF đã kiểm |
| BFF ép xác thực lại, không phải giao diện web | Giao diện web vượt được; token do Keycloak ký thì không |
| Bằng chứng được niêm phong trong hộp đen: mức xác thực và thời điểm, mã băm của tệp, vị trí | Mỗi quyết định có căn cứ; niêm phong là mã băm của JSON đã lưu nên hàng cũ vẫn kiểm đúng |
| Bước passkey luôn niêm phong, kể cả ở quy trình không có tiền | Nếu không, bằng chứng của lần xác thực sẽ mất |
| Không lưu dữ liệu sinh trắc thô, số máy hay ảnh trong niêm phong (chỉ mã băm) | Giảm thiểu dữ liệu cá nhân: sinh trắc học và vị trí là dữ liệu cá nhân nhạy cảm (xem Nguồn) |
| Máy ở văn phòng (đầu đọc vân tay USB, máy chấm công, cân) vẫn là plugin (ADR 0012) | Chúng cần phần mềm trên máy có thiết bị; plugin đã chạy ngoài lõi |
| HTTPS là một mục trong hướng dẫn triển khai, chưa có dịch vụ trong compose | Camera, định vị và passkey cần ngữ cảnh an toàn; `http://<IP-LAN>` không phải; chưa kiểm được dịch vụ TLS ở đây |

Các luật khác của ADR này:

- Mục thiết bị chỉ ở biểu mẫu bắt đầu, bước người gửi sửa lại và bước nhân viên ("Nhập thông tin"), không ở bước duyệt. Giá trị đi qua BFF và được kiểm lại ở đó (dạng, khoảng, khóa tệp có thật), vì trình duyệt gửi gì cũng được.
- Giá trị thiết bị không bao giờ tới model ngôn ngữ, webhook, ô `reads` của plugin hay văn bản đã cấp (AI sàng lọc không chọn được mục thiết bị, ngữ cảnh trợ lý bỏ chúng, bộ kiểm tra khung vẽ chặn). Chúng chỉ hiện trong giao diện cho người mở được hồ sơ, và là mã băm hoặc giá trị trong niêm phong.
- Một lần chạm passkey chỉ quyết định một lần: BFF giữ trong bộ nhớ tập `(id người dùng, sid, auth_time)` đã dùng trong 10 phút; lượt chạm được trả lại khi ghi quyết định sang Flowable lỗi, nên thử lại không cần chạm lần nữa. Cửa sổ hợp lệ của token là 300 giây; giao diện xin lại khi token quá 240 giây.
- Bằng chứng này không phải chữ ký số. Giao diện và tài liệu gọi nét ký tay và xác nhận bằng passkey là "bằng chứng xác nhận".

## Phương án đã cân nhắc

- **Làm mỗi kiểu thiết bị thành một plugin:** plugin chạy ngoài trình duyệt và không có giao diện trong màn hình chính; sai chỗ cho việc chụp ảnh hay lấy vị trí.
- **Cho giao diện web tự báo "đã xác thực passkey":** vượt được; chỉ token có chữ ký của Keycloak đáng tin.
- **Dùng mã OTP hoặc mật khẩu nhập lại làm bước thêm:** không gắn được với thiết bị của người đó, và dễ lộ hơn passkey.
- **Gắn mã băm sinh trắc vào hộp đen:** không cần thiết và thêm dữ liệu nhạy cảm; thiết bị đã làm việc xác minh.
- **Chữ ký số (USB token, ký từ xa):** để sau; cần nhà cung cấp chứng thư số.

## Giấy phép

Không thêm phụ thuộc mới. Chụp ảnh, định vị, quét mã và WebAuthn dùng giao diện có sẵn của trình duyệt; passkey dùng Keycloak đã có.

## Hệ quả

Giữ nguyên:
- `validatePackage` vẫn là cổng duy nhất của gói; plugin không gửi BPMN. Hộp đen chỉ niêm phong quyết định của người; hàng cũ kiểm như trước. AI không vẽ mục thiết bị hay bước passkey (AI sửa một sơ đồ thì giữ nguyên chúng).

Thay đổi:
- Hai `dataObject` cố định mới `deviceFields` và `passkeySteps`; thuộc tính `confirm` của khối duyệt.
- `POST /api/files` kiểm byte đầu của JPEG và PNG; `GET /api/me/passkey` mới; lỗi `401` mã `CAN_XAC_THUC_PASSKEY` ở bước passkey (xem [API_REFERENCE.md](../API_REFERENCE.md)).
- Luồng đăng nhập Keycloak `placetflow-buoc-them` thay luồng `browser`; `scripts/setup-passkey.sh` tạo nó, `--undo` gắn lại luồng cũ ([CONFIGURATION.md](../guides/CONFIGURATION.md#xác-thực-bằng-passkey-vân-tay--face-id)).
- Cổng `/identity` cho `placetflow-users` đọc thêm đúng một đường: `GET /users/<uuid>/credentials`. Đây là việc đọc, nhưng danh sách thông tin xác thực của một người có dữ liệu riêng của Keycloak; BFF chỉ trả lại `registered` (true/false).
- Hộp đen: `noi_dung` có thể là thân tối thiểu (không có `impact`, `graph`, `quyChe`) kèm `xacThuc` và `thietBi`; nơi đọc nó (`hop-den-routes.js`, `HopDen.vue`, `sealsOf`) chấp nhận cả hai dạng.

Chi phí và rủi ro:
- Tập `(id người dùng, sid, auth_time)` đã dùng nằm trong bộ nhớ: khởi động lại BFF thì quên, một token có thể dùng lại trong cửa sổ 300 giây.
- Người duyệt không có thiết bị passkey thì không duyệt được bước đó; chưa có đường thay thế đã được chấp thuận ([LIMITATIONS.md](../LIMITATIONS.md#thiết-bị-và-passkey)).
- Passkey gắn với tên miền: đổi tên miền thì mất passkey đã đăng ký.
- Đăng nhập bằng Google (SSO) kèm xác thực lại bằng passkey chưa được thử.

## Nguồn

Bối cảnh pháp lý chỉ để tham khảo, không phải tư vấn pháp lý.

- Ngữ cảnh an toàn: <https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts> (HTTP qua IP LAN không an toàn, `localhost` thì có). `<input capture>` không cần ngữ cảnh an toàn.
- `BarcodeDetector`: Chrome Android có, Chrome máy tính một phần, Safari iOS và Firefox không (<https://github.com/mdn/browser-compat-data/blob/main/api/BarcodeDetector.json>). HEIC chỉ giải mã được ở Safari 17 trở lên (<https://caniuse.com/heif>).
- Keycloak xác thực bước thêm và passkey: <https://www.keycloak.org/docs/latest/server_admin/index.html> (điều kiện mức xác thực, `acr.loa.map`, `acr_values`, tuổi tối đa 0 cho thao tác một lần). Đã thử trên Keycloak 26.0.
- Web NFC chỉ đọc NDEF, không đọc được chip CCCD (<https://w3c-cg.github.io/web-nfc/>); Nghị định 69/2024/NĐ-CP giới hạn kết nối VNeID cho cơ quan nhà nước và nhà cung cấp dịch vụ công.
- Dữ liệu cá nhân: Luật 91/2025/QH15 (hiệu lực 01/01/2026) và Nghị định 356/2025/NĐ-CP Điều 4.1 xếp dữ liệu sinh trắc học và vị trí là dữ liệu cá nhân nhạy cảm; sự đồng ý phải rõ ràng và chứng minh được. Hệ quả ở đây: sinh trắc học ở lại thiết bị; vị trí chỉ lấy khi người dùng bấm nút ở mục người vẽ quy trình đã thêm.
- Giao dịch điện tử: Luật 20/2023/QH15 Điều 23 (chữ ký điện tử không bị phủ nhận giá trị chỉ vì ở dạng điện tử; chỉ chữ ký điện tử an toàn chuyên dùng và chữ ký số mới ngang chữ ký trên giấy), Điều 11 (giá trị làm chứng cứ phụ thuộc cách tạo ra và tính toàn vẹn). Hệ quả: gọi là "bằng chứng xác nhận", không gọi là "chữ ký số".

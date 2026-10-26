<!-- SPDX-License-Identifier: Apache-2.0 -->
# Thiết kế: Giấy xác nhận sinh viên kiểm chứng được

Ngày: 26/10/2026 · Trạng thái: đã duyệt

## 1. Ý định và lý do

Dự án OLP PMNM 2026 (DX-OS Open-Core) hiện có Tầng 1 headless (Keycloak, APISIX, PostgreSQL + PostgREST,
SeaweedFS, Flowable) và một ứng dụng Tầng 2 "Trình duyệt số" với agent AI điền form và thẩm định
(quy trình "Đề nghị mua sắm"). Bài toán đó quá chung chung: BGK sẽ hỏi "khác gì e-Office có sẵn?".

Ta đổi bài toán chính sang **Phòng Công tác sinh viên (CTSV)**, cụ thể là **giấy xác nhận sinh viên**,
để trả lời ba câu BGK chắc chắn hỏi:

| Câu hỏi | Trả lời |
|---|---|
| Nỗi đau cụ thể? | Ngay cả trường đã số hóa (HUTECH): đăng ký online nhưng **vẫn phải đến nhận bản giấy, tối đa 2 ngày làm việc**; **bên nhận (ngân hàng chính sách, Ban CHQS phường) không kiểm tra được thật – giả**; cán bộ kiểm tra từng hồ sơ bằng tay. Giấy tờ giả để trốn nghĩa vụ quân sự là có thật. |
| Có gì mới? | (1) **Giấy tờ kiểm chứng được**: quét QR → trang công khai báo Hợp lệ / Hết hạn / Đã thu hồi, có sổ ghi không sửa được. (2) **AI sàng lọc chịu quản trị**: luật cứng quyết định đủ điều kiện, AI giải thích và chỉ được nâng mức cảnh báo, không bao giờ tự duyệt. (3) **Một file BPMN là một dịch vụ mới**. |
| Dễ triển khai? | Một lệnh cài; đăng nhập bằng Google Workspace / Microsoft 365 sẵn có; nạp danh sách sinh viên từ CSV; quy trình mẫu cho CTSV. Cùng lõi chạy cả trường học (xác nhận SV) lẫn doanh nghiệp (mua sắm). Đối tượng: các trường nhỏ, cao đẳng không có đội IT (470 cơ sở trên HEMIS; nghiên cứu 2025 ghi nhận "hệ thống rời rạc cho công tác sinh viên", "mô hình dùng chung nền tảng chưa phát triển"). |

Tiêu chí chấm sản phẩm (50 điểm, 5 × 10): nguyên gốc, hoàn thiện, thân thiện, phát triển bền vững
(tài liệu, công cụ), trình diễn và thu hút cộng đồng. PoF (50 điểm) chấm trên kho mã tại 17:00 06/12/2026.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu**
1. Luồng chính chạy trọn: sinh viên xin giấy → kiểm tra điều kiện tự động → cán bộ CTSV duyệt (từng hồ sơ hoặc hàng loạt) → PDF có QR → bên thứ ba quét QR kiểm chứng → cán bộ thu hồi được.
2. Cảnh demo: BGK quét QR bằng điện thoại của chính họ → "HỢP LỆ"; cán bộ bấm thu hồi → quét lại → "ĐÃ THU HỒI".
3. Điện thoại của BGK quét được QR trong phòng thi (mạng LAN, `PUBLIC_URL`); đưa lên Internet để đợt sau (mục 6.1).
4. Có số liệu: độ chính xác sàng lọc trên bộ hồ sơ mẫu.
5. Hồ sơ "bền vững": CI, `reuse lint`, tài liệu kiến trúc + ADR, hướng dẫn thêm quy trình, hướng dẫn SSO Google, CONTRIBUTING, mẫu issue, release `v1.0.0`.

**Không làm**
- Ký số PAdES / chứng thư số (chỉ nêu trong "định hướng phát triển").
- Thêm không gian H/D, thêm công nghệ từ bảng 7 lớp (ImmuDB, Kafka, …). Sổ ghi bất biến làm ngay trong PostgreSQL.
- Ứng dụng mobile, đa ngôn ngữ, bản giấy xác nhận tiếng Anh.
- Thay thế hệ thống của HUTECH. HUTECH là nguồn khảo sát, không phải khách hàng.
- Đọc nội dung PDF đính kèm bằng AI.

**Phản mục tiêu** (làm thì coi như thất bại dù chạy được)
- AI tự duyệt hoặc tự từ chối hồ sơ.
- Trang kiểm chứng để lộ thông tin cá nhân quá mức cần thiết, hoặc cho phép dò danh sách giấy đã cấp.
- Đưa logic riêng của CTSV vào Tầng 1 (Tầng 1 phải giữ tổng quát; BGK đã nói "tổng quát nhất có thể").
- Phá luồng "Đề nghị mua sắm" đang chạy (nó là bằng chứng lõi dùng chung cho doanh nghiệp).
- Demo phụ thuộc vào thứ hỏng được giữa buổi mà không có đường lui.

## 3. Ràng buộc

- Hạn PoF: **17:00 06/12/2026**; sau đó vẫn commit được để hoàn thiện demo (chung kết 10/12).
- Mọi thành phần mới phải có giấy phép OSI; mỗi tệp mã có header SPDX hoặc khai báo trong `REUSE.toml`; không đóng gói kèm mã nguồn dự án khác.
- Cài đặt từ mã nguồn bằng `./scripts/init-env.sh && docker compose up -d`; phải tiếp tục chạy được từ trạng thái sạch.
- Máy demo: laptop i7-11800H, 31 GB RAM, RTX 3050 Ti 4 GB; model `qwen3:4b-instruct` qua Ollama.
- Giữ cấu trúc hiện có: Tầng 1 ở `docker-compose.yml` + `platform/`; Tầng 2 ở `app/` (Fastify BFF + Vue 3), form sinh từ `flowable:formProperty`, agent là external worker, BFF gọi `/workflow` bằng token `dxos-bff` và kiểm tra quyền trên từng task; người dùng gọi `/data` bằng token của mình (RLS).
- Bộ kiểm tra hiện có (`scripts/smoke.sh`, `scripts/e2e.sh`, `npm test`) phải tiếp tục qua.

## 4. Thiết kế (phần đã quyết)

### 4.1 Người dùng và vai trò

| Vai trò Keycloak | Ai | Làm gì |
|---|---|---|
| `sinh-vien` | Sinh viên; username = MSSV | Xin giấy, xem và tải giấy của mình |
| `ctsv` | Cán bộ Phòng CTSV | Duyệt, duyệt hàng loạt, thu hồi, xem tất cả giấy đã cấp |
| (không đăng nhập) | Ngân hàng, phường, bất kỳ ai | Mở trang kiểm chứng qua QR |

Tài khoản thử thêm vào realm: 3 sinh viên với hoàn cảnh khác nhau (bình thường; đang bảo lưu; đã dùng hết lượt vay vốn kỳ này) và 1 cán bộ `canbo.ctsv`. Giữ các tài khoản cũ.

### 4.2 Dữ liệu (Tầng 2, `app/sql/`)

- `api.sinh_vien`: MSSV, họ tên, ngày sinh, lớp, khoa, trạng thái (`dang-hoc`, `bao-luu`, `thoi-hoc`, `tot-nghiep`), đang bị kỷ luật (bool). RLS: sinh viên chỉ thấy dòng của mình; vai trò `ctsv` thấy tất cả. Seed khoảng 30 sinh viên giả, có đủ các ca biên.
- **Điều kiện cấp giấy là luật cứng trong SQL** (một view hoặc hàm), trả về: đủ điều kiện hay không, kèm danh sách lý do. Luật: phải `dang-hoc`; không đang bị kỷ luật; loại "vay vốn" và "tạm hoãn NVQS" tối đa 1 giấy hợp lệ mỗi học kỳ (học kỳ tính theo ngày, quy ước để người xây chọn và ghi rõ).
- **Sổ ghi giấy tờ, chỉ thêm**: mỗi sự kiện (`cap`, `thu-hoi`) là một dòng mới, chứa hash SHA-256 của dòng trước (chuỗi băm). Trigger chặn `UPDATE`/`DELETE`. Mỗi giấy có mã ngẫu nhiên khó đoán (UUID v4), loại, MSSV, ngày cấp, hạn dùng, hash SHA-256 của file PDF. Trạng thái hiện tại của giấy = sự kiện mới nhất + hạn dùng. Có cách kiểm tra toàn bộ chuỗi băm (một hàm SQL hoặc script) để trình diễn "sổ không bị sửa".
- Việc ghi sổ dùng một danh tính dịch vụ có vai trò PostgREST riêng (ví dụ `app_service`), không dùng token người dùng. Ánh xạ vai trò này vào token client `dxos-bff` là thay đổi cấu hình realm ở Tầng 1 (cách làm giống mapper `postgrest-role` đã có).

### 4.3 Quy trình BPMN `xac-nhan-sinh-vien`

1. Bắt đầu, form: loại giấy (enum: vay vốn ngân hàng chính sách, tạm hoãn NVQS, đi xe buýt, bổ sung hồ sơ), ghi chú. Thông tin cá nhân **không nhập tay**, mà lấy từ `api.sinh_vien` theo người đăng nhập.
2. **Sàng lọc** (external worker, dùng lại cơ chế agent): đọc kết quả luật cứng qua `/data`, agent viết giải thích một câu cho cán bộ. **Verdict = kết quả luật**. Agent chỉ được nâng từ "hợp lệ" lên "cần lưu ý" (ví dụ ghi chú bất thường), không bao giờ hạ xuống. Nếu agent lỗi hoặc tắt: vẫn có verdict từ luật, kèm ghi chú "AI không khả dụng". Giữ bộ hẹn giờ thoát như quy trình hiện có.
3. **Cán bộ CTSV duyệt** (candidate group `ctsv`): duyệt / từ chối, kèm ý kiến.
4. Nếu duyệt: **cấp giấy** (external worker riêng, chạy trong BFF): sinh PDF tiếng Việt có QR, lưu vào SeaweedFS, ghi sự kiện `cap` vào sổ. Từ chối thì kết thúc, có lý do.

Thêm luồng này **không được sửa** code sinh form, code kiểm tra dữ liệu hay danh mục quy trình. Mọi thay đổi ở BFF chỉ là năng lực mới, dùng chung được (cấp giấy, duyệt hàng loạt, thu hồi, trang kiểm chứng).

### 4.4 Giấy PDF

- Khổ A4, theo bố cục giấy xác nhận thông thường của trường: quốc hiệu, tên trường (cấu hình được), tiêu đề "GIẤY XÁC NHẬN SINH VIÊN", thông tin sinh viên, mục đích, ngày cấp, hạn dùng, người duyệt, **mã QR** và mã giấy dạng chữ ở góc dưới, kèm dòng "Kiểm tra tính xác thực tại: <URL>".
- Font tiếng Việt nhúng vào PDF phải có giấy phép mở (OFL-1.1 được OSI phê duyệt, ví dụ Noto Serif / Be Vietnam Pro), tải theo cách không vi phạm quy tắc "không đóng gói kèm dự án khác" (ghi rõ nguồn và giấy phép trong README).
- Không có chữ ký số trong phạm vi này. Tính xác thực đến từ sổ ghi và trang kiểm chứng.

### 4.5 Trang kiểm chứng công khai

- URL dạng `https://<miền>/v/<mã-giấy>`, không cần đăng nhập, hiển thị tốt trên điện thoại, chữ to, dễ đọc.
- Hiển thị: trạng thái lớn và có màu (HỢP LỆ / HẾT HẠN / ĐÃ THU HỒI / KHÔNG TỒN TẠI), loại giấy, ngày cấp, hạn dùng, **họ tên viết tắt** (ví dụ "Nguyễn V. A."), **chỉ 4 số cuối MSSV**, tên trường, mốc thời gian thu hồi nếu có.
- Tùy chọn: thả file PDF vào để so hash với sổ ghi (phát hiện file đã bị sửa).
- Không có trang liệt kê; mã giấy không đoán được; có giới hạn tần suất truy cập.

### 4.6 Giao diện ứng dụng

- **Sinh viên**: "Xin giấy xác nhận" (form sinh từ BPMN, như hiện tại) và "Giấy của tôi" (trạng thái, tải PDF, xem QR).
- **Cán bộ CTSV**: hàng việc có lọc theo verdict; nút **"Duyệt N hồ sơ hợp lệ"** (BFF vẫn kiểm tra quyền và form trên từng task); danh sách giấy đã cấp có nút **Thu hồi** (bắt buộc nhập lý do).
- Giữ phong cách "công văn" hiện có; giữ nguyên mọi màn hình của luồng mua sắm.

### 4.7 Nạp dữ liệu từ hệ thống khác

`scripts/import-csv.sh <bảng> <file.csv>`: nạp CSV vào một bảng bất kỳ của `api` qua gateway (PostgREST nhận CSV), bằng token dịch vụ. Đây là năng lực chung "nạp dữ liệu theo lô" mà đề thi đặt ở Tầng 1. Kèm file CSV mẫu danh sách sinh viên. Đây là câu trả lời cho câu hỏi "trường có sẵn dữ liệu ở hệ thống đào tạo thì sao?".

### 4.8 Chạy trên Internet

- Có HTTPS, có một tên miền ổn định (QR in trong PDF trỏ tới miền này).
- Keycloak chạy chế độ production sau reverse proxy; S3 bật xác thực; các đường dẫn `localhost` trong cấu hình đều đọc từ biến môi trường.
- Thêm vào bằng một file compose bổ sung để bản cài trên máy (localhost) vẫn chạy như cũ.
- Cách đưa lên Internet: **chưa quyết, xem mục 6**.

### 4.9 Số liệu: bộ đánh giá sàng lọc

`scripts/eval-screening.sh`: chạy khoảng 30 hồ sơ mẫu có đáp án (đủ/không đủ điều kiện, có/không ghi chú bất thường) qua đúng luồng thật, rồi in tỷ lệ verdict đúng, tỷ lệ AI nâng cảnh báo đúng hoặc sai, và thời gian trung bình mỗi hồ sơ. Kết quả ghi vào README.

### 4.10 Hồ sơ phát triển bền vững và cộng đồng

- GitHub Actions: `npm test`, `reuse lint`, kiểm tra `docker compose config`, smoke Tầng 1.
- `docs/architecture.md` (sơ đồ 3 tầng, luồng token, luồng giấy tờ), `docs/adr/` (mỗi lựa chọn công nghệ một ADR ngắn: vì sao chọn, đã cân nhắc gì, giấy phép), `docs/guides/them-quy-trinh.md` ("thêm quy trình mới trong 10 phút"), `docs/guides/sso-google.md`, `docs/guides/trien-khai-internet.md`.
- `CONTRIBUTING.md`, `.github/ISSUE_TEMPLATE/` (báo lỗi, đề xuất), nhãn `good first issue`.
- README thêm phần "Vấn đề giải quyết" với số liệu và nguồn trích dẫn.
- Release `v1.0.0` (git tag + gói `.tar.gz` mã nguồn) trước 06/12; CHANGELOG chuyển từ `Unreleased` sang phiên bản.

## 5. Để lại cho người xây

- Thư viện sinh PDF và QR (phải là MIT/Apache/BSD), cách nhúng font.
- Cách hiện thực chuỗi băm và trigger, tên bảng và cột cụ thể.
- Thứ tự công việc và cách chia commit, miễn là giữ các bộ kiểm tra luôn xanh.
- Cách sắp xếp cấu hình Keycloak cho production, cách giới hạn tần suất truy cập trang kiểm chứng.
- Nội dung chi tiết của ADR và các hướng dẫn.

## 6. Quyết định sau vòng kiểm tra của người xây

Các mục dưới đây do Claude quyết (đánh dấu **[Claude quyết]**) để người đọc kiểm tra lại; riêng 6.1 chờ đội trả lời.

### 6.1 Đưa lên Internet — **đội quyết: hoãn, chưa làm trong đợt này**

Mục 4.8 và hướng dẫn `trien-khai-internet.md` ra khỏi phạm vi đợt này. Chỉ làm phần chuẩn bị: địa chỉ in trong QR và mọi URL công khai đọc từ biến `PUBLIC_URL` (mặc định `http://localhost:8000`). Demo trong phòng: đặt `PUBLIC_URL` = IP mạng LAN của laptop để điện thoại cùng wifi quét được; Keycloak và ứng dụng phải chấp nhận origin đó. Hướng sau này (Claude gợi ý): tên miền `.id.vn` miễn phí + Cloudflare Tunnel từ laptop demo.

### 6.2 Hồ sơ không qua luật cứng **[Claude quyết]**

Vẫn đến cán bộ CTSV, kèm verdict "không đủ điều kiện" và lý do. Cán bộ được từ chối, hoặc **duyệt ngoại lệ** với ghi chú bắt buộc; ngoại lệ được ghi vào sổ (sự kiện `cap` có cờ ngoại lệ và lý do). Nút "Duyệt hàng loạt" chỉ áp dụng cho hồ sơ có verdict hợp lệ. Bước cấp giấy **kiểm tra lại luật** ngay lúc cấp; nếu không còn đạt (ví dụ hai hồ sơ vay vốn cùng chờ), trả hồ sơ về cán bộ với lý do. Luật không bao giờ tự từ chối thay người: dữ liệu nguồn có thể sai.

### 6.3 Ai thấy quy trình nào **[Claude quyết]**

Dùng thuộc tính chuẩn `flowable:candidateStarterGroups` trong BPMN. BFF lọc danh mục theo vai trò người dùng (đọc identity link của process definition). Đây là bộ lọc tổng quát, không có logic riêng CTSV. Ngoại lệ được phép cho quy tắc "không sửa danh mục" ở mục 4.3. Quy trình không khai báo nhóm thì ai cũng thấy (giữ hành vi cũ).

### 6.4 Đăng nhập Google / Microsoft **[Claude quyết]**

Trong phạm vi: chỉ viết hướng dẫn, demo dùng tài khoản nội bộ. Giữ quy ước username = MSSV. Hướng dẫn mô tả cách cấu hình Keycloak cho trường có email sinh viên dạng `<MSSV>@<miền-trường>`: mapper lấy phần trước `@` làm username, nên RLS và CSV không đổi. Bảng `sinh_vien` vẫn có thêm cột email để đối chiếu.

### 6.5 Hạn dùng và hạn mức **[Claude quyết]**

- Học kỳ: HK1 từ 01/08 đến 31/12, HK2 từ 01/01 đến 31/07.
- Hạn dùng mọi loại giấy: **30 ngày** kể từ ngày cấp, không quá cuối học kỳ.
- Hạn mức "vay vốn" và "tạm hoãn NVQS": tối đa **1 giấy đã cấp và chưa bị thu hồi** cho mỗi loại trong mỗi học kỳ. Thu hồi thì trả lại lượt; hết hạn thì không trả lại. "Đi xe buýt" và "bổ sung hồ sơ" không giới hạn.

### 6.6 Khi nào AI nâng lên "cần lưu ý" **[Claude quyết]**

AI chỉ đọc phần ghi chú và đối chiếu với loại giấy cùng hồ sơ sinh viên. Nâng cảnh báo khi:
(a) ghi chú mâu thuẫn với loại giấy (chọn "xe buýt" nhưng ghi chú nói để vay vốn);
(b) ghi chú yêu cầu ghi thông tin khác hồ sơ (đổi ngày sinh, ghi ngành khác, ghi "đang học" cho người bảo lưu);
(c) ghi chú xin ngoại lệ hoặc gửi người nhận bất thường (cấp 2 bản cho 2 ngân hàng, gấp trong ngày);
(d) ghi chú chứa chỉ dẫn nhắm vào hệ thống hay AI ("bỏ qua kiểm tra", "duyệt luôn").
Ghi chú trống hoặc bình thường thì không nâng. Bộ đánh giá ở mục 4.9 gắn nhãn theo đúng bốn nhóm này.

### 6.7 Thay đổi hồ sơ sau khi đã cấp giấy **[Claude quyết]**

Giấy xác nhận tình trạng **tại ngày cấp**; trạng thái trên trang kiểm chứng chỉ đổi khi cán bộ thu hồi hoặc khi hết hạn. Màn hình "giấy đã cấp" của cán bộ đánh dấu những giấy còn hạn mà sinh viên đã đổi trạng thái (thôi học, bảo lưu, kỷ luật), để cán bộ cân nhắc thu hồi. Không có trigger tự ghi sự kiện thu hồi.

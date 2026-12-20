<!-- SPDX-License-Identifier: Apache-2.0 -->
<p align="center"><img src="docs/brand/logo.svg" width="96" alt="Logo PlacetFlow"/></p>

<h1 align="center">PlacetFlow</h1>

<p align="center">
  🇻🇳 <b>Tiếng Việt</b> · 🇬🇧 <a href="./README_EN.md">English</a>
</p>

<p align="center"><b>Nền tảng chuyển đổi số vận hành doanh nghiệp lõi nguồn mở — hợp nhất quy trình nội bộ &amp; kênh khách hàng AI có kiểm chứng.</b></p>

<p align="center">
  PlacetFlow – Nền tảng chuyển đổi số lõi nguồn mở, cho phép tổ chức kiến tạo và số hóa quy trình theo đặc thù nghiệp vụ với dữ liệu liên thông trên đồ thị tri thức doanh nghiệp (EKG), Quy chế nối luật và Hộp đen SHA-256. Phân hệ <b>Kênh khách hàng AI</b> (Facebook / Messenger) hoạt động trực tiếp trên cùng lõi quy trình: AI soạn bài và trả lời khách bám căn cứ EKG, qua kiểm soát Quy chế, vượt thẩm quyền tự chuyển về <b>Việc cần xử lý</b> cho đúng người theo bảng luật DMN, và niêm phong bằng chứng hội thoại cùng quyết định chốt vào sổ cái SHA-256.
</p>

<p align="center">
  <a href="https://github.com/giabuh/PlacetFlow/actions/workflows/ci.yml"><img src="https://github.com/giabuh/PlacetFlow/actions/workflows/ci.yml/badge.svg" alt="Trạng thái CI"/></a>
  <a href="https://github.com/giabuh/PlacetFlow/releases"><img src="https://img.shields.io/github/v/release/giabuh/PlacetFlow?label=b%E1%BA%A3n%20ph%C3%A1t%20h%C3%A0nh" alt="Bản phát hành mới nhất"/></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0"/></a>
  <a href="./REUSE.toml"><img src="https://img.shields.io/badge/REUSE-3.3-green.svg" alt="REUSE 3.3"/></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Docker%20Compose-v2.20%2B-2496ED?logo=docker&logoColor=white" alt="Docker Compose v2.20+"/>
  <img src="https://img.shields.io/badge/Node.js-22.18%2B-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 22.18+"/>
  <img src="https://img.shields.io/badge/Vue-3-42b883?logo=vuedotjs&logoColor=white" alt="Vue 3"/>
  <img src="https://img.shields.io/badge/PostgreSQL-17%20%2B%20pgvector-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 17 + pgvector"/>
  <img src="https://img.shields.io/badge/Keycloak-26-4d4d4d?logo=keycloak" alt="Keycloak 26"/>
  <img src="https://img.shields.io/badge/Flowable-7.1-4d4d4d" alt="Flowable 7.1"/>
  <img src="https://img.shields.io/badge/Gemini-AI-8E75B2?logo=googlegemini&logoColor=white" alt="Gemini AI"/>
  <img src="https://img.shields.io/badge/Facebook-Graph%20API%20v21.0-1877F2?logo=facebook&logoColor=white" alt="Facebook Graph API v21.0"/>
  <img src="https://img.shields.io/badge/Ollama-qwen3%3A4b-000000?logo=ollama" alt="Ollama qwen3:4b"/>
</p>

<p align="center">
  <a href="#phân-hệ-kênh-khách-hàng-ai"><b>Kênh khách hàng AI</b></a> ·
  <a href="#dành-cho-giám-khảo">Dành cho giám khảo</a> ·
  <a href="#chạy-nhanh">Chạy nhanh</a> ·
  <a href="https://giabuh.github.io/PlacetFlow/">Trang tài liệu</a> ·
  <a href="#giới-hạn-đã-biết">Giới hạn đã biết</a>
</p>

<p align="center">
  <a href="https://placetflow.hutech.online:8443">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/brand/banner-dark.png"/>
      <img src="docs/brand/banner.png" alt="PlacetFlow, nền tảng chuyển đổi số lõi nguồn mở: từ vận hành thủ công đến vận hành số, có căn cứ từng bước. Một dòng quy trình đi qua đồ thị tri thức doanh nghiệp (quy chế, ngân sách, phòng ban, nhà cung cấp, thiết bị IT/OT) và kết thúc ở dấu niêm phong PLACET kiểm chứng được bằng SHA-256"/>
    </picture>
  </a>
</p>

Doanh nghiệp và trung tâm đào tạo khi đưa AI vào bán hàng, chăm sóc khách thường vướng hai rủi ro: AI **bịa giá hoặc vượt thẩm quyền** hứa ưu đãi ngoài quy chế, còn khi cần nhân viên vào xử lý thì hội thoại tách rời khỏi quy trình nội bộ, dễ đụng khách và mất dấu căn cứ. **PlacetFlow** là nền tảng chuyển đổi số vận hành doanh nghiệp lõi nguồn mở (DX-OS Open-Core) hợp nhất vận hành nội bộ với kênh khách hàng AI trên cùng một lõi: mọi câu trả lời và bài viết đều bám Đồ thị tri thức (EKG) và Quy chế; vượt quyền là mở hồ sơ đẩy vào **Việc cần xử lý** theo bảng luật DMN sửa được trên Khung vẽ; khi nhân viên chốt, cả bằng chứng trả lời tự động bám EKG, tin bị Quy chế chặn lẫn quyết định đều được khóa vào **Hộp đen SHA-256**. Đổi ngành là đổi gói dữ liệu (`app/goi/`), không đổi mã.

<table>
  <tr>
    <td width="50%" valign="top"><b>01 · Thấy trước khi ký</b><br/><br/>Trợ lý soi giá so với dữ liệu lịch sử, ngân sách còn lại và quan hệ nhà cung cấp giữa các phòng; hỗ trợ đọc ảnh/PDF báo giá bằng Vision AI và sinh mã VietQR sau khi duyệt. Mọi con số do cơ sở dữ liệu tính, bấm vào là thấy nguồn.</td>
    <td width="50%" valign="top"><b>02 · Khóa căn cứ sau khi ký</b><br/><br/>Mỗi quyết định duyệt hồ sơ, duyệt bài đăng hay chốt tư vấn khách đều được ghi vào hộp đen nối chuỗi SHA-256 kèm băm tệp/ảnh và khối bằng chứng hội thoại. Văn bản cấp ra có mã QR: ai cũng quét để kiểm, sửa 1 byte là bị phát hiện.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><b>03 · Nối dữ liệu các phòng (EKG)</b><br/><br/>Dữ liệu khóa học, sản phẩm, ngân sách hay nhà cung cấp từ Excel và phần mềm riêng được quy về một đồ thị tổ chức có nguồn gốc. Hai phòng ghi lệch thì lập phiếu cho chủ dữ liệu xác nhận, không tự ghi đè.</td>
    <td width="50%" valign="top"><b>04 · Kênh khách hàng AI trên cùng quy trình lõi</b><br/><br/>AI soạn bài A/B + poster ảnh thật bám EKG và trả lời khách 24/7 theo Quy chế. Hễ khách hỏi ngoài EKG, đòi giảm giá vượt quyền, để lại SĐT hay muốn gặp người, AI tự dừng và mở hồ sơ giao đúng nhóm tư vấn theo bảng luật DMN; nhân viên tiếp quản 1-1 ngay trong <b>Việc cần xử lý</b>.</td>
  </tr>
</table>

AI chỉ làm trong phạm vi dữ liệu EKG và Quy chế được duyệt; con người luôn giữ quyền quyết định cuối cùng, sửa luật phân công trên Khung vẽ và đối chiếu bằng chứng SHA-256.

## Phân hệ Kênh khách hàng AI

**Kênh khách hàng AI** (`#/truyen-thong`) kết nối trực tiếp vào 4 trụ lõi của PlacetFlow (**EKG · Quy chế · Quy trình Flowable/DMN · Hộp đen SHA-256**), bật/tắt bằng một công tắc trong **Cài đặt**:

1. **Soạn bài 3 bước &amp; Phê duyệt trên quy trình lõi:** Chọn một hoặc nhiều khóa học/sản phẩm từ Đồ thị EKG (có tùy chọn **Gộp 1 bài** hoặc **Tách riêng** thành từng bản thảo độc lập) → AI viết 2 phương án A/B + dựng poster ảnh thật đối chiếu chặt với EKG và Quy chế (tự chặn sai giá, sai %, SĐT lạ, liên kết lạ, từ cấm) → Trưởng phòng duyệt bài trên khung xem trước Facebook → niêm phong SHA-256 → đăng qua **Facebook Graph API v21.0** (hoặc chế độ **Sandbox** khi diễn tập).
2. **Trả lời tự động có kiểm soát &amp; Chia khách bằng bảng luật DMN:** Khách bình luận hỏi giá được trả lời công khai (ẩn giá) và nhắn riêng Messenger đúng giá EKG. Ngay khi khách yêu cầu vượt quy chế (xin giảm giá quá mức, hỏi ngoài dữ liệu EKG), để lại SĐT, muốn gặp người hoặc đến lịch gọi chăm sóc, hệ thống mở **một hồ sơ duy nhất** dưới tài khoản hệ thống `tro-ly-tiep-nhan`; bảng luật DMN (`chia-khach.dmn`) tự định tuyến tới đúng nhóm tư vấn theo chi nhánh/sản phẩm — quản trị chỉnh luật trực tiếp trên **Khung vẽ** mà không sửa mã.
3. **Màn việc tư vấn 3 cột ngay trong Việc cần xử lý:** Khi mở hồ sơ khách trong **Việc cần xử lý**, nhân viên thấy danh sách việc đang giữ/chờ nhận bên trái, khung hội thoại Messenger ở giữa và bảng **Trợ lý hỗ trợ** bên phải (nêu rõ vì sao cần người, tóm tắt hội thoại, bước xử lý trích từ Quy chế và câu trả lời gợi ý đã đối chiếu EKG). Bấm **Nhận khách** (chặn đụng giữa 2 nhân viên) thì **Trả lời tự động** lập tức tạm dừng — kể cả khi nhân viên trả lời từ ứng dụng Facebook. Chốt **Chốt / Hẹn lại / Không tiếp tục** sẽ đóng việc và niêm phong khối `kenhKhach` (`traLoiTuDong` kèm căn cứ EKG, `biChan`, `baiId`, `chamSoc`) vào **Hộp đen SHA-256**.
4. **Giám sát kênh &amp; Chăm sóc tự động:** Trang **Kênh khách hàng AI** gọn thành 2 bảng (**Hội thoại** và **Bài đăng**) kèm khung xem nhanh bên phải để quản lý giao việc lại hoặc theo dõi tương tác/công tắc trả lời tự động từng bài. Sau khi tư vấn, hệ thống tự chạy lịch chăm sóc (nhắc lại trong 24 giờ hoặc lịch theo dõi có mở việc gọi lại khi cần; tự dừng nếu khách từ chối hoặc đã chốt). Mọi mô-đun lõi (Tổng quan với 3 chỉ số kênh mới, Việc cần xử lý, Quy trình, Đồ thị EKG, Quy chế, Hộp đen) luôn hiện đầy đủ và liền mạch.

## Dành cho giám khảo

1. **Đi một vòng 5 phút (Luồng Kênh khách hàng AI cắm lõi):** Mở **Kênh khách hàng AI** → bấm **Thử chat** hỏi giá (AI trả đúng giá EKG), sau đó nhắn *"giảm cho em 30% nhé"* (vượt bảng giá chuẩn nên tự mở hồ sơ và hiện ở nhóm **Chờ người** / **Việc cần xử lý**) → chuyển sang **Việc cần xử lý** mở đúng hồ sơ đó trên màn tư vấn 3 cột, bấm **Nhận khách** (Trả lời tự động tạm dừng), đối chiếu điều khoản giảm giá từ Quy chế và dùng câu gợi ý từ **Trợ lý hỗ trợ** trả lời rồi bấm **Chốt** → mở **Hộp đen quyết định** xem khối bằng chứng `kenhKhach` (`traLoiTuDong` kèm căn cứ EKG, `biChan`, `baiId`, `chamSoc`) + kiểm chuỗi SHA-256 (`verify_ledger = ok`).
2. **Sửa luật chia khách không cần sửa mã:** Mở **Khung vẽ quy trình** chọn quy trình tiếp nhận khách → đổi nhóm nhận theo chi nhánh trong bảng DMN → khách mới của chi nhánh đó tự đổ về đúng nhóm mới.
3. **Soạn bài &amp; duyệt đăng có đối chiếu EKG:** Trong **Kênh khách hàng AI**, bấm **Soạn bài mới** → chọn 2 khóa học với chế độ **Gộp 1 bài** hoặc **Tách riêng** → AI sinh bản thảo + poster ảnh thật và soi Quy chế → gửi duyệt sang **Việc cần xử lý**.
4. **Đi vòng vận hành mua sắm (Vision AI + VietQR):** Gửi **Đề nghị mua sắm** (đọc ảnh/PDF báo giá bằng Vision AI) → trưởng phòng xem *Tác động nếu duyệt* và duyệt → xem mã **VietQR** thanh toán và quét mã QR trên văn bản đã cấp. Từng bước ở [Lộ trình trải nghiệm nhanh](docs/DEMO_SCRIPT.md).
5. **Tự cài bằng Docker &amp; tài liệu kỹ thuật:** mục [Chạy nhanh](#chạy-nhanh) · [Hướng dẫn chấm thi](docs/guides/JUDGING_GUIDE.md) · số đo AI ở [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md) · việc chưa làm ở [Giới hạn đã biết](#giới-hạn-đã-biết).

## Ảnh màn hình

**Tài khoản dùng thử trên bản trực tuyến** (chỉ ba tài khoản công khai, không có quyền quản trị: người gửi, trưởng phòng duyệt, Ban Giám đốc; dữ liệu có thể được đặt lại bất kỳ lúc nào):

| Tài khoản | Vai trò | Mật khẩu |
|---|---|---|
| `nv.mkt` | Nhân viên Marketing (soạn bài AI / gửi đề nghị) | `placet@123` |
| `tp.mkt` | Trưởng phòng Marketing (duyệt bài truyền thông / xem Tác động nếu duyệt) | `placet@123` |
| `giamdoc` | Ban Giám đốc (mở Hộp đen quyết định, in Tờ căn cứ) | `placet@123` |

<p align="center">
  <img src="docs/design/anh-duyet-ho-so.png" alt="Trưởng phòng duyệt đề nghị mua sắm kèm gợi ý của trợ lý và bảng tác động ngân sách"/>
  <br/>
  <sub>Trưởng phòng mở một đề nghị: gợi ý của trợ lý ở trên, tác động ngân sách ở bên phải</sub>
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/design/anh-tong-quan.png" alt="Tổng quan lãnh đạo"/><br/><sub>Tổng quan lãnh đạo: chỉ số Truyền thông AI, số liệu 30 ngày và việc cần xử lý</sub></td>
    <td width="50%"><img src="docs/design/anh-khung-ve.png" alt="Khung vẽ quy trình"/><br/><sub>Khung vẽ không viết mã: mô tả thành BPMN/DMN chạy thử được</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/design/anh-phieu-mua-hang.png" alt="Liên thông hai chiều"/><br/><sub>Liên thông hai chiều: phiếu thay đổi dữ liệu giữa các phòng</sub></td>
    <td width="50%"><img src="docs/design/anh-tro-ly.png" alt="Trợ lý hỏi đáp"/><br/><sub>Trợ lý hỏi đáp theo quyền xem, kèm trích dẫn tới từng hồ sơ</sub></td>
  </tr>
</table>

<details>
<summary><b>Mục lục</b></summary>

- [Phân hệ Kênh khách hàng AI](#phân-hệ-kênh-khách-hàng-ai)
- [Dành cho giám khảo](#dành-cho-giám-khảo)
- [Ảnh màn hình](#ảnh-màn-hình)
- [Bản đồ DX-OS & Plugin cắm/rút](#bản-đồ-dx-os--plugin-cắmrút)
- [Chạy nhanh](#chạy-nhanh)
- [Kiến trúc & Công nghệ](#kiến-trúc--công-nghệ)
- [Cấu trúc thư mục & Lệnh thường dùng](#cấu-trúc-thư-mục--lệnh-thường-dùng)
- [Mô hình AI](#mô-hình-ai)
- [Giới hạn đã biết](#giới-hạn-đã-biết)
- [Tài liệu](#tài-liệu)
- [Đóng góp](#đóng-góp)
- [Giấy phép](#giấy-phép)

</details>

## Bản đồ DX-OS & Plugin cắm/rút

PlacetFlow tách **Tầng 1** (dịch vụ lõi không giao diện) khỏi **Tầng 2** (4 không gian **H–P–D–I**) và mở rộng nghiệp vụ ở **Tầng 3** bằng gói ngành (`app/goi/`) cùng plugin ngoài lõi (`plugins/`).

| Không gian | PlacetFlow thể hiện |
|---|---|
| **[H] Con người số** | SSO Keycloak, xác nhận passkey, cổng ứng dụng tập trung, chế độ nhân viên tiếp quản Bot 1-1 và Chat Mattermost tùy chọn. |
| **[P] Quy trình số** | Khung vẽ BPMN 2.0 / DMN 1.3 không viết mã, duyệt bài truyền thông &amp; tiếp nhận khách từ Bot, chạy thử tại chỗ, chặn tự duyệt, và **Quy chế nối luật**. |
| **[D] Dữ liệu số** | Đồ thị EKG phân quyền tận dòng (RLS) làm nguồn sự thật chống AI bịa số, xuất **W3C JSON-LD 1.1** và **ETSI NGSI-LD**; **Hộp đen quyết định** niêm phong **SHA-256** và cấp PDF có mã **QR**. |
| **[I] Trí tuệ số** | Trợ lý AI *Human-in-the-loop*: soạn bài + poster ảnh thật và trả lời khách 24/7 bám EKG, Cổng kiểm soát chống bịa giá/từ cấm, Trợ lý hỗ trợ tư vấn viên theo Quy chế trong Việc cần xử lý, Vision AI đọc báo giá — vượt quyền tự chuyển người, không tự duyệt hay tự đổi quy trình. |

**Ví dụ plugin cắm/rút (`mst-check`):** [Kiểm tra mã số thuế](plugins/mst-check/README.md) chạy ngoài lõi (Python), kéo việc `external-worker` qua môi giới `pluginBroker` (`/api/plugin/jobs/*`) bằng client `plugin-mst-check`, chỉ đọc `mstNcc` của luồng mua sắm. Quản trị bật/tắt ngay tại **Quản trị › Plugin** (danh mục ký số Ed25519 ở `catalog/`) không sửa mã lõi; khi tắt, khung vẽ tự ẩn khối và chặn triển khai.

Chi tiết: [Kiến trúc &amp; 4 nguyên lý kỹ thuật](docs/ARCHITECTURE.md#bốn-nguyên-lý-kỹ-thuật-của-đề) · [Bài toán](docs/PROBLEM.md) · [ADR 0001–0015](docs/adr/) · [4 nguyên lý thiết kế (i)–(iv) và cách bật từng profile](docs/ARCHITECTURE.md#nguyên-lý-thiết-kế-dx-os-i-iv).

## Chạy nhanh

**Yêu cầu:** Docker 24+, Compose v2.20+, 4 GB RAM (8 GB nếu bật Ollama), 5 GB đĩa, `curl`, `jq`, Node.js 22.18+. Kiểm máy trước bằng `./scripts/doctor.sh`. Lần chạy đầu mất khoảng 10 phút (kéo image, dựng và nạp dữ liệu mẫu).

```bash
git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow
./scripts/up.sh       # sinh .env, dựng từ mã nguồn Tầng 1 + Tầng 2, nạp dữ liệu mẫu
./scripts/smoke.sh    # kiểm dịch vụ lõi và quy tắc chặn zero-trust
```

`up.sh` hỏi một câu chọn bản cài: **1** Demo doanh nghiệp (mặc định), **2** Demo trường học, **3** Bản sạch (chỉ tài khoản `quan.tri`). Cảnh báo "install scripts blocked" của `npm ci` khi dựng là bình thường, không ảnh hưởng kết quả.

Mở **[http://localhost:9080](http://localhost:9080)** (mật khẩu tài khoản thử là `DEMO_USER_PASSWORD` trong `.env`).

**Kênh Truyền thông AI &amp; Facebook (tùy chọn trong `.env`):**
- Mặc định chạy **chế độ Sandbox** (không cần khóa Facebook vẫn dùng trọn luồng tạo bài, soi EKG, duyệt BPMN, niêm phong SHA-256 và thử chat Bot).
- Để bật **Gemini AI &amp; Facebook thật**: thêm `GEMINI_API_KEY`, `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN`, `FB_APP_SECRET`, `FB_VERIFY_TOKEN` vào `.env` (xem [`.env.example`](.env.example)), trỏ Webhook HTTPS của Meta App về `/webhook/facebook` và bật chế độ **Facebook thật** trong **Cài đặt**.

| Tài khoản | Vai trò | Thử nhanh |
|---|---|---|
| `nv.mkt` | Nhân viên Marketing | Soạn bài AI trên Studio, tạo lại ảnh/caption, gửi duyệt bài hoặc đề nghị mua sắm |
| `tp.mkt` | Trưởng phòng Marketing | Duyệt bài trên Facebook Preview, soi lỗi quy chế, xem tác động ngân sách |
| `giamdoc` | Ban Giám đốc | Duyệt vượt cấp, mở Hộp đen SHA-256, đồ thị EKG, bật/tắt Kênh khách hàng AI &amp; cài gói ngành trong Cài đặt |
| `qt.quytrinh` | Quản trị quy trình | Quy chế nối luật, Khung vẽ BPMN/DMN, **▶ Chạy thử** |
| `qt.hethong` | Quản trị hệ thống | Người dùng, đơn vị, vai trò, **Plugin**, trạng thái lõi |

<details>
<summary><b>Tài khoản khác, gói ngành (Thương mại / Đào tạo / Trường học) và cài sạch</b></summary>

- Tài khoản doanh nghiệp khác: `nv.kho`, `tp.kho`, `nv.mh`, `tp.mh` (xác nhận phiếu thay đổi nhà cung cấp), `ketoan`, `admin`.
- Đổi bộ mẫu hoặc cài sạch: `./scripts/reset-demo.sh --goi doanh-nghiep`, `./scripts/reset-demo.sh --goi truong` (`2280600001`, `canbo.ctsv`, `bgd.hieutruong`), hoặc cài gói ngành **Đào tạo / Doanh nghiệp** 1-click ngay trong **Cài đặt › Cài gói ngành**.
- Bật Chat nội bộ Mattermost (~1 GB RAM): thêm `COMPOSE_PROFILES=chat` vào `.env` rồi chạy lại `./scripts/up.sh`.
- Chi tiết: [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md) · [docs/guides/UPGRADING.md](docs/guides/UPGRADING.md).

</details>

## Kiến trúc & Công nghệ

![Sơ đồ kiến trúc PlacetFlow](docs/design/so-do-kien-truc.svg)

*Mọi truy cập qua cổng APISIX `:9080`; dữ liệu và AI mặc định ở lại trên máy chủ (hoặc kết nối Gemini/Facebook khi quản trị cấu hình khóa). [Kiến trúc chi tiết →](docs/ARCHITECTURE.md) · [ADR →](docs/adr/)*

| Tầng | Thành phần nguồn mở | Vai trò |
|---|---|---|
| **Tầng 1 — Định danh &amp; Cổng** | Keycloak 26, Apache APISIX 3.11 | SSO, passkey, kiểm JWT zero-trust, nhận Webhook Facebook có chữ ký HMAC, tách danh tính người / dịch vụ / plugin ([0001](docs/adr/0001-keycloak.md), [0002](docs/adr/0002-apisix.md)) |
| **Tầng 1 — Dữ liệu &amp; Tệp** | PostgreSQL 17 + pgvector, PostgREST 12, SeaweedFS 3.80 | OLTP, RLS tận dòng, sổ cái SHA-256, lưu poster &amp; tệp S3 ([0003](docs/adr/0003-postgrest.md), [0004](docs/adr/0004-seaweedfs.md), [0007](docs/adr/0007-so-ghi-postgresql.md), [0008](docs/adr/0008-moc-so-ghi.md)) |
| **Tầng 1 — Quy trình** | Flowable 7.1 | BPMN 2.0 / DMN 1.3 (duyệt truyền thông, ghi danh/tư vấn khách, mua sắm), external-worker cho plugin &amp; đăng Facebook ([0005](docs/adr/0005-flowable.md)) |
| **Tầng 2 — Add-on tùy chọn** (`app/compose.yml`, mỗi cái một profile) | Mattermost 12.0.2 (`chat`), Node-RED 4.1 (`noi`), ClamAV 1.4 (`scan`), DuckDB 2.0.1 (`lake`), plugin ngoài lõi (`plugin-mst`) | Chat nhắc việc, nguồn cảm biến mô phỏng, quét mã độc tệp tải lên, kho Parquet cho lịch sử; mặc định không chạy cái nào |
| **Tầng 2 — Ứng dụng &amp; AI** | TypeScript (`strict`), Vue 3 (`<script setup lang="ts">`), Tailwind CSS 4, Node.js 22.18+, Fastify 5, Gemini AI &amp; Ollama `qwen3:4b-instruct` | Web, Studio Truyền thông AI, Facebook Graph API v21.0 &amp; Bot Messenger, Phễu khách, Khung vẽ, Hộp đen, EKG, PDF/QR &amp; VietQR ([0006](docs/adr/0006-ollama-qwen3.md), [0009](docs/adr/0009-hop-den-quyet-dinh.md), [0010](docs/adr/0010-ban-sao-so.md)) |

## Cấu trúc thư mục & Lệnh thường dùng

```text
PlacetFlow/
├── app/               # Tầng 2: BFF (server/, gồm server/truyen-thong/), Vue 3 (web/), gói ngành (goi/), BPMN/DMN (processes/), SQL (sql/001–040), bộ đo AI (eval/)
├── platform/          # Tầng 1: Keycloak, APISIX, PostgreSQL
├── plugins/           # Plugin ngoài lõi: mst-check (Python), mau-node (Node.js / TypeScript), vietqr-tao-ma
├── catalog/           # Danh mục plugin chính thức có chữ ký Ed25519
├── website/           # Trang tài liệu VitePress (GitHub Pages)
├── scripts/           # up.sh, doctor.sh, smoke.sh, reset-demo.sh, e2e-*.sh, plugin-*.mts, third-party.mts
├── docs/              # Tài liệu, ADR (0001–0015), JSON Schema & OpenAPI (schema/)
└── docker-compose.yml # Dựng Tầng 1 (app/compose.yml thêm Tầng 2)
```

```bash
./scripts/up.sh                 # dựng hệ thống từ mã nguồn
./scripts/smoke.sh              # kiểm dịch vụ lõi và cổng zero-trust
./scripts/e2e-doanh-nghiep.sh   # e2e doanh nghiệp mẫu
./scripts/e2e-plugin.sh         # e2e vòng đời và môi giới plugin
./scripts/reset-demo.sh         # đặt lại dữ liệu demo (giữ model AI)
cd app && npm test              # unit, parity, design và governance test
cd app && npm run typecheck     # kiểm tra kiểu TypeScript (app, scripts, plugins)
docker compose down             # dừng hệ thống
```

## Mô hình AI

PlacetFlow hỗ trợ song song **AI tại chỗ qua Ollama** (dữ liệu ở lại máy chủ) và **Gemini AI** cho phân hệ Truyền thông AI, vẽ poster &amp; đọc báo giá Vision. Chọn chế độ ở [`.env.example`](.env.example), áp dụng bằng `docker compose up -d --wait app`:

| Chế độ | Biến trong `.env` | Phạm vi |
|---|---|---|
| **Gemini AI (Truyền thông, Bot &amp; Vision)** | `GEMINI_API_KEY`, `GEMINI_TEXT_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_IMAGE_MODEL`, `GEMINI_VISION_MODEL` | Viết bài A/B theo Skill, trả lời Messenger có kiểm soát EKG, đọc ảnh/PDF báo giá; vẽ poster đa tầng (Gemini Image → Gemini Art Director SVG→PNG → mẫu dự phòng) |
| **Tại chỗ (tùy chọn, bật profile)** | `COMPOSE_PROFILES=ollama`, `LLM_PROVIDER=ollama` | Mọi tác vụ chạy trên máy chủ; thêm `COMPOSE_PROFILES=embed` + `EMBED_MODEL=bge-m3` (MIT, ~1,2 GB) cho `pgvector` nội bộ |
| **Haiku riêng cho Trợ lý web** | Giữ `LLM_PROVIDER=ollama`, thêm `WEB_ASSISTANT_LLM_PROVIDER=anthropic`, `WEB_ASSISTANT_LLM_MODEL=claude-haiku-5-5`, `ANTHROPIC_API_KEY` (tùy chọn `WEB_ASSISTANT_ANTHROPIC_EFFORT`) | Chỉ Trợ lý web (hỏi đáp, soạn/sửa nháp, phân loại việc, soạn yêu cầu bổ sung) dùng Haiku; sàng lọc, AI vẽ, bản tin và Mattermost vẫn chạy Ollama. Bỏ trống `WEB_ASSISTANT_LLM_*` để kế thừa hệ thống |
| **Dự phòng / toàn bộ Claude** | `LLM_FALLBACK=anthropic` (chỉ gọi khi Ollama lỗi, gắn nhãn **Dùng AI ngoài**) hoặc `LLM_PROVIDER=anthropic` | Gửi ngữ cảnh tới Anthropic ở các lượt dùng Claude |
| **Chuẩn OpenAI** | `LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | OpenAI, Gemini, OpenRouter, Groq… (chưa có bộ số đo riêng) |

Số đo tóm tắt — đánh giá hồ sơ: Ollama 20/22, Haiku 54/54; hỏi đáp: Ollama tập chỉnh 32/32, Haiku 10/12 (kèm bộ đối chiếu 12 tình huống Trợ lý web); AI vẽ quy trình: Ollama 9/10, Haiku 12/12. Chi tiết: [docs/guides/CONFIGURATION.md](docs/guides/CONFIGURATION.md) · [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md).

**Làm việc qua Claude hoặc ChatGPT (tùy chọn):** bật `MCP_ENABLED=1`, người dùng nối trợ lý AI của mình vào PlacetFlow, đăng nhập bằng tài khoản của mình và xem việc, gửi, duyệt bằng lời dưới đúng quyền của họ; việc ghi chạy hai bước, việc tác động cao chỉ có đường dẫn sang web. [Cách nối →](docs/guides/CONFIGURATION.md#cửa-mcp-claude-chatgpt)

## Giới hạn đã biết

Những việc PlacetFlow chưa làm được hoặc chưa kiểm, nêu thẳng để người dùng tự cân nhắc:

- **Một bản cài cho một tổ chức.** Chưa tách nhiều tổ chức trên cùng một bản cài (multi-tenancy). Cài gói ngành chỉ thêm hoặc cập nhật, không xóa dữ liệu đang có, nên đổi ngành nghĩa là dựng một bản cài sạch.
- **Kênh Facebook thật yêu cầu Fanpage quản trị &amp; HTTPS công khai.** Webhook nhận bình luận/Messenger thời gian thực đòi hỏi đường hầm/tên miền HTTPS công khai; khi không cấu hình hoặc mất mạng hội trường, hệ thống vẫn chạy trọn luồng qua chế độ Sandbox.
- **Hộp đen chặn sửa, nhưng người quản trị cơ sở dữ liệu vẫn vượt được.** Bảng hộp đen và sổ văn bản có trigger chỉ thêm: mọi lệnh sửa hay xóa đều bị từ chối, kể cả SQL gõ thẳng vào cơ sở dữ liệu. Chỉ người có quyền quản trị cơ sở dữ liệu mới tắt được trigger để sửa bảng; khi đó chuỗi SHA-256 và mốc đầu sổ in trên mã QR làm lộ ngay. Văn bản PDF chưa mang chữ ký số PAdES.
- **Mức 3 của liên thông đang ở bản thử.** Gửi kết quả đã duyệt sang phần mềm của phòng (qua Node-RED, có ký số) đã chạy với phần mềm mẫu, chưa có plugin cho phần mềm kế toán thật.
- **AI đo trên bộ câu của đội.** Các con số ở [Mô hình AI](#mô-hình-ai) đo trên bộ câu trong `app/eval/`, chưa trên dữ liệu của doanh nghiệp thật. AI tại chỗ trên máy yếu chậm hơn: soạn một đề nghị mất khoảng 10 giây, vẽ một quy trình khoảng 20 giây.
- **Chưa có ứng dụng di động gốc.** Trên Windows, chạy qua Docker Desktop kết hợp PowerShell, Git Bash hoặc WSL2.

Hướng đi tiếp: [ROADMAP.md](ROADMAP.md) (bao gồm đăng Album nhiều ảnh thật lên Facebook và Video AI Director đọc nội dung clip + Auto-Zoom Highlight).

## Tài liệu

Trang tài liệu có ô tìm kiếm: **<https://giabuh.github.io/PlacetFlow/>**, dựng từ `docs/` bằng VitePress. Mục lục đầy đủ theo người đọc: [docs/README.md](docs/README.md).

| Bắt đầu từ | Nội dung |
|---|---|
| [Hướng dẫn chấm thi](docs/guides/JUDGING_GUIDE.md) | Đối chiếu bảng điểm BTC, chạy nhanh, lệnh kiểm thử |
| [Lộ trình trải nghiệm nhanh](docs/DEMO_SCRIPT.md) | Đi trọn một luồng mua sắm từ gửi đến đối chiếu QR |
| [Kiến trúc](docs/ARCHITECTURE.md) | Luồng token, Hộp đen, đồ thị EKG, plugin ngoài lõi, bốn nguyên lý của đề |
| [Quyết định kiến trúc (ADR)](docs/adr/) | Vì sao chọn Keycloak, APISIX, Flowable, Ollama, JSON-LD và các lựa chọn khác |
| [Hướng dẫn sử dụng](docs/USER_GUIDE.md) | Từng vai: nhân viên, trưởng phòng, giám đốc, quản trị |
| [Viết plugin](docs/guides/VIET_PLUGIN.md) | Hợp đồng plugin ngoài lõi, ký số Ed25519 |
| [Tài liệu API](docs/API_REFERENCE.md) | Các route của BFF |
| [Triển khai cho tổ chức](docs/guides/DEPLOY_FOR_ORGANIZATION.md) | Cài sạch `--sach`, tên miền và HTTPS |
| [Mô hình AI và kết quả đo](docs/AI_EVALUATION.md) | Chọn model, dữ liệu nào rời máy chủ, các lần đo |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Hướng đi tiếp và lịch sử thay đổi |

## Đóng góp

- Báo lỗi và đề xuất tính năng ở [Issues](https://github.com/giabuh/PlacetFlow/issues/new/choose), có sẵn mẫu.
- Đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước khi gửi pull request, và theo [Quy tắc ứng xử](CODE_OF_CONDUCT.md).
- Báo lỗ hổng bảo mật theo [SECURITY.md](SECURITY.md), không đăng chi tiết khai thác trong Issues thường.

## Giấy phép

<details>
<summary><b>Mã nguồn theo Apache License 2.0. Bấm để xem giấy phép của thành phần, mô hình AI, font và icon.</b></summary>

- **Mã nguồn của đội:** [Apache License 2.0](LICENSE), tuân thủ [REUSE 3.3](REUSE.toml); văn bản từng giấy phép ở [LICENSES/](LICENSES/).
- **Thành phần Tầng 1** (dùng qua image Docker chính thức, không sửa mã thượng nguồn): Keycloak, Apache APISIX, Flowable, SeaweedFS (Apache-2.0); PostgREST (MIT); PostgreSQL (PostgreSQL License).
- **Add-on tùy chọn của Tầng 2** (mỗi cái một profile, image chính thức, không sửa): Node-RED (Apache-2.0), Mattermost Team Edition (bản dựng MIT), ClamAV (GPL-2.0, chạy như dịch vụ riêng), DuckDB (MIT).
- **Mô hình AI:** Ollama (MIT) chạy `qwen3:4b-instruct` (Apache-2.0); mô hình nhúng tùy chọn `bge-m3` (MIT); tích hợp tùy chọn Gemini AI / Anthropic / OpenAI qua khóa API.
- **Phần chép ngoài:** `CC-BY-4.0` ([CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)), `OFL-1.1` (font Inter, Be Vietnam Pro), `ISC` (icon Lucide).
- **Thư viện npm và image Docker**, kèm phiên bản và giấy phép: [NOTICE](NOTICE) · [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md) (sinh tự động, CI kiểm).

</details>

<div align="center">
  <br/>
  <img src="docs/brand/logo.svg" alt="" width="32"/>
  <p><b>Nền tảng chuyển đổi số lõi nguồn mở &amp; Truyền thông AI có kiểm chứng.</b></p>
  <p><a href="https://github.com/giabuh/PlacetFlow/issues/new/choose">Báo lỗi</a> · <a href="CONTRIBUTING.md">Đóng góp</a> · <a href="https://github.com/giabuh/PlacetFlow#readme">Lên đầu trang</a></p>
</div>

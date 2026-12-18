<!-- SPDX-License-Identifier: Apache-2.0 -->
<p align="center"><img src="docs/brand/logo.svg" width="84" alt="Logo PlacetGrowth"/></p>

<h1 align="center">PlacetGrowth</h1>

<p align="center"><b>Hệ điều hành Tăng trưởng & Truyền thông AI có Kiểm chứng</b></p>

<p align="center">
  Biến dữ liệu khóa học/sản phẩm và quy chế nội bộ thành bài đăng mạng xã hội, phê duyệt niêm phong SHA-256,<br/>
  đăng thật lên Facebook Fanpage và vận hành Bot Messenger 24/7 — không bịa giá, không sót khách, luôn có người kiểm soát.
</p>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0"/></a>
  <a href="./REUSE.toml"><img src="https://img.shields.io/badge/REUSE-3.3-green.svg" alt="REUSE 3.3"/></a>
  <img src="https://img.shields.io/badge/Docker%20Compose-v2.20%2B-2496ED?logo=docker&logoColor=white" alt="Docker Compose v2.20+"/>
  <img src="https://img.shields.io/badge/Node.js-22.18%2B-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 22.18+"/>
  <img src="https://img.shields.io/badge/Vue-3-42b883?logo=vuedotjs&logoColor=white" alt="Vue 3"/>
  <img src="https://img.shields.io/badge/PostgreSQL-17%20%2B%20pgvector-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 17 + pgvector"/>
  <img src="https://img.shields.io/badge/Flowable-7.1-4d4d4d" alt="Flowable 7.1"/>
  <img src="https://img.shields.io/badge/Gemini-AI-8E75B2?logo=googlegemini&logoColor=white" alt="Gemini AI"/>
  <img src="https://img.shields.io/badge/Facebook-Graph%20API%20v21.0-1877F2?logo=facebook&logoColor=white" alt="Facebook Graph API v21.0"/>
</p>

<p align="center">
  <a href="#tính-năng-cốt-lõi"><b>Tính năng cốt lõi</b></a> ·
  <a href="#luồng-hoạt-động">Luồng hoạt động</a> ·
  <a href="#chạy-nhanh">Chạy nhanh</a> ·
  <a href="#kiến-trúc--công-nghệ">Kiến trúc</a> ·
  <a href="#mô-hình-ai">Mô hình AI</a> ·
  <a href="#lộ-trình--giới-hạn">Lộ trình & Giới hạn</a>
</p>

---

Sản phẩm dự thi **HUTECH IT Got Talent** (triển khai thực chiến trên Fanpage thật **EduFlow Academy**), xây dựng và mở rộng trên kiến trúc lõi quy trình – dữ liệu nguồn mở **PlacetFlow** (Apache-2.0).

Doanh nghiệp nhỏ và trung tâm đào tạo khi ứng dụng AI vào marketing thường gặp 4 điểm nghẽn: AI viết bài dễ **bịa giá hoặc sai ưu đãi**, bài đăng thiếu khâu kiểm duyệt tập trung, bình luận hỏi giá và tin nhắn Facebook bị sót ngoài giờ làm việc, còn khách tiềm năng rơi rụng vì không có phễu bám đuôi. **PlacetGrowth** khép kín toàn bộ vòng đời tăng trưởng trên một nền tảng duy nhất — mọi con số AI sinh ra đều bám sát Đồ thị tri thức tổ chức (EKG) và được kiểm chứng trước khi ra công chúng.

## Tính năng cốt lõi

<table>
  <tr>
    <td width="50%" valign="top">
      <b>01 · Sáng tạo AI bám sát EKG & Kho Skill đa nền tảng</b><br/><br/>
      Đọc trực tiếp danh mục khóa học/sản phẩm từ Đồ thị tri thức tổ chức (EKG) và điều khoản Quy chế nội bộ. Sinh 2 phiên bản A/B theo Kho Skill (Facebook chuyển đổi, TikTok ngắn gọn, Zalo OA chăm sóc), tự vẽ poster đồ họa (Gemini Image → Gemini Art Director SVG→PNG → mẫu dự phòng) và hỗ trợ tạo lại 1 chạm.
    </td>
    <td width="50%" valign="top">
      <b>02 · Cổng kiểm soát chống bịa số & Hộp đen SHA-256</b><br/><br/>
      Tự động phát hiện sai giá VND, sai phần trăm ưu đãi, SĐT lạ, đường dẫn lạ và từ cấm (kể cả tiếng Việt không dấu) so với EKG & Quy chế. Trưởng phòng phê duyệt BPMN/DMN ngay trên Facebook Preview (khóa nút duyệt nếu còn lỗi); mỗi quyết định kèm siêu dữ liệu và băm ảnh SHA-256 được niêm phong trong Hộp đen.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>03 · Đăng thật Facebook & Bot 24/7 có Tiếp quản thủ công</b><br/><br/>
      Xuất bản bài thật lên Fanpage qua Facebook Graph API v21.0 và nhận Webhook HMAC SHA-256. Bình luận hỏi giá được trả lời công khai (tuyệt đối ẩn giá tiền) đồng thời inbox Messenger đúng giá EKG kèm ảnh, Quick Replies, bộ nhớ hội thoại theo từng khách và nhận diện mẫu <code>Tên - SĐT - Chi nhánh</code>. Theo dõi chỉ số thật (Thích · Bình luận · Chia sẻ) và tắt/bật Bot 2 tầng (theo bài hoặc từng khách) để nhân viên tiếp quản 1-1.
    </td>
    <td width="50%" valign="top">
      <b>04 · Phễu khách hàng, Bám đuôi AI & Vision/VietQR</b><br/><br/>
      Tự mở hồ sơ tư vấn vào Flowable, phân bổ đều tư vấn viên theo chi nhánh, quản lý khách theo giai đoạn phễu và thống kê chủ đề được hỏi nhiều để tạo chiến dịch Remarketing 1 chạm. Tích hợp soạn tin bám đuôi AI, đọc ảnh/PDF báo giá bằng Vision AI và tạo mã thanh toán VietQR.
    </td>
  </tr>
</table>

> **Nguyên tắc vận hành:** AI chỉ chuẩn bị và hỗ trợ phản hồi trong khung tri thức được duyệt; con người giữ quyền phê duyệt cuối cùng, kiểm soát Bot theo từng bài/khách và có đầy đủ bằng chứng đối chiếu bằng SHA-256.

## Luồng hoạt động

1. **Nạp tri thức & Quy chế:** Sản phẩm/khóa học và điều khoản truyền thông được lưu trong Đồ thị tri thức (EKG) và Quy chế nội bộ.
2. **Soạn bài & Kiểm soát tự động:** Nhân viên nhập tóm tắt chiến dịch → AI tạo 2 bản A/B + Poster theo Skill nền tảng → Cổng kiểm soát quét giá, SĐT, liên kết và từ cấm.
3. **Phê duyệt & Niêm phong:** Trưởng phòng Marketing duyệt trên Facebook Preview (hoặc nhờ AI sửa nhanh theo góp ý) → Hệ thống niêm phong quyết định + SHA-256 ảnh vào `api.hop_den` và tự động đăng lên Facebook Fanpage.
4. **Chăm sóc 24/7 & Kiểm soát Bot:** Webhook ghi nhận bình luận và tin nhắn Messenger theo thời gian thực → Bot tư vấn đúng giá EKG hoặc tạm dừng để nhân viên trả lời trực tiếp ngay trong bảng chi tiết bài đăng.
5. **Chuyển đổi & Bám đuôi:** Khách để lại thông tin được đưa vào Phễu khách hàng và quy trình Flowable để tư vấn viên chăm sóc, bám đuôi AI và chốt đơn.

## Chạy nhanh

**Yêu cầu:** Docker 24+, Compose v2.20+, Node.js 22.18+, 4 GB RAM, 5 GB đĩa trống.

PlacetGrowth chạy trọn vẹn ở **2 chế độ**:
- **Chế độ Sandbox (mặc định):** Không cần khóa Facebook vẫn dùng đủ quy trình tạo bài AI → kiểm soát quy chế → duyệt BPMN → niêm phong SHA-256 → thử chat Bot ngay trên giao diện.
- **Chế độ Facebook thật:** Điền cấu hình `FB_*` trong `.env` và trỏ Webhook HTTPS của Meta App về `/webhook/facebook`.

```bash
git clone https://github.com/thanhheo7749-ui/placet-growth.git
cd placet-growth
./scripts/up.sh       # sinh .env, dựng Docker stack và nạp dữ liệu mẫu
./scripts/smoke.sh    # kiểm tra dịch vụ lõi và cổng zero-trust
```

Truy cập **[http://localhost:9080](http://localhost:9080)** (mật khẩu tài khoản thử là `DEMO_USER_PASSWORD` trong `.env`).

### Biến môi trường chính

Sao chép hoặc điều chỉnh từ [`.env.example`](.env.example) (tuyệt đối không commit tệp `.env`):

| Nhóm | Biến môi trường | Ghi chú |
|---|---|---|
| **Tổ chức** | `ORG_NAME`, `PUBLIC_URL` | Tên đơn vị hiển thị (ví dụ `EduFlow Academy`) và URL cổng truy cập |
| **Gemini AI** | `GEMINI_API_KEY`, `GEMINI_TEXT_MODEL`, `GEMINI_IMAGE_MODEL`, `GEMINI_VISION_MODEL` | Mặc định dùng `gemini-3.5-flash-lite` cho văn bản/Vision và chuỗi vẽ ảnh đa tầng |
| **Facebook Graph API** | `FB_PAGE_ID`, `FB_PAGE_NAME`, `FB_PAGE_ACCESS_TOKEN`, `FB_APP_SECRET`, `FB_VERIFY_TOKEN` | Bỏ trống để chạy Sandbox; điền đủ để đăng Fanpage thật và nhận Webhook HMAC |

### Lệnh phát triển & kiểm thử

```bash
cd app && npm ci                # cài phụ thuộc kiểm thử cục bộ (chỉ 1 lần)
cd app && npm test              # chạy bộ kiểm thử unit, parity, design và governance
cd app && npm run typecheck     # kiểm tra kiểu TypeScript toàn dự án
docker compose down             # dừng toàn bộ hệ thống
```

## Kiến trúc & Công nghệ

| Tầng | Thành phần | Vai trò trong PlacetGrowth |
|---|---|---|
| **Cổng & Định danh** | Apache APISIX 3.11, Keycloak 26 | SSO/OIDC, kiểm JWT zero-trust, giới hạn lưu lượng, nhận Webhook công khai |
| **Dữ liệu & Tệp** | PostgreSQL 17 + pgvector, PostgREST 12, SeaweedFS 3.80 | Phân quyền tận dòng (RLS), Đồ thị EKG, sổ cái Hộp đen SHA-256, lưu poster & media S3 |
| **Quy trình** | Flowable 7.1 | Phê duyệt truyền thông (BPMN 2.0 / DMN 1.3) và quy trình ghi danh/tư vấn khách hàng |
| **Ứng dụng & AI** | Node.js 22.18+, TypeScript (`strict`), Fastify 5, Vue 3, Tailwind CSS 4 | Studio Sáng tạo AI, Cổng kiểm soát EKG, Facebook Graph API & Messenger Bot, Phễu khách hàng |

```text
placet-growth/
├── app/
│   ├── server/truyen-thong/        # Backend: EKG/Quy chế, AI Media, Kiểm soát chống bịa số, FB/Bot, Phễu, VietQR
│   ├── web/src/features/truyen-thong/ # Frontend: Studio AI, Bài đăng & Giám sát Bot, Phễu khách, Kho Skill
│   ├── processes/                  # Quy trình BPMN 2.0 / DMN 1.3 (phê duyệt truyền thông, tư vấn, ghi danh)
│   ├── sql/                        # Migration CSDL (035–037: truyền thông, kho skill, phễu, kiểm soát bot 2 tầng)
│   └── goi/                        # Gói dữ liệu mẫu theo ngành (dao-tao, doanh-nghiep, ...)
├── platform/                       # Hạ tầng lõi: APISIX, Keycloak, PostgreSQL
├── scripts/                        # up.sh, doctor.sh, smoke.sh, reset-demo.sh
└── docker-compose.yml              # Stack lõi (app/compose.yml bổ sung ứng dụng PlacetGrowth)
```

## Mô hình AI

PlacetGrowth hỗ trợ linh hoạt AI đám mây và mô hình tự chủ trên máy chủ:

| Vai trò | Cấu hình mặc định | Cơ chế an toàn & dự phòng |
|---|---|---|
| **Văn bản & Bot hội thoại** | Gemini (`gemini-3.5-flash-lite`) | Chuỗi fallback tự động; mọi câu trả lời và caption đều qua Cổng kiểm soát EKG |
| **Poster đồ họa** | Gemini Image → Gemini Art Director SVG→PNG | Tự chuyển tầng SVG→PNG khi hết hạn mức ảnh bitmap, luôn bảo đảm có poster hiển thị |
| **Vision AI** | Gemini Vision (`gemini-3.5-flash-lite`) | Trích xuất thông tin từ ảnh/PDF báo giá để tạo biểu mẫu và mã VietQR |
| **Tùy chọn mở rộng từ lõi** | Ollama (`qwen3:4b-instruct`, `bge-m3`), Claude, chuẩn OpenAI | Bật qua biến môi trường trong [`.env.example`](.env.example) khi cần chạy hoàn toàn nội bộ |

## Lộ trình & Giới hạn

**Đang phát triển tiếp:**
- Tinh gọn giao diện tập trung cho luồng vận hành PlacetGrowth (tạm ẩn có công tắc khôi phục các mô-đun ERP cũ).
- Tải nhiều ảnh thật và đăng **Album nhiều ảnh** trực tiếp lên Facebook Fanpage.
- **Video AI Director:** phân tích video ngắn bằng Gemini Multimodal, tự viết caption A/B theo diễn biến và xem trước với hiệu ứng **Auto-Zoom Highlight** theo mốc giây quan trọng.

**Giới hạn hiện tại:**
- Một bản cài phục vụ một tổ chức (chưa hỗ trợ đa tổ chức trên cùng một cơ sở dữ liệu).
- Chế độ Facebook thật yêu cầu Fanpage quản trị và đường hầm/tên miền HTTPS công khai cho Webhook.
- Chưa có ứng dụng di động gốc (trên Windows khuyến nghị chạy Docker Desktop kết hợp PowerShell hoặc WSL2).

## Giấy phép

Mã nguồn phát hành theo **[Apache License 2.0](LICENSE)**, tuân thủ [REUSE 3.3](REUSE.toml).

PlacetGrowth kế thừa nền tảng lõi quy trình – dữ liệu nguồn mở từ **PlacetFlow**; chi tiết bản quyền và thư viện bên thứ ba được ghi nhận tại [NOTICE](NOTICE) và [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md).

<div align="center">
  <br/>
  <img src="docs/brand/logo.svg" alt="" width="28"/>
  <p><b>PlacetGrowth · Hệ điều hành Tăng trưởng & Truyền thông AI có Kiểm chứng</b></p>
  <p><a href="https://github.com/thanhheo7749-ui/placet-growth/issues">Báo lỗi</a> · <a href="CONTRIBUTING.md">Đóng góp</a> · <a href="SECURITY.md">Bảo mật</a> · <a href="https://github.com/thanhheo7749-ui/placet-growth#readme">Lên đầu trang</a></p>
</div>

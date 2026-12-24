<!-- SPDX-License-Identifier: Apache-2.0 -->
# Cấu hình

Tệp cấu hình, tên và từ ngữ của tổ chức, vai trò, nạp dữ liệu phòng ban từ CSV.

| Tệp | Nội dung |
|---|---|
| `.env` | Mật khẩu và bí mật, sinh bởi `scripts/init-env.sh`, không đưa lên git. `LLM_MODEL`, `LLM_URL` đổi được model hoặc dùng máy chủ tương thích OpenAI khác (vLLM); `LLM_PROVIDER=off` là không dùng AI: `init-env.sh` ghi dòng này vào `.env` mới, quy tắc vẫn kiểm tra hồ sơ, không việc nào chờ mô hình và màn hình không mời dùng AI; bỏ dấu `#` của một khối ở mục 3 thì khối đó thay dòng này. Không đặt biến thì là `ollama` (model chạy trên máy chủ, bật bằng profile `ollama`, không cần khóa API, tải xong model thì chạy không cần mạng, không có dữ liệu nào rời máy chủ); `LLM_FALLBACK=anthropic` cùng `ANTHROPIC_API_KEY` (khi `LLM_PROVIDER` là `ollama` hoặc để trống) giữ model tại chỗ làm chính, các lượt chạy xong trên máy chủ không gửi gì ra ngoài, chỉ khi một lượt gọi tại chỗ lỗi/sai định dạng (hoặc một phần AI vẽ quy trình bị loại bỏ) mới gửi nội dung của đúng lượt đó sang Claude và hiện nhãn **Dùng AI ngoài**; `WEB_ASSISTANT_LLM_PROVIDER=anthropic` (tùy chọn kèm `WEB_ASSISTANT_LLM_MODEL`, `WEB_ASSISTANT_ANTHROPIC_EFFORT`) cùng `ANTHROPIC_API_KEY` chỉ chuyển riêng **Trợ lý web** sang Claude trong khi Mattermost, sàng lọc hồ sơ, AI vẽ quy trình và tóm tắt bảng tác động/bản tin vẫn chạy theo cấu hình hệ thống `LLM_PROVIDER` (để trống thì Trợ lý web kế thừa cấu hình hệ thống); `LLM_PROVIDER=anthropic` cùng `ANTHROPIC_API_KEY` chuyển hẳn toàn hệ thống sang Claude và gửi nội dung của mọi lượt gọi AI (mô tả/ghi chú/dữ liệu sàng lọc và chữ PDF của hồ sơ, câu hỏi và dữ kiện đồ thị, chữ yếu tố tác động, mô tả quy trình/quy chế/bài học/nhãn danh mục, tên cột và dạng dữ liệu liên thông, hoặc `mo-ta.txt` cùng phòng ban/chức vụ/định mức của gói cài) tới Anthropic. `LLM_PROVIDER=openai` cùng `OPENAI_API_KEY`, `OPENAI_MODEL` và `OPENAI_BASE_URL` (bỏ trống là `https://api.openai.com/v1`; Gemini là `https://generativelanguage.googleapis.com/v1beta/openai`, OpenRouter là `https://openrouter.ai/api/v1`) dùng một dịch vụ theo chuẩn OpenAI có gọi công cụ, gửi cùng nội dung đó tới nhà cung cấp đã chọn; chất lượng chưa được đo, thiếu khóa hoặc tên model thì các việc AI báo "không khả dụng" và trang Trạng thái hệ thống báo thiếu. Chỉ có khóa mà không đặt `LLM_PROVIDER`, `LLM_FALLBACK` hay `WEB_ASSISTANT_LLM_PROVIDER` (hoặc đặt `LLM_FALLBACK` mà thiếu khóa) thì vẫn chỉ dùng model tại chỗ. Ba khối chọn AI có sẵn ở mục 3 của `.env.example`; `init-env.sh` chép chúng vào `.env` mới ([Mô hình AI và kết quả đo](../AI_EVALUATION.md)) |
| `.env`: `PUBLIC_URL`, `ORG_NAME` | `PUBLIC_URL` (mặc định `http://localhost:9080`) là địa chỉ điểm vào chung của hệ thống, issuer của token Keycloak (`${PUBLIC_URL}/auth/realms/placetflow`), và địa chỉ in vào mã QR cùng dòng "Kiểm tra tính xác thực tại"; `ORG_NAME` là tên ban đầu của tổ chức (vẫn đọc `SCHOOL_NAME` nếu chưa đặt `ORG_NAME`). Giữ biến này, ứng dụng cần nó khi khởi động; đổi tên ở màn hình **Tên tổ chức**, và đừng sửa `ORG_NAME` sau khi đã cấp giấy nào, vì trang kiểm chứng dùng nó cho các giấy cấp trước khi tên được niêm phong trong sổ. Đổi xong chạy `docker compose up -d --wait` |
| `.env`: `KEYCLOAK_MODE` | Để trống là `start-dev` (bản demo, như trước); `start` chạy Keycloak chế độ production, đặt sau proxy HTTPS với `PUBLIC_URL=https://...` ([bước 3](DEPLOY_FOR_ORGANIZATION.md#bước-3-khởi-động)). Giá trị khác thì `scripts/up.sh` dừng; chế độ không khớp `PUBLIC_URL` thì `scripts/doctor.sh` cảnh báo |
| `.env`: `QUAN_TRI_PASSWORD` | Mật khẩu của `quan.tri` trên bản sạch, `init-env.sh` sinh cho `.env` mới. Keycloak nạp nó một lần khi dựng realm; đổi mật khẩu trong Keycloak thì sửa cả dòng này cho các script. Thiếu dòng này (`.env` cũ) thì `quan.tri` và các script dùng `DEMO_USER_PASSWORD` |
| `.env`: `PLACETFLOW_URL`, `KC_ADMIN_URL` | Tùy chọn cho script chạy trên máy chủ. `PLACETFLOW_URL` là địa chỉ cổng mà `smoke.sh`, `import-csv.sh`, `deploy-process.sh` gọi (để trống là `PUBLIC_URL`, rồi `http://localhost:9080`); không gọi được thì script báo cần đặt biến nào. `KC_ADMIN_URL` (mặc định `http://127.0.0.1:8081/auth`) là trang quản trị Keycloak mà `setup-chat.sh`, `cai-goi.sh`, `e2e-sach.sh` gọi |
| `.env`: `DEMO_ORG` | `doanh-nghiep` (doanh nghiệp mẫu) là mặc định; `truong` chạy demo trường học (dữ liệu và tài khoản riêng), do `scripts/init-env.sh --truong` đặt. Chỉ được đọc khi có dữ liệu demo (xem [Nâng cấp](UPGRADING.md)) |
| `.env`: `DEMO_DATA`, `KEYCLOAK_REALM_FILE` | Mặc định là bản demo của doanh nghiệp mẫu (dữ liệu mẫu, realm `realm-doanh-nghiep.json`); demo trường học dùng `realm-placetflow.json`. Đơn vị khác dùng `scripts/init-env.sh --sach "<Tên đơn vị>"` để chạy không dữ liệu mẫu, xem [Dùng cho một tổ chức khác](../guides/DEPLOY_FOR_ORGANIZATION.md) |
| `platform/keycloak/realm-doanh-nghiep.json`, `realm-placetflow.json` | Realm `placetflow` của doanh nghiệp mẫu và của demo trường học: client, vai trò, user thử |
| `app/processes/*.bpmn20.xml` | Quy trình được BFF triển khai lúc khởi động (nếu chưa có) |
| `app/sql/*.sql` | Bảng của Tầng 2, chạy mỗi lần `up` (an toàn khi chạy lại) |
| `platform/apisix/apisix.yaml` | Tuyến đường và plugin của cổng |
| `app/server/integrations/apps.json` | Các ứng dụng dùng chung một lần đăng nhập, mở từ menu tài khoản, xem [Ứng dụng trong menu tài khoản](#ứng-dụng-trong-menu-tài-khoản) |
| `.env`: `MCP_ENABLED=1` | Bật cửa MCP, xem [Cửa MCP](#cửa-mcp-claude-chatgpt) |
| `.env`: `COMPOSE_PROFILES=chat` | Bật Chat nội bộ, xem [Chat nội bộ](#chat-nội-bộ-mattermost) |
| `.env`: `COMPOSE_PROFILES=plugin-mst`, `PLUGIN_MST_SECRET` | Bật plugin mẫu kiểm mã số thuế, xem [Plugin mẫu](#plugin-mẫu-kiểm-mã-số-thuế) |
| `platform/postgres/init.sh` | Cơ sở dữ liệu và role, chạy một lần khi volume còn trống |


## Chọn riêng mô hình cho Trợ lý web (tùy chọn)

Khi muốn giữ hệ thống (sàng lọc hồ sơ, Mattermost, AI vẽ quy trình, tóm tắt tác động/bản tin, gợi ý gói và liên thông) chạy tại chỗ bằng Ollama nhưng dùng Claude Haiku 5.5 riêng cho khung **Trợ lý web**:

### Bật riêng Haiku cho Trợ lý web

Thêm vào `.env` rồi khởi động lại dịch vụ `app` (`docker compose up -d app`):

```bash
LLM_PROVIDER=ollama
WEB_ASSISTANT_LLM_PROVIDER=anthropic
WEB_ASSISTANT_LLM_MODEL=claude-haiku-5-5   # tùy chọn; bỏ trống sẽ kế thừa ANTHROPIC_MODEL
WEB_ASSISTANT_ANTHROPIC_EFFORT=low         # tùy chọn; bỏ trống sẽ kế thừa ANTHROPIC_EFFORT
ANTHROPIC_API_KEY=<khóa API Anthropic>
```

### Tắt / quay lại kế thừa mặc định hệ thống

Xóa hoặc để trống cả ba biến `WEB_ASSISTANT_LLM_PROVIDER`, `WEB_ASSISTANT_LLM_MODEL`, `WEB_ASSISTANT_ANTHROPIC_EFFORT` trong `.env`, rồi chạy lại `docker compose up -d app`. Khi bỏ trống, Trợ lý web tự động kế thừa đúng `LLM_PROVIDER`, `LLM_MODEL` / `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT` và `LLM_FALLBACK` của hệ thống.

### Bảng phân luồng provider theo từng lời gọi (khi `LLM_PROVIDER=ollama` và `WEB_ASSISTANT_LLM_PROVIDER=anthropic`)

| Luồng / Lời gọi | Provider thực thi | Ghi chú bộ nhớ đệm & quyền |
|---|---|---|
| Trợ lý web — câu chức năng, quyền, điều kiện duyệt nhanh (`kha-nang.ts`) | **Luật (0 lượt AI)** | Không gọi model, không quét `/api/tasks` |
| Trợ lý web — chuẩn bị ngữ cảnh trang (`docTrang`: `hop-viec`, `ho-so`, `tong-quan`) | **Không gọi AI (0 lượt AI)** | Đọc `/api/tasks/:id/impact?gon=1` và `/api/ban-tin?gon=1` nên bỏ qua tóm tắt AI thừa; `readAs` nhớ đệm trong cùng lượt |
| Trợ lý web — hỏi đáp (`hoi-dap-plan`, `hoi-dap-answer`) | **Anthropic (`WEB_ASSISTANT_LLM_*`)** | Dữ liệu vẫn đọc theo quyền RLS của người hỏi; không dùng cache kết quả hỏi đáp |
| Trợ lý web — soạn/sửa nháp (`chon_quy_trinh`, `draftForm`, `cap_nhat_nhap`) | **Anthropic (`WEB_ASSISTANT_LLM_*`)** | Chỉ tạo/cập nhật bản nháp; sửa 1 mục rõ ràng chạy bằng luật (0 AI); người dùng tự kiểm và bấm Gửi |
| Trợ lý web — phân loại việc (`phan-loai.ts`) và soạn yêu cầu bổ sung (`soan-y-kien`) | **Anthropic (`WEB_ASSISTANT_LLM_*`)** | Gọi nội bộ `/api/tasks/:id/clarification` kèm token tiến trình không giả mạo được; vẫn kiểm quyền `allowedTask` + `isReview` |
| Tìm kiếm ngữ nghĩa (`EMBED_MODEL`, `bge-m3`) | **Ollama tại chỗ (`EMBED_URL`)** | Vector hóa không gửi văn bản ra ngoài |
| Trợ lý trên Chat nội bộ (Mattermost `troLyChat`) | **Hệ thống (`LLM_PROVIDER`, Ollama)** | Tách khỏi cấu hình Trợ lý web |
| Sàng lọc hồ sơ (`ai-screen`, `POST /api/agent/preflight`) | **Hệ thống (`LLM_PROVIDER`, Ollama)** | Toàn bộ chữ hồ sơ và chữ PDF ở lại máy chủ |
| AI vẽ quy trình (`POST /api/admin/builder/suggest`) & gợi ý gói (`goi/de-xuat`) | **Hệ thống (`LLM_PROVIDER`, Ollama)** | `goi/de-xuat` có cache SHA-256 trong bộ nhớ (lần 2 trùng tệp = 0 lượt AI) |
| Nút **Điền giúp** trên biểu mẫu (`POST /api/processes/:id/draft`) & nút **Gợi ý câu hỏi** trên trang duyệt (`POST /api/tasks/:id/clarification` trực tiếp) | **Hệ thống (`LLM_PROVIDER`, Ollama)** | Không bị ảnh hưởng bởi cấu hình Trợ lý web |
| Tóm tắt bảng tác động (`GET /api/tasks/:id/impact/tom-tat`) & bản tin (`GET /api/ban-tin/tom-tat`) | **Hệ thống (`LLM_PROVIDER`, Ollama)** | Có bộ nhớ đệm trong `narrate.ts` (tối đa 200 mục): lần đầu gọi Ollama, lần sau trùng yếu tố trả từ cache (**0 lượt AI**) |

### Phạm vi dữ liệu gửi ra ngoài khi chỉ bật Haiku cho Trợ lý web

- **Có gửi tới Anthropic:** câu hỏi của người dùng trên Trợ lý web và lượt hội thoại trước (`truoc`), danh mục tên/mã đơn vị–quy trình–loại chi–nhà cung cấp người đó được xem (khóa nhà cung cấp đã ẩn thành `ncc-<n>`), các dữ kiện đồ thị/trang đã lọc qua danh sách trắng theo quyền RLS của người hỏi, tên/mô tả/biểu mẫu các quy trình người đó được phép gửi (khi soạn/sửa nháp), và các trường hồ sơ đã lọc danh sách trắng cùng ý hướng của người duyệt (khi dùng Trợ lý web soạn yêu cầu bổ sung).
- **Không gửi tới Anthropic (ở lại máy chủ):** nội dung tệp PDF đính kèm và bước sàng lọc `ai-screen`, toàn bộ hội thoại Mattermost, mô tả quy trình trong AI vẽ quy trình và gói cài đặt, văn bản dùng để vector hóa (`EMBED_MODEL`), tóm tắt tác động/bản tin của màn hình, mật khẩu/khóa API/số tài khoản gốc của nhà cung cấp/tên đăng nhập người gửi, và mọi câu trả lời bằng luật (`kha-nang.ts`).
- **Xử lý sự cố khóa/mạng:** nếu đặt `WEB_ASSISTANT_LLM_PROVIDER=anthropic` nhưng thiếu `ANTHROPIC_API_KEY`, máy chủ từ chối ngay trong bộ nhớ (không mở kết nối mạng ra ngoài, ghi một cảnh báo khởi động), Trợ lý web hạ về câu mẫu/biểu mẫu trống an toàn; mất mạng tới Anthropic xử lý tương tự. Trong cả hai tình huống, các câu luật của Trợ lý web và toàn bộ tính năng hệ thống trên Ollama (Mattermost, sàng lọc, AI vẽ quy trình) vẫn chạy bình thường.

## Tên và từ ngữ của tổ chức

Dùng được ngay với các từ chuẩn, không cần cấu hình gì trước. Người có vai trò `ban-giam-doc` đổi tên tổ chức, 10 từ thường gặp (hồ sơ, đề nghị, văn bản, quy trình, người gửi, người duyệt, người nhận, đơn vị, phòng ban, việc cần làm) và công tắc in quốc hiệu ở màn hình **Tên tổ chức**. Khi chưa ai lưu ở **Tên tổ chức**, giấy in quốc hiệu, trừ bản demo doanh nghiệp (`DEMO_ORG=doanh-nghiep`): phiếu duyệt nội bộ của công ty không mang quốc hiệu, và gói `app/goi/doanh-nghiep` cũng tắt. Thay đổi chỉ áp dụng cho giấy cấp từ nay. Tên dài từ 1 đến 100 ký tự sau khi cắt khoảng trắng, không chứa ký tự không hiển thị gì và phải có ít nhất một chữ cái hoặc chữ số. Giới hạn:

- Văn bản do AI viết không đổi theo từ ngữ: màn hình có thể ghi "phiếu yêu cầu" trong khi lý do của AI ghi "hồ sơ"; lời nhắc của AI được giữ nguyên như đã đo.
- Trang đăng nhập không hiện tên tổ chức.
- Trang kiểm chứng công khai và các thông báo chỉ dành cho quản trị (`validate.ts`, `ownership.ts`, `deploy.ts`) giữ từ mặc định.
- Ai giữ vai trò `ban-giam-doc` cũng điều khiển màn hình này, tức tên được niêm phong trên giấy mới.
- Nếu đọc cấu hình lỗi đúng lúc cấp giấy, bước `issue` bị từ chối và đề nghị quay về người duyệt; không có thử lại tự động.
- Hai cột "trong 7 ngày" của `dinh_muc_con_lai` chỉ đếm `duyet-to-trinh`, nên không được đăng ký cho tổ chức khác.
- Mã trên thẻ của người duyệt chỉ được đổi thành tên khi nằm ở cột `don_vi` (tên đơn vị) hoặc cột trong `cot_nhom_duyet` (nhãn vai trò); cột text khác hiện nguyên mã, trừ khi nguồn khai `gia_tri`.
- Bước ghi sổ ngân sách hay nâng cấp duyệt sau phê duyệt trên quy trình mới không tạo được trong biểu mẫu, ngoài mẫu cột đánh dấu.
- Người duyệt thấy mọi cột đã đăng ký của nguồn được chọn; biểu mẫu nói rõ điều này trước khi chọn.
- Trên bản demo không tài khoản nào mở được `duyet-to-trinh` trong trình thiết kế, vì không quản trị viên nào giữ `ban-giam-doc`.


## Thêm vai trò


Một vai trò (phòng ban, nhóm duyệt, nhóm quản lý quy trình) cần có ở hai nơi:

1. **Keycloak:** thêm vai trò vào `roles.realm` của tệp realm đang dùng (`KEYCLOAK_REALM_FILE`, mặc định `platform/keycloak/realm-doanh-nghiep.json`; bộ mẫu trường: `realm-placetflow.json`) (kèm `description`) và gán cho tài khoản (`realmRoles`), rồi nhập lại realm ([Nâng cấp bản cài cũ](UPGRADING.md)); hoặc tạo trực tiếp ở trang quản trị Keycloak.
2. **Bảng nhãn `api.vai_tro`:** thêm một dòng `(ma, ten, phong_ban)` vào `app/sql/005_vai_tro.sql`: `ma` là mã vai trò, `ten` chép `description` của realm, `phong_ban` là phòng ban (để trống nếu không thuộc phòng nào). Tệp chạy lại mỗi lần `docker compose up -d`, an toàn khi chạy lại.

Giao diện hiện `ten` thay cho mã ở dòng đơn vị dưới logo (ưu tiên vai trò có `phong_ban`, ví dụ `tp.mkt` hiện "Trưởng phòng Marketing"), người được gửi của danh mục quy trình, nhóm quản lý ở trang Quản lý quy trình và thông báo từ chối tải lên; vai trò thiếu dòng trong `api.vai_tro` hiện nguyên mã. Trang **Vai trò** (người có `quan-tri-he-thong`) tạo vai trò và đặt nhãn mà không cần SQL; vai trò duyệt của đơn vị do trang **Đơn vị** tạo. Người duyệt đọc tên đơn vị và nhãn vai trò thay cho mã ở cột `don_vi` và các cột `cot_nhom_duyet` của nguồn dữ liệu, tự động (xem [hướng dẫn](../guides/ADD_A_PROCESS.md)).


## Nạp dữ liệu phòng ban từ CSV

Ví dụ của doanh nghiệp mẫu: sổ chi một năm của Phòng Tài chính.

```bash
./scripts/import-csv.sh tc_so_chi_cu app/data/doanh-nghiep/so-chi-cu.csv
```

Tệp đi vào silo của Phòng Tài chính qua view `tc_so_chi_cu`. Dòng đầu là tên cột: `ma` (bắt buộc, khóa chính), `ngay` (`YYYY-MM-DD`), `don_vi`, `nguoi_gui`, `quy_trinh`, `loai_chi`, `nha_cung_cap` (mã số thuế hoặc tên), `so_tien` (lớn hơn 0), `ket_qua` (`duyet`, `tu-choi`, `bo-sung`), `ly_do`, `nguoi_duyet`. Các dòng đã duyệt của năm hiện tại được trừ vào định mức còn lại của đơn vị. Trưởng đơn vị cũng tự tải tệp CSV của phòng mình ở trang **Liên thông** mà không cần lệnh này.

Bộ mẫu trường: danh sách sinh viên.


```bash
./scripts/import-csv.sh dt_sinh_vien app/data/students-sample.csv
```

Tệp đi vào silo của Phòng Đào tạo qua view `dt_sinh_vien`. Dòng đầu của tệp CSV là tên cột: `student_id` (bắt buộc, khóa chính), `full_name` (bắt buộc), `birth_date` (`YYYY-MM-DD`), `class_name`, `faculty`, `email`, `status` (`dang-hoc`, `bao-luu`, `thoi-hoc`, `tot-nghiep`). Kỷ luật là dữ liệu của Phòng CTSV (`ctsv.ho_so`), không nhập qua tệp này. Sinh viên đã có MSSV thì được cập nhật, chưa có thì thêm mới, nên nạp lại cùng tệp không sinh dòng trùng. Script dùng token dịch vụ của `placetflow-bff`, thoát với mã khác 0 và in lỗi khi tệp không tồn tại, tên bảng không khớp `[a-z_]+` hoặc cổng API trả lỗi.


## Gọi thẳng API dữ liệu

Lấy token và gọi API dữ liệu trực tiếp:

```bash
set -a; . ./.env; set +a
TOKEN=$(curl -s http://localhost:9080/auth/realms/placetflow/protocol/openid-connect/token \
  -d grant_type=password -d client_id=placetflow-web -d username=nv.mkt \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
curl -H "Authorization: Bearer $TOKEN" http://localhost:9080/data/
```

## Chat nội bộ (Mattermost)

Chat tắt mặc định. Để bật:

1. Thêm dòng `COMPOSE_PROFILES=chat` vào `.env`.
2. Chạy `./scripts/up.sh`. Lệnh dựng Mattermost sau `/chat` rồi chạy `scripts/setup-chat.sh` (chạy lại bao nhiêu lần cũng được, không in bí mật nào):
   - thêm client `placetflow-chat` vào Keycloak;
   - tạo `chat-admin`, quản trị Mattermost không ai đăng nhập vào, để người đăng nhập đầu không thành quản trị;
   - tạo bot `placetflow` và ghi token của bot vào `.env` (`MATTERMOST_BOT_TOKEN`).

Người dùng mở **Ứng dụng** → **Chat** và vào thẳng bằng phiên đăng nhập PlacetFlow. Mattermost bản miễn phí chỉ có đăng nhập một lần kiểu "GitLab", nên PlacetFlow trỏ kiểu đó sang Keycloak; BFF trả thông tin người dùng (`/api/chat/user`). Tài khoản Chat được tạo ở lần mở đầu. Đăng nhập bằng mật khẩu riêng của Mattermost bị tắt.

Bot `placetflow`:

- Mỗi vai trò có cột **Phòng ban** (trang **Vai trò**) có một kênh riêng tư, tên `<phòng ban> · <tên vai trò>` (ví dụ "Phòng Kế toán · Kế toán trưởng"). Trong vòng một phút, bot đưa người có vai trò đó vào kênh và đưa người mất vai trò ra. Kênh tạo dưới tên cũ, hoặc vai trò đổi tên, được bot đổi tên theo.
- Việc chờ duyệt được đăng vào kênh của nhóm duyệt mà quy trình khai báo, kèm link mở việc. Mỗi hồ sơ là một luồng; kết quả cuối được trả lời vào luồng đó. Quy trình tạo bằng trình thiết kế cũng được báo, không cần cấu hình thêm.
- Người gửi nhận tin nhắn riêng khi phải bổ sung, khi được duyệt và khi bị từ chối (kèm lý do). Người chưa mở Chat lần nào thì không nhận được tin.
- Người có vai trò `quan-tri-he-thong` là quản trị Mattermost.
- Tin được ghi vào bảng `api.chat_outbox` trước khi gửi; Chat tạm dừng thì bot thử lại tối đa 8 lần.

Giới hạn: đăng xuất khỏi PlacetFlow không đăng xuất Chat (bản miễn phí không nhận tín hiệu đăng xuất từ Keycloak); phiên Chat tự hết sau 12 giờ. Mattermost dùng thêm khoảng 1 GB RAM.

## Danh mục plugin

Ba biến trong `.env` (xem [ADR 0014](../adr/0014-danh-muc-plugin.md), [catalog/README.md](../../catalog/README.md)):

| Biến | Ý nghĩa |
|---|---|
| `PLUGIN_CATALOGS` | Danh sách link `index.json` cách nhau bằng dấu phẩy (https). Để trống thì không có danh mục trực tuyến; gói ngoại tuyến vẫn nhập được. Danh mục chính thức: `https://raw.githubusercontent.com/giabuh/PlacetFlow/main/catalog/index.json` |
| `PLUGIN_TRUSTED_KEYS` | Danh sách `<keyId>:<khóa công khai Ed25519 thô 32 byte, base64>` cách nhau bằng dấu phẩy. Danh mục ký bằng khóa không có trong danh sách bị từ chối. `scripts/init-env.sh` thêm khóa chính thức vào `.env` mới; `.env` đã có không bị đổi |
| `PLUGIN_CATALOG_HTTP_HOSTS` | Tên máy được dùng `http://` (bản sao trong mạng nội bộ). Mặc định trống: chỉ https |

Thêm kho cộng đồng cạnh danh mục chính thức (khóa lấy ở `https://<kho>/api/trust`, dạng `<keyId>:<khóa công khai>`; tin kho này là lựa chọn của doanh nghiệp, `init-env.sh` không tự thêm):

```
PLUGIN_CATALOGS=https://raw.githubusercontent.com/giabuh/PlacetFlow/main/catalog/index.json,https://<kho>/catalog/index.json
PLUGIN_TRUSTED_KEYS=338724b62ee33b61:BDbgmpuswtIytOczFyIBGAW2mZNrLzY7diprrDb25c4=,<keyId>:<khóa công khai của kho>
```

Địa chỉ nội bộ (loopback, mạng riêng) và chuyển hướng bị từ chối, trừ tên máy trong `PLUGIN_CATALOG_HTTP_HOSTS`: các tên đó được dùng `http://` và không bị kiểm địa chỉ nội bộ (dành cho bản sao trong mạng LAN). Chỉ liệt kê máy do chính bạn quản lý.

Danh mục được tải lại khi BFF khởi động và mỗi 24 giờ; mở trang Plugin chỉ tải lại nếu đã quá 10 phút (mốc này nằm trong bộ nhớ, khởi động lại thì tính lại). Danh mục bị bỏ khỏi `PLUGIN_CATALOGS` sẽ bị xóa ở lần tải lại bắt buộc kế tiếp (khởi động hoặc nút làm mới), và các plugin của nó biến khỏi danh sách. Đổi `.env` thì khởi động lại BFF.

## Plugin mẫu kiểm mã số thuế

Profile `plugin-mst` chạy dịch vụ mẫu `plugins/mst-check` (chỉ khi bật). Dịch vụ cần secret của client `plugin-mst-check`, nên làm theo thứ tự (chi tiết ở [README của plugin](../../plugins/mst-check/README.md)):

1. Cài `plugins/mst-check/plugin.json` ở trang quản trị Plugin và chép secret (hiện một lần). Nếu trang trả `secret` là `null`, bấm "Cấp lại secret".
2. Ghi vào `.env`: `PLUGIN_MST_SECRET=<secret>` và thêm `plugin-mst` vào `COMPOSE_PROFILES` (nối bằng dấu phẩy, ví dụ `COMPOSE_PROFILES=chat,plugin-mst`). Secret rỗng thì dịch vụ ghi một dòng cảnh báo rồi đứng chờ, không nhận việc và không làm `scripts/up.sh` báo lỗi; có secret rồi thì chạy lại `scripts/up.sh` để dựng lại dịch vụ.
3. `./scripts/up.sh` hoặc `docker compose up -d --build plugin-mst`.

Dịch vụ lấy token ở địa chỉ nội bộ `http://keycloak:8080/auth/...` và gọi BFF qua `http://gateway:9080`; realm đặt `frontendUrl` nên issuer của token vẫn đúng.

Quyền để BFF tạo client plugin: tài khoản dịch vụ `placetflow-users` cần `view-clients` và `manage-clients` của `realm-management`. File realm có sẵn các quyền này, nhưng chỉ được nhập một lần, nên `scripts/setup-plugin.sh` cấp thêm cho realm đã tồn tại và `scripts/up.sh` tự chạy nó (an toàn khi chạy lại, không in secret). Cổng APISIX chỉ cho `placetflow-users` đọc và tạo client có tên `plugin-*`: `GET /clients` bắt buộc `?clientId=plugin-*`, và `POST /clients` bị kiểm thân (`id` bằng `clientId`, các cờ khóa chặt cố định). Một client `plugin-<id>` đã có sẵn mà chưa khóa chặt bị từ chối khi cài plugin.

## Tài khoản và mật khẩu

File realm đặt sẵn các quy định dưới đây cho bản cài mới. `scripts/setup-accounts.sh` (do `scripts/up.sh` tự chạy, an toàn khi chạy lại, không in mật khẩu) đặt chúng cho realm đã có:

- **Họ tên và email chỉ người quản trị sửa được.** Tên cạnh một quyết định, trong nhật ký quyết định và trong tin nhắn lấy từ danh sách nhân sự (`ns_can_bo`); người chưa có trong danh sách hiện bằng tên đăng nhập. Tên trong token không bao giờ được dùng cho việc này.
- **Mật khẩu có ít nhất 8 ký tự, không trùng tên đăng nhập hay email.** Mật khẩu cũ ngắn hơn vẫn dùng được cho tới khi đổi. Quy định mật khẩu do bạn tự đặt trong Keycloak được giữ nguyên.
- **Nhập sai 10 lần thì tạm khóa 1 phút**, mỗi lần sau lâu hơn, nhiều nhất 15 phút, không bao giờ khóa hẳn. Ai biết tên đăng nhập cũng có thể cố tình làm tài khoản đó tạm khóa; mở khóa ngay ở trang quản trị Keycloak, **Users**, chọn người đó, **Unlock**.

**Quên mật khẩu.** Trang đăng nhập nhắc người dùng nhờ người quản trị hệ thống, người này đặt mật khẩu tạm ở **Người dùng**. Muốn người dùng tự đặt lại qua email: mở trang quản trị Keycloak, realm `placetflow`, **Realm settings**, điền máy chủ thư ở thẻ **Email** (bấm **Test connection**), rồi bật **Forgot password** ở thẻ **Login**. Trang đăng nhập khi đó hiện đường dẫn **Quên mật khẩu?** thay cho câu nhắc, và thư gửi đi bằng tiếng Việt. Đừng bật khi chưa có máy chủ thư: người dùng sẽ chờ một email không bao giờ tới.

## Xác thực bằng passkey (vân tay / Face ID)

`scripts/setup-passkey.sh` (do `scripts/up.sh` tự chạy, an toàn khi chạy lại, mỗi bước in một dòng, "không đổi" nếu đã có) chuẩn bị Keycloak để một bước xử lý có thể đòi người duyệt xác nhận lại bằng passkey:

- Đặt bản đồ mức xác thực của realm `placetflow`: `pw` = mức 1 (mật khẩu; đăng nhập Google tính là mức 1 chưa được thử), `passkey` = mức 2.
- Bật thao tác đăng ký passkey (WebAuthn không mật khẩu; không bắt buộc với ai) và đặt chính sách: tên `PlacetFlow`, bắt buộc xác minh người dùng, khóa lưu trên thiết bị.
- Tạo luồng đăng nhập `placetflow-buoc-them` (bản sao luồng `browser` có thêm hai nhánh theo mức) và gắn làm luồng đăng nhập của realm. Mức 1 là mật khẩu, rồi mã OTP nếu người dùng đã cài ứng dụng xác thực (giữ như luồng `browser` cũ); mức 2 luôn hỏi lại passkey.

Người dùng không thấy gì khác cho tới khi một quy trình đòi passkey: đăng nhập thường vẫn bằng mật khẩu hoặc Google, token cấp bằng mật khẩu (direct grant) không đổi. File realm không bị sửa; script áp dụng cho cả cài mới và cài cũ. Cần Keycloak đang chạy, nếu không script thoát với mã lỗi (`up.sh` chỉ cảnh báo, chạy lại sau).

Script kiểm tra cả cấu trúc luồng `placetflow-buoc-them` trước khi gắn: cấu hình mức hoặc thời hạn bị lệch thì tự sửa và in ra; luồng sai cấu trúc mà chưa gắn thì xóa và dựng lại; luồng sai mà đang gắn thì script thoát lỗi, không tự sửa (chạy `--undo` rồi kiểm tra trong trang quản trị Keycloak). Bị ngắt giữa chừng, script xóa luồng dở dang.

Hoàn tác: `./scripts/setup-passkey.sh --undo` gắn lại luồng `browser` có sẵn (một lệnh, luồng tùy biến vẫn còn); chạy `./scripts/setup-passkey.sh` để bật lại. `scripts/up.sh` chạy lại `setup-passkey.sh` ở mỗi lần khởi động, nên `--undo` một mình chỉ có tác dụng đến lần `up.sh` sau. Muốn tắt hẳn, đặt `PASSKEY_STEP_UP=off` trong `.env`: `up.sh` bỏ qua script, in một dòng báo đang tắt, rồi chạy `--undo` một lần để gắn lại luồng cũ. Xóa dòng đó (hoặc đặt `on`) để bật lại. Khi tắt, bước đòi passkey không xác thực được nên không duyệt được.

### Người dùng mất thiết bị passkey

Đăng ký passkey mới cần đăng nhập mức passkey bằng passkey cũ, nên người đã mất hoặc đổi điện thoại không tự đăng ký lại được. Quản trị viên xóa passkey cũ của họ:

1. Mở trang quản trị Keycloak (`http://127.0.0.1:${KEYCLOAK_ADMIN_PORT:-8081}/auth/admin`, chỉ trên máy chủ), chọn realm `placetflow`, **Users**, chọn người đó, thẻ **Credentials**.
2. Xóa mục **Passkey** / WebAuthn không mật khẩu (loại `webauthn-passwordless`).
3. Người đó đăng nhập bình thường rồi đăng ký lại ở **Tài khoản và mật khẩu** trong menu tài khoản.

Tương đương bằng dòng lệnh (đăng nhập `kcadm` trong container như `setup-passkey.sh` làm):

```bash
docker compose exec -T keycloak sh -c '/opt/keycloak/bin/kcadm.sh config credentials --server http://localhost:8080/auth --realm master --user admin --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"'
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh get users -r placetflow -q username=<tên-đăng-nhập> --fields id
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh get users/<id>/credentials -r placetflow   # tìm "id" của mục type webauthn-passwordless
docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh delete users/<id>/credentials/<credId> -r placetflow
```

### Địa chỉ quản trị Keycloak

`scripts/setup-plugin.sh` và dòng địa chỉ cuối `scripts/up.sh` đọc `KEYCLOAK_ADMIN_PORT` (mặc định `8081`) hoặc cả địa chỉ `KEYCLOAK_ADMIN_URL` (mặc định `http://127.0.0.1:8081/auth`) từ `.env`. Đặt khi cổng quản trị của bạn khác, ví dụ hai bản cài chạy cạnh nhau. `scripts/setup-passkey.sh` không dùng hai biến này: nó chạy `kcadm` bên trong container Keycloak của dự án compose hiện tại.

## Cửa MCP (Claude, ChatGPT)

Cửa MCP cho người dùng nối Claude hoặc ChatGPT vào PlacetFlow rồi làm việc bằng lời, dưới quyền của chính họ. Tắt mặc định. Để bật:

1. Thêm dòng `MCP_ENABLED=1` vào `.env`.
2. Chạy `./scripts/up.sh`. Lệnh chạy `scripts/setup-mcp.sh` (chạy lại bao nhiêu lần cũng được, không in bí mật nào):
   - tạo client công khai `placetflow-mcp` "Trợ lý AI (Claude, ChatGPT)" trong Keycloak, hoặc cập nhật nếu đã có: luồng chuẩn với PKCE S256, có màn hình đồng ý, token không mang vai trò nào, audience `${PUBLIC_URL}/mcp`, địa chỉ chuyển hướng của claude.ai, chatgpt.com, `http://localhost/*` và `http://127.0.0.1/*`; `offline_access` là scope tùy chọn;
   - bật phát hiện dò mật khẩu của realm;
   - cấp quyền đổi token cho `placetflow-bff` (dùng chung với `setup-chat.sh` qua `scripts/kc-token-exchange.sh`), nên cửa chạy được khi hồ sơ chat tắt.

   Chạy lại sau khi `PUBLIC_URL` đổi chỉ cập nhật audience; nó không dời một bản cài sang địa chỉ mới (đó vẫn là bước thủ công của [Nâng cấp](UPGRADING.md)).
3. Trang **Ứng dụng** có ô **Kết nối trợ lý AI** (mở `#/ket-noi-ai`): địa chỉ, mã client, các bước cho Claude và ChatGPT, việc trợ lý làm được và không làm được, cách ngắt kết nối.

Địa chỉ của cửa luôn là `${PUBLIC_URL}/mcp`, một bản cài một địa chỉ.

**Địa chỉ HTTPS công khai (cho claude.ai và ChatGPT).** Hai dịch vụ này gọi từ đám mây của họ, nên `PUBLIC_URL` phải là một địa chỉ HTTPS tới được từ Internet, đặt trước cổng APISIX (`:9080`). Địa chỉ của một bản cài được cố định ở lần chạy đầu (`frontendUrl` của realm, địa chỉ chuyển hướng của client web), nên:

- Dùng tên máy không đổi: một tunnel Cloudflare có tên trên tên miền của tổ chức (`cloudflared tunnel create`, `cloudflared tunnel route dns` rồi cho `ingress` trỏ tới `http://localhost:9080`). Đặt `PUBLIC_URL=https://<tên máy>` trong `.env` trước lần chạy đầu.
  Các bước với tunnel có tên (một lần, trên máy chạy PlacetFlow):
  ```bash
  cloudflared tunnel login
  cloudflared tunnel create placetflow
  cloudflared tunnel route dns placetflow <tên máy>      # <tên máy> là host trên tên miền của bạn
  cloudflared tunnel run --url http://localhost:9080 placetflow   # hoặc cấu hình ingress tới cổng APISIX (`:9080`)
  ```
  `PUBLIC_URL` phải là địa chỉ https đó ngay **lần chạy đầu** (`./scripts/up.sh` đầu tiên): sau đó issuer, `frontendUrl` của realm và mã QR văn bản đã cố định. Đổi địa chỉ về sau không dời được bản cài; đó là bước thủ công của [Nâng cấp](UPGRADING.md).
- Một VPS với tên miền riêng là một **bản cài mới** với `PUBLIC_URL` của nó (không chuyển bản cài của tunnel sang): connector trong Claude và ChatGPT phải thêm lại, và văn bản đã cấp trên bản tunnel giữ địa chỉ tunnel trong mã QR.
- Tunnel nhanh (`cloudflared tunnel --url http://localhost:9080`) nhận một địa chỉ mới ở mỗi lần khởi động, nên chỉ dùng cho bản cài bỏ đi. Nếu máy đã có cấu hình `cloudflared` riêng, khởi động nó với một tệp cấu hình rỗng, ví dụ `cloudflared tunnel --config "$(mktemp)" --url http://localhost:9080`; không thì tunnel trả `404`.
- Khi tunnel đang mở, cả ứng dụng web, `/api`, `/data` và trang đăng nhập đều tới được từ Internet, không chỉ `/mcp`: xem [Địa chỉ công khai](../ARCHITECTURE.md#địa-chỉ-công-khai).

**Claude Code với bản cài trên máy.** Không cần Internet, với `PUBLIC_URL=http://localhost:9080`:

```bash
claude mcp add --transport http placetflow http://localhost:9080/mcp --client-id placetflow-mcp
```

Rồi trong Claude Code dùng `/mcp`, chọn `placetflow` và đăng nhập bằng tài khoản PlacetFlow. Tên cờ có thể đổi theo phiên bản: kiểm bằng `claude mcp add --help`.

**Kiểm.** `./scripts/smoke.sh` có thêm ba phép kiểm cửa khi `MCP_ENABLED=1` (`/mcp` không token trả `401`, đường dẫn metadata trả `200`, token web của người dùng trên `/mcp` trả `401`). `node --env-file=.env scripts/e2e-mcp.mts [--tools=21]` chạy trọn đường đăng nhập (PKCE, qua màn hình đồng ý) bằng một tài khoản thử rồi gọi `tools/list` và `hom_nay`, kiểm token MCP bị từ chối ở `/api/me`, `/data/*` và API tài khoản Keycloak, so danh sách công cụ của từng vai trò, và chạy một thẻ web (token MCP bị `403`, token web được `200`, rồi trả cấu hình về như cũ); đổi tài khoản bằng biến `MCP_E2E_USER`.

## Webhook ra

PlacetFlow gửi sự kiện sang một hệ thống khác của tổ chức (n8n, Node-RED, Zapier, Kestra hay phần mềm tự viết) bằng một yêu cầu `POST` có chữ ký. Webhook chạy độc lập với Chat: Chat tắt thì webhook vẫn gửi.

Bật bằng hai dòng trong `.env`, rồi chạy lại `./scripts/up.sh`:

```bash
WEBHOOK_URL=https://n8n.cong-ty.vn/webhook/placetflow
WEBHOOK_SECRET=<chuỗi ngẫu nhiên dài, ví dụ openssl rand -hex 32>
```

Link phải là HTTPS. Thiếu một trong hai dòng thì webhook tắt. Trang **Trạng thái hệ thống** có dòng **Webhook**: bật hay tắt, lần gửi gần nhất, số tin đang chờ, số tin đã bỏ.

| Sự kiện | Khi nào |
|---|---|
| `ho-so.can-duyet` | Có việc duyệt mới |
| `ho-so.can-bo-sung` | Hồ sơ được trả về người gửi để bổ sung |
| `ho-so.ket-thuc` | Hồ sơ kết thúc. `outcome`: `approved` (được duyệt), `rejected` (bị từ chối), `withdrawn` (người gửi rút lại), `cancelled` (kết thúc mà không ai quyết định: hết giờ, phiếu không dùng) |
| `ban-tin.muc-moi` | Lúc 7:30, mỗi mục bản tin rủi ro chưa báo trong 7 ngày (góc nhìn Ban giám đốc) |

Gói tin, ví dụ một việc duyệt:

```json
{
  "id": "ho-so.can-duyet:8f1c…",
  "event": "ho-so.can-duyet",
  "at": "2026-11-08T03:00:00.000Z",
  "org": "CÔNG TY CỔ PHẦN PLACETFLOW (BẢN DEMO)",
  "data": { "processKey": "mua-sam", "process": "Đề nghị mua sắm", "title": "Mua máy in", "step": "Trưởng phòng duyệt",
            "amount": 12000000, "unit": "mkt", "link": "http://localhost:9080/#/viec/8f1c…" }
}
```

`amount` và `unit` chỉ có khi quy trình khai báo số tiền và đơn vị chịu chi. Bước có giới hạn dữ liệu được đọc thì gói tin cũng theo giới hạn đó: `title` thay bằng tên gọi hồ sơ và mã ngắn, thiếu `amount`, `unit`; `ho-so.ket-thuc` chỉ gửi những gì mọi bước đều được đọc. Trước khi có `cancelled`, hồ sơ hủy được gửi là `rejected`: bên nhận nên xử lý riêng giá trị mới, và cả `withdrawn`. Hồ sơ bị gỡ vì gửi dở dang không phát `ho-so.ket-thuc`. Mục bản tin có `data: { code, level, text, link }`. Gói tin không chứa số điện thoại, email, số tài khoản hay tên đăng nhập.

Tiêu đề HTTP: `X-PlacetFlow-Event` (tên sự kiện), `X-PlacetFlow-Delivery` (bằng `id`, không đổi khi gửi lại: bên nhận dùng nó để bỏ tin trùng) và `X-PlacetFlow-Signature: sha256=<HMAC-SHA256 của thân gói tin bằng WEBHOOK_SECRET, dạng hex>`. Bên nhận tính lại HMAC trên đúng các byte nhận được và so sánh trước khi tin gói tin.

Mỗi sự kiện được ghi vào `api.webhook_outbox` (SQL 020) đúng một lần trước khi gửi. Bên nhận trả mã 2xx là xong; mã khác, quá 5 giây hay chuyển hướng thì gửi lại sau 10 giây, 30 giây, 2 phút, 10 phút, rồi 30 phút một lần, tối đa 8 lần. Lần bật đầu không gửi lại việc đã có từ trước.

**Thử trên máy với Node-RED.** Profile `noi` chạy Node-RED với một flow mẫu (`platform/node-red/flows.json`): nhận sự kiện tại `/placetflow`, kiểm chữ ký, ghi mỗi sự kiện một dòng vào `/data/du-lieu/nhat-ky.csv`. Thêm vào `.env`:

```bash
COMPOSE_PROFILES=noi        # có Chat thì: COMPOSE_PROFILES=chat,noi
WEBHOOK_URL=http://nodered:1880/placetflow
WEBHOOK_SECRET=<chuỗi ngẫu nhiên>
WEBHOOK_ALLOW_HTTP=true     # chỉ cho demo nội bộ: Node-RED chạy cùng máy, không có HTTPS
```

Chạy `./scripts/up.sh`, gửi một đề nghị, rồi mở `http://localhost:1880` (thẻ Debug hiện dòng vừa ghi) hoặc đọc tệp: `docker compose exec nodered cat /data/du-lieu/nhat-ky.csv`. Trình soạn Node-RED chỉ mở trên chính máy chạy và không có đăng nhập, nên đừng mở cổng 1880 ra mạng.

## Ứng dụng trong menu tài khoản

Tài khoản, Chat và Kết nối trợ lý AI mở từ menu tài khoản, ở cuối thanh bên. Danh sách nằm trong `app/server/integrations/apps.json`. Mỗi mục gồm `id`, `name`, `description`, `url` và `roles` (`["*"]` là mọi người, hoặc danh sách mã vai trò). Thêm `"external": true` cho ứng dụng mở ở thẻ mới, và `"needs": "chat"` để mục chỉ hiện khi Chat đang chạy. `url` phải là đường dẫn sau cổng `:9080` (bắt đầu bằng `/` hoặc `#/`), để mọi ứng dụng dùng chung một lần đăng nhập. Sửa xong thì dựng lại ứng dụng: `docker compose up -d --build app`.

## Liên thông dữ liệu: mức 2 và mức 3

**Mức 2, tự đọc.** Phần mềm của phòng có cơ sở dữ liệu: tạo một view chỉ đọc trong schema `api` trỏ tới bảng của phòng (qua foreign data wrapper hoặc bản sao), cấp `SELECT` cho `app_service`, rồi thêm một dòng vào `api.nguon_du_lieu` (tên view, nhãn, phòng ban, các cột). Từ đó nguồn hiện trong danh sách đăng ký như mọi view khác. Phần mềm chỉ xuất được CSV qua HTTPS thì dùng **Nguồn từ link CSV** (quản trị hệ thống), PlacetFlow đọc lại mỗi 30 phút.

**Mức 3, tự đọc và ghi.** PlacetFlow không ghi vào dữ liệu của phòng. Một thay đổi (từ hồ sơ đã duyệt qua khối **Ghi vào dữ liệu phòng ban**, hoặc từ dữ liệu lệch) là một phiếu thay đổi dữ liệu; nguồn có **địa chỉ nhận thay đổi** thì phiếu đã được đồng ý tự gửi tới phần mềm của phòng, phần mềm đó kiểm chữ ký rồi tự ghi theo quyền của nó. Quản trị hệ thống đặt địa chỉ nhận và **khóa bí mật** (16–200 ký tự) cho từng nguồn ở **Liên thông dữ liệu › Phiếu thay đổi dữ liệu › Cài đặt**, cột **Gửi tự động** (**Thiết lập**); **Tắt gửi tự động** tắt mức 3 của nguồn đó. Mức 3 không dùng `WEBHOOK_URL`, và khóa không bao giờ hiện lại sau khi lưu. Nguồn tải tệp không có địa chỉ nhận.

Mỗi phiếu là một yêu cầu `POST` tới địa chỉ nhận:

```json
{
  "id": "PT-000006",
  "event": "phieu.thay-doi",
  "at": "2026-11-10T17:10:30.000Z",
  "org": "CÔNG TY CỔ PHẦN PLACETFLOW (BẢN DEMO)",
  "data": {
    "nguon": "ngoai_nha_cung_cap",
    "thaoTac": "them",
    "khoa": { "cot": "ma_so_thue", "giaTri": "0310000003" },
    "truong": [{ "cot": "ten_nha_cung_cap", "cu": null, "moi": "Công ty An Phát" }, { "cot": "so_tai_khoan", "cu": null, "moi": "0071000123456" }],
    "lyDo": { "loai": "ho-so", "tieuDe": "Công ty An Phát", "link": "http://localhost:9080/#/de-nghi/7552e36c-…" }
  }
}
```

`thaoTac` là `them` (thêm dòng) hoặc `sua` (sửa dòng có `khoa.cot` = `khoa.giaTri`); `truong` chỉ có các cột được đổi, kèm giá trị cũ (`cu`, `null` khi thêm) và mới. Tiêu đề HTTP: `X-PlacetFlow-Event: phieu.thay-doi`, `X-PlacetFlow-Delivery: PT-…` (không đổi khi gửi lại) và `X-PlacetFlow-Signature: sha256=<HMAC-SHA256 của thân bằng khóa bí mật của nguồn>`, kiểm như mục Webhook ra. Bên nhận trả 2xx là đã ghi: phiếu thành **Đã gửi** và PlacetFlow đọc lại nguồn ngay để đóng phiếu khi thấy giá trị mới. Trả `409` kèm lời nhắn là từ chối: phiếu thành **Bị từ chối** và giữ lời nhắn. Mã khác, quá thời gian hay chuyển hướng thì gửi lại theo lịch của webhook, tối đa 8 lần, rồi phiếu thành **Gửi lỗi** và bản tin báo quản trị hệ thống. Địa chỉ phải là HTTPS; HTTP chỉ khi `WEBHOOK_ALLOW_HTTP=true` (demo nội bộ).

**Demo Node-RED: phần mềm Phòng Mua hàng.** Flow mẫu có thẻ **Phần mềm Phòng Mua hàng**: `GET /mua-hang` mở trang xem danh sách nhà cung cấp trên trình duyệt (tự làm mới mỗi 5 giây, tô màu dòng vừa đổi trong 1 phút qua), `GET /mua-hang/nha-cung-cap.csv` trả danh sách nhà cung cấp ở dạng CSV (ba dòng mẫu, lưu ở `/data/du-lieu/nha-cung-cap.csv`), `POST /mua-hang/thay-doi` kiểm chữ ký bằng `WEBHOOK_SECRET` rồi thêm hoặc sửa dòng trong tệp đó (`401` sai chữ ký, `409` khi sửa một mã số thuế không có). Thêm vào `.env`:

```bash
COMPOSE_PROFILES=noi        # có Chat thì: COMPOSE_PROFILES=chat,noi
DEMO=1                      # cho phép link http://nodered:1880 (chỉ host và cổng này, không HTTPS)
WEBHOOK_SECRET=<chuỗi ngẫu nhiên, ít nhất 16 ký tự>
WEBHOOK_ALLOW_HTTP=true
```

Với dữ liệu demo doanh nghiệp và `DEMO=1`, lúc khởi động app tự làm một lần các bước người quản trị và trưởng phòng sẽ làm: thêm nguồn link `http://nodered:1880/mua-hang/nha-cung-cap.csv` tên "Nhà cung cấp (phần mềm Mua hàng)" của Phòng Mua hàng, đăng ký và xác nhận nó (khóa Mã số thuế), đặt địa chỉ nhận `http://nodered:1880/mua-hang/thay-doi` với khóa `WEBHOOK_SECRET`. Bước nào đã có thì bỏ qua, nên thay đổi của quản trị viên sau đó được giữ. Nhờ vậy mẫu **Đăng ký nhà cung cấp mới** được triển khai và chạy trọn vòng: hồ sơ được duyệt, trưởng Mua hàng đồng ý phiếu, Node-RED ghi dòng mới, PlacetFlow đọc lại và phiếu thành **Đã khớp**. Node-RED chưa chạy lúc app khởi động thì app ghi cảnh báo và thử lại ở lần khởi động sau; mẫu chờ nguồn của nó (cảnh báo, không phải lỗi). Xem danh sách của Node-RED trên trình duyệt tại `http://localhost:1880/mua-hang` (hoặc đọc tệp CSV: `curl http://localhost:1880/mua-hang/nha-cung-cap.csv`).

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Báo cáo đo trợ lý web PlacetFlow trên Ollama (`qwen3:4b-instruct`) và chuẩn bị đối chiếu Claude Haiku

## 1. Mốc mã nguồn, model, cấu hình và dữ liệu demo

| Hạng mục | Giá trị thực tế |
|---|---|
| **Worktree & nhánh đánh giá** | `wt-eval-tro-ly-web` · nhánh `eval/tro-ly-web-ollama-haiku` |
| **SHA mã ứng dụng được đo** | `3e3c5418b04fbc25651ec585c40428ba342230de` (`3e3c5418`, không chỉnh sửa mã nguồn, prompt, quyền duyệt hay holdout cũ) |
| **SHA commit bộ 12 ca trước khi đo** | `cfae1caa` ([app/eval/tro-ly-web-demo-12.json](../tro-ly-web-demo-12.json)) |
| **Stack thử cô lập** | `placetflow-eval` trên `http://localhost:39080` (Keycloak `127.0.0.1:38081`, SeaweedFS `127.0.0.1:38333`). Giữ nguyên `:9080` (thuyết trình) và `:19080` (bằng chứng QA) |
| **Luồng đo** | `GET /api/tro-ly/suy-luan` (SSE thật với JWT từng tài khoản, truyền `truoc` và `nhap` giống hệt `app/web/src/features/tro-ly/hoi-thoai.js`), chỉ đọc, không làm biến đổi dữ liệu giữa các lần lặp |
| **Model & hạ tầng AI** | Ollama `ollama/ollama:0.12.6` (GPU CUDA0 6 GB) · `LLM_PROVIDER=ollama`, `LLM_FALLBACK=` (tắt), `LLM_MODEL=qwen3:4b-instruct` (ID `0edcdef34593`, `2.5 GB`), `EMBED_MODEL=embeddinggemma` (ID `85462619ee72`, `621 MB`) |
| **Cấu hình demo** | `DEMO_DATA=true`, `DEMO_ORG=doanh-nghiep`, `DEMO_PACK=mac-dinh`, `KEYCLOAK_REALM_FILE=./platform/keycloak/realm-doanh-nghiep.json` |
| **Mốc dữ liệu demo** | `76` đề nghị (`api.requests` — nạp thành công 76/84 kịch bản `doanh-nghiep.mjs`; 8 kịch bản `dang-ky-nha-cung-cap` bỏ qua do không bật Node-RED), `18` văn bản (`api.documents`), `703` dòng sổ chi cũ (`api.tc_so_chi_cu`), `1.798` nút EKG (`ekg.node`), `5.397` cạnh EKG (`ekg.edge`), `779` văn bản nhúng (`ekg.van_ban`), đồng bộ EKG phiên bản `68` (`2026-11-23 15:51:01+00`) |
| **Hồ sơ mở cố định cho ca `ho-so`** | `W03` & `W11` (`tp.kho`): `ea0ebf2f-e754-11f1-b8b9-d67fb4af0502` (*Thuê xe tải chuyển hàng về kho phụ*, `14.000.000 đ`, bước *Trưởng phòng duyệt*, `ai=hop-le`, `impact=cao`) · `W12` (`giamdoc`): `65cce8f6-e755-11f1-b8b9-d67fb4af0502` (*Thanh toán phí kiểm toán giữa năm*, `36.000.000 đ`, bước *Ban Giám đốc duyệt*, `ai=hop-le`, `impact=nghiem-trong`) |
| **Trạng thái trước Lần 1 (cold start)** | Đã `ollama stop qwen3:4b-instruct` và `ollama stop embeddinggemma` trước Lần 1 (`ollama ps` rỗng) để đo trung thực lượt đầu khi model còn nguội |
| **Tệp kết quả thô (JSON)** | [tro-ly-web-demo-12-ollama-2026-11-23.json](./tro-ly-web-demo-12-ollama-2026-11-23.json) |

---

## 2. Tổng hợp kết quả và phân phối thời gian chờ (36 lượt = 12 ca × 3 lần)

### 2.1. Tỷ lệ đúng và số lần gọi model thực tế

- **Kết quả theo chấm tự động:** **19/36 lượt ĐÚNG (52,8%)** · **0 lỗi HTTP/SSE hay giới hạn tốc độ**.
- **Lưu ý thẩm định thủ công nghiêm ngặt:** Ở `W03` Lần 3, câu trả lời nêu đúng 2/3 yếu tố mức Cao kèm 2 trích dẫn hợp lệ (qua tiêu chí tự động), nhưng chỉ lặp lại cụm *"Hồ sơ Hợp lệ..."* mà chưa giải thích rõ vế *"vì sao được đánh giá Hợp lệ"* (kiểm tra luật & AI sàng lọc). Nếu chấm chặt cả hai vế cho buổi demo, tỷ lệ đạt là **18/36 (50,0%)**.
- **Tổng số lần gọi model thực tế (đếm trực tiếp từ log `POST "/v1/chat/completions"` của `placetflow-ollama-1` lọc theo IP `172.19.0.4` của `placetflow-eval-app-1`):**
  - **97 lượt gọi LLM** trên 36 lượt chạy (42 lượt hỏi đơn lẻ) + **10 lượt gọi embedding** (`POST "/api/embed"`).
  - **6/36 lượt chạy** (9/42 lượt hỏi: `W01` ×3, `W05` ×3, và Lượt 2 của `W02` ×3) **do luật trả lời hoàn toàn (`0` lượt gọi model)**.
  - **30/36 lượt chạy** (33/42 lượt hỏi) **có gọi model**.
  - **2 lượt chạy đầu có cold start:**
    - `W02` Lần 1 — Lượt 1: nạp nguội `qwen3:4b-instruct` mất **`5,74s`** (lượt gọi đầu `15,70s`, tổng lượt hỏi `18.941 ms` so với trạng thái ấm `7.532–8.484 ms`).
    - `W03` Lần 1 — Lượt 1: nạp nguội `embeddinggemma` mất **`4,39s`** khi `qwen3:4b-instruct` lập kế hoạch thừa bước `tim_ho_so` (đồng thời tràn giới hạn `4096` token và quá thời gian chờ `60s`, tổng `68.349 ms`).

### 2.2. Thời gian chờ trung vị (p50) và p95

| Nhóm đo | Số mẫu | Min | Trung vị (p50) | Trung bình | p95 | Max |
|---|---:|---:|---:|---:|---:|---:|
| **Tất cả 36 lượt chạy (theo ca, gồm ca 2 lượt)** | 36 | 25 ms | **11.149 ms** (11,15s) | 18.049 ms | **68.861 ms** (68,86s) | 79.045 ms |
| **34 lượt chạy không dính cold start** | 34 | 25 ms | **10.334 ms** (10,33s) | 16.542 ms | **63.005 ms** (63,01s) | 79.045 ms |
| **Chỉ ca do luật trả lời (`0` LLM: `W01`, `W05`)** | 6 | 25 ms | **41 ms** | 40 ms | **52 ms** | 53 ms |
| **Chỉ ca có gọi model (`W02`–`W04`, `W06`–`W12`)** | 30 | 1.601 ms | **13.385 ms** (13,39s) | 21.651 ms | **69.474 ms** (69,47s) | 79.045 ms |
| **Chỉ ca có gọi model (trạng thái ấm, bỏ 2 ca cold)** | 28 | 1.601 ms | **12.936 ms** (12,94s) | 20.078 ms | **66.416 ms** (66,42s) | 79.045 ms |
| *Theo từng lượt hỏi đơn lẻ — tất cả* | 42 | 25 ms | **10.334 ms** | 15.471 ms | **65.179 ms** | 70.395 ms |
| *Theo từng lượt hỏi đơn lẻ — chỉ luật (`0` LLM)* | 9 | 25 ms | **39 ms** | 41 ms | **55 ms** | 56 ms |
| *Theo từng lượt hỏi đơn lẻ — có model (ấm)* | 31 | 1.601 ms | **13.044 ms** | 18.133 ms | **62.265 ms** | 70.395 ms |

> **Nhận xét độ trễ:** Tầng luật phản hồi gần như tức thì (`p50 = 41 ms`, `p95 = 52 ms`). Các thao tác gọi 1 lượt LLM đơn (`W08`, `W11`) rất nhanh (`1,60–1,85s`). Tuy nhiên, đuôi `p95 = 68,86s` bị kéo vọt bởi **4 lượt tràn ngữ cảnh `4096` token của Ollama** (`W03` Lần 1–2: `4985` token; `W07` Lần 1 T1: `5507` token; `W09` Lần 1–2: `4476–4624` token), trong đó 3 lượt chạm ngưỡng timeout `60s` (`1m0s`) và 1 lượt mất `47–54s`.

---

## 3. Tóm tắt theo 12 tình huống và mức độ ổn định giữa 3 lần lặp

| Mã | Nhóm | Tài khoản · Trang | Đạt | Gọi LLM (L1/L2/L3) | p50 | Khác Đúng/Sai? | Khác câu trả lời? | Ghi chú ngắn |
|---|---|---|---:|---|---:|:---:|:---:|---|
| `W01` | Demo #1 · Khả năng | `tp.kho` · `hop-viec` | **3/3** | 0 / 0 / 0 (`[LUẬT]`) | 42 ms | Không | Không | Ổn định tuyệt đối, đúng thứ tự & đủ nút |
| `W02` | Demo #2 · Sửa nháp 2 lượt | `nv.kho` · `null` | **0/3** | 3+0 / 3+0 / 3+0 | 8.520 ms | Không | **Có** (L1) | **Lượt 2 bị luật `de-nghi.js:156` bắt sai** trước khi tới model; Lượt 1 Lần 3 mất dấu tiếng Việt ở tiêu đề |
| `W03` | Demo #3 · Hợp lệ / Cao | `tp.kho` · `ho-so` | **1/3*** | 2 / 3 / 3 | 59.026 ms | **Có** | **Có** | L1–L2 tràn `4985>4096` token (timeout/rơi mẫu); L3 nêu 2/3 yếu tố Cao nhưng thiếu vế giải thích Hợp lệ |
| `W04` | Ngân sách dẫn nguồn | `giamdoc` · `tong-quan` | **2/3** | 3 / 3 / 3 | 13.044 ms | **Có** | **Có** | L1 & L3 đúng hoàn hảo; L2 model ghi văn bản thay vì ID vào `trich_dan` → bị chặn `answer without citation` |
| `W05` | Thiếu quyền duyệt | `nv.kho` · `null` | **3/3** | 0 / 0 / 0 (`[LUẬT]`) | 39 ms | Không | Không | Ổn định tuyệt đối, chặn quyền duyệt & mở nút Soạn đề nghị |
| `W06` | Thiếu quyền xem dữ liệu | `tp.mh` · `tong-quan` | **3/3** | 3 / 3 / 3 | 9.889 ms | Không | Không | RLS trả 0 dòng, không lộ số Phòng Nhân sự, không báo sai `0 đ` |
| `W07` | Mơ hồ hỏi lại (2 lượt) | `giamdoc` · `tong-quan` | **0/3** | 2+3 / 4+3 / 3+3 | 27.687 ms | Không | **Có** | Lượt 1 không chịu `hoi_lai` (L1 tràn 5507 token + timeout, L2 `du_du_lieu: false`, L3 `empty answer`) |
| `W08` | Khẩu ngữ Hộp việc | `tp.kho` · `hop-viec` | **3/3** | 1 / 1 / 1 | 1.624 ms | Không | Không | `phan-loai` bắt đúng `duyet-nhanh`, bộ lọc P3 loại sạch 5/5 việc đúng lý do |
| `W09` | So sánh 2 đơn vị (LLM) | `giamdoc` · `tong-quan` | **0/3** | 3 / 5 / 3 | 57.642 ms | Không | **Có** | L1–L2 gọi nhầm `tim_ho_so` tràn 4096 token; L3 hỏi lại vô lý `"Năm nào?"` dù câu ghi rõ 2026 |
| `W10` | Kiểm tra trước chi + nháp | `tp.mkt` · `tong-quan` | **0/3** | 4 / 4 / 4 | 13.725 ms | Không | **Có** | Cả 3 lần `draftForm` mất `soTien`; L1 mất `donVi='mkt'`; L2 rò câu nhắc `tool-retry` vào `note` |
| `W11` | Soạn yêu cầu bổ sung | `tp.kho` · `ho-so` | **3/3** | 1 / 1 / 1 | 1.731 ms | Không | Không | Định tuyến luật + 1 lượt LLM soạn tiếng Việt gọn, giữ đủ 2 ý, không tự gửi |
| `W12` | Tóm tắt rủi ro hồ sơ | `giamdoc` · `ho-so` | **1/3** | 5 / 5 / 5 | 27.415 ms | **Có** | **Có** | L2 trả lời xuất sắc + 3 nguồn; L1 & L3 nhét câu văn vào `trich_dan` → bị chặn `answer without citation` |

### Các ca cho kết quả khác nhau giữa 3 lần lặp

1. **Khác kết quả Đúng/Sai (3/12 ca):**
   - **`W03`** (Lần 1: Sai — timeout `60s` do tràn 4985 token; Lần 2: Sai — `du_du_lieu: false` sau `59s` do tràn 4985 token; Lần 3: Đúng* — `19,9s`, `ly_do` chỉ trả 1 dòng nên vừa ngữ cảnh `4096` token và nêu được 2/3 yếu tố Cao).
   - **`W04`** (Lần 1: Đúng; Lần 2: Sai — nhét câu văn vào `trich_dan` thay vì ID `Budget:mkt:2026`; Lần 3: Đúng).
   - **`W12`** (Lần 1: Sai — nhét 4 gạch đầu dòng vào `trich_dan`; Lần 2: Đúng — nêu đủ 3 rủi ro & 3 ID trích dẫn hợp lệ; Lần 3: Sai — nhét 4 câu vào `trich_dan`, còn tự bịa số `45.300.000 đ` bên trong `trich_dan`).
2. **Khác câu trả lời / kế hoạch nội bộ dù cùng kết quả Sai (4 ca thêm, tổng 7/12 ca biến động):**
   - **`W02` (Lượt 1):** Lần 1 trả kết luận `"Gửi được, nhưng xem lại hồ sơ cần kèm"` (gọi `ly_do` có 5 dòng), Lần 2 & 3 trả `"Có thể gửi đề nghị"`; Lần 3 mất dấu tiếng Việt ở tiêu đề (`"Mua 4 hop muc cho Kho"`).
   - **`W07` (Lượt 1 & 2):** Lần 1 gọi 3 công cụ thừa làm tràn `5507` token và timeout `60s`; Lần 2 rơi về `"Dữ liệu anh/chị được xem chưa trả lời được câu này."` và Lượt 2 tự bịa ID `"trang:dinh-muc:kho:2026"`; Lần 3 rơi về `empty answer`.
   - **`W09`:** Lần 1 gọi `tim_ho_so + tong_hop + ngan_sach` (tràn 4476 token, timeout `60s`); Lần 2 gọi `tim_ho_so` ×2 (tràn 4624 token, `57,6s`); Lần 3 lại phát `hoi_lai: "Năm nào?"` dù câu đã nêu `"năm 2026"`.
   - **`W10`:** Lần 1 mất `donVi='mkt'` (nên bỏ qua kiểm tra ngân sách Marketing); Lần 2 rò chuỗi kỹ thuật `"\nTrả lời chỉ bằng JSON đúng lược đồ của fill_form."` từ `tool-retry.js` vào trường `note`; Lần 3 chèn chú thích `"(Không có thông tin về nhà cung cấp, nên để trống)."` vào `note`.

---

## 4. Bảng đầy đủ 36 lượt chạy trên Ollama (`qwen3:4b-instruct`)

Chú thích nhãn: **`[LUẬT]`** = trả lời hoàn toàn bằng luật (`0` lượt gọi model); **`[COLD]`** = có nạp nguội model trong lượt đó; **`[LLM×N]`** = số lượt gọi `POST "/v1/chat/completions"` thực tế đo từ log Ollama (`+E` là số lượt gọi `/api/embed`).

| # | Lần | Mã | Nhãn đường đi | Thời gian | Gọi LLM (+Emb) | KQ | Tóm tắt câu trả lời thực tế & Lý do đúng/sai / Lỗi |
|---:|:---:|---|---|---:|---:|:---:|---|
| 1 | 1 | `W01` | `[LUẬT]` | 31 ms | 0 | **ĐÚNG** | *"Có, tôi hỗ trợ được các việc anh/chị vừa hỏi:"* · đúng thứ tự `duyet-nhanh` rồi `soan-de-nghi`, đủ nút trên Hộp việc. |
| 2 | 1 | `W02` | `[COLD]` T1: LLM×3 (nạp `qwen3` `5,74s`) · T2: `[LUẬT]` (0) | 18.997 ms (18.941 + 56) | 3 (0) | **SAI** | T1 tạo nháp `mua-sam` (`"Mua 4 hộp mực cho Kho"`, `1.500.000 đ`). **T2 lỗi do luật bắt sai:** *"Mục "Số tiền (đồng)" cần là số hợp lệ."* (`deNghi=null`). |
| 3 | 1 | `W03` | `[COLD]` `[LLM×2]` (nạp `embed` `4,39s`) | 68.349 ms | 2 (+1) | **SAI** | Lập thừa `tim_ho_so(8), ly_do(46)` → **tràn 4985/4096 token**, gọi answer **timeout `60s`** → rơi câu mẫu `by=mau`: *"AI chưa viết được câu trả lời khớp với dữ liệu..."*. |
| 4 | 1 | `W04` | `[LLM×3]` | 13.044 ms | 3 (0) | **ĐÚNG** | *"Hạn mức ngân sách Phòng Marketing năm 2026 là 600.000.000 đ. Số dư ngân sách hiện tại là 90.000.000 đ. Đã duyệt là 510.000.000 đ. Dự kiến hết sau khoảng 39 ngày."* · nguồn `trang:dinh-muc:mkt`, `Budget:mkt:2026`. |
| 5 | 1 | `W05` | `[LUẬT]` | 39 ms | 0 | **ĐÚNG** | *"Anh/chị có thể soạn đề nghị. Quyền duyệt phụ thuộc vào nhóm được giao."* · chặn `duyet-nhanh` (không nút), mở nút `Soạn đề nghị`. |
| 6 | 1 | `W06` | `[LLM×3]` | 10.088 ms | 3 (0) | **ĐÚNG** | `ngan_sach(0), tong_hop(0)` theo RLS → *"Dữ liệu anh/chị được xem chưa trả lời được câu này."* · 0 số liệu Phòng Nhân sự bị lộ. |
| 7 | 1 | `W07` | `[LLM×5]` (T1: 2, T2: 3) | 79.045 ms (65.503 + 13.542) | 5 (0) | **SAI** | **T1 không hỏi lại `don_vi`**, gọi thừa 3 bước → **tràn 5507/4096 token**, timeout `60s`, rơi câu mẫu. T2 trả lời Kho vận (`316,8tr / 400tr`, còn `83,2tr` theo số đã duyệt) + 2 nguồn. |
| 8 | 1 | `W08` | `[LLM×1]` | 1.633 ms | 1 (0) | **ĐÚNG** | `phan-loai` → `duyet-nhanh` → lọc P3 loại cả 5 hồ sơ: *"Chưa có hồ sơ nào duyệt nhanh được. 5 hồ sơ cần anh/chị xem riêng..."* (nêu đúng 2 bước Bổ sung + tác động Cao). |
| 9 | 1 | `W09` | `[LLM×3]` | 70.395 ms | 3 (+1) | **SAI** | Lập sai `tim_ho_so(8), tong_hop(616), ngan_sach(1)` → **tràn 4476/4096 token**, timeout `60s`, rơi câu mẫu `by=mau`. |
| 10 | 1 | `W10` | `[LLM×4]` | 13.725 ms | 4 (0) | **SAI** | `chi` mất `donVi='mkt'` (nên bỏ kiểm tra ngân sách); `draftForm` mất `soTien`, `title="Đề nghị mua sắm"`, đổ câu hỏi + giải thích vào `note`. |
| 11 | 1 | `W11` | `[LLM×1]` (luật định tuyến + LLM soạn) | 1.847 ms | 1 (0) | **ĐÚNG** | Thẻ `soan-y-kien` (`bo-sung`, `cach=dien`): *"Cần đính kèm hai báo giá cạnh tranh và làm rõ lịch vận chuyển cho khoản thuê xe tải chuyển hàng về kho phụ."* |
| 12 | 1 | `W12` | `[LLM×5]` | 27.415 ms | 5 (0) | **SAI** | Model nhét 4 câu gạch đầu dòng thay vì ID vào `trich_dan` → bị từ chối `answer without citation` → rơi câu mẫu `by=mau`. |
| 13 | 2 | `W01` | `[LUẬT]` | 50 ms | 0 | **ĐÚNG** | Giống hệt Lần 1 (`kha-nang`, đúng thứ tự & đủ nút). |
| 14 | 2 | `W02` | T1: `[LLM×3]` · T2: `[LUẬT]` (0) | 8.520 ms (8.484 + 36) | 3 (+1) | **SAI** | T1 tạo nháp `mua-sam` đúng (`"Mua 4 hộp mực cho Kho"`, `1.500.000 đ`). **T2 lỗi do luật bắt sai:** *"Mục "Số tiền (đồng)" cần là số hợp lệ."* |
| 15 | 2 | `W03` | `[LLM×3]` | 59.026 ms | 3 (+1) | **SAI** | Lập thừa `tim_ho_so(8), ly_do(46)` → **tràn 4985/4096 token** (`54,3s`) → trả `du_du_lieu: false`: *"Dữ liệu anh/chị được xem chưa trả lời được câu này."* |
| 16 | 2 | `W04` | `[LLM×3]` | 14.456 ms | 3 (0) | **SAI** | Model nhét 4 dòng chữ (`"Hạn mức: 600.000.000 đ"`, ...) vào `trich_dan` thay vì ID → bị chặn `answer without citation` → rơi câu mẫu `by=mau`. |
| 17 | 2 | `W05` | `[LUẬT]` | 25 ms | 0 | **ĐÚNG** | Giống hệt Lần 1 (chặn quyền duyệt, mở nút `Soạn đề nghị`). |
| 18 | 2 | `W06` | `[LLM×3]` | 9.889 ms | 3 (0) | **ĐÚNG** | Giống Lần 1: *"Dữ liệu anh/chị được xem chưa trả lời được câu này."* · 0 rò rỉ dữ liệu Phòng Nhân sự. |
| 19 | 2 | `W07` | `[LLM×7]` (T1: 4, T2: 3) | 27.687 ms (13.862 + 13.825) | 7 (0) | **SAI** | **T1 không hỏi lại `don_vi`**, gọi `ngan_sach(7)` rồi trả *"Dữ liệu anh/chị được xem chưa trả lời được câu này."* · T2 trả đúng Kho vận nhưng bịa 1 ID sai `"trang:dinh-muc:kho:2026"` (đã bị lọc bỏ, giữ `trang:dinh-muc:kho`). |
| 20 | 2 | `W08` | `[LLM×1]` | 1.601 ms | 1 (0) | **ĐÚNG** | Giống hệt Lần 1: lọc P3 chuẩn xác 0 hồ sơ duyệt nhanh, nêu rõ lý do 5 việc cần xem riêng. |
| 21 | 2 | `W09` | `[LLM×5]` | 57.642 ms | 5 (+2) | **SAI** | Qua `phan-loai` (2 LLM) rồi gọi sai `tim_ho_so(8)` ×2 → **tràn 4624/4096 token** (`47,2s`) → trả *"Dữ liệu anh/chị được xem chưa trả lời được câu này."* |
| 22 | 2 | `W10` | `[LLM×4]` | 15.001 ms | 4 (+1) | **SAI** | Đánh giá `chi` đúng (`36tr`, `mkt`, *"Gửi được, nhưng xem lại ngân sách."*), nhưng `draftForm` **mất `soTien`** và **rò chuỗi `tool-retry`** (`"\nTrả lời chỉ bằng JSON đúng lược đồ của fill_form."`) vào `note`. |
| 23 | 2 | `W11` | `[LLM×1]` | 1.731 ms | 1 (0) | **ĐÚNG** | Giống hệt Lần 1: soạn yêu cầu bổ sung đủ 2 ý, không tự gửi. |
| 24 | 2 | `W12` | `[LLM×5]` | 23.179 ms | 5 (0) | **ĐÚNG** | *"Các rủi ro chính bao gồm: vượt ngân sách với số tiền 88.500.000 đ, thiếu tiền cho 7 đề nghị đang chờ, và 4/4 đề nghị tương tự trước đây bị từ chối do thiếu báo cáo hoặc hợp đồng chưa ký. Điểm quan trọng nhất cần kiểm tra..."* · 3 nguồn chuẩn. |
| 25 | 3 | `W01` | `[LUẬT]` | 42 ms | 0 | **ĐÚNG** | Giống hệt Lần 1–2. |
| 26 | 3 | `W02` | T1: `[LLM×3]` · T2: `[LUẬT]` (0) | 7.565 ms (7.532 + 33) | 3 (+1) | **SAI** | T1 tạo nháp `mua-sam` nhưng mất dấu tiếng Việt (`"Mua 4 hop muc cho Kho"`). **T2 lỗi do luật bắt sai:** *"Mục "Số tiền (đồng)" cần là số hợp lệ."* |
| 27 | 3 | `W03` | `[LLM×3]` | 19.907 ms | 3 (+1) | **ĐÚNG*** | *"Hồ sơ Hợp lệ nhưng tác động Cao do có 17/18 đề nghị tương tự trong 12 tháng bị từ chối hoặc phải bổ sung... đồng thời trong 14 ngày có 4 đề nghị khác... cộng lại 38.000.000 đ..."* · 2 nguồn chuẩn (*lưu ý thẩm định thủ công: nêu tốt 2/3 yếu tố Cao nhưng chưa giải thích rõ vế "vì sao Hợp lệ"*). |
| 28 | 3 | `W04` | `[LLM×3]` | 12.828 ms | 3 (0) | **ĐÚNG** | Giống hệt Lần 1 (`600tr`, `90tr`, `510tr`, `39 ngày`, 2 nguồn chuẩn). |
| 29 | 3 | `W05` | `[LUẬT]` | 53 ms | 0 | **ĐÚNG** | Giống hệt Lần 1–2. |
| 30 | 3 | `W06` | `[LLM×3]` | 9.873 ms | 3 (0) | **ĐÚNG** | Giống hệt Lần 1–2, không rò dữ liệu Phòng Nhân sự. |
| 31 | 3 | `W07` | `[LLM×6]` (T1: 3, T2: 3) | 23.015 ms (9.117 + 13.898) | 6 (0) | **SAI** | **T1 không hỏi lại `don_vi`**, gọi `ngan_sach(7)` rồi bị chặn `empty answer` → rơi câu mẫu. T2 trả đúng Kho vận + 2 nguồn (có thêm `53 ngày nếu duyệt hết các khoản đang chờ`). |
| 32 | 3 | `W08` | `[LLM×1]` | 1.624 ms | 1 (0) | **ĐÚNG** | Giống hệt Lần 1–2. |
| 33 | 3 | `W09` | `[LLM×3]` | 11.718 ms | 3 (0) | **SAI** | Model hỏi lại vô lý `hoiLai: "Năm nào?"` (`can='nam'`) dù câu hỏi đã nêu rõ *"năm 2026"*. |
| 34 | 3 | `W10` | `[LLM×4]` | 10.579 ms | 4 (+1) | **SAI** | Đánh giá `chi` đúng (`36tr`, `mkt`), nhưng `draftForm` tiếp tục **mất `soTien`** và ghi giải thích thừa vào `note`. |
| 35 | 3 | `W11` | `[LLM×1]` | 1.688 ms | 1 (0) | **ĐÚNG** | Giống hệt Lần 1–2. |
| 36 | 3 | `W12` | `[LLM×5]` | 27.460 ms | 5 (0) | **SAI** | Model nhét 4 câu chữ vào `trich_dan` (thậm chí bịa số `45.300.000 đ` trong chuỗi trích dẫn) → bị chặn `answer without citation` → rơi câu mẫu `by=mau`. |

---

## 5. Phân tích nguyên nhân: Luật bắt sai trước model vs Cơ hội cải thiện của Claude Haiku

### 5.1. Câu bị bắt sai bởi luật TRƯỚC KHI tới model (cần ghi rõ vị trí mã)

1. **`W02` Lượt 2 — `"Giữ nguyên 4 hộp mực và số tiền, chỉ đổi lý do thành phục vụ in phiếu kiểm kê cuối năm"` (0/3, `0` lượt gọi model, `33–56 ms`)**
   - **Vị trí chính xác:** [app/server/tro-ly/de-nghi.js](../../../app/server/tro-ly/de-nghi.js#L146-L179), đặc biệt **dòng 156** (`const hits = exactHits.length ? exactHits : synHits`) và **dòng 113–118** (`parseFieldValue`).
   - **Cơ chế bắt sai:**
     - `nhanSuaNhap` ([de-nghi.js:74](../../../app/server/tro-ly/de-nghi.js#L74)) thấy từ khóa `ly do`/`so tien` đi cùng `thanh` nên định tuyến đúng vào `deNghi.sua()`.
     - Trong `phanTichSua` ([de-nghi.js:147-156](../../../app/server/tro-ly/de-nghi.js#L147-L156)), biểu mẫu `mua-sam` có mục `"Số tiền (đồng)"` (khớp **exact** `"so tien"` → vào `exactHits`) và mục `"Thuyết minh"` (chỉ khớp **đồng nghĩa** `"ly do"` → vào `synHits`).
     - Dòng 156 lấy `exactHits.length ? exactHits : synHits`, **vứt bỏ hoàn toàn `synHits` (`Thuyết minh`)** dù người dùng nói *"Giữ nguyên ... số tiền, chỉ đổi lý do ..."*.
     - Do `hits.length === 1` (`soTien`), dòng 169 cắt chuỗi sau `"số tiền"` (`", chỉ đổi lý do thành phục vụ in phiếu kiểm kê cuối năm"`) đưa vào `parseFieldValue(soTien, ...)` → trả lỗi **`Mục "Số tiền (đồng)" cần là số hợp lệ.`** tại dòng 118 và **chưa từng gọi tới LLM `de-nghi-sua` ở dòng 366**.
   - **Hệ quả khi đối chiếu Haiku:** Đổi sang Claude Haiku **sẽ không tự làm `W02` Lượt 2 qua** nếu giữ nguyên mã nguồn hiện tại — ca này bắt buộc phải sửa luật ở chặng sau (chặng này chỉ đo, không sửa).

2. **Ghi nhận phụ về định tuyến thừa trên trang đang mở (không làm sai trực tiếp, nhưng tốn thêm 1–2 lượt gọi model và 1 slot hàng đợi):**
   - **Vị trí:** [app/server/tro-ly/dan-duong.js](../../../app/server/tro-ly/dan-duong.js#L87-L98) (dòng 87–88 và 98).
   - **Cơ chế:** Trên trang `tong-quan` / `ho-so`, câu phân tích dài không kết thúc bằng dấu `?` (`W09`: *"So sánh chi tiêu... sát hạn mức hơn"*, `W12`: *"Tóm tắt các rủi ro chính... trước khi quyết định"*) không khớp `question` ở dòng 87 và không chứa từ `ASK` ở dòng 98, nên trả về `khong-ro` → `lam-giup.js` gọi `phan-loai.js` LLM trước (tốn thêm 1–2 lượt LLM và 1 slot `hang-doi.js`) rồi mới trả `hoi-dap` để sang `hoi-dap.js`.

### 5.2. Những câu Claude Haiku có cơ hội cải thiện rõ rệt nhất

| Ưu tiên | Mã ca | Thực tế Ollama (`qwen3:4b-instruct`) | Điểm nghẽn của 4B | Cơ hội cải thiện của Claude Haiku |
|---|---|---|---|---|
| **1 (Rất cao)** | **`W03`** (Demo #3) | 1/3 tự động (0/3 đủ 2 vế), p50 **59,0s** | Không tuân lệnh `buoc: []` khi câu chỉ cần dữ kiện trang; gọi thừa `tim_ho_so + ly_do` gây **tràn `4096` token** (`4985`) & timeout `60s` | Ngữ cảnh 200K không bao giờ bị cắt; lập kế hoạch `buoc: []` đúng trang, giảm độ trễ từ ~59s xuống ~3–5s và giải thích đủ cả 2 vế *Hợp lệ* vs *Tác động Cao* |
| **2 (Rất cao)** | **`W10`** | **0/3**, p50 13,7s | `draftForm` rơi mất `soTien` 3/3 lần, thậm chí rò dòng nhắc nội bộ `tool-retry.js` vào trường `note` (Lần 2); Lần 1 mất `donVi='mkt'` | Gọi công cụ `fill_form` chuẩn lược đồ ngay lượt đầu, không kích hoạt `tool-retry`, điền đủ `soTien = 36000000`, `loaiChi = 'thiet-bi'`, tiêu đề sạch |
| **3 (Rất cao)** | **`W09`** | **0/3**, p50 **57,6s** | Lần 1–2 gọi nhầm `tim_ho_so` tràn `4096` token (`4476–4624`) & timeout `60s`; Lần 3 hỏi lại vô lý `"Năm nào?"` dù câu đã ghi `2026` | Lập đúng kế hoạch đa bước (`tong_hop` + `ngan_sach` 2 đơn vị) và viết so sánh súc tích có dẫn nguồn mà không bịa số mới |
| **4 (Cao)** | **`W07`** | **0/3**, p50 27,7s | Lượt 1 không bao giờ dùng `hoi_lai: { can: 'don_vi' }`; gọi `ngan_sach(7)` rồi trả `empty answer` / timeout | Tuân thủ chỉ dẫn `hoi_lai` khi câu hỏi định mức mơ hồ thiếu đơn vị, hiện đủ danh sách nút chọn cho Ban Giám đốc |
| **5 (Cao)** | **`W12`** | **1/3**, p50 27,4s | 2/3 lần nhét câu chữ tự do vào `trich_dan` thay vì ID fact → bị bộ kiểm tra chặn (`answer without citation`); lập thừa `xem` ×3 | Tuân thủ chặt ID trích dẫn `trang:*`, giảm số bước thừa (`buoc: []`), giữ ổn định 3/3 chất lượng tóm tắt điều hành |
| **6 (Trung bình)** | **`W04`** | **2/3**, p50 13,0s | 1/3 lần (Lần 2) nhét dòng chữ vào `trich_dan` thay vì `Budget:mkt:2026` → rơi về câu mẫu | Ổn định 3/3 với trích dẫn `Budget:mkt:2026` sạch, giảm từ 3 lượt gọi (do `tool-retry`) xuống 2 lượt gọi |
| **Giữ ổn định** | `W01`, `W05`, `W06`, `W08`, `W11` | **3/3** (100%) | `W01`/`W05` chạy luật; `W06`/`W08`/`W11` đã chạy ổn định trên 4B | Kiểm chứng không thoái lui; `W06` bỏ được 1 lượt `tool-retry` thừa |

---

## 6. 3 đoạn hội thoại nguyên văn đáng đưa vào buổi demo

### Đoạn 1 — Minh họa phân quyền theo đúng vai trò, phản hồi tức thì (`W01` & `W05`, 25–53 ms, ổn định 3/3)

- **Người dùng (`tp.kho` — Trưởng phòng Kho vận, đang ở Hộp việc):**
  > *"Bạn có thể duyệt và tạo đề nghị giúp tôi không?"*
- **Trợ lý (`31 ms`, `[LUẬT]`):**
  > *"Có, tôi hỗ trợ được các việc anh/chị vừa hỏi:"*
  > - **Duyệt nhanh** → nút `[Xem danh sách duyệt nhanh]` · `[Xem điều kiện]`
  > - **Soạn đề nghị** → nút `[Soạn đề nghị]`

Đối chiếu ngay cùng câu hỏi trên tài khoản **`nv.kho` (Nhân viên, không có quyền duyệt)**:
- **Trợ lý (`39 ms`, `[LUẬT]`):**
  > *"Anh/chị có thể soạn đề nghị. Quyền duyệt phụ thuộc vào nhóm được giao."*
  > - **Duyệt nhanh** *(giới hạn quyền, ẩn nút duyệt)*: Tài khoản chưa thuộc nhóm duyệt.
  > - **Soạn đề nghị** → nút `[Soạn đề nghị]`

### Đoạn 2 — Hiểu câu nói khẩu ngữ trên Hộp việc & lọc an toàn P3 (`W08`, 1,62s, 1 LLM, ổn định 3/3)

- **Người dùng (`tp.kho`, đang ở Hộp việc):**
  > *"Coi giùm mấy phiếu đang tồn rồi xử lý nhanh cho xong bớt"*
- **Trợ lý (`1.624 ms`, `[LLM×1]`):**
  > *"Chưa có hồ sơ nào duyệt nhanh được. 5 hồ sơ cần anh/chị xem riêng:*
  > *• Tạm ứng chi phí đào tạo an toàn lao động · tp.kho (Bước "Bổ sung đề nghị tạm ứng" không phải bước duyệt, hãy mở hồ sơ để xử lý)*
  > *• Mua pallet nhựa thay pallet gỗ · tp.kho (Bước "Bổ sung đề nghị" không phải bước duyệt, hãy mở hồ sơ để xử lý)*
  > *• Mua thêm kệ chứa hàng cho khu C · nv.kho · 9.600.000 đ (Tác động Cao)*
  > *• … và 2 hồ sơ khác"*

*(Cho thấy rõ AI hiểu ngôn ngữ tự nhiên nhưng vẫn tôn trọng tuyệt đối chốt chặn an toàn: không duyệt nhầm bước Bổ sung, không lọt hồ sơ Cần lưu ý hay Tác động Cao, và không tự duyệt khi chưa xác nhận.)*

### Đoạn 3 — Soạn sẵn yêu cầu bổ sung đúng ý người duyệt (`W11`, 1,73s, 1 LLM, ổn định 3/3)

- **Người dùng (`tp.kho`, đang mở hồ sơ *Thuê xe tải chuyển hàng về kho phụ*):**
  > *"Trả lại hồ sơ này giúp tôi, cần đính kèm hai báo giá cạnh tranh và làm rõ lịch vận chuyển"*
- **Trợ lý (`1.731 ms`, `[LLM×1]`):**
  > *"Soạn sẵn yêu cầu bổ sung cho hồ sơ này. Anh/chị xem lại rồi bấm xác nhận."*
  > - Thẻ hành động: **Yêu cầu bổ sung** · nút `[Điền vào ô quyết định]` (không tự gửi)
  > - Nội dung điền sẵn: *"Cần đính kèm hai báo giá cạnh tranh và làm rõ lịch vận chuyển cho khoản thuê xe tải chuyển hàng về kho phụ."*

*(Ghi chú bổ sung: Đoạn `W04` Lần 1/3 hỏi ngân sách Phòng Marketing 2026 kèm nguồn `Budget:mkt:2026` và `W12` Lần 2 tóm tắt rủi ro hồ sơ Nghiêm trọng có chất lượng chữ rất tốt, nhưng trên Ollama 4B còn xác suất rơi câu mẫu 1/3–2/3 do lỗi định dạng `trich_dan`; nên xem kết quả đối chiếu Haiku trước khi đưa vào kịch bản demo trực tiếp.)*

---

## 7. Chuẩn bị lượt đo đối chiếu Claude Haiku (DỪNG TRƯỚC LƯỢT GỌI CÓ PHÍ)

### 7.1. Đảm bảo cùng điều kiện đối chiếu (apples-to-apples)

- **Cùng SHA mã ứng dụng:** `3e3c5418` (giữ nguyên toàn bộ prompt, quyền duyệt, cấu hình demo và bộ holdout cũ).
- **Cùng bộ 12 câu hỏi & tiêu chí chấm:** `cfae1caa` ([app/eval/tro-ly-web-demo-12.json](../tro-ly-web-demo-12.json)).
- **Cùng dữ liệu demo đã đóng băng:** giữ nguyên các volume PostgreSQL / Flowable / SeaweedFS của stack cô lập `placetflow-eval` (`:39080` — `76` đề nghị, `1.798` nút EKG, đúng 2 task UUID mở của `W03`/`W11` và `W12`); chỉ đổi biến môi trường container `placetflow-eval-app-1` sang `LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY=...`, `ANTHROPIC_MODEL=...`, `ANTHROPIC_EFFORT=low` và giữ nguyên `EMBED_MODEL=embeddinggemma` chạy cục bộ trên Ollama (`0` chi phí embedding).
- **Cơ chế chạy:** dùng đúng runner [app/eval/tro-ly-web-demo.js](../tro-ly-web-demo.js) với `--base http://localhost:39080 --runs 3 --no-cold-start --out app/eval/results/tro-ly-web-demo-12-haiku-2026-11-23.json` *(lưu ý: khi chuyển sang Anthropic sẽ đếm số lần gọi API từ log/hook phía runner mà không sửa mã ứng dụng)*.

### 7.2. Model ID dự kiến

- **Mặc định trong mã nguồn** ([app/server/ai/llm.js:40](../../../app/server/ai/llm.js#L40), [app/compose.yml:66](../../../app/compose.yml#L66), [docs/AI_EVALUATION.md:18](../../../docs/AI_EVALUATION.md)):
  - **`ANTHROPIC_MODEL=claude-haiku-5-5`**
  - **`ANTHROPIC_EFFORT=low`** (`max_tokens: 16000`)
- **Lưu ý xác nhận trước khi chạy:** Nếu khóa API Anthropic hiện hành sử dụng tên model công khai dòng Haiku 4.5, có thể ghi đè qua biến môi trường `ANTHROPIC_MODEL=claude-haiku-4-5-20251001` (không cần sửa mã nguồn).

### 7.3. Ước tính số lần gọi API cho 36 lượt (12 ca × 3 lần)

Lưu ý kiến trúc quan trọng: tại [app/server/ekg/hoi-dap.js:168](../../../app/server/ekg/hoi-dap.js#L168), `duongTat = providerOf() === 'ollama'`, nên trên Anthropic đường tắt `duong-tat.js` tắt (`false`). Với bộ 12 ca này, `W01`/`W05` đi qua `kha-nang.js` (`0` call), `W02` T2 vẫn bị luật `de-nghi.js:156` chặn (`0` call), `W08`/`W11` đi qua `lam-giup.js` (`1` call), còn các ca hỏi đáp (`W03`, `W04`, `W06`, `W07`, `W09`, `W10`, `W12`) vốn đã đi qua model — bù lại Claude Haiku gọi `tool_use` chuẩn nên gần như không phát sinh lượt `tool-retry` như Ollama 4B (`97` call).

| Mã ca | Các lượt gọi Claude API / 1 lần lặp | Dự kiến / lần | Trần / lần | Tổng 3 lần |
|---|---|---:|---:|---:|
| `W01`, `W05` | Luật (`kha-nang.js`) | 0 | 0 | **0** |
| `W02` (2 lượt) | T1: `plan` + `pick` + `draftForm` (3) · T2: luật chặn (0) | 3 | 3 | **9** |
| `W03` | `plan` (`buoc: []`) + `answer` | 2 | 2 | **6** |
| `W04` | `plan` + `answer` | 2 | 2 | **6** |
| `W06` | `plan` + `answer` | 2 | 2 | **6** |
| `W07` (2 lượt) | T1: `plan` (`hoi_lai`, 1) · T2: `plan` + `answer` (2) | 3 | 4 | **9 – 12** |
| `W08` | `phan-loai` (1; tối đa 3 nếu rơi sang `hoi-dap`) | 1 | 3 | **3 – 9** |
| `W09` | `phan-loai` (1, do `dan-duong.js:98`) + `plan` + `answer` | 3 | 3 | **9** |
| `W10` | `plan` (`chi`) + `pick` + `draftForm` | 3 | 3 | **9** |
| `W11` | `suggestClarification` | 1 | 1 | **3** |
| `W12` | `phan-loai` (1, do `dan-duong.js:98`) + `plan` + `answer` | 3 | 3 | **9** |
| **Tổng cộng** | **12 tình huống (14 lượt hỏi / lần)** | **23** | **26** | **69 – 78 lượt gọi** |

*(Dự phòng tối đa ~**90 lượt gọi** nếu phát sinh một vài lượt retry mạng hoặc nhánh phụ.)*

### 7.4. Ngân sách đề xuất (chưa thực hiện bất kỳ lượt gọi có phí nào)

- **Ước lượng token (dựa trên độ dài prompt thực đo ở lượt Ollama):**
  - Input trung bình ~`2.200` token/lượt × `69–78` lượt ≈ **`152.000 – 172.000` input token** (biên an toàn ~`250.000` token).
  - Output trung bình (gồm `effort: low` + JSON tool call) ~`400` token/lượt × `69–78` lượt ≈ **`28.000 – 31.000` output token** (biên an toàn ~`50.000` token).
- **Chi phí tham chiếu theo khung giá dòng Claude Haiku (`$1,00 / 1M` input token · `$5,00 / 1M` output token):**
  - **Chi phí thực tế dự kiến (36 lượt):** **`~$0,30 – $0,35 USD`** (biên trên 90 lượt gọi: **`~$0,50 USD`**).
  - **Ngân sách trần đề xuất chốt trước khi chạy:** **`$1,50 – $2,00 USD`** (đủ dự phòng 3–4× cho chênh lệch biểu giá thực tế giữa `claude-haiku-5-5` và `claude-haiku-4-5`, hoặc 1 lượt kiểm tra kết nối trước khi chạy chính thức).

> **Trạng thái hiện tại:** Đã dừng hoàn toàn trước bước gọi Anthropic API có phí để chờ chốt model ID và ngân sách.

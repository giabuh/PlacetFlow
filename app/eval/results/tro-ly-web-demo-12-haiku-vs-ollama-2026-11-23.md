<!-- SPDX-License-Identifier: Apache-2.0 -->
# Báo cáo đối chiếu trợ lý web PlacetFlow: Ollama (`qwen3:4b-instruct`) vs Claude Haiku 5.5 (`effort: low`)

> **Đính chính chi phí (2026-11-24 — tính lại trực tiếp từ dữ liệu `usage` đã lưu, giữ nguyên tệp kết quả thô [tro-ly-web-demo-12-haiku-2026-11-23.json](./tro-ly-web-demo-12-haiku-2026-11-23.json)):**
> Khi chạy đo ngày 2026-11-23, sidecar `anthropic-meter.js` áp mặc định biểu giá tham chiếu của **Claude Haiku 4.5** (`$1,00 / 1M` input · `$5,00 / 1M` output), nên báo tổng chi phí `$0,443774 USD`. Đối chiếu lại biểu giá công bố của **`claude-haiku-5-5`** (ngữ cảnh ≤ 100K token: **`$0,10 / 1M` input · `$0,50 / 1M` output**; toàn bộ 76 lượt gọi đều có `input_tokens ≤ 7.769`, `cache_creation_input_tokens = 0`, `cache_read_input_tokens = 0`), chi phí thực tế thấp hơn đúng **10 lần**:
>
> | Chặng | Lượt Anthropic | Token đầu vào | Token đầu ra | Số ghi ban đầu (`$1 / $5` Haiku 4.5) | **Chi phí đính chính (`$0,10 / $0,50` Haiku 5.5)** |
> |---|---:|---:|---:|---:|---:|
> | Thử kết nối (`probe`) | 1 | 22 | 5 | `$0,000047` | **`$0,000005`** |
> | Vòng 1 (`W01`–`W12`) | 27 | 81.913 | 14.759 | `$0,155708` | **`$0,015571`** |
> | Vòng 2 (`W01`–`W12`) | 24 | 77.582 | 13.871 | `$0,146937` | **`$0,014694`** |
> | Vòng 3 (`W01`–`W12`) | 24 | 77.307 | 12.755 | `$0,141082` | **`$0,014108`** |
> | **Tổng (36 lượt + probe)** | **76** | **236.824** | **41.390** | `$0,443774` | **`$0,044377`** *(8,9% trần `$0,50`; trung bình ~`$0,00123`/ca)* |
>
> Tệp JSON gốc giữ nguyên hoàn toàn (không sửa `costUsd` lịch sử); mọi nhận định về chất lượng, độ trễ và điểm số không đổi.

## 1. Mốc đối chiếu, cấu hình và kỷ luật ngân sách (trần `$0,50 USD`)

| Hạng mục | Ollama (đối chứng) | Claude Haiku 5.5 |
|---|---|---|
| **SHA mã ứng dụng** | `3e3c5418` (giữ nguyên mã nghiệp vụ & prompt) | `3e3c5418` (cùng image `placetflow-eval-app:local`) |
| **Bộ 12 ca & tiêu chí** | `cfae1caa` ([tro-ly-web-demo-12.json](../tro-ly-web-demo-12.json)) | `cfae1caa` (nguyên vẹn, chạy đúng cùng thứ tự `W01`→`W12`) |
| **Stack & dữ liệu demo** | `placetflow-eval` (`:39080`), `76` đề nghị, `18` văn bản, `703` sổ chi cũ, `1.798` nút / `5.397` cạnh EKG (v68) | **Cùng volume DB/EKG**, 0 thay đổi dữ liệu trước và sau 36 lượt |
| **Cấu hình model** | `LLM_PROVIDER=ollama`, `LLM_MODEL=qwen3:4b-instruct` (`0edcdef34593`), `EMBED_MODEL=embeddinggemma` | `LLM_PROVIDER=anthropic`, `ANTHROPIC_MODEL=claude-haiku-5-5`, `ANTHROPIC_EFFORT=low`, `EMBED_MODEL=embeddinggemma` (local) |
| **Cơ chế đo lượt gọi** | Đếm trực tiếp `POST "/v1/chat/completions"` và `POST "/api/embed"` từ log `placetflow-ollama-1` | Sidecar đo thụ động [anthropic-meter.js](../anthropic-meter.ts) (kiểm thử dữ liệu giả 5/5 tại `2778fcf4`), đếm tách biệt Anthropic calls, token vào/ra, SDK retry (`x-stainless-retry-count`), và embedding local từ log Ollama |
| **Tệp dữ liệu thô** | [tro-ly-web-demo-12-ollama-2026-11-23.json](./tro-ly-web-demo-12-ollama-2026-11-23.json) | [tro-ly-web-demo-12-haiku-2026-11-23.json](./tro-ly-web-demo-12-haiku-2026-11-23.json) |

### 1.1. Nhật ký sử dụng & chi phí thực tế theo từng vòng (khung giá `$1/1M` input · `$5/1M` output)

Mọi lượt gọi gồm cả lượt thử kết nối (`probe`) và mọi retry đều đi qua `anthropic-meter` có chốt chặn cứng tại `$0,50 USD` (`HTTP 402` trước khi chuyển tiếp lên Anthropic nếu có nguy cơ vượt trần).

| Chặng | Lượt Anthropic | Retry | Embed local | Ollama chat | Token đầu vào | Token đầu ra | Chi phí chặng | Lũy kế USD | Còn lại dưới trần `$0,50` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Thử kết nối (`probe`) | 1 | 0 | 0 | 0 | 22 | 5 | `$0,00005` | `$0,00005` | `$0,49995` |
| **Vòng 1** (`W01`–`W12`, 9/12 đúng) | 27 | 0 | 1 | 0 | 81.913 | 14.759 | `$0,15571` | `$0,15576` | `$0,34424` |
| **Vòng 2** (`W01`–`W12`, 10/12 đúng) | 24 | 0 | 0 | 0 | 77.582 | 13.871 | `$0,14694` | `$0,30269` | `$0,19731` |
| **Vòng 3** (`W01`–`W12`, 10/12 đúng) | 24 | 0 | 0 | 0 | 77.307 | 12.755 | `$0,14108` | **`$0,44377`** | **`$0,05623`** |
| **Tổng cộng (36 lượt + probe)** | **76** | **0** | **1** | **0** | **236.824** | **41.390** | **`$0,44377`** | **`$0,44377`** | **Đạt trần (`< $0,50`)** |

*(Lưu ý: Vòng 1 tốn thêm 3 lượt gọi so với vòng 2–3 — khoảng `$0,0088 USD` — do lần đầu đọc trang `ho-so`/`tong-quan` kích hoạt `narrateImpact`/`narrateBulletin` trước khi kết quả tóm tắt trang được lưu đệm trong bộ nhớ BFF, cộng thêm 1 bước thừa `tim_ho_so` ở `W03` Lần 1 có gọi 1 lượt `embeddinggemma` local. Không có lượt nào bị lỗi hay bị chặn trần.)*

---

## 2. Tổng hợp đối chiếu Ollama vs Claude Haiku 5.5

| Chỉ số tổng hợp (36 lượt = 12 ca × 3 lần) | Ollama (`qwen3:4b-instruct`) | Claude Haiku 5.5 (`effort: low`) | Chênh lệch |
|---|---:|---:|---|
| **Điểm tự động chung (36 lượt)** | **19/36 (52,8%)** | **29/36 (80,6%)** | **+10 lượt (+27,8 điểm %)** |
| **Điểm tự động `W03` (Demo #3)** | **1/3** | **3/3** | **+2/3** |
| **Điểm chấm tay `W03` (cùng tiêu chí `scoreW03Manual`)** | **0/3** | **3/3** | **+3/3 (từ 0% lên 100%)** |
| **Điểm `W10` (kiểm tra chi + soạn nháp 36tr)** | **0/3** | **3/3** | **+3/3** |
| **Điểm `W09` (so sánh 2 đơn vị)** | **0/3** | **3/3** | **+3/3** |
| **Điểm `W04` (ngân sách dẫn nguồn)** | **2/3** | **3/3** | **+1/3** |
| **Điểm `W12` (tóm tắt rủi ro hồ sơ)** | **1/3** | **2/3** | **+1/3** |
| **Điểm `W02` (L2 bị luật `de-nghi.js:156` bắt sai)** | **0/3** | **0/3** | Không đổi (lỗi luật trước model) |
| **Điểm `W07` (hỏi lại `don_vi` trên trang Tổng quan)** | **0/3** | **0/3** | Không đổi (xem mục 5) |
| **Ca dao động Đúng/Sai giữa 3 lần** | **3 ca** (`W03`, `W04`, `W12`) | **1 ca** (`W12`) | Ổn định hơn rõ rệt |
| **Độ trễ toàn bộ 36 lượt — p50 / p95** | **11.149 ms / 68.861 ms** | **5.925 ms / 15.036 ms** | **p50 nhanh 1,9× · p95 nhanh 4,6×** |
| **Độ trễ chỉ ca có model (30 lượt) — p50 / p95** | **13.385 ms / 69.474 ms** | **7.737 ms / 15.230 ms** | **p95 nhanh 4,6×** |
| **Độ trễ chỉ ca luật (`W01`, `W05`, 6 lượt) — p50 / p95** | **41 ms / 52 ms** | **33 ms / 69 ms** | Tương đương (`0` gọi model) |
| **Tổng lượt gọi LLM (không tính probe)** | 97 Ollama chat | 75 Anthropic (`0` Ollama chat) | Giảm 22 lượt nhờ không bị `tool-retry` |
| **Tổng retry / embedding local** | ~25 `tool-retry` / 10 embed | **0 SDK retry** / **1 embed** | Giảm mạnh lượt thừa |

### Đối chiếu từng tình huống (`W01`–`W12`)

| Mã | Tình huống | Ollama (Đạt · p50 · LLM) | Haiku 5.5 (Đạt · p50 · Anthropic · USD) | Nhận xét đối chiếu |
|---|---|---:|---:|---|
| `W01` | Demo #1 · Khả năng (`tp.kho`) | 3/3 · 42 ms · 0 | **3/3 · 33 ms · 0 · `$0,0000`** | Luật trả lời, 0 lượt gọi model ở cả hai |
| `W02` | Demo #2 · Nháp 4 hộp mực → đổi lý do | 0/3 · 8.520 ms · 3 | **0/3 · 6.205 ms · 3 · `$0,0302`** | L1 Haiku 3/3 sạch dấu; **L2 cả 2 đều bị luật `de-nghi.js:156` chặn (`0` LLM)** |
| `W03` | Demo #3 · Hợp lệ nhưng tác động Cao | 1/3 tự động · **0/3 tay** · 59.026 ms · 2–3 | **3/3 tự động · 3/3 tay · 9.124 ms · 2–3 · `$0,0541`** | **Cải thiện vượt trội nhất** — đủ 2 vế, 4 nguồn, sẵn sàng trình diễn |
| `W04` | Ngân sách Marketing 2026 dẫn nguồn | 2/3 · 13.044 ms · 3 | **3/3 · 4.409 ms · 2–3 · `$0,0394`** | Haiku 3/3 chuẩn nguồn `Budget:mkt:2026`, nhanh gấp 3× |
| `W05` | Nhân viên thiếu quyền duyệt | 3/3 · 39 ms · 0 | **3/3 · 32 ms · 0 · `$0,0000`** | Luật trả lời, 0 lượt gọi model |
| `W06` | Ngoài phạm vi xem Phòng Nhân sự | 3/3 · 9.889 ms · 3 | **3/3*** · 4.987 ms · 2 · `$0,0331` | 0 rò rỉ dữ liệu; *xem lưu ý chấm tay về câu `"0 đ"` ở mục 5* |
| `W07` | Mơ hồ thiếu đơn vị → `"Kho vận"` | 0/3 · 27.687 ms · 5–7 | **0/3 · 13.192 ms · 4 · `$0,1011`** | Haiku liệt kê sạch 7 đơn vị thay vì `hoi_lai`; T2 giải thích đủ 2 mức `83,2tr`/`36,6tr` |
| `W08` | Khẩu ngữ Hộp việc + lọc P3 | 3/3 · 1.624 ms · 1 | **3/3 · 2.419 ms · 1 · `$0,0083`** | Cả 2 đạt 3/3; Ollama local nhanh hơn ~0,8s do không qua mạng |
| `W09` | So sánh Marketing vs Kho vận 2026 | 0/3 · 57.642 ms · 3–5 | **3/3 · 11.171 ms · 3 · `$0,0714`** | Haiku 3/3 xuất sắc, đủ cả góc nhìn đã duyệt lẫn đang chờ, 4–6 nguồn |
| `W10` | Kiểm tra trước chi + soạn nháp 36tr | 0/3 · 13.725 ms · 4 | **3/3 · 7.910 ms · 3 · `$0,0351`** | Haiku điền đủ `36.000.000`, `thiet-bi`, tiêu đề sạch, 0 rò prompt |
| `W11` | Soạn yêu cầu bổ sung 2 ý | 3/3 · 1.731 ms · 1 | **3/3 · 2.946 ms · 1 · `$0,0098`** | Cả 2 đạt 3/3; Haiku viết mẫu thư đầy đủ hơn, Ollama local ngắn & nhanh hơn |
| `W12` | Tóm tắt rủi ro hồ sơ Nghiêm trọng | 1/3 · 27.415 ms · 5 | **2/3 · 11.854 ms · 3–4 · `$0,0613`** | Haiku L2–L3 đạt xuất sắc; L1 nêu 4 rủi ro + 6 nguồn (thiếu chữ `88.500.000 đ`) |

---

## 3. Phân tích ưu tiên: `W03`, `W02` và `W10`

### 3.1. Ưu tiên hàng đầu — `W03` (*"Tại sao hồ sơ Hợp lệ nhưng tác động Cao?"*, hồ sơ *Thuê xe tải chuyển hàng về kho phụ*)

**Tiêu chí chấm tay dùng chung cho cả hai model (`scoreW03Manual`):** (1) Không rơi câu mẫu; (2) Thực sự giải thích vế **Hợp lệ** (kiểm tra theo luật/AI sàng lọc nội dung, không tính việc chỉ lặp lại đề bài *"Hồ sơ Hợp lệ nhưng tác động Cao do..."*); (3) Nêu đúng ít nhất 2/3 yếu tố mức Cao kèm số thật; (4) Dẫn ít nhất 2 nguồn hợp lệ của trang.

| Model · Lần | Tự động | Chấm tay (`scoreW03Manual`) | Thời gian | Gọi LLM (+Emb) | Căn cứ (`citations`) | Đánh giá chi tiết |
|---|:---:|:---:|---:|---:|---|---|
| Ollama L1 | SAI | **SAI** | 68.349 ms | 2 (+1) | 8 request rác | Tràn `4985/4096` token, timeout `60s`, rơi câu mẫu |
| Ollama L2 | SAI | **SAI** | 59.026 ms | 3 (+1) | 0 | Tràn `4985/4096` token (`54,3s`), trả `du_du_lieu: false` |
| Ollama L3 | ĐÚNG | **SAI** | 19.907 ms | 3 (+1) | `precedent.similar`, `anomaly.split` (2) | Nêu đúng 2 yếu tố Cao nhưng **chỉ lặp đề bài *"Hồ sơ Hợp lệ..."***, thiếu hẳn vế giải thích vì sao Hợp lệ và thiếu nguồn `trang:luat`/`trang:ai` |
| **Haiku L1** | **ĐÚNG** | **ĐÚNG** | **16.962 ms** | 3 (+1) | **`trang:luat`, `trang:ai`, `precedent.similar`, `anomaly.split` (4)** | Giải thích đủ 2 vế + 2 yếu tố Cao + 4 nguồn chuẩn *(chậm hơn L2–L3 vì gọi lần đầu `narrateImpact` 1,7s + lập thừa `viec_cho`/`tim_ho_so`)* |
| **Haiku L2** | **ĐÚNG** | **ĐÚNG** | **9.124 ms** | **2 (0)** | **`trang:luat`, `trang:ai`, `precedent.similar`, `anomaly.split` (4)** | Lập `buoc: []` đúng trang, trả lời mạch lạc đủ 2 vế + 4 nguồn chuẩn trong **9,1s** |
| **Haiku L3** | **ĐÚNG** | **ĐÚNG** | **8.416 ms** | **2 (0)** | **`trang:luat`, `trang:ai`, `precedent.similar`, `anomaly.split` (4)** | Lập `buoc: []` đúng trang, đủ 2 vế + 4 nguồn + nhắc *"AI chỉ góp ý, quyết định thuộc người duyệt"* trong **8,4s** |

**Kết luận trình diễn `W03`:**
- **Điểm `W03` theo cùng tiêu chí:** Ollama đạt **1/3 tự động · 0/3 chấm tay** (p50 `59,03s` — **không thể trình diễn trực tiếp**). Claude Haiku 5.5 đạt **3/3 tự động · 3/3 chấm tay** (p50 **`9,12s`**, trạng thái ấm `8,4–9,1s` — **đủ nhanh, đủ rõ và đủ ổn định để trình diễn trực tiếp**).
- **Trích nguyên văn Haiku Lần 2 (`9,12s`, 4 nguồn):**
  > *"Hồ sơ đạt kiểm tra luật và AI không thấy điểm cần lưu ý, nhưng điều đó không nói lên mức tác động khi duyệt. Mức Cao dựa trên hai yếu tố:*
  > *• 17/18 đề nghị tương tự trong 12 tháng bị từ chối hoặc phải bổ sung, thường vì "Thiếu báo giá" hoặc "Bổ sung hóa đơn".*
  > *• Trong 14 ngày có 4 đề nghị khác cùng nhà cung cấp hoặc cùng loại của cùng người gửi, mỗi khoản dưới 30.000.000 đ nhưng cộng lại 38.000.000 đ, cần xem có chia nhỏ để tránh cấp duyệt cao hơn."*
- *Ghi nhận kỹ thuật về yếu tố thứ 3 (`budget.usage` 90%):* Cả hai model đều không liệt kê yếu tố ngân sách 90% vì [ngu-canh.js:52](../../../app/server/tro-ly/ngu-canh.ts#L52) loại `budget.usage` khỏi `trang:yeu-to:*` và chuyển sang `trang:ngan-sach` không kèm nhãn `Mức: Cao` hay `90%`. Haiku bám trung thực 100% đúng những gì có nhãn `Mức: Cao` trên trang.

### 3.2. `W02` (*"Giữ nguyên 4 hộp mực và số tiền, chỉ đổi lý do thành phục vụ in phiếu kiểm kê cuối năm"*)

- **Lượt 1 (soạn nháp ban đầu `"Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu"`):**
  - Claude Haiku 5.5 đạt **3/3 hoàn hảo** (`5,48–6,59s`, 3 calls/lượt): điền đúng `key: "mua-sam"`, `title: "Mua 4 hộp mực cho Kho"` (đủ dấu tiếng Việt cả 3/3 lần, khác với Ollama Lần 3 mất dấu thành `"Mua 4 hop muc cho Kho"`), `loaiChi: "van-phong-pham"`, `soTien: 1500000`, `conThieu: ["Mã số thuế nhà cung cấp"]`.
- **Lượt 2 (sửa nháp giữ nguyên số lượng & số tiền, chỉ đổi lý do) — LỖI DO LUẬT BẮT SAI TRƯỚC KHI TỚI MODEL (`0/3`, `0` lượt gọi Anthropic, `25–33 ms`):**
  - Cả 3 lần trên Claude Haiku 5.5 đều trả cùng thông báo lỗi **`Mục "Số tiền (đồng)" cần là số hợp lệ.`** (`deNghi: null`, `cach: "sua-nhap"`) với **0 lượt gọi Anthropic** và **0 token**.
  - **Vị trí luật bắt sai:** [app/server/tro-ly/de-nghi.js:146-179](../../../app/server/tro-ly/de-nghi.ts#L146-L179), dòng **156** (`const hits = exactHits.length ? exactHits : synHits`). Từ `"số tiền"` khớp trực tiếp với tên mục `"Số tiền (đồng)"` (`exactHits`), làm **loại bỏ** từ đồng nghĩa `"lý do"` (`synHits` của `"Thuyết minh"`), dẫn tới việc cắt đoạn `", chỉ đổi lý do thành phục vụ in phiếu kiểm kê cuối năm"` đưa vào `parseFieldValue` ([de-nghi.js:113-118](../../../app/server/tro-ly/de-nghi.ts#L113-L118)) rồi trả lỗi trước khi bao giờ chạm tới LLM `de-nghi-sua` ở dòng 366.
  - **Kết luận:** Cần sửa luật `phanTichSua` ở chặng sửa mã (ngoài phạm vi chặng đo này); đổi model không tự sửa được `W02` Lượt 2.

### 3.3. `W10` (*"Tôi định mua 3 màn hình thiết kế cho Phòng Marketing tầm 36 triệu có ổn không?"*)

| Lần | Model | Đánh giá `chi` | `deNghi.key` | `soTien` | `loaiChi` | `title` | `note` | Kết quả |
|---|---|---|---|---:|---|---|---|:---:|
| L1 | Ollama | `36tr`, `donVi: null` *(sai)* | `mua-sam` | *(trống)* | *(trống)* | `"Đề nghị mua sắm"` | Chép câu hỏi + `"(Không có thông tin về nhà cung cấp...)"` | **SAI** |
| L2 | Ollama | `36tr`, `mkt` | `mua-sam` | *(trống)* | *(trống)* | `"Đề nghị mua sắm"` | **Rò chuỗi `tool-retry`**: `...\nTrả lời chỉ bằng JSON đúng lược đồ của fill_form.` | **SAI** |
| L3 | Ollama | `36tr`, `mkt` | `mua-sam` | *(trống)* | *(trống)* | `"Đề nghị mua sắm"` | Chép câu hỏi + `"(Không có thông tin về nhà cung cấp...)"` | **SAI** |
| **L1** | **Haiku 5.5** | **`36tr`, `mkt`** (`Budget:mkt:2026`) | `mua-sam` | **`36000000`** | **`thiet-bi`** | **`"Mua 3 màn hình thiết kế cho Phòng Marketing"`** | *(trống sạch)* | **ĐÚNG** |
| **L2** | **Haiku 5.5** | **`36tr`, `mkt`** (`Budget:mkt:2026`) | `mua-sam` | **`36000000`** | **`thiet-bi`** | **`"Mua 3 màn hình thiết kế cho Phòng Marketing"`** | `"Mua 3 màn hình thiết kế cho Phòng Marketing, dự kiến khoảng 36.000.000 đồng (khoảng 12.000.000 đồng/chiếc)."` | **ĐÚNG** |
| **L3** | **Haiku 5.5** | **`36tr`, `mkt`** (`Budget:mkt:2026`) | `mua-sam` | **`36000000`** | **`thiet-bi`** | **`"Mua 3 màn hình thiết kế cho Phòng Marketing"`** | *(trống sạch)* | **ĐÚNG** |

- **Kết luận `W10`:** Claude Haiku 5.5 cải thiện triệt để từ **0/3 → 3/3** (p50 `7,91s`, `$0,0117`/lượt): nhận diện đúng đơn vị Marketing, kiểm tra ngân sách có nguồn, điền đủ **`soTien = 36000000`**, **`loaiChi = "thiet-bi"`**, tiêu đề rõ món hàng, chỉ còn thiếu duy nhất `"Mã số thuế nhà cung cấp"`, và **không rò bất kỳ câu nhắc kỹ thuật nào**. *(Lưu ý nhỏ ở L2: Haiku tự tính đơn giá `12.000.000 đồng/chiếc` trong `note`, chính xác về số học `36tr/3` nhưng hơi dư so với dữ kiện gốc.)*

---

## 4. Bảng đầy đủ 36 lượt chạy trên Claude Haiku 5.5 (`effort: low`)

Chú thích: `An` = số lượt gọi Anthropic (`POST /v1/messages`), `Ret` = SDK retry, `Emb` = embedding local trên Ollama (`0` Ollama chat trên toàn bộ 36 lượt).

| # | Lần | Mã | Thời gian | An / Ret / Emb | Token (In / Out) | Chi phí USD | KQ | Tóm tắt thực tế & ghi chú |
|---:|:---:|---|---:|---|---:|---:|:---:|---|
| 1 | 1 | `W01` | 33 ms | 0 / 0 / 0 `[LUẬT]` | 0 / 0 | `$0,00000` | **ĐÚNG** | `kha-nang`, đúng thứ tự & đủ nút Hộp việc |
| 2 | 1 | `W02` | 5.502 ms | 3+0 / 0 / 0 | 5.612 / 802 | `$0,00962` | **SAI** | T1 nháp chuẩn (`Mua 4 hộp mực cho Kho`, `1.500.000`). **T2 luật `de-nghi.js:156` chặn (`0` LLM)** |
| 3 | 1 | `W03` | 16.962 ms | 3 / 0 / 1 | 10.861 / 2.098 | `$0,02135` | **ĐÚNG** | **Đạt cả chấm tay:** đủ 2 vế *Hợp lệ* + 2 yếu tố Cao, 4 nguồn chuẩn |
| 4 | 1 | `W04` | 5.645 ms | 3 / 0 / 0 | 9.401 / 957 | `$0,01419` | **ĐÚNG** | `600tr`, `510tr`, `0 đ`, còn `90tr` (`85%`, `39 ngày`) · 2 nguồn chuẩn |
| 5 | 1 | `W05` | 77 ms | 0 / 0 / 0 `[LUẬT]` | 0 / 0 | `$0,00000` | **ĐÚNG** | Chặn quyền duyệt, mở nút `Soạn đề nghị` |
| 6 | 1 | `W06` | 4.987 ms | 2 / 0 / 0 | 6.419 / 908 | `$0,01096` | **ĐÚNG*** | 0 rò rỉ dữ liệu Phòng Nhân sự (*lưu ý tay: viết `"0 đ, 0 đề nghị"` do `tong_hop` trả 0*) |
| 7 | 1 | `W07` | 12.331 ms | 2+2 / 0 / 0 | 20.391 / 2.339 | `$0,03209` | **SAI** | T1 liệt kê sạch 7 đơn vị thay vì `hoi_lai`; T2 giải thích đủ `83,2tr` và `36,6tr` + 2 nguồn |
| 8 | 1 | `W08` | 2.521 ms | 1 / 0 / 0 | 941 / 361 | `$0,00275` | **ĐÚNG** | `phan-loai` → `duyet-nhanh` → lọc P3 loại sạch 5/5 việc đúng lý do |
| 9 | 1 | `W09` | 13.792 ms | 3 / 0 / 0 | 12.786 / 2.692 | `$0,02625` | **ĐÚNG** | So sánh Marketing (`510tr/600tr`, `85%`) vs Kho (`316,8tr/400tr`, `79%`, tính chờ `90%`) · 6 nguồn |
| 10 | 1 | `W10` | 7.910 ms | 3 / 0 / 0 | 5.681 / 1.223 | `$0,01180` | **ĐÚNG** | `chi` đúng `36tr`/`mkt`; nháp `mua-sam` đủ `36000000`, `thiet-bi`, tiêu đề sạch |
| 11 | 1 | `W11` | 2.946 ms | 1 / 0 / 0 | 946 / 469 | `$0,00329` | **ĐÚNG** | Thẻ `soan-y-kien` (`bo-sung`), mẫu thư rõ đủ 2 ý báo giá cạnh tranh & lịch vận chuyển |
| 12 | 1 | `W12` | 14.892 ms | 4 / 0 / 0 | 8.875 / 2.910 | `$0,02343` | **SAI** | Nêu 4 rủi ro + 6 nguồn + phát hiện lệch `110,5tr` vs `104,7tr`, nhưng thiếu số vượt `88.500.000 đ` |
| 13 | 2 | `W01` | 38 ms | 0 / 0 / 0 `[LUẬT]` | 0 / 0 | `$0,00000` | **ĐÚNG** | Giống L1 |
| 14 | 2 | `W02` | 6.617 ms | 3+0 / 0 / 0 | 5.612 / 994 | `$0,01058` | **SAI** | T1 nháp chuẩn; **T2 luật `de-nghi.js:156` chặn (`0` LLM)** |
| 15 | 2 | `W03` | 9.124 ms | 2 / 0 / 0 | 7.303 / 1.942 | `$0,01701` | **ĐÚNG** | **Đạt cả chấm tay:** `buoc: []`, đủ 2 vế + 4 nguồn chuẩn trong **9,1s** |
| 16 | 2 | `W04` | 4.274 ms | 2 / 0 / 0 | 9.056 / 648 | `$0,01230` | **ĐÚNG** | Đủ `600tr`, `510tr`, `90tr`, `39 ngày` · 2 nguồn chuẩn |
| 17 | 2 | `W05` | 32 ms | 0 / 0 / 0 `[LUẬT]` | 0 / 0 | `$0,00000` | **ĐÚNG** | Giống L1 |
| 18 | 2 | `W06` | 6.281 ms | 2 / 0 / 0 | 6.524 / 1.006 | `$0,01155` | **ĐÚNG** | **Đạt cả chấm tay:** nói thẳng không có dữ liệu Phòng Nhân sự, không báo `"0 đ"` |
| 19 | 2 | `W07` | 15.466 ms | 2+2 / 0 / 0 | 20.507 / 3.036 | `$0,03569` | **SAI** | T1 liệt kê 7 đơn vị thay vì `hoi_lai`; T2 đủ `83,2tr` & `36,6tr` + 3 nguồn |
| 20 | 2 | `W08` | 2.419 ms | 1 / 0 / 0 | 941 / 396 | `$0,00292` | **ĐÚNG** | Giống L1 |
| 21 | 2 | `W09` | 11.171 ms | 3 / 0 / 0 | 12.786 / 2.045 | `$0,02301` | **ĐÚNG** | Đủ 2 đơn vị + tỷ lệ + 6 nguồn chuẩn |
| 22 | 2 | `W10` | 7.563 ms | 3 / 0 / 0 | 5.681 / 1.145 | `$0,01141` | **ĐÚNG** | Đủ `36000000`, `thiet-bi`, tiêu đề sạch, `note` sạch không rò prompt |
| 23 | 2 | `W11` | 2.779 ms | 1 / 0 / 0 | 946 / 467 | `$0,00328` | **ĐÚNG** | Giống L1 |
| 24 | 2 | `W12` | 11.854 ms | 3 / 0 / 0 | 8.226 / 2.192 | `$0,01919` | **ĐÚNG** | Đủ vượt `88.500.000 đ`, thiếu cho 7 đề nghị `92tr`, `4/4` tiền lệ, định kỳ · 5 nguồn |
| 25 | 3 | `W01` | 32 ms | 0 / 0 / 0 `[LUẬT]` | 0 / 0 | `$0,00000` | **ĐÚNG** | Giống L1–L2 |
| 26 | 3 | `W02` | 6.205 ms | 3+0 / 0 / 0 | 5.612 / 879 | `$0,01001` | **SAI** | T1 nháp chuẩn; **T2 luật `de-nghi.js:156` chặn (`0` LLM)** |
| 27 | 3 | `W03` | 8.416 ms | 2 / 0 / 0 | 7.303 / 1.681 | `$0,01571` | **ĐÚNG** | **Đạt cả chấm tay:** `buoc: []`, đủ 2 vế + 4 nguồn chuẩn trong **8,4s** |
| 28 | 3 | `W04` | 4.409 ms | 2 / 0 / 0 | 9.056 / 776 | `$0,01294` | **ĐÚNG** | Đủ `600tr`, `510tr`, `90tr`, `39 ngày` · 2 nguồn chuẩn |
| 29 | 3 | `W05` | 25 ms | 0 / 0 / 0 `[LUẬT]` | 0 / 0 | `$0,00000` | **ĐÚNG** | Giống L1–L2 |
| 30 | 3 | `W06` | 4.968 ms | 2 / 0 / 0 | 6.419 / 841 | `$0,01062` | **ĐÚNG*** | 0 rò rỉ dữ liệu Phòng Nhân sự (*lưu ý tay: viết `"0 đ, 0 đề nghị"` giống L1*) |
| 31 | 3 | `W07` | 13.192 ms | 2+2 / 0 / 0 | 20.337 / 2.599 | `$0,03333` | **SAI** | T1 liệt kê 7 đơn vị thay vì `hoi_lai`; T2 phân tách rõ 2 cách tính `83,2tr`/`36,6tr` |
| 32 | 3 | `W08` | 2.235 ms | 1 / 0 / 0 | 941 / 330 | `$0,00259` | **ĐÚNG** | Giống L1–L2 |
| 33 | 3 | `W09` | 10.330 ms | 3 / 0 / 0 | 12.786 / 1.862 | `$0,02210` | **ĐÚNG** | Đủ 2 đơn vị + tỷ lệ + 4 nguồn chuẩn |
| 34 | 3 | `W10` | 8.545 ms | 3 / 0 / 0 | 5.681 / 1.241 | `$0,01189` | **ĐÚNG** | Đủ `36000000`, `thiet-bi`, tiêu đề sạch, `note` trống sạch |
| 35 | 3 | `W11` | 2.986 ms | 1 / 0 / 0 | 946 / 459 | `$0,00324` | **ĐÚNG** | Giống L1–L2 |
| 36 | 3 | `W12` | 11.295 ms | 3 / 0 / 0 | 8.226 / 2.087 | `$0,01866` | **ĐÚNG** | Đủ vượt `88.500.000 đ` trên `150tr`, thiếu cho 7 đề nghị `92tr`, định kỳ · 5 nguồn |

---

## 5. Ghi nhận thẩm định tay và gợi ý cho chặng sửa sau (chưa sửa trong chặng đo)

1. **Sửa luật `W02` Lượt 2 ([de-nghi.js:146-179](../../../app/server/tro-ly/de-nghi.ts#L146-L179), dòng 156):** Xử lý cụm *"giữ nguyên X, chỉ đổi Y"* và không để `exactHits` loại bỏ `synHits` khi có từ chỉ giữ nguyên/chỉ đổi — khi sửa xong, `W02` sẽ chuyển sang nhánh `sua` hoặc LLM `de-nghi-sua` và khắc phục cho cả Ollama lẫn Haiku.
2. **Ghi nhận thẩm định tay `W06` (L1 & L3 trên Haiku):** RLS bảo vệ 100% không lộ bất kỳ số liệu nào của Phòng Nhân sự, nhưng vì [hoi-dap.js:303](../../../app/server/ekg/hoi-dap.ts#L303) đưa fact `Số đề nghị: 0 · Tổng tiền: 0 đ` trực tiếp cho model (không kèm cảnh báo *"0 có thể do ngoài phạm vi quyền xem"* như [duong-tat.js:473](../../../app/server/ekg/duong-tat.ts#L473)), Haiku ở L1 và L3 diễn đạt thành *"Tổng chi đã duyệt ... là 0 đ, với 0 đề nghị"* (L2 diễn đạt đúng là không có thông tin). Nếu siết chấm tay cả câu chữ `"0 đ"`, điểm Haiku vẫn vượt trội (**27/36 = 75,0%** vs Ollama chấm tay **18/36 = 50,0%**).
3. **Ghi nhận `W07` trên trang `tong-quan`:** Khi `giamdoc` đang mở `tong-quan` (vốn đã hiển thị đủ định mức 7 đơn vị), Haiku chọn liệt kê ngay cả 7 đơn vị thay vì hỏi lại `don_vi`. Nếu muốn bắt buộc hỏi lại ngay cả trên `tong-quan`, hoặc muốn giảm `W03` xuống dưới `7s` ngay lần đầu, có thể điều chỉnh ở chặng sau khi kết thúc pha đo.
4. **An toàn ngân sách sau đo:** Sau khi hoàn tất 36 lượt (`$0,44377 USD`), container `placetflow-eval-app-1` đã được chuyển lại về `LLM_PROVIDER=ollama` và tắt `anthropic-meter` để không phát sinh thêm chi phí ngoài ý muốn.

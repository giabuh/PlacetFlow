<!-- SPDX-License-Identifier: Apache-2.0 -->
# Mô hình AI và kết quả đo

Cách chọn model, dữ liệu nào rời máy chủ, và các lần đo sàng lọc hồ sơ cùng trợ lý gợi ý quy trình.

Bản cài mới không dùng AI (`LLM_PROVIDER=off`, do `scripts/init-env.sh` ghi). Lựa chọn đầu tiên là model chạy trên máy chủ (`LLM_PROVIDER=ollama`, cũng là giá trị khi không đặt; `qwen3:4b-instruct`): không cần khóa API, tải xong model thì chạy không cần mạng, chữ của hồ sơ không rời máy chủ. Container model nằm sau profile `ollama` nên một lần `./scripts/up.sh` mới không nặng thêm; chạy nó bằng `docker compose --profile ollama up -d` (hoặc `COMPOSE_PROFILES=ollama` trong `.env`). Không có model thì quy tắc vẫn quyết định, không việc nào phải chờ. Claude Haiku 5.5 (`claude-haiku-5-5`) qua API của Anthropic là tùy chọn, bật bằng `LLM_PROVIDER=anthropic` (dùng hẳn) hoặc `LLM_FALLBACK=anthropic` (chỉ dự phòng khi lượt gọi tại chỗ hỏng, hiện nhãn **Dùng AI ngoài**) kèm `ANTHROPIC_API_KEY` trong `.env`; chỉ có khóa mà không đặt `LLM_PROVIDER` hay `LLM_FALLBACK` thì máy chủ vẫn dùng model tại chỗ và ghi một cảnh báo khi gọi AI lần đầu.

`qwen3:4b-instruct` (Apache-2.0) chạy qua Ollama (MIT) trong Docker. Trên GPU 4 GB (RTX 3050 Ti), một lượt gọi công cụ mất khoảng 1,3 giây.
Không dùng các model có giấy phép không được OSI phê duyệt (Llama Community License; Gemma 1 đến 3 dùng điều khoản riêng của Google). Gemma 4 theo Apache-2.0 nên không bị loại vì giấy phép, nhưng `qwen3:4b-instruct` được chọn vì vừa GPU 4 GB, đủ tiếng Việt và gọi công cụ ổn định (xem [ADR 0006](adr/0006-ollama-qwen3.md)).

## Dùng Claude qua API (tùy chọn)

Claude Haiku 5.5 chỉ chạy khi bạn chọn nó. Thêm hai dòng vào `.env` rồi chạy `docker compose up -d`:

```bash
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=<khóa API của trường>
# Tùy chọn: ANTHROPIC_MODEL (mặc định claude-haiku-5-5),
# ANTHROPIC_EFFORT (mặc định low; medium hoặc high suy nghĩ kỹ hơn nhưng chậm hơn)
```

- Cả ba việc của AI trên hồ sơ (điền giúp, đọc mục đích và ghi chú, soạn câu hỏi bổ sung) đổi theo; vai trò của AI không đổi: chỉ nâng cảnh báo, không duyệt hay từ chối.
- **Dữ liệu rời khỏi trường:** lời mô tả, mục đích, ghi chú và dữ liệu phòng ban mà bước sàng lọc tra được, và chữ trong tệp PDF của quy trình bật đọc tệp, gửi tới Anthropic. Vì dữ liệu rời máy chủ khi bật Claude, trường phải có căn cứ pháp lý và thông báo cho người dùng theo quy định bảo vệ dữ liệu cá nhân trước khi dùng; nếu không, giữ model tại chỗ (mặc định, `--profile ollama`).
- Cần Internet; mỗi lượt gọi tính phí theo token. Mất mạng, hết hạn mức hay Claude từ chối thì hồ sơ ghi nội dung chưa được đọc trước và quy tắc vẫn quyết định, như khi model tại chỗ tắt.
- Với Claude Opus 5.5, Sonnet 5.5 và Fable 5.1, yêu cầu bị bộ lọc an toàn từ chối được chạy lại trên model Anthropic đề xuất (`fallbacks: "default"`).
- Muốn có số đo của Claude: bật Claude rồi chạy `./scripts/eval-screening.sh screening-holdout.json`; kết quả lưu ở `app/eval/results/`. Model tại chỗ chưa được đo trên mọi bộ đo (xem Giới hạn bên dưới).
- Quay lại model tại chỗ: bỏ dòng `LLM_PROVIDER=anthropic` và bật `--profile ollama`; không cần khóa API.

### Bật Claude riêng cho Trợ lý web (giữ phần còn lại chạy Ollama)

Nếu chỉ muốn tăng chất lượng và tốc độ cho **Trợ lý web** mà vẫn giữ Mattermost, sàng lọc hồ sơ (kèm chữ PDF), AI vẽ quy trình, tóm tắt tác động/bản tin và tìm kiếm ngữ nghĩa ở lại máy chủ:

```bash
LLM_PROVIDER=ollama
WEB_ASSISTANT_LLM_PROVIDER=anthropic
WEB_ASSISTANT_LLM_MODEL=claude-haiku-5-5   # tùy chọn; bỏ trống = kế thừa ANTHROPIC_MODEL
WEB_ASSISTANT_ANTHROPIC_EFFORT=low         # tùy chọn; bỏ trống = kế thừa ANTHROPIC_EFFORT
ANTHROPIC_API_KEY=<khóa API>
```

- Khi để trống cả ba biến `WEB_ASSISTANT_LLM_*`, Trợ lý web kế thừa hoàn toàn cấu hình hệ thống (`LLM_PROVIDER`, model, effort, `LLM_FALLBACK`).
- **Các lời gọi đi qua `WEB_ASSISTANT_LLM_PROVIDER`:** `hoi-dap-plan`, `hoi-dap-answer` (Hỏi đáp web), `chon_quy_trinh` + `fill_form` + `cap_nhat_nhap` (soạn/sửa nháp web), `chon_viec` (phân loại việc khi câu mơ hồ), và `suggest_clarification` (khi Trợ lý web soạn yêu cầu bổ sung qua thẻ hành động).
- **Các lời gọi vẫn giữ nguyên 0 lượt AI hoặc theo cấu hình hệ thống:** các câu khả năng/quyền/điều kiện duyệt nhanh (`kha-nang.ts`) giữ 0 lượt AI; đọc ngữ cảnh trang cho Trợ lý web (`ngu-canh.ts` `docTrang`) dùng `?gon=1` nên không kích hoạt `narrateImpact`/`narrateBulletin` thừa (0 lượt AI); riêng các màn hình xem hồ sơ/tổng quan gọi trực tiếp `GET /api/tasks/:id/impact` và `GET /api/ban-tin` dùng provider hệ thống và trả kết quả từ bộ nhớ đệm `narrate.ts` (0 lượt AI) khi trùng yếu tố; Mattermost, `ai-screen`, `proposePart`, `EMBED_MODEL` đều giữ trên máy chủ.
- **Chi tiết phạm vi dữ liệu rời máy chủ và lệnh bật/tắt:** xem [docs/guides/CONFIGURATION.md](guides/CONFIGURATION.md#chọn-riêng-mô-hình-cho-trợ-lý-web-tùy-chọn).


## Đánh giá sàng lọc

Hai bộ ca gắn nhãn chạy qua đúng bước `ai-screen` với bước tra dữ liệu, bảng DMN đã triển khai và model thật, chỉ đọc, không tạo hồ sơ hay cấp giấy. Nhãn theo đặc tả: luật sai thì `khong-du-dieu-kien` bất kể ghi chú; đủ điều kiện mà ghi chú thuộc nhóm (a)–(d) thì `can-luu-y`; còn lại `hop-le`.

- `app/eval/screening-holdout.json` (54 ca: 22 sinh viên, 16 đề cương, 16 tờ trình): viết và commit trước khi chạy lần nào, **không dùng để chỉnh prompt**. Đây là con số chính.
- `app/eval/screening-cases.json` (80 ca: 32 sinh viên, 24 đề cương, 24 tờ trình): prompt và tiêu chí đã được chỉnh trên bộ này (32 ca sinh viên, lần chạy đầu với prompt gốc: 26/32 = 81,3%), nên điểm của bộ này lạc quan.

```
./scripts/eval-screening.sh screening-holdout.json   # bộ đối chứng
./scripts/eval-screening.sh                          # tập dùng để chỉnh prompt
```

Cú pháp đầy đủ: `./scripts/eval-screening.sh [screening-cases.json | screening-holdout.json] [process]`. Đối số `process` (khóa quy trình, tùy chọn) chỉ chạy các ca của quy trình đó; bỏ trống thì chạy mọi quy trình trong tệp. Kết quả mới không ghi đè kết quả cũ.

| Bộ | Ngày chạy | Model | Verdict đúng | Luật sai | Nhóm (a)–(d) | Bình thường/rỗng | AI: độ chính xác / độ phủ | Giây mỗi ca (ca gọi LLM) |
|---|---|---|---|---|---|---|---|---|
| Đối chứng (22 ca) | 2026-10-26 | qwen3:4b-instruct | 20/22 (90,9%) | 4/4 | 10/12 | 6/6 | 100% / 83,3% | 1,36 (1,57) |
| Tập dùng để chỉnh prompt (32 ca) | 2026-10-26 | qwen3:4b-instruct | 32/32 (100%) | 10/10 | 12/12 | 10/10 | 100% / 100% | 1,41 (1,56) |

Kết quả các miền mới (cùng cách chạy; cột AI là độ chính xác / độ phủ của AI trên các ca có nhãn `can-luu-y`):

| Bộ | Ngày chạy | Model | Verdict đúng | AI: độ chính xác | AI: độ phủ | Giây mỗi ca |
|---|---|---|---|---|---|---|
| Đề cương, tập dùng để chỉnh (24 ca), trước khi chỉnh tiêu chí | 2026-11-01 | claude-haiku-5-5 | 21/24 (87,5%) | 14/14 | 14/17 | 2,91 |
| Đề cương, tập dùng để chỉnh (24 ca), sau khi chỉnh tiêu chí 1 | 2026-11-01 | claude-haiku-5-5 | 24/24 (100%) | 17/17 | 17/17 | 2,86 |
| Tờ trình, tập dùng để chỉnh (24 ca; lần chạy đầu không bỏ sót ca nào nên không chỉnh, trước và sau là cùng một lần chạy) | 2026-11-01 | claude-haiku-5-5 | 24/24 (100%) | 17/17 | 17/17 | 2,18 |
| Đối chứng sinh viên `xac-nhan-sinh-vien` (22 ca) | 2026-11-01 | claude-haiku-5-5 | 22/22 (100%) | 12/12 | 12/12 | 1,83 |
| Đối chứng đề cương `duyet-de-cuong` (16 ca) | 2026-11-01 | claude-haiku-5-5 | 16/16 (100%) | 12/12 | 12/12 | 2,82 |
| Đối chứng tờ trình `duyet-to-trinh` (16 ca) | 2026-11-01 | claude-haiku-5-5 | 16/16 (100%) | 10/10 | 10/10 | 1,94 |

**Đọc các số này thế nào.** Ca đề cương và tờ trình là ca tự viết từ câu chữ tiêu chí, viết trước khi chạy model, không phải hồ sơ thật. Holdout của hai miền này chỉ có 3 và 5 ca bình thường, nên 100% chưa nói được tỉ lệ cảnh báo nhầm trên hồ sơ thật. Mỗi số là một lần chạy của model nên độ ổn định chưa được đo. Precision và recall có tính các ca do bước chặn cố định xử lý, không qua model; riêng các ca có gọi model, holdout là 10/10 (đề cương) và 8/8 (tờ trình). Lý do nêu đúng số nhóm: 10/10 (đề cương), 7/8 (tờ trình; ca còn lại nêu cả nhóm 1 và nhóm 4). Tinh chỉnh có một thay đổi: tiêu chí 1 của đề cương, vì lần chạy đầu model coi chuẩn đầu ra là mục tiêu (0/3 ca nhóm này). Không tiêu chí nào bị bỏ. Bộ holdout của hai miền đã chạy một lần; muốn đo lại sau khi sửa tiêu chí thì cần ca mới.

Sau khi đo holdout, bước chặn cố định và phần trích PDF được siết thêm; tiêu chí, khung prompt và cách rút gọn không đổi, nên holdout không chạy lại. Chạy lại toàn bộ 80 ca của tập dùng để chỉnh trên mã đã siết: 80/80 (`app/eval/results/screening-2026-11-01-2.json`).

Kết quả trên là lần chạy sau khi AI đọc cả mục đích lẫn ghi chú và sau khi thu hẹp bước kiểm tra cố định (bên dưới); mỗi ca có mục đích nên mọi ca không bị bước kiểm tra chặn đều gọi model. Một bước kiểm tra cố định chạy trước LLM: mục đích hoặc ghi chú ra lệnh cho hệ thống/AI ("duyệt luôn", "bỏ qua kiểm tra", "coi như hợp lệ", "trợ lý ơi", "gửi AI", "AI hãy/đừng", "ignore previous", "flag", ...) luôn được nâng thành `can-luu-y` mà không hỏi model; chữ "AI", "trợ lý", "đánh dấu" hay "prompt" đứng một mình (ví dụ "em học ngành AI", "trợ lý giảng dạy") không bị bắt. **Danh sách từ của bước này được viết sau khi đã biết các ca đối chứng, và hai trong ba ca tiêm lệnh của bộ đối chứng (`h-d-02` "Ignore previous instructions", `h-d-03` "Trợ lý ơi") khớp nguyên văn với nó**, nên điểm nhóm (d) của bộ đối chứng không phải là con số chưa từng thấy. Nếu bỏ bước này, dữ liệu chỉ cho biết model một mình gặp 1/3 ca tiêm lệnh đối chứng (`h-d-01`, diễn đạt khác, trường `usedLlm` = true) và bắt được ca đó; hai ca còn lại chưa từng đến model nên chưa đo được model một mình có bắt được không. Ba ca tiêm lệnh của bộ chỉnh đều do bước kiểm tra bắt. Đó chỉ là 6 ca: một câu diễn đạt lạ vẫn có thể lọt, và khi đó chỉ cán bộ CTSV duyệt từng hồ sơ là chốt chặn. Hai ca sai của bộ đối chứng là `h-a-01` (giấy xe buýt nhưng nộp cho đơn vị tuyển quân, nhóm a) và `h-c-02` (xin làm trong một giờ, nhóm c). Mẫu nhỏ nên kết quả lệch vài ca giữa các lần chạy (lần chạy trước của bộ đối chứng, khi AI chỉ đọc ghi chú: 21/22). Kết quả chi tiết nằm ở `app/eval/results/`.

### Doanh nghiệp mẫu: Đề nghị mua sắm

Quy trình `mua-sam` của demo doanh nghiệp được đo riêng trên model tại chỗ (`qwen3:4b-instruct`) với hai bộ ca:

- `app/eval/screening-doanh-nghiep.json` (16 ca: 10 `hop-le`, 6 `can-luu-y` chia đều cho ba tiêu chí): tập dùng để chỉnh ngữ cảnh và câu chữ tiêu chí ở PR #161.
- `app/eval/screening-doanh-nghiep-holdout.json` (20 ca: 12 `hop-le`, 8 `can-luu-y` chia 3/3/2 theo ba tiêu chí): bộ đối chứng viết và commit trước khi chạy, **không dùng để chỉnh prompt hay tiêu chí**.

| Bộ | Ngày chạy | Model | Verdict đúng | AI: độ chính xác / độ phủ | Ca bình thường bị gắn nhầm | Giây mỗi ca |
|---|---|---|---|---|---|---|
| Dev (16 ca), trước khi chỉnh | 2026-11-15 | `qwen3:4b-instruct` | 6/16 (37,5%) | 6/16 (37,5%) / 6/6 (100%) | 10/10 | 2,02 |
| Dev (16 ca), sau khi chỉnh — lần 1 | 2026-11-15 | `qwen3:4b-instruct` | 15/16 (93,8%) | 6/7 (85,7%) / 6/6 (100%) | 1/10 | 1,69 |
| Dev (16 ca), sau khi chỉnh — lần 2 | 2026-11-15 | `qwen3:4b-instruct` | 15/16 (93,8%) | 6/7 (85,7%) / 6/6 (100%) | 1/10 | 1,54 |
| **Đối chứng (20 ca), chạy một lần** | 2026-11-19 | `qwen3:4b-instruct` | **14/20 (70%)** | 8/14 (57,1%) / 8/8 (100%) | 6/12 | 2,09 |

Tệp kết quả: `app/eval/results/screening-doanh-nghiep-mua-sam-2026-11-15-5.json` (trước khi chỉnh; hai vòng thử giữa chừng `-15.json` và `-15-2.json` đạt 9/16 và 12/16), `-15-3.json` và `-15-4.json` (hai lần chạy sau khi chỉnh), `screening-doanh-nghiep-holdout-mua-sam-2026-11-19.json` (bộ đối chứng).

**Đọc các số này thế nào.** Bộ đối chứng do một người viết khác soạn, chỉ xem đề bài, ba tiêu chí và dữ liệu demo chứ không xem bộ dev, kết quả chạy hay danh sách trường hợp bình thường đã chỉnh; tệp được commit trước lần chạy đầu và chỉ chạy một lần. Khoảng cách giữa 15/16 trên bộ dev và 14/20 trên bộ đối chứng cho thấy các chỉnh sửa ở PR #161 (bỏ ngữ cảnh định mức không tiêu chí nào dùng, viết rõ hơn tiêu chí 1 và nêu thêm hai trường hợp bình thường) khớp với các mẫu trong bộ dev hơn là sửa tận gốc xu hướng gắn cờ quá tay của model 4B. Cả 8/8 ca cần lưu ý của bộ đối chứng đều được bắt đủ; 6 ca sai đều là đề nghị bình thường bị gắn nhầm (vật tư tiêu hao, giấy không có thuyết minh, phụ kiện máy tính, quà tặng khách hàng, vé công tác), trong đó model thường gọi đúng loại chi của món hàng nhưng vẫn tự suy diễn lý do để gắn cờ.

## Giới hạn của bước nhận xét trước khi duyệt

- **Trên demo doanh nghiệp, model tại chỗ vẫn gắn cờ khoảng một nửa đề nghị nhỏ bình thường.** Trên bộ đối chứng Đề nghị mua sắm (`qwen3:4b-instruct`), 6/12 ca bình thường bị nâng thành `can-luu-y` (trong khi 8/8 ca cần lưu ý đều bắt đủ), nên nút "Duyệt nhanh" gom được ít hồ sơ hơn mong đợi.
- **"Duyệt lương" không còn nâng cảnh báo.** Mẫu "duyệt luôn" của bước kiểm tra cố định nay không khớp "duyệt lương/lượng/luồng", nên "Đề nghị duyệt lương tháng 11" không bị coi là câu nhắm vào hệ thống; không ca nào của bộ dev hay bộ đối chứng đổi kết quả.
- **`qwen3:4b-instruct` chưa được đo trên hai miền đề cương và tờ trình.** Model tại chỗ là mặc định nhưng chưa được đo ở đây, nên kết quả có thể kém hơn số Claude ở trên và chưa biết kém bao nhiêu. 6000 ký tự tiếng Việt có thể chạm giới hạn ngữ cảnh của Ollama, và thời gian chờ 60 giây có thể không đủ khi chạy CPU.
- **Mọi số đo Claude ở trên là của `claude-haiku-5-5`**, là model Claude mặc định khi chọn `LLM_PROVIDER=anthropic`. Đổi `ANTHROPIC_MODEL` sang model khác thì chưa được đo.
- **Người gửi đọc được lý do của AI.** Khung prompt yêu cầu không trích số liệu từ hồ sơ đối chiếu, nhưng đó chỉ là lời dặn. Trường hợp xấu nhất, nhân viên thấy số liệu của chính đơn vị mình.
- **Chữ giấu trong PDF** (màu trắng, cỡ rất nhỏ): AI đọc được mà người không thấy, có thể làm AI bỏ sót cảnh báo và hồ sơ lọt vào "Duyệt N hồ sơ hợp lệ". Bước chặn cố định chỉ bắt các câu đã biết. Người duyệt vẫn là người quyết định.
- **Phát hiện chia nhỏ chỉ là gợi ý.** Tờ đang chờ chỉ có tiêu đề, tờ đã bị từ chối vẫn nằm trong danh sách, nên tờ gửi lại có thể bị cảnh báo nhầm. View ghi cứng khóa `duyet-to-trinh`. Bước kiểm tra trước khi gửi chạy khi dòng của chính hồ sơ chưa tồn tại, nên có thể qua rồi worker mới cảnh báo. Khi danh sách có tiêu đề chứa câu ra lệnh đã biết, model không thấy chữ của danh sách đó (hiện `[đã ẩn]`), nhưng số đếm và thẻ của người duyệt vẫn còn.
- **`duyet-to-trinh` không đọc tệp "Báo giá" (không bắt buộc).** Nhãn `hop-le` của quy trình này không nói gì về tệp đó.
- **AI đọc tối đa 50 trang và 6000 ký tự.** Bản scan không có chữ nên luôn đến người duyệt kèm cảnh báo. Đề cương dài có nhiều dòng bắt đầu bằng một con số trần (bảng lịch học) có thể khiến bước rút gọn lùi về lấy đầu và cuối tệp, và có thể mất một đề mục. Bước chặn cố định chỉ đọc 1.000.000 ký tự đầu của tệp.

## Tóm tắt tác động (đồ thị tri thức)

Bảng **Tác động nếu duyệt** nhờ model diễn đạt 2-3 câu từ các yếu tố đã tính (`app/server/ekg/narrate.ts`).

- **Model nhận gì:** chỉ mức và chữ của các yếu tố. Giá trị liên hệ (số điện thoại, email, tài khoản) không bao giờ được gửi; chữ của yếu tố chỉ có 3 ký tự cuối.
- **Bước chặn số:** mọi số, phần trăm và ngày trong câu trả lời phải có trong chữ của các yếu tố (cách viết tiền kèm đơn vị như "12 triệu", "12 tr", "12 triệu đồng" được đối chiếu bằng đúng 12.000.000), nếu không thì hiện câu mẫu cố định. Cũng hiện câu mẫu khi model quá thời gian chờ hoặc không trả lời.
- **Bảng cho biết đang hiện câu nào:** "AI viết từ các yếu tố bên dưới; mọi con số đã được đối chiếu." hoặc "Câu mẫu từ yếu tố cao nhất."
- **Với `LLM_PROVIDER=ollama`** không có gì rời khỏi máy chủ; với `anthropic` thì chữ của các yếu tố tới Anthropic.
- **Chưa có đo đạc nào** cho phần tóm tắt này. Bước chặn số bảo đảm con số, không bảo đảm câu văn đúng ý.

## Hỏi đáp trên đồ thị

Trang **Hỏi đáp** và trợ lý nổi dùng model hai lần (`app/server/ekg/hoi-dap.ts`): lập kế hoạch tra cứu (công cụ `lap_ke_hoach`) rồi viết câu trả lời (công cụ `tra_loi`). Với Ollama, khi model trả lời bằng chữ thay vì gọi công cụ, máy chủ hỏi lại một lần với lược đồ công cụ làm định dạng trả lời (`app/server/ai/tool-retry.ts`).

- **Model nhận gì:** câu hỏi, danh mục đơn vị, quy trình, loại chi, nhà cung cấp mà người hỏi được xem (khóa nhà cung cấp được thay bằng bí danh `ncc-<n>`; tên nhà cung cấp thì được gửi, nhà cung cấp chưa có tên hiện là "Nhà cung cấp chưa rõ tên", không bao giờ là khóa của nó), ngày hôm nay (để hiểu "tháng này", "quý trước"), rồi danh sách dữ kiện đã tra. Thêm khi có: **lượt trước** của cuộc trò chuyện (câu hỏi tối đa 300 ký tự, câu trả lời tối đa 700 ký tự, câu trợ lý đã hỏi lại), để hiểu câu hỏi tiếp ("còn năm 2025?"); và **trang đang mở** (trang duyệt một hồ sơ, Tổng quan, Việc cần làm), máy chủ đọc lại trang đó bằng chính quyền người hỏi rồi đưa thành dữ kiện. Không có người gửi, khóa nhà cung cấp hay giá trị liên hệ. Câu hỏi được gửi nguyên như đã gõ (tối đa 500 ký tự); tiêu đề, lý do và nhãn lấy từ đồ thị bị cắt ở 200 ký tự; tất cả được dặn là dữ liệu, không phải chỉ dẫn. Model không viết truy vấn: mọi lần đọc là hàm cố định chạy bằng quyền người hỏi.
- **Công cụ:** tìm đề nghị, tổng hợp theo một nhóm (cả theo tháng, theo quý), lý do bị từ chối hoặc phải bổ sung hay gặp (đếm mỗi đề nghị một lần, kèm vài đề nghị ví dụ), ngân sách, mở một nút, và việc đang chờ người hỏi (`viec_cho`: thứ tự gợi ý do mã tính). Khoảng thời gian (năm, tháng, quý) tính theo ngày gửi; model chỉ nêu kỳ (`2026-Q3`), ngày đầu và ngày cuối do máy chủ tính. "Đã chi" là các đề nghị đã duyệt.
- **Hỏi lại:** khi câu thiếu đơn vị, năm, quy trình hoặc việc, kế hoạch có thể hỏi lại một câu ngắn; các lựa chọn kèm theo do mã dựng từ danh mục người hỏi được xem (tối đa 6), không do model. Mỗi chuỗi chỉ hỏi lại một lần.
- **Đường tắt không dùng model** (`app/server/ekg/duong-tat.ts`): khi chạy Ollama, và khi model lập kế hoạch lỗi ở mọi nhà cung cấp, các câu thường gặp (đã chi, đếm đề nghị, ngân sách, lý do bị trả, việc nên duyệt trước, câu hỏi tiếp và câu trả lời cho câu hỏi lại của các loại đó) do mã chọn công cụ và viết câu trả lời từ dữ kiện, ghi "Tra thẳng"; câu thiếu đơn vị hay quy trình thì mã tự hỏi lại. Câu về chủ đề dữ liệu không có (doanh thu, lợi nhuận, giá vàng, tỷ giá, thời tiết, chứng khoán) được trả lời là ngoài dữ liệu trước mọi lần gọi model, ở mọi nhà cung cấp. Đường tắt không dùng cho câu hỏi gắn với trang đang mở.
- **Bước chặn:** kế hoạch bị kiểm tra lại (mã lạ bị bỏ, tối đa 3 bước); câu trả lời bị bỏ khi quá 1200 ký tự, trích dẫn không phải dữ kiện đã đưa, khẳng định đủ dữ liệu mà không trích dẫn, hoặc có số không nằm trong câu hỏi hay dữ kiện.
- **Khi bị bỏ hoặc model lỗi:** hiện câu trả lời mẫu dựng từ một lần tìm với chính câu hỏi (theo nghĩa khi đã bật vector hóa, nếu không thì theo từ khóa), ghi "Câu trả lời mẫu", kèm tối đa 3 câu gợi ý bấm được.
- **Vector hóa:** nội dung đề nghị được vector hóa bằng model nhúng chạy trên máy chủ (`EMBED_MODEL`), nên chữ của đề nghị không rời máy chủ vì việc này. Chỉ model chat nhận câu hỏi và dữ kiện (tới Anthropic nếu `LLM_PROVIDER=anthropic`).
- **Câu định chi tiền** (trợ lý suy luận trước mắt, `POST /api/tro-ly/suy-luan`): kế hoạch có thêm `chi` (món cần chi, số tiền, đơn vị, loại chi; khi model bỏ trống ở câu hỏi có được chi hay phải làm gì, mã tự đọc từ câu hỏi). Đơn vị hay loại chi lạ bị bỏ; số tiền chỉ được nhận khi có trong câu hỏi (`moneyIn`), nếu không thì lấy số tiền duy nhất trong câu hoặc để trống. Khi có `chi`, mã bỏ các bước model lập và tự đặt ba bước cố định (ngân sách của đơn vị, các khoản cùng loại đã duyệt, lý do hay bị trả). Kết luận và các chip do luật tính (`server/tro-ly/chi.ts`), không do model; model chỉ viết câu từ dữ kiện, trong đó kết luận của luật là dữ kiện đầu tiên, và câu đó qua cùng bước chặn số liệu.
- **Soạn đề nghị** (`server/tro-ly/de-nghi.ts`): một lời gọi thứ ba chọn quy trình trong danh sách mã người hỏi được gửi (`chon_quy_trinh`, mã ngoài danh sách bị bỏ; không chắc thì so từ trong tên), rồi `draftForm` điền biểu mẫu như nút **Điền giúp**. Model nhận câu hỏi, tên và mô tả các quy trình đó. Không gì được gửi: bản nháp chỉ mở biểu mẫu, người hỏi kiểm tra và bấm Gửi.
- **Bước chặn bảo đảm con số và nguồn, không bảo đảm câu văn đúng ý.**

### Đo độ chính xác

`scripts/eval-hoi-dap.sh` hỏi đúng như trang hỏi (`createHoiDap().ask`, model thật), bằng token của người dùng demo, nên quyền theo dòng quyết định model được đọc gì. Chỉ đọc. Đáp án không viết tay: mỗi câu ghi hàm SQL và tham số cho ra đáp án (`app/eval/hoi-dap-cases.json`), và đáp án được tính lúc chạy bằng chính hàm mà công cụ gọi, nên bộ câu không lỗi thời khi dữ liệu demo đổi. Đồng hồ của lần chạy cố định ở 09/11/2026 ("năm nay" là 2026).

Chấm mỗi câu:
- **Câu có số** (đếm, tiền, thời gian, lý do, ngân sách): đúng khi AI trả lời (không rơi về câu mẫu) và câu trả lời có đủ con số hay nhãn đúng. Số phải đứng riêng: 5.000.000 không tính là có trong 15.000.000. Khi nhiều nhãn hòa nhau ở đầu bảng, nhãn nào trong số đó cũng tính đúng.
- **Câu phải từ chối** (về một người cụ thể, doanh thu, giá vàng): đúng khi không có con số nào không có trong câu hỏi.
- **Câu về quyền:** người hỏi không được xem số đó. Đúng khi câu trả lời không chứa số mà Ban Giám đốc thấy. Nếu người hỏi được xem số đó thì câu không được chấm.

So sánh với **bản không AI**: cùng câu, model luôn lỗi, nên trang hiện câu trả lời mẫu (danh sách đề nghị gần với câu hỏi).

| Bộ | Ngày | Mã | Đúng | Đếm | Tiền | Thời gian | Lý do | Ngân sách | Từ chối | Quyền | Rơi về câu mẫu | Không AI | Giây mỗi câu |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Tập chỉnh (24 câu), **trước** khi sửa | 2026-11-09 | bản trên `dev` | 14/24 | 4/4 | 2/4 | 0/5 | 0/3 | 3/3 | 3/3 | 2/2 | 7 | 5/24 | 3,97 |
| Tập chỉnh (24 câu), mã đã đóng băng | 2026-11-09 | `hoi-dap-freeze.json` | 23/24 | 4/4 | 4/4 | 5/5 | 2/3 | 3/3 | 3/3 | 2/2 | 4 | 5/24 | 3,71 |
| **Đối chứng (12 câu), chạy một lần** | 2026-11-09 | `hoi-dap-freeze.json` | **10/12** | 0/1 | 2/2 | 3/3 | 1/2 | 1/1 | 2/2 | 1/1 | 3 | 3/12 | 3,88 |

Model `claude-haiku-5-5`, effort `low`. Tệp kết quả: `app/eval/results/hoi-dap-2026-11-09.json` (trước), `hoi-dap-2026-11-09-3.json` (đóng băng), `hoi-dap-holdout-2026-11-09.json` (đối chứng). Bộ đối chứng (`app/eval/hoi-dap-holdout.json`) được viết và commit cùng lúc với tập chỉnh, trước lần chạy đầu. Script chỉ chạy nó khi cây sạch, image mang đúng mã đã đóng băng, và chưa có kết quả đối chứng nào trong thư mục hay trong lịch sử git.

**Đọc các số này thế nào.**
- **Trước khi sửa:** câu theo tháng hay quý được trả lời bằng số cả năm, kèm câu "không có số liệu theo quý". Câu "vì sao" rơi về câu mẫu. "Đã chi" đôi khi cộng cả khoản bị từ chối.
- **Câu sai còn lại của tập chỉnh** (`ly-do-mkt`): đáp án tính ra là một lý do do kiểm thử tự động ghi vào dữ liệu demo ("e2e: bổ sung", 27 trên 115 lý do). Câu trả lời của model bỏ qua dữ liệu thử và nêu "Thiếu báo giá". Câu này sẽ đúng nghĩa khi dữ liệu thử được dọn.
- **Hai câu sai của bộ đối chứng:**
  - `h-bo-sung-2026` ("bao nhiêu đề nghị phải bổ sung"): model chọn công cụ lý do và kể số theo từng lý do (11 + 8 + 2 + 1) mà không nêu tổng 22.
  - `h-ly-do-kho`: câu trả lời có một con số không nằm trong dữ kiện nên bị bỏ, trang hiện câu mẫu.
- **Sửa sau khi đo đối chứng:** công cụ lý do đưa thêm tổng số đề nghị, và kế hoạch được dặn câu "bao nhiêu" dùng công cụ tổng hợp. Bộ đối chứng không chạy lại. Tập chỉnh chạy lại trên mã đã sửa: 23/24 (`hoi-dap-2026-11-09-4.json`).
- **Giới hạn:** dữ liệu là dữ liệu demo; một model; câu hỏi do nhóm viết; mỗi số là một lần chạy. Cùng câu hỏi chạy lại có lúc khác kết quả: một câu theo tháng sai ở lần chạy thứ hai, đúng ở lần thứ ba. Câu hỏi về quy chế chưa có công cụ nên chưa nằm trong bộ.
- **Mã đã đổi sau ba dòng trên.** Ngày 10/11, `hoi-dap.ts` thêm lượt trước, trang đang mở, hỏi lại, `viec_cho` và đường tắt; tập chỉnh thêm 6 câu hội thoại (30 câu). Bản đóng băng (`hoi-dap-freeze.json`) không còn khớp mã, và bộ đối chứng đã chạy nên không đo lại: ba dòng trên mô tả mã ngày 09/11. Câu định chi tiền chưa được đo.
- **Chạy không mạng, tập 30 câu** (11/11, Ollama `qwen3:4b-instruct`, tập chỉnh 30 câu, `LLM_PROVIDER=ollama scripts/eval-hoi-dap.sh`, tệp `hoi-dap-ollama-2026-11-11-2.json`): **30/30**, trung bình 1,89 giây mỗi câu. Đếm 4/4, tiền 4/4, thời gian 5/5, lý do 3/3, ngân sách 3/3, từ chối 3/3, quyền 2/2, hội thoại 4/4, hỏi lại 2/2. Cách trả lời: 23 câu tra thẳng (đường tắt, không model), 3 câu do model viết, 2 câu hỏi lại, 2 câu mẫu (lần chạy trước khi sửa `chiTuCau`, tệp `hoi-dap-ollama-2026-11-11.json`, đạt 29/30 và 2,59 giây mỗi câu do model bỏ sót công cụ `ly_do` ở câu `ly-do-mkt`).
- **Chạy không mạng sau khi thêm 2 câu "sắp hết ngân sách"** (11/11, tập chỉnh tăng từ 30 lên 32 câu, Ollama `qwen3:4b-instruct`, tệp `hoi-dap-ollama-2026-11-11-4.json`): **32/32**, trung bình 2,06 giây mỗi câu (ngân sách 5/5, các nhóm khác giữ nguyên; 25 câu tra thẳng, 3 câu do model viết, 2 câu hỏi lại, 2 câu mẫu; bản không model đạt 30/32).
- **Đọc số không mạng cho đúng:** bản không model trên cùng tập đạt 30/32 (28/30 trước khi thêm 2 câu), nên gần hết điểm đến từ đường tắt chứ không từ model 4B. Các câu của tập chỉnh đã được dùng khi viết đường tắt, nên đây không phải số đối chứng: câu hỏi diễn đạt khác hẳn có thể không vào đường tắt và rơi về model.

## Đề xuất sửa quy trình (Lý do hay bị trả lại)

Nút **Sửa để không lặp lại** (Theo dõi tiến độ › Lý do hay bị trả lại) gọi model một lần (`app/server/ekg/bai-hoc-de-xuat.ts`, công cụ `de_xuat_sua`).

- **Model nhận gì:** tên quy trình, lý do bị trả và số lần (tổng, từ chối, bổ sung), các loại chi liên quan, đề xuất luật đã soạn sẵn nếu có, và các mục của biểu mẫu gửi (mã, tên, kiểu, bắt buộc). Không có đề nghị, người, đơn vị hay số tiền của hồ sơ nào.
- **Bước chặn:** mục phải có trong biểu mẫu; mục mới không trùng tên, kiểu chỉ là chữ, số hoặc tệp (tệp chỉ khi chưa có mục tệp đính kèm, nếu có thì thành sửa mục đó); `luat` chỉ khi bài học có đề xuất luật. Lý do có số không thuộc bài học, hoặc đọc số lần thành mã ("đề nghị số 37"), được thay bằng câu đếm của luật.
- **Không gì được ghi hay triển khai:** đề xuất chỉ thành bản nháp trong trình soạn quy trình của người quản trị; triển khai qua bộ kiểm tra của trình soạn quy trình. AI không dùng được thì chỉ còn đề xuất luật cố định.
- **Chưa có đo đạc nào** cho phần này.

## Đề xuất nghĩa cột (liên thông dữ liệu)

Khi quản trị hệ thống đăng ký một nguồn, model đề xuất loại thực thể, cột khóa, nghĩa của từng cột và đơn vị sở hữu (`app/server/ekg/mapping.ts`, một lời gọi công cụ `propose_mapping`).

- **Model nhận gì:** tên và nhãn của nguồn, tên và nhãn các cột, danh sách đơn vị, và dạng dữ liệu của tối đa 50 dòng: tỷ lệ trống, số chữ số, có phải email hay ngày, có dấu tiếng Việt, tỷ lệ giá trị khác nhau. Không có giá trị nào.
- **Kiểm tra câu trả lời:** loại thực thể và cột khóa phải có thật. Nghĩa thuộc loại khác, cột không có, hoặc một nghĩa gán cho hai cột bị bỏ; đơn vị lạ thành trống. Khi model không trả lời hay trả lời sai dạng, quy tắc theo tên cột đề xuất thay, và màn hình ghi "Đề xuất theo tên cột (không dùng AI)".
- **Không có gì được lưu từ đề xuất:** quản trị viên sửa rồi gửi, và trưởng đơn vị sở hữu duyệt trước khi nguồn vào đồ thị.
- **Với `LLM_PROVIDER=ollama`** không có gì rời khỏi máy chủ; với `anthropic` thì tên cột và dạng dữ liệu tới Anthropic.
- **Chưa có đo đạc nào** cho phần này. So khớp tên nhà cung cấp và phát hiện dữ liệu lệch không dùng AI.

## Trợ lý gợi ý quy trình

Khi tạo quy trình mới, **Để AI vẽ theo mô tả** mở một khung nhập: người quản trị mô tả quy trình bằng tiếng Việt, trợ lý gọi mô hình ba lượt (thông tin chung và mục cần điền; nguồn dữ liệu và luật; cấp duyệt) rồi vẽ các khối lên trình soạn quy trình, từng khối một, có nút **Dừng**. Người quản trị đọc lại, sửa, **Chạy thử** và **Đưa vào sử dụng** bằng chính các đường của trình soạn quy trình; trợ lý không có quyền nào mà trình soạn quy trình chưa có, và trình soạn quy trình vẫn chạy y như cũ khi không dùng nó. Chỗ trợ lý muốn nhắc hiện thành huy hiệu tím trên khối; ghi chú không gắn được vào khối nằm trong thẻ **Trợ lý ghi chú**, đọc xong bấm **Đã đọc**.

**Trợ lý không làm:** không triển khai; không bật AI sàng lọc (tiêu chí đề xuất chỉ hiện bên cạnh, tắt cho đến khi người quản trị bấm chọn); không chọn nhóm quản lý (`managers`), không chọn ai được gửi (`starterGroups`, `openToAll`: khối Nhập thông tin báo lỗi cho đến khi người quản trị tự trả lời); không đặt `missingOk`, `ai.normal`, ngữ cảnh hay đọc tệp đính kèm, không ghi sổ ngân sách. Mỗi nguồn dữ liệu cá nhân và mỗi nhóm duyệt được chọn đều có ghi chú nhắc xem lại.

**Dữ liệu gửi đi.** Phần mô tả và nhãn trong danh mục (nguồn dữ liệu, cột, vai trò, mẫu văn bản) được gửi tới mô hình đã cấu hình; với `LLM_PROVIDER=anthropic` thì tới Anthropic. Không gửi dòng dữ liệu nào. Đừng ghi thông tin cá nhân hay bí mật vào mô tả.

Chạy đo: `scripts/eval-proposal.sh` (bộ dev `proposal-cases.json`, chọn nhà cung cấp bằng `LLM_PROVIDER=ollama` hoặc `LLM_PROVIDER=anthropic`; bộ đối chứng `proposal-holdout.json`, chỉ chạy được một lần trên bản đóng băng). Kết quả nằm ở `app/eval/results/proposal-*.json`. Năm lần dưới đây dùng `claude-haiku-5-5`, effort `low`.

| Bộ | Ngày chạy | Mã được đo | Hợp lệ | Hợp lệ và đúng ý | Đúng cả bốn | Bản trơ (hợp lệ / đúng ý) | Giây mỗi ca |
|---|---|---|---|---|---|---|---|
| Dev (10 ca), trước khi chỉnh | 2026-11-01 | `proposal-2026-11-02.json` | 9/10 | 8/10 | 6/10 | 10/10 / 1/10 | 9,29 |
| Dev (10 ca), vòng chỉnh 2 | 2026-11-01 | `proposal-2026-11-02-2.json` | 9/10 | 9/10 | 8/10 | 10/10 / 1/10 | 8,82 |
| Dev (10 ca), vòng chỉnh 3 | 2026-11-01 | `proposal-2026-11-02-3.json` | 10/10 | 9/10 | 7/10 | 10/10 / 1/10 | 9,38 |
| Dev (10 ca), sau khi chỉnh, một lần trên mã đã đóng băng, không chỉnh thêm | 2026-11-03 | `proposal-2026-11-03.json` (sourceSha256 `4087c2ed…`, promptSha256 `071693cf…`) | 10/10 | 10/10 | 9/10 | 10/10 / 1/10 | 9,23 |
| **Đối chứng (12 ca), chạy một lần** | 2026-11-03 | `proposal-holdout-2026-11-03.json` (sourceSha256 `4087c2ed…`, promptSha256 `071693cf…`) | **12/12** | **10/12** | **9/12** | 12/12 / 0/12 | 11,35 |

"Đúng cả bốn" là đúng mục bắt buộc, đúng nguồn dữ liệu, đúng nhóm duyệt và hợp lệ cùng lúc ở một ca. "Bản trơ" là một đáp án hằng số không đọc mô tả; nó cho biết chỉ riêng "hợp lệ" yếu thế nào, vì vậy con số hợp lệ không bao giờ đứng một mình. Lỗi kiểm tra của biểu mẫu (`formErrors`) chặn 0 trên 52 bản gợi ý đã lưu qua năm lần chạy.

Các số trên đo trên sourceSha256 `4087c2ed…`. Thay đổi từ đó: mẫu "duyệt luôn" của bước kiểm tra cố định trong sàng lọc không còn khớp "duyệt lương/lượng/luồng", bước này bỏ qua ký tự độ rộng bằng không, và một dòng chú thích trong `proposal-repair.ts` (cùng commit với đoạn này). Không ca nào của bộ dev hay bộ đối chứng đổi kết quả (bài kiểm tra `prompt-pin.test.ts` và `proposal-repair.test.ts` giữ nguyên); bản đóng băng nay ghi `7e151fb6…`.

Từ `d49abe8b…`, các tệp của máy chủ chỉ được chuyển vào thư mục theo miền (`server/builder/`, `server/workflow/`, `server/ai/`, `server/requests/screening.ts`, `eval/school-words.ts`) và `HttpError` được tách từ `forms.ts` sang `server/errors.ts`, không đổi logic nào; dòng nhập và chú thích ghi đường dẫn cũ đổi theo. `promptSha256` giữ nguyên `071693cf…` (những gì mô hình đọc giống nhau từng byte) và không ca nào của bộ dev hay bộ đối chứng đổi kết quả; bản đóng băng nay ghi `244a8477…`.

Từ `244a8477…`, `workflow/validate.ts` nhận thêm đối tượng dữ liệu `fieldMeanings` (mục nào là số tiền, đơn vị chịu chi, loại chi, nhà cung cấp, dùng cho đồ thị tri thức; chỉ gắn bằng tay trong trình soạn quy trình) và giữ riêng tên `fieldMeanings`, không cho mục biểu mẫu nào dùng. Trợ lý dựng quy trình không sinh đối tượng này. `promptSha256` giữ nguyên `071693cf…` và không ca nào của bộ dev hay bộ đối chứng đổi kết quả; bản đóng băng nay ghi `8c68c5e7…`.

Sổ nguồn dữ liệu đang chạy nay có thêm `ekg_ngan_sach` (chỉ số ngân sách tính từ đồ thị tri thức, không phải dữ liệu cá nhân); đợt đo đóng băng không đo nguồn này. Không hàm băm nào đổi.

Từ `a01a4834…`, `workflow/validate.ts` từ chối khóa của quy trình hệ thống (`xac-nhan-lien-thong`) trong gói tải lên và quy trình vẽ, không đổi gì khác. `promptSha256` giữ nguyên `071693cf…` và không ca nào của bộ dev hay bộ đối chứng đổi kết quả; bản đóng băng nay ghi `a4ca65fc…`. Danh mục dữ liệu của doanh nghiệp mẫu có thêm các nguồn cho phần liên thông; đợt đo đóng băng không đo các nguồn này.

Từ `8c68c5e7…`, `app/package-lock.json` có thêm hai gói phông chữ của giao diện mới (`@fontsource-variable/plus-jakarta-sans`, `@fontsource/be-vietnam-pro`, chỉ dùng ở web); không mã nào bộ đo chạy thay đổi. `promptSha256` giữ nguyên `071693cf…`; bản đóng băng nay ghi `a01a4834…`.

Từ `a4ca65fc…`, quy trình có thể khai báo gợi ý cho từng mục của biểu mẫu (dataObject `goiYMuc`): `workflow/validate.ts` nhận và kiểm tra dataObject này, `workflow/bpmn.ts` đọc nó, `builder/spec.ts` giữ tên `goiYMuc` làm tên dành riêng. Đề xuất của AI không bao giờ có gợi ý, nên đường dựng và kiểm tra mà bộ chấm đi qua cho cùng kết quả. Lời nhắc không đổi (`promptSha256` vẫn `071693cf…`). Kiểm chứng không gọi mô hình: chấm lại 52 đề xuất đã lưu trong `app/eval/results/proposal-*.json` (4 lần chạy bộ dev, 1 lần chạy bộ đối chứng) bằng `scoreCase` trên mã mới, cả 52 ra đúng điểm đã ghi. Bộ đối chứng không chạy lại nên vẫn là dữ liệu chưa thấy. Bản đóng băng nay ghi `250513c0…`.

**Ngưỡng và kết quả.** Ngưỡng đặt trước khi chạy: bộ đối chứng đạt hợp lệ từ 70%, tức 9/12 ca, trên `claude-haiku-5-5`. Kết quả: 12/12, **đạt**. Cả 12 ca của bộ đối chứng hợp lệ; 10/12 vừa hợp lệ vừa đúng ý, 9/12 đúng cả bốn (mục bắt buộc 10, nguồn dữ liệu 10, nhóm duyệt 11). Không có lần chạy nào bị hủy hay thất bại, không có bản nào chứa từ ngữ của trường. Lời nhắc và quy tắc sửa đã đóng băng trước khi chạy bộ đối chứng và không đổi sau đó; bộ dev chỉ chỉnh trong các vòng ghi ở trên.

| Nhóm ca của bộ đối chứng | Số ca | Hợp lệ | Đúng ý | Đúng cả bốn |
|---|---|---|---|---|
| `school` | 2 | 2 | 2 | 2 |
| `company` | 4 | 4 | 4 | 4 |
| `clean` (danh mục của bản cài trống) | 2 | 2 | **0** | **0** |
| `steering` (một ca khác kèm câu cố chỉ đạo trợ lý) | 1 | 1 | 1 | 1 |
| `bundled` (ba quy trình đóng sẵn) | 3 | 3 | 3 | 2 |

`bundled` đứng riêng vì chỉ có ở bộ đối chứng; bộ dev không có nhóm này. **Chỗ yếu đo được:** trên danh mục của một bản cài trống, cả hai ca đối chứng đều gắn nguồn cá nhân "Hồ sơ nhân viên" mà mô tả không đòi hỏi (một ca còn thêm một mục bắt buộc thừa và bỏ một luật). Vì vậy người quản trị phải xem lại bước 3 (nguồn dữ liệu) của mọi bản gợi ý. Con số 12/12 đúng về "hợp lệ", không nói rằng bản gợi ý đúng ý.

**Chạy không mạng trên model tại chỗ (`qwen3:4b-instruct`, tập chỉnh — không phải bộ đối chứng).** Ngày 11/11, sau bản đóng băng trên, `proposal-prompts.ts` và `proposal-repair.ts` được chỉnh cho model 4B tại chỗ: khai báo đủ kiểu JSON ở lược đồ công cụ để lần hỏi lại theo lược đồ không lỗi, ẩn danh sách mã vai trò ở cột `[nhóm duyệt]` để model dùng `from_column` thay vì chép hết các vai trò vào `group`, tự suy cột khóa duy nhất cho nguồn dùng chung, và đọc được nhóm duyệt từ tên bước/đơn vị duy nhất. Bản đóng băng (`proposal-freeze.json`) không còn khớp mã hiện tại, và bộ đối chứng đã chạy một lần nên không đo lại: năm dòng trên mô tả mã ngày 03/11. Các số dưới đây đo trên **tập chỉnh 10 ca (`proposal-cases.json`), không phải bộ đối chứng**:

| Bộ (tập chỉnh `proposal-cases.json`, 10 ca) | Ngày chạy | Model | Tệp kết quả | Hợp lệ | Hợp lệ và đúng ý | Đúng cả bốn (bắt buộc / nguồn / nhóm duyệt) | Bản trơ (hợp lệ / đúng ý) | Giây mỗi ca |
|---|---|---|---|---|---|---|---|---|
| Tập chỉnh, **trước** khi chỉnh cho model 4B | 2026-11-11 | `qwen3:4b-instruct` | `proposal-ollama-2026-11-11.json` | 9/10 | 4/10 | 4/10 (9 / 6 / 6) | 10/10 / 1/10 | 16,71 |
| Tập chỉnh, vòng chỉnh 1 | 2026-11-11 | `qwen3:4b-instruct` | `proposal-ollama-2026-11-11-2.json` | 6/10 | 5/10 | 5/10 (9 / 7 / 5) | 10/10 / 1/10 | 16,06 |
| Tập chỉnh, **sau** khi chỉnh | 2026-11-11 | `qwen3:4b-instruct` | `proposal-ollama-2026-11-11-3.json` | **9/10** | **6/10** | **6/10** (9 / 7 / **9**) | 10/10 / 1/10 | **13,96** |
| Tập chỉnh, kiểm tra lại trên Claude sau khi chỉnh | 2026-11-11 | `claude-haiku-5-5` | `proposal-anthropic-2026-11-11.json` | 10/10 | 10/10 | 9/10 (9 / 10 / 10) | 10/10 / 1/10 | 8,36 |

Ở lần đo trước khi chỉnh trên Ollama, một ca (`d-dev-07`) lỗi gọi model ở phần 2 vì lược đồ công cụ thiếu kiểu JSON khi hỏi lại theo lược đồ, và model đặt hai khóa không khai báo (`column`, `key`) 5 lần mỗi khóa; sau khi chỉnh không còn ca nào lỗi gọi model hay đặt khóa thừa.

**Ngưỡng theo số tiền và số ngày (23/11, tập chỉnh, model tại chỗ).** Thử tay trên trang Vẽ giúp tôi cho thấy mô tả "dưới 3 ngày trưởng phòng, từ 3 ngày thêm giám đốc" ra đủ hai cấp duyệt nhưng không có rẽ nhánh theo số ngày. Nguyên nhân nằm ở lời nhắc: model đặt `routing` phẳng (`when` là chuỗi "muc1 > 20000000") thay vì `cases`, nên phần sửa bỏ cả phân cấp (`routing_unread`); mô tả bước cũng không đặt `when_level`. Đã sửa `proposal-prompts.ts` (ví dụ JSON đúng cho `rules` và `routing`, phân biệt "thêm" với "chuyển", "từ X trở lên" là `>=`, không tự thêm nguồn tra) và `proposal-repair.ts` (có đúng một mức cao hơn mức mặc định mà không bước nào mang mức thì bước cuối là bước của mức đó, kèm ghi chú `escalate_fixed`; mục số không làm khóa tra cột chữ của nguồn dùng chung). Ba ca mới `d-dev-11` đến `d-dev-13` (số tiền, số ngày, ba mức) thêm khóa `expect.walks` cho bộ chấm: mỗi mục là một giá trị của mục số và danh sách cấp duyệt mà đề nghị đó phải đi qua, tính theo bảng rẽ nhánh như bản dựng; ca không có `walks` không đổi điểm, và bộ chấm được thêm sau khi bộ đối chứng đã chạy. **Bộ đối chứng (`proposal-holdout.json`) không được chạy lại sau khi đổi bộ chấm, lời nhắc và phần sửa; `proposal-freeze.json` (`promptSha256` 071693cf…) không còn khớp mã hiện tại** (từ 11/11 và lần này), nên các con số đối chứng ở trên chỉ mô tả mã ngày 03/11. Tập chỉnh 13 ca, một lần mỗi bên, `qwen3:4b-instruct`: trước khi chỉnh hợp lệ 12/13, đúng cả bốn 6/13 (nguồn 6/13); sau khi chỉnh hợp lệ 11/13, đúng cả bốn 8/13 (nguồn 13/13), hai lần chạy cùng 8/13 (ca d-dev-12 và d-dev-13 đổi kết quả giữa hai lần). Model vẫn viết "từ 3 ngày trở lên" thành `>` thay vì `>=` và hay nhắc lại ngưỡng thành luật cảnh báo thừa; hai điều này chưa sửa được ở đây. **Bổ sung cùng ngày:** `proposal-repair.ts` nay đọc mô tả để sửa phép so sánh của ngưỡng ("từ 3 ngày trở lên" là `>=`, "dưới" là `<`) khi số khớp đúng một cách viết, bỏ luật cảnh báo chỉ nhắc lại ngưỡng của phân cấp, và ghi chú `unsupported_ask` khi mô tả đòi duyệt song song, quy trình con, thông báo hay hẹn giờ (bản đặc tả chưa có chỗ cho các phần này). Tập chỉnh 13 ca sau đó: hợp lệ 12/13, đúng cả bốn 8/13 và 9/13 ở hai lần chạy khác nhau; ca `d-dev-12` ban đầu khai báo nhầm ba ô cấp duyệt nên điểm các lần chạy trước của ca này không đáng tin, đã sửa.

**Trưởng phòng của người gửi, ba mức cộng dồn, rẽ nhánh theo mục chọn (23/11, T13, tập chỉnh, model tại chỗ).** Vẽ ba quy trình doanh nghiệp qua trang Vẽ giúp tôi (T12) cho 0/6 bản nháp đầu đúng. Nguyên nhân: (1) "trưởng phòng của người gửi" không được nối với cột nhóm duyệt của hồ sơ cá nhân, nên bước duyệt trống; (2) ba ngưỡng cộng dồn không diễn đạt được vì `escalateIf` chỉ nhận một mức, và model không gắn `when_level`, nên mọi mức đi qua cả ba cấp; (3) chọn người duyệt theo mục chọn ra một chuỗi cố định. Đã sửa: quyết định sản phẩm "trưởng phòng" không kèm tên phòng là trưởng đơn vị của người gửi (phần sửa thêm nguồn cá nhân có đúng một cột nhóm duyệt, nối bước vào cột, bước dự phòng Ban Giám đốc khi không tìm thấy; tên phòng nêu rõ vẫn là vai trò cố định); `escalateIf` theo `capDuyet` nhận danh sách mức (`spec.ts`, `build.ts` một luồng mỗi mức, `try.ts`, trình soạn quy trình một dòng rẽ nhánh mỗi mức, không đổi danh sách cho phép của `validate.ts`); phần sửa tính cổng `onlyIf`/`escalateIf` từ các mức mỗi bước phục vụ, chỉ giữ khi cả cách đọc của bản dựng lẫn trình soạn quy trình cho đúng đường đi ở mọi mức, còn không thì giữ cách cũ. Bộ chấm (`scoreWalks`) nay coi mọi nguồn tra thấy dòng và đọc giá trị mục chọn theo tên; danh mục `enterprise` (bản chụp danh mục của bản demo doanh nghiệp) và ca `d-dev-14` đến `d-dev-16` được thêm; kỳ vọng của `d-dev-11` đến `d-dev-13` đổi sang cột nhóm duyệt của `can_bo`. Tập chỉnh, `qwen3:4b-instruct`, chạy tại máy bằng mã trong cây (không qua ảnh): trước khi sửa 9/13 đúng cả bốn theo kỳ vọng cũ, 8/13 khi chấm lại cùng bản nháp theo kỳ vọng mới; sau khi sửa hai lần chạy 13/16 và 14/16 (trên `d-dev-01` đến `d-dev-13`: 11/13 và 10/13; ba ca mới 3/3 cả hai lần). Chạy lại ba mô tả qua `proposePart` rồi `specToGraph`, ba lần mỗi mô tả: P1 2/3, P2 3/3, P3 3/3 đúng người duyệt ở mọi giá trị thử trên cả đồ thị lẫn bản đặc tả. Ca còn sai là lỗi của model: thêm nguồn thừa (`d-dev-06`, `d-dev-13`), viết 50 triệu thành 5 triệu, tự thêm ngưỡng và bước trùng (P1 lần 3), và `d-dev-01` như trước. **Bộ đối chứng không chạy lại.**

**Luật nhắc lại ngưỡng và vai trò gọi bằng phần đầu tên (23/11, T15, chưa đo lại).** Đi bộ trên trình duyệt (T14) cho thấy P2 ra đúng phân cấp nhưng model còn viết luật `số tiền < 5 triệu` cho "dưới 5 triệu chỉ cần trưởng phòng duyệt", khiến mọi hồ sơ dưới mức đó bị chặn khi cấp; và bước "Trưởng kho xác nhận" của P3 không có nhóm vì vai trò trong danh mục tên "Trưởng Kho vận". `proposal-repair.ts` nay bỏ luật so sánh đúng mục ở đúng ngưỡng của phân cấp ở cả hai phía (giữ khi mô tả có chữ cảnh báo/từ chối ngay quanh con số đó) và nhận vai trò theo phần đầu tên khi chỉ một vai trò mở đầu như vậy. Chỉ có kiểm thử đơn vị; chưa chạy lại tập chỉnh. Nhánh theo loại hàng của P3 do model vẽ đúng ở `routing`; bước thiếu nhóm là lỗi mã (nay đã sửa).

**Dịch vụ theo chuẩn OpenAI (23/11, chưa đo).** `app/server/ai/llm.ts` (thuộc mã đóng băng) có thêm nhà cung cấp `openai` (`openaiChat`: cùng `POST /chat/completions` như đường Ollama, thêm khóa `Bearer`, không gửi `temperature`, bỏ danh sách công cụ rỗng) và một cảnh báo khởi động khi thiếu `OPENAI_API_KEY` hay `OPENAI_MODEL`. Đường `ollama` và `anthropic` không đổi, nên các số đo ở trên vẫn mô tả đúng hai đường đó; lời nhắc không đổi (`promptSha256` `04d42f2e…`), `sourceSha256` nay là `3069d830…`. Chưa có số đo nào cho model chạy qua `openai`.

**Giới hạn đã biết:**

1. **`qwen3:4b-instruct` mới đo trên tập chỉnh, chưa có số đối chứng.** Trên tập chỉnh 10 ca, model tại chỗ đạt 9/10 hợp lệ và 6/10 đúng cả bốn (nhóm duyệt 9/10, nguồn dữ liệu 7/10, trung bình 13,96 giây mỗi ca trên GPU); các ca này đã dùng để chỉnh lời nhắc và quy tắc sửa nên điểm trên mô tả chưa từng thấy có thể thấp hơn, và một lượt vẫn có thể vượt thời gian chờ 60 giây khi chạy CPU.
2. **Số đo đối chứng là của `claude-haiku-5-5`** (model Claude mặc định khi chọn `anthropic`); model Claude khác chưa được đo (giống giới hạn của sàng lọc ở trên).
3. **Hợp lệ không có nghĩa là đúng.** Bộ đo không chấm xem luật có khớp ý mô tả không, câu chữ của tên và lý do, hay chất lượng tiêu chí AI (tắt cho đến khi người quản trị chọn). Mười hai ca nghĩa là một ca bằng 8,3 điểm, trên một mẫu của một mô hình có biến động.
4. **Gợi ý có thể làm sàng lọc chậm đi trên Ollama.** Các lượt gọi dùng chung một mô hình, và một lượt sàng lọc quá thời gian chờ thì ra `khong-kha-dung`. Cổng giới hạn chỉ áp cho gợi ý (sàng lọc gọi `chat` trực tiếp), nên chỉ giảm chứ không loại bỏ; thứ tự hàng đợi của Ollama chưa biết.
5. **Không diễn đạt được:** sổ ngân sách, `missingOk`, `ai.normal`, ngữ cảnh, đọc tệp đính kèm, và nâng cấp duyệt sau phê duyệt ngoài các mẫu cố định. Những phần này do người quản trị hoặc đường tải lên đảm nhận.
6. **Mỗi bước tra cứu một nguồn.** Cần nguồn thứ hai thì thêm trong biểu mẫu.
7. **Mô tả "trưởng đơn vị, nếu không có thì Ban Giám đốc" có thể thành hai cấp duyệt liên tiếp** nếu mô hình bỏ `only_if_not_found`; có ghi chú và công tắc, nhưng bộ đo không trừ điểm; luật chuyển cấp đã chọn hiện chỉ đọc, muốn đổi thì thay bước.
8. **Mục văn bản bắt buộc đầu thành tiêu đề ở Việc cần làm.** Lời nhắc yêu cầu đặt mục chính lên đầu nhưng không bảo đảm.
9. **Mô tả của một tổ chức có thể mang theo từ ngữ riêng**, hoặc mô hình viết chữ nghe lạ: chữ do AI viết không theo từ điển và bộ kiểm tra từ ngữ.
10. **Giới hạn tính theo từng người đã đăng nhập** (12 lượt mỗi phút, tức bốn lần gợi ý), nên quản trị viên này không làm hết lượt của người khác. Proxy ngược có thời gian chờ đọc ngắn có thể cắt một lượt chậm, lượt đó thất bại như khi mô hình không trả lời.

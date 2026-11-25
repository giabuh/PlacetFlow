<!-- SPDX-License-Identifier: Apache-2.0 -->
# ADR 0006: Ollama + Qwen3-4B cho trợ lý AI

Trạng thái: chấp nhận

## Bối cảnh

AI có hai việc: điền giúp form từ lời mô tả, và đọc mục đích, ghi chú của sinh viên để nâng mức cảnh báo. Máy demo là laptop có GPU RTX 3050 Ti 4 GB VRAM; trường nhỏ cũng khó có GPU lớn. Dữ liệu sinh viên không nên gửi ra dịch vụ đám mây. Giấy phép của model phải được OSI phê duyệt.

## Quyết định

Chạy model `qwen3:4b-instruct` qua Ollama 0.12.6 trong Docker, gọi bằng API tương thích OpenAI (`LLM_URL`, `LLM_MODEL` trong `.env` đổi được, có thể trỏ sang vLLM). Bản 4B lượng tử hóa nằm gọn trong 4 GB VRAM và gọi được công cụ (function calling), cần cho cả hai việc; một lượt gọi công cụ mất khoảng 1,3 giây trên máy demo. Rủi ro AI bị dẫn dắt được chặn bằng thiết kế: AI không bao giờ duyệt hay từ chối, chỉ nâng cảnh báo; một bước kiểm tra cố định chạy trước model; kết quả đo nằm ở README, mục "Đánh giá sàng lọc". Danh sách từ của bước kiểm tra cố định được viết sau khi đã biết các ca đối chứng (hai trong ba ca tiêm lệnh đối chứng khớp nguyên văn), nên nó không được đánh giá trên dữ liệu chưa thấy; model một mình chỉ gặp 1/3 ca tiêm lệnh đối chứng và bắt được ca đó, hai ca còn lại chưa đo.

## Phương án đã cân nhắc

- **Llama:** giấy phép riêng của Meta (Llama Community License) không phải giấy phép OSI, nên loại.
- **Gemma:** Gemma 1 đến 3 dùng Gemma Terms of Use, không phải giấy phép OSI. Gemma 4 theo Apache-2.0 nên giấy phép không còn là lý do loại; chưa đo Gemma 4 trên máy demo, nên không so sánh chất lượng.
- **Qwen3 cỡ lớn hơn (8B trở lên):** cần nhiều hơn 4 GB VRAM, sẽ tràn sang CPU và chậm đi nhiều trên máy mục tiêu.
- **Dịch vụ LLM đám mây:** gửi dữ liệu sinh viên ra ngoài và phụ thuộc Internet trong buổi demo.
- **Chỉ dùng luật, không có AI:** vẫn hoạt động (đây là đường lui khi AI tắt), nhưng không đọc được ghi chú.

Qwen3-4B-Instruct được chọn vì vừa GPU 4 GB, đủ tiếng Việt cho hai việc trên và gọi công cụ ổn định. Bộ đánh giá sàng lọc (README, "Đánh giá sàng lọc") chỉ đo độ đúng của nhãn sàng lọc và thời gian mỗi ca trên máy demo; chất lượng tiếng Việt và độ ổn định khi gọi công cụ chưa được đo riêng, chỉ thấy gián tiếp qua việc mọi ca đều trả về lời gọi công cụ hợp lệ. Chưa so sánh thực nghiệm với các model nhỏ khác có giấy phép mở.

## Bổ sung 01/11/2026: Claude qua API là tùy chọn, tắt sẵn

Quyết định trên giữ nguyên: model tại chỗ là mặc định, luôn được cài và không cần khóa hay Internet. Trường có thể bật Claude của Anthropic bằng `LLM_PROVIDER=anthropic` và `ANTHROPIC_API_KEY` trong `.env` (SDK chính thức `@anthropic-ai/sdk`, Apache-2.0). Mọi lượt gọi đi qua một hàm `chat()` trong `app/server/ai/llm.js`; lớp chuyển đổi đổi tin nhắn và công cụ sang Messages API rồi đổi câu trả lời về dạng cũ, nên bốn việc của AI và các bước kiểm tra không đổi. Model mặc định `claude-opus-5-5`, mức suy nghĩ `low` vì các lượt gọi ngắn và có cấu trúc. Lý do giữ là tùy chọn chứ không phải mặc định: dữ liệu (kể cả dữ liệu phòng ban mà bước sàng lọc đọc) rời khỏi trường, cần Internet và tốn phí theo token, và Claude không phải phần mềm nguồn mở. Chưa đo Claude trên bộ đánh giá sàng lọc; khi bật, chạy `./scripts/eval-screening.sh screening-holdout.json` để có số.

## Giấy phép

Qwen3-4B-Instruct: Apache-2.0. Ollama: MIT.

## Hệ quả

- Lần chạy đầu phải tải khoảng 2,5 GB; volume `placetflow_ollama` giữ model qua các lần xóa dữ liệu khác.
- Model 4B có thể bỏ sót ghi chú diễn đạt lạ (lần chạy gần nhất: 2 ca sai trên 22 ca đối chứng), nên cán bộ CTSV duyệt từng hồ sơ là chốt chặn cuối.
- Không có GPU thì chạy CPU, chậm hơn nhiều. Hai đường lui: (a) model tắt hoặc chậm: worker vẫn chạy, mỗi lượt gọi bị hủy sau 60 giây, luật SQL quyết định và hồ sơ ghi "Trợ lý AI không khả dụng"; (b) worker không chạy: sau 2 phút bộ hẹn giờ trong BPMN đẩy hồ sơ sang cán bộ mà không có kết quả luật và nhãn AI.

## Bổ sung 10/11/2026: model tại chỗ lại là mặc định

Ghi chú 01/11/2026 ở trên nói model tại chỗ là mặc định, nhưng mã và `app/compose.yml` đã đặt `LLM_PROVIDER` mặc định là `anthropic`. Từ nay mã khớp lại với quyết định gốc: `providerOf` (`app/server/ai/llm.js`) và `app/compose.yml` mặc định `ollama`; Claude chỉ chạy khi `.env` có `LLM_PROVIDER=anthropic` và `ANTHROPIC_API_KEY`. Container model vẫn nằm sau profile `ollama`, nên `./scripts/up.sh` mới không nặng thêm; không bật profile thì các việc AI báo "không khả dụng" và luật vẫn quyết định. Chỉ có khóa mà không có `LLM_PROVIDER` thì máy chủ ghi một cảnh báo (một lần mỗi tiến trình, ở lần gọi AI đầu) rồi dùng model tại chỗ. Bản cài cũ muốn giữ Claude xem [UPGRADING.md](../guides/UPGRADING.md). Model tại chỗ chưa được đo trên mọi bộ đo ([AI_EVALUATION.md](../AI_EVALUATION.md)).

## Bổ sung 23/11/2026: dịch vụ theo chuẩn OpenAI

Quyết định trên giữ nguyên: model tại chỗ là mặc định. Ngoài Claude, người vận hành nay chọn được bất kỳ dịch vụ nào theo chuẩn OpenAI có gọi công cụ (ChatGPT, Gemini qua cổng tương thích OpenAI, OpenRouter, Groq...) bằng `LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL` và `OPENAI_BASE_URL`. Không cần thêm thư viện: `openaiChat` trong `app/server/ai/llm.js` gửi cùng `POST /chat/completions` mà đường Ollama đã dùng, thêm khóa `Bearer`, bỏ `temperature` (một số model suy luận chỉ nhận mặc định) và bỏ danh sách công cụ rỗng. Tên `ollama` vẫn chỉ dành cho model trong máy chủ, vì mã coi nó là "dữ liệu không rời máy chủ" (giới hạn một lượt gợi ý mỗi lúc, đường tắt hỏi đáp, hỏi lại theo lược đồ); dịch vụ ngoài không đi các nhánh đó. Ba khối chọn AI nằm ở mục 3 của `.env.example`, và `scripts/init-env.sh` chép chúng vào `.env` mới. Chất lượng của các dịch vụ này chưa được đo ([LIMITATIONS.md](../LIMITATIONS.md)).

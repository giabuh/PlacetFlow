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

## Giấy phép

Qwen3-4B-Instruct: Apache-2.0. Ollama: MIT.

## Hệ quả

- Lần chạy đầu phải tải khoảng 2,5 GB; volume `dxos_ollama` giữ model qua các lần xóa dữ liệu khác.
- Model 4B có thể bỏ sót ghi chú diễn đạt lạ (lần chạy gần nhất: 2 ca sai trên 22 ca đối chứng), nên cán bộ CTSV duyệt từng hồ sơ là chốt chặn cuối.
- Không có GPU thì chạy CPU, chậm hơn nhiều. Hai đường lui: (a) model tắt hoặc chậm: worker vẫn chạy, mỗi lượt gọi bị hủy sau 60 giây, luật SQL quyết định và hồ sơ ghi "Trợ lý AI không khả dụng"; (b) worker không chạy: sau 2 phút bộ hẹn giờ trong BPMN đẩy hồ sơ sang cán bộ mà không có kết quả luật và nhãn AI.

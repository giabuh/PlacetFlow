<!-- SPDX-License-Identifier: Apache-2.0 -->
# Kiểm thử: AI vẽ quy trình doanh nghiệp mới, triển khai và chạy thật (23/11/2026)

Nhánh `fix/khung-ve-olp`, bản cài doanh nghiệp mẫu tại `http://localhost:9080`, model `qwen3:4b-instruct` (Ollama, chạy trên máy). Ba câu mô tả, sơ đồ mong đợi và tiêu chí chấm được chốt trước khi chạy và không đổi trong suốt đợt kiểm.

## A. Tổng quan module

- **Mục tiêu:** người quản trị quy trình gõ một câu mô tả, bấm **Vẽ giúp tôi**, nhận bản nháp đúng luồng duyệt; chỉ cần chọn ai được gửi rồi triển khai; người dùng thật gửi, duyệt, từ chối, trả lại được.
- **Vai trò:** `qt.quytrinh` (vẽ, triển khai); `nv.mkt`, `nv.mh` (gửi); `tp.mkt`, `tp.mh`, `tp.kho`, `ketoan`, `giamdoc` (duyệt).
- **Ba quy trình** (câu mô tả gõ nguyên văn, không trùng bộ holdout):
  - P1 (đơn giản) **Đăng ký làm thêm giờ**: trưởng phòng của người gửi duyệt.
  - P2 (phức tạp) **Đề nghị chi tiếp khách**: 3 cấp cộng dồn theo ngưỡng 5 triệu và 30 triệu (trưởng phòng → kế toán trưởng → giám đốc), cấp văn bản.
  - P3 (phức tạp) **Đơn đặt hàng nhà cung cấp**: Trưởng phòng Mua hàng kiểm tra, trả lại người gửi bổ sung, rẽ nhánh theo loại hàng (hàng để bán → Trưởng kho; vật tư nội bộ → Kế toán), cấp đơn đặt hàng.
- **Module liên quan:** trợ lý vẽ (`app/server/builder/proposal-*.js`), đặc tả và bộ dựng BPMN (`builder/spec.js`, `build.js`), khung vẽ (`canvas/spec.js`, `rules.js`, `try.js`), Hộp việc và duyệt (`requests/`), cấp văn bản (`documents/issuing.js`).
- **Rủi ro chính:** AI chọn sai người duyệt (vượt quyền hoặc mất người duyệt), điều kiện chặn bịa ra làm kẹt hồ sơ, gói triển khai được nhưng động cơ không chạy.

## B. Yêu cầu chưa rõ

| ID | Nội dung chưa rõ | Ảnh hưởng | Giả định tạm thời |
|---|---|---|---|
| B-1 | "Trưởng phòng" không nêu tên phòng là trưởng phòng nào | Người duyệt P1, P2 | Trưởng đơn vị của chính người gửi (tra `can_bo.nhom_truong_don_vi`); không tìm thấy hồ sơ thì Ban Giám đốc duyệt. Quyết định của nhóm phát triển |
| B-2 | "Kế toán duyệt" ở P3 là nhóm `ke-toan` hay `tp-ktoan` | Người duyệt nhánh vật tư | Chấp nhận cả hai (cùng người giữ là `ketoan`); bản triển khai cuối dùng `tp-ktoan` |
| B-3 | Báo giá ở P3 bắt buộc hay không | Ô tệp | Không bắt buộc khi gửi (mô tả nói thiếu thì trả lại bổ sung) |
| B-4 | "Đúng" của AI là gì | Cách chấm | Nghiêm: mọi khối, người duyệt, ngưỡng, dấu so sánh, nhánh, kết quả khớp và chạy thử không có cảnh báo. Lỏng: chạy thử ra đúng chuỗi người duyệt |

## C. Test scope

| Nhóm kiểm thử | Phạm vi | Ưu tiên | Rủi ro |
|---|---|---|---|
| Functional / Business rule | AI vẽ đúng 3 quy trình; chạy thử mọi ngưỡng và nhánh; gửi, duyệt, từ chối, trả lại | Cao | Luồng duyệt sai |
| Authorization | Người ngoài phòng không thấy và không quyết định được; người gửi không tự duyệt | Cao | Vượt quyền |
| API | `GET/POST /api/tasks/:id`, `/api/admin/canvas/try-batch`, `/canvas/check`, `/canvas/deploy`, tải PDF | Cao | UI che lỗi máy chủ |
| Data integrity | Trạng thái sau mỗi quyết định đọc lại qua API và sau khi tải lại trang | Cao | Mất hoặc sai trạng thái |
| Error handling | Bảng điều kiện rỗng; bản mới hơn khi triển khai (409) | Cao | Hồ sơ kẹt |
| Regression | Toàn bộ test dự án; bộ chấm AI dev | Cao | Hỏng chức năng cũ |
| UX/UI | Danh sách **Việc cần làm**, ghi chú trợ lý, ảnh 1440×900 | Trung bình | Người dựng không biết phải sửa gì |
| Database | Đọc qua API của ứng dụng (PostgREST, Flowable sau BFF), không truy vấn SQL trực tiếp | Trung bình | — |
| Responsive, cross-browser, accessibility, performance, concurrency | Không kiểm lần này: chỉ Chromium 1440×900; không đổi giao diện | Thấp | Ghi ở L |
| Import/Export, Audit log | Không đổi trong đợt này | — | Loại trừ |

## D. Ma trận phân quyền

| Chức năng | qt.quytrinh | nv.mkt / nv.mh (người gửi) | tp.mkt | tp.kho, tp.mh (phòng khác, P1) |
|---|---|---|---|---|
| Vẽ, triển khai | Có | Không | Không | Không |
| Gửi P1–P3 | — | Có (nhóm `nhan-vien`) | Có | Có |
| Duyệt P1 của nv.mkt | — | 403 (tự duyệt) | Có | Không thấy trong Hộp việc; `GET` và `POST /api/tasks/:id` trả 403 |

## E. Danh sách test scenario

| Scenario ID | Tên scenario | Nhóm | Vai trò | Ưu tiên |
|---|---|---|---|---|
| S-01 | AI vẽ P1/P2/P3 từ câu mô tả, chấm bản nháp chưa sửa | Happy path | qt.quytrinh | Cao |
| S-02 | Chạy thử P2 ở 4.999.999 / 5.000.000 / 29.999.999 / 30.000.000 / 45.000.000 | Boundary | qt.quytrinh | Cao |
| S-03 | Chạy thử P3 theo từng loại hàng | Business rule | qt.quytrinh | Cao |
| S-04 | Bảng điều kiện bị xóa hết dòng thì không triển khai được | Negative | qt.quytrinh | Cao |
| S-05 | Triển khai bản AI vẽ, chỉ sửa "Ai được gửi" | Happy path | qt.quytrinh | Cao |
| S-06 | P1 duyệt và từ chối; người phòng khác bị chặn | State transition, Negative | nv.mkt, tp.mkt, tp.kho, tp.mh | Cao |
| S-07 | P2 đi đủ 3 mức và từ chối ở cấp kế toán | State transition | nv.mkt, tp.mkt, ketoan, giamdoc | Cao |
| S-08 | P3 hai nhánh, trả lại người gửi rồi gửi lại, từ chối | State transition | nv.mh, tp.mh, tp.kho, ketoan | Cao |
| S-09 | Dữ liệu còn sau khi tải lại trang | Data integrity | mọi người gửi | Trung bình |
| S-10 | Không làm hỏng chức năng cũ | Regression | — | Cao |

## F. Test case chi tiết

| TC ID | Tên test | Điều kiện trước | Dữ liệu | Các bước | Kết quả mong đợi | Ưu tiên |
|---|---|---|---|---|---|---|
| TC-01 | AI vẽ P1 | Đăng nhập qt.quytrinh | Câu P1 | Tạo quy trình › gõ › Vẽ giúp tôi | Ngày, số giờ, lý do; 1 bước duyệt lấy từ cột trưởng đơn vị; từ chối ra kết quả Bị từ chối; không có bảng luật | Cao |
| TC-02 | AI vẽ P2 | như trên | Câu P2 | như trên | Bảng phân cấp `>= 30000000` cao, `>= 5000000` trung; trưởng phòng luôn duyệt, `tp-ktoan` từ trung, `ban-giam-doc` ở cao; cấp văn bản; không có luật chặn dưới 5 triệu | Cao |
| TC-03 | AI vẽ P3 | như trên | Câu P3 | như trên | `tp-mh` kiểm tra có Bổ sung; hàng để bán → `tp-kho`, vật tư → kế toán; không thêm bước Giám đốc | Cao |
| TC-04 | Chạy thử ngưỡng P2 | Bản nháp P2 | 5 số tiền ở S-02 | `try-batch` | ≤ 4.999.999: trưởng phòng; 5.000.000–29.999.999: + kế toán trưởng; ≥ 30.000.000: + Ban Giám đốc; không có "Cần lý do duyệt ngoại lệ" | Cao |
| TC-05 | Bảng rỗng | Bản nháp có bảng điều kiện | Xóa dòng duy nhất | Mở Việc cần làm; bấm Triển khai; gọi `/canvas/deploy` | Việc bắt buộc `table-empty` "Bảng … chưa có quy tắc nào"; nút Triển khai khóa; API trả 400 | Cao |
| TC-06 | Triển khai bản AI vẽ | TC-01..03 đạt | Ai được gửi = `nhan-vien` | Triển khai bản mới; gặp 409 thì chọn Giữ bản của tôi | Phiên bản mới của cùng khóa | Cao |
| TC-07 | P1 duyệt / từ chối / phân quyền | P1 đã triển khai | 2 đề nghị | nv.mkt gửi; tp.mkt duyệt và từ chối; tp.kho, tp.mh, nv.mkt gọi API | Đã duyệt có văn bản; Từ chối; các lời gọi của người khác trả 403; Hộp việc của tp.kho không có việc | Cao |
| TC-08 | P2 đủ mức | P2 đã triển khai | 4.999.999; 5.000.000; 30.000.000; 8.000.000 (từ chối) | Gửi và duyệt lần lượt theo người giữ việc | Đúng chuỗi người duyệt; PDF 200; từ chối ở ketoan thì giamdoc không bao giờ nhận | Cao |
| TC-09 | P3 nhánh và trả lại | P3 đã triển khai | Hàng để bán 12 triệu có báo giá; vật tư 3 triệu | Gửi; tp.mh duyệt, trả lại, từ chối; nv.mh gửi lại | Đúng nhánh; trả lại chỉ về nv.mh; sau khi gửi lại về tp.mh rồi tp.kho; từ chối kết thúc | Cao |
| TC-10 | Tải lại trang | Sau TC-07..09 | — | Tải lại Đề nghị của tôi | Mọi đề nghị và trạng thái còn nguyên | Trung bình |
| TC-11 | Bộ test dự án | — | — | `npm test` trong `app/` | 0 lỗi | Cao |
| TC-12 | Bộ chấm AI dev | Ollama đang chạy | d-dev-01..16 | `app/eval/proposal.js`, không ghi `results/`, không đụng holdout | Không kém hơn lần đo trước (13/16, 14/16) | Cao |

**F-bis. Kết quả thực thi** (bằng chứng ảnh trong [assets/2026-11-23-ai-ve](assets/2026-11-23-ai-ve/); log và JSON từng lượt không đưa vào kho)

| TC ID | Kết quả thực tế | Trạng thái | Bằng chứng | Bug ID |
|---|---|---|---|---|
| TC-01 | Lần đo cuối (T18) 3/3 đúng nghiêm; trước khi sửa (T12) 0/2 | Pass | graph JSON từng lượt; T19 vẽ 1 lần là đạt | BUG-03 (đã sửa) |
| TC-02 | Lần đo cuối 1/1 đúng, T16 3/3; trước khi sửa 0/2 | Pass | [P2-ai-ve.png](assets/2026-11-23-ai-ve/P2-ai-ve.png) | BUG-02 (đã sửa) |
| TC-03 | Lần đo cuối 2/3 đúng nghiêm, 3/3 đúng chuỗi người duyệt; 1 lượt còn bảng luật bịa "số tiền > 0" | Pass có điều kiện | [P3-ai-ve.png](assets/2026-11-23-ai-ve/P3-ai-ve.png) | BUG-05 |
| TC-04 | Đúng cả 5 mức, không cảnh báo (T16, T18, T19) | Pass | `try-api.json` từng lượt | — |
| TC-05 | Việc bắt buộc hiện đúng câu; nút khóa; API 400 "Bản thiết kế còn lỗi" kèm `table-empty` | Pass | [b2-bang-rong.png](assets/2026-11-23-ai-ve/b2-bang-rong.png) | BUG-01 (đã sửa) |
| TC-06 | Cả 3 vẽ 1 lần là đạt; triển khai `dang-ky-lam-them-gio` v2, `de-nghi-chi-tiep-khach` v4, `don-dat-hang-nha-kpld` v2; 409 đúng thiết kế | Pass | [P1-starters.png](assets/2026-11-23-ai-ve/P1-starters.png), [P3-starters.png](assets/2026-11-23-ai-ve/P3-starters.png) | — |
| TC-07 | Đúng; tp.kho, tp.mh 403 trên `GET` và `POST`, nv.mkt 403 khi tự duyệt | Pass | [P1-A-done.png](assets/2026-11-23-ai-ve/P1-A-done.png), [P1-kho-inbox.png](assets/2026-11-23-ai-ve/P1-kho-inbox.png) | — |
| TC-08 | Đúng chuỗi ở mọi mức; PDF 200 `%PDF`; trạng thái cuối cập nhật sau khoảng 1 phút ở một lượt | Pass | [P2-d-giamdoc.png](assets/2026-11-23-ai-ve/P2-d-giamdoc.png) | BUG-06 |
| TC-09 | Đúng cả hai nhánh, trả lại, gửi lại, từ chối | Pass | [P3-R-resubmit.png](assets/2026-11-23-ai-ve/P3-R-resubmit.png) | — |
| TC-10 | Còn nguyên | Pass | [P2-mine-reload.png](assets/2026-11-23-ai-ve/P2-mine-reload.png), [P3-mine-reload.png](assets/2026-11-23-ai-ve/P3-mine-reload.png) | — |
| TC-11 | 3809/3810 đạt, 1 bỏ qua, 0 lỗi | Pass | output `npm test` | — |
| TC-12 | 13/16 đúng cả bốn tiêu chí; d-dev-15 trượt 1 lần (model chỉ đưa một cấp chuyển), d-dev-06 đạt lại | Pass có điều kiện | `dev-t18.json` | BUG-05 |

### Bug

| Bug ID | Tiêu đề | Severity | Trạng thái | Tái hiện, nguyên nhân và xử lý |
|---|---|---|---|---|
| BUG-01 | Bảng điều kiện không còn dòng nào vẫn triển khai được, hồ sơ kẹt "đang xử lý" | Critical | Đã sửa | Xóa hết dòng một bảng điều kiện, triển khai, gửi đề nghị: Flowable từ chối chạy bảng (`try-batch` 502), không tạo việc. Sửa: việc bắt buộc `table-empty` trong `app/server/canvas/rules.js`, máy chủ từ chối triển khai. Hồ sơ 99 trên máy demo vẫn kẹt (dữ liệu cũ) |
| BUG-02 | AI biến "dưới 5 triệu chỉ cần trưởng phòng duyệt" thành luật chặn, mọi khoản dưới 5 triệu kẹt ở bước cấp | Major | Đã sửa | Luật ở phía bên kia ngưỡng phân cấp bị bỏ, trừ khi câu mô tả quanh con số đó có chữ cảnh báo (`proposal-repair.js`, `restatesRouting`) |
| BUG-03 | AI để bước "Trưởng phòng của người gửi" không có người duyệt; P2 cho mọi trưởng phòng duyệt hồ sơ của nhau | Major | Đã sửa | Trưởng phòng không nêu tên phòng thì dùng cột trưởng đơn vị của người gửi, không tìm thấy thì chuyển Ban Giám đốc |
| BUG-04 | P2 không có 3 cấp cộng dồn; P3 không rẽ nhánh và bước "Trưởng kho" không có nhóm | Major | Đã sửa | `escalateIf` nhận danh sách cấp (mỗi điều kiện vẫn một phép so sánh, `validate.js` không đổi); rẽ nhánh theo mục chọn qua bảng phân cấp; đọc tên vai trò theo phần đầu ("Trưởng kho" → "Trưởng Kho vận") |
| BUG-07 | Chạy thử báo "Đã cấp" khi bước cấp thật sẽ đòi lý do duyệt ngoại lệ | Minor | Đã sửa | Bước cấp trong chạy thử ghi "Cần lý do duyệt ngoại lệ: …" (`canvas/try.js`) |
| BUG-05 | Model 4B đôi khi bịa thêm bảng luật hoặc bỏ một cấp | Minor | Còn: giới hạn của model | Luật có con số mô tả không nêu đã bị bỏ (`rule_number_unstated`); luật so với 0 được giữ có chủ ý nên "số tiền > 0, kiểm tra hạn mức" còn lọt (1/3 lượt P3). Người dựng thấy cảnh báo trong chạy thử |
| BUG-06 | Trạng thái đề nghị sau cấp duyệt cuối cập nhật chậm (khoảng 1 phút ở một lượt) | Minor | Chưa xử lý, chưa rõ nguyên nhân | Một lượt P2, sau khi ketoan duyệt; các lượt khác cập nhật ngay |
| BUG-08 | `/api/tasks/:id/impact` trả 404 cho quy trình không chi tiền, hiện lỗi đỏ trong console | Minor | Có từ trước, chưa sửa | Mở việc của P1 hoặc P3 |

## G. Validation matrix

| Trường | Quy tắc | Dữ liệu hợp lệ | Dữ liệu không hợp lệ | Thông báo mong đợi |
|---|---|---|---|---|
| Bảng điều kiện | Có ít nhất một dòng | 1 dòng | 0 dòng | "Bảng … chưa có quy tắc nào: hãy thêm ít nhất một quy tắc hoặc bỏ bảng" (đã kiểm) |
| `escalateIf.value` | Một cấp, hoặc danh sách ≥ 2 cấp khác nhau có trong bảng phân cấp | `["trung","cao"]` | `["cao"]`, cấp trùng, cấp không có | "Giá trị không phải một cấp duyệt của quy trình" (unit test) |
| Khóa quy trình | ≤ 22 ký tự | `don-dat-hang-nha-kpld` | 26 ký tự | Tự rút gọn khi đặt tên (đã kiểm ở đợt trước) |
| Ai được gửi | Bắt buộc chọn | `nhan-vien` | chưa chọn | Việc bắt buộc "Chọn ai được phép gửi đề nghị" (đã kiểm) |

## H. API checklist

| API | Method | Request cần kiểm tra | Response mong đợi | Status code |
|---|---|---|---|---|
| `/api/admin/builder/suggest` | POST | 3 phần với câu P1–P3 | Đặc tả và ghi chú | 200 (đã kiểm) |
| `/api/admin/canvas/try-batch` | POST | Các số tiền và loại hàng | Chuỗi người duyệt đúng | 200 (đã kiểm) |
| `/api/admin/canvas/deploy` | POST | Bảng rỗng; bản đã có phiên bản mới hơn | 400 `table-empty`; 409 có lựa chọn Giữ bản của tôi | 400, 409 (đã kiểm) |
| `/api/tasks/:id` | GET, POST | Người phòng khác, người gửi | Từ chối | 403 (đã kiểm) |
| `/api/documents/:id/pdf` | GET | Văn bản P2, P3 | Tệp `%PDF` | 200 (đã kiểm) |

## I. Database checklist

| Thao tác | Bảng | Trường cần kiểm tra | Kết quả mong đợi |
|---|---|---|---|
| Quyết định duyệt | Việc Flowable (đọc qua `/api/tasks`) | Người giữ việc kế tiếp | Đúng một người mong đợi, người khác không có (đã kiểm sau mỗi quyết định) |
| Cấp văn bản | Văn bản (đọc qua `/api/documents`) | `documentId`, tệp PDF | Có và tải được (đã kiểm) |
| Triển khai | Định nghĩa quy trình Flowable | Khóa, phiên bản | Phiên bản tăng trên cùng khóa (đã kiểm) |

Không truy vấn SQL trực tiếp; mọi kiểm tra dữ liệu qua API của ứng dụng sau mỗi thao tác ghi.

## J. UX/UI checklist

| Khu vực | Vấn đề cần kiểm tra | Tiêu chí đạt |
|---|---|---|
| Thanh trạng thái khung vẽ | Bản AI vẽ còn bao nhiêu việc | "Còn 1 việc" (ai được gửi) ở mọi lượt cuối: đạt |
| Ghi chú trợ lý | Nói rõ phần AI đã bỏ | Có ghi chú cho luật bị bỏ và bước dự phòng Ban Giám đốc: đạt |
| Hộp việc | Người phòng khác không thấy việc | Đạt |
| Chạy thử | Báo đúng khi bước cấp cần lý do ngoại lệ | Đạt |

## K. Regression checklist

| Module liên quan | Lý do ảnh hưởng | Mức ưu tiên | Test cần chạy lại |
|---|---|---|---|
| Bộ dựng BPMN, đặc tả | `escalateIf` nhận danh sách cấp | Critical | `builder`, `canvas`, `workflow` tests: đạt |
| Chạy thử phía web | Bộ dự đoán phải khớp đường đi máy chủ | Critical | `scenarios.test.js`: đạt |
| Bộ dữ liệu giả lập | Ví dụ gợi ý dùng cùng bộ sửa | Related | `web/dev/__tests__/parity.test.js`: đạt |
| Ba quy trình mẫu đi kèm | Dùng chung bộ dựng | Smoke | Cùng bộ test trong `npm test` và build image: đạt |
| Toàn hệ thống | — | Smoke | `npm test` 3809/3810 đạt |

## L. Risk assessment

| Rủi ro | Khả năng xảy ra | Mức ảnh hưởng | Cách kiểm soát |
|---|---|---|---|
| Model 4B vẽ thêm bảng luật hoặc bỏ cấp | Trung bình (1/7 lượt cuối) | Trung bình | Ghi chú trợ lý, chạy thử báo cảnh báo; người dựng chạy thử trước khi triển khai |
| Số đo AI lạc quan vì đã sửa trên chính 3 câu này | Có | Trung bình | Ví dụ trong lời nhắc đã đổi sang lĩnh vực khác; bộ holdout chưa chạy lại, cần chạy trước khi công bố số |
| Chỉ kiểm Chromium 1440×900 | — | Thấp | Đợt này không đổi giao diện |
| Máy demo còn dữ liệu thử (hồ sơ 99 kẹt, quy trình thử) | Chắc chắn | Trung bình khi trình diễn | Chạy `reset-demo.sh` trước khi chấm thi |

## M. Release recommendation

**PASS WITH CONDITIONS**

- Tổng số test case: 12. Pass: 10. Pass có điều kiện: 2 (TC-03, TC-12). Fail: 0. Blocked: 0. Chưa chạy: 0.
- Bug: Critical 1 (đã sửa), Major 3 (đã sửa), Minor 4 (1 đã sửa, 3 còn: BUG-05 giới hạn model, BUG-06 chậm cập nhật, BUG-08 có từ trước).
- Điều kiện trước khi trình diễn:
  1. Reset máy demo để xóa hồ sơ 99 đang kẹt và các quy trình, đề nghị thử.
  2. Chạy lại bộ holdout trước khi nêu con số độ chính xác của AI.
  3. Khi trình diễn, chạy thử bản nháp ở hai bên ngưỡng trước khi triển khai.

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Thiết kế: Mốc sổ ghi trên giấy và trên máy người kiểm tra

Ngày: 01/11/2026 · Trạng thái: chờ duyệt bản viết · Liên quan: [ADR 0007](../../adr/0007-so-ghi-postgresql.md)
(mục "Hệ quả"), [spec phần A](2026-10-30-da-quy-trinh-design.md) §5.7 (sổ văn bản dùng chung),
[spec phần C](2026-11-01-giao-dien-truc-quan-design.md) §5.8 (trang kiểm chứng)

## 1. Ý định và lý do

Sổ văn bản (`api.document_events`) nối chuỗi băm SHA-256, có trigger chặn sửa, xóa và hàm `api.verify_ledger()` tính
lại cả chuỗi. Cả ba lớp nằm trong cùng một CSDL. Người có quyền quản trị PostgreSQL làm được việc sau mà không ai
phát hiện:

1. Tắt trigger (`ALTER TABLE … DISABLE TRIGGER`).
2. Xóa hoặc sửa một dòng, ví dụ xóa dòng thu hồi giấy vay vốn của một sinh viên bị kỷ luật.
3. Tính lại `prev_hash`, `hash` của mọi dòng sau bằng chính `api.document_event_hash` (hàm băm không có khóa bí mật).
4. Bật lại trigger. `verify_ledger()` vẫn báo `ok: true`; ngân hàng quét QR thấy "Hợp lệ".

ADR 0007 đã ghi điểm yếu này: "Muốn chống điều đó cần neo hash ra ngoài, chưa làm." Ba trong năm đội thi khác đã làm
sổ ghi hoặc giấy tờ kiểm chứng được (Signet, PSA dxos, disaster-dxos); hai đội đã neo đầu chuỗi ra ngoài CSDL (Signet,
PSA dxos).
Spec này neo đầu chuỗi ra ngoài **mà không cần Internet**, bằng hai nơi người quản trị CSDL không với tới:

- **Giấy đã phát:** mỗi văn bản in "mốc sổ ghi" là số thứ tự và mã băm của dòng cuối sổ ngay trước khi cấp. Mốc nằm
  cả trong QR.
- **Máy người kiểm tra:** mỗi lần quét, trình duyệt nhớ mốc đầu sổ lúc đó và gửi kèm ở lần quét sau. Máy của ngân
  hàng, ban chỉ huy quân sự trở thành nhân chứng.

Mốc trên giấy chỉ bảo vệ phần sổ **trước** khi giấy được in. Dòng thu hồi luôn nằm sau giấy bị thu hồi, nên riêng mốc
trên giấy không bắt được việc xóa dòng thu hồi khi người ta quét chính giấy đó. Mốc nhớ trên máy lấp chỗ trống này: máy
nào đã quét bất kỳ giấy nào sau dòng thu hồi sẽ báo khi dòng đó bị xóa.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu**

1. Mọi văn bản cấp từ nay (cả 4 mẫu) có mốc sổ ghi in trên giấy và nằm trong QR.
2. Sổ nguyên vẹn thì quét QR báo khớp, trạng thái như hiện nay.
3. Sổ bị viết lại trước mốc trên giấy, hoặc trước mốc máy đã nhớ, thì trang báo "KHÔNG XÁC MINH ĐƯỢC" và không hiện
   thông tin giấy.
4. Giấy cấp trước thay đổi này vẫn xác thực như cũ.
5. Có kịch bản demo sửa sổ để trình diễn việc phát hiện, và hoàn tác được.

**Không làm lần này**

- Neo ra Internet (repo git công khai, dịch vụ đóng dấu thời gian): trái ràng buộc "không đưa lên Internet" của
  định hướng chung §2.
- Ký số đầu chuỗi bằng khóa riêng, két khóa (OpenBao): không chặn được người chiếm máy chủ, thêm dịch vụ mới.
- Công cụ kiểm toán độc lập riêng (CLI đọc bản sao CSDL). Kiểm toán vẫn làm được bằng `psql` trên bản sao và mã nguồn
  công khai (mục 7).
- Cảnh báo tự động cho quản trị khi sổ không khớp.

**Phản mục tiêu** (làm vậy là hỏng dù chạy được)

- Lưu mốc vào CSDL rồi lấy ra để so: người sửa sổ sửa được luôn mốc.
- Trang báo "Hợp lệ" hay hiện họ tên, ngày cấp khi mốc không khớp.
- Mốc sai định dạng trong đường dẫn bị bỏ qua lặng lẽ: đường dẫn đã bị sửa phải bị báo.
- Bộ nhớ trình duyệt chứa thông tin cá nhân hay mã văn bản.

## 3. Ràng buộc

- Giữ ràng buộc chung của định hướng (§3): SPDX ở mọi tệp mới, migration chạy lại được, không sửa dòng nào của
  `api.documents`/`api.document_events`, không thêm dịch vụ hay thư viện.
- Không đổi cấu trúc bảng sổ. Giấy và dòng sổ cũ giữ nguyên mã băm.
- `api.verify_ledger()` giữ nguyên hành vi (test chứng minh nó vẫn bị qua mặt, mục 8).
- Dựa trên trang kiểm chứng đã đổi ở phần C §5.8 (tiêu đề "Kiểm tra văn bản", loại văn bản dưới khung trạng thái).
  Khi `khong-xac-minh`, BFF không trả loại văn bản nên dòng đó cũng không hiện.

## 4. Các cách đã cân nhắc

| Vấn đề | Cách chọn | Cách bỏ và lý do |
|---|---|---|
| Nơi neo | Giấy đã phát và trình duyệt người kiểm tra | Repo git công khai: cần Internet. Ký bằng khóa trên máy chủ: người chiếm máy chủ lấy được khóa, phải quản lý két khóa |
| Ai tính lại chuỗi | SQL trên máy chủ, như `verify_ledger` | Trình duyệt tự tính (như disaster-dxos): phải công khai nội dung sổ, mà nội dung có thông tin cá nhân. Chỉ công khai danh sách mã băm thì không chứng minh được nội dung |
| Độ dài mã băm trong mốc | 32 ký tự hex đầu (128 bit) | 64 ký tự: QR dày hơn ở khổ 110 pt mà không thêm an toàn đáng kể. 16 ký tự: 64 bit, chưa đủ xa tầm dò tìm |
| Mốc trên giấy cho phép bảo vệ dòng sau giấy | Thêm mốc nhớ trên máy (A2) | Chỉ mốc trên giấy (A1): không bắt được việc xóa dòng thu hồi khi quét chính giấy bị thu hồi |
| Khi không khớp | Thay khung trạng thái bằng "KHÔNG XÁC MINH ĐƯỢC" | Giữ trạng thái, thêm dòng cảnh báo: sổ đã bị viết lại thì chính trạng thái "Hợp lệ" không đáng tin |

## 5. Thiết kế

### 5.1 Mốc sổ ghi

- Dạng chuỗi: `<seq>.<hash32>`, ví dụ `128.3f9a1c2e5b7d4e60a1b2c3d4e5f60718`.
  - `seq`: số thứ tự (`api.document_events.seq`) của dòng cuối sổ, số thập phân không có số 0 ở đầu.
  - `hash32`: 32 ký tự hex thường đầu tiên của `hash` dòng đó.
  - Biểu thức kiểm: `^(0|[1-9][0-9]{0,17})\.[0-9a-f]{32}$`.
- Sổ rỗng: mốc `0.` cộng 32 số `0`.
- Dạng JSON giữa BFF và SQL: `{"seq": 128, "hash": "3f9a…"}`.

### 5.2 Cấp văn bản và PDF

**`app/server/issuing.js` (`issue`)**

- Trước khi gọi `render`, đọc dòng cuối sổ: `GET /data/document_events?select=seq,hash&order=seq.desc&limit=1`
  bằng token dịch vụ (đã có quyền `SELECT`). Không có dòng thì dùng mốc rỗng (5.1).
- Truyền `anchor: { seq, hash }` vào ngữ cảnh của `renderDocument`.
- Đọc mốc lỗi: ném lỗi như các bước khác; `issueHandler` trả `issued = false` kèm "Lỗi hệ thống…", BPMN chuyển hồ sơ cho
  người duyệt lại.
- Hồ sơ khác được cấp chen vào giữa lúc đọc mốc và lúc ghi sổ không sao: kiểm tra so đúng dòng `seq` in trên giấy.
- Lần thử lại sau khi đã ghi sổ trả về văn bản cũ (`findIssued`), không sinh PDF mới, như hiện nay.

**`app/server/documents.js`**

- `formatAnchor({ seq, hash })` trả chuỗi mốc (5.1).
- `verifyUrl(id, publicUrl, anchor)`: có `anchor` thì thêm `?moc=<mốc>`; không có thì như hiện nay.
- `drawQrFooter(…, id, anchor)`:
  - QR mã hóa đường dẫn **có** mốc.
  - Phần chữ in đường dẫn **không** mốc (dễ đọc, dễ gõ), dòng "Mã văn bản: …" như cũ, thêm dòng
    "Mốc sổ ghi: #128 · 3f9a1c2e5b7d4e60a1b2c3d4e5f60718" cỡ 9.
  - Không có `anchor` thì chân trang như hiện nay (giữ test và giấy cũ).
- `renderCertificate`, `renderRecord`, `renderDocument` nhận `anchor` (tùy chọn) và chuyển xuống `drawQrFooter`.
- Mốc không lưu vào CSDL (phản mục tiêu).

### 5.3 SQL (`app/sql/003_ledger.sql`)

**`api.check_anchors(p jsonb) RETURNS text[]`** (`STABLE SECURITY DEFINER`, `search_path = pg_catalog, pg_temp`)

- Đầu vào: `{"moc": {seq, hash}?, "nho": {seq, hash}?}`. Đầu ra: danh sách khóa không khớp, ví dụ `{moc}`; rỗng là
  khớp hết.
- Một mốc khớp khi và chỉ khi:
  - `seq = 0` và `hash` là 32 số `0`; hoặc
  - tính lại chuỗi từ dòng đầu đến dòng `seq` (cùng cách `verify_ledger`: `prev_hash` bằng `hash` dòng trước, `hash`
    bằng `document_event_hash(…)` tính lại), không gãy mắt xích nào, **và** dòng `seq` tồn tại **và**
    `left(hash, 32)` bằng `hash` của mốc.
- Duyệt chuỗi một lần đến `seq` lớn nhất trong các mốc.
- Mốc trỏ tới dòng không tồn tại (sổ mất dòng, mốc bịa số lớn hơn đầu sổ) là không khớp.
- `REVOKE … FROM PUBLIC`, `GRANT EXECUTE … TO app_service` như các hàm sổ khác.

**`api.verify_document(p jsonb)`** nhận thêm `p.moc`, `p.nho` (dạng JSON 5.1), thứ tự xử lý:

1. `id` sai định dạng: `khong-ton-tai` như hiện nay.
2. Có mốc: gọi `check_anchors`. Có khóa không khớp thì trả **chỉ**
   `{"status": "khong-xac-minh", "khong_khop": ["moc"|"nho", …]}`, không kèm thông tin giấy hay đầu sổ.
3. Không tìm thấy giấy: `{"status": "khong-ton-tai", "dau_so": …}`.
4. Còn lại như hiện nay, thêm:
   - `moc_khop: true` khi có `p.moc` và khớp; `nho_khop: true` khi có `p.nho` và khớp;
   - `dau_so: {"seq": …, "hash": <32 ký tự>}` là dòng cuối sổ hiện tại (mốc rỗng nếu sổ rỗng).

Trạng thái vẫn chỉ quyết ở SQL. `api.verify_ledger()` không đổi.

**Hiệu năng:** sổ có vài nghìn dòng mỗi năm (ADR 0007). Mỗi lần quét duyệt chuỗi một lần. Mục tiêu dưới 200 ms với
10 nghìn dòng; đo khi làm và ghi số đo vào ADR 0008. Đường công khai đã giới hạn 30 lượt mỗi phút mỗi địa chỉ.

### 5.4 BFF (`GET /public/verify/:id`)

- Mã văn bản sai định dạng: trả `khong-ton-tai` ngay như hiện nay (kiểm trước mốc).
- Đọc `?moc=` và `?nho=` (chuỗi 5.1), đổi sang JSON rồi gửi kèm `verify_document`.
- `moc` có mặt mà sai định dạng: trả `{status: 'khong-xac-minh', khong_khop: ['moc']}` ngay, không gọi CSDL (đường dẫn
  trên giấy đã bị sửa).
- `nho` sai định dạng: bỏ qua (bộ nhớ trình duyệt, không phải bằng chứng).
- Trả `dau_so`, `moc_khop`, `nho_khop`, `khong_khop` ra ngoài; giữ `dau_so` cả khi `khong-ton-tai` (hiện BFF bỏ hết
  trừ `status`).
- Thêm hàm thuần `parseAnchor(text)` (trả JSON hoặc `null`) để test riêng.

### 5.5 Trang xác thực (`app/web/src/verify.js`)

**Gửi:** `moc` lấy từ `location.search`; `nho` lấy từ bộ nhớ trình duyệt.

**Bộ nhớ trình duyệt** (tách thành module thuần `app/web/src/anchor-memory.js`, test bằng `node:test`):

- Khóa `localStorage` `dxos.moc-so`, giá trị `{"seq": 150, "hash": "<32 ký tự>", "at": "<ISO, giờ máy>"}`. Không
  lưu gì khác.
- Cập nhật bằng `dau_so` khi kết quả **không** phải `khong-xac-minh` và `dau_so.seq` không nhỏ hơn `seq` đã nhớ.
  Mở nhiều tab: luôn giữ `seq` lớn nhất.
- Không khớp: giữ mốc cũ để lần sau vẫn báo.
- Giá trị hỏng, hoặc trình duyệt chặn `localStorage` (chế độ riêng tư): coi như chưa nhớ, không báo lỗi.

**Hiển thị**

- `STATUS` thêm `'khong-xac-minh': 'KHÔNG XÁC MINH ĐƯỢC'`, cùng tông đỏ với `da-thu-hoi`.
- Khi `khong-xac-minh`: chỉ khung trạng thái và lời giải thích, không có thông tin giấy, không có ô đối chiếu file.
  - `moc` sai: "Sổ ghi của trường không khớp với mốc in trên giấy (#128 · 3f9a1c2e…). Hãy so với dòng "Mốc sổ ghi"
    in trên giấy. Nếu giống nhau, sổ đã bị thay đổi sau khi in giấy: đề nghị liên hệ trường."
  - `nho` sai: "Sổ ghi khác với lần kiểm tra trước trên máy này (#150, lúc 14:20 05/11/2026). Sổ có thể đã bị thay
    đổi: đề nghị liên hệ trường." Kèm nút "Quên mốc đã nhớ trên máy này": xóa khóa rồi kiểm tra lại.
  - Cả hai sai: hiện cả hai đoạn.
- Khi khớp, thêm dòng "Sổ ghi" vào phần thông tin:
  - có mốc trên giấy: "Khớp mốc trên giấy (#128)";
  - không có: "Giấy không kèm mốc sổ ghi, chỉ kiểm được trạng thái";
  - nối thêm " · khớp lần kiểm tra trước trên máy này" khi `nho_khop`.
- Văn bản luôn đặt bằng `textContent` như hiện nay.

### 5.6 Kịch bản demo sửa sổ (`scripts/demo-sua-so.sh`)

Chỉ chạy khi đặt `DEMO=1`; hỏi xác nhận trước khi sửa. Chạy bằng `docker compose exec -T postgres psql -U postgres`.

- `sua <mã văn bản>`:
  1. Từ chối nếu giấy chưa bị thu hồi, hoặc đã có bản sao lưu demo (phải `hoan-tac` trước).
  2. Sao lưu `api.document_events` vào `demo_sao_luu.document_events`.
  3. Trong một giao dịch: tắt trigger `append_only` của `api.document_events`, xóa dòng `thu-hoi` của giấy, tính lại
     `prev_hash`, `hash` mọi dòng sau theo thứ tự `seq`, bật lại trigger.
  4. In kết quả `api.verify_ledger()` (vẫn `ok: true`) và lời nhắc quét lại giấy.
- `hoan-tac`: trong một giao dịch, tắt trigger, xóa hết `api.document_events`, chép lại từ bản sao (giữ nguyên `seq`),
  bật trigger, xóa schema `demo_sao_luu`. Cảnh báo trước: sự kiện ghi sau lúc `sua` sẽ mất.

Cách trình diễn (ghi vào README):

1. Thu hồi giấy A.
2. Quét giấy A bằng điện thoại: "ĐÃ THU HỒI", điện thoại nhớ mốc.
3. `DEMO=1 scripts/demo-sua-so.sh sua <mã A>`: `verify_ledger` vẫn báo sổ nguyên vẹn.
4. Quét lại giấy A: "KHÔNG XÁC MINH ĐƯỢC".
5. `DEMO=1 scripts/demo-sua-so.sh hoan-tac`.

### 5.7 Tài liệu

- ADR mới `docs/adr/0008-moc-so-ghi.md`: bối cảnh, quyết định, các phương án đã loại (bảng mục 4), giới hạn (mục 7),
  số đo hiệu năng.
- ADR 0007, mục "Hệ quả": dòng "chưa làm" trỏ sang ADR 0008.
- `README.md`: mục "Có gì mới" ý 1 và mục "Trang kiểm chứng công khai" nói về mốc sổ ghi; thêm giới hạn và cách
  trình diễn.
- `docs/architecture.md`: luồng cấp văn bản (đọc mốc) và luồng xác thực (kiểm mốc).
- `CHANGELOG.md`.

## 6. Tình huống biên

| Tình huống | Xử lý |
|---|---|
| Giấy cấp trước thay đổi này, hoặc gõ tay đường dẫn ngắn in trên giấy | Không có `moc`. Vẫn kiểm `nho` nếu có; dòng "Giấy không kèm mốc sổ ghi" |
| Đường dẫn bị sửa hoặc bịa mốc | `khong-xac-minh` (`moc`). Lời giải thích yêu cầu so với mốc in trên giấy, nên giấy thật không bị vu là giả chỉ vì một đường dẫn bị sửa |
| `moc` sai định dạng | `khong-xac-minh` (`moc`), BFF không gọi CSDL |
| Mốc trỏ tới dòng chưa có hoặc đã mất (khôi phục sao lưu thiếu dòng) | Không khớp |
| Giấy đầu tiên, sổ rỗng | Mốc rỗng, luôn khớp |
| Giấy đã thu hồi hoặc hết hạn, mốc khớp | `da-thu-hoi` / `het-han` như hiện nay |
| Mã văn bản không tồn tại, mốc khớp | `khong-ton-tai`, vẫn trả `dau_so` |
| Mã văn bản không tồn tại, mốc không khớp | `khong-xac-minh` (mốc được kiểm trước) |
| Trình duyệt chặn `localStorage` | Không gửi `nho`, không nhớ, không báo lỗi |
| Cài lại hệ thống, máy của đội khi phát triển | `khong-xac-minh` (`nho`), nút "Quên mốc đã nhớ trên máy này" |
| Đọc mốc lỗi lúc cấp | Như lỗi cấp văn bản khác: chuyển người duyệt lại |

## 7. Giới hạn (ghi trong ADR 0008 và README)

- **Người chỉ có quyền CSDL:** bị phát hiện khi một giấy cấp sau dòng bị sửa được quét, hoặc khi một máy đã nhớ mốc
  sau dòng đó quét bất kỳ giấy nào.
- **Xóa dòng thu hồi:** chỉ bị phát hiện khi máy kiểm tra đã nhớ mốc sau dòng đó, hoặc có người quét một giấy cấp sau
  dòng đó. Máy chưa từng quét thì không có gì để so.
- **Người chiếm máy chủ:** sửa được mã kiểm tra để luôn báo khớp. Chỉ kiểm toán độc lập phát hiện được: lấy bản sao
  CSDL, chạy `api.check_anchors` của mã nguồn công khai, so với mốc trên các giấy thu thập được.
- Mốc dài 128 bit; giấy cũ không có mốc.

## 8. Kiểm tra

- **SQL** (`app/sql/tests/003_ledger_test.sql`, trong giao dịch rồi hoàn tác, chạy bằng `scripts/test-sql.sh`):
  - mô phỏng đúng tấn công ở mục 1 bằng quyền `postgres`: tắt trigger, xóa dòng thu hồi, tính lại chuỗi, bật trigger;
  - `verify_ledger()` vẫn `ok: true` (chứng minh điểm yếu cũ);
  - mốc trước dòng bị xóa vẫn khớp; mốc sau dòng đó không khớp; mốc nhớ sau dòng đó làm `verify_document` của chính
    giấy bị thu hồi trả `khong-xac-minh`;
  - khi `khong-xac-minh`, kết quả chỉ có `status` và `khong_khop`;
  - mốc rỗng khớp; mốc trỏ dòng không tồn tại không khớp; mốc đúng trả `moc_khop`, `dau_so`;
  - 10 nghìn sự kiện trong giao dịch: ghi số đo; test chỉ trượt khi vượt 1 giây để CI không chập chờn.
- **Unit (`node:test`)**, viết test trước:
  - `formatAnchor`, `verifyUrl` có và không có mốc;
  - mọi mẫu PDF dựng được khi có và không có `anchor`;
  - `issue` đọc mốc trước khi `render` và truyền đúng `anchor`; sổ rỗng ra mốc rỗng; đọc mốc lỗi trả `issued = false`;
  - `parseAnchor`: đúng, số 0 ở đầu, hex hoa, thiếu ký tự, quá dài;
  - `anchor-memory.js`: nhớ khi khớp, không lùi `seq`, giữ khi không khớp, giá trị hỏng, không có `localStorage`.
- **E2E (`scripts/e2e.sh`)**, qua HTTP, không làm hỏng sổ thật:
  - giấy vừa cấp với mốc lấy từ sổ (dòng ngay trước sự kiện `cap` của giấy) → `moc_khop`;
  - mốc sửa một ký tự → `khong-xac-minh`, không lộ họ tên;
  - `moc` sai định dạng → `khong-xac-minh`;
  - `nho` bằng `dau_so` vừa nhận → `nho_khop`; `nho` trỏ dòng chưa có → `khong-xac-minh`;
  - giấy không kèm mốc → trạng thái như cũ.

  Môi trường hiện tại không chạy được Docker, nên SQL test và E2E phải chạy trên máy có Docker trước khi gộp nhánh.
- **Giao diện:** `app/web/dev/fixtures.js` thêm `khong-xac-minh` (`moc`, `nho`, cả hai) và dòng "Sổ ghi";
  `shots.mjs` chụp ở 1440 / 820 / 390 px; `parity.test.js` khớp dạng dữ liệu BFF.
- `npm test`, `npm run build`, `reuse lint`.

## 9. Thứ tự làm

1. SQL: `check_anchors`, `verify_document`, test (gồm mô phỏng tấn công và đo hiệu năng).
2. `documents.js`: mốc trên PDF và QR.
3. `issuing.js`: đọc mốc khi cấp.
4. BFF: `parseAnchor`, `/public/verify/:id`.
5. Trang xác thực: `anchor-memory.js`, hiển thị, dữ liệu mẫu, ảnh chụp.
6. E2E.
7. `scripts/demo-sua-so.sh`.
8. Tài liệu: ADR 0008, ADR 0007, README, architecture, CHANGELOG.

## 10. Để người làm quyết định

- Tọa độ các dòng chữ ở chân trang PDF, miễn không chồng QR và vẫn đọc được ở khổ A4 in.
- `check_anchors` dùng chung vòng duyệt với `verify_ledger` qua hàm phụ hay viết riêng, miễn `verify_ledger` giữ
  nguyên kết quả.
- Cách dựng 10 nghìn sự kiện trong test SQL.

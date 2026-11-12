<!-- SPDX-License-Identifier: Apache-2.0 -->
# Quy ước Mã nguồn & Thiết kế (Code Style Guide)

Tài liệu này quy định các nguyên tắc viết mã nguồn, giao diện, cơ sở dữ liệu và kiểm thử trong **PlacetFlow Open-Core (CORE-DX)** để đảm bảo tính nhất quán, dễ mở rộng và vượt qua toàn bộ các bài kiểm thử gác cổng tự động.

## 1. Nguyên tắc Chung & Bản quyền Nguồn mở

- **Header SPDX bắt buộc:** Mọi tệp mới phải bắt đầu bằng dòng khai báo giấy phép chuẩn [REUSE 3.2](https://reuse.software):
  - JavaScript (`.js`, `.mjs`): <!-- REUSE-IgnoreStart -->`// SPDX-License-Identifier: Apache-2.0`<!-- REUSE-IgnoreEnd -->
  - Shell / YAML / Dockerfile / EditorConfig: <!-- REUSE-IgnoreStart -->`# SPDX-License-Identifier: Apache-2.0`<!-- REUSE-IgnoreEnd -->
  - Vue / HTML / Markdown / BPMN / DMN: <!-- REUSE-IgnoreStart -->`<!-- SPDX-License-Identifier: Apache-2.0 -->`<!-- REUSE-IgnoreEnd -->
  - SQL (`.sql`): <!-- REUSE-IgnoreStart -->`-- SPDX-License-Identifier: Apache-2.0`<!-- REUSE-IgnoreEnd -->
- **Ký tự xuống dòng:** Toàn bộ kho mã dùng chuẩn **LF (`\n`)** theo `.editorconfig`. Trên Windows bắt buộc cấu hình `git config core.autocrlf false`.
- **Ngôn ngữ:**
  - Định danh kỹ thuật (tên hàm, biến, module, route) viết bằng tiếng Anh ngắn gọn; tên bảng/cột thuộc tầng dữ liệu tổ chức (`dao_tao`, `nhan_su`, `tai_chinh`, `ctsv`, `to_chuc`) viết tiếng Việt không dấu theo quy ước của schema.
  - Mọi thông báo hiển thị cho người dùng, nhãn biểu mẫu và tài liệu viết bằng tiếng Việt trang trọng, rõ nghĩa.

## 2. Phía Máy chủ BFF (`app/server/`)

- **Môi trường:** Node.js 22, chuẩn ES Modules (`import` / `export`), không dùng dấu chấm phẩy (`;`), dùng nháy đơn (`'...'`), thụt lề 2 dấu cách.
- **Kích thước & độ phức tạp hàm:** Ưu tiên hàm thuần (pure function) ngắn gọn, mỗi hàm làm một việc. Tách riêng phần tính toán mô hình (ví dụ `org/model.js`, `builder/spec-normalize.js`, `builder/build.js`) khỏi phần gọi mạng và đăng ký route Fastify (`org/units.js`, `builder/routes.js`, `requests/routes.js`).
- **Chia theo miền:** Route mới đặt vào thư mục miền của nó (`requests/`, `documents/`, `workflow/`, `org/`, `insights/`, `system/`, `integrations/`, `canvas/`), trong một hàm `xxxRoutes(app, ctx)`, thường đặt ở `routes.js`; miền lớn có thể tách route theo từng mảng con sang các tệp khác (ví dụ `org/units.js`, `org/users.js`). `index.js` chỉ lắp ráp, không chứa route. Hàm cần nhiều miền dùng (ví dụ `definitionXml`, `allowedTask`) viết thành hàm tạo nhận `ctx` và gắn vào `ctx` trong `index.js`; hàm thuần không cần `ctx` thì export thẳng.
- **Xử lý lỗi thống nhất:** Dùng `throw new HttpError(statusCode, message)` từ `app/server/errors.js`. Không bao giờ để lộ stack trace, chuỗi kết nối hay khóa API trong thông báo lỗi trả về trình duyệt.
- **Không gắn cứng tên quy trình:** Tuyệt đối không viết `if (processKey === '...')` trong mã điều phối chung. Mọi hành vi của quy trình (nguồn dữ liệu liên thông `lookup_<n>_<id>`, tiêu chí sàng lọc AI `screening*`, mẫu văn bản `documentTemplate`, đơn vị phụ trách `phongBan`) phải được đọc động từ khai báo `dataObject` trong tệp BPMN thông qua `app/server/workflow/bpmn.js`.

## 3. Phía Giao diện Web (`app/web/src/`)

- **Design Tokens (`app/web/src/theme.css`):**
  - Toàn bộ màu sắc, bo góc, đổ bóng và cỡ chữ được định nghĩa tại `@theme` trong `app/web/src/theme.css` (và đồng bộ sang `platform/keycloak/themes/placetflow/login/resources/css/placetflow.css`).
  - **Cấm** viết mã màu `#hex`, `rgb(...)`, biến CSS tắt `text-(--var)`, class tùy ý `w-[...]` hoặc cỡ số `> 80` trong các tệp `.vue` / `.js` (`app/web/src/__tests__/design.test.js` kiểm tra tự động).
- **Từ điển Thuật ngữ Tổ chức (`app/web/src/core/terms.js`):**
  - Để cùng một phần mềm triển khai được cho cả Trường Đại học lẫn Doanh nghiệp/Cơ quan (chế độ `--sach`), **cấm viết trực tiếp** 10 từ khóa sau trong các tệp `.vue`, `layout/nav.js`, `features/requests/inbox.js`, `ui/status.js`:
    `hồ sơ`, `đề nghị`, `văn bản`, `quy trình`, `người gửi`, `người duyệt`, `người nhận`, `đơn vị`, `phòng ban`, `hộp việc`.
  - Thay vào đó, luôn dùng hàm `t('hoSo')`, `T('deNghi')`, `t('donVi')`... từ `terms.js`.
- **Đối xứng với Chế độ Mock (`app/web/dev/__tests__/parity.test.js`):**
  - Khi thêm hoặc sửa cấu trúc JSON trả về của một API trên BFF, phải cập nhật tương ứng trong `app/web/dev/fixtures.js` (hoặc `builder-fixtures.js`) để `parity.test.js` đảm bảo chế độ chạy thử `npm run dev:mock` luôn khớp 100% với BFF thật.

## 4. Cơ sở Dữ liệu & SQL Migration (`app/sql/`)

- **Chạy lại nhiều lần (Idempotent):** Mọi tệp trong `app/sql/NNN_*.sql` phải dùng `CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE VIEW/FUNCTION`, `DROP POLICY IF EXISTS` trước `CREATE POLICY`, và kết thúc bằng:
  ```sql
  NOTIFY pgrst, 'reload schema';
  ```
- **Kiểm thử SQL (`app/sql/tests/*.sql`):** Mỗi tệp kiểm thử SQL tự bọc trong `BEGIN; ... ROLLBACK;` để kiểm tra quyền Row-Level Security (RLS) của từng vai trò (`web_user`, `app_service`) và tính bất biến của sổ ghi chuỗi băm SHA-256.

## 5. Kiểm thử & Tệp Đóng băng Đánh giá AI (`app/eval/`)

- Khi sửa hay dời bất kỳ tệp nào trong danh sách `FROZEN_FILES` của `app/eval/proposal.js` (phần lớn nằm trong `app/server/builder/`, `app/server/ai/`, `app/server/workflow/`), bài kiểm thử `app/eval/__tests__/proposal.test.js` sẽ nhắc cập nhật lại mã băm nguồn trong `app/eval/proposal-freeze.json`.
- Trước khi tạo commit hoặc mở Pull Request, luôn chạy:
  ```bash
  cd app && npm test && npm run build
  ```

## 6. Tổ chức Thư mục

- **Gốc máy chủ:** `app/server/` chỉ giữ `index.js` và `errors.js` (nơi duy nhất cung cấp `HttpError`, xem mục 2); mọi mã khác nằm trong thư mục miền.
- **Màn hình theo miền:** Mỗi màn hình đặt trong `app/web/src/features/<miền>/`, dùng đúng tên miền phía máy chủ (ví dụ `features/requests/` ứng với `app/server/requests/`).
- **Tách thư mục con:** Miền nhỏ giữ cấu trúc phẳng; chỉ khi vượt khoảng 10 tệp mới tách thành `components/` và `model/` (như `features/canvas/`).
- **Mã dùng chung:** `app/web/src/core/` chỉ chứa những gì từ hai miền trở lên cùng dùng; không lập thư mục chứa tạp kiểu `shared/`.
- **Kiểm thử:** Tệp `*.test.js`, tệp hỗ trợ và dữ liệu mẫu chỉ dùng cho kiểm thử đặt trong thư mục `__tests__/` ngay cạnh mã được kiểm thử (ví dụ `app/server/canvas/__tests__/fixtures/`).

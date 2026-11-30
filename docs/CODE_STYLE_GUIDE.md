<!-- SPDX-License-Identifier: Apache-2.0 -->
# Quy ước Mã nguồn & Thiết kế (Code Style Guide)

Tài liệu này quy định các nguyên tắc viết mã nguồn, giao diện, cơ sở dữ liệu và kiểm thử trong **PlacetFlow** để đảm bảo tính nhất quán, dễ mở rộng và vượt qua toàn bộ các bài kiểm thử gác cổng tự động.

## 1. Nguyên tắc Chung & Bản quyền Nguồn mở

- **Header SPDX bắt buộc:** Mọi tệp mới phải bắt đầu bằng dòng khai báo giấy phép chuẩn [REUSE 3.2](https://reuse.software):
  - TypeScript / JavaScript (`.ts`, `.mts`, `.js`, `.mjs`): <!-- REUSE-IgnoreStart -->`// SPDX-License-Identifier: Apache-2.0`<!-- REUSE-IgnoreEnd -->
  - Shell / YAML / Dockerfile / EditorConfig: <!-- REUSE-IgnoreStart -->`# SPDX-License-Identifier: Apache-2.0`<!-- REUSE-IgnoreEnd -->
  - Vue / HTML / Markdown / BPMN / DMN: <!-- REUSE-IgnoreStart -->`<!-- SPDX-License-Identifier: Apache-2.0 -->`<!-- REUSE-IgnoreEnd -->
  - SQL (`.sql`): <!-- REUSE-IgnoreStart -->`-- SPDX-License-Identifier: Apache-2.0`<!-- REUSE-IgnoreEnd -->
- **Ký tự xuống dòng:** Toàn bộ kho mã dùng chuẩn **LF (`\n`)** theo `.editorconfig`. Trên Windows bắt buộc cấu hình `git config core.autocrlf false`.
- **Ngôn ngữ:**
  - Định danh kỹ thuật (tên hàm, biến, module, route) viết bằng tiếng Anh ngắn gọn; tên bảng/cột thuộc tầng dữ liệu tổ chức (`dao_tao`, `nhan_su`, `tai_chinh`, `ctsv`, `to_chuc`) viết tiếng Việt không dấu theo quy ước của schema.
  - Mọi thông báo hiển thị cho người dùng, nhãn biểu mẫu và tài liệu viết bằng tiếng Việt trang trọng, rõ nghĩa.

## 2. Quy ước TypeScript

- **Ràng buộc chung:** Toàn bộ mã nguồn dùng TypeScript ở chế độ `strict: true` (`tsconfig.json` ở thư mục gốc và trong `app/`, `hub/`, `website/`). **Node.js 22.18+** chạy thẳng `.ts` và `.mts` bằng cơ chế gỡ kiểu gốc (không cần bước biên dịch cho máy chủ BFF, `scripts/`, `plugins/`); giao diện Vue 3 dùng `<script setup lang="ts">`.
- **Chỉ dùng cú pháp xóa được (erasable syntax):** Bật `erasableSyntaxOnly: true`, `verbatimModuleSyntax: true` và `allowImportingTsExtensions: true`.
  - **Cấm** `enum`, `namespace`, parameter properties (`constructor(public x: number)`) và decorators.
  - Luôn dùng `import type { ... }` cho mọi import chỉ phục vụ kiểm kiểu và ghi rõ đuôi `.ts` / `.mts` trong đường dẫn tương đối.
- **Định dạng mã:** ES Modules (`import` / `export`), không dùng dấu chấm phẩy (`;`), dùng nháy đơn (`'...'`), thụt lề 2 dấu cách, ký tự xuống dòng **LF (`\n`)**.
- **Quy tắc khai báo kiểu:**
  - Kiểu chỉ mô tả đúng hành vi runtime hiện có; không tự thêm bước kiểm tra dữ liệu, giá trị mặc định hay nhánh lỗi mới chỉ để thỏa trình kiểm kiểu.
  - **Cấm** `@ts-nocheck` và `@ts-ignore`.
  - `@ts-expect-error` chỉ dùng khi thật sự bất khả kháng và **bắt buộc** có lý do rõ ràng ngay trên cùng dòng.
  - **Cấm** `any` tường minh (`: any`, `as any`, `<any>`, `any[]`) trừ khi bất khả kháng và có `// any: <lý do>` trên đúng dòng đó. Ưu tiên `unknown` khi cấu trúc dữ liệu thật sự chưa biết.
  - Được phép dùng `as SomeShape` hoặc `!` ở các ranh giới mà mã hiện có vốn tin cậy dữ liệu ngoài (`req.body`, `JSON.parse`, phản hồi API ngoài, kết quả plugin, dữ liệu mẫu kiểm thử).
  - Các quy tắc trên (cùng lệnh cấm tệp `.js`/`.mjs` ngoài danh sách ngoại lệ) được kiểm tra tự động bởi `app/test/typescript.test.ts`.
- **Header SPDX:** Dòng 1 của mọi tệp `.ts` / `.mts` là <!-- REUSE-IgnoreStart -->`// SPDX-License-Identifier: Apache-2.0`<!-- REUSE-IgnoreEnd -->; dòng 1 của mọi tệp `.vue` là <!-- REUSE-IgnoreStart -->`<!-- SPDX-License-Identifier: Apache-2.0 -->`<!-- REUSE-IgnoreEnd -->.
- **Kiểm tra kiểu (`npm run typecheck`):** Chạy `npm run typecheck` trong `app/` (kiểm đồng thời `app/`, `scripts/` và `plugins/`), `hub/` và `website/` trước khi mở Pull Request.
- **Quy ước kiểu theo miền máy chủ:** Mỗi miền đặt kiểu tại `app/server/<miền>/types.ts` và xuất kiểu phản hồi của từng route dưới dạng `export type <Name>Response`. Giao diện web (`app/web/src/`) và kiểm thử nhập lại bằng `import type` rồi truyền vào `api<T>` (`app/web/src/core/api.ts`).

## 3. Phía Máy chủ BFF (`app/server/`)

- **Môi trường:** Node.js 22.18+ chạy trực tiếp `.ts` / `.mts`, chuẩn ES Modules (`import` / `export`), không dùng dấu chấm phẩy (`;`), dùng nháy đơn (`'...'`), thụt lề 2 dấu cách.
- **Kích thước & độ phức tạp hàm:** Ưu tiên hàm thuần (pure function) ngắn gọn, mỗi hàm làm một việc. Tách riêng phần tính toán mô hình (ví dụ `org/model.ts`, `builder/spec-normalize.ts`, `builder/build.ts`) khỏi phần gọi mạng và đăng ký route Fastify (`org/units.ts`, `builder/routes.ts`, `requests/routes.ts`).
- **Chia theo miền:** Route mới đặt vào thư mục miền của nó (`requests/`, `documents/`, `workflow/`, `org/`, `insights/`, `system/`, `integrations/`, `canvas/`), trong một hàm `xxxRoutes(app, ctx)`, thường đặt ở `routes.ts`; miền lớn có thể tách route theo từng mảng con sang các tệp khác (ví dụ `org/units.ts`, `org/users.ts`). `index.ts` chỉ lắp ráp, không chứa route. Hàm cần nhiều miền dùng (ví dụ `definitionXml`, `allowedTask`) viết thành hàm tạo nhận `ctx` và gắn vào `ctx` trong `index.ts`; hàm thuần không cần `ctx` thì export thẳng.
- **Xử lý lỗi thống nhất:** Dùng `throw new HttpError(statusCode, message)` từ `app/server/errors.ts`. Không bao giờ để lộ stack trace, chuỗi kết nối hay khóa API trong thông báo lỗi trả về trình duyệt.
- **Không gắn cứng tên quy trình:** Tuyệt đối không viết `if (processKey === '...')` trong mã điều phối chung. Mọi hành vi của quy trình (nguồn dữ liệu liên thông `lookup_<n>_<id>`, tiêu chí sàng lọc AI `screening*`, mẫu văn bản `documentTemplate`, đơn vị phụ trách `phongBan`) phải được đọc động từ khai báo `dataObject` trong tệp BPMN thông qua `app/server/workflow/bpmn.ts`.

## 4. Phía Giao diện Web (`app/web/src/`)

- **Design Tokens (`app/web/src/theme.css`):**
  - Toàn bộ màu sắc, bo góc, đổ bóng và cỡ chữ được định nghĩa tại `@theme` trong `app/web/src/theme.css` (và đồng bộ sang `platform/keycloak/themes/placetflow/login/resources/css/placetflow.css`).
  - **Cấm** viết mã màu `#hex`, `rgb(...)`, biến CSS tắt `text-(--var)`, class tùy ý `w-[...]` hoặc cỡ số `> 80` trong các tệp `.vue` / `.ts` (`app/web/src/__tests__/design.test.ts` kiểm tra tự động).
- **Từ điển Thuật ngữ Tổ chức (`app/web/src/core/terms.ts`):**
  - Để cùng một phần mềm triển khai được cho cả Trường Đại học lẫn Doanh nghiệp/Cơ quan (chế độ `--sach`), **cấm viết trực tiếp** 10 từ khóa sau trong các tệp `.vue`, `layout/nav.ts`, `features/requests/inbox.ts`, `ui/status.ts`:
    `hồ sơ`, `đề nghị`, `văn bản`, `quy trình`, `người gửi`, `người duyệt`, `người nhận`, `đơn vị`, `phòng ban`, `hộp việc`.
  - Thay vào đó, luôn dùng hàm `t('hoSo')`, `T('deNghi')`, `t('donVi')`... từ `terms.ts`.
- **Đối xứng với Chế độ Mock (`app/web/dev/__tests__/parity.test.ts`):**
  - Khi thêm hoặc sửa cấu trúc JSON trả về của một API trên BFF, phải cập nhật tương ứng trong `app/web/dev/fixtures.ts` (hoặc `builder-fixtures.ts`) để `parity.test.ts` đảm bảo chế độ chạy thử `npm run dev:mock` luôn khớp 100% với BFF thật.

## 5. Cơ sở Dữ liệu & SQL Migration (`app/sql/`)

- **Chạy lại nhiều lần (Idempotent):** Mọi tệp trong `app/sql/NNN_*.sql` phải dùng `CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE VIEW/FUNCTION`, `DROP POLICY IF EXISTS` trước `CREATE POLICY`, và kết thúc bằng:
  ```sql
  NOTIFY pgrst, 'reload schema';
  ```
- **Kiểm thử SQL (`app/sql/tests/*.sql`):** Mỗi tệp kiểm thử SQL tự bọc trong `BEGIN; ... ROLLBACK;` để kiểm tra quyền Row-Level Security (RLS) của từng vai trò (`web_user`, `app_service`) và tính bất biến của sổ ghi chuỗi băm SHA-256.

## 6. Kiểm thử & Tệp Đóng băng Đánh giá AI (`app/eval/`)

- Khi sửa hay dời bất kỳ tệp nào trong danh sách `FROZEN_FILES` của `app/eval/proposal.ts` (phần lớn nằm trong `app/server/builder/`, `app/server/ai/`, `app/server/workflow/`), bài kiểm thử `app/eval/__tests__/proposal.test.ts` sẽ nhắc cập nhật lại mã băm nguồn trong `app/eval/proposal-freeze.json`.
- Trước khi tạo commit hoặc mở Pull Request, luôn chạy:
  ```bash
  (cd app && npm test && npm run typecheck && npm run build)
  (cd hub && npm run typecheck)
  (cd website && npm run typecheck)
  ```

## 7. Tổ chức Thư mục

- **Gốc máy chủ:** `app/server/` chỉ giữ `index.ts` và `errors.ts` (nơi duy nhất cung cấp `HttpError`, xem mục 3); mọi mã khác nằm trong thư mục miền.
- **Màn hình theo miền:** Mỗi màn hình đặt trong `app/web/src/features/<miền>/`, dùng đúng tên miền phía máy chủ (ví dụ `features/requests/` ứng với `app/server/requests/`).
- **Tách thư mục con:** Miền nhỏ giữ cấu trúc phẳng; chỉ khi vượt khoảng 10 tệp mới tách thành `components/` và `model/` (như `features/canvas/`).
- **Mã dùng chung:** `app/web/src/core/` chỉ chứa những gì từ hai miền trở lên cùng dùng; không lập thư mục chứa tạp kiểu `shared/`.
- **Kiểm thử:** Tệp `*.test.ts`, tệp hỗ trợ và dữ liệu mẫu chỉ dùng cho kiểm thử đặt trong thư mục `__tests__/` ngay cạnh mã được kiểm thử (ví dụ `app/server/canvas/__tests__/fixtures/`).

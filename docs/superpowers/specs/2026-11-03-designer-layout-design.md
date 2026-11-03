<!-- SPDX-License-Identifier: Apache-2.0 -->
# Designer layout overhaul

Date: 2026-11-03. Owner request: "Cần sửa lại giao diện để trực quan hơn và dễ nhìn dễ quan sát hơn đặc biệt các bố cục, sửa liền".
No interactive brainstorming (the owner asked for an immediate fix); decisions below come from the main session clicking through the
designer on the clean deployment (`quan.tri`, 1366×768) on 2026-11-03.

## Problems seen

- P1. The side column says only "Điền xong các bước để xem sơ đồ" until the form has zero errors. Nothing but the tab badges says where the errors are.
- P2. Once the diagram shows, it is wider than the side column (one third of the grid). Nodes are clipped at the right edge, and the user scrolls inside a frame to find them.
- P3. The "Chạy thử" panel sits under every step's form, so each step is a long page. "Triển khai" and "Còn N lỗi" are at the very bottom, below the try panel.
- P4. Error badges go stale. They refresh only on a step change or when the name loses focus. Example: "Cần đúng một mục tiêu đề" stays after the item is filled in, until the user changes step.
- P5. The top is loose. "Về danh sách" sits alone on a right-aligned row, and "Gợi ý bằng trợ lý" sits alone on the next row.
- P6. In step 5, approval levels are identical cards. Their order and meaning (who approves, when the level runs) must be read from the controls.
- P7. In "Quản lý quy trình", the BPMN/DMN upload panel (for technical users) comes first. The list and "Tạo quy trình" come second.

## Design

- D1. **Toolbar.** One row at the top of the designer:
  - "← Về danh sách" on the left;
  - the assistant's opening button on the right (only where it shows today: creating a new process);
  - an open assistant panel takes the full width below the toolbar.
- D2. **Stepper states.** Each step tab shows its number in a circle. A step with errors keeps its red "N lỗi". A step with no errors shows a green "✓" (screen-reader text "không có lỗi"), but only once the server has answered at least one check for this form. Before that, no state is shown.
- D3. **Two columns from `lg` (1100px).**
  - The form column takes `3fr` and the side column `2fr`. The side column is sticky under the top bar and scrolls inside itself, so it stays in view while the form scrolls.
  - The side column has two tabs, "Sơ đồ" and "Chạy thử" (`role="tablist"`). "Sơ đồ" is the default.
  - The "Sơ đồ" tab lists the remaining errors when there are any: the heading "Còn N lỗi", then one line per error, "Bước k · <tên bước>: <message>". Each line is a button that opens that step.
  - The "Sơ đồ" tab shows the diagram whenever there is a graph, with the existing "Sơ đồ của lần hợp lệ gần nhất" note when it is old. With no graph and no errors yet, it says "Đang kiểm tra…".
  - The "Chạy thử" tab holds the existing try panel, unchanged inside.
  - Below `lg`, the side column stacks under the form, is not sticky, and is always visible. The old "Xem sơ đồ" toggle goes.
- D4. **Diagram fits its frame.** `FlowDiagram` gets a `fit` prop.
  - In fit mode the SVG scales down to the frame width and never scales up.
  - The designer shows a toggle, "Vừa khung" ↔ "Kích thước thật". Fit is on by default when the viewport is at least 1100px wide, off below.
  - Other users of `FlowDiagram` are unchanged.
- D5. **Sticky action bar.** The bar sits at the bottom of the form column (sticky `bottom-0`, canvas background, top border) and replaces the two rows it absorbs.
  - Left: "Bước trước", "Bước sau".
  - Right: a status, then "Triển khai" (primary, same enabling rule as today).
  - The status is one of: "Còn N lỗi" as a button that switches the side column to "Sơ đồ" and moves focus to the error list; "Chưa kiểm tra được với máy chủ."; "Sẵn sàng triển khai".
- D6. **Live check.** Besides a step change and the name losing focus, the form asks the server again 800 ms after the last edit (debounced). The timer is cancelled on leaving the screen and when the form is replaced wholesale. The race rules in `preview-state.js` stay as they are.
- D7. **Approval levels read as a sequence.** Each level card in step 5 starts with a header row:
  - a "Cấp N" badge;
  - one summary line saying who approves: "Người duyệt: <nhãn nhóm, nối bằng dấu phẩy>" for fixed groups, "Người duyệt: theo cột <nhãn cột>" for a marked column, "Chưa chọn người duyệt" when nothing is set.
  - The existing "Khi không tìm thấy" badge and text stay.
  - A small "↓" (`aria-hidden`) joins consecutive cards.
- D8. **Step 1 role lists.** The "Ai được gửi" and "Nhóm quản lý" checkbox lists flow in two columns from `md`.
- D9. **Quản lý quy trình order.**
  - The "Quy trình đã triển khai" panel, with "Tạo quy trình", comes first.
  - The upload panel follows inside a `<details>`, closed by default, summary "Tải tệp BPMN/DMN (dành cho người viết tệp)".
  - The `<details>` opens by itself whenever an upload message (refusal, error, lost spec) is showing.

## Non-goals

- No change to the spec wire format, the server, what each step asks, or the terms system.
- No new dependency.
- No redesign of other screens.

## Constraints

- Tokens and components from `docs/design/he-thong-giao-dien.md`. Update its component table for `UiFormSteps` (states) and `FlowDiagram` (`fit`).
- User-facing copy is Vietnamese. No school words (`shell.test.js` and `scripts/wording-guard.mjs` enforce this). Use `t()`/`T()` from `terms.js` where the surrounding code does.
- No horizontal page scroll at 390px wide. Keyboard and screen-reader access hold: tabs have `role="tab"` and `aria-selected`, and the error lines are real buttons.

# Phase 14 · Anybody can use it

Spec for the redesign after phases 7–13. Written from an audit of every screen on 2026-12-23: eight reviewers, one of them on the complete real stack. Tickets and audit notes are working files and stay out of the repository.

## Problem

Everything works on paper, and a person who sees the product for the first time still gets lost. The audit scored the areas between 16 and 23 out of 40. The same causes come back everywhere:

- Two homes with two frames. The first sentence many people read is "Bạn chưa có ứng dụng nào". Sending a request, the reason most people come, is a small text link.
- One thing has several names (Hộp việc, Công việc của tôi, Việc theo quy trình, Cần bổ sung), and one word means several things (Xác nhận, Hợp lệ, Gửi đề nghị).
- The weightiest action, a decision, is a drop-down at the bottom of the page followed by a neutral "Xác nhận", and nothing is said afterwards.
- Building a process asks a beginner to draw a graph. Two suggested fixes built a wrong process: "Duyệt" led to "Bị từ chối", and a refused request ended as approved.
- Registers read "1.200" as 1,2 and refuse dates the way people write them.
- Words of the machine reach the screen: SSO, EKG, niêm phong, liên thông, webhook, role codes.

## Goal

An office worker who has never seen PlacetFlow opens any screen, knows within five seconds what it is for and what to do next, does it, and is told what happened. No manual, no colleague beside them.

## Rules for every screen

1. One frame, one home. The page header is always the same: way back with the name of the place, title, one short line, one main action at the right.
2. One main action per screen, named by its verb. Only the button that sends says "Gửi". A decision button says the decision.
3. Say what needs attention. What is in order is one quiet line or closed.
4. Every action answers where the person is looking: verb, name of the thing, next step. A failure never looks like an empty list.
5. The person's own words and habits: 1.200.000, 15/03/2025, search without accents, paste from Excel. Never a code where a name exists.
6. Nothing floats over a control.
7. Technical detail is available behind "Chi tiết kỹ thuật", never first.
8. The phone is a first-class width for everybody except whoever builds processes.

## Decisions

**D44 · One frame.** The portal page goes. `#/` is **Trang chính** inside the workspace. The sidebar is flat and grouped: daily work, applications, Quản lý, Hệ thống. On a phone the four daily places stand in a bar at the bottom. Pages with an action bar of their own hide it.

**D45 · Trang chính.** Top to bottom: greeting and **Tạo đề nghị**; what needs me, each row saying what is asked and with one button; my latest requests; my applications as compact tiles. On a first visit: "Bạn muốn gửi gì?" with up to six choices. A list that did not load says so and offers Thử lại.

**D46 · The look.** The Cobalt blue, the logo and the two typefaces stay. Buttons and panels become flat: one 1 px border, 8 px controls, 12 px panels, no thick edge, no lift, no entrance animation. Body text is 15 px, nothing is below 12 px. Blue marks the main action, links and the current place only. The old look of the Canvas is retired; there is one theme.

**D47 · Components.** Buttons (primary, secondary, quiet, danger; also as links), icon button with a name, panel, row, table, state badge, count, underline tabs for parts of a page, filter chips with counts, segment for views, empty state with a next step, disclosure, page header, dialog, side sheet, action bar. Raw variants are replaced by these.

**D48 · Decisions are buttons.** The names come from the form of the process. One value is one button. Two or three are buttons in a fixed bar. More than three: the first two and "Quyết định khác". Each opens a small sheet with its own text box. Từ chối and Yêu cầu bổ sung need a reason, checked in the web and on the server. Afterwards the result is said by name, and the next task is offered.

**D49 · One page per request.** The sender sees the state in a sentence, what they sent, the steps, and one action that fits the state, with **Sửa và gửi lại** after a refusal. Whoever decided on a case may read it afterwards under the read rules of the step they did. The assistant's opinion never reaches the sender.

**D50 · Steps first, drawing second.** A process is built as a readable list of steps, edited in place. The drawing is a second view of the same draft. A new process starts joined: sender, approval, approved, refused. A check stops a process whose answer and end contradict each other.

**D51 · A process can be stopped.** "Ngừng nhận hồ sơ mới" keeps open cases running and can be undone. A draft can be deleted.

**D52 · Registers are read the Vietnamese way.** A dot before exactly three digits is a thousands separator, a comma is the decimal sign, dates are day, month, year; ISO stays accepted. Columns are matched by name. Each register and each row has an address. An owner can rename a register, add, rename and hide columns, correct a code, delete a row that no case uses, and retire the register.

**D53 · The assistant sits beside the page.** A labelled button in the top bar at every width. On wide screens a column that pushes the page, otherwise a sheet. No floating button.

**D54 · Front door.** A clean installation shows one screen: the organization, Đăng nhập, check a paper, take a number when there is a public service. The long landing page belongs to demo installations and the project site, and never shows an invented paper under the name of a real organization.

**D55 · Nobody waits for themself.** When the sender is the only person who could approve a step, it goes to the next level (Ban Giám đốc). Where there is no next level, sending says so before anything starts.

**D56 · A request can be withdrawn.** By its sender, as long as no person has completed a step of it. It ends as withdrawn, in words of its own, and stays in the history. A register row that only this request added goes with it.

**D57 · Without a model there is no talk of AI.** Results of rules are called results of rules. Nothing waits for a model that is switched off or does not answer. The decision log records only what the person was shown.

**D58 · Who does the check writes the next date.** A person whose group is responsible for a register row that is due writes its next check date ("Đã kiểm tra"), also when their group may only read the register. Nothing else becomes writable for them, and the history names them.

**D59 · A case says where it is.** Whoever may read a case sees which group holds it. A review that went up to one person names nobody except to the sender and the managers.

**D60 · Nobody is asked the same question twice.** When the head of a unit uploads a file for their own unit and accepts what it means, that is the confirmation: it is recorded in their name and no second task goes to them. Anybody else who uploads still waits for the head.

**D61 · A supplier is chosen by name.** Seven people who had never seen the product tried it on 2026-12-24 (D61 to D66 answer what stopped them). Nobody knows a tax code by heart. A field that looks up a supplier offers suppliers by name or number while the person types and stores the number. Only the name and the tax code are offered, only for sources that list suppliers, never for people. Who does not find theirs may send without it, says the name in words, and the approver is told that the supplier is not in the list.

**D62 · A process can tell a group that something was decided.** "Báo cho" belongs to a result of the process, not to a step: nobody gets work, nothing waits. The people of the group find the case under "Để bạn biết" on the home page until they mark it as read, for 30 days. They read what the sender filled in, except fields with a read rule, and the result. The administrator who sets it sees that sentence.

**D63 · A reminder arrives without chat.** Whoever may remind today still may. The reminder stands on the task itself, in the list and on the page ("Ban Giám đốc nhắc lúc 13:58"), and goes to chat as well where chat is on. Nothing is offered that cannot be done.

**D64 · The system administrator may change the name and the words of the organization,** as the directors may. They already give out every role, so this gives them no new power. The change is logged.

**D65 · Following is not reading.** Directors see where every request stands and who holds it. They open a request only as sender, approver or administrator of the process, as before. A line that does not open does not look like a link and says who can open it.

**D66 · The public check page shows no amount and no approver.** It says so, and says what to do when one must be sure: compare the PDF, or ask the unit that issued the paper.

**D67 · The owner of a unit's register decides who it is for.** Seven more people tried the repaired product on 2026-12-24 (D67 to D70 answer what still stopped them). The head may share a register with everybody in their own unit, to read or to edit, and have them reminded. They may let any other group of the organization read it. Editing never leaves the unit, and whoever leaves the unit loses the register at once. Where a request is judged, one line links the registers of the sender's unit that this approver may already open.

**D68 · A hand-over offers the right person for each request.** Heads of units come first, then the directors, then staff. The present holder stands beside each request, and one line says who is left out and why. The director who presses may take a request over themself, except one they sent. Nobody ever decides their own request.

**D69 · A request on a unit's budget gives its head no new right to read.** When it was handed past the head, the warning names who holds it and says that the head cannot open it.

**D70 · Whoever decided can read again why.** Their comment and the reason of an exceptional approval stand in the steps of the request for them, and in the decision record for those who may read that record. The paper prints the reason of an exception. The sender reads what they read before. A sealed record is never rewritten: new decisions also seal the rule that was overridden.

**D71 · Nobody approves against the rules without knowing it.** Found on the running system on 2026-12-24. The server refuses an approval of a request that failed its rules until the approver says why, as the page already asked. A step that may read only a part of the request is told that the rules failed, never the reason. Before, that person approved unknowingly, no paper came out, and the request returned to them without a word.

**D72 · Whoever keeps the budgets sees them together.** Nine more people tried the product on 2026-12-24 (D72 to D77 answer what still stopped them). The yearly budget by unit stands on the overview of everybody who may already read each of those budgets one by one, first of all the group that keeps the budget figures. Nobody reads a budget they could not read before. The sender is told that a request is above what is left of the unit's budget and therefore goes to the directors, never the amount.

**D73 · A reminder can come before the day.** Whoever switches reminders on chooses how early: on the day, or 7, 14 or 30 days before. A row is due from then on, and late only after its date.

**D74 · A register can be read by several groups.** The owner names as many groups as need it. Editing stays in the unit (D67).

**D75 · The page says who corrects.** Where the product cannot write into the software of a department, agreeing to a value settles nothing by itself: the button, the answer and the task that follows say who has to correct it, and where.

**D76 · Signing out ends at the front door.** The next person on the same computer starts at the first page, not at the last page of the one before. A link opened from outside still leads to its page after signing in.

**D77 · The short code of a paper is on the paper.** The slip prints the same short code that the list shows, and every search finds a paper by either code.

## Words

The organization can still rename its twelve terms; only the default of `hopViec` changes.

| Thing | Word | Replaces |
| --- | --- | --- |
| Home | Trang chính | Cổng, Cổng ứng dụng, Ứng dụng của bạn |
| Work waiting for me | Việc cần làm (`hopViec`) | Hộp việc, Cần bổ sung, Công việc của tôi, Việc theo quy trình |
| Start something | Tạo đề nghị | Danh mục quy trình, Gửi đề nghị (when it only opens the form) |
| What I sent | Đề nghị của tôi | Theo dõi hồ sơ |
| The same thing for whoever processes it | hồ sơ (`hoSo`) | |
| Papers issued | Văn bản đã cấp | Văn bản |
| Running cases | Theo dõi tiến độ | Vận hành, Hồ sơ đang chạy |
| Why things come back | Lý do hay bị trả lại | Vướng mắc, Bài học |
| Put a process into use | Đưa vào sử dụng, bản đang dùng | Triển khai, Xuất bản, Phát hành |
| Editor views | Các bước, Sơ đồ, Giao diện | Khung vẽ, Quy trình |
| Rule | quy tắc | luật, bảng luật |
| Branch | Chia trường hợp | Rẽ nhánh, Cổng |
| Organization data | Dữ liệu tổ chức (heads of office: Dữ liệu của phòng) | Đồ thị tổ chức, EKG, Bản sao số, Liên thông dữ liệu |
| Decision log | Nhật ký quyết định | Hộp đen quyết định |
| Extensions | Tiện ích mở rộng | Plugin |
| Shared templates | Kho mẫu | Hub |
| Passkey | Xác nhận bằng vân tay hoặc khuôn mặt | Passkey của tôi |
| Assistant's opinion | Không thấy vấn đề, Cần xem kỹ, Không đủ điều kiện, Chưa có nhận xét | Hợp lệ, Cần lưu ý, AI không khả dụng |
| Paper | Còn hiệu lực, Hết hạn, Đã thu hồi | Hợp lệ |
| The reader | bạn | anh/chị |

Verbs: Duyệt, Từ chối, Yêu cầu bổ sung · Xử lý opens a waiting item, Xem opens anything else · Lưu and Hủy in a form, Đóng when nothing was typed · Xóa is for ever, Gỡ takes out of a list · Sao chép · Thử lại after an error.

An old name stays findable in quick search. Old addresses keep working.

## Tests

- Behaviour at the highest seam there is: routes for the server, mounted screens and the browser proofs for the web. A bug gets a test that failed before the fix.
- Proofs choose elements by visible words, so a rename and its proofs change together.
- The end check is a person's check: testers who know nothing of the code get tasks in plain Vietnamese on the real stack and use only what the screen offers. Every place where they stop is a defect.

## Out of scope

- Drawing on a phone.
- New kinds of data source, new AI features.

## Progress

Kept in [PROGRESS.md](PROGRESS.md) when the phase ends.

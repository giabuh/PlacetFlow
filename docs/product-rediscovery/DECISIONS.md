# Nhật ký quyết định · cập nhật 21-12-2026

## D00 · CONFIRMED · Phạm vi

Theo yêu cầu gốc mục 22, chọn hệ thống vận hành doanh nghiệp mã nguồn mở, bắt đầu bằng quy trình, tùy chỉnh sâu dần. Chỉ làm công cụ duyệt hoặc chỉ dựng bảng đều không đủ bao quát. Đánh đổi là phải kiểm chứng trải nghiệm dễ học cùng khả năng mở rộng. Chi phối D01–D04. Chưa cho phép triển khai.

## D01 · CONFIRMED · Người thiết kế đầu tiên

OPEN → CONFIRMED ngày 20-12-2026. Người sáng lập trả lời “Đồng ý, ưu tiên trưởng vận hành tự thiết kế”. Chọn B trong [so sánh A/B/C](01_FIRST_DECISION.md). Ghi danh lần hai buộc kiểm tra phối hợp giữa người giữ dữ liệu, kế toán và giáo vụ. Cần thêm hướng dẫn về quyền và nhận diện người cũ. A và C vẫn là nhóm nghiên cứu tiếp theo. Ảnh hưởng D02 và cách tuyển người thử. Đây là quyết định thử nghiệm, chưa phải bằng chứng nhu cầu.

## D02 · CONFIRMED · Nơi quản lý sổ học viên trong bài thử

OPEN → CONFIRMED ngày 20-12-2026. Người sáng lập trả lời “Đồng ý, thử sổ học viên do PlacetFlow quản lý”. Sau khi nhập và đối chiếu Excel, trung tâm dùng PlacetFlow làm sổ chính cho học viên. So với kết nối sổ ngoài phải chờ xác nhận và lưu phiếu rời khó nối lịch sử, lựa chọn này kiểm chứng khả năng tạo ứng dụng trực tiếp. Đổi lại phải xử lý trùng, quyền sửa, xuất và phục hồi. Bằng chứng đối chiếu ở [bản thử ban đầu](prototype/ghi-danh-v1.html) và [kiểm tra mã](03_CURRENT_SYSTEM_AUDIT.md). Phụ thuộc D01, tác động D03. Chưa quyết định thay thế hệ thống kế toán hay nhập dữ liệu thật.

## D03 · CONFIRMED · Quyền đưa ứng dụng vào sử dụng · 20-12-2026

OPEN → CONFIRMED ngày 20-12-2026. Người sáng lập chọn B cho D03. Người thiết kế tự xuất bản trong phạm vi được giao. Mở rộng quyền cần người có thẩm quyền xác nhận. Quyết định này áp dụng cho bài thử, không chốt chiến lược mã nguồn D04. Một người hiểu luồng không nhất thiết được phép chia sẻ dữ liệu học phí.

~~~mermaid
flowchart LR
    T[Trưởng vận hành tạo nháp] --> X[Thử theo vai với dữ liệu mẫu]
    X --> C{Khi xuất bản}
    C --> A[A · Tự mở toàn bộ]
    C --> B[B · Trong phạm vi được giao]
    B --> L[Đổi nhãn, bố cục trong phạm vi → tự xuất bản]
    B --> H[Thêm người xem học phí → chủ dữ liệu duyệt]
    C --> D[C · Mọi lần đều qua quản trị]
~~~

| Lựa chọn | Ví dụ, lợi ích và hệ quả |
|---|---|
| A · Người thiết kế tự xuất bản mọi thay đổi trong đơn vị | Một người dựng xong là chạy được. Phù hợp nếu có thẩm quyền với toàn bộ dữ liệu. Rủi ro vô tình cho giáo vụ xem chi tiết thu tiền, khó kiểm soát khi nhiều chi nhánh. Vẫn phải xác thực và ghi lịch sử. |
| B · Tự xuất bản trong phạm vi được ủy quyền | Đổi thứ tự cột tự làm, mở thêm trường nhạy cảm hoặc phát sinh lệnh thu phải được người có quyền xác nhận. Giữ khả năng tự phục vụ nhưng cần so sánh quyền trước và sau, chỉ rõ ai duyệt và có cơ chế thay thế khi vắng mặt. |
| C · Mọi phiên bản đều cần người khác duyệt | Kiểm soát tập trung, dễ giải thích. Ngay cả sửa nhãn cũng phải chờ. Cần hàng đợi duyệt, theo dõi thời gian chờ và phân biệt tác giả với người phát hành. |

Chi tiết đề xuất để kiểm chứng tiếp. Nếu trung tâm chưa phân vai, người sở hữu sổ phải xác nhận phạm vi lần đầu. Chưa rõ thay đổi có mở rộng quyền thì giữ nháp. Không ép đơn vị nhỏ lập phòng IT. Căn cứ là sự khác biệt giữa quyền quản trị quy trình và quyền trên mỗi trường trong [kiểm tra mã](03_CURRENT_SYSTEM_AUDIT.md), [đối chiếu Frappe và Power Apps](04_RESEARCH.md). Cần kiểm chứng mức chấp nhận chờ duyệt với người thật. Ảnh hưởng màn xem trước, nhật ký, quy tắc xuất bản và D04.

## D04 · REVISED AND CONFIRMED · Upgrade PlacetFlow in place · 2026-12-21

The owner explicitly chose to evolve the existing PlacetFlow project. Extend the current application, database migrations and Hub in this repository. Replace individual components or dependent pages as needed within that application. A parallel product or independent replacement core is out of scope. D05 remains an experiment. It does not require a production frontend migration.

### Superseded research direction · 2026-12-20

Đề xuất ban đầu khi chưa rõ tình trạng sử dụng. Chưa chọn A–E. Đề xuất thử B của D04 trước bằng một phần mới độc lập kết nối với mã hiện tại. Chuyển sang thử D nếu thay đổi quyền và dữ liệu buộc phải sửa nhiều thành phần cho từng nghiệp vụ. Xem [ma trận, giả định và phép thử](20_OPTIONS.md). Chênh 0,02 giữa B và D nhỏ hơn tác động của một bậc chấm ở bất kỳ tiêu chí nào. Không dùng thứ hạng làm quyết định. D04 phụ thuộc D03, bằng chứng sử dụng và phép thử chuyển đổi, ảnh hưởng toàn bộ đặc tả kỹ thuật sau này.

**Cập nhật 20-12-2026 · Bối cảnh CONFIRMED, D04 OPEN.** Người sáng lập chọn A cho câu hỏi về sử dụng thực tế. PlacetFlow phục vụ nghiên cứu và OLP, chưa có khách hàng vận hành thực tế. Không phải lựa chọn A trong ma trận mã nguồn. Sau khi bỏ trọng số di chuyển dữ liệu khách hàng cũ, đề xuất ưu tiên nghiên cứu D với B làm đối chứng. Xem [độ nhạy của kết quả](20_OPTIONS.md). Chưa có quyết định viết lại, xóa mã hoặc triển khai.

**OPEN → CONFIRMED ngày 20-12-2026.** Người sáng lập chọn A trong câu hỏi về ưu tiên nghiên cứu, tương ứng phương án D trong ma trận. Ưu tiên codebase mới, tái sử dụng chọn lọc. Giữ B làm đối chứng. Chưa có khách hàng cần chuyển dữ liệu từ bản OLP. Lợi ích là thử mô hình sổ độc lập, chi phí là dựng lại phần UI và kiểm tra cách nối mã cũ. Không cho phép triển khai production ở bước này.

## D05 · CONFIRMED về phạm vi, PROPOSED cho production · 20-12-2026

Người sáng lập yêu cầu frontend theo hướng Next.js hoặc React, giao lựa chọn backend. Chọn React, TypeScript, Vite và React Router cho ứng dụng vận hành. Chọn Fastify, Node.js, TypeScript và PostgreSQL để thử. So sánh với Next.js và NestJS, lý do, điều kiện xem lại và kết quả thử tại [lựa chọn công nghệ](21_STACK.md). Ảnh hưởng khung vẽ, cách phân phối, quyền xuất bản D03 và tái sử dụng D04. Quyết định engine vẫn mở.

## D06 · CONFIRMED · Hai cách tạo quy trình · 20-12-2026

OPEN → CONFIRMED. Người sáng lập chọn A và B theo trải nghiệm hiện có. [Bản thử cập nhật](prototype/bat-dau.html) đặt **1. Tự xây dựng** trước **2. Mô tả cho AI**. Cả hai dẫn đến cùng trình chỉnh sửa và chạy thử. Đề xuất dùng mẫu làm mặc định đã được thay thế. Chưa quyết định vị trí thư viện mẫu hay nhập gói bên ngoài luồng này.

Căn cứ tham khảo trong dev là app/web/src/features/canvas/components/StartCard.vue:35–44 và CanvasAssistant.vue:115–121. Thiết kế cho phép người dùng tự làm khi AI không khả dụng. Với AI, người dùng phải kiểm tra bước và vai trò, tự quyết định áp dụng. Việc xuất bản vẫn theo D03. Ảnh hưởng D05 ở cách dùng chung mô hình bản nháp giữa hai đường vào.

Giới hạn của bản thử mới là chỉ có ba bước ghi danh, nhận diện từ khóa bằng JavaScript cục bộ, không gọi AI thật. Các bản nháp riêng theo cách tạo chỉ tồn tại trong trang. Đã thử Chrome 1280, 390 và 320 px, kéo thả và nút đổi thứ tự, sửa đề xuất, hủy thay đổi, chuyển cách tạo không mất bản nháp trong trang và chạy thử có hoặc thiếu bước kế toán.

### Lịch sử trước khi chốt D06

D01 chọn trưởng vận hành. Người này phải thiết kế được luồng trước khi hiểu công cụ. [Bản thử ba cách bắt đầu](prototype/bat-dau-v1.html) đưa cùng một yêu cầu cho cả ba phương án. Lan có sẵn mã HV-017, kế toán phải xác nhận học phí trước khi giáo vụ xếp A2. D06 chỉ xét đường vào đầu tiên. Cả ba đều tạo ra quy trình có thể xem, sửa và thử trước khi xuất bản theo D03.

| Cách | Lợi ích | Đánh đổi và ảnh hưởng lâu dài |
|---|---|---|
| A · Tự dựng | Thấy từng bước và kiểm soát thứ tự | Bắt đầu trống, cần hướng dẫn và kiểm tra thiếu bước. Hợp khi luồng khác mẫu nhiều. |
| B · Mô tả | Dùng cách nói của người vận hành | Có thể hiểu sai điều kiện. Phải cho xem lại bản nháp. Nếu bổ sung AI cần kiểm soát dữ liệu, chi phí và phương án ngoại tuyến. |
| C · Dùng mẫu | Có ngay ví dụ cụ thể để thử và sửa | Có thể giữ nhầm giả định của mẫu. Cần quản lý phiên bản và không ghi đè chỉnh sửa. |

**Đề xuất thử C** với mẫu quy trình theo công việc như “Ghi danh”, không yêu cầu chọn gói toàn ngành. Cho phép mở A hoặc B ngay. Mẫu không cấp quyền thật. Mọi đường vào dùng chung cách kiểm tra quy trình. Chưa có phê duyệt cho D06.

**Giới hạn.** Mô tả dùng từ khóa theo thứ tự văn bản, có chặn một số cách diễn đạt mơ hồ. Chưa phân tích được điều kiện tùy ý. Các vai, màn hình và dữ liệu đều mô phỏng. Chỉ A hỗ trợ khởi đầu trống trực tiếp. Thử C với mẫu thiếu bước, sửa bằng cách thêm xác nhận học phí rồi đưa lên trước xếp lớp. So sánh đếm thao tác thiết kế trong từng cách, không đo thời gian gõ hoặc công sức đọc. Mẫu phù hợp được chuẩn bị sẵn có lợi thế. Không dùng số lần bấm làm bằng chứng lựa chọn cuối cùng.

**Kiểm tra.** Chrome ở 1280, 390, 320 px, cả ba cách hoàn tất lượt A2, đổi thứ tự bằng kéo thả và nút, xử lý câu phủ định mẫu, chạy thiếu xác nhận rồi sửa và thử lại, xem kết quả và làm lại. Chưa thử với trưởng vận hành thực tế. Khi quan sát người dùng, luân phiên thứ tự A/B/C, đo thời gian tới lượt đúng đầu tiên, số lần trợ giúp và khả năng phát hiện mẫu sai. Kiểm tra lại bằng tình huống nghiệm thu phần mềm để tránh tối ưu riêng cho đào tạo.

## D07 · CONFIRMED in part · Cách chỉnh từng bước trên sơ đồ · 21-12-2026

Người sáng lập muốn nhìn thấy giao diện gần sản phẩm hơn, đánh giá cao thao tác trên khung vẽ cũ và thấy phần cấu hình khó dùng. Phản hồi này mở lại câu hỏi chi phí tái sử dụng trong D04. Chưa xác nhận thay đổi chiến lược hoặc triển khai.

**Lựa chọn đang xét.** Giữ nguyên cửa sổ thiết lập cho mọi chỉnh sửa, giữ thao tác vẽ rồi đưa cấu hình thông dụng lên bảng cạnh sơ đồ, hoặc thiết kế lại cả khung vẽ. Đề xuất phương án thứ hai. Một lần chọn bước cho phép sửa trực tiếp người làm, dữ liệu và đường đi. Nâng cao mở cấu hình chi tiết khi cần. Dùng một bản nháp và lịch sử chung để tránh hai chế độ cho ra hai kết quả.

**Bằng chứng và đánh đổi.** [Bản thử](prototype/studio.html) nối được hai chiều, bao gồm thay đổi nhánh từ giao diện Vue và hoàn tác trong React. [Kết quả, mã và phương án thay thế](22_BUILDER_REVIEW.md) cho thấy có thể bảo toàn một phần thao tác. Chưa đo thời gian học, công bảo trì hai framework hoặc khả năng xử lý nghiệp vụ thật. D05 vẫn dùng React cho thử nghiệm. D06 giữ hai đường vào. D03 cần thử lại trên máy chủ. Chưa có quyết định dùng cả hai framework trong sản phẩm hoặc thay khung bằng React.

**Update, 2026-12-21.** Keep drag-and-drop workflow authoring and visual connections. Redesign configuration for ease of use. The choice between retaining and replacing the canvas implementation remains open. See the [editor review](24_LOW_CODE_STUDIO.md).

## D08 · CONFIRMED · Authoring and access · 2026-12-21

Only administrators design and change company workflows and their pages. Employees use published workflows according to their permissions. This narrows D01 and D03 for the company scenario. An operations lead can design only when granted administrative authority. The earlier operations-lead prototype remains a usability example. Delegation within the administration team and the approval path for expanding access still need definition.

## D09 · CONFIRMED · Workflow-driven pages · 2026-12-21

Generate usable default pages during workflow design. Let administrators customize them while building the workflow. Keep compatible customizations across workflow edits, preview affected pages and require resolution of conflicts before publication. Preserve compatibility for existing runs. See [ADR 0016](../adr/0016-workflow-pages.md).

## D10 · CONFIRMED · Community development · 2026-12-21

Support visual composition, developer-authored components and fully custom frontends through an API. Hub supports three independently shareable resources — node types, UI components and workflow packages. Packages include workflow logic, page definitions, data definitions, permission templates, dependencies and sample data. Credentials, real records and local grants stay with the organization. The authoring language, code execution boundary, installation policy and delivery sequence remain open.

## D11 · CONFIRMED · Shared pages and business records · 2026-12-21

A workflow can use several pages. A page can display data and offer actions from multiple workflows. Internal records live independently of individual runs. Support external databases, APIs, spreadsheets and ERP connections as well. Start with the internal record model. Physical storage is [under evaluation](25_EXISTING_DATA.md).

## D12 · CONFIRMED · Triggers and reusable workflows · 2026-12-21

Support form submissions, buttons, schedules, webhooks, data events, workflow events, API calls and plugin triggers. Workflows can invoke other workflows with explicit inputs and results, wait for completion or run work in parallel. Delivery guarantees, version selection, failure handling and initial rollout order remain open.

## D13 · CONFIRMED · Code and themes · 2026-12-21

Support plugin development, expressions and styling, plus an isolated in-Studio editor for logic and components. Support organization-wide themes, branding, navigation and role-specific menus on published interfaces. Themes join nodes, UI components and workflow packages as the fourth community resource. Keep the administration Studio consistent. These are product targets. The right to execute code or install an extension still requires a decision.

## D14 · CONFIRMED · Data-first and workflow-first authoring · 2026-12-21

Administrators can start with a spreadsheet-style register or define and reuse fields while building a workflow. Support relationships, views, imports and editing within granted permissions. A team can focus on data entry alone. Whether a routine edit creates a workflow run remains open.

## D15 · CONFIRMED · Automation and writes · 2026-12-21

Support human, automated and mixed workflows. A schedule can initiate work without an interactive page or approval. Administrators configure allowed writes and any required confirmations before company publication. Community authors can share reusable nodes and complete scheduled workflows. The packaging of a standalone register remains open.

## D16 · CONFIRMED · Upgrade semantics · 2026-12-21

Existing runs continue on their original release by default. Administrators can preview and migrate compatible runs explicitly. A rollback selects the version for new runs. Hub consumers can track upstream changes, preserve local customizations, resolve conflicts before applying updates and detach a local copy. See [ADR 0017](../adr/0017-workflow-upgrades.md).

## D17 · CONFIRMED · Applications and Hub distribution · 2026-12-21

Group registers, pages, workflows, automations and permissions into applications. Allow explicitly authorized sharing and calls across applications. A simple register or workflow can start in an automatically created application. Hub can distribute complete applications, individual workflows, automations, data templates, nodes, UI components and themes. The catalog labels do not require seven separate installation formats.

## D18 · CONFIRMED · Direct edits and governed actions · 2026-12-21

Administrators configure field and action rules before publication. Employees can make permitted direct edits. Protected changes must follow the selected workflow, including when requested via an import or API. A direct edit may also trigger follow-up automation.

## D19 · CONFIRMED · Multiple triggers and workflow nodes · 2026-12-21

Several triggers can start the same workflow. Each trigger defines its access rules and input mapping. Authors can expose a workflow with declared inputs and outputs as a reusable node and share it on Hub. A community author can therefore build a node visually.

## D20 · CONFIRMED · Assisted installation into drafts · 2026-12-21

Resolve dependencies before installation. Show requested permissions, versions, conflicts and required local configuration for administrator confirmation. Install the selected resources into a draft. Schedules and external connections remain inactive until local publication and authorization. See the [engine review](27_ENGINE_REVIEW.md) for deployment constraints.

## D21 · CONFIRMED · Workflow definition and execution · 2026-12-21

Keep Flowable as the selected executor. Choose Q25 B, with versioned JSON as the editable source and generated BPMN/DMN for execution. This supersedes the first experiment suggested in the engine review. See [ADR 0018](../adr/0018-json-workflow-source.md). Revisit a custom engine only on evidence of a material unsupported requirement.

## D22 · CONFIRMED · Common node contract · 2026-12-21

Built-in nodes, plugin nodes and workflow nodes share a contract covering identity, version, inputs, outputs, settings, editor metadata, permissions, dependencies and error behavior. Execution and trust boundaries vary by implementation. Default configuration screens derive from the contract.

## D23 · DELEGATED · Compatibility scope · 2026-12-21

Existing demo data does not require migration. Retain useful fixtures and existing import capabilities where inexpensive. Avoid a permanent dual authoring system. Explain unsupported imports without discarding fields silently. This decision does not authorize deleting data. D16 applies to future published runs.

## D24 · CONFIRMED · Application technology boundaries · 2026-12-21

Q26 C keeps Vue as the primary frontend. Limit the React experiment to Page Builder and expand only with demonstrated benefits. Q28 A keeps the business backend as a modular Fastify monolith with existing external services. See [ADR 0019](../adr/0019-application-boundaries.md) and the [architecture review](28_ARCHITECTURE_CHOICES.md). This supersedes D05 as a guide to production technology. D05 remains the historical prototype choice.

## D25 · CONFIRMED · Plugin packaging and data binding · 2026-12-21

Q30–Q31 allow one plugin to provide one or many node types, including actions and triggers. Input mapping supports drag-and-drop, a searchable picker, formulas and advanced code in an isolated environment. Keep the visual path sufficient for routine mappings. See the [node contract discussion](29_NODE_CONTRACT.md).

## D26 · CONFIRMED · Collection processing and shared connections · 2026-12-21

Q32–Q33 cover loops, filtering, sorting, merging, grouping, aggregation, transformation, splitting, delays and parallel paths. Apply resource limits and retain per-item outcomes. Administrators manage reusable connections centrally and grant access to them. Packages reference connection requirements. Credentials stay local.

## D27 · CONFIRMED · Failure behavior and testing · 2026-12-21

Q34–Q35 allow per-node policies for stopping, retrying, skipping, routing to another branch, requesting human intervention or invoking a recovery workflow. Prevent duplicate effects on retries. Default to simulation with sample data. Support inspection and replay of individual steps, continuation from a selected step and authorized integration testing with separate test connections. Confirmation of a test does not grant production access.

## D28 · CONFIRMED · Page creation and layout · 2026-12-21

Q36–Q38 and Q42 establish one Page Builder for human steps and independent application pages. Automatically generate views only where interaction is needed. A step can use a standalone page, dialog or embedded panel. A dashboard can combine several workflows. Start with reusable blocks and responsive layouts, and expose advanced styling and device-specific overrides on demand. Cover desktop, tablet, phone and kiosk.

## D29 · CONFIRMED · Audience, access and events · 2026-12-21

Q39–Q41 allow shared layouts with conditional sections and distinct layouts per audience. Support public pages, shared links, passwords, one-time verification codes, customer accounts, internal login, role restrictions and expiring links. Rollout order remains open. The Page Builder handles interaction events and presentation. Workflows own business actions. The server enforces access to records, fields and actions independently of the layout.

## D30 · CONFIRMED · Impact review before publication · 2026-12-21

Q43 extends D09. Identify automatically updated references, preserved customizations, warnings and blocking conflicts. Each finding opens its affected component. Block publication for unresolved functional or access conflicts. Keep the published version usable while the draft is repaired. See [page scenarios](30_WORKFLOW_PAGES.md).

## D31 · CONFIRMED · Canvas interaction · 2026-12-21

Q44–Q46 confirm optional guidance on the canvas. Support dragging from the library, inserting with a plus button, releasing a connection on empty space to pick a step, and keyboard search. Preview insertion and flag unresolved outcomes. Zoom controls the level of detail from compact icons to summary cards to important settings. Allow a fixed display preference.

## D32 · CONFIRMED · One draft across editing modes · 2026-12-21

Q47–Q50 keep common settings in a contextual sidebar and open a larger editor for layouts, complex mappings and code. Advanced options expand within one editor. Support grouping, collapsing, annotations, colors, cross-workflow copy, automatic layout and conversion of eligible groups to sub-workflows or reusable nodes. Authorized administrators can edit workflow JSON. Validate schema, references, dependencies and permissions, preview changes and support undo. Preserve the last valid draft when JSON is invalid. See the [administrator journey](31_ADMIN_JOURNEY.md).

## D33 · CONFIRMED · Selective publication · 2026-12-21

Q51 C allows drafts per application resource and coordinated releases. One publish action proposes the minimum compatible set and explains required additions. Leave unrelated drafts untouched. See [ADR 0020](../adr/0020-selective-publication.md).

## D34 · CONFIRMED · Delivery sequence and business cases · 2026-12-21

Q52–Q53 replace the standalone prototype phase with incremental work in the existing application. A sketch can explain a difficult interaction when useful. Split each phase into small verifiable tasks. Enrollment is the primary case. Equipment management and scheduled inspection reminders check that the design generalizes beyond approval and intake.

## D35 · CONFIRMED · Hub and employee experience · 2026-12-21

Q54 B starts the package contract and basic sharing and installation with the first release. Q55 combines B and C in stages. Preserve the visual identity, improve the Studio and dependent employee screens early, then extend the redesign across navigation, dashboards, administration and Hub. Give particular attention to finding a task, reading its context and filling the correct fields.

## D36 · CONFIRMED · Optional AI throughout Studio · 2026-12-21

Q56 B extends assistance across workflow creation, registers, pages, mappings, formulas, diagnostics and explaining community resources. Show proposed edits before applying them. Keep manual creation, testing, publication and operation available with AI disabled. See the [product specification](PRODUCT_SPEC.md), [architecture specification](ARCHITECTURE_SPEC.md) and [implementation plan](IMPLEMENTATION_PLAN.md).

## D37 · DELEGATED · One application model · 2026-12-22

The owner asked for a low-code core without enrollment logic. A deployed definition carries its own presentation (giaoDien) and field rules (taskFields), and the employee application reads only those. The release store in studio_app keeps drafts, selective publication and rollback for any graph. Enrollment becomes a template. Releases published by the earlier enrollment Studio stay readable through a single adapter. The alternative was to generalize the enrollment manifest in place, which would have kept fixed step and field names in every layer. No table is dropped.

## D38 · DELEGATED · Pages are overrides · 2026-12-22

Store only the pages an administrator changed, by stable step and field ID. Generate the rest from the workflow every time. New fields appear by default and hiding one is explicit. A missing step or field blocks publication under D30, with a repair that keeps unrelated edits.

## D39 · DELEGATED · Layout never grants access · 2026-12-22

Page audiences, conditions and hidden blocks organize a page. Step read rules, group membership and case ownership decide access, on the server, before anything is sent.

## D40 · DELEGATED · Page Builder in Vue · 2026-12-22

The Phase 3B measurement showed no benefit from React that would justify a second framework. This closes the experiment D24 allowed.

## D41 · DELEGATED · Packages carry group slots · 2026-12-22

Package format 3 names the groups a solution needs. Local role codes, register identifiers and records never travel. The installing administrator maps each slot. Formats 1 and 2 remain readable.

## D42 · DELEGATED · A date is a string the definition marks · 2026-12-23

A date field stores `YYYY-MM-DD`. Its form property stays `type="string"` and its ID is listed in the `dateFields` data object, so the engine converts nothing and deployed definitions stay valid. It is kept apart from `deviceFields` because device rules (black box, no AI, no plugin, never printed) must not apply to it.
The server turns the mark into the form type `date` once, when it reads a form, and refuses a day that does not exist. The alternative was the engine's own date type, which would have changed variable types for rules, packages and every reader.

## D43 · DELEGATED · An audience never takes away an action · 2026-12-23

The audience of a page decides who gets the customized page. It never takes away an action. Whoever may start a case, handles a step or may open the application, and is outside the audience, gets the generated page in its place. This follows from D39: layout neither grants nor removes rights. Pages the administrator added stay hidden from everyone outside their audience. The alternative was to refuse such a release, which would have left dead ends in the ones already published.

---
version: 1
slug: "app-web-src-features-canvas-studiopanel-vue"
primary_target: "app/web/src/features/canvas/StudioPanel.vue"
related_targets: ["app/web/src/features/canvas/Canvas.vue","app/web/src/features/requests/Enrollment.vue"]
---

# Canvas and enrollment
Mode: Operate. Administrators shape an employee task inside Canvas. Employees enroll a returning student and complete the published step.

## Direction contract

THESIS: Make the link from editing a step to doing the work visible. Preserve the identity and ordering of the fields across publication.
OWN-WORLD: Existing PlacetFlow Canvas controls, restrained blue, compact type, white working surfaces and established modal behavior.
STORY: Open the enrollment template, bind local groups and the register, edit section titles and field order, publish, then complete the corresponding employee task.
FIRST VIEWPORT: The administrator sees the application name and draft controls. Employees see the record identity, contextual heading and the first field on phones and desktop.
FORM: seed: none (pinned). Keep the existing Canvas and employee views (pinned). “phát triển và thay đổi trên dự án hiện tại nha không làm cái mới”.
FINISH: Review both roles, including the published form on a phone. Preserve incumbent design documentation.

## Phase 2B · Impact review

THESIS: Show who will see a changed label before the administrator publishes. Distinguish automatic updates, preserved labels and blocking findings.
OWN-WORLD: Existing Studio tabs, shared dialog, compact rows and blue actions. The employee keeps the existing task entry form.
STORY: Change a shared label, set a local caption, inspect the effects, jump to the affected control and fix a missing connection. Saving a draft remains the safe default. Publication is explicit.
FIRST VIEWPORT: Preserve the existing Studio window in Canvas. The comparison with the active release and the publication decision come before the affected page and assigned group rows. Blockers come first. Keep the primary save-draft action in the lower right. The employee form opens with the active phone label.
FORM: seed: none (pinned). The existing Studio and the pre-publication review order follow the user's “trong quy trình hết trước khi mà xuất bản cho công ty sử dụng” (Q15) and “quy trình giao diện có sẵn thay đổi nó là được không cần prototype” (Q52). The confirmed review requirement in docs/product-rediscovery/DECISIONS.md D30 (Q43) is “Identify automatically updated references, preserved customizations, warnings and blocking conflicts. Each finding opens its affected component.” PRODUCT_SPEC.md P08 specifies the initial report content, “Show affected pages and roles, preserved edits, warnings and blocking conflicts.” The incumbent layout is documented in docs/product-rediscovery/proof/placement/studio.png.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Phase 2B · Release selection

THESIS: A designer can ship a small phone layout correction even while a larger workflow edit is unfinished.
OWN-WORLD: Existing Studio dialog, blue links, compact labels, thin dividers and shared controls.
STORY: Set the first mobile item, check the proposed scope against the active version and publish. Inspect versions, resume an interrupted publication or confirm an earlier version for new enrollments.
FIRST VIEWPORT: Keep the workflow title and tabs. Show the active release and access to version history together. Keep scope and review adjacent. On the history view lead with any interrupted work and show which version applies to new enrollments.
FORM: seed: none (pinned). Q15 “trong quy trình hết trước khi mà xuất bản cho công ty sử dụng” and Q52 “quy trình giao diện có sẵn thay đổi nó là được không cần prototype” pin the existing editor. See docs/product-rediscovery/proof/impact/report.png. D33 (Q51) “One publish action proposes the minimum compatible set and explains required additions. Leave unrelated drafts untouched.” See ADR 0020.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Phase 3B · Placement layout

THESIS: Place an instruction where staff need it, then verify the field order on each device.
OWN-WORLD: Retain the existing Canvas dialog, compact form and shared themes. No global design edits.
STORY: Pick a section and a note, adjust spacing and columns, reorder fields directly or by keyboard, then review and publish.
FIRST VIEWPORT: In the layout settings, keep the preview beside the current controls. Name the selected device and distinguish the common order from the mobile override.
FORM: seed: none (pinned). Q52 retains the editor, Q15 puts design before publication. Item 3.05 limits React to a measured experiment.
FINISH: Check a desktop layout and phone preview, note placement, drag and keyboard ordering, administrator publication, validation and old tasks.

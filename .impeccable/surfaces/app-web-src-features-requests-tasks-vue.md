---
version: 1
slug: "app-web-src-features-requests-tasks-vue"
primary_target: "app/web/src/features/requests/Tasks.vue"
related_targets: ["app/web/src/features/requests/TaskDetail.vue","app/web/src/features/requests/Fields.vue","app/web/src/features/requests/NewRequest.vue"]
---

# Employee inbox and task completion
Mode: Operate. Extend the existing employee screens in Vue. Keep the organization vocabulary and task-specific permissions.

## Direction contract

THESIS: Let an employee identify the next action and the relevant case together. Keep optional review diagnostics out of the way of data entry.

OWN-WORLD: Retain PlacetFlow blue, white working surfaces, crisp cool separators, dark text, existing Vietnamese typography and compact controls.

STORY: Find a task by step or record, open it, read the case, complete permitted fields and return to the filtered queue.

FIRST VIEWPORT: Within the existing shell, show the queue title, search, filter disclosure and first action. Each row pairs the step with the case and a visible action. Stack metadata on phones. Use #viec-list and its first .task-open.

FORM: Existing inbox and form composition, seed: none (pinned). “hiên tại các giao diện các trang cũ như việc của tôi xem và điền á chưa được tốt lắm và có thể không mở rộng như đã bàn” and “không cần prototype”.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

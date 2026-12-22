---
version: 1
slug: "app-web-src-features-canvas-components-canvasboard-vue"
primary_target: "app/web/src/features/canvas/components/CanvasBoard.vue"
related_targets: ["app/web/src/features/canvas/components/JsonEditor.vue","app/web/src/features/canvas/forms/PluginPanel.vue","app/web/src/features/canvas/Canvas.vue"]
---

# Canvas authoring
Mode: Operate. Administrators edit the workflow inside the existing desktop Canvas.

## Direction contract

THESIS: Show which outcome will continue an existing route before changing it. Keep configuration, missing connections and the exact JSON edit visible where the decision happens.
OWN-WORLD: Preserve PlacetFlow’s edit toolbar, palette, graph, inspector and shared dialogs with existing type, spacing and color tokens.
STORY: Insert an operation between steps, choose its continuation, see the unconnected outcome and required fields, check a JSON rename and undo it in one step.
FIRST VIEWPORT: The continuation names the adjacent steps, the inspector names the operation and inputs, and the JSON check shows the previous value beside the editor. Phone users see the existing desktop guidance.
FORM: seed: none (pinned). Keep the existing Canvas (pinned). “phát triển và thay đổi trên dự án hiện tại nha không làm cái mới”.
FINISH: Review the three desktop states and the phone guard. Preserve incumbent design documentation.

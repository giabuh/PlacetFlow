# Workflow-driven pages and community packages

Research note · 2026-12-21 · PlacetFlow `12fcfe10` · First-round proposals

Follow-up: [D07–D10](DECISIONS.md) record the decisions made after this review. The [Studio review](24_LOW_CODE_STUDIO.md) covers remaining design questions.

The design challenge is to change a business rule once and keep every affected screen usable, including screens customized by another organization. Publishing a reusable design on Hub and opening a live page to customers are separate actions.

The [decision log](DECISIONS.md) already identifies the operations lead as the initial designer, returning students as a test case, delegated publishing, selective reuse as a research priority, a trial stack and two creation paths. D07 is open. This note adds no accepted architecture decision.

## What can be reused

| Current behavior | Consequence for the experiment |
| --- | --- |
| The [canvas](../../app/server/canvas/model.ts) already has 14 node kinds, including lookups, rules, writes and plugins. The [validator](../../app/server/workflow/validate.ts) constrains which BPMN constructs can run. | Try one workflow with no approval. Establish which limitations come from the editor, validation and execution separately before replacing the engine. |
| [Private routes](../../app/web/src/core/router.ts) select fixed screens. [Request handlers](../../app/server/requests/routes.ts) already read forms and tasks from process definitions. [Public intake](../../app/server/workflow/cong-khai.ts) expects a queue step and an identity field. | Reuse form metadata. Try starting one workflow from a customer page and an internal desk. Keep ticketing as a capability for services that need it. |
| [Canvas export](../../app/server/canvas/routes.ts) and [Hub pack validation](../../hub/src/worker/rules.ts) expect different contents. The latter reads explicit plugin requirements from goi.json. [Pack import](../../app/server/goi/routes.ts) checks minimum versions. [Canvas validation](../../app/server/canvas/structure.ts) also checks the major version. | Generate requirements from actual usage. Test a pack needing v1 against installed v2. A minimum version alone can pass while the step remains unusable. |
| [Plugin isolation](../adr/0012-plugin-ngoai-loi.md) separates workers from core. [Studio simulation](prototype/studio/model.ts) has example-specific field visibility. | Keep the worker boundary. Verify permissions on the server before sending any field to a renderer. |

## Comparable implementations

These are patterns to evaluate independently. No source code has been imported. Check the selected release and licensing before vendoring any component.

| Evidence | What to try in PlacetFlow | What remains ours to solve |
| --- | --- | --- |
| [FlowFuse Dashboard source guide](https://github.com/FlowFuse/node-red-dashboard/blob/main/docs/en/getting-started.md) and [page layout](https://dashboard.flowfuse.com/nodes/config/ui-page.html) | Let the designer select a workflow step and find the groups and widgets that use it. | Avoid adding a workflow execution step for every visual element. A table can combine work from multiple steps. |
| [Frappe Web Forms](https://docs.frappe.io/erpnext/web-form) and [server implementation](https://github.com/frappe/frappe/blob/develop/frappe/website/doctype/web_form/web_form.py) | Select a subset of record fields per form and define who can submit it. | A guest submitting a phone number must never receive a list of students sharing it. Staff resolve matches privately. |
| [Puck editor and renderer](https://github.com/puckeditor/puck/blob/main/README.md) and [data migration](https://puckeditor.com/docs/integrating-puck/data-migration) | Test a React component registry with stored page layouts. Supply an enrollment form, task list and status component. | Component migrations cannot infer which business field replaces a deleted field. Preserve stable references and report conflicts. |
| [Camunda user task forms](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/) | Compare a form bound to a deployment with resolving the latest form at activation. | Choose the release used by a waiting case. Always apply current access restrictions, including revocations. |
| [Node-RED projects](https://nodered.org/docs/user-guide/projects.html) and [Activepieces version management](https://www.activepieces.com/docs/admin-guide/guides/manage-pieces) | Discover used modules, show dependencies and pin tested versions. Upgrade a copy in draft. | Include UI components, detect unavailable workers, request local credentials and map local roles separately. |
| [Windmill custom frontends](https://www.windmill.dev/apps/) | Compare a developer-owned page calling published workflow actions with a visual layout. | Arbitrary frontend code cannot inherit the host session by default. Decide how much developer freedom is needed before taking on isolation and maintenance costs. |

## Proposed experiment

Start with enrollment. A guest submits a request. A receptionist can start the same workflow for a walk-in student. Staff link an existing student, accounting records a payment when required, teaching staff assign a class, and a notification is queued. One student retains two enrollments. A second example uses equipment repair intake, technician assignment and a customer status page. Neither example requires an approval decision.

Use one draft with a visual workflow, data definitions, actions, audience rules and pages. Generate default pages from those definitions. Save custom layout choices against stable identifiers. A page can offer only the actions the server allows for that person and record. Editing a page cannot create new authority.

| Edit | Expected preview before publication |
| --- | --- |
| Rename “Course” to “Program” | Default captions follow the rename. A local caption and a custom column order survive. |
| Add a required field to intake | Identify every entry point that cannot supply it. Offer to insert it where permitted or derive it internally. Never expose a new field publicly by default. |
| Remove the payment step | New cases bypass accounting. Flag a custom payment button and report filter that reference the removed step. Preserve financial history. |
| Publish while an older case waits for payment | Show the old task with its compatible page and current permissions. New cases use the new release. |
| Share a package containing two notification steps and one custom calendar | List the notification provider once plus the calendar dependency. Show a static preview with sample data. Block live execution until required versions, roles, credentials and workers are ready. |

### Effect on existing screens

* Replace the fixed business content of NewRequest, TaskDetail and RequestTrack with views of the selected workflow release. Reuse Fields where it supports the field type.
* Keep Catalog, MyRequests and Tasks as shared entry points across workflows. Test their filters and links after a step disappears.
* Separate guest intake from kiosk queue behavior. Retain the kiosk for workflows with ticketing. Leave document verification independent.
* Extend Hub pack details with a dependency report and a local setup preview. Import into a draft. Publishing a package must never publish a tenant's live URL, data, secrets or access grants.
* Retire an old screen only after its replacement passes role checks, waiting-case compatibility and link tests. Record any deliberate feature removal separately.

### Decision order

First settle the editing experience (D07), how pages follow workflow changes, the developer extension boundary, and the unit shared on Hub. These determine the next questions about page ownership, version compatibility, dependency installation and migration. Compare engine and framework options against the same two scenarios after those requirements are clear.

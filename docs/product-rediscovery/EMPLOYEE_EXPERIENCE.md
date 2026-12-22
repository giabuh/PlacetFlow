# Employee experience · Work inside a workflow

A staff member opens a case, checks the information for this step, submits a decision or data and sees what remains. A process administrator configures the page and its events before publication. An employee can finish a task without knowing the layout, nodes, workflow key or deployment version.

## Entry and return

- **Inbox.** Activate any part of a row to work immediately. Choosing a workflow name is optional. The inbox keeps search and filters when returning from a task. Previously handled cases are secondary while new work is waiting. A warning remains visible for issues or escalations.
- **One workflow.** Show assigned cases, authorized start actions and the employee's own requests for the same key. No implicit access to start a workflow comes from having an assignment. Completion returns to that queue by default. Keep the workflow name until the user leaves, even after its last case. Respect an explicit destination in the published page.
- **Step.** Show the step, permitted information and form. Keep the configured submission label. Make further analysis available on demand, keep impact visible and expand high and critical analysis by default.
- **Compatibility.** Old side-panel, dialog, two-workflow and direct case links continue to work. The default detail takes a full page. Filter the viewer's existing assignments before opening a linked detail. Endpoint permissions remain authoritative.
- **Scope.** The employee and guest paths use the existing permission model, published workflow definitions and storage. The visual designer and Hub management tools remain separate. A new session with no assignments and no start grant cannot resolve a workflow name from a bookmarked key.

## Connected journeys

| Entry | First action | Result |
| --- | --- | --- |
| Portal and overview | Open an assigned task or an authorized shortcut | Return to the portal or the relevant queue after completion |
| Catalog | Choose a workflow title or start a request directly | Open a scoped list or the published form |
| Personal requests | Respond to a request for information or open tracking | Show the reviewer’s question, keep existing answers and return to the originating case or list |
| Review | Read the case and make a decision | Show warnings, disclose supporting records and update the queue |
| Operations | Open work assigned to the viewer in the selected process | Preserve the selected process on return |
| Documents | View, download or verify a document | Separate controls for changing validity and confirming revocation |
| Registration | Submit an interest form, check the student and enroll | The authorized account can track progress and the assigned worker can record placement |
| Public counter | Take a number and call the next visitor | Show the current service and separate exceptional actions |
| Register | Search, edit or request retirement | A manager can review the request with the reason and decide |

The Vite mock remembers new submissions and supplements in the running browser page. Reloading the mock starts a new sample session. A production installation reads the request service. The UI only shows a step fraction when its denominator matches the visible timeline. The personal list no longer approximates progress with a fixed number of segments.

## Design references

| Reference | Design decision for PlacetFlow |
| --- | --- |
| [Node-RED editor concepts](https://nodered.org/docs/user-guide/concepts.html) and [n8n execution modes](https://docs.n8n.io/workflows/executions/manual-partial-and-production-executions/) | Keep connections, manual runs and partial tests in authoring tools. |
| [WordPress List View](https://wordpress.org/documentation/article/list-view/) and [NocoBase getting started](https://nocode.docs.nocobase.com/tutorials/v2/01-getting-started) | Reserve page structure and editing controls for the design experience. |
| [Appsmith dynamic UI](https://docs.appsmith.com/core-concepts/building-ui/dynamic-ui) and [Budibase data](https://docs.budibase.com/docs/data) | Use the existing projected values and released form to present work in context. |
| [Directus relationships](https://directus.com/docs/guides/data-model/relationships) | Scope the queue and personal history by an explicit process key, never by matching display names. |

## Verification

The [employee journey exercise](proof/employee-journeys.mts) covers navigation from the portal, creating a request, tracking, supplement submission, review, document controls without confirming revocation, serving a visitor, taking a number and returning from operations. It exercises desktop and phone layouts. The [register exercise](proof/register-browser.mts) covers creation, data changes, views, role boundaries and retirement. The [guest](proof/guest.mts) and [reception](proof/reception.mts) exercises check the handoff from an external request to staff.

The [browser exercise](proof/workbench.mts) opens the case via its title, uses the keyboard to enter a workflow task, checks required fields, finishes two placements and verifies the empty queue at 390 and 1440 pixels. It checks review, supplement, Escape, narrow layouts, stale links and compatibility routes. Set CAPTURE_DIR to save five screenshots per width. The [event exercise](proof/events.mts) verifies one submission and configured destinations. The [connected screens exercise](proof/connected.mts) checks enrollment and personal history. These use mock data.

The [isolated engine exercise](proof/employee-task.mts) uses actual task endpoints and a temporary Flowable instance with synthetic users. It checks field visibility, a revoked session, completion, queue refresh and stale task access. Browser automation and a separate Codex click-through found the original row target ambiguous. A repeat click on the title opened the placement form. Real employee usability testing remains outstanding.

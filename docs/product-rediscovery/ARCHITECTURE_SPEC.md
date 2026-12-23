# PlacetFlow architecture specification

Target for the in-place upgrade · [Product requirements](PRODUCT_SPEC.md) · [Delivery tasks](IMPLEMENTATION_PLAN.md)

## Fixed choices and proposed details

[ADR 0016](../adr/0016-workflow-pages.md) through [0020](../adr/0020-selective-publication.md) establish preserved page customizations, controlled updates, JSON authoring, the Vue and Fastify boundaries, and selective release. Sections marked **As built** describe the code. The names, persistence details and state transitions elsewhere are proposed implementation choices, not current API guarantees. [Decisions](DECISIONS.md) D37 to D43 record where the build chose differently.

## Boundaries in the existing application

| Existing seam | Responsibility after upgrade |
| --- | --- |
| [Vue shell](../../app/web/src/App.vue), [router](../../app/web/src/core/router.ts), [Canvas](../../app/web/src/features/canvas/Canvas.vue) | Keep routing, authentication and existing gestures. Use one framework-independent TypeScript draft and undo history. A React experiment is limited to the integrated Page Builder. Measure equivalent behavior and cost before expanding. |
| [Requests UI](../../app/web/src/features/requests/Tasks.vue), [task detail](../../app/web/src/features/requests/TaskDetail.vue), [fields](../../app/web/src/features/requests/Fields.vue) | Resolve the permitted view of each task. Reuse validation, uploads and action handling. Keep existing links and configurable vocabulary. |
| [Fastify](../../app/server/index.ts), [request access](../../app/server/requests/access.ts), [definitions](../../app/server/workflow/definitions.ts) | Own authorization, application resources, activation and task state. Keep module interfaces explicit. Isolate external workers and untrusted code from the API process. |
| [Canvas writer](../../app/server/canvas/write.ts), [validator](../../app/server/workflow/validate.ts), [deployment](../../app/server/workflow/deploy.ts) | Compile validated workflow JSON to restricted BPMN/DMN. Bind exact definitions to releases. Keep the reader for supported imports and diagnostics. |
| [PostgreSQL migrations](../../app/sql), [source lookup](../../app/server/sources/lookup.ts) | Persist resources, revisions, records, relationships and local connection references. Keep external ownership and single-result lookup semantics explicit. |
| [Plugin manifest](../../app/server/plugins/manifest.ts), [broker](../../app/server/plugins/broker.ts), [Hub pack rules](../../hub/src/worker/rules.ts), [local installation](../../app/server/goi/install.ts) | Enforce the same package requirements on export, Hub intake, local preview and activation. Keep worker privileges local and scoped. |

## Release store

**As built** ([SQL 035](../../app/sql/035_studio.sql), [037](../../app/sql/037_studio_releases.sql), [047](../../app/sql/047_studio_generic.sql), [routes](../../app/server/studio/routes.ts)). An application is one JSON source, not a set of separately versioned resources (D37). Two tables hold it.

| Table | Holds |
| --- | --- |
| `studio_app` | The draft: `owner`, `source`, `revision` (edit counter), `active` (revision of the release in use, or null) and `pending` (the publication in progress, or null). |
| `studio_release` | One frozen row per publication, keyed by application and revision: `source`, `artifact` (the exact BPMN), `definition` and `deployment` of the engine, `compiler`, `scope`, `published_at` and `published_by` (the name of the publisher at that time; both null for a release from before SQL 047 added them). |

* **Kinds.** A source with `kind: "app"` holds a Canvas graph, a slug and a version. A source without a kind is an earlier enrollment draft. [kind.ts](../../app/server/studio/kind.ts) is the only place that tells them apart.
* **Identity.** The process key is `pfapp-` and the first 16 hexadecimal characters of the application ID. A first save may carry an ID, so that sending it again finds the same draft. The server derives the stored ID from it and the owner, because a chosen ID would choose the process key.
* **Pages.** The graph carries the workspace, which stores only the pages an administrator changed (D38). Publication writes it into the definition as the `giaoDien` data object. The employee application reads that, not the store.
* **Release in use.** The engine cannot tell which version is live: its newest one may belong to a publication that never finished or was rolled back. [generic-active.ts](../../app/server/studio/generic-active.ts) asks the store. Starting a case requires the active definition. Overseeing cases uses the release in use of every kind. A definition the engine lost takes no new case and gives nobody a right.

## Resource model

This is the earlier target. The release store above replaces resources, revisions, bindings and release items. Record links exist as rows of `register_case` ([SQL 048](../../app/sql/048_register_link.sql)).

~~~mermaid
erDiagram
    Application ||--o{ Resource : owns
    Resource ||--o{ Revision : versions
    Revision ||--o{ Binding : declares
    Application ||--o{ Release : publishes
    Release ||--|{ ReleaseItem : selects
    Revision ||--o{ ReleaseItem : supplies
    Release ||--o{ WorkflowRun : starts
    WorkflowRun ||--o{ Task : creates
    WorkflowRun ||--o{ RecordLink : affects
    BusinessRecord ||--o{ RecordLink : participates
~~~

* **Resource.** Stable application-scoped identity for a workflow, page, register, policy, trigger, theme or extension requirement. Cross-application references need explicit grants. A display name can change independently of the identifier.
* **Draft and revision.** The draft records its base revision and edit counter. Reject a stale save with a comparison path. Create immutable revisions for publication. The JSON source preserves groups, field IDs, layout and node configuration. Generated files never overwrite a draft.
* **Binding.** Store the source ID, typed output or field, target ID, expected type, operation and audience. Derive reverse references for impact analysis. A label change preserves local overrides. A removed mandatory output reports every dependent component and blocks incompatible use.
* **Release.** A complete selection of compatible revisions, resolved extension versions, compiler version and exact execution artifacts. A scheduled job, direct API start and page action all resolve the active release. A task opened later uses the run's definition and step key with current rights.
* **Business record.** Identify each record independently of a workflow run. Use typed IDs and references for relationships. Evaluate typed columns versus validated JSONB extensions with the [database scenarios](25_EXISTING_DATA.md) before standardizing storage. Keep the first experiment in the existing PostgreSQL database. Avoid a generic untyped field store as an unmeasured assumption.

## Employee page resolution

1. Preserve `#/viec`, `#/viec/:id`, `#/quy-trinh/:key` and `#/de-nghi/:id`. Inbox rows identify the pending work and current task. Request tracking shows the initiator's history. Keep these separate.
2. Resolve the task from the authenticated principal and engine state. Verify candidate, assignee, ownership and step-up requirements. Match the actual process definition and task key to an approved page revision. A missing mapping on an upgraded workflow fails closed with a diagnostic. The old renderer may serve known legacy definitions within the same permission boundary.
3. Compute effective permissions before serialization. Intersect current grants, record scope, task state, field policy and allowed operations. Apply this to start details, previous staff input, linked records, revisions, attachments, computed values, search and exports. Keep layout overrides separate from rights.
4. Send only authorized context, editable field definitions, validation constraints, action IDs and presentation metadata. Render the same contract in task detail, a panel or a page. No executable JavaScript is accepted in layout JSON.
5. On submit, reload the task, check the active actor and expected revision, reject extra or forbidden fields, validate allowed values and perform the named action once. For an uncertain result, reconcile using the request identifier before retry. Retain audit evidence. Keep batch approval restricted to eligible reviews.
6. A page audience decides who gets the page as it was arranged. It never takes away an action (D43). Whoever may start a case, handle the step or open the application, and is outside the audience, gets the generated page under the same ID. Managers get every arranged page. A page the administrator added stays hidden from everyone else outside its audience. The publish report warns about it (`audience-outside`) and does not block. The server applies this in [access.ts](../../app/server/workspaces/access.ts).
7. Generate default sections from the step and register. Store edits against stable IDs. Use current authorizations even when an old task retains its old page. Re-evaluate the server response after a role change. Public intake must never require queue or identity features unless that service explicitly uses them.

## Sending a case once

**As built.** The form gives each submission a request ID and keeps it for every retry. The database reserves the submission before the engine is asked, and the engine receives the reservation ID as its business key. Sending again, on any server or after a restart, returns the first case.

| Case | Reservation | Code |
| --- | --- | --- |
| Keeps a register row | `register_case`, [SQL 048](../../app/sql/048_register_link.sql) | [cases.ts](../../app/server/registers/cases.ts) |
| Keeps no register row | `request_start`, [SQL 049](../../app/sql/049_request_start.sql) | [once.ts](../../app/server/requests/once.ts) |

For a case without a register row:

* The same request ID with other values, or for another process, is refused. The stored digest tells them apart.
* A start the engine refused releases the reservation, so the corrected form can be sent again.
* An uncertain answer is looked up by business key and reported as uncertain. It is never repeated blindly. One caller may take over an attempt the engine still does not know after ten minutes.
* A reservation is kept for 30 days.
* A caller that sends no request ID gets no such protection.

## Workflow and node contract

| Contract part | Rule |
| --- | --- |
| Identity | A package declares one or more operation IDs, compatible core range, version and execution kind. Each placement has a unique node ID. Pin an exact operation version at publication. |
| Inputs and outputs | Declare types, required values, records, lists, outcomes and sample results. Select by stable ID from available earlier values. Check that every incoming path supplies a mandatory input or an explicit fallback. |
| Settings | Generate standard controls from metadata. Separate connection references, expressions, presentation and isolated custom execution. A visual workflow node declares inputs and results like any other operation. |
| Execution | Human tasks, built-ins, brokered workers and child workflows use different adapters. Validate each adapter against the same contract. Include the release, run, node, iteration and attempt in execution history. |
| Failure | Distinguish a negative business outcome, retryable failure and uncertain external effect. Retain a stable effect key across retries. Use provider deduplication or reconciliation before repeating an external action. |
| Testing | Simulation consumes examples and never acquires a real worker job. A separate authorized test mode resolves test connections. Prevent sample data and test credentials from crossing into a live release. |

**Date fields, as built (D42).** A date is a string `YYYY-MM-DD`. Its form property stays `type="string"` and its ID is listed in the `dateFields` data object, apart from `deviceFields`. [definitions.ts](../../app/server/workflow/definitions.ts) turns the mark into the form type `date` when it reads a form, and a day that does not exist is refused. The value rules are in [day.ts](../../app/server/workflow/day.ts). The validator refuses a mark on a field that is not text, is reserved or is a device field.

The current [manifest](../../app/server/plugins/types.ts) has one set of reads, writes and ports. Version the contract for multiple operations. Validate imports centrally and share representative valid and invalid fixtures across the app and Hub. Keep community packages out of privileged Fastify registration.

## Publication and recovery

**As built**, for an application of any kind:

1. **Review.** The report runs on the stored draft. For an application made from a workflow, any other content is refused as stale. The scope is `all` or `page`. A `page` release takes the active source with the pages of the draft and keeps its register link.
2. **Reserve.** Publication checks and compiles on the server, then writes `pending` with a token, the base release, the frozen source and the artifact. The write succeeds only if the revision and the active release have not moved.
3. **Deploy.** The deployment is named after the process key and the token. The server reads the definitions back and compares them with the artifact byte for byte.
4. **Switch.** `studio_switch` locks the application, checks revision, base, token and groups again, inserts the release and moves `active` in one transaction.
5. **Recover or cancel.** An interrupted publication stays in `pending`. Recovery finds the deployment by its name and never deploys again. Cancelling clears `pending` and raises the revision. Nothing removes the unused deployment.
6. **Roll back.** An earlier release passes today's checks, then `active` returns to it and the revision goes up. Running cases stay on the definition they started on. The migration preview only reports and moves nothing.

The rest of this section is the target.

1. Start from the active release and overlay the selected drafts. Resolve transitive references, required role mappings, connections and capabilities. Reuse compatible active revisions. Show mandatory additions and permission changes for approval. Reject missing dependencies, cycles in synchronous calls, incompatible fields and unresolved access expansion.
2. Freeze the candidate, capture its base release, and compile the selected JSON server-side. Validate the result with the restricted vocabulary. Pin children and decisions. A [Flowable experiment](27_ENGINE_REVIEW.md) showed that an unpinned child can change mid-run.
3. Prepare isolated definitions and record returned deployment and definition IDs. Keep system timers and connections inactive during staging. Avoid relying on the engine's latest version. Audit [request start checks](../../app/server/requests/access.ts#L148), [public services](../../app/server/dich-vu/registry.ts), catalog, AI and API entry points together.
4. Revalidate the active base and grants. Atomically switch the application release pointer in PostgreSQL and persist activation work for retry. Guard event dispatch by the active release ID. External deployment and database writes cannot be assumed to share one transaction. Reconcile interrupted work and remove orphaned artifacts only when unreferenced.
5. Preserve old tasks and artifacts. Rollback selects a previously compatible release for new work. Never silently reverse payments or external delivery. Migration of open runs needs a preview of mappings, unsupported states, affected fields and explicit administrative action.

## Automation, Hub and AI

* Normalize each trigger to an authorized input, principal, occurrence ID and target release. A schedule requires timezone, overlap and missed-run policies. Use a unique occurrence key, bounded iteration and explicit completion rules. Track each parallel task independently. Rework single-task summaries and shared approval state before enabling parallel publication.
* Derive dependencies from workflow operations, page components, themes and nested references. Retain exact versions alongside declared ranges. Support data-only packages. Export schemas, templates and synthetic examples. Remove local identities, credentials, grants, production endpoints and record content. Install into a draft with all external effects disabled.
* Compare the installed base, local edits and incoming update. Keep user overrides or surface conflicts. Never upgrade shared live workers implicitly to satisfy a draft. Verify installed versions and readiness before activation.
* AI submits a proposed edit through the same validation and impact checks as a manual edit. Limit context to authorized values. Require human acceptance. Manual operation and offline authoring remain test cases.

## Engineering checks still required

Benchmark representative typed records and flexible fields. Verify selective activation with PostgreSQL and Flowable after interruption. Compare the React editor with the Vue baseline inside the authenticated application. Establish a tested isolation model before enabling custom code. These checks guide implementation and do not reopen confirmed product choices.

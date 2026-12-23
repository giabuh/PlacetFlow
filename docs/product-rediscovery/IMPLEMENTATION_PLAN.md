# PlacetFlow in-place implementation plan

Branch `super-upgrade` · Baseline `12fcfe10` · [Product](PRODUCT_SPEC.md) · [Architecture](ARCHITECTURE_SPEC.md) · [Decisions](DECISIONS.md)

**Delivery rule.** Work in the existing app, Hub and platform. Review working increments using synthetic records in an isolated environment. Skip a standalone prototype phase. A sketch may clarify an interaction. It cannot satisfy an acceptance test. Preserve the brand and progressively replace fixed screens. Keep the existing paths available until their replacements pass authorization, functional and navigation checks.

**Employee experience.** Follow the [employee interaction rules and verification](EMPLOYEE_EXPERIENCE.md) for the inbox, catalog, workflow queue and task pages.

**Interface work.** Use Impeccable throughout each UI increment. Record the employee or administrator task, preserve the active PlacetFlow system, test the working route at phone and desktop widths, exercise keyboard, error and permission states, and record the finish review alongside acceptance evidence.

**Reading the plan.** Each item is a proposed development task with a verifiable outcome. Work in order within a phase unless a dependency is stated. The first release is deliberately narrow. A later phase expands a contract already exercised in the application. Check an item only after its evidence is recorded.

## Phase 1 · Deliver one enrollment through the existing employee screens

**Goal:** an administrator changes a real step and an employee sees the change in the inbox and form. Include a local Hub round trip from the beginning. Covers P01–P05, P08 and P10.

### 1A · Protect and improve the current task journey

- [x] 1.01 Capture staff, review and supplement cases in the existing workflow and Vue test suites. Include an unauthorized viewer, a stale task, a shared phone number and a restricted fee. Assert the named employee can complete the intended task.
- [x] 1.02 Add one server-side permission projection for task details, related values and attachments. Deny restricted reads, direct downloads and injected writes. Verify raw API responses as well as rendered text.
- [x] 1.03 Extend the task summary with the actual definition and step identity, purpose and permitted record label. Test concurrent old and new cases under one process key.
- [x] 1.04 Revise [Tasks.vue](../../app/web/src/features/requests/Tasks.vue) and [inbox.ts](../../app/web/src/features/requests/inbox.ts). Preserve filters, search, history and term customization. Show the next action and relevant timing. Keep approval-only tools off staff-only lists.
- [x] 1.05 Refactor [TaskDetail.vue](../../app/web/src/features/requests/TaskDetail.vue) into context, editable fields and action sections. Keep staff, review and supplement paths distinct. Test a keyboard-only completion and a phone-width layout.
- [x] 1.06 Share field behavior between [Fields.vue](../../app/web/src/features/requests/Fields.vue) and [NewRequest.vue](../../app/web/src/features/requests/NewRequest.vue). Verify required fields, validation recovery, permitted attachments, double submit and return to the filtered inbox.

**Review 1A:** open a real assigned task through `#/viec`, complete it and confirm the list refreshes. Repeat with two sessions and a revoked role. A user who has lost access must receive no confidential data.

[Phase 1A evidence and reproduction](PHASE_1A.md) covers two browser sessions, a real isolated Flowable instance, test identities and the limits of the check.

### 1B · Connect the same screens to authored definitions and Hub

- [x] 1.07 Define the smallest versioned application manifest with stable IDs for one workflow, register, step page and node requirement. Share one valid and one incompatible fixture between the app and Hub. This can start alongside 1.01.
- [x] 1.08 Save and reopen a workflow JSON draft in the existing Canvas through Fastify and PostgreSQL. Verify reload preserves stable IDs, groups and labels. Reject a stale concurrent save.
- [x] 1.09 Compile and validate the draft through the existing writer. Capture the exact deployed definition ID and activate it only after successful validation. Start a case from the selected release and preserve the old case.
- [x] 1.10 Link a returning student to a new enrollment in a minimal typed register. Test ambiguous matches, repeated submission, separate enrollment IDs and unchanged earlier history.
- [x] 1.11 Bind field order, section labels and an authorized action to the step page. Change the order in Studio and verify the employee screen without changing Vue code. Handle unknown actions with a clear blocking diagnostic.
- [x] 1.12 Export a sanitized package with automatically derived requirements. Test two uses of one operation, another required node and an unavailable version. Exclude secrets, company grants and real records.
- [x] 1.13 Preview the exported package through the local Hub and import it into a clean test workspace as an inactive draft. Resolve local roles and connections. Confirm no message, schedule or live grant is created during install.

**Release 1 acceptance:** complete enrollment and class placement in the original and imported application with AI off. Record definition IDs, screenshots of the employee views, the redacted denial test and the package dependency report. A simulation alone does not pass.

[Phase 1B evidence and reproduction](PHASE_1B.md) includes the local Hub round trip, definition IDs, access checks, screenshots and dependency report.

## Phase 2 · Complete workflow authoring and versioned publication

**Depends on:** 1.07–1.11. Covers P01, P07–P09 and P11.

### 2A · Low-code authoring in the existing Canvas

- [x] 2.01 Extend the node schema to multi-operation plugins. Render standard settings from metadata. Reject an unknown operation during publication.
- [x] 2.02 Implement optional trigger guidance and all four insertion methods in Canvas. Preview the proposed continuation and mark incomplete outcomes on the graph. Compare equivalent edits and undo.
- [x] 2.03 Add contextual configuration for human and automatic steps. Test summary cards, zoom detail and a fixed display preference.
- [x] 2.04 Preserve a single draft across visual and JSON edits. Show a diff, reject invalid references and test undo in both directions.
- [x] 2.05 Support grouping, collapse, annotations, layout and cross-workflow copy. Remap copied IDs and report unresolved references. Grouping alone must not change execution.

[Phase 2A evidence and reproduction](PHASE_2A.md) covers the two-operation worker, four insertion methods, JSON edits, clipboard behavior and review captures.

### 2B · Dependencies, selective publication and simulation

- [x] 2.06 Build a reverse dependency index and impact report. Navigate from a finding to its field, action or page. Retain nonconflicting local overrides.

[Impact review evidence and reproduction](PHASE_2B.md) covers the current enrollment and placement pages, their audiences, and compatible local captions.

- [x] 2.07 Add selective version publication, activation recovery and rollback. Run the [release scenarios](32_FIRST_MILESTONE.md), including concurrent publishers and interrupted activation.

[Release evidence](PHASE_2B.md#207--selective-publication-and-recovery) covers the current placement page and phone layout. Repeat the guest and accounting variants when those surfaces are available.

- [x] 2.08 Add input/output inspection and replay to simulation. Verify a simulated send never reaches a worker. Require separate test connections for external effects.

[Simulation evidence and reproduction](PHASE_2B.md#208--inspect-and-replay-a-simulation) covers sample replay and the optional test receiver.

**Exit:** publish an independent mobile layout edit while another draft remains invalid. A referenced missing action blocks the dependent page. No old task silently switches definitions.

## Phase 3 · Expand data, pages and public access

**Depends on:** release and access boundaries in phases 1–2. Covers P02–P05 and P08.

### 3A · Registers and shared data

- [x] 3.01 Benchmark typed tables and JSONB extensions for lookup, report, write and field changes. Record the chosen storage strategy and migration costs.
- [x] 3.02 Add visual register creation, relationships and import preview. Detect duplicates and show invalid rows before committing.
- [x] 3.03 Deliver grid editing, protected actions, saved filters and alternative Kanban, calendar and gallery views. Verify the same rights on imports and API calls.

[Storage results, supported register operations, limits and reproduction](PHASE_3A.md)

### 3B · Workflow pages and layout

- [x] 3.04 Generate pages, panels and dialogs for human steps. Allow an independent dashboard to reference two workflows. A scheduled-only workflow needs no page.
- [x] 3.05 Extend layout controls with sections, blocks, responsive overrides and advanced styling. Compare a bounded React editor integration against Vue on the same task in the existing authenticated app. Record costs before expanding React.

[Dashboard evidence, layout controls, framework comparison and current limits](PHASE_3B.md)

### 3C · Public access and connected surfaces

- [x] 3.06a Add [internal reception links](PHASE_3C.md) with active role checks, released captions and verification after a role transfer.
- [x] 3.06b Separate [guest intake from queue ticketing](PHASE_3C.md#306b--guest-requests-and-reception-handoff). Publish guest and staff variants. Verify that the guest route never returns student matches or exposes staff actions.
- [x] 3.06c Add customer, shared-link, password, OTP and expiring access. Test revocation and direct links for each mode.
- [x] 3.07 Adapt catalog, personal submissions, tracking and shared dashboards to released definitions. Verify continuity of existing links, kiosk behavior and task history.
- [x] 3.08 Wire component events to allowed actions. Verify that navigation and refresh never repeat a write. Test mobile, tablet, desktop and kiosk layouts.

**Exit verified** · [Evidence](PHASE_3C.md#phase-3-exit--optional-accounting) for the [five-audience enrollment scenario](30_WORKFLOW_PAGES.md). Remove a payment step and repair linked references without losing unrelated layout edits or previous records.

## Phase 4 · Verify automation with equipment management

**Depends on:** common node contract, releases and register access. Covers P02, P06–P09.

- [x] 4.01 [Import equipment](PHASE_4.md) through the same register tools. Allow a note edit and require a governed retirement action. No enrollment-specific logic may be needed.
- [x] 4.02 Resolve scoped connections and shared typed inputs for manual, scheduled, API, webhook, data, workflow and plugin events. Validate the initiating identity on every path.
- [x] 4.03 Implement scheduled activation with timezone and occurrence IDs. Define and test behavior during downtime, overlapping jobs and duplicate delivery.
- [x] 4.04 Add typed list operations and bounded iteration. Cover empty input, invalid items and per-item results. Test formulas and visual mapping against the same data.
- [x] 4.05 Add isolated child inputs and outputs, pinned versions and group-to-node conversion. Reject unsupported recursion. Confirm an old parent still invokes its original child.
- [x] 4.06 Add explicit parallel split and join behavior to compilation, simulation, inbox and tracking. Preserve both reviewers' results when tasks finish concurrently.
- [x] 4.07 Add retry, stop, skip, recovery branches and human escalation. Reconcile uncertain sends. Retry only unresolved items with a stable effect key.
- [x] 4.08 Test migration preview for active cases. Reject incompatible task mappings. Demonstrate rollback for new starts without undoing completed business actions.

**Exit:** run [equipment reminders](26_REGISTERS_AND_SCHEDULES.md) after a restart, verify correct recipients and show recorded outcomes without duplicate notifications. Repeat without a human page.

## Phase 5 · Expand Hub, SDK and optional AI

**Depends on:** 1.12–1.13 and the operation, page and automation contracts. Covers P07 and P10–P12.

- [x] 5.01 Publish [SDK documentation](../guides/SDK_V2.md) and contract tests for an external developer. Build one multi-operation integration without editing the core.
- [x] 5.02 Extend [Hub discovery](PHASE_5.md) to all confirmed resource categories. Support a register without BPMN and a complete application with several workflows.
- [x] 5.03 Resolve transitive dependencies, local permissions, versions and worker readiness. Explain conflicts before administrator confirmation. Test interrupted installation.
- [x] 5.04 Compare upstream, base and local edits. Support conflict review, detach and recovery. Verify an update leaves active schedules and local grants unchanged until publication.
- [x] 5.05 Define isolation and capability limits for code, expressions and UI extensions. Test timeouts, data boundaries and denial paths before enabling custom execution.
- [x] 5.06 Enable themes and external frontend integration through published APIs. Verify equivalent permissions through a custom page.
- [x] 5.07 Extend optional AI proposals to data, pages, workflow mappings, diagnostics and explaining packages. Apply through the shared draft validator. Rejection must leave the draft untouched.

**Exit:** an independent author can package, install, customize and upgrade a solution in an isolated workspace. Repeat the primary journeys with AI disabled.

## Phase 6 · Finish the wider redesign and operational checks

[Verification report](PHASE_6.md) · [Participant study](USABILITY_STUDY.md)

**Starts with:** the shared patterns from 1A. Apply consistency in each earlier phase. Covers all product requirements.

- [x] 6.01 Carry shared interaction and accessibility patterns into navigation, the application switcher, dashboards, administration and Hub. Test keyboard focus, empty states and narrow screens.
- [x] 6.02 Measure full request latency, Flowable calls and database plans. Compare bulk reads or a reconciled status summary against the baseline. Preserve initiator checks.
- [x] 6.03 Test concurrent releases, role changes, expired links, audit trails and recovery after service interruption. Record unresolved limitations.
- [ ] 6.04 Run clean install, backup and restore exercises with both applications. Compare records, relationships, files and outstanding tasks. **Partial** · Both cases passed disposable installation and recovery, including separate clusters, role checks, CSV volume bytes and pending tasks. Full installations on independent machines, identity services and user uploads remain open.
- [x] 6.05 Retire superseded screens only after checking feature parity, old links and the rollback path. Keep an inventory of any deliberate removals.
- [ ] 6.06 Observe administrators building both cases and employees completing work. Compare help requests and completion time with the [proposed measures](README.md). Report results and gaps.

**Exit:** review evidence for both cases, update administrator and developer documentation, and identify any remaining blockers before a production release.

## Phases 7–13 · One application model for every business

**Rule for these phases.** The workflow is the source. An administrator designs and publishes. An employee opens an application whose pages follow the published workflow. No screen, table or label may assume enrollment. Extend the existing application, keep old links and old cases working.

**Shared contract** (7.01). [workspace.ts](../../app/server/studio/workspace.ts) defines what a definition stores. [app.ts](../../app/server/studio/app.ts) turns a workflow plus those overrides into pages and findings. [workspaces/types.ts](../../app/server/workspaces/types.ts) is what the employee client receives. API, Canvas, Page Builder and Hub use these three files and never derive pages on their own. Decisions D37–D41 record why.

**Checks for every task.** Run the tests of the touched module with `(cd app && node --test <files>)` or `(cd hub && npm test)`. The full suite, typecheck and build run when a wave is integrated. UI tasks use Impeccable, are exercised at 390 and 1440 px with the keyboard, and cover loading, empty, error and no-permission states.

Progress and evidence are in the [ledger](PROGRESS.md).

### Phase 7 · Generalize the low-code core

- [x] 7.01 Workspace contract v2 and the workflow-to-pages resolver. Four industries resolve with no drawn page. A new field appears by itself. A removed one blocks the page that used it, and repair keeps the rest.
- [x] 7.02 Let the release store carry any application. Drafts, impact, selective publication, recovery and rollback work on a generic graph. Published enrollment applications stay readable through one legacy adapter.
- [x] 7.03 Per-step read rules on the Canvas. The server enforces them through taskFields, and a graph with rules stays editable after reopening.
- [x] 7.04 Start from an application template in the Canvas, choose local groups, and edit application settings. Enrollment becomes one template among the others.
- [x] 7.05 A guard test fails when enrollment identifiers appear outside templates, fixtures and the legacy adapter.
- [x] 7.06 A step that writes data or issues a paper needs an approval on every way to it, also in uploaded files. Added on 2026-12-23.

### Phase 8 · Generate the employee application

- [x] 8.01 Serve `/api/workspaces` with pages, fields and cases filtered on the server for the starter, step handler, past handler, manager and a stranger.
- [x] 8.02 Render the application from the resolved pages: home, list, board, table, calendar, gallery, record, create and step pages.
- [x] 8.03 List applications in navigation. Starting a case and completing a step reuse the existing submission, device, passkey and conflict handling.

### Phase 9 · Page Builder

- [x] 9.01 Drag blocks from a library, reorder and nest them, edit settings, switch device, and undo. Everything drag does is possible with the keyboard.
- [x] 9.02 Edit pages inside the Canvas on the same draft and undo history as the workflow. Findings open the affected block, and repair is one action.

### Phase 10 · Data, events and permissions

- [x] 10.01 Link a case to a register row that outlives it. Repeated submissions never create a second row. An ambiguous match is resolved by staff.
- [x] 10.02 Buttons open pages, start a case or start a linked workflow with mapped values. The server checks the right to start and the readable source fields.
- [x] 10.03 Register blocks, page audiences and conditions work together. A role matrix proves that layout never widens access.
- [x] 10.04 A date field that people pick and that is searched and grouped as they read it (D42). Added on 2026-12-23.

### Phase 11 · Dependent screens

- [x] 11.01 Inbox, task, catalog, new request, my requests and tracking use the application's words and pages.
- [x] 11.02 Overview, operations, portal, search and process administration lead to applications.

### Phase 12 · Hub, SDK and packaging

- [x] 12.01 Package format 3: workflow, pages, register schemas and plugin requirements, with groups replaced by named slots. No local role, record or credential can leave.
- [x] 12.02 Hub checks and previews format 3, including its pages.
- [x] 12.03 Install from a package into a draft: map groups, create or choose registers, resolve plugins. Nothing becomes active during installation.
- [x] 12.04 Share a page layout as a resource. SDK guide, schema and contract tests let an outside author validate a package offline.

### Phase 13 · Cross-industry verification

- [x] 13.01 Enrollment, warehouse, sales, recruitment, equipment and one application known only to the test run through the same compile, publish, access and render path.
- [x] 13.02 Run them on an isolated Flowable and PostgreSQL stack, including an upgrade with open cases, a role change and a restart.
- [x] 13.03 Exercise administrator and employee journeys in a browser at phone and desktop widths.
- [x] 13.04 Measure the record list with a realistic number of cases and record the limits.
- [x] 13.05 Update user, administrator and developer guides.

Still open from Phase 6, and outside what an automated run can prove: installation on independent machines (6.04) and observation of real administrators and employees (6.06).

## Verification commands

Run from the repository root after installing locked dependencies in the relevant project. The first command targets 1A. The broader commands cover application and Hub changes. Use isolated test infrastructure for integrated scenarios. A successful build alone does not establish runtime behavior.

~~~bash
(cd app && rtk node --test --test-concurrency=4 "web/src/features/requests/__tests__/*.test.ts" server/__tests__/workflow.test.ts web/src/core/__tests__/terms.test.ts)
(cd app && rtk npm run typecheck && rtk npm test && rtk npm run build)
(cd hub && rtk npm run typecheck && rtk npm test && rtk npm run build)
~~~

Baseline for 1A at 12fcfe10: 171 existing tests passed in a temporary checkout using the locked app dependencies. This baseline predates the planned changes. It does not cover all new requirements.

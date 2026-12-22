# Phase 2B · Release controls

## 2.06 · Preview the impact of an edit

The first integration uses the existing enrollment application in Canvas. Its two employee surfaces are intake and class placement. General page composition and arbitrary plugin actions remain outside this template. Selective activation, recovery, rollback and replay are tracked separately in the [implementation plan](IMPLEMENTATION_PLAN.md).

### Try it

Open [Canvas](http://127.0.0.1:5196/?as=admin&instant#/khung-ve) after starting the mock server. The mock workspace lasts until reload. For persistent releases, apply the regular application migrations through [037_studio_releases.sql](../../app/sql/037_studio_releases.sql) and use a connected installation.

1. Choose **Ứng dụng ghi danh** → **Tạo từ mẫu** → **Trang và xuất bản**.
2. Choose **Xem ảnh hưởng trước khi xuất bản**. Missing groups and the missing register block publication. Follow **Phân quyền**, select a manager group you belong to, a starter group and a placement group. Enable the internal register.
3. Review the changes, then use **Lưu và xuất bản**. A draft save alone leaves the current release active.
4. Under **Nhãn dữ liệu**, change the phone label. Change the class label and enter a different label for the placement page. Choose **Toàn bộ ứng dụng** and review again. The phone change appears against both audiences. The placement page keeps its own class caption. Clearing that caption restores inheritance.
5. Select an item to navigate to its control. Change a role to see the warning. Remove the register connection to see the publication blocker. Editing a linked label does not change its field ID.

| Administrator or employee view | Evidence |
| --- | --- |
| Shared and page-specific captions | [Edit labels](proof/impact/fields.png) |
| Affected pages, assigned groups and retained overrides | [Review changes](proof/impact/report.png) |
| Missing local register prevents publication | [Resolve a blocker](proof/impact/blocked.png) |
| Intake on a 390 × 844 phone | [Active labels](proof/impact/phone.png) |

The desktop captures show an unsaved phone rename. The employee capture shows the earlier active label. The screenshots use isolated services with synthetic identities and records. The existing Studio dialog and the design system's Canvas theme were retained. An independent Codex reviewer using the Impeccable fallback checklist returned **ship** for the two corrections scored, identifying each assigned group in the report and recording the agreed first-view requirement. The subsequent wording check aligned field links with the existing Canvas vocabulary.

### Contract and checks

- [The reverse index](../../app/server/studio/enrollment/impact.ts) maps stable source IDs to consuming audiences and controls using the supported field types, page order, step and operation. It is rebuilt for each review. The placement context list is shared with the compiler's read rules. Fee data belongs only to intake.
- [POST /api/admin/studio/:id/impact](../../app/server/studio/routes.ts) accepts the unsaved source and its server revision. The application owner must be an administrator with access to the current release. The comparison base is the current release or the original template before first publication. A stale revision returns 409. Review does not save or deploy. Publication revalidates the saved source, local roles and package on the server.
- Optional page captions are restricted to the two editable field IDs. The [task response](../../app/server/requests/routes.ts) applies them after filtering editable fields, using the task's original process definition. The intake query projects only three captions from the release authorized for the caller. The Hub round trip carries the optional captions without carrying local roles.
- [Unit tests](../../app/server/studio/enrollment/__tests__/impact.test.ts) cover shared dependencies, an excluded fee, wrong types, missing steps, role changes, invalid actions and preserved local captions. [The integration proof](proof/studio.mts) checks private drafts, owner and role checks, stale review, old and new task labels, completion and Hub import against disposable PostgreSQL, PostgREST and Flowable services. No production data or live Keycloak session is used.

### Reproduce

Run from the repository root with Node and the repository dependencies available. The integration test needs Docker. The browser proof uses Playwright with Chromium. Set `PLAYWRIGHT_PATH` and `CHROME_PATH` when those tools are installed outside the default locations.

```sh
bash docs/product-rediscovery/proof/studio.sh
(cd app && npm test && npm run typecheck && npm run build)
(cd hub && npm test && npm run typecheck && npm run build)
```

Start the local preview in one terminal.

```sh
cd app
npm run dev:mock -- --host 127.0.0.1 --port 5196 --strictPort
```

Run the [browser proof](proof/impact.mts) in a second terminal.

```sh
node docs/product-rediscovery/proof/impact.mts
```

This standalone check exercises the administrator workflow in memory. The optional connected browser check also exercised employee intake using an isolated bridge to Fastify, with synthetic accounts and unrelated shell APIs mocked. It assumes an isolated test server with matching accounts and role fixtures. The standard Docker proof separately covers the real API and database boundary.

## 2.07 · Selective publication and recovery

After the first publication, open **Trang và xuất bản** and set **Thứ tự trên điện thoại**. Select **Xem ảnh hưởng trước khi xuất bản**. Studio proposes a scope. Verify the group and scope before publishing. Selecting another scope refreshes the comparison. To try the isolation rule, disconnect the register in the draft. Publishing the full application will now fail. A phone-only release still uses the current register.

| Scope | Taken from the saved draft | Reused from the active release |
| --- | --- | --- |
| All | Application, workflow, roles, connection and page | Nothing |
| Placement page | Titles, captions, button, general and phone order | Workflow, data labels, groups, register and package settings |
| Phone order | Optional order of the two editable fields, including clearing an override | Everything else |

A general page edit proposes the page. A phone edit alone proposes phone order even with unfinished workflow edits. Other changes propose the application. The first publication always needs the complete application. The server accepts a proposal only for review. Activation requires a concrete scope and checks the selected composition again. Studio saves the entire private draft with a revision check, including edits left out of this release. Drafts must still be structurally valid.

**Phiên bản** shows active and previous versions. Select a version to see its groups before confirmation. Switching changes which definition and grants apply to new enrollments. Existing tasks retain their original definition and page, and previous records stay intact. A switch preserves unpublished edits and advances the draft revision to invalidate stale tabs. Release numbers can therefore have gaps.

| Capture | What to verify |
| --- | --- |
| [Page editor](proof/releases/edit.png) | General and phone orders are independently visible. |
| [Scope review](proof/releases/report.png) | The proposal switches the first phone field to class name. The other draft edits stay private. |
| [Employee phone](proof/releases/phone.png) | The active release still shows weekly sessions first. |
| [Interrupted publication](proof/releases/recover.png) | Version 4 remains active while version 6 is pending. |
| [Version history](proof/releases/history.png) | After recovering version 6 and returning to 4, the administrator checks version 2 and its groups. |

These are Impeccable captures of the existing Canvas and employee screens using a local Fastify bridge, isolated PostgreSQL, PostgREST and Flowable, synthetic records and mocked shell services. An independent Codex reviewer using the Impeccable fallback returned **ship** for the release controls and employee order. A documentation check caught two inconsistencies. The follow-up verdict scored both resolved, with a single primary button in history and the shared 760px breakpoint. The existing theme and design documents were preserved.

### Operational behavior

Apply [037_studio_releases.sql](../../app/sql/037_studio_releases.sql) after 036 and deploy the matching server and UI together. The migration removes service access to the earlier whole-draft activation function. It does not rewrite earlier definitions or enrollments.

1. The server composes the requested [selection](../../app/server/studio/enrollment/selection.ts) with the active snapshot, validates dependencies and permissions, and freezes the source and BPMN under a unique attempt token. Only one conditional database update can reserve that draft and base. A competing publisher or save gets a conflict.
2. Each publication gets a distinct Flowable deployment, even when only the page changes. This preserves the exact page associated with each task definition. Activation verifies the key, deployment, unsuspended definition and deployed XML. The database checks the reserved token, base, revision and local groups before atomically recording the release and switching the pointer.
3. After a lost response, reopen **Phiên bản** and choose **Kiểm tra và kích hoạt**. Recovery locates exactly one matching deployment and never uploads again. If an upload never arrived, cancel the pending publication and start a new review. Cancellation leaves the active selection untouched. It does not delete external artifacts. A late or unreferenced upload cannot be activated with a canceled token.
4. The [API reference](../API_REFERENCE.md) lists the owner and administrator routes. Rollback verifies management of both versions and checks the stored definition and groups. It never migrates existing runs or compensates external effects.

### Evidence and limits

The [Docker test](proof/studio.mts) exercises the release scenario on the available internal placement page. It removes the placement step, changes access and disconnects the register privately. A dependent page with an unsupported action is blocked. A separate layout release succeeds. Two publishers race for the same draft, and the test loses the winning deployment response. Recovery activates it with one upload. The test also interrupts before upload, cancels, publishes a repaired full application and checks that old tasks complete after rollback. The guest page and accounting step from the broader [milestone scenario](32_FIRST_MILESTONE.md) are still outside this three-step template. Those exact surfaces require later delivery.

Run the commands in the reproduction section above, then run the additional [browser check](proof/releases.mts) against the mock server.

```sh
node docs/product-rediscovery/proof/releases.mts
```

The optional connected browser check needs an isolated bridge at `/studio-proof/{admin,ctsv}` routing to the corresponding synthetic Fastify identities. It verifies the employee order at 390, 759 and 760 pixels and preserves an entered class name on resize. The connected recovery check also resumed an interrupted publication with Enter. The in-memory mock supports scope selection and history. Crash recovery and concurrent writes are tested against the real services.

## 2.08 · Inspect and replay a simulation

### Try it

Start the mock server as described [above](#reproduce). Open the existing [purchasing workflow](http://127.0.0.1:5196/?as=admin&instant#/khung-ve/de-nghi-mua-sam) as an administrator on a desktop. Choose **Chạy thử**, run the first individual sample with **Chạy**, then open **Xem dữ liệu từng bước**.

| Action | Expected result |
| --- | --- |
| Select **Trưởng đơn vị duyệt** | [Visit 6 of 11](proof/simulation/inspect.png) shows the sample purchase title and the decision **Duyệt**. |
| Set **Nhánh khi chạy lại** to **Từ chối** and select **Chạy riêng bước này** | [The simulation pauses](proof/simulation/step.png) at visit 6 with a new output. The first five visits remain intact. |
| Select **Chạy từ đây** | [The new route](proof/simulation/continue.png) ends at **Từ chối** on visit 7. Select **Duyệt** and continue again to restore the approval route. |
| Resize the open dialog to 390×844 | [The selector](proof/simulation/phone.png) replaces the visit list. Both replay actions stay visible. Opening Canvas directly on a phone still uses its existing read-only view. |

A loop lists each visit separately. Changing a decision affects only the selected visit. A replay restores recorded writes, reasons and visit counts before the selected step, then evaluates that step. Continuing also evaluates the remaining route. Previous decision tables are skipped. Approval and plugin steps offer their available branches. A timeout follows its timer route. To change initial inputs, edit the sample and start a new run.

### Isolation and retention

The [simulation API](../API_REFERENCE.md) records individual sample runs only. Batch runs, typed record lookups and the administrator's own record remain outside replay. The inspector masks the initiator and fields marked personal. Enter synthetic data even in ordinary text fields. Simulation uses plugin manifest results and never submits a plugin job.

The [server](../../app/server/canvas/replay.ts) retains up to 32 checkpoints per process for ten minutes each, with a 2,000,000-byte limit per checkpoint. A replay creates a new checkpoint. Requests must reach the same process. An expired or evicted checkpoint, restart, changed graph, base version, user or plugin manifest requires a fresh run. The server repeats graph and management checks and restores the recorded inputs itself.

### Optional test receiver

External delivery is off by default. An operator may set `CANVAS_TEST_RECEIVER` on the application server to a JSON object with a display `label`, a dedicated HTTPS `url`, a test-only bearer `token`, the required `role`, and the exact `plugin` ID and `version`. Include `operation` for a schema 2 operation and omit it for a schema 1 plugin. Use a separate test service and credentials. The operator controls the destination. Only loopback at 127.0.0.1 also accepts HTTP for local tests.

1. A permitted administrator selects a plugin visit and chooses **Kiểm tra kết nối thử**. Check the receiver name and sample values. Every declared read must map to a non-personal start field of type string, long or enum.
2. **Xác nhận gửi thử** makes one real request to that receiver. The server rechecks permissions and sends only the test mode, request ID, plugin identity, version, optional operation and mapped inputs. The request ID doubles as the idempotency key. Redirects are blocked. The receiver's response body stays private.
3. Each visit can send once across replays of that sample. A failure or five-second timeout leaves the result uncertain. Reconcile the request ID at the receiver before starting a new sample. There is no automatic retry. The in-memory guard does not deduplicate independent runs or survive a restart.

### Evidence

Run the [browser check](proof/simulation.mts) with the mock server running. The [Fastify tests](../../app/server/canvas/__tests__/routes.test.ts) use a stub workflow gateway and a real loopback receiver. They cover worker isolation, stale and unauthorized requests, concurrent sends, failure handling and replay past a decision table. The mock UI never sends external requests to a test receiver.

```sh
node docs/product-rediscovery/proof/simulation.mts
(cd app && node --test server/canvas/__tests__/{routes,try}.test.ts web/src/features/canvas/__tests__/try-ui.test.ts)
```

Impeccable captures cover the sample decision, paused step, continuation and narrow layout. The reviewer returned **ship** for the selected visit contrast correction, measured at 7.74:1. The system check confirmed both selectors use the existing Canvas controls. The global theme and design documents remain unchanged.

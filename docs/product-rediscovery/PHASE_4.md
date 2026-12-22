# Phase 4 · Equipment and automation

## 4.01 · Governed retirement

Apply [043](../../app/sql/043_register_retirement.sql) after the register migration. The equipment template uses the ordinary date and text fields and a new controlled lifecycle column. Existing registers keep their existing status rules. A new custom register can also use one lifecycle column. Import the same four spreadsheet columns shown in [the register guide](PHASE_3A.md). Each new row starts in service.

1. Assign an editor group. The technician can edit a note directly or request retirement from the lifecycle cell. A reason is required.
2. The register owner with current administrator rights [reviews the pending request](proof/registers/retirement.png). Only the owner receives the pending reason. Refusal restores the active state. Approval is terminal. Both decisions require a reason. A second request is allowed after refusal.
3. The service derives the actor and checks access for every action. The database verifies the revision, transition and owner distinction under the same register lock. The audit row records the actor, revision, action, reason and state change. An ordinary edit cannot overwrite an adjacent controlled column. This is a register state transition. It does not create a Flowable task.

The [browser exercise](proof/register-browser.mts) uses separate synthetic editor and owner sessions at 390px. [The isolated service exercise](proof/registers.sh) verifies the complete transition on the same row through Fastify, PostgREST and PostgreSQL. It also checks duplicate submissions and keeps reader and editor permissions distinct. A revision check after loading the rows prevents a simultaneous import from being reported as invalid spreadsheet data.

## 4.02 · Inspection connections

Apply [044](../../app/sql/044_register_automation.sql) after 043 and the plugin catalog migrations. Under **Nhắc kiểm tra** choose the date and team columns. Enter actual group codes in the team column. Only groups currently granted read or edit access to the register can receive an in-app notice. The owner's last ten run summaries show due rows, new notices and unresolved recipients. No mail, SMS or external chat is sent.

All seven origins use a local inspection binding. The input has one calendar date and one occurrence ID. The service and database resolve register ID, actor, configuration version and origin independently of the payload.

| Origin | Authority |
| --- | --- |
| Manual | Authenticated owner or editor |
| API and webhook | Editor rights plus the matching authorized client ID from the access token. The inbound webhook requires bearer authentication. |
| Plugin | Verified plugin client, explicitly selected installation and exact enabled version. It receives counts only. |
| Data | Committed import or edit and its recorded actor |
| Workflow | Committed request or decision in the equipment retirement workflow and its recorded actor |
| Schedule | Internal scheduler and an occurrence actually due under the active configuration |

This first integration consumes the register's own events. It does not subscribe to arbitrary Flowable processes or third-party webhooks without identity. Saving a new binding starts at the current revision. A disabled binding cannot run old pending events. Historical results preserve the settings and register revision used at execution.

## 4.03 · Daily activation

Choose the [time and zone](proof/registers/inspection.png), then save. The worker polls every 30 seconds after the previous batch returns. The owner may leave scheduling off and run on demand. Initial activation after today's window starts tomorrow. After downtime the worker catches up on the current local day only. A skipped local hour fires on the first later tick. A repeated hour keeps a single occurrence for that date. Register locks and unique keys serialize competing runs. A new notification is keyed by register, row and due date. Changing the responsible group updates the recipient on the next run. Visibility is rechecked on every notice read.

[Run the isolated exercise](proof/registers.sh) to create two schedules, simulate three days of downtime and restart the consumer twice. The second schedule has no human trigger, no plugin and no event subscriptions. The first restart races two consumers. The next finds zero pending occurrences. Assertions verify exactly one scheduled run per register, three durable notice keys including a prior recovery, with two currently visible reminders. These tests use synthetic actors and a disposable PostgreSQL instance. They simulate downtime by backdating activation, without waiting through real days or changing the host clock.

## 4.04 · Typed inspection lists

The [list evaluator](../../app/server/registers/inspection-list.ts) previews at most 1,000 register rows. Select typed columns visually or enter `DUE(column(2), column(1))` for the equipment template. Column numbers start at one and exclude the code and link. The formula accepts only two typed references. No script execution is involved. Both modes resolve the same indices before saving. The preview distinguishes invalid dates, inactive rows, future dates, missing recipients and due rows. SQL evaluates the live register at execution time and records per-item outcomes for due rows. Preview and execution can differ after another edit or a previous notification.

The [unit checks](../../app/server/registers/__tests__/inspection.test.ts) compare the two mappings, empty lists, invalid items and the upper bound. The [browser check](proof/register-browser.mts) switches modes, rejects reversed references, saves and reopens a schedule, runs it manually and disables it. The browser uses local synthetic state. Only the separate database exercise checks actual scheduled delivery.

## 4.05 · Reusable groups and pinned children

On the desktop Canvas, select a connected chain of 2–20 staff tasks, group it and open [Tạo khối dùng lại](proof/registers/child.png). Give the block a version. **Sao chép khối** creates an independent collapsed copy. Paste it on a canvas, connect both ends, then assign local groups. The separate JSON draft exports selected input and output fields. It carries no role assignments. A draft file alone cannot execute. Supported leaves use ordinary string and integer fields without timers, dynamic assignment or nested calls. The converter rejects cycles, disconnected steps and repeated field IDs. See [browser coverage](proof/child.mts) and [contract tests](../../app/server/canvas/__tests__/child.test.ts).

The first executable child is the accounting and placement chain. Enable the child option in Studio under **Phân quyền** and publish the whole application. Hub requires the built-in `workflow.call` operation and shows both tasks before installation. The fixed parent and checked child deploy together. Verify both stored resources byte for byte on activation, recovery and rollback. The server reserves both process keys. User-supplied BPMN cannot request a call. Other Canvas groups currently support independent copies and draft export only.

The parent passes student title, contact number, fee and initiator. The leaf applies the individual task policies. Only class and session count return to the parent. The [application test](proof/studio.mts) verifies placement progress through the child instance, a completed parent without a receipt variable and rollback to the paired release. The [engine probe](proof/flowable-capabilities.py) pauses a parent before its call, deploys a second version, then verifies the waiting parent invokes version one while a new parent invokes version two. A separate unpinned control reproduces the original failure.

## 4.06 · Two independent checks

In **Phân quyền**, enable the bundled child, then [choose two different teams](proof/access/parallel.png). Try each combination before publishing. The split, two staff forms, wait for both results and conditional handoff are generated as native Flowable elements for this template. Both checks see the student title only. The initiator cannot decide and a dual member can act only on the first branch. The second team needs an independent member. Group codes stay local and must be rebound after Hub import. These typed results are distinct from formal document signatures.

The [live exercise](proof/studio.mts) sends both approvals concurrently through a single BFF, verifies that payment becomes available, then checks a refusal in the opposite order. It verifies the two stored usernames and decisions, plus customer progress without private votes. Concurrent writes initially returned an unconfirmed engine response. The BFF now queues decisions by running process and reads the latest variables inside that queue. This coordination is process-local. Cross-replica contention can still require a refresh. No uncertain completion is replayed. The [browser exercise](proof/accounting.mts) also removes the fee step and repairs its dependencies.

## 4.07 · Recovering an inspection

An unresolved group puts that equipment row in the [owner queue](proof/registers/recovery.png). Correct the group or its access, then retry that row. A successful regular run also clears the exception. A confirmed skip excludes only that row and deadline for the saved rule version. Turning the rule off stops the pending triggers. Changing the rule starts a new version. A previous skip remains recorded against its original version.

The only delivery channel is the register itself. The book lock, recorded occurrence, exception and unique notice key commit together. After a lost response, refresh the owner queue and run history before acting. A repeated retry for the same row, date, version and book revision reads the prior outcome. The original run remains unchanged. [PostgreSQL checks](proof/registers.mts) cover editor denial, stale retries, concurrent resolution, the existing notice, skip and another run. There is no external delivery provider to reconcile.

## 4.08 · Comparing open tasks before a version change

Under **Phiên bản**, select [So sánh việc đang mở](proof/access/migration.png) on an older release. The server compares that release to the one currently in use. Only an owner managing both releases can inspect the counts. It reads parent and bundled child tasks and refuses incomplete results above 1,000 tasks per definition. Counts are a point-in-time indication and can change during the read.

The [mapping check](../../app/server/studio/enrollment/migration.ts) matches exact step IDs under the validated enrollment schema. Missing steps, changed field sets, changed assignment, parallel branches or a different child boundary block the mapping. It never maps by display name. This preview is read-only. No endpoint migrates running instances. **Dùng bản** selects a release only for future starts. The browser fixture simulates a pending fee. The [engine exercise](proof/studio.mts) checks both sides of a real payment, rejects the comparison after removing its child, finishes placement under the original release, then rolls back. A new enrollment needs payment, while the completed enrollment stays placed.

**Phase exit.** The two fresh consumers handled two scheduled occurrences, followed by zero on restart. Both regular and headless registers reached the intended groups. The isolated Studio run passed concurrent reviews and both rollback paths. The browser runs covered desktop administration and the equipment workspace down to 390 px. Live deployment, multiple BFF replicas and real participant studies are outside this evidence.

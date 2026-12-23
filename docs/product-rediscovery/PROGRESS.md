# Phases 7–13 · Progress ledger

Tasks are defined in the [implementation plan](IMPLEMENTATION_PLAN.md). A box is ticked there only after the evidence below exists.

Baseline at 75f1c955: app 4,935 tests with 3 failures, hub 92 of 92, typecheck and build pass in both. The three failures came from the checkpoint itself: the web copy of the reserved object names lacked giaoDien (two tests), and solution.ts compared an end id directly.

| Task | State | Evidence |
| --- | --- | --- |
| 7.01 | Done | `app/server/studio/__tests__/app.test.ts`, `solution.test.ts` |
| 7.02 | Done, reviewed | Review R1. Rights follow the release in use (`oversight.test.ts`), a first save sent twice makes one application (`generic-routes.test.ts`, also live), each version keeps its date and publisher |
| 7.03 | Done, reviewed | Review R3. Black box, chat, webhook, bulletins, queue, knowledge graph, change forms, issued documents and AI follow the read rules (`read-rules.test.ts`, `side-channels.test.ts`, `shown.test.ts`, `hop-den-routes.test.ts`) |
| 7.04 | Done | `proof/app-publish.mts`, viewed at 768, 1024 and 1440 px |
| 7.05 | Done | `app/test/neutral-core.test.ts` |
| 7.06 | Done, reviewed | Added on 2026-12-23. A step that writes data or issues a paper needs an approval on every way to it, on the Canvas and in uploaded files (`approved-way.test.ts`, `single-path.test.ts`, live). Review R3: 3,767 random workflows, none got past |
| 8.01 | Done, reviewed | Review R2. Step order does not depend on how arrows were drawn (`app.test.ts`), pages limited to a group fall back to the generated page (D43) |
| 8.02, 8.03 | Done, reviewed | Reviews R1 and R2. Files of a case open under its read rules (`workspaces/__tests__/files.test.ts`). A lost answer is said beside the button and asked about before anything is sent again (`sent.test.ts`, live) |
| 9.01, 9.02 | Done, reviewed | Review R2, `proof/page-builder.mts` |
| 10.01 | Done, reviewed | `proof/register-link.sh`, `proof/request-start.sh`, live. Linking a register has a screen (`proof/link-ui.mts`) |
| 10.02 | Done, reviewed | `proof/events.mts`. Corrected values are refused, never dropped (`once.test.ts`) |
| 10.03 | Done | `measure.test.ts`, `features/workspace/__tests__/access.test.ts` |
| 10.04 | Done | Date field (D42) |
| 11.01, 11.02 | Done | `proof/everyday.mts`, `proof/applications-first.mts` with 0, 1 and 15 applications |
| 12.01, 12.02, 12.03, 12.04 | Done, reviewed | Review R3. The installer, the Hub and the publish report name every way a case goes on without a person (`effects.test.ts`, `proof/install.mts`) |
| 13.01 | Done | `app/test/applications.test.ts`, three planted hardcodings caught |
| 13.02 | Done | `proof/applications.sh`: 46 of 46 on commit 62493885, with Flowable 7.1.0, PostgREST 12.2.3 and PostgreSQL 17 |
| 13.03 | Done | `proof/journeys.mts` on the real server, commit 078dc770: twice in a row, 515 and 514 answers, none 5xx. 24 browser proofs on 62493885, and the 10 that touch the screens changed after it again on 078dc770 |
| 13.04 | Done | [PHASE_13.md](PHASE_13.md) |
| 13.05 | Done | User, process, SDK and upgrade guides, screenshots from sample data |

Last full check: commit 078dc770 on 2026-12-23. Typecheck clean, app 5,850 passed and 0 failed, hub 99 of 99. The database tests ran on 15032904, and no SQL has changed since: upgrades from 75f1c955, c1e3ebad and 71b0aadc keep every table and all 909 rows (`scripts/test-sql-upgrade.sh`).

## What was not covered

- Live: APISIX (its new log format too), Keycloak, SeaweedFS, what rule tables decide, lookups, plugins and public services.
- The AI evaluation was not run again after two prompts changed.
- Whole-branch review: read by the lead were the access, sending, register, release, package, effects and approval code, except a middle part of `studio/package.ts`. The other screens were covered by reviewers, tests and proofs.
- 6.04 (independent machines) and 6.06 (watching real users) need people and stay open.

## Waiting for the owner

- Unused Docker volumes: 45 from 2026-12-22 and 23 from 2026-12-23, almost certainly from our test runs. Deleting them is permanent and needs a yes. The scripts no longer leave any behind.
- Whether the sender of a finished case may see what staff entered. Today: status and steps only.
- Logs written before this upgrade may hold words people typed ([UPGRADING](../guides/UPGRADING.md)).

## Known limits

- A process deployed earlier that breaks the approval rule keeps running, and can still write without an approval, until it is corrected and published again. Process administration marks it "Cần sửa".
- One list reads at most the newest 2,000 cases and says so. Search does not reach older ones. "Đề nghị của tôi" shows the newest 50.
- A register that is linked to a parent register cannot receive cases yet.
- The Canvas needs a tablet or a computer, and is comfortable from about 1024 px.
- In a workflow that loops, two steps that lead to each other have no order, so neither handler reads what the other entered later.
- Cases that end without a human step do not count towards the 100 rows one person may add to a register.
- After a lost answer a new send can be held back for up to ten minutes, until it is certain that the first one did not arrive.
- Budget figures named "đã duyệt" can include spending of processes without an approval step.
- Process administration lists applications whose first publication never finished. Who does not own the draft cannot open them.
- An error notice stays in the lower corner and can cover a button on some pages.

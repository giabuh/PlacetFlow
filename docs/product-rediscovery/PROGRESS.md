# Phases 7–13 · Progress ledger

Tasks are defined in the [implementation plan](IMPLEMENTATION_PLAN.md). A box is ticked there only after the evidence below exists.

Baseline at 75f1c955: app 4,935 tests with 3 failures, hub 92 of 92, typecheck and build pass in both. The three failures came from the checkpoint itself: the web copy of the reserved object names lacked giaoDien (two tests), and solution.ts compared an end id directly.

| Task | State | Evidence |
| --- | --- | --- |
| 7.01 | Done | `app/server/studio/__tests__/app.test.ts`, `solution.test.ts` |
| 7.02 | Done, reviewed | Review R1 closed after three rounds: rights follow the release in use (`oversight.test.ts`), a first save sent twice makes one application (`generic-routes.test.ts`, also live). Date and publisher of a version are being added |
| 7.03 | Done, reviewed | Review R3 approved. Black box, chat, webhook, bulletins, queue, knowledge graph, change forms, issued documents and AI follow the read rules (`read-rules.test.ts`, `side-channels.test.ts`, `shown.test.ts`, `hop-den-routes.test.ts`) |
| 7.04 | Done | `proof/app-publish.mts` twice in a row, viewed at 768, 1024 and 1440 px |
| 7.05 | Done | `app/test/neutral-core.test.ts` |
| 8.01 | Done, reviewed | Review R2 closed. Step order no longer depends on how arrows were drawn (`app.test.ts`), pages limited to a group fall back to the generated page (D43) |
| 8.02, 8.03 | Reviewed, one addition open | Review R6 closed: refresh, linked starts and slow answers keep what was typed. Opening files of a case is being added and needs a review |
| 9.01, 9.02 | Done, reviewed | Review R5 approved, 4 minor points being closed |
| 10.01 | Done, reviewed | `proof/register-link.sh`, `proof/request-start.sh`, live. Linking a register has a screen (`proof/link-ui.mts`) |
| 10.02 | Done, one fix open | Corrected values after a lost answer must be refused, not dropped (G, J) |
| 10.03 | Done | `measure.test.ts`, `features/workspace/__tests__/access.test.ts` |
| 10.04 | Done | Date field (D42), added on 2026-12-23 because employees had to type dates |
| 11.01, 11.02 | Done | `proof/everyday.mts`, `proof/applications-first.mts` with 0, 1 and 15 applications |
| 12.01, 12.02, 12.03, 12.04 | Reviewed, one fix open | Review R4: 7 of 8 closed. Timers that pass an approval must be shown before installation (H) |
| 13.01 | Done | `app/test/applications.test.ts`, three planted hardcodings caught |
| 13.02 | Done | `proof/applications.sh`: 34 of 34, twice, on Flowable 7.1.0, PostgREST 12.2.3 and PostgreSQL 17. To be repeated on the final commit |
| 13.03 | Done | `proof/journeys.mts` on the real server: 443 answers, none 5xx, no console error. To be repeated on the final commit |
| 13.04 | Done | [PHASE_13.md](PHASE_13.md) |
| 13.05 | Done | User, process, SDK and upgrade guides, screenshots from sample data |

Last full check: commit c1e3ebad on 2026-12-23, typecheck clean, app 5,619 passed and 0 failed, hub 98 of 98. Upgrades from 75f1c955, d5f5fe79 and 5091062b keep every table and row (`scripts/test-sql-upgrade.sh`).

## Continue here

1. Collect the last fixes: G and J (corrected values), H (timers), E (files of a case), I (design round 2), A (version date, tidy-up), C (draft slots), D (paging, one repeated read).
2. Reviews still owed: files of a case (R2), corrected values and once.ts (R1), timers and other steps that decide without a person (R3).
3. On a tree nobody edits: full app and hub suites, every browser proof, `applications.sh`, `journeys.mts`, `test-sql-local.sh`, `test-sql-upgrade.sh`.
4. Finish the whole-branch review. Read so far: workspaces/access.ts, workspaces/routes.ts, requests/once.ts, registers/link.ts, registers/cases.ts, SQL 047, 048 and 049. Left: studio/generic.ts, studio/routes.ts, studio/package.ts, effects.ts, the web session code.

## Waiting for the owner

- Unused Docker volumes: 45 from 2026-12-22 and 23 from 2026-12-23, almost certainly from our test runs. Deleting them is permanent and needs a yes. The scripts no longer leave any behind.
- Whether the sender of a finished case may see what staff entered. Today: status and steps only.

## Known limits

- One list reads at most the newest 2,000 cases and says so. Search does not reach older ones.
- A register that is linked to a parent register cannot receive cases yet.
- The Canvas needs a tablet or a computer, and is comfortable from about 1024 px.
- In a workflow that loops, two steps that lead to each other have no order, so neither handler reads what the other entered later.
- Cases that end without a human step do not count towards the 100 rows one person may add to a register.
- Not covered by any live run: APISIX, Keycloak, SeaweedFS, rule tables, lookups and public services.
- 6.04 (independent machines) and 6.06 (watching real users) need people and stay open.

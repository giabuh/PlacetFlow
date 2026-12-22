# Phases 7–13 · Progress ledger

Tasks are defined in the [implementation plan](IMPLEMENTATION_PLAN.md). A box is ticked there only after the evidence below exists.

Baseline at 75f1c955: app 4,935 tests with 3 failures, hub 92 of 92, typecheck and build pass in both. The three failures came from the checkpoint itself: the web copy of the reserved object names lacked giaoDien (two tests), and solution.ts compared an end id directly.

| Task | State | Evidence |
| --- | --- | --- |
| 7.01 | Done | `app/server/studio/__tests__/app.test.ts`, `solution.test.ts` |
| 7.02 | Review findings fixed, second look pending | `generic*.test.ts`, `release.test.ts`, `app/sql/tests/047_studio_generic_test.sql`. Review R1 found 4 important and 1 minor |
| 7.03 | Review findings fixed, second look pending | `reads.test.ts`, `read-rules.test.ts`, `side-channels.test.ts`, `shown.test.ts`, `hop-den-routes.test.ts` |
| 7.04 | Built, final browser pass pending | `app-workspace.test.ts`, `app-release.test.ts`, `proof/app-publish.mts` |
| 7.05 | Done | `app/test/neutral-core.test.ts`, enrollment code in `app/server/studio/enrollment/` |
| 8.01 | Review findings fixed, second look pending | `app/server/workspaces/__tests__`. Review R2 found 3 important and 2 minor |
| 8.02, 8.03 | Built, tried with mock data only | `features/workspace/__tests__`, `proof/application.mts` |
| 9.01 | Done | `page-builder/__tests__`, `proof/page-builder.mts` |
| 9.02 | Built, final browser pass pending | `canvas-flow.test.ts`, `proof/app-publish.mts` |
| 10.01 | Review findings fixed, second look pending | `link.test.ts`, `record.test.ts`, `proof/register-link.sh` (passed on PostgreSQL 17). Review R3 found 7 important in 7.03 and 10.01 together |
| 10.02 | In progress | `start.test.ts`, `new-request.test.ts` |
| 10.03 | Server matrix done, client proof in the tree | `measure.test.ts`, `features/workspace/__tests__/access.test.ts` |
| 11.01, 11.02 | In progress | `applications.test.ts`, `app-figures.test.ts`, `admin-apps.test.ts`, `proof/everyday.mts` |
| 12.01, 12.02 | Done | `package.test.ts`, `hub/test/application.test.ts` |
| 12.03, 12.04 | Built, final browser pass pending | `app-install*.test.ts`, `page-resource.test.ts`, `schema.test.ts`, `sdk.test.ts`, `docs/examples/nghi-phep` |
| 13.01 | In progress | `app/test/applications.test.ts` |
| 13.02 | Script not written yet | Needs flowable/flowable-rest:7.1.0 and postgrest/postgrest:v12.2.3, which are absent. Downloading them awaits the owner's approval |
| 13.03, 13.05 | Not started | |
| 13.04 | Started | `proof/records-load.mts`, numbers not recorded yet |

Check when work paused on 2026-12-22: typecheck clean, app 5,419 passed and 0 failed, hub 97 of 97, `scripts/test-sql-local.sh` and `proof/register-link.sh` passed. No live Flowable was involved.

## Continue here

1. Finish 10.02, 11.01, 11.02 and 13.01. They stopped mid-task. The tree compiles and its tests pass, but the browser proofs were not repeated after the last edits.
2. Run every browser proof on a tree nobody is editing: `application`, `app-publish`, `page-builder`, `everyday`, `navigation` and the earlier-version scripts. `page-builder.mts` failed once and then passed seven times, cause unproven.
3. Ask for a second review of the fixes to R1, R2 and R3, above all the black box, /match, register_retry and the past-handler rule.
4. Write `proof/applications.sh` and `PHASE_13.md`, then run 13.02 once the images are approved.
5. Update USER_GUIDE, ADD_A_PROCESS and the screenshots, then review the whole branch.

## Known limits found so far

- Nothing in phases 7–13 has run against a real Flowable. The lookup by business key after an uncertain start and the historic queries are the riskiest parts.
- A register that is linked to a parent register cannot receive cases yet.
- The Canvas has no phone editor. Administrators can view a published application on a phone, and edit from a tablet width up.
- In a workflow that loops, some data entered in a later round cannot be told apart from an earlier one.
- The assistant's own start path may still lack a stable request id. MCP has one.

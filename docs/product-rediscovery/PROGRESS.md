# Phases 7–13 · Progress ledger

Tasks are defined in the [implementation plan](IMPLEMENTATION_PLAN.md). A box is ticked there only after the evidence below exists.

Baseline at 75f1c955: app 4,935 tests with 3 failures, hub 92 of 92, typecheck and build pass in both. The three failures came from the checkpoint itself: the web copy of the reserved object names lacked giaoDien (two tests), and solution.ts compared an end id directly.

| Task | State | Evidence |
| --- | --- | --- |
| 7.01 | Done | `app/server/studio/__tests__/app.test.ts`, `solution.test.ts` |
| 7.02 | In review | 94093a15 · `generic.test.ts`, `generic-routes.test.ts`, `app/sql/tests/047_studio_generic_test.sql` |
| 7.03 | In progress | 66b5428c · `canvas/__tests__/reads.test.ts`, `requests/__tests__/read-rules.test.ts` |
| 7.04 | Gallery and settings done, publishing from the Canvas in progress | d7ebd9b7 · `app-workspace.test.ts` |
| 7.05 | In progress | |
| 8.01 | In review, history of staff steps in progress | b021bed4 · `app/server/workspaces/__tests__` |
| 8.02, 8.03 | In progress | 52aec204 |
| 9.01 | In progress | c3c3ad82 · `page-builder/__tests__`, `proof/page-builder.mts` |
| 10.01 | Follow-ups in progress | 3012a8b8 · `link.test.ts`, `record.test.ts`, `proof/register-link.sh` |
| 12.01, 12.02 | Done, install path pending in 12.03 | 64aae02f · `package.test.ts`, `hub/test/application.test.ts` |

Integrated check at c3c3ad82: typecheck clean, 5,189 of 5,193 app tests pass. The three failures are repository conventions (explicit any, literal end ids in a fixture, undocumented routes) and are assigned. Hub 96 of 96.

## Known limits found so far

- The lookup by business key after an uncertain start has not run against a real Flowable. Covered by 13.02.
- A register that is linked to a parent register cannot receive cases yet.
- The Canvas has no phone editor. Administrators can view a published application on a phone, and edit from a tablet width up.

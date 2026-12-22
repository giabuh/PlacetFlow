# From a register to scheduled work

2026-12-21 · [D14–D16](DECISIONS.md) · Proposals for the next design round

## One example, three useful stopping points

1. A company administrator creates an equipment register with a serial number, responsible team, next inspection date and notes. Employees edit permitted cells in a grid. The register is useful by itself.
2. The administrator adds a daily schedule. At 08:00 in the selected time zone, find equipment due for inspection and notify the responsible teams. There is no human start form. A reminder is an automated action.
3. A technician requests retirement of an asset. That action starts a workflow which verifies authority and records the decision. Protect the status field against direct edits through the grid, imports and API. A user can still edit a note without opening a retirement case.

These scenarios test in-place evolution of one register. All three share the same equipment IDs. Only the last one needs a human decision.

## Current constraints

* The [canvas model](../../app/server/canvas/model.ts#L41) attaches deadlines to selected steps. The [BPMN validator](../../app/server/workflow/validate.ts#L156) rejects timer starts. A deadline on an existing run cannot start tomorrow's inspection. Evaluate a scheduled trigger against the existing execution path before changing the validator.
* [Hub validation](../../hub/src/worker/rules.ts#L109) requires a process. The [local parser](../../app/server/goi/parse.ts#L138) and [installer](../../app/server/goi/install.ts#L82) can load sources without processes but still expect organization files. This gives a starting point for import. A user-editable register with views and permissions needs additional support.
* [Baserow community templates](https://baserow.io/user-docs/community-templates-overview) allow sharing a database or automation separately. Its [trigger documentation](https://baserow.io/user-docs/automation-triggers) illustrates reacting to selected field changes. Consider both when packaging a register and deciding which edits should start a run.

## Proposed boundaries to test

* Keep one package category for reusable business solutions. Permit a register, a workflow or a combination. List individual node types, UI components and themes separately. Resolve dependencies from the included resources. Exclude customer records, secrets and live access grants.
* Publish a register's edit rules alongside its views. Default to a validated, audited write for an ordinary edit. Require a workflow for a protected action. Apply the same rule to all entry points and prevent recursive events.
* Treat the schedule as a trigger and each firing as a distinct occurrence. Preview the next executions in local time. Installing or updating a Hub template must not silently start jobs, expose a page or authorize external writes.
* Test a duplicate firing, an outage, an overlapping run and an update while a previous run is waiting. A retry should never duplicate an already delivered reminder. If the provider cannot confirm delivery, surface the uncertain outcome.
* Test a Hub update after the company has changed the reminder recipient and renamed a column. Preserve compatible edits and show conflicting changes. Keep installation, activation and migration of open runs separately observable.

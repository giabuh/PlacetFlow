# Phase 1A · Employee task journey

The [implementation plan](IMPLEMENTATION_PLAN.md) starts with the existing Vue routes, Fastify task API and Flowable engine. This increment covers assigned work. Authoring, release management, a register and a Hub round trip remain in phase 1B and later phases.

## What changed

Employees see a case label and step together with the appropriate action. The list shows when each task arrived. The process and step filters stay in the route. Search text stays in memory across the trip to a task, then clears when the employee leaves this journey. Staff-only lists omit approval tools. Opening a task separates permitted context from the fields to complete. Starting and completing a request use the same field validation and submit lock.

The staff example uses two distinct enrollment identifiers for siblings sharing one phone number. The phone is context. It never selects the case. In this example the permitted title contains the enrollment identifier. A stable register link still belongs to phase 1B.

| Screen | Desktop | Phone |
| --- | --- | --- |
| Assigned work | [1440 px](proof/employee/inbox-desktop.png) | [390 px](proof/employee/inbox-phone.png) |
| Placement step | [1366 px](proof/employee/form-desktop.png) | [390 px](proof/employee/form-phone.png) |

These captures show the current app with synthetic fixture data. The existing [design system](../design/DESIGN_SYSTEM.md), active theme, navigation vocabulary and shared controls remain in place. The current theme and control components take precedence where older examples in the guide differ. Impeccable's first-viewport checks passed at both inbox widths. A review found an off-screen focus risk on long forms. After correction, pressing Enter on the jump control focused the first input at y=404–440 in a 390 × 844 viewport with 34 fields.

## Transitional field policy

An optional BPMN string data object with matching ID and name `taskFields` carries JSON for the deployed version. This example grants the placement step access to two pieces of context and one writable field.

```json
{
  "placement": {
    "read": ["title", "phone"],
    "write": ["lop"]
  }
}
```

* Each key names an existing user task. A listed step can read the union of its two lists and write only existing writable fields in its write list. Writable required fields and the decision must remain available. An explicit unreadable flag takes precedence.
* Unlisted steps retain their existing form access. A policy on one step does not restrict other steps. Engine identity, sender and routing metadata remain available to an authorized holder. The legacy Canvas opens definitions carrying this policy for inspection only. The later authoring model must preserve the policy on round trip.
* The API filters fields, linked columns, prior staff values, change history and attachment keys. It withholds derived advice and impact narratives for restricted steps. Task submission rejects any extra key, including keys clients previously expected the server to ignore.
* This policy covers the employee task journey. Separate reports, exports, register grants and public routes need their own later acceptance checks. An already rendered screen cannot retract information an employee has seen. The server rechecks access on subsequent requests.

## Evidence and reproduction

Run `npm test`, `npm run typecheck` and `npm run build` in `app`. The workflow and file suites check unauthorized reads, a role change, attempts to submit an extra field, restricted downloads, stale tasks and two process versions. The Vue suites cover staff, review, supplement, required input, repeated submit, prior attachments and term customization.

For a browser walk-through, run `npm run dev:mock -- --host 127.0.0.1 --port 5191` in `app`. Use the printed port. Open `/?staff=1#/viec` for placement, `/?as=ctsv#/viec` for reviews and `/?as=sv#/viec` for supplementary information. At 320, 390 and 1366 px, keyboard tests opened the correct case, recovered from missing and fractional inputs, saved it once and returned to a filtered queue. The browser checks also covered empty results, pagination, the new-request form and avoiding overlap with the assistant at its default position.

The [two-session check](proof/employee-task.mts) needs Docker, the app dependencies, Playwright and Chromium. Keep the local Vite server running. From the repository root run the following command, adjusting the port if necessary. Set `PLAYWRIGHT_PATH` and `CHROME_PATH` when using a separately installed Playwright package and Chrome executable.

```sh
VITE_PORT=5191 node docs/product-rediscovery/proof/employee-task.mts
```

The check runs a disposable Flowable 7.1.0 container with in-memory H2 on a loopback port. The browser sends task operations to the existing Fastify handlers using in-process injection. The test supplies identities, ancillary screens and services. Keycloak login, token propagation and a production database are outside this check.

The run deployed a placement step and started two instances. Neither raw task responses nor the rendered page exposed the fee. A submitted fee override returned HTTP 400. Two sessions opened the same task. Removing the second user's staff role denied access with HTTP 403 and the rejected submission returned that user to an empty filtered queue. The first user completed the task, the other enrollment remained, and a read of the closed task returned HTTP 404. The container was removed.

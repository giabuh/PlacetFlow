# First milestone proposal

Scope selected in [D34–D36](DECISIONS.md). These scenarios span several increments. The [implementation plan](IMPLEMENTATION_PLAN.md) defines their delivery order within PlacetFlow.

## Recommended demonstration

An administrator creates an enrollment workflow, connects it to a student register, customizes guest and staff views, and releases a mobile layout change while a payment change remains in draft. A second example uses an equipment register and a scheduled reminder with no human tasks. The second example checks whether the same tools work outside an approval or enrollment scenario.

## Evidence to collect

| Question | Existing evidence | Next check |
| --- | --- | --- |
| Can an administrator build a useful workflow? | The [Studio checks](prototype/studio/verify.cjs) exercise dragging onto an edge, editing fields, undo and simulated outcomes. | Observe a new administrator doing the [walkthrough](31_ADMIN_JOURNEY.md) without coaching. Record time and help requests. |
| Can a designer customize the actual generated interface? | The offline prototype has predefined roles and visibility. | Change a field, action and mobile layout in the shared editor. Preview as a guest and two staff roles. Verify the overrides survive a workflow edit. |
| Will the application enforce the design? | The [engine probe](27_ENGINE_REVIEW.md) covers isolated execution. | Run a saved JSON release through Fastify, PostgreSQL and Flowable. Verify field permissions in server responses and correct release selection for old and new cases. |
| Can another organization reuse it? | Existing Hub packs declare dependencies separately. | Import into a clean test workspace. Preview missing dependencies, map roles and connections, and verify that a draft sends nothing. |

## Release test

1. Publish enrollment v1 in a test environment. Start a case and leave it waiting for accounting.
2. Remove the accounting step in a draft. Leave its custom button unresolved.
3. Publish an independent guest-page layout change against the active workflow. Verify the old case can still complete and the conflicting draft stays private.
4. Add a button that references a new draft action. Require its dependency or reject the incompatible page release. Resolve the conflict and publish the compatible changes together.

## Delivery

Build the enrollment path directly in the existing application. Include a minimal Hub round trip in the first release. Add equipment reminders as the automation check. Use existing simulations for regression coverage and verify authorization, delivery and release consistency in an isolated integrated environment.

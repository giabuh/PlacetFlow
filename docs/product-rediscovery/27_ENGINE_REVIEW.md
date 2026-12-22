# Flowable and the existing PlacetFlow backend

2026-12-21 · Research for [D17–D20](DECISIONS.md) · Recommendation pending discussion

## Evidence from Flowable 7.1.0

Run `rtk python3 docs/product-rediscovery/proof/flowable-capabilities.py` from the repository root with Docker, Python 3 and requests. The [probe](proof/flowable-capabilities.py) creates a temporary container on a random loopback port, uses synthetic processes and removes the container on exit. It uses the project's engine image with an in-memory H2 database. It bypasses the application entirely and makes no requests to the project deployment.

| Experiment | Observation | Design implication |
| --- | --- | --- |
| Split into a review task and a call to an inspection workflow. Finish review first. | Both tasks appeared. Parent and child remained active until inspection completed. Then both finished. | Keep the existing engine as the first candidate. Track every active task and its branch. |
| Deploy a process with a two-second start timer. | The engine created a task without a manual start request. | A draft import must never deploy such a definition. This test covers a one-shot timer only. |
| Start a parent waiting before a call to child v1. Deploy child v2 under the same key. Resume the parent. | The unpinned call opened the v2 task. | Pin the child version when publishing the parent to preserve D16. Parent versioning alone does not freeze its dependencies. |
| Deploy both definitions together, restrict inputs and outputs, and set `flowable:sameDeployment="true"`. | The earlier parent selected the first child and a new parent selected the second. Only the declared values crossed the call. | Studio uses this binding for its optional accounting and placement child. |

The [Flowable documentation](https://www.flowable.com/open-source/docs/bpmn/ch07b-BPMN-Constructs) describes timer starts and call activities. Evaluate explicit release-specific child keys and same-deployment binding for bundled workflows. Confirm rollback, permissions and continued availability of old dependencies before selecting a strategy.

## Boundaries in this repository

* [ADR 0005](../adr/0005-flowable.md) keeps engine access behind the backend. [ADR 0011](../adr/0011-khung-ve-tap-con-bpmn.md) makes the BPMN/DMN package authoritative. Keep the existing workflow representation for the first experiment. A proposed application manifest would reference these definitions alongside pages, schemas, triggers, grants and exact dependency versions. Each editable rule should have one owner.
* [Canvas checks](../../app/server/canvas/structure.ts#L87) expect one start. Map multiple authorized triggers onto the same typed workflow input. Keep their source, caller and occurrence identifiers. A schedule needs an explicit service identity. This allows multiple user-facing entry points without duplicating the execution graph.
* The [validator](../../app/server/workflow/validate.ts#L25) excludes call activities and parallel gateways and restricts timers. Expand supported constructs narrowly with corresponding import, export, simulation and permission checks. Do not accept arbitrary executable BPMN from community packages.
* The [deployment path](../../app/server/workflow/deploy.ts#L87) expects a single BPMN and pins decision tables. Resolve the application dependency graph before activation. Reject unresolved child references and circular calls in the first experiment. Never replace a shared live dependency while installing a draft.
* [Request screens](../../app/server/requests/routes.ts#L246) select one current task. [Approval handling](../../app/server/requests/access.ts#L174) updates shared process state. The [simulation](../../app/server/canvas/try.ts#L234) walks one path. Parallel work needs a set of active tasks, branch-specific results and tests for concurrent completion. Preserve task-level authorization and history.

## First integration test to consider

Use the existing equipment register example. Start one inspection manually or by schedule, call the same versioned inspection node, and expose pending tasks to authorized users. Install a newer node into a draft while a case waits. Verify that the draft causes no execution, the waiting case calls the old child, new cases use the chosen release after publication, and a repeated trigger cannot create duplicate work. Repeat with two independent branches and an interrupted retry.

This review does not establish production performance, recurring schedule reliability, PostgreSQL behavior, task authorization or safe migration. See [the implementation and its limits](PHASE_4.md) for the subsequent application work.

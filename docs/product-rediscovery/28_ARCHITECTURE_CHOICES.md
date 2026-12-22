# Architecture choices for the existing application

2026-12-21 · [Decisions D21–D24](DECISIONS.md) · Baseline 12fcfe10

## Keep Flowable and own the authoring format

[ADR 0018](../adr/0018-json-workflow-source.md) selects JSON. The current [CanvasGraph](../../app/server/canvas/types.ts#L293) already describes nodes, edges, groups and notes. [graphToPackage](../../app/server/canvas/write.ts#L153) and the [bundled examples](../../scripts/build-bundled.mts) establish a compilation path. Extend that path before creating another representation.

1. Save versioned JSON with stable identifiers and editable component bindings. Reopen the saved JSON directly. Keep imports separate from ordinary editing.
2. Resolve exact dependencies. Validate node settings, inputs, permitted actions, target pages and relationships. Reject unsupported behavior explicitly. Compile and validate execution artifacts on the server.
3. Keep the source revision, compiler version, dependencies and exact deployed definition IDs together. [Current deployment](../../app/server/builder/routes.ts#L120) reads the latest version after deployment. [Submission checks](../../app/server/requests/access.ts#L148) also consult latest. Bind new runs to an explicitly active release, retain stale-form rejection and keep preview isolated. Never deploy live timers while staging a draft.
4. Test an interrupted publication, a concurrent publish, an old case calling a pinned child, and a rollback. Existing runs keep compatible execution artifacts. No old demo data migration is required.

An independent execution engine would have to recover waiting cases after a restart, coordinate parallel paths, retry failed external actions, and maintain task history. The [isolated Flowable experiment](27_ENGINE_REVIEW.md) supports retaining the existing executor. Reconsider if a representative workflow cannot be compiled with correct behavior or measured operational constraints are unacceptable.

## Q26 C · Vue host and bounded React experiment

Keep Vue as the default host. The tracked application contains 171 Vue files under app/web/src, including 65 in the canvas feature. The [offline bridge](prototype/studio/bridge.tsx) mounts Vue from React and shares undo state. Embedding React in the authenticated Vue application would reverse that relationship. The prototype does not establish ongoing support costs.

[Stack Overflow's 2026 survey](https://survey.stackoverflow.co/2026/technology/data/web-framework) reports use by 41.5% of respondents for React and 17.2% for Vue among 10,281 responses. This measures adoption. It cannot predict migration cost in PlacetFlow.

If a React-only library provides a concrete advantage, compare one lazy-loaded page editor against a Vue implementation of the same task. Keep routing, identity and publication in the existing host. Use a single typed draft and event API. Compare first load, memory after repeated navigation, keyboard behavior, undo, permission checks, preview fidelity and maintenance effort. Use the result to remove the experiment, retain a bounded integration or migrate whole routes incrementally. See [React's integration guide](https://react.dev/learn/add-react-to-an-existing-project) and [Vue custom elements](https://vuejs.org/guide/extras/web-components). Component interoperability does not isolate untrusted code.

## Q28 A · Modular Fastify backend

Organize the existing [Fastify application](../../app/server/index.ts) into modules with explicit interfaces. Use [Fastify plugin scopes](https://fastify.dev/docs/latest/Reference/Plugins/) for internal organization. Keep the [community worker broker](../../app/server/plugins/broker.ts), Flowable and identity services separate. A community plugin should never become a privileged Fastify plugin through installation.

Publishing a release coordinates definitions, dependency checks, authorization and activation. Making each a remote service introduces more failure and recovery paths. Extract a module when independent scaling, failure isolation or ownership justifies it. A queue of long-running jobs is a candidate if measurements show API impact. Track queue delay, retries and API latency first. See [Microsoft's microservice trade-offs](https://learn.microsoft.com/azure/architecture/microservices/).

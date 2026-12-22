# Phase 5 · Community resources

## 5.01 · A portable two-operation SDK

The [author guide](../guides/SDK_V2.md) builds a standalone Node worker from a new directory. The example calculates the next service date and branches on the remaining days. The [offline exercise](proof/sdk.sh) checks refusal to overwrite an existing directory, all three destinations and a rejected date. [Contract tests](../../scripts/sdk.test.mts) compare the SDK types, exact operation lookup and broker validation. The local broker uses synthetic credentials. No worker image, credential or package has been published externally.

## 5.02 · Resource discovery and private registers

The [catalog](proof/hub/discovery.png) derives seven categories from approved content. Multi-process BPMN packs keep the existing installer. The test business application contains three workflows. An enrollment application uses application.json. A register, inspection template, layout component or palette uses one resource.json. Node integrations keep plugin.json. [The API tests](../../hub/test/api.test.ts) cover moderation, category filtering, ZIP downloads and a data-only pack. Categories describe the contents, not a guarantee of local compatibility.

Apply [045](../../app/sql/045_register_template.sql) after 044. In **Sổ dữ liệu**, export the columns and optionally the two reminder column references. The schema excludes rows, schedules, grants and connection settings. Authors still need to review public labels. The [mobile exercise](proof/resource.mts) uses the built Hub, a disposable local catalog, synthetic author and reviewer accounts, and the mock app. It filters the multi-workflow application and the automation, downloads a ZIP, [previews its columns](proof/hub/template.png), then creates an empty private register. The separate [database exercise](proof/registers.mts) verifies role checks, the retained base template and the disabled schedule. The component and theme formats are declarative presets. Support for applying them is tracked separately in 5.06.

## 5.03 · Dependency and readiness checks

Hub inspects each workflow's plugin declarations, deduplicates them and rejects conflicting pins across workflows. The local installer follows each pack → workflow → operation → installed worker path even when the summary omits it. It validates the exact version, action and local enablement. No supported plugin can request a nested installation. Connection domains appear as review warnings. Local administrator checks and per-route permissions still apply. No new worker or grant is installed automatically.

[Broker tests](../../app/server/plugins/__tests__/broker.test.ts) exercise matching and mismatched polls and expiry. Readiness means a successful authenticated acquisition request on this BFF within 90 seconds, including an empty queue. It is a self-report, not code attestation. Updated installations and BFF restarts require a fresh poll. An older schema 1 worker can poll without a version and receives a warning. Schema 2 pack installation requires the matching version header. In a replicated service, an unobserved poll fails closed on the current replica.

The [installer tests](../../app/server/goi/__tests__/goi.test.ts) verify preflight failures with zero writes, insufficient privilege, interrupted installation and the list of accounts already created. Existing multi-workflow installations remain incremental. After a failure, review the completed steps and first-use credentials before repeating the preview. The system does not roll back existing people or departments.

## 5.04 · Updating an installed register

Select **So sánh bản mới** and open a newer resource for the same package. Compare the original template, local book and incoming labels. [Choose a side](proof/hub/upgrade.png) for every conflicting name. Column positions identify fields in this format. The [merge](../../app/server/registers/upgrade.ts) rejects changes of type, required state, size and detectable moves. A complete rename cannot prove column identity, so only display labels can be applied. No row values are transformed or moved.

Confirming the comparison changes names and the saved template in one revision. Active reminder settings and grants keep their original values. An incoming column suggestion never edits a running schedule. Change those settings explicitly under **Nhắc kiểm tra**. Detaching keeps the local book. The owner can restore the last template operation, including a detach. This single undo slot is replaced by the next template action. It never restores rows, rights or a previous schedule.

The [isolated test](proof/registers.mts) covers a concurrent stale write, a local name conflict, preserving a separate column rename, actual sharing and schedule settings, and restore. The [browser test](proof/resource.mts) repeats the choices and detach on a phone. This first three-way editor covers register and inspection templates. It does not merge arbitrary BPMN graphs.

## 5.05 · Execution boundary

Studio accepts declarative JSON for a closed set of layouts and palettes. Author text is parsed as data and rendered as text. There is no arbitrary JavaScript, HTML, dynamic CSS, network operation or component import from the package. A trusted parser worker receives only the input string, limited to 16 KB, and is terminated after 2.5 seconds. This bounds validation work. A worker alone would not safely isolate arbitrary code. The main thread checks the returned declaration again and the server validates the page on draft save and release. [Tests](../../app/web/src/features/canvas/__tests__/preset.test.ts) cover timeout, data sent to the reader, a forged response and disallowed fields.

The inspection formula accepts typed column references only and runs over a bounded list. Plugin code remains in an operator-managed process outside Studio. The broker limits input, output, task ownership and polling. Operators must enforce egress, CPU and memory restrictions at deployment. Running arbitrary community code inside the application remains disabled.

## 5.06 · Page accents and custom clients

Under **Trang xếp lớp**, open [Giao diện từ Hub và trình sửa JSON](proof/hub/preset.png). Review the component or palette, apply it to the draft and check the normal impact report. There are three accent choices for headings and highlighted notes. Replacing a component preserves the current palette. These settings are scoped to the published placement page. Organization branding and custom navigation are still future extensions.

The framework-free [placement client](../examples/placement.mts) exports `mountPlacement(root, taskId, request)`. The source uses browser-compatible JavaScript syntax. Serve its contents as a JavaScript module with the JavaScript MIME type, as the Chrome exercise does. Supply a host request function with the signed-in employee's session. It should GET the given relative API path when no second argument is present, POST JSON otherwise, return parsed JSON and throw an error with the response status on failure. Reuse the [task endpoints](../API_REFERENCE.md). Keep credentials in the host. The example deliberately refuses other forms and steps requiring passkey confirmation. The [Chrome exercise](proof/external.mts) uses the isolated BFF, synthetic identities and real Flowable tasks. It confirms denial for a stranger, no fee or receipt in the response, rejection of a forged fee and exactly one allowed submission.

## 5.07 · Optional suggestions

The Studio assistant can suggest the two data labels, heading, completion button and next page for enrollment. It explains the operation list and returns diagnostics from the existing impact checker. It sends fixed identifiers and selected intent to the configured model. No user text, role assignments, rows or graph descriptions enter the prompt. The model cannot change group assignments, data types, payment or execution logic. The proposed page passes normal draft validation and impact checks. The response never writes to storage. A changed draft invalidates a previous suggestion.

[Tool response tests](../../app/server/studio/enrollment/__tests__/proposal.test.ts) use deterministic responses, invalid tool arguments and a provider outage. Run [the browser journey](proof/accounting.mts) with AI_CHECK=1 to decline then accept a simulated proposal. Without the flag, complete the same journey manually. Actual model quality, general register generation and arbitrary workflow rewiring have not been established. The installation, configuration, version review and upgrade exercises use synthetic authors and reviewer identities. Independent external author testing remains outstanding.

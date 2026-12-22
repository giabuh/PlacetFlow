# Phase 2A · Low-code workflow authoring

This increment covers [2.01–2.05](IMPLEMENTATION_PLAN.md#2a--low-code-authoring-in-the-existing-canvas) on `super-upgrade`. Administrators use the existing Vue Canvas. The employee workflow screens and the enrollment template from [Phase 1B](PHASE_1B.md) keep their existing contracts.

## Try the editor

Start the mock server from the repository root.

```sh
cd app
npm run dev:mock -- --host 127.0.0.1 --port 5196 --strictPort
```

1. Open [Canvas as an administrator](http://127.0.0.1:5196/?as=admin&instant#/khung-ve) on a desktop. Start a blank workflow. The optional guide explains the current form submission trigger. Hide the guide and insert **Nhập thông tin**.
2. Use the plus on the incoming edge, press `/` on the focused board, drag a connection to empty space or drop a palette item on the edge. Choose **Kiểm tra mã học viên**. The [continuation dialog](proof/canvas/branch.png) names the adjacent steps. Confirm which outcome should continue to the existing destination.
3. Double-click the new step. The [inspector](proof/canvas/settings.png) shows the operation's required fields and outputs. The unused outcome has its own plus button. This deliberately incomplete example still needs input data, destinations and workflow settings before publication.
4. Choose compact or detailed cards, or leave automatic display enabled. Automatic detail starts at 115% zoom. The preference belongs to this browser.
5. Open **JSON**, rename the plugin node and check the draft. Review the [single changed value](proof/canvas/json.png), apply and undo. An invalid reference blocks the edit. The local draft can retain existing findings while the administrator works. Publication still runs its full validation.
6. Copy a staff step and its plugin consumer into another workflow. Copied field IDs that would collide are reassigned together with their typed references. Copying only the consumer reports missing plugin input fields. Check the destination's findings for remaining mapping issues. Existing grouping, notes and layout remain available.

## Implementation boundaries

- **Plugins.** [Schema 2](../schema/plugin-v2.schema.json) supports 1–20 actions per package. Each declares its own settings, reads, writes, outcomes and sample result. [The shared resolver](../../app/server/plugins/operations.ts) requires an exact operation and version. The Canvas reader and writer, publication validator, simulator and broker use that contract. The installed package cannot be replaced while deployed workflows still depend on its pinned contract. Schema 1 retains its previous single-action behavior.
- **Editing.** The [insertion model](../../app/web/src/features/canvas/model/insert.ts) produces one undoable edit including the chosen continuation and any required movement. The [JSON editor](../../app/web/src/features/canvas/components/JsonEditor.vue) compares both normalized graphs through the Canvas check endpoint. It blocks new errors and stale edits before applying one graph swap. The preview displays the first 100 differences and the total count.
- **Scope.** Authoring remains desktop-only. The [phone view](proof/canvas/phone.png) preserves desktop guidance. The mock catalog includes the training example. A live installation needs an installed package and a matching worker. The sample runs locally and has no published image. No community release, live connection, production deployment or database migration is part of this check.
- **Next.** Tasks 2.06–2.08 cover impact analysis, selective activation and recovery, and simulation replay. The fixed enrollment template remains separate from arbitrary Canvas operations.

## Reproduce the checks

Run the commands from the repository root. The browser proof needs the mock server above, Playwright and a Chromium browser. Set `PLAYWRIGHT_PATH` to a local Playwright module and `CHROME_PATH` to a browser executable if they are outside the default installation.

```sh
node docs/product-rediscovery/proof/insert.mts
bash docs/product-rediscovery/proof/canvas/plugin.sh
(cd app && npm test && npm run typecheck && npm run build)
(cd hub && npm test && npm run typecheck && npm run build)
```

- [Browser proof](proof/insert.mts) checks all four insertion paths with the second outcome selected, undo, redo, operation-specific controls, display preference, malformed JSON, missing targets, a single rename and staff and phone restrictions. These browser checks use synthetic data and the mock API.
- [Worker proof](proof/canvas/plugin.sh) combines the existing Node worker with [example logic](proof/canvas/logic.mts) and the [shared manifest](../../app/server/plugins/__tests__/fixtures/training-tools.json) in a temporary directory. The CLI uses a loopback broker. The same code returns valid for mixed format and invalid for digits only. Two sessions at 150000 produce 300000. An unknown action is refused. The [author guide](../guides/VIET_PLUGIN.md) describes the interface.
- [Publication tests](../../app/server/canvas/__tests__/plugin-block.test.ts) cover BPMN round trips, missing actions, incorrect versions, invalid settings and simulated outcomes. [Broker tests](../../app/server/plugins/__tests__/broker.test.ts) reject another action's output. [Hub tests](../../hub/test/rules.test.ts) validate the same manifest and reject duplicate IDs.
- [Grouping tests](../../app/server/canvas/__tests__/groups-persist.test.ts) compare the deployable package before and after grouping and verify that view metadata survives export. [Clipboard tests](../../app/web/src/features/canvas/__tests__/clipboard.test.ts) cover field collisions, operation pins and missing inputs.
- **Impeccable review.** The existing [design system](../design/DESIGN_SYSTEM.md), shared controls and legacy Canvas tokens were preserved. A separate Codex reviewer used the Impeccable fallback checklist on three desktop states at 1440 × 900 and the phone guard at 390 × 844. The verdict was **ship** for the two corrections reviewed. The free-outcome label clears the connected curve and both settings placeholders measure 7.8:1 against white. The screenshots document the updated interactions, which intentionally change Canvas pixels.

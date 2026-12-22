# From a register to a community node

Design discussion after D24 · [D25–D27](DECISIONS.md) confirm product direction. Detailed interaction examples below remain proposals.

## One workflow to test

Every morning, find equipment due for inspection, identify the responsible people, send each person a reminder, and display delivery status in the equipment register. The workflow must handle zero results, multiple recipients, missing contact details and a provider timeout after sending.

## Existing foundation

* [Manifest types](../../app/server/plugins/types.ts) describe a single set of inputs, outputs and outcomes per plugin. Input and output values currently support text and integers. [The sample plugin](../../plugins/mst-check/plugin.json) demonstrates two named outcomes.
* [PluginPanel](../../app/web/src/features/canvas/forms/PluginPanel.vue) generates settings from metadata. [Input choices](../../app/web/src/features/canvas/forms/plugin-options.ts) use start and staff fields. A scheduled workflow without a form needs direct references to earlier results.
* [Simulation](../../app/server/canvas/try.ts#L207) uses a declared example result and can select another outcome without calling the external worker.

## Proposed interactions for the confirmed capabilities

1. **Distribution.** One provider package could offer several individually discoverable node types. A workflow would reference the provider, operation and version. Installation should disclose the permissions for the chosen operations. Compare [Node-RED packaging](https://nodered.org/docs/creating-nodes/packaging).
2. **Data binding.** A designer could drag a typed field from an earlier result or select it by keyboard. Show a sample value and source. Bind by stable IDs, verify availability on each path, and flag removed or incompatible fields before publication. Compare [Activepieces properties](https://www.activepieces.com/docs/build-pieces/piece-reference/properties).
3. **Collections.** When a list is mapped to a single recipient, offer an explicit repeat block with a sample count. Empty input sends nothing. Keep results per item so a retry can target unresolved deliveries only.
4. **Effects.** Preview should use sample data by default. A separate integration test can target a configured test destination after explicit confirmation. For a provider timeout, check delivery status or use provider-supported deduplication before attempting another send.

The workflow owns the send action and the mapping to a delivery record. A page binds to authorized fields on the record. A page refresh must never resend the reminder. A provider update that removes the delivery ID must identify the broken mapping before activation.

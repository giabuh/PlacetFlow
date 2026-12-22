<!-- SPDX-License-Identifier: Apache-2.0 -->
# Author workflows in versioned JSON and compile to Flowable

For the in-place upgrade, versioned PlacetFlow JSON becomes the editable workflow definition, superseding the source-of-truth decision in [ADR 0011](0011-khung-ve-tap-con-bpmn.md). The backend compiles a validated release into BPMN and DMN for Flowable so the editor can preserve custom nodes, layouts and bindings without reconstructing them from execution artifacts. The restricted execution vocabulary and server-side validation remain in force.

## Consequences

Keep the exact source and resolved dependency versions associated with each release. Reopening a release reads its JSON. A supported BPMN import creates a draft and reports unsupported constructs. Changes to generated XML cannot silently overwrite the source.

This is the accepted target design. The current application still reconstructs graphs from BPMN.

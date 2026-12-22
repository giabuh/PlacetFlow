<!-- SPDX-License-Identifier: Apache-2.0 -->
# Keep Vue and a modular Fastify application

Vue remains the primary frontend, with a bounded React experiment for Page Builder to evaluate editor tooling without migrating the existing workflow canvas. Keep the business modules in one Fastify application because publication coordinates workflow definitions, dependencies, permissions and page versions. Preserve external services and isolated workers, and extract services when independent scaling or fault isolation warrants the operational cost.

## Consequences

Keep workflow definitions and node contracts independent of either UI framework. Compare the same page authoring task in both implementations before extending React adoption. Evaluate editing effort, preview fidelity, load cost, undo, authentication and maintenance together.

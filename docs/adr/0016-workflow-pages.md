<!-- SPDX-License-Identifier: Apache-2.0 -->
# Preserve page customizations across workflow changes

Administrators design pages while building workflows, and installing organizations can customize a community package. PlacetFlow generates default pages and reconciles later workflow edits with local changes, preserving compatible customizations and blocking publication on unresolved conflicts. Regenerating entire pages would discard local work, while maintaining completely independent pages would let obsolete actions survive workflow changes.

## Consequences

The designer needs an impact preview. Existing runs need compatible views after publication. An external frontend needs a way to learn about incompatible changes because PlacetFlow cannot rewrite independently maintained code.

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Publish compatible application changes together

Administrators must be able to ship a mobile layout fix while a workflow revision is incomplete. Each application resource can have a draft, and one publication selects compatible versions across the page, workflow, data definitions and dependencies. Reuse active versions where compatible, explain any required additions before confirmation and block activation on unresolved conflicts.

## Consequences

Publishing the page must not silently include an unrelated draft or grant new access. If a new button needs an unpublished action, offer to include its required changes or let the administrator revise the page. A failed release keeps the previous selection active. [ADR 0017](0017-workflow-upgrades.md) governs existing runs.

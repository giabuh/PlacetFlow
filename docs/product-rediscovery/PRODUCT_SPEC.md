# PlacetFlow product specification

Branch `super-upgrade` · 2026-12-21 · Target behavior agreed in [D00–D36](DECISIONS.md). Delivery order is in the [implementation plan](IMPLEMENTATION_PLAN.md). This document describes the target product.

## Outcome

A company administrator can turn a recurring job into a working application inside PlacetFlow. An employee can find the next task, see the context they are allowed to read, enter the requested information and understand what happened. A community author can distribute a reusable solution without editing the recipient's installation.

A complete solution can start as a register, a page, an automated job or a workflow. Keep the visual workflow central when a business action spans steps. A note edit or spreadsheet import need not start a case unless an administrator has configured that rule.

## First release boundary

Deliver a small working vertical slice in the existing app. An administrator edits a returning-student intake, staff find and complete placement through **Việc của tôi**, and a second test workspace imports the same definition into a draft through Hub. Use a real saved workflow, server-enforced permissions, a real task and synthetic records. Keep the initial layout controls small enough to verify end to end. Full visual composition, guest access, scheduled automation and community upgrades follow in later increments.

“View and fill” describes the employee journey through task detail and intake. It includes viewing existing case information, entering editable fields and choosing a permitted action. It does not imply that a new screen with that name must exist.

## Users and authority

| Actor | Can do | Boundary |
| --- | --- | --- |
| Company administrator | Create drafts, configure data and actions, preview, publish within authority | Increased access and privileged code require explicit authorization |
| Employee | Open assigned work, change allowed fields and perform published actions | No design rights implied by assignment |
| Guest or customer | Use explicitly exposed entry points and authorized status views | A record identifier alone grants no access |
| Community author | Package nodes, layouts and business solutions | Receives no local credentials, real records or company grants |
| External integration | Perform contracted operations with a scoped connection | Access is limited to the configured operation and permitted inputs |

## Product requirements

| ID | Requirement | Observable acceptance |
| --- | --- | --- |
| P01 · Authoring | Manual creation and optional AI use the same draft. Support optional guidance, four insertion methods, contextual settings, grouping, variable zoom detail and validated JSON editing. | Insert a check using each method. Undo restores the prior edges. Invalid JSON leaves the last valid draft intact. |
| P02 · Data | Create or reuse typed registers from Studio or a spreadsheet view. Support relationships, import, direct edits, protected actions, external sources and multiple views. | An existing student gains a second enrollment. An ambiguous match requires staff resolution. Editing through import cannot bypass a protected action. |
| P03 · Employee experience | Use one inbox across applications. Show the task, relevant record, next action and available timing information. Separate read-only context, editable inputs and outcomes. | Open a direct link, submit a valid placement and return to the filtered inbox. A second employee sees the task has closed. A denied user receives no protected record. |
| P04 · Pages | Generate human interaction views and allow independent pages, embedded panels and dialogs. Use shared blocks, themes, responsive defaults, device overrides and advanced styling. | A change to a guest form does not expose internal matches. A shared dashboard can invoke multiple workflows. An automated step creates no navigation item. |
| P05 · Access | Offer internal, role-specific, customer, guest, shared-link, password, OTP and expiring access modes. Apply current permissions on every read and action. | Revoking fee access removes it from pages, API payloads, search and export, including older cases. Published pages default to restricted access. |
| P06 · Automation | Multiple triggers map into a common input contract. Support schedules, events, webhooks, data operations, parallel work, calls, waits and reusable workflow nodes. | A manual run and scheduled run call the same inspection operation. Duplicate events do not duplicate business effects. |
| P07 · Testing | Provide sample runs, step inspection, selective retry and an explicit integration-test mode. | A simulation sends no message. An uncertain external delivery requires reconciliation before another attempt. |
| P08 · Publication | Show affected pages and roles, preserved edits, warnings and blocking conflicts. Publish compatible resources together. | A mobile-only fix ships independently. A new action with a missing dependency blocks publication and links directly to the reference. |
| P09 · Versions | Pin dependencies for a release. Keep old runs compatible. Offer migration preview and rollback for future starts. | An old case still calls its original child after a new release. Rolling back does not erase completed payments. |
| P10 · Community | Discover individual nodes, UI components, themes, workflows, automations, data templates and applications. Preview, resolve, install, customize, update or detach. | Install a package containing two uses of one node and another dependency. List the shared dependency once. A missing operation prevents activation. |
| P11 · Extensibility | A plugin may contribute multiple actions and triggers. Support visual workflow nodes, shared connections, isolated custom code and developer-owned frontends. | An independent author adds an operation using only the published contract. Its standard settings render automatically. |
| P12 · AI | Offer help with workflows, tables, mappings, pages, expressions, errors and explaining community content. Show proposed changes and allow rejection. | Complete both reference cases with AI disabled. Rejecting an AI suggestion leaves the current draft unchanged. |

## Employee experience acceptance

* **Find work.** Show actionable tasks first. Keep search, filters, history and links usable. Reserve bulk approval for eligible review tasks. Do not display approval-specific controls for data entry. Include meaningful loading, empty, filtered-empty and retry states.
* **Read and fill.** Start with the task purpose and record identity. Group permitted context separately from required inputs. Use labels from the published definition, inline errors, keyboard navigation, file controls and a clear primary action. Preserve entered values after a recoverable validation failure. Give mobile users the same actions without horizontal scrolling.
* **Finish safely.** Show the resulting state. Prevent duplicate submission. Recheck access and task freshness on submit. Distinguish a concurrent completion, a stale version and an uncertain response. Refresh the case before suggesting a retry. Preserve existing step-up checks and audit evidence.
* **Design consistently.** Preserve PlacetFlow identity. Carry the same typography, spacing, focus states and action hierarchy through the inbox, forms, tracking, navigation, administration and Hub. Prefer Vietnamese business terms in the product. Keep implementation details in advanced settings.

## Cross-industry verification

**A · Returning student.** Reception links one person to a new course. Two records share a phone number. Accounting can see the fee, teaching staff can see eligibility and select a class. A guest sees no internal search results. Test with and without the fee step. Verify history, local layout changes, task handoff and [selective release](32_FIRST_MILESTONE.md).

**C · Equipment.** Import equipment, edit a note directly, protect retirement behind a workflow, and schedule inspection reminders. Test an empty result, repeated event, missing recipient, partial delivery failure and a restart. The reminder needs no human page or approval. Use the same Studio and extension mechanisms as enrollment.

A and C are acceptance fixtures. Domain-specific field names, roles and actions belong to application configuration. See [earlier research targets](README.md) for proposed usability measurements. No customer usability result is claimed.

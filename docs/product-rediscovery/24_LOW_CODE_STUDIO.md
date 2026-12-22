# How administrators build workflows and pages

2026-12-21 · Design review · [Confirmed scope D07–D10](DECISIONS.md) · Interaction proposals below remain open.

## Recommendation

Keep direct manipulation of steps and connections. Redesign the work inside a step first. Test the same tasks on the existing [Studio prototype](prototype/studio.html) and a revised editor before choosing whether to replace the underlying canvas.

The offline [Chrome checks](prototype/studio/verify.cjs) passed at 1440, 1280, 1024, 768, 390 and 320 px. The suite exercises insertion on a connection, edits, undo, both example outcomes and role previews. Narrow viewports cover a smaller set of actions. This verifies prototype behavior only. No administrator has been observed using this design in this review.

## Where an administrator can get stuck

| Task | Evidence | Proposed response |
| --- | --- | --- |
| Insert a check between intake and assignment | [Insertion](../../app/web/src/features/canvas/model/insert.ts) reconnects the first output. A rejection may have no destination. | Show the proposed connection before drop. After drop, show “Từ chối → Chọn bước” on the canvas with a keyboard-accessible chooser. Keep incomplete drafts. |
| Ask staff to select a classroom | [ApprovalForm](../../app/web/src/features/canvas/forms/ApprovalForm.vue) uses approval language in shared assignment settings. [Studio](prototype/studio/main.tsx) offers a smaller set of new field types than the [full editor](../../app/web/src/features/canvas/components/FormBuilder.vue). | Label human steps by what the person does. Offer a choice field directly where the administrator is designing the page. |
| Send a receipt after enrollment | A connection orders steps. It does not identify the recipient field. | Select the recipient from earlier outputs or drag “Student → Email” into “To”. Show a sample value and source. Flag missing data on any incoming path. |
| Remove a payment step | The [sample model](prototype/studio/model.ts) hardcodes fee visibility. It cannot establish which customer pages, roles or reports depend on that field. | Preview affected links, actions, roles and reports. Preserve a local caption. Block publication on a broken reference. |

## Design to evaluate

1. **Workflow.** Drag steps onto the canvas or a connection. Offer the same action with a plus button. Label outgoing paths with business outcomes. Clicking a line edits its rule. Show unresolved outcomes where the administrator can fix them.
2. **Step.** For human work show who acts, the page they use and possible outcomes. For an automatic step show the operation, mapped inputs, sample output and failure behavior. Keep technical settings expandable in context.
3. **Page.** Open a full-width page editor from the selected step. Keep the workflow name, current step, role preview and return action visible. Restore selection and zoom on return. A shared history lets one undo reverse an insertion and its automatic connections together.
4. **Test.** Preview as a guest, receptionist or accountant using the same sample case. Explain missing access without showing the restricted value. Check actual permissions separately on the server.

## Design references

* [WordPress block editing](https://wordpress.org/documentation/article/work-with-blocks/) places common actions near the selected content and settings in a sidebar. [Block metadata](https://developer.wordpress.org/block-editor/reference-guides/block-api/block-metadata/) offers a model for discovering community components. [Pattern overrides](https://developer.wordpress.org/news/2024/06/an-introduction-to-overrides-in-synced-patterns/) illustrate retaining selected local changes. Workflow compatibility needs additional checks.
* [Make filters](https://help.make.com/filtering) put a condition on a connection. Keep a visible branch for several named outcomes and one place to edit each rule.
* [n8n data mapping](https://docs.n8n.io/data/data-mapping/data-mapping-ui/) lets authors drag earlier data into a parameter. Offer a searchable picker for keyboard users and long workflows.

## Open boundaries

* Can multiple workflows share a page and a record? A student profile could show enrollments, payments and refund requests. Removing an enrollment step should not remove the student.
* Can an administrator edit code inside Studio, or do developers supply code through components and external frontends? A controlled expression for a caption has a different scope from a script running with host access.
* Can one administrator install community code and publish a public page without a second reviewer? Distinguish authoring rights from privileges to expose data or execute code.
* How does a community update interact with a local change? Compare the installed base, the local copy and the incoming release before accepting an update.

## Usability check

Give an administrator a returning student's enrollment and a second task involving a repair intake. Ask them to add a branch, pick a field from an earlier step, customize a guest page, and remove a referenced step. Record where they seek help, whether they can explain both paths, whether they spot unresolved references and whether they correctly predict what each audience can see. Compare the existing and revised designs with task order rotated.

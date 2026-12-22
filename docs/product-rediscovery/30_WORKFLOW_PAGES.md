# Page Builder decisions through a returning student's enrollment

[D28–D30 and D33](DECISIONS.md) confirm page creation, responsive layouts, audience-specific access, component actions, impact review and selective publication. The example assignments below illustrate one organization.

## Existing seams

[NewRequest](../../app/web/src/features/requests/NewRequest.vue#L192) renders definition fields inside a fixed two-column form. [TaskDetail](../../app/web/src/features/requests/TaskDetail.vue#L487) chooses a submit label from task mode. [LaySoForm](../../app/web/src/features/dich-vu/LaySoForm.vue) renders a one-column queue form. Preserve field validation, uploads and server checks when extracting reusable controls. A queue ticket is a specialized feature.

## One workflow, several audiences

| Audience | Default view to propose | Authorized action | Keep private |
| --- | --- | --- | --- |
| Guest | Course details and enrollment form | Submit contact information and course choice | Existing student matches, enrollment history and payments |
| Reception | Search, match and intake panel | Link an existing student or create a new record | Accounting notes |
| Accounting | Pending payments and payment detail | Record a payment for the selected enrollment | Unrelated enrollments |
| Teaching staff | Class assignment panel | Choose a class for an eligible enrollment | Payment amount and accounting notes |
| Returning student | Personal status page after authentication | View their own enrollment progress | Internal deliberations and other students |

The sample assumes a local organization has granted each action. Guest access requires explicit publication. The server must enforce record, field and action permissions even for a direct API call.

## Proposed authoring behavior

* Generate a usable draft for each human interaction. Offer it as a standalone page or an embedded panel in a shared workspace. Automated steps do not add pages to navigation.
* Edit using sections, responsive columns and reusable blocks. Offer both a shared layout with conditional sections and a separate audience-specific layout bound to the same actions.
* A button references an authorized action by stable ID. A click can submit a form, start a workflow or complete a task. A page refresh cannot replay a write. A role preview uses sample data.
* Show an impact report with automatic updates, retained overrides and blocking conflicts. A presentation-only change can have its own release if it still satisfies the workflow contract. Bind coordinated changes to one compatible release.

## Changes to test

| Administrator edit | Expected result |
| --- | --- |
| Rename the course field and move the submit button | Default captions follow the rename. A local caption and custom button position survive. |
| Add a required campus choice | Identify both intake paths. Require an approved public field or a valid default. Leave the live form untouched until resolved. |
| Remove the payment step | Identify the accounting panel, payment button and any eligibility condition. Block affected publication until fixed. Retain historical records. |
| Revoke access to fee details | Remove the value from the server response immediately, including on compatible pages for older cases. |

## References

[Budibase generated screens](https://docs.budibase.com/docs/quickstart) illustrate table-based defaults. [Baserow page settings](https://baserow.io/user-docs/application-builder-page-settings) illustrate route parameters and visibility. [Puck editor permissions](https://puckeditor.com/docs/editor/api-reference/permissions) demonstrate locking editor operations on individual components. Editor controls and runtime data permissions require separate checks.

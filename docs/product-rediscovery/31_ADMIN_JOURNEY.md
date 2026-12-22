# An administrator builds and revises enrollment

[D31–D33](DECISIONS.md) confirm the interaction and publication model. The walkthrough illustrates expected behavior. The existing prototype covers only some steps.

## First successful run

| Administrator action | Proposed Studio response | Check |
| --- | --- | --- |
| Choose manual creation and name the workflow “Enrollment” | Start with an empty workflow and an invitation to select a trigger. Offer optional guidance on the same canvas. An AI-generated draft opens in the same editor. | Dismissing guidance preserves the draft. |
| Add an enrollment form and select an existing student register | Show a sample record and distinguish a returning student from a new enrollment. | Two students sharing a phone number require staff confirmation. Guest intake never discloses matches. |
| Insert a fee check before placement | Preview the proposed insertion. When a decision has multiple outcomes, show which destination is kept and which still needs a destination. | Undo restores both the step and connections in a single operation. |
| Select the accounting step | Show the responsible role, fields, page and outcomes. Open advanced controls on demand. An automated notification instead shows its connection, input mapping, sample result and failure policy. | An administrator can identify who acts and where each outcome leads. |
| Edit the step page | Open the shared Page Builder with a sample case. Return to the same selected node and zoom level. | A mobile layout change keeps the same field and action bindings. |
| Simulate the enrollment | Preview the guest, accounting and teaching views. Highlight the current step and any missing input. | A second enrollment keeps the first one intact. The teaching response excludes the fee. No real email is sent. |
| Publish the application | Summarize pages, audiences, grants, connections and scheduled effects. Keep new public access explicit. | Only authorized actions and pages become live. |

## Revision that reveals a broken dependency

Remove the fee check after the accounting team has customized the payment button. Show the affected button and eligibility condition. Let the administrator open each reference directly, replace the action or remove it, and rerun the affected path. Preserve unrelated mobile layout changes. Existing cases retain compatible pages and current permissions.

## Confirmed interactions to verify

* Dismiss optional guidance and continue on the same canvas. Insert the same step via drag, plus button, connection drop and keyboard search. Compare the resulting workflow.
* Preview the default continuation on insertion and require an explicit choice for ambiguous paths.
* Use the side panel for quick settings and a larger editor for layouts and complex mappings.
* Collapse a group, change zoom and restore the view. Verify that the execution order is unchanged.
* Apply a valid JSON edit, undo it visually, then attempt an invalid reference. The last valid draft must survive.
* Publish a mobile layout fix while an unrelated workflow change is in draft. Then add a button that requires a draft action. This time the release review must surface the dependency.

Repeat the insertion and publication exercise with the [equipment reminder](26_REGISTERS_AND_SCHEDULES.md). A scheduled workflow with no human interaction should reach simulation without requiring a page. Compare time to first valid run, interventions and unresolved errors against the [existing Studio](prototype/studio.html).

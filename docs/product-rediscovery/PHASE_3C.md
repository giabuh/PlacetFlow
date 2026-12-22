# Phase 3C · Public access and connected surfaces

## 3.06a · Internal reception links

Open the [mock reception desk](http://127.0.0.1:5196/?as=ctsv&instant&intake#/viec?ghiDanh=00000000-0000-4000-8000-000000000036) with the local preview running. Try the shared number `0900000000`. [Two sample students](proof/reception-phone.png) share this number. Choose a student, enter the fee and switch students. The amount clears. Changing the phone clears the directory result as well. After submission the inbox returns with the original filters. Copy the link while the dialog is open to share the route with another authorized receptionist.

Only the application ID is added to the inbox URL. Every open resolves the currently available forms. The existing employee endpoint supplies released captions. A remark about the next step, a visible pending label and focus on the student choices or new name follow the receptionist's task. The submit action requires a selection, name and fee. The follow-up click test on a 390px viewport reached the success confirmation. Refreshing the inbox did not repeat the write.

### Access checks

* The service checks membership in the active intake group before reporting a stale revision. A missing app, an unpublished app and a caller outside this group receive the same 404. A stale form held by an authorized receptionist gets 409 with code `intake-changed`.
* A second active revision read discards directory results if publication changed during lookup. The existing write transaction checks the active revision under a row lock. A request ID supports retries. A lost grant or changed release clears the form on the next rejected request. A browser with an idle, already rendered page receives no push notification of revocation.
* [The isolated exercise](proof/studio.mts) switches releases while the student lookup is in flight. It also transfers the intake role on an imported application, verifies the previous group cannot read or write using either revision and checks the new group receives just student IDs and names. It uses disposable database and engine instances and synthetic identities.
* [The Chrome exercise](proof/reception.mts) covers the authorized and unavailable routes, retry, escaping back to the filtered inbox, shared phones, one write across refresh and the updated field caption after a Studio publication. The mock directory is in memory. The browser exercise does not launch a real process.

### Reproduce

Use the [local preview prerequisites](PHASE_2B.md#reproduce). The intake fixture is opt-in through `&intake` in mock mode. Set `CAPTURE` to a PNG path to save the mobile dialog.

```sh
node docs/product-rediscovery/proof/reception.mts
bash docs/product-rediscovery/proof/studio.sh
```

## 3.06b · Guest requests and reception handoff

### Walkthrough

1. In [Studio](http://127.0.0.1:5196/?as=admin&instant#/khung-ve), create the enrollment application and publish an internal release first. In mock mode choose the CTSV group for all three roles and enable the local student register.
2. Open **Trang cho khách**. Set a public heading and enter up to ten distinct courses, one per line. Inspect the [read-only preview](proof/guest/preview.png) before confirming. The [published controls](proof/guest/admin.png) show the address and a separate close action.
3. Open the link in a new tab. The [guest form](proof/guest/phone.png) accepts a single course, a name and a telephone number. The visitor sees a receipt. The service does not allocate a ticket, return student information or start a placement.
4. Return to the original tab and open **Hộp việc → Ghi danh học viên**. Select a request under **Khách chờ xác nhận**. [Reception](proof/guest/reception.png) checks for matches, verifies the student, records the fee and starts the current workflow. The selected course appears in the placement title. Dismissal requires confirmation and clears the inquiry contact details.

The local browser demo keeps the Studio workspace in its original tab. Keep that tab open, use the same browser profile for the visitor and return to the inbox using in-app navigation. Reloading the administrator tab resets the mock. The connected application uses PostgreSQL. Apply [039_studio_guest.sql](../../app/sql/039_studio_guest.sql) through the existing migration runner before serving the new release.

### Publication and access

- Only the owning workflow administrator who manages the active release can open or close the guest form. The group responsible for intake retains the existing private matching and enrollment actions. Public and staff pages have distinct field and action sets. Guest layout is limited to the heading and course choices.
- Public exposure requires an explicit local confirmation. It is excluded from Hub exports. Updating the public form rotates its URL. Switching active revisions, including a page-only change or rollback, closes the old link in the switch transaction. Studio retains the last heading and course list for review before reopening. Earlier submissions remain available to the current reception group.
- The [public API](../API_REFERENCE.md) projects only the heading and choices. It accepts a 4 KiB body and 15 submissions per minute per client IP. A request UUID deduplicates retries on that page. One application accepts up to 1,000 pending requests. Staff see the oldest 50 at a time. Identical contact details can belong to different people. The phone number is unverified.
- A locked transaction links one inquiry to one enrollment. The directory and pending list are rechecked against the active release before serialization. Dismissal and acceptance clear the inquiry name and phone. Accepted data continues to live in the student register. Existing recovery limits for an interrupted engine start still apply.
- [Guest browser proof](proof/guest.mts) covers the mock authoring controls, read-only preview, visitor widths of 320, 390, 768 and 1440 pixels, validation, refresh, closure while open and the staff handoff. A low-cost agent reached the loading state and reviewed captured screens. The automated browser exercise completed the full interaction. The course legend and the guidance for a new student were clarified after review.
- [Isolated integration proof](proof/studio.mts) checks migration replay, anonymous and authenticated calls, invalid fields, retries, dismissal, revoked links, rollback, retained settings, Hub isolation and a placement task on Flowable. With GUEST_BROWSER enabled the production guest bundle runs in Chrome using Fastify injection and the disposable PostgREST database. It does not exercise a deployed gateway or a live identity provider.

### Reproduce

Run from the repository root with a local mock preview on port 5196, Chrome, Playwright and Docker. Set PLAYWRIGHT_PATH and CHROME_PATH when installed outside the defaults.

```sh
(cd app && npm run typecheck && npm run build)
node docs/product-rediscovery/proof/guest.mts
node docs/product-rediscovery/proof/reception.mts
GUEST_BROWSER=1 bash docs/product-rediscovery/proof/studio.sh
```

## 3.06c · Access modes

Studio can restrict a published page to a private link, a [password](proof/access/password.png), an [eight-digit one-time code](proof/access/otp.png) or a single existing customer account. The administrator sets the lifetime before confirmation. The issuer passes the code to its intended recipient independently. This is manual distribution, with no SMS or email integration. Possession of a code alone does not verify the phone number entered on the form.

- The guest address discloses only the access mode before authorization. A private link contains a separate fragment that the page removes from browser history before unlocking. Keep the complete link when copying it. A password requires at least 12 characters. Only the issuing response carries a newly generated secret.
- The service uses Node scrypt with a random salt, N 32768, r 8 and p 3. Verification has a concurrency bound. Five failures lock a page for five minutes. See the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [token lifecycle guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
- PostgreSQL consumes the OTP on the first successful unlock. One code allows one submission plus retries under the same request ID. The OTP deadline is at most ten minutes. Other restricted pages require a deadline of at most 30 days. Grants last up to 15 minutes and never outlive the page. A reload loses the in-memory grant. Issue a new code if the customer lost the page before sending.
- Customer access uses the authenticated subject UUID on every read and submission. The browser mock uses one synthetic account. The isolated server exercise injects distinct actors. Neither exercises a live Keycloak realm. Closing or replacing the page removes old grants in the same transaction. Guest settings never enter Hub manifests.
- Apply [040_studio_access.sql](../../app/sql/040_studio_access.sql) after 039. Run `ACCESS_CHECK=1 node docs/product-rediscovery/proof/guest.mts` with the local preview to exercise each restricted mode. The [integration test](proof/studio.mts) checks a direct write without a grant, a second account, wrong credentials, one-time use, retry, revocation and a deadline passed while a form is open.

## 3.07 · Connected pages

The current intake release opens from the catalog, workbench or inbox. Closing the dialog preserves the entry route. Links to employee tasks continue to resolve against the task's own release. An authenticated recipient can open [personal progress](proof/access/tracking.png) from their submissions and see the latest 100 entries. The signed-in subject determines ownership. Each entry retains the public title used on submission. Its detail checks the historical instance and definition before returning the current state. Closing the public link does not delete a submission. Apply [041](../../app/sql/041_studio_tracking.sql) after 040. See [connected routes](proof/connected.mts).

## 3.08 · Completion and navigation

In the placement page editor, choose the destination after a successful save. The default returns to the originating view. Explicit choices open tasks, the workbench or the catalog. The page schema rejects external URLs and arbitrary operations. The [browser check](proof/events.mts) counts writes during validation, navigation and reload at 390, 768 and 1440 pixels. The 1024-pixel shared kiosk also clears the last visitor's fields on reload. The canvas editor still requires a desktop viewport.

## Phase 3 exit · Optional accounting

Apply [042](../../app/sql/042_studio_accounting.sql) before publishing a workflow with accounting. Under **Phân quyền**, [add the payment step](proof/access/payment.png), assign a local accounting group, edit the heading and button, then review the full application. The step uses the same built-in form and completion operations. The Hub manifest carries the page and ordering contract. Each installation supplies its own group. Older strict readers need an upgrade.

The cashier sees the student and charge, then records a required receipt reference. This records a manual confirmation. It does not charge a card or reconcile with a bank. The placement task becomes available only after completion. Teaching staff see neither the amount nor the receipt. The returning student sees progress without internal details. Removing the step leaves [three unresolved references](proof/access/payment-blocked.png). Follow **Sửa liên kết** and either restore the step or detach the references for new enrollments. Review again before publication.

The [desktop browser test](proof/accounting.mts) repairs the draft by keyboard and checks the original page destination. The [isolated integration test](proof/studio.mts) uses distinct synthetic identities for customer, reception, accounting and teaching, with a separate administrator. It also covers the anonymous guest entry. It keeps a payment outstanding during removal, publishes the repaired flow, starts a direct placement, completes the original payment using the earlier definition and rolls back. No production data is involved.

# Phase 1B · From Canvas to class placement

This increment connects the existing Canvas, employee inbox, Fastify API, Flowable engine and Hub for one private application. It implements items 1.07–1.13 of the [implementation plan](IMPLEMENTATION_PLAN.md). The first template uses enrollment, one human placement step and a successful end. The editor supports changing labels and field order within that template. Publication and export reject unsupported changes to the flow.

## Try it in an installation

Apply [035_studio.sql](../../app/sql/035_studio.sql) and [036_studio_forms.sql](../../app/sql/036_studio_forms.sql) through the regular app migration before using the new endpoints. Use the connected app with local roles. The standalone mock server does not persist releases.

1. As a workflow administrator, open a blank Canvas at `#/khung-ve`. Choose **Ứng dụng ghi danh** and create a template or import the [sample application](proof/placement/application.json).
2. Open **Trang và xuất bản**. Change the two section headings, button text or field order. Under **Phân quyền**, choose a management group you belong to, a starter group and a placement group. Connect the internal student register.
3. Save the draft or choose **Xem ảnh hưởng trước khi xuất bản**, resolve blockers and select **Lưu và xuất bản**. A new release affects future enrollments. Open cases continue to use their exact deployed definition.
4. As an authorized starter, open `#/viec` and choose the application. Search by phone. Select the returning student or explicitly add a new student. Enter the fee and submit.
5. As a placement worker, open the task, enter the class and weekly session count, then complete it. The task response omits the fee.
6. Under **Gói Hub**, check the package and download `application.json`. A heading or order change invalidates the download. Check the labels manually for private information before sharing. Importing the package into a new workspace requires local assignments, a register connection and explicit publication.

| Admin | Employee desktop | Employee phone |
| --- | --- | --- |
| [Canvas page editor](proof/placement/studio.png) | [1440 × 900](proof/placement/desktop.png) | [390 × 844](proof/placement/mobile.png) |

The captures use synthetic data. The employee views show the same imported release, with weekly sessions above class name. Both viewport checks found the action in view and responsive to a click. A browser pass changed the page, published, exported, imported the JSON, assigned local roles again and completed both applications on a phone-width viewport. Each completed task disappeared from the list. Separate checks confirmed that edits to the title and the order both removed a stale download.

## Reproduce the integration check

Use Node 22.18 or newer, Docker, Bash and OpenSSL. From the repository root, install the app and Hub dependencies and run the isolated check.

```sh
npm ci --prefix app
npm ci --prefix hub
bash docs/product-rediscovery/proof/studio.sh
```

The [launcher](proof/studio.sh) starts PostgreSQL 17, PostgREST 12.2.3 and Flowable REST 7.1.0 in disposable containers. The [test](proof/studio.mts) sends requests through the real Fastify routes. It supplies synthetic identities, a minimal role directory and a gateway adapter. The browser pass used the same services with Vite fixtures for unrelated shell APIs. AI was off. Neither test covers live Keycloak, a deployed reverse proxy or a public Hub.

## Evidence

The following definition IDs identify one local run. Repeating the check generates new IDs.

| Case | Source revision | Flowable definition |
| --- | --- | --- |
| Original, class first | 2 | `pfapp-4fdf716eeb794583:1:cdfbe3ba-fcf5-11f1-8dca-0ad6e9fe7a52` |
| Revised, sessions first | 3 | `pfapp-4fdf716eeb794583:2:ceab84c3-fcf5-11f1-8dca-0ad6e9fe7a52` |
| Imported, sessions first | 2 | `pfapp-405bf5d3336c4f34:1:cf81bfc2-fcf5-11f1-8dca-0ad6e9fe7a52` |

The draft round trip preserved the graph, groups, labels and stable identifiers. A stale save and an intake against an outdated release returned 409. Two students shared a number. Enrollment without an explicit selection returned 409. Selecting the returning student produced a distinct enrollment linked to the same student. Retrying the same request UUID returned the original enrollment. The older task kept its original field order after republishing. All three placement tasks completed.

| Permission test | Observed result |
| --- | --- |
| Employee attempts to create a draft | 403 |
| Another administrator tries to read the owner's draft | 404 |
| Outsider reads the task | 403, no name, phone or fee in the response |
| Placement worker submits a fee alongside valid fields | 400, original task still available |
| Imported application before local setup | Inactive, absent from the starter list, publication rejected with 400 |

The local Hub worker used its test sessions and in-memory database. The test checked the upload, submitted the exported package, verified a 404 before approval, approved with a separate test maintainer, downloaded a ZIP and read it with the Canvas ZIP reader. The manifest matched the export. Installation created only a draft with empty role assignments and no connection. The newly published copy had an empty register. No public upload took place.

| Required built-in | Version | Uses |
| --- | --- | --- |
| `form.field` | 1.0.0 | Two fields, one requirement |
| `register.enroll` | 1.0.0 | One enrollment |
| `task.complete` | 1.0.0 | One placement action |

The app and Hub use the same [valid](../../app/server/studio/enrollment/fixtures/valid.json) and [incompatible](../../app/server/studio/enrollment/fixtures/incompatible.json) packages. Unknown operations, incorrect versions and extra record payloads fail validation. The export excludes local permissions, connections, enrollment records and deployment IDs.

## Operational limits

The draft belongs to its creator. The three built-ins ship with the app. Arbitrary layouts, custom node installation, schedules and public pages remain later work. A failed database activation can leave an unused engine deployment. A lost response while starting an enrollment leaves a pending reservation. Reconcile by enrollment ID against the engine business key before retrying with a new request ID. Automatic recovery is pending.

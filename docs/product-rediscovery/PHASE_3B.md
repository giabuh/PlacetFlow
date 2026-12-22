# Phase 3B · Workflow pages and layout

## 3.04 · Human step surfaces and the independent dashboard

The [employee experience update](EMPLOYEE_EXPERIENCE.md) supersedes the initial chooser described below. Start at the [inbox](http://127.0.0.1:5196/?as=ctsv&staff&instant#/viec) and open a case or select a workflow. The archived screenshots show the earlier design. The browser exercise now checks the current flow and bookmarked layouts.

### Original implementation

Open [Bảng công việc](http://127.0.0.1:5196/?as=tp&instant#/bang-cong-viec) in the local mock or use the new button above the existing inbox. The department head sees three tasks for submissions and two for other requests. The available workflows come from the signed-in user's current tasks. The page accepts up to two different workflow keys. It does not enumerate unavailable process definitions.

| Surface | How it behaves |
| --- | --- |
| [Dashboard](proof/workbench/list.png) | Choose the main workflow, an optional second workflow and the opening mode. Selection travels in the hash and can be bookmarked. |
| [Side panel](proof/workbench/panel.png) | Keep the two lists alongside the task at 1100px or wider. Narrow screens place the task above the lists. Return to the board before selecting another task. |
| [Page](proof/workbench/page.png) | Give the existing task renderer the full workspace. Tasks requiring passkey verification always use this presentation to avoid nested authentication dialogs. |
| [Dialog](proof/workbench/dialog.png) | Keep the underlying board inert. Escape or the return button closes the overlay. Actions stay inside the scrolling content on mobile. |

The dashboard generates these views at runtime. The task's projected fields, current access and released page remain authoritative. The existing renderer handles review, staff data entry and requests for more information. Scheduled work without a human task gets no page. Selecting a presentation changes how an employee opens their own work. It does not publish a company-wide layout. General layout authoring, custom blocks and styling belong to 3.05.

The route is `#/bang-cong-viec?mot=duyet-to-trinh&hai=de-nghi-khac&kieu=panel`. The supported modes are `page`, `panel` and `dialog`. Opening a row adds `viec` with the task ID. The client requests details only when that ID is present in the selected authorized queues. Closing a task retains the selected workflows. Completion removes a stale task parameter after refresh. Links to the original `#/viec/:id` page still work.

### Verification

Start the [preview](PHASE_2B.md#reproduce), then run the following from the repository root with Playwright and Chrome available.

```sh
node docs/product-rediscovery/proof/workbench.mts
(cd app && node --test web/src/features/requests/__tests__/*.test.ts)
```

The [browser exercise](proof/workbench.mts) verifies the two-workflow pair, desktop positioning, 390px overflow, dialog Escape, a completed placement, the remaining task, supplement access, a stale link under another account and a direct legacy link. The exercise uses mock APIs. Access still uses the existing task endpoints in a connected installation. The [unit tests](../../app/web/src/features/requests/__tests__/workbench.test.ts) check selection and the empty human-task projection. Actual timer activation belongs to 4.03.

A low-cost Codex agent tried all three choices. The third drop-down was easy to miss, so the choices now stay visible as buttons. The follow-up confirmed both lists and the new controls. The phone action bar was moved into the task to avoid covering the form on the dashboard. The Impeccable verdict was **ship** for the sample disclosure correction on the three detail surfaces. The pre-existing assistant recommendation and the global design system remain unchanged.

## 3.05 · Authoring a placement page

In the [administrator preview](http://127.0.0.1:5196/?as=admin&instant#/khung-ve), open **Ứng dụng ghi danh**, choose **Tạo từ mẫu**, reopen the application and go to **Trang và xuất bản**. Under **Tùy chỉnh bố cục**, change the density and the number of columns. Drag a field or use its move button. The labels identify which device will change. Both the [desktop preview](proof/layout/desktop.png) and [phone preview](proof/layout/phone.png) were captured in the desktop editor.

The placement page has two predefined sections for context and form content. Administrators can add up to four plain-text notes, select a section and give each note standard or accent emphasis. Desktop permits one or two columns. Phone uses one column and a separate field order. The app and Hub validate the same optional layout structure. The controls expose styling presets and do not accept executable content or custom stylesheets. Other page types still need their own authoring support.

The impact report links layout changes to the editor. A phone-only release keeps unrelated edits in the draft. Existing tasks retain their pinned page definition. The isolated engine exercise read an older task without layout metadata and a new task with the published compact layout and note. This change needs no new database column. Upgrade older strict manifest readers before distributing templates containing layout metadata.

### Editor integration decision

Keep Vue in Studio. The isolated React 19.2.4 control and React DOM added 193,949 minified bytes, or 60,604 gzip bytes, to a page that already loaded Vue. Timing varied by run and gave no consistent advantage. React stays in the experiment only.

| Run | Vue median | React median | Unit |
| --- | ---: | ---: | --- |
| With drag controls | 4.65 | 5.20 | ms to next animation frame |
| After device label changes | 8.45 | 6.60 | ms to next animation frame |

The [browser exercise](proof/layout.mts) replaces just the phone-order selector in a mock administrator session inside the existing app. The React control forwards the selection to the same change handler. Both versions update the same preview. Each run alternates Vue, React, React, Vue with 12 changes per block and discards the first two per block. This gives 20 samples per implementation. The measurement includes frame scheduling. It cannot establish total startup cost, memory use, full-editor performance or user efficiency. The test separately checks drag, button movement, device isolation, impact review, publication and reopening the page.

### Reproduction

Use the existing preview on port 5196 with Chrome and Playwright available. Run these commands from the repository root. The last command requires Docker and exercises PostgreSQL, PostgREST and Flowable with a synthetic administrator in an isolated environment. Neither path exercises an external identity provider.

```sh
trial=$(mktemp -d)
cp docs/product-rediscovery/prototype/studio/package{,-lock}.json "$trial/"
npm ci --prefix "$trial" --ignore-scripts --no-audit --no-fund
REACT_TRIAL="$trial" node docs/product-rediscovery/proof/layout.mts
node docs/product-rediscovery/proof/releases.mts
bash docs/product-rediscovery/proof/studio.sh
```

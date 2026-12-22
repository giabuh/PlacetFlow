# Phase 6 · Release checks for the existing application

All checks here use synthetic identities and disposable data. There is no production deployment or public Hub submission in this exercise.

## 6.01 · Navigation and recovery

An employee can search the portal without Vietnamese accents, clear an empty result with Escape and open outstanding work. The dashboard and administration shell have a skip control. The phone drawer isolates the underlying controls and returns focus on dismissal. The main area receives focus after selecting a destination. The old four-step illustration was removed from the portal. The organization and sign-out action remain available.

The [Chrome journey](proof/navigation.mts) exercises [390px](proof/navigation/portal-390.png), [768px](proof/navigation/overview-768.png) and [1440px](proof/navigation/admin-1440.png) with reduced motion. A separate click review found that the last administration action was clipped at 1440px. Moving the process identifier under its name preserved the identifier and made all actions visible. The test now checks the table's own scroll width. The [Hub journey](proof/resource.mts) checks the skip link, empty search, Escape, category selection and package download at 390px. These exercises do not establish screen-reader usability.

Chrome reported a network change during a Canvas module fetch while disposable Docker networks were being created. The old-link journey passed with the network stable. Specialist screens now load on demand with a status and a visible recovery action. The test aborts the first Canvas request deliberately, reloads through the button and opens the editor. Reloading can discard unsaved edits. The production build reduced the main JavaScript asset from 644.34 kB to 300.78 kB before compression. This measures one asset. It excludes shared and dynamically loaded dependencies.

## 6.02 · Request list

[Migration 046](../../app/sql/046_requests_owner_time.sql) adds an owner and creation-time index. The [query exercise](proof/request-list.sh) creates 200,000 rows for 1,000 owners and selects the newest 50 as an RLS-constrained app user. PostgreSQL used the new index. The first local run measured 57.912–61.567 ms before and 0.028–0.046 ms after across six queries each. The index used 6,184 KiB. Creation can block writes on large existing tables. Plan a maintenance window or pre-create the same index concurrently outside a transaction before migration.

The [handler](../../app/server/requests/routes.ts) keeps the user-scoped read. [Batched history](../../app/server/requests/history.ts) matches each instance by ID. A missing, repeated or unexpected instance, unusable variable set or unavailable query falls back to per-instance reads. The handler checks the engine initiator before looking up the current task. A service token never authorizes the user by itself.

[Fastify exercise](proof/studio.mts) with PostgREST, PostgreSQL and Flowable 7.1.0, one warm-up pair then six alternating pairs. Both variants use the index. The baseline adapter rejects the batch before transport. The RLS query hides one row. Two of the 50 visible rows deliberately point at a different initiator. Both paths return the same 48 results in the same order.

| Variant | Engine calls | Handler time in ms | Median ms |
| --- | ---: | --- | ---: |
| Per instance | 148 | 233.8, 201.5, 217.3, 248.7, 168.0, 165.2 | 209.4 |
| Batch history and variables | 49 | 100.4, 106.7, 99.9, 98.6, 84.2, 77.9 | 99.3 |

These times include Fastify injection, local identity handling, database and workflow HTTP traffic and response serialization. Authentication is synthetic. The browser, external proxy, production traffic and real identity provider are outside this measurement. All 48 authorized tasks are active. Completed requests have a different cost.

## 6.03 · Changes during work

- [Enrollment](proof/studio.mts) covers competing publishers, connection failure before deployment and response loss after deployment, cancellation, retry, rollback and pinned tasks. Changing the simulated cashier's group after listing a task removes it from the inbox and denies direct read and completion. Expired links reject an existing session. Parallel reviews retain both actors and votes.
- The suggestion endpoint rejects an employee and a stale draft before reaching the injected model. Discarding a valid reply leaves the stored source unchanged. No real AI provider was called.
- [Equipment](proof/registers.sh) checks who edited the note and who approved retirement, the decision reason, the resulting state, eight event origins and recipient filtering. Two scheduled occurrences run on recovery and zero repeat on the next restart. The current policy catches up only the current local day.
- The two-branch join is serialized within one BFF process. Cross-replica contention, invalidation of previously issued identity-provider tokens, external message delivery and a complete immutable audit log remain unverified.

## 6.04 · Disposable recovery exercise

Both launchers start from an empty PostgreSQL database and stop test writes before the [backup comparison](proof/restore.sh). Flowable uses PostgreSQL in this exercise. The script streams a custom-format dump into a fresh database in the same temporary cluster. It compares sorted rows including stored file bytes, per-table counts, sequence values and relationship constraints before restarting services.

- Enrollment preserved ten releases containing 35,167 bytes of frozen artifacts and 22 deployed engine resources in the measured run. The [restarted engine](proof/restored-tasks.mts) returned all 54 outstanding tasks with identical IDs, names, assignees, activity keys, definitions and process instances. These include the 51 synthetic benchmark processes. A separate run without GUEST_BROWSER preserved 55 tasks. The extra task is the placement normally completed by the external client during the browser check.
- Equipment preserved register relationships, audit rows and schedules. A fresh PostgREST instance on the restored database and two consumers produced zero repeated occurrences.

Both fixtures passed the optional Compose drill. The [Compose drill](proof/backup-drill.sh) also copies the fixture into a separate cluster with newly created roles. It runs the project's unchanged backup and restore scripts in a temporary workspace with a random project name, private credentials and no host ports. It exports fixture rows into a CSV on the storage volume, backs up, overwrites the CSV and adds a marker table. The exercise requires restoration of the original row and schema comparison, byte-for-byte CSV content and denial of direct table reads to app users. A local PostgreSQL readiness probe replaces the full smoke test because only PostgreSQL and its test volumes run in this profile.

These checks cover database and volume recovery on one Docker host. Production readiness still requires two independent clean-machine installations, provider-disconnected operation, the full service profile including Keycloak, and byte comparisons for real object-store uploads. See [operations](../guides/VAN_HANH.md).

## 6.05 · Screen and route inventory

| Existing surface | Decision and checks |
| --- | --- |
| Portal, dashboard and administration | Keep existing routes. Only the portal illustration and redundant desktop code column were removed. The code remains under each process name. |
| Six-step designer bookmarks | Keep both old aliases. Chrome opens a blank editor and an existing purchase process through them and opens its simulation. [Router tests](../../app/web/src/core/__tests__/router.test.ts) cover canonical links and round trips. |
| Inbox, task detail, personal requests, tracking and the new workbench | Keep all entry points. External placement covers a limited subset. Passkeys and other step types still need the existing application. |
| Existing package and plugin pages | Keep both. Register templates continue through preview and private import. |
| Published application versions | Rollback changes future starts. Existing tasks keep their original release. Recheck public links separately after a change. |

No route was deleted. No retirement is approved for a screen whose permission or feature coverage is incomplete. A release rollback does not undo a database migration.

## 6.06 · Participant evidence pending

Use the [moderator guide](USABILITY_STUDY.md). There have been zero human sessions in this exercise. Click reviews are useful for finding interaction issues. They cannot establish first-use success, median human time or help requests.

## Verification summary

- The application suite ran across 449 test files in groups of 40. 4,928 tests passed and the optional frozen-code check skipped. The final targeted run of 178 navigation, administration, Canvas, TypeScript policy and request-history checks passed.
- All 88 Hub tests passed. Both projects completed type checking and production builds. The SQL suite passed, including repeated migrations on clean and demo databases.
- A second visual review confirmed the administration actions at 1440px and the organization name at 390px. Long group names still wrap to several lines. The browser and agent checks use synthetic accounts.

## Reproduction

Use the repository root and installed locked dependencies. The service scripts create throwaway Docker containers. For the browser checks, set PLAYWRIGHT_PATH and CHROME_PATH when the default installation is unavailable. Build both projects first. Start the mock application on port 5196 in another terminal for navigation and resource checks. Finish Docker exercises before starting these browser checks to avoid changes to the host network during module loading.

~~~sh
(cd app && rtk npm run build)
(cd hub && rtk npm run build)
rtk bypass bash scripts/test-sql-local.sh
rtk bypass bash docs/product-rediscovery/proof/request-list.sh
BACKUP_DRILL=1 GUEST_BROWSER=1 rtk bypass bash docs/product-rediscovery/proof/studio.sh
BACKUP_DRILL=1 rtk bypass bash docs/product-rediscovery/proof/registers.sh
# Separate terminal
(cd app && rtk npm run dev:mock -- --host 127.0.0.1 --port 5196 --strictPort)
# With mock server running
rtk node docs/product-rediscovery/proof/navigation.mts
rtk node docs/product-rediscovery/proof/resource.mts
~~~

# Shared business data inside PlacetFlow

2026-12-21 · [D04 and D11–D13](DECISIONS.md) · Current application at 12fcfe10. Storage and rollout proposals remain open.

## Keep the existing PostgreSQL deployment

The [department schemas](../../app/sql/002_silos.sql) already have typed columns, keys and joins. Reuse those definitions where they match a business record. The [request table](../../app/sql/001_app.sql) tracks a run by process instance ID. Keep a student's identity independent of a request, with separate enrollments and links to the runs that act on them. Removing a workflow step should leave the enrollment history intact.

[CSV ingestion](../../app/sql/021_nguon_ngoai.sql) replaces a text snapshot with up to 5,000 rows and 40 columns. This limit applies to that loader only. [Single-result lookup](../../app/server/sources/lookup.ts) rejects ambiguous matches. Retain that protection and add a separate list query for one student's many enrollments. Preserve [change tickets](../../app/sql/027_phieu_du_lieu.sql) for sources whose owners must confirm updates.

## Measured baseline

[GET /api/requests](../../app/server/requests/routes.ts#L220) requests the latest 50 rows in the caller's scope. Run the following from the repository root to reproduce the SQL comparison in a disposable, network-isolated PostgreSQL container.

~~~bash
rtk bash docs/product-rediscovery/proof/request-list.sh
~~~

[Script](proof/request-list.sh) uses migration 001, the app_user role and its row policy. PostgreSQL 17.12, 200,000 synthetic requests uniformly split across 1,000 owners. One warm-up execution and five timed executions per variant, same owner, no concurrent clients. Both returned 50 rows owned by u42, with IDs ranging from 42 to 49042.

| Variant | Plan | Five execution times in ms | Median |
| --- | --- | --- | --- |
| Current migration | Parallel sequential scan | 61.400, 61.945, 61.505, 58.746, 57.459 | 61.400 ms |
| Candidate index on (owner, created_at DESC) | Index scan | 0.029, 0.046, 0.068, 0.027, 0.027 | 0.029 ms |

The candidate index used 6,184 kB. Write overhead remains unmeasured. See [PostgreSQL on ordered indexes and LIMIT](https://www.postgresql.org/docs/17/indexes-ordering.html). This isolated result measures one SQL statement. It excludes PostgREST, network time, workflow calls, full migrations and rendering. No index was installed in the project database.

Each row triggers two Flowable history requests and may also trigger a task lookup. A 50-row page can issue 100–150 such calls plus configuration and definition reads. Compare bulk reads with a local status summary. Preserve the current initiator check, permission filtering and reconciliation before replacing any path.

## Storage proposal for evaluation

* Keep established tables and expose selected fields and actions through a shared catalog. Reuse existing keys. Separate display names from stable field identifiers.
* For a new internal register, compare typed tables generated at publication with a shared record table carrying validated JSONB fields. Use typed keys, foreign keys and frequently filtered fields where practical. Consider [JSONB](https://www.postgresql.org/docs/17/datatype-json.html) for optional fields and layout definitions. Measure lookup, reporting, writes and schema edits on both candidates before selecting a default.
* Editing a draft changes metadata only. Preview changes to shared pages, workflows, data and permissions before applying a migration. Keep data when an administrator removes a display field. Keep external ownership explicit and avoid two competing sources of truth.
* Start with the existing enrollment screens and API. Test one student, two enrollments and a refund from the same profile. Verify permissions, historical access and interrupted retries. Repeat with a repair record to expose assumptions tied to education.

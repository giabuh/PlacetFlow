# Phase 3A · Registers and shared data

## 3.01 · Storage decision

The [benchmark](proof/register-benchmark.sh) uses an isolated PostgreSQL 17.12 instance, 100,000 synthetic equipment records, one client, matching primary keys, unique code indexes and due date indexes. The flexible alternative stores due date, cost and note in JSONB. Both keep the register, identifier, code and team in ordinary columns. The report filters the first quarter by date and sums cost by team. Each pair alternates order, with one warm-up and five measured executions per variant. DDL and updates run in rolled-back subtransactions. [Raw timings and version](proof/registers/benchmark.txt) include all five samples. No rows differed after the checks.

| Operation | Typed columns, median ms | JSONB extensions, median ms |
| --- | ---: | ---: |
| 1,000 indexed scalar lookups by equipment code | 4.437 | 4.560 |
| Quarterly report | 5.106 | 8.382 |
| Update 1,000 notes | 9.744 | 12.560 |
| Add an empty optional column or catalog entry | 0.063 | 0.021 |
| Convert cost from integer to text on every row | 1,352.166 | 4,052.762 |
| Storage including indexes, bytes | 17,063,936 | 22,126,592 |

Keep existing high-volume business tables typed. Use typed keys, permissions, revisions and foreign keys for new registers. Validate administrator-defined fields in the service and keep those values in JSONB. A new schema needs no generated SQL. Define dedicated columns or indexed projections for frequently reported fields after measuring the real workload. This comparison measures SQL on the two candidate layouts, excluding application overhead, permission checks and network calls. The type conversion timings varied substantially across trials. Neither benchmark included concurrent readers or lock waits. Budget for a full data rewrite, validation, backups and a rollback window before changing populated field types.

## 3.02 · Create a register and review data

Apply [038_registers.sql](../../app/sql/038_registers.sql) after 037. Existing business tables, enrollment records and active workflow definitions remain unchanged. Each new register starts private. From **Sổ dữ liệu** choose **Dùng mẫu thiết bị** or name columns and choose their types. The code is required and unique within its register. Choose another register you own to make a required many-to-one relationship. Several inspection records can reference one machine. A relationship stores the target UUID. Target codes are visible only when the related register is accessible.

Use **Thêm dòng** for a single record or **Nhập dữ liệu** to paste Excel cells including the header or choose UTF-8 CSV/TSV. For the equipment template try this example.

```csv
Mã,Đội phụ trách,Ngày kiểm tra,Ghi chú
TB-01,Kỹ thuật,2027-01-20,Máy in tầng hai
TB-02,Văn phòng,2027-01-02,Máy chiếu
TB-01,Kỹ thuật,2027-01-16,Màn hình phòng họp
```

**Xem trước** flags [both duplicate rows](proof/registers/duplicate.png). Choose **Sửa dữ liệu**, change the last code to TB-03 and preview again. The server repeats validation on insert. A bad row or stale revision prevents the entire write. Repeated imports never update an existing record by code.

Initial limits are 20 custom columns, 500 rows per import, 250,000 characters per paste and 1,000 rows per register. Files over 1 MB are rejected in the browser. Headers follow the displayed order. Column definitions are fixed after creation in this release. The register editor does not alter an external system or migrate existing Studio enrollment tables.

## 3.03 · Work with records

- [Grid](proof/registers/grid.png) supports cell edits. [Phone layout](proof/registers/phone.png) pins codes during horizontal scrolling. Kanban groups by a selected field. Calendar is a date-ordered agenda. [Gallery](proof/registers/gallery.png) displays field values per record. Each view paginates at 50 rows. Group totals cover the visible page.
- Search covers codes, permitted links and field values. Save up to ten search strings per user and register on this browser. Saved filters are local, so avoid saving sensitive search terms on shared devices.
- **Phân quyền** applies current access immediately. Select one viewer and one editor group or clear both. Editors may add rows and edit ordinary values. Only the owner with the workflow administrator role may confirm a status change with a reason. A protected field always starts at **Chờ xử lý**. The allowed next values come from the built-in status list. Custom workflow-governed retirement belongs to 4.01.
- The [API](../API_REFERENCE.md) uses the same policy for imports and direct edits. The server verifies access on each request. PostgreSQL compares the register revision and commits the write and audit entry together. The service role can invoke the write function. Ordinary application users cannot read the underlying tables or execute that function directly.

### Verification

Run from the repository root. The Docker scripts create disposable services. The browser check requires the [local mock server](PHASE_2B.md#reproduce), Playwright and Chrome. Mock data resets on a full reload.

```sh
bash docs/product-rediscovery/proof/register-benchmark.sh
bash docs/product-rediscovery/proof/registers.sh
node docs/product-rediscovery/proof/register-browser.mts
(cd app && node --test server/registers/__tests__/*.test.ts)
```

The [connected check](proof/registers.mts) uses the application server, synthetic identities, PostgREST and PostgreSQL. It applies the migration twice and verifies direct access denial, an invalid batch, concurrent insert attempts, relationship resolution, protected edits, an audit row and access revocation. The [browser exercise](proof/register-browser.mts) covers corrections, a single linked entry, editing, all views, filters and permissions at desktop, tablet and phone widths.

An inexpensive Codex agent tried the screens first without reading the code, then completed the guided browser exercise. It found similar names for the two Canvas simulation controls and a wrapped equipment code on mobile. The controls now distinguish **Chạy từng bước** from **Xem dữ liệu từng bước**. The agent verified the mobile code column and the swipe guidance for both the grid and Kanban. The Impeccable reviewer returned **ship** for the duplicate recovery fix. The browser check confirms that **Sửa dữ liệu** moves focus to the pasted data. These are automated observations. Human usability sessions remain in 6.06.

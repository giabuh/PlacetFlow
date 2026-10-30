<!-- SPDX-License-Identifier: Apache-2.0 -->
# Lõi đa quy trình (Phần A) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Biến ứng dụng một quy trình (giấy xác nhận sinh viên) thành lớp điều phối đa quy trình: silo dữ liệu phòng ban + view liên thông, luật DMN ghim theo nội dung, tra dữ liệu khai báo trong BPMN, bộ kiểm tra BPMN/DMN, sổ văn bản dùng chung, và hai quy trình mới (duyệt đề cương, duyệt tờ trình) không cần JS riêng.

**Architecture:** BPMN khai báo mọi thứ khác nhau giữa các quy trình (dataObject `lookup_*`, `screeningRule`, `documentTemplate`, …). BFF có ba worker tổng quát (`lookup`, `ai-screen`, `issue-document`), một bộ kiểm tra theo danh sách cho phép, và một bộ triển khai đổi khóa DMN thành `<khóa>__<băm>` trước khi deploy (DMN qua DMN API, rồi BPMN). Dữ liệu phòng ban nằm ở schema riêng, chỉ lộ ra qua view trong `api` đã đăng ký ở `api.nguon_du_lieu`.

**Tech Stack:** Node 22 (Fastify 5, `node:test`), Vue 3, PostgreSQL 17 + PostgREST, Flowable REST 7.1.0 (BPMN + DMN), APISIX, Keycloak, pdf-lib, `@xmldom/xmldom` (MIT, mới).

**Spec:** [docs/superpowers/specs/2026-10-30-da-quy-trinh-design.md](../specs/2026-10-30-da-quy-trinh-design.md) · định hướng A–E: [2026-10-30-nang-cap-da-quy-trinh-design.md](../specs/2026-10-30-nang-cap-da-quy-trinh-design.md)

## Global Constraints

- Mỗi file mới có dòng `SPDX-License-Identifier` (giá trị `Apache-2.0`) (comment theo cú pháp của file).
- Code, định danh, comment, commit message bằng tiếng Anh; chữ hiện cho người dùng bằng tiếng Việt.
- Migration trong `app/sql/*.sql` chạy lại **mỗi lần** `docker compose up` theo thứ tự tên file: mọi câu lệnh phải chạy lại được (`IF NOT EXISTS`, `CREATE OR REPLACE`, khối `DO` có kiểm tra).
- Không sửa/xóa dòng nào của `api.documents` và `api.document_events` (append-only; chỉ DDL).
- Default privileges cho `app_user` quyền CRUD trên mọi bảng/view mới trong `api` (xem `platform/postgres/init.sh`): mọi view/bảng mới phải `REVOKE ALL ... FROM app_user` rồi cấp đúng quyền.
- Flowable `flowable/flowable-rest:7.1.0`; DMN deploy qua `dmn-api/dmn-repository/deployments`; chạy DMN qua REST ở `dmn-api/dmn-rule/execute`.
- Mỗi lớp (layer) kết thúc bằng `/gate` và **một** commit, chỉ commit sau khi người dùng duyệt; commit một dòng dạng `feat(scope): ...`, không trailer; `git add` theo đường dẫn cụ thể (không `-A`, `.`).
- Thư viện mới chỉ dùng giấy phép OSI tương thích Apache-2.0 và khai trong README.

## Điểm lệch so với spec (phát hiện khi đọc code; cập nhật spec ở Task 27)

| # | Spec | Plan | Lý do |
|---|---|---|---|
| 1 | File mới `004_silos.sql`, `005_ledger_general.sql` | Đổi tên `002_students.sql` → `002_silos.sql` (mọi silo); sửa `003_ledger.sql` tại chỗ; `004_lien_thong.sql` cho view cần sổ ghi | Mọi file chạy lại mỗi lần `up`: `002`/`003` cũ sẽ lỗi trên `api.students` dạng view và cột `holder_id` |
| 2 | Cột `so_giay_vay_von`, `so_giay_nvqs` trong `api.students` | View riêng `api.han_muc_giay`, tra bằng lookup thứ hai | `api.students` tạo ở `002`, trước bảng sổ ghi |
| 3 | DMN lý do "đơn vị/bộ môn chưa có trưởng" | View trả nhóm dự phòng (`phong-dao-tao`, `ban-giam-doc`); không tìm thấy học phần/cán bộ thì BPMN/DMN chuyển thẳng cấp trên | Task có `candidateGroups` rỗng không ai thấy, hồ sơ kẹt mãi |
| 4 | — | Đầu vào DMN chỉ được là trường **bắt buộc** của form, `initiator`, biến tra cứu; preflight chỉ chạy DMN khi đủ trường bắt buộc | Trường tùy chọn để trống không thành biến ⇒ DMN gãy (đã thử) |
| 5 | Tên lookup `^[a-z_]+$`; `nguon_du_lieu.cot_khoa` | Tên lookup `^[a-z]+$`; bỏ `cot_khoa` | Để `<ten>_<cột>` không mơ hồ; `cot_khoa` không ai dùng |
| 6 | `assignee="${bien}"` | Chỉ `${initiator}` | Chỉ có một cách dùng; hẹp hơn thì an toàn hơn |
| 7 | AI theo tiêu chí ở phần B | Cờ tạm `dataObject aiNoteReview = "true"` cho xác nhận sinh viên | Giữ AI cũ mà không gắn khóa quy trình vào JS; phần B thay bằng `screeningCriteria` |
| 8 | `metadata = {don_vi, so_tien}` | Lấy qua `dataObject ledgerAmount`, `ledgerUnit` (tên biến) | Không đưa tên biến của tờ trình vào JS |
| 9 | Lớp 5 riêng cho mẫu văn bản | Mẫu văn bản làm ở lớp 3; `ban-hanh-de-cuong`, `phieu-phe-duyet` là biến thể có tiêu đề của mẫu chung | Lớp 3 đã phải sửa `issuing.js`; ít mã hơn |
| 10 | "Đã xử lý" của Trưởng phòng | Biến quy trình `approvers` (`,u1,u2,`) + `approvalTrail` (JSON), không claim task | Claim rồi lỗi khi complete sẽ giấu task khỏi cả nhóm |
| 11 | Lỗi worker → `workerError` | Worker `lookup` báo `fail` cho Flowable (thử lại), không hoàn thành job | Hoàn thành job thiếu biến làm DMN phía sau gãy |
| 12 | Cấp lỗi khác → về bước duyệt vừa xong | Tờ trình: mọi lỗi cấp → Ban Giám đốc | Tránh vòng lặp kiểm tra lại ↔ cấp khi lỗi hệ thống kéo dài |
| 13 | Tải lên multipart | JSON `{files:[{name, content}]}`; `deploy-process.sh` gọi API này bằng tài khoản quản trị | Không thêm thư viện multipart; script không còn đi vòng qua bộ kiểm tra |
| 14 | Khởi động chỉ deploy khóa chưa có | Deploy lại gói đóng sẵn khi nội dung đổi (`deploymentName = <key>@<băm>`) | Bản cài cũ đã có `xac-nhan-sinh-vien` dùng hàm SQL |
| 15 | — | Nhập lại realm Keycloak cho bản cài cũ (`--import-realm` không ghi đè realm đã có) | Vai trò/tài khoản mới không tự xuất hiện |
| 16 | Hạn mẫu chung chưa nêu | `phieu-xac-nhan-chung` hết hạn 31/12 năm cấp | Cần một giá trị cho cột `expires_at NOT NULL` |

## Cấu trúc file

| File | Trách nhiệm |
|---|---|
| `app/sql/002_silos.sql` (đổi tên từ `002_students.sql`) | Schema `dao_tao`, `ctsv`, `nhan_su`, `tai_chinh`, dữ liệu mẫu, chuyển `api.students` cũ, view `api.students`, `api.dt_sinh_vien` |
| `app/sql/003_ledger.sql` | Sổ văn bản tổng quát (`holder_id`, cột mới, băm, hạn theo mẫu, chặn vượt định mức) |
| `app/sql/004_lien_thong.sql` (mới) | View `can_bo`, `hoc_phan`, `han_muc_giay`, `dinh_muc_con_lai`; bảng `nguon_du_lieu` |
| `app/sql/tests/002_silos_test.sql`, `003_ledger_test.sql`, `004_lien_thong_test.sql` | Kiểm thử SQL |
| `app/server/definition.js` (mới) | Đọc XML, dataObject, form khởi tạo, khai báo lookup; `definitionConfig` |
| `app/server/validate.js` (mới) | Bộ kiểm tra BPMN/DMN theo danh sách cho phép |
| `app/server/deploy.js` (mới) | Ghim khóa DMN, deploy gói, deploy gói đóng sẵn lúc khởi động |
| `app/server/lookup.js` (mới) | Worker `lookup`, `runLookups`, `loadSources` |
| `app/server/rules.js` (mới) | `reasonsOf`, `executeDecision` (DMN qua REST) |
| `app/server/test-sources.js` (mới) | Bản sao `api.nguon_du_lieu` cho test |
| `app/server/screening.js`, `issuing.js`, `documents.js`, `workers.js`, `platform.js`, `assistance.js`, `index.js` | Sửa theo từng task |
| `app/processes/*.bpmn20.xml`, `*.dmn` | Ba quy trình + bảng luật |
| `app/web/src/App.vue`, `Documents.vue`, `Admin.vue` (mới), `verify.js` | Giao diện tối thiểu |
| `platform/apisix/apisix.yaml`, `platform/keycloak/realm-dxos.json` | Route DMN, vai trò/tài khoản |
| `scripts/e2e.sh`, `scripts/deploy-process.sh`, `scripts/import-csv.sh`, `app/data/students-sample.csv`, `app/eval/screening.js` | Kiểm thử, công cụ |

Lệnh dùng xuyên suốt (chạy từ gốc kho mã, hệ thống đang chạy bằng `docker compose up -d`):

```bash
cd app && npm test && cd ..                        # unit test (cần font: xem Dockerfile; test PDF tự bỏ qua nếu thiếu)
docker compose run --rm app-migrate                # chạy lại migration
./scripts/test-sql.sh                              # test SQL
docker compose up -d --build app                   # dựng lại BFF + web
./scripts/e2e.sh                                   # e2e
```

---

## Lớp 1 — Dữ liệu: silo phòng ban, sổ văn bản dùng chung, view liên thông

Sau lớp này ứng dụng **vẫn chạy như cũ** (giữ `check_eligibility`, `issue_document` vẫn nhận `student_id`, `document_list` vẫn có cột `student_id`); lớp 3 mới bỏ các bí danh này.

### Task 1: Thử DMN FIRST có hai cột kết quả (không commit)

**Files:** chỉ thư mục scratchpad của phiên (không vào kho mã).

- [ ] **Step 1: Tạo DMN + BPMN thử**

```bash
S=$(mktemp -d)
cat > "$S/r.dmn" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d" name="d" namespace="https://dxos.local/dmn">
  <decision id="spikeTwo" name="t"><decisionTable id="t" hitPolicy="FIRST">
    <input id="i"><inputExpression id="e" typeRef="number"><text>soTien</text></inputExpression></input>
    <output id="o1" name="capDuyet" typeRef="string"/><output id="o2" name="lyDoChuyenCap" typeRef="string"/>
    <rule id="r1"><inputEntry id="a"><text>&gt; 10</text></inputEntry><outputEntry id="x1"><text>"ban-giam-doc"</text></outputEntry><outputEntry id="y1"><text>"Vượt ngưỡng"</text></outputEntry></rule>
    <rule id="r2"><inputEntry id="b"><text>-</text></inputEntry><outputEntry id="x2"><text>"truong-phong"</text></outputEntry><outputEntry id="y2"><text>""</text></outputEntry></rule>
  </decisionTable></decision>
</definitions>
EOF
cat > "$S/r.bpmn20.xml" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="https://dxos.local/spike">
  <process id="spike-two" isExecutable="true"><startEvent id="s"/><sequenceFlow id="f1" sourceRef="s" targetRef="r"/>
    <serviceTask id="r" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>spikeTwo</flowable:string></flowable:field></extensionElements></serviceTask>
    <sequenceFlow id="f2" sourceRef="r" targetRef="w"/><userTask id="w"/></process>
</definitions>
EOF
echo "$S"
```

- [ ] **Step 2: Deploy, chạy hai ca, đọc biến, dọn**

```bash
set -a; . ./.env; set +a
F=$(docker inspect "$(docker compose ps -q flowable)" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}')
B=http://$F:8080/flowable-rest; A="-u rest-admin:$FLOWABLE_ADMIN_PASSWORD"
DID=$(curl -s $A -F "file=@$S/r.dmn" "$B/dmn-api/dmn-repository/deployments" | jq -r .id)
PID=$(curl -s $A -F "file=@$S/r.bpmn20.xml" "$B/service/repository/deployments" | jq -r .id)
for n in 5 50; do
  I=$(curl -s $A -H 'Content-Type: application/json' -d "{\"processDefinitionKey\":\"spike-two\",\"variables\":[{\"name\":\"soTien\",\"type\":\"long\",\"value\":$n}]}" $B/service/runtime/process-instances | jq -r .id)
  echo "$n -> $(curl -s $A $B/service/runtime/process-instances/$I/variables | jq -c '[.[]|select(.name!="soTien")|{name,value}]')"
done
curl -s -o /dev/null $A -X DELETE "$B/service/repository/deployments/$PID?cascade=true"
curl -s -o /dev/null $A -X DELETE "$B/dmn-api/dmn-repository/deployments/$DID"
```

Expected: `5 -> [{"name":"capDuyet","value":"truong-phong"},{"name":"lyDoChuyenCap","value":""}]` và `50 -> [...ban-giam-doc..., "Vượt ngưỡng"]` (thứ tự biến có thể khác).
Nếu chỉ có một biến: dừng lại, báo người dùng; phương án dự phòng là tách `toTrinh_lyDoChuyenCap` thành bảng FIRST thứ hai cùng đầu vào.

### Task 2: Silo sinh viên, nhân sự, đào tạo, tài chính (`002_silos.sql`)

**Files:**
- Rename: `app/sql/002_students.sql` → `app/sql/002_silos.sql`
- Rename: `app/sql/tests/002_students_test.sql` → `app/sql/tests/002_silos_test.sql`
- Modify: `app/data/students-sample.csv` (bỏ cột `disciplined`)
- Modify: `scripts/e2e.sh:133-146` (bảng nhập CSV), `scripts/import-csv.sh:4` (ví dụ dùng)

**Interfaces:**
- Produces: schema `dao_tao(sinh_vien, hoc_phan, chuan_dau_ra, bo_mon)`, `ctsv(ho_so)`, `nhan_su(can_bo, don_vi)`, `tai_chinh(dinh_muc)`; view `api.students` (cột như cũ: `student_id, full_name, birth_date, class_name, faculty, email, status, disciplined`); view ghi được `api.dt_sinh_vien(student_id, full_name, birth_date, class_name, faculty, email, status)`; giữ `api.semester_bounds`, `api.check_eligibility`.
- Tài khoản cán bộ mẫu (dùng lại ở Task 22): `gv.an`, `gv.binh`, `tbm.cntt`, `pdt.lan`, `nv.hcth`, `nv.qtvt`, `tp.hcth`, `tp.qtvt`, `bgd.hieutruong`, `qt.quytrinh`, `canbo.ctsv`.

- [ ] **Step 1: Viết test SQL mới (đang đỏ)**

`git mv app/sql/tests/002_students_test.sql app/sql/tests/002_silos_test.sql`, rồi thay toàn bộ nội dung:

```sql
-- SPDX-License-Identifier: Apache-2.0
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT (api.semester_bounds('2026-10-26')).starts = '2026-08-01';
  ASSERT (api.semester_bounds('2026-10-26')).ends   = '2026-12-31';
  ASSERT (api.semester_bounds('2027-03-01')).starts = '2027-01-01';
  ASSERT (api.check_eligibility('{"initiator":"2280600001","docType":"vay-von"}')->>'ok')::bool;
  ASSERT api.check_eligibility('{"initiator":"2280600002","docType":"xe-buyt"}')->'reasons' ? 'Sinh viên không ở trạng thái đang học';
  ASSERT NOT (api.check_eligibility('{"initiator":"khong-ton-tai","docType":"xe-buyt"}')->>'ok')::bool;
  ASSERT (SELECT count(*) FROM api.students) >= 30;  -- e2e imports extra rows from students-sample.csv
  ASSERT (SELECT status FROM api.students WHERE student_id = '2280600002') = 'bao-luu';
  ASSERT (SELECT disciplined FROM api.students WHERE student_id = '2280600027');
  -- A student imported by Phòng Đào tạo without a CTSV record is not disciplined.
  ASSERT NOT (SELECT disciplined FROM api.students WHERE student_id = '2280600001');
END $$;
-- The department tables themselves are not reachable with API roles.
DO $$ BEGIN
  BEGIN PERFORM 1 FROM dao_tao.sinh_vien; ASSERT false, 'app_service must not read dao_tao directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM tai_chinh.dinh_muc; ASSERT false, 'app_service must not read tai_chinh directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- The import view writes into the Đào tạo silo.
DO $$ BEGIN
  INSERT INTO api.dt_sinh_vien (student_id, full_name, status) VALUES ('test-import-1', 'Nhập Thử', 'dang-hoc');
  ASSERT (SELECT full_name FROM api.students WHERE student_id = 'test-import-1') = 'Nhập Thử';
END $$;
-- A student sees only their own row; ctsv sees all.
SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username":"2280600001"}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.students) = 1; END $$;
DO $$ BEGIN
  BEGIN INSERT INTO api.dt_sinh_vien (student_id, full_name) VALUES ('x', 'x'); ASSERT false, 'app_user must not import';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"canbo.ctsv","realm_access":{"roles":["ctsv"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.students) >= 30; END $$;
ROLLBACK;
```

- [ ] **Step 2: Chạy test, xác nhận đỏ**

Run: `./scripts/test-sql.sh`
Expected: FAIL ở `002_silos_test.sql` (`relation "api.dt_sinh_vien" does not exist`).

- [ ] **Step 3: Viết `002_silos.sql`**

`git mv app/sql/002_students.sql app/sql/002_silos.sql`, thay toàn bộ nội dung:

```sql
-- SPDX-License-Identifier: Apache-2.0
-- Department silos. Each office keeps its own schema in its own naming; none is exposed by PostgREST
-- (PGRST_DB_SCHEMAS=api). The orchestration layer reads them only through api views. Safe to run many times.

CREATE SCHEMA IF NOT EXISTS dao_tao;   -- Phòng Đào tạo
CREATE SCHEMA IF NOT EXISTS ctsv;      -- Phòng Công tác sinh viên
CREATE SCHEMA IF NOT EXISTS nhan_su;   -- Phòng Tổ chức - Nhân sự
CREATE SCHEMA IF NOT EXISTS tai_chinh; -- Phòng Kế hoạch - Tài chính

CREATE TABLE IF NOT EXISTS dao_tao.sinh_vien (
  mssv text PRIMARY KEY,
  ho_ten text NOT NULL,
  ngay_sinh date,
  lop text,
  khoa text,
  email text,
  tinh_trang text NOT NULL DEFAULT 'dang-hoc' CHECK (tinh_trang IN ('dang-hoc','bao-luu','thoi-hoc','tot-nghiep'))
);
CREATE TABLE IF NOT EXISTS dao_tao.bo_mon (ma_bm text PRIMARY KEY, ten text NOT NULL, nhom_truong text);
CREATE TABLE IF NOT EXISTS dao_tao.hoc_phan (
  ma_hp text PRIMARY KEY, ten_hp text NOT NULL, so_tin_chi int NOT NULL, bo_mon text NOT NULL REFERENCES dao_tao.bo_mon
);
CREATE TABLE IF NOT EXISTS dao_tao.chuan_dau_ra (
  ma_hp text NOT NULL REFERENCES dao_tao.hoc_phan, ma_clo text NOT NULL, noi_dung text NOT NULL, PRIMARY KEY (ma_hp, ma_clo)
);
CREATE TABLE IF NOT EXISTS ctsv.ho_so (mssv text PRIMARY KEY, bi_ky_luat boolean NOT NULL DEFAULT false, diem_ren_luyen int);
CREATE TABLE IF NOT EXISTS nhan_su.don_vi (ma_dv text PRIMARY KEY, ten text NOT NULL, nhom_truong text);
CREATE TABLE IF NOT EXISTS nhan_su.can_bo (
  ma_cb text PRIMARY KEY, ho_ten text NOT NULL, don_vi text NOT NULL REFERENCES nhan_su.don_vi, bo_mon text, chuc_vu text NOT NULL
);
CREATE TABLE IF NOT EXISTS tai_chinh.dinh_muc (
  don_vi text NOT NULL, nam int NOT NULL, han_muc bigint NOT NULL, nguong_truong_phong bigint NOT NULL, PRIMARY KEY (don_vi, nam)
);

-- Databases created before the silos had api.students as a table: move its rows, then replace it with a view.
-- CASCADE also drops api.document_list, which 003_ledger.sql recreates in the same run.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'api' AND tablename = 'students') THEN
    INSERT INTO dao_tao.sinh_vien (mssv, ho_ten, ngay_sinh, lop, khoa, email, tinh_trang)
      SELECT student_id, full_name, birth_date, class_name, faculty, email, status FROM api.students ON CONFLICT DO NOTHING;
    INSERT INTO ctsv.ho_so (mssv, bi_ky_luat) SELECT student_id, disciplined FROM api.students ON CONFLICT DO NOTHING;
    ALTER TABLE IF EXISTS api.documents DROP CONSTRAINT IF EXISTS documents_student_id_fkey;
    DROP TABLE api.students CASCADE;
  END IF;
END $$;

-- The joined student record: Đào tạo owns enrolment, CTSV owns discipline. Students see their own row, CTSV sees
-- all; service and owner roles (workers, SECURITY DEFINER ledger functions) are not filtered.
CREATE OR REPLACE VIEW api.students WITH (security_barrier = true) AS
SELECT s.mssv AS student_id, s.ho_ten AS full_name, s.ngay_sinh AS birth_date, s.lop AS class_name, s.khoa AS faculty,
       s.email, s.tinh_trang AS status, coalesce(h.bi_ky_luat, false) AS disciplined
FROM dao_tao.sinh_vien s
LEFT JOIN ctsv.ho_so h USING (mssv)
WHERE current_user <> 'app_user'
   OR s.mssv = current_setting('request.jwt.claims', true)::jsonb ->> 'preferred_username'
   OR (current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles') ? 'ctsv';
COMMENT ON VIEW api.students IS 'Hồ sơ sinh viên ghép từ Phòng Đào tạo và Phòng CTSV; sinh viên chỉ thấy dòng của mình, CTSV thấy tất cả';

-- Phòng Đào tạo's CSV export lands here (scripts/import-csv.sh dt_sinh_vien ...). Simple view: insertable and upsertable.
CREATE OR REPLACE VIEW api.dt_sinh_vien AS
SELECT mssv AS student_id, ho_ten AS full_name, ngay_sinh AS birth_date, lop AS class_name, khoa AS faculty, email, tinh_trang AS status
FROM dao_tao.sinh_vien;
COMMENT ON VIEW api.dt_sinh_vien IS 'Cổng nhập danh sách sinh viên của Phòng Đào tạo (chỉ dịch vụ)';

REVOKE ALL ON api.students, api.dt_sinh_vien FROM app_user, app_service;
GRANT SELECT ON api.students TO app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.dt_sinh_vien TO app_service;

-- HK1 = 01/08-31/12, HK2 = 01/01-31/07.
CREATE OR REPLACE FUNCTION api.semester_bounds(at date) RETURNS TABLE(starts date, ends date)
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN extract(month FROM at) >= 8 THEN make_date(extract(year FROM at)::int, 8, 1)
              ELSE make_date(extract(year FROM at)::int, 1, 1) END,
         CASE WHEN extract(month FROM at) >= 8 THEN make_date(extract(year FROM at)::int, 12, 31)
              ELSE make_date(extract(year FROM at)::int, 7, 31) END
$$;

-- Kept until the process uses its DMN table (removed in layer 3). 003_ledger.sql adds the quota check.
CREATE OR REPLACE FUNCTION api.check_eligibility(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE
  s api.students;
  reasons text[] := '{}';
BEGIN
  SELECT * INTO s FROM api.students WHERE student_id = p ->> 'initiator';
  IF NOT FOUND THEN
    reasons := array_append(reasons, 'Không tìm thấy sinh viên');
  ELSE
    IF s.status <> 'dang-hoc' THEN reasons := array_append(reasons, 'Sinh viên không ở trạng thái đang học'); END IF;
    IF s.disciplined THEN reasons := array_append(reasons, 'Sinh viên đang bị kỷ luật'); END IF;
  END IF;
  RETURN jsonb_build_object('ok', cardinality(reasons) = 0, 'reasons', to_jsonb(reasons));
END $$;

REVOKE EXECUTE ON FUNCTION api.semester_bounds(date), api.check_eligibility(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.semester_bounds(date), api.check_eligibility(jsonb) TO app_service;

-- Sample data (each silo seeds only rows it does not have yet).
INSERT INTO dao_tao.sinh_vien (mssv, ho_ten, ngay_sinh, lop, khoa, email, tinh_trang)
SELECT '22806000' || lpad(n::text, 2, '0'),
       CASE n WHEN 1 THEN 'Nguyễn Văn An' WHEN 2 THEN 'Trần Thị Bình' WHEN 3 THEN 'Lê Minh Châu' ELSE 'Sinh viên mẫu ' || n END,
       date '2004-01-01' + n * 17,
       '22DTH' || (1 + n % 3),
       CASE WHEN n % 2 = 0 THEN 'Công nghệ thông tin' ELSE 'Quản trị kinh doanh' END,
       'sv' || (2280600000 + n) || '@example.edu.vn',
       CASE WHEN n = 2 THEN 'bao-luu' WHEN n IN (28, 29) THEN 'thoi-hoc' WHEN n = 30 THEN 'tot-nghiep' ELSE 'dang-hoc' END
FROM generate_series(1, 30) n
ON CONFLICT (mssv) DO NOTHING;
INSERT INTO ctsv.ho_so (mssv, bi_ky_luat, diem_ren_luyen)
SELECT '22806000' || lpad(n::text, 2, '0'), n = 27, 70 + n % 25 FROM generate_series(2, 30) n
ON CONFLICT (mssv) DO NOTHING;

-- nhom_truong is the Keycloak group of the head; NULL means no head (views fall back to the level above).
INSERT INTO dao_tao.bo_mon VALUES
  ('cntt', 'Bộ môn Công nghệ phần mềm', 'tbm-cntt'),
  ('qtkd', 'Bộ môn Quản trị kinh doanh', 'tbm-qtkd'),
  ('kt', 'Bộ môn Kế toán', NULL)
ON CONFLICT (ma_bm) DO NOTHING;
INSERT INTO dao_tao.hoc_phan VALUES
  ('INT3306', 'Phát triển ứng dụng web', 3, 'cntt'),
  ('INT2208', 'Công nghệ phần mềm', 3, 'cntt'),
  ('INT3110', 'Phân tích và thiết kế hướng đối tượng', 3, 'cntt'),
  ('INT3401', 'Trí tuệ nhân tạo', 3, 'cntt'),
  ('INT2211', 'Cơ sở dữ liệu', 4, 'cntt'),
  ('INT3507', 'Chuyên đề phần mềm nguồn mở', 2, 'cntt'),
  ('BSA2002', 'Nguyên lý marketing', 3, 'qtkd'),
  ('BSA2103', 'Quản trị học', 3, 'qtkd'),
  ('BSA3001', 'Quản trị chiến lược', 3, 'qtkd'),
  ('ACC2001', 'Nguyên lý kế toán', 3, 'kt')
ON CONFLICT (ma_hp) DO NOTHING;
-- Three learning outcomes per course, except INT3507 (no outcomes yet, a rule case).
INSERT INTO dao_tao.chuan_dau_ra (ma_hp, ma_clo, noi_dung)
SELECT h.ma_hp, 'CLO' || c, CASE c WHEN 1 THEN 'Trình bày được kiến thức nền tảng của ' WHEN 2 THEN 'Vận dụng được ' ELSE 'Đánh giá được giải pháp trong ' END || h.ten_hp
FROM dao_tao.hoc_phan h, generate_series(1, 3) c
WHERE h.ma_hp <> 'INT3507'
ON CONFLICT DO NOTHING;

INSERT INTO nhan_su.don_vi VALUES
  ('hcth', 'Phòng Hành chính - Tổng hợp', 'tp-hcth'),
  ('qtvt', 'Phòng Quản trị - Vật tư', 'tp-qtvt'),
  ('khoa-cntt', 'Khoa Công nghệ thông tin', NULL),
  ('pdt', 'Phòng Đào tạo', NULL),
  ('ctsv', 'Phòng Công tác sinh viên', NULL),
  ('bgd', 'Ban Giám đốc', NULL)
ON CONFLICT (ma_dv) DO NOTHING;
INSERT INTO nhan_su.can_bo VALUES
  ('gv.an', 'Nguyễn Văn An', 'khoa-cntt', 'cntt', 'Giảng viên'),
  ('gv.binh', 'Lê Thị Bình', 'khoa-cntt', 'qtkd', 'Giảng viên'),
  ('tbm.cntt', 'Trần Quốc Cường', 'khoa-cntt', 'cntt', 'Trưởng bộ môn'),
  ('pdt.lan', 'Phạm Thị Lan', 'pdt', NULL, 'Chuyên viên'),
  ('nv.hcth', 'Đỗ Minh Hải', 'hcth', NULL, 'Chuyên viên'),
  ('nv.qtvt', 'Vũ Thu Trang', 'qtvt', NULL, 'Chuyên viên'),
  ('tp.hcth', 'Hoàng Văn Dũng', 'hcth', NULL, 'Trưởng phòng'),
  ('tp.qtvt', 'Ngô Thị Mai', 'qtvt', NULL, 'Trưởng phòng'),
  ('bgd.hieutruong', 'Bùi Đức Thắng', 'bgd', NULL, 'Hiệu trưởng'),
  ('qt.quytrinh', 'Đặng Thanh Tùng', 'khoa-cntt', NULL, 'Quản trị hệ thống'),
  ('canbo.ctsv', 'Phạm Hoa', 'ctsv', NULL, 'Chuyên viên')
ON CONFLICT (ma_cb) DO NOTHING;

INSERT INTO tai_chinh.dinh_muc (don_vi, nam, han_muc, nguong_truong_phong)
SELECT d, extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, m, t
FROM (VALUES ('hcth', 50000000::bigint, 20000000::bigint), ('qtvt', 30000000, 10000000)) v(d, m, t)
ON CONFLICT (don_vi, nam) DO NOTHING;

NOTIFY pgrst, 'reload schema';
```

- [ ] **Step 4: Đổi CSV mẫu và lệnh nhập sang silo Đào tạo**

```bash
sed -i '1s/,disciplined$//; 2,$s/,\(true\|false\)$//' app/data/students-sample.csv
sed -i 's#scripts/import-csv.sh students app/data/students-sample.csv#scripts/import-csv.sh dt_sinh_vien app/data/students-sample.csv#' scripts/import-csv.sh
sed -i 's#\./scripts/import-csv.sh students #./scripts/import-csv.sh dt_sinh_vien #g' scripts/e2e.sh
head -2 app/data/students-sample.csv
```

Expected: dòng đầu `student_id,full_name,birth_date,class_name,faculty,email,status` (hết `disciplined`). Trong `scripts/e2e.sh` các lệnh `import-csv.sh` dùng `dt_sinh_vien`; các dòng đọc lại qua `/data/students?...` giữ nguyên (view ghép vẫn thấy dòng mới). Dòng `check "CSV import: missing file fails"` vẫn dùng tên bảng `students` cũng được (lỗi vì thiếu file trước).

- [ ] **Step 5: Chạy migration + test SQL**

Run: `docker compose run --rm app-migrate && ./scripts/test-sql.sh`
Expected: `SQL tests passed`. (`003_ledger.sql` vẫn chạy được vì nó chỉ thêm `quota_used` và tạo lại `document_list` bằng `JOIN api.students`.)

### Task 3: Sổ văn bản dùng chung (`003_ledger.sql`)

**Files:**
- Modify: `app/sql/003_ledger.sql` (toàn bộ, nội dung bên dưới)
- Modify: `app/sql/tests/003_ledger_test.sql`

**Interfaces:**
- Consumes: `dao_tao.sinh_vien`, `nhan_su.can_bo` (Task 2); `api.dinh_muc_con_lai` (Task 4, gọi lúc chạy trong `issue_document`).
- Produces:
  - `api.documents(id, process_instance_id, holder_id, doc_type, issued_at, expires_at, pdf_sha256, approved_by, is_exception, exception_note, process_key, template, issuer_group, metadata jsonb, source_sha256)`
  - `api.issue_document(p jsonb) → uuid`: nhận `holder_id` (hoặc bí danh `student_id` tới lớp 3), `doc_type, pdf_sha256, approved_by, process_key, template, issuer_group, metadata, source_sha256, is_exception, exception_note, id`. Lỗi `quota: …`, `dinh-muc: …`.
  - `api.document_expiry(issued timestamptz, template text DEFAULT 'giay-xac-nhan') → timestamptz`
  - `api.verify_document(p jsonb) → jsonb`: thêm `process_key`, `template`, `source_sha256`, `holder_name` (cán bộ); sinh viên vẫn `name_short`, `student_tail`.
  - `api.document_list`: cột `id, holder_id, student_id (bí danh, bỏ ở lớp 3), full_name, doc_type, process_key, template, issued_at, expires_at, status, student_changed, issuer_group`.

- [ ] **Step 1: Ghi lại băm thật trước khi đổi**

```bash
docker compose exec -T postgres psql -U postgres -Atc "SELECT api.verify_ledger()"
docker compose exec -T postgres psql -U postgres -Atc "SELECT count(*) FROM api.document_events"
```

Expected: `{"ok": true, "events": N, ...}` với N ≥ 1 (có ít nhất giấy mẫu `seed-vay-von-…`). Ghi lại N.

- [ ] **Step 2: Thêm test mới (đỏ) vào cuối `003_ledger_test.sql`, trước `ROLLBACK;`**

```sql
-- Generalised ledger: any holder, process and template; new columns are sealed by the chain.
DO $$ DECLARE a uuid; v jsonb; BEGIN
  a := api.issue_document(jsonb_build_object('process_instance_id', 't-gen-1', 'holder_id', 'gv.an', 'doc_type', 'duyet-de-cuong',
    'pdf_sha256', 'aa', 'approved_by', 'pdt.lan', 'issuer_group', 'phong-dao-tao', 'process_key', 'duyet-de-cuong',
    'template', 'ban-hanh-de-cuong', 'source_sha256', 'bb'));
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v->>'status' = 'hop-le' AND v->>'template' = 'ban-hanh-de-cuong' AND v->>'source_sha256' = 'bb', v::text;
  ASSERT v->>'holder_name' = 'Nguyễn Văn An' AND NOT v ? 'student_tail', v::text;
  ASSERT (SELECT expires_at FROM api.documents WHERE id = a) >= make_timestamptz(extract(year FROM now())::int, 7, 31, 0, 0, 0, 'Asia/Ho_Chi_Minh');
  ASSERT (api.verify_ledger()->>'ok')::bool;
  -- Rewriting a sealed new column breaks the chain (simulated as the owner, bypassing the trigger).
  ALTER TABLE api.documents DISABLE TRIGGER append_only;
  UPDATE api.documents SET source_sha256 = 'cc' WHERE id = a;
  ASSERT NOT (api.verify_ledger()->>'ok')::bool, 'source hash must be sealed';
  UPDATE api.documents SET source_sha256 = 'bb' WHERE id = a;
  ALTER TABLE api.documents ENABLE TRIGGER append_only;
  -- Bus letters still need a student; quota still applies only to certificates.
  ASSERT api.document_expiry('2026-12-20T10:00:00Z', 'phieu-phe-duyet') = make_timestamptz(2026, 12, 31, 23, 59, 59, 'Asia/Ho_Chi_Minh');
  ASSERT api.document_expiry('2026-09-01T10:00:00Z', 'ban-hanh-de-cuong') = make_timestamptz(2027, 7, 31, 23, 59, 59, 'Asia/Ho_Chi_Minh');
  BEGIN PERFORM api.issue_document('{"process_instance_id":"t-gen-2","holder_id":"x","doc_type":"","pdf_sha256":"a","approved_by":"b"}');
    ASSERT false, 'empty doc_type'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
-- The issuing group sees what it issued; another group does not.
SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username":"pdt.lan","realm_access":{"roles":["phong-dao-tao"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.document_list WHERE process_key = 'duyet-de-cuong') >= 1; END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"gv.an","realm_access":{"roles":["giang-vien"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.document_list WHERE holder_id = 'gv.an') >= 1; END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"nv.hcth","realm_access":{"roles":["nhan-vien"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.document_list WHERE process_key = 'duyet-de-cuong') = 0; END $$;
SET LOCAL ROLE app_service;
```

Trong cùng file, đổi các `'student_id', '2280600001'` của khối "Extra checks" sang `'holder_id', '2280600001'`; giữ nguyên khối đầu (dùng `"student_id"`) để kiểm bí danh.

Run: `./scripts/test-sql.sh` → Expected: FAIL (`template` không có trong kết quả / cột không tồn tại).

- [ ] **Step 3: Thay toàn bộ `app/sql/003_ledger.sql`**

```sql
-- SPDX-License-Identifier: Apache-2.0
-- Append-only, hash-chained ledger of every document a process issues. Safe to run many times.
-- Writes go only through the SECURITY DEFINER functions below (EXECUTE for app_service only).

CREATE TABLE IF NOT EXISTS api.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  process_instance_id text NOT NULL UNIQUE,
  holder_id text NOT NULL,
  doc_type text NOT NULL CONSTRAINT documents_doc_type_nonempty CHECK (doc_type <> ''),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  pdf_sha256 text NOT NULL,
  approved_by text NOT NULL,
  is_exception boolean NOT NULL DEFAULT false,
  exception_note text,
  process_key text,
  template text,
  issuer_group text,
  metadata jsonb,
  source_sha256 text
);
COMMENT ON TABLE api.documents IS 'Văn bản đã phát hành; chỉ thêm, không sửa, không xóa';

-- Ledgers created for student letters only: DDL only (the append-only triggers fire on DML, never on ALTER),
-- so no row changes and the stored hashes stay valid.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'api' AND table_name = 'documents' AND column_name = 'student_id') THEN
    ALTER TABLE api.documents RENAME COLUMN student_id TO holder_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_doc_type_nonempty') THEN
    ALTER TABLE api.documents DROP CONSTRAINT IF EXISTS documents_doc_type_check;
    ALTER TABLE api.documents ADD CONSTRAINT documents_doc_type_nonempty CHECK (doc_type <> '');
  END IF;
END $$;
ALTER TABLE api.documents DROP CONSTRAINT IF EXISTS documents_student_id_fkey;
ALTER TABLE api.documents ADD COLUMN IF NOT EXISTS process_key text, ADD COLUMN IF NOT EXISTS template text,
  ADD COLUMN IF NOT EXISTS issuer_group text, ADD COLUMN IF NOT EXISTS metadata jsonb, ADD COLUMN IF NOT EXISTS source_sha256 text;

CREATE TABLE IF NOT EXISTS api.document_events (
  seq bigserial PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES api.documents,
  kind text NOT NULL CHECK (kind IN ('cap','thu-hoi')),
  reason text,
  actor text NOT NULL,
  at timestamptz NOT NULL,
  prev_hash text NOT NULL,
  hash text NOT NULL
);
COMMENT ON TABLE api.document_events IS 'Sự kiện cấp/thu hồi, nối chuỗi băm SHA-256';

CREATE OR REPLACE FUNCTION api.forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS append_only ON api.documents;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON api.documents FOR EACH ROW EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only_truncate ON api.documents;
CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON api.documents FOR EACH STATEMENT EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only ON api.document_events;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON api.document_events FOR EACH ROW EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only_truncate ON api.document_events;
CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON api.document_events FOR EACH STATEMENT EXECUTE FUNCTION api.forbid_change();

ALTER TABLE api.documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_read ON api.documents;
CREATE POLICY service_read ON api.documents FOR SELECT TO app_service USING (true);
ALTER TABLE api.document_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_read ON api.document_events;
CREATE POLICY service_read ON api.document_events FOR SELECT TO app_service USING (true);

-- Validity by template, in Vietnam time: certificates 30 days capped at the semester end; syllabi until 31/07 of the
-- academic year; approval slips and generic records until 31/12 of the year issued.
DROP FUNCTION IF EXISTS api.document_expiry(timestamptz);
CREATE OR REPLACE FUNCTION api.document_expiry(issued timestamptz, template text DEFAULT 'giay-xac-nhan') RETURNS timestamptz
LANGUAGE sql STABLE AS $$
  SELECT CASE coalesce(template, 'giay-xac-nhan')
    WHEN 'giay-xac-nhan' THEN least(issued + interval '30 days',
      ((api.semester_bounds((issued AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)).ends + time '23:59:59') AT TIME ZONE 'Asia/Ho_Chi_Minh')
    WHEN 'ban-hanh-de-cuong' THEN (make_date(extract(year FROM issued AT TIME ZONE 'Asia/Ho_Chi_Minh')::int
      + CASE WHEN extract(month FROM issued AT TIME ZONE 'Asia/Ho_Chi_Minh') >= 8 THEN 1 ELSE 0 END, 7, 31) + time '23:59:59') AT TIME ZONE 'Asia/Ho_Chi_Minh'
    ELSE (make_date(extract(year FROM issued AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 12, 31) + time '23:59:59') AT TIME ZONE 'Asia/Ho_Chi_Minh'
  END
$$;

-- The 'cap' event seals the whole document row. Columns added after the first release come last: concat_ws skips
-- NULL, so rows issued before them hash exactly as they did.
CREATE OR REPLACE FUNCTION api.document_event_hash(prev_hash text, document_id uuid, kind text, reason text, actor text, at timestamptz)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT encode(sha256(convert_to(concat_ws('|', prev_hash, document_id, kind, coalesce(reason, ''), actor,
    to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    CASE WHEN kind = 'cap' THEN (
      SELECT encode(sha256(convert_to(concat_ws('|', d.process_instance_id, d.holder_id, d.doc_type, d.pdf_sha256,
        to_char(d.issued_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        to_char(d.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        d.is_exception, d.approved_by, coalesce(d.exception_note, ''),
        d.process_key, d.template, d.issuer_group, d.metadata::text, d.source_sha256), 'UTF8')), 'hex')
      FROM api.documents d WHERE d.id = document_event_hash.document_id) END), 'UTF8')), 'hex')
$$;

-- vay-von/nvqs certificates: is there an issued, unrevoked one of this type for the student this semester?
DROP FUNCTION IF EXISTS api.quota_used(text, text);
CREATE OR REPLACE FUNCTION api.quota_used(holder text, type text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT type IN ('vay-von', 'nvqs') AND EXISTS (
    SELECT 1 FROM api.documents d, api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) sem
    WHERE d.holder_id = holder AND d.doc_type = type AND coalesce(d.template, 'giay-xac-nhan') = 'giay-xac-nhan'
      AND d.issued_at >= sem.starts::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
      AND d.issued_at < (sem.ends + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
      AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi'))
$$;

CREATE OR REPLACE FUNCTION api.append_document_event(doc uuid, ev_kind text, ev_reason text, ev_actor text, ev_at timestamptz)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prev text;
BEGIN
  -- Serialises writers so seq order equals chain order.
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  SELECT e.hash INTO prev FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
  prev := coalesce(prev, repeat('0', 64));
  INSERT INTO api.document_events (document_id, kind, reason, actor, at, prev_hash, hash)
  VALUES (doc, ev_kind, ev_reason, ev_actor, ev_at, prev,
          api.document_event_hash(prev, doc, ev_kind, ev_reason, ev_actor, ev_at));
END $$;

CREATE OR REPLACE FUNCTION api.issue_document(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  existing uuid;
  new_id uuid := coalesce((p ->> 'id')::uuid, gen_random_uuid());
  holder text := coalesce(p ->> 'holder_id', p ->> 'student_id');  -- student_id: callers before layer 3
  tmpl text := coalesce(p ->> 'template', 'giay-xac-nhan');
  amount bigint := (p -> 'metadata' ->> 'so_tien')::bigint;
  left_amount bigint;
  ts timestamptz;
BEGIN
  -- Lock before the idempotency check so concurrent retries of one process see each other.
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  SELECT d.id INTO existing FROM api.documents d WHERE d.process_instance_id = p ->> 'process_instance_id';
  IF FOUND THEN
    RETURN existing;
  END IF;
  IF tmpl = 'giay-xac-nhan' AND NOT coalesce((p ->> 'is_exception')::boolean, false) AND api.quota_used(holder, p ->> 'doc_type') THEN
    RAISE EXCEPTION 'quota: sinh viên % đã có giấy % còn hiệu lực trong học kỳ', holder, p ->> 'doc_type';
  END IF;
  -- The only business rule in the ledger: under the ledger lock, so two approvals at the same moment cannot both
  -- spend the same budget. Above the remaining budget only Ban Giám đốc may approve; the BPMN re-routes otherwise.
  IF amount IS NOT NULL AND coalesce(p ->> 'issuer_group', '') <> 'ban-giam-doc' THEN
    SELECT m.con_lai INTO left_amount FROM api.dinh_muc_con_lai m WHERE m.don_vi = p -> 'metadata' ->> 'don_vi';
    IF left_amount IS NULL OR amount > left_amount THEN
      RAISE EXCEPTION 'dinh-muc: đơn vị % còn % đ, tờ trình % đ', p -> 'metadata' ->> 'don_vi', coalesce(left_amount, 0), amount;
    END IF;
  END IF;
  ts := clock_timestamp();
  INSERT INTO api.documents (id, process_instance_id, holder_id, doc_type, issued_at, expires_at, pdf_sha256, approved_by,
                             is_exception, exception_note, process_key, template, issuer_group, metadata, source_sha256)
  VALUES (new_id, p ->> 'process_instance_id', holder, p ->> 'doc_type', ts, api.document_expiry(ts, tmpl),
          p ->> 'pdf_sha256', p ->> 'approved_by', coalesce((p ->> 'is_exception')::boolean, false), p ->> 'exception_note',
          p ->> 'process_key', p ->> 'template', p ->> 'issuer_group', p -> 'metadata', p ->> 'source_sha256');
  PERFORM api.append_document_event(new_id, 'cap', NULL, p ->> 'approved_by', ts);
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION api.revoke_document(p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  doc uuid := (p ->> 'id')::uuid;
BEGIN
  IF coalesce(p ->> 'reason', '') = '' OR coalesce(p ->> 'actor', '') = '' THEN
    RAISE EXCEPTION 'Thiếu lý do hoặc người thu hồi';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  IF NOT EXISTS (SELECT 1 FROM api.documents d WHERE d.id = doc) THEN
    RAISE EXCEPTION 'Không tìm thấy giấy %', doc;
  END IF;
  IF EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = doc AND e.kind = 'thu-hoi') THEN
    RAISE EXCEPTION 'Giấy % đã bị thu hồi', doc;
  END IF;
  PERFORM api.append_document_event(doc, 'thu-hoi', p ->> 'reason', p ->> 'actor', clock_timestamp());
END $$;

-- Public verification: students appear abbreviated with the last 4 digits only; staff by full name (their name is
-- printed on what they issue anyway). Never returns metadata (amounts stay inside the document itself).
CREATE OR REPLACE FUNCTION api.verify_document(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  d api.documents;
  names text[];
  staff text;
  revoked timestamptz;
  as_of timestamptz := coalesce((p ->> 'at')::timestamptz, now());
BEGIN
  IF coalesce(p ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN jsonb_build_object('status', 'khong-ton-tai');
  END IF;
  SELECT * INTO d FROM api.documents x WHERE x.id = (p ->> 'id')::uuid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'khong-ton-tai');
  END IF;
  SELECT e.at INTO revoked FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi';
  SELECT c.ho_ten INTO staff FROM nhan_su.can_bo c WHERE c.ma_cb = d.holder_id;
  IF staff IS NULL THEN
    SELECT regexp_split_to_array(trim(s.ho_ten), '\s+') INTO names FROM dao_tao.sinh_vien s WHERE s.mssv = d.holder_id;
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'status', CASE WHEN revoked IS NOT NULL THEN 'da-thu-hoi' WHEN as_of > d.expires_at THEN 'het-han' ELSE 'hop-le' END,
    'doc_type', d.doc_type,
    'process_key', coalesce(d.process_key, 'xac-nhan-sinh-vien'),
    'template', coalesce(d.template, 'giay-xac-nhan'),
    'issued_at', d.issued_at,
    'expires_at', d.expires_at,
    'holder_name', staff,
    'name_short', CASE WHEN staff IS NULL THEN concat_ws(' ', names[1], (SELECT string_agg(left(w, 1) || '.', ' ' ORDER BY i)
                                            FROM unnest(names[2:]) WITH ORDINALITY u(w, i))) END,
    'student_tail', CASE WHEN staff IS NULL THEN right(d.holder_id, 4) END,
    'pdf_sha256', d.pdf_sha256,
    'source_sha256', d.source_sha256)) || jsonb_build_object('revoked_at', revoked);
END $$;

CREATE OR REPLACE FUNCTION api.verify_ledger() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  e api.document_events;
  prev text := repeat('0', 64);
  n bigint := 0;
BEGIN
  FOR e IN SELECT * FROM api.document_events ORDER BY seq LOOP
    n := n + 1;
    IF e.prev_hash <> prev OR e.hash <> api.document_event_hash(e.prev_hash, e.document_id, e.kind, e.reason, e.actor, e.at) THEN
      RETURN jsonb_build_object('ok', false, 'events', n, 'first_broken_seq', e.seq);
    END IF;
    prev := e.hash;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'events', n, 'first_broken_seq', NULL);
END $$;

-- Rules plus quota for the student letter, kept until the process uses its DMN table (removed in layer 3).
CREATE OR REPLACE FUNCTION api.check_eligibility(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE
  s api.students;
  reasons text[] := '{}';
BEGIN
  SELECT * INTO s FROM api.students WHERE student_id = p ->> 'initiator';
  IF NOT FOUND THEN
    reasons := array_append(reasons, 'Không tìm thấy sinh viên');
  ELSE
    IF s.status <> 'dang-hoc' THEN reasons := array_append(reasons, 'Sinh viên không ở trạng thái đang học'); END IF;
    IF s.disciplined THEN reasons := array_append(reasons, 'Sinh viên đang bị kỷ luật'); END IF;
  END IF;
  IF api.quota_used(p ->> 'initiator', p ->> 'docType') THEN
    reasons := array_append(reasons, 'Đã dùng hết lượt cấp loại giấy này trong học kỳ');
  END IF;
  RETURN jsonb_build_object('ok', cardinality(reasons) = 0, 'reasons', to_jsonb(reasons));
END $$;

-- Owner-rights view: holders see their own documents, the issuing group sees what it issued (rows issued before
-- issuer_group existed belong to ctsv). app_user has no grant on the tables, so hashes and actors stay hidden.
DROP VIEW IF EXISTS api.document_list;
CREATE VIEW api.document_list WITH (security_barrier = true) AS
SELECT d.id, d.holder_id, d.holder_id AS student_id, coalesce(c.ho_ten, s.ho_ten) AS full_name, d.doc_type,
       coalesce(d.process_key, 'xac-nhan-sinh-vien') AS process_key, coalesce(d.template, 'giay-xac-nhan') AS template,
       d.issued_at, d.expires_at,
       CASE WHEN r.at IS NOT NULL THEN 'da-thu-hoi' WHEN now() > d.expires_at THEN 'het-han' ELSE 'hop-le' END AS status,
       (r.at IS NULL AND now() <= d.expires_at AND s.mssv IS NOT NULL
        AND (s.tinh_trang <> 'dang-hoc' OR coalesce(h.bi_ky_luat, false))) AS student_changed,
       coalesce(d.issuer_group, 'ctsv') AS issuer_group
FROM api.documents d
LEFT JOIN dao_tao.sinh_vien s ON s.mssv = d.holder_id
LEFT JOIN ctsv.ho_so h ON h.mssv = d.holder_id
LEFT JOIN nhan_su.can_bo c ON c.ma_cb = d.holder_id
LEFT JOIN api.document_events r ON r.document_id = d.id AND r.kind = 'thu-hoi'
WHERE d.holder_id = current_setting('request.jwt.claims', true)::jsonb ->> 'preferred_username'
   OR (current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles') ? coalesce(d.issuer_group, 'ctsv');
COMMENT ON VIEW api.document_list IS 'Văn bản đã phát hành; người giữ thấy văn bản của mình, nhóm đã cấp thấy văn bản nhóm mình cấp';

REVOKE ALL ON api.documents, api.document_events, api.document_list FROM app_user;
REVOKE ALL ON SEQUENCE api.document_events_seq_seq FROM app_user;
GRANT SELECT ON api.document_list TO app_user;
GRANT SELECT ON api.documents, api.document_events TO app_service;

REVOKE EXECUTE ON FUNCTION api.forbid_change(), api.document_expiry(timestamptz, text), api.quota_used(text, text),
  api.document_event_hash(text, uuid, text, text, text, timestamptz),
  api.append_document_event(uuid, text, text, text, timestamptz),
  api.issue_document(jsonb), api.revoke_document(jsonb), api.verify_document(jsonb), api.verify_ledger(),
  api.check_eligibility(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.document_expiry(timestamptz, text), api.quota_used(text, text), api.issue_document(jsonb),
  api.revoke_document(jsonb), api.verify_document(jsonb), api.verify_ledger(), api.check_eligibility(jsonb) TO app_service;

-- Demo: 2280600003 already holds a vay-von letter this semester (quota used). Only if none live yet;
-- the per-semester process id makes issue_document return the existing one on reruns.
DO $$
BEGIN
  IF NOT api.quota_used('2280600003', 'vay-von') THEN
    PERFORM api.issue_document(jsonb_build_object(
      'process_instance_id', 'seed-vay-von-2280600003-' ||
        (SELECT starts FROM api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)),
      'holder_id', '2280600003', 'doc_type', 'vay-von',
      'pdf_sha256', encode(sha256(convert_to('seed', 'UTF8')), 'hex'),
      'approved_by', 'canbo.ctsv', 'is_exception', false));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
```

Trigger giữ đúng tên và cách tạo của bản cũ (`DROP TRIGGER IF EXISTS` rồi `CREATE TRIGGER append_only…`): test dùng `DISABLE TRIGGER append_only`.

- [ ] **Step 4: Chạy migration trên dữ liệu thật và kiểm băm**

Run:
```bash
docker compose run --rm app-migrate
docker compose exec -T postgres psql -U postgres -Atc "SELECT api.verify_ledger()"
```
Expected: `{"ok": true, "events": N', ...}` với N' ≥ N của Step 1 (mọi băm cũ vẫn khớp sau khi đổi tên cột và thêm cột).

- [ ] **Step 5: Chạy test SQL**

Run: `./scripts/test-sql.sh` → Expected: lỗi duy nhất có thể còn là `api.dinh_muc_con_lai does not exist` nếu test chạm nhánh tờ trình — test ở Step 2 không chạm (không có `metadata`), nên Expected: `SQL tests passed`.

### Task 4: View liên thông và sổ đăng ký nguồn dữ liệu (`004_lien_thong.sql`)

**Files:**
- Create: `app/sql/004_lien_thong.sql`
- Create: `app/sql/tests/004_lien_thong_test.sql`
- Create: `app/server/test-sources.js`

**Interfaces:**
- Produces (đọc bằng token dịch vụ qua `/data/<view>`):
  - `api.can_bo(ma_cb, ho_ten, don_vi, bo_mon, chuc_vu, nhom_truong_don_vi)` — `nhom_truong_don_vi` rơi về `ban-giam-doc` khi đơn vị không có trưởng.
  - `api.hoc_phan(ma_hp, ten_hp, so_tin_chi, bo_mon, so_clo, nhom_truong_bo_mon)` — rơi về `phong-dao-tao`.
  - `api.han_muc_giay(student_id, so_giay_vay_von, so_giay_nvqs)`
  - `api.dinh_muc_con_lai(don_vi, nam, han_muc, nguong_truong_phong, da_duyet, con_lai)` — năm hiện tại.
  - `api.nguon_du_lieu(view text PK, nhan, phong_ban, cot jsonb)` với `cot = {"<cột>": {"nhan": "...", "kieu": "text|number|boolean"}}`.
  - JS: `export const SOURCES` trong `app/server/test-sources.js` = bản sao các dòng `nguon_du_lieu`, khóa theo `view`.

- [ ] **Step 1: Viết test (đỏ)** — `app/sql/tests/004_lien_thong_test.sql`

```sql
-- SPDX-License-Identifier: Apache-2.0
BEGIN;
SET LOCAL ROLE app_service;
DO $$ DECLARE left_before bigint; a uuid; BEGIN
  ASSERT (SELECT nhom_truong_don_vi FROM api.can_bo WHERE ma_cb = 'tp.hcth') = 'tp-hcth';
  ASSERT (SELECT nhom_truong_don_vi FROM api.can_bo WHERE ma_cb = 'gv.an') = 'ban-giam-doc', 'no head: fall back';
  ASSERT (SELECT bo_mon FROM api.can_bo WHERE ma_cb = 'pdt.lan') = '', 'no NULL in registered views';
  ASSERT (SELECT so_clo FROM api.hoc_phan WHERE ma_hp = 'INT3306') = 3;
  ASSERT (SELECT so_clo FROM api.hoc_phan WHERE ma_hp = 'INT3507') = 0;
  ASSERT (SELECT nhom_truong_bo_mon FROM api.hoc_phan WHERE ma_hp = 'ACC2001') = 'phong-dao-tao';
  ASSERT (SELECT so_giay_vay_von FROM api.han_muc_giay WHERE student_id = '2280600003') >= 1, 'seeded letter';
  ASSERT (SELECT so_giay_vay_von FROM api.han_muc_giay WHERE student_id = '2280600001') = 0;
  ASSERT (SELECT count(*) FROM api.dinh_muc_con_lai WHERE don_vi IN ('hcth', 'qtvt')) = 2;
  ASSERT (SELECT count(*) FROM api.nguon_du_lieu) = 5;
  ASSERT (SELECT cot -> 'so_tin_chi' ->> 'kieu' FROM api.nguon_du_lieu WHERE view = 'hoc_phan') = 'number';

  -- An approval slip spends the budget; above the remainder only Ban Giám đốc may approve.
  SELECT con_lai INTO left_before FROM api.dinh_muc_con_lai WHERE don_vi = 'hcth';
  a := api.issue_document(jsonb_build_object('process_instance_id', 'tt-1', 'holder_id', 'nv.hcth', 'doc_type', 'duyet-to-trinh',
    'pdf_sha256', 'ef', 'approved_by', 'tp.hcth', 'issuer_group', 'tp-hcth', 'process_key', 'duyet-to-trinh',
    'template', 'phieu-phe-duyet', 'metadata', jsonb_build_object('don_vi', 'hcth', 'so_tien', 1000000)));
  ASSERT (SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'hcth') = left_before - 1000000;
  BEGIN
    PERFORM api.issue_document(jsonb_build_object('process_instance_id', 'tt-2', 'holder_id', 'nv.hcth', 'doc_type', 'duyet-to-trinh',
      'pdf_sha256', 'ef', 'approved_by', 'tp.hcth', 'issuer_group', 'tp-hcth', 'template', 'phieu-phe-duyet',
      'metadata', jsonb_build_object('don_vi', 'hcth', 'so_tien', left_before)));
    ASSERT false, 'over the remaining budget without Ban Giám đốc';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'dinh-muc:%', SQLERRM; END;
  PERFORM api.issue_document(jsonb_build_object('process_instance_id', 'tt-3', 'holder_id', 'nv.hcth', 'doc_type', 'duyet-to-trinh',
    'pdf_sha256', 'ef', 'approved_by', 'bgd.hieutruong', 'issuer_group', 'ban-giam-doc', 'template', 'phieu-phe-duyet',
    'metadata', jsonb_build_object('don_vi', 'hcth', 'so_tien', left_before)));
  -- Revoking a slip gives the budget back.
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'test', 'actor', 'tp.hcth'));
  -- tt-1 (1 000 000) + tt-3 (left_before) spent, then tt-1 revoked: exactly left_before is gone.
  ASSERT (SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'hcth') = 0;
  ASSERT NOT (api.verify_document(jsonb_build_object('id', a)) ? 'metadata'), 'no amounts on the public page';
  ASSERT (api.verify_ledger()->>'ok')::bool;
END $$;
-- End users cannot read the department views.
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.dinh_muc_con_lai; ASSERT false, 'budget view is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.nguon_du_lieu; ASSERT false, 'source registry is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
```

Run: `./scripts/test-sql.sh` → Expected: FAIL (`relation "api.can_bo" does not exist`).

- [ ] **Step 2: Viết `app/sql/004_lien_thong.sql`**

```sql
-- SPDX-License-Identifier: Apache-2.0
-- Cross-department views: the only way the orchestration layer reads the silos. Each view registered in
-- api.nguon_du_lieu can be named in a BPMN lookup; columns never return NULL (Flowable has no null variable type).
-- Safe to run many times.

CREATE OR REPLACE VIEW api.can_bo AS
SELECT c.ma_cb, c.ho_ten, c.don_vi, coalesce(c.bo_mon, '') AS bo_mon, c.chuc_vu,
       coalesce(dv.nhom_truong, 'ban-giam-doc') AS nhom_truong_don_vi
FROM nhan_su.can_bo c JOIN nhan_su.don_vi dv ON dv.ma_dv = c.don_vi;
COMMENT ON VIEW api.can_bo IS 'Cán bộ (Phòng Tổ chức - Nhân sự); đơn vị không có trưởng thì Ban Giám đốc duyệt';

CREATE OR REPLACE VIEW api.hoc_phan AS
SELECT h.ma_hp, h.ten_hp, h.so_tin_chi, h.bo_mon,
       (SELECT count(*) FROM dao_tao.chuan_dau_ra c WHERE c.ma_hp = h.ma_hp)::int AS so_clo,
       coalesce(bm.nhom_truong, 'phong-dao-tao') AS nhom_truong_bo_mon
FROM dao_tao.hoc_phan h JOIN dao_tao.bo_mon bm ON bm.ma_bm = h.bo_mon;
COMMENT ON VIEW api.hoc_phan IS 'Danh mục học phần (Phòng Đào tạo); bộ môn không có trưởng thì Phòng Đào tạo duyệt';

-- Unrevoked student letters this semester, per type (the "one letter per semester" rule reads this).
CREATE OR REPLACE VIEW api.han_muc_giay AS
SELECT s.mssv AS student_id,
       count(d.id) FILTER (WHERE d.doc_type = 'vay-von')::int AS so_giay_vay_von,
       count(d.id) FILTER (WHERE d.doc_type = 'nvqs')::int AS so_giay_nvqs
FROM dao_tao.sinh_vien s
CROSS JOIN api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) sem
LEFT JOIN api.documents d ON d.holder_id = s.mssv AND coalesce(d.template, 'giay-xac-nhan') = 'giay-xac-nhan'
  AND d.issued_at >= sem.starts::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
  AND d.issued_at < (sem.ends + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
  AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi')
GROUP BY s.mssv;

-- Live budget: spent = amounts of this year's unrevoked approval slips in the ledger. No second spending table.
CREATE OR REPLACE VIEW api.dinh_muc_con_lai AS
SELECT m.don_vi, m.nam, m.han_muc, m.nguong_truong_phong,
       coalesce(sum((d.metadata ->> 'so_tien')::bigint), 0)::bigint AS da_duyet,
       (m.han_muc - coalesce(sum((d.metadata ->> 'so_tien')::bigint), 0))::bigint AS con_lai
FROM tai_chinh.dinh_muc m
LEFT JOIN api.documents d ON d.template = 'phieu-phe-duyet' AND d.metadata ->> 'don_vi' = m.don_vi
  AND extract(year FROM d.issued_at AT TIME ZONE 'Asia/Ho_Chi_Minh') = m.nam
  AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi')
WHERE m.nam = extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')
GROUP BY m.don_vi, m.nam, m.han_muc, m.nguong_truong_phong;
COMMENT ON VIEW api.dinh_muc_con_lai IS 'Định mức năm nay (Phòng Tài chính) trừ các phiếu phê duyệt còn hiệu lực trong sổ ghi';

CREATE TABLE IF NOT EXISTS api.nguon_du_lieu (
  view text PRIMARY KEY,
  nhan text NOT NULL,
  phong_ban text NOT NULL,
  cot jsonb NOT NULL
);
COMMENT ON TABLE api.nguon_du_lieu IS 'Nguồn dữ liệu BPMN được phép tra (bước lookup); cot = {tên cột: {nhan, kieu}}';
INSERT INTO api.nguon_du_lieu VALUES
  ('students', 'Hồ sơ sinh viên', 'Phòng Đào tạo + Phòng CTSV', '{
    "student_id": {"nhan": "Mã số sinh viên", "kieu": "text"}, "full_name": {"nhan": "Họ tên", "kieu": "text"},
    "class_name": {"nhan": "Lớp", "kieu": "text"}, "faculty": {"nhan": "Khoa", "kieu": "text"},
    "status": {"nhan": "Tình trạng học tập", "kieu": "text"}, "disciplined": {"nhan": "Đang bị kỷ luật", "kieu": "boolean"}}'),
  ('han_muc_giay', 'Giấy xác nhận còn hiệu lực trong học kỳ', 'Sổ văn bản', '{
    "student_id": {"nhan": "Mã số sinh viên", "kieu": "text"},
    "so_giay_vay_von": {"nhan": "Số giấy vay vốn", "kieu": "number"}, "so_giay_nvqs": {"nhan": "Số giấy hoãn NVQS", "kieu": "number"}}'),
  ('can_bo', 'Hồ sơ cán bộ', 'Phòng Tổ chức - Nhân sự', '{
    "ma_cb": {"nhan": "Mã cán bộ", "kieu": "text"}, "ho_ten": {"nhan": "Họ tên", "kieu": "text"},
    "don_vi": {"nhan": "Đơn vị", "kieu": "text"}, "bo_mon": {"nhan": "Bộ môn", "kieu": "text"},
    "chuc_vu": {"nhan": "Chức vụ", "kieu": "text"}, "nhom_truong_don_vi": {"nhan": "Nhóm duyệt của đơn vị", "kieu": "text"}}'),
  ('hoc_phan', 'Danh mục học phần', 'Phòng Đào tạo', '{
    "ma_hp": {"nhan": "Mã học phần", "kieu": "text"}, "ten_hp": {"nhan": "Tên học phần", "kieu": "text"},
    "so_tin_chi": {"nhan": "Số tín chỉ", "kieu": "number"}, "bo_mon": {"nhan": "Bộ môn phụ trách", "kieu": "text"},
    "so_clo": {"nhan": "Số chuẩn đầu ra", "kieu": "number"}, "nhom_truong_bo_mon": {"nhan": "Nhóm duyệt của bộ môn", "kieu": "text"}}'),
  ('dinh_muc_con_lai', 'Định mức ngân sách còn lại', 'Phòng Kế hoạch - Tài chính', '{
    "don_vi": {"nhan": "Đơn vị", "kieu": "text"}, "han_muc": {"nhan": "Hạn mức năm", "kieu": "number"},
    "nguong_truong_phong": {"nhan": "Ngưỡng Trưởng phòng duyệt", "kieu": "number"},
    "da_duyet": {"nhan": "Đã duyệt", "kieu": "number"}, "con_lai": {"nhan": "Còn lại", "kieu": "number"}}')
ON CONFLICT (view) DO UPDATE SET nhan = excluded.nhan, phong_ban = excluded.phong_ban, cot = excluded.cot;

REVOKE ALL ON api.can_bo, api.hoc_phan, api.han_muc_giay, api.dinh_muc_con_lai, api.nguon_du_lieu FROM app_user, app_service;
GRANT SELECT ON api.can_bo, api.hoc_phan, api.han_muc_giay, api.dinh_muc_con_lai, api.nguon_du_lieu TO app_service;

NOTIFY pgrst, 'reload schema';
```

- [ ] **Step 3: Bản sao cho test JS** — `app/server/test-sources.js`

```js
// SPDX-License-Identifier: Apache-2.0
// Test copy of api.nguon_du_lieu (app/sql/004_lien_thong.sql), keyed by view. Keep both in sync.
const t = 'text', n = 'number', b = 'boolean'
const cot = (spec) => Object.fromEntries(Object.entries(spec).map(([k, kieu]) => [k, { nhan: k, kieu }]))
export const SOURCES = {
  students: { view: 'students', cot: cot({ student_id: t, full_name: t, class_name: t, faculty: t, status: t, disciplined: b }) },
  han_muc_giay: { view: 'han_muc_giay', cot: cot({ student_id: t, so_giay_vay_von: n, so_giay_nvqs: n }) },
  can_bo: { view: 'can_bo', cot: cot({ ma_cb: t, ho_ten: t, don_vi: t, bo_mon: t, chuc_vu: t, nhom_truong_don_vi: t }) },
  hoc_phan: { view: 'hoc_phan', cot: cot({ ma_hp: t, ten_hp: t, so_tin_chi: n, bo_mon: t, so_clo: n, nhom_truong_bo_mon: t }) },
  dinh_muc_con_lai: { view: 'dinh_muc_con_lai', cot: cot({ don_vi: t, han_muc: n, nguong_truong_phong: n, da_duyet: n, con_lai: n }) },
}
```

- [ ] **Step 4: Chạy migration + test**

Run: `docker compose run --rm app-migrate && ./scripts/test-sql.sh && ./scripts/e2e.sh`
Expected: `SQL tests passed`; e2e toàn bộ `ok` (ứng dụng chưa đổi; CSV nhập qua `dt_sinh_vien`).

### Task 5: Cổng chất lượng lớp 1

- [ ] **Step 1:** Chạy `/gate` cho các file của lớp 1.
- [ ] **Step 2:** Sau khi người dùng duyệt:

```bash
git add app/sql/002_silos.sql app/sql/002_students.sql app/sql/003_ledger.sql app/sql/004_lien_thong.sql \
  app/sql/tests/002_silos_test.sql app/sql/tests/002_students_test.sql app/sql/tests/003_ledger_test.sql app/sql/tests/004_lien_thong_test.sql \
  app/server/test-sources.js app/data/students-sample.csv scripts/import-csv.sh scripts/e2e.sh
git commit -m "feat(sql): department silos, cross-department views and a shared document ledger"
```

---

## Lớp 2 — Khai báo, kiểm tra, ghim luật, tra dữ liệu

Lớp này chỉ thêm module + test + route gateway; chưa nối vào luồng chạy (lớp 3 nối cùng BPMN mới).

### Task 6: Đọc khai báo BPMN (`definition.js`) + thư viện XML

**Files:**
- Modify: `app/package.json` (+ `package-lock.json` qua `npm install`)
- Modify: `app/server/platform.js` (tùy chọn `raw` cho `gw`)
- Create: `app/server/definition.js`, `app/server/definition.test.js`

**Interfaces:**
- Produces:
  - `NS = { bpmn, flowable, dmn, xsi, xmlns }`, `DI_NS: Set<string>`
  - `parseXml(xml: string) → Document` (ném `HttpError(400)`), `serializeXml(doc) → string`, `all(nodeList) → Node[]`, `byTag(node, ns, localName) → Element[]`, `walk(node) → Generator<Node>`
  - `dataObjects(doc) → { [id]: string }`
  - `startForm(doc) → [{ id, type, required }]`
  - `parseLookups(objects) → [{ order, name, view, column, from }]` (sắp theo `order`; ném `HttpError(400)` khi sai dạng)
  - `definitionConfig(gw, svc, definitionId) → Promise<{ [id]: string }>` (dataObject của bản đã deploy)
  - `gw(token, path, { raw: true })` trả văn bản thô.

- [ ] **Step 1: Cài thư viện**

Run: `cd app && npm install --save-exact @xmldom/xmldom@0.8.10 && cd ..`
Expected: `package.json` có `"@xmldom/xmldom": "0.8.10"`; lockfile cập nhật.

- [ ] **Step 2: Test (đỏ)** — `app/server/definition.test.js`

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseXml, dataObjects, startForm, parseLookups } from './definition.js'

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="p" isExecutable="true">
    <dataObject id="lookup_2_hm" name="lookup_2_hm"><extensionElements><flowable:value>han_muc_giay:student_id=initiator</flowable:value></extensionElements></dataObject>
    <dataObject id="lookup_1_sv" name="lookup_1_sv"><extensionElements><flowable:value> students:student_id=initiator </flowable:value></extensionElements></dataObject>
    <dataObject id="screeningRule" name="screeningRule"><extensionElements><flowable:value>xacNhanSV_dieuKien</flowable:value></extensionElements></dataObject>
    <startEvent id="start"><extensionElements>
      <flowable:formProperty id="docType" name="Loại" type="enum" required="true"/>
      <flowable:formProperty id="note" name="Ghi chú" type="string"/>
    </extensionElements></startEvent>
  </process>
</definitions>`

test('data objects, start form and lookups come from the BPMN', () => {
  const doc = parseXml(xml)
  const objects = dataObjects(doc)
  assert.equal(objects.screeningRule, 'xacNhanSV_dieuKien')
  assert.equal(objects.lookup_1_sv, 'students:student_id=initiator')
  assert.deepEqual(startForm(doc), [{ id: 'docType', type: 'enum', required: true }, { id: 'note', type: 'string', required: false }])
  assert.deepEqual(parseLookups(objects).map((l) => [l.name, l.view, l.column, l.from]),
    [['sv', 'students', 'student_id', 'initiator'], ['hm', 'han_muc_giay', 'student_id', 'initiator']])
})

test('process variables that are not lookups are ignored; malformed lookups are rejected', () => {
  assert.deepEqual(parseLookups({ title: 'x', lookup_ok: 'y' }), [])
  for (const bad of ['students', 'students:student_id', "students:student_id=initiator&or=1", 'Students:x=y', 'students:id=1abc']) {
    assert.throws(() => parseLookups({ lookup_1_sv: bad }), /view:cot=bien/, bad)
  }
})

test('unreadable XML is a 400', () => {
  assert.throws(() => parseXml('<a><b></a>'), (e) => e.status === 400)
  assert.throws(() => parseXml(''), (e) => e.status === 400)
})
```

Run: `cd app && node --test server/definition.test.js; cd ..` → Expected: FAIL (`Cannot find module './definition.js'`).

- [ ] **Step 3: Viết `app/server/definition.js`**

```js
// SPDX-License-Identifier: Apache-2.0
// Reads what a process declares in its BPMN: data objects (lookups, rule, template) and the start form.
// The deployed BPMN is the only copy of a process's configuration; the BFF keeps none of its own.
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { HttpError } from './forms.js'

export const NS = {
  bpmn: 'http://www.omg.org/spec/BPMN/20100524/MODEL',
  flowable: 'http://flowable.org/bpmn',
  dmn: 'https://www.omg.org/spec/DMN/20191111/MODEL/',
  xsi: 'http://www.w3.org/2001/XMLSchema-instance',
  xmlns: 'http://www.w3.org/2000/xmlns/',
}
// Diagram layout (coordinates only): allowed in uploads, never executed.
export const DI_NS = new Set(['http://www.omg.org/spec/BPMN/20100524/DI', 'http://www.omg.org/spec/DD/20100524/DC', 'http://www.omg.org/spec/DD/20100524/DI'])

export function parseXml(xml) {
  const errors = []
  const onError = (msg) => errors.push(String(msg))
  let doc
  try {
    doc = new DOMParser({ errorHandler: { warning: () => {}, error: onError, fatalError: onError } }).parseFromString(String(xml), 'text/xml')
  } catch (e) {
    errors.push(e.message)
  }
  if (errors.length || !doc?.documentElement) throw new HttpError(400, `Tệp XML không đọc được: ${(errors[0] ?? 'rỗng').slice(0, 200)}`)
  return doc
}

export const serializeXml = (doc) => new XMLSerializer().serializeToString(doc)
export const all = (list) => Array.from({ length: list?.length ?? 0 }, (_, i) => list.item(i))
export const byTag = (node, ns, name) => all(node.getElementsByTagNameNS(ns, name))

export function* walk(node) {
  for (const child of all(node.childNodes)) {
    yield child
    if (child.nodeType === 1) yield* walk(child)
  }
}

export const dataObjects = (doc) => Object.fromEntries(byTag(doc, NS.bpmn, 'dataObject')
  .map((d) => [d.getAttribute('id'), byTag(d, NS.flowable, 'value')[0]?.textContent.trim() ?? '']))

export function startForm(doc) {
  const start = byTag(doc, NS.bpmn, 'startEvent')[0]
  return start ? byTag(start, NS.flowable, 'formProperty').map((p) => ({
    id: p.getAttribute('id'), type: p.getAttribute('type') || 'string', required: p.getAttribute('required') === 'true',
  })) : []
}

const LOOKUP_ID = /^lookup_(\d+)_([a-z]+)$/
const LOOKUP_SPEC = /^([a-z][a-z0-9_]*):([a-z][a-z0-9_]*)=([a-zA-Z][a-zA-Z0-9_]*)$/

// lookup_<n>_<name> = "<view>:<column>=<variable>", run in <n> order so a later lookup can use an earlier one's columns.
export function parseLookups(objects) {
  return Object.entries(objects).flatMap(([id, value]) => {
    const m = LOOKUP_ID.exec(id)
    if (!m) return []
    const s = LOOKUP_SPEC.exec(String(value ?? '').trim())
    if (!s) throw new HttpError(400, `Khai báo tra cứu "${id}" phải có dạng view:cot=bien`)
    return [{ order: Number(m[1]), name: m[2], view: s[1], column: s[2], from: s[3] }]
  }).sort((a, b) => a.order - b.order)
}

export async function definitionConfig(gw, svc, definitionId) {
  const xml = await gw(svc, `/workflow/repository/process-definitions/${encodeURIComponent(definitionId)}/resourcedata`, { raw: true })
  return dataObjects(parseXml(xml))
}
```

- [ ] **Step 4: Thêm `raw` cho `gw`** — `app/server/platform.js`

Đổi chữ ký và dòng return của `gw`:

```js
export async function gw(token, path, { method = 'GET', body, form, raw = false } = {}) {
```
```js
  if (raw) return text
  return text ? JSON.parse(text) : null
}
```

- [ ] **Step 5: Chạy test**

Run: `cd app && npm test; cd ..` → Expected: tất cả PASS (test PDF có thể `skip` nếu thiếu font).

### Task 7: Bộ kiểm tra BPMN/DMN (`validate.js`)

**Files:**
- Create: `app/server/validate.js`, `app/server/validate.test.js`

**Interfaces:**
- Consumes: `definition.js` (Task 6), `SOURCES` (Task 4 — chỉ trong test).
- Produces:
  - `TOPICS: Set`, `TEMPLATES: Set` (`giay-xac-nhan`, `ban-hanh-de-cuong`, `phieu-phe-duyet`, `phieu-xac-nhan-chung`)
  - `validateBpmn(xml, sources) → { key, decisions: string[], inputs: Set<string>, lookupNames: string[] }`
  - `validateDmn(xml, { inputs, lookupNames }) → { keys: string[] }`
  - `validatePackage({ bpmn: string, dmns: string[] }, sources) → { key, decisions }`
  - Mọi lỗi là `HttpError(400)` với thông điệp tiếng Việt, tối đa 10 vấn đề nối bằng `; `.

- [ ] **Step 1: Test (đỏ)** — `app/server/validate.test.js`

Test dùng hai quy trình mẫu nhỏ viết ngay trong test (không phụ thuộc file `app/processes/` của lớp 3; Task 10 thêm test cho file thật).

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateBpmn, validateDmn, validatePackage } from './validate.js'
import { SOURCES } from './test-sources.js'

const bpmn = (body, { starter = 'flowable:candidateStarterGroups="sinh-vien"', objects = '' } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="https://dxos.local/processes">
  <process id="thu-nghiem" name="Thử" isExecutable="true" ${starter}>
    <dataObject id="lookup_1_sv" name="lookup_1_sv" itemSubjectRef="xsd:string"><extensionElements><flowable:value>students:student_id=initiator</flowable:value></extensionElements></dataObject>
    <dataObject id="screeningRule" name="screeningRule" itemSubjectRef="xsd:string"><extensionElements><flowable:value>thu_dieuKien</flowable:value></extensionElements></dataObject>
    ${objects}
    <startEvent id="start"><extensionElements>
      <flowable:formProperty id="title" name="Tiêu đề" type="string" required="true"/>
      <flowable:formProperty id="note" name="Ghi chú" type="string"/>
    </extensionElements></startEvent>
    <sequenceFlow id="f1" sourceRef="start" targetRef="lookup"/>
    <serviceTask id="lookup" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="f2" sourceRef="lookup" targetRef="rule"/>
    <serviceTask id="rule" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>thu_dieuKien</flowable:string></flowable:field></extensionElements></serviceTask>
    <sequenceFlow id="f3" sourceRef="rule" targetRef="review"/>
    <userTask id="review" name="Duyệt" flowable:candidateGroups="ctsv"><extensionElements>
      <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"><flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/></flowable:formProperty>
    </extensionElements></userTask>
    <sequenceFlow id="f4" sourceRef="review" targetRef="gw"/>
    <exclusiveGateway id="gw" default="f6"/>
    <sequenceFlow id="f5" sourceRef="gw" targetRef="end-approved"><conditionExpression xsi:type="tFormalExpression">\${decision == 'duyet'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="f6" sourceRef="gw" targetRef="end-rejected"/>
    ${body}
    <endEvent id="end-approved"/><endEvent id="end-rejected"/>
  </process>
</definitions>`

const dmn = (rules, inputs = ['sv_found', 'sv_status'], id = 'thu_dieuKien') => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d" name="d" namespace="https://dxos.local/dmn">
  <decision id="${id}" name="Điều kiện"><decisionTable id="t" hitPolicy="COLLECT">
    ${inputs.map((v, i) => `<input id="i${i}"><inputExpression id="e${i}" typeRef="string"><text>${v}</text></inputExpression></input>`).join('')}
    <output id="o" name="reason" typeRef="string"/>
    ${rules.map((r, k) => `<rule id="r${k}">${r.in.map((e, i) => `<inputEntry id="r${k}i${i}"><text>${e}</text></inputEntry>`).join('')}<outputEntry id="r${k}o"><text>${r.out}</text></outputEntry></rule>`).join('')}
  </decisionTable></decision>
</definitions>`

const goodDmn = dmn([{ in: ['== false', '-'], out: '"Không tìm thấy"' }, { in: ['== true', '!= "dang-hoc"'], out: '"Không đang học"' }])

test('a well-formed package passes and returns its keys', () => {
  assert.deepEqual(validatePackage({ bpmn: bpmn(''), dmns: [goodDmn] }, SOURCES), { key: 'thu-nghiem', decisions: ['thu_dieuKien'] })
})

const rejects = (fn, pattern) => assert.throws(fn, (e) => e.status === 400 && pattern.test(e.message), String(pattern))

test('code-running BPMN constructs are rejected', () => {
  const cases = [
    ['<scriptTask id="s" scriptFormat="groovy"><script>Runtime.exec("x")</script></scriptTask>', /scriptTask/],
    ['<serviceTask id="j" flowable:class="org.Evil"/>', /class/],
    ['<serviceTask id="j" flowable:delegateExpression="${bean}"/>', /delegateExpression/],
    ['<serviceTask id="j" flowable:expression="${execution.getEngineServices()}"/>', /expression/],
    ['<serviceTask id="j" flowable:type="external-worker" flowable:topic="tu-che"/>', /topic/],
    ['<serviceTask id="j" flowable:type="http"/>', /external-worker hoặc dmn/],
    ['<userTask id="u"><extensionElements><flowable:taskListener event="create" class="Evil"/></extensionElements></userTask>', /taskListener/],
    ['<callActivity id="c" calledElement="x"/>', /callActivity/],
    ['<userTask id="u" flowable:assignee="${execution.getVariable(\'a\')}"/>', /Biểu thức/],
    ['<userTask id="u" flowable:assignee="${otherUser}"/>', /Biểu thức/],
    ['<userTask id="u" flowable:candidateGroups="${a.b()}"/>', /Biểu thức/],
    ['<userTask id="u" flowable:candidateGroups="${grp}, ctsv"/>', /Biểu thức|candidateGroups/],
    ['<userTask id="u" flowable:dueDate="${now()}"/>', /dueDate/],
    ['<sequenceFlow id="x" sourceRef="gw" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">${a.b() == 1}</conditionExpression></sequenceFlow>', /Biểu thức/],
    ['<sequenceFlow id="x" sourceRef="gw" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">#{x == 1}</conditionExpression></sequenceFlow>', /Biểu thức/],
    ['<sequenceFlow id="x" sourceRef="gw" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">${a == \'}\'}</conditionExpression></sequenceFlow>', /Biểu thức/],
    ['<startEvent id="s2"><extensionElements><flowable:formProperty id="t2" name="x" type="string" default="${1+1}"/></extensionElements></startEvent>', /Biểu thức/],
  ]
  for (const [body, pattern] of cases) rejects(() => validateBpmn(bpmn(body), SOURCES), pattern)
})

test('declarations are checked against the source registry and the form', () => {
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="lookup_2_x" name="lookup_2_x"><extensionElements><flowable:value>documents:id=initiator</flowable:value></extensionElements></dataObject>' }), SOURCES), /chưa đăng ký/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="lookup_2_x" name="lookup_2_x"><extensionElements><flowable:value>students:secret=initiator</flowable:value></extensionElements></dataObject>' }), SOURCES), /secret/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="lookup_2_x" name="lookup_2_x"><extensionElements><flowable:value>can_bo:ma_cb=khongCo</flowable:value></extensionElements></dataObject>' }), SOURCES), /khongCo/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="documentTemplate" name="documentTemplate"><extensionElements><flowable:value>tu-che</flowable:value></extensionElements></dataObject>' }), SOURCES), /mẫu văn bản/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="tuDo" name="tuDo"><extensionElements><flowable:value>x</flowable:value></extensionElements></dataObject>' }), SOURCES), /dataObject/)
  rejects(() => validateBpmn(bpmn('<startEvent id="s2"><extensionElements><flowable:formProperty id="initiator" name="x" type="string"/></extensionElements></startEvent>'), SOURCES), /dành riêng/)
  rejects(() => validateBpmn(bpmn('', { starter: 'flowable:candidateStarterGroups="${grp}"' }), SOURCES), /candidateStarterGroups|Biểu thức/)
})

test('DMN tables: allowed inputs, plain entries, and a found-guard on every looked-up column', () => {
  const ctx = validateBpmn(bpmn(''), SOURCES)
  rejects(() => validateDmn(dmn([{ in: ['-', '!= "dang-hoc"'], out: '"x"' }]), ctx), /sv_found == true/)
  rejects(() => validateDmn(dmn([{ in: ['-'], out: '"x"' }], ['note']), ctx), /note/)  // optional field
  rejects(() => validateDmn(dmn([{ in: ['== false', '-'], out: 'reason.toUpperCase()' }]), ctx), /kết quả/)
  rejects(() => validateDmn(dmn([{ in: ['== false', 'matches(".*")'], out: '"x"' }]), ctx), /ô điều kiện/)
  rejects(() => validateDmn(dmn([{ in: ['== false', '-'], out: '"${x}"' }]), ctx), /Biểu thức|kết quả/)
  rejects(() => validateDmn(goodDmn.replace('thu_dieuKien', 'thu__abc'), ctx), /Khóa/)
  rejects(() => validateDmn(goodDmn.replace('<decisionTable', '<decisionService id="z"/><decisionTable'), ctx), /decisionService/)
  rejects(() => validatePackage({ bpmn: bpmn(''), dmns: [] }, SOURCES), /Thiếu tệp DMN/)
  rejects(() => validatePackage({ bpmn: bpmn(''), dmns: [goodDmn, goodDmn] }, SOURCES), /trùng/)
})

test('DOCTYPE and oversized files are refused', () => {
  rejects(() => validateBpmn(`<?xml version="1.0"?><!DOCTYPE d [<!ENTITY x "y">]>${bpmn('').split('?>')[1]}`, SOURCES), /DOCTYPE/)
  rejects(() => validateBpmn(bpmn(`<documentation>${'x'.repeat(300 * 1024)}</documentation>`), SOURCES), /256 KB/)
})
```

Run: `cd app && node --test server/validate.test.js; cd ..` → Expected: FAIL (module chưa có).

- [ ] **Step 2: Viết `app/server/validate.js`**

```js
// SPDX-License-Identifier: Apache-2.0
// Allow-list check for uploaded BPMN/DMN. Flowable executes scripts, Java classes and JUEL method calls, so an
// arbitrary process could run code on the engine; only the elements and expressions DX-OS uses get through.
import { HttpError } from './forms.js'
import { NS, DI_NS, parseXml, all, byTag, walk, dataObjects, startForm, parseLookups } from './definition.js'

export const TOPICS = new Set(['lookup', 'ai-screen', 'issue-document'])
export const TEMPLATES = new Set(['giay-xac-nhan', 'ban-hanh-de-cuong', 'phieu-phe-duyet', 'phieu-xac-nhan-chung'])
export const MAX_FILE = 256 * 1024

const BPMN_TAGS = new Set(['definitions', 'process', 'documentation', 'extensionElements', 'startEvent', 'endEvent', 'userTask',
  'exclusiveGateway', 'sequenceFlow', 'conditionExpression', 'dataObject', 'boundaryEvent', 'timerEventDefinition',
  'timeDuration', 'serviceTask'])
const FLOWABLE_TAGS = new Set(['formProperty', 'value', 'field', 'string'])
const DMN_TAGS = new Set(['definitions', 'decision', 'decisionTable', 'input', 'inputExpression', 'output', 'rule',
  'inputEntry', 'outputEntry', 'text', 'description'])
const PLAIN_ATTRS = new Set(['id', 'name', 'sourceRef', 'targetRef', 'attachedToRef', 'cancelActivity', 'isExecutable',
  'default', 'itemSubjectRef', 'targetNamespace', 'type', 'required', 'readable', 'writable', 'exporter', 'exporterVersion'])
const FLOWABLE_ATTRS = new Set(['type', 'topic', 'candidateGroups', 'candidateStarterGroups', 'assignee'])
const DMN_ATTRS = new Set(['id', 'name', 'label', 'hitPolicy', 'typeRef', 'namespace'])
const DATA_OBJECT = /^(lookup_\d+_[a-z]+|screeningRule|documentTemplate|aiNoteReview|ledgerAmount|ledgerUnit)$/
// Variables the platform writes itself: a form field with one of these names could overwrite them.
const RESERVED = /^(lookup_|initiator$|screeningRule$|documentTemplate$|aiNoteReview$|ledger[A-Z]|last[A-Z]|approv|ai[A-Z]|rule[A-Z]|issue|workerError$|documentId$|capDuyet$|lyDoChuyenCap$|revision|supplement)/

const IDENT = '[a-zA-Z_][a-zA-Z0-9_]*'
const COMPARE = new RegExp(`^\\$\\{\\s*${IDENT}\\s*(==|!=|<=|>=|<|>)\\s*('[^'$#{}\\\\]*'|-?\\d+|true|false)\\s*\\}$`)
const VARIABLE = new RegExp(`^\\$\\{${IDENT}\\}$`)
const GROUPS = /^[a-z0-9-]+(,[a-z0-9-]+)*$/
const DECISION_KEY = /^[a-zA-Z][a-zA-Z0-9]*(_[a-zA-Z0-9]+)*$/
const PROCESS_KEY = /^[a-z][a-z0-9-]*$/
const DURATION = /^P(?=\d|T\d)(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+S)?)?$/
const LITERAL = '"[^"$#{}\\\\]*"|-?\\d+(\\.\\d+)?|true|false'
const ENTRY = new RegExp(`^(==|!=|<=|>=|<|>)\\s*(${LITERAL}|${IDENT})$`)
const OUTPUT = new RegExp(`^(${LITERAL})$`)

const fail = (problems) => { throw new HttpError(400, problems.slice(0, 10).join('; ')) }
const where = (el) => `<${el.localName}${el.getAttribute?.('id') ? ` id="${el.getAttribute('id')}"` : ''}>`
const isNamespaceDecl = (a) => a.namespaceURI === NS.xmlns || a.name === 'xmlns' || a.name.startsWith('xmlns:')

function readDoc(xml, problems) {
  if (String(xml).length > MAX_FILE) fail(['Tệp vượt quá 256 KB'])
  const doc = parseXml(xml)
  for (const node of walk(doc)) {
    if (node.nodeType === 7 || node.nodeType === 10) problems.push('Không nhận DOCTYPE hoặc processing instruction')
  }
  if (doc.doctype) problems.push('Không nhận DOCTYPE hoặc processing instruction')
  return doc
}

function checkBpmnElement(el, problems) {
  if (DI_NS.has(el.namespaceURI)) return
  const known = el.namespaceURI === NS.bpmn ? BPMN_TAGS : el.namespaceURI === NS.flowable ? FLOWABLE_TAGS : null
  if (!known?.has(el.localName)) problems.push(`Phần tử không được phép: ${where(el)}`)
  for (const a of all(el.attributes)) {
    if (isNamespaceDecl(a)) continue
    const ok = !a.namespaceURI ? PLAIN_ATTRS.has(a.localName)
      : a.namespaceURI === NS.flowable ? FLOWABLE_ATTRS.has(a.localName)
      : a.namespaceURI === NS.xsi && a.localName === 'type'
    if (!ok) problems.push(`Thuộc tính không được phép: ${a.name} trên ${where(el)}`)
  }
}

// Every ${…} or #{…} anywhere in the file must be one of the shapes DX-OS uses; everything else could call Java.
function checkExpressions(doc, problems) {
  for (const node of walk(doc)) {
    const values = node.nodeType === 1 ? all(node.attributes).map((a) => [a.localName, a.value, node])
      : node.nodeType === 3 || node.nodeType === 4 ? [['#text', node.data, node.parentNode]] : []
    for (const [name, value, owner] of values) {
      if (!/[$#]\{/.test(value)) continue
      const at = name === '#text' ? owner.localName : name
      const ok = !value.includes('#{') && (
        at === 'conditionExpression' ? COMPARE.test(value.trim())
        : at === 'candidateGroups' ? VARIABLE.test(value)
        : at === 'assignee' ? value === '${initiator}'
        : false)
      if (!ok) problems.push(`Biểu thức không được phép: "${value.trim().slice(0, 80)}" trong ${where(owner)}`)
    }
  }
}

export function validateBpmn(xml, sources) {
  const problems = []
  const doc = readDoc(xml, problems)
  for (const node of walk(doc)) if (node.nodeType === 1) checkBpmnElement(node, problems)
  checkExpressions(doc, problems)

  const processes = byTag(doc, NS.bpmn, 'process')
  if (processes.length !== 1) fail(['Tệp BPMN phải có đúng một <process>'])
  const key = processes[0].getAttribute('id')
  if (!PROCESS_KEY.test(key)) problems.push(`Khóa quy trình "${key}" chỉ gồm chữ thường, số và gạch ngang`)
  const starters = processes[0].getAttributeNS(NS.flowable, 'candidateStarterGroups')
  if (starters && !GROUPS.test(starters)) problems.push('candidateStarterGroups phải là danh sách nhóm cố định')
  for (const t of byTag(doc, NS.bpmn, 'userTask')) {
    const groups = t.getAttributeNS(NS.flowable, 'candidateGroups')
    if (groups && !GROUPS.test(groups) && !VARIABLE.test(groups)) problems.push(`candidateGroups của ${where(t)}: danh sách nhóm cố định hoặc đúng một \${bien}`)
  }
  for (const d of byTag(doc, NS.bpmn, 'timeDuration')) {
    if (!DURATION.test(d.textContent.trim())) problems.push(`timeDuration phải là khoảng ISO-8601 (vd. PT2M): "${d.textContent.trim()}"`)
  }

  const decisions = []
  for (const t of byTag(doc, NS.bpmn, 'serviceTask')) {
    const type = t.getAttributeNS(NS.flowable, 'type')
    const fields = byTag(t, NS.flowable, 'field')
    if (type === 'external-worker') {
      if (!TOPICS.has(t.getAttributeNS(NS.flowable, 'topic'))) problems.push(`topic của ${where(t)} phải là ${[...TOPICS].join(', ')}`)
      if (fields.length) problems.push(`${where(t)}: external-worker không nhận field`)
    } else if (type === 'dmn') {
      const ref = fields.length === 1 && fields[0].getAttribute('name') === 'decisionTableReferenceKey'
        ? byTag(fields[0], NS.flowable, 'string')[0]?.textContent.trim() : null
      if (!ref || !DECISION_KEY.test(ref)) problems.push(`${where(t)}: cần đúng một field decisionTableReferenceKey là khóa DMN hợp lệ (không chứa "__")`)
      else decisions.push(ref)
    } else problems.push(`serviceTask chỉ được là external-worker hoặc dmn: ${where(t)}`)
  }

  const objects = dataObjects(doc)
  for (const d of byTag(doc, NS.bpmn, 'dataObject')) {
    const id = d.getAttribute('id')
    if (!DATA_OBJECT.test(id) || d.getAttribute('name') !== id) problems.push(`dataObject "${id}" không được hỗ trợ (id và name phải trùng)`)
  }
  for (const p of byTag(doc, NS.flowable, 'formProperty')) {
    if (RESERVED.test(p.getAttribute('id'))) problems.push(`Trường "${p.getAttribute('id')}" trùng tên biến dành riêng của nền tảng`)
    if (!['string', 'long', 'enum'].includes(p.getAttribute('type') || 'string')) problems.push(`Kiểu trường "${p.getAttribute('type')}" chưa hỗ trợ`)
  }

  const form = startForm(doc)
  const known = new Set(['initiator', ...form.map((f) => f.id)])
  const inputs = new Set(['initiator', ...form.filter((f) => f.required).map((f) => f.id)])
  let lookups = []
  try { lookups = parseLookups(objects) } catch (e) { problems.push(e.message) }
  for (const l of lookups) {
    const source = sources[l.view]
    if (!source) { problems.push(`Nguồn dữ liệu "${l.view}" chưa đăng ký trong api.nguon_du_lieu`); continue }
    if (!source.cot[l.column]) problems.push(`Nguồn "${l.view}" không có cột "${l.column}"`)
    if (!known.has(l.from)) problems.push(`Tra cứu "${l.name}" dùng biến "${l.from}" chưa có ở bước trước`)
    for (const v of [`${l.name}_found`, ...Object.keys(source.cot).map((c) => `${l.name}_${c}`)]) { known.add(v); inputs.add(v) }
  }
  if (objects.screeningRule !== undefined && !decisions.includes(objects.screeningRule)) problems.push('screeningRule phải là khóa của một bước DMN trong quy trình')
  if (objects.documentTemplate !== undefined && !TEMPLATES.has(objects.documentTemplate)) problems.push(`Không có mẫu văn bản "${objects.documentTemplate}"`)
  if (objects.aiNoteReview !== undefined && objects.aiNoteReview !== 'true') problems.push('aiNoteReview chỉ nhận "true"')
  for (const name of ['ledgerAmount', 'ledgerUnit']) {
    if (objects[name] !== undefined && !known.has(objects[name])) problems.push(`${name} trỏ tới biến "${objects[name]}" không có`)
  }
  if (problems.length) fail(problems)
  return { key, decisions: [...new Set(decisions)], inputs, lookupNames: lookups.map((l) => l.name) }
}

const kids = (el, name) => all(el.childNodes).filter((c) => c.nodeType === 1 && c.namespaceURI === NS.dmn && c.localName === name)
const textOf = (el) => (el && kids(el, 'text')[0]?.textContent.trim()) ?? ''

export function validateDmn(xml, { inputs, lookupNames }) {
  const problems = []
  const doc = readDoc(xml, problems)
  for (const node of walk(doc)) {
    if (node.nodeType === 1) {
      if (node.namespaceURI !== NS.dmn || !DMN_TAGS.has(node.localName)) problems.push(`Phần tử DMN không được phép: ${where(node)}`)
      for (const a of all(node.attributes)) {
        if (isNamespaceDecl(a)) continue
        if (a.namespaceURI || !DMN_ATTRS.has(a.localName)) problems.push(`Thuộc tính DMN không được phép: ${a.name} trên ${where(node)}`)
      }
      const hit = node.getAttribute('hitPolicy')
      if (hit && !['COLLECT', 'FIRST', 'UNIQUE'].includes(hit)) problems.push(`hitPolicy "${hit}" chưa hỗ trợ`)
      const type = node.getAttribute('typeRef')
      if (type && !['string', 'number', 'boolean'].includes(type)) problems.push(`typeRef "${type}" chưa hỗ trợ`)
    }
    if ((node.nodeType === 3 || node.nodeType === 4) && /[$#]\{/.test(node.data)) problems.push(`Biểu thức không được phép trong DMN: "${node.data.trim().slice(0, 80)}"`)
  }
  const lookupOf = (name) => lookupNames.find((n) => name.startsWith(`${n}_`) && name !== `${n}_found`)
  const keys = []
  for (const decision of byTag(doc, NS.dmn, 'decision')) {
    const key = decision.getAttribute('id')
    keys.push(key)
    if (!DECISION_KEY.test(key)) problems.push(`Khóa DMN "${key}" không hợp lệ (chữ, số, "_" đơn; "__" dành cho hệ thống)`)
    const table = kids(decision, 'decisionTable')[0]
    if (!table) { problems.push(`DMN ${key}: thiếu decisionTable`); continue }
    const names = kids(table, 'input').map((i) => textOf(kids(i, 'inputExpression')[0]))
    for (const n of names) {
      if (!inputs.has(n)) problems.push(`DMN ${key}: đầu vào "${n}" không có (chỉ dùng trường bắt buộc của form, initiator hoặc cột tra cứu)`)
    }
    const outputs = kids(table, 'output')
    for (const rule of kids(table, 'rule')) {
      const entries = kids(rule, 'inputEntry').map(textOf)
      if (entries.length !== names.length) { problems.push(`DMN ${key}: dòng ${where(rule)} thiếu ô điều kiện`); continue }
      const needsGuard = new Set()
      entries.forEach((entry, i) => {
        if (entry === '-') return
        const m = ENTRY.exec(entry)
        if (!m) { problems.push(`DMN ${key}: ô điều kiện "${entry}" không hợp lệ (dùng -, hoặc == != < > <= >= với hằng hay tên biến)`); return }
        const ref = new RegExp(`^${IDENT}$`).test(m[2]) && !['true', 'false'].includes(m[2]) ? m[2] : null
        if (ref && !inputs.has(ref)) problems.push(`DMN ${key}: biến "${ref}" không có`)
        for (const v of [names[i], ref]) { const l = v && lookupOf(v); if (l) needsGuard.add(l) }
      })
      for (const l of needsGuard) {
        const g = names.indexOf(`${l}_found`)
        if (g < 0 || entries[g] !== '== true') problems.push(`DMN ${key}: dòng ${where(rule)} đọc cột tra cứu "${l}_…" phải có ô ${l}_found == true`)
      }
      const outs = kids(rule, 'outputEntry').map(textOf)
      if (outs.length !== outputs.length || outs.some((o) => !OUTPUT.test(o))) problems.push(`DMN ${key}: kết quả của ${where(rule)} phải là hằng ("chuỗi", số, true/false)`)
    }
  }
  if (!keys.length) problems.push('Tệp DMN không có <decision>')
  if (problems.length) fail(problems)
  return { keys }
}

export function validatePackage({ bpmn, dmns }, sources) {
  if (dmns.length > 9) fail(['Tối đa 10 tệp mỗi lần tải (1 BPMN + 9 DMN)'])
  const process = validateBpmn(bpmn, sources)
  const keys = dmns.flatMap((xml) => validateDmn(xml, process).keys)
  if (new Set(keys).size !== keys.length) fail(['Khóa DMN bị trùng giữa các tệp'])
  const missing = process.decisions.filter((k) => !keys.includes(k))
  if (missing.length) fail([`Thiếu tệp DMN cho: ${missing.join(', ')}`])
  return { key: process.key, decisions: keys }
}
```

- [ ] **Step 3: Chạy test, sửa đến khi xanh**

Run: `cd app && node --test server/validate.test.js; cd ..`
Expected: PASS. Nếu một ca tấn công **qua** được: sửa `validate.js` (không nới test). Nếu thông điệp khác mẫu regex của test nhưng vẫn đúng ý, sửa regex của test cho khớp thông điệp thật.

### Task 8: Ghim khóa DMN và triển khai gói (`deploy.js`) + route gateway

**Files:**
- Create: `app/server/deploy.js`, `app/server/deploy.test.js`
- Modify: `platform/apisix/apisix.yaml` (route `/workflow-dmn/*`)

**Interfaces:**
- Consumes: `validatePackage` (Task 7), `loadSources` (Task 9 — import vòng tránh bằng cách truyền `sources` vào; xem chữ ký), `sha256Hex` (`documents.js`).
- Produces:
  - `pinDecisions(bpmnXml, dmns: [{name, xml}]) → { bpmn, dmns: [{name, xml, keys}], pinned: Map<base, pinnedKey> }`
  - `bundleName(files) → '<key-hint>@<8 hex>'`
  - `deployPackage(gw, svc, files: [{name, xml}], sources) → { key, deploymentId, decisions: string[] }` — ném `HttpError(400)` khi gói sai, `HttpError(502)` khi DMN lên mà BPMN lỗi.
  - `deployBundled(gw, svc, dir, sources, log) → Promise<void>`

- [ ] **Step 1: Test (đỏ)** — `app/server/deploy.test.js`

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pinDecisions, deployPackage } from './deploy.js'
import { parseXml, byTag, NS, dataObjects } from './definition.js'
import { SOURCES } from './test-sources.js'

const BPMN = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="thu-nghiem" isExecutable="true">
    <dataObject id="screeningRule" name="screeningRule"><extensionElements><flowable:value>thu_dieuKien</flowable:value></extensionElements></dataObject>
    <startEvent id="s"/><sequenceFlow id="f1" sourceRef="s" targetRef="r"/>
    <serviceTask id="r" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>thu_dieuKien</flowable:string></flowable:field></extensionElements></serviceTask>
    <sequenceFlow id="f2" sourceRef="r" targetRef="e"/><endEvent id="e"/>
  </process>
</definitions>`
const DMN = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d" name="d" namespace="x">
  <decision id="thu_dieuKien" name="d"><decisionTable id="t" hitPolicy="COLLECT">
    <input id="i"><inputExpression id="e" typeRef="string"><text>initiator</text></inputExpression></input>
    <output id="o" name="reason" typeRef="string"/>
    <rule id="r"><inputEntry id="a"><text>== "x"</text></inputEntry><outputEntry id="b"><text>"Bị chặn"</text></outputEntry></rule>
  </decisionTable></decision>
</definitions>`

test('decision keys get a content-hash suffix everywhere the BPMN names them', () => {
  const out = pinDecisions(BPMN, [{ name: 'thu.dmn', xml: DMN }])
  const pinned = out.pinned.get('thu_dieuKien')
  assert.match(pinned, /^thu_dieuKien__[0-9a-f]{8}$/)
  assert.deepEqual(out.dmns[0].keys, [pinned])
  const doc = parseXml(out.bpmn)
  assert.equal(byTag(doc, NS.flowable, 'string')[0].textContent, pinned)
  assert.equal(dataObjects(doc).screeningRule, pinned)
  assert.equal(pinDecisions(BPMN, [{ name: 'thu.dmn', xml: DMN }]).pinned.get('thu_dieuKien'), pinned, 'same content, same key')
  assert.notEqual(pinDecisions(BPMN, [{ name: 'thu.dmn', xml: DMN.replace('Bị chặn', 'Khác') }]).pinned.get('thu_dieuKien'), pinned)
})

test('deploy sends DMN first, skips a DMN already deployed, then the BPMN under a content name', async () => {
  const calls = []
  const gw = async (_svc, path, opts = {}) => {
    calls.push([opts.method ?? 'GET', path])
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: calls.filter((c) => c[1].includes('dmn-repository/deployments')).length }
    return { id: 'dep-1' }
  }
  const first = await deployPackage(gw, 'svc', [{ name: 'thu-nghiem.bpmn20.xml', xml: BPMN }, { name: 'thu-nghiem.dieu-kien.dmn', xml: DMN }], SOURCES)
  assert.equal(first.key, 'thu-nghiem')
  const order = calls.filter(([m]) => m === 'POST').map(([, p]) => p.split('?')[0])
  assert.deepEqual(order, ['/workflow-dmn/dmn-repository/deployments', '/workflow/repository/deployments'])
  assert.match(calls.find(([, p]) => p.startsWith('/workflow/repository/deployments'))[1], /deploymentName=thu-nghiem%40[0-9a-f]{8}/)
  calls.length = 0
  await deployPackage(gw, 'svc', [{ name: 'thu-nghiem.bpmn20.xml', xml: BPMN }, { name: 'thu-nghiem.dieu-kien.dmn', xml: DMN }], SOURCES)
  assert.equal(calls.some(([m, p]) => m === 'POST' && p.includes('dmn-repository/deployments')), false, 'already deployed')
})

test('a BPMN failure after the DMN went up says so', async () => {
  const gw = async (_svc, path, opts = {}) => {
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: 0 }
    if (opts.method === 'POST' && path.startsWith('/workflow/')) throw Object.assign(new Error('boom'), { detail: 'POST -> 400' })
    return { id: 'x' }
  }
  await assert.rejects(deployPackage(gw, 'svc', [{ name: 'a.bpmn20.xml', xml: BPMN }, { name: 'a.dmn', xml: DMN }], SOURCES), (e) => e.status === 502 && /DMN đã được nạp/.test(e.message))
})

test('a package needs exactly one BPMN', async () => {
  await assert.rejects(deployPackage(async () => ({}), 'svc', [{ name: 'a.dmn', xml: DMN }], SOURCES), (e) => e.status === 400)
})
```

Run: `cd app && node --test server/deploy.test.js; cd ..` → Expected: FAIL.

- [ ] **Step 2: Viết `app/server/deploy.js`**

```js
// SPDX-License-Identifier: Apache-2.0
// Validates, pins and deploys a process package. Flowable only registers decisions deployed through its DMN API, so
// the DMN goes first, then the BPMN. Each decision key gets a content-hash suffix and the BPMN is rewritten to it:
// a running instance keeps the rules it started with, even when an administrator uploads new ones.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HttpError } from './forms.js'
import { NS, parseXml, serializeXml, byTag } from './definition.js'
import { validatePackage } from './validate.js'
import { sha256Hex } from './documents.js'

const enc = encodeURIComponent

export function pinDecisions(bpmn, dmns) {
  const pinned = new Map()
  const outDmns = dmns.map(({ name, xml }) => {
    const doc = parseXml(xml)
    const suffix = sha256Hex(Buffer.from(xml)).slice(0, 8)
    const keys = byTag(doc, NS.dmn, 'decision').map((d) => {
      const key = `${d.getAttribute('id')}__${suffix}`
      pinned.set(d.getAttribute('id'), key)
      d.setAttribute('id', key)
      return key
    })
    return { name, xml: serializeXml(doc), keys }
  })
  const doc = parseXml(bpmn)
  const repin = (node) => { const base = node.textContent.trim(); if (pinned.has(base)) node.textContent = pinned.get(base) }
  for (const s of byTag(doc, NS.flowable, 'string')) if (s.parentNode.getAttribute('name') === 'decisionTableReferenceKey') repin(s)
  for (const d of byTag(doc, NS.bpmn, 'dataObject')) if (d.getAttribute('id') === 'screeningRule') repin(byTag(d, NS.flowable, 'value')[0])
  return { bpmn: serializeXml(doc), dmns: outDmns, pinned }
}

export const bundleName = (key, files) => `${key}@${sha256Hex(Buffer.from(files.map((f) => f.xml).join('\u0000'))).slice(0, 8)}`

const upload = (name, xml) => {
  const form = new FormData()
  form.append('file', new Blob([xml], { type: 'text/xml' }), name)
  return form
}

export async function deployPackage(gw, svc, files, sources) {
  const bpmnFiles = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  const dmnFiles = files.filter((f) => f.name.endsWith('.dmn'))
  if (bpmnFiles.length !== 1 || bpmnFiles.length + dmnFiles.length !== files.length) {
    throw new HttpError(400, 'Gói quy trình cần đúng một tệp .bpmn20.xml và các tệp .dmn của nó')
  }
  const { key } = validatePackage({ bpmn: bpmnFiles[0].xml, dmns: dmnFiles.map((f) => f.xml) }, sources)
  const out = pinDecisions(bpmnFiles[0].xml, dmnFiles)
  for (const d of out.dmns) {
    if ((await gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(d.keys[0])}`)).total > 0) continue
    await gw(svc, '/workflow-dmn/dmn-repository/deployments', { method: 'POST', form: upload(d.name, d.xml) })
  }
  try {
    const dep = await gw(svc, `/workflow/repository/deployments?deploymentName=${enc(bundleName(key, files))}`,
      { method: 'POST', form: upload(bpmnFiles[0].name, out.bpmn) })
    return { key, deploymentId: dep.id, decisions: [...out.pinned.values()] }
  } catch (e) {
    // The pinned decisions stay; they are unused until a BPMN references them and harmless.
    throw Object.assign(new HttpError(502, `DMN đã được nạp nhưng Flowable từ chối BPMN: ${String(e.detail ?? e.message).slice(0, 200)}`), { detail: e.detail })
  }
}

// Bundled processes (app/processes/<key>.bpmn20.xml + <key>.*.dmn) are deployed when their content is new to the
// platform; a version an administrator uploaded later is left alone until the bundle itself changes.
export async function deployBundled(gw, svc, dir, sources, log) {
  const names = readdirSync(dir)
  for (const file of names.filter((f) => f.endsWith('.bpmn20.xml'))) {
    const key = file.slice(0, -'.bpmn20.xml'.length)
    const files = [file, ...names.filter((f) => f.startsWith(`${key}.`) && f.endsWith('.dmn')).sort()]
      .map((name) => ({ name, xml: readFileSync(join(dir, name), 'utf8') }))
    const name = bundleName(key, files)
    if ((await gw(svc, `/workflow/repository/deployments?name=${enc(name)}`)).total > 0) continue
    await deployPackage(gw, svc, files, sources)
    log.info({ key, bundle: name }, 'bundled process deployed')
  }
}
```

- [ ] **Step 3: Route DMN qua gateway** — `platform/apisix/apisix.yaml`, thêm trước `#END`:

```yaml
  # DMN tables: deployed by the BFF (DMN first, then the BPMN) and executed for preflight checks.
  - id: workflow-dmn
    uri: /workflow-dmn/*
    plugin_config_id: service-only
    plugins:
      proxy-rewrite:
        regex_uri: ["^/workflow-dmn/(.*)", "/flowable-rest/dmn-api/$1"]
        headers:
          set:
            Authorization: ${{FLOWABLE_BASIC_AUTH}}
    upstream:
      type: roundrobin
      nodes:
        "flowable:8080": 1
```

- [ ] **Step 4: Chạy test + kiểm route**

Run:
```bash
cd app && npm test; cd ..
docker compose restart gateway
set -a; . ./.env; set +a
T=$(curl -s http://localhost:8080/realms/dxos/protocol/openid-connect/token -d grant_type=client_credentials -d client_id=dxos-bff --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
curl -s -H "Authorization: Bearer $T" http://localhost:9080/workflow-dmn/dmn-repository/decisions | jq .total
U=$(curl -s http://localhost:8080/realms/dxos/protocol/openid-connect/token -d grant_type=password -d client_id=dxos-web -d username=2280600001 --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $U" http://localhost:9080/workflow-dmn/dmn-repository/decisions
```
Expected: unit test PASS; dòng đầu là một số (≥ 0); dòng sau `403` (người dùng không gọi được DMN API).

### Task 9: Worker tra dữ liệu và chạy luật (`lookup.js`, `rules.js`, `workers.js`)

**Files:**
- Create: `app/server/lookup.js`, `app/server/lookup.test.js`, `app/server/rules.js`
- Modify: `app/server/workers.js`

**Interfaces:**
- Consumes: `parseLookups` (Task 6).
- Produces:
  - `typed(name, value, kind) → { name, type: 'string'|'long'|'double'|'boolean', value }`
  - `loadSources(gw, svc) → Promise<{ [view]: { view, nhan, phong_ban, cot } }>`
  - `runLookups(gw, svc, vars, sources) → Promise<variable[]>` — luôn đặt `<ten>_found` và mọi cột đăng ký.
  - `lookupHandler(log, deps = { gw, bffToken })` — handler cho `startWorker('lookup', …, { retry: true })`.
  - `reasonsOf(value) → string[]` (từ biến COLLECT `[{reason}]`)
  - `executeDecision(gw, svc, key, variables) → Promise<object[]>` (mỗi dòng khớp là `{ <output>: value }`)
  - `startWorker(topic, handler, log, { retry = false } = {})` — khi `retry`, lỗi handler → `POST /workflow-jobs/acquire/jobs/{id}/fail` (retries giảm dần, thử lại sau 1 phút) thay cho `workerError`.

- [ ] **Step 1: Test (đỏ)** — `app/server/lookup.test.js`

```js
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runLookups, typed } from './lookup.js'
import { reasonsOf, executeDecision } from './rules.js'
import { SOURCES } from './test-sources.js'

const vars = {
  initiator: 'nv.hcth', soTien: 5,
  lookup_1_cb: 'can_bo:ma_cb=initiator',
  lookup_2_dm: 'dinh_muc_con_lai:don_vi=cb_don_vi',
}

test('lookups run in order, a later one keyed by an earlier column, every registered column set', async () => {
  const paths = []
  const gw = async (_svc, path) => {
    paths.push(path)
    if (path.startsWith('/data/can_bo?')) return [{ ma_cb: 'nv.hcth', ho_ten: 'Đỗ Minh Hải', don_vi: 'hcth', bo_mon: '', chuc_vu: 'Chuyên viên', nhom_truong_don_vi: 'tp-hcth', extra: 'ignored' }]
    if (path.startsWith('/data/dinh_muc_con_lai?')) return [{ don_vi: 'hcth', han_muc: 50000000, nguong_truong_phong: 20000000, da_duyet: 0, con_lai: 50000000 }]
    throw new Error(path)
  }
  const out = await runLookups(gw, 'svc', vars, SOURCES)
  assert.deepEqual(paths, ['/data/can_bo?ma_cb=eq.nv.hcth&limit=1', '/data/dinh_muc_con_lai?don_vi=eq.hcth&limit=1'])
  const byName = Object.fromEntries(out.map((v) => [v.name, v]))
  assert.deepEqual(byName.cb_found, { name: 'cb_found', type: 'boolean', value: true })
  assert.deepEqual(byName.dm_con_lai, { name: 'dm_con_lai', type: 'long', value: 50000000 })
  assert.equal(byName.cb_extra, undefined, 'only registered columns')
  assert.equal(out.length, 2 + 6 + 5)
})

test('a missing row or a null value still sets every column, with a typed default', async () => {
  const gw = async (_svc, path) => (path.startsWith('/data/can_bo?') ? [{ ma_cb: 'x', ho_ten: null, don_vi: '' }] : [])
  const out = Object.fromEntries((await runLookups(gw, 'svc', { ...vars, initiator: 'x' }, SOURCES)).map((v) => [v.name, v.value]))
  assert.equal(out.cb_found, true)
  assert.equal(out.cb_ho_ten, '')
  assert.equal(out.dm_found, false)
  assert.equal(out.dm_con_lai, 0)
  assert.equal(out.dm_nguong_truong_phong, 0)
})

test('an empty key skips the query; an unregistered source fails loudly; values are URL-encoded', async () => {
  const paths = []
  const gw = async (_svc, path) => { paths.push(path); return [] }
  await runLookups(gw, 'svc', { lookup_1_cb: 'can_bo:ma_cb=initiator', initiator: 'a&b=c' }, SOURCES)
  assert.deepEqual(paths, ['/data/can_bo?ma_cb=eq.a%26b%3Dc&limit=1'])
  paths.length = 0
  await runLookups(gw, 'svc', { lookup_1_cb: 'can_bo:ma_cb=initiator', initiator: '' }, SOURCES)
  assert.deepEqual(paths, [])
  await assert.rejects(runLookups(gw, 'svc', { lookup_1_x: 'documents:id=initiator', initiator: 'a' }, SOURCES), /not a registered source/)
})

test('typed variables and rule helpers', async () => {
  assert.deepEqual(typed('a', 2.5, 'number'), { name: 'a', type: 'double', value: 2.5 })
  assert.deepEqual(typed('a', 'x', 'boolean'), { name: 'a', type: 'boolean', value: true })
  assert.deepEqual(reasonsOf([{ reason: 'A' }, { reason: '' }, {}, null]), ['A'])
  assert.deepEqual(reasonsOf(undefined), [])
  const gw = async (_svc, path, opts) => {
    assert.equal(path, '/workflow-dmn/dmn-rule/execute')
    assert.deepEqual(opts.body, { decisionKey: 'k__1', inputVariables: [{ name: 'a', type: 'long', value: 1 }] })
    return { resultVariables: [[{ name: 'reason', type: 'string', value: 'R' }]] }
  }
  assert.deepEqual(await executeDecision(gw, 'svc', 'k__1', [{ name: 'a', type: 'long', value: 1 }]), [{ reason: 'R' }])
})
```

Run: `cd app && node --test server/lookup.test.js; cd ..` → Expected: FAIL.

- [ ] **Step 2: Viết `app/server/rules.js`**

```js
// SPDX-License-Identifier: Apache-2.0
// DMN results. In the BPMN a COLLECT table leaves a list of {reason} under its (pinned) key; preflight and eval run
// the same table through Flowable's DMN API.
export const reasonsOf = (value) => (Array.isArray(value) ? value : [])
  .map((row) => row?.reason).filter((r) => typeof r === 'string' && r)

export async function executeDecision(gw, svc, key, variables) {
  const res = await gw(svc, '/workflow-dmn/dmn-rule/execute', { method: 'POST', body: { decisionKey: key, inputVariables: variables } })
  return (res.resultVariables ?? []).map((row) => Object.fromEntries(row.map((v) => [v.name, v.value])))
}
```

- [ ] **Step 3: Viết `app/server/lookup.js`**

```js
// SPDX-License-Identifier: Apache-2.0
// "lookup" step: reads department data through the registered api views a BPMN names. Every registered column is
// always set, with a typed default when there is no row: Flowable DMN fails on a variable it has never seen.
import { parseLookups } from './definition.js'

const DEFAULTS = { text: '', number: 0, boolean: false }

export function typed(name, value, kind) {
  if (kind === 'boolean') return { name, type: 'boolean', value: Boolean(value) }
  if (kind === 'number') {
    const n = Number(value)
    return { name, type: Number.isSafeInteger(n) ? 'long' : 'double', value: Number.isFinite(n) ? n : 0 }
  }
  return { name, type: 'string', value: String(value) }
}

export const loadSources = async (gw, svc) => Object.fromEntries((await gw(svc, '/data/nguon_du_lieu')).map((s) => [s.view, s]))

export async function runLookups(gw, svc, vars, sources) {
  const values = { ...vars }
  const out = []
  for (const l of parseLookups(vars)) {
    const source = sources[l.view]
    if (!source?.cot[l.column]) throw new Error(`lookup ${l.name}: ${l.view}.${l.column} is not a registered source`)
    const key = values[l.from]
    const [row] = key === undefined || key === null || key === '' ? []
      : await gw(svc, `/data/${l.view}?${l.column}=eq.${encodeURIComponent(String(key))}&limit=1`)
    const found = { name: `${l.name}_found`, type: 'boolean', value: Boolean(row) }
    const columns = Object.entries(source.cot).map(([col, { kieu }]) => typed(`${l.name}_${col}`, row?.[col] ?? DEFAULTS[kieu], kieu))
    for (const v of [found, ...columns]) { out.push(v); values[v.name] = v.value }
  }
  return out
}

export function lookupHandler(log, deps) {
  return async (job, vars) => {
    const svc = await deps.bffToken()
    const out = await runLookups(deps.gw, svc, vars, await loadSources(deps.gw, svc))
    log.info({ job: job.id, variables: out.length }, 'lookup done')
    return out
  }
}
```

- [ ] **Step 4: Cho `startWorker` báo lỗi để Flowable thử lại** — `app/server/workers.js`

Đổi chữ ký và khối `catch` bên trong vòng `for (const job of jobs)`:

```js
export function startWorker(topic, handler, log, { retry = false } = {}) {
```
```js
        } catch (e) {
          log.error({ err: e, detail: e.detail, job: job.id, topic }, 'worker failed')
          if (retry) {
            // Completing without the handler's variables would break the next step (a DMN on missing lookups):
            // hand the job back; Flowable retries it a minute later, then parks it as a dead-letter job.
            await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${job.id}/fail`, {
              method: 'POST',
              body: { workerId, errorMessage: String(e.message).slice(0, 500), retries: Math.max((job.retries ?? 3) - 1, 0), retryTimeout: 'PT1M' },
            })
            continue
          }
          variables = [{ name: 'workerError', type: 'string', value: String(e.message).slice(0, 500) }]
        }
```

Cập nhật comment đầu file: `A failing handler never leaves the job hanging: it is completed with workerError (or, for retry workers, handed back to Flowable for a retry) and the process moves on.`

- [ ] **Step 5: Chạy toàn bộ unit test**

Run: `cd app && npm test; cd ..` → Expected: PASS.

### Task 10: Cổng chất lượng lớp 2

- [ ] **Step 1:** `/gate` cho lớp 2.
- [ ] **Step 2:** Sau khi được duyệt:

```bash
git add app/package.json app/package-lock.json app/server/platform.js app/server/definition.js app/server/definition.test.js \
  app/server/validate.js app/server/validate.test.js app/server/deploy.js app/server/deploy.test.js \
  app/server/lookup.js app/server/lookup.test.js app/server/rules.js app/server/workers.js platform/apisix/apisix.yaml
git commit -m "feat(app): BPMN/DMN allow-list, pinned decision deploy and declarative lookups"
```

---

## Lớp 3 — Xác nhận sinh viên chạy trên lõi mới

### Task 11: BPMN + DMN mới của xác nhận sinh viên

**Files:**
- Modify: `app/processes/xac-nhan-sinh-vien.bpmn20.xml` (toàn bộ)
- Create: `app/processes/xac-nhan-sinh-vien.dieu-kien.dmn`
- Modify: `app/server/validate.test.js` (thêm test cho file thật)

**Interfaces:**
- Produces: khóa DMN gốc `xacNhanSV_dieuKien`; biến tra cứu `sv_*` (nguồn `students`), `hm_*` (nguồn `han_muc_giay`); bước duyệt `ctsvReview`; bước bổ sung `supplement`; dataObject `aiNoteReview = "true"`, `documentTemplate = "giay-xac-nhan"`.

- [ ] **Step 1: Test cho các gói đóng sẵn (đỏ)** — thêm vào cuối `app/server/validate.test.js`

```js
import { readdirSync, readFileSync } from 'node:fs'

test('every bundled process package passes the validator', () => {
  const dir = new URL('../processes/', import.meta.url)
  const names = readdirSync(dir)
  const bundles = names.filter((f) => f.endsWith('.bpmn20.xml'))
  assert.ok(bundles.length >= 1)
  for (const file of bundles) {
    const key = file.slice(0, -'.bpmn20.xml'.length)
    const dmns = names.filter((f) => f.startsWith(`${key}.`) && f.endsWith('.dmn')).map((f) => readFileSync(new URL(f, dir), 'utf8'))
    assert.equal(validatePackage({ bpmn: readFileSync(new URL(file, dir), 'utf8'), dmns }, SOURCES).key, key, file)
  }
})
```

Run: `cd app && node --test server/validate.test.js; cd ..` → Expected: FAIL (`Thiếu tệp DMN` / dataObject `screeningRule` sai).

- [ ] **Step 2: Viết `app/processes/xac-nhan-sinh-vien.dieu-kien.dmn`**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Eligibility for a student confirmation letter. Every rule that reads a looked-up column also checks *_found. -->
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="xacNhanSV" name="Xác nhận sinh viên" namespace="https://dxos.local/dmn">
  <decision id="xacNhanSV_dieuKien" name="Điều kiện cấp giấy xác nhận sinh viên">
    <decisionTable id="xacNhanSV_dieuKien_bang" hitPolicy="COLLECT">
      <input id="i1" label="Có hồ sơ"><inputExpression id="e1" typeRef="boolean"><text>sv_found</text></inputExpression></input>
      <input id="i2" label="Tình trạng"><inputExpression id="e2" typeRef="string"><text>sv_status</text></inputExpression></input>
      <input id="i3" label="Kỷ luật"><inputExpression id="e3" typeRef="boolean"><text>sv_disciplined</text></inputExpression></input>
      <input id="i4" label="Loại giấy"><inputExpression id="e4" typeRef="string"><text>docType</text></inputExpression></input>
      <input id="i5" label="Có số liệu giấy"><inputExpression id="e5" typeRef="boolean"><text>hm_found</text></inputExpression></input>
      <input id="i6" label="Giấy vay vốn còn hiệu lực"><inputExpression id="e6" typeRef="number"><text>hm_so_giay_vay_von</text></inputExpression></input>
      <input id="i7" label="Giấy NVQS còn hiệu lực"><inputExpression id="e7" typeRef="number"><text>hm_so_giay_nvqs</text></inputExpression></input>
      <output id="o1" name="reason" typeRef="string"/>
      <rule id="r1">
        <inputEntry id="r1i1"><text>== false</text></inputEntry><inputEntry id="r1i2"><text>-</text></inputEntry><inputEntry id="r1i3"><text>-</text></inputEntry>
        <inputEntry id="r1i4"><text>-</text></inputEntry><inputEntry id="r1i5"><text>-</text></inputEntry><inputEntry id="r1i6"><text>-</text></inputEntry><inputEntry id="r1i7"><text>-</text></inputEntry>
        <outputEntry id="r1o"><text>"Không tìm thấy sinh viên"</text></outputEntry>
      </rule>
      <rule id="r2">
        <inputEntry id="r2i1"><text>== true</text></inputEntry><inputEntry id="r2i2"><text>!= "dang-hoc"</text></inputEntry><inputEntry id="r2i3"><text>-</text></inputEntry>
        <inputEntry id="r2i4"><text>-</text></inputEntry><inputEntry id="r2i5"><text>-</text></inputEntry><inputEntry id="r2i6"><text>-</text></inputEntry><inputEntry id="r2i7"><text>-</text></inputEntry>
        <outputEntry id="r2o"><text>"Sinh viên không ở trạng thái đang học"</text></outputEntry>
      </rule>
      <rule id="r3">
        <inputEntry id="r3i1"><text>== true</text></inputEntry><inputEntry id="r3i2"><text>-</text></inputEntry><inputEntry id="r3i3"><text>== true</text></inputEntry>
        <inputEntry id="r3i4"><text>-</text></inputEntry><inputEntry id="r3i5"><text>-</text></inputEntry><inputEntry id="r3i6"><text>-</text></inputEntry><inputEntry id="r3i7"><text>-</text></inputEntry>
        <outputEntry id="r3o"><text>"Sinh viên đang bị kỷ luật"</text></outputEntry>
      </rule>
      <rule id="r4">
        <inputEntry id="r4i1"><text>-</text></inputEntry><inputEntry id="r4i2"><text>-</text></inputEntry><inputEntry id="r4i3"><text>-</text></inputEntry>
        <inputEntry id="r4i4"><text>== "vay-von"</text></inputEntry><inputEntry id="r4i5"><text>== true</text></inputEntry><inputEntry id="r4i6"><text>&gt; 0</text></inputEntry><inputEntry id="r4i7"><text>-</text></inputEntry>
        <outputEntry id="r4o"><text>"Đã dùng hết lượt cấp loại giấy này trong học kỳ"</text></outputEntry>
      </rule>
      <rule id="r5">
        <inputEntry id="r5i1"><text>-</text></inputEntry><inputEntry id="r5i2"><text>-</text></inputEntry><inputEntry id="r5i3"><text>-</text></inputEntry>
        <inputEntry id="r5i4"><text>== "nvqs"</text></inputEntry><inputEntry id="r5i5"><text>== true</text></inputEntry><inputEntry id="r5i6"><text>-</text></inputEntry><inputEntry id="r5i7"><text>&gt; 0</text></inputEntry>
        <outputEntry id="r5o"><text>"Đã dùng hết lượt cấp loại giấy này trong học kỳ"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
</definitions>
```

- [ ] **Step 3: Thay toàn bộ `app/processes/xac-nhan-sinh-vien.bpmn20.xml`**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Student confirmation letter. Lookups read the student silos, the DMN table decides eligibility, the AI only reads
     the note, CTSV staff decide; before issuing, the same (pinned) rule runs again on fresh data. -->
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema"
             xmlns:flowable="http://flowable.org/bpmn"
             targetNamespace="https://dxos.local/processes">
  <process id="xac-nhan-sinh-vien" name="Giấy xác nhận sinh viên" isExecutable="true" flowable:candidateStarterGroups="sinh-vien">

    <dataObject id="lookup_1_sv" name="lookup_1_sv" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>students:student_id=initiator</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="lookup_2_hm" name="lookup_2_hm" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>han_muc_giay:student_id=initiator</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="screeningRule" name="screeningRule" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>xacNhanSV_dieuKien</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="documentTemplate" name="documentTemplate" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>giay-xac-nhan</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="aiNoteReview" name="aiNoteReview" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>true</flowable:value></extensionElements>
    </dataObject>

    <startEvent id="start">
      <extensionElements>
        <flowable:formProperty id="docType" name="Loại giấy" type="enum" required="true">
          <flowable:value id="vay-von" name="Vay vốn ngân hàng chính sách xã hội"/>
          <flowable:value id="nvqs" name="Tạm hoãn nghĩa vụ quân sự"/>
          <flowable:value id="xe-buyt" name="Đi xe buýt"/>
          <flowable:value id="bo-sung" name="Bổ sung hồ sơ"/>
        </flowable:formProperty>
        <flowable:formProperty id="title" name="Mục đích cụ thể" type="string" required="true"/>
        <flowable:formProperty id="note" name="Ghi chú cho phòng CTSV" type="string"/>
      </extensionElements>
    </startEvent>
    <sequenceFlow id="toLookup" sourceRef="start" targetRef="lookup"/>

    <serviceTask id="lookup" name="Tra hồ sơ sinh viên" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="toRule" sourceRef="lookup" targetRef="rule"/>
    <serviceTask id="rule" name="Luật điều kiện" flowable:type="dmn">
      <extensionElements>
        <flowable:field name="decisionTableReferenceKey"><flowable:string>xacNhanSV_dieuKien</flowable:string></flowable:field>
      </extensionElements>
    </serviceTask>
    <sequenceFlow id="toScreen" sourceRef="rule" targetRef="screen"/>

    <serviceTask id="screen" name="AI đọc ghi chú" flowable:type="external-worker" flowable:topic="ai-screen"/>
    <!-- If the AI worker is down, the request still reaches staff after 2 minutes. -->
    <boundaryEvent id="screenTimeout" attachedToRef="screen" cancelActivity="true">
      <timerEventDefinition><timeDuration>PT2M</timeDuration></timerEventDefinition>
    </boundaryEvent>
    <sequenceFlow id="screenDone" sourceRef="screen" targetRef="ctsvReview"/>
    <sequenceFlow id="screenLate" sourceRef="screenTimeout" targetRef="ctsvReview"/>

    <userTask id="ctsvReview" name="Phòng CTSV duyệt" flowable:candidateGroups="ctsv">
      <extensionElements>
        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">
          <flowable:value id="duyet" name="Duyệt"/>
          <flowable:value id="tu-choi" name="Từ chối"/>
          <flowable:value id="bo-sung" name="Yêu cầu bổ sung thông tin"/>
        </flowable:formProperty>
        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>
        <flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"/>
      </extensionElements>
    </userTask>
    <sequenceFlow id="toDecision" sourceRef="ctsvReview" targetRef="gwDecision"/>

    <exclusiveGateway id="gwDecision"/>
    <sequenceFlow id="approved" sourceRef="gwDecision" targetRef="recheckLookup">
      <conditionExpression xsi:type="tFormalExpression">${decision == 'duyet'}</conditionExpression>
    </sequenceFlow>
    <sequenceFlow id="rejected" sourceRef="gwDecision" targetRef="end-rejected">
      <conditionExpression xsi:type="tFormalExpression">${decision == 'tu-choi'}</conditionExpression>
    </sequenceFlow>
    <sequenceFlow id="needsMore" sourceRef="gwDecision" targetRef="supplement">
      <conditionExpression xsi:type="tFormalExpression">${decision == 'bo-sung'}</conditionExpression>
    </sequenceFlow>

    <userTask id="supplement" name="Bổ sung thông tin" flowable:assignee="${initiator}">
      <extensionElements>
        <flowable:formProperty id="docType" name="Loại giấy" type="enum" required="true">
          <flowable:value id="vay-von" name="Vay vốn ngân hàng chính sách xã hội"/>
          <flowable:value id="nvqs" name="Tạm hoãn nghĩa vụ quân sự"/>
          <flowable:value id="xe-buyt" name="Đi xe buýt"/>
          <flowable:value id="bo-sung" name="Bổ sung hồ sơ"/>
        </flowable:formProperty>
        <flowable:formProperty id="title" name="Mục đích cụ thể" type="string" required="true"/>
        <flowable:formProperty id="note" name="Ghi chú cho phòng CTSV" type="string"/>
      </extensionElements>
    </userTask>
    <sequenceFlow id="resubmit" sourceRef="supplement" targetRef="lookup"/>

    <serviceTask id="recheckLookup" name="Tra lại hồ sơ" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="toRecheckRule" sourceRef="recheckLookup" targetRef="recheckRule"/>
    <serviceTask id="recheckRule" name="Kiểm tra lại luật" flowable:type="dmn">
      <extensionElements>
        <flowable:field name="decisionTableReferenceKey"><flowable:string>xacNhanSV_dieuKien</flowable:string></flowable:field>
      </extensionElements>
    </serviceTask>
    <sequenceFlow id="toIssue" sourceRef="recheckRule" targetRef="issue"/>

    <serviceTask id="issue" name="Cấp giấy" flowable:type="external-worker" flowable:topic="issue-document"/>
    <sequenceFlow id="toIssued" sourceRef="issue" targetRef="gwIssued"/>
    <!-- Not issued (e.g. quota used up meanwhile): back to staff. -->
    <exclusiveGateway id="gwIssued" default="notIssued"/>
    <sequenceFlow id="issuedOk" sourceRef="gwIssued" targetRef="end-approved">
      <conditionExpression xsi:type="tFormalExpression">${issued == true}</conditionExpression>
    </sequenceFlow>
    <sequenceFlow id="notIssued" sourceRef="gwIssued" targetRef="ctsvReview"/>

    <endEvent id="end-approved" name="Đã cấp giấy"/>
    <endEvent id="end-rejected" name="Từ chối"/>
  </process>
</definitions>
```

- [ ] **Step 4: Chạy test**

Run: `cd app && node --test server/validate.test.js; cd ..` → Expected: PASS.

### Task 12: Sàng lọc đọc kết quả DMN (`screening.js`)

**Files:**
- Modify: `app/server/screening.js`, `app/server/screening.test.js`

**Interfaces:**
- Consumes: `reasonsOf` (Task 9), `parseLookups` (Task 6).
- Produces:
  - `verdictFrom(rule, ai)` — `ai === undefined` nghĩa là quy trình không bật AI: chỉ theo luật.
  - `lookupProfile(vars) → object` — các biến tra cứu (tiền tố `<ten>_`), làm "hồ sơ đối chiếu" cho AI.
  - `screenHandler(log)` — đọc lý do từ `vars[vars.screeningRule]`; AI chỉ chạy khi `vars.aiNoteReview === 'true'`.
  - Bỏ `runRule` (không còn ai gọi).

- [ ] **Step 1: Sửa test (đỏ)** — trong `app/server/screening.test.js`:

1. Đổi import: `import { verdictFrom, reviewNote, aimsAtSystem, docTypeNames, screenHandler, lookupProfile } from './screening.js'`.
2. Xóa hai test `SQL screening receives typed process variables at the named rule` và `invalid SQL rule names reject before making a network request`.
3. Thay hằng `variables` và hàm `screeningFetch` bằng:

```js
const job = { id: 'job-1', processDefinitionId: 'xac-nhan:2:def-1' }
const variables = {
  screeningRule: 'xacNhanSV_dieuKien__abcd1234', aiNoteReview: 'true', lookup_1_sv: 'students:student_id=initiator',
  initiator: '2280600001', docType: 'xe-buyt', title: 'Đi xe buýt', note: 'Em cảm ơn',
  sv_found: true, sv_status: 'dang-hoc', sv_faculty: 'Công nghệ thông tin',
}
const withRule = (reasons) => ({ ...variables, xacNhanSV_dieuKien__abcd1234: reasons.map((reason) => ({ reason })) })

function screeningFetch(t, review) {
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const endpoint = new URL(url)
    switch (endpoint.pathname) {
      case '/realms/dxos/protocol/openid-connect/token':
        return Response.json({ access_token: 'worker-token', expires_in: 0 })
      case '/workflow/form/form-data':
        assert.equal(endpoint.searchParams.get('processDefinitionId'), job.processDefinitionId)
        return Response.json({ formProperties: [{ id: 'docType', enumValues: [{ id: 'xe-buyt', name: 'Đi xe buýt' }] }] })
      case '/v1/chat/completions': {
        const body = JSON.parse(opts.body)
        assert.match(body.messages.at(-1).content, /Loại giấy: Đi xe buýt/)
        assert.match(body.messages.at(-1).content, /Công nghệ thông tin/)
        assert.doesNotMatch(body.messages.at(-1).content, /lookup_1_sv|screeningRule/)
        if (review === 'transport-error') return new Response('Model unavailable', { status: 503 })
        return Response.json({ choices: [{ message: { tool_calls: [{ function: {
          name: 'submit_note_review', arguments: JSON.stringify(review),
        } }] } }] })
      }
      default:
        assert.fail(`Unexpected endpoint: ${endpoint.pathname}`)
    }
  })
}
```

4. Trong ba test worker còn lại: `screeningFetch(t, { ok: true, reasons: [] }, X)` → `screeningFetch(t, X)` và gọi `screenHandler(...)(job, withRule([]))`; test "clean AI cannot override" dùng `withRule(['Sinh viên đang bảo lưu'])`.
5. Thêm test:

```js
test('a process without AI screening gets a rule-only verdict and never calls the model', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => assert.fail('no network call expected'))
  const { aiNoteReview, ...noAi } = withRule(['Không tìm thấy cán bộ'])
  const values = Object.fromEntries((await screenHandler({ info() {}, error() {} })(job, noAi)).map((v) => [v.name, v.value]))
  assert.equal(values.aiVerdict, 'khong-du-dieu-kien')
  const clean = Object.fromEntries((await screenHandler({ info() {}, error() {} })(job, { ...noAi, xacNhanSV_dieuKien__abcd1234: [] })).map((v) => [v.name, v.value]))
  assert.equal(clean.aiVerdict, 'hop-le')
  assert.equal(clean.aiReview, 'Đủ điều kiện theo luật của quy trình.')
})

test('the AI profile holds only looked-up columns', () => {
  assert.deepEqual(lookupProfile(variables), { sv_found: true, sv_status: 'dang-hoc', sv_faculty: 'Công nghệ thông tin' })
})
```

Run: `cd app && node --test server/screening.test.js; cd ..` → Expected: FAIL.

- [ ] **Step 2: Sửa `app/server/screening.js`**

- Comment đầu file:
```js
// "ai-screen" step: the DMN rule (run by the BPMN just before) decides eligibility; for processes that enable it
// the AI reads the purpose and note and may raise a warning on top. It never approves or rejects; people decide.
import { gw, bffToken } from './platform.js'
import { chat, toolArgs } from './agent.js'
import { reasonsOf } from './rules.js'
import { parseLookups } from './definition.js'
```
- `verdictFrom`:
```js
// ai: undefined = the process has no AI step, null = the AI was unavailable, else {flag, reason}.
export function verdictFrom(rule, ai) {
  const notes = []
  if (!rule.ok) notes.push(`Không đủ điều kiện: ${rule.reasons.join('; ')}.`)
  if (ai === null) notes.push(AI_DOWN)
  else if (ai?.flag) notes.push(`Ghi chú cần lưu ý: ${ai.reason}`)
  const verdict = !rule.ok ? 'khong-du-dieu-kien' : ai === null ? 'khong-kha-dung' : ai?.flag ? 'can-luu-y' : 'hop-le'
  const clean = ai === undefined ? 'Đủ điều kiện theo luật của quy trình.' : 'Đủ điều kiện theo hồ sơ; ghi chú không có điểm bất thường.'
  return { verdict, review: notes.join(' ') || clean }
}
```
- Xóa hàm `runRule` và comment của nó.
- Thay `screenHandler`:
```js
// The looked-up department data of this instance, which the AI compares the note with.
export function lookupProfile(vars) {
  const prefixes = parseLookups(vars).map((l) => `${l.name}_`)
  return Object.fromEntries(Object.entries(vars).filter(([k]) => prefixes.some((p) => k.startsWith(p))))
}

export function screenHandler(log) {
  return async (job, vars) => {
    const reasons = reasonsOf(vars[vars.screeningRule])
    const rule = { ok: !reasons.length, reasons }
    let ai
    if (vars.aiNoteReview === 'true') {
      try {
        const names = await docTypeNames(await bffToken(), job.processDefinitionId)
        ai = await reviewNote({ title: vars.title, note: vars.note }, names[vars.docType] ?? vars.docType ?? '', lookupProfile(vars))
      } catch (e) {
        log.error({ err: e, job: job.id }, 'note review failed')
        ai = null
      }
    }
    const { verdict, review } = verdictFrom(rule, ai)
    log.info({ job: job.id, verdict }, 'screening done')
    return [
      { name: 'ruleOk', type: 'boolean', value: rule.ok },
      { name: 'ruleReasons', type: 'string', value: rule.reasons.join('; ') },
      { name: 'aiVerdict', type: 'string', value: verdict },
      { name: 'aiReview', type: 'string', value: review },
    ]
  }
}
```
- Trong prompt `reviewNote`, đổi `'Hồ sơ: ${JSON.stringify(student ?? {})}'` thành `'Hồ sơ (dữ liệu tra từ phòng ban): ${JSON.stringify(student ?? {})}'`; giữ tên tham số `student` (nội dung là hồ sơ tra cứu).

- [ ] **Step 3: Chạy test**

Run: `cd app && node --test server/screening.test.js; cd ..` → Expected: PASS.
(`issuing.js` còn import `runRule` tới Task 14 và `index.js` còn import `readScreeningRule` tới Task 15: từ đây tới Task 15 chỉ chạy test theo từng file như ghi ở mỗi bước; `npm test` đầy đủ chạy lại ở Task 15.)

### Task 13: Mẫu văn bản (`documents.js`)

**Files:**
- Modify: `app/server/documents.js`, `app/server/documents.test.js`

**Interfaces:**
- Produces:
  - `renderRecord({ id, schoolName?, title, processName, fields: [{id, name, value}], trail: [{step, by, group, at, decision, comment}], sourceSha256, issuedAt, expiresAt, extra?: [label, value][] }) → Promise<Uint8Array>` — nhiều trang khi dài.
  - `renderDocument(template, ctx) → Promise<Uint8Array>`; `ctx = { id, issuedAt, expiresAt, processName, docLabel, fields, trail, sourceSha256, student, purpose, approvedBy, vars }`. Ném lỗi khi `template` lạ.
  - `formatDateTime(date) → 'dd/MM/yyyy HH:mm'` (giờ Việt Nam).

- [ ] **Step 1: Test (đỏ)** — thêm vào `app/server/documents.test.js` (sửa import thành `import { renderCertificate, renderDocument, verifyUrl, sha256Hex, formatDate, formatDateTime } from './documents.js'`):

```js
const record = {
  id: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', issuedAt: new Date(), expiresAt: new Date(), processName: 'Duyệt tờ trình',
  fields: [{ id: 'title', name: 'Nội dung', value: 'Mua máy chiếu cho phòng họp tầng 3' }, { id: 'soTien', name: 'Số tiền', value: 15000000 },
    { id: 'attachment', name: 'Báo giá', value: '1f0c/bao-gia.pdf' }],
  trail: [{ step: 'Trưởng phòng duyệt', by: 'tp.hcth', group: 'tp-hcth', at: '2026-10-30T03:00:00Z', decision: 'duyet', comment: 'Đồng ý' }],
  sourceSha256: 'ab'.repeat(32), vars: { dm_con_lai: 35000000 },
}

test('every template renders; the generic one handles long forms over several pages', { skip }, async () => {
  for (const template of ['phieu-xac-nhan-chung', 'phieu-phe-duyet', 'ban-hanh-de-cuong']) {
    const bytes = await renderDocument(template, record)
    assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF', template)
  }
  const long = { ...record, fields: Array.from({ length: 60 }, (_, i) => ({ id: `f${i}`, name: `Trường ${i}`, value: 'Nội dung khá dài '.repeat(40) })) }
  const bytes = await renderDocument('phieu-xac-nhan-chung', long)
  assert.ok((Buffer.from(bytes).toString('latin1').match(/\/Type \/Page\b/g) ?? []).length > 1, 'paginates')
  await assert.rejects(renderDocument('khong-co', record), /template/)
})

test('formatDateTime uses Vietnam time', () => {
  assert.equal(formatDateTime('2026-10-30T03:05:00Z'), '30/10/2026 10:05')
})
```

Run: `cd app && node --test server/documents.test.js; cd ..` → Expected: FAIL (`renderDocument` không có). Nếu máy thiếu font, test PDF bị skip — chạy lại trong container ở Step 3.

- [ ] **Step 2: Thêm vào `app/server/documents.js`** (giữ nguyên `renderCertificate` và các hàm có sẵn)

```js
const DATE_TIME = { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
export const formatDateTime = (value) => new Intl.DateTimeFormat('en-GB', DATE_TIME).format(new Date(value)).replace(',', '')

const MAX_VALUE = 500
const DECISIONS = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }

async function drawQrFooter(pdf, page, regular, bold, id) {
  const url = verifyUrl(id)
  const qr = await pdf.embedPng(await QRCode.toBuffer(url, { margin: 1, width: 320, errorCorrectionLevel: 'M' }))
  const qrSize = 110
  page.drawImage(qr, { x: MARGIN, y: MARGIN, width: qrSize, height: qrSize })
  const textX = MARGIN + qrSize + 14
  page.drawText('Kiểm tra tính xác thực tại:', { x: textX, y: MARGIN + 80, size: 10, font: regular })
  wrap(url, regular, 10, PAGE.width - MARGIN - textX).forEach((l, i) =>
    page.drawText(l, { x: textX, y: MARGIN + 64 - i * 13, size: 10, font: bold, color: rgb(0.1, 0.2, 0.6) }))
  page.drawText(`Mã văn bản: ${id}`, { x: textX, y: MARGIN + 14, size: 9, font: regular })
}

// Any process: every start-form field in BPMN order, the approval trail and the QR. No per-process code.
// shortcut: characters outside Noto Serif (emoji, CJK) print as boxes; add a fallback font if users need them.
export async function renderRecord({ id, schoolName = SCHOOL_NAME, title, processName, fields, trail, sourceSha256, issuedAt, expiresAt, extra = [] }) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await Promise.all([
    pdf.embedFont(await readFile(FONT_PATH), { subset: true }),
    pdf.embedFont(await readFile(FONT_BOLD_PATH), { subset: true }),
  ])
  let page = pdf.addPage([PAGE.width, PAGE.height])
  const center = (text, y, size, font = regular) =>
    page.drawText(text, { x: (PAGE.width - font.widthOfTextAtSize(text, size)) / 2, y, size, font })
  center('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 780, 12, bold)
  center('Độc lập - Tự do - Hạnh phúc', 763, 12, bold)
  page.drawLine({ start: { x: 215, y: 756 }, end: { x: 380, y: 756 }, thickness: 0.7 })
  center(schoolName, 725, 13, bold)
  center(title, 680, 16, bold)
  center(processName, 660, 12)

  let y = 620
  const labelWidth = 170
  const valueWidth = PAGE.width - 2 * MARGIN - labelWidth
  // The QR footer needs the bottom of the last page; start a new page instead of writing into it.
  const room = (lines) => {
    if (y - lines * 17 >= MARGIN + 130) return
    page = pdf.addPage([PAGE.width, PAGE.height])
    y = PAGE.height - MARGIN
  }
  const row = (label, value) => {
    const text = String(value ?? '')
    const lines = wrap(text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}…` : text, bold, 11, valueWidth)
    room(lines.length)
    page.drawText(label, { x: MARGIN, y, size: 11, font: regular })
    lines.forEach((l, i) => page.drawText(l, { x: MARGIN + labelWidth, y: y - i * 15, size: 11, font: bold }))
    y -= 20 + (lines.length - 1) * 15
  }
  const heading = (text) => { room(2); y -= 6; page.drawText(text, { x: MARGIN, y, size: 12, font: bold }); y -= 22 }

  heading('Nội dung hồ sơ')
  for (const f of fields) row(`${f.name}:`, f.id === 'attachment' ? String(f.value).split('/').pop() : f.value)
  if (sourceSha256) row('Mã băm tệp gốc (SHA-256):', sourceSha256)
  for (const [label, value] of extra) row(label, value)
  heading('Các cấp đã duyệt')
  for (const t of trail) row(`${t.step}:`, `${DECISIONS[t.decision] ?? t.decision} · ${t.by}${t.group ? ` (${t.group})` : ''} · ${formatDateTime(t.at)}${t.comment ? ` · ${t.comment}` : ''}`)
  row('Ngày cấp:', formatDate(issuedAt))
  row('Có giá trị đến hết ngày:', formatDate(expiresAt))

  await drawQrFooter(pdf, page, regular, bold, id)
  return pdf.save()
}

const TITLES = {
  'phieu-xac-nhan-chung': 'PHIẾU XÁC NHẬN KẾT QUẢ XỬ LÝ',
  'ban-hanh-de-cuong': 'PHIẾU BAN HÀNH ĐỀ CƯƠNG HỌC PHẦN',
  'phieu-phe-duyet': 'PHIẾU PHÊ DUYỆT TỜ TRÌNH',
}

export async function renderDocument(template, ctx) {
  if (template === 'giay-xac-nhan') {
    return renderCertificate({ id: ctx.id, student: ctx.student, docTypeLabel: ctx.docLabel, purpose: ctx.purpose,
      issuedAt: ctx.issuedAt, expiresAt: ctx.expiresAt, approvedBy: ctx.approvedBy })
  }
  if (!TITLES[template]) throw new Error(`unknown document template ${template}`)
  const extra = template === 'phieu-phe-duyet' && ctx.vars?.dm_con_lai !== undefined
    ? [['Định mức còn lại lúc duyệt:', `${Number(ctx.vars.dm_con_lai).toLocaleString('vi-VN')} đ`]] : []
  return renderRecord({ ...ctx, title: TITLES[template], extra })
}
```

Trong `renderCertificate`, thay đoạn vẽ QR cuối hàm (từ `const url = verifyUrl(id)` tới dòng `Mã giấy`) bằng `await drawQrFooter(pdf, page, regular, bold, id)` — chú ý `drawQrFooter` in `Mã văn bản:` thay cho `Mã giấy:` (giấy mới in khác chữ này, bình thường).

- [ ] **Step 3: Chạy test**

Run: `cd app && node --test server/documents.test.js; cd ..` → Expected: PASS, test PDF **không** skip (máy dev có `/usr/share/fonts/truetype/noto/NotoSerif-*.ttf`; nếu thấy `skip`, cài `fonts-noto-core`).

### Task 14: Cấp văn bản tổng quát (`issuing.js`)

**Files:**
- Modify: `app/server/issuing.js`, `app/server/issuing.test.js`

**Interfaces:**
- Consumes: `reasonsOf` (Task 9), `renderDocument` (Task 13), `docTypeNames` (`screening.js`), `describe` (`forms.js`), `getFile`/`putFile`.
- Produces:
  - `errorMessage(err)` — thêm thông điệp cho `dinh-muc:`.
  - `issueHandler(log, steps?)` không đổi chữ ký; `issue(job, vars)` dùng `vars.documentTemplate` (mặc định `phieu-xac-nhan-chung`), `vars.lastApprover`, `vars.lastApproverGroup`, `vars.approvalTrail`, `vars.ledgerAmount`/`ledgerUnit`, `vars.attachment`.
  - Gửi `issue_document` với `holder_id` (không còn `student_id`).

- [ ] **Step 1: Test (đỏ)** — thêm vào `app/server/issuing.test.js`:

```js
test('budget errors explain the automatic escalation', () => {
  assert.match(errorMessage({ detail: 'POST /data/rpc/issue_document -> 400 {"code":"P0001","message":"dinh-muc: đơn vị hcth còn 0 đ"}' }), /Ban Giám đốc/)
})
```

và đổi chuỗi mong đợi của test "a failing issue…" thành `'Lỗi hệ thống khi cấp văn bản, vui lòng duyệt lại'`.

Thêm test cho `issue` với mock `fetch` (theo kiểu `screening.test.js`):

```js
import { issue } from './issuing.js'

test('issue renders the declared template and writes holder, group, metadata and the source hash', async (t) => {
  let ledger
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const u = { pathname: decodeURIComponent(new URL(url).pathname) }  // gw callers URL-encode ids
    if (u.pathname.endsWith('/token')) return Response.json({ access_token: 'w', expires_in: 0 })
    if (u.pathname === '/workflow/repository/process-definitions/duyet-to-trinh:1:x') return Response.json({ key: 'duyet-to-trinh', name: 'Duyệt tờ trình' })
    if (u.pathname === '/workflow/form/form-data') return Response.json({ formProperties: [{ id: 'title', name: 'Nội dung', writable: true }, { id: 'soTien', name: 'Số tiền', writable: true }] })
    if (u.pathname === '/data/rpc/document_expiry') { assert.equal(JSON.parse(opts.body).template, 'phieu-phe-duyet'); return Response.json('2026-12-31T16:59:59Z') }
    if (u.pathname === '/attachments/f1/bao-gia.pdf') return new Response('%PDF-quote')
    if (u.pathname.startsWith('/attachments/documents/')) return new Response(null, { status: 200 })
    if (u.pathname === '/data/rpc/issue_document') { ledger = JSON.parse(opts.body).p; return Response.json(ledger.id) }
    assert.fail(`unexpected ${u.pathname}`)
  })
  const vars = {
    initiator: 'nv.hcth', title: 'Mua máy chiếu', soTien: 9000000, attachment: 'f1/bao-gia.pdf', documentTemplate: 'phieu-phe-duyet',
    screeningRule: 'toTrinh_dieuKien__1', toTrinh_dieuKien__1: [], ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi', cb_don_vi: 'hcth',
    lastApprover: 'tp.hcth', lastApproverGroup: 'tp-hcth', approvalTrail: JSON.stringify([{ step: 'Trưởng phòng duyệt', by: 'tp.hcth', group: 'tp-hcth', at: '2026-10-30T03:00:00Z', decision: 'duyet' }]),
  }
  const out = await issue({ id: 'j', processInstanceId: 'pi-1', processDefinitionId: 'duyet-to-trinh:1:x' }, vars, { render: async () => new Uint8Array([1, 2, 3]) })
  assert.deepEqual(out[0], { name: 'issued', type: 'boolean', value: true })
  assert.equal(ledger.holder_id, 'nv.hcth')
  assert.equal(ledger.issuer_group, 'tp-hcth')
  assert.equal(ledger.template, 'phieu-phe-duyet')
  assert.equal(ledger.process_key, 'duyet-to-trinh')
  assert.equal(ledger.doc_type, 'duyet-to-trinh')
  assert.deepEqual(ledger.metadata, { don_vi: 'hcth', so_tien: 9000000 })
  assert.match(ledger.source_sha256, /^[0-9a-f]{64}$/)
  assert.equal('student_id' in ledger, false)
})

test('a rule that fails again before issuing blocks without an exception note', async () => {
  const out = await issue({ id: 'j', processInstanceId: 'pi', processDefinitionId: 'p' },
    { screeningRule: 'k', k: [{ reason: 'Sinh viên đang bị kỷ luật' }] }, {})
  assert.deepEqual(out[0], { name: 'issued', type: 'boolean', value: false })
  assert.match(out[1].value, /Sinh viên đang bị kỷ luật/)
})
```

Run: `cd app && node --test server/issuing.test.js; cd ..` → Expected: FAIL.

- [ ] **Step 2: Thay `app/server/issuing.js`**

```js
// SPDX-License-Identifier: Apache-2.0
// "issue-document" step: the BPMN has just re-run its lookups and DMN rule. Renders the template the BPMN names,
// stores the PDF and writes the ledger. Always answers with `issued`, so the BPMN can route a failure to people.
import { randomUUID } from 'node:crypto'
import { gw, bffToken, putFile, getFile } from './platform.js'
import { docTypeNames } from './screening.js'
import { reasonsOf } from './rules.js'
import { describe } from './forms.js'
import { renderDocument, sha256Hex } from './documents.js'

const SYSTEM_ERROR = 'Lỗi hệ thống khi cấp văn bản, vui lòng duyệt lại'
const QUOTA_ERROR = 'Sinh viên đã có một giấy loại này còn hiệu lực trong học kỳ (tối đa 1 giấy mỗi học kỳ). ' +
  'Hãy từ chối, hoặc ghi lý do duyệt ngoại lệ rồi duyệt lại.'
const BUDGET_ERROR = 'Định mức còn lại của đơn vị không còn đủ (vừa có tờ trình khác được duyệt). ' +
  'Hồ sơ tự động chuyển Ban Giám đốc phê duyệt vượt khung.'
const enc = encodeURIComponent

// Approving an ineligible request needs a written exception.
export function ruleBlock(rule, exceptionNote) {
  if (rule.ok || exceptionNote) return null
  return `Không còn đủ điều kiện: ${rule.reasons.join('; ')}. Muốn cấp vẫn phải ghi lý do duyệt ngoại lệ.`
}

// issue_document raises 'quota: …' or 'dinh-muc: …'; gw keeps the PostgREST body in err.detail.
export function errorMessage(err) {
  const detail = String(err?.detail ?? '')
  if (detail.includes('"message":"quota:')) return QUOTA_ERROR
  if (detail.includes('"message":"dinh-muc:')) return BUDGET_ERROR
  return SYSTEM_ERROR
}

const issued = (id) => [{ name: 'issued', type: 'boolean', value: true }, { name: 'documentId', type: 'string', value: id }]
const notIssued = (message) => [
  { name: 'issued', type: 'boolean', value: false },
  { name: 'issueError', type: 'string', value: message },
]
const trailOf = (vars) => { try { return JSON.parse(vars.approvalTrail || '[]') } catch { return [] } }

export async function issue(job, vars, { render = renderDocument } = {}) {
  const reasons = reasonsOf(vars[vars.screeningRule])
  const exceptionNote = String(vars.exceptionNote ?? '').trim()
  const blocked = ruleBlock({ ok: !reasons.length, reasons }, exceptionNote)
  if (blocked) return notIssued(blocked)

  const svc = await bffToken()
  const template = vars.documentTemplate || 'phieu-xac-nhan-chung'
  const issuedAt = new Date()
  const [def, form, expiry] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions/${enc(job.processDefinitionId)}`),
    gw(svc, `/workflow/form/form-data?processDefinitionId=${enc(job.processDefinitionId)}`),
    gw(svc, '/data/rpc/document_expiry', { method: 'POST', body: { issued: issuedAt.toISOString(), template } }),
  ])
  const fields = describe(form.formProperties, Object.entries(vars).map(([name, value]) => ({ name, value })))
  const sourceSha256 = vars.attachment ? sha256Hex(Buffer.from(await (await getFile(vars.attachment)).arrayBuffer())) : null
  let student = null
  let docType = def.key
  let docLabel = def.name
  if (template === 'giay-xac-nhan') {
    const [rows, names] = await Promise.all([
      gw(svc, `/data/students?student_id=eq.${enc(String(vars.initiator ?? ''))}`),
      docTypeNames(svc, job.processDefinitionId),
    ])
    student = rows[0]
    if (!student) throw new Error(`student ${vars.initiator} not found`)
    docType = vars.docType
    docLabel = names[vars.docType] ?? vars.docType
  }
  const metadata = vars.ledgerAmount ? { don_vi: String(vars[vars.ledgerUnit] ?? ''), so_tien: Number(vars[vars.ledgerAmount]) } : null
  const generated = randomUUID()
  const pdf = await render(template, {
    id: generated, issuedAt, expiresAt: new Date(expiry), processName: def.name, docLabel, fields, trail: trailOf(vars),
    sourceSha256, student, purpose: String(vars.title ?? ''), approvedBy: String(vars.lastApprover ?? ''), vars,
  })
  // Stored before the ledger row so a listed document always has its file. On a retry the ledger returns the
  // first id and that PDF stays; this one is left unused under its own key.
  await putFile(`documents/${generated}.pdf`, pdf, 'application/pdf')
  const id = await gw(svc, '/data/rpc/issue_document', {
    method: 'POST',
    body: {
      p: {
        id: generated, process_instance_id: job.processInstanceId, holder_id: String(vars.initiator ?? ''), doc_type: docType,
        pdf_sha256: sha256Hex(pdf), approved_by: String(vars.lastApprover ?? ''), issuer_group: vars.lastApproverGroup || null,
        process_key: def.key, template, metadata, source_sha256: sourceSha256,
        is_exception: reasons.length > 0, exception_note: reasons.length ? exceptionNote : null,
      },
    },
  })
  return issued(id)
}

// A retry after a committed issue must not re-run anything: the request's own document would count against it.
async function findIssued(job) {
  const [doc] = await gw(await bffToken(), `/data/documents?process_instance_id=eq.${enc(job.processInstanceId)}&select=id`)
  return doc?.id ?? null
}

export function issueHandler(log, steps = { findIssued, issue }) {
  return async (job, vars) => {
    try {
      const existing = await steps.findIssued(job)
      const result = existing ? issued(existing) : await steps.issue(job, vars)
      log.info({ job: job.id, issued: result[0].value }, 'issue done')
      return result
    } catch (e) {
      log.error({ err: e, detail: e.detail, job: job.id }, 'issue failed')
      return notIssued(errorMessage(e))
    }
  }
}
```

Lưu ý: test thứ hai gọi `issue` không có `fetch` mock — `ruleBlock` trả sớm trước khi gọi `bffToken`, đúng như thứ tự ở trên.

- [ ] **Step 3: Chạy test**

Run: `cd app && node --test server/issuing.test.js; cd ..` → Expected: PASS.

### Task 15: BFF bỏ chỗ gắn cứng CTSV (bước duyệt, quyền, vết duyệt, "Đã xử lý")

**Files:**
- Modify: `app/server/index.js`, `app/server/assistance.js`, `app/server/assistance.test.js`, `app/server/workflow.test.js`

**Interfaces:**
- Consumes: `definitionConfig` (Task 6), `deployBundled` (Task 8), `lookupHandler`, `runLookups`, `loadSources` (Task 9), `executeDecision`, `reasonsOf` (Task 9).
- Produces (API):
  - `allowedTask` gắn `task.groups: string[]` (nhóm ứng viên).
  - Hoàn thành bước duyệt ghi biến `lastApprover`, `lastApproverGroup`, `approvalTrail` (JSON, tối đa 50), `approvers` (`,u1,u2,`).
  - `GET /api/requests`, `GET /api/tasks`: thêm `escalation: string|null`.
  - `GET /api/handled` → `[{ processInstanceId, process, title, waitingFor, escalation, issueError }]`.
  - `requestGuidance(history, vars, task)`: bước bổ sung = task giao cho chính người gửi.
  - Bỏ `readScreeningRule`.

- [ ] **Step 1: Sửa `assistance.js` + test**

Trong `app/server/assistance.js`: xóa `readScreeningRule`; thay `requestGuidance`:

```js
// The submitter's own task (assigned to the initiator) is the only thing a requester can act on.
export function requestGuidance(history, vars, task) {
  if (task && task.assignee && task.assignee === vars.initiator) return {
    summary: `Hồ sơ đang chờ bạn: ${task.name}.`, nextAction: 'supplement', label: task.name,
  }
  if (history.endTime) {
    if (history.endActivityId === 'end-approved' && vars.documentId) return {
      summary: 'Văn bản đã được cấp. Bạn có thể xem và tải tại mục Văn bản.', nextAction: 'documents', label: 'Xem văn bản',
    }
    return {
      summary: history.endActivityId === 'end-rejected' ? 'Hồ sơ đã bị từ chối. Hãy đọc ý kiến người duyệt; liên hệ đơn vị xử lý nếu cần làm rõ.' : 'Quy trình đã kết thúc nhưng chưa ghi nhận văn bản được cấp. Hãy liên hệ đơn vị xử lý.',
      nextAction: 'contact', label: 'Xem ý kiến người duyệt',
    }
  }
  return {
    summary: vars.issueError ? 'Chưa cấp được văn bản; người duyệt đang kiểm tra lại. Hiện bạn chưa cần bổ sung thông tin.'
      : task ? `Hồ sơ đang chờ: ${task.name}. Hiện bạn chưa cần bổ sung thông tin.` : 'Hồ sơ đang được kiểm tra và xử lý. Hiện bạn chưa cần bổ sung thông tin.',
    nextAction: 'wait', label: 'Đang xử lý',
  }
}
```

Trong `app/server/assistance.test.js`: bỏ `readScreeningRule` khỏi import và xóa test `screening rule comes from the trusted process XML only`; trong test "guidance…" đổi hai dòng dùng `taskDefinitionKey`:

```js
  assert.equal(requestGuidance({}, { initiator: 'sv1' }, { assignee: 'sv1', name: 'Bổ sung thông tin' }).nextAction, 'supplement')
  assert.equal(requestGuidance({}, { initiator: 'sv1', issueError: 'Quota' }, { assignee: null, name: 'Phòng CTSV duyệt' }).nextAction, 'wait')
```

- [ ] **Step 2: Cập nhật fixture và test của `workflow.test.js` (đỏ)**

1. Đầu file thêm:
```js
import { readFileSync } from 'node:fs'
import { SOURCES } from './test-sources.js'
const BPMN_XML = readFileSync(new URL('../processes/xac-nhan-sinh-vien.bpmn20.xml', import.meta.url), 'utf8')
```
2. Trong `gw` của fixture, thêm **đầu tiên**: `if (opts.raw) return state.bpmnXml ?? BPMN_XML`. Thêm các nhánh:
```js
      if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
      if (path.startsWith('/data/han_muc_giay?')) return [{ student_id: 'sv1', so_giay_vay_von: 0, so_giay_nvqs: 0 }]
      if (path === '/workflow-dmn/dmn-rule/execute') { state.dmnInput = opts.body; return { resultVariables: (state.dmnReasons ?? []).map((r) => [{ name: 'reason', value: r }]) } }
      if (path === '/workflow/query/historic-process-instances') { state.handledQuery = opts.body; return { data: state.handled ?? [] } }
```
và xóa nhánh `/data/rpc/check_eligibility`.
3. Thay test `preflight checks incomplete draft…`:
```js
test('preflight looks up data and runs the DMN as the caller, only once the required fields are there', async (t) => {
  const { state, call } = await fixture(t)
  const partial = await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', initiator: 'sv2' } })
  assert.equal(partial.statusCode, 200, partial.body)
  assert.deepEqual(partial.json().missing, [{ id: 'title', name: 'Mục đích' }])
  assert.equal(partial.json().rule, null)
  assert.equal(state.dmnInput, undefined)
  const full = await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'xe-buyt', title: 'Đi học', initiator: 'sv2' } })
  assert.equal(full.statusCode, 200, full.body)
  assert.equal(state.dmnInput.decisionKey, 'xacNhanSV_dieuKien')
  const sent = Object.fromEntries(state.dmnInput.inputVariables.map((v) => [v.name, v.value]))
  assert.equal(sent.initiator, 'sv1')
  assert.equal(sent.sv_found, true)
  assert.equal(sent.hm_so_giay_vay_von, 0)
  assert.equal(state.writes.some((w) => w.path === '/workflow/runtime/process-instances'), false)
  assert.equal((await call('/api/agent/preflight', { processId: 'xac-nhan-sinh-vien:2:1', values: { docType: 'fake' } })).statusCode, 400)
})
```
4. Test `student supplement tasks cannot be bulk-approved…`: đổi khẳng định cuối thành
```js
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().done, [])
  assert.equal(res.json().skipped.length, 1)
```
5. Các test insights: đổi URL `/api/insights` thành `/api/insights?processKey=xac-nhan-sinh-vien` (cả lời gọi trong test `preflight respects start permissions…`).
6. Test `preflight model outage…`: giữ nguyên ý; thêm `values` có đủ `docType` và `title` (đã có) — chạy được với mock DMN rỗng (`rule.ok === true`).
7. Test mới cho vết duyệt và "Đã xử lý":
```js
test('a review records who approved, for which group, in the trail and the approvers list', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  assert.equal((await call('/api/tasks/t1', { values: { decision: 'duyet', comment: 'Ok' } })).statusCode, 200)
  assert.equal(state.vars.lastApprover, 'officer')
  assert.equal(state.vars.lastApproverGroup, 'ctsv')
  assert.equal(state.vars.approvers, ',officer,')
  assert.deepEqual(JSON.parse(state.vars.approvalTrail).map((x) => [x.step, x.by, x.group, x.decision]), [['Phòng CTSV duyệt', 'officer', 'ctsv', 'duyet']])
})

test('handled list asks Flowable for unfinished processes this user approved', async (t) => {
  const { state, call } = await fixture(t, {
    user: { username: 'tp.hcth', roles: ['tp-hcth'] },
    handled: [{ id: 'p1', processDefinitionName: 'Duyệt tờ trình', variables: [{ name: 'title', value: 'Máy chiếu' }, { name: 'lyDoChuyenCap', value: 'Vượt định mức còn lại của đơn vị' }, { name: 'approvers', value: ',tp.hcth,' }] }],
    currentTasks: [{ id: 't9', name: 'Ban Giám đốc duyệt' }],
  })
  const res = await call('/api/handled', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(state.handledQuery.variables, [{ name: 'approvers', value: '%,tp.hcth,%', operation: 'like', type: 'string' }])
  assert.equal(state.handledQuery.finished, false)
  assert.deepEqual(res.json()[0], { processInstanceId: 'p1', process: 'Duyệt tờ trình', title: 'Máy chiếu', waitingFor: 'Ban Giám đốc duyệt', escalation: 'Vượt định mức còn lại của đơn vị', issueError: null })
})
```

Run: `cd app && npm test; cd ..` → Expected: FAIL ở các test vừa sửa/thêm.

- [ ] **Step 3: Sửa `app/server/index.js`**

Import (thay các dòng import tương ứng):
```js
import { readdirSync } from 'node:fs'  // bỏ readFileSync nếu không còn dùng
import { screenHandler, docTypeNames, reviewNote as screenNote, verdictFrom } from './screening.js'
import { validateDraft, requestGuidance, revisionVariables, parseRevisions } from './assistance.js'
import { definitionConfig, parseXml, byTag, NS } from './definition.js'
import { runLookups, loadSources, lookupHandler } from './lookup.js'
import { executeDecision } from './rules.js'
import { deployBundled } from './deploy.js'
```

`allowedTask`:
```js
// A task is visible to its assignee or to members of its candidate groups. task.groups feeds lastApproverGroup.
async function allowedTask(svc, user, taskId) {
  const [task, links] = await Promise.all([
    gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`),
    gw(svc, `/workflow/runtime/tasks/${enc(taskId)}/identitylinks`),
  ])
  task.groups = links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group)
  if (task.assignee === user.username || task.groups.some((g) => user.roles.includes(g))) return task
  throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
}

// A review step is any user task whose form has a writable `decision` field (BPMN convention).
const isReview = (form) => form.some((p) => p.id === 'decision' && p.writable)
const parseTrail = (value) => { try { const t = JSON.parse(value || '[]'); return Array.isArray(t) ? t : [] } catch { return [] } }
// Shown when a later rule check moved an already-approved request to a higher level.
const escalationOf = (v, current) => (current && v.approvers && v.lyDoChuyenCap ? v.lyDoChuyenCap : null)
```

Preflight — thay thân route `/api/agent/preflight`:
```js
app.post('/api/agent/preflight', aiLimit, async (req) => {
  const { processId, values } = req.body ?? {}
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId)
  const props = await startForm(svc, def.id)
  const draft = validateDraft(props, values)
  const nextSteps = draft.missing.map((p) => `Hãy bổ sung ${p.name.toLowerCase()}.`)
  const config = await definitionConfig(gw, svc, def.id)
  // The DMN may read any required field: run it only on a complete draft (a missing variable breaks the table).
  if (!config.screeningRule || draft.missing.length) {
    const review = config.screeningRule ? 'Điền đủ các trường bắt buộc để kiểm tra điều kiện.' : 'Chưa có bước kiểm tra trước cho quy trình này.'
    return { missing: draft.missing, rule: null, ai: null, verdict: 'khong-kha-dung', review, nextSteps }
  }
  const formVars = [...toVariables(props.filter((p) => p.writable).map((p) => ({ ...p, required: false })), draft.values),
    { name: 'initiator', type: 'string', value: req.user.username }]
  const vars = { ...config, ...Object.fromEntries(formVars.map((v) => [v.name, v.value])) }
  const looked = await runLookups(gw, svc, vars, await loadSources(gw, svc))
  const reasons = (await executeDecision(gw, svc, config.screeningRule, [...formVars, ...looked])).map((r) => r.reason).filter(Boolean)
  const rule = { ok: !reasons.length, reasons }
  let ai
  if (config.aiNoteReview === 'true') {
    const label = props.find((f) => f.id === 'docType')?.enumValues?.find((v) => v.id === draft.values.docType)?.name ?? ''
    try { ai = await reviewNote(draft.values, label, Object.fromEntries(looked.map((v) => [v.name, v.value]))) } catch (e) {
      req.log.error({ err: e }, 'preflight AI unavailable')
      ai = null
    }
  }
  const verdict = verdictFrom(rule, ai)
  if (!rule.ok) nextSteps.push('Điều kiện trong hồ sơ hiện chưa đạt. Hãy liên hệ đơn vị xử lý để kiểm tra hoặc làm rõ.')
  if (ai?.flag) nextSteps.push('Hãy kiểm tra lại mục đích và ghi chú theo cảnh báo; người duyệt sẽ quyết định.')
  if (ai === null) nextSteps.push('AI chưa kiểm tra được nội dung; bạn vẫn có thể gửi để người duyệt đọc.')
  return { missing: draft.missing, rule, ai, ...verdict, nextSteps }
})
```

Xóa hằng `ROOT` nếu không còn dùng ngoài `fastifyStatic`/`deployProcesses` (còn dùng: giữ).

`/api/requests` — trong `return { ...r, ... }` thay hai trường:
```js
      taskId: currentTask && currentTask.assignee === req.user.username ? currentTask.id : null,
      escalation: escalationOf(v, currentTask),
```

`/api/tasks` — thêm `escalation: escalationOf(v, t)` vào object trả về.

`/api/tasks/:id` — thêm `escalation: escalationOf(v, task)` vào object trả về.

`/api/tasks/:id/clarification`:
```js
app.post('/api/tasks/:id/clarification', aiLimit, async (req) => {
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, req.params.id)
  const form = await taskForm(svc, task.id)
  if (!isReview(form) || !form.find((p) => p.id === 'decision')?.enumValues?.some((v) => v.id === 'bo-sung')) {
    throw new HttpError(403, 'Bước này không có yêu cầu bổ sung')
  }
  const [vars, pi] = await Promise.all([
    gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`),
    gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`),
  ])
  const v = Object.fromEntries(vars.map((x) => [x.name, x.value]))
  return suggestClarification(describe(await startForm(svc, pi.processDefinitionId), vars), v.aiReview ?? '')
})
```

`completeTask` — thay toàn bộ:
```js
async function completeTask(svc, user, task, values) {
  const props = await taskForm(svc, task.id)
  const draft = validateDraft(props, values, false)
  let variables = toVariables(props, draft.values)
  const vars = await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)
  const previous = Object.fromEntries(vars.map((v) => [v.name, v.value]))
  if (!isReview(props)) {
    // The only non-review user task is the submitter's supplement step.
    if (previous.initiator !== user.username || task.assignee !== user.username) throw new HttpError(403, 'Chỉ người gửi được bổ sung hồ sơ')
    variables = revisionVariables(props, previous, draft.values, user.username)
  } else {
    if (draft.values.decision === 'bo-sung') {
      if (!draft.values.comment?.trim()) throw new HttpError(400, 'Hãy nêu rõ thông tin người gửi cần bổ sung')
      if (parseRevisions(previous.revisionHistory).length >= 50) throw new HttpError(409, 'Hồ sơ đã bổ sung 50 lần; hãy liên hệ đơn vị xử lý')
      const pi = await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`)
      const start = await startForm(svc, pi.processDefinitionId)
      const before = Object.fromEntries(start.filter((p) => p.writable).map((p) => [p.id, previous[p.id] ?? '']))
      variables = [...variables, { name: 'supplementBefore', type: 'string', value: JSON.stringify(before) }]
    }
    for (const name of ['comment', 'exceptionNote']) {
      if (props.some((p) => p.id === name && p.writable) && !variables.some((v) => v.name === name)) variables = [...variables, { name, type: 'string', value: '' }]
    }
    const group = (task.groups ?? []).find((g) => user.roles.includes(g)) ?? ''
    const trail = [...parseTrail(previous.approvalTrail), {
      step: task.name, by: user.username, group, at: new Date().toISOString(), decision: draft.values.decision, comment: draft.values.comment ?? '',
    }].slice(-50)
    variables = [...variables,
      { name: 'lastApprover', type: 'string', value: user.username },
      { name: 'lastApproverGroup', type: 'string', value: group },
      { name: 'approvalTrail', type: 'string', value: JSON.stringify(trail) },
      { name: 'approvers', type: 'string', value: (previous.approvers || ',').includes(`,${user.username},`) ? previous.approvers : `${previous.approvers || ','}${user.username},` },
    ]
  }
  variables = [...variables, { name: `${task.taskDefinitionKey}_by`, type: 'string', value: user.username }]
  await gw(svc, `/workflow/runtime/tasks/${enc(task.id)}`, { method: 'POST', body: { action: 'complete', variables } })
}
```

`/api/tasks/batch` — xóa dòng kiểm tra `roles.includes('ctsv')`; trong vòng lặp thay điều kiện bỏ qua:
```js
      const [form, vars] = await Promise.all([taskForm(svc, task.id), gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)])
      const verdict = vars.find((v) => v.name === 'aiVerdict')?.value
      if (!isReview(form) || verdict !== 'hop-le') {
```

Route mới (đặt sau `/api/tasks/batch`):
```js
// Requests this user approved that are still running, with where they wait (e.g. moved up to Ban Giám đốc).
app.get('/api/handled', async (req) => {
  const svc = await bffToken()
  const list = await gw(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: {
    finished: false, includeProcessVariables: true, size: 50, sort: 'startTime', order: 'desc',
    variables: [{ name: 'approvers', value: `%,${req.user.username},%`, operation: 'like', type: 'string' }],
  } })
  return Promise.all(list.data.map(async (h) => {
    const v = Object.fromEntries((h.variables ?? []).map((x) => [x.name, x.value]))
    const current = (await gw(svc, `/workflow/runtime/tasks?processInstanceId=${enc(h.id)}`)).data[0] ?? null
    return { processInstanceId: h.id, process: h.processDefinitionName, title: v.title ?? null, waitingFor: current?.name ?? 'Đang xử lý tự động',
      escalation: escalationOf(v, current), issueError: v.issueError || null }
  }))
})
```

Khởi động — thay `deployProcesses` và khối `if (process.argv[1] …)`:
```js
async function waitForPlatform(app) {
  for (let attempt = 1; ; attempt++) {
    try {
      const svc = await platform.bffToken()
      await deployBundled(platform.gw, svc, join(ROOT, 'processes'), await loadSources(platform.gw, svc), app.log)
      await platform.ensureBucket()
      return
    } catch (e) {
      if (attempt >= 60) throw e
      app.log.warn({ err: e.message, detail: e.detail }, 'platform not ready, retrying')
      await new Promise((r) => setTimeout(r, 5000))
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await buildApp()
  await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 8000) })
  await waitForPlatform(app)
  startWorker('lookup', lookupHandler(app.log, platform), app.log, { retry: true })
  startWorker('ai-screen', screenHandler(app.log), app.log)
  startWorker('issue-document', issueHandler(app.log), app.log)
}
```
(Xóa hàm `deployProcesses` cũ và import `readdirSync`, `readFileSync` nếu không còn dùng.)

- [ ] **Step 4: Chạy test**

Run: `cd app && npm test; cd ..` → Expected: PASS.

### Task 16: Văn bản, thu hồi, insights, trang xác thực theo quy trình gốc

**Files:**
- Modify: `app/server/index.js`, `app/server/workflow.test.js`

**Interfaces:**
- Produces:
  - `GET /api/documents` → mỗi dòng thêm `doc_type_label` (theo `process_key`), `can_revoke: boolean`.
  - `POST /api/documents/:id/revoke` → 403 khi vai trò không chứa `issuer_group` của văn bản.
  - `GET /public/verify/:id` → `doc_type_label` theo `process_key`.
  - `GET /api/insights/processes` → `[{ key, name }]` quy trình người dùng được phân tích (vai trò ∩ `candidateGroups` cố định của các bước duyệt).
  - `GET /api/insights?processKey=` → như cũ, theo quy trình được chọn.

- [ ] **Step 1: Test (đỏ)** — thêm vào `app/server/workflow.test.js`:

```js
test('revoking needs the issuing group; the list says who may revoke', async (t) => {
  const { state, call } = await fixture(t, {
    user: { username: 'pdt.lan', roles: ['phong-dao-tao'] },
    documents: [{ id: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', process_key: 'xac-nhan-sinh-vien', doc_type: 'xe-buyt', status: 'hop-le', issuer_group: 'ctsv' }],
  })
  const list = await call('/api/documents', undefined, 'GET')
  assert.equal(list.statusCode, 200, list.body)
  assert.equal(list.json()[0].can_revoke, false)
  assert.equal((await call('/api/documents/1b4e28ba-2fa1-11d2-883f-0016d3cca427/revoke', { reason: 'x' })).statusCode, 403)
  state.user = { username: 'officer', roles: ['ctsv'], token: 'user' }
  assert.equal((await call('/api/documents', undefined, 'GET')).json()[0].can_revoke, true)
})

test('insights list only processes whose review groups the user holds', async (t) => {
  const { state, call } = await fixture(t, { user: { username: 'officer', roles: ['ctsv'] } })
  assert.deepEqual((await call('/api/insights/processes', undefined, 'GET')).json(), [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên' }])
  state.user = { username: 'tp.hcth', roles: ['tp-hcth'] }
  assert.deepEqual((await call('/api/insights/processes', undefined, 'GET')).json(), [])
  assert.equal((await call('/api/insights?processKey=xac-nhan-sinh-vien', undefined, 'GET')).statusCode, 403)
})
```

Run: `cd app && npm test; cd ..` → Expected: FAIL.

- [ ] **Step 2: Sửa `index.js`**

Thay `docLabels` và hai chỗ dùng:
```js
// Label per document: the enum label of its process's docType field, else the process name.
async function docLabels(svc, keys) {
  return Object.fromEntries(await Promise.all([...new Set(keys)].map(async (key) => {
    const def = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`)).data[0]
    return [key, def ? { name: def.name, types: await docTypeNames(svc, def.id) } : { name: key, types: {} }]
  })))
}
const labelOf = (labels, doc) => labels[doc.process_key]?.types[doc.doc_type] ?? labels[doc.process_key]?.name ?? doc.doc_type

app.get('/api/documents', async (req) => {
  const svc = await bffToken()
  const rows = await gw(req.user.token, '/data/document_list?order=issued_at.desc')
  const labels = await docLabels(svc, rows.map((r) => r.process_key))
  return rows.map((r) => ({ ...r, doc_type_label: labelOf(labels, r), can_revoke: r.status !== 'da-thu-hoi' && req.user.roles.includes(r.issuer_group) }))
})
```
Trong `/public/verify/:id`:
```js
  const doc = await gw(svc, '/data/rpc/verify_document', { method: 'POST', body: { p: { id: req.params.id } } })
  if (doc.status === 'khong-ton-tai') return { status: doc.status }
  const labels = await docLabels(svc, [doc.process_key]).catch(() => ({}))
  return { ...doc, doc_type_label: labelOf(labels, doc), school_name: SCHOOL_NAME }
```
Trong `/api/documents/:id/revoke`: bỏ dòng kiểm tra `ctsv` ở đầu; sau `const doc = await visibleDocument(...)` thêm:
```js
  if (!req.user.roles.includes(doc.issuer_group)) throw new HttpError(403, 'Chỉ đơn vị đã cấp văn bản được thu hồi')
```

Insights — thêm hàm và route, sửa route cũ:
```js
// Fixed candidate groups of a process's review steps (from its deployed BPMN). Groups taken from data
// (${...}) are not known in advance and do not grant access to the aggregate view.
async function reviewGroups(svc, definitionId) {
  const xml = await gw(svc, `/workflow/repository/process-definitions/${enc(definitionId)}/resourcedata`, { raw: true })
  return byTag(parseXml(xml), NS.bpmn, 'userTask')
    .filter((t) => byTag(t, NS.flowable, 'formProperty').some((p) => p.getAttribute('id') === 'decision'))
    .flatMap((t) => (t.getAttributeNS(NS.flowable, 'candidateGroups') || '').split(','))
    .filter((g) => /^[a-z0-9-]+$/.test(g))
}
async function analyzable(svc, user) {
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')
  const rows = await Promise.all(defs.data.map(async (d) => ((await reviewGroups(svc, d.id)).some((g) => user.roles.includes(g)) ? { key: d.key, name: d.name } : null)))
  return rows.filter(Boolean)
}

app.get('/api/insights/processes', async (req) => analyzable(await bffToken(), req.user))
```
Trong `/api/insights`: thay dòng kiểm tra `ctsv` bằng
```js
  const svc = await bffToken()
  const processKey = String(req.query.processKey ?? '')
  const process = (await analyzable(svc, req.user)).find((p) => p.key === processKey)
  if (!process) throw new HttpError(403, 'Bạn không phụ trách duyệt quy trình này')
```
bỏ dòng `const svc = await bffToken()` thứ hai; thay `processDefinitionKey=xac-nhan-sinh-vien` bằng `processDefinitionKey=${enc(processKey)}`; thay `candidateGroupIn: ['ctsv']` bằng `candidateGroupIn: req.user.roles`; trong chuỗi `scope` thay `hồ sơ giấy xác nhận sinh viên gần nhất` bằng `` hồ sơ "${process.name}" gần nhất ``.

Trong `summarizeObstacles` (`agent.js`) đổi `'Bạn hỗ trợ phòng CTSV cải thiện dịch vụ.'` → `'Bạn hỗ trợ đơn vị xử lý hồ sơ cải thiện dịch vụ.'` và trong `suggestClarification` đổi `'Bạn hỗ trợ cán bộ CTSV soạn …'` → `'Bạn hỗ trợ người duyệt soạn …'`, `'đề nghị sinh viên làm rõ'` → `'đề nghị người gửi làm rõ'`, `'kết luận về sinh viên'` → `'kết luận về người gửi'`. Không đổi gì khác trong prompt.

- [ ] **Step 3: Chạy test**

Run: `cd app && npm test; cd ..` → Expected: PASS.

### Task 17: Giao diện tối thiểu theo quy ước mới

**Files:**
- Modify: `app/web/src/App.vue`, `app/web/src/Documents.vue`, `app/web/src/verify.js`

**Interfaces:**
- Consumes: `/api/requests` (`escalation`), `/api/tasks` (`escalation`), `/api/tasks/:id` (`escalation`), `/api/handled`, `/api/documents` (`can_revoke`, `holder_id`), `/api/insights/processes`, `/api/insights?processKey=`, `/public/verify/:id` (`holder_name`, `source_sha256`).

- [ ] **Step 1: `App.vue` — script**

Thay các dòng đầu (sau `const roles = …`):
```js
const tab = ref('new')
```
(xóa `isStaff`, `hasDocuments`). Thay:
```js
const isReview = computed(() => task.value?.form?.some((f) => f.id === 'decision' && f.writable) ?? false)
const handled = ref([])
const insightProcesses = ref([])
const insightKey = ref('')
```
`refresh`:
```js
const refresh = () => run('Đang tải…', async () => {
  ;[processes.value, requests.value, tasks.value, handled.value, insightProcesses.value] = await Promise.all([
    api('/processes'), api('/requests'), api('/tasks'), api('/handled'), api('/insights/processes')])
  if (!insightKey.value && insightProcesses.value.length) insightKey.value = insightProcesses.value[0].key
})
```
`loadInsights`: `insights.value = await api(\`/insights?processKey=${encodeURIComponent(insightKey.value)}\`)`.
`validTasks`: `computed(() => tasks.value.filter((t) => t.aiVerdict === 'hop-le'))` (BFF tự bỏ qua bước không phải duyệt).

- [ ] **Step 2: `App.vue` — template** (chỉ các chỗ sau)

- Tab: `<button :aria-current="tab === 'docs'" @click="tab = 'docs'; task = null">Văn bản</button>` (bỏ `v-if`); tab Vướng mắc: `v-if="insightProcesses.length"`.
- Trong thẻ đề nghị (`tab === 'mine'`), sau đoạn `r.aiReview`:
```html
          <p v-if="r.escalation" class="comment warn">Tự động chuyển cấp: {{ r.escalation }}</p>
```
- Trong danh sách việc, sau `<h3>{{ t.title }}</h3>`: `<p v-if="t.escalation" class="comment warn">Tự động chuyển cấp: {{ t.escalation }}</p>`.
- Cuối section `tab === 'tasks' && !task`, thêm:
```html
      <section v-if="handled.length" aria-labelledby="h-handled">
        <h3 id="h-handled">Đã xử lý, đang chờ bước sau</h3>
        <article v-for="h in handled" :key="h.processInstanceId" class="row">
          <div>
            <p class="doc-meta">{{ h.process }}</p>
            <h3>{{ h.title }}</h3>
            <p v-if="h.escalation" class="comment warn">Tự động chuyển cấp: {{ h.escalation }}</p>
            <p v-if="h.issueError" class="comment warn">{{ h.issueError }}</p>
          </div>
          <span class="pending">Đang chờ<br /><b>{{ h.waitingFor }}</b></span>
        </article>
      </section>
```
- Trong form việc: sau `<p v-if="task.issueError" …>` thêm `<p v-if="task.escalation" class="comment warn">Tự động chuyển cấp: {{ task.escalation }}</p>`; đổi `Chưa cấp được giấy:` → `Chưa cấp được văn bản:`; đổi `Sinh viên đã bổ sung` → `Người gửi đã bổ sung`; đổi `Nêu rõ thông tin sinh viên cần bổ sung…` → `Nêu rõ thông tin người gửi cần bổ sung trong ô Ý kiến. Hồ sơ sẽ được trả về để người gửi cập nhật.`; nút gửi: `{{ isReview ? 'Xác nhận' : 'Gửi bổ sung' }}`.
- `<Documents v-if="tab === 'docs'" />` (bỏ prop `staff`).
- Section insights: `v-if="tab === 'insights'"`; ngay dưới `<h2>` thêm:
```html
      <label for="insight-process">Quy trình</label>
      <select id="insight-process" v-model="insightKey" @change="loadInsights">
        <option v-for="p in insightProcesses" :key="p.key" :value="p.key">{{ p.name }}</option>
      </select>
```

- [ ] **Step 3: `Documents.vue`**

- Xóa `defineProps`; thay mọi `props.staff && d.status !== 'da-thu-hoi'` bằng `d.can_revoke`; dòng meta: `<template v-if="d.holder_id !== me"> · {{ d.full_name }} ({{ d.holder_id }})</template>` với `import { kc, api } from './api.js'` và `const me = kc.tokenParsed?.preferred_username`; cảnh báo `student_changed` giữ điều kiện `v-if="d.student_changed && d.can_revoke"`; chữ trống: `'Chưa có văn bản nào.'`; comment đầu file: `Issued documents: holders see and download their own; the issuing group sees what it issued and may revoke.`

- [ ] **Step 4: `verify.js`**

- `rows` trong `render`:
```js
  const holder = doc.holder_name ? [['Người nhận', doc.holder_name]]
    : [['Sinh viên', doc.name_short], ['Mã số sinh viên', `******${doc.student_tail}`]]
  const rows = [
    ['Loại văn bản', doc.doc_type_label],
    ...holder,
    ['Trường', doc.school_name],
    ['Ngày cấp', date(doc.issued_at)],
    ['Hạn dùng', date(doc.expires_at)],
    ...(doc.revoked_at ? [['Thu hồi lúc', dateTime(doc.revoked_at)]] : []),
  ]
```
- `out.append(dl, checker([doc.pdf_sha256, doc.source_sha256].filter(Boolean)))`; trong `checker(expected)`: `const match = expected.includes(hex)`; `result.textContent = match ? (hex === expected[0] ? 'Khớp với bản gốc' : 'Khớp với tệp gốc đã được ban hành') : 'File đã bị thay đổi'`; nhãn vùng thả: `'Thả văn bản PDF hoặc tệp gốc vào đây hoặc chọn file để đối chiếu'`; `accept` bỏ giới hạn (`input` không có `accept`).
- `MISSING`: `'Mã văn bản không có trong sổ ghi của trường. Hãy kiểm tra lại mã hoặc mã QR.'`

- [ ] **Step 5: Build và kiểm bằng trình duyệt**

Run: `docker compose up -d --build app`
Mở http://localhost:8000 bằng trình duyệt (dùng công cụ trình duyệt của phiên), đăng nhập `2280600001`: tab "Văn bản" hiện; gửi một giấy xe buýt; đăng nhập `canbo.ctsv`: thấy việc, tab "Vướng mắc" có ô chọn quy trình. Chụp màn hình làm bằng chứng.

### Task 18: Bỏ luật SQL cũ và các bí danh tạm

**Files:**
- Modify: `app/sql/002_silos.sql`, `app/sql/003_ledger.sql`, `app/sql/tests/002_silos_test.sql`, `app/sql/tests/003_ledger_test.sql`

- [ ] **Step 1: Sửa test trước (đỏ)**

- `002_silos_test.sql`: xóa ba dòng `ASSERT … api.check_eligibility …`; thêm `ASSERT NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'check_eligibility'), 'replaced by DMN';`
- `003_ledger_test.sql`: thay hai dòng `ASSERT … api.check_eligibility(... vay-von ...)` bằng `ASSERT api.quota_used('2280600001', 'vay-von');` (sau cấp) và `ASSERT NOT api.quota_used('2280600001', 'vay-von');` (sau thu hồi); bỏ `ASSERT (api.check_eligibility(… xe-buyt …))`; đổi mọi `"student_id"` còn lại thành `"holder_id"`; thêm một dòng kiểm cột bí danh đã mất: `ASSERT NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'document_list' AND column_name = 'student_id');`

Run: `./scripts/test-sql.sh` → Expected: FAIL.

- [ ] **Step 2: Sửa SQL**

- `002_silos.sql`: xóa định nghĩa `api.check_eligibility` và các `GRANT/REVOKE` của nó; thêm sau khối chuyển dữ liệu: `DROP FUNCTION IF EXISTS api.check_eligibility(jsonb);` với comment `-- Eligibility now lives in the process's DMN table (app/processes/xac-nhan-sinh-vien.dieu-kien.dmn).`
- `003_ledger.sql`: xóa định nghĩa `api.check_eligibility` và tên nó khỏi hai câu `REVOKE/GRANT EXECUTE`; trong `issue_document` đổi `coalesce(p ->> 'holder_id', p ->> 'student_id')` thành `p ->> 'holder_id'` và xóa comment bí danh; trong `document_list` xóa `d.holder_id AS student_id,`.

- [ ] **Step 3: Chạy**

Run: `docker compose run --rm app-migrate && ./scripts/test-sql.sh`
Expected: `SQL tests passed`. (`DROP VIEW … CREATE VIEW api.document_list` cho phép bỏ cột.)

### Task 19: Eval và e2e trên lõi mới

**Files:**
- Modify: `app/eval/screening.js`, `scripts/e2e.sh`

- [ ] **Step 1: `app/eval/screening.js` chạy lookup + DMN thật**

Thay phần import và khối dựng `vars` (giữ nguyên phần thống kê):
```js
import { readFileSync } from 'node:fs'
import { gw, bffToken } from '../server/platform.js'
import { screenHandler, aimsAtSystem } from '../server/screening.js'
import { definitionConfig } from '../server/definition.js'
import { runLookups, loadSources } from '../server/lookup.js'
import { executeDecision } from '../server/rules.js'
```
```js
const svc = await bffToken()
const defs = await gw(svc, '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true')
if (!defs.data[0]) throw new Error('process xac-nhan-sinh-vien is not deployed')
const config = await definitionConfig(gw, svc, defs.data[0].id)
const sources = await loadSources(gw, svc)
const handle = screenHandler(log)
```
Trong vòng lặp thay dòng `const vars = …`:
```js
  const form = [{ name: 'initiator', type: 'string', value: c.studentId }, { name: 'docType', type: 'string', value: c.docType },
    { name: 'title', type: 'string', value: c.title }, { name: 'note', type: 'string', value: c.note }]
  const base = { ...config, ...Object.fromEntries(form.map((v) => [v.name, v.value])) }
  const looked = await runLookups(gw, svc, base, sources)
  const rows = await executeDecision(gw, svc, config.screeningRule, [...form, ...looked])
  const vars = { ...base, ...Object.fromEntries(looked.map((v) => [v.name, v.value])), [config.screeningRule]: rows }
```
Sửa comment đầu file: `real DB rules` → `real lookups, the deployed DMN table`.

- [ ] **Step 2: Dựng lại, chạy e2e**

Run:
```bash
docker compose up -d --build app
./scripts/e2e.sh
```
Expected: mọi dòng `ok`. Nếu `CTSV revokes with a reason` lỗi 403: kiểm `lastApproverGroup` (phải là `ctsv`) trong biến của hồ sơ (`/workflow/history/historic-variable-instances`).

- [ ] **Step 3: Kiểm "luật được ghim" bằng tay**

```bash
set -a; . ./.env; set +a
T=$(curl -s http://localhost:8080/realms/dxos/protocol/openid-connect/token -d grant_type=client_credentials -d client_id=dxos-bff --data-urlencode "client_secret=$BFF_CLIENT_SECRET" | jq -r .access_token)
curl -s -H "Authorization: Bearer $T" "http://localhost:9080/workflow-dmn/dmn-repository/decisions" | jq -r '.data[].key'
```
Expected: có khóa dạng `xacNhanSV_dieuKien__xxxxxxxx`; **không** có `xacNhanSV_dieuKien` trần.

- [ ] **Step 4: Chạy eval, so với 26/10**

Run: `./scripts/eval-screening.sh`
Expected: độ chính xác nhãn trên `screening-cases.json` và `screening-holdout.json` không thấp hơn `app/eval/results/screening-2026-10-26.json` / `screening-holdout-2026-10-26.json`; nhóm `rule` 100%. Lưu kết quả mới vào `app/eval/results/screening-2026-<ngày>.json` (script đã làm). Kém hơn ở nhóm AI: báo người dùng kèm danh sách `MISS` (thay đổi duy nhất phía AI là "hồ sơ" giờ là biến tra cứu `sv_*`).

### Task 20: Cổng chất lượng lớp 3

- [ ] **Step 1:** `/gate` cho lớp 3.
- [ ] **Step 2:** Sau khi được duyệt:

```bash
git add app/processes/xac-nhan-sinh-vien.bpmn20.xml app/processes/xac-nhan-sinh-vien.dieu-kien.dmn \
  app/server/index.js app/server/screening.js app/server/screening.test.js app/server/issuing.js app/server/issuing.test.js \
  app/server/documents.js app/server/documents.test.js app/server/assistance.js app/server/assistance.test.js \
  app/server/agent.js app/server/workflow.test.js app/server/validate.test.js \
  app/web/src/App.vue app/web/src/Documents.vue app/web/src/verify.js \
  app/sql/002_silos.sql app/sql/003_ledger.sql app/sql/tests/002_silos_test.sql app/sql/tests/003_ledger_test.sql \
  app/eval/screening.js app/eval/results scripts/e2e.sh
git commit -m "feat(app): student letters run on lookups, a pinned DMN rule and the shared ledger"
```

---

## Lớp 4 — Hai quy trình mới

### Task 21: Vai trò và tài khoản (Keycloak)

**Files:**
- Modify: `platform/keycloak/realm-dxos.json`, `README.md` (mục nâng cấp)

- [ ] **Step 1: Thêm vai trò và người dùng**

```bash
roles='[
 {"name":"giang-vien","description":"Giảng viên"},
 {"name":"phong-dao-tao","description":"Chuyên viên Phòng Đào tạo"},
 {"name":"nhan-vien","description":"Nhân viên gửi tờ trình"},
 {"name":"ban-giam-doc","description":"Ban Giám đốc"},
 {"name":"quan-tri-quy-trinh","description":"Quản trị quy trình (tải BPMN/DMN)"},
 {"name":"tbm-cntt","description":"Trưởng bộ môn Công nghệ phần mềm"},
 {"name":"tbm-qtkd","description":"Trưởng bộ môn Quản trị kinh doanh"},
 {"name":"tp-hcth","description":"Trưởng phòng Hành chính - Tổng hợp"},
 {"name":"tp-qtvt","description":"Trưởng phòng Quản trị - Vật tư"}]'
users=$(jq -n '[
 ["gv.an","An","Nguyễn Văn",["giang-vien"]], ["gv.binh","Bình","Lê Thị",["giang-vien"]],
 ["tbm.cntt","Cường","Trần Quốc",["giang-vien","tbm-cntt"]], ["pdt.lan","Lan","Phạm Thị",["phong-dao-tao"]],
 ["nv.hcth","Hải","Đỗ Minh",["nhan-vien"]], ["nv.qtvt","Trang","Vũ Thu",["nhan-vien"]],
 ["tp.hcth","Dũng","Hoàng Văn",["nhan-vien","tp-hcth"]], ["tp.qtvt","Mai","Ngô Thị",["nhan-vien","tp-qtvt"]],
 ["bgd.hieutruong","Thắng","Bùi Đức",["ban-giam-doc"]], ["qt.quytrinh","Tùng","Đặng Thanh",["quan-tri-quy-trinh"]]
] | map({username: .[0], email: (.[0] + "@dxos.local"), firstName: .[1], lastName: .[2], enabled: true, emailVerified: true,
  realmRoles: (["default-roles-dxos"] + .[3]),
  credentials: [{type: "password", value: "${DEMO_USER_PASSWORD}", temporary: false}]})')
f=platform/keycloak/realm-dxos.json
jq --argjson r "$roles" --argjson u "$users" '.roles.realm += $r | .users += $u' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
jq -r '.users[].username' "$f" | tr '\n' ' '
```
Expected: in ra 14 tên đăng nhập (4 cũ + 10 mới). Chuỗi `${DEMO_USER_PASSWORD}` nằm trong `jq -n '…'` (nháy đơn) nên giữ nguyên dạng chữ.

- [ ] **Step 2: Nhập lại realm cho bản cài đang chạy**

```bash
docker compose stop keycloak
docker compose run --rm keycloak import --file /opt/keycloak/data/import/realm-dxos.json --override true
docker compose up -d keycloak gateway app
```
Expected: lệnh import kết thúc với `Realm 'dxos' imported`. Sau đó:
```bash
set -a; . ./.env; set +a
curl -s http://localhost:8080/realms/dxos/protocol/openid-connect/token -d grant_type=password -d client_id=dxos-web -d username=tp.hcth --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r '.access_token | split(".")[1] | @base64d | fromjson | .realm_access.roles'
```
Expected: danh sách có `tp-hcth`.

- [ ] **Step 3: README — mục "Nâng cấp bản cài cũ"**: thêm đúng ba lệnh ở Step 2 kèm câu: `--import-realm chỉ nhập realm khi chưa có; bản cài trước 30/10/2026 cần nhập lại để có vai trò và tài khoản mới (mật khẩu demo không đổi).`

### Task 22: Quy trình duyệt đề cương

**Files:**
- Create: `app/processes/duyet-de-cuong.bpmn20.xml`, `app/processes/duyet-de-cuong.dieu-kien.dmn`

**Interfaces:**
- Consumes: nguồn `can_bo`, `hoc_phan` (Task 4); nhóm `phong-dao-tao`, nhóm trưởng bộ môn từ `hp_nhom_truong_bo_mon`.
- Produces: quy trình `duyet-de-cuong`, khóa DMN gốc `deCuong_dieuKien`, mẫu `ban-hanh-de-cuong`.

- [ ] **Step 1: DMN** — `app/processes/duyet-de-cuong.dieu-kien.dmn`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Syllabus checks against Phòng Đào tạo's course catalogue and Nhân sự's staff record. -->
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="deCuong" name="Duyệt đề cương" namespace="https://dxos.local/dmn">
  <decision id="deCuong_dieuKien" name="Điều kiện trình đề cương">
    <decisionTable id="deCuong_dieuKien_bang" hitPolicy="COLLECT">
      <input id="i1" label="Có học phần"><inputExpression id="e1" typeRef="boolean"><text>hp_found</text></inputExpression></input>
      <input id="i2" label="Có giảng viên"><inputExpression id="e2" typeRef="boolean"><text>cb_found</text></inputExpression></input>
      <input id="i3" label="Bộ môn giảng viên"><inputExpression id="e3" typeRef="string"><text>cb_bo_mon</text></inputExpression></input>
      <input id="i4" label="Tín chỉ danh mục"><inputExpression id="e4" typeRef="number"><text>hp_so_tin_chi</text></inputExpression></input>
      <input id="i5" label="Số chuẩn đầu ra"><inputExpression id="e5" typeRef="number"><text>hp_so_clo</text></inputExpression></input>
      <output id="o1" name="reason" typeRef="string"/>
      <rule id="r1">
        <inputEntry id="r1i1"><text>== false</text></inputEntry><inputEntry id="r1i2"><text>-</text></inputEntry><inputEntry id="r1i3"><text>-</text></inputEntry><inputEntry id="r1i4"><text>-</text></inputEntry><inputEntry id="r1i5"><text>-</text></inputEntry>
        <outputEntry id="r1o"><text>"Mã học phần không có trong danh mục của Phòng Đào tạo"</text></outputEntry>
      </rule>
      <rule id="r2">
        <inputEntry id="r2i1"><text>-</text></inputEntry><inputEntry id="r2i2"><text>== false</text></inputEntry><inputEntry id="r2i3"><text>-</text></inputEntry><inputEntry id="r2i4"><text>-</text></inputEntry><inputEntry id="r2i5"><text>-</text></inputEntry>
        <outputEntry id="r2o"><text>"Không tìm thấy giảng viên trong hồ sơ Phòng Tổ chức - Nhân sự"</text></outputEntry>
      </rule>
      <rule id="r3">
        <inputEntry id="r3i1"><text>== true</text></inputEntry><inputEntry id="r3i2"><text>== true</text></inputEntry><inputEntry id="r3i3"><text>!= hp_bo_mon</text></inputEntry><inputEntry id="r3i4"><text>-</text></inputEntry><inputEntry id="r3i5"><text>-</text></inputEntry>
        <outputEntry id="r3o"><text>"Giảng viên không thuộc bộ môn phụ trách học phần"</text></outputEntry>
      </rule>
      <rule id="r4">
        <inputEntry id="r4i1"><text>== true</text></inputEntry><inputEntry id="r4i2"><text>-</text></inputEntry><inputEntry id="r4i3"><text>-</text></inputEntry><inputEntry id="r4i4"><text>!= soTinChi</text></inputEntry><inputEntry id="r4i5"><text>-</text></inputEntry>
        <outputEntry id="r4o"><text>"Số tín chỉ khai báo khác danh mục học phần"</text></outputEntry>
      </rule>
      <rule id="r5">
        <inputEntry id="r5i1"><text>== true</text></inputEntry><inputEntry id="r5i2"><text>-</text></inputEntry><inputEntry id="r5i3"><text>-</text></inputEntry><inputEntry id="r5i4"><text>-</text></inputEntry><inputEntry id="r5i5"><text>== 0</text></inputEntry>
        <outputEntry id="r5o"><text>"Học phần chưa khai báo chuẩn đầu ra"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
</definitions>
```

Lưu ý bộ kiểm tra: dòng `r3` tham chiếu `hp_bo_mon` (cột tra cứu của `hp`) nên phải có `hp_found == true` (có ở `r3i1`); `cb_bo_mon` cần `cb_found == true` (có ở `r3i2`).

- [ ] **Step 2: BPMN** — `app/processes/duyet-de-cuong.bpmn20.xml`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Course syllabus approval: lecturer submits the file, the DMN checks it against Phòng Đào tạo's catalogue,
     the head of the course's department and then Phòng Đào tạo approve; the original file's hash goes on the ledger. -->
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema"
             xmlns:flowable="http://flowable.org/bpmn"
             targetNamespace="https://dxos.local/processes">
  <process id="duyet-de-cuong" name="Duyệt đề cương học phần" isExecutable="true" flowable:candidateStarterGroups="giang-vien">

    <dataObject id="lookup_1_cb" name="lookup_1_cb" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>can_bo:ma_cb=initiator</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="lookup_2_hp" name="lookup_2_hp" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>hoc_phan:ma_hp=maHocPhan</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="screeningRule" name="screeningRule" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>deCuong_dieuKien</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="documentTemplate" name="documentTemplate" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>ban-hanh-de-cuong</flowable:value></extensionElements>
    </dataObject>

    <startEvent id="start">
      <extensionElements>
        <flowable:formProperty id="maHocPhan" name="Mã học phần" type="string" required="true"/>
        <flowable:formProperty id="namHoc" name="Năm học áp dụng" type="enum" required="true">
          <flowable:value id="2026-2027" name="2026-2027"/>
          <flowable:value id="2027-2028" name="2027-2028"/>
        </flowable:formProperty>
        <flowable:formProperty id="soTinChi" name="Số tín chỉ" type="long" required="true"/>
        <flowable:formProperty id="title" name="Tên đề cương" type="string" required="true"/>
        <flowable:formProperty id="note" name="Ghi chú cho người duyệt" type="string"/>
        <flowable:formProperty id="attachment" name="Tệp đề cương (PDF)" type="string" required="true"/>
      </extensionElements>
    </startEvent>
    <sequenceFlow id="toLookup" sourceRef="start" targetRef="lookup"/>

    <serviceTask id="lookup" name="Tra danh mục và hồ sơ giảng viên" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="toRule" sourceRef="lookup" targetRef="rule"/>
    <serviceTask id="rule" name="Luật điều kiện" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>deCuong_dieuKien</flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="toScreen" sourceRef="rule" targetRef="screen"/>
    <serviceTask id="screen" name="Sàng lọc" flowable:type="external-worker" flowable:topic="ai-screen"/>
    <boundaryEvent id="screenTimeout" attachedToRef="screen" cancelActivity="true">
      <timerEventDefinition><timeDuration>PT2M</timeDuration></timerEventDefinition>
    </boundaryEvent>
    <sequenceFlow id="screenDone" sourceRef="screen" targetRef="gwRoute"/>
    <sequenceFlow id="screenLate" sourceRef="screenTimeout" targetRef="gwRoute"/>

    <!-- Unknown course: no department head to ask, Phòng Đào tạo looks first. -->
    <exclusiveGateway id="gwRoute" default="toPdtFirst"/>
    <sequenceFlow id="toTbm" sourceRef="gwRoute" targetRef="tbmReview">
      <conditionExpression xsi:type="tFormalExpression">${hp_found == true}</conditionExpression>
    </sequenceFlow>
    <sequenceFlow id="toPdtFirst" sourceRef="gwRoute" targetRef="pdtReview"/>

    <userTask id="tbmReview" name="Trưởng bộ môn duyệt" flowable:candidateGroups="${hp_nhom_truong_bo_mon}">
      <extensionElements>
        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">
          <flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/><flowable:value id="bo-sung" name="Yêu cầu bổ sung"/>
        </flowable:formProperty>
        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>
      </extensionElements>
    </userTask>
    <sequenceFlow id="tbmDone" sourceRef="tbmReview" targetRef="gwTbm"/>
    <exclusiveGateway id="gwTbm"/>
    <sequenceFlow id="tbmApproved" sourceRef="gwTbm" targetRef="pdtReview"><conditionExpression xsi:type="tFormalExpression">${decision == 'duyet'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="tbmRejected" sourceRef="gwTbm" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">${decision == 'tu-choi'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="tbmMore" sourceRef="gwTbm" targetRef="supplement"><conditionExpression xsi:type="tFormalExpression">${decision == 'bo-sung'}</conditionExpression></sequenceFlow>

    <userTask id="pdtReview" name="Phòng Đào tạo duyệt" flowable:candidateGroups="phong-dao-tao">
      <extensionElements>
        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">
          <flowable:value id="duyet" name="Duyệt và ban hành"/><flowable:value id="tu-choi" name="Từ chối"/><flowable:value id="bo-sung" name="Yêu cầu bổ sung"/>
        </flowable:formProperty>
        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>
        <flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"/>
      </extensionElements>
    </userTask>
    <sequenceFlow id="pdtDone" sourceRef="pdtReview" targetRef="gwPdt"/>
    <exclusiveGateway id="gwPdt"/>
    <sequenceFlow id="pdtApproved" sourceRef="gwPdt" targetRef="recheckLookup"><conditionExpression xsi:type="tFormalExpression">${decision == 'duyet'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="pdtRejected" sourceRef="gwPdt" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">${decision == 'tu-choi'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="pdtMore" sourceRef="gwPdt" targetRef="supplement"><conditionExpression xsi:type="tFormalExpression">${decision == 'bo-sung'}</conditionExpression></sequenceFlow>

    <userTask id="supplement" name="Bổ sung đề cương" flowable:assignee="${initiator}">
      <extensionElements>
        <flowable:formProperty id="maHocPhan" name="Mã học phần" type="string" required="true"/>
        <flowable:formProperty id="namHoc" name="Năm học áp dụng" type="enum" required="true">
          <flowable:value id="2026-2027" name="2026-2027"/>
          <flowable:value id="2027-2028" name="2027-2028"/>
        </flowable:formProperty>
        <flowable:formProperty id="soTinChi" name="Số tín chỉ" type="long" required="true"/>
        <flowable:formProperty id="title" name="Tên đề cương" type="string" required="true"/>
        <flowable:formProperty id="note" name="Ghi chú cho người duyệt" type="string"/>
        <flowable:formProperty id="attachment" name="Tệp đề cương (PDF)" type="string" required="true"/>
      </extensionElements>
    </userTask>
    <sequenceFlow id="resubmit" sourceRef="supplement" targetRef="lookup"/>

    <serviceTask id="recheckLookup" name="Tra lại" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="toRecheckRule" sourceRef="recheckLookup" targetRef="recheckRule"/>
    <serviceTask id="recheckRule" name="Kiểm tra lại luật" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>deCuong_dieuKien</flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="toIssue" sourceRef="recheckRule" targetRef="issue"/>
    <serviceTask id="issue" name="Ban hành đề cương" flowable:type="external-worker" flowable:topic="issue-document"/>
    <sequenceFlow id="toIssued" sourceRef="issue" targetRef="gwIssued"/>
    <exclusiveGateway id="gwIssued" default="notIssued"/>
    <sequenceFlow id="issuedOk" sourceRef="gwIssued" targetRef="end-approved"><conditionExpression xsi:type="tFormalExpression">${issued == true}</conditionExpression></sequenceFlow>
    <sequenceFlow id="notIssued" sourceRef="gwIssued" targetRef="pdtReview"/>

    <endEvent id="end-approved" name="Đã ban hành"/>
    <endEvent id="end-rejected" name="Từ chối"/>
  </process>
</definitions>
```

- [ ] **Step 3: Kiểm bằng test có sẵn**

Run: `cd app && node --test server/validate.test.js; cd ..` → Expected: PASS (test "every bundled process package passes" tự quét file mới).

### Task 23: Quy trình duyệt tờ trình

**Files:**
- Create: `app/processes/duyet-to-trinh.bpmn20.xml`, `app/processes/duyet-to-trinh.dieu-kien.dmn`, `app/processes/duyet-to-trinh.cap-duyet.dmn`

**Interfaces:**
- Consumes: nguồn `can_bo`, `dinh_muc_con_lai`; nhóm `ban-giam-doc`; nhóm trưởng phòng từ `cb_nhom_truong_don_vi`.
- Produces: quy trình `duyet-to-trinh`; khóa DMN gốc `toTrinh_dieuKien`, `toTrinh_capDuyet` (kết quả `capDuyet`, `lyDoChuyenCap`); mẫu `phieu-phe-duyet`; `ledgerAmount = soTien`, `ledgerUnit = cb_don_vi`.

- [ ] **Step 1: DMN điều kiện** — `app/processes/duyet-to-trinh.dieu-kien.dmn`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="toTrinhDk" name="Tờ trình: điều kiện" namespace="https://dxos.local/dmn">
  <decision id="toTrinh_dieuKien" name="Điều kiện gửi tờ trình">
    <decisionTable id="toTrinh_dieuKien_bang" hitPolicy="COLLECT">
      <input id="i1" label="Có cán bộ"><inputExpression id="e1" typeRef="boolean"><text>cb_found</text></inputExpression></input>
      <input id="i2" label="Có định mức"><inputExpression id="e2" typeRef="boolean"><text>dm_found</text></inputExpression></input>
      <output id="o1" name="reason" typeRef="string"/>
      <rule id="r1"><inputEntry id="r1i1"><text>== false</text></inputEntry><inputEntry id="r1i2"><text>-</text></inputEntry>
        <outputEntry id="r1o"><text>"Không tìm thấy cán bộ trong hồ sơ Phòng Tổ chức - Nhân sự"</text></outputEntry></rule>
      <rule id="r2"><inputEntry id="r2i1"><text>== true</text></inputEntry><inputEntry id="r2i2"><text>== false</text></inputEntry>
        <outputEntry id="r2o"><text>"Đơn vị chưa có định mức ngân sách năm nay"</text></outputEntry></rule>
    </decisionTable>
  </decision>
</definitions>
```

- [ ] **Step 2: DMN cấp duyệt** — `app/processes/duyet-to-trinh.cap-duyet.dmn`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Who approves: over the unit's remaining budget or over the head's threshold goes to Ban Giám đốc. Over budget is
     a reason to move up, never a reason to reject. FIRST: the first matching row wins. -->
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="toTrinhCd" name="Tờ trình: cấp duyệt" namespace="https://dxos.local/dmn">
  <decision id="toTrinh_capDuyet" name="Cấp duyệt tờ trình">
    <decisionTable id="toTrinh_capDuyet_bang" hitPolicy="FIRST">
      <input id="i1" label="Có cán bộ"><inputExpression id="e1" typeRef="boolean"><text>cb_found</text></inputExpression></input>
      <input id="i2" label="Có định mức"><inputExpression id="e2" typeRef="boolean"><text>dm_found</text></inputExpression></input>
      <input id="i3" label="Còn lại"><inputExpression id="e3" typeRef="number"><text>dm_con_lai</text></inputExpression></input>
      <input id="i4" label="Ngưỡng trưởng phòng"><inputExpression id="e4" typeRef="number"><text>dm_nguong_truong_phong</text></inputExpression></input>
      <output id="o1" name="capDuyet" typeRef="string"/>
      <output id="o2" name="lyDoChuyenCap" typeRef="string"/>
      <rule id="r1"><inputEntry id="r1i1"><text>== false</text></inputEntry><inputEntry id="r1i2"><text>-</text></inputEntry><inputEntry id="r1i3"><text>-</text></inputEntry><inputEntry id="r1i4"><text>-</text></inputEntry>
        <outputEntry id="r1a"><text>"ban-giam-doc"</text></outputEntry><outputEntry id="r1b"><text>"Không xác định được đơn vị của người gửi"</text></outputEntry></rule>
      <rule id="r2"><inputEntry id="r2i1"><text>-</text></inputEntry><inputEntry id="r2i2"><text>== false</text></inputEntry><inputEntry id="r2i3"><text>-</text></inputEntry><inputEntry id="r2i4"><text>-</text></inputEntry>
        <outputEntry id="r2a"><text>"ban-giam-doc"</text></outputEntry><outputEntry id="r2b"><text>"Đơn vị chưa có định mức năm nay"</text></outputEntry></rule>
      <rule id="r3"><inputEntry id="r3i1"><text>-</text></inputEntry><inputEntry id="r3i2"><text>== true</text></inputEntry><inputEntry id="r3i3"><text>&lt; soTien</text></inputEntry><inputEntry id="r3i4"><text>-</text></inputEntry>
        <outputEntry id="r3a"><text>"ban-giam-doc"</text></outputEntry><outputEntry id="r3b"><text>"Vượt định mức còn lại của đơn vị"</text></outputEntry></rule>
      <rule id="r4"><inputEntry id="r4i1"><text>-</text></inputEntry><inputEntry id="r4i2"><text>== true</text></inputEntry><inputEntry id="r4i3"><text>-</text></inputEntry><inputEntry id="r4i4"><text>&lt; soTien</text></inputEntry>
        <outputEntry id="r4a"><text>"ban-giam-doc"</text></outputEntry><outputEntry id="r4b"><text>"Vượt ngưỡng Trưởng phòng được duyệt"</text></outputEntry></rule>
      <rule id="r5"><inputEntry id="r5i1"><text>-</text></inputEntry><inputEntry id="r5i2"><text>-</text></inputEntry><inputEntry id="r5i3"><text>-</text></inputEntry><inputEntry id="r5i4"><text>-</text></inputEntry>
        <outputEntry id="r5a"><text>"truong-phong"</text></outputEntry><outputEntry id="r5b"><text>""</text></outputEntry></rule>
    </decisionTable>
  </decision>
</definitions>
```

(Nếu Task 1 cho thấy FIRST không đặt được hai biến: tách `o2` thành bảng `toTrinh_lyDoChuyenCap` FIRST cùng đầu vào, thêm một `serviceTask` DMN sau `route` và sau `recheckRoute`.)

- [ ] **Step 3: BPMN** — `app/processes/duyet-to-trinh.bpmn20.xml`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Spending request: the unit's live remaining budget (Tài chính silo minus approval slips on the ledger) decides
     who approves. After the head approves, data and rules run again (not the AI): if the budget was spent meanwhile
     the request moves to Ban Giám đốc with the DMN's reason. Any issuing failure goes to Ban Giám đốc (no retry loop). -->
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema"
             xmlns:flowable="http://flowable.org/bpmn"
             targetNamespace="https://dxos.local/processes">
  <process id="duyet-to-trinh" name="Duyệt tờ trình" isExecutable="true" flowable:candidateStarterGroups="nhan-vien">

    <dataObject id="lookup_1_cb" name="lookup_1_cb" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>can_bo:ma_cb=initiator</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="lookup_2_dm" name="lookup_2_dm" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>dinh_muc_con_lai:don_vi=cb_don_vi</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="screeningRule" name="screeningRule" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>toTrinh_dieuKien</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="documentTemplate" name="documentTemplate" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>phieu-phe-duyet</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="ledgerAmount" name="ledgerAmount" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>soTien</flowable:value></extensionElements>
    </dataObject>
    <dataObject id="ledgerUnit" name="ledgerUnit" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>cb_don_vi</flowable:value></extensionElements>
    </dataObject>

    <startEvent id="start">
      <extensionElements>
        <flowable:formProperty id="title" name="Nội dung tờ trình" type="string" required="true"/>
        <flowable:formProperty id="hangMuc" name="Hạng mục" type="enum" required="true">
          <flowable:value id="thiet-bi" name="Mua sắm thiết bị"/>
          <flowable:value id="van-phong-pham" name="Văn phòng phẩm"/>
          <flowable:value id="dich-vu" name="Thuê dịch vụ"/>
          <flowable:value id="cong-tac-phi" name="Công tác phí"/>
        </flowable:formProperty>
        <flowable:formProperty id="soTien" name="Số tiền (đồng)" type="long" required="true"/>
        <flowable:formProperty id="note" name="Thuyết minh" type="string"/>
        <flowable:formProperty id="attachment" name="Báo giá (nếu có)" type="string"/>
      </extensionElements>
    </startEvent>
    <sequenceFlow id="toLookup" sourceRef="start" targetRef="lookup"/>

    <serviceTask id="lookup" name="Tra đơn vị và định mức" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="toRule" sourceRef="lookup" targetRef="rule"/>
    <serviceTask id="rule" name="Luật điều kiện" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>toTrinh_dieuKien</flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="toRoute" sourceRef="rule" targetRef="route"/>
    <serviceTask id="route" name="Xác định cấp duyệt" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>toTrinh_capDuyet</flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="toScreen" sourceRef="route" targetRef="screen"/>
    <serviceTask id="screen" name="Sàng lọc" flowable:type="external-worker" flowable:topic="ai-screen"/>
    <boundaryEvent id="screenTimeout" attachedToRef="screen" cancelActivity="true">
      <timerEventDefinition><timeDuration>PT2M</timeDuration></timerEventDefinition>
    </boundaryEvent>
    <sequenceFlow id="screenDone" sourceRef="screen" targetRef="gwLevel"/>
    <sequenceFlow id="screenLate" sourceRef="screenTimeout" targetRef="gwLevel"/>

    <exclusiveGateway id="gwLevel" default="toBgd"/>
    <sequenceFlow id="toTp" sourceRef="gwLevel" targetRef="tpReview">
      <conditionExpression xsi:type="tFormalExpression">${capDuyet == 'truong-phong'}</conditionExpression>
    </sequenceFlow>
    <sequenceFlow id="toBgd" sourceRef="gwLevel" targetRef="bgdReview"/>

    <userTask id="tpReview" name="Trưởng phòng duyệt" flowable:candidateGroups="${cb_nhom_truong_don_vi}">
      <extensionElements>
        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">
          <flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/><flowable:value id="bo-sung" name="Yêu cầu bổ sung"/>
        </flowable:formProperty>
        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>
        <flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"/>
      </extensionElements>
    </userTask>
    <sequenceFlow id="tpDone" sourceRef="tpReview" targetRef="gwTp"/>
    <exclusiveGateway id="gwTp"/>
    <sequenceFlow id="tpApproved" sourceRef="gwTp" targetRef="recheckLookup"><conditionExpression xsi:type="tFormalExpression">${decision == 'duyet'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="tpRejected" sourceRef="gwTp" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">${decision == 'tu-choi'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="tpMore" sourceRef="gwTp" targetRef="supplement"><conditionExpression xsi:type="tFormalExpression">${decision == 'bo-sung'}</conditionExpression></sequenceFlow>

    <serviceTask id="recheckLookup" name="Tra lại định mức" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="toRecheckRule" sourceRef="recheckLookup" targetRef="recheckRule"/>
    <serviceTask id="recheckRule" name="Kiểm tra lại điều kiện" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>toTrinh_dieuKien</flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="toRecheckRoute" sourceRef="recheckRule" targetRef="recheckRoute"/>
    <serviceTask id="recheckRoute" name="Kiểm tra lại cấp duyệt" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>toTrinh_capDuyet</flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="toAfterTp" sourceRef="recheckRoute" targetRef="gwAfterTp"/>
    <exclusiveGateway id="gwAfterTp" default="tpIssue"/>
    <sequenceFlow id="escalate" sourceRef="gwAfterTp" targetRef="bgdReview">
      <conditionExpression xsi:type="tFormalExpression">${capDuyet == 'ban-giam-doc'}</conditionExpression>
    </sequenceFlow>
    <sequenceFlow id="tpIssue" sourceRef="gwAfterTp" targetRef="issue"/>

    <userTask id="bgdReview" name="Ban Giám đốc duyệt" flowable:candidateGroups="ban-giam-doc">
      <extensionElements>
        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">
          <flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/><flowable:value id="bo-sung" name="Yêu cầu bổ sung"/>
        </flowable:formProperty>
        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>
        <flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"/>
      </extensionElements>
    </userTask>
    <sequenceFlow id="bgdDone" sourceRef="bgdReview" targetRef="gwBgd"/>
    <exclusiveGateway id="gwBgd"/>
    <sequenceFlow id="bgdApproved" sourceRef="gwBgd" targetRef="bgdLookup"><conditionExpression xsi:type="tFormalExpression">${decision == 'duyet'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="bgdRejected" sourceRef="gwBgd" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">${decision == 'tu-choi'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="bgdMore" sourceRef="gwBgd" targetRef="supplement"><conditionExpression xsi:type="tFormalExpression">${decision == 'bo-sung'}</conditionExpression></sequenceFlow>
    <serviceTask id="bgdLookup" name="Tra lại" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="toBgdRule" sourceRef="bgdLookup" targetRef="bgdRule"/>
    <serviceTask id="bgdRule" name="Kiểm tra lại điều kiện" flowable:type="dmn">
      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>toTrinh_dieuKien</flowable:string></flowable:field></extensionElements>
    </serviceTask>
    <sequenceFlow id="bgdIssue" sourceRef="bgdRule" targetRef="issue"/>

    <userTask id="supplement" name="Bổ sung tờ trình" flowable:assignee="${initiator}">
      <extensionElements>
        <flowable:formProperty id="title" name="Nội dung tờ trình" type="string" required="true"/>
        <flowable:formProperty id="hangMuc" name="Hạng mục" type="enum" required="true">
          <flowable:value id="thiet-bi" name="Mua sắm thiết bị"/>
          <flowable:value id="van-phong-pham" name="Văn phòng phẩm"/>
          <flowable:value id="dich-vu" name="Thuê dịch vụ"/>
          <flowable:value id="cong-tac-phi" name="Công tác phí"/>
        </flowable:formProperty>
        <flowable:formProperty id="soTien" name="Số tiền (đồng)" type="long" required="true"/>
        <flowable:formProperty id="note" name="Thuyết minh" type="string"/>
        <flowable:formProperty id="attachment" name="Báo giá (nếu có)" type="string"/>
      </extensionElements>
    </userTask>
    <sequenceFlow id="resubmit" sourceRef="supplement" targetRef="lookup"/>

    <serviceTask id="issue" name="Cấp phiếu phê duyệt" flowable:type="external-worker" flowable:topic="issue-document"/>
    <sequenceFlow id="toIssued" sourceRef="issue" targetRef="gwIssued"/>
    <exclusiveGateway id="gwIssued" default="notIssued"/>
    <sequenceFlow id="issuedOk" sourceRef="gwIssued" targetRef="end-approved"><conditionExpression xsi:type="tFormalExpression">${issued == true}</conditionExpression></sequenceFlow>
    <sequenceFlow id="notIssued" sourceRef="gwIssued" targetRef="bgdReview"/>

    <endEvent id="end-approved" name="Đã phê duyệt"/>
    <endEvent id="end-rejected" name="Từ chối"/>
  </process>
</definitions>
```

- [ ] **Step 4: Kiểm và deploy**

Run:
```bash
cd app && node --test server/validate.test.js; cd ..
docker compose up -d --build app
docker compose logs app --since 2m | grep -E "bundled process deployed|platform not ready"
```
Expected: test PASS; log có `bundled process deployed` cho `duyet-de-cuong` và `duyet-to-trinh`.

### Task 24: E2E cho hai quy trình mới

**Files:**
- Modify: `scripts/e2e.sh` (thêm trước khối in kết quả cuối)

- [ ] **Step 1: Thêm khối e2e**

```bash
# --- Duyệt đề cương: Đào tạo + Nhân sự silos, two review levels, the original file's hash on the ledger.
sql() { docker compose exec -T postgres psql -U postgres -Atc "$1"; }
for u in gv.an gv.binh tbm.cntt pdt.lan nv.qtvt tp.qtvt bgd.hieutruong; do tokens[$u]=$(token "$u"); done
wait_task() { # user title -> task id
  local id=
  for _ in $(seq 40); do
    id=$(call "$1" GET /tasks | jq -r --arg t "$2" '[.[] | select(.title==$t)][0].id // empty')
    [ -n "$id" ] && break; sleep 3
  done
  echo "$id"
}
dc_def=$(call gv.an GET /processes | jq -r '.[] | select(.key=="duyet-de-cuong") | .id')
check "lecturer sees duyet-de-cuong" true "$([ -n "$dc_def" ] && echo true)"
check "student does not see duyet-de-cuong" 0 "$(call sv1 GET /processes | jq '[.[] | select(.key=="duyet-de-cuong")] | length')"
syllabus=$(mktemp --suffix=.pdf); printf '%%PDF-1.4\n%% De cuong INT3306 %s\n' "$run" >"$syllabus"
upload() { curl -s -H "Authorization: Bearer ${tokens[$1]}" -H 'Content-Type: application/pdf' -H 'X-File-Name: de-cuong.pdf' --data-binary "@$2" "$APP/files" | jq -r .key; }
dc_key=$(upload gv.an "$syllabus")
dc_ok="Đề cương INT3306 ($run)"
pi_dc=$(call gv.an POST /requests "$(jq -nc --arg p "$dc_def" --arg k "$dc_key" --arg t "$dc_ok" '{processId:$p, values:{maHocPhan:"INT3306", namHoc:"2026-2027", soTinChi:3, title:$t, attachment:$k}}')" | jq -r .process_instance_id)
check "valid syllabus: hop-le" hop-le "$(wait_verdict gv.an "$pi_dc")"
dc_bad="Đề cương sai tín chỉ ($run)"
pi_bad=$(call gv.binh POST /requests "$(jq -nc --arg p "$dc_def" --arg k "$dc_key" --arg t "$dc_bad" '{processId:$p, values:{maHocPhan:"INT3306", namHoc:"2026-2027", soTinChi:4, title:$t, attachment:$k}}')" | jq -r .process_instance_id)
check "wrong department and credits: khong-du-dieu-kien" khong-du-dieu-kien "$(wait_verdict gv.binh "$pi_bad")"
check "rule reasons name both problems" 2 "$(call gv.binh GET /requests | jq -r --arg pi "$pi_bad" '.[] | select(.process_instance_id==$pi) | .aiReview' | grep -oE 'không thuộc bộ môn|khác danh mục' | wc -l)"
t_tbm=$(wait_task tbm.cntt "$dc_ok")
check "head of CNTT gets the syllabus" true "$([ -n "$t_tbm" ] && echo true)"
check "Phòng Đào tạo cannot open it yet" 403 "$(status pdt.lan GET "/tasks/$t_tbm")"
check "head approves" 200 "$(status tbm.cntt POST "/tasks/$t_tbm" '{"values":{"decision":"duyet","comment":"Đạt"}}')"
t_pdt=$(wait_task pdt.lan "$dc_ok")
check "Phòng Đào tạo approves" 200 "$(status pdt.lan POST "/tasks/$t_pdt" '{"values":{"decision":"duyet"}}')"
dc_doc=
for _ in $(seq 40); do
  dc_doc=$(call gv.an GET /documents | jq -r '[.[] | select(.process_key=="duyet-de-cuong")][0].id // empty'); [ -n "$dc_doc" ] && break; sleep 3
done
check "syllabus is issued to the lecturer" true "$([ -n "$dc_doc" ] && echo true)"
check "verify: the original file's hash is on the ledger" "$(sha256sum "$syllabus" | cut -d' ' -f1)" "$(curl -s "$PUB/public/verify/$dc_doc" | jq -r .source_sha256)"
printf 'x' >>"$syllabus"
check "verify: a changed syllabus no longer matches" false "$([ "$(sha256sum "$syllabus" | cut -d' ' -f1)" = "$(curl -s "$PUB/public/verify/$dc_doc" | jq -r .source_sha256)" ] && echo true || echo false)"
check "verify: lecturer shown by name" "Nguyễn Văn An" "$(curl -s "$PUB/public/verify/$dc_doc" | jq -r .holder_name)"

# --- Duyệt tờ trình: live budget decides the level; after the head approves, a spent budget moves it up.
# The test unit gets a fresh budget each run: 15M left, head threshold 10M.
spent=$(sql "SELECT coalesce(da_duyet,0) FROM api.dinh_muc_con_lai WHERE don_vi='qtvt'")
sql "UPDATE tai_chinh.dinh_muc SET han_muc = ${spent:-0} + 15000000, nguong_truong_phong = 10000000 WHERE don_vi='qtvt' AND nam = extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')" >/dev/null
tt_def=$(call nv.qtvt GET /processes | jq -r '.[] | select(.key=="duyet-to-trinh") | .id')
submit_tt() { call nv.qtvt POST /requests "$(jq -nc --arg p "$tt_def" --arg t "$1" --argjson m "$2" '{processId:$p, values:{title:$t, hangMuc:"thiet-bi", soTien:$m}}')" | jq -r .process_instance_id; }
tt_a="Máy chiếu A ($run)"; tt_b="Máy chiếu B ($run)"; tt_c="Hệ thống âm thanh ($run)"
pi_a=$(submit_tt "$tt_a" 9000000); pi_b=$(submit_tt "$tt_b" 9000000); pi_c=$(submit_tt "$tt_c" 12000000)
check "tờ trình A: hop-le" hop-le "$(wait_verdict nv.qtvt "$pi_a")"
t_a=$(wait_task tp.qtvt "$tt_a"); t_b=$(wait_task tp.qtvt "$tt_b")
check "under threshold goes to the head of QTVT" true "$([ -n "$t_a" ] && [ -n "$t_b" ] && echo true)"
check "head of HCTH does not see QTVT requests" 0 "$(call tp.hcth GET /tasks | jq --arg t "$tt_a" '[.[] | select(.title==$t)] | length')"
t_c=$(wait_task bgd.hieutruong "$tt_c")
check "over the head's threshold goes straight to Ban Giám đốc" true "$([ -n "$t_c" ] && echo true)"
check "head approves A" 200 "$(status tp.qtvt POST "/tasks/$t_a" '{"values":{"decision":"duyet"}}')"
for _ in $(seq 40); do [ "$(call nv.qtvt GET /documents | jq --arg t "$tt_a" '[.[] | select(.process_key=="duyet-to-trinh")] | length')" -ge 1 ] && break; sleep 3; done
check "head approves B" 200 "$(status tp.qtvt POST "/tasks/$t_b" '{"values":{"decision":"duyet"}}')"
t_b2=$(wait_task bgd.hieutruong "$tt_b")
check "B moves up to Ban Giám đốc once A spent the budget" true "$([ -n "$t_b2" ] && echo true)"
check "Ban Giám đốc sees why" "Vượt định mức còn lại của đơn vị" "$(call bgd.hieutruong GET /tasks | jq -r --arg t "$tt_b" '.[] | select(.title==$t) | .escalation')"
check "the head sees B waiting upstairs" "Ban Giám đốc duyệt" "$(call tp.qtvt GET /handled | jq -r --arg t "$tt_b" '.[] | select(.title==$t) | .waitingFor')"
check "Ban Giám đốc rejects C" 200 "$(status bgd.hieutruong POST "/tasks/$t_c" '{"values":{"decision":"tu-choi","comment":"Chưa cần"}}')"
check "Ban Giám đốc rejects B" 200 "$(status bgd.hieutruong POST "/tasks/$t_b2" '{"values":{"decision":"tu-choi","comment":"Hết ngân sách"}}')"
check "remaining budget counts only A" 6000000 "$(sql "SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi='qtvt'")"
```

- [ ] **Step 2: Chạy e2e**

Run: `./scripts/e2e.sh`
Expected: mọi dòng `ok`. Lỗi thường gặp: `wait_verdict` trả `null` (worker `lookup` lỗi) → xem `docker compose logs app | grep -E "worker failed|lookup"`.

- [ ] **Step 3: Kiểm giao diện bằng trình duyệt**

Đăng nhập lần lượt `gv.an` (gửi đề cương có tệp), `tbm.cntt` (thấy việc, duyệt), `tp.qtvt` (mục "Đã xử lý, đang chờ bước sau"), `bgd.hieutruong` (nhãn "Tự động chuyển cấp"). Chụp màn hình từng bước; mở `/v/<id>` của đề cương, thả tệp gốc → "Khớp với tệp gốc đã được ban hành".

### Task 25: Cổng chất lượng lớp 4

- [ ] **Step 1:** `/gate` cho lớp 4.
- [ ] **Step 2:** Sau khi được duyệt:

```bash
git add platform/keycloak/realm-dxos.json README.md app/processes/duyet-de-cuong.bpmn20.xml app/processes/duyet-de-cuong.dieu-kien.dmn \
  app/processes/duyet-to-trinh.bpmn20.xml app/processes/duyet-to-trinh.dieu-kien.dmn app/processes/duyet-to-trinh.cap-duyet.dmn scripts/e2e.sh
git commit -m "feat(processes): syllabus and spending-request approvals on the shared core"
```

---

## Lớp 5 — Quản lý quy trình và tài liệu

### Task 26: API + trang "Quản lý quy trình", script tải lên

**Files:**
- Modify: `app/server/index.js`, `app/server/workflow.test.js`, `app/web/src/App.vue`, `scripts/deploy-process.sh`
- Create: `app/web/src/Admin.vue`

**Interfaces:**
- Produces:
  - `GET /api/admin/processes` → `[{ key, name, version, deployedAt, running }]` (vai trò `quan-tri-quy-trinh`).
  - `POST /api/admin/processes` body `{ files: [{ name, content }] }` (≤ 10 tệp, tên `*.bpmn20.xml`/`*.dmn`, body ≤ 3 MB) → `{ key, deploymentId, decisions }`; 400 kèm lỗi kiểm tra.

- [ ] **Step 1: Test (đỏ)** — thêm vào `app/server/workflow.test.js`

```js
test('only process administrators upload, and every upload goes through the validator', async (t) => {
  const { state, call } = await fixture(t)
  const files = { files: [{ name: 'x.bpmn20.xml', content: '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="x"><scriptTask id="s"/></process></definitions>' }] }
  assert.equal((await call('/api/admin/processes', files)).statusCode, 403)
  state.user = { username: 'qt.quytrinh', roles: ['quan-tri-quy-trinh'] }
  const bad = await call('/api/admin/processes', files)
  assert.equal(bad.statusCode, 400)
  assert.match(bad.json().message, /scriptTask/)
  assert.equal(state.writes.some((w) => w.path.includes('deployments')), false)
  assert.equal((await call('/api/admin/processes', { files: [{ name: '../evil.sh', content: 'x' }] })).statusCode, 400)
})
```

Run: `cd app && npm test; cd ..` → Expected: FAIL (404).

- [ ] **Step 2: Route** — `app/server/index.js` (thêm `import { deployPackage } from './deploy.js'` vào dòng import `deploy.js`)

```js
const ADMIN = 'quan-tri-quy-trinh'
const requireAdmin = (user) => { if (!user.roles.includes(ADMIN)) throw new HttpError(403, 'Chỉ quản trị quy trình được dùng chức năng này') }
const FILE_NAME = /^[\w.-]+\.(bpmn20\.xml|dmn)$/

app.get('/api/admin/processes', async (req) => {
  requireAdmin(req.user)
  const svc = await bffToken()
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')
  return Promise.all(defs.data.map(async (d) => {
    const [running, dep] = await Promise.all([
      gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(d.key)}&size=1`),
      gw(svc, `/workflow/repository/deployments/${enc(d.deploymentId)}`),
    ])
    return { key: d.key, name: d.name, version: d.version, deployedAt: dep.deploymentTime, running: running.total }
  }))
})

// Text bodies, not multipart: the files are small XML and this avoids another dependency.
app.post('/api/admin/processes', { bodyLimit: 3 * 1024 * 1024 }, async (req) => {
  requireAdmin(req.user)
  const files = req.body?.files
  if (!Array.isArray(files) || !files.length || files.length > 10 || !files.every((f) => typeof f?.name === 'string' && typeof f?.content === 'string' && FILE_NAME.test(f.name))) {
    throw new HttpError(400, 'Gửi 1 tệp .bpmn20.xml và tối đa 9 tệp .dmn')
  }
  const svc = await bffToken()
  const result = await deployPackage(gw, svc, files.map((f) => ({ name: f.name, xml: f.content })), await loadSources(gw, svc))
  req.log.info({ key: result.key, by: req.user.username }, 'process uploaded')
  return result
})
```

- [ ] **Step 3: `app/web/src/Admin.vue`**

```vue
<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: deployed processes and uploading a BPMN with its DMN tables (validated by the BFF). -->
<script setup>
import { ref, onMounted } from 'vue'
import { api } from './api.js'

const list = ref([])
const files = ref([])
const error = ref('')
const result = ref(null)
const busy = ref(false)

async function load() { list.value = await api('/admin/processes') }

async function upload() {
  error.value = ''
  result.value = null
  busy.value = true
  try {
    const payload = await Promise.all([...files.value].map(async (f) => ({ name: f.name, content: await f.text() })))
    result.value = await api('/admin/processes', { method: 'POST', body: { files: payload } })
    await load()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}

onMounted(() => load().catch((e) => { error.value = e.message }))
</script>

<template>
  <section class="sheet" aria-labelledby="h-admin">
    <h2 id="h-admin">Quản lý quy trình</h2>
    <form class="assist" @submit.prevent="upload">
      <label for="process-files">Tải lên 1 tệp .bpmn20.xml và các tệp .dmn của nó</label>
      <input id="process-files" type="file" multiple accept=".xml,.dmn" @change="files = $event.target.files" />
      <small>Hệ thống kiểm tra tệp trước khi triển khai: không nhận script, lớp Java hay biểu thức tùy ý. Hồ sơ đang chạy giữ luật cũ.</small>
      <button type="submit" class="primary" :disabled="!files.length || busy">Kiểm tra và triển khai</button>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="result" class="status" role="status">Đã triển khai {{ result.key }} · luật: {{ result.decisions.join(', ') }}</p>
    <table>
      <thead><tr><th>Khóa</th><th>Tên</th><th>Phiên bản</th><th>Triển khai</th><th>Đang chạy</th></tr></thead>
      <tbody>
        <tr v-for="p in list" :key="p.key">
          <td>{{ p.key }}</td><td>{{ p.name }}</td><td>{{ p.version }}</td>
          <td>{{ new Date(p.deployedAt).toLocaleString('vi-VN') }}</td><td>{{ p.running }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
```

Trong `App.vue`: `import Admin from './Admin.vue'`; tab `<button v-if="roles.includes('quan-tri-quy-trinh')" :aria-current="tab === 'admin'" @click="tab = 'admin'; task = null">Quản lý quy trình</button>`; trong `<main>`: `<Admin v-if="tab === 'admin'" />`.

- [ ] **Step 4: `scripts/deploy-process.sh`** — thay toàn bộ

```bash
#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Uploads a process package (one .bpmn20.xml plus its .dmn files) through the app, which validates and pins it.
# Usage: scripts/deploy-process.sh app/processes/duyet-to-trinh.bpmn20.xml app/processes/duyet-to-trinh.*.dmn
# Signs in as a process administrator: ADMIN_USER (default qt.quytrinh), ADMIN_PASSWORD (default DEMO_USER_PASSWORD).
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -ge 1 ] || { echo "usage: $0 <file.bpmn20.xml> [file.dmn ...]" >&2; exit 1; }
for f in "$@"; do [ -f "$f" ] || { echo "No such file: $f" >&2; exit 1; }; done
set -a; . ./.env; set +a

token=$(curl -sf http://localhost:8080/realms/dxos/protocol/openid-connect/token -d grant_type=password -d client_id=dxos-web \
  -d "username=${ADMIN_USER:-qt.quytrinh}" --data-urlencode "password=${ADMIN_PASSWORD:-$DEMO_USER_PASSWORD}" | jq -r .access_token) \
  || { echo "Could not sign in as ${ADMIN_USER:-qt.quytrinh}" >&2; exit 1; }
body=$(for f in "$@"; do jq -n --arg name "$(basename "$f")" --rawfile content "$f" '{name: $name, content: $content}'; done | jq -s '{files: .}')
curl -s --fail-with-body -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d "$body" \
  http://localhost:8000/api/admin/processes | jq .
```

- [ ] **Step 5: Chạy test, e2e cho tải lên**

Thêm vào `scripts/e2e.sh`:
```bash
# --- Process upload: validated, refuses code-running BPMN.
tokens[qt]=$(token qt.quytrinh)
evil=$(jq -nc '{files:[{name:"x.bpmn20.xml", content:"<definitions xmlns=\"http://www.omg.org/spec/BPMN/20100524/MODEL\"><process id=\"x\"><scriptTask id=\"s\"/></process></definitions>"}]}')
check "student cannot upload a process" 403 "$(status sv1 POST /admin/processes "$evil")"
check "a scriptTask is refused" 400 "$(status qt POST /admin/processes "$evil")"
check "re-uploading a bundled process works" duyet-de-cuong "$(./scripts/deploy-process.sh app/processes/duyet-de-cuong.bpmn20.xml app/processes/duyet-de-cuong.dieu-kien.dmn | jq -r .key)"
```

Run: `cd app && npm test; cd .. && docker compose up -d --build app && ./scripts/e2e.sh`
Expected: PASS / mọi dòng `ok`. Kiểm trang bằng trình duyệt với `qt.quytrinh`: tải một tệp có `scriptTask` → thấy lỗi tiếng Việt; chụp màn hình.

### Task 27: Tài liệu và cập nhật spec

**Files:**
- Modify: `docs/guides/them-quy-trinh.md` (viết lại), `README.md`, `CHANGELOG.md`, `docs/architecture.md`, `docs/superpowers/specs/2026-10-30-da-quy-trinh-design.md`

- [ ] **Step 1: Viết lại `docs/guides/them-quy-trinh.md`** theo đúng các mục sau (giữ giọng và định dạng của bản cũ):
  1. **Mở đầu:** "Thêm một quy trình = một tệp BPMN + các bảng luật DMN, tải lên ở trang Quản lý quy trình. Không sửa JS, Vue hay SQL." Ví dụ xuyên suốt: `duyet-to-trinh` (dẫn tới `app/processes/duyet-to-trinh.*`).
  2. **Bước 1 – Chọn nguồn dữ liệu:** bảng các view trong `api.nguon_du_lieu` (5 view, cột, kiểu, phòng ban). Cách thêm nguồn mới: một view trong `app/sql/004_lien_thong.sql` + một dòng đăng ký (đây là chỗ **duy nhất** cần SQL).
  3. **Bước 2 – Khai báo trong BPMN:** bảng dataObject (`lookup_<n>_<ten>`, `screeningRule`, `documentTemplate`, `ledgerAmount`/`ledgerUnit`) và quy ước (`decision` = bước duyệt, `bo-sung`, `assignee="${initiator}"`, `candidateGroups` tĩnh hoặc một `${bien}`, `end-approved`). Luồng chuẩn: lookup → DMN → ai-screen → duyệt → lookup + DMN lại → issue-document.
  4. **Bước 3 – Viết bảng luật DMN:** COLLECT cho điều kiện (`reason`), FIRST cho rẽ nhánh; ô điều kiện cho phép; quy tắc `<ten>_found == true`; chỉ dùng trường **bắt buộc**; ví dụ ba dòng của `toTrinh_capDuyet`.
  5. **Bước 4 – Tải lên:** trang Quản lý quy trình hoặc `./scripts/deploy-process.sh <bpmn> <dmn…>`; ghim khóa `__<băm>`; hồ sơ đang chạy giữ luật cũ.
  6. **Bộ kiểm tra từ chối gì:** danh sách (scriptTask, class, delegateExpression, expression, listener, callActivity, biểu thức khác so sánh, DOCTYPE, > 256 KB) và lý do (Flowable chạy được mã).
  7. **Khi không thấy như mong đợi:** bảng triệu chứng mới (worker `lookup` thử lại/dead-letter; DMN "Unknown property" = thiếu biến; không ai thấy việc = `candidateGroups` rỗng; mọi hồ sơ "Không đủ điều kiện").
- [ ] **Step 2: README** — mục "Quy trình mẫu" liệt kê 3 quy trình + tài khoản demo mới (bảng username → vai trò); mục "Thư viện" thêm `@xmldom/xmldom` (MIT); mục "Nâng cấp bản cài cũ" (Task 21).
- [ ] **Step 3: CHANGELOG** — mục `Unreleased`: Added (silo + view liên thông, DMN ghim theo nội dung, bộ kiểm tra BPMN/DMN, sổ văn bản dùng chung + mẫu chung, duyệt đề cương, duyệt tờ trình, trang Quản lý quy trình, "Đã xử lý"), Changed (`002_students.sql` → `002_silos.sql`; CSV nhập vào `dt_sinh_vien`; `deploy-process.sh` đi qua API), Removed (`api.check_eligibility`).
- [ ] **Step 4: `docs/architecture.md`** — thêm sơ đồ chữ luồng chuẩn và đoạn "Silo → view → lookup → DMN → người duyệt → sổ ghi".
- [ ] **Step 5: Spec A** — thêm mục "9. Điều chỉnh khi lập plan (30/10/2026)" chép bảng "Điểm lệch so với spec" ở đầu plan này (16 dòng).
- [ ] **Step 6: Kiểm giấy phép**

Run: `reuse lint` (nếu đã cài; nếu chưa: `pipx run reuse lint`)
Expected: `Congratulations! Your project is compliant`. Tệp `.dmn` có comment SPDX nên đạt.

### Task 28: Cổng chất lượng lớp 5

- [ ] **Step 1:** `/gate` cho lớp 5 (gồm cả chạy lại `./scripts/test-sql.sh`, `npm test`, `./scripts/e2e.sh`).
- [ ] **Step 2:** Sau khi được duyệt:

```bash
git add app/server/index.js app/server/workflow.test.js app/web/src/Admin.vue app/web/src/App.vue scripts/deploy-process.sh scripts/e2e.sh \
  docs/guides/them-quy-trinh.md README.md CHANGELOG.md docs/architecture.md docs/superpowers/specs/2026-10-30-da-quy-trinh-design.md
git commit -m "feat(app): process administration page and multi-process guide"
```

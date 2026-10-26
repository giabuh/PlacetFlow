<!-- SPDX-License-Identifier: Apache-2.0 -->
# Thêm một quy trình CTSV mới trong 10 phút

Ví dụ: quy trình **"Xác nhận điểm rèn luyện"** (khóa `xac-nhan-drl`). Sinh viên chọn học kỳ và mục đích, hệ thống kiểm tra điều kiện bằng một hàm SQL, AI đọc ghi chú, cán bộ CTSV duyệt hoặc từ chối. Không sửa dòng mã JavaScript hay Vue nào: form, danh mục, quyền khởi tạo và hàng việc đều sinh từ file BPMN.

Cần có: hệ thống đang chạy (`docker compose up -d`, xem [README](../../README.md)) và file `.env` đã sinh bởi `scripts/init-env.sh`. Lệnh chạy từ thư mục gốc của kho mã.

## Bước 1. Sao chép quy trình mẫu (1 phút)

```bash
cp app/processes/xac-nhan-sinh-vien.bpmn20.xml app/processes/xac-nhan-drl.bpmn20.xml
```

## Bước 2. Sửa file BPMN (4 phút)

Mở `app/processes/xac-nhan-drl.bpmn20.xml` và sửa theo bảng:

| Việc | Sửa gì |
|---|---|
| Đổi định danh | `<process id="xac-nhan-drl" name="Xác nhận điểm rèn luyện" ...>`. `id` là khóa quy trình, viết thường, không dấu; `name` hiện trên màn hình |
| Ai được xin | Thuộc tính `flowable:candidateStarterGroups="sinh-vien"` trên `<process>`: chỉ người có vai trò này thấy quy trình trong "Tạo đề nghị" và khởi tạo được. Bỏ thuộc tính thì mọi người đăng nhập đều thấy |
| Luật kiểm tra | `dataObject` tên `screeningRule`, giá trị là tên hàm SQL (bước 3). Ở ví dụ: `check_training_score` |
| Form của sinh viên | Các `flowable:formProperty` trong `startEvent`. Kiểu hỗ trợ: `string`, `long`, `enum` (kèm các `flowable:value`) |
| Form của cán bộ | `userTask` `ctsvReview` giữ nguyên các trường `decision` (giá trị `duyet`, `tu-choi`), `comment` |
| Bỏ bước cấp giấy | Xóa `serviceTask` `issue`, cổng `gwIssued` và `documentTemplate`; nối nhánh `duyet` của `gwDecision` thẳng tới `end-approved` |

Bước cấp giấy (`issue-document`) chỉ phát hành được bốn loại giấy xác nhận sinh viên: sổ ghi kiểm tra `doc_type` trong `vay-von`, `nvqs`, `xe-buyt`, `bo-sung`, và mẫu PDF chỉ có một. Quy trình mới không cấp giấy có QR thì bỏ bước này như trên. Muốn cấp giấy loại mới, cần thêm loại vào ràng buộc `CHECK` của `api.documents` và viết mẫu PDF trong `app/server/documents.js` (ngoài phạm vi hướng dẫn này).

Kết quả đầy đủ của ví dụ:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema"
             xmlns:flowable="http://flowable.org/bpmn"
             targetNamespace="https://dxos.local/processes">
  <process id="xac-nhan-drl" name="Xác nhận điểm rèn luyện" isExecutable="true" flowable:candidateStarterGroups="sinh-vien">

    <dataObject id="screeningRule" name="screeningRule" itemSubjectRef="xsd:string">
      <extensionElements><flowable:value>check_training_score</flowable:value></extensionElements>
    </dataObject>

    <startEvent id="start">
      <extensionElements>
        <flowable:formProperty id="semester" name="Học kỳ" type="enum" required="true">
          <flowable:value id="hk1" name="Học kỳ 1"/>
          <flowable:value id="hk2" name="Học kỳ 2"/>
        </flowable:formProperty>
        <flowable:formProperty id="title" name="Mục đích cụ thể" type="string" required="true"/>
        <flowable:formProperty id="note" name="Ghi chú cho phòng CTSV" type="string"/>
      </extensionElements>
    </startEvent>
    <sequenceFlow sourceRef="start" targetRef="screen"/>

    <serviceTask id="screen" name="Sàng lọc điều kiện" flowable:type="external-worker" flowable:topic="ai-screen"/>
    <!-- Nếu worker không chạy, sau 2 phút hồ sơ vẫn đến cán bộ. -->
    <boundaryEvent id="screenTimeout" attachedToRef="screen" cancelActivity="true">
      <timerEventDefinition><timeDuration>PT2M</timeDuration></timerEventDefinition>
    </boundaryEvent>
    <sequenceFlow sourceRef="screen" targetRef="ctsvReview"/>
    <sequenceFlow sourceRef="screenTimeout" targetRef="ctsvReview"/>

    <userTask id="ctsvReview" name="Phòng CTSV duyệt" flowable:candidateGroups="ctsv">
      <extensionElements>
        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">
          <flowable:value id="duyet" name="Duyệt"/>
          <flowable:value id="tu-choi" name="Từ chối"/>
        </flowable:formProperty>
        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>
      </extensionElements>
    </userTask>
    <sequenceFlow sourceRef="ctsvReview" targetRef="gwDecision"/>

    <exclusiveGateway id="gwDecision"/>
    <sequenceFlow sourceRef="gwDecision" targetRef="end-approved">
      <conditionExpression xsi:type="tFormalExpression">${decision == 'duyet'}</conditionExpression>
    </sequenceFlow>
    <sequenceFlow sourceRef="gwDecision" targetRef="end-rejected">
      <conditionExpression xsi:type="tFormalExpression">${decision != 'duyet'}</conditionExpression>
    </sequenceFlow>

    <endEvent id="end-approved" name="Đã duyệt"/>
    <endEvent id="end-rejected" name="Từ chối"/>
  </process>
</definitions>
```

Mỗi file mới trong kho mã cần dòng SPDX-License-Identifier với giá trị `Apache-2.0` (như ở trên) để `reuse lint` qua.

### Những id mà ứng dụng tin cậy

Form thì tự do, nhưng một số id được mã BFF và giao diện dùng chung, nên đổi là hỏng:

| Id | Dùng ở đâu |
|---|---|
| Biến `initiator` | BFF tự thêm khi sinh viên gửi: là username (MSSV) của người gửi. Hàm luật dùng để tra hồ sơ |
| `title` | Tiêu đề trong "Đề nghị của tôi" và hàng việc. Thiếu thì dùng tên quy trình |
| `note` | Ghi chú mà bước `ai-screen` cho AI đọc. Thiếu thì AI không có gì để đọc |
| `docType` | Nhãn loại giấy đưa cho AI để đối chiếu với ghi chú. Ví dụ trên không có nên nhãn loại giấy để trống; muốn AI đối chiếu loại giấy với ghi chú thì thêm `docType` kiểu `enum` |
| `decision` (`duyet`/`tu-choi`) | Nút "Duyệt N hồ sơ hợp lệ" gửi `decision = duyet` cho mọi hồ sơ có nhãn `hop-le`, ở mọi quy trình |
| Mã kết thúc `end-approved` | "Đề nghị của tôi" hiện "Đã duyệt" khi quy trình kết thúc ở đây, mọi mã khác hiện "Từ chối" |
| `topic` `ai-screen`, `issue-document` | Worker của BFF nhận việc theo topic này |

## Bước 3. Viết hàm luật (3 phút)

Luật nằm trong PostgreSQL. Tạo `app/sql/004_training_score.sql`:

```sql
-- SPDX-License-Identifier: Apache-2.0
CREATE OR REPLACE FUNCTION api.check_training_score(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE
  s api.students;
  reasons text[] := '{}';
BEGIN
  SELECT * INTO s FROM api.students WHERE student_id = p ->> 'initiator';
  IF NOT FOUND THEN
    reasons := array_append(reasons, 'Không tìm thấy sinh viên');
  ELSIF s.status <> 'dang-hoc' THEN
    reasons := array_append(reasons, 'Sinh viên không ở trạng thái đang học');
  END IF;
  RETURN jsonb_build_object('ok', cardinality(reasons) = 0, 'reasons', to_jsonb(reasons));
END $$;

REVOKE EXECUTE ON FUNCTION api.check_training_score(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.check_training_score(jsonb) TO app_service;

NOTIFY pgrst, 'reload schema';
```

Quy ước hàm luật:

- **Tên:** chỉ gồm `a-z` và `_` (BFF từ chối tên khác, kể cả chữ số), nằm trong schema `api`, trùng với giá trị `screeningRule` trong BPMN.
- **Đầu vào:** một tham số `p jsonb` là **tất cả biến của quy trình**: các trường form (`semester`, `title`, `note`, ...), `initiator`, `screeningRule`.
- **Đầu ra:** `{"ok": boolean, "reasons": [text, ...]}`. `ok = false` cho nhãn `khong-du-dieu-kien` kèm lý do bằng tiếng Việt; hồ sơ vẫn đến cán bộ, cán bộ được từ chối hoặc duyệt ngoại lệ. Luật không tự từ chối thay người.
- **Quyền:** `GRANT EXECUTE ... TO app_service` (BFF gọi bằng token `dxos-bff`), `REVOKE ... FROM PUBLIC`.
- **`NOTIFY pgrst, 'reload schema';`** ở cuối file để PostgREST thấy hàm mới. File chạy mỗi lần `docker compose up` nên dùng `CREATE OR REPLACE`.

Áp dụng ngay, không cần dựng lại ảnh:

```bash
docker compose run --rm app-migrate
```

Nên kèm một kiểm thử trong `app/sql/tests/` (mẫu: `002_students_test.sql`) và chạy `./scripts/test-sql.sh`.

## Bước 4. Triển khai (1 phút)

```bash
./scripts/deploy-process.sh app/processes/xac-nhan-drl.bpmn20.xml
```

Lệnh in `id` của bản triển khai. Triển khai lại cùng khóa sẽ tạo phiên bản mới; hồ sơ đang chạy giữ phiên bản cũ. Không cần khởi động lại ứng dụng. (Nếu bạn dựng lại ảnh `app`, BFF cũng tự triển khai các file trong `app/processes/` mà khóa của chúng chưa có trên nền tảng, nhưng không cập nhật khóa đã có.)

## Bước 5. Kiểm tra (1 phút)

Trên giao diện http://localhost:8000: đăng nhập `2280600001` (mật khẩu `DEMO_USER_PASSWORD` trong `.env`), mục **Tạo đề nghị** có thẻ "Xác nhận điểm rèn luyện" (nhấn **Làm mới** nếu chưa thấy), gửi một đề nghị. Đăng nhập `canbo.ctsv`, mục **Việc cần xử lý** có hồ sơ kèm nhãn AI. Đăng nhập `2280600002` (đang bảo lưu) và gửi thử: nhãn là "Không đủ điều kiện". Cán bộ không có thẻ này trong "Tạo đề nghị" vì `candidateStarterGroups` là `sinh-vien`.

Hoặc kiểm tra bằng lệnh:

```bash
set -a; . ./.env; set +a
TOKEN=$(curl -s http://localhost:8080/realms/dxos/protocol/openid-connect/token \
  -d grant_type=password -d client_id=dxos-web -d username=2280600001 \
  --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8000/api/processes | jq '.[] | {key, name}'
```

## Khi không thấy như mong đợi

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Lệnh `deploy-process.sh` lỗi | Chưa có `.env`, hoặc `jq`/`curl` chưa cài, hoặc XML sai (mở file bằng trình duyệt để thấy lỗi cú pháp) |
| Quy trình không hiện trong "Tạo đề nghị" | Vai trò của bạn không nằm trong `candidateStarterGroups` |
| Hồ sơ đến cán bộ nhưng không có nhãn AI | Worker lỗi (tên hàm sai, thiếu `GRANT`, hàm chưa nạp). Xem `docker compose logs app \| grep "worker failed"`. Sau 2 phút, hẹn giờ cũng đẩy hồ sơ sang cán bộ khi worker không chạy |
| Mọi hồ sơ đều "Không đủ điều kiện" | Hàm luật trả `ok = false`; kiểm tra `initiator` có trong `api.students` (nạp bằng `scripts/import-csv.sh`) |
| Hồ sơ có dòng "Trợ lý AI không khả dụng" | Ollama chưa tải xong model hoặc chưa chạy; luật vẫn quyết định, cán bộ tự đọc ghi chú |

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Demo JSON-LD trong 30 giây (luồng Đề nghị mua sắm)

PlacetFlow đã hỗ trợ sẵn xuất đồ thị tổ chức ra **JSON-LD** (và NGSI-LD) mà không cần cấu hình thêm:

- **Mã nguồn:** `app/server/ekg/ban-sao.js` (hàm tuần tự hóa `toJsonLd`) và `app/server/ekg/ban-sao-routes.js`.
- **API:** `GET /api/ban-sao/xuat?dang=jsonld` (tùy chọn `&ngay=YYYY-MM-DD`, có lọc quyền theo dòng RLS bằng token người gọi; mở cho vai trò `ban-giam-doc` và `quan-tri-quy-trinh`, giới hạn 6 lần/phút, tối đa 5.000 nút và 20.000 cạnh).
- **Giao diện có sẵn:** **Đồ thị tổ chức › Toàn cảnh** (`#/ban-sao`, nút **Tải JSON-LD** và liên kết **Xem trước tệp xuất**) và **Đồ thị tổ chức › Xem tệp** (`#/xem-tep`, đọc và kiểm tra ngay trong trình duyệt).
- **Đối tượng được xuất:** 17 loại thực thể của đồ thị (`Organization`, `Unit`, `Person`, `Role`, `Process`, `Step`, `Rule`, `DataSource`, `Request`, `Decision`, `Document`, `Budget`, `Vendor`, `Category`, `Record`, `Policy`, `Clause`, kèm `org:Membership` khi có chức vụ). Mã định danh của `Person`, `Vendor`, `Record` được băm có khóa HMAC-SHA256 nên không lộ tên đăng nhập hay mã số thuế.

---

## 1. Cách mở (30 giây trực tiếp trên bản demo)

Dùng sẵn cửa sổ đã đăng nhập tài khoản **`giamdoc`** (hoặc `qt.quytrinh`) tại `http://localhost:9080`:

1. Vào thanh bên **Đồ thị tổ chức › Xem tệp** (`#/xem-tep`) → bấm **Xem bản xuất JSON-LD hiện tại**.
   *(Hoặc từ **Đồ thị tổ chức › Toàn cảnh** `#/ban-sao`, bấm **Xem trước tệp xuất** để vào thẳng `#/xem-tep?xuat=jsonld`; nếu giám khảo muốn xem tệp `.jsonld` đầy đủ thì bấm **Tải JSON-LD**.)*
2. Chỉ nhanh khối **Từ vựng dùng trong tệp** ở đầu trang (đọc từ `@context`: W3C PROV, Dublin Core, W3C ORG, FOAF, SKOS, RDF Schema).
3. Ở ô **Tìm theo tên, định danh hoặc loại**, gõ **`máy in màu`** → bấm vào dòng duy nhất **Mua máy in màu cho phòng Marketing** (`Đề nghị`). Trên khung bên phải thấy ngay `@id`, `@type`, đồ thị liên kết (`Trỏ tới (5)`, `Được trỏ từ (2)`) và mở **Xem JSON gốc của mục này**.

Nếu cần gọi trực tiếp API (kèm `Authorization: Bearer <token>` của `giamdoc`):

```bash
curl -H "Authorization: Bearer $TOKEN" "http://localhost:9080/api/ban-sao/xuat?dang=jsonld" -o ban-sao.jsonld
```

---

## 2. Mẫu JSON-LD từ dữ liệu demo (`mua-sam`)

Trích nguyên vẹn phần `@context` và 3 nút liên kết của hồ sơ **Mua máy in màu cho phòng Marketing** (đề nghị `Request`, quyết định `Decision` và phiếu đã cấp `Document`) từ `GET /api/ban-sao/xuat?dang=jsonld`:

```json
{
  "@context": {
    "org": "http://www.w3.org/ns/org#",
    "prov": "http://www.w3.org/ns/prov#",
    "foaf": "http://xmlns.com/foaf/0.1/",
    "dct": "http://purl.org/dc/terms/",
    "dcat": "http://www.w3.org/ns/dcat#",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "owl": "http://www.w3.org/2002/07/owl#",
    "rdfs": "http://www.w3.org/2000/01/rdf-schema#",
    "xsd": "http://www.w3.org/2001/XMLSchema#",
    "placetflow": "urn:placetflow:ns:",
    "prov:generatedAtTime": {
      "@type": "xsd:dateTime"
    }
  },
  "@graph": [
    {
      "@id": "urn:placetflow:Request:pi:5775180b-e4d3-11f1-8568-ea605ee8f818",
      "@type": [
        "prov:Entity",
        "placetflow:Request"
      ],
      "rdfs:label": "Mua máy in màu cho phòng Marketing",
      "prov:generatedAtTime": "2026-11-20T11:21:27.49+00:00",
      "placetflow:sourceKind": "flowable",
      "placetflow:amount": 25000000,
      "placetflow:unit": "mkt",
      "placetflow:year": 2026,
      "placetflow:process": "mua-sam",
      "placetflow:category": "thiet-bi",
      "placetflow:submittedAt": "2026-11-20",
      "placetflow:status": "approved",
      "placetflow:sentBack": false,
      "placetflow:decidedAt": "2026-11-20",
      "placetflow:title": "Mua máy in màu cho phòng Marketing",
      "placetflow:chargedTo": [
        {
          "@id": "urn:placetflow:Budget:mkt:2026"
        }
      ],
      "dct:subject": [
        {
          "@id": "urn:placetflow:Category:thiet-bi"
        }
      ],
      "prov:wasAttributedTo": [
        {
          "@id": "urn:placetflow:Person:edaae022837af5dd"
        }
      ],
      "dct:conformsTo": [
        {
          "@id": "urn:placetflow:Process:mua-sam"
        }
      ],
      "placetflow:pays": [
        {
          "@id": "urn:placetflow:Vendor:2d184607fd5f3d8e"
        }
      ]
    },
    {
      "@id": "urn:placetflow:Decision:pi:5775180b-e4d3-11f1-8568-ea605ee8f818:0",
      "@type": [
        "prov:Activity",
        "placetflow:Decision"
      ],
      "rdfs:label": "Duyệt",
      "prov:generatedAtTime": "2026-11-20T11:16:50.08+00:00",
      "placetflow:sourceKind": "flowable",
      "placetflow:decision": "duyet",
      "placetflow:at": "2026-11-20",
      "placetflow:step": "Trưởng phòng duyệt",
      "prov:wasAssociatedWith": [
        {
          "@id": "urn:placetflow:Person:afd6b6196f167b8e"
        }
      ],
      "prov:used": [
        {
          "@id": "urn:placetflow:Request:pi:5775180b-e4d3-11f1-8568-ea605ee8f818"
        }
      ]
    },
    {
      "@id": "urn:placetflow:Document:9410787f-6953-47b0-9f47-320f92c782fa",
      "@type": [
        "prov:Entity",
        "placetflow:Document"
      ],
      "rdfs:label": "Phiếu 9410787f",
      "prov:generatedAtTime": "2026-11-20T11:16:55.15172+00:00",
      "placetflow:sourceKind": "view",
      "placetflow:issuedAt": "2026-11-20",
      "placetflow:revoked": false,
      "placetflow:template": "phieu-phe-duyet",
      "prov:wasDerivedFrom": [
        {
          "@id": "urn:placetflow:Request:pi:5775180b-e4d3-11f1-8568-ea605ee8f818"
        }
      ]
    }
  ]
}
```

---

## 3. Hai câu lời thoại giải thích `@context` và `@id`

1. **Giải thích `@context`:**
   > “Phần `@context` khai báo bảng ánh xạ sang các từ vựng chuẩn như W3C PROV (`prov:`) và Dublin Core (`dct:`), nên hệ thống khác đọc vào hiểu ngay hồ sơ *Mua máy in màu cho phòng Marketing* là một thực thể (`prov:Entity`) chạy theo quy trình mua sắm (`dct:conformsTo`), có mốc thời gian chuẩn `xsd:dateTime` (`prov:generatedAtTime`), đi qua hoạt động duyệt (`prov:Activity`) rồi sinh ra phiếu cấp (`prov:wasDerivedFrom`) mà không cần giải thích riêng từng trường.”

2. **Giải thích `@id`:**
   > “Còn `@id` `urn:placetflow:Request:pi:5775180b-e4d3-11f1-8568-ea605ee8f818` là mã định danh duy nhất gắn xuyên suốt hồ sơ này trong toàn đồ thị: từ chính đề nghị 25 triệu trỏ tới ngân sách Marketing (`urn:placetflow:Budget:mkt:2026`) và nhà cung cấp đã ẩn danh bằng mã băm, đến quyết định duyệt (`prov:used`) và `Phiếu 9410787f` (`prov:wasDerivedFrom`) đều trỏ ngược về đúng `@id` đó.”

*(Lưu ý khi bị hỏi: các `@id` hiện dùng lược đồ URN `urn:placetflow:...` để định danh ổn định khi trao đổi nội bộ, chưa phải URL HTTP công khai truy cập không đăng nhập.)*

---

## Kiểm chứng bằng JSON-LD 1.1 processor

Mẫu 3 nút ở mục 2 và toàn bộ tệp xuất thật từ `:9080` đã được kiểm bằng bộ xử lý W3C JSON-LD 1.1 (`jsonld.expand` và `jsonld.toRDF`, chuẩn N-Quads):

- **Mẫu 3 nút (`mua-sam`):** giãn đầy đủ 3/3 nút thành **39 bộ ba RDF (N-Quads)**, 0 lỗi, 0 thuộc tính bị rơi:
  - `prov:Entity` → `http://www.w3.org/ns/prov#Entity`, `prov:Activity` → `http://www.w3.org/ns/prov#Activity`
  - `dct:conformsTo` → `<http://purl.org/dc/terms/conformsTo> <urn:placetflow:Process:mua-sam>`
  - `prov:generatedAtTime` → literal có kiểu `http://www.w3.org/2001/XMLSchema#dateTime`
  - `placetflow:chargedTo` → `<urn:placetflow:ns:chargedTo> <urn:placetflow:Budget:mkt:2026>`
  - `Decision` nối về `Request` qua `<http://www.w3.org/ns/prov#used> <urn:placetflow:Request:pi:5775180b-e4d3-11f1-8568-ea605ee8f818>`
  - `Document` nối về `Request` qua `<http://www.w3.org/ns/prov#wasDerivedFrom> <urn:placetflow:Request:pi:5775180b-e4d3-11f1-8568-ea605ee8f818>`
- **Toàn bộ tệp xuất thật (`GET /api/ban-sao/xuat?dang=jsonld`, 1.788 nút):** giãn đủ 1.788/1.788 nút thành **24.052 N-Quads**, 0 lỗi.

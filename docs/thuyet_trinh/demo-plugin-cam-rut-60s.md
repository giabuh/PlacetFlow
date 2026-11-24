<!-- SPDX-License-Identifier: Apache-2.0 -->
# Demo cắm / rút plugin trong 45–60 giây (`mst-check` trên luồng Đề nghị mua sắm)

## 1. Plugin được chọn và cơ chế thật trong mã nguồn (`origin/dev`)

Trong các plugin hiện có trên `origin/dev` (`mst-check`, `sdt-chuan-hoa` trong danh mục và `mau-node` là mẫu khung khởi tạo), **`mst-check` — “Kiểm tra mã số thuế”** (`plugins/mst-check/`, `catalog/plugins/mst-check/1.0.0/plugin.json`) phù hợp nhất cho phần demo 45–60 giây vì có đủ bản kê khai + dịch vụ Python hoàn chỉnh và gắn trực tiếp vào trường bắt buộc **`mstNcc` (*Mã số thuế nhà cung cấp*)** của luồng **Đề nghị mua sắm** (`mua-sam`).

- **Chức năng plugin cung cấp:**
  - Kiểm tra chữ số kiểm tra của mã số thuế doanh nghiệp Việt Nam: 10 số, hoặc 13 số có mã chi nhánh khi đặt cấu hình `allowBranch = "yes"` (*Chấp nhận mã chi nhánh 13 số*).
  - Đọc duy nhất 1 đầu vào `taxCode` (*Mã số thuế*), trả 1 đầu ra `normalized` (*Mã số thuế đã chuẩn hoá*), rẽ 2 cổng `valid` (*Hợp lệ*) và `invalid` (*Không hợp lệ*), khai báo `egress: []` (*Không gửi dữ liệu ra ngoài*).
- **Có dùng MCP không?** **Không dùng MCP.**
- **Tên cơ chế thật trong mã nguồn:** **Plugin chạy ngoài lõi qua BFF làm môi giới (`pluginBroker`) kéo việc theo mô hình `external-worker` của Flowable** (`docs/adr/0012-plugin-ngoai-loi.md`, `app/server/plugins/broker.js`):
  1. **Hợp đồng khai báo:** tệp `plugin.json` theo JSON Schema 2020-12 (`docs/schema/plugin.schema.json`). Trên khung vẽ, mọi plugin đều dùng chung một loại khối `kind: 'plugin'` gắn topic `plugin.<id>.v<major>` — với `mst-check` bản `1.0.0` là **`plugin.mst-check.v1`** (`flowable:type="external-worker" flowable:topic="plugin.mst-check.v1"`).
  2. **Cách ly xác thực:** khi cài, BFF tạo client Keycloak riêng **`plugin-mst-check`** (`grant_type=client_credentials`, không vai trò người dùng). Hàm `authKind` và `verifyPlugin` (`app/server/infra/platform.js`) khóa cứng: token có `azp` bắt đầu bằng `plugin-` chỉ gọi được `/api/plugin/*` (trả `403` ở mọi `/api/*` khác), và token người dùng không gọi được `/api/plugin/*`.
  3. **Luồng gọi (OpenAPI 3.1 — `docs/schema/plugin-api.openapi.yaml`):** dịch vụ plugin (`plugins/mst-check/main.py`) chủ động gọi vào BFF qua cổng APISIX, không bao giờ gọi Flowable trực tiếp:
     - `POST /api/plugin/jobs/acquire` → `pluginBroker` kiểm `enabled`, lấy việc từ Flowable (`/workflow-jobs/acquire/jobs`, `lockOwner: "plugin-mst-check"`) và chỉ trao đúng `config` + `inputs` đã khai báo (không lộ `processInstanceId`, người gửi hay biến khác).
     - `POST /api/plugin/jobs/:jobId/complete` → `pluginBroker` đối chiếu `lockOwner`, kiểm chặt `{ port, writes }` bằng `checkResult` theo `plugin.json`, ghi biến `pl_<elementId>_port` và `pl_<elementId>_normalized` vào Flowable và ghi nhật ký `plugin_run`.
     - `POST /api/plugin/jobs/:jobId/fail` → báo lỗi có thử lại.
  4. **Cơ chế bật/tắt an toàn:** `POST /api/admin/plugins/:id/enable` và `/disable` (`app/server/plugins/routes.js`) bật/tắt tức thì không cần khởi động lại hệ thống. Danh mục khối khung vẽ (`GET /api/admin/builder/catalog` → `enabledPlugins` trong `app/server/plugins/registry.js`) chỉ cấp các plugin đang bật; khi tắt, kiểm tra sơ đồ (`checkGraph` → mã lỗi `plugin-missing`) và kiểm duyệt gói (`validatePackage` → `pluginTopics`) chặn triển khai, đồng thời `pluginBroker` trả `403 Plugin chưa được cài hoặc đang tắt` cho mọi lệnh gọi từ dịch vụ ngoài (hồ sơ đang chạy dừng chờ an toàn tại bước đó, không mất dữ liệu).

---

## 2. Chuẩn bị trước giờ trình bày (làm 1 lần, không tính vào 60 giây)

Giữ nguyên stack demo `http://localhost:9080`, mở sẵn **2 cửa sổ ẩn danh** đăng nhập 2 vai trò khác nhau:

1. **Cửa sổ 1 — tài khoản `qt.hethong` (vai trò `quan-tri-he-thong`):**
   - Vào thanh bên **Quản trị › Plugin** (`#/plugin`).
   - Nếu `mst-check` chưa có trong tab **Đã cài**: bấm **Cài plugin**, chọn tệp `plugins/mst-check/plugin.json` (hoặc cài từ tab **Danh mục**) → bấm **Xem trước** (để sẵn kiểm tra quyền đọc/ghi) → bấm **Cài** → đóng hộp thoại secret.
   - Đảm bảo dòng **Kiểm tra mã số thuế (`mst-check`, `1.0.0`)** đang ở trạng thái **`Đang bật`**.
2. **Cửa sổ 2 — tài khoản `qt.quytrinh` (vai trò `quan-tri-quy-trinh`):**
   - Vào **Thiết kế & vận hành › Quản lý quy trình** (`#/quan-ly`) → bấm **Mở** ở dòng **Đề nghị mua sắm** (`#/khung-ve/mua-sam`).
   - Kéo khối **Kiểm tra mã số thuế (`mst-check@1.0.0`)** từ nhóm **Plugin** (bảng khối bên trái) đặt vào sơ đồ sau bước **Bắt đầu**.
   - Bấm vào khối vừa kéo để mở thẻ **Thiết lập** bên phải:
     - **Cấu hình · Chấp nhận mã chi nhánh 13 số:** chọn **`Có`**.
     - **Dữ liệu gửi đi · Mã số thuế:** chọn **`Mã số thuế nhà cung cấp`** (`mstNcc`).
   - Nối hai cổng **`Hợp lệ`** (vào bước kiểm tra tiếp theo) và **`Không hợp lệ`** (vào kết thúc **Từ chối**).
   - **Giữ nguyên ở dạng bản nháp** (không bấm *Triển khai bản mới* để không làm thay đổi bản **Đề nghị mua sắm** đang dùng cho các phần demo khác trên `:9080`).

*(Tùy chọn nâng cao nếu muốn chạy thật qua container Python: ghi `PLUGIN_MST_SECRET=<secret>` và thêm `plugin-mst` vào `COMPOSE_PROFILES` trong `.env`, chạy `docker compose up -d --build plugin-mst`, rồi nạp quy trình mẫu `plugins/mst-check/example/kiem-tra-nha-cung-cap.bpmn20.xml` bằng nút **⇅ Nạp / Xuất**.)*

---

## 3. Kịch bản tự diễn tập trên sân khấu (45–60 giây)

Thực hiện **cùng một thao tác** (mở và kiểm tra khối **Kiểm tra mã số thuế** trên bản nháp **Đề nghị mua sắm**) ở hai trạng thái **Bật** và **Tắt**:

| Mốc | Cửa sổ & tài khoản | Bấm gì | Nhìn vào đâu để chỉ cho giám khảo |
|---|---|---|---|
| **0:00–0:20**<br>**Trạng thái 1: Đang BẬT (Cắm vào)** | **Cửa sổ 1** (`qt.hethong`, `#/plugin`) → chuyển **Cửa sổ 2** (`qt.quytrinh`, `#/khung-ve/mua-sam`) | 1. Chỉ nhanh dòng `mst-check` ở Cửa sổ 1.<br>2. Chuyển Cửa sổ 2, bấm vào khối **Kiểm tra mã số thuế** trên sơ đồ.<br>3. Bấm **▶ Chạy thử** trên thanh công cụ (chọn cổng `Hợp lệ` hoặc `Không hợp lệ`). | • Cửa sổ 1: nhãn xanh **`Đang bật`**.<br>• Cửa sổ 2, bảng khối bên trái: nhóm **`Plugin`** có sẵn **`Kiểm tra mã số thuế` (`mst-check@1.0.0`)**.<br>• Cửa sổ 2, thẻ **Thiết lập** bên phải: plugin chỉ nhận đúng 1 trường **`Mã số thuế nhà cung cấp`**, cấu hình **`Chấp nhận mã chi nhánh 13 số = Có`**, và dòng **`Không gửi dữ liệu ra ngoài`**.<br>• Chạy thử rẽ đúng nhánh `Hợp lệ` / `Không hợp lệ` và sinh mã số thuế đã chuẩn hoá. |
| **0:20–0:35**<br>**Rút ra an toàn** | **Cửa sổ 1** (`qt.hethong`, `#/plugin`) | 1. Bấm **`Tắt`** ở dòng `mst-check`.<br>2. Đọc hộp thoại **`Tắt plugin mst-check?`** (hệ thống tự liệt kê quy trình đang dùng nếu đã triển khai).<br>3. Bấm **`Tắt plugin`**. | • Nhãn chuyển ngay sang **`Đang tắt`**, nút đổi thành **`Bật`**.<br>• Không cần sửa mã nguồn, không phải khởi động lại hệ thống. |
| **0:35–0:55**<br>**Trạng thái 2: Đang TẮT (Rút ra)** | **Cửa sổ 2** (`qt.quytrinh`, `#/khung-ve/mua-sam`) | 1. Bấm **F5** tải lại bản nháp **Đề nghị mua sắm** → chọn **Vẽ tiếp bản nháp**.<br>2. Bấm lại vào khối **Kiểm tra mã số thuế** trên sơ đồ. | • Bảng khối bên trái: nhóm **`Plugin`** không còn `mst-check`.<br>• Thẻ **Thiết lập** bên phải: hiện nhãn vàng **`Plugin chưa cài hoặc đang tắt`**.<br>• Thanh kiểm tra báo lỗi **`Plugin chưa cài`** (`plugin-missing`: *“Cài hoặc bật lại plugin, hoặc thay khối”*) và **khóa nút `Triển khai bản mới`** — trong khi mọi bước còn lại của quy trình mua sắm vẫn giữ nguyên. |
| **0:55–1:00**<br>**Khôi phục (nếu cần)** | **Cửa sổ 1** (`qt.hethong`, `#/plugin`) | Bấm **`Bật`** ở dòng `mst-check`. | • Trở về **`Đang bật`** ngay lập tức, sẵn sàng cắm lại vào khung vẽ. |

---

## 4. Một câu giải thích “cắm / rút” bằng ngôn ngữ người dùng

> “Cắm plugin trên PlacetFlow giống như cắm thêm một thiết bị vào ổ cắm tiêu chuẩn: bật lên là khối *Kiểm tra mã số thuế* xuất hiện sẵn trong quy trình mua sắm và chỉ được đọc đúng ô mã số thuế mà quản trị cho phép; tắt đi để rút ra thì lõi tự khóa đường gọi và cảnh báo ngay trên sơ đồ, không làm ảnh hưởng hay phải sửa phần mềm chính.”

---

## 5. Ảnh dự phòng (dùng nếu mạng hoặc sân khấu trục trặc)

![Minh họa cắm và rút plugin mst-check trên Đề nghị mua sắm](anh/demo-plugin-cam-rut-mst-check.png)

<!-- SPDX-License-Identifier: Apache-2.0 -->
# Upload preview: read a BPMN/DMN package in the six designer steps before deploying

Date: 2026-11-03. Status: approved in conversation, awaiting written-spec review.

## 1. Goal

A process administrator who uploads a hand-written package (1 `.bpmn20.xml` + its `.dmn` files) on **Quản lý quy trình**
today gets one button, "Kiểm tra và triển khai": the package is validated and deployed in one step, and afterwards a
hand-written process opens only as "Chỉ xem" (a diagram and one sentence). The owner wants to **see what a file does, laid
out in the same six steps as the designer, before it is deployed**, then choose to deploy or cancel.

Success: on a clean install, uploading `de-nghi-chung` or the two sample packages (`xin-nghi-phep`, `de-nghi-mua-sam`)
shows six readable steps and a diagram, nothing is deployed until **Triển khai** is pressed, and what is deployed is
byte-for-byte what was previewed.

## 2. Decisions

| Question | Decision | Why |
|---|---|---|
| Preview or edit? | Read-only preview. No reverse-parsing into the editable designer | Most hand-written shapes (e.g. de-nghi-chung's two alternative approvers at one gateway) cannot be expressed as a designer spec; a reverse-parse would either fall back to view-only for most files or open a form that says something other than the BPMN runs (`builder-routes.js:49` forbids that). Designer-made files already reopen editable through the embedded spec |
| Where is the package read? | On the server, in a new pure module reusing `definition.js`, `progress.js`, `templates.js` | Web code cannot import server code; a second parser in the browser would drift |
| Invalid package | Show the problem list (and the diagram if the XML parses); no six steps, no **Triển khai** | Six steps of a package the validator refuses would read as a working process |
| What is deployed | The strings read into memory when the files were chosen, sent to the existing deploy route | The file on disk may change between preview and deploy |
| Export button for designer-made processes | Not in scope | Not asked for |

## 3. What the administrator sees

1. **Quản lý quy trình → Tải tệp BPMN/DMN**: the button "Kiểm tra và triển khai" becomes **Xem trước**. Choosing files reads
   their text into memory at once.
2. **Valid package** → the upload box is replaced by the preview, laid out like the designer:
   - a header with the process name, and either "Quy trình mới" or "Sẽ thay phiên bản N · M hồ sơ đang chạy giữ bản cũ";
   - `UiFormSteps` with the six designer steps (no error counts), **Bước trước** / **Bước sau**;
   - the read-only content of the selected step;
   - `FlowDiagram` beside it on wide screens (≥ 760 px), below the content on narrow ones;
   - a line saying whether the process will open in the designer after deploying (file carries a matching designer spec)
     or view-only;
   - when `checkUploadedSpec` would strip the embedded spec: a warning **before** deploying, with its reason (today it is
     only shown after);
   - **Hủy** (back to the upload box, memory cleared) and **Triển khai**.
3. **Invalid package** → an error alert with each problem on its own line, the diagram if the BPMN parsed, and
   **Chọn tệp khác**. A 403 (another group manages the process, or the new process names a group the uploader is not in)
   shows as an error the way the upload does today.
4. **Triển khai** → the existing upload route with the in-memory strings; on success the same toast, list refresh and
   stripped-spec alert as today, and the preview closes.

### 3.1 Step contents

All labels come from the catalog (`api.vai_tro.ten`, `api.nguon_du_lieu` `nhan` / `phong_ban` / `cot.*.nhan`,
`templateLabel`) and the form (`formProperty` `name`, enum `value` names). A code without a label shows raw. Sentence
words use the organization's terms (`T(terms, …)` from `terms.js`, as `overview.js` does); no school words.

1. **Thông tin chung**: name, key, description (`moTa`), department (`phongBan`), who may send (`candidateStarterGroups`
   labels; none = "Mọi người"), managing groups (`quanLyNhom` labels), new or replacing version N with M running.
2. **Mục cần điền**: the start form: label, kind (Chữ / Số / Danh sách with its options), required or not.
3. **Nguồn dữ liệu**: lookups in run order: source label · department, and "tra theo <column label> = <value label>"
   where the value is `initiator` ("người gửi" in terms), a form field label, or an earlier lookup's column label.
   None → "Không tra dữ liệu nào".
4. **Luật**: one card per DMN decision: name, purpose ("Luật điều kiện" when it is `screeningRule`; "Chọn cấp duyệt" when an
   output is `capDuyet`; otherwise "Bảng luật"), how rows are picked in words (FIRST "dòng đầu tiên khớp", COLLECT "mọi dòng
   khớp", UNIQUE "đúng một dòng khớp"), and a table: input labels → output labels, one row per rule. An entry `-` reads
   "bất kỳ"; `== true` on `<l>_found` reads "tìm thấy" / "không tìm thấy"; numbers in Vietnamese format (5.000.000);
   string outputs unquoted. None → "Không có bảng luật".
5. **Cấp duyệt**: every `userTask` in breadth-first order from the start event over `flowGraph`:
   - review step (has a `decision` field): name; who approves: fixed group labels, or "theo cột <column label> của
     <source label>" for `${<lookup>_<column>}`; the decisions it offers (enum names of `decision`); and **when** it is
     reached: the condition text of each incoming sequence flow that has one, "các trường hợp còn lại" for a gateway's
     default flow (one hop only; deeper routing is read on the diagram);
   - supplement step (`assignee="${initiator}"`): "<nguoiGui> bổ sung", with its incoming conditions;
   - boundary timers: "Bước <name> chưa xong sau <2 phút> thì đi tiếp" (ISO-8601 duration in words).
6. **AI và văn bản**: AI on or off (`screeningConfig`); when on: criteria lines, normal lines, fields read (labels),
   lookups used as context (source labels), whether the attachment is read. Document template label; budget ledger
   (`ledgerAmount` / `ledgerUnit` labels) or "Không ghi sổ ngân sách".

**Condition text.** The validator only lets `${<ident> <op> <literal>}` through (`validate.js` `COMPARE`). Rendered as
"<label> <op word> <value>" with the six operator words of `form-state.js` `OP_LABEL` (copied to the server, as web and
server share no code). Label of `<ident>`: form field label; `decision` → "<nguoiDuyet> chọn <decision name>" (op `==`);
`<l>_found` → "tìm thấy / không tìm thấy trong <source label>"; `<l>_<col>` → "<column label> (<source label>)"; a DMN output
→ its `label` attribute or name; anything else raw. Value: enum option name for an enum field, Vietnamese number format,
string unquoted.

## 4. Server

### 4.1 `app/server/preview.js` (new, pure, no network)

`previewPackage({ bpmn, dmns }, { sources, roles, templates, terms })`, called only after `validatePackage` passed.
Returns:

```js
{
  key, name,
  steps: {
    info: { name, key, description, department, starters: [{ code, label }], managers: [{ code, label }] },
    fields: [{ id, label, kind: 'string' | 'long' | 'enum', options: [{ id, label }], required }],
    lookups: [{ name, source: { view, label, department }, column: label, from: label }],
    rules: [{ key, name, purpose: 'condition' | 'approval-level' | 'other', picks: text,
              inputs: [label], outputs: [label], rows: [{ when: [text], then: [text] }] }],
    approvals: [{ id, name, kind: 'review' | 'supplement', who: { groups: [label] } | { column: label, source: label } | null,
                  decisions: [label], when: [text] }],
    timers: [text],
    ai: null | { criteria: [text], normal: [text], fields: [label], context: [label], attachment: boolean },
    document: { template: { code, label }, ledger: null | { amount: label, unit: label } },
  },
}
```

Reuses `parseXml`, `dataObjects`, `processMeta`, `startForm`, `parseLookups`, `screeningConfig`, `flowGraph`, `templateLabel`.
Small helpers it needs (condition text, duration words, number format) live in this module.

### 4.2 Route `POST /api/admin/processes/preview`

Same body and limit as `POST /api/admin/processes` (`{ files: [{ name, content }] }`, 3 MB). Order:

1. `requireAdmin`; the body check, extracted from the upload route into one function both routes call, same message.
2. `loadSources`; `checkUploadedSpec` → `specStripped` and the files that would deploy.
3. `ownershipRefusal` on those files → 403 as today.
4. The package checks `deployPackage` runs before touching Flowable (exactly one `.bpmn20.xml`, only `.dmn` otherwise, no
   `nhap_` file name), extracted into one function both call; then `validatePackage`.
5. Any `HttpError` 400 from steps 3–4 (parse, package or validator) → `200 { ok: false, problems, graph }`: `problems` is the
   message split on `'; '` (the validator joins up to 10 that way); `graph` is `graphJson(flowGraph(parseXml(bpmn)))` or
   null when the BPMN does not parse.
6. Read-only Flowable calls: latest definition of the key (version) and running instance count
   (`/workflow/runtime/process-instances?processDefinitionKey=…&size=1`, as `builder-routes.js` does); roles from
   `/data/vai_tro`; terms from `loadConfig(gw, svc, req.log)` as the other routes do.
7. `200 { ok: true, key, name, replaces: null | { version, running }, specStripped, opensInDesigner, steps, graph }`.
   `opensInDesigner`: the file carries a `dxos:spec` and it was not stripped.

The route writes nothing: no deployment, no DMN upload. The deploy route is unchanged apart from the two extractions and
keeps validating everything itself.

## 5. Web

- `Admin.vue`: on file change, read every file's text into a `payload` ref. **Xem trước** calls the preview route through
  `run(...)`; the result goes to a `preview` ref. **Triển khai** posts `payload` (not the files again) to the existing
  route; the rest of `upload()` (toast, `stripped`, list reload) stays. **Hủy** / **Chọn tệp khác** clear `preview`,
  `payload` and the file input.
- New `app/web/src/screens/UploadPreview.vue` (props: the preview result, the roles; emits `deploy`, `cancel`). Split per
  step into `app/web/src/screens/upload-preview/` only if it grows past ~250 lines. Uses `UiFormSteps`, `UiPanel`,
  `UiAlert`, `UiBadge`, `UiButton`, `FlowDiagram`, and `T()` / `t()` for every organization word. At 390 px: no sideways
  page scroll, the step strip scrolls inside its frame, the diagram sits below the content.
- `app/web/dev/api.mock.js` + `fixtures.js`: the new route for `npm run dev:mock`, with a valid and an invalid fixture,
  mirroring the real route; `parity.test.js` covers it the way it covers `/api/admin/processes`. `shots.mjs` and the guides
  that say "Kiểm tra và triển khai" follow the new button.

## 6. Error handling

| Case | Result |
|---|---|
| Body not 1–10 named text files | 400, same message as the upload route |
| Not a process administrator | 403 `NOT_ADMIN` |
| Another group manages the key / new key for a group the uploader is not in | 403 with `uploadRefusal`'s message |
| XML unreadable, wrong file set, `nhap_` name, validator refusal | 200 `ok: false` with problems |
| Flowable or PostgREST unreachable during step 6 | 502 as other admin routes; the upload box stays with the files in memory |
| Someone deploys the same key between preview and deploy | Deploy proceeds as today; "Sẽ thay phiên bản N" may be stale (accepted) |

## 7. Testing

- `app/server/preview.test.js`: `previewPackage` on the bundled `xac-nhan-sinh-vien`, `duyet-de-cuong`, `duyet-to-trinh`
  (demo `SOURCES`) and `app/examples/de-nghi-chung` (`BASE_SOURCES`): fields with options, lookup sentences, DMN rows
  (`-`, `_found`, number format, outputs), approvers by fixed group and by column, the condition that sends
  `duyet-to-trinh` to Ban Giám đốc, supplement step, timer text, AI block and template label; a process with no lookups,
  no rules and no AI gives the three empty states.
- Route test (the pattern of `builder-routes.test.js`): valid package → `ok: true` with six steps and `replaces`; package
  with a `scriptTask` → `ok: false` with that problem and a graph; unparseable BPMN → `ok: false`, `graph: null`; ownership
  refusal → 403; the stub gateway records **no** POST/PUT/DELETE to `/workflow*`.
- Web tests (`mountSfc` / `renderSfc`): steps 1 and 5 render from a fixture; Xem trước → Triển khai sends the in-memory
  payload; `ok: false` shows each problem and no **Triển khai**; a stripped-spec warning shows before deploy.
- `npm test` passes; manual check on `npm run dev:mock` at 1440 px and 390 px; on the running clean install, preview and
  deploy `de-nghi-chung` and the two sample packages in `~/Downloads/dxos-bpmn-thu/`.

## 8. Not in scope / known limits

- Editing an uploaded file in the designer; reverse-parsing BPMN into a spec.
- An export/download button.
- Accepting Camunda Modeler / Signavio output (`<incoming>`, lanes): the validator still refuses it.
- The deploy-time 409 "một số luật đã có trên nền tảng" is not predicted by the preview.
- Conditions are described one hop from a gateway; multi-gateway routing is read on the diagram.

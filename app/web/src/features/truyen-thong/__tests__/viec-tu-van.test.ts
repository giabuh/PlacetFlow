// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reactive } from 'vue'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH } from '../../../core/run.ts'
import { toasts } from '../../../ui/toast.ts'
import { quyetDinhTuNut } from '../truyen-thong.ts'

type ApiCall = { method: string; path: string; body?: unknown }

function makeConsultTask(overrides: Record<string, unknown> = {}) {
  return {
    id: 'task-tv-1',
    processInstanceId: 'pi-tv-1',
    taskDefinitionKey: 'tuVanBinhThanh',
    name: 'Tư vấn khách · Bình Thạnh',
    process: 'Ghi danh học viên',
    processKey: 'ghi-danh-hoc-vien',
    initiator: 'tro-ly-tiep-nhan',
    ownRequest: false,
    mode: 'review',
    needsPasskey: false,
    form: [
      {
        id: 'decision',
        name: 'Quyết định',
        type: 'enum',
        writable: true,
        required: true,
        value: '',
        enumValues: [
          { id: 'duyet', name: 'Duyệt' },
          { id: 'tu-choi', name: 'Từ chối' },
        ],
      },
      { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false, value: '' },
    ],
    details: [
      { id: 'title', name: 'Tiêu đề', value: 'Khách Hoàng Thành - Fullstack AI' },
      { id: 'hoTenKhach', name: 'Họ tên khách', value: 'Hoàng Thành' },
      { id: 'sdt', name: 'Số điện thoại', value: '' },
      { id: 'sanPham', name: 'Sản phẩm', value: 'Fullstack AI' },
      { id: 'chiNhanh', name: 'Chi nhánh', value: 'Bình Thạnh' },
      { id: 'nhuCau', name: 'Nhu cầu', value: 'Giảm cho em 30% luôn được không' },
      { id: 'nguonKenh', name: 'Nguồn kênh', value: 'messenger' },
      { id: 'senderId', name: 'Mã khách trên kênh', value: 'sb_thanh_01' },
      { id: 'lyDoCanNguoi', name: 'Lý do cần người', value: 'Khách xin giảm 30% ngoài mức EKG (15% nhóm 2)' },
    ],
    ai: null,
    ruleReasons: null,
    issueError: null,
    escalation: null,
    lastComment: null,
    changes: [],
    revisions: [],
    linked: [],
    rule: null,
    staffData: [],
    ghi: [],
    ...overrides,
  }
}

function makeMockApi(opts: {
  assignee?: string
  toi?: string
  claimConflict?: string
  suggestedReply?: string
  altSuggestedReply?: string
  hoTroNotFound?: boolean
  hoTroPayload?: Record<string, unknown>
  lich?: Array<Record<string, unknown>>
} = {}) {
  const calls: ApiCall[] = []
  let currentAssignee = opts.assignee ?? ''
  const toi = opts.toi ?? 'nv.linh'
  const suggestion = opts.suggestedReply ?? 'Chào bạn, khóa Fullstack AI có học phí 9.800.000đ, giảm 15% khi đi nhóm 2 ạ.'
  const altSuggestion = opts.altSuggestedReply ?? 'Dạ hiện học một mình chưa áp dụng mức 30%, nhưng bạn có thể rủ thêm 1 bạn để nhận ưu đãi 15% ạ.'

  const makeRow = (taskId: string, senderId: string, hoTen: string, nguoiGiu: string) => ({
    senderId,
    hoTen,
    sanPham: 'Fullstack AI',
    chiNhanh: 'Bình Thạnh',
    lyDo: 'Khách xin giảm 30% ngoài mức EKG',
    tinCuoi: 'Giảm cho em 30% luôn được không?',
    tinCuoiLuc: '2026-12-20T04:50:00.000Z',
    choTu: '2026-12-20T04:45:00.000Z',
    nguoiGiu,
    taskId,
    processInstanceId: 'pi-tv-1',
    nhom: ['tu-van-binh-thanh'],
    sdt: '',
  })

  const callApi = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ method, path, body: init.body })

    if (method === 'GET' && path === '/truyen-thong/viec-tu-van') {
      const row1 = makeRow('task-tv-1', 'sb_thanh_01', 'Hoàng Thành', currentAssignee)
      const row2 = makeRow('task-tv-2', 'sb_lan_02', 'Ngọc Lan', currentAssignee === toi ? toi : '')
      return {
        toi,
        laQuanLy: false,
        dangGiu: currentAssignee === toi ? [row1, row2] : [],
        choNhan: currentAssignee === toi ? [] : [row1, row2],
      }
    }

    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_thanh_01') {
      return {
        row: makeRow('task-tv-1', 'sb_thanh_01', 'Hoàng Thành', currentAssignee),
        messages: [
          {
            id: 'm1',
            bai_id: null,
            external_id: null,
            loai: 'messenger',
            chieu: 'vao',
            che_do: 'sandbox',
            sender_id: 'sb_thanh_01',
            sender_name: 'Hoàng Thành',
            noi_dung: 'Khóa Fullstack AI học phí bao nhiêu ạ?',
            phan_hoi: null,
            kiem_soat_ok: true,
            canh_bao: [],
            da_xu_ly: true,
            tao_luc: '2026-12-20T04:40:00.000Z',
          },
          {
            id: 'm2',
            bai_id: null,
            external_id: null,
            loai: 'messenger',
            chieu: 'ra',
            che_do: 'sandbox',
            sender_id: 'sb_thanh_01',
            sender_name: 'Trả lời tự động',
            noi_dung: 'Dạ học phí 9.800.000đ, đang giảm 15% khi đăng ký nhóm 2 ạ.',
            phan_hoi: null,
            kiem_soat_ok: true,
            canh_bao: [],
            da_xu_ly: true,
            tao_luc: '2026-12-20T04:41:00.000Z',
          },
          {
            id: 'm3',
            bai_id: null,
            external_id: null,
            loai: 'messenger',
            chieu: 'ra',
            che_do: 'sandbox',
            sender_id: 'sb_thanh_01',
            sender_name: 'Trả lời tự động',
            noi_dung: 'Dạ được ạ, bên em hỗ trợ giảm 30%...',
            phan_hoi: null,
            kiem_soat_ok: false,
            canh_bao: [{ loai: 'phan-tram-sai', giaTri: '30%', lyDo: 'Vượt mức giảm EKG 15%' }],
            da_xu_ly: true,
            tao_luc: '2026-12-20T04:45:00.000Z',
          },
        ],
        khach: {
          id: '11111111-1111-4111-8111-111111111111',
          bai_id: null,
          tuong_tac_id: null,
          sender_id: 'sb_thanh_01',
          ho_ten: 'Hoàng Thành',
          sdt: '',
          san_pham: 'Fullstack AI',
          chi_nhanh: 'Bình Thạnh',
          nhu_cau: 'Giảm cho em 30%',
          che_do: 'sandbox',
          quy_trinh: 'ghi-danh-hoc-vien',
          process_instance_id: 'pi-tv-1',
          giai_doan: 'da-mo-ho-so',
          tao_luc: '2026-12-20T04:45:00.000Z',
        },
        lich: opts.lich ?? [
          {
            id: 'cs-1',
            sender_id: 'sb_thanh_01',
            buoc: 1,
            loai: 'messenger',
            tieu_de: 'Nhắc nhẹ sau 3 giờ',
            noi_dung: 'Anh/chị cần thêm thông tin lịch học không ạ?',
            gui_luc: '2026-12-20T08:00:00.000Z',
            trang_thai: 'tam-dung',
            ket_qua: 'Tư vấn viên đang phụ trách',
            nguoi_phu_trach: '',
          },
        ],
        laQuanLy: false,
        toi,
      }
    }

    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_thanh_01/ho-tro') {
      if (opts.hoTroNotFound) {
        const err = new Error('Not found') as Error & { status?: number }
        err.status = 404
        throw err
      }
      return opts.hoTroPayload ?? {
        viSao: 'Khách xin giảm 30% khi học một mình. EKG chỉ có giảm 15% cho nhóm 2.',
        tomTat: 'Đã được báo đúng giá 9.800.000đ. Học một mình, muốn giảm sâu. Chưa có SĐT.',
        cachXuLy: {
          buoc: [
            'Không hứa mức giảm không có trong EKG.',
            'Gợi ý ưu đãi đang có: rủ thêm 1 bạn để được giảm 15%.',
            'Mời học thử buổi đầu, xin SĐT để gửi lịch.',
          ],
          nguon: 'Quy chế truyền thông · Ưu đãi và giảm giá',
        },
        goiY: suggestion,
        tinhHuong: 'xin-giam-gia',
      }
    }

    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_thanh_01/goi-y') {
      return { goiY: opts.hoTroNotFound ? suggestion : altSuggestion }
    }

    if (method === 'POST' && path === '/truyen-thong/viec/task-tv-1/nhan') {
      if (opts.claimConflict) {
        currentAssignee = opts.claimConflict
        const err = new Error(`${opts.claimConflict} vừa nhận khách này`) as Error & { status?: number }
        err.status = 409
        throw err
      }
      currentAssignee = toi
      return { ok: true, taskId: 'task-tv-1', nguoiGiu: toi, senderId: 'sb_thanh_01' }
    }

    if (method === 'POST' && path === '/truyen-thong/viec/task-tv-1/gui') {
      return { ok: true, daGuiFb: false, senderId: 'sb_thanh_01' }
    }

    if (method === 'POST' && path === '/truyen-thong/viec/task-tv-1/bo-nhan') {
      currentAssignee = ''
      return { ok: true, taskId: 'task-tv-1', senderId: 'sb_thanh_01' }
    }

    if (method === 'PATCH' && path === '/truyen-thong/khach/11111111-1111-4111-8111-111111111111') {
      return { khach: { id: '11111111-1111-4111-8111-111111111111', sdt: (init.body as { sdt?: string })?.sdt ?? '' } }
    }

    if (method === 'POST' && path === '/tasks/task-tv-1') {
      return { ok: true }
    }

    if (method === 'POST' && path === '/truyen-thong/viec/task-tv-1/da-quyet') {
      return { ok: true, senderId: 'sb_thanh_01', giaiDoan: 'da-bao-gia', chamSoc: (init.body as { chamSoc?: string })?.chamSoc ?? 'khong' }
    }

    if (method === 'GET' && path.endsWith('/impact')) {
      const err = new Error('Không áp dụng tác động') as Error & { status?: number }
      err.status = 404
      throw err
    }

    return {}
  }

  return { callApi, calls }
}

async function flush(page: MountedPage, times = 4) {
  for (let i = 0; i < times; i++) await page.settle()
}

test('quyetDinhTuNut maps the 3 decision buttons to Flowable decision + chamSoc flags', () => {
  assert.deepEqual(quyetDinhTuNut('chot'), { decision: 'duyet', chamSoc: 'khong' })
  assert.deepEqual(quyetDinhTuNut('hen-lai'), { decision: 'tu-choi', chamSoc: 'co' })
  assert.deepEqual(quyetDinhTuNut('khong-tiep-tuc'), { decision: 'tu-choi', chamSoc: 'khong' })
})

test('(a) unassigned consult task disables composer, shows "Nhận khách", and claiming calls POST /truyen-thong/viec/:id/nhan', async () => {
  const { callApi, calls } = makeMockApi({ assignee: '' })
  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page)

  const composer = page.need('vtv-composer')
  assert.equal(Boolean(composer.props.disabled), true, 'composer must be disabled before claiming')
  assert.ok(page.el('vtv-nhan-khach'), 'Nhận khách button must be visible when unassigned')
  assert.equal(Boolean(page.need('vtv-btn-chot').props.disabled), true, 'decision buttons disabled before claiming')

  await page.click('vtv-nhan-khach')
  await flush(page)

  assert.ok(
    calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/viec/task-tv-1/nhan'),
    'claiming must POST /truyen-thong/viec/task-tv-1/nhan',
  )
  assert.equal(Boolean(page.need('vtv-composer').props.disabled), false, 'composer enables after claiming')
  assert.match(page.text, /Trả lời tự động tạm dừng/)
  page.unmount()
})

test('(b) assigned consult task allows typing and sending via POST /truyen-thong/viec/:id/gui', async () => {
  const { callApi, calls } = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh' })
  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page)

  assert.equal(page.el('vtv-nhan-khach'), null, 'Nhận khách hidden once held by current user')
  assert.equal(Boolean(page.need('vtv-composer').props.disabled), false)

  await page.input('vtv-composer', 'Chào bạn, mình hỗ trợ đăng ký nhóm 2 giảm 15% nhé!')
  await page.click('vtv-gui')
  await flush(page)

  const sendCall = calls.find((c) => c.method === 'POST' && c.path === '/truyen-thong/viec/task-tv-1/gui')
  assert.ok(sendCall, 'sending must POST /truyen-thong/viec/task-tv-1/gui')
  assert.deepEqual(sendCall.body, { noiDung: 'Chào bạn, mình hỗ trợ đăng ký nhóm 2 giảm 15% nhé!' })
  page.unmount()
})

test('(c) clicking "Hẹn lại" posts decision:tu-choi + chamSoc:co to /tasks/:id then /da-quyet and emits done', async () => {
  const { callApi, calls } = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh' })
  let refreshed = 0
  let doneCount = 0
  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi,
    onDone: () => { doneCount++ },
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => { refreshed++ } },
  })
  await flush(page)

  await page.input('vtv-comment', 'Khách hẹn cuối tuần suy nghĩ')
  await page.click('vtv-btn-hen-lai')
  await flush(page)

  const taskPost = calls.find((c) => c.method === 'POST' && c.path === '/tasks/task-tv-1')
  const hookPost = calls.find((c) => c.method === 'POST' && c.path === '/truyen-thong/viec/task-tv-1/da-quyet')
  assert.ok(taskPost, 'must call POST /tasks/task-tv-1')
  assert.deepEqual(taskPost.body, {
    values: { decision: 'tu-choi', comment: 'Khách hẹn cuối tuần suy nghĩ' },
    chamSoc: 'co',
  })
  assert.ok(hookPost, 'must call POST /truyen-thong/viec/task-tv-1/da-quyet')
  assert.deepEqual(hookPost.body, { chamSoc: 'co' })
  assert.ok(calls.indexOf(taskPost) < calls.indexOf(hookPost), '/tasks/:id must run before /da-quyet')
  assert.equal(refreshed, 1)
  assert.equal(doneCount, 1)
  page.unmount()
})

test('(d) clicking "Chốt" sends decision:duyet + chamSoc:khong and "Không tiếp tục" sends decision:tu-choi + chamSoc:khong', async () => {
  const mock1 = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh' })
  const page1 = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi: mock1.callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page1)
  await page1.click('vtv-btn-chot')
  await flush(page1)

  const chotTask = mock1.calls.find((c) => c.method === 'POST' && c.path === '/tasks/task-tv-1')
  const chotHook = mock1.calls.find((c) => c.method === 'POST' && c.path === '/truyen-thong/viec/task-tv-1/da-quyet')
  assert.deepEqual(chotTask?.body, { values: { decision: 'duyet', comment: '' }, chamSoc: 'khong' })
  assert.deepEqual(chotHook?.body, { chamSoc: 'khong' })
  page1.unmount()

  const mock2 = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh' })
  const page2 = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi: mock2.callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page2)
  await page2.click('vtv-btn-khong-tiep-tuc')
  await flush(page2)

  const stopTask = mock2.calls.find((c) => c.method === 'POST' && c.path === '/tasks/task-tv-1')
  const stopHook = mock2.calls.find((c) => c.method === 'POST' && c.path === '/truyen-thong/viec/task-tv-1/da-quyet')
  assert.deepEqual(stopTask?.body, { values: { decision: 'tu-choi', comment: '' }, chamSoc: 'khong' })
  assert.deepEqual(stopHook?.body, { chamSoc: 'khong' })
  page2.unmount()
})

test('(e) TroLyHoTro fetches /ho-tro (4 blocks + Quy chế source), "Đưa vào ô trả lời" fills composer, and "Câu khác" calls /goi-y', async () => {
  const reply = 'Chào bạn, khóa Fullstack AI có học phí 9.800.000đ, giảm 15% cho nhóm 2 ạ.'
  const alt = 'Bạn có thể rủ thêm 1 bạn để hưởng ưu đãi 15% theo bảng giá EKG ạ.'
  const { callApi, calls } = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh', suggestedReply: reply, altSuggestedReply: alt })
  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page)

  assert.ok(
    calls.some((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai/sb_thanh_01/ho-tro'),
    'TroLyHoTro must fetch GET /ho-tro on mount',
  )
  assert.match(page.text, /Vì sao có việc này/)
  assert.match(page.text, /Đã được báo đúng giá 9\.800\.000đ/)
  assert.match(page.text, /Cách xử lý theo Quy chế/)
  assert.match(page.text, /Không hứa mức giảm không có trong EKG/)
  assert.match(page.text, /Nguồn: Quy chế truyền thông · Ưu đãi và giảm giá/)
  assert.match(page.text, /9\.800\.000đ/)

  await page.click('tt-dung-goi-y')
  await flush(page)
  assert.equal(page.need('vtv-composer').value, reply)

  // Clicking "Câu khác" calls POST /goi-y and updates suggestion while preserving Quy chế guide
  await page.click('tt-goi-y-khac')
  await flush(page)
  assert.ok(
    calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/hoi-thoai/sb_thanh_01/goi-y'),
    '"Câu khác" must call POST /goi-y',
  )
  assert.match(page.text, /rủ thêm 1 bạn để hưởng ưu đãi 15%/)
  assert.match(page.text, /Nguồn: Quy chế truyền thông · Ưu đãi và giảm giá/)
  page.unmount()

  // Graceful fallback when /ho-tro returns 404 -> falls back to POST /goi-y
  const fb = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh', suggestedReply: reply, hoTroNotFound: true })
  const fbPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi: fb.callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(fbPage)
  assert.ok(fb.calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/hoi-thoai/sb_thanh_01/goi-y'))
  assert.match(fbPage.text, /9\.800\.000đ/)
  fbPage.unmount()
})

test('TaskDetail activates ViecTuVan only when kenhKhachQuyTrinh matches processKey; preserves TroLyHoTro across tab switches', async () => {
  const { callApi, calls } = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh' })
  const navLog: Array<[string, Record<string, unknown>]> = []
  const page = await mountSfc('features/requests/TaskDetail.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    kenhKhachQuyTrinh: 'ghi-danh-hoc-vien',
    busy: '',
    callApi,
    provide: {
      [NAVIGATE]: (name: string, params: Record<string, unknown> = {}) => navLog.push([name, params]),
      [REFRESH]: async () => {},
    },
  })
  await flush(page)

  assert.ok(page.el('vtv-workspace'), 'TaskDetail must render ViecTuVan when kenhKhachQuyTrinh matches processKey')
  assert.match(page.text, /Việc tư vấn của tôi/)
  assert.match(page.text, /Hoàng Thành/)

  const hoTroBefore = calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai/sb_thanh_01/ho-tro').length
  assert.equal(hoTroBefore, 1)

  // Switch to Thông tin khách, then Chăm sóc, then back to Hỗ trợ: read-only nurture steps, NO duplicate /ho-tro fetch
  await page.click('vtv-tab-khach')
  await flush(page)
  await page.click('vtv-tab-cham-soc')
  await flush(page)
  assert.match(page.text, /Nhắc nhẹ sau 3 giờ/)
  assert.doesNotMatch(page.text, /Gửi ngay|Tạo lịch/)
  await page.click('vtv-tab-ho-tro')
  await flush(page)

  const hoTroAfter = calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai/sb_thanh_01/ho-tro').length
  assert.equal(hoTroAfter, 1, 'switching right tabs must preserve TroLyHoTro and not re-fetch /ho-tro')

  // Clicking another task row in left column navigates directly to that task
  await page.click('vtv-row-task-tv-2')
  assert.deepEqual(navLog[0], ['task', { id: 'task-tv-2' }])
  page.unmount()

  // When module is off (kenhKhachQuyTrinh="") or mismatches processKey, TaskDetail stays on standard review form
  const offPage = await mountSfc('features/requests/TaskDetail.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    kenhKhachQuyTrinh: '',
    busy: '',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(offPage)
  assert.equal(offPage.el('vtv-workspace'), null, 'disabled module must stay on standard review form')
  assert.match(offPage.text, /Quyết định/)
  offPage.unmount()

  const mismatchPage = await mountSfc('features/requests/TaskDetail.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    kenhKhachQuyTrinh: 'tu-van-khach-hang',
    busy: '',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(mismatchPage)
  assert.equal(mismatchPage.el('vtv-workspace'), null, 'mismatched processKey must stay on standard review form')
  assert.match(mismatchPage.text, /Quyết định/)
  mismatchPage.unmount()
})

test('ThongBaoKenhKhach renders topbar bell badge, opens light dropdown panel (no bg-ink), and navigates directly to task or conversation', async () => {
  const navLog: Array<[string, Record<string, unknown>, Record<string, unknown>]> = []
  const callApi = async (path: string) => {
    if (path === '/truyen-thong/thong-bao') {
      return {
        items: [
          {
            id: 'cho-lau_t9',
            loai: 'cho-lau',
            senderId: 'sb_9',
            taskId: 't9',
            hoTen: 'Minh Khoa',
            moTa: 'Khách chờ hơn 3 phút chưa có người nhận',
            luc: '2026-12-20T04:40:00.000Z',
          },
          {
            id: 'tra-ve_s8',
            loai: 'tra-ve',
            senderId: 'sb_8',
            taskId: '',
            hoTen: 'Thu Hà',
            moTa: 'nv.an im lặng quá 30 phút',
            luc: '2026-12-20T04:42:00.000Z',
          },
        ],
      }
    }
    return {}
  }
  const page = await mountSfc('features/truyen-thong/ThongBaoKenhKhach.vue', {
    callApi,
    provide: {
      [NAVIGATE]: (name: string, params: Record<string, unknown> = {}, query: Record<string, unknown> = {}) => {
        navLog.push([name, params, query])
      },
    },
  })
  await flush(page)

  // Dropdown starts closed; bell shows compact badge count without floating cards over the page
  const bell = page.need('tb-kenh-khach-btn')
  assert.equal(bell.props['aria-expanded'], false)
  assert.equal(page.el('tb-kenh-khach-panel'), null)
  assert.equal(page.need('tb-kenh-khach-badge').text.trim(), '2')
  assert.match(page.need('tb-kenh-khach').text, /2 thông báo kênh khách hàng/)

  // Clicking bell opens the light surface dropdown panel (zero bg-ink)
  await page.click('tb-kenh-khach-btn')
  await flush(page)
  const panel = page.need('tb-kenh-khach-panel')
  assert.equal(bell.props['aria-expanded'], true)
  const panelClass = String(panel.props.class ?? '')
  assert.match(panelClass, /\bbg-canvas\b/)
  assert.doesNotMatch(panelClass, /\bbg-ink\b/)
  assert.equal(page.find((p) => typeof p.class === 'string' && /\bbg-ink\b/.test(p.class)), null)
  assert.match(page.text, /Minh Khoa/)
  assert.match(page.text, /Khách chờ quá 3 phút/)

  // Clicking "Mở việc" navigates to task, dismisses item, and closes dropdown
  await page.click('tb-open-cho-lau_t9')
  await flush(page)
  assert.deepEqual(navLog[0], ['task', { id: 't9' }, {}])
  assert.equal(page.el('tb-kenh-khach-panel'), null)
  assert.equal(page.need('tb-kenh-khach-badge').text.trim(), '1')

  // Re-open dropdown and click "Xem hội thoại" on the second alert
  await page.click('tb-kenh-khach-btn')
  await flush(page)
  await page.click('tb-open-tra-ve_s8')
  await flush(page)
  assert.deepEqual(navLog[1], ['truyenThong', {}, { tab: 'hoi-thoai', khach: 'sb_8' }])
  assert.equal(page.el('tb-kenh-khach-panel'), null)
  assert.equal(page.el('tb-kenh-khach-badge'), null)
  page.unmount()
})

test('409 claim conflict shows holder name, keeps composer disabled, and reloads holder banner', async () => {
  const { callApi } = makeMockApi({ assignee: '', toi: 'nv.linh', claimConflict: 'nv.minh' })
  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page)

  await page.click('vtv-nhan-khach')
  await flush(page)

  assert.match(page.text, /nv\.minh vừa nhận khách này/)
  assert.match(page.text, /nv\.minh đang giữ khách/)
  assert.equal(Boolean(page.need('vtv-composer').props.disabled), true)
  assert.equal(Boolean(page.need('vtv-btn-chot').props.disabled), true)
  page.unmount()
})

test('chat shows EKG citation and blocked compliance reply; inline SĐT edit patches lead and Bỏ nhận releases task', async () => {
  const { callApi, calls } = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh' })
  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page)

  assert.match(page.text, /EKG · Fullstack AI/)
  assert.match(page.text, /Trả lời tự động/)
  assert.match(page.text, /Bị giữ lại:/)
  assert.match(page.text, /Quy chế chặn/)

  await page.click('vtv-edit-sdt')
  await page.input('vtv-sdt-input', '0909123456')
  await page.click('vtv-save-sdt')
  await flush(page)

  const patchSdt = calls.find((c) => c.method === 'PATCH' && c.path === '/truyen-thong/khach/11111111-1111-4111-8111-111111111111')
  assert.deepEqual(patchSdt?.body, { sdt: '0909123456' })

  await page.click('vtv-bo-nhan')
  await flush(page)
  assert.ok(calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/viec/task-tv-1/bo-nhan'))
  assert.equal(Boolean(page.need('vtv-composer').props.disabled), true)
  assert.ok(page.el('vtv-nhan-khach'))
  assert.equal(page.el('vtv-edit-sdt'), null, 'non-holder cannot edit SĐT')
  assert.equal(page.need('vtv-seg-wait').props['aria-selected'], true, 'unclaim switches left list tab to Chờ nhận')
  page.unmount()
})

test('non-holder cannot edit SĐT before claiming; claiming switches left tab to Đang giữ; initial load error renders loadError and pending load avoids unassigned flash', async () => {
  // 1) Pending initial load must NOT flash "Chưa ai nhận" or "Nhận khách"
  let resolveDetail!: (v: unknown) => void
  const pendingDetail = new Promise((r) => { resolveDetail = r })
  const pendingApi = async (path: string) => {
    if (path === '/truyen-thong/viec-tu-van') return { dangGiu: [], choNhan: [] }
    if (path === '/truyen-thong/hoi-thoai/sb_thanh_01') return pendingDetail
    return {}
  }
  const loadingPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi: pendingApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await loadingPage.settle()
  assert.equal(loadingPage.el('vtv-nhan-khach'), null, 'must not flash Nhận khách while loading')
  assert.doesNotMatch(loadingPage.text, /Chưa ai nhận/)
  resolveDetail({
    row: { senderId: 'sb_thanh_01', hoTen: 'Hoàng Thành', sanPham: 'Fullstack AI', chiNhanh: 'Bình Thạnh', lyDo: '', tinCuoi: '', tinCuoiLuc: null, choTu: null, nguoiGiu: '', taskId: 'task-tv-1', processInstanceId: 'pi-tv-1', nhom: [], sdt: '' },
    messages: [],
    khach: { id: '11111111-1111-4111-8111-111111111111', sdt: '' },
    lich: [],
    laQuanLy: false,
    toi: 'nv.linh',
  })
  await flush(loadingPage)
  assert.ok(loadingPage.el('vtv-nhan-khach'), 'Nhận khách appears once load confirms unassigned')
  assert.equal(loadingPage.el('vtv-edit-sdt'), null, 'SĐT edit button hidden when unassigned')
  loadingPage.unmount()

  // 2) Claiming switches left tab to Đang giữ
  const { callApi } = makeMockApi({ assignee: '' })
  const claimPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(claimPage)
  assert.equal(claimPage.el('vtv-edit-sdt'), null, 'SĐT edit hidden before claiming')
  await claimPage.click('vtv-nhan-khach')
  await flush(claimPage)
  assert.equal(claimPage.need('vtv-seg-mine').props['aria-selected'], true, 'claim switches left list tab to Đang giữ')
  assert.ok(claimPage.el('vtv-edit-sdt'), 'SĐT edit appears once user holds task')
  claimPage.unmount()

  // 3) Rejected /hoi-thoai/:senderId surfaces loadError on initial load
  const failingApi = async (path: string) => {
    if (path === '/truyen-thong/viec-tu-van') return { dangGiu: [], choNhan: [] }
    if (path === '/truyen-thong/hoi-thoai/sb_thanh_01') throw new Error('Không đọc được hội thoại từ Flowable')
    return {}
  }
  const errPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi: failingApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(errPage)
  assert.match(errPage.text, /Không đọc được hội thoại từ Flowable/)
  errPage.unmount()
})

test('TroLyHoTro ignores stale in-flight "Câu khác" response from Customer A after switching to Customer B', async () => {
  let resolveSlowA!: (v: { goiY: string }) => void
  const slowReplyA = new Promise<{ goiY: string }>((r) => { resolveSlowA = r })

  const callApi = async (path: string, init: { method?: string } = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && path === '/truyen-thong/viec-tu-van') {
      return { toi: 'nv.linh', dangGiu: [], choNhan: [] }
    }
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_a') {
      return {
        row: { senderId: 'sb_a', hoTen: 'Khách A', sanPham: 'Fullstack AI', chiNhanh: 'Bình Thạnh', lyDo: 'Lý do A', tinCuoi: '', tinCuoiLuc: null, choTu: null, nguoiGiu: 'nv.linh', taskId: 'task-a', processInstanceId: 'pi-a', nhom: [], sdt: '' },
        messages: [],
        khach: null,
        lich: [],
        laQuanLy: false,
        toi: 'nv.linh',
      }
    }
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_b') {
      return {
        row: { senderId: 'sb_b', hoTen: 'Khách B', sanPham: 'IELTS 6.5+', chiNhanh: 'Quận 1', lyDo: 'Lý do B', tinCuoi: '', tinCuoiLuc: null, choTu: null, nguoiGiu: 'nv.linh', taskId: 'task-b', processInstanceId: 'pi-b', nhom: [], sdt: '' },
        messages: [],
        khach: null,
        lich: [],
        laQuanLy: false,
        toi: 'nv.linh',
      }
    }
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_a/ho-tro') {
      return { viSao: 'Lý do A', tomTat: 'Tóm tắt A', cachXuLy: null, goiY: 'Gợi ý ban đầu của A', tinhHuong: 'khac' }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_a/goi-y') {
      return slowReplyA
    }
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_b/ho-tro') {
      return { viSao: 'Lý do B', tomTat: 'Tóm tắt B', cachXuLy: null, goiY: 'Gợi ý chính xác của B', tinhHuong: 'khac' }
    }
    return {}
  }

  const reactiveTask = reactive(makeConsultTask({
    id: 'task-a',
    details: [
      { id: 'hoTenKhach', name: 'Họ tên khách', value: 'Khách A' },
      { id: 'senderId', name: 'Mã khách trên kênh', value: 'sb_a' },
      { id: 'sanPham', name: 'Sản phẩm', value: 'Fullstack AI' },
      { id: 'lyDoCanNguoi', name: 'Lý do cần người', value: 'Lý do A' },
    ],
  }))

  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: reactiveTask,
    currentUser: 'nv.linh',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page)
  assert.match(page.text, /Gợi ý ban đầu của A/)

  // Start slow "Câu khác" for Customer A (remains in-flight)
  await page.click('tt-goi-y-khac')

  // Switch task to Customer B while Customer A's /goi-y is still pending
  reactiveTask.id = 'task-b'
  reactiveTask.details = [
    { id: 'hoTenKhach', name: 'Họ tên khách', value: 'Khách B' },
    { id: 'senderId', name: 'Mã khách trên kênh', value: 'sb_b' },
    { id: 'sanPham', name: 'Sản phẩm', value: 'IELTS 6.5+' },
    { id: 'lyDoCanNguoi', name: 'Lý do cần người', value: 'Lý do B' },
  ]
  await flush(page)
  assert.match(page.text, /Gợi ý chính xác của B/)
  // Ensure "Câu khác" button for B is NOT stuck disabled by A's in-flight replyLoading
  assert.equal(Boolean(page.need('tt-goi-y-khac').props.disabled), false)

  // Now Customer A's late /goi-y response arrives -> must be ignored!
  resolveSlowA({ goiY: 'GỢI Ý CŨ CỦA KHÁCH A BỊ RÒ RỈ' })
  await flush(page)

  assert.match(page.text, /Gợi ý chính xác của B/)
  assert.doesNotMatch(page.text, /GỢI Ý CŨ CỦA KHÁCH A BỊ RÒ RỈ/)
  page.unmount()
})

test('ThongBaoKenhKhach keeps sr-only aria-live region mounted when empty and shows empty state inside dropdown', async () => {
  const navLog: Array<[string, Record<string, unknown>, Record<string, unknown>]> = []
  const page = await mountSfc('features/truyen-thong/ThongBaoKenhKhach.vue', {
    callApi: async () => ({ items: [] }),
    provide: {
      [NAVIGATE]: (name: string, params: Record<string, unknown> = {}, query: Record<string, unknown> = {}) => {
        navLog.push([name, params, query])
      },
    },
  })
  await flush(page)

  const liveRegion = page.need('tb-kenh-khach')
  assert.equal(liveRegion.props['aria-live'], 'polite')
  assert.equal(liveRegion.props['aria-atomic'], 'true')
  assert.match(String(liveRegion.props.class ?? ''), /\bsr-only\b/)
  assert.equal(page.el('tb-kenh-khach-badge'), null)
  assert.equal(page.el('tb-kenh-khach-panel'), null)

  await page.click('tb-kenh-khach-btn')
  await flush(page)
  assert.ok(page.el('tb-kenh-khach-panel'))
  assert.match(page.text, /Không có thông báo mới\./)

  await page.click('tb-kenh-khach-all')
  await flush(page)
  assert.equal(page.el('tb-kenh-khach-panel'), null)
  assert.deepEqual(navLog[0], ['truyenThong', {}, { tab: 'hoi-thoai' }])
  page.unmount()
})

test('TroLyHoTro keeps existing suggestion visible alongside error when "Câu khác" fails, and uses h3 headings + aria-live', async () => {
  const initialReply = 'Khóa Fullstack AI có học phí 9.800.000đ, giảm 15% nhóm 2 ạ.'
  const callApi = async (path: string, init: { method?: string } = {}) => {
    if (path.endsWith('/ho-tro')) {
      return { viSao: 'Xin giảm 30%', tomTat: 'Đang quan tâm Fullstack AI', cachXuLy: null, goiY: initialReply, tinhHuong: 'xin-giam-gia' }
    }
    if (init.method === 'POST' && path.endsWith('/goi-y')) {
      throw new Error('Dịch vụ gợi ý tạm bận')
    }
    return {}
  }

  const page = await mountSfc('features/truyen-thong/TroLyHoTro.vue', {
    senderId: 'sb_err',
    taskId: 'task-err',
    canUseReply: true,
    callApi,
  })
  await flush(page)
  assert.match(page.text, /9\.800\.000đ/)

  // Click "Câu khác" -> fails, error alert renders WITHOUT hiding existing suggestion
  await page.click('tt-goi-y-khac')
  await flush(page)
  assert.match(page.text, /Dịch vụ gợi ý tạm bận/)
  assert.ok(page.el('tt-goi-y-text'), 'existing suggestion must remain visible while error alert is shown')
  assert.match(page.text, /9\.800\.000đ/)
  assert.ok(page.find((p) => p['aria-live'] === 'polite'), 'reply suggestion card must have aria-live="polite"')
  page.unmount()
})

test('ViecTuVan surfaces sidebar listError, wires tablist keyboard/ARIA, labels & focuses #vtv-sdt-input with Esc cancel', async () => {
  // 1) Sidebar error surfaces instead of false empty state
  const { callApi } = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh' })
  const listFailApi = async (path: string, init?: { method?: string; body?: unknown }) => {
    if (path === '/truyen-thong/viec-tu-van') throw new Error('Lỗi tải danh sách việc tư vấn')
    return callApi(path, init)
  }
  const errPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi: listFailApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(errPage)
  assert.match(errPage.text, /Lỗi tải danh sách việc tư vấn/)
  assert.doesNotMatch(errPage.text, /Bạn chưa giữ khách nào/)
  errPage.unmount()

  // 2) Tablist ARIA + ArrowRight + active row aria-current + SĐT input tel/aria-label/focus/Esc
  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page)

  assert.equal(page.need('vtv-seg-mine').props['aria-controls'], 'vtv-list-panel')
  assert.equal(page.need('vtv-list-panel').props.role, 'tabpanel')
  assert.equal(page.need('vtv-row-task-tv-1').props['aria-current'], 'true')
  assert.equal(page.need('vtv-row-task-tv-2').props['aria-current'], undefined)

  // Right tablist ArrowRight switches to Thông tin khách and focuses it
  ;(page.need('vtv-tab-ho-tro').props.onKeydown as (e: { key: string; preventDefault: () => void }) => void)({
    key: 'ArrowRight',
    preventDefault() {},
  })
  await flush(page)
  assert.equal(page.need('vtv-tab-khach').props['aria-selected'], true)
  assert.equal(page.focused, 'vtv-tab-khach')

  // SĐT edit button aria-label, input type=tel/aria-label/auto-focus, Esc cancels edit
  assert.equal(page.need('vtv-edit-sdt').props['aria-label'], 'Thêm số điện thoại')
  await page.click('vtv-edit-sdt')
  await flush(page)
  const sdtInp = page.need('vtv-sdt-input')
  assert.equal(sdtInp.props.type, 'tel')
  assert.equal(sdtInp.props['aria-label'], 'Số điện thoại khách')
  assert.equal(page.focused, 'vtv-sdt-input')
  ;(sdtInp.props.onKeydown as (e: { key: string; stopPropagation?: () => void }) => void)({
    key: 'Escape',
    stopPropagation() {},
  })
  await flush(page)
  assert.equal(page.el('vtv-sdt-input'), null, 'Escape must cancel inline SĐT edit')
  page.unmount()
})

test('ViecTuVan shows Hẹn lại helper note/tooltip and #vtv-nurture-stop on Chăm sóc tab with clear status badges', async () => {
  let lichState = [
    {
      id: 'cs-1',
      sender_id: 'sb_thanh_01',
      buoc: 1,
      loai: 'messenger',
      tieu_de: 'Nhắc nhẹ',
      noi_dung: 'Hỏi thăm lịch học',
      gui_luc: '2026-12-20T06:00:00.000Z',
      trang_thai: 'da-gui',
      ket_qua: 'Đã gửi trong 24 giờ',
      nguoi_phu_trach: '',
    },
    {
      id: 'cs-2',
      sender_id: 'sb_thanh_01',
      buoc: 2,
      loai: 'uu-dai',
      tieu_de: 'Gửi ưu đãi',
      noi_dung: 'Ưu đãi nhóm 2 giảm 15%',
      gui_luc: '2026-12-21T03:00:00.000Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
    {
      id: 'cs-3',
      sender_id: 'sb_thanh_01',
      buoc: 3,
      loai: 'goi-dien',
      tieu_de: 'Gọi điện / nhắn Zalo',
      noi_dung: 'Gọi điện tư vấn',
      gui_luc: '2026-12-22T03:00:00.000Z',
      trang_thai: 'tam-dung',
      ket_qua: 'Tư vấn viên đang phụ trách',
      nguoi_phu_trach: '',
    },
  ]

  const base = makeMockApi({ assignee: 'nv.linh', toi: 'nv.linh' })
  const wrappedApi = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_thanh_01') {
      const res = await base.callApi(path, init) as Record<string, unknown>
      return { ...res, lich: lichState.map((s) => ({ ...s })) }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_thanh_01/cham-soc/dung') {
      base.calls.push({ method, path, body: init.body })
      lichState = lichState.map((s) =>
        s.trang_thai === 'cho' || s.trang_thai === 'tam-dung'
          ? { ...s, trang_thai: 'bo-qua', ket_qua: 'Dừng thủ công bởi nv.linh' }
          : s,
      )
      return { ok: true, lich: lichState }
    }
    return base.callApi(path, init)
  }

  const page = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi: wrappedApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(page)

  // Helper note & tooltip on Hẹn lại
  assert.match(page.text, /Chọn Hẹn lại để tự động chăm sóc tiếp theo lịch 14 ngày\./)
  assert.equal(
    page.need('vtv-btn-hen-lai').props.title,
    'Đóng lượt này và bật lịch chăm sóc tự động 14 ngày',
  )

  // Switch to Chăm sóc tab -> clear status badges + #vtv-nurture-stop visible
  await page.click('vtv-tab-cham-soc')
  await flush(page)
  assert.match(page.text, /Đã gửi/)
  assert.match(page.text, /Đang chờ/)
  assert.match(page.text, /Tạm dừng/)
  assert.ok(page.el('vtv-nurture-stop'), '#vtv-nurture-stop must be visible when cho/tam-dung steps exist')

  const detailLoadsBefore = base.calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai/sb_thanh_01').length

  // Click Dừng chăm sóc -> calls POST /cham-soc/dung, reloads detail, updates badges to Đã dừng, hides button
  await page.click('vtv-nurture-stop')
  await flush(page, 6)
  assert.ok(
    base.calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/hoi-thoai/sb_thanh_01/cham-soc/dung'),
    '#vtv-nurture-stop must call POST /truyen-thong/hoi-thoai/sb_thanh_01/cham-soc/dung',
  )
  const detailLoadsAfter = base.calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai/sb_thanh_01').length
  assert.ok(detailLoadsAfter > detailLoadsBefore, 'stopNurture must reload conversation detail')
  assert.match(page.text, /Đã dừng/)
  assert.equal(page.el('vtv-nurture-stop'), null, '#vtv-nurture-stop hides once no steps are cho/tam-dung')

  page.unmount()
})

test('ViecTuVan: #vtv-nurture-stop enforces single-holder RBAC, updates lich immediately from res.lich, scopes busy state, and guards error + bad toast', async () => {
  toasts.splice(0, toasts.length)

  // 1) Held by another consultant + non-manager -> #vtv-nurture-stop disabled with clear title
  const otherHeld = makeMockApi({ assignee: 'nv.minh', toi: 'nv.linh' })
  const otherPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.linh',
    callApi: otherHeld.callApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(otherPage)
  await otherPage.click('vtv-tab-cham-soc')
  await flush(otherPage)
  const stopOther = otherPage.need('vtv-nurture-stop')
  assert.equal(Boolean(stopOther.props.disabled), true, '#vtv-nurture-stop must be disabled when another consultant holds the task')
  assert.match(String(stopOther.props.title ?? ''), /nv\.minh.*không thể dừng/)
  otherPage.unmount()

  // 2) Held by another consultant + manager -> #vtv-nurture-stop enabled
  const mgrApi = async (path: string, init?: { method?: string; body?: unknown }) => {
    const res = await otherHeld.callApi(path, init)
    if ((!init?.method || init.method === 'GET') && path === '/truyen-thong/hoi-thoai/sb_thanh_01') {
      return { ...(res as Record<string, unknown>), laQuanLy: true }
    }
    return res
  }
  const mgrPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'tp.tuvan',
    callApi: mgrApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(mgrPage)
  await mgrPage.click('vtv-tab-cham-soc')
  await flush(mgrPage)
  assert.equal(Boolean(mgrPage.need('vtv-nurture-stop').props.disabled), false, 'manager can stop nurture even when another consultant holds task')
  mgrPage.unmount()

  // 3) Immediate res.lich update before loadWorkspace(true) finishes
  let releaseReload!: () => void
  const reloadGate = new Promise<void>((r) => { releaseReload = r })
  let detailCalls = 0
  const immediateApi = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_thanh_01') {
      detailCalls++
      if (detailCalls > 1) await reloadGate
      return otherHeld.callApi(path, init)
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_thanh_01/cham-soc/dung') {
      return {
        ok: true,
        lich: [
          {
            id: 'cs-1',
            sender_id: 'sb_thanh_01',
            buoc: 1,
            loai: 'messenger',
            tieu_de: 'Nhắc nhẹ sau 3 giờ',
            noi_dung: 'Anh/chị cần thêm thông tin lịch học không ạ?',
            gui_luc: '2026-12-20T08:00:00.000Z',
            trang_thai: 'bo-qua',
            ket_qua: 'Dừng thủ công bởi nv.minh',
            nguoi_phu_trach: '',
          },
        ],
      }
    }
    return otherHeld.callApi(path, init)
  }
  const immPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: makeConsultTask(),
    currentUser: 'nv.minh',
    callApi: immediateApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(immPage)
  await immPage.click('vtv-tab-cham-soc')
  await flush(immPage)
  const stopRun = immPage.click('vtv-nurture-stop')
  await flush(immPage, 2)
  // Even BEFORE reloadGate resolves, res.lich immediately marks step Đã dừng and hides stop button!
  assert.match(immPage.text, /Đã dừng/)
  assert.equal(immPage.el('vtv-nurture-stop'), null)
  releaseReload()
  await stopRun
  await flush(immPage)
  immPage.unmount()

  // 4) Scoped stoppingNurtureSid + error toast + no cross-customer actionError leakage when switching tasks mid-flight
  let rejectStopA!: (err: Error) => void
  const pendingStopA = new Promise<never>((_r, rej) => { rejectStopA = rej })
  const activeStep = (sid: string) => ([{
    id: `cs-${sid}`,
    sender_id: sid,
    buoc: 1,
    loai: 'messenger',
    tieu_de: 'Nhắc nhẹ',
    noi_dung: 'Nhắc nhẹ',
    gui_luc: '2026-12-20T08:00:00.000Z',
    trang_thai: 'cho',
    ket_qua: '',
    nguoi_phu_trach: '',
  }])
  const switchApi = async (path: string, init: { method?: string } = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && path === '/truyen-thong/viec-tu-van') {
      return { toi: 'nv.linh', dangGiu: [], choNhan: [] }
    }
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_a') {
      return {
        row: { senderId: 'sb_a', hoTen: 'Khách A', sanPham: 'Fullstack AI', chiNhanh: 'Bình Thạnh', lyDo: '', tinCuoi: '', tinCuoiLuc: null, choTu: null, nguoiGiu: 'nv.linh', taskId: 'task-a', processInstanceId: 'pi-a', nhom: [], sdt: '' },
        messages: [],
        khach: null,
        lich: activeStep('sb_a'),
        laQuanLy: false,
        toi: 'nv.linh',
      }
    }
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_b') {
      return {
        row: { senderId: 'sb_b', hoTen: 'Khách B', sanPham: 'IELTS 6.5+', chiNhanh: 'Quận 1', lyDo: '', tinCuoi: '', tinCuoiLuc: null, choTu: null, nguoiGiu: 'nv.linh', taskId: 'task-b', processInstanceId: 'pi-b', nhom: [], sdt: '' },
        messages: [],
        khach: null,
        lich: activeStep('sb_b'),
        laQuanLy: false,
        toi: 'nv.linh',
      }
    }
    if (method === 'GET' && path.endsWith('/ho-tro')) {
      return { viSao: '', tomTat: '', cachXuLy: null, goiY: 'Gợi ý', tinhHuong: 'khac' }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_a/cham-soc/dung') {
      return pendingStopA
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_b/cham-soc/dung') {
      throw new Error('Lỗi dừng lịch khách B')
    }
    return {}
  }

  const reactiveTask = reactive(makeConsultTask({
    id: 'task-a',
    details: [
      { id: 'hoTenKhach', name: 'Họ tên khách', value: 'Khách A' },
      { id: 'senderId', name: 'Mã khách trên kênh', value: 'sb_a' },
    ],
  }))

  const swPage = await mountSfc('features/truyen-thong/ViecTuVan.vue', {
    task: reactiveTask,
    currentUser: 'nv.linh',
    callApi: switchApi,
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  })
  await flush(swPage)
  await swPage.click('vtv-tab-cham-soc')
  await flush(swPage)

  const textOf = (el: { text: string; children: Array<{ text: string; children: unknown[] }> }): string =>
    el.text + el.children.map((c) => textOf(c as typeof el)).join('')

  const stopAPromise = swPage.click('vtv-nurture-stop')
  await swPage.settle()
  assert.match(textOf(swPage.need('vtv-nurture-stop')), /Đang dừng…/)

  // Switch to Customer B while A's stop is in-flight -> B's stop button must NOT be disabled!
  reactiveTask.id = 'task-b'
  reactiveTask.details = [
    { id: 'hoTenKhach', name: 'Họ tên khách', value: 'Khách B' },
    { id: 'senderId', name: 'Mã khách trên kênh', value: 'sb_b' },
  ]
  await flush(swPage)
  await swPage.click('vtv-tab-cham-soc')
  await flush(swPage)
  assert.equal(Boolean(swPage.need('vtv-nurture-stop').props.disabled), false, 'Customer B stop button must not be stuck busy from Customer A')

  // Reject Customer A -> toast fires, but actionError must NOT leak onto Customer B
  rejectStopA(new Error('Lỗi dừng lịch khách A'))
  await stopAPromise
  await flush(swPage)
  assert.equal(toasts.at(-1)?.tone, 'bad')
  assert.doesNotMatch(swPage.text, /Lỗi dừng lịch khách A/, 'Customer A error must not leak into Customer B actionError')

  // Fail stop on Customer B while staying on Customer B -> actionError renders AND bad toast fires
  await swPage.click('vtv-nurture-stop')
  await flush(swPage)
  assert.match(swPage.text, /Lỗi dừng lịch khách B/)
  assert.equal(toasts.at(-1)?.tone, 'bad')
  assert.equal(toasts.at(-1)?.title, 'Lỗi dừng lịch khách B')

  swPage.unmount()
})


// SPDX-License-Identifier: Apache-2.0
// Capability card UI (TheKhaNang.vue) and "Soạn đề nghị" prompt flow (Chặng 1).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import type { KhaNangNut } from '../../../../../server/tro-ly/types.ts'
import { NAVIGATE, ROUTE } from '../../../core/run.ts'
import { asked } from '../ask.ts'
import { keyOf, GOI_Y_TRUYEN_THONG } from '../hoi-thoai.ts'
import { datTrang, roiTrang } from '../ngu-canh.ts'

type FakeNode = {
  value?: unknown
  selectionStart?: number
  selectionEnd?: number
  focus?: () => void
  setSelectionRange?: (s: number, e: number) => void
  props: {
    style: Record<string, string>
    class?: unknown
    role?: string
    onSubmit?: (e: { preventDefault: () => void }) => void
    'onUpdate:modelValue'?: (v: string) => void
    [k: string]: unknown
  }
  [k: string]: unknown
}
type MountedPage = Omit<Awaited<ReturnType<typeof mountSfc>>, 'need' | 'find' | 'el'> & {
  need: (id: string) => FakeNode
  el: (id: string) => FakeNode | null
  find: (test: (p: Record<string, unknown>) => unknown) => FakeNode | null
  unmount: () => void
}

const GENERAL = {
  loai: 'tong-quat',
  macDinh: 3,
  muc: [
    { id: 'duyet-nhanh', ten: 'Duyệt nhanh', moTa: 'Tôi lọc hồ sơ trong Hộp việc để anh/chị xem và chọn trước khi xác nhận.', dieuKien: 'AI sàng lọc: Hợp lệ.', nut: [{ nhan: 'Xem danh sách duyệt nhanh', loai: 'gui', cau: 'duyệt giúp các hồ sơ hợp lệ' }, { nhan: 'Xem điều kiện', loai: 'gui', cau: 'Khi nào hồ sơ được duyệt nhanh?' }] },
    { id: 'xep-viec', ten: 'Xếp thứ tự việc chờ duyệt', moTa: 'Gợi ý hồ sơ cần xem trước.', dieuKien: '', nut: [{ nhan: 'Gợi ý thứ tự duyệt', loai: 'gui', cau: 'hôm nay tôi nên duyệt gì trước?' }] },
    { id: 'soan-de-nghi', ten: 'Soạn đề nghị', moTa: 'Anh/chị mô tả nhu cầu, tôi điền bản nháp để anh/chị kiểm tra rồi gửi.', dieuKien: '', nut: [{ nhan: 'Soạn đề nghị', loai: 'soan', loiHoi: 'Anh/chị muốn đề nghị việc gì? Có thể nêu món cần mua hoặc dịch vụ và số tiền dự kiến, nếu biết.', goiY: 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu' }] },
    { id: 'kiem-tra-chi', ten: 'Kiểm tra trước khi chi', moTa: 'Kiểm tra ngân sách đơn vị và so giá các lần mua trước.', dieuKien: '', nut: [] },
    { id: 'tra-du-lieu', ten: 'Tra chi tiêu, ngân sách và đề nghị', moTa: 'Đọc hạn mức và tổng chi kèm nguồn.', dieuKien: '', nut: [] },
  ],
  gioiHan: [],
}

test('general capability card shows top 3 first and expands the full catalog on "Xem thêm N chức năng"', async () => {
  const actions: KhaNangNut[] = []
  const page = await mountSfc('features/tro-ly/TheKhaNang.vue', { k: GENERAL, onHanhDong: (b: KhaNangNut) => actions.push(b) } as Parameters<typeof mountSfc>[1])
  assert.match(page.text, /Duyệt nhanh/)
  assert.match(page.text, /Soạn đề nghị/)
  assert.doesNotMatch(page.text, /Kiểm tra trước khi chi/, 'items past top 3 stay folded initially')
  assert.match(page.text, /Xem thêm 2 chức năng/)

  await page.click('kn-xem-them')
  assert.match(page.text, /Kiểm tra trước khi chi/)
  assert.match(page.text, /Tra chi tiêu, ngân sách và đề nghị/)
  assert.match(page.text, /Thu gọn/)

  await page.press('Soạn đề nghị')
  assert.equal(actions.length, 1)
  assert.equal(actions[0].loai, 'soan')
  assert.equal((actions[0] as Extract<KhaNangNut, { loai: 'soan' }>).goiY, 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu')
})

test('targeted capability card renders mixed allowed and unauthorized items in exact asked order', async () => {
  const k = {
    loai: 'chi-dinh',
    macDinh: 1,
    muc: [GENERAL.muc[2]],
    gioiHan: [{ id: 'duyet-nhanh', ten: 'Duyệt nhanh', lyDo: 'Tài khoản của anh/chị chưa thuộc nhóm duyệt.' }],
    danhSach: [
      { id: 'duyet-nhanh', ten: 'Duyệt nhanh', lyDo: 'Tài khoản của anh/chị chưa thuộc nhóm duyệt.', duocDung: false },
      { ...GENERAL.muc[2], duocDung: true },
    ],
  }
  const page = await mountSfc('features/tro-ly/TheKhaNang.vue', { k, onHanhDong: () => {} } as Parameters<typeof mountSfc>[1])
  const idxLimit = page.text.indexOf('chưa thuộc nhóm duyệt')
  const idxAllow = page.text.indexOf('Soạn đề nghị')
  assert.ok(idxLimit >= 0 && idxAllow > idxLimit, 'limitation must appear before allowed action when asked first')
  assert.equal(page.el('kn-xem-them'), null)
})

test('quick-approval condition card renders all 4 conditions and optional action button', async () => {
  const actions: KhaNangNut[] = []
  const k = {
    loai: 'dieu-kien-duyet-nhanh',
    dieuKien: [
      'Anh/chị có quyền xử lý hồ sơ ở bước duyệt. Việc xác nhận liên thông được xử lý riêng.',
      'Hồ sơ đã được sàng lọc với nhãn AI sàng lọc: Hợp lệ. Nếu tính tác động bị lỗi hoặc kết quả là Cao/Nghiêm trọng, hồ sơ cần xem riêng.',
      'Khi có số liệu ngân sách, trợ lý loại khoản làm số dư sau duyệt nhỏ hơn 0. Số dư đúng 0 vẫn qua điều kiện này. Khi thiếu số liệu, không khẳng định ngân sách đã đủ.',
      'Người dùng xem danh sách, chọn hồ sơ và xác nhận. Máy chủ kiểm lại quyền và điều kiện ở bước xác nhận.',
    ],
    nut: [{ nhan: 'Xem danh sách duyệt nhanh', loai: 'gui', cau: 'duyệt giúp các hồ sơ hợp lệ' }],
  }
  const page = await mountSfc('features/tro-ly/TheKhaNang.vue', { k, onHanhDong: (b: KhaNangNut) => actions.push(b) } as Parameters<typeof mountSfc>[1])
  assert.match(page.text, /AI sàng lọc: Hợp lệ/)
  assert.match(page.text, /Số dư đúng 0/)
  await page.press('Xem danh sách duyệt nhanh')
  assert.equal((actions[0] as Extract<KhaNangNut, { loai: 'gui' }>).cau, 'duyệt giúp các hồ sơ hợp lệ')
})

test('TroLyNoi "Soạn đề nghị" button appends prompt, preserves typed input, focuses input, and suggestion fills without sending', async (t) => {
  const saved = new Map<string, string>()
  const prevStorage = globalThis.localStorage
  const prevAdd = globalThis.addEventListener
  const prevRemove = globalThis.removeEventListener
  const prevW = globalThis.innerWidth
  const prevH = globalThis.innerHeight
  const prevFetch = globalThis.fetch
  let fetches = 0

  saved.set(keyOf('khach'), JSON.stringify({
    sid: '',
    tin: [{
      ai: true,
      cau: 'Bạn có thể giúp tôi tạo đề nghị không?',
      answer: {
        answer: { text: 'Có, tôi hỗ trợ được việc soạn đề nghị:', by: 'tro-ly' },
        khaNang: {
          loai: 'chi-dinh',
          macDinh: 2,
          muc: [
            GENERAL.muc[2],
            { id: 'duyet-nhanh', ten: 'Duyệt nhanh', moTa: 'Mở Hộp việc.', dieuKien: '', nut: [{ nhan: 'Mở Hộp việc', loai: 'mo-trang', trang: 'tasks' }] },
          ],
          gioiHan: [],
        },
        citations: [],
        steps: [],
        search: null,
      },
      trang: null,
    }],
  }))

  globalThis.localStorage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) } as unknown as Storage
  globalThis.addEventListener = () => {}
  globalThis.removeEventListener = () => {}
  globalThis.innerWidth = 1440
  globalThis.innerHeight = 900
  globalThis.fetch = async () => { fetches++; throw new Error('must not auto-send on Soạn đề nghị or suggestion click') }
  t.after(() => {
    asked.value = null
    globalThis.localStorage = prevStorage
    globalThis.addEventListener = prevAdd
    globalThis.removeEventListener = prevRemove
    globalThis.innerWidth = prevW
    globalThis.innerHeight = prevH
    globalThis.fetch = prevFetch
  })

  const navs: unknown[][] = []
  asked.value = {}
  const page = await mountSfc('features/tro-ly/TroLyNoi.vue', { provide: { [NAVIGATE]: (...a: unknown[]) => navs.push(a) } } as Parameters<typeof mountSfc>[1]) as unknown as MountedPage

  const box = page.need('tro-ly-cau')
  let focuses = 0
  box.focus = () => { focuses++ }

  // User already typed something in the input box -> clicking "Soạn đề nghị" MUST preserve it and focus the box.
  box.props['onUpdate:modelValue']!('chữ đang gõ dở')
  await page.settle()
  assert.equal(box.value, 'chữ đang gõ dở')

  await page.press('Soạn đề nghị')
  assert.match(page.text, /Anh\/chị muốn đề nghị việc gì\? Có thể nêu món cần mua hoặc dịch vụ và số tiền dự kiến, nếu biết\./)
  assert.match(page.text, /Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu/)
  assert.equal(box.value, 'chữ đang gõ dở', 'existing typed input must be preserved')
  assert.ok(focuses >= 1, 'focus must move to #tro-ly-cau')
  assert.equal(fetches, 0, 'zero network calls on Soạn đề nghị button')

  // Clicking the suggestion chip ONLY fills the input without auto-sending.
  await page.press('Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu')
  assert.equal(box.value, 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu')
  assert.equal(fetches, 0, 'clicking suggestion chip must only fill input, never auto-send')

  // Clicking a page-navigation button ("Mở Hộp việc") calls navigate('tasks').
  await page.press('Mở Hộp việc')
  assert.deepEqual(navs, [['tasks']])
  page.unmount()
})

test('TroLyNoi expand/shrink toggles workspace overlay, keeps typed text, caret, single active SSE stream, wrapped suggestions, and 2-step Escape', async (t) => {
  const listeners = new Map<string, (e: unknown) => void>()
  const prevStorage = globalThis.localStorage
  const prevAdd = globalThis.addEventListener
  const prevRemove = globalThis.removeEventListener
  const prevW = globalThis.innerWidth
  const prevH = globalThis.innerHeight
  const prevRaf = globalThis.requestAnimationFrame
  const prevStyle = globalThis.getComputedStyle
  const prevWin = globalThis.window

  globalThis.localStorage = { getItem: () => null, setItem() {} } as unknown as Storage
  ;(globalThis as unknown as { addEventListener: (ev: string, fn: (e: unknown) => void) => unknown }).addEventListener = (ev: string, fn: (e: unknown) => void) => listeners.set(ev, fn)
  ;(globalThis as unknown as { removeEventListener: (ev: string) => unknown }).removeEventListener = (ev: string) => listeners.delete(ev)
  globalThis.innerWidth = 1440
  globalThis.innerHeight = 900
  ;(globalThis as unknown as { requestAnimationFrame: (cb: FrameRequestCallback) => unknown }).requestAnimationFrame = (cb: FrameRequestCallback) => cb(0)
  ;(globalThis as unknown as { getComputedStyle: () => Record<string, string> }).getComputedStyle = () => ({ transitionDuration: '0s', animationDuration: '0s', transitionDelay: '0s', animationDelay: '0s' })
  globalThis.window = globalThis as unknown as Window & typeof globalThis
  t.after(() => {
    asked.value = null
    globalThis.localStorage = prevStorage
    globalThis.addEventListener = prevAdd
    globalThis.removeEventListener = prevRemove
    globalThis.innerWidth = prevW
    globalThis.innerHeight = prevH
    globalThis.requestAnimationFrame = prevRaf
    globalThis.getComputedStyle = prevStyle
    globalThis.window = prevWin
  })

  // Controlled SSE stream so we can toggle expand/shrink mid-stream and verify only 1 stream runs and finishes cleanly.
  let streamCalls = 0
  let finishStream: (() => void) | null = null
  const openStream = async () => {
    streamCalls++
    return new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('event: buoc\ndata: {"ma":"hieu","loai":"hieu","trangThai":"dang","nhan":"Đang xử lý"}\n\n'))
        finishStream = () => {
          controller.enqueue(new TextEncoder().encode('event: ket-qua\ndata: {"answer":{"text":"Đã trả lời xong sau khi phóng to.","by":"tro-ly"},"citations":[],"steps":[],"search":null}\n\n'))
          controller.close()
        }
      },
    })
  }

  asked.value = {}
  const page = await mountSfc('features/tro-ly/TroLyNoi.vue', { openStream, provide: { [NAVIGATE]: () => {} } } as Parameters<typeof mountSfc>[1]) as unknown as MountedPage
  const panel = page.need('tro-ly-noi')
  const compactStyle = { ...panel.props.style }
  const expandBtn = page.need('tro-ly-mo-rong')
  assert.equal(expandBtn.props['aria-label'], 'Mở rộng')
  assert.match(String(panel.props.class), /sm:w-chat/)

  // Verify suggestions wrap cleanly (no whitespace-nowrap clipping)
  const suggBar = page.find((p) => p['aria-label'] === 'Gợi ý câu hỏi')
  assert.ok(suggBar, 'suggestion container exists')
  assert.doesNotMatch(String(suggBar.props.class), /overflow-x-auto/)

  // Expand while talk is still empty -> centered workspace dialog with starter welcome cards (no duplicate bottom bar)
  await page.click('tro-ly-mo-rong')
  assert.equal(page.need('tro-ly-noi').props.style.width, '860px')
  assert.equal(page.need('tro-ly-noi').props.style.left, '290px')
  assert.equal(page.need('tro-ly-noi').props.role, 'dialog')
  assert.match(page.text, /Chào anh\/chị, tôi có thể giúp gì hôm nay\?/)
  await page.click('tro-ly-mo-rong')
  assert.equal(page.need('tro-ly-mo-rong').props['aria-label'], 'Mở rộng')

  // Start an SSE turn, then type draft text with a specific caret range while stream is in flight
  const box = page.need('tro-ly-cau')
  box.focus = () => {}
  let caret = [0, 0]
  box.setSelectionRange = (s, e) => { caret = [s, e]; box.selectionStart = s; box.selectionEnd = e }
  box.props['onUpdate:modelValue']!('Kiểm tra ngân sách')
  await page.settle()
  const form = page.find((p) => typeof p.onSubmit === 'function')
  assert.ok(form, 'composer form exists')
  form.props.onSubmit!({ preventDefault() {} })
  await page.settle()
  assert.equal(streamCalls, 1)

  // Type draft text for next turn with caret at index 5 while streaming
  box.props['onUpdate:modelValue']!('Mua 4 hộp mực')
  box.selectionStart = 5
  box.selectionEnd = 5
  await page.settle()

  // Expand mid-stream -> label becomes "Thu nhỏ", panel opens as a centered workspace dialog (860x760 on 1440x900), text & caret preserved, NO second SSE call!
  await page.click('tro-ly-mo-rong')
  assert.equal(page.need('tro-ly-mo-rong').props['aria-label'], 'Thu nhỏ')
  assert.doesNotMatch(String(page.need('tro-ly-noi').props.class), /sm:w-chat/)
  assert.equal(page.need('tro-ly-noi').props.style.width, '860px')
  assert.equal(page.need('tro-ly-noi').props.style.left, '290px')
  assert.equal(page.need('tro-ly-noi').props.style.height, '760px')
  assert.equal(page.need('tro-ly-noi').props.style.top, '70px')
  assert.equal(box.value, 'Mua 4 hộp mực')
  assert.deepEqual(caret, [5, 5], 'caret position must be preserved across expand')
  assert.equal(streamCalls, 1, 'expanding mid-stream must keep the exact same single SSE stream')

  // Complete stream while expanded -> answer lands in the same talk
  finishStream!()
  await page.settle()
  await page.settle()
  assert.match(page.text, /Đã trả lời xong sau khi phóng to\./)
  assert.equal(box.value, 'Mua 4 hộp mực')

  // First Escape shrinks back to compact exact previous position (panel stays open!)
  listeners.get('keydown')?.({ key: 'Escape' })
  await page.settle()
  assert.ok(page.el('tro-ly-noi'), 'first Escape from expanded must shrink, not close')
  assert.equal(page.need('tro-ly-mo-rong').props['aria-label'], 'Mở rộng')
  assert.equal(page.need('tro-ly-noi').props.style.left, compactStyle.left)
  assert.equal(page.need('tro-ly-noi').props.style.top, compactStyle.top)
  assert.equal(box.value, 'Mua 4 hộp mực')

  // Expand again then click "Thu nhỏ" -> restores exact previous position
  await page.click('tro-ly-mo-rong')
  assert.equal(page.need('tro-ly-mo-rong').props['aria-label'], 'Thu nhỏ')
  await page.click('tro-ly-mo-rong')
  assert.equal(page.need('tro-ly-mo-rong').props['aria-label'], 'Mở rộng')
  assert.equal(page.need('tro-ly-noi').props.style.left, compactStyle.left)
  assert.equal(page.need('tro-ly-noi').props.style.top, compactStyle.top)

  // Second Escape (from compact) closes the panel as before
  listeners.get('keydown')?.({ key: 'Escape' })
  await page.settle()
  assert.equal(page.el('tro-ly-noi'), null, 'Escape from compact must close the panel')
  assert.equal(page.find((p) => p['aria-controls'] === 'tro-ly-noi')?.props['aria-expanded'], false)
  page.unmount()
})

test('TroLyNoi adapts panel height cleanly on mobile when visualViewport shrinks for virtual keyboard', async (t) => {
  const prevStorage = globalThis.localStorage
  const prevAdd = globalThis.addEventListener
  const prevRemove = globalThis.removeEventListener
  const prevW = globalThis.innerWidth
  const prevH = globalThis.innerHeight
  const prevVV = globalThis.visualViewport
  const vvListeners = new Map<string, () => void>()
  const vv = {
    width: 390,
    height: 844,
    offsetTop: 0,
    addEventListener: (ev: string, fn: () => void) => vvListeners.set(ev, fn),
    removeEventListener: (ev: string) => vvListeners.delete(ev),
  }
  globalThis.localStorage = { getItem: () => null, setItem() {} } as unknown as Storage
  globalThis.addEventListener = () => {}
  globalThis.removeEventListener = () => {}
  globalThis.innerWidth = 390
  globalThis.innerHeight = 844
  Object.defineProperty(globalThis, 'visualViewport', { value: vv, configurable: true, writable: true })
  t.after(() => {
    asked.value = null
    globalThis.localStorage = prevStorage
    globalThis.addEventListener = prevAdd
    globalThis.removeEventListener = prevRemove
    globalThis.innerWidth = prevW
    globalThis.innerHeight = prevH
    Object.defineProperty(globalThis, 'visualViewport', { value: prevVV, configurable: true, writable: true })
  })

  asked.value = {}
  const page = await mountSfc('features/tro-ly/TroLyNoi.vue', { provide: { [NAVIGATE]: () => {} } } as Parameters<typeof mountSfc>[1]) as unknown as MountedPage
  const closedHeight = parseInt(page.need('tro-ly-noi').props.style.height, 10)
  assert.ok(closedHeight > 650, `mobile panel uses available height when keyboard closed: ${closedHeight}`)

  // Simulate virtual keyboard opening (visualViewport shrinks from 844 to 440)
  vv.height = 440
  vvListeners.get('resize')?.()
  await page.settle()
  const kbHeight = parseInt(page.need('tro-ly-noi').props.style.height, 10)
  assert.equal(kbHeight, 424, 'panel shrinks to fit above virtual keyboard (440 - 16)')
  assert.match(String(page.find((p) => p['aria-controls'] === 'tro-ly-noi')?.props.class), /\bhidden\b/, 'floating launcher hides while mobile keyboard is open')
  page.unmount()
})

test('TroLyNoi shows 3 customer-channel suggestions on truyenThong route and consult tasks instead of budget suggestions', async (t) => {
  const prevStorage = globalThis.localStorage
  const prevAdd = globalThis.addEventListener
  const prevRemove = globalThis.removeEventListener
  const prevW = globalThis.innerWidth
  const prevH = globalThis.innerHeight

  globalThis.localStorage = { getItem: () => null, setItem() {} } as unknown as Storage
  globalThis.addEventListener = () => {}
  globalThis.removeEventListener = () => {}
  globalThis.innerWidth = 1440
  globalThis.innerHeight = 900
  const consultCtx = { loai: 'ho-so' as const, id: 'task-tv-1', ten: 'Hoàng Thành', kenhKhach: true }
  t.after(() => {
    asked.value = null
    roiTrang(consultCtx)
    globalThis.localStorage = prevStorage
    globalThis.addEventListener = prevAdd
    globalThis.removeEventListener = prevRemove
    globalThis.innerWidth = prevW
    globalThis.innerHeight = prevH
  })

  // 1) On #/truyen-thong route
  const routeRef = ref({ name: 'truyenThong', params: {}, query: {} })
  asked.value = {}
  const page = await mountSfc('features/tro-ly/TroLyNoi.vue', {
    provide: { [NAVIGATE]: () => {}, [ROUTE]: routeRef },
  } as Parameters<typeof mountSfc>[1]) as unknown as MountedPage
  for (const s of GOI_Y_TRUYEN_THONG) assert.ok(page.text.includes(s), `expected channel suggestion: ${s}`)
  assert.doesNotMatch(page.text, /Ngân sách năm nay của đơn vị mình còn bao nhiêu/)

  // 2) Switching to a customer consult task keeps channel suggestions (not budget suggestions)
  routeRef.value = { name: 'task', params: { id: 'task-tv-1' }, query: {} }
  datTrang(consultCtx)
  await page.settle()
  for (const s of GOI_Y_TRUYEN_THONG) assert.ok(page.text.includes(s), `expected channel suggestion on consult task: ${s}`)
  assert.doesNotMatch(page.text, /Hồ sơ này có vượt ngân sách không/)

  // 3) Switching to a normal non-channel case restores case budget suggestions
  roiTrang(consultCtx)
  const normalCtx = { loai: 'ho-so' as const, id: 'task-buy-1', ten: 'Mua máy in' }
  datTrang(normalCtx)
  await page.settle()
  assert.match(page.text, /Hồ sơ này có vượt ngân sách không/)
  roiTrang(normalCtx)
  page.unmount()
})

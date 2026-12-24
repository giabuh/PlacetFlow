// SPDX-License-Identifier: Apache-2.0
// Capability card UI (TheKhaNang.vue) and "Soạn đề nghị" prompt flow (Chặng 1).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import type { KhaNangNut } from '../../../../../server/tro-ly/types.ts'
import { NAVIGATE } from '../../../core/run.ts'
import { keyOf } from '../hoi-thoai.ts'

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
    { id: 'duyet-nhanh', ten: 'Duyệt nhanh', moTa: 'Tôi lọc hồ sơ trong Việc cần làm để bạn xem và chọn trước khi xác nhận.', dieuKien: 'Đạt kiểm tra tự động.', nut: [{ nhan: 'Xem danh sách duyệt nhanh', loai: 'gui', cau: 'duyệt giúp các hồ sơ hợp lệ' }, { nhan: 'Xem điều kiện', loai: 'gui', cau: 'Khi nào hồ sơ được duyệt nhanh?' }] },
    { id: 'xep-viec', ten: 'Xếp thứ tự việc chờ duyệt', moTa: 'Gợi ý hồ sơ cần xem trước.', dieuKien: '', nut: [{ nhan: 'Gợi ý thứ tự duyệt', loai: 'gui', cau: 'hôm nay tôi nên duyệt gì trước?' }] },
    { id: 'soan-de-nghi', ten: 'Soạn đề nghị', moTa: 'Bạn mô tả nhu cầu, tôi điền bản nháp để bạn kiểm tra rồi gửi.', dieuKien: '', nut: [{ nhan: 'Soạn đề nghị', loai: 'soan', loiHoi: 'Bạn muốn đề nghị việc gì? Có thể nêu món cần mua hoặc dịch vụ và số tiền dự kiến, nếu biết.', goiY: 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu' }] },
    { id: 'kiem-tra-chi', ten: 'Kiểm tra trước khi chi', moTa: 'Kiểm tra ngân sách đơn vị và so giá các lần mua trước.', dieuKien: '', nut: [] },
    { id: 'tra-du-lieu', ten: 'Tra chi tiêu, ngân sách và đề nghị', moTa: 'Đọc hạn mức và tổng chi kèm nguồn.', dieuKien: '', nut: [] },
  ],
  gioiHan: [],
}

test('general capability card shows top 3 first and expands the full catalog on "Xem thêm N việc"', async () => {
  const actions: KhaNangNut[] = []
  const page = await mountSfc('features/tro-ly/TheKhaNang.vue', { k: GENERAL, onHanhDong: (b: KhaNangNut) => actions.push(b) } as Parameters<typeof mountSfc>[1])
  assert.match(page.text, /Duyệt nhanh/)
  assert.match(page.text, /Soạn đề nghị/)
  assert.doesNotMatch(page.text, /Kiểm tra trước khi chi/, 'items past top 3 stay folded initially')
  assert.match(page.text, /Xem thêm 2 việc/)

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
    gioiHan: [{ id: 'duyet-nhanh', ten: 'Duyệt nhanh', lyDo: 'Tài khoản của bạn chưa thuộc nhóm duyệt.' }],
    danhSach: [
      { id: 'duyet-nhanh', ten: 'Duyệt nhanh', lyDo: 'Tài khoản của bạn chưa thuộc nhóm duyệt.', duocDung: false },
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
      'Bạn có quyền xử lý hồ sơ ở bước duyệt. Việc xác nhận dữ liệu của phòng được xử lý riêng.',
      'Hồ sơ đã đạt kiểm tra tự động của quy trình. Nếu tính tác động bị lỗi hoặc kết quả là Cao/Nghiêm trọng, hồ sơ cần xem riêng.',
      'Khi có số liệu ngân sách, trợ lý loại khoản làm số dư sau duyệt nhỏ hơn 0. Số dư đúng 0 vẫn qua điều kiện này. Khi thiếu số liệu, không khẳng định ngân sách đã đủ.',
      'Người dùng xem danh sách, chọn hồ sơ và xác nhận. Máy chủ kiểm lại quyền và điều kiện ở bước xác nhận.',
    ],
    nut: [{ nhan: 'Xem danh sách duyệt nhanh', loai: 'gui', cau: 'duyệt giúp các hồ sơ hợp lệ' }],
  }
  const page = await mountSfc('features/tro-ly/TheKhaNang.vue', { k, onHanhDong: (b: KhaNangNut) => actions.push(b) } as Parameters<typeof mountSfc>[1])
  assert.match(page.text, /đã đạt kiểm tra tự động/)
  assert.match(page.text, /Số dư đúng 0/)
  await page.press('Xem danh sách duyệt nhanh')
  assert.equal((actions[0] as Extract<KhaNangNut, { loai: 'gui' }>).cau, 'duyệt giúp các hồ sơ hợp lệ')
})

test('the "Soạn đề nghị" button asks what is needed without the server, preserves typed input, focuses input, and suggestion fills without sending', async (t) => {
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
            { id: 'duyet-nhanh', ten: 'Duyệt nhanh', moTa: 'Mở Việc cần làm.', dieuKien: '', nut: [{ nhan: 'Mở Việc cần làm', loai: 'mo-trang', trang: 'tasks' }] },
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
    globalThis.localStorage = prevStorage
    globalThis.addEventListener = prevAdd
    globalThis.removeEventListener = prevRemove
    globalThis.innerWidth = prevW
    globalThis.innerHeight = prevH
    globalThis.fetch = prevFetch
  })

  const navs: unknown[][] = []
  const page = await mountSfc('features/tro-ly/TroChuyen.vue', { provide: { [NAVIGATE]: (...a: unknown[]) => navs.push(a) } } as Parameters<typeof mountSfc>[1]) as unknown as MountedPage

  const box = page.need('tro-ly-cau')
  let focuses = 0
  box.focus = () => { focuses++ }

  // User already typed something in the input box -> clicking "Soạn đề nghị" MUST preserve it and focus the box.
  box.props['onUpdate:modelValue']!('chữ đang gõ dở')
  await page.settle()
  assert.equal(box.value, 'chữ đang gõ dở')

  await page.press('Soạn đề nghị')
  assert.match(page.text, /Bạn muốn đề nghị việc gì\? Có thể nêu món cần mua hoặc dịch vụ và số tiền dự kiến, nếu biết\./)
  assert.match(page.text, /Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu/)
  assert.equal(box.value, 'chữ đang gõ dở', 'existing typed input must be preserved')
  assert.ok(focuses >= 1, 'focus must move to #tro-ly-cau')
  assert.equal(fetches, 0, 'zero network calls on Soạn đề nghị button')

  // Clicking the suggestion chip ONLY fills the input without auto-sending.
  await page.press('Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu')
  assert.equal(box.value, 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu')
  assert.equal(fetches, 0, 'clicking suggestion chip must only fill input, never auto-send')

  // Clicking a page-navigation button ("Mở Việc cần làm") calls navigate('tasks').
  await page.press('Mở Việc cần làm')
  assert.deepEqual(navs, [['tasks']])
  page.unmount()
})

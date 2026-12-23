// SPDX-License-Identifier: Apache-2.0
// Draft card UI (TheBanNhap.vue), reactive draft hand-off (nhap.ts), and live reload in NewRequest.vue (Chặng 2).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { RUN, REFRESH, NAVIGATE } from '../../../core/run.ts'
import { giuNhap, layNhap, nhapMoi } from '../nhap.ts'

const DRAFT = {
  key: 'mua-sam',
  processId: 'mua-sam:1:a',
  name: 'Đề nghị mua sắm',
  values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000, note: 'Kho chỉ còn một hộp dự phòng' },
  muc: [
    { id: 'title', ten: 'Nội dung đề nghị', giaTri: 'Mua 4 hộp mực cho Kho' },
    { id: 'soTien', ten: 'Số tiền (đồng)', giaTri: '1.500.000 đ' },
    { id: 'note', ten: 'Thuyết minh', giaTri: 'Kho chỉ còn một hộp dự phòng' },
  ],
  daCapNhat: ['note'],
  conThieu: ['Mã số thuế nhà cung cấp'],
  buocDuyet: ['Trưởng phòng duyệt'],
  dieu: [],
}

type FakeEl = { value?: unknown; [k: string]: unknown }
type MountedPage = Omit<Awaited<ReturnType<typeof mountSfc>>, 'need'> & { need: (id: string) => FakeEl; unmount: () => void }

test('TheBanNhap renders filled fields, updated badge, missing fields, and emits mo on "Mở bản nháp"', async () => {
  let opened = 0
  const page = await mountSfc('features/tro-ly/TheBanNhap.vue', { d: DRAFT, onMo: () => { opened++ } } as Parameters<typeof mountSfc>[1])
  assert.match(page.text, /Đề nghị mua sắm/)
  assert.match(page.text, /Mua 4 hộp mực cho Kho/)
  assert.match(page.text, /1\.500\.000 đ/)
  assert.match(page.text, /Kho chỉ còn một hộp dự phòng/)
  assert.match(page.text, /Còn thiếu:.*Mã số thuế nhà cung cấp/)
  assert.match(page.text, /mới sửa/i)
  await page.press('Mở bản nháp')
  assert.equal(opened, 1)
})

test('TheBanNhap shows manual-fill guidance when model failed (loiModel) and still allows opening the draft', async () => {
  let opened = 0
  const failed = { ...DRAFT, values: {}, muc: [], daCapNhat: [], conThieu: ['Nội dung đề nghị', 'Số tiền (đồng)'], loiModel: true }
  const page = await mountSfc('features/tro-ly/TheBanNhap.vue', { d: failed, onMo: () => { opened++ } } as Parameters<typeof mountSfc>[1])
  assert.match(page.text, /điền tiếp/i)
  assert.match(page.text, /Nội dung đề nghị/)
  await page.press('Mở bản nháp')
  assert.equal(opened, 1)
})

test('giuNhap bumps nhapMoi signal so an already-open form receives the latest edited draft', () => {
  const store = new Map<string, string>()
  const prev = globalThis.sessionStorage
  globalThis.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } as unknown as Storage
  try {
    const before = nhapMoi.value
    giuNhap({ key: 'mua-sam', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000 } }, 'Mua 4 hộp mực', false, undefined)
    assert.equal(nhapMoi.value, before + 1)
    assert.equal(layNhap('mua-sam', undefined)!.values.soTien, 1_500_000)

    giuNhap({ key: 'mua-sam', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000, note: 'Kho chỉ còn một hộp dự phòng' } }, 'Bổ sung lý do', false, undefined)
    assert.equal(nhapMoi.value, before + 2)
    assert.equal(layNhap('mua-sam', undefined)!.values.note, 'Kho chỉ còn một hộp dự phòng')
  } finally {
    if (prev === undefined) delete (globalThis as { sessionStorage?: Storage }).sessionStorage
    else globalThis.sessionStorage = prev
  }
})

test('NewRequest adopts updated draft values when "Mở bản nháp" is pressed again on the same open process', async () => {
  const store = new Map<string, string>()
  const prev = globalThis.sessionStorage
  globalThis.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } as unknown as Storage
  const processes = [{
    id: 'mua-sam:1:a',
    key: 'mua-sam',
    name: 'Đề nghị mua sắm',
    fields: [
      { id: 'title', name: 'Nội dung đề nghị', type: 'string', writable: true, required: true },
      { id: 'soTien', name: 'Số tiền (đồng)', type: 'long', writable: true, required: true },
      { id: 'note', name: 'Thuyết minh', type: 'string', writable: true, required: false },
    ],
  }]
  try {
    giuNhap({ key: 'mua-sam', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000 } }, 'Mua 4 hộp mực', false, undefined)
    const page = await mountSfc('features/requests/NewRequest.vue', {
      processKey: 'mua-sam',
      processes,
      loaded: true,
      provide: { [RUN]: async (_l: string, fn: () => unknown) => fn(), [REFRESH]: async () => {}, [NAVIGATE]: () => {} },
    } as Parameters<typeof mountSfc>[1]) as MountedPage
    assert.equal(page.need('f-title').value, 'Mua 4 hộp mực cho Kho')
    assert.equal(page.need('f-soTien').value, '1.500.000')

    // Now user edits draft in chat (adds note, keeps 1.500.000) and clicks "Mở bản nháp" again on the same process.
    giuNhap({ key: 'mua-sam', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000, note: 'Kho chỉ còn một hộp dự phòng' } }, 'Bổ sung lý do', false, undefined)
    await page.settle()
    assert.equal(page.need('f-title').value, 'Mua 4 hộp mực cho Kho')
    assert.equal(page.need('f-soTien').value, '1.500.000')
    assert.equal(page.need('f-note').value, 'Kho chỉ còn một hộp dự phòng')
    page.unmount()
  } finally {
    if (prev === undefined) delete (globalThis as { sessionStorage?: Storage }).sessionStorage
    else globalThis.sessionStorage = prev
  }
})

test('draft -> edit -> reopen creates 0 submitted requests; pressing Gửi creates 1; a second distinct need creates a second request', async () => {
  const store = new Map<string, string>()
  const prevStorage = globalThis.sessionStorage
  const submitted: { processId: string; values: Record<string, unknown> }[] = []
  globalThis.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } as unknown as Storage
  const callApi = async (path: string, opts: { method?: string; body?: { processId: string; values: Record<string, unknown> } } = {}) => {
    if (path === '/requests' && opts.method === 'POST') {
      submitted.push(opts.body!)
      return { id: `req-${submitted.length}` }
    }
    return { items: [] }
  }

  const processes = [
    {
      id: 'mua-sam:1:a', key: 'mua-sam', name: 'Đề nghị mua sắm',
      fields: [
        { id: 'title', name: 'Nội dung đề nghị', type: 'string', writable: true, required: true },
        { id: 'soTien', name: 'Số tiền (đồng)', type: 'long', writable: true, required: true },
        { id: 'note', name: 'Thuyết minh', type: 'string', writable: true, required: false },
      ],
    },
    {
      id: 'tam-ung:1:a', key: 'tam-ung', name: 'Đề nghị tạm ứng',
      fields: [
        { id: 'title', name: 'Mục đích tạm ứng', type: 'string', writable: true, required: true },
        { id: 'soTien', name: 'Số tiền (đồng)', type: 'long', writable: true, required: true },
      ],
    },
  ]

  let lastRun: Promise<unknown> = Promise.resolve()
  const run = (_l: string, fn: () => unknown) => { lastRun = Promise.resolve().then(fn); return lastRun }

  try {
    // 1) Draft v1 -> open -> edit v2 -> reopen -> STILL 0 submitted requests
    giuNhap({ key: 'mua-sam', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000 } }, 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu', false, undefined)
    const p1 = await mountSfc('features/requests/NewRequest.vue', {
      processKey: 'mua-sam', processes, loaded: true, callApi,
      provide: { [RUN]: run, [REFRESH]: async () => {}, [NAVIGATE]: () => {} },
    } as Parameters<typeof mountSfc>[1]) as MountedPage
    assert.equal(submitted.length, 0)

    giuNhap({ key: 'mua-sam', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000, note: 'Kho chỉ còn một hộp dự phòng' } }, 'Bổ sung lý do là kho chỉ còn một hộp dự phòng', false, undefined)
    await p1.settle()
    assert.equal(submitted.length, 0, 'drafting, editing and reopening must create 0 requests')

    // 2) User presses Gửi -> exactly 1 new request with the latest edited values
    await p1.press('Gửi đề nghị')
    await lastRun
    assert.equal(submitted.length, 1)
    assert.equal(submitted[0].processId, 'mua-sam:1:a')
    assert.equal(submitted[0].values.soTien, '1500000')
    assert.equal(submitted[0].values.note, 'Kho chỉ còn một hộp dự phòng')
    p1.unmount()

    // 3) Distinct second business need -> opens its own form and submits a separate second request
    giuNhap({ key: 'tam-ung', values: { title: 'Tạm ứng công tác Hà Nội', soTien: 5_000_000 } }, 'Tạm ứng 5 triệu đi công tác Hà Nội', false, undefined)
    const p2 = await mountSfc('features/requests/NewRequest.vue', {
      processKey: 'tam-ung', processes, loaded: true, callApi,
      provide: { [RUN]: run, [REFRESH]: async () => {}, [NAVIGATE]: () => {} },
    } as Parameters<typeof mountSfc>[1]) as MountedPage
    assert.equal(submitted.length, 1)
    await p2.press('Gửi đề nghị')
    await lastRun
    assert.equal(submitted.length, 2)
    assert.equal(submitted[1].processId, 'tam-ung:1:a')
    assert.equal(submitted[1].values.soTien, '5000000')
    p2.unmount()
  } finally {
    if (prevStorage === undefined) delete (globalThis as { sessionStorage?: Storage }).sessionStorage
    else globalThis.sessionStorage = prevStorage
  }
})

test('sending a prepared draft again after an unanswered try carries the same id, whether its card is opened again or not', async () => {
  const store = new Map<string, string>()
  const prevStorage = globalThis.sessionStorage
  globalThis.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } as unknown as Storage
  const sent: string[] = []
  const callApi = async (path: string, opts: { body?: { requestId: string } } = {}) => {
    if (path !== '/requests') return { items: [] }
    sent.push(opts.body!.requestId)
    throw Object.assign(new Error('Chưa xác nhận được'), { status: 502 })
  }
  const processes = [{ id: 'mua-sam:1:a', key: 'mua-sam', name: 'Đề nghị mua sắm', fields: [{ id: 'title', name: 'Nội dung', type: 'string', writable: true, required: true }] }]
  let lastRun: Promise<unknown> = Promise.resolve()
  const run = (_l: string, fn: () => unknown) => { lastRun = Promise.resolve().then(fn).catch(() => {}); return lastRun }
  const card = (requestId: string) => ({ key: 'mua-sam', requestId, values: { title: 'Mua mực' } })
  const [first, second] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
  try {
    giuNhap(card(first), 'Mua mực', false, undefined)
    const page = await mountSfc('features/requests/NewRequest.vue', { processKey: 'mua-sam', processes, loaded: true, callApi,
      provide: { [RUN]: run, [REFRESH]: async () => {}, [NAVIGATE]: () => {} } } as Parameters<typeof mountSfc>[1]) as MountedPage
    const send = async () => { await page.press('Gửi đề nghị'); await lastRun; await page.settle() }
    await send()
    await send()
    for (const id of [first, second]) { giuNhap(card(id), 'Mua mực', false, undefined); await page.settle(); await send() }
    assert.deepEqual(sent, [first, first, first, second])
    page.unmount()
  } finally {
    if (prevStorage === undefined) delete (globalThis as { sessionStorage?: Storage }).sessionStorage
    else globalThis.sessionStorage = prevStorage
  }
})

test('a draft of the assistant opens only for the person it was made for, and is gone once somebody else looks', () => {
  const held = new Map<string, string>()
  const prev = globalThis.sessionStorage
  globalThis.sessionStorage = { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => held.set(k, v), removeItem: (k: string) => held.delete(k) } as unknown as Storage
  try {
    giuNhap({ key: 'mua-sam', values: { title: 'Của Lan' } }, '', false, 'lan')
    assert.equal(layNhap('mua-sam', 'lan')!.values.title, 'Của Lan')
    giuNhap({ key: 'mua-sam', values: { title: 'Của Lan' } }, '', false, 'lan')
    assert.equal(layNhap('mua-sam', 'minh'), null)
    assert.equal(held.size, 0)
  } finally {
    if (prev === undefined) delete (globalThis as { sessionStorage?: Storage }).sessionStorage
    else globalThis.sessionStorage = prev
  }
})

test('the form opened from an answer of the question page gets its draft, under the person who asked', async () => {
  const store = new Map<string, string>(), prev = globalThis.sessionStorage
  globalThis.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) } as unknown as Storage
  // Imported here: only once dev/mount-sfc.mts has put its own core/api.ts in place.
  const { kc } = await import('../../../core/api.ts')
  kc.tokenParsed = { sub: 'lan' }
  try {
    const went: string[] = []
    const page = await mountSfc('features/ekg/HoiDap.vue', { initial: { cau: 'Mua mực', answer: { by: 'mau', text: '' }, citations: [], steps: [], deNghi: DRAFT }, provide: { [NAVIGATE]: (name: string) => went.push(name) } } as unknown as Parameters<typeof mountSfc>[1])
    await page.press('Mở biểu mẫu đã điền')
    assert.deepEqual(went, ['start'])
    assert.equal(layNhap('mua-sam', 'lan')?.values.title, 'Mua 4 hộp mực cho Kho')
    page.unmount()
  } finally {
    delete kc.tokenParsed
    globalThis.sessionStorage = prev
  }
})

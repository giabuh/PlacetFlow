// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RUN } from '../../../core/run.ts'

const field = (id: string, name: string, opts: { required?: boolean; type?: string; writable?: boolean } = {}) => ({
  id,
  name,
  type: opts.type ?? 'string',
  writable: opts.writable ?? true,
  readable: true,
  required: opts.required ?? false,
})

const INTAKE_PROCESS = {
  id: 'tu-van-khach-hang:1:100',
  key: 'tu-van-khach-hang',
  name: 'Tiếp nhận & tư vấn khách hàng',
  fields: [
    field('title', 'Tiêu đề nhu cầu', { required: true }),
    field('hoTenKhach', 'Họ tên khách hàng', { required: true }),
    field('sdt', 'Số điện thoại'),
    field('sanPham', 'Sản phẩm / Gói quan tâm', { required: true }),
    field('chiNhanh', 'Khu vực / Chi nhánh', { required: true }),
    field('nhuCau', 'Nội dung nhu cầu'),
    field('nguonKenh', 'Nguồn kênh'),
    field('senderId', 'Mã khách trên kênh'),
    field('lyDoCanNguoi', 'Lý do cần tư vấn viên'),
    field('baiId', 'Mã bài truyền thông'),
  ],
}

const POST_APPROVAL_PROCESS = {
  id: 'duyet-truyen-thong:1:200',
  key: 'duyet-truyen-thong',
  name: 'Duyệt bài truyền thông',
  fields: [
    field('title', 'Tiêu đề bài truyền thông', { required: true }),
    field('baiId', 'Mã bài truyền thông'),
    field('sanPham', 'Sản phẩm / Dịch vụ', { required: true }),
    field('tomTat', 'Tóm tắt nội dung'),
  ],
}

const baseProvide = () => ({
  [RUN]: async (_label: string, fn: () => Promise<unknown> | unknown) => { await fn() },
  [REFRESH]: async () => {},
  [NAVIGATE]: () => {},
})

const optionValues = (datalist: MountedElement | null): string[] =>
  (datalist?.children ?? [])
    .filter((c) => c.tag === 'option')
    .map((c) => String(c.props.value ?? c.value ?? ''))

test('customer-intake manual form hides internal channel fields and populates EKG + channel datalist suggestions', async () => {
  const calls: Array<{ path: string; method: string; body?: unknown }> = []
  const callApi = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
    calls.push({ path, method: opts.method ?? 'GET', body: opts.body })
    if (path === '/truyen-thong/cau-hinh') {
      return {
        nguon: {
          items: [
            { ten: 'Gói Cloud ERP Pro', chiNhanh: 'TP.HCM' },
            { ten: 'Gói CRM Doanh nghiệp', chiNhanh: 'Hà Nội' },
            { ten: 'Gói Cloud ERP Pro', chiNhanh: 'TP.HCM' },
            { ten: '  ', chiNhanh: '' },
            { ten: 'Gói Hóa đơn điện tử', chiNhanh: 'Đà Nẵng' },
          ],
        },
      }
    }
    return { id: 'req-1' }
  }

  const page = await mountSfc('features/requests/NewRequest.vue', {
    processKey: 'tu-van-khach-hang',
    processes: [INTAKE_PROCESS],
    loaded: true,
    busy: '',
    callApi,
    provide: baseProvide(),
  }) as MountedPage

  // Human fields are rendered
  for (const id of ['title', 'hoTenKhach', 'sdt', 'sanPham', 'chiNhanh', 'nhuCau', 'nguonKenh']) {
    assert.ok(page.el(`f-${id}`), `expected human field f-${id} to render`)
  }
  // Internal channel fields are hidden
  for (const id of ['senderId', 'lyDoCanNguoi', 'baiId']) {
    assert.equal(page.el(`f-${id}`), null, `expected internal field f-${id} to be hidden`)
  }
  assert.doesNotMatch(page.text, /Mã khách trên kênh|Lý do cần tư vấn viên|Mã bài truyền thông/)

  // Comboboxes: list attribute + datalist options populated from /truyen-thong/cau-hinh and static channel list
  assert.equal(calls.some((c) => c.method === 'GET' && c.path === '/truyen-thong/cau-hinh'), true)
  assert.equal(page.need('f-sanPham').props.list, 'fl-sanPham')
  assert.deepEqual(optionValues(page.el('fl-sanPham')), [
    'Gói Cloud ERP Pro',
    'Gói CRM Doanh nghiệp',
    'Gói Hóa đơn điện tử',
  ])

  assert.equal(page.need('f-chiNhanh').props.list, 'fl-chiNhanh')
  assert.deepEqual(optionValues(page.el('fl-chiNhanh')), ['TP.HCM', 'Hà Nội', 'Đà Nẵng'])

  assert.equal(page.need('f-nguonKenh').props.list, 'fl-nguonKenh')
  assert.deepEqual(optionValues(page.el('fl-nguonKenh')), [
    'Đăng ký trực tiếp',
    'Hotline',
    'Facebook Messenger',
    'Bình luận Facebook',
    'Giới thiệu',
  ])

  // Plain fields without suggestions keep no list/datalist
  assert.equal(page.need('f-hoTenKhach').props.list, undefined)
  assert.equal(page.el('fl-hoTenKhach'), null)

  // Submitting manual form omits hidden optional internal fields cleanly
  const typeInto = (id: string, value: string) => {
    const fn = page.need(id).props['onUpdate:modelValue'] as (v: string) => void
    fn(value)
  }
  typeInto('f-title', 'Khách hỏi gói ERP')
  typeInto('f-hoTenKhach', 'Nguyễn Minh Anh')
  typeInto('f-sanPham', 'Gói Cloud ERP Pro')
  typeInto('f-chiNhanh', 'TP.HCM')
  await page.settle()
  const form = page.find((p) => typeof p.onSubmit === 'function')!
  await (form.props.onSubmit as (e: { preventDefault(): void }) => Promise<void>)({ preventDefault() {} })
  await page.settle()

  const post = calls.find((c) => c.method === 'POST' && c.path === '/requests')
  assert.ok(post, 'expected POST /requests on submit')
  const sentValues = (post.body as { values: Record<string, unknown> }).values
  assert.equal(sentValues.hoTenKhach, 'Nguyễn Minh Anh')
  assert.equal(sentValues.sanPham, 'Gói Cloud ERP Pro')
  assert.equal('senderId' in sentValues, false)
  assert.equal('lyDoCanNguoi' in sentValues, false)
  assert.equal('baiId' in sentValues, false)

  page.unmount()
})

test('customer-intake form degrades gracefully when /truyen-thong/cau-hinh fails and never hides required fields', async () => {
  const processWithRequiredSender = {
    ...INTAKE_PROCESS,
    id: 'tu-van-khach-hang:2:101',
    fields: INTAKE_PROCESS.fields.map((f) => (f.id === 'senderId' ? { ...f, required: true } : f)),
  }
  const callApi = async (path: string) => {
    if (path === '/truyen-thong/cau-hinh') throw new Error('network down')
    return {}
  }

  const page = await mountSfc('features/requests/NewRequest.vue', {
    processKey: 'tu-van-khach-hang',
    processes: [processWithRequiredSender],
    loaded: true,
    busy: '',
    callApi,
    provide: baseProvide(),
  }) as MountedPage

  assert.ok(page.el('f-senderId'), 'required internal field must never be hidden')
  assert.equal(page.el('f-lyDoCanNguoi'), null, 'optional lyDoCanNguoi stays hidden')
  assert.equal(page.el('f-baiId'), null, 'optional baiId stays hidden')
  assert.equal(page.need('f-sanPham').props.list, undefined)
  assert.equal(page.el('fl-sanPham'), null)
  assert.equal(page.need('f-chiNhanh').props.list, undefined)
  assert.equal(page.el('fl-chiNhanh'), null)
  assert.equal(page.need('f-nguonKenh').props.list, 'fl-nguonKenh')
  assert.equal(optionValues(page.el('fl-nguonKenh')).length, 5)
  page.unmount()
})

test('non-intake process without senderId keeps baiId visible and does not fetch intake suggestions', async () => {
  const calls: string[] = []
  const callApi = async (path: string) => {
    calls.push(path)
    return {}
  }

  const page = await mountSfc('features/requests/NewRequest.vue', {
    processKey: 'duyet-truyen-thong',
    processes: [POST_APPROVAL_PROCESS],
    loaded: true,
    busy: '',
    callApi,
    provide: baseProvide(),
  }) as MountedPage

  assert.ok(page.el('f-baiId'), 'duyet-truyen-thong must NOT hide baiId')
  assert.match(page.text, /Mã bài truyền thông/)
  assert.equal(calls.includes('/truyen-thong/cau-hinh'), false)
  assert.equal(page.need('f-sanPham').props.list, undefined)
  assert.equal(page.el('fl-sanPham'), null)
  page.unmount()
})

// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { DEFAULT_CAU_HINH, type GwFn } from '../nguon-tri-thuc.ts'
import { xoaToanBoCacheGiu } from '../ho-so-khach.ts'
import { xoaCacheNhomTuVan, type KenhKhachDeps } from '../routes-kenh-khach.ts'
import { hoTro, nhanDienTinhHuong, trichCachXuLy } from '../tro-ly-tu-van.ts'

const NOOP_LOG = {
  info() {},
  warn() {},
  error() {},
}

function user(username: string, roles: string[] = ['nhan-vien'], name = username): AuthUser {
  return {
    id: `u-${username}`,
    token: `tok-${username}`,
    username,
    name,
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles,
    email: `${username}@example.com`,
    firstName: name,
    lastName: '',
    acr: null,
    authTime: null,
    sid: null,
  }
}

function parseQuyCheTxt(raw: string): Array<{ ma: string; tieuDe: string; noiDung: string }> {
  const blocks = raw.split(/\r?\n\r?\n+/).map((b) => b.trim()).filter(Boolean)
  const out: Array<{ ma: string; tieuDe: string; noiDung: string }> = []
  for (const block of blocks) {
    const m = /^(Điều\s+\d+)\.\s*([^\r\n]+)\r?\n([\s\S]+)$/i.exec(block)
    if (!m) continue
    out.push({ ma: m[1].trim(), tieuDe: m[2].trim(), noiDung: m[3].trim() })
  }
  return out
}

function makeDeps(overrides: Partial<KenhKhachDeps> = {}): KenhKhachDeps {
  return {
    gw: async () => [],
    bffToken: async () => 'svc',
    startRequest: async () => ({ process_instance_id: 'pi-default' }),
    env: { TRUYEN_THONG_WORKER: 'off' },
    fetchFn: async () => {
      throw new Error('fetchFn must not be called in this test')
    },
    log: NOOP_LOG,
    ...overrides,
  }
}

// ---------------- 1. nhanDienTinhHuong ----------------

test('nhanDienTinhHuong recognizes all 4 situations plus khac and enforces priority', () => {
  // xin-giam-gia takes priority even when lyDoCanNguoi mentions Quy chế chặn
  assert.equal(
    nhanDienTinhHuong(['Khóa này học phí sao?', 'Giảm cho em 30% luôn được không'], 'Quy chế chặn: vượt mức giảm 15%'),
    'xin-giam-gia',
  )
  assert.equal(nhanDienTinhHuong(['Có bớt thêm chút được không shop?'], 'Khách xin gặp người'), 'xin-giam-gia')
  assert.equal(nhanDienTinhHuong(['Xin discount hay khuyến mãi thêm nhé'], ''), 'xin-giam-gia')
  assert.equal(nhanDienTinhHuong(['Chỗ khác rẻ hơn bên mình nhiều'], ''), 'xin-giam-gia')

  // ngoai-ekg
  assert.equal(
    nhanDienTinhHuong(['Bên mình có dạy lập trình Rust nâng cao không?'], 'Nội dung không có trong EKG'),
    'ngoai-ekg',
  )
  assert.equal(
    nhanDienTinhHuong(['Cho hỏi gói custom cho 500 nhân sự'], 'Câu hỏi ngoài phạm vi dữ liệu EKG'),
    'ngoai-ekg',
  )
  assert.equal(
    nhanDienTinhHuong(['Tôi muốn hỏi chính sách đặc biệt'], 'Trả lời tự động vượt quyền theo Quy chế'),
    'ngoai-ekg',
  )

  // phan-nan (including refund complaint containing 100% -> phan-nan, not xin-giam-gia)
  assert.equal(
    nhanDienTinhHuong(['Dịch vụ quá tệ, tôi rất thất vọng và yêu cầu hoàn tiền 100%'], 'Khách cần gặp người'),
    'phan-nan',
  )
  assert.equal(nhanDienTinhHuong(['Tôi muốn khiếu nại vì tư vấn sai'], ''), 'phan-nan')
  assert.equal(nhanDienTinhHuong(['Shop làm ăn kiểu lừa đảo vậy'], ''), 'phan-nan')

  // hoi-lich
  assert.equal(nhanDienTinhHuong(['Cho hỏi lịch khai giảng và ca học cuối tuần'], 'Khách xin gặp người'), 'hoi-lich')
  assert.equal(nhanDienTinhHuong(['Giờ học lớp tối mấy giờ vậy ạ?'], ''), 'hoi-lich')

  // khac (no false positives from "lựa chọn", "thực tế", "cảm ơn")
  assert.equal(
    nhanDienTinhHuong(['Mình muốn lựa chọn giải pháp sát thực tế công việc, cảm ơn shop', 'SĐT 0909123456'], 'Khách để lại SĐT'),
    'khac',
  )

  // NFD-decomposed Vietnamese text still matches accurately
  assert.equal(nhanDienTinhHuong(['Giảm cho em chút nhé'.normalize('NFD')], ''), 'xin-giam-gia')
  assert.equal(nhanDienTinhHuong(['Dịch vụ quá tệ'.normalize('NFD')], ''), 'phan-nan')
  assert.equal(nhanDienTinhHuong(['Cho hỏi lịch khai giảng'.normalize('NFD')], ''), 'hoi-lich')
})

// ---------------- 2. trichCachXuLy ----------------

test('trichCachXuLy extracts steps + nguon from matching regulation clause and returns null when unmatched', () => {
  const sampleQuyChe = [
    {
      ma: 'dieu-1',
      tieuDe: 'Ưu đãi và giảm giá',
      noiDung: [
        '1. Không hứa mức giảm không có trong EKG.',
        '2. Gợi ý ưu đãi đang có như giảm 15% cho nhóm 2.',
        '3. Mời học thử buổi đầu và xin SĐT để gửi lịch.',
        '4. Mọi trường hợp đặc biệt chuyển trưởng nhóm phê duyệt.',
        '5. Bước thứ năm vượt quá giới hạn 4 bước sẽ bị cắt.',
      ].join('\n'),
    },
    {
      ma: 'dieu-2',
      tieuDe: 'Xử lý phàn nàn và hoàn tiền',
      noiDung: 'Lắng nghe và xin lỗi khách hàng trước. Không tranh cãi trên Messenger. Xin SĐT và chuyển trưởng nhóm xử lý trong 2 giờ.',
    },
  ]

  const discount = trichCachXuLy('xin-giam-gia', sampleQuyChe)
  assert.ok(discount)
  assert.equal(discount.nguon, 'Quy chế truyền thông · Ưu đãi và giảm giá')
  assert.equal(discount.buoc.length, 4)
  assert.equal(discount.buoc[0], 'Không hứa mức giảm không có trong EKG.')
  assert.equal(discount.buoc[1], 'Gợi ý ưu đãi đang có như giảm 15% cho nhóm 2.')

  const complaint = trichCachXuLy('phan-nan', sampleQuyChe)
  assert.ok(complaint)
  assert.equal(complaint.nguon, 'Quy chế truyền thông · Xử lý phàn nàn và hoàn tiền')
  assert.equal(complaint.buoc.length, 3)

  // No matching clause -> null
  assert.equal(trichCachXuLy('hoi-lich', sampleQuyChe), null)
  assert.equal(trichCachXuLy('khac', sampleQuyChe), null)
  assert.equal(trichCachXuLy('xin-giam-gia', []), null)
})

test('trichCachXuLy matches real pack quy-che-truyen-thong.txt files (dao-tao and doanh-nghiep)', () => {
  const daoTaoClauses = parseQuyCheTxt(readFileSync('goi/dao-tao/quy-che-truyen-thong.txt', 'utf8'))
  const dnClauses = parseQuyCheTxt(readFileSync('goi/doanh-nghiep/quy-che-truyen-thong.txt', 'utf8'))

  const dtDiscount = trichCachXuLy('xin-giam-gia', daoTaoClauses)
  assert.ok(dtDiscount, 'dao-tao must match xin-giam-gia')
  assert.match(dtDiscount.nguon, /Quy chế truyền thông · Tính chính xác về học phí và lịch khai giảng/)
  assert.ok(dtDiscount.buoc.length >= 1 && dtDiscount.buoc.length <= 4)

  const dtSchedule = trichCachXuLy('hoi-lich', daoTaoClauses)
  assert.ok(dtSchedule, 'dao-tao must match hoi-lich')
  assert.match(dtSchedule.nguon, /lịch khai giảng/i)

  const dtOutOfEkg = trichCachXuLy('ngoai-ekg', daoTaoClauses)
  assert.ok(dtOutOfEkg, 'dao-tao must match ngoai-ekg')

  const dnDiscount = trichCachXuLy('xin-giam-gia', dnClauses)
  assert.ok(dnDiscount, 'doanh-nghiep must match xin-giam-gia')
  assert.match(dnDiscount.nguon, /Quy chế truyền thông · Nguyên tắc công khai giá và ưu đãi/)

  const dnOutOfEkg = trichCachXuLy('ngoai-ekg', dnClauses)
  assert.ok(dnOutOfEkg, 'doanh-nghiep must match ngoai-ekg')

  // Real doanh-nghiep Điều 2 quotes "hoàn tiền 100% không điều kiện" as a forbidden ad phrase, NOT complaint handling -> must return null
  assert.equal(
    trichCachXuLy('phan-nan', dnClauses),
    null,
    'doanh-nghiep Điều 2 (Từ ngữ cấm) must not false-match phan-nan',
  )
})

// ---------------- 3. hoTro() with LLM + fallback + anti-hallucination ----------------

test('hoTro builds summary via chat, matches Quy chế, reuses EKG-grounded goiY, and falls back cleanly on LLM error or hallucinated price', async () => {
  xoaToanBoCacheGiu()
  const mockGw: GwFn = async (_svc, path) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, nguon_slug: 'khoa_hoc', quy_che_ma: 'quy-che-truyen-thong' }]
    }
    if (path.startsWith('/data/hoi_thoai')) {
      return [{ sender_id: 'sb_thanh', ho_ten: 'Hoàng Thành', san_pham: 'Fullstack AI', chi_nhanh: 'Bình Thạnh' }]
    }
    if (path.startsWith('/data/tuong_tac_fb')) {
      // Returned desc (newest first) as queried by order=tao_luc.desc
      return [
        {
          id: 'm3',
          chieu: 'ra',
          noi_dung: 'Dạ được ạ, bên em hỗ trợ giảm 30%...',
          kiem_soat_ok: false,
          canh_bao: [{ loai: 'phan-tram-sai', giaTri: '30%', lyDo: 'Vượt mức giảm EKG 15%' }],
          tao_luc: '2026-12-20T04:05:00Z',
        },
        {
          id: 'm2',
          chieu: 'vao',
          noi_dung: 'Giảm cho em 30% luôn được không, em học một mình thôi',
          kiem_soat_ok: true,
          canh_bao: [],
          tao_luc: '2026-12-20T04:04:00Z',
        },
        {
          id: 'm1',
          chieu: 'ra',
          noi_dung: 'Dạ học phí Fullstack AI là 9.800.000đ, giảm 15% khi đăng ký nhóm 2 ạ.',
          kiem_soat_ok: true,
          canh_bao: [],
          tao_luc: '2026-12-20T04:02:00Z',
        },
      ]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      return [{
        id: 'k1',
        sender_id: 'sb_thanh',
        ho_ten: 'Hoàng Thành',
        sdt: '',
        san_pham: 'Fullstack AI',
        chi_nhanh: 'Bình Thạnh',
        process_instance_id: 'pi-1',
        ghi_chu_nho: 'Khách xin giảm 30% ngoài mức EKG (15% nhóm 2)',
      }]
    }
    if (path === '/workflow/runtime/process-instances/pi-1') return { id: 'pi-1' }
    if (path === '/workflow/query/tasks') return { data: [{ id: 't1', assignee: 'nv.linh' }] }
    if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: 'tu-van-binh-thanh' }]
    if (path === '/workflow/runtime/process-instances/pi-1/variables') {
      return [
        { name: 'lyDoCanNguoi', value: 'Khách xin giảm 30% ngoài mức EKG (15% nhóm 2)' },
        { name: 'sanPham', value: 'Fullstack AI' },
        { name: 'chiNhanh', value: 'Bình Thạnh' },
      ]
    }
    if (path.startsWith('/data/ngoai_khoa_hoc')) {
      return [{
        ma_kh: 'FS-AI',
        ten_khoa_hoc: 'Fullstack AI',
        hoc_phi: 9_800_000,
        uu_dai: 'Giảm 15% nhóm 2 học viên',
        chi_nhanh: 'Bình Thạnh',
        hotline: '18008866',
      }]
    }
    if (path.startsWith('/data/ekg_nguon')) return [{ trang_thai: 'hoat-dong' }]
    if (path.startsWith('/data/quy_che?')) return [{ ma: 'quy-che-truyen-thong', phien_ban: 1 }]
    if (path.startsWith('/data/quy_che_dieu')) {
      return [{
        ref: 'Điều 1',
        tieu_de: 'Ưu đãi và giảm giá',
        noi_dung: '1. Không hứa mức giảm ngoài EKG.\n2. Gợi ý ưu đãi giảm 15% khi đăng ký nhóm 2.\n3. Xin SĐT để gửi lịch học thử.',
      }]
    }
    return []
  }

  // (a) Valid LLM summary via d.chat
  const okRes = await hoTro(
    makeDeps({
      gw: mockGw,
      chat: async () => ({
        role: 'assistant',
        content: 'Đã báo đúng giá 9.800.000đ và ưu đãi 15% nhóm 2. Khách học một mình muốn giảm 30%. Chưa có SĐT.',
      }),
    }),
    'sb_thanh',
  )
  assert.equal(okRes.tinhHuong, 'xin-giam-gia')
  assert.match(okRes.viSao, /30%/)
  assert.match(okRes.tomTat, /9\.800\.000đ/)
  assert.ok(okRes.cachXuLy)
  assert.equal(okRes.cachXuLy.nguon, 'Quy chế truyền thông · Ưu đãi và giảm giá')
  assert.equal(okRes.cachXuLy.buoc.length, 3)
  assert.match(okRes.goiY, /9\.800\.000đ/)

  // (b) LLM failure -> deterministic fallback summary
  xoaToanBoCacheGiu()
  const errRes = await hoTro(
    makeDeps({
      gw: mockGw,
      chat: async () => { throw new Error('LLM offline') },
    }),
    'sb_thanh',
  )
  assert.match(errRes.tomTat, /Fullstack AI/)
  assert.match(errRes.tomTat, /9\.800\.000đ/)
  assert.match(errRes.tomTat, /Chưa có SĐT/)

  // (c) Hallucinated price from LLM (15.000.000đ not in EKG or chat) -> rejected, uses deterministic fallback
  xoaToanBoCacheGiu()
  const hallRes = await hoTro(
    makeDeps({
      gw: mockGw,
      chat: async () => ({
        role: 'assistant',
        content: 'Khách đã được báo giá 15.000.000đ nhưng chưa chốt.',
      }),
    }),
    'sb_thanh',
  )
  assert.doesNotMatch(hallRes.tomTat, /15\.000\.000/)
  assert.match(hallRes.tomTat, /9\.800\.000đ/)
})

test('hoTro preserves resolved sanPham for goiY on multi-item EKG, passes tools=undefined to chat, and uses newest blockedReason + quoted price in fallback', async () => {
  xoaToanBoCacheGiu()
  let receivedTools: unknown = 'UNSET'

  const multiGw: GwFn = async (_svc, path) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, nguon_slug: 'khoa_hoc', quy_che_ma: 'quy-che-truyen-thong' }]
    }
    if (path.startsWith('/data/hoi_thoai')) {
      // ht.san_pham intentionally empty; product comes from procVars/khach
      return [{ sender_id: 'sb_multi', ho_ten: 'Hoàng Thành', san_pham: '', chi_nhanh: '' }]
    }
    if (path.startsWith('/data/tuong_tac_fb')) {
      // Returned newest first (desc)
      return [
        {
          id: 'm4',
          chieu: 'ra',
          noi_dung: 'Bị giữ lại lần 2',
          kiem_soat_ok: false,
          canh_bao: [{ loai: 'phan-tram-sai', giaTri: '30%', lyDo: 'Lý do chặn mới nhất: vượt mức giảm 15%' }],
          tao_luc: '2026-12-20T04:10:00Z',
        },
        {
          id: 'm3',
          chieu: 'vao',
          noi_dung: 'Giảm thêm 30% được không?',
          kiem_soat_ok: true,
          canh_bao: [],
          tao_luc: '2026-12-20T04:09:00Z',
        },
        {
          id: 'm2',
          chieu: 'ra',
          noi_dung: 'Dạ học phí Fullstack AI là 9.800.000đ, ưu đãi 15% nhóm 2 ạ.',
          kiem_soat_ok: true,
          canh_bao: [],
          tao_luc: '2026-12-20T04:05:00Z',
        },
        {
          id: 'm1',
          chieu: 'ra',
          noi_dung: 'Bị giữ lại lần 1',
          kiem_soat_ok: false,
          canh_bao: [{ loai: 'gia-sai', giaTri: '5.000.000đ', lyDo: 'Lý do chặn cũ' }],
          tao_luc: '2026-12-20T04:01:00Z',
        },
        {
          id: 'm0',
          chieu: 'ra',
          noi_dung: 'Dạ khóa IELTS có học phí 6.500.000đ, ưu đãi 10% ạ.',
          kiem_soat_ok: true,
          canh_bao: [],
          tao_luc: '2026-12-20T04:00:00Z',
        },
      ]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      return [{
        id: 'k-multi',
        sender_id: 'sb_multi',
        ho_ten: 'Hoàng Thành',
        sdt: '',
        san_pham: 'Fullstack AI',
        chi_nhanh: 'Bình Thạnh',
        process_instance_id: 'pi-multi',
        ghi_chu_nho: '',
      }]
    }
    if (path === '/workflow/runtime/process-instances/pi-multi') return { id: 'pi-multi' }
    if (path === '/workflow/query/tasks') return { data: [{ id: 't-multi', assignee: 'nv.linh' }] }
    if (path === '/workflow/runtime/tasks/t-multi/identitylinks') return [{ type: 'candidate', group: 'tu-van-binh-thanh' }]
    if (path === '/workflow/runtime/process-instances/pi-multi/variables') {
      return [
        { name: 'sanPham', value: 'Fullstack AI' },
        { name: 'chiNhanh', value: 'Bình Thạnh' },
      ]
    }
    if (path.startsWith('/data/ngoai_khoa_hoc')) {
      return [
        { ma_kh: 'IELTS', ten_khoa_hoc: 'IELTS 6.5+', hoc_phi: 6_500_000, uu_dai: 'Giảm 10%', chi_nhanh: 'Quận 1', hotline: '18008866' },
        { ma_kh: 'FS-AI', ten_khoa_hoc: 'Fullstack AI', hoc_phi: 9_800_000, uu_dai: 'Giảm 15% nhóm 2', chi_nhanh: 'Bình Thạnh', hotline: '18008866' },
      ]
    }
    if (path.startsWith('/data/ekg_nguon')) return [{ trang_thai: 'hoat-dong' }]
    return []
  }

  const res = await hoTro(
    makeDeps({
      gw: multiGw,
      chat: async (_msgs, tools) => {
        receivedTools = tools
        throw new Error('force fallback')
      },
    }),
    'sb_multi',
  )

  assert.equal(receivedTools, undefined, 'd.chat must receive tools=undefined (not [])')
  assert.match(res.goiY, /Fullstack AI/, 'goiY must use resolved sanPham from procVars/khach when ht.san_pham is empty')
  assert.match(res.goiY, /9\.800\.000đ/)
  assert.doesNotMatch(res.goiY, /IELTS/, 'goiY must not fall back to unrelated first catalog item')
  assert.match(res.viSao, /Lý do chặn mới nhất/, 'viSao must pick newest blockedReason')
  assert.match(res.tomTat, /9\.800\.000đ/, 'fallback summary must pick newest quoted price')
  assert.match(res.tomTat, /15%/, 'fallback summary must pick newest quoted percent')
})

// ---------------- 4. HTTP route GET /api/truyen-thong/hoi-thoai/:senderId/ho-tro (Spec 4.8 fail-closed) ----------------

test('GET /api/truyen-thong/hoi-thoai/:senderId/ho-tro enforces bat_kenh_khach, Spec 4.8 group checks, and fail-closed 502 on Flowable outage', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()

  let enabled = true
  let flowableDown = true
  let currentUser = user('nv.lan', ['nhan-vien', 'tu-van-quan-1'], 'Lan')

  const fakeGw = (async (_tok: string, path: string) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: enabled,
        quy_trinh_khach: 'ghi-danh-hoc-vien',
        nhom_tiep_khach: 'tu-van-quan-1',
        nguon_slug: 'khoa_hoc',
      }]
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.s-other')) {
      return [{
        id: 'k-other',
        sender_id: 's-other',
        ho_ten: 'Hoàng Thành',
        san_pham: 'Fullstack AI',
        chi_nhanh: 'Bình Thạnh',
        process_instance_id: 'pi-other',
        ghi_chu_nho: 'Khách xin giảm 30%',
      }]
    }
    if (path === '/workflow/runtime/process-instances/pi-other') {
      if (flowableDown) throw new HttpError(502, 'Flowable unavailable')
      return { id: 'pi-other' }
    }
    if (path === '/workflow/query/tasks') {
      return { data: [{ id: 't-other', assignee: null }] }
    }
    if (path === '/workflow/runtime/tasks/t-other/identitylinks') {
      return [{ type: 'candidate', group: 'tu-van-binh-thanh' }, { type: 'candidate', user: 'nv.duocgiao' }]
    }
    if (path === '/workflow/runtime/process-instances/pi-other/variables') {
      return [{ name: 'lyDoCanNguoi', value: 'Khách xin giảm 30%' }]
    }
    if (path.startsWith('/data/tuong_tac_fb')) {
      return [{ id: 'm1', chieu: 'vao', noi_dung: 'Giảm 30% được không?', kiem_soat_ok: true, canh_bao: [], tao_luc: '2026-12-20T04:00:00Z' }]
    }
    if (path.startsWith('/data/ngoai_khoa_hoc')) {
      return [{ ma_kh: 'FS', ten_khoa_hoc: 'Fullstack AI', hoc_phi: 9_800_000, uu_dai: 'Giảm 15% nhóm 2', hotline: '18008866' }]
    }
    if (path.startsWith('/data/ekg_nguon')) return [{ trang_thai: 'hoat-dong' }]
    if (path.startsWith('/data/quy_che?')) return [{ ma: 'quy-che-truyen-thong', phien_ban: 1 }]
    if (path.startsWith('/data/quy_che_dieu')) {
      return [{ ref: 'Điều 1', tieu_de: 'Ưu đãi và giảm giá', noi_dung: 'Không hứa mức giảm ngoài EKG. Gợi ý ưu đãi nhóm 2.' }]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => currentUser,
    chat: async () => { throw new Error('offline in test') },
    env: { TRUYEN_THONG_WORKER: 'off' },
  })
  t.after(() => app.close())

  // 1) Flowable down -> 502 fail-closed (never fail-open!)
  const fail502 = await app.inject({
    method: 'GET',
    url: '/api/truyen-thong/hoi-thoai/s-other/ho-tro',
    headers: { authorization: 'Bearer x' },
  })
  assert.equal(fail502.statusCode, 502, fail502.body)

  // 2) Flowable up, open case belongs to tu-van-binh-thanh, user is in tu-van-quan-1 -> 403
  flowableDown = false
  const deniedGroup = await app.inject({
    method: 'GET',
    url: '/api/truyen-thong/hoi-thoai/s-other/ho-tro',
    headers: { authorization: 'Bearer x' },
  })
  assert.equal(deniedGroup.statusCode, 403, deniedGroup.body)

  // 3) User outside all consultant groups and not manager -> 403
  currentUser = user('nv.kho', ['nhan-vien', 'kho'], 'Kho')
  const deniedRole = await app.inject({
    method: 'GET',
    url: '/api/truyen-thong/hoi-thoai/s-other/ho-tro',
    headers: { authorization: 'Bearer x' },
  })
  assert.equal(deniedRole.statusCode, 403, deniedRole.body)

  // 4) candidateUser assigned directly -> 200
  currentUser = user('nv.duocgiao', ['nhan-vien', 'tu-van-quan-1'], 'Được giao')
  const okCand = await app.inject({
    method: 'GET',
    url: '/api/truyen-thong/hoi-thoai/s-other/ho-tro',
    headers: { authorization: 'Bearer x' },
  })
  assert.equal(okCand.statusCode, 200, okCand.body)

  // 5) Manager sees everything -> 200 with structured ho-tro payload
  currentUser = user('tp.tuyensinh', ['nhan-vien', 'truong-phong'], 'Trưởng phòng')
  const okMgr = await app.inject({
    method: 'GET',
    url: '/api/truyen-thong/hoi-thoai/s-other/ho-tro',
    headers: { authorization: 'Bearer x' },
  })
  assert.equal(okMgr.statusCode, 200, okMgr.body)
  const body = okMgr.json() as {
    viSao: string
    tomTat: string
    cachXuLy: { buoc: string[]; nguon: string } | null
    goiY: string
    tinhHuong: string
  }
  assert.equal(body.tinhHuong, 'xin-giam-gia')
  assert.match(body.viSao, /30%/)
  assert.ok(body.tomTat.length > 0)
  assert.ok(body.cachXuLy && body.cachXuLy.buoc.length >= 1)
  assert.match(body.cachXuLy.nguon, /Ưu đãi và giảm giá/)
  assert.match(body.goiY, /9\.800\.000đ/)

  // 6) Module disabled -> 403
  enabled = false
  const disabled = await app.inject({
    method: 'GET',
    url: '/api/truyen-thong/hoi-thoai/s-other/ho-tro',
    headers: { authorization: 'Bearer x' },
  })
  assert.equal(disabled.statusCode, 403, disabled.body)
})

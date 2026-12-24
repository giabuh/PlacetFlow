// SPDX-License-Identifier: Apache-2.0
// The counter (spec 2026-12-05 dich-vu-cong-khai, section 7): call the next number, call it again, no-show, back to the
// line, transfer, mark priority, compare identity. Completing the step is the ordinary POST /api/tasks/:id. The line of
// a staff member is every waiting task of category hang-cho whose group is one of their roles.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import type { Ctx } from '../index.ts'
import type { AuthUser } from '../infra/platform.ts'
import { upstreamStatusOf } from '../requests/access.ts'
import { coded } from '../dich-vu/routes.ts'
import { hangChoOf, UU_TIEN_UU_TIEN, type NhomBuoc } from '../workflow/cong-khai.ts'
import { identityHash } from '../workflow/intake.ts'
import { keyOf } from '../workflow/system.ts'
import { chon, thuTu } from './pick.ts'
import type { Anh, Viec } from './snapshot.ts'
import type { DangGoi, HangCho } from '../dich-vu/types.ts'

const enc = encodeURIComponent
const UU_TIEN_TAY = 80
// The only reasons a priority mark takes (api.ghi_uu_tien refuses any other): a code, never free text.
export const LY_DO_UU_TIEN: Record<string, string> = {
  'nguoi-cao-tuoi': 'Người cao tuổi', 'khuyet-tat': 'Người khuyết tật', 'mang-thai': 'Phụ nữ mang thai', 'tre-nho': 'Trẻ nhỏ', khac: 'Khác',
}
type Local = Record<string, string | number>

export function hangChoRoutes(app: FastifyInstance, ctx: Ctx): void {
  const { gw, bffToken } = ctx
  const { hangCho, dem, soThuTu, dichVu } = app
  const taskUrl = (id: string): string => `/workflow/runtime/tasks/${enc(id)}`
  // Flowable 7.1 has no "set many" for a task: POST on the collection creates (409 when one exists), PUT on one name updates (404 when it is missing).
  const setLocal = async (svc: string, taskId: string, vars: Local): Promise<void> => {
    const list = Object.entries(vars).map(([name, value]) => ({ name, scope: 'local', type: typeof value === 'number' ? 'integer' : 'string', value }))
    try { await gw(svc, `${taskUrl(taskId)}/variables`, { method: 'POST', body: list }); return } catch (e) { if (upstreamStatusOf(e) !== 409) throw e }
    for (const v of list) {
      await gw(svc, `${taskUrl(taskId)}/variables/${enc(v.name)}`, { method: 'PUT', body: v })
        .catch(async (e: unknown) => { if (upstreamStatusOf(e) !== 404) throw e; await gw(svc, `${taskUrl(taskId)}/variables`, { method: 'POST', body: [v] }) })
    }
  }
  const claim = (svc: string, taskId: string, assignee: string | null) => gw(svc, taskUrl(taskId), { method: 'POST', body: { action: 'claim', assignee } })
  const laUuTien = (v: Viec): boolean => v.uuTien >= UU_TIEN_UU_TIEN
  const dangGoiOf = async (v: Viec, over: Partial<DangGoi> = {}): Promise<DangGoi> => ({
    taskId: v.taskId, so: v.so, tieuDe: v.tieuDe, buoc: v.buoc, quay: v.quay ?? '', goiLuc: v.goiLuc ?? '', goiLai: v.goiLai, uuTien: laUuTien(v),
    coPhieu: Boolean(await soThuTu.theoPid(v.pid)), doiChieu: v.doiChieu, chuyenToi: await dichChuyen(v), ...over,
  })
  // The caller's own called task, read fresh: every action below changes it. No such task is 404, someone else's is 403.
  const cuaToi = async (req: FastifyRequest): Promise<Viec> => {
    hangCho.bo()
    const v = (await hangCho.lay()).viec.find((x) => x.taskId === (req.params as { taskId: string }).taskId)
    if (!v) throw new HttpError(404, 'Không tìm thấy số này trong hàng')
    if (v.nguoi !== req.user.username) throw new HttpError(403, 'Số này chưa được bạn gọi')
    return v
  }
  // One call at a time per person in this process: a double click or two tabs cannot claim two tasks or advance the counter twice.
  const queue = new Map<string, Promise<unknown>>()
  const serial = <T>(user: string, fn: () => Promise<T>): Promise<T> => {
    const run = (queue.get(user) ?? Promise.resolve()).then(fn)
    const tail = run.catch(() => undefined)
    queue.set(user, tail)
    void tail.then(() => { if (queue.get(user) === tail) queue.delete(user) })
    return run
  }
  // The lines a called step sends people to: its groups by name, or the lines its variable can lead to when the declaration lists them (among).
  const cacHang = (s: NhomBuoc): string[] => ('groups' in s ? s.groups : s.among ?? [])
  const nhomKhaiBao = (config: Record<string, string>): string[] => Object.values(hangChoOf(config)).flatMap(cacHang)
  const buocOf = async (v: Viec): Promise<NhomBuoc | undefined> => hangChoOf(await dichVu.configOf(v.definitionId).catch(() => ({})))[v.buocId]
  // A transfer moves a person to another line of the same step: another step's line would hand its staff a form that is not theirs.
  const dichChuyen = async (v: Viec): Promise<string[]> => { const s = await buocOf(v); return s ? [...new Set(cacHang(s))].filter((g) => !v.nhom.includes(g)).sort() : [] }
  // Each of the caller's lines offers its next person by its own counter; of those, the one who has waited longest goes.
  const tiepTheo = (anh: Anh, nhom: string[]): { g: string; v: Viec } | undefined => nhom.map((g) => ({ g, v: chon(anh.cho(g), dem.cua(g)) }))
    .filter((o): o is { g: string; v: Viec } => o.v !== null).sort((a, b) => a.v.taoLuc.localeCompare(b.v.taoLuc))[0]
  const groupsOf = (viec: Viec[], user: AuthUser): string[] => [...new Set(viec.flatMap((v) => v.nhom))].filter((g) => user.roles.includes(g)).sort()

  app.get('/api/hang-cho', async (req): Promise<HangCho> => {
    const anh = await hangCho.lay()
    // Declared groups of the public services too: the counter sees an empty line, not a missing page, at the start of the day.
    // shortcut: an internal process that uses dispatch is known only while it has a task waiting; read every deployed definition when that matters.
    const khaiBao = (await dichVu.list().catch(() => [])).flatMap((d) => nhomKhaiBao(d.config))
    const mine = [...new Set([...khaiBao, ...anh.viec.flatMap((v) => v.nhom)])].filter((g) => req.user.roles.includes(g)).sort()
    // The first is the one the next call takes: the button names that number.
    const truoc = tiepTheo(anh, mine)?.v
    const order = [...new Map([...truoc ? [truoc] : [], ...mine.flatMap((g) => thuTu(anh.cho(g), dem.cua(g)))].map((v) => [v.taskId, v])).values()]
    const dang = anh.viec.find((v) => v.nguoi === req.user.username)
    return {
      nhom: mine.map((g) => ({ ma: g, cho: anh.cho(g).length, uuTien: anh.cho(g).filter(laUuTien).length })),
      dangGoi: dang ? await dangGoiOf(dang) : null,
      cho: order.slice(0, 20).map((v) => ({ so: v.so, tieuDe: v.tieuDe, uuTien: laUuTien(v), taoLuc: v.taoLuc })),
    }
  })

  app.post('/api/hang-cho/goi', (req): Promise<{ task: DangGoi | null }> => serial(req.user.username, async () => {
    const quay = typeof (req.body as { quay?: unknown } | null)?.quay === 'string' ? (req.body as { quay: string }).quay.trim() : ''
    if (!quay || quay.length > 40) throw new HttpError(400, 'Hãy nhập tên quầy (tối đa 40 ký tự)')
    const svc = await bffToken(), me = req.user.username
    for (let round = 0; round < 3; round++) {
      hangCho.bo()
      const anh = await hangCho.lay()
      if (anh.viec.some((v) => v.nguoi === me)) throw coded(409, 'dang-goi', 'Bạn đang gọi một số: hãy hoàn tất, trả về hàng hoặc báo vắng trước khi gọi số tiếp theo')
      const pick = tiepTheo(anh, groupsOf(anh.viec, req.user))
      if (!pick) return { task: null }
      const claimed = await claim(svc, pick.v.taskId, me).then(() => true, async () => {
        // Flowable lets one of several claims through; the others get an error. A lost answer looks the same, so look.
        const now = await gw<{ assignee: string | null }>(svc, taskUrl(pick.v.taskId)).catch(() => null)
        return now?.assignee === me
      })
      if (!claimed) continue
      const goiLuc = new Date().toISOString()
      // A new call starts fresh: no repeat calls yet and no identity verdict of the counter before. If that cannot be written, the claim is given back.
      try { await setLocal(svc, pick.v.taskId, { quay, goiLuc, goiLai: 0, doiChieu: '' }) } catch (e) {
        await claim(svc, pick.v.taskId, null).catch(() => undefined)
        hangCho.bo()
        throw e
      }
      dem.goi(pick.g, pick.v)
      hangCho.bo()
      return { task: await dangGoiOf(pick.v, { quay, goiLuc, goiLai: 0, doiChieu: null }) }
    }
    throw coded(409, 'thu-lai', 'Hàng đang được gọi cùng lúc ở nhiều quầy, mời bạn bấm gọi lần nữa')
  }))

  app.post('/api/hang-cho/:taskId/goi-lai', async (req): Promise<{ task: DangGoi }> => {
    const v = await cuaToi(req)
    const goiLuc = new Date().toISOString(), goiLai = v.goiLai + 1
    await setLocal(await bffToken(), v.taskId, { goiLuc, goiLai })
    hangCho.bo()
    return { task: await dangGoiOf(v, { goiLuc, goiLai }) }
  })

  app.post('/api/hang-cho/:taskId/vang', async (req) => {
    const v = await cuaToi(req)
    if (v.goiLai < 1) throw coded(409, 'chua-goi-lai', 'Hãy gọi lại ít nhất một lần trước khi báo vắng')
    const row = await soThuTu.theoPid(v.pid)
    // An internal request is not ended from a counter: its sender would lose it without a word.
    if (!row) throw coded(409, 'khong-co-so', 'Hồ sơ nội bộ không báo vắng được: hãy trả về hàng')
    await gw(await bffToken(), `/workflow/runtime/process-instances/${enc(v.pid)}?deleteReason=vang`, { method: 'DELETE' })
    await soThuTu.dong(row.id, 'vang')
    hangCho.bo()
    return { ok: true }
  })

  app.post('/api/hang-cho/:taskId/tra-ve', async (req) => {
    const v = await cuaToi(req)
    await claim(await bffToken(), v.taskId, null)
    hangCho.bo()
    return { ok: true }
  })

  app.post('/api/hang-cho/:taskId/chuyen', async (req) => {
    const v = await cuaToi(req)
    const nhom = (req.body as { nhom?: unknown } | null)?.nhom
    // Only to another line of this step: a transfer must land in a line somebody calls from.
    if (typeof nhom !== 'string' || !(await dichChuyen(v)).includes(nhom)) throw new HttpError(400, 'Không chuyển được tới nhóm này')
    const svc = await bffToken()
    // The variable first: if it cannot be written nothing has moved yet, and later steps that read it (a second visit to the room) follow the person.
    const buoc = await buocOf(v)
    if (buoc && 'from' in buoc) await gw(svc, `/workflow/runtime/process-instances/${enc(v.pid)}/variables`, { method: 'PUT', body: [{ name: buoc.from, type: 'string', value: nhom }] })
    await claim(svc, v.taskId, null)
    // Add the new group before dropping the old ones: a failed add must never leave the task in no line.
    await gw(svc, `${taskUrl(v.taskId)}/identitylinks`, { method: 'POST', body: { group: nhom, type: 'candidate' } })
    for (const g of v.nhom) await gw(svc, `${taskUrl(v.taskId)}/identitylinks/groups/${enc(g)}/candidate`, { method: 'DELETE' }).catch((e: unknown) => { if (upstreamStatusOf(e) !== 404) throw e })
    await setLocal(svc, v.taskId, { nhom })
    hangCho.bo()
    return { ok: true }
  })

  app.post('/api/hang-cho/:taskId/uu-tien', async (req) => {
    const v = await cuaToi(req)
    const lyDo = (req.body as { lyDo?: unknown } | null)?.lyDo
    if (typeof lyDo !== 'string' || !Object.hasOwn(LY_DO_UU_TIEN, lyDo)) throw new HttpError(400, 'Hãy chọn lý do ưu tiên trong danh sách')
    const svc = await bffToken()
    // The ledger first: a mark that cannot be recorded is not made.
    await gw(svc, '/data/rpc/ghi_uu_tien', { method: 'POST', body: { p: { so_phieu: v.so ?? `${keyOf(v.definitionId)}/${v.taskId}`, nguoi: req.user.username, ly_do: lyDo } } })
    // The process variable carries the mark to later steps; the task's own priority makes it true for this one.
    await gw(svc, `/workflow/runtime/process-instances/${enc(v.pid)}/variables`, { method: 'PUT', body: [{ name: 'uuTien', type: 'long', value: UU_TIEN_TAY }] })
    await gw(svc, taskUrl(v.taskId), { method: 'PUT', body: { priority: UU_TIEN_TAY } })
    hangCho.bo()
    return { ok: true }
  })

  app.post('/api/hang-cho/:taskId/doi-chieu', async (req): Promise<{ khop: boolean }> => {
    const v = await cuaToi(req)
    const so = (req.body as { so?: unknown } | null)?.so
    if (typeof so !== 'string' || !so.trim() || so.length > 40) throw new HttpError(400, 'Chưa đọc được số căn cước')
    const row = await soThuTu.theoPid(v.pid)
    if (!row?.dinh_danh_bam) throw coded(409, 'khong-co-so', 'Hồ sơ này không có định danh để đối chiếu')
    const secret = process.env.DINH_DANH_SECRET
    if (!secret) throw new HttpError(503, 'Hệ thống chưa cấu hình khoá bảo vệ dữ liệu cá nhân')
    // Only the verdict is kept; the scanned number goes nowhere. Not enforced: a mismatch is for the staff member to act on.
    const khop = identityHash(keyOf(v.definitionId) ?? '', so, secret) === row.dinh_danh_bam
    await setLocal(await bffToken(), v.taskId, { doiChieu: khop ? 'khop' : 'khong-khop' })
    hangCho.bo()
    return { khop }
  })
}

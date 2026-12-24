// SPDX-License-Identifier: Apache-2.0
// Public services (spec 2026-12-05 dich-vu-cong-khai, section 6): take a number without an account, look at it, cancel
// it; and the same issue for a signed-in kiosk or counter. One handler starts the case for both doors. A public case has
// no initiator and no api.requests row: the ticket row is its record.
import { randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { HttpError } from '../errors.ts'
import type { Ctx } from '../index.ts'
import type { AuthUser } from '../infra/platform.ts'
import { fieldHints } from '../workflow/bpmn.ts'
import { flowGraph, planSteps } from '../workflow/progress.ts'
import { toVariables } from '../workflow/forms.ts'
import { validateDraft } from '../requests/assistance.ts'
import { canStart } from '../requests/catalog.ts'
import { upstreamStatusOf } from '../requests/access.ts'
import type { IdentityLink } from '../requests/types.ts'
import { intakeOrThrow } from '../workflow/intake.ts'
import { keyOf } from '../workflow/system.ts'
import { personalOf, UU_TIEN_THUONG, UU_TIEN_UU_TIEN } from '../workflow/cong-khai.ts'
import { requireActive } from '../studio/generic-active.ts'
import { moCua } from './registry.ts'
import { soHienThi } from './so-thu-tu.ts'
import { uocTinhPhut } from '../hang-cho/uoc-tinh.ts'
import type { DichVu } from './registry.ts'
import type { PhieuSo } from './so-thu-tu.ts'
import type { DichVuChiTiet, DichVuTomTat, ManHinh, PhieuMoi, PhieuTrangThai, TruongCongKhai } from './types.ts'

const MA_XEM = /^[0-9a-f]{32}$/
const enc = encodeURIComponent
export const coded = (status: number, code: string, message: string) => new HttpError(status, message, { code })
// Per address, with a shared office or hall Wi-Fi in mind: thirty phones behind one address poll every five seconds.
const LAY = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }
const XEM = { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }

export function dichVuRoutes(app: FastifyInstance, ctx: Ctx): void {
  const { gw, bffToken, startForm, words, W, definitionXml } = ctx
  const { dichVu, thu, soThuTu, hangCho, lichSu } = app
  const alive = new Map<string, { at: number; song: Promise<boolean> }>()   // is the case still running: asked at most every 5 s per case

  const cuaMa = async (ma: string): Promise<DichVu> => {
    const dv = await dichVu.byMa(ma)
    if (!dv) throw new HttpError(404, 'Không tìm thấy dịch vụ này')
    return dv
  }
  const tomTat = async (dv: DichVu): Promise<DichVuTomTat> => ({
    ma: dv.ma, ten: dv.ten, moCua: moCua(dv.cfg, Date.now()), gioMo: dv.cfg.gioMo, gioDong: dv.cfg.gioDong,
    conTuXa: Math.max(0, dv.cfg.tranTuXa - await soThuTu.tuXa(dv.ma)),
  })
  const chiTiet = async (dv: DichVu): Promise<DichVuChiTiet> => {
    const svc = await bffToken()
    // Days counted from two dates are worked out when the ticket is taken.
    const props = (await startForm(svc, dv.definitionId)).filter((p) => p.writable && !p.count)
    const personal = personalOf(dv.config), hints = fieldHints(dv.config) as Map<string, string>
    const t = await words()
    const truong = props.map((p): TruongCongKhai => {
      const cn = personal[p.id], f = cn?.kind === 'cccd' ? { chars: 'digits' as const, min: 12, max: 12 } : cn?.format
      return {
        id: p.id, ten: p.name ?? p.id, kieu: p.type === 'long' || p.type === 'date' || p.type === 'enum' ? p.type : 'string', batBuoc: Boolean(p.required),
        ...(hints.has(p.id) && { goiY: hints.get(p.id) }),
        ...(p.type === 'enum' && { giaTri: (p.enumValues ?? []).map((v) => ({ id: v.id, ten: v.name ?? v.id })) }),
        ...(cn && { caNhan: { ...(cn.kind && { kind: cn.kind }), ...(f && { chars: f.chars, min: f.min, max: f.max }) } }),
      }
    })
    return { ...(await tomTat(dv)), truong, tu: { phieu: t.phieu, quay: t.quay, nguoiGui: t.nguoiGui } }
  }

  const conSong = (pid: string): Promise<boolean> => {
    const hit = alive.get(pid)
    if (hit && Date.now() - hit.at <= 5000) return hit.song
    if (alive.size > 5000) alive.clear()
    const song = bffToken().then((svc) => gw(svc, `/workflow/runtime/process-instances/${enc(pid)}`)).then(() => true, (e: unknown) => { if (upstreamStatusOf(e) === 404) return false; throw e })
    alive.set(pid, { at: Date.now(), song })
    song.catch(() => { alive.delete(pid) })
    return song
  }

  // Steps 2 to 6 of the take-a-number sequence, for both doors.
  async function lay(dv: DichVu, raw: unknown, nguon: 'tu-xa' | 'tai-cho'): Promise<PhieuMoi> {
    if (!moCua(dv.cfg, Date.now())) throw coded(409, 'ngoai-gio', `Hôm nay nhận số từ ${dv.cfg.gioMo} đến ${dv.cfg.gioDong}. Mời bạn quay lại trong giờ này.`)
    const svc = await bffToken()
    // The list of services may be older than the last publication. After a refusal the next look reads it again.
    await requireActive(gw, svc, dv.definitionId, W).catch((err) => { dichVu.reset(); throw err })
    const props = await startForm(svc, dv.definitionId)
    // Nobody here has an account, so no upload can be checked as the sender's own. Publishing refuses such a form; this holds for one deployed
    // any other way.
    if (props.some((p) => p.id === 'attachment' || p.device === 'photo' || p.device === 'signature')) throw new HttpError(409, 'Dịch vụ này cần nộp tệp nên chưa lấy số ở đây được. Mời bạn hỏi tại quầy hướng dẫn.')
    const draft = validateDraft(props, raw, false)
    const taken = intakeOrThrow(dv.config, dv.key, draft.values)
    if (!taken.identity) throw new HttpError(400, 'Cần điền số định danh để lấy số')
    const xin = () => soThuTu.cap({ ma: dv.ma, tien_to: dv.cfg.tienTo, dinh_danh_bam: taken.identity!, nguon, tran: dv.cfg.tranTuXa, ma_xem: randomBytes(16).toString('hex') })
    let r = await xin()
    if (r.ket === 'trung') {
      // Someone served this morning may come back this afternoon. Nobody may have looked at the old ticket since, so it
      // can still read as active: if its case has ended, close it here and issue again, rather than at midnight.
      const cu = await soThuTu.theoMaXem(r.ma_xem)
      if (cu?.process_instance_id && !(await conSong(cu.process_instance_id))) { await soThuTu.dong(cu.id, 'xong'); r = await xin() }
    }
    if (r.ket === 'het-so') throw coded(409, 'het-so', 'Đã hết số lấy từ xa hôm nay. Mời bạn đến trực tiếp để lấy số tại quầy.')
    if (r.ket === 'trung') {
      // A CCCD number is not a secret and the token can cancel: only a signed-in kiosk or counter sees the existing ticket.
      if (nguon === 'tu-xa') throw coded(409, 'trung', 'Số căn cước này đã có số thứ tự hôm nay. Mời bạn hỏi tại quầy hướng dẫn để xem lại số.')
      // The number only, never the token: on a shared tablet a typed CCCD must not hand over the means to cancel.
      return { so: soHienThi(r), uuTien: false, daCo: true }
    }
    const so = soHienThi(r)
    let pi: { id: string; ended?: boolean } | undefined
    try {
      const started = await gw<{ id: string; ended?: boolean }>(svc, '/workflow/runtime/process-instances', { method: 'POST', body: { processDefinitionId: dv.definitionId, variables: [
        ...toVariables(props, taken.values), ...taken.extra,
        { name: 'uuTien', type: 'long', value: UU_TIEN_THUONG }, { name: 'soPhieu', type: 'string', value: so },
      ] } })
      pi = started
      await soThuTu.ganHoSo(r.id, started.id)
    } catch (e) {
      // Nobody loses a turn to a failed start: the row goes, and so does a case that started but could not be linked.
      app.log.error({ err: e, ma: dv.ma }, 'public start failed')
      if (pi) await gw(svc, `/workflow/runtime/process-instances/${enc(pi.id)}?deleteReason=loi`, { method: 'DELETE' }).catch((err: unknown) => app.log.error(err))
      await soThuTu.xoa(r.id).catch((err: unknown) => app.log.error(err))
      throw new HttpError(503, 'Chưa lấy được số, mời bạn thử lại')
    }
    if (pi!.ended) {
      await soThuTu.dong(r.id, 'tu-choi')
      throw coded(409, 'tu-choi', 'Yêu cầu chưa đủ điều kiện để lấy số. Mời bạn hỏi tại quầy hướng dẫn.')
    }
    // A rule table between the start and the first step may already have raised the priority.
    const uu = await gw<{ value: unknown }>(svc, `/workflow/runtime/process-instances/${enc(pi!.id)}/variables/uuTien`).then((v) => Number(v.value), () => UU_TIEN_THUONG)
    return { so, maXem: r.ma_xem, uuTien: uu >= UU_TIEN_UU_TIEN }
  }

  // The human steps of a definition in plan order, read once: a definition never changes.
  const buocs = new Map<string, Promise<{ id: string; name: string }[]>>()
  const buocCua = async (v: { definitionId: string; buocId: string }): Promise<Pick<PhieuTrangThai, 'buoc'>> => {
    let p = buocs.get(v.definitionId)
    if (!p) {
      p = bffToken().then((svc) => definitionXml(svc, v.definitionId)).then((doc) => {
        const g = flowGraph(doc)
        return planSteps(g).filter((s) => g.nodes.get(s.id)?.staff || g.nodes.get(s.id)?.review).map(({ id, name }) => ({ id, name }))
      })
      buocs.set(v.definitionId, p)
      p.catch(() => buocs.delete(v.definitionId))
    }
    const list = await p.catch(() => [])      // a step counter that cannot be read is no counter
    const i = list.findIndex((s) => s.id === v.buocId)
    return list.length > 1 && i >= 0 ? { buoc: { ten: list[i].name, thu: i + 1, tong: list.length } } : {}
  }
  async function trangThai(row: PhieuSo): Promise<PhieuTrangThai> {
    const dv = await dichVu.byMa(row.ma)
    const base = { so: soHienThi(row), dichVu: dv?.ten ?? row.ma, ma: row.ma, uuTien: false, capNhat: new Date().toISOString() }
    if (row.ket_qua) return { ...base, trangThai: row.ket_qua }
    if (!row.process_instance_id) return { ...base, trangThai: 'cho' }
    const anh = await hangCho.lay()
    const v = anh.theoPid.get(row.process_instance_id)
    if (!v) {
      // Taking a number does not drop the two-second picture (that would undo it on a busy morning), so a ticket younger
      // than the picture is simply waiting.
      if (Date.now() - Date.parse(row.tao_luc) < 5000) return { ...base, trangThai: 'cho' }
      // Not at a called step: at an inbox step of the same case, or ended since the last look.
      if (await conSong(row.process_instance_id)) return { ...base, trangThai: 'dang-xu-ly' }
      await soThuTu.dong(row.id, 'xong')
      return { ...base, trangThai: 'xong' }
    }
    const uuTien = v.uuTien >= UU_TIEN_UU_TIEN
    const buoc = await buocCua(v)
    if (v.nguoi) return { ...base, uuTien, trangThai: 'duoc-goi', ...(v.quay && { quay: v.quay }), ...buoc }
    const truoc = anh.truoc(v)
    const nhom = v.nhom[0]
    const uocTinh = nhom && dv ? uocTinhPhut(truoc, await lichSu.cua(dv.key, v.buocId), anh.dangGoi(nhom).map((x) => x.nguoi as string), Date.now()) : undefined
    return { ...base, uuTien, trangThai: 'cho', truoc, ...(uocTinh !== undefined && { uocTinhPhut: uocTinh }), ...buoc }
  }
  const cuaMaXem = async (maXem: string): Promise<PhieuSo> => {
    const row = MA_XEM.test(maXem) ? await soThuTu.theoMaXem(maXem) : null
    if (!row) throw new HttpError(404, 'Không tìm thấy số thứ tự này')
    return row
  }

  app.get('/public/dich-vu', XEM, async (_req, reply) => {
    reply.header('Cache-Control', 'no-store')
    return { dichVu: await Promise.all((await dichVu.list()).map(tomTat)) }
  })
  app.get('/public/dich-vu/:ma', XEM, async (req, reply): Promise<DichVuChiTiet> => {
    reply.header('Cache-Control', 'no-store')
    return { ...(await chiTiet(await cuaMa((req.params as { ma: string }).ma))), thu: thu.issue() }
  })
  app.post('/public/dich-vu/:ma/phieu', LAY, async (req, reply): Promise<PhieuMoi> => {
    const dv = await cuaMa((req.params as { ma: string }).ma)
    const body = (req.body ?? {}) as { values?: unknown; thu?: { challenge?: unknown; nonce?: unknown } }
    if (!thu.verify(body.thu?.challenge, body.thu?.nonce)) throw coded(400, 'thu-lai', 'Mời bạn bấm lấy số lần nữa')
    reply.code(201)
    return lay(dv, body.values, 'tu-xa')
  })
  app.get('/public/phieu/:maXem', XEM, async (req, reply): Promise<PhieuTrangThai> => {
    reply.header('Cache-Control', 'no-store')
    return trangThai(await cuaMaXem((req.params as { maXem: string }).maXem))
  })
  app.post('/public/phieu/:maXem/huy', LAY, async (req) => {
    const row = await cuaMaXem((req.params as { maXem: string }).maXem)
    if (row.ket_qua === 'huy') return { ok: true }
    if (row.ket_qua) throw coded(409, 'da-goi', 'Số này đã đóng')
    const svc = await bffToken()
    // The picture may be two seconds old: read the task itself before taking someone out of a counter's hands.
    hangCho.bo()
    const v = row.process_instance_id ? (await hangCho.lay()).theoPid.get(row.process_instance_id) : undefined
    if (row.process_instance_id && (!v || v.nguoi)) throw coded(409, 'da-goi', 'Số của bạn đã được gọi hoặc đang được xử lý. Mời bạn báo tại quầy nếu muốn hủy.')
    if (row.process_instance_id) await gw(svc, `/workflow/runtime/process-instances/${enc(row.process_instance_id)}?deleteReason=huy`, { method: 'DELETE' }).catch((e: unknown) => { if (upstreamStatusOf(e) !== 404) throw e })
    await soThuTu.dong(row.id, 'huy')
    hangCho.bo()
    return { ok: true }
  })

  // The hall screen: public, read-only. Number and counter only; a case without a number (an internal line) never shows.
  app.get('/public/man-hinh', XEM, async (req, reply): Promise<ManHinh> => {
    reply.header('Cache-Control', 'no-store')
    const asked = String((req.query as { dv?: unknown }).dv ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    if (!asked.length || asked.length > 20) throw new HttpError(400, 'Hãy nêu dịch vụ cần hiển thị')
    // By process key, so a case started on an earlier version of the process still shows.
    const keys = new Set((await dichVu.list()).filter((d) => asked.includes(d.ma)).map((d) => d.key))
    const goi = (await hangCho.lay()).viec
      .filter((v) => v.nguoi && v.so && v.quay && v.goiLuc && keys.has(keyOf(v.definitionId) ?? ''))
      .sort((a, b) => b.goiLuc!.localeCompare(a.goiLuc!)).slice(0, 5)
      .map((v) => ({ so: v.so!, quay: v.quay!, luc: v.goiLuc! }))
    return { goi, capNhat: new Date().toISOString() }
  })

  // The signed-in door: a kiosk tablet or a counter, for an account in one of the process's starter groups.
  const duocCap = async (dv: DichVu, user: AuthUser): Promise<void> => {
    const links = await gw<IdentityLink[]>(await bffToken(), `/workflow/repository/process-definitions/${enc(dv.definitionId)}/identitylinks`)
    // canStart alone would let everyone in when a process names no group; a public process must name one (validator).
    if (!links.some((l) => l.type === 'candidate' && l.group) || !canStart(links, user.roles)) throw new HttpError(403, 'Bạn không được cấp số cho dịch vụ này')
  }
  app.get('/api/dich-vu/:ma', async (req): Promise<DichVuChiTiet> => {
    const dv = await cuaMa((req.params as { ma: string }).ma)
    await duocCap(dv, req.user)
    return chiTiet(dv)
  })
  app.post('/api/dich-vu/:ma/phieu', async (req, reply): Promise<PhieuMoi> => {
    const dv = await cuaMa((req.params as { ma: string }).ma)
    await duocCap(dv, req.user)
    const phieu = await lay(dv, ((req.body ?? {}) as { values?: unknown }).values, 'tai-cho')
    reply.code(phieu.daCo ? 200 : 201)
    return phieu
  })
  // The pages themselves: signed-out HTML entries built by Vite (web/dich-vu.html, web/man-hinh.html), sent like /v/:id.
  app.get('/dich-vu', (_req, reply) => reply.sendFile('dich-vu.html'))
  app.get('/dich-vu/:ma', (_req, reply) => reply.sendFile('dich-vu.html'))
  app.get('/phieu/:maXem', (_req, reply) => reply.sendFile('dich-vu.html'))
  app.get('/man-hinh', (_req, reply) => reply.sendFile('man-hinh.html'))
}

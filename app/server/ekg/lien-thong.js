// SPDX-License-Identifier: Apache-2.0
// The confirmations of spec 2 (C3, C6): each proposal or conflict is one task of the platform's own process in the owning
// head's inbox, and the ekg-lien-thong worker applies the head's decision in the database. ekg.de_xuat holds the content;
// Flowable carries only its id, kind, title and the head group.
import { HttpError } from '../errors.js'
import { LIEN_THONG, isSystemProcess } from '../workflow/system.js'
import { qualityOf } from './quality.js'

const enc = encodeURIComponent
// The decisions of each kind, as the process's form enum lists them; REST completion does not enforce the enum.
const DECISIONS = { nguon: ['duyet', 'tra-lai'], gop: ['dong-y', 'khong-phai'], 'xung-dot': ['da-sua', 'chap-nhan'] }
const filled = (v) => String(v ?? '').trim() !== ''

export function createLienThong({ gw, bffToken, log, touch = () => {} }) {
  const rpc = (svc, fn, p) => gw(svc, `/data/rpc/${fn}`, { method: 'POST', body: { p } })

  // An instance already gone (finished, or removed by an earlier attempt) is not an error.
  async function close(svc, pids) {
    for (const pid of pids ?? []) {
      await gw(svc, `/workflow/runtime/process-instances/${enc(pid)}`, { method: 'DELETE' }).catch((err) => {
        if (err.status !== 404) log.warn({ err, detail: err.detail, pid }, 'ekg: instance not closed')
      })
    }
  }

  async function startOne(svc, item, group) {
    const variables = [['loai', item.loai], ['deXuatId', String(item.id)], ['title', item.title ?? ''], ['nhomXuLy', group]]
      .map(([name, value]) => ({ name, type: 'string', value }))
    const pi = await gw(svc, '/workflow/runtime/process-instances', { method: 'POST', body: { processDefinitionKey: LIEN_THONG, variables } })
    // Two starts raced, or the proposal closed meanwhile: the first instance stays, this one goes.
    if (!(await rpc(svc, 'ekg_de_xuat_gan', { id: item.id, pid: pi.id }))) await close(svc, [pi.id])
  }

  async function reconcile(svc, rows, readAt) {
    const heads = new Map((rows.units ?? []).filter((u) => u.nhom_truong).map((u) => [u.ma_dv, u.nhom_truong]))
    const { start = [], close: gone = [] } = await rpc(svc, 'ekg_de_xuat_dong_bo', { items: qualityOf(rows), readAt })
    await close(svc, gone)
    for (const item of start) {
      const group = heads.get(item.don_vi)
      if (!group) { log.warn({ id: item.id, unit: item.don_vi }, 'ekg: no head group for a proposal'); continue }
      // The proposal stays open without an instance: the next sync returns it in `start` again.
      await startOne(svc, item, group).catch((err) => log.warn({ err, detail: err.detail, id: item.id }, 'ekg: confirmation task not started'))
    }
  }

  async function proposalOf(svc, task) {
    const vars = await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)
    const id = Number(vars.find((v) => v.name === 'deXuatId')?.value)
    const [found] = Number.isInteger(id)
      ? await gw(svc, `/data/ekg_de_xuat?id=eq.${id}&process_instance_id=eq.${enc(task.processInstanceId)}&select=id,loai,trang_thai,don_vi,noi_dung,ket_qua`)
      : []
    if (!found) throw new HttpError(404, 'Không còn nội dung cần xác nhận cho việc này')
    return found
  }

  // Form properties cannot say "required when": the completion route asks here first (spec 2, C6).
  async function check(svc, task, values = {}) {
    // A task whose proposal is closed or gone is one a failed close() left behind: remove it, or it never leaves the inbox.
    const dead = () => close(svc, [task.processInstanceId])
    // Only proposalOf's own not-found (no gateway detail): a gateway 404 says nothing about the proposal.
    const d = await proposalOf(svc, task).catch(async (e) => { if (e.status === 404 && !e.detail) await dead(); throw e })
    if (d.trang_thai !== 'mo') { await dead(); throw new HttpError(409, 'Nội dung này đã được xử lý') }
    if (!DECISIONS[d.loai]?.includes(values.decision)) throw new HttpError(400, 'Quyết định không hợp lệ cho việc này')
    if (d.loai === 'nguon' && values.decision === 'tra-lai' && !filled(values.yKien)) throw new HttpError(400, 'Hãy ghi ý kiến khi trả lại')
    if (d.loai === 'xung-dot' && values.decision === 'chap-nhan' && !filled(values.lyDo)) throw new HttpError(400, 'Hãy ghi lý do khác biệt là đúng')
    if (d.loai === 'gop' && values.decision === 'dong-y' && !(d.noi_dung?.candidates ?? []).some((c) => c.key === values.ungVien)) {
      throw new HttpError(400, 'Hãy chọn một nhà cung cấp trong danh sách gợi ý')
    }
    return d
  }

  // The worker of topic ekg-lien-thong, which uploads cannot use (validate.js TOPICS); the database binds the decision to
  // the instance that carries the proposal (42501 otherwise) and applies it once.
  async function decide(job, vars) {
    if (!isSystemProcess(job.processDefinitionId)) throw new Error(`ekg-lien-thong: job ${job.id} is not from a system process`)
    const svc = await bffToken()
    let out
    try {
      out = await rpc(svc, 'ekg_quyet_dinh', {
        id: Number(vars.deXuatId), pid: job.processInstanceId, decision: vars.decision, by: vars.lastApprover ?? '',
        note: String(vars.yKien || vars.lyDo || ''), vendor: vars.ungVien || null,
      })
    } catch (e) {
      // Only the two refusals ekg_quyet_dinh raises on purpose (another instance, an invalid decision) are final; anything else is retried.
      if (!/"code":\s*"(42501|22023)"/.test(e.detail ?? '')) throw e
      log.error({ err: e, detail: e.detail, job: job.id, id: vars.deXuatId }, 'ekg: decision refused')
      return []
    }
    if (out?.applied) touch()
    return []
  }

  async function register(svc, entry, group) {
    const saved = await rpc(svc, 'ekg_nguon_luu', entry)
    await close(svc, saved.close ? [saved.close] : [])
    await startOne(svc, { id: saved.id, loai: 'nguon', title: entry.noi_dung?.title }, group)
      .catch((err) => log.warn({ err, detail: err.detail, id: saved.id }, 'ekg: confirmation task not started'))
    return saved
  }

  async function unregister(svc, view) {
    const out = await rpc(svc, 'ekg_nguon_xoa', { view })
    await close(svc, out.close)
    if (out.removed) touch()
    return out.removed
  }

  return { reconcile, proposalOf, check, decide, register, unregister }
}

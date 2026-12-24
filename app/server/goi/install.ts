// SPDX-License-Identifier: Apache-2.0
// Installs a checked pack through the routes an administrator already uses, in the order scripts/cai-goi.sh keeps: a
// head must exist as a person before a unit can name them. Every step creates or updates, so a failed install is fixed
// by installing again; nothing is deleted and nobody loses a role.
import { slugOf } from '../ekg/nguon-ngoai.ts'
import { REFUSED } from '../infra/platform.ts'
import { newPassword } from '../org/users.ts'
import { dataObjects, parseXml } from '../workflow/bpmn.ts'
import { congKhaiOf } from '../workflow/cong-khai.ts'
import type { Registry } from '../dich-vu/registry.ts'
import type { GoiInstallResponse, InstalledAccount, PackBudget, ParsedPack, RouteCall, RouteCallResult } from './types.ts'

class Stop extends Error {}

// `call(method, url, body)` answers { status, body }. Only people created here get a password: it is returned once and
// the person must change it at first sign-in. A failed run still returns the accounts it made, or they would be lost.
export async function installPack(pack: ParsedPack, { call, writeBudgets, password = newPassword, dichVu, log }: {
  call: RouteCall
  writeBudgets: (rows: PackBudget[]) => Promise<unknown>
  password?: () => string
  dichVu?: Pick<Registry, 'byMa' | 'reset'>
  log?: { error: (obj: Record<string, unknown>, msg?: string) => void }
}): Promise<GoiInstallResponse> {
  const done: string[] = [], accounts: InstalledAccount[] = []
  const must = async (what: string, method: Parameters<RouteCall>[0], url: string, body?: unknown, also: number[] = []): Promise<RouteCallResult> => {
    const r = await call(method, url, body)
    if (r.status < 300 || also.includes(r.status)) return r
    throw new Stop(`${what}: ${r.body?.message ?? `lỗi ${r.status}`}`)
  }
  try {
    if (pack.org) {
      await must('Lưu thông tin tổ chức', 'PUT', '/api/admin/config', pack.org)
      done.push(`Tên tổ chức: ${pack.org.orgName}`)
    }
    for (const u of pack.units) {
      const made = await must(`Lưu đơn vị ${u.ma}`, 'POST', '/api/units', { ma: u.ma, ten: u.ten, approvers: [] }, [409])
      if (made.status === 409) await must(`Lưu đơn vị ${u.ma}`, 'PUT', `/api/units/${u.ma}`, { ten: u.ten })
    }
    done.push(`Đơn vị: ${pack.units.length}`)

    if (pack.roles?.length) {
      // Before the people, who are given these roles. A role that is already there is left as it is.
      const now = (await must('Đọc danh sách vai trò', 'GET', '/api/role-admin')).body as { rows?: Array<{ ma: string }>; unlabeled?: string[] }
      const have = new Set([...(now.rows ?? []).map((r) => r.ma), ...(now.unlabeled ?? [])])
      let made = 0
      for (const r of pack.roles.filter((x) => !have.has(x.ma))) {
        const res = await must(`Tạo vai trò ${r.ma}`, 'POST', '/api/role-admin', { ten: r.ten, phong_ban: '' })
        // The role screen names the code itself; another code would leave the pack's processes sending work to nobody.
        if (res.body!.ma !== r.ma) throw new Stop(`Tạo vai trò ${r.ma}: hệ thống đặt mã "${res.body!.ma}", hãy xóa vai trò đó rồi cài lại`)
        made++
      }
      done.push(`Vai trò: ${pack.roles.length}, trong đó ${made} vai trò mới`)
    }

    const ids = new Map<string, string>()
    for (const p of pack.people) {
      const body = { firstName: p.firstName, lastName: p.lastName, email: p.email, roles: p.roles, unit: p.donVi, title: p.chucVu }
      const made = await must(`Lưu người dùng ${p.ma}`, 'POST', '/api/users', { username: p.ma, ...body }, [409])
      if (made.status !== 409) {
        ids.set(p.ma, made.body!.id as string)
        const secret = password()
        await must(`Đặt mật khẩu cho ${p.ma}`, 'POST', `/api/users/${made.body!.id}/password`, { password: secret })
        accounts.push({ ma: p.ma, hoTen: p.hoTen, matKhau: secret })
        continue
      }
      const found = ((await must(`Tìm người dùng ${p.ma}`, 'GET', `/api/users?q=${encodeURIComponent(p.ma)}`)).body!.rows as Array<{ id: string; username: string; email: string; roles: string[] }>).find((u) => u.username === p.ma)
      if (!found) throw new Stop(`Lưu người dùng ${p.ma}: email ${p.email} đã được người khác dùng`)
      ids.set(p.ma, found.id)
      await must(`Lưu người dùng ${p.ma}`, 'PUT', `/api/users/${found.id}`, { ...body, ...(p.noEmail && found.email && { email: found.email }), roles: [...new Set([...found.roles, ...p.roles])] })
    }
    done.push(`Người dùng: ${pack.people.length}, trong đó ${accounts.length} tài khoản mới`)

    for (const u of pack.units.filter((x) => x.truong)) {
      await must(`Gán trưởng đơn vị ${u.ma}`, 'PUT', `/api/units/${u.ma}`, { ten: u.ten, approvers: [ids.get(u.truong)] })
    }
    if (pack.budgets.length) {
      await writeBudgets(pack.budgets)
      done.push(`Định mức năm nay: ${pack.budgets.length} đơn vị`)
    }
    // A department's file waits for its head to register it; installed again, it becomes the next version.
    for (const s of pack.sources ?? []) {
      const r = await must(`Nạp nguồn dữ liệu ${s.ten}`, 'POST', '/api/lien-thong/tep', { ten: s.ten, don_vi: s.donVi, csv: s.csv }, [409])
      if (r.status === 409) await must(`Nạp nguồn dữ liệu ${s.ten}`, 'POST', '/api/lien-thong/tep', { slug: slugOf(s.ten), csv: s.csv })
      done.push(`Nguồn dữ liệu ${s.ten}: ${s.soDong} dòng, chờ trưởng phòng đăng ký`)
    }
    for (const p of pack.packages) {
      const bpmn = p.files.find((f) => f.name.toLowerCase().endsWith('.bpmn20.xml'))
      const cfg = dichVu && bpmn ? congKhaiOf(dataObjects(parseXml(bpmn.content))) : null
      const other = cfg && await dichVu!.byMa(cfg.ma)
      if (other && other.key !== p.key) throw new Stop(`Đưa quy trình ${p.key} vào sử dụng: Mã dịch vụ "${other.ma}" đang được quy trình "${other.ten}" dùng`)
      const r = await must(`Đưa quy trình ${p.key} vào sử dụng`, 'POST', '/api/admin/processes', { files: p.files })
      dichVu?.reset()
      done.push(r.body!.unchanged ? `Quy trình ${p.key}: không đổi` : `Quy trình ${p.key}: đã đưa vào sử dụng`)
    }
    return { ok: true, done, accounts }
  } catch (e) {
    if (!(e instanceof Stop)) log?.error({ err: e, detail: (e as { detail?: unknown }).detail }, 'pack install failed')
    return { ok: false, message: e instanceof Stop ? e.message : REFUSED, done, accounts }
  }
}

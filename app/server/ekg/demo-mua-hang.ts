// SPDX-License-Identifier: Apache-2.0
// The Node-RED demo (docker compose --profile noi, DEMO=1): Phòng Mua hàng's software becomes a mức 3 source at startup, set up
// once as the administrator and the head would (add the CSV link, register it, confirm it, set the receive address), so the
// bundled "Đăng ký nhà cung cấp mới" deploys and its whole loop runs without a manual step. Each step is skipped once done,
// so a source an administrator changed afterwards is left alone.
import type { GwClient, LogFnLike, LogLike } from './types.ts'

const SLUG = 'nha_cung_cap'
export const VIEW = `ngoai_${SLUG}`
// Not personal, in the catalog as in the registration: a supplier list holds companies, and the conflict check reads it.
export const SOURCE = { slug: SLUG, ten: 'Nhà cung cấp (phần mềm Mua hàng)', phong_ban: 'Phòng Mua hàng', url: 'http://nodered:1880/mua-hang/nha-cung-cap.csv', ca_nhan: false }
const RECEIVE = 'http://nodered:1880/mua-hang/thay-doi'
const UNIT = 'mh'
const BY = { username: 'he-thong' }
// The confirmation is given here, not by a Flowable task: its proposal is tied to this name instead of a process instance.
const PID = 'demo-node-red'
export const REGISTRATION = { view: VIEW, khoa: 'ma_so_thue', thuc_the: 'Vendor', nhan: SOURCE.ten, phong_ban: SOURCE.phong_ban, don_vi: UNIT,
  ca_nhan: SOURCE.ca_nhan, goc: [] as string[], khai_niem: { ma_so_thue: 'Vendor.taxCode', ten_nha_cung_cap: 'Vendor.name', so_tai_khoan: 'Vendor.bankAccount' } }

export async function seedMuaHang({ gw, bffToken, nguonNgoai, phieu, env = process.env, log }: {
  gw: GwClient
  bffToken: () => Promise<string>
  nguonNgoai: { add: (source: typeof SOURCE, by: { username: string }) => Promise<unknown> }
  phieu: { setDich: (view: string, cfg: { diaChi: string; khoaBiMat: string }, by: { username: string }) => Promise<unknown> }
  env?: NodeJS.ProcessEnv
  log: LogLike & { info: LogFnLike }
}): Promise<void> {
  const svc = await bffToken()
  const rpc = (fn: string, p: Record<string, unknown>): Promise<unknown> => gw(svc, `/data/rpc/${fn}`, { method: 'POST', body: { p } })
  if (!(await gw(svc, `/data/nguon_ngoai?slug=eq.${SLUG}&select=slug`) as unknown[]).length) {
    await nguonNgoai.add(SOURCE, BY)
    log.info({ view: VIEW }, 'demo: the Node-RED supplier list is a source')
  }
  const [reg] = await gw(svc, `/data/ekg_nguon?view=eq.${VIEW}&select=trang_thai`) as Array<{ trang_thai?: string }>
  if (reg?.trang_thai !== 'hoat-dong') {
    const saved = await rpc('ekg_nguon_luu', { ...REGISTRATION,
      noi_dung: { title: `Xác nhận nguồn dữ liệu: ${SOURCE.ten} (${SOURCE.phong_ban})`, view: VIEW, by: BY.username } }) as { id: number | string }
    await rpc('ekg_de_xuat_gan', { id: saved.id, pid: PID })
    await rpc('ekg_quyet_dinh', { id: saved.id, pid: PID, decision: 'duyet', by: BY.username, note: 'Demo Node-RED' })
    log.info({ view: VIEW }, 'demo: the Node-RED supplier list is registered for Phòng Mua hàng')
  }
  if (!(await gw(svc, `/data/nguon_ghi?view=eq.${VIEW}&select=view`) as unknown[]).length) {
    await phieu.setDich(VIEW, { diaChi: RECEIVE, khoaBiMat: env.WEBHOOK_SECRET ?? '' }, BY)
    log.info({ view: VIEW }, 'demo: Node-RED takes the supplier changes (mức 3)')
  }
}

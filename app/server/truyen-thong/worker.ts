// SPDX-License-Identifier: Apache-2.0
// Flowable external worker for topic 'facebook-publish': posts an approved article to Facebook (or Sandbox)
// and records its black-box seal reference (hop_den_seq) on api.bai_truyen_thong.
import * as platform from '../infra/platform.ts'
import type { WorkerHandler } from '../workflow/workers.ts'
import { dangBaiLenFacebook } from './facebook.ts'
import { docCauHinh } from './nguon-tri-thuc.ts'
import type { BaiTruyenThongRow } from './types.ts'

const enc = encodeURIComponent

export type PublishWorkerLog = {
  info?: (obj: Record<string, unknown>, msg?: string) => void
  warn?: (obj: Record<string, unknown>, msg?: string) => void
  error: (obj: Record<string, unknown>, msg?: string) => void
}

export type PublishWorkerDeps = {
  gw?: typeof platform.gw
  bffToken?: typeof platform.bffToken
  getFile?: typeof platform.getFile
  env?: NodeJS.ProcessEnv
  fetchFn?: typeof fetch
}

export function publishHandler(log: PublishWorkerLog, deps: PublishWorkerDeps = {}): WorkerHandler {
  const gw = deps.gw ?? platform.gw
  const bffToken = deps.bffToken ?? platform.bffToken
  const getFile = deps.getFile ?? platform.getFile
  const env = deps.env ?? process.env
  const fetchFn = deps.fetchFn ?? fetch

  return async (job, vars) => {
    const baiId = String(vars.baiId ?? '').trim()
    if (!baiId) throw new Error('Missing baiId variable on facebook-publish job')

    const svc = await bffToken()
    const [bai] = await gw<BaiTruyenThongRow[]>(
      svc,
      `/data/bai_truyen_thong?id=eq.${enc(baiId)}&limit=1`,
    )
    if (!bai) throw new Error(`Post ${baiId} not found`)
    if (bai.trang_thai === 'da-dang' && bai.fb_post_id) {
      return [
        { name: 'fbPostId', type: 'string', value: bai.fb_post_id },
        { name: 'fbPermalink', type: 'string', value: bai.fb_permalink ?? '' },
        { name: 'fbPublished', type: 'boolean', value: true },
      ]
    }

    const cauHinh = await docCauHinh(gw, svc, env)
    const phuongAnChon = vars.phuongAnChon === 'B' ? 'B' : (vars.phuongAnChon === 'A' ? 'A' : bai.phuong_an_chon)

    const seals = await gw<Array<{ seq: number }>>(
      svc,
      `/data/hop_den?process_instance_id=eq.${enc(job.processInstanceId)}&select=seq&order=seq.desc&limit=1`,
    ).catch(() => [])
    const hopDenSeq = seals?.[0]?.seq ?? bai.hop_den_seq ?? null

    try {
      const pub = await dangBaiLenFacebook({
        bai: { ...bai, phuong_an_chon: phuongAnChon },
        cauHinh,
        env,
        getFile,
        fetchFn,
      })
      const nowIso = new Date().toISOString()
      await gw(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}`, {
        method: 'PATCH',
        body: {
          phuong_an_chon: phuongAnChon,
          trang_thai: 'da-dang',
          che_do: pub.cheDoThucTe,
          hop_den_seq: hopDenSeq,
          fb_post_id: pub.fbPostId,
          fb_permalink: pub.fbPermalink,
          loi_dang: null,
          dang_luc: nowIso,
          cap_nhat_luc: nowIso,
        },
      })
      log.info?.({ baiId, fbPostId: pub.fbPostId, cheDo: pub.cheDoThucTe, hopDenSeq }, 'truyen-thong published')
      return [
        { name: 'fbPostId', type: 'string', value: pub.fbPostId },
        { name: 'fbPermalink', type: 'string', value: pub.fbPermalink },
        { name: 'fbPublished', type: 'boolean', value: true },
      ]
    } catch (err) {
      const msg = (err as Error).message || 'Không đăng được bài lên Facebook'
      const safeMsg = msg.replace(/access_token=[^&\s]+/gi, 'access_token=***').slice(0, 300)
      await gw(svc, `/data/bai_truyen_thong?id=eq.${enc(baiId)}`, {
        method: 'PATCH',
        body: {
          trang_thai: 'loi-dang',
          loi_dang: safeMsg,
          cap_nhat_luc: new Date().toISOString(),
        },
      }).catch(() => {})
      log.error({ err: safeMsg, baiId, job: job.id }, 'facebook-publish failed')
      throw err
    }
  }
}

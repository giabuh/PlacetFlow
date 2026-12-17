// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { taoChuoiVietQr } from '../vietqr.ts'

const STAFF: AuthUser = {
  id: 'u-nv-kd',
  username: 'nv.kinhdoanh',
  name: 'Nhân viên Kinh doanh',
  exp: Math.floor(Date.now() / 1000) + 3600,
  azp: 'placetflow-web',
  roles: ['nhan-vien'],
  email: 'nv.kinhdoanh@example.com',
  firstName: 'Kinh doanh',
  lastName: 'Nhân viên',
  acr: null,
  authTime: null,
  sid: null,
  token: 'tok-nv',
}

test('taoChuoiVietQr produces exact EMVCo/NAPAS VietQR parity with plugins/vietqr-tao-ma/logic.mts', async () => {
  const ours = taoChuoiVietQr({
    maNganHang: '970407',
    soTaiKhoan: '190355550001',
    soTien: 45_000_000,
    noiDung: 'Thanh toán mua sắm 45tr',
  })
  assert.equal(
    ours,
    '00020101021238560010A0000007270126000697040701121903555500010208QRIBFTTA53037045408450000005802VN62270823Thanh toan mua sam 45tr63040682',
  )
  // Inside Docker (app/ build context) ../plugins/ is outside context; verify live plugin parity when repo root is present.
  const pluginUrl = new URL('../../../../plugins/vietqr-tao-ma/logic.mts', import.meta.url)
  if (existsSync(pluginUrl)) {
    const mod = await import(pluginUrl.href) as {
      handle: (arg: { config: { maNganHang: string }; inputs: { soTaiKhoan: string; soTien: number; noiDung: string } }) => {
        port: string
        writes: { chuoiQr?: string }
      }
    }
    const plugin = mod.handle({
      config: { maNganHang: '970407' },
      inputs: { soTaiKhoan: '190355550001', soTien: 45_000_000, noiDung: 'Thanh toán mua sắm 45tr' },
    })
    assert.equal(plugin.port, 'xong')
    assert.equal(ours, plugin.writes.chuoiQr)
  }
  assert.ok(ours && ours.includes('45000000'))
})

test('GET /api/requests/:pid/vietqr generates VietQR PNG data URL for approved mua-sam with spaced STK in mh_ncc', async (t) => {
  const gw = async (_token: string, path: string, _opts?: GwOptions) => {
    if (path === '/workflow/history/historic-process-instances/pi-mua-45') {
      return {
        id: 'pi-mua-45',
        processDefinitionId: 'mua-sam:1:def1',
        processDefinitionKey: 'mua-sam',
        processDefinitionName: 'Đề nghị mua sắm',
        endTime: '2026-12-17T08:00:00Z',
        endActivityId: 'end-approved',
      }
    }
    if (path.startsWith('/workflow/history/historic-variable-instances?processInstanceId=pi-mua-45')) {
      return {
        data: [
          { variable: { name: 'initiator', value: 'nv.kinhdoanh' } },
          { variable: { name: 'title', value: 'Mua bản quyền phần mềm kế toán' } },
          { variable: { name: 'soTien', value: 45_000_000 } },
          { variable: { name: 'mstNcc', value: '9900100001' } },
        ],
      }
    }
    if (path.startsWith('/data/mh_ncc?mst=eq.9900100001')) {
      return [{ mst: '9900100001', ten: 'Công ty TNHH Phần mềm Vân Khê', stk: '1903 5555 0001' }]
    }
    if (path.startsWith('/data/cau_hinh')) return []
    return []
  }

  const app = await buildApp({
    logger: false,
    gw,
    bffToken: async () => 'svc',
    verifyUser: async () => STAFF,
    env: { ...process.env, VIETQR_DEFAULT_BIN: '970407' },
  } as unknown as AppDeps)
  t.after(() => app.close())

  const res = await app.inject({
    method: 'GET',
    url: '/api/requests/pi-mua-45/vietqr',
    headers: { authorization: 'Bearer tok-nv' },
  })
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json() as {
    chuoiQr: string
    qrDataUrl: string
    tenNcc: string
    stk: string
    maNganHang: string
    soTien: number
    noiDung: string
  }
  assert.equal(body.stk, '190355550001')
  assert.equal(body.maNganHang, '970407')
  assert.equal(body.soTien, 45_000_000)
  assert.match(body.chuoiQr, /45000000/)
  assert.ok(body.qrDataUrl.startsWith('data:image/png;base64,'))
})

test('GET /api/requests/:pid/vietqr returns 404 when request is not approved or has no soTien', async (t) => {
  const gw = async (_token: string, path: string) => {
    if (path === '/workflow/history/historic-process-instances/pi-pending') {
      return { id: 'pi-pending', processDefinitionId: 'mua-sam:1:def1', endTime: null, endActivityId: null }
    }
    if (path.startsWith('/workflow/history/historic-variable-instances?processInstanceId=pi-pending')) {
      return {
        data: [
          { variable: { name: 'initiator', value: 'nv.kinhdoanh' } },
          { variable: { name: 'soTien', value: 45_000_000 } },
          { variable: { name: 'mstNcc', value: '9900100001' } },
        ],
      }
    }
    if (path.startsWith('/data/cau_hinh')) return []
    return []
  }

  const app = await buildApp({
    logger: false,
    gw,
    bffToken: async () => 'svc',
    verifyUser: async () => STAFF,
  } as unknown as AppDeps)
  t.after(() => app.close())

  const res = await app.inject({
    method: 'GET',
    url: '/api/requests/pi-pending/vietqr',
    headers: { authorization: 'Bearer tok-nv' },
  })
  assert.equal(res.statusCode, 404)
})

test('POST /api/agent/doc-bao-gia enforces file ownership via ownFile and returns 404 for another user file', async (t) => {
  const otherUsersKey = '11111111-2222-3333-4444-555555555555/bao-gia.png'
  const getFile = async () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
    status: 200,
    headers: {
      'content-type': 'image/png',
      'x-amz-meta-owner': 'someone.else',
    },
  })

  const app = await buildApp({
    logger: false,
    gw: async () => [],
    bffToken: async () => 'svc',
    verifyUser: async () => STAFF,
    getFile,
  } as unknown as AppDeps)
  t.after(() => app.close())

  const res = await app.inject({
    method: 'POST',
    url: '/api/agent/doc-bao-gia',
    headers: { authorization: 'Bearer tok-nv' },
    payload: { fileKey: otherUsersKey },
  })
  assert.equal(res.statusCode, 404)
})

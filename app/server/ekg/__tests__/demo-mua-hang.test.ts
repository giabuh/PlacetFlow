// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GwOptions } from '../../infra/platform.ts'
import { seedMuaHang, SOURCE, VIEW } from '../demo-mua-hang.ts'

function platform({ added = false, state = null, dich = false }: { added?: boolean; state?: string | null; dich?: boolean } = {}) {
  const calls: string[] = []
  const gw = async (_svc: string, path: string, opts: GwOptions = {}) => {
    calls.push(opts.method === 'POST' ? `${path} ${JSON.stringify((opts.body as { p: unknown }).p)}` : path)
    if (path.startsWith('/data/nguon_ngoai?')) return added ? [{ slug: 'nha_cung_cap' }] : []
    if (path.startsWith('/data/ekg_nguon?')) return state ? [{ trang_thai: state }] : []
    if (path.startsWith('/data/nguon_ghi?')) return dich ? [{ view: VIEW }] : []
    if (path === '/data/rpc/ekg_nguon_luu') return { id: 7, close: null }
    if (path.startsWith('/data/rpc/')) return true
    throw new Error(`unexpected ${path}`)
  }
  const done: unknown[][] = []
  const nguonNgoai = { add: async (body: unknown, user: { username: string }) => done.push(['add', body, user.username]) }
  const phieu = { setDich: async (view: string, body: unknown, user: { username: string }) => done.push(['dich', view, body, user.username]) }
  const run = () => seedMuaHang({ gw, bffToken: async () => 'svc', nguonNgoai, phieu, env: { WEBHOOK_SECRET: 'khoa-bi-mat-16-ky-tu' }, log: { info() {} } })
  return { calls, done, run }
}

test('the first start adds the Node-RED link, registers and confirms it for Phòng Mua hàng, and sets its receive address', async () => {
  const p = platform()
  await p.run()
  assert.deepEqual(p.done, [['add', SOURCE, 'he-thong'],
    ['dich', VIEW, { diaChi: 'http://nodered:1880/mua-hang/thay-doi', khoaBiMat: 'khoa-bi-mat-16-ky-tu' }, 'he-thong']])
  const rpcs = p.calls.filter((c) => c.startsWith('/data/rpc/'))
  assert.equal(rpcs.length, 3)
  assert.equal(SOURCE.ten, 'Nhà cung cấp (phần mềm Mua hàng)')
  assert.equal(SOURCE.slug, 'nha_cung_cap')
  assert.match(rpcs[0], /ekg_nguon_luu .*"view":"ngoai_nha_cung_cap","khoa":"ma_so_thue".*"nhan":"Nhà cung cấp \(phần mềm Mua hàng\)".*"don_vi":"mh"/)
  assert.equal(SOURCE.ca_nhan, false, 'the catalog row is added not personal')
  assert.match(rpcs[0], /"ca_nhan":false/, 'and so is the registration')
  assert.match(rpcs[1], /ekg_de_xuat_gan \{"id":7,"pid":"demo-node-red"\}/)
  assert.match(rpcs[2], /ekg_quyet_dinh \{"id":7,"pid":"demo-node-red","decision":"duyet"/)
})

test('a later start finds each step done and changes nothing', async () => {
  const p = platform({ added: true, state: 'hoat-dong', dich: true })
  await p.run()
  assert.deepEqual(p.done, [])
  assert.equal(p.calls.filter((c) => c.startsWith('/data/rpc/')).length, 0)
})

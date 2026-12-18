// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parsePack } from '../parse.ts'
import { installPack } from '../install.ts'
import { splitClauses } from '../../ekg/quy-che.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { ENTERPRISE_SOURCES } from '../../../test/support/test-sources.ts'
import type { PackFile, RouteCall } from '../types.ts'

const GOI_ROOT = fileURLToPath(new URL('../../../goi', import.meta.url))
const BASE_ROLES = ['nhan-vien', 'ban-giam-doc', 'quan-tri-he-thong', 'quan-tri-quy-trinh', 'qt-tai-chinh']

function readPackDir(dir: string): PackFile[] {
  const out: PackFile[] = []
  const walk = (cur: string): void => {
    for (const entry of readdirSync(cur)) {
      const full = join(cur, entry)
      const st = statSync(full)
      if (st.isDirectory()) {
        if (entry === 'specs' || entry === 'canvas') continue
        walk(full)
      } else {
        out.push({ name: entry, content: readFileSync(full, 'utf8') })
      }
    }
  }
  walk(dir)
  return out
}

test('Gói 1 (doanh-nghiep): parses cleanly with nguon-san-pham.csv, truyenThong, quy-che-truyen-thong.txt and valid BPMNs', () => {
  const files = readPackDir(join(GOI_ROOT, 'doanh-nghiep'))
  const pack = parsePack(files, { roles: BASE_ROLES })

  assert.deepEqual(pack.problems, [])
  assert.ok(pack.truyenThong, 'doanh-nghiep pack must define truyenThong')
  assert.equal(pack.truyenThong.nguonSlug, 'san_pham')
  assert.equal(pack.truyenThong.quyTrinhDuyet, 'duyet-truyen-thong')
  assert.equal(pack.truyenThong.quyTrinhKhach, 'tu-van-khach-hang')
  assert.equal(pack.truyenThong.nhomTiepKhach, 'kinh-doanh')
  assert.equal(pack.truyenThong.briefMau?.length, 3)
  assert.ok(pack.sources.some((s) => s.tep === 'nguon-san-pham.csv' && s.soDong >= 3))

  assert.ok(pack.quyCheTruyenThong, 'doanh-nghiep pack must include quy-che-truyen-thong.txt')
  assert.ok(splitClauses(pack.quyCheTruyenThong).length >= 3, 'regulation must have at least 3 Điều clauses')

  assert.ok(pack.units.some((u) => u.ma === 'marketing' && u.truong === 'tp.marketing'), 'doanh-nghiep pack must include Phòng Marketing')
  assert.ok(pack.people.some((p) => p.ma === 'nv.marketing' && p.donVi === 'marketing'), 'doanh-nghiep pack must include nv.marketing')

  for (const key of ['duyet-truyen-thong', 'tu-van-khach-hang']) {
    const pkg = pack.packages.find((p) => p.key === key)
    assert.ok(pkg, `missing BPMN package ${key}`)
    const bpmn = pkg.files.find((f) => f.name.endsWith('.bpmn20.xml'))!.content
    const dmns = pkg.files.filter((f) => f.name.endsWith('.dmn')).map((f) => f.content)
    if (key === 'duyet-truyen-thong') {
      assert.ok(dmns.length >= 1, 'duyet-truyen-thong must bundle its DMN pre-check table')
      assert.match(bpmn, /flowable:candidateGroups="truong-marketing"/)
    }
    assert.equal(validatePackage({ bpmn, dmns }, ENTERPRISE_SOURCES).key, key)
  }
})

test('Gói 2 (dao-tao): parses cleanly with nguon-chuong-trinh.csv, truyenThong, quy-che-truyen-thong.txt and valid BPMNs', () => {
  const files = readPackDir(join(GOI_ROOT, 'dao-tao'))
  const pack = parsePack(files, { roles: BASE_ROLES })

  assert.deepEqual(pack.problems, [])
  assert.ok(pack.truyenThong, 'dao-tao pack must define truyenThong')
  assert.equal(pack.truyenThong.nguonSlug, 'chuong_trinh_hoc')
  assert.equal(pack.truyenThong.quyTrinhDuyet, 'duyet-truyen-thong')
  assert.equal(pack.truyenThong.quyTrinhKhach, 'ghi-danh-hoc-vien')
  assert.equal(pack.truyenThong.nhomTiepKhach, 'tu-van-tuyen-sinh')
  assert.equal(pack.truyenThong.briefMau?.length, 3)
  assert.ok(pack.sources.some((s) => s.tep === 'nguon-chuong-trinh.csv' && s.soDong >= 3))

  assert.ok(pack.quyCheTruyenThong, 'dao-tao pack must include quy-che-truyen-thong.txt')
  assert.ok(splitClauses(pack.quyCheTruyenThong).length >= 3, 'regulation must have at least 3 Điều clauses')

  for (const key of ['duyet-truyen-thong', 'ghi-danh-hoc-vien']) {
    const pkg = pack.packages.find((p) => p.key === key)
    assert.ok(pkg, `missing BPMN package ${key}`)
    const bpmn = pkg.files.find((f) => f.name.endsWith('.bpmn20.xml'))!.content
    const dmns = pkg.files.filter((f) => f.name.endsWith('.dmn')).map((f) => f.content)
    assert.equal(validatePackage({ bpmn, dmns }, ENTERPRISE_SOURCES).key, key)
  }
})

test('installPack installs quy-che-truyen-thong and truyenThong config via /api/quy-che and /api/truyen-thong/cau-hinh', async () => {
  const files = readPackDir(join(GOI_ROOT, 'dao-tao'))
  const pack = parsePack(files, { roles: BASE_ROLES })
  assert.deepEqual(pack.problems, [])

  const calls: Array<{ method: string; url: string; body: Record<string, unknown> | undefined }> = []
  let uid = 1
  const call: RouteCall = async (method, url, body) => {
    calls.push({ method, url, body: body as Record<string, unknown> | undefined })
    if (method === 'GET' && url === '/api/role-admin') return { status: 200, body: { rows: [], unlabeled: [] } }
    if (method === 'POST' && url === '/api/role-admin') {
      const ten = String((body as { ten?: string })?.ten ?? '')
      const ma = ten.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      return { status: 201, body: { ma } }
    }
    if (method === 'POST' && url === '/api/users') return { status: 201, body: { id: `u-${uid++}` } }
    if (method === 'POST' && url === '/api/admin/processes') return { status: 200, body: { unchanged: false } }
    return { status: 200, body: { ok: true } }
  }

  const res = await installPack(pack, { call, writeBudgets: async () => {}, password: () => 'Pass123!' })
  assert.equal(res.ok, true, (res as { message?: string }).message)

  const quyCheCall = calls.find((c) => c.method === 'POST' && c.url === '/api/quy-che')
  assert.ok(quyCheCall, 'installPack must POST /api/quy-che for quy-che-truyen-thong.txt')
  assert.equal(quyCheCall.body?.ma, 'quy-che-truyen-thong')
  assert.match(String(quyCheCall.body?.text ?? ''), /Điều 1/)

  const ttCall = calls.find((c) => c.method === 'PUT' && c.url === '/api/truyen-thong/cau-hinh')
  assert.ok(ttCall, 'installPack must PUT /api/truyen-thong/cau-hinh for goi.json truyenThong')
  assert.equal(ttCall.body?.nguon_slug, 'chuong_trinh_hoc')
  assert.equal(ttCall.body?.quy_trinh_khach, 'ghi-danh-hoc-vien')
  assert.equal(ttCall.body?.nhom_tiep_khach, 'tu-van-tuyen-sinh')
  assert.equal(ttCall.body?.bat_kenh_khach, true)
  assert.equal(ttCall.body?.quy_trinh_duyet, 'duyet-truyen-thong')
})

test('parsePack rejects invalid truyenThong.nhomTiepKhach format', () => {
  const files = readPackDir(join(GOI_ROOT, 'dao-tao')).map((f) =>
    f.name === 'goi.json'
      ? { ...f, content: f.content.replace('"nhomTiepKhach": "tu-van-tuyen-sinh"', '"nhomTiepKhach": "Nhom Khong Hop Le!"') }
      : f,
  )
  const pack = parsePack(files, { roles: BASE_ROLES })
  assert.ok(pack.problems.some((p) => p.includes('nhomTiepKhach')), pack.problems.join('\n'))
})

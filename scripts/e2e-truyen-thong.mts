#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Closed-loop E2E verification for PlacetFlow AI Marketing & Facebook Chatbot across both domain packs:
//   1. Gói 1: app/goi/doanh-nghiep (Thương mại)
//   2. Gói 2: app/goi/dao-tao (Trung tâm Đào tạo)
//
// Usage:
//   node scripts/e2e-truyen-thong.mts                 # Runs both packs against running stack (PLACETFLOW_URL)
//   node scripts/e2e-truyen-thong.mts --pack=doanh-nghiep
//   node scripts/e2e-truyen-thong.mts --pack=dao-tao
//   node scripts/e2e-truyen-thong.mts --check         # Offline pack & contract self-check (no stack required)
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parsePack } from '../app/server/goi/parse.ts'
import type { PackFile } from '../app/server/goi/types.ts'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

type PackScenario = {
  id: 'doanh-nghiep' | 'dao-tao'
  dir: string
  ten: string
  staff: string
  reviewer: string
  director: string
  leadOwner: string
  nguonSlug: string
  quyTrinhKhach: string
  leadTaskKey: string
  brief: string
  productQuery: string
  expectedPriceTokens: string[]
  commentText: string
  chatMessage: (phone: string) => string
}

const SCENARIOS: readonly PackScenario[] = [
  {
    id: 'doanh-nghiep',
    dir: join(ROOT, 'app', 'goi', 'doanh-nghiep'),
    ten: 'Gói 1 · Doanh nghiệp Thương mại',
    staff: 'nv.marketing',
    reviewer: 'tp.marketing',
    director: 'gd.an',
    leadOwner: 'nv.kinhdoanh',
    nguonSlug: 'san_pham',
    quyTrinhKhach: 'tu-van-khach-hang',
    leadTaskKey: 'tuVan',
    brief: 'Viết bài giới thiệu Gói Kho Pro kèm ưu đãi tháng này cho doanh nghiệp bán lẻ',
    productQuery: 'Gói Kho Pro',
    expectedPriceTokens: ['4.500.000', '4,500,000', '4500000'],
    commentText: 'Gói Kho Pro giá bao nhiêu vậy shop?',
    chatMessage: (phone) => `Mình muốn nhận báo giá Gói Kho Pro tại TP.HCM, gọi cho mình số ${phone} nhé!`,
  },
  {
    id: 'dao-tao',
    dir: join(ROOT, 'app', 'goi', 'dao-tao'),
    ten: 'Gói 2 · Trung tâm Đào tạo',
    staff: 'nv.tuvansinh',
    reviewer: 'tp.tuyensinh',
    director: 'gd.daotao',
    leadOwner: 'nv.tuvansinh',
    nguonSlug: 'chuong_trinh_hoc',
    quyTrinhKhach: 'ghi-danh-hoc-vien',
    leadTaskKey: 'tuVanReview',
    brief: 'Viết bài tuyển sinh khóa IELTS Thực Chiến 6.5+ khai giảng tháng sau tại chi nhánh Quận 1',
    productQuery: 'IELTS Thực Chiến 6.5+',
    expectedPriceTokens: ['7.500.000', '7,500,000', '7500000'],
    commentText: 'Khóa IELTS Thực Chiến 6.5+ học phí bao nhiêu ạ?',
    chatMessage: (phone) => `Mình muốn đăng ký khóa IELTS Thực Chiến 6.5+ ở Quận 1, SĐT ${phone} nhé!`,
  },
]

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const PRICE_LEAK_RE = /(?:\d{1,3}(?:[.,]\d{3})+|\d+\s*(?:tr|triệu|trieu|vnđ|vnd|đồng|dong|đ\b|k\b))/i

function loadPackFiles(dir: string): PackFile[] {
  const files: PackFile[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (name === 'processes') {
      for (const proc of readdirSync(full)) {
        if (proc.endsWith('.bpmn20.xml') || proc.endsWith('.dmn')) {
          files.push({ name: proc, content: readFileSync(join(full, proc), 'utf8') })
        }
      }
      continue
    }
    if (name.endsWith('.json') || name.endsWith('.csv') || name.endsWith('.txt')) {
      files.push({ name, content: readFileSync(full, 'utf8') })
    }
  }
  return files
}

function loadEnvMap(): Record<string, string> {
  const out: Record<string, string> = {}
  const envPath = process.env.ENV_FILE ?? join(ROOT, '.env')
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
      if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
    }
  }
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}

function runOfflineCheck(selected: readonly PackScenario[]): void {
  for (const sc of selected) {
    const files = loadPackFiles(sc.dir)
    const parsed = parsePack(files, {
      roles: ['nhan-vien', 'ban-giam-doc', 'quan-tri-he-thong', 'quan-tri-quy-trinh', 'qt-tai-chinh'],
      unitsNow: [],
    })
    assert.equal(parsed.problems.length, 0, `${sc.id}: parsePack problems: ${parsed.problems.join('; ')}`)
    assert.ok(parsed.truyenThong, `${sc.id}: missing truyenThong config`)
    assert.equal(parsed.truyenThong.nguonSlug, sc.nguonSlug, `${sc.id}: nguonSlug mismatch`)
    assert.equal(parsed.truyenThong.quyTrinhKhach, sc.quyTrinhKhach, `${sc.id}: quyTrinhKhach mismatch`)
    assert.ok(parsed.quyCheTruyenThong && parsed.quyCheTruyenThong.length > 50, `${sc.id}: missing quy-che-truyen-thong.txt`)
    assert.ok(parsed.sources.length >= 1, `${sc.id}: missing CSV source`)
    const procKeys = parsed.packages.map((p) => p.key)
    assert.ok(procKeys.includes('duyet-truyen-thong'), `${sc.id}: missing duyet-truyen-thong BPMN`)
    assert.ok(procKeys.includes(sc.quyTrinhKhach), `${sc.id}: missing ${sc.quyTrinhKhach} BPMN`)
    console.log(`ok   [offline check] ${sc.ten}: ${files.length} files, ${parsed.packages.length} BPMN, nguon=${parsed.truyenThong.nguonSlug}, lead=${parsed.truyenThong.quyTrinhKhach}`)
  }
}

async function runLiveE2e(selected: readonly PackScenario[], env: Record<string, string>, liveFb: boolean): Promise<void> {
  const base = (env.PLACETFLOW_URL ?? env.PUBLIC_URL ?? 'http://localhost:9080').replace(/\/+$/, '')
  const identity = (env.AI_TEST_KEYCLOAK_URL ?? `${base}/auth`).replace(/\/+$/, '')
  const kcAdmin = (env.KC_ADMIN_URL ?? 'http://127.0.0.1:8081/auth').replace(/\/+$/, '')
  const demoPass = env.DEMO_USER_PASSWORD
  const adminUser = env.ADMIN_USER ?? 'quan.tri'
  const adminPass = env.QUAN_TRI_PASSWORD ?? demoPass
  assert.ok(demoPass, 'Thiếu DEMO_USER_PASSWORD trong .env hoặc biến môi trường')

  const tokens = new Map<string, string>()

  async function login(username: string, password = demoPass!): Promise<string> {
    const res = await fetch(`${identity}/realms/placetflow/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: 'placetflow-web',
        username,
        password,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    assert.equal(res.status, 200, `Đăng nhập ${username} thất bại (HTTP ${res.status})`)
    const body = await res.json() as { access_token?: string }
    assert.ok(body.access_token, `Không nhận được access_token cho ${username}`)
    tokens.set(username, body.access_token)
    return body.access_token
  }

  async function api<T = unknown>(
    username: string,
    path: string,
    opts: { method?: string; body?: unknown; expected?: number } = {},
  ): Promise<T> {
    const method = opts.method ?? (opts.body === undefined ? 'GET' : 'POST')
    const expected = opts.expected ?? 200
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${tokens.get(username)}`,
        ...(opts.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: AbortSignal.timeout(90_000),
    })
    const text = await res.text()
    let data: unknown = text
    try { data = JSON.parse(text) } catch { /* non-JSON */ }
    assert.equal(res.status, expected, `${method} ${path} expected ${expected}, got ${res.status}: ${text.slice(0, 300)}`)
    return data as T
  }

  async function until<T>(label: string, read: () => Promise<T>, pred: (v: T) => unknown, timeoutMs = 35_000): Promise<T> {
    const deadline = Date.now() + timeoutMs
    let last: T | undefined
    while (Date.now() < deadline) {
      last = await read()
      if (pred(last)) return last
      await delay(1200)
    }
    assert.fail(`Timeout (${timeoutMs}ms): ${label}; last=${JSON.stringify(last).slice(0, 300)}`)
  }

  async function setDemoPasswordsIfNeeded(usernames: readonly string[]): Promise<void> {
    const kcPass = env.KEYCLOAK_ADMIN_PASSWORD
    if (!kcPass) return
    const tokRes = await fetch(`${kcAdmin}/realms/master/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: 'admin-cli',
        username: 'admin',
        password: kcPass,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!tokRes.ok) return
    const { access_token: kcToken } = await tokRes.json() as { access_token?: string }
    if (!kcToken) return
    for (const username of usernames) {
      const uRes = await fetch(`${kcAdmin}/admin/realms/placetflow/users?username=${encodeURIComponent(username)}&exact=true`, {
        headers: { Authorization: `Bearer ${kcToken}` },
        signal: AbortSignal.timeout(10_000),
      })
      if (!uRes.ok) continue
      const users = await uRes.json() as Array<{ id?: string }>
      const id = users[0]?.id
      if (!id) continue
      await fetch(`${kcAdmin}/admin/realms/placetflow/users/${id}/reset-password`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${kcToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'password', value: demoPass, temporary: false }),
        signal: AbortSignal.timeout(10_000),
      })
    }
  }

  async function readSseUntilDone(username: string, phienId: string): Promise<{ steps: string[]; bai: Record<string, unknown> }> {
    const res = await fetch(`${base}/api/truyen-thong/phien/${encodeURIComponent(phienId)}/stream`, {
      headers: { Authorization: `Bearer ${tokens.get(username)}`, Accept: 'text/event-stream' },
      signal: AbortSignal.timeout(120_000),
    })
    assert.equal(res.status, 200, `SSE stream HTTP ${res.status}`)
    const reader = res.body?.getReader()
    assert.ok(reader, 'SSE response missing body stream')
    const decoder = new TextDecoder()
    let buf = ''
    const steps: string[] = []
    let finalBai: Record<string, unknown> | null = null

    while (true) {
      const { value, done } = await reader.read()
      if (value) buf += decoder.decode(value, { stream: true })
      let idx = buf.indexOf('\n\n')
      while (idx !== -1) {
        const block = buf.slice(0, idx)
        buf = buf.slice(idx + 2)
        idx = buf.indexOf('\n\n')
        let eventName = 'message'
        const dataLines: string[] = []
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim()
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
        }
        if (!dataLines.length) continue
        const payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>
        if (eventName === 'buoc' && typeof payload.ma === 'string') {
          steps.push(`${payload.ma}:${String(payload.trangThai ?? '')}`)
        } else if (eventName === 'hoan-tat') {
          finalBai = (payload.bai as Record<string, unknown>) ?? null
        } else if (eventName === 'loi-phien') {
          assert.fail(`SSE loi-phien: ${String(payload.message ?? 'unknown')}`)
        }
      }
      if (done || finalBai) break
    }
    try { await reader.cancel() } catch { /* stream closed */ }
    assert.ok(finalBai, 'SSE kết thúc mà không nhận được sự kiện hoan-tat')
    return { steps, bai: finalBai }
  }

  async function verifyLedger(adminToken: string): Promise<void> {
    const rpc = await fetch(`${base}/data/rpc/verify_ledger`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(15_000),
    })
    if (rpc.ok) {
      const body = await rpc.json() as { ok?: boolean }
      assert.equal(body.ok, true, `verify_ledger failed: ${JSON.stringify(body)}`)
      return
    }
    // Fallback when PostgREST restricts verify_ledger to service/postgres role (mirrors scripts/e2e-sach.sh)
    const envPath = process.env.ENV_FILE ?? join(ROOT, '.env')
    const composeArgs = [
      'compose',
      ...(existsSync(envPath) ? ['--env-file', envPath] : []),
      'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'postgres', '-Atc', 'SELECT api.verify_ledger()',
    ]
    const raw = execFileSync('docker', composeArgs, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
    const parsed = JSON.parse(raw) as { ok?: boolean }
    assert.equal(parsed.ok, true, `SQL api.verify_ledger() failed: ${raw}`)
  }

  await login(adminUser, adminPass!)
  console.log(`=== PlacetFlow TruyenThong AI E2E (${base}) ===`)

  for (const sc of selected) {
    console.log(`\n--- ${sc.ten} (${sc.id}) ---`)

    // 0. Install pack via /api/admin/goi/cai so CSV, quy chế, BPMN, and truyenThong config are synced
    const packFiles = loadPackFiles(sc.dir)
    const installed = await api<{ ok: boolean; message?: string; accounts?: Array<{ ma: string }> }>(
      adminUser,
      '/admin/goi/cai',
      { method: 'POST', body: { files: packFiles } },
    )
    assert.equal(installed.ok, true, `Cài gói ${sc.id} thất bại: ${installed.message ?? ''}`)
    await setDemoPasswordsIfNeeded([sc.staff, sc.reviewer, sc.director, sc.leadOwner])

    // Enforce sandbox mode unless --live-fb is explicitly requested
    if (!liveFb) {
      await api(adminUser, '/truyen-thong/cau-hinh', { method: 'PUT', body: { che_do: 'sandbox' } })
    }

    await Promise.all([
      login(sc.staff),
      login(sc.reviewer),
      login(sc.director),
      sc.leadOwner === sc.staff ? Promise.resolve('') : login(sc.leadOwner),
    ])

    // Check config & EKG catalog loaded for this pack
    const cfg = await api<{
      cauHinh: { nguon_slug: string; quy_trinh_khach: string }
      nguon: { slug: string; items: Array<{ id: string; ten: string; gia: number | null }> }
      quyChe: Array<{ ref: string }>
    }>(sc.staff, '/truyen-thong/cau-hinh')
    assert.equal(cfg.cauHinh.nguon_slug, sc.nguonSlug, 'nguon_slug sau cài gói chưa khớp')
    assert.equal(cfg.cauHinh.quy_trinh_khach, sc.quyTrinhKhach, 'quy_trinh_khach sau cài gói chưa khớp')
    assert.ok(cfg.nguon.items.length >= 1, 'Không đọc được danh mục sản phẩm/khóa học từ EKG')
    assert.ok(cfg.quyChe.length >= 1, 'Không đọc được quy chế truyền thông')
    const targetItem = cfg.nguon.items.find((i) => i.ten.toLowerCase().includes(sc.productQuery.toLowerCase())) ?? cfg.nguon.items[0]
    console.log(`ok   1. Đã cài gói & nạp EKG (${cfg.nguon.items.length} mục, ${cfg.quyChe.length} điều quy chế)`)

    // 1. Create AI draft + read SSE stream until hoan-tat + validate PNG poster
    const created = await api<{ phienId: string; baiId: string }>(sc.staff, '/truyen-thong/tao', {
      method: 'POST',
      body: { brief: sc.brief, sanPhamIds: [targetItem.id] },
    })
    assert.ok(created.phienId && created.baiId)
    const { steps, bai } = await readSseUntilDone(sc.staff, created.phienId)
    assert.ok(steps.some((s) => s.startsWith('ekg:')), 'Thiếu bước SSE ekg')
    assert.ok(steps.some((s) => s.startsWith('kiem-soat:')), 'Thiếu bước SSE kiem-soat')
    assert.ok(typeof bai.ban_a === 'string' && bai.ban_a.length > 20, 'Thiếu ban_a')
    assert.ok(typeof bai.ban_b === 'string' && bai.ban_b.length > 20, 'Thiếu ban_b')
    assert.ok(typeof bai.poster_key === 'string' && bai.poster_key.endsWith('.png'), 'Thiếu poster_key')
    assert.ok(bai.kiem_soat && typeof bai.kiem_soat === 'object', 'Thiếu kết quả kiem_soat')

    const imgRes = await fetch(`${base}/api/truyen-thong/bai/${created.baiId}/anh`, {
      headers: { Authorization: `Bearer ${tokens.get(sc.staff)}` },
      signal: AbortSignal.timeout(15_000),
    })
    assert.equal(imgRes.status, 200, 'Không tải được ảnh poster PNG')
    const imgBuf = Buffer.from(await imgRes.arrayBuffer())
    assert.ok(imgBuf.subarray(0, 8).equals(PNG_MAGIC), 'Ảnh poster không đúng chữ ký PNG hợp lệ')
    console.log(`ok   2. Agent SSE hoàn tất (${steps.length} sự kiện, poster PNG ${imgBuf.length} bytes)`)

    // 2. Submit for approval -> Reviewer previews -> AI quick revise -> Approve variant B
    const submitted = await api<{ baiId: string; processInstanceId: string }>(
      sc.staff,
      `/truyen-thong/bai/${created.baiId}/trinh-duyet`,
      { method: 'POST', body: { phuongAnChon: 'A' } },
    )
    const pid = submitted.processInstanceId
    assert.ok(pid, 'Thiếu processInstanceId sau khi trình duyệt')

    const reviewTask = await until(
      `task duyet-truyen-thong cho ${sc.reviewer}`,
      async () => {
        const tasks = await api<Array<{ id: string; processInstanceId?: string; taskDefinitionKey?: string; title?: string }>>(sc.reviewer, '/tasks')
        for (const t of tasks) {
          if (t.processInstanceId === pid) return t
          if (t.taskDefinitionKey === 'tpReview') {
            const detail = await api<{ processInstanceId?: string }>(sc.reviewer, `/tasks/${t.id}`)
            if (detail.processInstanceId === pid) return { ...t, processInstanceId: pid }
          }
        }
        return null
      },
      Boolean,
    )
    assert.ok(reviewTask, 'Trưởng phòng không nhận được việc duyệt bài')

    const taskDetail = await api<{ processInstanceId?: string }>(sc.reviewer, `/tasks/${reviewTask.id}`)
    assert.equal(taskDetail.processInstanceId, pid, 'GET /api/tasks/:id phải trả đúng processInstanceId')

    const preview = await api<{ bai: { id: string } }>(sc.reviewer, `/truyen-thong/theo-ho-so/${encodeURIComponent(pid)}`)
    assert.equal(preview.bai.id, created.baiId, 'Preview theo hồ sơ không khớp baiId')

    const revised = await api<{ bai: { ban_a: string; ban_b: string } }>(
      sc.reviewer,
      `/truyen-thong/bai/${created.baiId}/sua-ai`,
      { method: 'POST', body: { gopY: 'Giữ nguyên giá niêm yết EKG, làm câu mở đầu ngắn gọn và rõ ưu đãi hơn', veLaiAnh: false } },
    )
    assert.ok(revised.bai.ban_b.length > 20, 'AI sửa bài không trả ban_b hợp lệ')

    await api(sc.reviewer, `/tasks/${reviewTask.id}`, {
      method: 'POST',
      body: {
        values: {
          decision: 'duyet',
          phuongAnChon: 'B',
          comment: 'Đã đối chiếu quy chế và duyệt đăng phương án B',
        },
      },
    })
    console.log(`ok   3. Trưởng phòng (${sc.reviewer}) xem preview, dùng AI sửa bài và duyệt phương án B`)

    // 3. Wait for facebook-publish + issue-document -> check black-box seal + QR verify + verify_ledger()
    const published = await until(
      'facebook-publish hoàn tất (trang_thai = da-dang)',
      () => api<{ bai: { trang_thai: string; phuong_an_chon: string; hop_den_seq: number | null; fb_post_id: string | null } }>(
        sc.reviewer,
        `/truyen-thong/theo-ho-so/${encodeURIComponent(pid)}`,
      ),
      (r) => r.bai.trang_thai === 'da-dang' && r.bai.hop_den_seq !== null,
      30_000,
    )
    assert.equal(published.bai.phuong_an_chon, 'B', 'Phương án đăng cuối cùng phải là B')
    assert.ok(published.bai.fb_post_id, 'Thiếu fb_post_id sau khi đăng')
    assert.ok(published.bai.hop_den_seq !== null, 'Thiếu hop_den_seq sau khi niêm phong')

    const reqDone = await until(
      'issue-document cấp chứng từ QR',
      () => api<{ processInstanceId: string; done?: boolean; documentId?: string | null }>(
        sc.staff,
        `/requests/${encodeURIComponent(pid)}/timeline`,
      ),
      (r) => Boolean(r?.done && r?.documentId),
      30_000,
    )
    const verifyRes = await fetch(`${base}/public/verify/${encodeURIComponent(reqDone!.documentId!)}`, {
      signal: AbortSignal.timeout(15_000),
    })
    assert.equal(verifyRes.status, 200, 'Xác minh QR công khai thất bại')
    const verifyBody = await verifyRes.json() as { status?: string }
    assert.equal(verifyBody.status, 'hop-le', `Chứng từ QR không hợp lệ: ${JSON.stringify(verifyBody)}`)

    const seal = await api<{ check: { bamKhop: boolean; soKhop: boolean; chuoiKhop: boolean } }>(
      sc.director,
      `/hop-den/${published.bai.hop_den_seq}`,
    )
    assert.equal(seal.check.bamKhop && seal.check.soKhop && seal.check.chuoiKhop, true, 'Niêm phong Hộp đen SHA-256 không khớp')
    await verifyLedger(tokens.get(adminUser)!)
    console.log(`ok   4. Đã đăng (${published.bai.fb_post_id}), cấp QR (${reqDone!.documentId}), Hộp đen #${published.bai.hop_den_seq} & verify_ledger = ok`)

    // 4. Simulate price inquiry comment -> public reply hides price, private reply quotes exact EKG price
    const cmt = await api<{
      traLoiCongKhai: string
      tinRieng: string
      kiemSoat: { trangThai: string }
    }>(sc.staff, '/truyen-thong/sandbox/binh-luan', {
      method: 'POST',
      body: {
        baiId: created.baiId,
        senderName: 'Khách Kiểm Thử',
        message: sc.commentText,
      },
    })
    assert.equal(PRICE_LEAK_RE.test(cmt.traLoiCongKhai), false, `Phản hồi công khai lộ giá: ${cmt.traLoiCongKhai}`)
    assert.ok(
      sc.expectedPriceTokens.some((tok) => cmt.tinRieng.includes(tok)),
      `Tin nhắn riêng thiếu đúng giá EKG (${sc.expectedPriceTokens.join('/')}): ${cmt.tinRieng}`,
    )
    assert.equal(cmt.kiemSoat.trangThai, 'hop-le', 'Tin nhắn riêng không qua kiểm soát chống bịa số')
    console.log('ok   5. Bình luận hỏi giá: công khai KHÔNG lộ giá, Messenger trả đúng giá EKG')

    // 5. Chatbot with phone -> auto Flowable lead -> appears in department inbox -> Lead count +1 -> 24h dedupe
    const postsBefore = await api<Array<{ id: string; soKhach?: number }>>(sc.staff, '/truyen-thong/bai')
    const leadBefore = postsBefore.find((p) => p.id === created.baiId)?.soKhach ?? 0

    const uniqueSuffix = String(Date.now()).slice(-7)
    const phone = `098${uniqueSuffix}`
    const senderId = `e2e_${sc.id}_${uniqueSuffix}`

    const chat1 = await api<{
      traLoi: string
      kiemSoat: { trangThai: string }
      daTaoMoiLead: boolean
      lead: { id: string; process_instance_id: string | null } | null
    }>(sc.staff, '/truyen-thong/chat-thu', {
      method: 'POST',
      body: {
        baiId: created.baiId,
        senderId,
        senderName: 'Khách E2E',
        message: sc.chatMessage(phone),
      },
    })
    assert.equal(chat1.kiemSoat.trangThai, 'hop-le', 'Câu trả lời chatbot phải đạt kiểm soát EKG')
    assert.equal(chat1.daTaoMoiLead, true, 'Chatbot có SĐT phải tự mở hồ sơ lead mới')
    const leadPid = chat1.lead?.process_instance_id
    assert.ok(leadPid, 'Khách mới tạo phải gắn process_instance_id Flowable')

    const leadTask = await until(
      `hồ sơ lead ${sc.quyTrinhKhach} vào hộp việc ${sc.leadOwner}`,
      async () => {
        const tasks = await api<Array<{ id: string; processInstanceId?: string; taskDefinitionKey?: string }>>(sc.leadOwner, '/tasks')
        for (const t of tasks) {
          if (t.processInstanceId === leadPid) return t
          if (t.taskDefinitionKey === sc.leadTaskKey) {
            const d = await api<{ processInstanceId?: string }>(sc.leadOwner, `/tasks/${t.id}`)
            if (d.processInstanceId === leadPid) return { ...t, processInstanceId: leadPid }
          }
        }
        return null
      },
      Boolean,
      20_000,
    )
    assert.ok(leadTask, `Hồ sơ ${sc.quyTrinhKhach} không xuất hiện trong hộp việc của ${sc.leadOwner}`)

    const postsAfter = await api<Array<{ id: string; soKhach?: number }>>(sc.staff, '/truyen-thong/bai')
    const leadAfter = postsAfter.find((p) => p.id === created.baiId)?.soKhach ?? 0
    assert.ok(leadAfter >= leadBefore + 1, `Đếm Lead của bài phải tăng +1 (trước=${leadBefore}, sau=${leadAfter})`)

    const chat2 = await api<{ daTaoMoiLead: boolean }>(sc.staff, '/truyen-thong/chat-thu', {
      method: 'POST',
      body: {
        baiId: created.baiId,
        senderId,
        senderName: 'Khách E2E',
        message: `Nhắc lại SĐT ${phone}, nhờ tư vấn thêm ạ`,
      },
    })
    assert.equal(chat2.daTaoMoiLead, false, 'Gửi lại cùng SĐT trong 24h phải chống trùng lead (dedupe)')

    const kpi = await api<{ baiDaDang: number; khachTuFacebook: number; loiQuyCheDaChan: number }>(sc.director, '/truyen-thong/kpi?days=30')
    assert.ok(kpi.baiDaDang >= 1 && kpi.khachTuFacebook >= 1, `KPI chưa cập nhật: ${JSON.stringify(kpi)}`)
    console.log(`ok   6. Chatbot tự mở hồ sơ ${sc.quyTrinhKhach} (#${leadPid}), Lead +1 (${leadBefore}→${leadAfter}), dedupe 24h & KPI ok`)
  }

  console.log('\nPASS: Toàn bộ luồng khép kín Truyền thông AI & Chatbot EKG đã đạt yêu cầu cho các gói ngành đã kiểm thử.')
}

const args = process.argv.slice(2)
const packFlag = args.find((a) => a.startsWith('--pack='))?.slice('--pack='.length)
const offlineOnly = args.includes('--check')
const liveFb = args.includes('--live-fb')

const selected = packFlag
  ? SCENARIOS.filter((s) => s.id === packFlag)
  : SCENARIOS

if (!selected.length) {
  console.error(`Gói không hợp lệ: "${packFlag}". Chỉ hỗ trợ: doanh-nghiep, dao-tao`)
  process.exit(2)
}

if (offlineOnly) {
  runOfflineCheck(selected)
} else {
  const env = loadEnvMap()
  await runLiveE2e(selected, env, liveFb)
}

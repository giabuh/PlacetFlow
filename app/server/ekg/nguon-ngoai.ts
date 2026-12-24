// SPDX-License-Identifier: Apache-2.0
// Sources read from a CSV link (sql/021_nguon_ngoai.sql): the system administrator gives a name, a department, an HTTPS
// link and an optional token; the CSV becomes the view api.ngoai_<slug> in the source catalog, then goes the usual way of
// Liên thông (the AI proposes meanings, the owner's head confirms, the sync reads it). Read again every 30 minutes and on
// "Làm mới"; a read that fails keeps the last good data and leaves its error on the map.
// The link is fetched from inside the organization's network, so it may only reach the public internet: HTTPS, every
// address the name resolves to is checked when the connection is made (a name that later points inside is refused too),
// no redirect, 10 seconds, 2 MB, 5,000 rows, 40 columns. The one exception is the Node-RED demo, http://nodered:1880, with DEMO=1.
import http from 'node:http'
import https from 'node:https'
import dns from 'node:dns'
import { BlockList, isIP } from 'node:net'
import { HttpError } from '../errors.ts'
import { splitLine } from '../goi/parse.ts'
import { isSystemAdmin } from '../system/status.ts'
import { columnsOf } from './mapping.ts'
import { khacBiet, cotDoi, kiemTep, motLoi, oDoi } from './nguon-tep.ts'
import type {
  BffTokenFn,
  CatalogColumnDef,
  CsvAddResponse,
  CsvRefreshResponse,
  EkgLog,
  ErrorWithDetail,
  GwFn,
  NguonNgoaiListItem,
  NguonNgoaiMineItem,
  NguonNgoaiVersionRow,
  ParsedCsv,
  SetPhuTrachResponse,
  SourceRegistrationCheck,
  TepDuLieuResponse,
  TepPreviewResponse,
  TepUploadResponse,
  UnitRow,
} from './types.ts'

export const LIMITS = { timeoutMs: 10_000, bytes: 2 * 1024 * 1024, rows: 5000, columns: 40 }
const REFRESH_MS = 30 * 60_000
const NAME_MAX = 40
const BLOCKED = 'Link trỏ vào mạng nội bộ hoặc chính máy chủ, không được phép'
const enc = encodeURIComponent

// Loopback, private, shared, link-local, "this network", benchmark, multicast and reserved; IPv6 unique-local, link-local,
// multicast, and NAT64, which reaches IPv4 addresses. BlockList checks an IPv4-mapped address against the IPv4 rules itself.
const DENY = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]] as Array<[string, number]>) DENY.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as Array<[string, number]>) DENY.addSubnet(net, bits, 'ipv6')
export const blockedAddress = (ip: string): boolean => DENY.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4')

type LookupCb = (err: NodeJS.ErrnoException | null, address?: string | dns.LookupAddress[], family?: number) => void
export type LookupFn = (hostname: string, options: dns.LookupAllOptions, callback: (err: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void) => void

// net's lookup, refusing a name with any blocked address: the check sits where the socket connects, so no second resolution can differ.
export const guardedLookup = (lookup: LookupFn = dns.lookup as unknown as LookupFn) => (hostname: string, options: dns.LookupOptions | undefined, cb: LookupCb): void => {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err)
    if (!addresses.length || addresses.some((a) => blockedAddress(a.address))) return cb(Object.assign(new Error(BLOCKED), { code: 'EBLOCKED' }))
    return options?.all ? cb(null, addresses) : cb(null, addresses[0].address, addresses[0].family)
  })
}

function readError(e: unknown): HttpError {
  if (e instanceof HttpError) return e
  if ((e as ErrorWithDetail)?.code === 'EBLOCKED') return new HttpError(400, BLOCKED)
  if ((e as ErrorWithDetail)?.code === 'ENOTFOUND' || (e as ErrorWithDetail)?.code === 'EAI_AGAIN') return new HttpError(400, 'Không tìm thấy máy chủ của link')
  if ((e as Error)?.name === 'TimeoutError' || (e as Error)?.name === 'AbortError') return new HttpError(400, `Quá ${LIMITS.timeoutMs / 1000} giây chưa đọc xong link`)
  return new HttpError(400, 'Không đọc được link')
}

export type FetchCsvOptions = {
  token?: string | null
  request?: typeof http.request | null
  lookup?: LookupFn
  env?: NodeJS.ProcessEnv
}

// The body of the link as text. request and lookup are node's, injected by the tests.
export function fetchCsv(url: string, { token = null, request = null, lookup = dns.lookup as unknown as LookupFn, env = process.env }: FetchCsvOptions = {}): Promise<string> {
  let u: URL
  try { u = new URL(url) } catch { return Promise.reject(new HttpError(400, 'Link không hợp lệ')) }
  // The Node-RED demo (docker compose --profile noi) serves its CSV on the internal network over HTTP; only with DEMO=1, only there.
  const demo = env.DEMO === '1' && u.protocol === 'http:' && u.hostname === 'nodered' && u.port === '1880'
  if (!demo && u.protocol !== 'https:') return Promise.reject(new HttpError(400, 'Chỉ nhận link HTTPS'))
  // An address written in the link is never looked up, so it is checked here.
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && blockedAddress(host)) return Promise.reject(new HttpError(400, BLOCKED))
  return new Promise((resolve, reject) => {
    let done = false
    const finish = <T>(fn: (v: T) => void, value: T): void => { if (!done) { done = true; fn(value) } }
    const req = (request ?? (demo ? http.request : https.request))(u, {
      method: 'GET',
      headers: { Accept: 'text/csv, text/plain, */*', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      // The demo host is internal by design: the guard would refuse it.
      ...(demo ? {} : { lookup: guardedLookup(lookup) as unknown as typeof dns.lookup }),
      signal: AbortSignal.timeout(LIMITS.timeoutMs),
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume()
        const moved = res.statusCode! >= 300 && res.statusCode! < 400
        return finish(reject, new HttpError(400, moved ? 'Link chuyển hướng sang nơi khác; hãy dán link cuối cùng' : `Máy chủ của link trả mã ${res.statusCode}`))
      }
      const chunks: Buffer[] = []
      let size = 0
      res.on('data', (c: Buffer) => {
        size += c.length
        if (size > LIMITS.bytes) {
          finish(reject, new HttpError(400, `Tệp lớn hơn ${LIMITS.bytes / 1024 / 1024} MB`))
          req.destroy()
        } else chunks.push(c)
      })
      res.on('end', () => finish(resolve, Buffer.concat(chunks).toString('utf8')))
      res.on('error', (e) => finish(reject, readError(e)))
    })
    req.on('error', (e) => finish(reject, readError(e)))
    req.end()
  })
}

const fold = (s: unknown): string => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
  .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

// "Biển số", "Biển số", "2024" → bien_so, bien_so_2, c_2024: what SQL accepts as a column, each once.
export function columnNames(headers: string[]): string[] {
  const seen = new Set<string>()
  return headers.map((h, i) => {
    let name = fold(h).slice(0, NAME_MAX) || `cot_${i + 1}`
    if (/^[0-9]/.test(name)) name = `c_${name}`.slice(0, NAME_MAX)
    for (let n = 2; seen.has(name); n++) name = `${name.slice(0, NAME_MAX - String(n).length - 1)}_${n}`
    seen.add(name)
    return name
  })
}

export const slugOf = (name: unknown): string => {
  const s = fold(name).slice(0, NAME_MAX)
  return /^[a-z]/.test(s) ? s : `nguon_${s}`.replace(/_+$/, '').slice(0, NAME_MAX)
}

// { columns: [{ name, label }], rows: [[text…]] } from the CSV text; a problem is a sentence for the administrator.
// shortcut: one line is one row (as goi/parse.ts), so a quoted value holding a line break splits; parse quotes across lines if sources need it.
export function parseCsv(text: string): ParsedCsv {
  if (text.includes('�')) throw new HttpError(400, 'Tệp không phải UTF-8. Trong Excel hãy lưu bằng "CSV UTF-8 (Comma delimited)"')
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/).filter((l) => l.replace(/[;,]/g, '').trim())
  if (!lines.length) throw new HttpError(400, 'Tệp CSV rỗng')
  const sep = lines[0].split(';').length > lines[0].split(',').length ? ';' : ','
  const header = splitLine(lines[0], sep) as string[]
  if (header.length > LIMITS.columns) throw new HttpError(400, `Tệp có ${header.length} cột, tối đa ${LIMITS.columns}`)
  if (lines.length - 1 > LIMITS.rows) throw new HttpError(400, `Tệp có ${lines.length - 1} dòng, tối đa ${LIMITS.rows}`)
  const names = columnNames(header)
  return {
    columns: header.map((label, i) => ({ name: names[i], label: label || names[i] })),
    rows: lines.slice(1).map((l) => (splitLine(l, sep) as string[]).slice(0, header.length)),
  }
}

const text = (v: unknown, max: number): string => String(v ?? '').trim().slice(0, max + 1)

type NguonNgoaiDbRow = {
  slug: string
  ten: string
  phong_ban: string
  url: string | null
  token?: string | null
  doc_luc: string | null
  so_dong: number | null
  loi: string | null
  loi_luc: string | null
  kieu?: string
  don_vi?: string | null
  phu_trach?: string | null
}

type NguonUser = { username: string; roles?: string[] }

export function createNguonNgoai({ gw, bffToken, log = console, touch = () => {}, env = process.env, read = (url: string, o?: { token?: string | null }) => fetchCsv(url, { ...o, env }), now = Date.now }: {
  gw: GwFn
  bffToken: BffTokenFn
  log?: EkgLog
  touch?: () => void
  env?: NodeJS.ProcessEnv
  read?: (url: string, o: { token?: string | null }) => Promise<string>
  now?: () => number
}) {
  const iso = (): string => new Date(now()).toISOString()
  const patch = (svc: string, slug: string, body: Record<string, unknown>): Promise<unknown> => gw(svc, `/data/nguon_ngoai?slug=eq.${enc(slug)}`, { method: 'PATCH', body })

  // reg: the active registration of a link being read again; its columns are checked as an upload's are, before anything loads.
  async function load(svc: string, cfg: { slug: string; ten: string; phong_ban: string; url: string; token?: string | null }, extra: Record<string, unknown> = {}, reg: SourceRegistrationCheck | null = null): Promise<number> {
    const parsed = parseCsv(await read(cfg.url, { token: cfg.token }))
    const problems = kiemTep(parsed, reg)
    if (problems.length) throw new HttpError(400, `Dữ liệu chưa nhận được: ${motLoi(problems)}`)
    const { columns, rows } = parsed
    return gw(svc, '/data/rpc/nguon_ngoai_nap', { method: 'POST', body: { p: { slug: cfg.slug, ten: cfg.ten, phong_ban: cfg.phong_ban,
      cot: columns.map((c) => c.name), nhan_cot: columns.map((c) => c.label), dong: rows, ...extra } } }) as Promise<number>
  }

  // Nothing is kept when the first read fails: the administrator fixes the link and sends it again.
  async function add(body: { ten?: unknown; phong_ban?: unknown; url?: unknown; token?: unknown; slug?: unknown; ca_nhan?: unknown } | null | undefined, user: { username: string }): Promise<CsvAddResponse> {
    const cfg: { slug?: string; ten: string; phong_ban: string; url: string; token: string | null } = { ten: text(body?.ten, 100), phong_ban: text(body?.phong_ban, 100), url: text(body?.url, 2000), token: text(body?.token, 4000) || null }
    if (!cfg.ten || cfg.ten.length > 100) throw new HttpError(400, 'Tên nguồn phải có, tối đa 100 ký tự')
    if (!cfg.phong_ban || cfg.phong_ban.length > 100) throw new HttpError(400, 'Phòng ban phải có, tối đa 100 ký tự')
    if (cfg.url.length > 2000) throw new HttpError(400, 'Link dài quá 2.000 ký tự')
    if (cfg.token && !/^[\x21-\x7e]{1,4000}$/.test(cfg.token)) throw new HttpError(400, 'Token chỉ gồm chữ, số và ký hiệu, không có khoảng trắng')
    // Internal seeders pass a fixed slug so renaming a demo label keeps the view bundled templates point to.
    cfg.slug = typeof body?.slug === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(body.slug) ? body.slug : slugOf(cfg.ten)
    const svc = await bffToken()
    if ((await gw(svc, `/data/nguon_ngoai?slug=eq.${enc(cfg.slug)}&select=slug`) as unknown[]).length) throw new HttpError(409, `Đã có nguồn tên "${cfg.ten}"; hãy đặt tên khác`)
    const rows = await load(svc, cfg as { slug: string; ten: string; phong_ban: string; url: string; token: string | null }, body?.ca_nhan === false ? { ca_nhan: false } : {})
    await gw(svc, '/data/nguon_ngoai', { method: 'POST', prefer: 'return=minimal', body: { ...cfg, doc_luc: iso(), so_dong: rows, tao_boi: user.username } })
    return { slug: cfg.slug, view: `ngoai_${cfg.slug}`, rows }
  }

  // { rows } or { error }: a failed read is a state of the source, not a failed request.
  async function refresh(slug: string): Promise<CsvRefreshResponse> {
    const svc = await bffToken()
    const [cfg] = await gw(svc, `/data/nguon_ngoai?slug=eq.${enc(slug)}&select=slug,ten,phong_ban,url,token,kieu`) as NguonNgoaiDbRow[]
    if (!cfg) throw new HttpError(404, 'Không có nguồn này')
    if (cfg.kieu === 'tep') throw new HttpError(409, 'Nguồn dạng tệp không đọc lại được; hãy tải bản mới')
    try {
      const [reg] = await gw(svc, `/data/ekg_nguon?view=eq.ngoai_${enc(slug)}&trang_thai=eq.hoat-dong&select=khoa,khai_niem`) as SourceRegistrationCheck[]
      const rows = await load(svc, cfg as { slug: string; ten: string; phong_ban: string; url: string; token?: string | null }, {}, reg ?? null)
      await patch(svc, slug, { doc_luc: iso(), so_dong: rows, loi: null, loi_luc: null })
      touch()
      return { slug, rows, error: null }
    } catch (e) {
      const error = e instanceof HttpError ? e.message : 'Không nạp được dữ liệu vào cơ sở dữ liệu'
      log.warn({ err: (e as Error).message, detail: (e as ErrorWithDetail).detail, slug }, 'csv source read failed, the last data is kept')
      await patch(svc, slug, { loi: error, loi_luc: iso() })
      return { slug, rows: null, error }
    }
  }

  async function refreshAll(): Promise<void> {
    for (const { slug } of await gw(await bffToken(), '/data/nguon_ngoai?kieu=eq.link&select=slug&order=slug') as Array<{ slug: string }>) await refresh(slug)
  }

  // What the map shows: never the token, only whether there is one.
  async function list(svc: string): Promise<NguonNgoaiListItem[]> {
    return (await gw(svc, '/data/nguon_ngoai?select=slug,ten,phong_ban,url,token,doc_luc,so_dong,loi,loi_luc,kieu,don_vi,phu_trach&order=slug') as NguonNgoaiDbRow[]).map((r) => ({
      slug: r.slug, view: `ngoai_${r.slug}`, ten: r.ten, phong_ban: r.phong_ban, url: r.url, coToken: Boolean(r.token),
      kieu: r.kieu ?? 'link', donVi: r.don_vi ?? null, phuTrach: r.phu_trach ?? null,
      docLuc: r.doc_luc, soDong: r.so_dong, loi: r.loi, loiLuc: r.loi_luc }))
  }

  function start(): void {
    setInterval(() => refreshAll().catch((e: Error) => log.warn({ err: e.message }, 'csv sources refresh failed')), REFRESH_MS).unref?.()
  }

  // --- Files a department uploads (Liên thông mức 1 "Tải tệp"); units are ns_don_vi rows { ma_dv, ten, nhom_truong } ---
  const headOf = (user: NguonUser, unit: UnitRow | undefined): boolean => Boolean(unit?.nhom_truong && user.roles?.includes(unit.nhom_truong))
  const mayUpload = (user: NguonUser, cfg: { phu_trach?: string | null; don_vi?: string | null }, units: UnitRow[]): boolean => isSystemAdmin(user.roles ?? []) || user.username === cfg.phu_trach
    || headOf(user, units.find((u) => u.ma_dv === cfg.don_vi))

  // Who may read the stored rows back: the head of the unit they belong to, and whoever sent the version in use, who has them already.
  // A person only named to send the next version, and the system administrator, do not.
  const mayRead = (user: NguonUser, cfg: { don_vi?: string | null }, last: { tai_boi: string } | undefined, units: UnitRow[]): boolean =>
    headOf(user, units.find((u) => u.ma_dv === cfg.don_vi)) || (last !== undefined && last.tai_boi === user.username)

  // What an upload would do, without doing it: the drop zone's preview, and the first step of upload().
  async function previewOf(svc: string, { slug = null, csv, dangKy = null, cells = false }: { slug?: string | null; csv: unknown; dangKy?: SourceRegistrationCheck | null; cells?: boolean }): Promise<TepPreviewResponse & { parsed: ParsedCsv }> {
    const parsed = parseCsv(String(csv ?? ''))
    const shown = { columns: parsed.columns, mau: parsed.rows.slice(0, 5), soDong: parsed.rows.length }
    if (!slug) return { ...shown, parsed, khacBiet: { them: parsed.rows.length, bot: 0, sua: 0 }, cotDoi: null, problems: kiemTep(parsed, dangKy) }
    const view = `ngoai_${slug}`
    const [[cat], [reg]] = await Promise.all([
      gw(svc, `/data/nguon_du_lieu?view=eq.${enc(view)}&select=cot`) as Promise<Array<{ cot: Record<string, CatalogColumnDef> }>>,
      gw(svc, `/data/ekg_nguon?view=eq.${enc(view)}&select=khoa,khai_niem,trang_thai`) as Promise<Array<SourceRegistrationCheck & { trang_thai: string }>>,
    ])
    const oldNames = cat ? columnsOf(cat.cot).map((c) => c.name) : []
    const newNames = parsed.columns.map((c) => c.name)
    const doi = cotDoi(oldNames, newNames)
    const changed = doi.them.length + doi.thieu.length > 0
    const problems = kiemTep(parsed, reg ?? null)
    if (changed && reg) {
      const label = new Map([...columnsOf(cat?.cot), ...parsed.columns].map((c) => [c.name, c.label]))
      const said = (word: string, names: string[]): string => (names.length ? ` ${word}: ${names.map((n) => label.get(n) ?? n).join(', ')}.` : '')
      problems.unshift(`Các cột khác bản trước.${said('Thêm', doi.them)}${said('Thiếu', doi.thieu)} Sửa hàng tên cột trong tệp cho giống bản trước. Nếu cần đổi cột, hãy nhờ quản trị hệ thống.`)
    }
    // The current rows in the new file's column order, so a file that only moved its columns compares row by row.
    const old = changed ? [] : (await gw(svc, `/data/${view}?limit=${LIMITS.rows}`) as Array<Record<string, unknown>>).map((o) => newNames.map((n) => o[n] ?? ''))
    const key = reg ? newNames.indexOf(reg.khoa) : -1
    return { ...shown, parsed, khacBiet: changed ? null : khacBiet(old, parsed.rows, key), ...(cells && !changed && { doi: oDoi(parsed.columns, old, parsed.rows, key) }),
      cotDoi: changed ? doi : null, problems }
  }

  // body: { slug?, csv, dang_ky? }; dang_ky: what the columns of a file not stored yet mean. Problems come back as a list for the person to fix, never as an error.
  // cells: the reader may see the rows in use, so the old values too.
  async function preview(body: { slug?: unknown; csv?: unknown; dang_ky?: unknown } | null | undefined, cells = false): Promise<TepPreviewResponse> {
    const { parsed, ...shown } = await previewOf(await bffToken(), { slug: body?.slug ? String(body.slug) : null, csv: body?.csv, cells,
      dangKy: body?.dang_ky && typeof body.dang_ky === 'object' ? body.dang_ky as SourceRegistrationCheck : null })
    return shown
  }

  // body: { ten, don_vi, csv } for a new source, { slug, csv } for a new version. A refused file changes nothing.
  async function upload(body: { slug?: unknown; ten?: unknown; don_vi?: unknown; csv?: unknown } | null | undefined, user: NguonUser, units: UnitRow[]): Promise<TepUploadResponse> {
    const csv = String(body?.csv ?? '')
    if (Buffer.byteLength(csv) > LIMITS.bytes) throw new HttpError(400, 'Tệp lớn hơn 2 MB')
    const svc = await bffToken()
    let cfg: { slug: string; ten: string; phong_ban: string; don_vi: string; phu_trach: string | null; kieu?: string; url?: string | null }
    if (body?.slug) {
      ;[cfg] = await gw(svc, `/data/nguon_ngoai?slug=eq.${enc(String(body.slug))}&kieu=eq.tep&select=slug,ten,phong_ban,don_vi,phu_trach`) as typeof cfg[]
      if (!cfg) throw new HttpError(404, 'Không có nguồn dạng tệp này')
      if (!mayUpload(user, cfg, units)) throw new HttpError(403, 'Chỉ người phụ trách nguồn, trưởng phòng sở hữu hoặc quản trị hệ thống được tải bản mới')
    } else {
      const unit = units.find((u) => u.ma_dv === body?.don_vi)
      if (!unit) throw new HttpError(400, 'Hãy chọn phòng sở hữu dữ liệu')
      if (!isSystemAdmin(user.roles ?? []) && !headOf(user, unit)) throw new HttpError(403, 'Chỉ trưởng phòng sở hữu hoặc quản trị hệ thống được thêm nguồn của phòng')
      const ten = text(body?.ten, 100)
      if (!ten || ten.length > 100) throw new HttpError(400, 'Tên nguồn phải có, tối đa 100 ký tự')
      cfg = { slug: slugOf(ten), ten, phong_ban: unit.ten, don_vi: unit.ma_dv, phu_trach: user.username, kieu: 'tep', url: null }
      if ((await gw(svc, `/data/nguon_ngoai?slug=eq.${enc(cfg.slug)}&select=slug`) as unknown[]).length) throw new HttpError(409, `Đã có nguồn tên "${ten}"; hãy đặt tên khác`)
    }
    const p = await previewOf(svc, { slug: body?.slug ? cfg.slug : null, csv })
    if (p.problems.length) {
      throw new HttpError(400, `Tệp chưa nhận được: ${motLoi(p.problems)}`)
    }
    const { columns, rows: data } = p.parsed
    const rows = await gw(svc, '/data/rpc/nguon_ngoai_nap', { method: 'POST', body: { p: { slug: cfg.slug, ten: cfg.ten, phong_ban: cfg.phong_ban,
      cot: columns.map((c) => c.name), nhan_cot: columns.map((c) => c.label), dong: data } } }) as number
    if (body?.slug) await patch(svc, cfg.slug, { doc_luc: iso(), so_dong: rows, loi: null, loi_luc: null })
    else await gw(svc, '/data/nguon_ngoai', { method: 'POST', prefer: 'return=minimal', body: { ...cfg, doc_luc: iso(), so_dong: rows, tao_boi: user.username } })
    const [last] = await gw(svc, `/data/nguon_ngoai_ban?slug=eq.${enc(cfg.slug)}&select=so&order=so.desc&limit=1`) as Array<{ so: number }>
    const so = (last?.so ?? 0) + 1
    const diff = p.khacBiet ?? { them: rows, bot: 0, sua: 0 }
    await gw(svc, '/data/nguon_ngoai_ban', { method: 'POST', prefer: 'return=minimal', body: { slug: cfg.slug, so, tai_boi: user.username, so_dong: rows, ...diff } })
    touch()
    return { slug: cfg.slug, view: `ngoai_${cfg.slug}`, rows, so, khacBiet: diff }
  }

  // The file sources a person answers for: the units they head, the ones in their charge; every one for the administrator.
  async function mine(user: NguonUser, units: UnitRow[]): Promise<NguonNgoaiMineItem[]> {
    const svc = await bffToken()
    const admin = isSystemAdmin(user.roles ?? [])
    const heads = units.filter((u) => headOf(user, u)).map((u) => u.ma_dv)
    const [files, regs, versions] = await Promise.all([
      gw(svc, '/data/nguon_ngoai?kieu=eq.tep&select=slug,ten,phong_ban,don_vi,phu_trach,doc_luc,so_dong&order=ten') as Promise<Array<NguonNgoaiDbRow & { don_vi: string; phu_trach: string | null }>>,
      gw(svc, '/data/ekg_nguon?view=like.ngoai_*&select=view,trang_thai') as Promise<Array<{ view: string; trang_thai: string }>>,
      gw(svc, '/data/nguon_ngoai_ban?select=slug,so,tai_boi,tai_luc,so_dong,them,bot,sua&order=so.desc') as Promise<NguonNgoaiVersionRow[]>,
    ])
    const state = new Map(regs.map((r) => [r.view, r.trang_thai]))
    return files.filter((f) => admin || heads.includes(f.don_vi) || f.phu_trach === user.username).map((f) => {
      const banGanDay = versions.filter((v) => v.slug === f.slug).slice(0, 5)
      return { slug: f.slug, view: `ngoai_${f.slug}`, ten: f.ten, phongBan: f.phong_ban, donVi: f.don_vi, phuTrach: f.phu_trach,
        docLuc: f.doc_luc, soDong: f.so_dong, dangKy: state.get(`ngoai_${f.slug}`) ?? 'chua-dang-ky',
        laTruong: admin || heads.includes(f.don_vi), xemDuoc: mayRead(user, f, banGanDay[0], units), banGanDay }
    })
  }

  // The rows of the version in use, for whoever may read them back; its columns in the order of the file.
  async function rowsOf(slug: string, user: NguonUser, units: UnitRow[]): Promise<Omit<TepDuLieuResponse, 'nguoiTai' | 'quyTrinh' | 'cotNhanRa'> & { taiBoi: string | null }> {
    const file = (await mine(user, units)).find((f) => f.slug === slug)
    if (!file) throw new HttpError(403, 'Bạn không phụ trách dữ liệu này')
    if (!file.xemDuoc) throw new HttpError(403, 'Chỉ trưởng phòng và người đã tải bản đang dùng xem được các dòng.')
    const svc = await bffToken()
    const [[cat], [reg], rows] = await Promise.all([
      gw(svc, `/data/nguon_du_lieu?view=eq.${enc(file.view)}&select=cot`) as Promise<Array<{ cot: Record<string, CatalogColumnDef> }>>,
      gw(svc, `/data/ekg_nguon?view=eq.${enc(file.view)}&select=thuc_the,khoa,khai_niem`) as Promise<Array<{ thuc_the: string; khoa: string; khai_niem: Record<string, string> }>>,
      gw(svc, `/data/${file.view}?limit=${LIMITS.rows}`) as Promise<Array<Record<string, unknown>>>,
    ])
    const columns = columnsOf(cat?.cot)
    return { ten: file.ten, phongBan: file.phongBan, docLuc: file.docLuc, dangKy: file.dangKy, columns, rows: rows.map((r) => columns.map((c) => String(r[c.name] ?? ''))),
      entry: reg ?? null, laTruong: headOf(user, units.find((u) => u.ma_dv === file.donVi)), taiBoi: file.banGanDay[0]?.tai_boi ?? null }
  }

  // The head (or the administrator) names who uploads new versions: someone of the owning unit.
  async function setOwner(slug: unknown, username: unknown, user: NguonUser, units: UnitRow[]): Promise<SetPhuTrachResponse> {
    const svc = await bffToken()
    const [cfg] = await gw(svc, `/data/nguon_ngoai?slug=eq.${enc(String(slug))}&kieu=eq.tep&select=slug,don_vi`) as Array<{ slug: string; don_vi: string }>
    if (!cfg) throw new HttpError(404, 'Không có nguồn dạng tệp này')
    if (!isSystemAdmin(user.roles ?? []) && !headOf(user, units.find((u) => u.ma_dv === cfg.don_vi))) throw new HttpError(403, 'Chỉ trưởng phòng sở hữu được giao người phụ trách')
    const [staff] = await gw(svc, `/data/ns_can_bo?ma_cb=eq.${enc(String(username ?? ''))}&don_vi=eq.${enc(cfg.don_vi)}&select=ma_cb`) as Array<{ ma_cb: string }>
    if (!staff) throw new HttpError(400, 'Người phụ trách phải là nhân viên của phòng sở hữu')
    await patch(svc, cfg.slug, { phu_trach: staff.ma_cb })
    return { slug: cfg.slug, phuTrach: staff.ma_cb }
  }

  // The header of the current version, for "Tải tệp mẫu".
  async function template(slug: string): Promise<string> {
    const svc = await bffToken()
    const [cat] = await gw(svc, `/data/nguon_du_lieu?view=eq.${enc(`ngoai_${slug}`)}&select=cot`) as Array<{ cot: Record<string, CatalogColumnDef> }>
    if (!cat) throw new HttpError(404, 'Không có nguồn này')
    return `${columnsOf(cat.cot).map((c) => (/[",;\n]/.test(c.label) ? `"${c.label.replace(/"/g, '""')}"` : c.label)).join(',')}\r\n`
  }

  return { add, refresh, refreshAll, list, start, preview, upload, mine, rowsOf, setOwner, template }
}

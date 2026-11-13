// SPDX-License-Identifier: Apache-2.0
// The AI settings saved on the system screen (api.cau_hinh_ai). The Anthropic key is stored AES-256-GCM encrypted and
// never leaves this file in clear: not in a response, a log line or an error message; only its last 4 characters show.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { HttpError } from '../errors.js'
import { applyAiSettings, activeKey } from './llm.js'

export const CHE_DO = ['local', 'fallback', 'external']
export const EFFORTS = ['low', 'medium', 'high']
export const MODELS = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5']
const MODEL_RE = /^claude-[0-9a-z.-]{1,60}$/
const KEY_RE = /^[\x21-\x7e]{20,300}$/ // printable ASCII, no space: it goes into an HTTP header
const ROW = '/data/cau_hinh_ai?select=*&limit=1'
const AAD = Buffer.from('cau_hinh_ai:v1')
const SILENT = { warn() {} } // the warning about an unreadable key is given once, at startup (refreshAi)
const NEED_KEY = 'Cần khóa API của Anthropic để dùng AI ngoài'

// --- encryption ---
const secretOf = (env) => env.AI_CONFIG_SECRET || env.BFF_CLIENT_SECRET || ''
const encKey = (env) => Buffer.from(hkdfSync('sha256', secretOf(env), 'placetflow-ai-config-v1', 'placetflow/ai-key', 32))

export function encryptKey(plain, env = process.env) {
  if (!secretOf(env)) throw new HttpError(400, 'Chưa có AI_CONFIG_SECRET hoặc BFF_CLIENT_SECRET để mã hóa khóa')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encKey(env), iv, { authTagLength: 16 })
  cipher.setAAD(AAD)
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ct.toString('base64')].join(':')
}

// null when there is none or it cannot be read (the secret changed): a warning, never a crash and never the key.
export function decryptKey(blob, env = process.env, log = console) {
  if (!blob) return null
  try {
    const [v, iv, tag, ct] = blob.split(':')
    if (v !== 'v1') throw new Error('format')
    const d = createDecipheriv('aes-256-gcm', encKey(env), Buffer.from(iv, 'base64'), { authTagLength: 16 })
    d.setAAD(AAD)
    d.setAuthTag(Buffer.from(tag, 'base64'))
    return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8')
  } catch {
    log.warn('AI key saved on the screen cannot be decrypted (did the secret change?): treated as no key')
    return null
  }
}

// --- the stored row -> what the runtime uses and what the screen sees ---
const read = async (gw, svc) => (await gw(svc, ROW))?.[0] ?? null

export function settingsFrom(row, env = process.env, log = console) {
  if (!row) return null
  return { cheDo: row.che_do, claudeModel: row.claude_model || MODELS[0], claudeEffort: row.claude_effort || 'low', apiKey: decryptKey(row.khoa_ma_hoa, env, log) }
}

export function viewOf(row, env = process.env, log = SILENT) {
  const s = settingsFrom(row, env, log)
  const stored = Boolean(s?.apiKey)
  const envKey = String(env.ANTHROPIC_API_KEY ?? '').trim()
  return {
    cheDo: s?.cheDo ?? 'local', claudeModel: s?.claudeModel ?? env.ANTHROPIC_MODEL ?? MODELS[0], claudeEffort: s?.claudeEffort ?? env.ANTHROPIC_EFFORT ?? 'low',
    khoaHong: Boolean(row?.khoa_ma_hoa) && !stored,
    coKhoa: stored || Boolean(envKey),
    khoaDuoi: stored ? row.khoa_duoi : envKey ? envKey.slice(-4) : null,
    nguonKhoa: stored ? 'giao-dien' : envKey ? 'env' : null,
    ollamaModel: env.LLM_MODEL ?? 'qwen3:4b-instruct',
    daLuu: Boolean(row), capNhatLuc: row?.cap_nhat_luc ?? null, capNhatBoi: row?.cap_nhat_boi ?? null,
    models: MODELS, efforts: EFFORTS,
  }
}

// At startup and after every save. A database failure leaves the .env values in force.
export async function refreshAi(gw, svc, { env = process.env, log = console } = {}) {
  try {
    applyAiSettings(settingsFrom(await read(gw, svc), env, log))
  } catch (err) {
    log.warn({ err: err.message }, 'AI settings unavailable: using .env')
  }
}

export const getAi = async (gw, svc, env = process.env, log = SILENT) => viewOf(await read(gw, svc), env, log)

export function validateAi(body) {
  const b = body && typeof body === 'object' ? body : {}
  const bad = (m) => { throw new HttpError(400, m) }
  if (!CHE_DO.includes(b.cheDo)) bad('Chế độ AI không hợp lệ')
  const claudeModel = b.claudeModel ?? MODELS[0]
  if (typeof claudeModel !== 'string' || !MODEL_RE.test(claudeModel)) bad('Model Claude không hợp lệ')
  const claudeEffort = b.claudeEffort ?? 'low'
  if (!EFFORTS.includes(claudeEffort)) bad('Mức effort không hợp lệ')
  let khoa = null
  if (b.khoaApi != null && b.khoaApi !== '') {
    khoa = typeof b.khoaApi === 'string' ? b.khoaApi.trim() : ''
    if (!KEY_RE.test(khoa)) bad('Khóa API không hợp lệ')
  }
  if (b.xoaKhoa != null && b.xoaKhoa !== true) bad('xoaKhoa chỉ nhận true')
  if (b.xoaKhoa && khoa) bad('Không vừa gửi khóa mới vừa xóa khóa')
  return { cheDo: b.cheDo, claudeModel, claudeEffort, khoaApi: khoa, xoaKhoa: b.xoaKhoa === true }
}

export async function saveAi(gw, svc, body, { user, env = process.env, log = SILENT }) {
  const v = validateAi(body)
  const row = await read(gw, svc)
  const stored = v.xoaKhoa ? null : decryptKey(row?.khoa_ma_hoa, env, log)
  const hasKey = Boolean(v.khoaApi || stored || String(env.ANTHROPIC_API_KEY ?? '').trim())
  if (v.cheDo !== 'local' && !hasKey) throw new HttpError(400, NEED_KEY)
  const keep = !v.khoaApi && !v.xoaKhoa && stored
  const fields = v.khoaApi ? { khoa_ma_hoa: encryptKey(v.khoaApi, env), khoa_duoi: v.khoaApi.slice(-4) }
    : keep ? { khoa_ma_hoa: row.khoa_ma_hoa, khoa_duoi: row.khoa_duoi } : { khoa_ma_hoa: null, khoa_duoi: null }
  const [saved] = await gw(svc, '/data/cau_hinh_ai?on_conflict=id', {
    method: 'POST', prefer: 'resolution=merge-duplicates,return=representation',
    body: { id: true, che_do: v.cheDo, claude_model: v.claudeModel, claude_effort: v.claudeEffort, ...fields, cap_nhat_luc: new Date().toISOString(), cap_nhat_boi: user.username },
  })
  applyAiSettings(settingsFrom(saved, env, log))
  return viewOf(saved, env, log)
}

// One short call to Claude with the key sent along or the one in force. The note is fixed text: nothing of the error shows.
const NOTES = [[[401], 'Khóa không hợp lệ'], [[403, 404], 'Khóa không có quyền dùng model này'], [[429, 529], 'Anthropic đang quá tải, thử lại sau']]
export async function thuAi(body, { env = process.env, makeClient = (apiKey) => new Anthropic({ apiKey, timeout: 20_000, maxRetries: 0 }) } = {}) {
  const b = body && typeof body === 'object' ? body : {}
  let khoa = null
  if (b.khoaApi != null && b.khoaApi !== '') {
    khoa = typeof b.khoaApi === 'string' ? b.khoaApi.trim() : ''
    if (!KEY_RE.test(khoa)) throw new HttpError(400, 'Khóa API không hợp lệ')
  }
  const model = b.claudeModel ?? MODELS[0]
  if (typeof model !== 'string' || !MODEL_RE.test(model)) throw new HttpError(400, 'Model Claude không hợp lệ')
  const apiKey = khoa || activeKey(env)
  if (!apiKey) throw new HttpError(400, NEED_KEY)
  try {
    await makeClient(apiKey).messages.create({ model, max_tokens: 16, messages: [{ role: 'user', content: 'Trả lời một chữ: ok' }] })
    return { ok: true, note: 'Gọi thử thành công' }
  } catch (err) {
    return { ok: false, note: NOTES.find(([codes]) => codes.includes(err?.status))?.[1] ?? 'Không kết nối được Anthropic' }
  }
}

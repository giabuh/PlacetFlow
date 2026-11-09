// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBotInput, checkBotAccess, createChatBot } from '../chat-bot.js'

test('parseBotInput recognizes /slash commands and @dxos natural language questions with Vietnamese amounts and units', () => {
  const s1 = parseBotInput('/han-muc 45tr mua thiết bị')
  assert.equal(s1.triggerType, 'slash')
  assert.equal(s1.intent, 'han_muc')
  assert.equal(s1.amount, 45_000_000)

  const s2 = parseBotInput('/ngan-sach kho')
  assert.equal(s2.triggerType, 'slash')
  assert.equal(s2.intent, 'ngan_sach')
  assert.equal(s2.targetUnit, 'kho')

  const m1 = parseBotInput('@dxos mua phần mềm 80 triệu cần ai duyệt và giấy tờ gì?')
  assert.equal(m1.triggerType, 'mention')
  assert.equal(m1.intent, 'han_muc')
  assert.equal(m1.amount, 80_000_000)

  const m2 = parseBotInput('@dxos ngân sách phòng marketing năm nay còn bao nhiêu?')
  assert.equal(m2.triggerType, 'mention')
  assert.equal(m2.intent, 'ngan_sach')
  assert.equal(m2.targetUnit, 'mkt')
})

test('checkBotAccess enforces 3-tier department and role RBAC matrix', () => {
  const staffMkt = { username: 'nv.mkt', hoTen: 'Vũ Đức Long', maDv: 'mkt', tenDonVi: 'Phòng Marketing', chucVu: 'Nhân viên', tier: 'nhan-vien' }
  const headMkt = { username: 'tp.mkt', hoTen: 'Hoàng Thu Hà', maDv: 'mkt', tenDonVi: 'Phòng Marketing', chucVu: 'Trưởng phòng', tier: 'truong-phong' }
  const director = { username: 'giamdoc', hoTen: 'Đỗ Minh Quân', maDv: 'bgd', tenDonVi: 'Ban Giám đốc', chucVu: 'Giám đốc', tier: 'ban-giam-doc' }

  // 1. Staff can ask rules/thresholds/vendors/own requests, but CANNOT ask budget or company-wide bottlenecks
  assert.equal(checkBotAccess(staffMkt, parseBotInput('/han-muc 25tr')).status, 'allowed')
  assert.equal(checkBotAccess(staffMkt, parseBotInput('/quy-che mua sắm')).status, 'allowed')
  assert.equal(checkBotAccess(staffMkt, parseBotInput('/ngan-sach')).status, 'denied_role')
  assert.equal(checkBotAccess(staffMkt, parseBotInput('/viec-cho')).status, 'denied_role')
  assert.equal(checkBotAccess(staffMkt, parseBotInput('/toan-canh')).status, 'denied_role')

  // 2. Department Head can ask their OWN department's budget & pending tasks, but CANNOT ask another department's budget
  assert.equal(checkBotAccess(headMkt, parseBotInput('/ngan-sach')).status, 'allowed')
  assert.equal(checkBotAccess(headMkt, parseBotInput('/ngan-sach mkt')).status, 'allowed')
  assert.equal(checkBotAccess(headMkt, parseBotInput('/ngan-sach kho')).status, 'denied_unit')
  assert.equal(checkBotAccess(headMkt, parseBotInput('/toan-canh')).status, 'denied_role')

  // 3. Board of Directors can ask any department's budget and company-wide overview
  assert.equal(checkBotAccess(director, parseBotInput('/ngan-sach kho')).status, 'allowed')
  assert.equal(checkBotAccess(director, parseBotInput('/toan-canh')).status, 'allowed')
})

test('createChatBot answers via Tier 1 (Rule/EKG), hits Tier 2 (Department Cache) on repeat, and logs allowed + denied queries', async () => {
  const logs = []
  const gw = async (_token, path, opts = {}) => {
    if (path.startsWith('/data/chat_bot_logs') && opts.method === 'POST') {
      const row = { id: logs.length + 1, created_at: new Date().toISOString(), ...opts.body }
      logs.unshift(row)
      return [row]
    }
    if (path.startsWith('/data/chat_bot_logs')) return logs
    return []
  }
  const bot = createChatBot({ gw, bffToken: async () => 'svc' })

  // 1. Allowed threshold question by Marketing staff -> Tier 1 rule_dmn
  const res1 = await bot.ask({ username: 'nv.mkt', question: '@dxos mua thiết bị 45 triệu cần ai duyệt?', channel: 'phong-marketing' })
  assert.equal(res1.log.access_status, 'allowed')
  assert.equal(res1.log.engine, 'rule_dmn')
  assert.equal(res1.log.ma_dv, 'mkt')
  assert.match(res1.log.answer, /45\.000\.000/)

  // 2. Same question from another person in Marketing within 60s -> Tier 2 cache hit!
  const res2 = await bot.ask({ username: 'nv.mkt', question: '@dxos mua thiết bị 45 triệu cần ai duyệt?', channel: 'phong-marketing' })
  assert.equal(res2.log.engine, 'cache')
  assert.equal(res2.log.access_status, 'allowed')

  // 3. Denied cross-department budget query by Marketing Head -> denied_unit logged
  const res3 = await bot.ask({ username: 'tp.mkt', question: '/ngan-sach kho', channel: 'tp-mkt' })
  assert.equal(res3.log.access_status, 'denied_unit')
  assert.match(res3.log.answer, /Phòng Marketing/)
  assert.equal(logs.length, 3)
})

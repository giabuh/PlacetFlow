// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTroLy, TEXT } from '../tro-ly.ts'
import { createQueue } from '../hang-doi.ts'
import { HttpError } from '../../errors.ts'
import type { HoiDapService, NhatKyWriteRow, QueueLimits } from '../types.ts'

const USER = { username: 'nv.mkt', name: 'Vũ Đức Long', roles: ['nhan-vien'], token: 'tok' }

function harness({ ask, limits }: { ask?: HoiDapService<typeof USER>['ask']; limits?: QueueLimits } = {}) {
  const rows: NhatKyWriteRow[] = []
  const asked: Array<[string, string]> = []
  let t = 1000
  const hoiDap: HoiDapService<typeof USER> = { ask: ask ?? (async (user, q) => { asked.push([user.token, q]); t += 40
    return { answer: { text: 'Còn 5 đ', by: 'ai' }, citations: [{ key: 'Budget:mkt' }], steps: [], search: null } }) }
  const troLy = createTroLy({ hoiDap, queue: createQueue({ limits: limits ?? { running: 2, waiting: 2, perMinute: 5 }, now: () => t }),
    nhatKy: { ghi: async (r) => { rows.push(r) } }, now: () => t })
  return { troLy, rows, asked }
}

test('a free question goes to Hỏi đáp with the asker token and is logged with its time', async () => {
  const { troLy, rows, asked } = harness()
  const out = await troLy.hoi({ user: USER, text: '@placetflow ngân sách còn bao nhiêu?', kenh: 'kenh', kenhTen: 'tp-mkt' })
  assert.deepEqual(asked, [['tok', 'ngân sách còn bao nhiêu?']])
  assert.equal(out.answer.text, 'Còn 5 đ')
  assert.equal(out.cach, 'ai')
  assert.equal(out.rieng, true)
  assert.deepEqual(rows, [{ username: 'nv.mkt', ho_ten: 'Vũ Đức Long', roles: ['nhan-vien'], kenh: 'kenh', kenh_ten: 'tp-mkt', lenh: null,
    cau_hoi: '@placetflow ngân sách còn bao nhiêu?', cach: 'ai', ket_qua: 'tra-loi', tra_loi: 'Còn 5 đ', so_can_cu: 1, ms: 40 }])
})

test('/hoi asks the same way; /tro-giup answers at once without the AI and is not private', async () => {
  const { troLy, rows, asked } = harness()
  await troLy.hoi({ user: USER, text: '/hoi việc của tôi', kenh: 'lenh' })
  assert.deepEqual(asked, [['tok', 'việc của tôi']])
  const help = await troLy.hoi({ user: USER, text: '/tro-giup', kenh: 'lenh' })
  assert.equal(asked.length, 1)
  assert.equal(help.answer.by, 'mau')
  assert.equal(help.cach, 'luat')
  assert.equal(help.rieng, false)
  assert.match(help.answer.text, /\/hoi/)
  assert.deepEqual(rows.map((r) => [r.lenh, r.cach, r.ket_qua]), [['hoi', 'ai', 'tra-loi'], ['tro-giup', 'luat', 'tra-loi']])
})

test('a fixed answer and an answer with no source are told apart in the log', async () => {
  const { troLy, rows } = harness({ ask: async () => ({ answer: { text: 'Không tìm thấy', by: 'mau' }, citations: [], steps: [], search: null }) })
  const out = await troLy.hoi({ user: USER, text: 'giá vàng hôm nay', kenh: 'web' })
  assert.equal(out.cach, 'dung-san')
  assert.deepEqual([rows[0].cach, rows[0].ket_qua, rows[0].so_can_cu], ['dung-san', 'khong-du', 0])
})

test('too short or too long: 400, nothing asked or logged', async () => {
  const { troLy, rows, asked } = harness()
  for (const text of ['ab', '/hoi', '@placetflow', 'x'.repeat(501)]) {
    await assert.rejects(troLy.hoi({ user: USER, text, kenh: 'web' }), (e: unknown) => e instanceof HttpError && e.status === 400 && e.message === TEXT.ngan)
  }
  assert.deepEqual([rows.length, asked.length], [0, 0])
})

test('too fast: 429 with the wait; full: 503; both logged without an answer', async () => {
  const slow = harness({ limits: { running: 9, waiting: 9, perMinute: 1 } })
  await slow.troLy.hoi({ user: USER, text: 'câu một', kenh: 'web' })
  await assert.rejects(slow.troLy.hoi({ user: USER, text: 'câu hai', kenh: 'web' }), (e: unknown) => (e as HttpError).status === 429 && (e as HttpError).message === TEXT.gioiHan(60))
  assert.deepEqual(slow.rows.map((r) => r.ket_qua), ['tra-loi', 'gioi-han'])
  // Rules still answer.
  assert.equal((await slow.troLy.hoi({ user: USER, text: '/tro-giup', kenh: 'lenh' })).cach, 'luat')

  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  const full = harness({ limits: { running: 1, waiting: 0, perMinute: 9 }, ask: async () => { await held; return { answer: { text: 'a', by: 'ai' }, citations: [], steps: [], search: null } } })
  const first = full.troLy.hoi({ user: USER, text: 'câu một', kenh: 'web' })
  await assert.rejects(full.troLy.hoi({ user: { ...USER, username: 'b' }, text: 'câu hai', kenh: 'web' }), (e: unknown) => (e as HttpError).status === 503 && (e as HttpError).message === TEXT.ban)
  release(); await first
  assert.deepEqual(full.rows.map((r) => [r.username, r.ket_qua, r.tra_loi]), [['b', 'ban', ''], ['nv.mkt', 'khong-du', 'a']])
})

test('a graph failure is logged as an error and reaches the person as the graph-down 502', async () => {
  const { troLy, rows } = harness({ ask: async () => { throw Object.assign(new Error('boom'), { detail: 'POST /data/rpc -> 500' }) } })
  await assert.rejects(troLy.hoi({ user: USER, text: 'ngân sách', kenh: 'web' }), (e: unknown) => e instanceof HttpError && e.status === 502)
  assert.deepEqual(rows.map((r) => r.ket_qua), ['loi'])
})

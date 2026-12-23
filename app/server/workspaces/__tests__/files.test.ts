// SPDX-License-Identifier: Apache-2.0
// The file of a case, opened from its application: exactly for who reads that field of that case. Every other answer is the one an
// unknown case gets, and nothing is read from storage before the right is known.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import { V1, V2, engine, xmlOf, type Person, type Shape } from './engine.ts'

const key = (n: number, name: string) => `0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2${n}/${name}`
const QUOTE = key(1, 'báo-giá.pdf'), FRONT = key(2, 'anh.jpg'), BACK = key(3, 'anh.png'), SIGN = key(4, 'ky-tay.png'), PAGE = key(5, 'trang.html'), LOST = key(6, 'mat.pdf')
const TYPES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', html: 'text/html' }
const OWNER = 'nguoi.tai.len'
const base = '/api/workspaces/cap-thiet-bi/records/'

const field = (id: string, name: string) => `<flowable:formProperty id="${id}" name="${name}" type="string"/>`
// Photos and a signature in the first form too, so that every role meets them. secret: a photo that is personal data.
const FULL: Shape = { ...V1, start: [...V1.start, field('photo', 'Ảnh hiện trường'), field('sign', 'Chữ ký'), field('secret', 'Ảnh giấy tờ')] }
const quoted = (o: object) => JSON.stringify(o).replaceAll('"', '&quot;').slice(1, -1)
const full = (rules: object = V1.rules) => xmlOf({ ...FULL, rules }).replace(quoted({ photo: 'photo' }), quoted({ photo: 'photo', sign: 'signature', secret: 'photo' }))
  .replace(quoted({ idCard: { mode: 'mask' } }), quoted({ idCard: { mode: 'mask' }, secret: { mode: 'mask' } }))
const HELD = { attachment: QUOTE, photo: JSON.stringify([FRONT, BACK]), sign: SIGN, secret: JSON.stringify([FRONT]) }

async function fixture(t: TestContext, { rules, vars = HELD }: { rules?: object; vars?: Record<string, unknown> } = {}) {
  const reads: string[] = []
  const { app, state } = await engine(t, { deps: { getFile: async (path: string) => {
    reads.push(path)
    const at = path.split('/').map(decodeURIComponent).join('/')
    if (at === LOST) throw new HttpError(404, 'Không tìm thấy tệp')
    return new Response('byte ' + at, { headers: { 'content-type': TYPES[at.split('.').pop()!]!, 'x-amz-meta-owner': OWNER } })
  } } })
  state.xml['cap-thiet-bi:1:a'] = full(rules)
  for (const c of state.cases) Object.assign(c.vars, vars)
  const open = async (person: Person, path: string) => {
    state.as = person
    const res = await app.inject({ method: 'GET', url: path, headers: { authorization: 'Bearer x' } })
    return { status: res.statusCode, body: res.body, headers: res.headers }
  }
  return { app, state, reads, open }
}
type Open = Awaited<ReturnType<typeof fixture>>['open']
// Which of the people get this file. Whoever does not gets the answer of a case that does not exist, byte for byte.
async function whoOpens(open: Open, path: string): Promise<string> {
  const got: Person[] = []
  for (const person of ['khach', 'an', 'binh', 'dung', 'kho.moi', 'sep', 'kho.cu', 'sep.cu', 'quan.ly', 'quan.tri.khac'] as const) {
    const [answer, unknown] = [await open(person, base + path), await open(person, base + 'khong-co/files/attachment')]
    if (answer.status === 200) { got.push(person); continue }
    assert.deepEqual([answer.status, answer.body, answer.headers['content-type']], [404, unknown.body, unknown.headers['content-type']], person + ' ' + path)
  }
  return got.join(' ')
}

test('a file opens for exactly who reads its field on that case', async (t) => {
  const { open, state } = await fixture(t)
  // c1: sent by an, at a check step whose rule names neither the file nor the photos. c2: sent by binh, checked by kho.cu under the same
  // rule, waiting for the approver, who has no rule. c3: ended, sent by an, approved by sep.cu.
  for (const f of ['attachment', 'photo', 'photo/1', 'sign']) {
    assert.equal(await whoOpens(open, 'c1/files/' + f), 'an quan.ly', f)
    assert.equal(await whoOpens(open, 'c2/files/' + f), 'binh sep quan.ly', f)
    assert.equal(await whoOpens(open, 'c3/files/' + f), 'an sep.cu quan.ly', f)
  }
  // Personal data: never the manager.
  assert.equal(await whoOpens(open, 'c1/files/secret'), 'an')
  assert.equal(await whoOpens(open, 'c2/files/secret'), 'binh sep')
  // A rule that names the field gives it to who holds the step, and to who completed it.
  state.xml['cap-thiet-bi:1:b2'] = full({ check: { read: ['title', 'attachment'], write: ['counted'] } })
  for (const c of state.cases) if (['c1', 'c2'].includes(c.id)) c.def = 'cap-thiet-bi:1:b2'
  assert.equal(await whoOpens(open, 'c1/files/attachment'), 'an kho.moi quan.ly')
  assert.equal(await whoOpens(open, 'c2/files/attachment'), 'binh sep kho.cu quan.ly')
  assert.equal(await whoOpens(open, 'c2/files/photo'), 'binh sep quan.ly')
})

test('the case answers with its own definition, not with the newest one', async (t) => {
  const { open } = await fixture(t)
  // c4 runs on the second version, whose form has no file: what its variables hold is not a field of it.
  assert.ok(!V2.start.some((f) => f.includes('attachment')))
  assert.equal(await whoOpens(open, 'c4/files/attachment'), '')
  assert.equal(await whoOpens(open, 'c1/files/attachment'), 'an quan.ly')
})

test('nothing else is a file, and nothing is read from storage for it', async (t) => {
  const { open, reads, state } = await fixture(t)
  // A text field that holds what looks like a key, variables of the platform, a figure, unknown names, places outside the list.
  Object.assign(state.cases[0]!.vars, { item: QUOTE, bin: QUOTE, counted: 4 })
  for (const path of ['c1/files/item', 'c1/files/title', 'c1/files/price', 'c1/files/bin', 'c1/files/initiator', 'c1/files/giaoDien', 'c1/files/__proto__', 'c1/files/constructor', 'c1/files/khong-co',
    'c1/files/' + encodeURIComponent(QUOTE), 'c1/files/photo/2', 'c1/files/photo/-1', 'c1/files/photo/01', 'c1/files/photo/length', 'c1/files/photo/1e0', 'c1/files/photo/999999999999999999999', 'c1/files/attachment/1', 'c1/files/sign/1',
    'c9/files/attachment', 'c1%2F..%2Fc2/files/attachment'])
    assert.equal(await whoOpens(open, path), '', path)
  // Another application's address does not open this case either.
  const other = await open('an', '/api/workspaces/khac/records/c1/files/attachment')
  assert.equal(other.status, 404)
  assert.deepEqual(reads, [])
})

test('a value that is not a stored upload reads as nothing', async (t) => {
  for (const vars of [{ attachment: 'documents/van-ban.pdf' }, { attachment: '../' + QUOTE }, { attachment: '' }, { attachment: null }, { attachment: 7 }, { photo: FRONT, attachment: null }, { photo: '[', attachment: null },
    { photo: '{"0":"' + FRONT + '"}', attachment: null }, { photo: JSON.stringify([['documents/van-ban.pdf']]), attachment: null }, { photo: JSON.stringify(['documents/van-ban.pdf']), attachment: null }]) {
    const { open, reads } = await fixture(t, { vars })
    for (const f of ['attachment', 'photo', 'photo/0']) assert.equal(await whoOpens(open, 'c1/files/' + f), '', JSON.stringify(vars))
    assert.deepEqual(reads, [])
  }
  // Gone from storage: the same answer, though this person may read the field.
  const { open } = await fixture(t, { vars: { attachment: LOST } })
  assert.equal(await whoOpens(open, 'c1/files/attachment'), '')
})

test('the bytes and headers are those of GET /api/files, and no page runs in the browser', async (t) => {
  const { open, state } = await fixture(t)
  const plain = async (at: string) => { state.as = OWNER as Person; return open(OWNER as Person, '/api/files/' + at.split('/').map(encodeURIComponent).join('/')) }
  const of = (r: Awaited<ReturnType<Open>>) => [r.status, r.body, ...['content-type', 'content-disposition', 'x-content-type-options', 'cache-control', 'content-length'].map((h) => r.headers[h])]
  for (const [path, at] of [['c1/files/attachment', QUOTE], ['c1/files/photo', FRONT], ['c1/files/photo/0', FRONT], ['c1/files/photo/1', BACK], ['c1/files/sign', SIGN]] as const)
    assert.deepEqual(of(await open('an', base + path)), of(await plain(at)), path)
  const quote = await open('an', base + 'c1/files/attachment')
  assert.deepEqual([quote.headers['content-type'], quote.headers['content-disposition'], quote.headers['x-content-type-options'], quote.headers['cache-control']],
    ['application/pdf', "inline; filename*=UTF-8''" + encodeURIComponent('báo-giá.pdf'), 'nosniff', 'no-store'])
  assert.doesNotMatch(JSON.stringify(quote.headers), /0b6f3c1e/)
  state.cases[0]!.vars.attachment = PAGE
  for (const page of [await open('an', base + 'c1/files/attachment'), await plain(PAGE)])
    assert.deepEqual([page.status, page.headers['content-type'], page.headers['content-disposition']], [200, 'application/octet-stream', "attachment; filename*=UTF-8''trang.html"])
})

test('storage that is down is an outage, not a missing case', async (t) => {
  const { app, state } = await engine(t, { deps: { getFile: async () => { throw new Error('S3 get: HTTP 500') } } })
  state.as = 'an'
  assert.equal((await app.inject({ method: 'GET', url: base + 'c1/files/attachment', headers: { authorization: 'Bearer x' } })).statusCode, 500)
})

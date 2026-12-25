// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verify } from '../../../../dev/fixtures.ts'
import { codeProblem, paperPath } from '../paper-code.ts'
import { compared, factsOf, ledgerNotes, loadProblem, stateOf, type VerifyDoc } from '../paper-check.ts'

const ID = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
const MOC = `128.3f9a1c2e${'0'.repeat(24)}`
const doc = (status: string, over: Partial<VerifyDoc> = {}, opts = {}): VerifyDoc => ({ ...verify(status, opts), ...over }) as VerifyDoc

test('a paper is found by its code or its address, however it was copied', () => {
  for (const input of [ID, `  ${ID.toUpperCase()} `, ID.replaceAll('-', ''), `Mã văn bản: ${ID}`, `http://localhost:9080/v/${ID}`, `${ID.slice(0, 20)}\n${ID.slice(20)}`]) assert.equal(paperPath(input), `/v/${ID}`, input)
  assert.equal(paperPath(`http://x/v/${ID}?moc=${MOC}&fbclid=1`), `/v/${ID}?moc=${MOC}`, 'the anchor of the paper is kept')
  for (const input of [ID.replaceAll('1', 'l'), ID.replaceAll('1', 'I'), ID.replaceAll('0', 'O'), `http://localhost:9080/v/${ID.replace('1', 'l')}`]) assert.equal(paperPath(input), `/v/${ID}`, input)
  for (const input of ['', 'hello', 'http://x/v/not-an-id', 'a'.repeat(64)]) assert.equal(paperPath(input), null, input)
})

test('a code that cannot be used says which one can, also for the short code staff see', () => {
  assert.match(codeProblem(' '), /^Hãy nhập mã/)
  for (const short of ['VB-2026-3F9A', 'VB-2026-1B4E28BA', '2026-1b4e28ba', '1B4E28BA', 'vb 2026 1b4e28ba']) {
    assert.equal(paperPath(short), null, 'a short code opens no paper')
    assert.match(codeProblem(short), /mã rút gọn.*“Mã văn bản” dài 36 ký tự/, short)
  }
  assert.match(codeProblem('123'), /Chưa nhận ra.*1b4e28ba-/)
  assert.match(codeProblem(ID.replace('2fa1', '2fg1')), /không có “g” \(ở chỗ “-2fg1-1”\)/)
  assert.match(codeProblem('http://x/v/' + ID.replace('2fa1', '2fg1')), /không có “g”/)
  assert.match(codeProblem(ID.replace('2fa1', '2f1')), /Nhóm thứ 2 của mã, “2f1”, phải có 4 ký tự/)
  assert.match(codeProblem(ID.replaceAll('-', '').slice(2)), /thiếu 2 ký tự/)
})

test('every state says in a sentence what to do, and no sentence accuses anybody', () => {
  const states = ['hop-le', 'het-han', 'da-thu-hoi', 'khong-ton-tai', 'khong-xac-minh'].map((s) => stateOf(doc(s), MOC))
  assert.deepEqual(states.map((s) => s.title), ['Còn hiệu lực', 'Hết hạn', 'Đã thu hồi', 'Không tìm thấy', 'Chưa xác minh được'])
  assert.match(states[0].text, /^Trường Đại học Mẫu đã cấp.*so từng dòng.*tờ giấy bạn đang cầm/)
  assert.match(states[1].text, /hết hạn từ \d\d\/\d\d\/\d{4}\. Hãy yêu cầu bản mới/)
  assert.match(states[2].text, /thu hồi văn bản này ngày \d\d\/.*Đừng dùng/)
  assert.match(states[3].text, /so lại mã.*hỏi đơn vị/)
  assert.match(states[4].text, /gọi cho đơn vị cấp/)
  for (const s of [...states, compared('0', doc('hop-le'))]) assert.doesNotMatch(s.text, /giả|bị sửa|bị thay đổi|hash|SHA/i)
  assert.match(stateOf(doc('da-thu-hoi', { replaced_by: ID }), null).text, /dùng bản thay thế/)
})

test('an address copied in part is not a paper that fails', () => {
  assert.equal(stateOf(doc('khong-xac-minh'), '12').title, 'Đường dẫn chưa đủ')
  assert.equal(stateOf(doc('khong-xac-minh'), null).title, 'Đường dẫn chưa đủ')
  assert.equal(stateOf(doc('khong-xac-minh', {}, { khongKhop: ['nho'] }), null).title, 'Chưa xác minh được')
})

test('the facts to compare have the names and the order of the paper', () => {
  const facts = factsOf(doc('hop-le'), ID)
  assert.deepEqual(facts.map((f) => f.label), ['Đơn vị cấp', 'Loại văn bản', 'Họ và tên', 'Mã số sinh viên', 'Ngày cấp', 'Có giá trị đến hết ngày', 'Mã văn bản', 'Mã rút gọn'])
  assert.equal(facts[6].value, ID)
  assert.match(facts[7].value, /^VB-\d{4}-1B4E28BA$/)
  assert.match(facts[7].note!, /trước đây không in/, 'an older paper is not taken for a false one')
  const slip = factsOf(doc('hop-le', { template: 'phieu-phe-duyet', name_short: null, holder_name: 'Bùi Văn Tài' }), ID)
  assert.deepEqual(slip[2], { label: 'Người đề nghị', value: 'Bùi Văn Tài' })
  assert.equal(facts[1].value, 'Giấy xác nhận sinh viên · Vay vốn', 'the template is not said twice')
  assert.match(facts[2].note!, /viết tắt/)
  assert.equal(factsOf(doc('hop-le', {}, { student: false }), ID)[2].value, 'Không có thông tin')
  const revoked = factsOf(doc('da-thu-hoi', { replaced_by: ID, revoke_kind: 'Cấp nhầm' }), 'x')
  assert.deepEqual([revoked[0].label, revoked[0].value, revoked[0].href], ['Bản thay thế', ID, `/v/${ID}`])
  assert.ok(revoked.some((f) => f.label === 'Lý do thu hồi' && f.value === 'Cấp nhầm'))
})

test('a compared file: the issued one, the approved original, or simply another file', () => {
  const d = doc('hop-le', { pdf_sha256: 'aa', source_sha256: 'bb' })
  assert.match(compared('aa', d).text, /bản đã cấp/)
  assert.match(compared('bb', d).text, /tệp gốc/)
  assert.equal(compared('cc', d).tone, 'wait')
  assert.match(compared('cc', d).text, /chọn nhầm tệp/)
})

test('how the ledger answered is told for a paper it knows, and for each mismatch', () => {
  assert.match(ledgerNotes(doc('hop-le', {}, { moc: true, nho: true }), MOC, null).join(' '), /khớp với sổ của đơn vị cấp \(#128\).*lần kiểm tra trước/)
  assert.match(ledgerNotes(doc('hop-le'), null, null)[0], /Quét mã QR/)
  assert.equal(ledgerNotes(doc('khong-xac-minh', {}, { khongKhop: ['moc', 'nho'] }), MOC, { seq: 150, hash: '0', at: '2026-11-05T07:20:00Z' }).length, 2)
  assert.deepEqual(ledgerNotes(doc('khong-ton-tai'), null, null), [])
})

test('a check that failed never shows the words of the browser', () => {
  assert.match(loadProblem(), /kiểm tra mạng/)
  assert.match(loadProblem(429), /một phút/)
  assert.match(loadProblem(502), /Máy chủ/)
})

// SPDX-License-Identifier: Apache-2.0
// What newcomers typed to the assistant, or wanted to know, in the two rounds of phase 14 (the wishes of a requester, a head of unit and an
// administrator), with and without accents and with the slips of fast typing. Each goes the whole way of the web: what the assistant can do,
// an action on the open page, then the guides. It has to end at the guide that answers it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { huongDan, timCuaToi } from '../../ekg/duong-tat.ts'
import { nhanViec } from '../dan-duong.ts'
import { nhanKhaNang } from '../kha-nang.ts'

const SUA = /^Đề nghị đã gửi không sửa ngay.*\n1\. .*\n2\. Bấm Rút lại đề nghị/s
const TU_CHOI = /^Để xem lại các đề nghị của bạn bị từ chối:\n1\. Mở Đề nghị của tôi\n2\. Bấm Từ chối/
const SUA_TU_CHOI = /^Đề nghị bị từ chối thì sửa rồi gửi lại:\n1\. .*\n3\. Bấm Sửa và gửi lại/s
const RUT = /^Để rút lại đề nghị đã gửi:\n1\. /
const TAO = /^Để tạo đề nghị:\n1\. /
const XEM = /^Để xem đề nghị đang ở bước nào:\n1\. /
const BO_SUNG = /^Khi đề nghị bị trả lại để bổ sung:\n1\. /
const KEM = /^Để đính kèm tệp/
const [MINE, REFUSED, CATALOG] = ['#/de-nghi', '#/de-nghi?loc=tu-choi', '#/quy-trinh']

const CAU: Array<[cau: string, tra: RegExp, mo: string]> = [
  ['Cách sửa đề nghị đã gửi?', SUA, MINE],
  ['cach sua de nghi da gui', SUA, MINE],
  ['cách sửa đề ngị đã gửi', SUA, MINE],
  ['Làm sao sửa đơn đã gửi?', SUA, MINE],
  ['sửa đề nghị mua 5 máy thành 6 máy ở đâu', SUA, MINE],
  ['Tôi gửi nhầm số tiền, sửa thế nào?', SUA, MINE],
  ['gui nham so tien roi lam sao', SUA, MINE],
  ['đề nghị vừa gửi bị ghi sai số lượng thì sửa ở đâu', SUA, MINE],
  ['muốn thay đổi số tiền trong đề nghị đã gửi dc ko', SUA, MINE],
  ['Tôi muốn xem lại các đề nghị bị từ chối thì vào đâu?', TU_CHOI, REFUSED],
  ['toi muon xem lai cac de nghi bi tu choi thi vao dau', TU_CHOI, REFUSED],
  ['xem lại đề nghị bị từ trối ở đâu', TU_CHOI, REFUSED],
  ['Đề nghị bị từ chối nằm ở chỗ nào?', TU_CHOI, REFUSED],
  ['tìm lại đề nghị của tôi bị từ chối', TU_CHOI, REFUSED],
  ['Đề nghị bị từ chối thì phải làm sao?', SUA_TU_CHOI, REFUSED],
  ['bị từ chối rồi muốn gửi lại đề nghị thì làm thế nào', SUA_TU_CHOI, REFUSED],
  ['don bi tu choi sua lai the nao', SUA_TU_CHOI, REFUSED],
  ['Đề nghị nào của tôi đã được duyệt, xem ở đâu?', /^Để xem các đề nghị của bạn đã được duyệt:\n1\. /, '#/de-nghi?loc=da-duyet'],
  ['làm sao rút lại đề nghị', RUT, MINE],
  ['huy de nghi da gui bang cach nao', RUT, MINE],
  ['lm sao tạo đề nghị mua máy tính', TAO, CATALOG],
  ['Xin mua 5 máy tính xách tay thì gửi đề nghị ở đâu?', TAO, CATALOG],
  ['làm sao xem đề nghị đang ở bước nào', XEM, MINE],
  ['de nghi da gui xem o dau', XEM, MINE],
  ['đề nghị của tôi đến đâu rồi', XEM, MINE],
  ['đề nghị bị trả lại thì bổ sung ở đâu', BO_SUNG, '#/viec'],
  ['làm sao đính kèm báo giá', KEM, CATALOG],
  ['đính kèm file hóa đơn ở đâu', KEM, CATALOG],
  ['Làm sao kiểm tra mã QR trên văn bản có thật không?', /^Về văn bản đã cấp:/, MINE],
]
const PAGES = [null, { loai: 'hop-viec' }, { loai: 'tong-quan' }]

test('what newcomers asked ends at the guide that answers it, with numbered steps and the page to open, on every page', () => {
  for (const [cau, tra, mo] of CAU) {
    for (const trang of PAGES) {
      assert.equal(nhanKhaNang(cau, trang), null, `${cau}: not a question about the assistant`)
      assert.equal(nhanViec(cau, trang).viec, 'hoi-dap', `${cau}: not an action (${trang?.loai})`)
    }
    const h = huongDan(cau)
    assert.ok(h && !h.chua, `${cau}: no guide`)
    assert.match(h.text, tra, cau)
    assert.equal(h.trang[0]?.href, mo, cau)
  }
})

test('a question about figures, a repair to pay for or a word to approvers is none of these guides', () => {
  for (const cau of ['Năm nay có bao nhiêu đề nghị bị từ chối?', 'Vì sao đề nghị hay bị từ chối?', 'đề nghị sửa máy lạnh 5 triệu', 'các đề nghị bị từ chối của phòng Marketing', 'phòng hành chính gửi đơn mua giấy', 'sửa chữa mái che 18 triệu'])
    assert.equal(huongDan(cau), null, cau)
  assert.equal(timCuaToi('xem lại đề nghị của tôi bị từ chối'), null, 'not a request whose name is "bị từ chối"')
  const hoSo = { loai: 'ho-so', id: 't1' }
  assert.equal(nhanViec('từ chối đề nghị này vì cách tính sai', hoSo).viec, 'soan-y-kien')
  assert.equal(nhanViec('duyệt', { loai: 'hop-viec' }).viec, 'khong-ro')
  assert.equal(nhanViec('Nhà cung cấp An Phát có vấn đề gì không?', { loai: 'tong-quan' }).viec, 'hoi-dap', '"nhà" is no plea')
})

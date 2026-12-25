// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

const GOI_Y = {
  muc: 'luu-y',
  ketLuan: 'Xem lại giá',
  nut: 'duyet',
  chips: [
    { ma: 'gia', chieu: 'precedent', muc: 'luu-y', nhan: 'Giá cao hơn mức thường gặp 14%',
      canCu: [{ label: 'Hồ sơ này' }, { label: 'Thiết bị' }, { fact: 'giá thường gặp 70 tr của 3 khoản' }], lienQuan: [] },
    { ma: 'budget.usage', chieu: 'budget', muc: 'ok', nhan: 'Ngân sách 85% sau khoản này',
      canCu: [{ label: 'Ngân sách phòng' }, { fact: 'đã dùng 85%' }], lienQuan: [] },
    { ma: 'knockon.recurring', chieu: 'knockon', muc: 'ok', nhan: 'Sắp có khoản tiếp theo',
      canCu: [{ fact: 'lặp lại hằng quý' }], lienQuan: [] },
  ],
  nganSach: { han: 600e6, daDung: 430e6, khoanNay: 80e6, con: 90e6 },
  gia: { diem: [69e6, 70e6, 72e6], trungVi: 70e6, khoanNay: 80e6, chenh: 0.143 },
}

test('GoiYTroLy renders region, label, verdict with muc colour and the exact number of chip buttons', async () => {
  const html = await renderSfc('features/tro-ly/GoiYTroLy.vue', { goiY: GOI_Y, loading: false })
  assert.match(html, /role="region"[^>]*aria-label="Gợi ý theo quy tắc"/)
  assert.match(html, /GỢI Ý THEO QUY TẮC/)
  assert.match(html, /text-amber[^>]*>Xem lại giá</)
  const buttons = html.match(/<button\b/g) ?? []
  assert.equal(buttons.length, 3)
  assert.match(html, /Giá cao hơn mức thường gặp 14%/)
  assert.match(html, /Ngân sách 85% sau khoản này/)
  assert.match(html, /Sắp có khoản tiếp theo/)
})

test('GoiYTroLy loading state shows 4 pulsing "đang đọc…" chips', async () => {
  const html = await renderSfc('features/tro-ly/GoiYTroLy.vue', { goiY: null, loading: true })
  const reading = html.match(/đang đọc…/g) ?? []
  assert.equal(reading.length, 4)
  assert.doesNotMatch(html, /Nên duyệt/)
})

test('clicking a chip toggles its popover with evidence formatted as "A › B › C"', async () => {
  const page = await mountSfc('features/tro-ly/GoiYTroLy.vue', { goiY: GOI_Y, loading: false } as Parameters<typeof mountSfc>[1]) as Awaited<ReturnType<typeof mountSfc>> & { unmount: () => void }
  assert.equal(page.text.includes('Hồ sơ này › Thiết bị › giá thường gặp 70 tr của 3 khoản'), false)
  await page.press('Giá cao hơn mức thường gặp 14%')
  assert.equal(page.text.includes('Hồ sơ này › Thiết bị › giá thường gặp 70 tr của 3 khoản'), true)
  await page.press('Giá cao hơn mức thường gặp 14%')
  assert.equal(page.text.includes('Hồ sơ này › Thiết bị › giá thường gặp 70 tr của 3 khoản'), false)
  page.unmount()
})

test('GiaDiem renders spoken aria-label, endpoint short money labels, separate median/current labels and dot colour by diff', async () => {
  const warn = await renderSfc('features/tro-ly/GiaDiem.vue', { gia: GOI_Y.gia })
  assert.match(warn, /aria-label="Khoản này 80 tr, cao hơn giá thường gặp 70 tr 14%"/)
  assert.match(warn, />69 tr</)
  assert.match(warn, />80 tr</)
  assert.match(warn, /bg-amber/)
  assert.match(warn, /text-amber[^>]*>khoản này 80 tr</)
  assert.ok(warn.indexOf('giá thường gặp 70 tr<') < warn.indexOf('khoản này 80 tr<'), 'the median above the line, this amount under it')
  assert.doesNotMatch(warn, /giá thường gặp 70 tr · khoản này 80 tr/)

  const block = await renderSfc('features/tro-ly/GiaDiem.vue', { gia: { ...GOI_Y.gia, chenh: 0.3 } })
  assert.match(block, /bg-red/)
  assert.match(block, /text-red[^>]*>khoản này 80 tr</)

  const many = await renderSfc('features/tro-ly/GiaDiem.vue', { gia: { diem: [2e6, 3e6], trungVi: 2.5e6, khoanNay: 43.95e6, chenh: 16.58 } })
  assert.match(many, /, gấp 17,6 lần giá thường gặp /)

  const ok = await renderSfc('features/tro-ly/GiaDiem.vue', { gia: { diem: [68e6, 70e6, 72e6], trungVi: 70e6, khoanNay: 70e6, chenh: 0 } })
  assert.match(ok, /aria-label="Khoản này 70 tr, bằng giá thường gặp 70 tr"/)
  assert.match(ok, /bg-green/)
  assert.match(ok, /text-green[^>]*>khoản này 70 tr</)
  assert.match(ok, />giá thường gặp 70 tr</)
})

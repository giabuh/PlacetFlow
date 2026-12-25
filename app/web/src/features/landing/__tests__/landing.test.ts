// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { findSchoolWords, loadWords } from '../../../../../eval/school-words.ts'
import type { LandingSample } from '../sample.ts'

const samples = JSON.parse(readFileSync(new URL('../../../../public/landing/mau.json', import.meta.url), 'utf8')) as Record<string, LandingSample>
const WORDS = loadWords(new URL('../../../../../examples/school-words.txt', import.meta.url))
const login = () => {}

// A clean installation serves this code (not the file with the samples): companies must not find a school word in it.
for (const name of ['Landing.vue', 'sample.ts']) test(`${name} holds no school word`, () => {
  assert.deepEqual([...new Set(findSchoolWords(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'), WORDS, ''))], [])
})

test('each sample shows its five parts and what a guest can do, under a name that says sample', async () => {
  for (const [mau, sample] of Object.entries(samples)) {
    const html = await renderSfc('features/landing/Landing.vue', { sample, login })
    assert.match(sample.org, /mẫu$/, mau)
    assert.equal(html.match(/<section/g)!.length, 6, mau)
    assert.ok(html.indexOf('Bạn không có tài khoản?') < html.indexOf(sample.examples[0].title), `${mau}: a guest is told before the example`)
    assert.ok(html.indexOf('Bạn không có tài khoản?') < html.indexOf('Ví dụ minh họa') && html.indexOf('Ví dụ minh họa') < html.indexOf(sample.examples[0].label), `${mau}: the examples are not taken for services`)
    for (const s of [sample.org, sample.title, 'Ví dụ', ...sample.steps.map((x) => x.title), ...sample.accounts.map((x) => x.account)]) assert.ok(html.includes(s), `${mau}: ${s}`)
    assert.doesNotMatch(JSON.stringify(sample) + html, /SSO|Hộp đen|niêm phong|BPMN|DMN|SHA|[Ll]uật |Hợp lệ|Apache|chấm thi/, mau)
    assert.ok(html.indexOf('DEMO_USER_PASSWORD') > html.indexOf('Chi tiết kỹ thuật'), 'what the installer needs is folded away')
  }
})

test('a password is asked for before anybody presses, and who has it is said twice: beside the button and above the accounts (H20)', async () => {
  const html = await renderSfc('features/landing/Landing.vue', { sample: samples['doanh-nghiep'], login, org: { orgName: 'Công ty Hòa Bình' } })
  const order = ['Trang này do Công ty Hòa Bình vận hành', '<h1', 'Thử với tài khoản mẫu', 'Tài khoản mẫu cần mật khẩu. Người đã gửi bạn trang này có', 'Bạn không có tài khoản?', 'Đây là ảnh chụp', 'dùng chung một mật khẩu', 'Đăng nhập bằng'].map((s) => html.indexOf(s))
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? -1)), JSON.stringify(order))
})

test('another example fills the same paper; an account signs in under its own name', async () => {
  const asked: unknown[] = []
  const page = await mountSfc('features/landing/Landing.vue', { sample: samples['doanh-nghiep'], login: (o: unknown) => { asked.push(o) } })
  assert.match(page.text, /80\.000\.000 đ/)
  await page.press('Tạm ứng công tác')
  assert.match(page.text, /3\.000\.000 đ/)
  assert.doesNotMatch(page.text, /80\.000\.000 đ/)
  await page.press('Đăng nhập bằng nv.mkt')
  await page.press('Đăng nhập')
  assert.deepEqual(asked, [{ loginHint: 'nv.mkt' }, undefined])
  page.unmount()
})

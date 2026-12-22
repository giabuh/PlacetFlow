// SPDX-License-Identifier: Apache-2.0
// The command and the example of docs/guides/SDK_V2.md, as an outside author runs them.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { flowOf } from '../app.ts'
import { packageFormat, readPackage, type Package } from '../package.ts'
import { placeLayout, type PageResource } from '../page-resource.ts'
import { templates } from '../templates.ts'
import valid from '../enrollment/fixtures/valid.json' with { type: 'json' }

const root = fileURLToPath(new URL('../../../../', import.meta.url))
// The image build copies only app/.
const skip = existsSync(join(root, 'scripts/sdk/validate.mts')) ? false : 'repo root is outside the Docker build context'
const run = (...files: string[]) => { const r = spawnSync(process.execPath, ['scripts/sdk/validate.mts', ...files], { cwd: root, encoding: 'utf8' }); return { code: r.status, text: r.stdout + r.stderr } }
const example = (name: string) => 'docs/examples/nghi-phep/' + name

test('the example of the guide is valid and its layout fits its application', { skip }, () => {
  const r = run(example('application.json'), example('resource.json'))
  assert.equal(r.code, 0, r.text)
  for (const s of ['Ứng dụng: Nghỉ phép 1.0.0', 'Duyệt đơn nghỉ', 'Người tạo hồ sơ', 'Mẫu trang: Theo dõi đơn nghỉ 1.0.0']) assert.ok(r.text.includes(s), s)
  const read = (name: string) => JSON.parse(readFileSync(join(root, example(name)), 'utf8'))
  const app = readPackage(read('application.json')) as Package
  assert.equal(app.format, packageFormat)
  const placed = placeLayout(flowOf(app.graph), app.graph.process.workspace!, read('resource.json') as PageResource)
  assert.ok(placed.ok)
  assert.deepEqual(placed.missing, [])
})

test('the command explains what to fix, reads every format and changes nothing', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'placetflow-sdk-'))
  const put = (name: string, value: unknown) => { const f = join(dir, name); writeFileSync(f, typeof value === 'string' ? value : JSON.stringify(value)); return f }
  try {
    assert.equal(run().code, 2)
    assert.equal(run(put('one.json', valid), put('two.json', templates[1])).code, 0)
    const app = JSON.parse(readFileSync(join(root, example('application.json')), 'utf8'))
    app.slots.pop()
    app.graph.process.department = 'Kế toán'
    const bad = run(put('bad.json', app), example('resource.json'))
    assert.equal(bad.code, 1)
    assert.match(bad.text, /Cần sửa: .*bad\.json/)
    assert.match(bad.text, /- .*không khai báo/)
    assert.match(bad.text, /Hợp lệ: .*resource\.json/)
    for (const [value, words] of [['{', /JSON/], [{ format: 'placetflow-application/9' }, /mới hơn/], [{ hello: 1 }, /application\.json/]] as const) {
      const r = run(put('x.json', value))
      assert.equal(r.code, 1)
      assert.match(r.text, words)
    }
    assert.match(run(join(dir, 'khong-co.json')).text, /Không đọc được tệp/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// SPDX-License-Identifier: Apache-2.0
// The words that left the product (docs/product-rediscovery/PHASE_14.md, "Words"): none may come back in text a person reads.
// scripts/wording-guard.mts does the same for school words on a running system; this reads the sources, so every test run does it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { visibleText } from './support/visible-text.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
// The production image is built from app/ alone: what is not there is not read.
const PLACES = ['app/web/src', 'app/web/public', 'app/server', 'app/processes', 'app/goi', 'app/examples', 'app/sql/demo', 'hub/src']

const RETIRED: [word: RegExp, instead: string][] = [
  [/khung vẽ/, 'Các bước, Sơ đồ, bản nháp'],
  [/xuất bản|phát hành|triển khai/, 'đưa vào sử dụng'],
  [/luật điều kiện|bảng luật|dòng luật|câu luật|do luật quyết định|không có luật/, 'quy tắc'],
  [/sàng lọc/, 'nhận xét trước khi duyệt, kiểm tra'],
  [/hộp đen/, 'Nhật ký quyết định'],
  [/niêm phong/, 'ghi vào nhật ký'],
  [/đồ thị (tổ chức|tri thức|liên quan)|bản sao số|\bekg\b/, 'Dữ liệu tổ chức'],
  [/liên thông/, 'Dữ liệu của phòng'],
  [/(?<![-./])\bplugin\b(?!\.json)/, 'tiện ích'],
  [/(trang|mục|mở|vào|về) cài đặt(?! ô)/, 'Tên tổ chức'],
  [/cài gói ngành/, 'Thiết lập từ tệp'],
  [/bài học/, 'lý do hay bị trả lại'],
  [/ứng dụng của tôi/, 'Trang chính'],
  [/anh\/chị/, 'bạn'],
  [/mattermost/, 'Chat'],
  [/rẽ nhánh|sau cổng|từ cổng|một cổng|cổng [“"]/, 'chia trường hợp, đường'],
  [/hộp việc|công việc của tôi|việc theo quy trình/, 'Việc cần làm'],
  [/danh mục quy trình/, 'Tạo đề nghị'],
  [/vướng mắc/, 'Lý do hay bị trả lại'],
  [/passkey(?!Steps)/, 'vân tay hoặc khuôn mặt'],
  [/khóa quy trình/, 'mã quy trình'],
  [/(từ|tệp|gói) hub\b/, 'Kho mẫu'],
  [/\bcanvas\b/, 'Sơ đồ, bản nháp, ở đây'],
  [/\bsso\b/, 'đăng nhập'],
  [/nền tảng (từ chối|không)/, 'Hệ thống …'],
]

// Text that keeps an old word on purpose. An entry needs a reason.
const KEPT: [file: RegExp, text: RegExp, why: string][] = [
  [/^app\/server\/ekg\/hoi-dap\.ts$/, /anh\/chị được xem|viec_cho xem/, 'instructions and facts for the model, pinned by app/eval'],
  [/^app\/server\/(ekg\/(mapping|quy-che|bai-hoc-de-xuat)|ai\/agent)\.ts$/, /^(Bạn (đề xuất|giúp|hỗ trợ)|Chọn loai|Nhóm )/, 'instructions to the model'],
  [/^app\/processes\/(specs\/)?duyet-to-trinh\./, /do luật quyết định/, 'part of the prompt the eval figures were measured with (eval/__tests__/prompt-pin.test.ts): changes with the next measurement'],
  [/^app\/server\/workflow\/(bpmn|validate)\.ts$/, /các mục plugin,|^plugin\./, 'names written in a BPMN file'],
  [/^app\/web\/src\/layout\/nav\.ts$/, /^(Hộp việc, |Liên thông dữ liệu$|Cấu hình nguồn, |Bài học$|Hộp đen quyết định$|Tra cứu tổ chức, |Bản sao số của thiết bị$|Vướng mắc, |Cài gói ngành$|Xác nhận bằng vân tay hoặc khuôn mặt, |Danh mục )/, 'old page names, found by the quick search'],
  [/^app\/web\/src\/features\/canvas\/model\/blocks\.ts$/, /, /, 'words a person may type to find a block'],
]

const VIETNAMESE = /[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/i
const READ = /\.(vue|m?[jt]s|json|xml|sql|html|csv|txt)$/

function* files(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}/${e.name}`
    if (e.isDirectory()) { if (e.name !== '__tests__') yield* files(path) } else if (READ.test(e.name)) yield path
  }
}
export function retiredIn(file: string, source: string): string[] {
  return visibleText(file, source).flatMap(({ line, text }) => {
    const said = text.normalize('NFC')
    if (!VIETNAMESE.test(said) || KEPT.some(([f, t]) => f.test(file) && t.test(said))) return []
    return RETIRED.filter(([word]) => new RegExp(word.source, 'iu').test(said)).map(([word, instead]) => `${file}:${line}: ${word.source} → ${instead}: ${said.trim().slice(0, 120)}`)
  })
}

test('no retired word in text a person reads', () => {
  const found: string[] = []
  let read = 0
  for (const place of PLACES) {
    let inside: string[]
    try { inside = [...files(ROOT + place)] } catch { continue }
    for (const path of inside) { read++; found.push(...retiredIn(relative(ROOT, path).split(sep).join('/'), readFileSync(path, 'utf8'))) }
  }
  assert.ok(read > 300, `read ${read} files`)
  assert.deepEqual(found, [])
})

test('the guard reads strings, templates and attributes, and leaves comments, code names and longer words alone', () => {
  const vue = `<!-- khung vẽ --><script setup lang="ts">
// khung vẽ
const a = \`Mở \${x} trên khung vẽ\`
</script>
<template><p title="Về khung vẽ">Đang mở {{ ok ? 'hộp đen đã khóa' : '' }} bài học</p></template>`
  assert.deepEqual(retiredIn('a.vue', vue).map((f) => f.split(': ')[1].split(' → ')[0]).sort(), ['bài học', 'hộp đen', 'khung vẽ', 'khung vẽ'])
  assert.deepEqual(retiredIn('a.ts', "import x from './khung vẽ.ts'\nconst plugin = { plugin: 'plugin', ten: 'Tệp plugin.json bị lỗi' } // liên thông"), [])
})

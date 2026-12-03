// SPDX-License-Identifier: Apache-2.0
// Spec 5 C2: reasons become lessons, a lesson may propose a rule row, requesters see a trimmed warning.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clusterReasons, lessonsOf, warningsOf, dmnText, ruleInDmn, writeKhoa } from '../bai-hoc.ts'
import { foldText } from '../embed.ts'
import type { LessonSourceRow } from '../types.ts'

const row = (key: string, reasons: string | string[], extra: Partial<LessonSourceRow> = {}): LessonSourceRow => ({ key, unit: 'tc', unit_label: 'Phòng Tài chính', category: 'thiet-bi', amount: 25_000_000, at: '2026-05-01',
  reasons: (Array.isArray(reasons) ? reasons : [reasons]).map((reason) => ({ decision: 'tu-choi', reason })), ...extra })
const BAO_GIA = 'Thiếu báo giá của nhà cung cấp'
const FIELDS = { category: 'loaiChi', amount: 'soTien' }

test('reasons join a cluster at Jaccard 0.6 and not below', () => {
  // {a b c d e} vs {a b c d f}: 4/6 = 0.67 joins; {a b c d e} vs {a b c f g}: 3/7 = 0.43 does not.
  const same = clusterReasons([row('1', 'aa bb cc dd ee'), row('2', 'aa bb cc dd ff')])
  assert.equal(same.length, 1)
  assert.equal(clusterReasons([row('1', 'aa bb cc dd ee'), row('2', 'aa bb cc ff gg')]).length, 2)
  // exactly 0.6: {a b c d} vs {a b c e f}... 3/6 = 0.5 no; {a b c d} vs {a b c d e f}: 4/6 = 0.667; {a b c} vs {a b c d e}: 3/5 = 0.6 joins
  assert.equal(clusterReasons([row('1', 'aa bb cc'), row('2', 'aa bb cc dd ee')]).length, 1)
  assert.equal(clusterReasons([row('1', 'aa bb cc dd'), row('2', 'aa bb cc ee ff')]).length, 2)
})

test('a lesson needs three different requests; three reasons of one request are one request', () => {
  const one = [row('1', [BAO_GIA, BAO_GIA, BAO_GIA])]
  assert.deepEqual(lessonsOf(one, {}), [])
  assert.deepEqual(lessonsOf([row('1', BAO_GIA), row('2', BAO_GIA)], {}), [])
  const three = lessonsOf([row('1', BAO_GIA), row('2', BAO_GIA), row('3', [BAO_GIA, BAO_GIA])], {})
  assert.equal(three.length, 1)
  assert.equal(three[0].requests, 3)
  assert.equal(three[0].count, 4)
})

test('the label is the most frequent text, then the newest', () => {
  const rows = [row('1', 'Thiếu báo giá', { at: '2026-01-01' }), row('2', 'Thiếu báo giá.', { at: '2026-02-01' }),
    row('3', 'Thiếu báo giá', { at: '2026-03-01' }), row('4', 'Thiếu báo giá.', { at: '2026-04-01' })]
  // newest first, as the SQL returns them
  const [l] = lessonsOf(rows.toReversed(), {})
  assert.equal(l.text, 'Thiếu báo giá.')
  const [m] = lessonsOf([rows[3], rows[2], rows[0]], {})
  assert.equal(m.text, 'Thiếu báo giá')
  assert.equal(m.first, '2026-01-01')
  assert.equal(m.last, '2026-04-01')
})

test('split by decision, top units and categories, text capped at 160', () => {
  const long = `Thiếu ${'báo giá '.repeat(40)}`
  const rows = [
    row('1', long, { unit: 'a', unit_label: 'Phòng A' }),
    { ...row('2', long, { unit: 'a', unit_label: 'Phòng A', category: 'khac' }), reasons: [{ decision: 'bo-sung', reason: long }] },
    row('3', long, { unit: 'b', unit_label: null, category: null }),
  ]
  const [l] = lessonsOf(rows, { categoryLabels: { 'thiet-bi': 'Thiết bị' } })
  assert.equal(l.text.length, 160)
  assert.deepEqual([l.tuChoi, l.boSung], [2, 1])
  assert.deepEqual(l.units, [{ code: 'a', label: 'Phòng A', count: 2 }, { code: 'b', label: 'b', count: 1 }])
  assert.deepEqual(l.categories, [{ id: 'thiet-bi', label: 'Thiết bị', count: 1 }, { id: 'khac', label: 'khac', count: 1 }])
})

test('a state matches by any variant of the cluster and carries over a label change', () => {
  const rows = [row('1', 'Thiếu báo giá'), row('2', 'Thiếu báo giá'), row('3', 'Thiếu báo giá.'), row('4', 'Thiếu báo giá.'), row('5', 'Thiếu báo giá.')]
  const states = [{ khoa: foldText('Thiếu báo giá'), an: true, luat: null, phien_ban: null, nguoi: 'qt', at: '2026-06-01T00:00:00Z' }]
  const [l] = lessonsOf(rows, { states })
  assert.equal(l.text, 'Thiếu báo giá.')
  assert.equal(l.hidden, true)
  assert.equal(l.ma, foldText('Thiếu báo giá'))
  const [none] = lessonsOf(rows, { states: [{ ...states[0], khoa: 'khac' }] })
  assert.equal(none.hidden, false)
  assert.equal(none.rule, null)
})

// 5 equipment requests at 21 to 30 million with the lesson, 2 without, 4 other-category requests; the lesson also has one in 'khac'.
const planted = () => {
  const withIt = [21, 22, 25, 28, 30].map((m, i) => row(`w${i}`, 'Thiết bị cần báo giá hai nhà cung cấp', { amount: m * 1e6 + 500_000 }))
  const without = [24, 26].map((m, i) => row(`n${i}`, [], { amount: m * 1e6 }))
  const cheap = [3, 5].map((m, i) => row(`c${i}`, [], { amount: m * 1e6 }))
  return [...withIt, ...without, ...cheap, row('k1', 'Thiết bị cần báo giá hai nhà cung cấp', { category: 'khac', amount: 40_000_000 })]
}

test('a proposal: min is the smallest amount rounded down to a million, ratio hits over matched', () => {
  const [l] = lessonsOf(planted(), { fields: FIELDS, categoryLabels: { 'thiet-bi': 'Thiết bị' } })
  assert.equal(l.requests, 6)
  assert.deepEqual(l.proposal, { category: { field: 'loaiChi', id: 'thiet-bi', label: 'Thiết bị' }, amount: { field: 'soTien', min: 21_000_000 },
    text: 'Thiết bị cần báo giá hai nhà cung cấp', matched: 7, hits: 5 })
})

test('no proposal without both fields, below a ratio of 0.5, or when a rule is applied', () => {
  assert.equal(lessonsOf(planted(), { fields: null })[0].proposal, null)
  assert.equal(lessonsOf(planted(), { fields: { category: 'x', amount: null } })[0].proposal, null)
  const diluted = [...planted(), ...[26, 27, 28, 29, 30, 31, 32, 33].map((m, i) => row(`d${i}`, [], { amount: m * 1e6 }))]
  assert.equal(lessonsOf(diluted, { fields: FIELDS })[0].proposal, null)
  const states = [{ khoa: foldText('Thiết bị cần báo giá hai nhà cung cấp'), an: false, nguoi: 'qt', at: '2026-06-02T00:00:00Z', phien_ban: 4,
    luat: { text: 'Thiết bị cần báo giá hai nhà cung cấp', category: 'thiet-bi', min: 21_000_000 } }]
  const [l] = lessonsOf(planted(), { fields: FIELDS, states })
  assert.equal(l.proposal, null)
  assert.deepEqual(l.rule, { text: 'Thiết bị cần báo giá hai nhà cung cấp', category: 'thiet-bi', min: 21_000_000, version: 4, by: 'qt', at: '2026-06-02T00:00:00Z' })
})

test('a category needs three lesson requests; ties go to more hits, then the category id', () => {
  const mk = (cat: string, n: number, hit: boolean) => Array.from({ length: n }, (_, i) => row(`${cat}${hit ? 'h' : 'n'}${i}`, hit ? 'Thiếu hợp đồng nguyên tắc' : [], { category: cat, amount: 10_000_000 }))
  // b and a both ratio 1 with 3 hits: the smaller id wins; c has only 2 hits
  const rows = [...mk('b', 3, true), ...mk('a', 3, true), ...mk('c', 2, true)]
  assert.equal(lessonsOf(rows, { fields: FIELDS })[0].proposal!.category.id, 'a')
  const more = [...mk('b', 4, true), ...mk('a', 3, true), ...mk('a', 3, false)]
  // a: 3/6 = 0.5, b: 4/4 = 1
  assert.equal(lessonsOf(more, { fields: FIELDS })[0].proposal!.category.id, 'b')
  const tie = [...mk('b', 4, true), ...mk('a', 3, true), ...mk('a', 1, false), ...mk('b', 0, false)]
  // a 3/4 = 0.75, b 4/4 = 1
  assert.equal(lessonsOf(tie, { fields: FIELDS })[0].proposal!.category.id, 'b')
  const equalRatio = [...mk('b', 4, true), ...mk('b', 4, false), ...mk('a', 3, true), ...mk('a', 3, false)]
  // both 0.5: more hits wins
  assert.equal(lessonsOf(equalRatio, { fields: FIELDS })[0].proposal!.category.id, 'b')
})

test('lessons come most requests first', () => {
  const rows = [...['1', '2', '3'].map((k) => row(k, 'Thiếu báo giá')), ...['4', '5', '6', '7'].map((k) => row(k, 'Sai mã ngân sách'))]
  assert.deepEqual(lessonsOf(rows, {}).map((l) => l.requests), [4, 3])
})

test('dmnText drops the characters a DMN literal cannot hold', () => {
  assert.equal(dmnText('Cần "báo giá" {2} nhà; cung cấp'), 'Cần báo giá 2 nhà, cung cấp')
  assert.equal(dmnText('a \\ b $ c # d'), 'a b c d')
  assert.equal(dmnText('  x; y;  '), 'x, y;')
  assert.equal(dmnText('x'.repeat(200)).length, 160)
  assert.equal(dmnText('"{}"'), '')
  for (const x of ['Thiếu báo giá;\nbổ sung', 'a;" b', 'a;;  b', ';;  ', `${'x'.repeat(158)}; y`, 'a ;\n; b', '  \t"; ;" ']) {
    assert.equal(dmnText(dmnText(x)), dmnText(x), JSON.stringify(x))
    assert.ok(!dmnText(x).includes('; '), JSON.stringify(x))
  }
})

test('warnings drop hidden lessons, list categories with two requests, and stop at ten', () => {
  const lesson = (i: number, hidden: boolean, cats: Array<{ id: string; count: number }>) => ({ text: `L${i}`, count: 5, hidden, requests: 4, categories: cats, ma: `k${i}`, units: [], amount: 1 })
  const ls = [lesson(0, true, []), lesson(1, false, [{ id: 'a', count: 2 }, { id: 'b', count: 1 }]),
    ...Array.from({ length: 12 }, (_, i) => lesson(i + 2, false, []))]
  const w = warningsOf(ls)
  assert.equal(w.length, 10)
  assert.deepEqual(w[0], { text: 'L1', count: 5, categories: ['a'] })
  assert.deepEqual(Object.keys(w[1]).sort(), ['categories', 'count', 'text'])
})

test('the categories of a warning come from the lessons, not only the top three', () => {
  const rows = ['a', 'b', 'c', 'd'].flatMap((c) => [1, 2].map((i) => row(`${c}${i}`, 'Thiếu báo giá', { category: c })))
  const [w] = warningsOf(lessonsOf(rows, {}))
  assert.deepEqual(w.categories.sort(), ['a', 'b', 'c', 'd'])
})

test('ruleInDmn finds the added row on the right inputs', () => {
  const base = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.dieu-kien.dmn', import.meta.url), 'utf8')
  const n = (base.match(/<input /g) ?? []).length
  const pad = Array.from({ length: n }, (_, i) => `<inputEntry id="r9i${i + 1}"><text>-</text></inputEntry>`).join('')
  const rule = (cat: string, amt: string, out: string) => `<rule id="r9">${pad}` +
    `<inputEntry id="r9i${n + 1}"><text>${cat}</text></inputEntry><inputEntry id="r9i${n + 2}"><text>${amt}</text></inputEntry><outputEntry id="r9o1"><text>${out}</text></outputEntry></rule>`
  const withRow = (r: string) => base.replace('<output ', `<input id="i${n + 1}" label="Loại chi"><inputExpression id="e${n + 1}" typeRef="string"><text>loaiChi</text></inputExpression></input>` +
    `<input id="i${n + 2}" label="Số tiền"><inputExpression id="e${n + 2}" typeRef="number"><text>soTien</text></inputExpression></input><output `).replace('</decisionTable>', `${r}</decisionTable>`)
  const q = { categoryField: 'loaiChi', category: 'thiet-bi', amountField: 'soTien', min: 21_000_000, text: 'Cần báo giá' }
  const ok = withRow(rule('== &quot;thiet-bi&quot;', '&gt;= 21000000', '&quot;Cần báo giá&quot;'))
  assert.equal(ruleInDmn(ok, q), true)
  assert.equal(ruleInDmn(base, q), false)
  assert.equal(ruleInDmn(withRow(rule('== &quot;khac&quot;', '&gt;= 21000000', '&quot;Cần báo giá&quot;')), q), false)
  assert.equal(ruleInDmn(withRow(rule('== &quot;thiet-bi&quot;', '&gt;= 20000000', '&quot;Cần báo giá&quot;')), q), false)
  assert.equal(ruleInDmn(withRow(rule('== &quot;thiet-bi&quot;', '&gt;= 21000000', '&quot;Khác&quot;')), q), false)
  assert.equal(ruleInDmn(ok, { ...q, categoryField: 'soTien' }), false)
})

test('several state rows of one lesson merge: hidden from the newest, the rule from the newest with one', () => {
  const rows = ['1', '2', '3'].map((k) => row(k, 'Thiếu báo giá'))
  const khoa = foldText('Thiếu báo giá')
  const luat = { text: 'T', category: 'a', min: 1_000_000 }
  const old = { khoa, an: true, luat, phien_ban: 4, nguoi: 'a', at: '2026-01-01T00:00:00Z' }
  const newer = { khoa: `${khoa} x`, an: false, luat: null, phien_ban: null, nguoi: 'b', at: '2026-02-01T00:00:00Z' }
  const [l] = lessonsOf(rows, { states: [newer, old].map((s, i) => (i ? s : { ...s, khoa })) })
  assert.equal(l.hidden, false)
  assert.equal(l.rule!.version, 4)
  assert.equal(writeKhoa(l), khoa)
  assert.equal(writeKhoa(lessonsOf(rows, {})[0]), khoa)
})

test('a khoa is cut at 300 characters and still matches its state', () => {
  const long = `Thiếu ${'báo giá '.repeat(60)}`
  const rows = ['1', '2', '3'].map((k) => row(k, long))
  const [l] = lessonsOf(rows, { states: [{ khoa: foldText(long).slice(0, 300), an: true, luat: null, nguoi: 'a', at: '2026-01-01T00:00:00Z' }] })
  assert.equal(l.ma.length, 300)
  assert.equal(l.hidden, true)
})

test('ruleInDmn reads only the named decision', () => {
  const t = (id: string, text: string) => `<decision id="${id}"><decisionTable><input><inputExpression><text>loaiChi</text></inputExpression></input><input><inputExpression><text>soTien</text></inputExpression></input>` +
    `<output name="reason"/><rule><inputEntry><text>== &quot;a&quot;</text></inputEntry><inputEntry><text>&gt;= 1000000</text></inputEntry><outputEntry><text>&quot;${text}&quot;</text></outputEntry></rule></decisionTable></decision>`
  const xml = `<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/">${t('lookup', 'Y')}${t('reasons__0123456789abcdef0123456789abcdef', 'X')}</definitions>`
  const q = { categoryField: 'loaiChi', category: 'a', amountField: 'soTien', min: 1_000_000 }
  assert.equal(ruleInDmn(xml, { ...q, text: 'Y', decision: 'reasons__0123456789abcdef0123456789abcdef' }), false)
  assert.equal(ruleInDmn(xml, { ...q, text: 'X', decision: 'reasons' }), true)
  assert.equal(ruleInDmn(xml, { ...q, text: 'Y' }), true)
})

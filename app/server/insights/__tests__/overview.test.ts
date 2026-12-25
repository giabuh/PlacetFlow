// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_TERMS } from '../../org/terms.ts'
import { DAYS, chooseView, periodBounds, vnDay, summarize, lineageOf, LINEAGE_ITEMS, decisionVerb, trailLine } from '../overview.ts'
import type { OverviewDocument, OverviewInput, OverviewInstance, OverviewResponse, OverviewTask, OverviewView, TrailEntry } from '../types.ts'

const now = new Date('2026-10-31T12:00:00Z')
const HOUR = 3600 * 1000
const DAY = 24 * HOUR
const ago = (ms: number): string => new Date(now.getTime() - ms).toISOString()
const after = (iso: string, ms: number): string => new Date(Date.parse(iso) + ms).toISOString()

const inst = (o: Partial<OverviewInstance> = {}): OverviewInstance => ({
  id: 'i1', processKey: 'p', startTime: ago(DAY), endTime: null, endActivityId: null, initiator: 'sv1', title: 'Hồ sơ A',
  aiVerdict: 'hop-le', trail: [], revisions: [], ...o,
})
const task = (o: Partial<OverviewTask> = {}): OverviewTask => ({ id: 't1', processKey: 'p', aiVerdict: 'hop-le', review: true, createTime: ago(HOUR), ...o })
const row = (o: Partial<TrailEntry> = {}): TrailEntry => ({ step: 'Phòng CTSV duyệt', by: 'canbo', group: 'ctsv', at: ago(HOUR), decision: 'duyet', ...o })
const doc = (o: Partial<OverviewDocument> = {}): OverviewDocument => ({
  id: 'd1', process_key: 'p', issuer_group: 'ctsv', holder_id: 'sv1', issued_at: ago(DAY), status: 'hop-le',
  doc_type_label: 'Giấy xác nhận sinh viên', ...o,
})
const input = (o: Partial<OverviewInput> = {}): OverviewInput => ({
  view: 'leader', username: 'u', roles: [], days: 30, now, limited: false, processes: [{ key: 'p', name: 'Quy trình P' }],
  instances: [], tasks: [], documents: [], docEvents: [], quotas: null, progress: null, ...o,
})
const card = (overview: OverviewResponse, id: string) => overview.cards.find((c) => c.id === id)!

// JSON.stringify turns NaN and Infinity into null, so walk the value instead.
function assertFinite(value: unknown, path = '$'): void {
  if (typeof value === 'number') assert.ok(Number.isFinite(value), `${path} is ${value}`)
  else if (Array.isArray(value)) value.forEach((v, i) => assertFinite(v, `${path}[${i}]`))
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) assertFinite(v, `${path}.${k}`)
}

const CARDS = {
  requester: [['running', 'Đề nghị đang xử lý'], ['supplement', 'Cần tôi bổ sung'], ['validDocs', 'Văn bản còn hiệu lực'],
    ['finished', 'Đề nghị kết thúc trong kỳ']],
  reviewer: [['waiting', 'Việc đang chờ tôi'], ['quick', 'Đạt kiểm tra, duyệt nhanh được'],
    ['handled', 'Tôi đã xử lý trong kỳ'], ['issued', 'Văn bản nhóm tôi cấp trong kỳ']],
  leader: [['running', 'Hồ sơ đang xử lý'], ['stale', 'Hồ sơ chờ quá 3 ngày'], ['finished', 'Hồ sơ kết thúc trong kỳ'],
    ['issued', 'Văn bản đã cấp trong kỳ']],
} as Record<OverviewView, [string, string][]>
CARDS.admin = CARDS.leader
const TRENDED: Record<OverviewView, string[]> = { requester: ['finished'], reviewer: ['handled', 'issued'], leader: ['finished', 'issued'], admin: ['finished', 'issued'] }
const VIEWS: OverviewView[] = ['requester', 'reviewer', 'leader', 'admin']

test('DAYS lists the periods the overview accepts', () => {
  assert.deepEqual(DAYS, [7, 30, 90])
})

test('vnDay: dates fall on the Vietnam calendar day', () => {
  assert.equal(vnDay('2026-10-30T23:30:00Z'), '2026-10-31')
  assert.equal(vnDay('2026-10-30T16:59:59Z'), '2026-10-30')
  assert.equal(vnDay('2026-10-30T17:00:00Z'), '2026-10-31')
  assert.equal(vnDay(new Date('2026-10-30T23:30:00Z')), '2026-10-31')
  assert.equal(vnDay('2026-10-30T10:00:00.000+0000'), '2026-10-30')
  assert.equal(vnDay('not a date'), null)
  assert.equal(vnDay(null), null)
})

test('periodBounds: the period ends now, the previous period has the same length before it', () => {
  const b = periodBounds(now, 7)
  assert.equal(b.from.toISOString(), '2026-10-24T12:00:00.000Z')
  assert.equal(b.prevFrom.toISOString(), '2026-10-17T12:00:00.000Z')
  assert.equal(b.to.toISOString(), now.toISOString())
})

test('chooseView: admin, then leader, then reviewer, then requester', () => {
  assert.equal(chooseView(['quan-tri-quy-trinh', 'ctsv'], 3), 'admin')
  assert.equal(chooseView(['ban-giam-doc'], 0), 'leader')
  assert.equal(chooseView(['quan-tri-quy-trinh', 'ban-giam-doc'], 0), 'admin')
  assert.equal(chooseView(['tp-hcth'], 1), 'reviewer')
  assert.equal(chooseView(['sinh-vien'], 0), 'requester')
  assert.equal(chooseView(undefined, 0), 'requester')
})

test('summarize: no history in any view gives zeros, null trends and null averages, never NaN', () => {
  for (const view of VIEWS) {
    for (const processes of [[], [{ key: 'p', name: 'Quy trình P' }]]) {
      const o = summarize(input({
        view, processes: view === 'requester' ? [] : processes, quotas: view === 'leader' ? [] : null,
        progress: view === 'requester' ? [] : null,
      }))
      assert.equal(o.view, view)
      assert.equal(o.days, 30)
      assert.equal(o.limited, false)
      assert.deepEqual(o.cards.map((c) => [c.id, c.label]), CARDS[view])
      for (const c of o.cards) {
        assert.equal(c.value, 0, `${view}.${c.id}`)
        assert.equal(c.note, null, `${view}.${c.id}`)
        if (TRENDED[view].includes(c.id)) assert.deepEqual(c.trend, { prev: 0, pct: null }, `${view}.${c.id}`)
        else assert.equal(c.trend, null, `${view}.${c.id}`)
      }
      for (const r of o.table ?? []) {
        assert.equal(r.avgHours, null)
        assert.equal(r.aiWarnRate, null)
        assert.equal(r.running + r.approved + r.rejected, 0)
      }
      assert.deepEqual(o.activity, [])
      assertFinite(o)
      const json = JSON.stringify(o)
      assert.ok(!/"value":null/.test(json), json)
      assert.ok(!json.includes('NaN'), json)
    }
  }
  const requester = summarize(input({ view: 'requester', processes: [], progress: [] }))
  assert.equal(requester.chart, null)
  assert.equal(requester.table, null)
  assert.equal(requester.quotas, null)
  assert.deepEqual(requester.progress, [])
  const reviewer = summarize(input({ view: 'reviewer' }))
  assert.equal(reviewer.chart!.kind, 'lines')
  assert.ok(reviewer.chart!.series.every((s) => s.values.length === 30 && s.values.every((v) => v === 0)))
  const leader = summarize(input({ view: 'leader' })).chart!
  assert.deepEqual([leader.kind, leader.series.map((x) => x.id)], ['lines', ['incoming', 'finished']])
  assert.deepEqual(summarize(input({ view: 'leader', quotas: [] })).quotas, [])
  assert.deepEqual(summarize(input({ view: 'admin' })).table, [{ key: 'p', name: 'Quy trình P', running: 0, overdue: 0, completed: 0, approved: 0, rejected: 0, approvalRate: null, avgHours: null, avgHoursBefore: null, aiWarnRate: null }])
})

test('summarize reviewer: own handling with trend, waiting tasks older than 3 days, daily lines', () => {
  const o = summarize(input({
    view: 'reviewer', username: 'canbo', roles: ['ctsv'], days: 30,
    instances: [
      inst({ id: 'i1', startTime: ago(DAY), trail: [row({ at: ago(HOUR) }), row({ by: 'khac', at: ago(HOUR) })] }),
      inst({ id: 'i2', startTime: ago(45 * DAY), trail: [row({ at: ago(40 * DAY) }), row({ at: ago(2 * DAY), decision: 'tu-choi' })] }),
    ],
    tasks: [
      task({ id: 't1', createTime: ago(4 * DAY), aiVerdict: 'can-luu-y' }),
      task({ id: 't2', createTime: ago(HOUR), aiVerdict: 'hop-le' }),
      task({ id: 't3', review: false, createTime: ago(5 * DAY), aiVerdict: 'hop-le' }),
      task({ id: 't4', own: true, createTime: ago(5 * DAY), aiVerdict: null }),
    ],
    documents: [
      doc({ id: 'd1', issuer_group: 'ctsv', issued_at: ago(DAY) }),
      doc({ id: 'd2', issuer_group: 'ctsv', issued_at: ago(35 * DAY) }),
      doc({ id: 'd3', issuer_group: 'phong-dao-tao', issued_at: ago(DAY) }),
    ],
  }))
  assert.equal(card(o, 'waiting').value, 3, 'a supplement of theirs too, a case they sent themself not')
  assert.equal(card(o, 'waiting').note, '2 việc quá 3 ngày')
  assert.equal(card(o, 'waiting').trend, null)
  assert.equal(card(o, 'quick').value, 1)
  assert.equal(card(o, 'handled').value, 2)
  assert.deepEqual(card(o, 'handled').trend, { prev: 1, pct: 100 })
  assert.equal(card(o, 'issued').value, 1)
  assert.deepEqual(card(o, 'issued').trend, { prev: 1, pct: 0 })

  assert.equal(o.chart!.kind, 'lines')
  assert.equal(o.chart!.labels.length, 30)
  assert.equal(o.chart!.labels[0], '2026-10-02')
  assert.equal(o.chart!.labels.at(-1), '2026-10-31')
  assert.deepEqual(o.chart!.series.map((s) => [s.id, s.label]), [['incoming', 'Hồ sơ đến'], ['handled', 'Đã xử lý']])
  const [incoming, handled] = o.chart!.series.map((s) => s.values)
  assert.equal(incoming.length, 30)
  assert.equal(incoming[28], 1) // i1 started 2026-10-30 19:00 in Vietnam
  assert.equal(incoming.reduce((a, b) => a + b), 1)
  assert.equal(handled[29], 1)
  assert.equal(handled[27], 1) // 2026-10-29 19:00 in Vietnam
  assert.equal(handled.reduce((a, b) => a + b), 2)
  assert.equal(o.quotas, null)
  assert.equal(o.progress, null)
  assert.ok(Array.isArray(o.table))
  assertFinite(o)

  const fresh = summarize(input({ view: 'reviewer', username: 'canbo', tasks: [task({ createTime: ago(HOUR) })] }))
  assert.equal(card(fresh, 'waiting').note, null)
})

test('summarize: the period is from < t <= now, the previous period prevFrom < t <= from', () => {
  const { from, prevFrom } = periodBounds(now, 7)
  const o = summarize(input({
    view: 'reviewer', username: 'canbo', days: 7,
    instances: [inst({ trail: [row({ at: now.toISOString() }), row({ at: from.toISOString() }), row({ at: prevFrom.toISOString() })] })],
  }))
  assert.equal(card(o, 'handled').value, 1)
  assert.deepEqual(card(o, 'handled').trend, { prev: 1, pct: 0 })
  assert.equal(o.chart!.labels.length, 7)
})

test('summarize reviewer: instances and tasks outside the process scope are left out', () => {
  const o = summarize(input({
    view: 'reviewer', username: 'canbo', roles: ['tp-hcth'],
    instances: [
      inst({ id: 'in', processKey: 'p', title: 'Trong phạm vi', trail: [row({ at: ago(2 * HOUR) })] }),
      inst({ id: 'out', processKey: 'khac', title: 'Ngoài phạm vi', trail: [row({ at: ago(HOUR) })] }),
    ],
    tasks: [task({ processKey: 'p' }), task({ id: 't9', processKey: 'khac' })],
  }))
  assert.equal(card(o, 'waiting').value, 2, 'their own work counts whatever process it is of, as in the inbox')
  assert.equal(card(o, 'handled').value, 1)
  assert.equal(o.chart!.series[0].values.reduce((a, b) => a + b), 1)
  assert.deepEqual(o.table!.map((r) => [r.key, r.running]), [['p', 1]])
  assert.ok(o.activity.every((a) => !a.text.includes('Ngoài phạm vi')))
})

test('summarize leader: approved and rejected by end time, average hours, AI warning rate, arrivals and ends per day, quotas', () => {
  const a = ago(3 * DAY)
  const b = ago(5 * DAY)
  const o = summarize(input({
    view: 'leader', days: 30,
    processes: [{ key: 'p', name: 'Quy trình P' }, { key: 'q', name: 'Quy trình Q' }],
    instances: [
      inst({ id: 'a', startTime: a, endTime: after(a, 10 * HOUR), endActivityId: 'end-approved', reviewed: true, aiVerdict: 'can-luu-y' }),
      inst({ id: 'b', startTime: b, endTime: after(b, 20 * HOUR), endActivityId: 'end-rejected', reviewed: true, aiVerdict: 'hop-le' }),
      inst({ id: 'c', startTime: ago(100 * DAY), aiVerdict: 'khong-du-dieu-kien' }),
      inst({ id: 'd', startTime: ago(41 * DAY), endTime: ago(40 * DAY), endActivityId: 'end-approved' }),
      ...['q1', 'q2', 'q3', 'q4'].map((id) => inst({ id, processKey: 'q', startTime: ago(80 * DAY) })),
    ],
    tasks: [
      task({ id: 't1', createTime: ago(4 * DAY) }),
      task({ id: 't2', createTime: ago(HOUR) }),
      task({ id: 't3', review: false, createTime: ago(5 * DAY) }),
    ],
    documents: [
      doc({ id: 'd1', process_key: 'p', issued_at: ago(DAY) }),
      doc({ id: 'd2', process_key: 'q', issued_at: ago(31 * DAY) }),
      doc({ id: 'd3', process_key: 'ngoai', issued_at: ago(DAY) }),
    ],
    quotas: [{ don_vi: 'Khoa Công nghệ thông tin', han_muc: 100000000, da_duyet: 30000000, con_lai: 70000000 }],
  }))
  assert.equal(card(o, 'running').value, 5)
  assert.equal(card(o, 'stale').value, 1)
  assert.equal(card(o, 'finished').value, 2)
  assert.deepEqual(card(o, 'finished').trend, { prev: 1, pct: 100 })
  assert.equal(card(o, 'issued').value, 1)
  assert.deepEqual(card(o, 'issued').trend, { prev: 1, pct: 0 })

  assert.deepEqual(o.table![0], { key: 'p', name: 'Quy trình P', running: 1, overdue: 1, completed: 1, approved: 1, rejected: 1, approvalRate: 50, avgHours: 15, avgHoursBefore: 24, aiWarnRate: 50 })
  assert.deepEqual(o.table![1], { key: 'q', name: 'Quy trình Q', running: 4, overdue: 0, completed: 0, approved: 0, rejected: 0, approvalRate: null, avgHours: null, avgHoursBefore: null, aiWarnRate: null })
  const per = (id: string) => o.chart!.series.find((x) => x.id === id)!.values.reduce((x, y) => x + y, 0)
  assert.deepEqual([o.chart!.kind, per('incoming'), per('finished')], ['lines', 2, 2], 'in the period: a and b arrived, a and b ended')
  assert.deepEqual(o.quotas![0], { code: 'Khoa Công nghệ thông tin', unit: 'Khoa Công nghệ thông tin', used: 30000000, limit: 100000000, left: 70000000 })
  assert.equal(o.progress, null)
  assertFinite(o)

  const labelled = summarize(input({ view: 'leader', unitLabels: { hcth: 'Phòng Hành chính - Tổng hợp' },
    quotas: [{ don_vi: 'hcth', han_muc: 10, da_duyet: 1, con_lai: 9 }, { don_vi: 'khoa-moi', han_muc: 5, da_duyet: 0, con_lai: 5 }] }))
  assert.deepEqual(labelled.quotas!.map((q) => q.unit), ['Phòng Hành chính - Tổng hợp', 'Đơn vị chưa đặt tên (khoa-moi)'])
  assert.deepEqual(labelled.quotas!.map((q) => q.noUnit), [undefined, true])

  const admin = summarize(input({ view: 'admin' }))
  assert.equal(admin.quotas, null)
  assert.equal('quota.used' in admin.explain, false)
  assert.equal(admin.chart!.kind, 'lines')
})

test('a case decided twice is one case handled, by the last decision', () => {
  const inp = input({ view: 'reviewer', username: 'canbo', instances: [inst({ trail: [row({ at: ago(5 * DAY), decision: 'bo-sung' }), row({ at: ago(DAY) })] })] })
  assert.equal(card(summarize(inp), 'handled').value, 1)
  assert.deepEqual(lineageOf(inp, 'handled')!.members.map((m) => [m.at, m.note]), [[ago(DAY), 'đã duyệt']])
  assert.equal(summarize(inp).chart!.series[1]!.values.reduce((a, b) => a + b, 0), 1, 'the bars add up to the figure')
})

test('the average of the period before stands beside this one; not all of it read, no comparison', () => {
  const ended = (id: string, daysAgo: number, h: number) => inst({ id, startTime: ago(daysAgo * DAY + h * HOUR), endTime: ago(daysAgo * DAY), endActivityId: 'end-approved' })
  const inp = input({ instances: [ended('a', 2, 18), ended('b', 40, 20), ended('c', 41, 24), ended('d', 70, 900)] })
  assert.deepEqual([summarize(inp).table![0]!.avgHours, summarize(inp).table![0]!.avgHoursBefore], [18, 22])
  assert.equal(summarize({ ...inp, limited: true }).table![0]!.avgHoursBefore, null)
  assert.deepEqual(summarize(inp).speed, { avgHours: 18, before: 22, count: 1, countBefore: 2 })
  assert.deepEqual(summarize({ ...inp, limited: true }).speed, { avgHours: 18, before: null, count: 1, countBefore: null })
  assert.equal(summarize({ ...inp, view: 'admin' }).speed, null, 'one sentence for the whole organization, for who leads it')
})

test('summarize: average hours keeps one decimal', () => {
  const s = ago(2 * DAY)
  const o = summarize(input({
    instances: [
      inst({ id: 'a', startTime: s, endTime: after(s, HOUR), endActivityId: 'end-approved' }),
      inst({ id: 'b', startTime: s, endTime: after(s, 2 * HOUR + 0.25 * HOUR), endActivityId: 'end-approved' }),
    ],
  }))
  assert.equal(o.table![0].avgHours, 1.6) // (1 + 2.25) / 2 = 1.625
})

test('a request its sender took back is no handled one: it leaves the average alone, and their own page says who ended it', () => {
  const s = ago(2 * DAY), back = inst({ id: 'b', title: 'Rút', startTime: s, endTime: after(s, HOUR / 2), deleteReason: 'rut-lai' })
  const o = summarize(input({ instances: [inst({ id: 'a', startTime: s, endTime: after(s, 4 * HOUR), endActivityId: 'end-approved' }), back] }))
  assert.deepEqual([o.table![0].avgHours, o.table![0].completed, o.table![0].rejected], [4, 1, 0])
  assert.equal(summarize(input({ view: 'requester', instances: [back] })).activity[0].text, 'Bạn rút lại "Rút"')
})

test('finished is one figure: the card, the days, the rows and the lists behind them count the same cases', () => {
  const s = ago(2 * DAY), e = ago(DAY), end = (id: string, over: Partial<OverviewInstance>) => inst({ id, startTime: s, endTime: e, ...over })
  const data = input({ view: 'leader', instances: [end('a', { endActivityId: 'end-approved' }), end('b', { endActivityId: 'end-rejected' }), end('taken-back', { deleteReason: 'rut-lai' }), end('expired', {})] })
  const o = summarize(data), [r] = o.table!
  assert.equal(card(o, 'finished').value, 2)
  assert.equal(r!.completed + r!.rejected, 2)
  assert.equal(o.chart!.series.find((x) => x.id === 'finished')!.values.reduce((a, b) => a + b), 2)
  assert.deepEqual(lineageOf(data, 'finished')!.members.map((m) => m.id).sort(), ['a', 'b'])
  assert.equal(card(summarize({ ...data, view: 'requester' }), 'finished').value, 2)
})

test('summarize: limited data hides every trend', () => {
  for (const view of VIEWS) {
    const o = summarize(input({
      view, username: 'canbo', roles: ['ctsv'], limited: true, processes: view === 'requester' ? [] : [{ key: 'p', name: 'P' }],
      instances: [inst({ endTime: ago(HOUR), trail: [row()] }), inst({ id: 'i2', endTime: ago(40 * DAY), trail: [row({ at: ago(40 * DAY) })] })],
      documents: [doc(), doc({ id: 'd2', issued_at: ago(40 * DAY) })],
    }))
    assert.equal(o.limited, true)
    assert.ok(o.cards.every((c) => c.trend === null), view)
  }
})

test('summarize requester: own requests, supplements, valid documents, progress and milestones', () => {
  const progress = [{ processInstanceId: 'a', title: 'Xác nhận A', process: 'Xác nhận sinh viên', current: 'Phòng CTSV duyệt', holder: { name: 'Phòng CTSV' }, at: 1, of: 2 }]
  const o = summarize(input({
    view: 'requester', username: 'sv1', roles: ['sinh-vien'], processes: [], progress,
    instances: [
      inst({
        id: 'a', title: 'Xác nhận A', startTime: ago(2 * DAY),
        trail: [row({ at: ago(DAY), decision: 'bo-sung', byName: 'Trần Thị Bình' })], revisions: [{ at: ago(20 * HOUR) }],
      }),
      inst({ id: 'b', processKey: 'q', title: 'Xác nhận B', startTime: ago(5 * DAY), endTime: ago(3 * DAY), endActivityId: 'end-approved' }),
    ],
    tasks: [task({ review: false })],
    documents: [doc({ id: 'd1' }), doc({ id: 'd2', status: 'thu-hoi' }), doc({ id: 'd3', holder_id: 'khac' })],
    docEvents: [{ document_id: 'd1', kind: 'cap', at: ago(3 * DAY) }],
  }))
  assert.equal(card(o, 'running').value, 1)
  assert.equal(card(o, 'supplement').value, 1)
  assert.equal(card(o, 'validDocs').value, 1)
  assert.equal(card(o, 'finished').value, 1)
  assert.deepEqual(card(o, 'finished').trend, { prev: 0, pct: null })
  assert.equal(o.chart, null)
  assert.equal(o.table, null)
  assert.equal(o.quotas, null)
  assert.equal(o.progress, progress)
  assert.deepEqual(o.activity.map(({ at, text }) => ({ at, text })), [
    { at: ago(20 * HOUR), text: 'Bạn bổ sung "Xác nhận A"' },
    { at: ago(DAY), text: 'Phòng CTSV duyệt: Trần Thị Bình yêu cầu bổ sung' },
    { at: ago(2 * DAY), text: 'Bạn gửi "Xác nhận A"' },
    { at: ago(3 * DAY), text: '"Xác nhận B" đã kết thúc' },
    { at: ago(3 * DAY), text: 'Đã cấp văn bản "Giấy xác nhận sinh viên"' },
    { at: ago(5 * DAY), text: 'Bạn gửi "Xác nhận B"' },
  ])
})

test('summarize: activity keeps the 8 newest, prefers byName, and lists document events of the scope', () => {
  const rows = Array.from({ length: 10 }, (_, i) => row({
    at: ago((i + 1) * HOUR), by: 'canbo', byName: i === 0 ? 'Trần Thị Bình' : undefined, decision: i === 1 ? 'tu-choi' : 'duyet',
  }))
  const o = summarize(input({
    view: 'leader', instances: [inst({ title: 'Giấy xác nhận A', trail: rows })],
    documents: [doc({ id: 'd1', doc_type_label: 'Giấy xác nhận sinh viên' }), doc({ id: 'd9', process_key: 'ngoai' })],
    docEvents: [
      { document_id: 'd1', kind: 'cap', at: ago(30 * 60 * 1000) },
      { document_id: 'd1', kind: 'thu-hoi', at: ago(90 * 60 * 1000) },
      { document_id: 'd9', kind: 'cap', at: ago(10 * 60 * 1000) },
      { document_id: 'khong-co', kind: 'cap', at: ago(5 * 60 * 1000) },
    ],
  }))
  assert.equal(o.activity.length, 8)
  const times = o.activity.map((a) => Date.parse(a.at))
  assert.deepEqual(times, [...times].sort((x, y) => y - x))
  assert.deepEqual(o.activity.slice(0, 4).map((a) => a.text), [
    'Đã cấp văn bản "Giấy xác nhận sinh viên"',
    'Trần Thị Bình đã duyệt "Giấy xác nhận A"',
    'Đã thu hồi văn bản "Giấy xác nhận sinh viên"',
    'canbo đã từ chối "Giấy xác nhận A"',
  ])
  assert.equal(o.activity[0].at, ago(30 * 60 * 1000))
})

test('summarize requester: own issued and revoked documents join the milestones, newest first, at most 8', () => {
  const rows = Array.from({ length: 6 }, (_, i) => row({ at: ago((2 * i + 1) * HOUR), byName: 'Trần Thị Bình' }))
  const o = summarize(input({
    view: 'requester', username: 'sv1', roles: ['sinh-vien'], processes: [],
    instances: [inst({ title: 'Xác nhận A', startTime: ago(2 * DAY), trail: rows })],
    documents: [doc({ id: 'd1', doc_type_label: 'Giấy xác nhận sinh viên' }), doc({ id: 'd2', status: 'thu-hoi', doc_type_label: 'Giấy giới thiệu' })],
    docEvents: [
      { document_id: 'd1', kind: 'cap', at: ago(2 * HOUR) },
      { document_id: 'd2', kind: 'cap', at: ago(20 * HOUR) },
      { document_id: 'd2', kind: 'thu-hoi', at: ago(4 * HOUR) },
      { document_id: 'khong-co', kind: 'cap', at: ago(30 * 60 * 1000) },
    ],
  }))
  assert.deepEqual(o.activity.map(({ at, text }) => ({ at, text })), [
    { at: ago(HOUR), text: 'Phòng CTSV duyệt: Trần Thị Bình đã duyệt' },
    { at: ago(2 * HOUR), text: 'Đã cấp văn bản "Giấy xác nhận sinh viên"' },
    { at: ago(3 * HOUR), text: 'Phòng CTSV duyệt: Trần Thị Bình đã duyệt' },
    { at: ago(4 * HOUR), text: 'Đã thu hồi văn bản "Giấy giới thiệu"' },
    { at: ago(5 * HOUR), text: 'Phòng CTSV duyệt: Trần Thị Bình đã duyệt' },
    { at: ago(7 * HOUR), text: 'Phòng CTSV duyệt: Trần Thị Bình đã duyệt' },
    { at: ago(9 * HOUR), text: 'Phòng CTSV duyệt: Trần Thị Bình đã duyệt' },
    { at: ago(11 * HOUR), text: 'Phòng CTSV duyệt: Trần Thị Bình đã duyệt' },
  ])
})

test('summarize: malformed times are skipped instead of producing NaN', () => {
  for (const view of VIEWS) {
    const o = summarize(input({
      view, username: 'canbo', roles: ['ctsv'], processes: view === 'requester' ? [] : [{ key: 'p', name: 'P' }],
      instances: [
        inst({ startTime: null, endTime: 'không phải ngày', endActivityId: 'end-approved', trail: [row({ at: undefined })], revisions: [{}] }),
        inst({ id: 'i2', startTime: 'x', endTime: ago(HOUR), endActivityId: 'end-approved', aiVerdict: undefined, trail: [row()] }),
      ],
      tasks: [task({ createTime: undefined })],
      documents: [doc({ issued_at: null })],
      docEvents: [{ document_id: 'd1', kind: 'cap', at: 'x' }],
    }))
    assert.equal(o.cards.length, 4)
    assertFinite(o)
    assert.ok(!JSON.stringify(o).includes('NaN'))
    assert.ok(o.activity.length > 0 && o.activity.every((a) => !Number.isNaN(Date.parse(a.at))))
    if (o.table) assert.equal(o.table[0].avgHours, null)
  }
})

test('a request that ends before it starts (clock skew, bad import) is left out of the average duration', () => {
  const end = ago(DAY)
  const o = summarize(input({ instances: [
    inst({ id: 'a', startTime: after(end, -2 * HOUR), endTime: end, endActivityId: 'end-approved' }),
    inst({ id: 'b', startTime: after(end, 5 * HOUR), endTime: end, endActivityId: 'end-approved' }),
  ] }))
  assert.equal(o.table![0].completed, 2)
  assert.equal(o.table![0].avgHours, 2)
  const onlyNegative = summarize(input({ instances: [inst({ startTime: after(end, HOUR), endTime: end, endActivityId: 'end-rejected' })] }))
  assert.equal(onlyNegative.table![0].avgHours, null)
})

test('trail line: "<step>: <name> <verb>", the name falling back to the username and the verb to the decision code', () => {
  assert.equal(decisionVerb('duyet'), 'đã duyệt')
  assert.equal(decisionVerb('tu-choi'), 'đã từ chối')
  assert.equal(decisionVerb('bo-sung'), 'yêu cầu bổ sung')
  assert.equal(decisionVerb('da-sua'), 'sửa theo giá trị đúng', 'an answer of the Liên thông process is read too')
  assert.equal(decisionVerb('ap-dung'), 'đã đồng ý')
  assert.equal(decisionVerb('khac'), 'khac')
  assert.equal(decisionVerb('constructor'), 'constructor')
  assert.equal(trailLine({ step: 'Phòng CTSV duyệt', by: 'canbo', byName: 'Trần Thị Bình', decision: 'duyet' }), 'Phòng CTSV duyệt: Trần Thị Bình đã duyệt')
  assert.equal(trailLine({ step: 'Phòng CTSV duyệt', by: 'canbo', decision: 'tu-choi' }), 'Phòng CTSV duyệt: canbo đã từ chối')
  assert.equal(trailLine({ by: 'canbo', byName: '', decision: 'bo-sung' }), 'canbo yêu cầu bổ sung')
})

test('summarize: activity items carry kind, decision, who and title; one type issued on one day is one item with its count', () => {
  const o = summarize(input({
    view: 'leader',
    instances: [inst({ title: 'Mua mực in', trail: [row({ at: ago(HOUR), by: 'tp', byName: 'Hoàng Văn Dũng', decision: 'tu-choi' })] })],
    documents: [doc({ id: 'd1', doc_type_label: 'Duyệt tờ trình' }), doc({ id: 'd2', doc_type_label: 'Duyệt tờ trình' }),
      doc({ id: 'd3', doc_type_label: 'Duyệt tờ trình' })],
    docEvents: [
      { document_id: 'd1', kind: 'cap', at: ago(2 * HOUR) },
      { document_id: 'd2', kind: 'cap', at: ago(3 * HOUR) },
      { document_id: 'd3', kind: 'cap', at: ago(3 * DAY) },
      { document_id: 'd2', kind: 'thu-hoi', at: ago(4 * HOUR) },
    ],
  }))
  assert.deepEqual(o.activity.map(({ at, ...rest }) => rest), [
    { text: 'Hoàng Văn Dũng đã từ chối "Mua mực in"', kind: 'quyet-dinh', decision: 'tu-choi', who: 'Hoàng Văn Dũng', title: 'Mua mực in', count: 1 },
    { text: 'Đã cấp 2 văn bản "Duyệt tờ trình"', kind: 'cap', decision: null, who: null, title: 'Duyệt tờ trình', count: 2 },
    { text: 'Đã thu hồi văn bản "Duyệt tờ trình"', kind: 'thu-hoi', decision: null, who: null, title: 'Duyệt tờ trình', count: 1 },
    { text: 'Đã cấp văn bản "Duyệt tờ trình"', kind: 'cap', decision: null, who: null, title: 'Duyệt tờ trình', count: 1 },
  ])
  assert.equal(o.activity[1].at, ago(2 * HOUR), 'a grouped item sits at its newest event')
})

test('summarize: a document without a type label reads "Đã cấp văn bản" / "Đã thu hồi văn bản", with nothing quoted', () => {
  for (const label of [undefined, null, '']) {
    const o = summarize(input({
      documents: [doc({ id: 'd1', doc_type_label: label })],
      docEvents: [{ document_id: 'd1', kind: 'cap', at: ago(2 * HOUR) }, { document_id: 'd1', kind: 'thu-hoi', at: ago(HOUR) }],
    }))
    assert.deepEqual(o.activity.map((a) => a.text), ['Đã thu hồi văn bản', 'Đã cấp văn bản'])
  }
})

test('card labels follow the organization\'s words', () => {
  const words = { hoSo: 'phiếu', deNghi: 'yêu cầu', vanBan: 'giấy tờ' }
  const requester = summarize(input({ view: 'requester', processes: [], progress: [], terms: words })).cards.map((c) => c.label)
  assert.ok(requester.includes('Yêu cầu đang xử lý') && requester.includes('Giấy tờ còn hiệu lực'))
  assert.ok(summarize(input({ view: 'leader', terms: words })).cards.some((c) => c.label === 'Phiếu đang xử lý'))
})

test('a case nobody had to approve is completed, not approved, and gives no approval rate', () => {
  const end = (id: string, processKey: string, endActivityId: string, reviewed: boolean) => inst({ id, processKey, startTime: ago(2 * DAY), endTime: ago(DAY), endActivityId, reviewed })
  const inp = input({ processes: [{ key: 'p', name: 'P' }, { key: 'q', name: 'Q' }], instances: [
    end('a', 'p', 'end-approved', false), end('b', 'p', 'end-approved', false), end('c', 'p', 'end-rejected', false),
    end('d', 'q', 'end-approved', true), end('e', 'q', 'end-approved', true), end('f', 'q', 'end-approved', false), end('g', 'q', 'end-rejected', true),
  ] })
  const figures = (r: Record<string, unknown>) => [r.completed, r.approved, r.rejected, r.approvalRate]
  assert.deepEqual(summarize(inp).table!.map(figures), [[2, 0, 1, null], [3, 2, 1, 67]])
  const source = lineageOf(inp, 'process.completed', { process: 'q' })!
  assert.equal(source.label, 'Q · Hoàn thành trong kỳ')
  assert.deepEqual(source.members.map((m) => m.id).sort(), ['d', 'e', 'f'])
  assert.deepEqual(lineageOf(inp, 'process.approved', { process: 'q' })!.members.map((m) => m.id).sort(), ['d', 'e'])
})

test('summarize counts end ids by pattern: end-approved-2 approved, end-rejected-2 rejected, end-other neither', () => {
  const a = ago(3 * DAY)
  const o = summarize(input({
    view: 'leader', days: 30, processes: [{ key: 'p', name: 'Quy trình P' }],
    instances: ['end-approved-2', 'end-rejected-2', 'end-other'].map((endActivityId, i) => inst({ id: `x${i}`, startTime: a, endTime: after(a, HOUR), endActivityId })),
  }))
  const row = o.table!.find((r) => r.key === 'p')!
  assert.deepEqual([row.completed, row.rejected], [1, 1])
})

// Spec 7: every figure of summarize opens into the records it counts, computed by the same code.
const rich = (view: OverviewView) => {
  const a = ago(3 * DAY)
  const b = ago(5 * DAY)
  const p = ago(40 * DAY)
  return input({
    view, username: 'canbo', roles: ['ctsv'], days: 30,
    processes: view === 'requester' ? [] : [{ key: 'p', name: 'Quy trình P' }, { key: 'q', name: 'Quy trình Q' }],
    instances: [
      inst({ id: 'run', title: null, startTime: a, trail: [row({ at: ago(2 * DAY) }), row({ by: 'khac', at: ago(DAY) })] }),
      inst({ id: 'a', startTime: a, endTime: after(a, 20.5 * HOUR), endActivityId: 'end-approved', reviewed: true, aiVerdict: 'can-luu-y', trail: [row({ at: ago(100 * DAY) })] }),
      inst({ id: 'b', startTime: b, endTime: after(b, 10 * HOUR), endActivityId: 'end-rejected', aiVerdict: 'khong-du-dieu-kien' }),
      inst({ id: 'neg', startTime: b, endTime: ago(6 * DAY), endActivityId: 'end-approved', aiVerdict: 'hop-le' }),
      inst({ id: 'c', startTime: ago(2 * DAY), aiVerdict: 'hop-le' }),
      inst({ id: 'prev', startTime: p, endTime: after(p, HOUR), endActivityId: 'end-approved' }),
      inst({ id: 'out', processKey: 'x', startTime: a, endTime: after(a, HOUR), endActivityId: 'end-approved', trail: [row()] }),
    ],
    tasks: [
      task({ id: 't1', processInstanceId: 'run', name: 'Duyệt', createTime: ago(4 * DAY) }),
      task({ id: 't2', processInstanceId: 'a', name: 'Duyệt', aiVerdict: 'can-luu-y' }),
      task({ id: 't3', processInstanceId: 'b', name: 'Bổ sung', review: false }),
      task({ id: 'tout', processKey: 'x', processInstanceId: 'out' }),
    ],
    documents: [
      doc({ id: 'd1', issued_at: ago(DAY) }), doc({ id: 'd2', issued_at: ago(40 * DAY) }), doc({ id: 'd3', process_key: 'x' }),
      doc({ id: 'd4', holder_id: 'canbo', status: 'hop-le' }), doc({ id: 'd5', holder_id: 'canbo', status: 'da-thu-hoi' }),
    ],
    quotas: view === 'leader' ? [{ don_vi: 'hcth', han_muc: 10, da_duyet: 300, con_lai: -290 }] : null,
  })
}
const COLUMNS = ['running', 'overdue', 'completed', 'approved', 'rejected', 'avgHours', 'aiWarnRate'] as const

test('lineageOf: every card and table figure equals what summarize shows, with that many members', () => {
  for (const view of VIEWS) {
    const inp = rich(view)
    const s = summarize(inp)
    for (const c of s.cards) {
      const l = lineageOf(inp, c.id)!
      assert.equal(l.value, c.value, `${view} ${c.id}`)
      assert.equal(l.members.length, c.value, `${view} ${c.id}`)
      assert.deepEqual(l.previous, c.trend ? { value: c.trend.prev } : null, `${view} ${c.id}`)
      assert.ok(l.rule.length > 0 && l.label === c.label)
    }
    for (const r of s.table ?? []) {
      for (const k of COLUMNS) assert.equal(lineageOf(inp, `process.${k}`, { process: r.key })!.value, r[k], `${view} ${r.key} ${k}`)
    }
    assert.equal(lineageOf(inp, 'process.running', { process: 'p' }) === null, view === 'requester')
  }
})

test('lineageOf: nothing outside the scope is a member', () => {
  for (const view of ['reviewer', 'leader', 'admin'] as OverviewView[]) {
    const inp = rich(view)
    const ids = [...summarize(inp).cards.map((c) => c.id)].flatMap((id) => lineageOf(inp, id)!.members.map((m) => m.id))
    assert.ok(!ids.includes('out') && (view === 'reviewer' || !ids.includes('tout')), view)
  }
})

test('lineageOf: links only to the viewer\'s own requests and tasks, never a document id', () => {
  const req = rich('requester')
  const hrefs = (inp: OverviewInput, id: string) => lineageOf(inp, id)!.members.map((m) => m.href)
  assert.ok(hrefs(req, 'running').length > 0 && hrefs(req, 'running').every((h) => /^#\/de-nghi\//.test(h!)))
  assert.ok(hrefs(req, 'finished').every((h) => /^#\/de-nghi\//.test(h!)))
  assert.deepEqual(hrefs(req, 'supplement'), ['#/viec/t3'])
  // For anybody else the route asks which of them open, by the case behind each.
  assert.ok(lineageOf(rich('reviewer'), 'waiting')!.members.every((m) => m.href === null && m.caseId !== undefined))
  const lead = rich('leader')
  assert.ok(lineageOf(lead, 'stale')!.members.length > 0)
  for (const id of ['stale', 'running', 'finished']) assert.ok(lineageOf(lead, id)!.members.every((m) => m.href === null && 'caseId' in m))
  for (const [inp, id] of [[req, 'validDocs'], [rich('reviewer'), 'issued'], [lead, 'issued']] as [OverviewInput, string][]) {
    const m = lineageOf(inp, id)!.members
    assert.ok(m.length > 0 && m.every((x) => x.id === null && x.href === null))
  }
  const stale = lineageOf(lead, 'stale')!.members[0]
  assert.equal(stale.note, 'quá 3 ngày')
  assert.equal(stale.title, 'Duyệt · Quy trình P')
})

test('lineageOf: average hours and AI warning members', () => {
  const inp = rich('leader')
  const avg = lineageOf(inp, 'process.avgHours', { process: 'p' })!
  assert.deepEqual(avg.members.map((m) => m.id).sort(), ['a', 'b'])
  assert.equal(avg.members.find((m) => m.id === 'a')!.note, '20,5 giờ')
  assert.equal(avg.unit, 'hours')
  assert.ok(avg.period)
  const warn = lineageOf(inp, 'process.aiWarnRate', { process: 'p' })!
  assert.deepEqual(warn.ratio, { counted: 2, of: 5 })
  assert.equal(warn.value, 40)
  assert.deepEqual(warn.members.map((m) => m.note).sort(), ['Cần xem kỹ', 'Không đủ điều kiện'])
  const none = lineageOf(inp, 'process.aiWarnRate', { process: 'q' })!
  assert.deepEqual([none.value, none.members, none.ratio], [null, [], { counted: 0, of: 0 }])
  assert.equal(lineageOf(inp, 'process.running', { process: 'p' })!.period, null)
})

test('lineageOf: unknown figures, another view\'s cards and unknown processes or units are null', () => {
  const lead = rich('leader')
  for (const id of ['constructor', 'x', '__proto__', 'process.constructor', 'waiting', 'quota']) assert.equal(lineageOf(lead, id, { process: 'p' }), null, id)
  assert.equal(lineageOf(lead, 'process.running'), null)
  assert.equal(lineageOf(lead, 'process.running', { process: 'zzz' }), null)
  assert.equal(lineageOf(lead, 'process.running', { process: 'constructor' }), null)
  assert.equal(lineageOf(rich('requester'), 'process.running', { process: 'p' }), null)
  assert.equal(lineageOf(lead, 'quota.used', { unit: 'khac' }), null)
  assert.equal(lineageOf(lead, 'quota.used'), null)
  for (const view of ['requester', 'reviewer', 'admin'] as OverviewView[]) assert.equal(lineageOf({ ...rich(view), quotas: [{ don_vi: 'hcth', da_duyet: 1 }] }, 'quota.used', { unit: 'hcth' }), null)
})

test('lineageOf: the quota figure and the quota row code', () => {
  const lead = rich('leader')
  assert.equal(summarize(lead).quotas![0].code, 'hcth')
  const q = lineageOf(lead, 'quota.used', { unit: 'hcth' })!
  assert.equal(q.value, 300)
  assert.equal(q.unit, 'vnd')
  assert.deepEqual([q.members, q.period, q.previous], [[], null, null])
  assert.equal(q.sources.length, 3)
})

test('lineageOf: a limited read has no previous value; every rule is a sentence in the organization\'s words', () => {
  const lim = { ...rich('leader'), limited: true }
  assert.equal(lineageOf(lim, 'finished')!.limited, true)
  for (const view of VIEWS) {
    const inp = { ...rich(view), limited: true }
    for (const id of TRENDED[view]) assert.equal(lineageOf(inp, id)!.previous, null, `${view} ${id}`)
    assert.ok(TRENDED[view].every((id) => lineageOf(rich(view), id)!.previous !== null))
  }
  const words = { ...DEFAULT_TERMS, hoSo: 'hồ sơ vụ việc' }
  assert.match(lineageOf({ ...rich('leader'), terms: words }, 'running')!.rule, /hồ sơ vụ việc/)
  for (const view of VIEWS) {
    const inp = rich(view)
    for (const c of summarize(inp).cards) assert.ok(lineageOf(inp, c.id)!.rule.length > 10)
  }
  assert.equal(LINEAGE_ITEMS, 50)
})

test('lineageOf: members are newest first and a decision names its request', () => {
  const m = lineageOf(rich('reviewer'), 'handled')!.members
  assert.deepEqual(m.map((x) => [x.kind, x.id, x.note, x.href]), [['quyetDinh', 'run', 'đã duyệt', null]])
  const done = lineageOf(rich('leader'), 'finished')!.members
  assert.deepEqual(done.map((x) => x.id), ['a', 'b', 'neg'].sort((x, y) => Date.parse(done.find((d) => d.id === y)!.at!) - Date.parse(done.find((d) => d.id === x)!.at!)))
})

test('the overview explains each figure with the same sentences as the source dialog', () => {
  const out = summarize(input())
  assert.match(out.explain.running, /chưa kết thúc/)
  assert.match(out.explain.stale, /72 giờ/)
  assert.match(out.explain.finished, /có kết quả trong kỳ.*Không tính hồ sơ đã rút lại/)
  assert.match(out.explain['process.avgHours'], /từ lúc gửi đến lúc kết thúc/)
  assert.match(out.explain['quota.used'], /phiếu phê duyệt/)
  for (const c of out.cards) assert.ok(out.explain[c.id], c.id)
})

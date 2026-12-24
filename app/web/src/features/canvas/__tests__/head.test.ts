// SPDX-License-Identifier: Apache-2.0
// "Trưởng đơn vị của người gửi": one choice sets the approver and the lookup it needs, once, on every way to the step.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import { checkGraph } from '../../../../../server/canvas/check.ts'
import { prepareGraph } from '../../../../../server/canvas/model.ts'
import { whoOf } from '../../../../../server/canvas/sentences.ts'
import { SOURCES } from '../../../../../test/support/test-sources.ts'
import { words } from '../../../core/terms.ts'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { graphFromTemplate } from '../model/app-workspace.ts'
import { headGaps, headOps, isHead } from '../model/head.ts'
import { applyOps } from '../model/ops.ts'
import type { ApprovalNode, CanvasCatalog, CanvasGraph } from '../model/types.ts'

const roles = ['nhan-vien', 'hanh-chinh', 'ban-giam-doc'].map((ma) => ({ ma, ten: ma }))
const catalog = { roles, sources: Object.values(SOURCES) } as unknown as CanvasCatalog
const template = (id: string) => applicationTemplates.find((m) => m.id === id)!
const approval = (g: CanvasGraph) => g.nodes.find((n): n is ApprovalNode => n.kind === 'approval')!
const plain = (id = 'nghi-phep') => graphFromTemplate(template(id), 'hanh-chinh', null, template(id).steps.map(() => 'hanh-chinh'))

test('a template with the head of the unit passes the server check', () => {
  const g = graphFromTemplate(template('nghi-phep'), 'hanh-chinh', null, [null, 'hanh-chinh'], catalog)
  const ready = prepareGraph({ ...g, process: { ...g.process, key: 'nghi-phep', keySource: 'imported' } } as never, { sources: SOURCES } as never)
  const { findings } = checkGraph(ready as never, { sources: SOURCES, roles: roles.map((r) => r.ma) } as never) as { findings: { severity: string; message: string }[] }
  assert.deepEqual(findings.filter((f) => f.severity === 'error').map((f) => f.message), [])
  assert.equal(whoOf(approval(g), g, { roles, sources: SOURCES, words } as never), 'Trưởng đơn vị của người gửi')
  assert.equal(isHead(g, approval(g).props.groupFrom), true)
})

test('the lookup is made once and a second approver uses it', () => {
  const g = plain('thiet-bi'), id = approval(g).id
  const once = applyOps(g, headOps(g, catalog, id)!)
  assert.deepEqual([once.lookups.length, once.nodes.filter((n) => n.kind === 'lookup').length], [1, 1])
  assert.deepEqual(headOps(once, catalog, id)!.map((o) => o.op), ['setProps', 'setProps'])
})

test('without such data nothing is set and the reason is said; units and people that lack something are named', () => {
  const none = { ...catalog, sources: [SOURCES.students] } as unknown as CanvasCatalog
  assert.equal(headOps(plain(), none, approval(plain()).id), null)
  assert.match(headGaps(none)[0]!.text, /chưa có danh sách nhân sự/)
  assert.throws(() => graphFromTemplate(template('nghi-phep'), 'hanh-chinh', null, [null, 'hanh-chinh'], none), /chưa có danh sách nhân sự/)
  assert.deepEqual(headGaps(catalog), [])
  const org = { units: 3, unitsWithoutHead: [{ ma: 'kho', ten: 'Kho' }], usersWithoutUnit: 2, rolesWithoutHolder: [], myGroups: [], canManageOrg: false }
  assert.deepEqual(headGaps({ ...catalog, org }).map((x) => x.text), ['2 người chưa thuộc đơn vị nào: đề nghị của họ sẽ không tới ai.', '1 đơn vị chưa có trưởng (Kho): đề nghị từ đó chuyển tới Ban Giám đốc.'])
})

test('the approval settings offer it first, set it in one step, and show it as chosen', async () => {
  let g = plain()
  const props = () => ({ graph: g, node: approval(g), catalog, dataMap: {}, findings: [], userRoles: [], onOps: (ops: never) => { g = applyOps(g, ops) } })
  const page = await mountSfc('features/canvas/forms/ApprovalForm.vue', props())
  assert.match(page.text, /Trưởng đơn vị của người gửi.*Một nhóm.*Theo một cột của bước Tra dữ liệu.*Cần một bước Tra dữ liệu/s)
  await page.change('i-who-head', true)
  assert.equal(isHead(g, approval(g).props.groupFrom), true)
  const after = await mountSfc('features/canvas/forms/ApprovalForm.vue', props())
  assert.deepEqual([after.need('i-who-head').props.checked, after.need('i-who-fixed').props.checked, after.need('i-who-from').props.checked], [true, false, false])
  const bare = await mountSfc('features/canvas/forms/ApprovalForm.vue', { ...props(), graph: plain(), node: approval(plain()), catalog: { ...catalog, sources: [] } })
  assert.equal(bare.need('i-who-head').props.disabled, true)
  assert.match(bare.text, /chưa có danh sách nhân sự/)
})

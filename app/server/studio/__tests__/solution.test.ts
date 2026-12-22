// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { graphToPackage } from '../../canvas/write.ts'
import { packageToGraph } from '../../canvas/read.ts'
import { checkGraphShape } from '../../canvas/shape.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { isWorkspace, workspaceOf } from '../workspace.ts'
import { templates } from '../templates.ts'
import { instantiate, isSolution, solutionFromGraph } from '../solution.ts'

for (const m of templates) test(m.id + ' binds locally, compiles, reopens and exports without grants', () => {
  const graph = instantiate(m,'manager','starter',m.steps.map((_,i) => 'team-'+i))
  const shape = checkGraphShape(graph)
  assert.deepEqual(shape.findings, [])
  const { bpmn } = graphToPackage(graph,{ sources:{} })
  validatePackage({bpmn,dmns:[]},{})
  const { graph: reopened } = packageToGraph({ bpmn, dmns:[] },{sources:{},templates:[]})
  assert.equal(reopened.viewOnly,null)
  assert.deepEqual(reopened.process.workspace,m.workspace)
  assert.deepEqual(solutionFromGraph(reopened,m.id,m.version),m)
  assert.throws(() => instantiate(m,'manager','',[]))
  const broken = bpmn.replace('"version":2','"version":7').replace('&quot;version&quot;:2','&quot;version&quot;:7')
  assert.throws(() => validatePackage({bpmn:broken,dmns:[]},{}))
})
test('reject malformed, duplicate, active and local data', () => {
  const m = templates[0]
  for (const extra of [{blocks:[]},{blocks:['tasks','tasks']},{blocks:['tasks','eval']},{url:'http://example.com'},
    {registers:['../admin']},{workflows:['#']},{open:'popup'},{create:'${bad}'}]) {
    const workspace = {...m.workspace,...extra}
    assert.equal(isWorkspace(workspace),false)
    assert.equal(workspaceOf({giaoDien:JSON.stringify(workspace)}),undefined)
  }
  for (const extra of [{password:'x'},{steps:[m.start]},{steps:[]},{workspace:{...m.workspace,workflows:['other']}},
    ...[{audience:['ke-toan']},{blocks:[{id:'r',type:'register',register:'00000000-0000-4000-8000-000000000000'}]}].map(x =>
      ({workspace:{...m.workspace,pages:[{id:'p',kind:'custom',title:'Trang',audience:[],nav:true,blocks:[],...x}]}}))])
    assert.equal(isSolution({...m,...extra}),false)
})

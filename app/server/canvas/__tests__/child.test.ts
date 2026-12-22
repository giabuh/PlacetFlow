// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { childBlocks, extractChild, transfer } from '../child.ts'
import { imported } from '../../studio/enrollment/application.ts'
import { example } from '../../studio/enrollment/manifest.ts'
import { paymentPage } from '../../studio/enrollment/payment.ts'

const group = {id:'nhom1',name:'Xử lý',nodes:['placement','payment'],auto:false,collapsed:true}
const graph = () => imported({...example(),payment:paymentPage()}).graph
test('staff group snapshot follows wires, isolates data, clears local assignments and stays independent', () => {
  const source = graph()
  for (const node of source.nodes) if (node.kind === 'staff') node.props.groups = ['local']
  const v1 = extractChild(source,group,'1.0.0',['title'],['lop'])
  assert.deepEqual(transfer(v1,'input',{title:'A',fee:123}),{title:'A'})
  assert.deepEqual(transfer(v1,'output',{receipt:'private',lop:'A1'}),{lop:'A1'})
  assert.throws(() => transfer(v1,'input',{title:42}))
  assert.throws(() => transfer(v1,'output',{}))
  source.nodes.find(n => n.id === 'payment')!.name = 'New'
  const v2 = extractChild(source,group,'2.0.0',[],[])
  assert.equal(v2.steps[0].name,'New')
  assert.equal(v1.steps[0].name,'Thu học phí')
  const copy = childBlocks(v1)
  assert.ok(copy.nodes.every(n => n.props.groups === null))
  assert.equal(copy.groups[0].collapsed,true)
  assert.equal(copy.nodes[1].props.fields[0].id,'lop')
  assert.ok(!JSON.stringify(v1).includes('local'))
})
test('child conversion rejects cycles, unsupported steps, unknown ports and repeated IDs', () => {
  const source = graph()
  assert.throws(() => extractChild(source,group,'latest',[],[]))
  assert.throws(() => extractChild(source,group,'1.0.0',['private'],[]))
  assert.throws(() => extractChild(source,group,'1.0.0',[],['fee']))
  assert.throws(() => extractChild(source,{...group,nodes:['payment','payment']},'1.0.0',[],[]))
  assert.throws(() => extractChild(source,{...group,nodes:['start','payment']},'1.0.0',[],[]))
  const loop = graph()
  loop.edges.push({id:'cycle',source:'placement',port:'out',target:'payment',label:''})
  assert.throws(() => extractChild(loop,group,'1.0.0',[],[]))
})

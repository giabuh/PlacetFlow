// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { checks, simulateJoin } from '../parallel.ts'
import { compile, imported, portable } from '../application.ts'
import { example, requirementsFor, validPayment } from '../manifest.ts'
import { paymentPage } from '../payment.ts'
import { releasedPage } from '../routes.ts'

test('a refusal also waits for the other reviewer before closing', () => {
  assert.deepEqual(simulateJoin({}).active,checks)
  for (const step of checks)
    for (const choice of ['yes','no'] as const)
      assert.deepEqual(simulateJoin({[step]:choice}), { active:checks.filter(s => step !== s),next:'waiting' })
  assert.equal(simulateJoin({reviewTwo:'yes',reviewOne:'yes'}).next,'payment')
  assert.equal(simulateJoin({reviewOne:'yes',reviewTwo:'no'}).next,'closed')
  assert.equal(simulateJoin({reviewTwo:'yes',reviewOne:'no'}).next,'closed')
  assert.equal(simulateJoin({reviewOne:'no',reviewTwo:'no'}).next,'closed')
})

test('parallel requires a bundled child, two distinct local groups and a clean import', async () => {
  assert.equal(validPayment({...paymentPage(),parallel:true}),false)
  const m = example()
  m.payment = { ...paymentPage(), child:true, parallel:true }
  m.requirements = requirementsFor(m.page,m.payment)
  const source = imported(m)
  assert.deepEqual(source.reviewers,['',''])
  source.reviewers = ['local-a','local-a']
  const payment = source.graph.nodes.find(n => n.id === 'payment')
  assert.ok(payment?.kind === 'staff')
  payment.props.groups = ['billing']
  assert.throws(() => compile(source,'pfapp-0123456789abcdef'),/khác nhau/)
  source.reviewers = ['local-a','local-b']
  assert.deepEqual(portable(source),m)
  const get = async <T>() => [{source}] as T
  const page = (step:string) => releasedPage(get,'svc','pfapp-0123456789abcdef:1:123',step,['local-a','local-b'])
  await assert.rejects(page('reviewTwo'),/độc lập/)
  assert.equal((await page('reviewOne'))?.step,'reviewOne')
})

// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { drainInspections } from '../../../app/server/registers/automation.ts'
import { buildApp } from '../../../app/server/index.ts'
const db = 'http://' + readFileSync(process.env.STUDIO_TEST_DIR + '/db', 'utf8').trim()
for (let i = 0; i < 40; i++) {
  if (await fetch(db + '/register_book').then(r => r.ok).catch(() => false)) break
  await delay(250)
}
const deps = {
  logger: false, live: { publish() {} }, ekgSync: { start() {}, touch() {}, run: async () => ({}) },
  verifyUser: async h => {
    const id = h.slice(7)
    return { id, username: id, name: id, azp:id+'-client', roles: id.startsWith('admin') ? ['quan-tri-quy-trinh'] : [id] }
  },
  verifyPlugin: async header => ({ pluginId: header.slice(7), clientId:'plugin-'+header.slice(7) }),
  bffToken: async () => 'svc',
  idp: async () => ({ status: 404, body: null }),
  gw: async (_, path, { method = 'GET', body, prefer } = {}) => {
    if (!/^\/data\/(register_|rpc\/register_|vai_tro|ns_)/.test(path)) return []
    const res = await fetch(db + path.slice(5), { method, headers: {
      'Content-Type': 'application/json', Prefer: prefer || 'return=representation',
    }, body: JSON.stringify(body) })
    if (!res.ok) throw new Error(await res.text())
    return res.json()
  },
}
const app = await buildApp(deps)
const issue = (id, payload, user = 'admin') => app.inject({ method: payload ? 'POST' : 'GET',
  url: '/api/registers' + (id ? '/' + id : ''), payload, headers: { authorization: 'Bearer ' + user } })
async function call(id, payload?, user = 'admin', status = 200) {
  const r = await issue(id, payload, user)
  assert.equal(r.statusCode, status, r.body.slice(0, 220))
  return r.json()
}
try {
  const def = { name: 'Thiết bị', fields: [{ name: 'Ghi chú', type: 'text' }, { name: 'Trạng thái', type: 'status' }] }
  await call('', def, 'ctsv', 403)
  const parent = await call('', { ...def, name: 'Đội' })
  const insert = (text, revision = 1) => ({ action: 'insert', text, confirm: true, revision })
  await call(parent.id, insert('Mã,Ghi chú\nIT,Hỗ trợ'))
  const { id } = await call('', { ...def, parent: parent.id })
  await call(id, undefined, 'admin2', 404)
  const batch = insert('Mã,Mã liên kết,Ghi chú\nA,IT,"A, B"\nB,IT,X')
  const invalid = { ...batch, text: batch.text + '\na,wrong,duplicate' }
  const { rows } = await call(id, { ...invalid, action: 'preview' })
  assert.equal(rows[2].errors.length, 2)
  await call(id, invalid, 'admin', 400)
  assert.equal((await call(id)).rows.length, 0)
  const race = await Promise.all([issue(id, batch), issue(id, batch)])
  assert.deepEqual(race.map(r => r.statusCode).sort(), [200, 409], race.map(r => r.body).join())
  const sheet = await call(id)
  assert.equal(sheet.rows[0].linked, sheet.rows[1].linked)
  assert.equal(sheet.rows[0].fields[0], 'A, B')
  const edit = { action: 'edit', column: 0, id: sheet.rows[0].id, revision: 3, value: 'Đã sửa' }
  const share = { action: 'share', readers: ['sinh-vien'], editor: 'ctsv', revision: 2 }
  await call(id, share)
  assert.equal((await call(id, undefined, 'ctsv')).rows[0].linked, null)
  await call(id, edit, 'sinh-vien', 403)
  await call(id, { ...edit, column: 1 }, 'ctsv', 403)
  await call(id, { ...edit, action: 'confirm', column: 1 }, 'ctsv', 403)
  await call(id, edit, 'ctsv')
  await call(id, { ...edit, column: 1, revision: 4, action: 'confirm', value: 'Đã xác nhận', confirm: true, reason: 'Kiểm tra' })
  assert.deepEqual((await call(id)).rows[0].fields, ['Đã sửa', 'Đã xác nhận'])
  const stock = await call('', { name:'Kho', fields:[{ name:'Số lượng', type:'number', required:true }, { name:'Ngày nhập', type:'date' }] })
  const excel = insert('\uFEFFNgày nhập;Ghi chú;Mã;SL\r\n15/03/2025;"a; b";K1;1.200\r\n5/1/2025;;K2;1.200,5\r\n')
  assert.deepEqual((await call(stock.id, { ...excel, action:'preview' })).columns, [2, null, 0])
  await call(stock.id, excel, 'admin', 400)
  await call(stock.id, { ...excel, columns:[2, 3, 0] })
  assert.deepEqual((await call(stock.id)).rows.map(r => r.fields), [[1200, '2025-03-15'], [1200.5, '2025-01-05']])
  console.log('An Excel sheet with Vietnamese numbers, days and separator kept its meaning in PostgreSQL.')
  const shop = await call('', { name:'Khoa', fields:[{ name:'Tên', type:'text', required:true }, { name:'Nhóm', type:'team' }] })
  const own = (revision, body, user = 'admin', status = 200) => call(shop.id, { revision, ...body }, user, status)
  const pasted = { action:'insert', text:'Mã\tTên\tNhóm\nA\tMáy A\tctsv\nB\tMáy B\t\nC\tMáy C\tnhóm lạ', confirm:true }
  await own(1, pasted, 'admin', 400)
  await own(1, { ...pasted, good:true })
  await own(2, { ...share, revision:2 })
  await own(3, { action:'rename', name:'Kho' }, 'ctsv', 403)
  await own(3, { action:'rename', name:'Kho thiết bị' })
  const columns = [{ name:'Tên máy' }, { name:'Nhóm' }, { name:'Giá mua', type:'number' }]
  await own(4, { action:'columns', fields:columns })
  await own(4, { action:'columns', fields:columns }, 'admin', 409)
  const first = (await call(shop.id)).rows[0]
  await own(5, { action:'edit', id:first.id, column:2, value:'1.200' })
  await own(6, { action:'columns', fields:columns.map((c, i) => ({ ...c, hidden:i === 2 })) })
  assert.deepEqual((await call(shop.id, undefined, 'ctsv')).rows.map(r => r.fields), [['Máy A', 'ctsv', ''], ['Máy B', '', '']])
  assert.equal((await call(shop.id)).rows[0].fields[2], 1200)
  await own(7, { action:'fill', column:1, value:'phong-a' })
  await own(8, { action:'code', id:first.id, code:'b' }, 'admin', 409)
  await own(8, { action:'code', id:first.id, code:'A-01' })
  const twice = await Promise.all([1, 2].map(() => issue(shop.id, { revision:9, action:'remove', id:first.id, confirm:true })))
  assert.deepEqual(twice.map(r => r.statusCode).sort(), [200, 409], 'two presses delete once')
  await own(10, { action:'retire', confirm:true })
  await call(shop.id, undefined, 'ctsv', 404)
  assert.equal((await call('')).find(b => b.id === shop.id).retired, true)
  await own(11, { action:'reopen', confirm:true })
  assert.deepEqual((await call(shop.id, undefined, 'ctsv')).rows.map(r => [r.code, r.fields[1]]), [['B', 'phong-a']])
  assert.deepEqual((await call(shop.id + '/history')).map(c => c.action), ['reopen', 'retire', 'remove', 'code', 'fill', 'columns', 'edit', 'columns', 'rename', 'share', 'insert'])
  await call(shop.id + '/history', undefined, 'ctsv', 403)
  console.log('Rename, columns, code, one group for all, deletion, retirement and history passed.')
  await call(id, { ...share, revision: 5, readers: [], editor: null })
  await call(id, undefined, 'ctsv', 404)
  const assets = await call('', { name:'Thiết bị', fields: [
    { name:'Đội phụ trách', type:'text', required:true }, { name:'Ngày kiểm tra', type:'date', required:true },
    { name:'Ghi chú', type:'text' }, { name:'Sử dụng', type:'lifecycle' }] })
  const asset = (body, user='admin', status=200) => call(assets.id,body,user,status)
  await asset(insert('Mã,Đội phụ trách,Ngày kiểm tra,Ghi chú,Sử dụng\nA,IT,2026-12-01,X,Đã ngừng sử dụng'),'admin',400)
  await asset(insert('Mã,Đội phụ trách,Ngày kiểm tra,Ghi chú\nA,IT,2026-12-01,X'))
  await asset(share)
  const machine = (await asset(undefined)).rows[0]
  const update = { ...edit, column:2, id:machine.id }
  await asset(update,'ctsv')
  const request = { action:'request-retirement', id:machine.id, column:3, revision:4, reason:'Máy hỏng', confirm:true }
  await asset({ ...request, action:'edit', value:'Đã ngừng sử dụng' },'admin',403)
  await asset({ ...request, action:'confirm', value:'Đã ngừng sử dụng' },'admin',403)
  await asset({ ...request, reason:'' },'ctsv',400)
  await asset(request,'sinh-vien',403)
  await asset(request,'admin',403)
  await asset(request,'ctsv')
  assert.equal((await asset(undefined)).rows[0].retirement_reason,'Máy hỏng')
  assert.equal((await asset(undefined,'sinh-vien')).rows[0].retirement_reason,undefined)
  const approve = { ...request, revision:5, action:'approve-retirement', reason:'Hết hạn' }
  await asset(approve,'ctsv',403)
  await asset({ ...approve, action:'decline-retirement' })
  assert.equal((await asset(undefined)).rows[0].fields[3],'Đang sử dụng')
  await asset({ ...request, revision:6 },'ctsv')
  await asset({ ...approve, revision:7 })
  await asset({ ...approve, revision:7 },'admin',409)
  await asset({ ...request, revision:8 },'ctsv',403)
  const retired = (await asset(undefined)).rows[0]
  assert.equal(retired.id,machine.id)
  assert.deepEqual(retired.fields,['IT','2026-12-01','Đã sửa','Đã ngừng sử dụng'])
  console.log('Equipment import, editor note, request, rejection, approval, audit and duplicate protection passed.')
  const template = { format:'placetflow-resource/1', id:'asset-table',version:'1.0.0', title:'Mẫu máy',
    fields:assets.fields,kind:'automation',inspection:{due:1,team:0} }
  await call('',{template},'ctsv',403)
  await call('',{template:{...template,rows:[{code:'leak'}]}},'admin',400)
  const blank = await call('',{name:'Tên nội bộ',template,readers:['ctsv'],parent:assets.id})
  const copy = await call(blank.id)
  assert.deepEqual(copy.template,template)
  assert.deepEqual(copy.rows,[])
  assert.equal(copy.parent,null)
  assert.deepEqual(copy.readers,[])
  assert.equal((await call(blank.id+'/inspection')).config,null)
  await call(blank.id,undefined,'ctsv',404)
  await call(blank.id,{...share,revision:1})
  const localRule = {due:1,team:0,api:null,webhook:null,plugin:null,data:false,workflow:false,schedule:{zone:'UTC',time:'23:58'}}
  await call(blank.id+'/inspection',{version:0,config:localRule})
  const incoming = structuredClone(template)
  incoming.title = 'Theo dõi máy'
  incoming.version = '1.1.0'
  incoming.fields[2].name = 'Nhận xét'
  incoming.inspection.team = 2
  const upgrade = {action:'upgrade',revision:2,template:incoming}
  await call(blank.id,upgrade,'ctsv',403)
  await call(blank.id,upgrade,'admin',400)
  await call(blank.id,{...upgrade,choices:{title:'local'}})
  await call(blank.id,{...upgrade,choices:{title:'incoming'}},'admin',409)
  const updated = await call(blank.id)
  assert.equal(updated.name,'Tên nội bộ')
  assert.equal(updated.fields[2].name,'Nhận xét')
  assert.equal(updated.editor,'ctsv')
  assert.deepEqual((await call(blank.id+'/inspection')).config,localRule)
  assert.equal((await call(blank.id,undefined,'ctsv')).template,undefined)
  await call(blank.id,{action:'restore-template',revision:3})
  assert.deepEqual((await call(blank.id)).template,template)
  await call(blank.id,{action:'detach',revision:4})
  assert.equal((await call(blank.id)).template,undefined)
  await call(blank.id,{action:'restore-template',revision:5})
  assert.deepEqual((await call(blank.id)).template,template)
  await call(blank.id+'/inspection',{version:1,config:null})
  console.log('Three-way merge, explicit conflicts, unchanged grants and schedule, detach and restore passed.')
  console.log('Hub register template created a private, empty book with no running schedule.')
  const machines = await call('', { name:'Kiểm tra máy',fields:assets.fields })
  const source = machines.id
  await call(source,insert('Mã,Đội phụ trách,Ngày kiểm tra,Ghi chú\nA,ctsv,2020-12-01,X\nB,bad,2020-12-02,Y\nC,ctsv,2099-01-01,Z'))
  await call(source,share)
  const inspect = source + '/inspection'
  const config = { due:1,team:0,api:'ctsv-client',webhook:'admin-client',plugin:{id:'maintenance',version:'1.0.0'},
    data:true,workflow:true,schedule:{zone:'Asia/Ho_Chi_Minh',time:'00:00'} }
  const setup = { version:0,config }
  await call(inspect,setup,'ctsv',403)
  await call(inspect,{ ...setup,config:{...config,due:0} },'admin',400)
  await call(inspect,{ ...setup,config:{...config,plugin:{...config.plugin,version:'2.0.0'}} },'admin',409)
  assert.equal((await call(inspect,setup)).version,1)
  await call(inspect,setup,'admin',409)
  assert.deepEqual((await call(inspect)).config,config)
  const event = { day:'2020-12-31', occurrence:'demo-001' }
  await call(inspect+'/manual',{...event,day:'2025-02-29'},'admin',400)
  await call(inspect+'/manual',{...event,actor:'admin'},'ctsv',400)
  await call(inspect+'/manual',event,'sinh-vien',403)
  for (const src of ['schedule','workflow','data','plugin']) await call(inspect+'/'+src,event,'admin',403)
  const runs = await Promise.all([call(inspect+'/manual',event),call(inspect+'/manual',event)])
  assert.deepEqual(runs.map(r => r.duplicate).sort(),[false,true])
  assert.deepEqual(runs.find(r => !r.duplicate),{due:2,created:1,unmatched:1,duplicate:false})
  await call(inspect+'/manual',{...event,day:'2020-12-30'},'admin',409)
  await call(inspect+'/api',event,'admin',403)
  await call(inspect+'/webhook',event,'ctsv',403)
  assert.equal((await call(inspect+'/api',event,'ctsv')).created,0)
  assert.equal((await call(inspect+'/webhook',event)).created,0)
  async function plugin(id) {
    return app.inject({method:'POST',url:'/api/plugin/registers/'+inspect,payload:event,headers:{authorization:'Bearer '+id}})
  }
  assert.equal((await plugin('other')).statusCode,403)
  assert.equal((await plugin('maintenance')).statusCode,200)
  assert.deepEqual((await call('notices',undefined,'ctsv')).map(n => n.code),['A'])
  assert.deepEqual(await call('notices',undefined,'sinh-vien'),[])
  const item = (await call(source)).rows[0].id
  await call(source,{...update,id:item},'admin')
  await call(source,{...request,id:item},'ctsv')
  const batchResults = await Promise.all([drainInspections(deps),drainInspections(deps)])
  assert.equal(batchResults.flat().length,2)
  assert.deepEqual(await drainInspections(deps),[])
  assert.deepEqual(await call('notices',undefined,'ctsv'),[])
  await call(source,{...approve,id:item,action:'decline-retirement'})
  assert.ok((await call(inspect)).history.some(r => r.origin === 'manual' && r.result.created === 1))
  await call(inspect,undefined,'ctsv',403)
  const unresolved = (await call(inspect)).exceptions
  assert.deepEqual(unresolved.map(x => x.code),['B'])
  const retry = {item:unresolved[0].item,day:unresolved[0].due,version:1,revision:(await call(source)).revision,action:'retry'}
  const resolve = inspect+'/resolve'
  await call(resolve,retry,'ctsv',403)
  await call(resolve,{...retry,item},'admin',409)
  await call(resolve,{...retry,version:2},'admin',409)
  assert.equal((await call(resolve,retry)).unmatched,1)
  await call(source,{...edit,id:retry.item,revision:retry.revision,value:'ctsv'})
  await call(resolve,retry,'admin',409)
  retry.revision++
  const resumes = await Promise.all([call(resolve,retry),call(resolve,retry)])
  assert.deepEqual(resumes.map(x => x.duplicate).sort(),[false,true])
  assert.ok(resumes.every(x => x.due===1 && x.created===1))
  assert.deepEqual((await call(inspect)).exceptions,[])
  assert.deepEqual((await call('notices',undefined,'ctsv')).map(n => n.code),['A','B'])
  await call(source,{...edit,id:retry.item,revision:retry.revision,value:'invalid'})
  retry.revision++
  await call(inspect+'/manual',{...event,occurrence:'another'})
  await call(resolve,{...retry,action:'skip'})
  await call(resolve,retry,'admin',409)
  assert.deepEqual((await call(inspect)).exceptions,[])
  assert.equal((await call(inspect+'/manual',{...event,occurrence:'after-skip'})).due,1)
  assert.deepEqual((await call('notices',undefined,'ctsv')).map(n => n.code),['A'])
  await drainInspections(deps)
  console.log('Owner escalation, stale retry denial, simultaneous recovery, reconciliation and skip passed.')
  const headless = (await call('',{name:'Lịch độc lập',fields:assets.fields})).id
  await call(headless,insert('Mã,Đội phụ trách,Ngày kiểm tra,Ghi chú\nD,sinh-vien,2020-12-01,Không gửi ghi chú'))
  await call(headless,share)
  await call(headless+'/inspection',{version:0,config:{...config,data:false,workflow:false,webhook:null,api:null,plugin:null}})
  // D67: the head of a unit, somebody in it and a group of another unit.
  const kho = await call('',{name:'Tồn kho',fields:[{name:'Số lượng',type:'number'}]},'tp-kho')
  await call(kho.id,insert('Mã,Số lượng\nG1,12'),'tp-kho')
  await call(kho.id,undefined,'an',404)
  const open = {action:'share',readers:['phong-a'],editor:null,unit:'kho',unit_edit:false}
  await call(kho.id,{...open,revision:2,editor:'phong-a'},'tp-kho',400)
  await call(kho.id,{...open,revision:2,unit:'khac'},'tp-kho',400)
  assert.deepEqual((await call(kho.id,{...open,revision:2},'tp-kho')).sees,[{group:'don-vi:kho',others:1,me:true},{group:'phong-a',others:0,me:false}])
  const cell = {action:'edit',column:0,id:(await call(kho.id,undefined,'an')).rows[0].id,value:'10'}
  await call(kho.id,{...cell,revision:3},'an',403)
  await call(kho.id,{...open,revision:3,unit_edit:true},'tp-kho')
  await call(kho.id,{...cell,revision:4},'an')
  await call(kho.id,{...cell,revision:5},'phong-a',403)
  const [last] = await call(kho.id+'/history',undefined,'tp-kho')
  assert.deepEqual([last.details.before,last.details.after],[12,10])
  assert.ok((await fetch(db+'/ns_can_bo?ma_cb=eq.an',{method:'PATCH',headers:{'Content-Type':'application/json'},body:'{"don_vi":"khac"}'})).ok)
  await call(kho.id,undefined,'an',404)
  await call(kho.id,{...cell,revision:5},'an',404)
  console.log('A register for everybody in a unit: read, then edited, never by another unit, and lost at once by whoever left.')
  console.log('Manual, scoped API, webhook, plugin, data and retirement events, role-filtered notices and competing consumers passed.')
  console.log('Register creation, relationship, atomic import, concurrent writes, permissions, protected actions and revocation passed.')
} finally { await app.close() }

// SPDX-License-Identifier: Apache-2.0
import { rule, type Rule } from '../../server/registers/automation.ts'
import { registers, type Store } from '../../server/registers/service.ts'
import { lifecycle, type Book, type Entry } from '../../server/registers/model.ts'
import { roles } from './fixtures.ts'
const rules = new Map<string, { version:number; config:Rule | null }>()
const sent = new Set<string>()
const issues = new Map<string,{item:string;code:string;due:string;version:number;book:string}>()
const skipped = new Set<string>()
const books: Book[] = []
const rows = new Map<string, Entry[]>()
const store: Store = {
  roles: async () => roles().map(r => r.ma),
  books: async () => structuredClone(books),
  rows: async id => structuredClone(rows.get(id) ?? []),
  async create(def) {
    const b = { ...def, id: crypto.randomUUID(), revision: 1 }
    books.push(b)
    rows.set(b.id, [])
    return b
  },
  async apply(book, actor, change) {
    const b = books.find(x => x.id === book.id && x.revision === book.revision)
    if (!b) return false
    const data = rows.get(book.id)!
    if (change.action === 'insert') data.push(...change.data.map(r => ({ ...r, id: crypto.randomUUID() })))
    else if (change.action==='upgrade' || change.action==='detach' || change.action==='restore-template') {
      b.previous_template = change.action==='restore-template' ? null : {name:b.name,fields:b.fields,template:b.template}
      Object.assign(b,change.data)
    }
    else if (change.action === 'share') Object.assign(b, change.data)
    else if ('id' in change.data) {
      const id = change.data.id
      const row = data.find(r => r.id === id)!
      if (change.action === 'edit') row.fields = change.data.fields
      else {
        row.fields[change.data.column] = change.action === 'request-retirement' ? lifecycle.pending
          : change.action === 'approve-retirement' ? lifecycle.retired : lifecycle.active
        row.retirement_reason = change.action === 'request-retirement' ? change.data.reason : null
      }
    }
    b.revision++
    return true
  },
}
export function registerMock(route: string, get: boolean, body: unknown, id: string, roles: string[]) {
  if (new URLSearchParams(location.search).has('retirement') && !books.length) {
    const manager = roles.includes('quan-tri-quy-trinh')
    books.push({ id:'asset-demo', owner: manager ? id : 'asset-owner', reader:null, editor:'ctsv', parent:null,
      name:'Thiết bị', revision:1, fields:[{ name:'Ghi chú', type:'text', required:false }, { name:'Tình trạng', type:'lifecycle', required:true }] })
    rows.set('asset-demo', [{ id:'asset-1', code:'TB-01', linked:null, fields:['Máy in',manager ? lifecycle.pending : lifecycle.active],
      retirement_reason: manager ? 'Hỏng động cơ' : null }])
  }
  if (route === '/registers/notices') return []
  const book = books.find(b => b.id === route.split('/')[2])
  if (book && route.split('/')[3] === 'inspection' && book.owner === id) {
    const current = rules.get(book.id) ?? {version:0,config:null}
    if (get) return {...current,exceptions:[...issues.values()].filter(e => e.book===book.id && e.version===current.version)}
    const data = body as {config?:Rule; day?:string;action?:string;item?:string}
    if (route.endsWith('/resolve') && data.item && current.config) {
      const issue = issues.get(data.item)
      const row = rows.get(book.id)?.find(r => r.id === data.item)
      if (!issue || !row) throw new Error('Tải lại sổ.')
      const key = issue.item+issue.due
      if (data.action === 'skip') skipped.add(key+issue.version)
      else if (![book.editor,book.reader].includes(String(row.fields[current.config.team]))) return {unmatched:1}
      issues.delete(issue.item)
      if (data.action === 'skip' || sent.has(key)) return {created:0}
      sent.add(key)
      return {created:1}
    }
    if (route.endsWith('/manual') && current.config && data.day) {
      const config = current.config
      let due = 0, created = 0, unmatched = 0
      const life = book.fields.findIndex(f => f.type === 'lifecycle')
      for (const row of rows.get(book.id) ?? []) {
        if (life >= 0 && row.fields[life] !== lifecycle.active) continue
        const date = String(row.fields[config.due])
        if (!date || date > data.day) continue
        const key = row.id + date
        if (skipped.has(key+current.version)) continue
        due++
        if (![book.editor,book.reader].includes(String(row.fields[config.team]))) {
          unmatched++
          issues.set(row.id,{book:book.id,item:row.id,code:row.code,due:date,version:current.version})
        } else {
          issues.delete(row.id)
          if (!sent.has(key)) { sent.add(key); created++ }
        }
      }
      return { due,created,unmatched }
    }
    const next = { version:current.version+1, config:data.config ? rule(book,data.config) : null }
    rules.set(book.id,next)
    return next
  }
  return registers(store, { id, roles }, route.split('/')[2], get ? undefined : JSON.parse(JSON.stringify(body ?? {})))
}

// SPDX-License-Identifier: Apache-2.0
// Starts a case that belongs to a register row. The row and the start are reserved in SQL 048 first, and the engine gets the
// reservation as its business key, so a lost answer is looked up instead of being sent again.
import { createHash } from 'node:crypto'
import type { Ctx } from '../index.ts'
import type { RecordLink } from '../studio/workspace.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { FlowableHistoricInstance, FlowableProcessInstance, FlowableTask, RequestRow } from '../requests/types.ts'
import { HttpError } from '../errors.ts'
import { upstreamStatusOf } from '../requests/access.ts'
import { hasApprover, instanceProcess, varsOf } from '../requests/instances.ts'
import { managersOf } from '../workflow/definitions.ts'
import { manages } from '../workflow/ownership.ts'
import { EVERYTHING } from '../workspaces/shown.ts'
import { endWord } from '../workflow/progress.ts'
import { t } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import { caseAddress } from '../workspaces/access.ts'
import { cell, controlled, teamsOf, usesTeams, type Book } from './model.ts'

type Submission = {
  username: string
  userId: string // register_change names people as the register screen does
  requestId: string
  sameById?: boolean // a sender whose values change between tries (device readings): the id alone names the submission
  processKey: string
  definition: string
  values: Record<string, unknown> // after intake: what the case itself stores
  personal: string[]
  title: unknown
}
type Reservation = { state: string; id: string; run?: string | null; code: string; created?: boolean; differences?: number[]; column?: string; runs?: string[] }
export type Instance = FlowableHistoricInstance & { id: string; businessKey?: string }
// differences: the columns where the register kept something else. Not what it holds: whoever guesses a code would read the row.
export type RecordResult = { code: string; created: boolean; differences: { field: string; name: string }[] }

const refusals = (sent: string, quyTrinh: string, hoSo: string): Record<string, string> => ({
  missing: 'Sổ lưu ' + hoSo + ' không còn. Báo người quản trị chọn lại sổ.',
  'not-allowed': 'Chủ sổ chưa cho phép ' + quyTrinh + ' này ghi vào sổ. Báo người quản trị đưa bản mới vào sử dụng.',
  many: 'Bạn có quá nhiều ' + hoSo + ' chưa xong đã thêm mã mới vào sổ này. Chờ bớt ' + hoSo + ' xong rồi gửi lại, hoặc nhờ chủ sổ thêm mã “' + sent + '” trước.',
  ambiguous: 'Mã “' + sent + '” khớp nhiều dòng trong sổ. Báo chủ sổ kiểm tra.',
  retired: 'Mã “' + sent + '” đã ngừng sử dụng trong sổ. Kiểm tra lại mã.',
  parent: 'Mã “' + sent + '” chưa có trong sổ và dòng mới cần mã liên kết. Nhờ người quản lý sổ thêm trước.',
  full: 'Sổ đã đủ 1.000 dòng nên chưa thêm được mã “' + sent + '”. Báo chủ sổ.',
  invalid: 'Cấu hình liên kết với sổ không còn đúng. Báo người quản trị đưa bản mới vào sử dụng.',
})
// The engine is asked by business key. An answer that ignored the filter says nothing about this start, so it is an error, not a no.
export async function startedAs(gw: Ctx['gw'], svc: string, id: string): Promise<Instance | undefined> {
  const { data } = await gw<{ data: Instance[] }>(svc, '/workflow/query/historic-process-instances',
    { method: 'POST', body: { processBusinessKey: id, includeProcessVariables: true, size: 10 } })
  if (!Array.isArray(data) || data.some((h) => !h.id || h.businessKey !== id)) throw new HttpError(502, 'Chưa đọc được hồ sơ của dòng này, hãy thử lại')
  return data[0]
}

// What was sent. The same request id with another digest is another submission.
export const digestOf = (s: Pick<Submission, 'processKey' | 'sameById' | 'values'>): string => createHash('sha256')
  .update(JSON.stringify([s.processKey, s.sameById || Object.entries(s.values).sort(([a], [b]) => a < b ? -1 : 1)])).digest('hex')
export const gone = () => new HttpError(409, 'Lần gửi này đã được xử lý trước đó và không còn trong danh sách của bạn.', { code: 'record-gone' })
// The refusal of a request id that was already sent with other values: a success would hide that these were never sent. first: the case
// it became, if anyone knows. Its answer may have been lost, so attach puts it in the sender's list before they are told to look.
export async function otherValues(terms: Terms, first: string | Instance | undefined, attach: (run: string, title?: unknown) => Promise<RequestRow | null>): Promise<HttpError> {
  const deNghi = t(terms, 'deNghi')
  if (!first) return new HttpError(409, `Biểu mẫu này đã được gửi với nội dung khác và chưa rõ kết quả, nên nội dung vừa sửa chưa được gửi. Đợi ít phút rồi gửi lại để kiểm tra: gửi thành ${deNghi} mới lúc này có thể tạo hai ${deNghi}.`, { code: 'record-conflict' })
  const row = typeof first === 'string' ? await attach(first) : await attach(first.id, varsOf(first.variables).title ?? instanceProcess(first))
  if (!row) return gone()
  return new HttpError(409, `Biểu mẫu này đã được gửi trước đó thành “${row.title}” với nội dung khác, nên nội dung vừa sửa chưa được gửi. Mở ${deNghi} đó để xem, hoặc gửi thành ${deNghi} mới.`, { code: 'record-conflict', run: row.process_instance_id })
}

export async function startLinked({ gw, words, log }: Pick<Ctx, 'gw' | 'words' | 'log'>, svc: string, link: RecordLink, s: Submission,
  start: (businessKey: string) => Promise<FlowableProcessInstance>): Promise<RequestRow & { record: RecordResult }> {
  const rpc = <T>(name: string, body: Record<string, unknown>) => gw<T>(svc, '/data/rpc/' + name, { method: 'POST', body })
  const terms = await words()
  const refuse = (state: string, sent = '') => {
    const texts = refusals(sent, t(terms, 'quyTrinh'), t(terms, 'hoSo'))
    return new HttpError(409, texts[state] ?? texts.invalid, { code: 'record-' + state })
  }
  const [book] = await gw<Book[]>(svc, '/data/register_book?id=eq.' + link.register)
  if (!book) throw refuse('missing')
  if (s.personal.includes(link.code)) throw refuse('invalid')
  const code = String(s.values[link.code] ?? '').trim().normalize('NFC')
  if (!code || code.length > 80 || /[\x00-\x1F]/.test(code)) throw new HttpError(400, 'Mã cần từ 1 đến 80 ký tự trên một dòng')
  const teams = usesTeams(book) ? teamsOf(await gw<{ ma: string; ten: string | null }[]>(svc, '/data/vai_tro?select=ma,ten')) : []
  const columns = Object.fromEntries(Object.entries(link.columns).map(([i, id]) => {
    const field = book.fields[Number(i)]
    if (!field || controlled(field)) throw refuse('invalid')
    // Whether a blank is allowed depends on the row: one that exists keeps its value (SQL answers 'required' for a new one).
    return [i, cell({ ...field, required: false }, s.values[id] ?? '', teams)]
  }))
  const reserve = () => rpc<Reservation>('register_reserve', { p_book: book.id, p_actor: s.username, p_user: s.userId, p_request: s.requestId,
    p_process: s.processKey, p_definition: s.definition, p_digest: digestOf(s), p_code: code, p_columns: columns })
  let held = await reserve()
  if (held.state === 'many' && held.runs?.length) {
    const runs = new Set(held.runs)
    const { data } = await gw<{ data: Instance[] }>(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processInstanceIds: held.runs, finished: true, size: runs.size } })
    const ended = data.filter((h) => h.endTime && runs.has(h.id)).map((h) => h.id)
    if (ended.length) { await rpc('register_ended', { p_runs: ended }); held = await reserve() }
  }
  if (held.state === 'required') throw new HttpError(400, 'Mã “' + code + '” chưa có trong sổ. Cần điền ' + held.column + ' để thêm dòng mới.')
  if (!['reserved', 'repeat', 'conflict'].includes(held.state)) throw refuse(held.state, code)

  const uncertain = () => new HttpError(502, 'Chưa xác nhận được ' + t(terms, 'deNghi') + ' đã gửi hay chưa. Gửi lại để kiểm tra, hệ thống không tạo trùng.', { code: 'start-uncertain' })
  async function known(): Promise<Instance | undefined> {
    try { return await startedAs(gw, svc, held.id) } catch (err) {
      log.warn({ err, link: held.id }, 'linked start not verified')
      throw uncertain()
    }
  }
  const attach = (run: string, title: unknown) => rpc<RequestRow | null>('register_attach', { p_id: held.id, p_run: run, p_title: String(title) })
  if (held.state === 'conflict') {
    throw await otherValues(terms, held.run ?? await known(), (run, title) => attach(run, title ?? s.processKey)
      .catch((err) => { log.error({ err, link: held.id, run }, 'linked case not recorded'); throw uncertain() }))
  }
  async function begin(): Promise<Instance> {
    try { return await start(held.id) } catch (err) {
      const status = upstreamStatusOf(err)
      const refused = [400, 401, 403, 404, 409, 429].includes(status)
      const found = refused ? undefined : await known()
      if (found) return found
      // An answered error with no instance behind it did not start. Anything else may still arrive.
      if (!refused && status !== 500) { log.warn({ err, link: held.id }, 'linked start uncertain'); throw uncertain() }
      await rpc('register_release', { p_id: held.id }).catch((e) => log.error(e))
      throw err
    }
  }
  async function pending(): Promise<Instance> {
    const found = await known()
    if (found) return found
    const turn = await rpc<string>('register_retry', { p_id: held.id })
    if (turn === 'retry') return begin()
    if (turn !== 'wait') throw refuse(turn, held.code)
    throw new HttpError(409, 'Hệ thống đang nhận ' + t(terms, 'deNghi') + ' này. Đợi ít phút rồi gửi lại để kiểm tra.', { code: 'start-pending' })
  }
  const instance: Instance = held.state === 'reserved' ? await begin() : held.run ? { id: held.run, processDefinitionId: s.definition } : await pending()
  const record = () => attach(instance.id, s.title ?? instance.processDefinitionName ?? instance.processDefinitionId ?? s.processKey)
  // Safe to call twice. If both answers are lost, the sender's next try completes it.
  const row = await record().catch(record).catch(async (err) => { log.error({ err, link: held.id, run: instance.id }, 'linked case not recorded'); throw uncertain() })
  if (!row) throw gone()
  return { ...row, record: { code: held.code, created: held.created ?? false, differences: (held.differences ?? []).map((column) =>
    ({ field: link.columns[column], name: book.fields[column].name })) } }
}

// href: where this person opens it, null when they may only know that it exists.
export type LinkedCase = { href: string | null; process: string | null; title: string | null; status: string | null; startedAt: string; endedAt: string | null }
type Link = { id: string; run: string | null; process_key: string; created_at: string }
const SHOWN = 20

// The cases of one row, newest first. The caller has checked that this person reads the register; that alone shows no more
// than when a case started. Its sender, an approver, whoever holds its open step and the people who follow the process see the rest,
// with its title only when a step of theirs may read it.
export async function linkedCases({ gw, watchable, allowedTask, shown: rules }: Pick<Ctx, 'gw' | 'watchable' | 'allowedTask' | 'shown'>, svc: string,
  user: AuthUser, book: string, row: string): Promise<{ cases: LinkedCase[]; more: boolean }> {
  const links = await gw<Link[]>(svc, '/data/register_case?select=id,run,process_key,created_at&book=eq.' + book + '&item=eq.' + row + '&order=created_at.desc&limit=' + (SHOWN + 1))
  const shown = links.slice(0, SHOWN)
  // A start whose answer was lost is completed here if the engine has it, and left out if not.
  await Promise.all(shown.filter((l) => !l.run).map(async (l) => {
    const found = await startedAs(gw, svc, l.id).catch(() => undefined)
    if (!found) return
    await gw(svc, '/data/rpc/register_attach', { method: 'POST', body: { p_id: l.id, p_run: found.id, p_title: String(varsOf(found.variables).title ?? instanceProcess(found)) } })
    l.run = found.id
  }))
  const started = shown.filter((l) => l.run)
  if (!started.length) return { cases: [], more: links.length > SHOWN }
  const [page, watched] = await Promise.all([
    gw<{ data: Instance[] }>(svc, '/workflow/query/historic-process-instances',
      { method: 'POST', body: { processInstanceIds: started.map((l) => l.run), includeProcessVariables: true, size: SHOWN } }),
    watchable(svc, user.roles),
  ])
  const instances = new Map(page.data.map((h) => [h.id, h]))
  const cases = await Promise.all(started.map(async (l): Promise<LinkedCase> => {
    const h = instances.get(l.run!)
    const at = h?.startTime ?? l.created_at
    const hidden = { href: null, process: null, title: null, status: null, startedAt: at, endedAt: null }
    if (!h) return hidden
    const v = varsOf(h.variables)
    const [task] = h.endTime ? [] : (await gw<{ data: FlowableTask[] }>(svc, '/workflow/runtime/tasks?processInstanceId=' + encodeURIComponent(h.id))).data
    const seat = watched.find((w) => w.key === l.process_key)
    let seen = EVERYTHING
    // The sender has a page of their own; the page of the application opens for who runs it or took part.
    let href: string | null = v.initiator === user.username ? '#/de-nghi/' + encodeURIComponent(h.id) : caseAddress(l.process_key, h.id)
    if (v.initiator !== user.username && !(seat && manages(user.roles, seat.managers))) {
      const held = task && await allowedTask(svc, user, task.id).catch((err) => { if ([403, 404].includes(upstreamStatusOf(err))) return null; throw err })
      if (!held && !seat && !hasApprover(v.approvers, user.username)) return hidden
      if (!held && !hasApprover(v.approvers, user.username)) href = null
      seen = await rules.forPerson(h.processDefinitionId, { username: user.username, vars: v, roles: user.roles, current: held ? [held.taskDefinitionKey] : [] })
    }
    const title = seen.title(v.title, h.id)
    return { href, process: instanceProcess(h), title: title == null ? null : String(title), startedAt: at, endedAt: h.endTime ?? null,
      status: h.endTime ? endWord(h.endActivityId, v, h.deleteReason) : task?.name ?? 'Đang xử lý' }
  }))
  return { cases, more: links.length > SHOWN }
}

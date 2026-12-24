// SPDX-License-Identifier: Apache-2.0
// The assistant's flow in the browser, with no Vue (spec §4, §8). The browser drives the three parts so that progress is real,
// a token refreshes per call, and a failure keeps what came before. `send` is one POST; a test passes a stub.
import { T, t } from '../../../core/terms.ts'
import type { HandoffPayload } from '../components/types.ts'
import type { ProcessSpec, ProposalNote, ProposalPart, ProposedWrite, StorageLike, SuggestResponse } from './types.ts'

export type PartState = 'todo' | 'doing' | 'done' | 'failed'
export type AssistantRunStatus = 'idle' | 'running' | 'busy' | 'finished' | 'stopped' | 'part1-failed' | 'unavailable' | 'limited' | 'busy-timeout' | 'failed-other'

export type AssistantNoteParams = {
  name?: string
  what?: string
  max?: number
  view?: string
  label?: string
  reason?: string
  unmatched?: string
  level?: string
  group?: string
  steps?: number[]
  part?: number
  [key: string]: unknown
}

export type AssistantRunState = {
  status: AssistantRunStatus
  parts: PartState[]
  partsAiNgoai: boolean[]
  aiNgoai: boolean
  spec: ProcessSpec | null
  notes: Partial<Record<number, ProposalNote[]>>
  aiCriteria: string[]
  ghi: ProposedWrite[]
  failedAt: number | null
  message: string
}

export type AssistantSendInput = {
  description: string
  part: ProposalPart
  partial?: ProcessSpec
}

export type AssistantRun = {
  state: AssistantRunState
  start: () => Promise<void>
  retry: () => Promise<void>
  stop: () => void
  hasPartial: () => boolean
  allNotes: () => ProposalNote[]
}

export type GoiYRecord = {
  notes: unknown[]
  aiCriteria: string[]
  [key: string]: unknown
}

// What the run hands the canvas: the spec, its notes and what the AI wrote beside it.
export const handoffOf = (run: Pick<AssistantRun, 'state' | 'allNotes'>): HandoffPayload => ({ spec: run.state.spec as ProcessSpec, notes: run.allNotes(), aiCriteria: run.state.aiCriteria, ghi: run.state.ghi, ...(run.state.aiNgoai && { aiNgoai: true }) })

export const BUSY_RESEND_MS = 10_000
export const BUSY_LIMIT_MS = 120_000
const PARTS: ProposalPart[] = [1, 2, 3]
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
export const emptyParts = (): PartState[] => PARTS.map(() => 'todo')
// What counts as content worth a confirm: the manager is set by the form itself.
export const formHasContent = (spec: Partial<ProcessSpec> | null | undefined): boolean => Boolean(spec && (spec.name?.trim() || spec.description?.trim() || spec.department?.trim() || spec.fields?.length || spec.lookups?.length || spec.rules?.length || spec.approvals?.length || spec.document?.template))
// status: idle | running | busy | finished | stopped | part1-failed | unavailable | limited | busy-timeout | failed-other
export function createRun({ description, send, wait = sleep, now = Date.now, onChange = () => {} }: {
  description: string
  send: (body: AssistantSendInput) => Promise<SuggestResponse>
  wait?: (ms: number) => Promise<void>
  now?: () => number
  onChange?: (state: AssistantRunState) => void
}): AssistantRun {
  const state: AssistantRunState = { status: 'idle', parts: emptyParts(), partsAiNgoai: PARTS.map(() => false), aiNgoai: false, spec: null, notes: {}, aiCriteria: [], ghi: [], failedAt: null, message: '' }
  const inputs: Partial<Record<number, ProcessSpec | undefined>> = {}
  let generation = 0
  const change = (): void => onChange(state)
  const set = (patch: Partial<AssistantRunState>): void => { Object.assign(state, patch); change() }
  // A busy answer only waits, as one attempt by the person. Returns the answer, or throws what stops the run.
  async function ask(part: ProposalPart, mine: number): Promise<SuggestResponse> {
    const started = now()
    for (;;) {
      try {
        return await send({ description, part, ...(inputs[part] && { partial: inputs[part] }) })
      } catch (e) {
        if ((e as { status?: number; body?: { code?: string } }).status !== 429 || (e as { body?: { code?: string } }).body?.code !== 'busy') throw e
        if (mine !== generation) throw e
        if (now() - started >= BUSY_LIMIT_MS) throw Object.assign(new Error('busy'), { busyTimeout: true })
        set({ status: 'busy' })
        await wait(BUSY_RESEND_MS)
        if (mine !== generation) throw e
        set({ status: 'running' })
      }
    }
  }
  function stopFor(e: unknown, part: number): void {
    const status: AssistantRunStatus = (e as { busyTimeout?: boolean }).busyTimeout ? 'busy-timeout' : (e as { status?: number }).status === 503 ? 'unavailable' : (e as { status?: number }).status === 429 ? 'limited' : 'failed-other'
    state.parts[part - 1] = 'failed'
    set({ status, failedAt: part, message: status === 'failed-other' ? (e as Error).message : '' })
  }
  async function from(start: number): Promise<void> {
    const mine = ++generation
    for (let part = start; part <= 3; part++) {
      // A retry reruns the later parts, since they reference the one retried.
      state.parts = state.parts.map((s, i) => (i + 1 === part ? 'doing' : i + 1 > part ? 'todo' : s))
      for (let p = part; p <= 3; p++) {
        delete state.notes[p]
        state.partsAiNgoai[p - 1] = false
      }
      state.aiNgoai = state.partsAiNgoai.some(Boolean)
      if (part === 3) { state.aiCriteria = []; state.ghi = [] }
      inputs[part] = state.spec ?? undefined
      if (part === 1) delete inputs[1]
      set({ status: 'running', failedAt: null })
      let answer: SuggestResponse
      try {
        answer = await ask(part as ProposalPart, mine)
      } catch (e) {
        if (mine === generation) stopFor(e, part)
        return
      }
      // Dừng cannot abort a call: its answer is simply ignored.
      if (mine !== generation) return
      state.spec = answer.spec
      state.notes[part] = answer.notes
      state.partsAiNgoai[part - 1] = Boolean(answer.aiNgoai)
      state.aiNgoai = state.partsAiNgoai.some(Boolean)
      if (answer.aiCriteria) state.aiCriteria = answer.aiCriteria
      if (answer.ghi) state.ghi = answer.ghi
      state.parts[part - 1] = answer.status === 'ok' ? 'done' : 'failed'
      // With no fields most rules would be dropped, so two more calls buy an almost empty draft.
      if (part === 1 && answer.status !== 'ok') { set({ status: 'part1-failed', failedAt: 1 }); return }
    }
    set({ status: 'finished', failedAt: firstFailed() })
  }
  const firstFailed = (): number | null => { const i = state.parts.indexOf('failed'); return i < 0 ? null : i + 1 }
  return {
    state,
    start: () => from(1),
    retry: () => { const part = state.failedAt ?? firstFailed() ?? 1; state.spec = part === 1 ? null : inputs[part] ?? state.spec; return from(part) },
    // The running part reads as not done, and a retry starts there.
    stop: () => {
      generation++
      const i = state.parts.indexOf('doing')
      if (i >= 0) state.parts[i] = 'todo'
      set({ status: 'stopped', failedAt: i >= 0 ? i + 1 : state.failedAt })
    },
    // "Mở phần đã có" appears only if part 1 gave anything.
    hasPartial: () => state.parts[0] === 'done',
    allNotes: () => PARTS.flatMap((p) => state.notes[p] ?? []),
  }
}
// §8.4: beside the draft, under a sibling key a process key cannot collide with: a key holds no dot.
export const goiYKey = (draftKey: string): string => `${draftKey}.goiY`
export function saveGoiY(storage: StorageLike, draftKey: string, value: GoiYRecord): void {
  try { storage.setItem(goiYKey(draftKey), JSON.stringify(value)) } catch { /* the draft matters more than its notes */ }
}
export function readGoiY(storage: StorageLike, draftKey: string): GoiYRecord | null {
  try {
    const value = JSON.parse(storage.getItem(goiYKey(draftKey))!)
    return value && Array.isArray(value.notes) && Array.isArray(value.aiCriteria) ? value : null
  } catch { return null }
}
export function clearGoiY(storage: StorageLike, draftKey: string): void {
  try { storage.removeItem(goiYKey(draftKey)) } catch { /* blocked storage: nothing was kept */ }
}
const quoted = (text: unknown): string => `"${text}"`
// What a cut note counts, by the list the repair capped.
const CUT_WHAT: Record<string, string> = { fields: 'mục', values: 'lựa chọn', lookups: 'nguồn', rules: 'quy tắc', approvals: 'cấp duyệt', criteria: 'tiêu chí AI', writes: 'khối ghi dữ liệu' }
const STEPS_OF = (steps: number[]): string => steps.join(' và ')
// Through t() at render time: the note texts follow the organization's words, and the server holds none of them.
const TEXT: Record<string, (params: AssistantNoteParams) => string> = {
  description_used: () => 'Mô tả này cũng được đưa vào câu lệnh của AI sàng lọc.',
  description_blanked: () => 'Mô tả trợ lý viết có câu nhắm vào hệ thống nên đã bị bỏ. Hãy tự viết lại.',
  field_level_dropped: ({ name }) => `Đã bỏ mục ${quoted(name)}: cấp duyệt do quy trình tự tính, ${t('nguoiGui')} không tự chọn.`,
  field_type: ({ name }) => `Đã đổi kiểu của mục ${quoted(name)} cho phù hợp.`,
  field_type_unknown: ({ name }) => `Đã bỏ mục ${quoted(name)} vì kiểu không dùng được.`,
  field_file_second: ({ name }) => `Đã bỏ mục ${quoted(name)}: chỉ có một mục tệp đính kèm.`,
  field_name_repeated: ({ name }) => `Đã bỏ mục ${quoted(name)} vì trùng tên.`,
  field_dropped: () => 'Đã bỏ một mục không đọc được.',
  name_blanked: () => `Tên trợ lý đặt có câu nhắm vào hệ thống nên đã bị bỏ. Hãy tự đặt tên ${t('quyTrinh')}.`,
  title_made_required: ({ name }) => `Đã đặt mục ${quoted(name)} là bắt buộc, vì cần một mục chữ làm tiêu đề.`,
  title_added: ({ name }) => `Đã thêm mục ${quoted(name)}, vì cần một mục chữ làm tiêu đề.`,
  cut: ({ what, max, name }) => `Gợi ý có quá nhiều ${CUT_WHAT[what!] ?? 'phần'} nên chỉ giữ ${max} ${CUT_WHAT[what!] ?? 'phần'} đầu${name ? `, đã bỏ mục ${quoted(name)}` : ''}.`,
  source_unknown: ({ view }) => `Nguồn ${quoted(view)} không có trong danh mục, đã bỏ.`,
  source_repeated: ({ label }) => `Đã bỏ nguồn ${quoted(label)} thứ hai. Bạn có thể tự thêm ở bước 3.`,
  source_cycle: ({ label }) => `Đã bỏ nguồn ${quoted(label)} vì các nguồn tra vòng vào nhau.`,
  source_from_fixed: ({ label }) => `Nguồn ${quoted(label)} chứa dữ liệu cá nhân nên chỉ tra theo ${t('nguoiGui')}.`,
  source_no_key: ({ label }) => `Đã bỏ nguồn ${quoted(label)} vì không rõ tra theo gì.`,
  source_order: () => 'Đã xếp lại thứ tự các nguồn để nguồn sau đọc được nguồn trước.',
  source_personal: ({ label }) => `${T('nguoiDuyet')} sẽ thấy dữ liệu của ${quoted(label)}. Hãy xem lại ở bước 3.`,
  source_from_sender: ({ label }) => `Nguồn ${quoted(label)} đang tra theo ${t('nguoiGui')}. Nếu nguồn này không có dòng theo từng người thì sẽ luôn "không tìm thấy". Hãy xem lại ở bước 3.`,
  rule_dropped: ({ reason }) => `Đã bỏ quy tắc ${quoted(reason)} vì không đọc được điều kiện. Hãy đặt lại ở bước 4 nếu cần.`,
  not_found_row: ({ label }) => `Đã thêm quy tắc báo lý do khi không tìm thấy dữ liệu trong ${quoted(label)}. Nếu không có dữ liệu là bình thường, hãy chọn "Bỏ qua" ở bước 3.`,
  routing_unread: ({ reason }) => (reason ? `Không đọc được điều kiện ${quoted(reason)}. Hãy đặt lại phân cấp ở bước 5.` : 'Không đọc được phân cấp trợ lý đề xuất. Hãy đặt lại ở bước 5 nếu cần.'),
  level_unknown: ({ name }) => `Bước ${quoted(name)} không gắn được với cấp duyệt nào nên luôn chạy.`,
  approver_missing: ({ name, unmatched }) => `Hãy chọn nhóm duyệt cho bước ${quoted(name)}${unmatched ? `, mô tả ghi ${quoted(unmatched)}` : ''}.`,
  approver_partial: ({ name, unmatched }) => `Bước ${quoted(name)} có nhóm không có trong danh mục, đã bỏ${unmatched ? `, mô tả ghi ${quoted(unmatched)}` : ''}. Hãy xem lại.`,
  approver_column_dropped: ({ name, unmatched }) => `Bước ${quoted(name)} không lấy được nhóm duyệt theo dữ liệu tra được nên chỉ giữ nhóm cố định${unmatched ? `, mô tả ghi ${quoted(unmatched)}` : ''}. Hãy xem lại.`,
  approver_group_unused: ({ name }) => `Bước ${quoted(name)} lấy nhóm duyệt theo dữ liệu tra được, nên nhóm cố định trợ lý nêu kèm không được dùng. Hãy xem lại.`,
  approval_dropped: () => 'Đã bỏ một cấp duyệt không đọc được.',
  not_found_no_column: ({ name }) => `Bước ${quoted(name)} được ghi là chỉ dùng khi không tìm thấy dữ liệu, nhưng không có bước nào trước nó lấy nhóm duyệt theo dữ liệu, nên bước này luôn chạy. Hãy xem lại ở bước 5.`,
  not_found_unread: ({ name }) => `Không rõ bước ${quoted(name)} có chỉ dùng khi không tìm thấy dữ liệu hay không, nên bước này luôn chạy. Hãy xem lại ở bước 5.`,
  level_single_step: ({ name, level }) => `Chỉ có bước ${quoted(name)} nên bước này duyệt mọi ${t('hoSo')}, không riêng cấp ${quoted(level)}. Hãy xem lại ở bước 5.`,
  routing_all_run: ({ level }) => `Bước cuối dành cho cấp ${quoted(level)} nhưng vẫn duyệt mọi ${t('hoSo')}: nếu chỉ cho cấp này đi tiếp thì sẽ có bước duyệt trước đó bị bỏ qua. Hãy xem lại phân cấp ở bước 5.`,
  approver_reads: ({ group, label }) => `${T('nguoiDuyet')} thuộc ${quoted(group)} sẽ thấy dữ liệu của ${label ? quoted(label) : 'các nguồn đã chọn'}. Hãy xem lại ở bước 3.`,
  no_approvals: () => 'Trợ lý chưa đề xuất được cấp duyệt nào. Hãy thêm ở bước 5.',
  no_template: () => `Hãy chọn mẫu ${t('vanBan')} ở bước 6.`,
  both_run: () => `Hai cấp đều duyệt mọi ${t('hoSo')}. Nếu cấp sau chỉ dùng khi không tìm thấy, hãy bật "Duyệt xong là đủ".`,
  fallback_added: ({ group } = {}) => (group ? `Khi không tìm thấy dữ liệu của ${t('nguoiGui')}, bước "Khi không tìm thấy" do ${quoted(group)} duyệt. Hãy xem lại.` : 'Hãy chọn nhóm duyệt khi không tìm thấy dữ liệu.'),
  escalate_fixed: ({ level }) => `Sau các bước trước, chỉ cấp ${quoted(level)} mới đi tiếp tới bước cuối. Điều kiện chuyển này nằm ở các bước trước và chỉ xem được; muốn đổi thì xóa bước đó rồi thêm lại ở bước 5.`,
  routing_all_levels: () => `Bước cuối không gắn với cấp nào, nên mọi cấp đều đi qua bước cuối. Hãy xem lại ở bước 5.`,
  criteria_dropped: () => 'Đã bỏ một số tiêu chí AI trống hoặc quá dài.',
  write_dropped: () => 'Đã bỏ khối ghi dữ liệu trỏ tới nguồn, cột hoặc mục không có.',
  rule_number_unstated: ({ reason }) => `Đã bỏ quy tắc ${quoted(reason)} vì mô tả không nêu con số đó; cần thì thêm lại trong bảng điều kiện.`,
  rule_restates_routing: ({ reason }) => `Đã bỏ quy tắc ${quoted(reason)} vì nó chỉ nhắc lại ngưỡng chọn cấp duyệt, đã có ở phần phân cấp.`,
  unsupported_ask: ({ what } = {}) => ({
    parallel: 'Khung vẽ chưa hỗ trợ duyệt song song: các cấp duyệt được vẽ nối tiếp nhau. Hãy xem lại.',
    subprocess: 'Khung vẽ chưa hỗ trợ quy trình con: phần này chưa được vẽ, hãy bổ sung bằng tay.',
    notify: 'Khung vẽ chưa hỗ trợ gửi thông báo, nhắc việc hay email: phần này chưa được vẽ.',
    timer: 'Bản gợi ý chưa vẽ được hẹn giờ kiểu "quá N ngày chưa duyệt thì...". Hãy thêm hẹn giờ vào khối duyệt trên khung vẽ.',
  } as Record<string, string>)[what!] ?? 'Khung vẽ chưa hỗ trợ một điều trong mô tả: phần đó chưa được vẽ.',
  catalog_cut: () => 'Danh mục quá dài nên trợ lý chưa đọc hết. Hãy xem lại các nguồn và vai trò.',
  part_failed: ({ steps }) => `Trợ lý chưa gợi ý được phần này. Hãy tự điền bước ${STEPS_OF(steps!)}.`,
}
export const noteText = ({ code, params = {} }: { code: string; params?: AssistantNoteParams }): string => TEXT[code]?.(params) ?? ''
// The canvas has no numbered steps: the same texts, naming the block each one is about (P5 Task 8).
const LK = 'khối Tra dữ liệu'
const STEP_FREE: Record<string, (params: AssistantNoteParams) => string> = {
  source_repeated: ({ label }) => `Đã bỏ nguồn ${quoted(label)} thứ hai. Bạn có thể tự thêm ở ${LK}.`,
  source_personal: ({ label }) => `${T('nguoiDuyet')} sẽ thấy dữ liệu của ${quoted(label)}. Hãy xem lại ở ${LK}.`,
  source_from_sender: ({ label }) => `Nguồn ${quoted(label)} đang tra theo ${t('nguoiGui')}. Nếu nguồn này không có dòng theo từng người thì sẽ luôn "không tìm thấy". Hãy xem lại ở ${LK}.`,
  approver_reads: ({ group, label }) => `${T('nguoiDuyet')} thuộc ${quoted(group)} sẽ thấy dữ liệu của ${label ? quoted(label) : 'các nguồn đã chọn'}. Hãy xem lại ở ${LK}.`,
  not_found_row: ({ label }) => `Đã thêm quy tắc báo lý do khi không tìm thấy dữ liệu trong ${quoted(label)}. Nếu không có dữ liệu là bình thường, hãy chọn "Bỏ qua" ở ${LK}.`,
  rule_dropped: ({ reason }) => `Đã bỏ quy tắc ${quoted(reason)} vì không đọc được điều kiện. Hãy đặt lại ở khối Quy tắc nếu cần.`,
  routing_unread: ({ reason }) => (reason ? `Không đọc được điều kiện ${quoted(reason)}. Hãy đặt lại phân cấp ở bước Chia trường hợp.` : 'Không đọc được phân cấp trợ lý đề xuất. Hãy đặt lại ở bước Chia trường hợp nếu cần.'),
  not_found_no_column: ({ name }) => `Bước ${quoted(name)} được ghi là chỉ dùng khi không tìm thấy dữ liệu, nhưng không có bước nào trước nó lấy nhóm duyệt theo dữ liệu, nên bước này luôn chạy. Hãy xem lại ở bước Chia trường hợp.`,
  not_found_unread: ({ name }) => `Không rõ bước ${quoted(name)} có chỉ dùng khi không tìm thấy dữ liệu hay không, nên bước này luôn chạy. Hãy xem lại ở bước Chia trường hợp.`,
  level_single_step: ({ name, level }) => `Chỉ có bước ${quoted(name)} nên bước này duyệt mọi ${t('hoSo')}, không riêng cấp ${quoted(level)}. Hãy xem lại ở bước Chia trường hợp.`,
  routing_all_run: ({ level }) => `Bước cuối dành cho cấp ${quoted(level)} nhưng vẫn duyệt mọi ${t('hoSo')}: nếu chỉ cho cấp này đi tiếp thì sẽ có bước duyệt trước đó bị bỏ qua. Hãy xem lại phân cấp ở bước Chia trường hợp.`,
  escalate_fixed: ({ level }) => `Sau các bước trước, chỉ cấp ${quoted(level)} mới đi tiếp tới bước cuối. Điều kiện chuyển này nằm ở các khối trước và chỉ xem được; muốn đổi thì xóa khối đó rồi thêm lại ở bước Chia trường hợp.`,
  routing_all_levels: () => 'Bước cuối không gắn với cấp nào, nên mọi cấp đều đi qua bước cuối. Hãy xem lại ở bước Chia trường hợp.',
  both_run: () => `Hai cấp đều duyệt mọi ${t('hoSo')}. Nếu cấp sau chỉ dùng khi không tìm thấy, hãy thêm bước Chia trường hợp trước cấp đó.`,
  no_approvals: () => 'Trợ lý chưa đề xuất được cấp duyệt nào. Hãy thêm khối Duyệt.',
  no_template: () => `Hãy chọn mẫu ${t('vanBan')} ở khối Cấp ${t('vanBan')}.`,
  part_failed: ({ part }) => `Trợ lý chưa gợi ý được phần này. Hãy tự vẽ phần ${PART_LABELS()[part! - 1] ?? 'này'}.`,
}
export const STEP_FREE_CODES = Object.keys(STEP_FREE)
export const canvasNoteText = (note: { code: string; params?: AssistantNoteParams }): string => (Object.hasOwn(STEP_FREE, note.code) ? STEP_FREE[note.code](note.params ?? {}) : noteText(note))
export const NOTE_TEXT_CODES = Object.keys(TEXT)
// Grouped by step, in step order, for the list above the steps.
export function notesByStep<T extends { step: number }>(notes: T[]): { step: number; notes: T[] }[] {
  const steps = [...new Set(notes.map((n) => n.step))].sort((a, b) => a - b)
  return steps.map((step) => ({ step, notes: notes.filter((n) => n.step === step) }))
}
export const PART_LABELS = (): string[] => ['Thông tin chung và mục cần điền', 'Nguồn dữ liệu và quy tắc', 'Cấp duyệt, chia trường hợp và tiêu chí AI']
export const STATE_LABEL: Record<PartState, string> = { todo: 'Chưa làm', doing: 'Đang làm', done: 'Xong', failed: 'Chưa gợi ý được' }
export const waitingText = (seconds: number): string => `Đã chờ ${seconds} giây. Lần đầu có thể mất vài phút.`
// Whole periods only, so a screen reader is not flooded.
export const waitedSeconds = (ms: number): number => Math.floor(ms / 5000) * 5

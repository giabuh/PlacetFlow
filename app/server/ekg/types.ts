// SPDX-License-Identifier: Apache-2.0
import type { SentenceChange } from '../canvas/sentences.ts'
import type { Shown } from '../workspaces/shown.ts'
import type { GwOptions, IdpOptions } from '../infra/platform.ts'
import type { ChatFn, ChatMessage, ChatOptions, ChatReply, ChatTool } from '../ai/types.ts'
import type { GoiYChiResult, GoiYChip, GoiYResult } from '../tro-ly/types.ts'

export type { ChatFn, ChatMessage, ChatOptions, ChatReply, ChatTool, GoiYChip, GoiYResult }

export type EkgLog = {
  warn: (obj: unknown, msg?: string) => void
  error?: (obj: unknown, msg?: string) => void
  info?: (obj: unknown, msg?: string) => void
}

export type GwFn = (token: string, path: string, opts?: GwOptions) => Promise<unknown>
export type BffTokenFn = () => Promise<string>
export type IdpFn = (path: string, opts?: IdpOptions) => Promise<{ status: number; body: unknown; headers?: Headers }>

export type ErrorWithDetail = Error & {
  status?: number
  code?: string
  detail?: unknown
}

export type ConceptKind = 'Person' | 'Vendor' | 'Category' | 'Asset'
export type ConceptName =
  | 'id'
  | 'username'
  | 'email'
  | 'phone'
  | 'bankAccount'
  | 'unit'
  | 'taxCode'
  | 'name'
  | 'code'
  | 'vendorName'
  | 'purchasedAt'
  | 'expiresAt'
export type ContactKind = 'phone' | 'email' | 'bankAccount'
export type ConflictConcept = 'taxCode' | 'bankAccount'
export type ImpactLevel = 'thap' | 'trung-binh' | 'cao' | 'nghiem-trong'
export type ImpactDimension = 'budget' | 'precedent' | 'anomaly' | 'knockon'
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'returned' | 'other'

// --- live.ts ---

export type LiveEventKind = 'gui' | 'quyet-dinh' | 'dong-bo'

export type LiveEventInput = {
  loai: LiveEventKind | string
  quyTrinh?: string
  buoc?: string
  ketQua?: string
  version?: number
  [key: string]: unknown
}

export type LiveEvent = {
  loai: LiveEventKind
  at: string
  quyTrinh?: string
  buoc?: string
  ketQua?: string
  version?: number
}

export type LiveHub = {
  subscribe: (username: string, fn: (event: LiveEvent) => void) => (() => boolean) | null
  publish: (event: LiveEventInput | null | undefined) => void
  size: () => number
}

export type EkgSyncResult = {
  version?: number
  inserted?: number
  closed?: number
  [key: string]: unknown
}

export type EkgSyncResponse = EkgSyncResult

// --- nguon-cu.ts ---

export type NguonNgoaiStaleRow = {
  slug: string
  ten: string
  phong_ban: string
  doc_luc: string | null
  loi: string | null
  loi_luc: string | null
}

export type NguonCuItem = {
  ten: string
  phongBan: string
  ngay: number | null
  loiTu: string | null
}

// --- mapping.ts / nguon-tep.ts / nguon-ngoai.ts ---

export type CatalogColumnDef = {
  nhan?: string | null
  kieu?: string | null
  thu_tu?: number | null
}

export type CatalogColumn = {
  name: string
  label: string
  kieu: string
}

export type ColumnShape = {
  empty: number
  digits: { min: number; max: number } | null
  email: boolean
  date: boolean
  accents: boolean
  distinct: number
}

export type ColumnShapes = Record<string, ColumnShape>

export type CatalogSourceRow = {
  view: string
  nhan: string
  phong_ban: string
  cot?: Record<string, CatalogColumnDef> | null
  ca_nhan?: boolean | null
}

export type MappingProposal = {
  thuc_the: ConceptKind
  khoa: string
  khai_niem: Record<string, string>
  don_vi: string
  ly_do: string
  nguon: 'ai' | 'quy-tac'
}

export type MappingGoiYResponse = MappingProposal & {
  shapes: ColumnShapes
}

export type CsvColumn = {
  name: string
  label: string
}

export type ParsedCsv = {
  columns: CsvColumn[]
  rows: string[][]
}

export type RowDiff = {
  them: number
  bot: number
  sua: number
}

export type CellDiff = {
  dong: string // the value of the key column: which row
  cot: string
  cu: string
  moi: string
}

export type ColumnDiff = {
  them: string[]
  thieu: string[]
}

export type SourceRegistrationCheck = {
  khoa: string
  khai_niem?: Record<string, string> | null
}

export type TepPreviewResponse = {
  columns: CsvColumn[]
  mau: string[][]
  soDong: number
  khacBiet: RowDiff | null
  doi?: CellDiff[] // the first cells that change, for whoever may read the rows in use
  cotDoi: ColumnDiff | null
  problems: string[]
}

export type TepUploadResponse = {
  slug: string
  view: string
  rows: number
  so: number
  khacBiet: RowDiff
  dangKy?: 'hoat-dong' | 'cho-xac-nhan' | 'chua-dang-ky' // of a new file only
}

export type TepGoiYResponse = MappingGoiYResponse & { problems: string[] }

export type CsvAddResponse = {
  slug: string
  view: string
  rows: number
}

export type CsvRefreshResponse = {
  slug: string
  rows: number | null
  error: string | null
}

export type SetPhuTrachResponse = {
  slug: string
  phuTrach: string
}

export type NguonNgoaiListItem = {
  slug: string
  view: string
  ten: string
  phong_ban: string
  url: string | null
  coToken: boolean
  kieu: string
  donVi: string | null
  phuTrach: string | null
  docLuc: string | null
  soDong: number | null
  loi: string | null
  loiLuc: string | null
}

export type NguonNgoaiVersionRow = {
  slug: string
  so: number
  tai_boi: string
  tai_luc: string
  so_dong: number
  them: number
  bot: number
  sua: number
}

export type NguonNgoaiMineItem = {
  slug: string
  view: string
  ten: string
  phongBan: string
  donVi: string
  phuTrach: string | null
  docLuc: string | null
  soDong: number | null
  dangKy: string
  laTruong: boolean
  xemDuoc: boolean // the rows themselves: the head of the unit, and whoever sent the version in use
  banGanDay: NguonNgoaiVersionRow[]
}

// The current rows of a file, read only. entry: what its columns mean, null before it is registered. quyTrinh: the processes that look
// a row up, whose approvers then see it; null when that could not be read.
export type TepDuLieuResponse = {
  muc?: SourceWay['muc'] // of a source that is no file
  ten: string
  phongBan: string
  docLuc: string | null
  dangKy: string
  columns: CatalogColumn[]
  rows: string[][]
  entry: { thuc_the: string; khoa: string; khai_niem: Record<string, string> } | null
  cotNhanRa: string | null // the column a row is known by, once somebody said which
  laTruong: boolean // the reader heads the unit; otherwise they sent the version in use
  nguoiTai: string | null // who sent it, by name, when it is not the reader
  quyTrinh: string[] | null
}

// --- resolve.ts / quality.ts / sources.ts / project.ts ---

export type UnitRow = {
  ma_dv: string
  ten: string
  nhom_truong?: string | null
}

export type StaffRow = {
  ma_cb: string
  ho_ten: string
  don_vi: string
  chuc_vu?: string | null
}

export type AccountUser = {
  username: string
  firstName?: string | null
  lastName?: string | null
  email?: string | null
  roles?: string[]
}

export type BudgetRow = {
  don_vi: string
  nam: number | string
  han_muc: number | string
  nguong_truong_phong: number | string
}

export type HistorySpendingRow = {
  ma: string
  ngay: string
  don_vi: string
  so_tien: number | string
  nguoi_gui: string
  nguoi_duyet: string
  ket_qua: string
  loai_chi?: string | null
  quy_trinh?: string | null
  nha_cung_cap?: string | null
  ly_do?: string | null
}

export type RegistryEntry = {
  view: string
  nhan: string
  phong_ban: string
  thuc_the: ConceptKind
  khoa: string
  khai_niem?: Record<string, string> | null
  don_vi?: string | null
  ca_nhan?: boolean | null
  trang_thai?: string
  goc?: string[] | null
}

export type LinkRow = {
  view: string
  record_id: string
  vendor_key: string
  trang_thai: string
  nguoi?: string | null
}

export type ResolvedRecord = {
  key: string
  view: string
  id: string
  kind: ConceptKind
  label: string
  personal: boolean
  values: Record<string, string>
}

export type VendorEntity = {
  key: string
  kind: 'Vendor'
  label: string
  props: { taxCodes: string[]; bankAccounts: string[] }
  personal: boolean
}

export type CategoryEntity = {
  key: string
  kind: 'Category'
  label: string
  props: { code: string }
  personal?: boolean
}

export type EntityLink = {
  entity: string
  via: string
}

export type ResolvedVendors = {
  entities: VendorEntity[]
  entityOf: Map<string, EntityLink>
}

export type ResolvedCategories = {
  entities: CategoryEntity[]
  entityOf: Map<string, EntityLink>
}

export type IndexedPerson = {
  key: string
  id: string | null
  name: string
  unit: string | null
  position: string
  username: string | null
}

export type PersonIndex = {
  persons: IndexedPerson[]
  match: (values: Record<string, string>) => EntityLink | null
  who: (name: string) => string | null
}

export type MatchProposalSubject = {
  key: string
  view: string
  id: string
  kind: ConceptKind
  name: string
  department: string
  unit: string
}

export type MatchProposalCandidate = {
  key: string
  label: string
  shared: number
  words: number
  share: number
  reason: string
  members: Array<{ department: string; view: string; id: string; name: string }>
}

export type MatchProposal = {
  subject: MatchProposalSubject
  candidates: MatchProposalCandidate[]
}

export type ConflictSourceInfo = {
  view: string
  label: string
  department: string
  unit: string
}

export type ConflictMember = ConflictSourceInfo & {
  id: string
  value: string
  master: boolean
}
// How a value of a source is corrected (phieu.ts mucOf), and when the source was last read: a file when it was sent, a link when it was
// fetched, the software of a unit at the last sync. Nobody records who wrote one value, or when.
export type SourceWay = { muc: 'tep' | 'ghi' | 'tu-doc'; docLuc: string | null }

export type DataConflict = {
  entity: string
  entityLabel: string
  concept: ConflictConcept
  conceptLabel: string
  values: string[]
  members: ConflictMember[]
  master: ConflictSourceInfo | null
  deviating: ConflictSourceInfo | null
}

export type QualityItem =
  | {
    loai: 'gop'
    khoa_van_tay: string
    doi_tuong: string
    don_vi: string
    noi_dung: MatchProposal & { title: string }
  }
  | {
    loai: 'xung-dot'
    khoa_van_tay: string
    doi_tuong: string
    don_vi: string
    noi_dung: DataConflict & { title: string }
  }

export type ProcessDef = {
  id: string
  key: string
  managedBy?: string
  name?: string | null
  version: number
}

export type ProcessStep = {
  id: string
  name: string
  groups: string[]
  review: boolean
}

export type ProcessInfo = {
  id: string
  key: string
  name: string
  version: number
  objects: Record<string, string>
  steps: ProcessStep[]
  rules: string[]
  lookups: string[]
  reviewGroups: string[]
}

export type FlowableVariable = {
  name: string
  value: unknown
  type?: string
}

export type FlowableHistoricInstance = {
  id: string
  processDefinitionId?: string
  processDefinitionKey?: string
  startTime: string
  endTime?: string | null
  endActivityId?: string | null
  deleteReason?: string | null
  variables?: FlowableVariable[]
}

export type FlowableOpenTask = {
  processInstanceId: string
  taskDefinitionKey: string
}

export type FlowableTask = {
  id: string
  name?: string
  assignee?: string | null
  processInstanceId: string
  processDefinitionId: string
  taskDefinitionKey: string
  variables?: FlowableVariable[]
}

export type FlowableJob = {
  id: string
  elementId: string
  processInstanceId: string
  processDefinitionId: string
}

export type IssuedDocumentRow = {
  id: string
  process_instance_id: string
  issued_at: string
  template: string
}

export type QuyCheRow = {
  ma: string
  ten: string
  phien_ban: number
  at?: string
}

export type QuyCheDieuRow = {
  ma?: string
  phien_ban?: number
  ref: string
  thu_tu?: number
  tieu_de: string
  noi_dung?: string
  bam?: string
}

export type QuyCheLienKetRow = {
  ma: string
  ref: string
  loai: 'luat' | 'buoc'
  quy_trinh: string
  dich: string
  trang_thai: string
  nguon?: string
  ly_do?: string | null
  bam_dieu?: string
  bam_dich?: string
  nguoi?: string
}

export type SourcesData = {
  units: UnitRow[]
  staff: StaffRow[]
  budgets: BudgetRow[]
  history: HistorySpendingRow[]
  registry: RegistryEntry[]
  links?: LinkRow[]
  records: Record<string, Array<Record<string, unknown>>>
  sources: Array<{ view: string; nhan: string; phong_ban: string }>
  quyChe?: QuyCheRow[]
  quyCheDieu?: QuyCheDieuRow[]
  quyCheLienKet?: QuyCheLienKetRow[]
  quyCheDmns?: Record<string, string[]>
  roles: Array<{ ma: string; ten: string }>
  users: Array<{ username: string; firstName: string; lastName: string; email: string; roles: string[] }>
  processes: ProcessInfo[]
  // shown: what every step of the version the case runs on may read. Whoever asks the graph stands at no step.
  instances: Array<FlowableHistoricInstance & { shown: Shown }>
  openTasks: FlowableOpenTask[]
  documents: IssuedDocumentRow[]
  revoked: string[]
}

export type GraphNode = {
  key: string
  kind: string
  label: string
  scope: string
  props: Record<string, unknown>
  source: { kind: string; ref?: string }
  valid_from?: string
}

export type GraphEdge = {
  src: string
  dst: string
  kind: string
  props: Record<string, unknown>
  source: { kind: string; ref?: string }
}

export type GraphGrant = {
  scope: string
  role: string
}

export type ProjectedGraph = {
  nodes: GraphNode[]
  edges: GraphEdge[]
  grants: GraphGrant[]
}

// --- impact.ts / narrate.ts / service.ts / routes.ts ---

export type ConflictSideInput = {
  master?: string | null
  deviating?: string | null
  masterSource?: string | null
  deviatingSource?: string | null
}

export type ConflictSides = {
  same: boolean
  between: string
  fact: string
}

export type RequestFacts = {
  key: string
  label: string
  amount: number
  unit: string
  year: number
  submitter: string
  process: string
  category: string | null
  vendorTaxCode: string | null
  submittedAt: string
}

export type SliceBudget = {
  key: string
  label: string
  props: { limit: number; headThreshold: number }
}

export type SliceNode = {
  key: string
  label: string
  props?: Record<string, unknown>
}

export type SlicePeer = {
  key: string
  label: string
  props: {
    amount: number
    unit: string
    year: number
    submitter: string
    process: string
    category?: string | null
    vendor?: string | null
    submittedAt: string
    status: RequestStatus | string
    reviewed?: boolean // with approved: whether a review step decided
    sentBack?: boolean
    decidedAt?: string | null
    reasons?: string[]
    hidden?: boolean // a step may not read its figures: it counts in a budget sum and appears nowhere by itself
  }
}

export type SliceContact = {
  via: ContactKind | string
  tail: string
  record: { key: string; label?: string }
  person?: { key: string; label: string; unitLabel?: string | null; props?: { username?: string | null } } | null
}

export type SliceAsset = {
  key: string
  label: string
  props: { id: string; name?: string | null; expiresAt?: string | null }
  source: { department: string; view: string }
}

export type SliceVendorRecord = {
  key: string
  label: string
  props: { id: string }
  source: { department: string; view: string }
}

export type SliceConflict = {
  concept: string
  state?: string
  master?: string | null
  deviating?: string | null
  masterSource?: string | null
  deviatingSource?: string | null
}

export type ImpactSlice = {
  budget?: SliceBudget | null
  nextBudget?: SliceBudget | null
  unit?: SliceNode | null
  submitter?: SliceNode | null
  category?: SliceNode | null
  vendor?: SliceNode | null
  peers?: SlicePeer[]
  contacts?: SliceContact[]
  assets?: SliceAsset[]
  conflicts?: SliceConflict[]
  vendorRecords?: SliceVendorRecord[]
  state?: { version?: number | null; syncedAt?: string | null; error?: string | null }
}

export type ImpactPathStep =
  | { node: string; label: string }
  | { edge: string }
  | { fact: string }

export type ImpactFactor = {
  code: string
  dimension: ImpactDimension
  level: ImpactLevel | null
  text: string
  facts: Record<string, unknown>
  path: ImpactPathStep[]
  related: string[]
}

export type ImpactBudget = {
  limit: number
  approved: number
  justApproved?: { count: number; amount: number } // what this person approved a moment ago and `approved` does not hold yet
  pending: number
  amount: number
  remaining: number
  runOut: string | null
  yearEnd: string
}

export type ImpactPrice = {
  amounts: number[]
  median: number
  amount: number
  diff: number
}

export type ImpactGraphNode = {
  id: string
  label: string
  kind: string
  ring: number
  from: string
  facts: string
}

export type ImpactGraphEdge = {
  source: string
  target: string
  kind: string
}

export type ImpactGraph = {
  nodes: ImpactGraphNode[]
  edges: ImpactGraphEdge[]
}

export type ImpactComputed = {
  level: ImpactLevel | null
  factors: ImpactFactor[]
  budget: ImpactBudget | null
  price: ImpactPrice | null
  graph: ImpactGraph
}

export type NarrateResult = {
  text: string
  by: 'ai' | 'template'
  aiNgoai?: boolean
}

export type NarratorFn = (impact: { level: ImpactLevel | null; factors: Array<{ level: ImpactLevel | null; text: string }> }) => Promise<NarrateResult>

export type TaskImpactResponse = {
  dau: string // names these figures: the web sends it back with the decision to say what was on the screen
  level: ImpactLevel | null
  summary: NarrateResult | null
  dangViet?: true // the model is still wording the summary (GET .../impact/tom-tat); until then it is the fixed sentence
  budget: ImpactBudget | null
  factors: ImpactFactor[]
  graph: ImpactGraph
  goiY: GoiYResult
  syncedAt: string | null
  syncError: boolean
}

export type ImpactSummaryResponse = { dau: string; summary: NarrateResult }

// What of the impact was on the decider's screen, sealed with the decision: shown, not on the screen yet, other figures than
// the server can vouch for (also none, though it had sent them), or not known (decided away from the case page: in bulk, in chat,
// through an assistant).
export type HienThi = 'da-hien' | 'chua-hien' | 'khong-khop' | 'khong-ro'

export type ImpactLevelResult = {
  level: ImpactLevel | null
  failed: boolean
  why?: string // of a high level: the worst signal, in the words of the suggestion
  budget?: { key: string; limit: number; remaining: number; amount: number } // what batch approval adds up, for one unit and year
}

// --- phieu.ts / phieu-gui.ts / lien-thong.ts / lien-thong-routes.ts ---

export type PhieuField = {
  cot: string
  nhan: string
  cu: string | null
  moi: string
  khaiNiem: string | null
}

export type PhieuLyDo = {
  loai: 'ho-so' | 'xung-dot'
  tieuDe: string
  quyTrinh?: string
  nguoiGui?: string
  nguoiDuyet?: string
  deXuat?: number
  goc?: { donVi: string; phongBan: string } | null
}

export type PhieuRow = {
  id: number
  view: string
  nguon_nhan: string
  phong_ban: string
  don_vi: string
  thao_tac: 'them' | 'sua'
  khoa_cot: string
  khoa_gia_tri: string
  truong: PhieuField[]
  ly_do: PhieuLyDo
  ho_so: string | null
  trang_thai: string
  muc: string | null
  tao_luc: string
  doi_luc: string | null
  khop_luc: string | null
  khop_ban: string | null
  loi_nhan: string | null
  gui_loi: string | null
  process_instance_id?: string | null
  de_xuat_id?: number | null
  gui_lan?: number
  gui_than?: string | null
}

export type PhieuHistoryRow = {
  phieu_id?: number
  trang_thai: string
  boi: string
  luc: string
  ghi_chu: string | null
}

export type PhieuView = {
  id: number
  ma: string
  view: string
  nguon: string
  phongBan: string
  donVi: string
  thaoTac: 'them' | 'sua'
  khoa: { cot: string; nhan: string; giaTri: string }
  truong: PhieuField[]
  lyDo: PhieuLyDo
  hoSo: string | null
  trangThai: string
  muc: string | null
  taoLuc: string
  doiLuc: string | null
  khopLuc: string | null
  khopBan: string | null
  loiNhan: string | null
  guiLoi: string | null
  quaHan: boolean
  nhatKy: Array<{ trangThai: string; boi: string; luc: string; ghiChu: string | null }>
  viecId?: string // the open step the viewer may do
}

export type PhieuDraft = {
  khoa_van_tay: string
  view: string
  nguon_nhan: string
  phong_ban: string
  don_vi: string
  thao_tac: 'them' | 'sua'
  khoa_cot: string
  khoa_gia_tri: string
  truong: PhieuField[]
  ly_do: PhieuLyDo
  ho_so?: string
  de_xuat_id?: number
  luc?: string
}

export type PhieuSourceGroup = {
  view: string
  nhan: string
  phongBan: string
  donVi: string
  muc: 'tep' | 'ghi' | 'tu-doc'
  apNgay: boolean
  coDiaChi: boolean
  laChu: boolean
  xemDuoc: boolean // the reader may open its rows (GET /api/lien-thong/nguon/:view/du-lieu)
  phieu: PhieuView[]
}

export type SetApNgayResponse = {
  view: string
  apNgay: boolean
}

export type SetDichResponse = {
  view: string
  coDiaChi: boolean
}

export type LienThongPhieuResponse = {
  nguon: PhieuSourceGroup[]
}

export type LienThongQuyenResponse = {
  xem: boolean
  banDo: boolean
  quanTri: boolean
  taoSo: boolean // may make a register: heads a unit, or administers processes (registers/service.ts)
}

export type LienThongBanDoResponse = {
  sources: Array<Record<string, unknown> & { view: string; tep: boolean }>
  open: Array<Record<string, unknown> & {
    id: number
    loai: string
    unit: string
    title: string
    taoLuc: string
    unitName: string | null
    nguoiXuLy: string
    viecId?: string
    phieu: { id: number; ma: string; trangThai: string; quaHan: boolean } | null
  }>
  [key: string]: unknown
}

export type KhaiNiemEntry = {
  ma: string
  nhan: string
  loai: string
  loaiNhan: string
  goc: Array<{ view: string; nhan: string; donVi: string | null }>
  nguon: Array<{
    view: string
    nhan: string
    cot: string
    nhanCot: string | null
    donVi: string | null
    trangThai: string | undefined
    docLuc: string | null
  }>
  quyTrinh: Array<{ key: string; ten: string }>
  canhBao: Array<'chua-co-goc' | 'nhieu-goc'>
}

export type NganSachSoSanh = {
  donVi: string
  tenDonVi: string
  soGhi: number | null
  doThi: number | null
  khop: boolean
}

export type AdminLienThongNguonResponse = {
  tuDien: {
    khaiNiem: KhaiNiemEntry[]
    nganSach: NganSachSoSanh[] | null
    dongBoLuc: string | null
  } | null
  sources: Array<RegistryEntry & { returned: { by: string; note: string; at: string } | null }>
  candidates: Array<{
    view: string
    nhan: string
    phong_ban: string
    ca_nhan: boolean | null | undefined
    columns: CatalogColumn[]
  }>
  units: Array<{ code: string; name: string; coTruong: boolean }>
  links: NguonNgoaiListItem[]
  concepts: Record<string, { label: string; concepts: Array<{ value: string; label: string }> }>
}

export type RegisterNguonResponse = {
  id: number
  view: string
  state: 'cho-xac-nhan' | 'hoat-dong'
}

export type LienThongCuaToiResponse = {
  nguon: Array<NguonNgoaiMineItem & { columns: CatalogColumn[] }>
  donVi: Array<{ code: string; name: string }>
  nhanSu: Array<{ ma: string; ten: string; donVi: string }>
  concepts: Record<string, { label: string; concepts: Array<{ value: string; label: string }> }>
}

export type PatchNguonGocResponse = {
  view: string
  goc: string[]
}

export type DeleteNguonResponse = {
  view: string
  removed: boolean
}

export type TaskLienThongResponse = Record<string, unknown> & {
  id: number
  loai: string
  state: string
  laChu?: boolean
  apNgay?: boolean
}

// --- quy-che.ts / mo-phong.ts / quy-che-routes.ts ---

export type ClauseRecord = {
  ref: string
  thu_tu: number
  tieu_de: string
  noi_dung: string
  bam: string
}

export type ClauseDiffItem = {
  ref: string
  status: 'them' | 'giu' | 'doi' | 'bo'
  truoc: ClauseRecord | null
  sau: ClauseRecord | null
}

export type LinkCandidate = {
  id: string
  loai: 'luat' | 'buoc'
  quyTrinh: string
  dich: string
  label: string
  text: string
  bam: string
}

export type LinkProposal = {
  id: string
  score?: number
  lyDo: string
}

export type LinkStateValue = 'ok' | 'xem-lai' | 'mat'

export type MoPhongLever = 'hanMuc' | 'nguong'

export type MoPhongTable = {
  inputs: string[]
  outputs: string[]
}

export type MoPhongBudgetValues = {
  hasBudget: boolean
  left: number
  head: number
}

export type MoPhongCase = {
  key: string
  label: string
  unit: string
  process: string
  day: string
  amount: number
  now: MoPhongBudgetValues
  then: MoPhongBudgetValues
  hidden?: boolean
}

export type MoPhongRunResult = {
  level: string | null
  reason: string
}

export type MoPhongSummary = {
  soDeNghi: number
  doiCap: number
  len: number
  ve: number
  tien: number
  vuotDinhMuc: number
  theoThang: Array<{ thang: string; len: number; ve: number }>
  danhSach: Array<{
    key: string
    ngay: string
    donVi: string
    noiDung: string
    soTien: number
    tu: string | null
    den: string | null
    lyDo: string
  }>
}

export type MoneyChange = {
  cu: number
  moi: number
}

export type MoPhongFormUnit = {
  donVi: string
  ten: string
  nguong: number
  hanMuc: number
  goiY: Partial<Record<MoPhongLever, number>>
}

export type QuyCheLinkView = {
  loai: 'luat' | 'buoc'
  quyTrinh: string
  quyTrinhTen: string
  dich: string
  nhan: string
  trangThai: string
  nguon: string | undefined
  lyDo: string | null
  tinhTrang: LinkStateValue | null
}

export type QuyCheListResponse = {
  items: Array<{
    ma: string
    ten: string
    phienBan: number
    soDieu: number
    chuaThucThi: number
    at: string | undefined
  }>
}

export type QuyCheSaveResponse = {
  ma: string
  phienBan: number
  moi: boolean
  soSanh: ClauseDiffItem[] | null
}

export type QuyCheUngVienResponse = {
  items: Array<Omit<LinkCandidate, 'bam'>>
}

export type QuyCheDetailResponse = {
  ma: string
  ten: string
  phienBan: number
  phienBans: number[]
  dieu: Array<{
    ref: string
    tieuDe: string
    noiDung: string
    lienKet: QuyCheLinkView[]
    moPhong: boolean
  }>
  chuaThucThi: string[]
}

export type QuyCheSoSanhResponse = {
  tu: number
  den: number
  dieu: Array<{
    ref: string
    status: ClauseDiffItem['status']
    tieuDe: string
    anhHuong: Array<{ key: string; name: string; dangChay: number }>
  }>
}

// phienBan: the version it would become. soSanh: against the version in force, null for a first one.
export type QuyCheXemTruocResponse = {
  ma: string
  ten: string
  phienBan: number
  dieu: Array<{ ref: string; tieuDe: string; noiDung: string }>
  soSanh: QuyCheSoSanhResponse['dieu'] | null
}

export type MoPhongFormResponse = {
  ref: string
  nam: number
  phienBan: number
  levers: MoPhongLever[]
  goiY: (MoneyChange & { tuPhienBan: number }) | null
  donVi: MoPhongFormUnit[]
}

export type MoPhongRunResponse = MoPhongSummary & {
  ref: string
  nam: number
}

export type QuyCheLienKetListResponse = {
  lienKet: QuyCheLinkView[]
}

// --- thay-doi.ts / thay-doi-routes.ts ---

export type ShapeStep = {
  id: string
  ten: string
  nhom: string[]
  tiepTheo: string[]
}

export type ShapeRuleRow = LinkCandidate & {
  table: string
  tableName: string
  ruleId: string
}

export type ProcessShape = {
  key: string
  name: string
  steps: ShapeStep[]
  edges: Array<[string, string]>
  candidates: LinkCandidate[]
  rows: ShapeRuleRow[]
}

export type StepPick = {
  ten: string
  nhom: string[]
  tiepTheo: string[]
}

export type StepDiffItem = {
  id: string
  trangThai: 'them' | 'doi' | 'giu' | 'bo'
  doi: Array<'ten' | 'nhom' | 'tiepTheo'>
  truoc: StepPick | null
  sau: StepPick | null
}

export type RuleRowView = {
  id: string
  text: string
}

export type RuleRowDiffItem = {
  trangThai: 'giu' | 'doi-cho' | 'bo' | 'doi' | 'them'
  truoc: RuleRowView | null
  sau: RuleRowView | null
}

export type RuleTableDiff = {
  key: string
  ten: string
  trangThai: 'them' | 'bo' | 'doi'
  dong: RuleRowDiffItem[]
}

export type ShapeDiff = {
  buoc: StepDiffItem[]
  luat: RuleTableDiff[]
}

export type ClauseEffectLink = {
  ma: string
  ten: string | null
  ref: string
  tieuDe: string | null
  loai: 'luat' | 'buoc'
  dich: string
  nhan: string
  truoc: LinkStateValue
  sau: LinkStateValue
  dichMoi: string | null
}

export type ClauseEffects = {
  lienKet: ClauseEffectLink[]
  chuaCoDieu: Array<{ loai: 'luat' | 'buoc'; dich: string; nhan: string }>
}

export type ThayDoiListResponse = {
  processes: Array<{
    key: string
    name: string
    phienBan: number
    phienBanCu: number[]
    dangChay: number
  }>
}

export type ThayDoiSideView = {
  ten: string
  nhom: Array<{ ma: string; ten: string }>
  tiepTheo: Array<{ id: string; ten: string }>
}

export type ThayDoiVersionLabel =
  | { loai: 'phien-ban'; phienBan: number }
  | { loai: 'nhap'; baseVersion: number; cu: boolean }

export type ThayDoiImpactResponse = {
  key: string
  name: string
  truoc: ThayDoiVersionLabel
  sau: ThayDoiVersionLabel
  buoc: Array<{
    id: string
    trangThai: StepDiffItem['trangThai']
    doi: StepDiffItem['doi']
    ten: string
    truoc: ThayDoiSideView | null
    sau: ThayDoiSideView | null
    dangCho: number
  }>
  luat: RuleTableDiff[]
  cau: SentenceChange[] | null // the sentences that changed; null when one of the two cannot be read as a drawing
  thayDoiKhac: boolean | null
  dangChay: {
    tong: number
    theoPhienBan: Array<{ phienBan: number; so: number }>
    taiBuocDoi: number
  }
  donVi: Array<{ ma: string; ten: string; so: number; taiBuocDoi: number }> | null
  quyChe: ClauseEffects
  limited: boolean
}

export type ThayDoiDuongDiResponse = PathsResult & {
  key: string
  name: string
  phienBan: number
  limited: boolean
}

// --- Merged from types-a.ts (Task A1) ---

// --- Shared infrastructure helpers ---

export type GwClient = (token: string, path: string, opts?: GwOptions) => Promise<unknown>

export type LogFnLike = {
  (msg: string): void
  (obj: Record<string, unknown>, msg?: string): void
}

export type LogLike = {
  debug?: LogFnLike
  info?: LogFnLike
  warn?: LogFnLike
  error?: LogFnLike
}

// --- concepts.ts ---

export type NodeKind =
  | 'Organization'
  | 'Unit'
  | 'Person'
  | 'Role'
  | 'Process'
  | 'Step'
  | 'Rule'
  | 'DataSource'
  | 'Request'
  | 'Decision'
  | 'Document'
  | 'Budget'
  | 'Vendor'
  | 'Category'
  | 'Record'
  | 'Policy'
  | 'Clause'

export type EdgeKind =
  | 'memberOf'
  | 'subOrganizationOf'
  | 'hasRole'
  | 'hasStep'
  | 'reviewedBy'
  | 'usesRule'
  | 'readsSource'
  | 'ofProcess'
  | 'submittedBy'
  | 'chargedTo'
  | 'pays'
  | 'inCategory'
  | 'atStep'
  | 'on'
  | 'by'
  | 'issuedFor'
  | 'ofUnit'
  | 'fromSource'
  | 'ownedBy'
  | 'sameAs'
  | 'sharesContact'
  | 'suppliedBy'
  | 'hasClause'
  | 'enforcedBy'


export type ParsedConcept = {
  kind: ConceptKind
  concept: string
}

// --- format.ts ---


export type BudgetSharesInput = {
  limit?: number | null
  approved?: number | null
  pending?: number | null
}

export type BudgetShares = {
  approvedPct: number
  pendingPct: number
  withPendingPct: number
  leftPct: number
  hasPending: boolean
  over: boolean
}

export type BudgetRunOutInput = {
  limit?: number | null
  approved?: number | null
  pending?: number | null
  ti_le_da_dung?: number | null
  so_ngay_den_khi_can?: number | null
  so_ngay_sau_cho?: number | null
  can_truoc_cuoi_nam?: boolean | null
  can_sau_cho?: boolean | null
}

// --- expense.ts ---

export type ExpenseConfig = {
  amount: string
  unit: string
  category: string | null
  vendor: string | null
}

export type RequestFactsInput = {
  pid: string
  processKey: string
  vars: Record<string, unknown>
  startedAt: Date | string | number
}

// --- duong-di.ts ---

export type ActivityHistoryRow = {
  processInstanceId?: string | null
  activityId?: string | null
  activityType?: string | null
  startTime?: string | null
  endTime?: string | null
}

export type PathStep = {
  id: string
  ten: string
}

export type PathEdge = {
  tu: string
  den: string
  tuTen: string
  denTen: string
  so: number
  thietKe: boolean
}

export type PathEdgeBase = {
  tu: string
  den: string
  tuTen: string
  denTen: string
}

export type PathLoop = {
  buoc: string
  ten: string
  soHoSo: number
}

export type PathDuration = {
  buoc: string
  ten: string
  so: number
  gioTrungBinh: number | null // of the finished ones; null when none is
  dangCho: number // open now, which no average counts
  choLauNhat: number | null // whole hours of the longest of those
}

export type UsuallySlow = { key: string; process: string; step: string; name: string; hours: number; done: number; next: number | null } // done: how many the average is of; next: the average of the second slowest step

export type PathsResult = {
  soHoSo: number
  soXong: number // reached an end of the process
  dangMo: number
  daRut: number // taken back by the sender
  daHuy: number // ended in any other way without a result
  canh: PathEdge[]
  chuaDi: PathEdgeBase[]
  lapLai: PathLoop[]
  thoiGian: PathDuration[]
}

// --- embed.ts ---

export type EmbedKind = 'doc' | 'query'

export type EmbedFetch = (url: string, init?: RequestInit) => Promise<{ status: number; json: () => Promise<unknown> }>

export type EmbedderOptions = {
  url?: string
  model?: string
  fetch?: EmbedFetch
  timeoutMs?: number
  log?: LogLike
}

export type Embedder = {
  model: string
  enabled: boolean
  embed: (texts: string[], opts?: { kind?: EmbedKind }) => Promise<number[][]>
}

export type IndexRequestsResult = {
  saved: number
  embedded: number
  failed: number
}

// --- can-cu.ts ---

export type CanCuLinkRow = {
  ma: string
  ref: string
  loai: string
  quy_trinh: string
  dich: string
  trang_thai?: string
  bam_dieu?: string
  bam_dich?: string
}

export type CanCuPolicyRow = {
  ma: string
  ten: string
  phien_ban: number
}

export type CanCuClauseRow = {
  ma: string
  phien_ban: number
  ref: string
  thu_tu: number
  tieu_de: string
  noi_dung?: string | null
  bam: string
}

export type CanCuCandidate = {
  id?: string
  loai?: string
  quyTrinh?: string
  dich?: string
  label: string
  text?: string
  bam: string
}

export type CanCuLinkState = 'ok' | 'xem-lai' | 'mat'

export type CanCuTarget = {
  loai: string
  dich: string
  nhan: string
  buocNay: boolean
  tinhTrang: CanCuLinkState | null
}

export type CanCuClause = {
  ma: string
  ten: string
  phienBan: number
  ref: string
  tieuDe: string
  noiDung: string
  bam: string
  mucTieu: CanCuTarget[]
}

// --- bai-hoc.ts & bai-hoc-de-xuat.ts & bai-hoc-routes.ts ---

export type LessonSourceRow = {
  key: string
  at: string
  unit?: string | null
  unit_label?: string | null
  category?: string | null
  amount?: number | string | null
  reasons?: Array<{ decision?: string; reason?: unknown }> | null
}

export type ReasonCluster = {
  set: Set<string>
  khoa: string
  label: string
  variants: Set<string>
  texts: Map<string, { n: number; at: string }>
  requests: Set<string>
  decisions: { tuChoi: number; boSung: number }
  units: Map<string, number>
  categories: Map<string, number>
  first: string
  last: string
  rows: Map<string, LessonSourceRow>
}

export type LessonStateRow = {
  khoa: string
  an?: boolean | null
  luat?: {
    text: string
    category: string
    min: number
    field_category?: string
    field_amount?: string
  } | null
  phien_ban?: number | null
  nguoi?: string | null
  at?: string | null
}

export type LessonRule = {
  text: string
  category: string
  min: number
  version: number | null | undefined
  by: string | null | undefined
  at: string | null | undefined
}

export type LessonProposal = {
  category: { field: string; id: string; label: string }
  amount: { field: string; min: number }
  text: string
  matched: number
  hits: number
}

export type LessonFields = {
  category: string
  amount: string
}

export type Lesson = {
  ma: string
  text: string
  count: number
  requests: number
  tuChoi: number
  boSung: number
  units: Array<{ code: string; label: string; count: number }>
  categories: Array<{ id: string; label: string; count: number }>
  first: string
  last: string
  hidden: boolean
  rule: LessonRule | null
  proposal: LessonProposal | null
}

export type LessonWarning = {
  text: string
  count: number
  categories: string[]
}

export type LessonStartField = {
  id: string
  name: string
  type: string
  required?: boolean
  hint?: string | null
}

export type LessonChange =
  | { loai: 'luat'; luat: LessonProposal; lyDo: string }
  | { loai: 'sua_muc'; muc: string; ten: string; batBuoc: boolean; goiY: string | null; lyDo: string }
  | { loai: 'muc_moi'; ten: string; kieu: 'string' | 'long' | 'file'; batBuoc: boolean; goiY: string | null; lyDo: string }

export type LessonChangeProposed = LessonChange & {
  boi: 'ai' | 'luat'
}

// --- bai-hoc-de-xuat.ts & hoi-dap.ts ---

export type BaiHocListResponse = {
  processes: Array<{ key: string; name: string | null }>
  quyTrinh: string | null
  quanTri: boolean
  fields: LessonFields | null
  reasonsTable: boolean
  items: Lesson[]
}

// GET /api/bai-hoc/ho-so: the requests one reason sent back. rows: the newest the reader may open; total: all of them.
export type BaiHocHoSoResponse = {
  total: number
  rows: Array<{ id: string; title: string | null; at: string | null; state: string; href: string }>
}

export type BaiHocMutationResponse = {
  item: Lesson | undefined
}

export type BaiHocDeXuatResponse = {
  deXuat: LessonChangeProposed | null
  version: number
}

export type BaiHocCanhBaoResponse = {
  fields: LessonFields | null
  items: LessonWarning[]
}

// --- ban-sao.ts & ban-sao-routes.ts ---

export type BanSaoNode = {
  key: string
  kind: NodeKind
  label: string
  props?: Record<string, unknown> | null
  source?: { kind?: string | null; ref?: string | null } | null
  tu?: string | null
}

export type BanSaoEdge = {
  kind: EdgeKind
  src: string
  dst: string
  props?: Record<string, unknown> | null
}

export type BanSaoJsonLdDoc = {
  '@context': Record<string, unknown>
  '@id': string
  '@type': string[]
  'dct:created': string | undefined
  'placetflow:asOf': string | null
  'placetflow:limited': boolean
  '@graph': Array<Record<string, unknown>>
}

// GET /api/ban-sao/hom-nay. ketQua null: a request was sent; else the decision, with the step it was made at.
export type BanSaoHomNaySuKien = { at: string; ungDung: string; buoc: string | null; ketQua: string | null }
export type BanSaoHomNayResponse = {
  ungDung: Array<{ key: string; name: string; dangChay: number; xong: number }>
  dem: { gui: number; duyet: number; tuChoi: number; boSung: number }
  suKien: BanSaoHomNaySuKien[]
}

export type BanSaoTimResponse = {
  items: unknown[]
}

export type BanSaoNutResponse = {
  node: {
    key: string
    kind: NodeKind
    label: string
    props: Record<string, unknown>
    nguon: { kind: string | null; ref: string | null }
    tu: string | null | undefined
  }
  links: unknown[]
  total: number
  limited: boolean
}

// --- ban-tin.ts & ban-tin-routes.ts ---

export type BulletinPathPart =
  | { node: string; label: string }
  | { edge: string }
  | { fact: string }

export type BulletinLink = {
  route: string
  query: Record<string, string>
}

export type BulletinItem = {
  key: string
  code: string
  level: ImpactLevel
  units: string[]
  leadersOnly: boolean
  forAdmin?: boolean
  facts: Record<string, unknown>
  text: string
  path: BulletinPathPart[]
  link: BulletinLink
}

export type BulletinContactRow = {
  vendor: { key: string; label: string }
  record: string
  via: string
  tail: string
  person?: { key: string; label: string; unitLabel?: string | null } | null
}

export type BulletinConflictRow = {
  id: number | string
  openedAt: string
  concept: string
  unit?: string | null
  vendor?: { key: string; label: string } | null
  master?: string | null
  deviating?: string | null
  masterSource?: string | null
  deviatingSource?: string | null
  state?: string | null
}

export type BulletinBudgetRow = {
  unit: string
  unitLabel?: string | null
  daysLeft: number
  burnPerMonth: number
  limit: number
  approved: number
}

export type BulletinAssetRow = {
  key: string
  label: string
  name?: string | null
  department: string
  unit?: string | null
  expiresAt: string
}

export type BulletinFileRow = {
  slug: string
  ten: string
  donVi: string
  docLuc: string
  dangKy: string
}

export type BulletinTicketRow = {
  id: number | string
  nguon: string
  phongBan: string
  donVi: string
  trangThai: string
  taoLuc: string
  doiLuc: string
  guiLoi?: string | null
  loiNhan?: string | null
  loaiLyDo?: string | null
  tuChoiBoi?: string | null
  goc?: string | null
}

export type BulletinData = {
  contacts?: BulletinContactRow[] | null
  conflicts?: BulletinConflictRow[] | null
  budgets?: BulletinBudgetRow[] | null
  assets?: BulletinAssetRow[] | null
  files?: BulletinFileRow[] | null
  tickets?: BulletinTicketRow[] | null
  state?: { syncedAt?: string | null; error?: unknown } | null
}

export type BulletinViewer = {
  leader: boolean
  heads: string[]
  admin: boolean
}

export type UnitRef = {
  ma_dv: string
  ten?: string
  nhom_truong?: string | null
}

export type OverdueTaskRow = {
  id?: string
  name: string
  createTime: string
  processDefinitionId: string
  taskDefinitionKey: string
  assignee?: string | null
  processInstanceId?: string
  variables?: Array<{ name: string; value: unknown }>
}

export type BanTinResponse = {
  level: ImpactLevel | null
  items: BulletinItem[]
  the: unknown[]
  summary: unknown
  dangViet?: true // as in TaskImpactResponse; the sentence is at GET /api/ban-tin/tom-tat
  syncedAt: string | null
  syncError: boolean
  daXuLy: BanTinDaXuLy[]
}

// An item a leader marked as checked today. cuaToi: the reader did it, so they may take it back.
export type BanTinDaXuLy = { key: string; ketLuan: string; nguoi: string; luc: string; lyDo: string; cuaToi: boolean }

export type BanTinTomTatResponse = { summary: NarrateResult | null }

export type BanTinGuiResponse = {
  posts: unknown
}

export type BanTinNhacRecipient = {
  username: string
  ten: string
  soHoSo: number
}

// Who a reminder would reach now, and who already had today's.
export type BanTinNhacXemResponse = Pick<BanTinNhacResponse, 'nguoiNhan' | 'daNhac' | 'kenh'>

export type BanTinNhacResponse = {
  daGui: number
  trangThai: 'khong-co-nguoi-nhan' | 'da-nhac-hom-nay' | 'da-xep-hang' | 'da-xep-hang-mot-phan'
  soHoSo: number
  daNhacTruocDo: number
  kenh: 'Mattermost' | null // null: this installation has no chat, the reminder stands on the task only
  nguoiNhan: BanTinNhacRecipient[]
  daNhac: BanTinNhacRecipient[]
  thongBao: string
}

export type BanTinGiaoTamListResponse = {
  // dangGiu: who else may decide it now, by name; daGiao: who a leader gave it to for now; luc: null when only the first time is known
  viec: Array<{ id: string; tieuDe: unknown; soNgay: number; dangGiu: string[]; daGiao: { ten: string; luc: string | null } | null }>
  // In the order they are offered. viec: the cases this person may take; toi: the leader who asks
  goiY: Array<{ username: string; ten: string; ly: string; nhom: 'truong' | 'bgd' | 'nhan-vien'; viec: string[]; toi?: true }>
  // Who is left out for these cases: sent them, may decide them already, or has no account that signs in
  vang: Array<{ ten: string; vi: 'gui' | 'giu' | 'tat'; viec: string[]; toi?: true }>
}

export type BanTinGiaoTamResponse = {
  daGiao: number
}

export type BanTinDaKiemTraResponse = {
  ok: true
}

// --- hop-den-outbox.ts & hop-den-routes.ts ---

export type HopDenPayload = {
  task_id: string
  process_instance_id: string
  quy_trinh: string
  quyet_dinh: string
  nguoi: string
  [key: string]: unknown
}

export type HopDenSpoolStage = 'staging' | 'reconciling' | 'pending'

export type HopDenSpoolRecord = {
  v: 1
  stage: HopDenSpoolStage
  attemptId: string | null
  taskId: string
  capturedAt: string
  attempts: number
  verifyMisses: number
  nextTry: string
  lastError: string | null
  payload: HopDenPayload
}

export type HopDenSpoolEntry = HopDenSpoolRecord & {
  name: string
}

export type HopDenStore = {
  write: (name: string, value: HopDenSpoolRecord) => Promise<void>
  remove: (name: string) => Promise<void>
  list: () => Promise<HopDenSpoolEntry[]>
}

export type HopDenPendingItem = {
  taskId: string
  attemptId: string | null
  processInstanceId: string
  processKey: string
  decision: string
  by: string
  capturedAt: string
  ageMs: number
  attempts: number
  verifyMisses: number
  nextTry: string
  stage: 'pending' | 'reconciling'
}

export type HopDenStatus = {
  pending: number
  reconciling: number
  total: number
  oldestAt: string | null
  oldestAgeMs: number | null
  lastRecoveredAt: string | null
}

export type HopDenFlushResult =
  | { recovered: number; skipped: true }
  | { recovered: number; remaining: number; reconciling: number }

export type HopDenOutbox = {
  nowIso: () => string
  stage: (payload: HopDenPayload, opts?: { capturedAt?: string }) => Promise<string>
  discard: (attemptId: string | null | undefined) => Promise<void>
  markReconciling: (attemptId: string | null | undefined, err: unknown) => Promise<void>
  confirm: (attemptId: string | null | undefined, payload: HopDenPayload, capturedAt?: string) => Promise<void>
  deliverNow: (svc: string, payload: HopDenPayload, capturedAt?: string, attemptId?: string | null) => Promise<{ ok: true; res: unknown } | { ok: false; err: unknown }>
  flush: (opts?: { force?: boolean; onStartup?: boolean }) => Promise<HopDenFlushResult>
  listPending: () => Promise<HopDenPendingItem[]>
  status: () => Promise<HopDenStatus>
  tick: () => Promise<void>
  start: () => void
  stop: () => void
}

export type ProcessDefinitionSummary = {
  id: string
  key: string
  managedBy?: string
  name?: string | null
  version: number
}

export type SealCheckRow = {
  bam_khop: boolean
  so_khop: boolean
  chuoi_khop: boolean
  dau_so?: unknown
}

export type RequestSeal = {
  seq: number
  at: string
  decision: string
  ok: boolean
}

export type HopDenListItem = {
  seq: number
  at: string
  processInstanceId: string
  process: string
  title: string | null
  decision: string
  by: { username: string; name: string }
  level: string | null
  amount: number | null // as the decider saw it
  why: string | null // for a high level: what made it so, in a few words
  hienThi?: HienThi | null // absent on a record sealed before it was kept
}

export type HopDenListResponse = {
  items: HopDenListItem[]
  next: number | null
}

export type HopDenNguoiResponse = { nguoi: Array<{ username: string; name: string }> }

export type HopDenTheoGoiYResponse = {
  coGoiY: number
  theo: number
}

export type HopDenChoResponse = HopDenStatus & {
  items: HopDenPendingItem[]
}

export type HopDenDetailResponse = {
  seq: number
  at: string
  decidedAt: string
  processInstanceId: string
  process: string
  title: string | null
  decision: string
  by: { username: string; name: string }
  href: string | null // the case, where this viewer may open it
  step: unknown
  xacThuc: unknown
  thietBi: unknown
  body: Record<string, unknown>
  qr: string
  check: {
    bamKhop: boolean
    soKhop: boolean
    chuoiKhop: boolean
    dauSo: unknown
  }
}

export type TheoNgayResponse = {
  ngay: unknown
  homNay: unknown
}

// --- duong-tat.ts & hoi-dap.ts & hoi-dap-routes.ts ---

export type HoiDapToolName = 'tim_ho_so' | 'tong_hop' | 'ly_do' | 'ngan_sach' | 'xem' | 'viec_cho'
export type HoiDapStatusIn = 'da-duyet' | 'tu-choi' | 'dang-cho' | 'bo-sung'
export type HoiDapStatusKey = 'approved' | 'rejected' | 'pending' | 'returned' | 'other'
export type HoiDapGroupByField = 'don_vi' | 'quy_trinh' | 'loai_chi' | 'nha_cung_cap' | 'trang_thai' | 'nam' | 'thang' | 'quy'
export type HoiDapListField = 'don_vi' | 'quy_trinh' | 'loai_chi' | 'nha_cung_cap'
export type HoiDapFilterParam = 'unit' | 'process' | 'category' | 'vendor'
export type HoiLaiCan = 'don_vi' | 'nam' | 'quy_trinh' | 'viec'
export type KieuTongHopDonVi = 'tong' | 'so-sanh' | 'tong-va-don-vi'
export type PhamViXem = 'day-du' | 'mot-phan' | 'khong-ro'

export type HoiDapCatalogEntry = {
  filter: string
  key: string
  name: string
  head?: string | null
  member?: boolean
}

export type DuongTatCatalog = {
  lists: {
    don_vi: Map<string, HoiDapCatalogEntry>
    quy_trinh?: Map<string, HoiDapCatalogEntry>
    loai_chi?: Map<string, HoiDapCatalogEntry>
    nha_cung_cap?: Map<string, HoiDapCatalogEntry>
  }
}

export type HoiDapCatalog = {
  lists: Record<HoiDapListField, Map<string, HoiDapCatalogEntry>>
  names: Record<HoiDapFilterParam, Map<string, string>>
  hide: (key: string) => string
  years: number[]
  mine?: HoiDapCatalogEntry | null
  cuaToi?: HoiDapCatalogEntry | null
  nguoi?: import('./duong-tat.ts').NguoiHoi
  nganSach?: boolean // the asker may read the budget of some unit
}

export type RawPlanStep = {
  cong_cu: HoiDapToolName
  tu_khoa?: string
  don_vi?: string
  quy_trinh?: string
  loai_chi?: string
  nha_cung_cap?: string
  trang_thai?: HoiDapStatusIn
  nam?: number
  thoi_gian?: string
  so_tien_tu?: number
  so_tien_den?: number
  sap_xep?: 'so_tien'
  nhom_theo?: HoiDapGroupByField
  doi_tuong_loai?: HoiDapListField
  doi_tuong?: string
  sap_het?: boolean
  loc?: 'vuot' | 'nhanh'
}

export type HoiLaiPrompt = {
  cau: string
  can: HoiLaiCan
}

export type PreviousTurn = {
  cau?: string | null
  traLoi?: string | null
  hoiLai?: { cau: string; can: string } | null
}

export type HieuNhanhResult =
  | { buoc: RawPlanStep[]; hieuLa?: string; ghiChu?: string; hoiLai?: undefined } // ghiChu: what of the question the steps do not answer
  | { hoiLai: HoiLaiPrompt; buoc?: undefined; hieuLa?: undefined; ghiChu?: undefined }

export type DuongTatFact = {
  id: string
  key?: string
  kind?: string
  loai?: string
  ten?: string
  chiTiet?: string[]
  duyetNhanh?: { du?: boolean; lyDo?: string | null }
}

export type HoiDapFact = {
  key: string
  id: string
  kind: string
  loai: string
  ten: string
  chiTiet: string[]
  href?: string
  cho?: string
  duyetNhanh?: { du?: boolean; lyDo?: string | null }
}

export type TongHopSummary = {
  soDeNghi: number
  soTien: number | null
  ky: string | null
  trangThai: string | null
  boLocKhac: string | null
  donVi: string | null
  phamViXem: PhamViXem
  xacNhanKhong: boolean
  xacNhanBoi: 'head' | 'budget' | null
  nguonId: string
}

export type DongSoSanh = {
  nhom: string
  maNhom: string
  ky: string | null
  trangThai: string | null
  boLocKhac?: string | null
  soDeNghi: number | null
  soTien: number | null
  phamViXem: PhamViXem
  xacNhanKhong?: boolean
  xacNhanBoi?: 'head' | 'budget' | null
  canCu?: string | null
  nguonIds: string[]
}

export type StepRunLike = {
  failed?: boolean
  count?: number
  search?: 'semantic' | 'keyword' | null
  confirmedZero?: boolean
  confirmedBy?: 'head' | 'budget' | null
  partialScope?: boolean
  scope?: string
  kieuHienThi?: KieuTongHopDonVi | null
  tong?: TongHopSummary | null
  dongSoSanh?: DongSoSanh[]
  facts?: DuongTatFact[]
  rows?: unknown[]
}

export type HoiDapCitation = {
  key: string
  kind: string
  kindLabel: string
  label: string
  line: string
  open: boolean
  href?: string
  cho?: string
}

export type HoiDapStepSummary = {
  tool: HoiDapToolName
  label: string
  count: number
}

export type HoiDapStepEvent = {
  ma: string
  loai: string
  trangThai: 'dang' | 'xong' | 'loi'
  nhan: string
  chiTiet?: string
  nut?: Array<{ key: string; kind: string; nhan: string }>
}

export type HoiDapPageContext = {
  moTa?: unknown
  facts: HoiDapFact[]
}

export type HoiDapLiveReaders = {
  deNghiCuaToi?: () => Promise<Array<{ id: string; title: string; status: string; process?: string | null }> | null> // what the asker sent, newest first
  guiDuoc?: () => Promise<string[] | null> // the kinds of request they may send, by name
  viecCho?: () => Promise<{ viec: Array<{ title?: string }>; facts: HoiDapFact[] } | null>
}

export type HoiDapAskOptions = {
  onStep?: (event: HoiDapStepEvent) => void
  nguCanh?: HoiDapPageContext | null
  truoc?: PreviousTurn | null
  nguon?: HoiDapLiveReaders | null
}

export type HoiDapChiIntent = {
  moTa: string
  soTien: number | null
  donVi: string | null
  loaiChi: string | null
  donViTen: string | null
  loaiChiTen: string | null
}

export type HoiDapAskResponse = {
  answer: { text: string; by: 'tra-thang' | 'mau' | 'hoi-lai' | 'ai' }
  citations: HoiDapCitation[]
  steps: HoiDapStepSummary[]
  search: 'semantic' | 'keyword' | null
  goiY?: string[]
  hoiLai?: HoiLaiPrompt
  luaChon?: Array<{ nhan: string; cau: string }>
  chi?: (HoiDapChiIntent & { goiY: GoiYChiResult }) | null
  hieuLa?: string
  aiNgoai?: true
}

export type HoiDapUserLike = {
  username?: string
  token: string
  roles?: string[]
}

export type HoiDapQuyenResponse = {
  xem: boolean
  nganSach: boolean // may read the budget of some unit: only then is a question about one offered
}

export type HoiDapNodeResponse = {
  key: string
  kind: string
  kindLabel: string
  label: string
  facts: Array<{ name: string; value: string }>
  dataCheck?: { points: string[]; note: string } // a supplier: what this reader may be told that the data say (hoi-dap.ts)
  links: Array<{ edge: string; edgeLabel: string; key: string; kind: string; kindLabel: string; label: string }>
}

export type HoiDapSimilarItem = {
  key: string
  label: string
  amount: number | null
  status: string | null
  statusLabel: string | null
  submittedAt: string | null
  similarity: number
}

export type HoiDapSimilarResponse = {
  items: HoiDapSimilarItem[]
  search: 'off' | 'semantic'
}

export type HoiDapService = {
  catalog: (user: HoiDapUserLike) => Promise<unknown>
  ask: (user: HoiDapUserLike, question: string, opts?: HoiDapAskOptions) => Promise<HoiDapAskResponse>
  node: (user: HoiDapUserLike, key: string) => Promise<HoiDapNodeResponse>
  similar: (user: HoiDapUserLike, requestKey: string) => Promise<HoiDapSimilarResponse>
}

// SPDX-License-Identifier: Apache-2.0
// Shared types for the assistant (tro-ly) domain and its route responses.
import type { AuthUser, GwOptions, IdpOptions, TokenExchangeResponse } from '../infra/platform.ts'
import type {
  AgentHelperOptions,
  ChatFn,
  ChatMessage,
  ChatOptions,
  ChatReply,
  ChatTool,
  DraftFormProperty,
} from '../ai/types.ts'
import type {
  BanTinResponse,
  BudgetRunOutInput,
  BulletinItem as EkgBulletinItem,
  BulletinLink as EkgBulletinLink,
  BulletinViewer as EkgBulletinViewer,
  HoiDapAskOptions,
  HoiDapAskResponse,
  HoiDapLiveReaders,
  HoiDapChiIntent,
  HoiDapCitation as EkgHoiDapCitation,
  HoiDapService as EkgHoiDapService,
  HoiDapSimilarItem,
  HoiDapSimilarResponse,
  HoiDapStepEvent,
  ImpactBudget as EkgImpactBudget,
  ImpactComputed,
  ImpactFactor as EkgImpactFactor,
  ImpactLevel,
  ImpactPathStep,
  ImpactPrice,
  NguonCuItem,
  TaskImpactResponse,
} from '../ekg/types.ts'
import type {
  OverviewCard,
  OverviewChart,
  OverviewQuota,
  OverviewResponse,
  OverviewTableRow,
  OverviewTrend,
} from '../insights/types.ts'
import type { MattermostClient as IntegrationsMattermostClient } from '../integrations/types.ts'
import type {
  ProcessCatalogField,
  ProcessCatalogItem,
  ProcessCatalogStep,
  TaskDetailResponse,
  TaskSummary as RequestsTaskSummary,
} from '../requests/types.ts'
import type { FormEnumValue, FormProperty } from '../workflow/types.ts'

// --- Common helper types ---

export type SimpleLog = {
  warn: {
    (msg: string): void
    (obj: Record<string, unknown>, msg?: string): void
  }
  error?: {
    (msg: string): void
    (obj: Record<string, unknown>, msg?: string): void
  }
}

export type GwCall = (token: string, path: string, opts?: GwOptions) => Promise<unknown>
export type IdpCall = <T = unknown>(path: string, opts?: IdpOptions) => Promise<{ status: number; body: T }>
export type TokenExchangeCall = (userId: string) => Promise<TokenExchangeResponse>
export type VerifyUserCall<U = AuthUser> = (header: string | undefined) => Promise<U>

export type TroLyUser = Pick<AuthUser, 'username' | 'roles' | 'token'> & { name?: string }

export type AppReader = (path: string) => Promise<unknown>
export type AppPoster = (path: string, body?: unknown) => Promise<unknown>

// --- Cross-domain types (re-exported or derived from canonical domain types) ---

export type { FormEnumValue, ImpactLevel, ImpactPrice }

export type ImpactPathNode = Partial<
  Extract<ImpactPathStep, { node: string }>
  & Extract<ImpactPathStep, { edge: string }>
  & Extract<ImpactPathStep, { fact: string }>
>

export type ImpactFactor = Pick<EkgImpactFactor, 'code' | 'level'>
  & Partial<Pick<EkgImpactFactor, 'text' | 'facts'>>
  & {
    dimension: EkgImpactFactor['dimension'] | (string & {})
    path?: ImpactPathNode[]
    related?: unknown[]
  }

export type ImpactBudget = Omit<EkgImpactBudget, 'runOut' | 'yearEnd'> & {
  runOut?: EkgImpactBudget['runOut']
  yearEnd?: EkgImpactBudget['yearEnd'] | null
  headThreshold?: number | null
}

export type ImpactData = Partial<Pick<ImpactComputed, 'price'>> & {
  budget?: ImpactBudget | null
  factors?: ImpactFactor[]
  goiY?: (Omit<Partial<TaskImpactResponse['goiY']>, 'chips'> & {
    chips?: Array<Pick<GoiYChip, 'ma' | 'nhan'> & Partial<Pick<GoiYChip, 'muc' | 'canCu'>>>
  }) | null
}

export type StaleSource = NguonCuItem

export type BulletinViewer = Omit<EkgBulletinViewer, 'admin'> & Partial<Pick<EkgBulletinViewer, 'admin'>>

export type BulletinLink = Pick<EkgBulletinLink, 'route'> & Partial<Pick<EkgBulletinLink, 'query'>>

export type BulletinItem = Pick<EkgBulletinItem, 'key' | 'code' | 'text' | 'forAdmin'>
  & Partial<Pick<EkgBulletinItem, 'units' | 'leadersOnly' | 'facts'>>
  & {
    level: string
    path?: ImpactPathNode[]
    link?: BulletinLink | null
  }

export type BulletinResponseLike = Omit<Partial<BanTinResponse>, 'items' | 'the'> & {
  items?: BulletinItem[]
  the?: Array<Partial<TheBanTin> & Pick<TheBanTin, 'key' | 'ketLuan'>>
}

export type NganSachRow = BudgetRunOutInput & {
  don_vi?: string
  unit?: string
}

export type HoiDapCitation = Partial<EkgHoiDapCitation>

export type HoiDapStep = Omit<HoiDapStepEvent, 'loai' | 'trangThai'> & {
  loai?: HoiDapStepEvent['loai']
  trangThai: string
}

export type HoiDapChi = Partial<HoiDapChiIntent> & {
  goiY?: Partial<GoiYChiResult>
}

export type HoiDapResult = Omit<HoiDapAskResponse, 'answer' | 'citations' | 'steps' | 'search' | 'chi' | 'aiNgoai' | 'hoiLai' | 'luaChon'> & {
  answer: Omit<HoiDapAskResponse['answer'], 'by'> & { by?: string }
  citations: HoiDapCitation[]
  steps: unknown[]
  search: unknown
  chi?: HoiDapChi | null
  aiNgoai?: boolean
  hoiLai?: HoiLai
  luaChon?: LuaChon[]
  [key: string]: unknown
}

export type HoiDapService<U = AuthUser> = {
  ask: (
    user: U,
    question: Parameters<EkgHoiDapService['ask']>[1],
    opts?: Omit<HoiDapAskOptions, 'onStep' | 'nguCanh' | 'truoc' | 'nguon'> & {
      onStep?: (step: HoiDapStep) => void
      nguCanh?: PageContext | null
      truoc?: PreviousTurn | null
      nguon?: LiveSources | null
    },
  ) => Promise<HoiDapResult>
  catalog?: (user: U) => ReturnType<EkgHoiDapService['catalog']>
}

export type FormField = Omit<ProcessCatalogField, 'name'> & {
  name: string
  values?: FormEnumValue[]
}

export type TaskFormField = Pick<FormProperty, 'id'>
  & Partial<Omit<FormProperty, 'id' | 'device'>>
  & {
    device?: unknown
    values?: FormEnumValue[]
  }

export type CatalogProcess = Pick<ProcessCatalogItem, 'id' | 'key'>
  & Partial<Pick<ProcessCatalogItem, 'description' | 'department' | 'starters' | 'document'>>
  & {
    name: string
    fields?: FormField[]
    steps?: Array<Pick<ProcessCatalogStep, 'name'> & Partial<Omit<ProcessCatalogStep, 'name'>>>
  }

export type TaskSummary = Pick<RequestsTaskSummary, 'id' | 'name'>
  & Partial<Pick<RequestsTaskSummary, 'taskDefinitionKey' | 'impactLevel' | 'impactFailed' | 'review' | 'ownRequest' | 'escalation'>>
  & {
    title?: string
    process?: string
    processKey?: string
    initiator?: string
    createTime: NonNullable<RequestsTaskSummary['createTime']>
    aiVerdict?: string | null
    aiBy?: RequestsTaskSummary['aiBy']
    form?: TaskFormField[]
  }

export type TaskDetail = Pick<TaskDetailResponse, 'name'>
  & Partial<Pick<TaskDetailResponse, 'id' | 'process' | 'initiator'>>
  & {
    details?: Array<Omit<TaskDetailResponse['details'][number], 'name' | 'device'> & { name?: string; device?: unknown }>
    form?: TaskFormField[]
    rule?: (Partial<Omit<NonNullable<TaskDetailResponse['rule']>, 'reasons'>> & { reasons?: Array<string | null | undefined> }) | null
    linked?: Array<Pick<TaskDetailResponse['linked'][number], 'name'> & Partial<Omit<TaskDetailResponse['linked'][number], 'name' | 'fields'>> & {
      fields?: Array<Pick<TaskDetailResponse['linked'][number]['fields'][number], 'label'> & { value: unknown }>
    }>
    ai?: (Partial<Omit<NonNullable<TaskDetailResponse['ai']>, 'verdict' | 'review'>> & { verdict?: string | null; review?: string | null }) | null
  }

export type SimilarRequests = {
  search?: HoiDapSimilarResponse['search'] | (string & {})
  items?: Array<Pick<HoiDapSimilarItem, 'key' | 'label' | 'similarity'> & Partial<Omit<HoiDapSimilarItem, 'key' | 'label' | 'similarity'>>>
}

export type OverviewData = Partial<Pick<OverviewResponse, 'days' | 'explain'>> & {
  view?: OverviewResponse['view'] | (string & {})
  cards?: Array<Pick<OverviewCard, 'id' | 'label'> & Partial<Pick<OverviewCard, 'note'>> & {
    value: unknown
    trend?: (Partial<Omit<OverviewTrend, 'prev'>> & { prev?: OverviewTrend['prev'] | null }) | null
  }>
  quotas?: Array<Pick<OverviewQuota, 'code' | 'unit' | 'used'> & {
    limit: NonNullable<OverviewQuota['limit']>
    left: NonNullable<OverviewQuota['left']>
  }> | null
  table?: Array<Omit<OverviewTableRow, 'avgHours' | 'aiWarnRate'> & Partial<Pick<OverviewTableRow, 'avgHours' | 'aiWarnRate'>>> | null
  chart?: (Partial<Pick<OverviewChart, 'labels'>> & {
    kind?: OverviewChart['kind'] | (string & {})
    series: Array<Pick<OverviewChart['series'][number], 'label'> & Partial<Pick<OverviewChart['series'][number], 'id'>> & {
      values: Array<OverviewChart['series'][number]['values'][number] | string>
    }>
  }) | null
}

export type LlmMessage = ChatMessage

export type LlmTool = ChatTool

export type LlmReply = ChatReply

export type LlmChatOptions = ChatOptions

export type LlmChatFn = ChatFn

export type DraftFormFn = (
  processName: string,
  fields: DraftFormProperty[],
  text: string,
  opts?: AgentHelperOptions,
) => Promise<Record<string, unknown>>

export type MattermostClient = (...args: Parameters<IntegrationsMattermostClient>) => ReturnType<IntegrationsMattermostClient>

// --- Commands (lenh.ts) ---

export type CommandName = 'hoi' | 'tro-giup'

export type CommandSpec = {
  ai: boolean
  mo: string
  vd: string
  goiY: string
}

export type ParsedCommand = {
  lenh: CommandName | null
  text: string
  unknown?: string
}

// --- Money (so-tien.ts) ---

export type MoneyRange = {
  duoi?: number
  tren?: number
}

// --- Queue (hang-doi.ts) ---

export type BusyCode = 'gioi-han' | 'ban'

export type QueueLimits = {
  running: number
  waiting: number
  perMinute: number
}

export type AiQueue = {
  run: <T>(who: string, job: () => T | Promise<T>) => Promise<T>
  size: () => { running: number; waiting: number }
}

// --- Assistant log (nhat-ky.ts) ---

export type Kenh = 'web' | 'rieng' | 'kenh' | 'lenh' | 'mcp'
export type KetQua = 'tra-loi' | 'khong-du' | 'gioi-han' | 'ban' | 'loi' | 'chua-lien-ket'

export type NhatKyWriteRow = {
  username: string
  ho_ten?: string
  roles?: string[]
  kenh?: Kenh | string
  kenh_ten?: string
  lenh?: string | null
  cau_hoi?: string
  cach?: string
  ket_qua?: KetQua | string
  tra_loi?: string
  so_can_cu?: number
  ms?: number
}

export type NhatKyRow = NhatKyWriteRow & {
  id?: number
  at?: string
  don_vi?: string[]
  [key: string]: unknown
}

export type NhatKyTuanRow = {
  lenh?: string | null
  cach?: string
  ket_qua?: string
  ms: number
}

export type NhatKyThongKe = {
  tong: number
  theoLuat: number | null
  trungViMs: number | null
  p95Ms: number | null
  chuaTraLoi: number
}

export type NhatKyFilter = {
  donVi?: string
  kenh?: Kenh
  ketQua?: KetQua
  limit?: number
}

export type NhatKyWriter = {
  ghi: (row: NhatKyWriteRow) => unknown
}

export type NhatKyService = {
  ghi: (row: NhatKyWriteRow) => Promise<void>
  doc: (user: Pick<AuthUser, 'token'>, filter?: NhatKyFilter) => Promise<NhatKyRow[]>
  tuan: (user: Pick<AuthUser, 'token'>) => Promise<NhatKyTuanRow[]>
  xemDuoc: (user: Pick<AuthUser, 'token'>) => Promise<boolean>
}

// --- Suggestions (goi-y.ts, chi.ts) ---

export type GoiYMuc = 'ok' | 'luu-y' | 'xem-ky' | 'chan' | 'chua-kiem-tra'

export type GoiYChip = {
  ma: string
  chieu?: string
  muc: GoiYMuc
  nhan: string
  canCu: Array<ImpactPathNode | ImpactPathNode[]>
  lienQuan?: unknown[]
}

export type GoiYNganSach = {
  han: number
  daDung: number // approved
  dangCho?: number // of others, still waiting
  khoanNay: number
  con: number
}

export type GoiYGia = {
  diem: number[]
  trungVi: number
  khoanNay: number
  chenh: number
}

export type GoiYResult = {
  muc: GoiYMuc
  ketLuan: string
  nut: 'duyet' | 'xem' | 'tra-lai' // xem: read it first, no button leads
  chips: GoiYChip[]
  nganSach: GoiYNganSach | null
  gia: GoiYGia | null
}

export type GoiYChiBudget = {
  limit: number
  approved?: number | null
  pending?: number | null
  headThreshold?: number | null
}

export type GoiYChiLyDo = {
  text: string
  count: number
}

export type GoiYChiResult = {
  muc: GoiYMuc
  ketLuan: string
  chips: GoiYChip[]
  nganSach: GoiYNganSach | null
  gia: GoiYGia | null
}

// --- Bulletin cards (the-ban-tin.ts) ---

export type TheBanTinNut = {
  ma: string
  nhan: string
  cau?: string
  link?: BulletinLink
}

export type TheBanTin = {
  key: string
  code: string
  muc: 'chan' | 'luu-y' | 'ok'
  so: number | string | null
  nhanSo: string
  ketLuan: string
  nhom?: string // the supplier it is about: items about one supplier are one row
  nut: TheBanTinNut[]
  canCu: ImpactPathNode[]
  chiTiet: string
}

// --- Page context (ngu-canh.ts) ---

export type PageRef =
  | { loai: 'hop-viec' }
  | { loai: 'ho-so'; id: string }
  | { loai: 'tong-quan'; ky: number }

export type PageFact = {
  key: string
  id: string
  kind: string
  loai: string
  ten: string
  chiTiet: string[]
  cho?: string
  href?: string
  duyetNhanh?: { du: boolean; lyDo: string | null }
}

export type PageContext = {
  moTa: string
  facts: PageFact[]
}

export type HoiLaiCan = 'don_vi' | 'nam' | 'quy_trinh' | 'viec' | 'truong_nhap'

export type HoiLai = {
  cau: string
  can: HoiLaiCan
}

export type PreviousTurn = {
  cau: string
  traLoi: string
  hoiLai?: HoiLai
}

export type ActiveDraftInput = {
  key: string
  values: Record<string, string | number | unknown>
  cau?: string
  processId?: string
  name?: string
}

// --- Waiting tasks (viec-cho.ts) ---

export type DuyetNhanhDanhGia =
  | { ok: true; lyDo: null; nhomLyDo: null }
  | { ok: false; lyDo: string; nhomLyDo: string }

export type ViecChoThuTu = {
  id: string
  title: string
  lyDo: string
  nhom: 'xem-ky' | 'cho-lau' | 'nhanh'
}

export type ViecChoResult = {
  facts: PageFact[]
  viec: Array<{ id: string; title: string }>
  thuTu: ViecChoThuTu[]
}

export type LiveSources = Pick<HoiDapLiveReaders, 'deNghiCuaToi' | 'guiDuoc'> & {
  viecCho?: () => Promise<ViecChoResult | null>
}

// --- Actions (dan-duong.ts, phan-loai.ts, chuan-bi.ts, lam-giup.ts) ---

export type QuyetDinhSoan = 'bo-sung' | 'tu-choi'

export type NhanViecResult =
  | { viec: 'hoi-dap'; aiNgoai?: boolean }
  | { viec: 'khong-ro'; aiNgoai?: boolean }
  | { viec: 'xep-viec'; aiNgoai?: boolean }
  | { viec: 'nhac'; aiNgoai?: boolean }
  | { viec: 'duyet-nhanh'; tien: MoneyRange; aiNgoai?: boolean }
  | { viec: 'soan-y-kien'; quyetDinh: QuyetDinhSoan; lyDo: string; aiNgoai?: boolean }
  | { viec: 'giao-tam'; nguoi: string; lyDo: string; aiNgoai?: boolean }

export type HanhDongViec = 'duyet-nhanh' | 'soan-y-kien' | 'xep-viec' | 'nhac' | 'giao-tam'

export type HanhDongMuc = {
  id: string
  dong: string
  lyDo: string
  chon: boolean
  href?: string
  soTien?: number
  body?: Record<string, unknown>
}

export type ChuanBiBoQua = {
  id: string
  dong: string
  lyDo: string
}

export type HanhDongXacNhan =
  | { nhan: string; cach: 'mot-lan'; url: string; truongId: string; body: Record<string, unknown>; canLyDo?: boolean }
  | { nhan: string; cach: 'dien'; dien: { decision: QuyetDinhSoan; comment: string } }
  | { nhan: string; cach: 'sap-xep'; sapXep: string[] }
  | { nhan: string; cach: 'tung-dong'; url: string }

export type HanhDongCard = {
  viec: HanhDongViec
  tieuDe: string
  muc: HanhDongMuc[]
  boQua: ChuanBiBoQua[]
  boQuaTong?: number
  tong?: number
  xacNhan: HanhDongXacNhan
  mau?: boolean
  phu?: { nhan: string; cau: string }
  khongCo?: undefined
  troLy?: { viec: HanhDongViec; cau: string }
}

export type ChuanBiKhongCo = {
  khongCo: string
  boQua?: ChuanBiBoQua[]
  boQuaTong?: number
  viec?: undefined
  tieuDe?: undefined
  muc?: undefined
  tong?: undefined
  xacNhan?: undefined
  mau?: undefined
  phu?: undefined
}

export type ChuanBiResult = HanhDongCard | ChuanBiKhongCo

export type LamGiupResult = {
  answer: { text: string; by: string }
  hanhDong?: HanhDongCard
  aiNgoai?: boolean
}

// --- Capabilities (kha-nang.ts) ---

export type QuyenKhaNang = {
  coGui?: boolean
  coDuyet?: boolean
  coNhac?: boolean
  coGiaoTam?: boolean
  coNganSach?: boolean
}

export type KhaNangNut =
  | { nhan: string; loai: 'gui'; cau: string }
  | { nhan: string; loai: 'mo-trang'; trang: string }
  | { nhan: string; loai: 'soan'; loiHoi: string; goiY: string }
  | { nhan: string; loai: 'dien-o'; cau: string }

export type KhaNangItemView = {
  id: string
  nhom: 'thao-tac' | 'tra-cuu'
  ten: string
  moTa: string
  dieuKien: string
  nut: KhaNangNut[]
}

export type KhaNangGioiHan = {
  id: string
  ten: string
  lyDo: string
}

export type KhaNangDanhSachItem =
  | (KhaNangItemView & { duocDung: true })
  | (KhaNangGioiHan & { duocDung: false })

export type PhanTichKhaNang =
  | { loai: 'dieu-kien-duyet-nhanh' }
  | { loai: 'tong-quat' }
  | { loai: 'mo-ho' }
  | { loai: 'chi-dinh'; muc: string[]; ngoai: string[]; loaiTru: string[]; thuTu: Array<{ loai: 'cap' | 'unsup'; id: string }> }

export type KhaNangPayload =
  | { loai: 'dieu-kien-duyet-nhanh'; dieuKien: string[]; nut: KhaNangNut[]; ghiChuQuyen: string; danhSach?: undefined; muc?: undefined; gioiHan?: undefined; macDinh?: undefined }
  | { loai: 'tong-quat'; macDinh: number; muc: KhaNangItemView[]; gioiHan: KhaNangGioiHan[]; danhSach?: undefined; dieuKien?: undefined; nut?: undefined; ghiChuQuyen?: undefined }
  | { loai: 'chi-dinh'; macDinh: number; muc: KhaNangItemView[]; gioiHan: KhaNangGioiHan[]; danhSach: KhaNangDanhSachItem[]; dieuKien?: undefined; nut?: undefined; ghiChuQuyen?: undefined }

export type KhaNangResponse = {
  answer: { text: string; by: 'tro-ly' }
  khaNang?: KhaNangPayload
  goiY?: string[]
}

// --- Drafts (de-nghi.ts) ---

export type DeNghiMuc = {
  id: string
  ten: string
  giaTri: string
}

export type DeNghiDieu = {
  ma: string
  ref: string
  tieuDe: string
}

export type DeNghiDraft = {
  requestId: string // sent with the form, so this draft starts one case however often it is sent
  processId: string
  key: string
  name: string
  values: Record<string, unknown>
  muc: DeNghiMuc[]
  conThieu: string[]
  buocDuyet: string[]
  dieu: DeNghiDieu[]
  boi: 'ai' | 'tu-khoa' | 'cap-nhat'
  moTa?: string
  daCapNhat?: string[]
  loiModel?: boolean
  aiNgoai?: boolean
}

export type LuaChon = {
  nhan: string
  cau: string
}

export type DeNghiSuaResult = {
  answer: { text: string; by: string }
  deNghi: DeNghiDraft | null
  hoiLai?: HoiLai
  luaChon?: LuaChon[]
  aiNgoai?: boolean
}

// --- Assistant & Chat (tro-ly.ts, chat.ts, routes.ts) ---

export type TroLyAnswer = {
  answer: { text: string; by?: string }
  citations: HoiDapCitation[]
  steps: unknown[]
  search: unknown
  chi?: HoiDapChi | null
  goiY?: string[]
  aiNgoai?: boolean
  hoiLai?: HoiLai
  luaChon?: LuaChon[]
  cach: string
  rieng: boolean
  [key: string]: unknown
}

export type SlashCommandBody = {
  token?: string
  user_id?: string
  channel_id?: string
  channel_name?: string
  command?: string
  text?: string
}

export type SlashCommandResponse = {
  response_type: 'ephemeral'
  text: string
}

export type SlashCommandResult =
  | { status: number; body?: undefined }
  | { status?: undefined; body: SlashCommandResponse }

// --- Route Response types ---

export type TroLyResponse = TroLyAnswer

export type GoiYViecResponse = { cau: string; nhan: string } | Record<string, never>

export type NhatKyQuyenResponse = { xem: boolean }

export type NhatKyResponse = {
  items: NhatKyRow[]
  thongKe: NhatKyThongKe
}

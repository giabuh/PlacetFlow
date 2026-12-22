// SPDX-License-Identifier: Apache-2.0
import type { FastifyBaseLogger } from 'fastify'
import type { AuthInfo, JsonSchemaType } from '@modelcontextprotocol/server'
import type { HttpError } from '../errors.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { CatalogResponse, ProcessSpec } from '../builder/types.ts'
import type { CanvasCheckResponse, CanvasFinding, CanvasFromSpecResponse, CanvasGraph, CanvasProcessResponse, CanvasTemplateItem, CanvasTryBatchItem, CanvasTryBatchResponse, CanvasTryResponse, NhapDetailResponse, NhapNote, NhapSaveResponse, NhapSummary } from '../canvas/types.ts'
import type { DocumentListItem, DocumentPermissionResponse, ReissueField, ReissueFieldsResponse } from '../documents/types.ts'
import type { AdminLienThongNguonResponse, BaiHocCanhBaoResponse, BaiHocListResponse, BanSaoNode, BanSaoTimResponse, BanTinGiaoTamListResponse, BanTinNhacResponse, BanTinResponse, BulletinItem, HoiDapNodeResponse, HoiDapQuyenResponse, HoiDapSimilarResponse, HopDenChoResponse, HopDenDetailResponse, HopDenListItem, HopDenListResponse, HopDenTheoGoiYResponse, Lesson, LienThongBanDoResponse, LienThongCuaToiResponse, LienThongPhieuResponse, MatchProposalCandidate, MatchProposalSubject, MoPhongFormResponse, MoPhongRunResponse, PhieuField, PhieuView, QuyCheDetailResponse, QuyCheLinkView, QuyCheListResponse, QuyCheSoSanhResponse, QuyCheUngVienResponse, TaskImpactResponse, TaskLienThongResponse, ThayDoiDuongDiResponse, ThayDoiImpactResponse, ThayDoiListResponse, ThayDoiVersionLabel, TheoNgayResponse } from '../ekg/types.ts'
import type { AnalyzableProcess, LineageResponse, OperationsBoardResponse, OverviewCard as InsightsOverviewCard, OverviewQuota as InsightsOverviewQuota, OverviewResponse as InsightsOverviewResponse, OverviewTableRow as InsightsOverviewTableRow } from '../insights/types.ts'
import type { MeResponse, RoleAdminResponse, RoleAdminRow as OrgRoleAdminRow, RoleRow as OrgRoleRow, UnitSummary, UnitsResponse, UserListRow, UsersResponse } from '../org/types.ts'
import type { CatalogListedEntry, PluginCatalogResponse, PluginListItem, PluginManifest, PluginPreviewResponse, PluginUsedProcess } from '../plugins/types.ts'
import type { CreateRequestResponse, HandledRequestItem, PreflightResponse, ProcessCatalogField as RequestsProcessCatalogField, ProcessCatalogItem as RequestsProcessCatalogItem, RequestListItem, RequestTimelineResponse, RevisionChange, RevisionEntry, TaskBatchResponse, TaskDetailResponse, TaskSummary } from '../requests/types.ts'
import type { SystemStatusResponse } from '../system/types.ts'
import type { NhatKyQuyenResponse, NhatKyResponse, NhatKyRow, NhatKyService, NhatKyWriteRow } from '../tro-ly/types.ts'
import type { AdminProcessRow as WorkflowAdminProcessRow, DeadLetterJob, DescribedField, FormEnumValue } from '../workflow/types.ts'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export type RoutePattern = readonly [HttpMethod, string]

export type MaskKind = 'A' | 'B' | 'D'
export type MaskOptions = {
  concept?: string
  fromInput?: boolean
  field?: boolean
}

export type McpPrincipal = {
  sub: string
  username: string | undefined
  exp: number | undefined
  roles?: string[]
  heads?: Set<string> | null
}

export type McpAuthError = HttpError & {
  sent: boolean
}

export type VerifyMcp = (header: string | undefined) => Promise<McpPrincipal>

export type NguoiValue = {
  user: AuthUser
  authorization: string
}

export type NguoiResolver = (sub: string) => Promise<NguoiValue>

export type WebCardKind =
  | 'ban-tin'
  | 'van-ban'
  | 'lien-thong'
  | 'quy-che'
  | 'quy-trinh'
  | 'to-chuc'
  | 'cau-hinh'
  | 'plugin'

export type WebCardLineInput = {
  field?: string
  label: string
  before?: string | undefined
  after: string
  masked?: string
}

export type WebCardStoredLine = {
  field?: never
  label: string
  before?: string
  after: string
}

export type WebCardCallInput = {
  method: HttpMethod
  path: string
  body?: Record<string, unknown>
}

export type WebCardStoredCall = {
  method: HttpMethod
  path: string
  body: Record<string, unknown>
}

export type WebCardSpec = {
  kind: WebCardKind
  title: string
  lines: WebCardLineInput[]
  calls: WebCardCallInput[]
}

export type WebCard = {
  id: string
  sub: string
  kind: WebCardKind
  title: string
  lines: WebCardStoredLine[]
  calls: WebCardStoredCall[]
  createdAt: number
  expiresAt: number
  state: 'open' | 'used' | 'dropped'
}

export type WebCardPutResult = {
  id: string
  expiresAt: number
}

export type WebCardStore = {
  put: (sub: string, spec: WebCardSpec) => WebCardPutResult
  get: (sub: string, id: string) => WebCard | null
  take: (sub: string, id: string) => WebCard | null
  drop: (sub: string, id: string) => boolean
}

export type OAuthProtectedResourceResponse = {
  resource: string
  authorization_servers: string[]
  bearer_methods_supported: string[]
  scopes_supported: string[]
  resource_name: string
}

export type WebCardResponse = {
  id: string
  kind: WebCardKind
  title: string
  lines: WebCardStoredLine[]
  calls: WebCardStoredCall[]
  expiresAt: number
}

export type WebCardCallResult = {
  method: HttpMethod
  path: string
  status: number | null
  message: string
}

export type WebCardConfirmResponse = {
  results: WebCardCallResult[]
}

export type GuiCard = {
  loai: 'gui'
  requestId: string // names this submission however often it is confirmed
  processId: string
  values: Record<string, string | number | boolean>
  ten: string
}

export type DuyetCard = {
  loai: 'duyet'
  ids: string[]
  cau: string
}

export type TraLaiCard = {
  loai: 'tra-lai'
  taskId: string
  quyetDinh: 'bo-sung' | 'tu-choi'
  yKien: string
  cau: string
}

export type BoSungCard = {
  loai: 'bo-sung'
  taskId: string
  values: Record<string, string>
  ten: string
}

export type NhacCard = {
  loai: 'nhac'
  key: string
}

export type ChatCard = GuiCard | DuyetCard | TraLaiCard | BoSungCard | NhacCard

export type TheStore<T = ChatCard> = {
  dat: (sub: string, card: T) => string
  lay: (sub: string, ma: string) => T | null
}

export type ToolKind = 'read' | 'prepare' | 'draft' | 'confirm' | 'web-card'
export type ToolAudience = 'anyone' | readonly string[]

export type ToolLog = {
  cau?: string
  ket?: string
}

export type ToolResult = {
  text: string
  isError?: boolean
  log?: ToolLog
}

export type ToolResponse<T = unknown> = {
  status: number
  body: T
}

export type ToolCtx = {
  user: Pick<AuthUser, 'username' | 'roles'> & Partial<AuthUser>
  sub: string
  get: <T = unknown>(path: string) => Promise<ToolResponse<T>>
  post: <T = unknown>(path: string, body?: unknown) => Promise<ToolResponse<T>>
  put: <T = unknown>(path: string, body?: unknown) => Promise<ToolResponse<T>>
  del: <T = unknown>(path: string) => Promise<ToolResponse<T>>
  link: (hash: string) => string
  log?: FastifyBaseLogger
  the: TheStore<ChatCard>
  webCard: {
    put: (spec: WebCardSpec) => { id: string; url: string; expiresAt: number }
  }
}

export type McpTool<TArgs = Record<string, unknown>> = {
  name: string
  title: string
  description: string
  kind: ToolKind
  for: ToolAudience
  routes: readonly RoutePattern[]
  input: JsonSchemaType
  run(args: TArgs, c: ToolCtx): Promise<ToolResult>
}

export type NhatKyLogEntry = NhatKyWriteRow

export type NhatKyWriter = Pick<NhatKyService, 'ghi'>

export type NhatKyQuyenReply = Partial<NhatKyQuyenResponse>

export type NhatKyItemRow = NhatKyRow

export type NhatKyReply = Partial<NhatKyResponse>

export type ErrorBody = Partial<Pick<HttpError, 'message'>>

export type MeReply = Partial<MeResponse>

export type EnumOption = FormEnumValue

export type TaskFormField = RequestsProcessCatalogField

export type TaskDetailField = DescribedField

export type TaskRow = Pick<TaskSummary, 'id'> & Partial<Omit<TaskSummary, 'id'>> & {
  needsPasskey?: boolean
}

export type TaskRevisionChange = RevisionChange

export type TaskRevision = RevisionEntry

export type TaskDetailReply = Partial<Omit<TaskDetailResponse, 'processKey'>> & {
  processKey?: string
} & ErrorBody

export type TaskImpactReply = Partial<TaskImpactResponse>

export type TaskSimilarReply = Partial<HoiDapSimilarResponse>

export type TaskBatchReply = Partial<TaskBatchResponse> & ErrorBody

export type RequestRow = Partial<RequestListItem>

export type RequestTimelineReply = Partial<RequestTimelineResponse>

export type RequestCreateReply = Partial<CreateRequestResponse> & ErrorBody & { code?: string }

export type HandledRow = Partial<HandledRequestItem>

export type PreflightReply = Partial<PreflightResponse> & ErrorBody

export type ProcessCatalogField = RequestsProcessCatalogField

export type ProcessCatalogItem = Pick<RequestsProcessCatalogItem, 'id'> & Partial<Omit<RequestsProcessCatalogItem, 'id' | 'name'>> & {
  name: string
}

export type AdminProcessRow = Pick<WorkflowAdminProcessRow, 'key'> & Partial<Omit<WorkflowAdminProcessRow, 'key'>>

export type DeadletterJob = Pick<DeadLetterJob, 'id'> & Partial<Omit<DeadLetterJob, 'id'>>

export type OverviewCard = InsightsOverviewCard

export type OverviewTableRow = InsightsOverviewTableRow

export type OverviewQuotaRow = InsightsOverviewQuota

export type OverviewReply = Partial<InsightsOverviewResponse>

export type OverviewSourceReply = Partial<LineageResponse>

export type OperationProcessRow = AnalyzableProcess

export type OperationDetailReply = Pick<OperationsBoardResponse, 'key' | 'name' | 'open' | 'overdue'> & Partial<Omit<OperationsBoardResponse, 'key' | 'name' | 'open' | 'overdue'>>

export type DocumentRow = Pick<DocumentListItem, 'id' | 'status'> & Partial<Omit<DocumentListItem, 'id' | 'status'>> & {
  expires_at?: string
  holder_id?: string
  full_name?: string
  student_changed?: boolean
}

export type DocumentPermissionReply = Partial<DocumentPermissionResponse>

export type DocumentReissueField = ReissueField

export type DocumentReissueFieldsReply = Partial<ReissueFieldsResponse>

export type BanTinItem = Pick<BulletinItem, 'key'> & Partial<Omit<BulletinItem, 'key' | 'level'>> & {
  level?: string
}

export type BanTinReply = Partial<Omit<BanTinResponse, 'items'>> & {
  items?: BanTinItem[]
}

export type BanTinNhacReply = Partial<BanTinNhacResponse> & ErrorBody

export type BanTinGiaoTamReply = Partial<BanTinGiaoTamListResponse>

export type BaiHocCanhBaoReply = Partial<BaiHocCanhBaoResponse>

export type BaiHocItem = Lesson

export type BaiHocReply = Partial<BaiHocListResponse>

export type HopDenChoReply = Partial<HopDenChoResponse>

export type HopDenTheoGoiYReply = Partial<HopDenTheoGoiYResponse>

export type HopDenItem = Partial<HopDenListItem>

export type HopDenListReply = Partial<HopDenListResponse>

export type HopDenDetailReply = Partial<Omit<HopDenDetailResponse, 'check'>> & {
  check?: Partial<HopDenDetailResponse['check']>
}

export type HoiDapQuyenReply = Partial<HoiDapQuyenResponse>

export type DoThiNodeReply = Partial<HoiDapNodeResponse>

export type BanSaoTimReply = Partial<Omit<BanSaoTimResponse, 'items'>> & {
  items?: Array<Pick<BanSaoNode, 'key'> & Partial<Pick<BanSaoNode, 'kind' | 'label'>>>
}

export type TheoNgayUnit = {
  unit?: string
  label?: string
  head_label?: string
  han_muc?: number | null
  da_duyet?: number
  dang_cho?: number
  so_de_nghi?: number
  tu_ngay?: string
}

export type TheoNgayChange = {
  at?: string
  kind?: string
  label?: string
  truoc?: Record<string, unknown>
  sau?: Record<string, unknown>
}

export type TheoNgayReply = Partial<Omit<TheoNgayResponse, 'ngay' | 'homNay'>> & {
  ngay?: {
    don_vi?: TheoNgayUnit[]
    thay_doi?: TheoNgayChange[]
  }
  homNay?: {
    don_vi?: TheoNgayUnit[]
  }
}

export type LienThongTaskReply = Partial<Pick<TaskLienThongResponse, 'id' | 'loai' | 'state' | 'laChu' | 'apNgay'>> & {
  title?: string
  nhan?: string
  phong_ban?: string
  buoc?: string
  concept?: string
  conceptLabel?: string
  entityLabel?: string
  subject?: Partial<MatchProposalSubject>
  values?: unknown[]
  master?: unknown
  candidates?: Array<Pick<MatchProposalCandidate, 'key'> & Partial<Omit<MatchProposalCandidate, 'key'>>>
  mapping?: Array<{ label?: string; conceptLabel?: string }>
  phieu?: Partial<Omit<PhieuView, 'truong'>> & {
    truong?: Array<Partial<Omit<PhieuField, 'khaiNiem'>> & { khaiNiem?: string }>
  }
} & ErrorBody

export type LienThongBanDoReply = Partial<LienThongBanDoResponse>

export type LienThongPhieuReply = Partial<LienThongPhieuResponse>

export type LienThongConceptGroup = Partial<LienThongCuaToiResponse['concepts'][string]>

export type LienThongCuaToiReply = Partial<LienThongCuaToiResponse>

export type LienThongAdminNguonReply = Partial<Omit<AdminLienThongNguonResponse, 'sources' | 'candidates' | 'links' | 'concepts' | 'units'>> & {
  sources?: Array<Partial<AdminLienThongNguonResponse['sources'][number]>>
  candidates?: Array<Pick<AdminLienThongNguonResponse['candidates'][number], 'view'> & Partial<Omit<AdminLienThongNguonResponse['candidates'][number], 'view'>>>
  links?: Array<Partial<AdminLienThongNguonResponse['links'][number]>>
  concepts?: Record<string, LienThongConceptGroup>
  units?: Array<Pick<AdminLienThongNguonResponse['units'][number], 'code'> & Partial<Omit<AdminLienThongNguonResponse['units'][number], 'code'>>>
}

export type QuyCheListReply = Partial<QuyCheListResponse>

export type QuyCheLienKet = QuyCheLinkView

export type QuyCheDieu = QuyCheDetailResponse['dieu'][number]

export type QuyCheDetailReply = Partial<QuyCheDetailResponse>

export type QuyCheSoSanhReply = Partial<QuyCheSoSanhResponse>

export type QuyCheMoPhongFormReply = Partial<MoPhongFormResponse>

export type QuyCheMoPhongResultReply = Partial<MoPhongRunResponse>

export type QuyCheUngVienReply = Partial<QuyCheUngVienResponse>

export type ThayDoiListReply = Partial<ThayDoiListResponse>

export type ThayDoiDetailReply = Partial<Omit<ThayDoiImpactResponse, 'truoc' | 'sau' | 'dangChay' | 'quyChe'>> & {
  truoc?: ThayDoiVersionLabel & { phienBan?: number }
  sau?: ThayDoiVersionLabel & { phienBan?: number }
  dangChay?: number | Partial<ThayDoiImpactResponse['dangChay']>
  quyChe?: unknown[]
}

export type ThayDoiDuongDiReply = Partial<ThayDoiDuongDiResponse>

export type AdminStatusReply = Partial<SystemStatusResponse>

export type RoleRow = OrgRoleRow

export type RoleAdminRow = OrgRoleAdminRow

export type RoleAdminReply = Partial<RoleAdminResponse>

export type UnitRow = UnitSummary

export type UnitsReply = Partial<UnitsResponse>

export type UserRow = UserListRow

export type UsersReply = Partial<UsersResponse>

export type PluginUsedBy = string | (Partial<PluginUsedProcess> & { process?: string })

type PluginSummary = Partial<Omit<PluginManifest, 'egress'> & import('../plugins/types.ts').PluginContract> & {
  operations?: import('../plugins/types.ts').PluginOperation[]
  egress?: Array<string | { host?: string }>
}

export type AdminPluginRow = Pick<PluginListItem, 'id'> & Partial<Omit<PluginListItem, 'id' | 'manifest' | 'usedBy'>> & {
  manifest?: PluginSummary
  usedBy?: PluginUsedBy[]
}

export type PluginCatalogEntry = CatalogListedEntry

export type PluginCatalogReply = Partial<PluginCatalogResponse>

export type PluginCatalogPreviewReply = Partial<Omit<PluginPreviewResponse, 'manifest'>> & {
  manifest?: PluginSummary
} & ErrorBody

export type BuilderCatalogReply = Partial<CatalogResponse>

export type CanvasTemplateRow = CanvasTemplateItem

export type CanvasProcessReply = Partial<CanvasProcessResponse>

export type CanvasNhapKept = NhapSummary

export type CanvasNhapNote = NhapNote

export type CanvasNhapStepReply = Pick<NhapSaveResponse, 'kept'> & Partial<Omit<NhapSaveResponse, 'kept' | 'findings'>> & {
  findings?: CanvasFinding[]
} & ErrorBody

export type CanvasNhapDetailReply = Partial<Omit<NhapDetailResponse, 'spec'>> & {
  spec?: Partial<ProcessSpec> & { ten?: string }
} & ErrorBody

export type CanvasFromSpecReply = Partial<CanvasFromSpecResponse> & ErrorBody

export type CanvasCheckReply = Pick<CanvasCheckResponse, 'graph'> & Partial<Omit<CanvasCheckResponse, 'graph'>> & ErrorBody

export type CanvasTryCaseResult = Partial<CanvasTryResponse> & {
  error?: Extract<CanvasTryBatchItem, { error: unknown }>['error']
}

export type CanvasTryBatchReply = Partial<Omit<CanvasTryBatchResponse, 'results'>> & {
  results?: CanvasTryCaseResult[]
  findings?: CanvasFinding[]
} & ErrorBody

declare module 'fastify' {
  interface FastifyRequest {
    mcp?: McpPrincipal
  }
}

declare module 'node:http' {
  interface IncomingMessage {
    auth?: AuthInfo
  }
}

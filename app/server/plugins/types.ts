// SPDX-License-Identifier: Apache-2.0
// Types following docs/schema/plugin.schema.json and docs/schema/plugin-api.openapi.yaml.
import type dns from 'node:dns'
import type { GwOptions, IdpOptions } from '../infra/platform.ts'

export type PluginValueType = 'string' | 'long'
export type PluginConfigType = 'string' | 'long' | 'enum'

export type PluginConfigOption = {
  value: string
  label: string
}

export type PluginConfigItem = {
  id: string
  label: string
  type: PluginConfigType
  required?: boolean
  options?: PluginConfigOption[]
}

export type PluginIOItem = {
  id: string
  label: string
  type: PluginValueType
}

export type PluginPort = {
  id: string
  label: string
}

export type PluginTryResult = {
  port: string
  writes: Record<string, string | number>
}

export type PluginAuthor = {
  name: string
  url?: string
}

export type PluginRuntime = {
  image: string
}

export type PluginContract = {
  config: PluginConfigItem[]
  reads: PluginIOItem[]
  writes: PluginIOItem[]
  ports: PluginPort[]
  tryResult: PluginTryResult
}

export type PluginOperation = PluginContract & {
  id: string
  title: string
  kind: 'action'
  description?: string
}

export type PluginManifest = ({ schema: 1 } & PluginContract | { schema: 2; operations: PluginOperation[] }) & {
  $schema?: string
  id: string
  version: string
  license: string
  title: string
  description?: string
  egress: string[]
  author?: PluginAuthor
  homepage?: string
  repository?: string
  runtime?: PluginRuntime
  minCore?: string
}

export type PluginPin = {
  operation?: string
  version?: string
}

export type PluginJob = PluginPin & {
  jobId: string
  config: Record<string, string | number>
  inputs: Record<string, string | number | boolean | null>
}

export type PluginCompletion = {
  port: string
  writes: Record<string, string | number>
}

export type PluginAcquireResponse = {
  jobs: PluginJob[]
}

export type PluginFailBody = {
  message: string
}

export type PluginGw = (token: string, path: string, opts?: GwOptions) => Promise<unknown>

export type PluginDb = {
  gw: PluginGw
  bffToken: () => Promise<string>
}

export type PluginIdp = (path: string, opts?: IdpOptions) => Promise<{ status: number; body: unknown }>

export type PluginLog = {
  error?: (obj: Record<string, unknown>, msg?: string) => void
}

export type PluginSource = {
  kind: 'manual' | 'url' | 'catalog'
  url?: string
  keyId?: string
  sha256?: string
}

export type PluginRow = {
  id: string
  version: string
  manifest: PluginManifest
  enabled: boolean
  installed_by?: string
  removed_at?: string | null
  disabled_reason?: string | null
  source?: PluginSource | null
  updated_at?: string
}

export type PluginRunRow = {
  id?: number
  plugin_id: string
  version: string
  job_id: string
  process_instance_id?: string | null
  element_id?: string | null
  inputs?: Record<string, unknown>
  outcome: 'done' | 'failed' | 'rejected'
  port?: string
  writes?: Record<string, string | number>
  message?: string
  at?: string
}

export type PluginDecl = PluginPin & {
  task: string
  plugin: string
  major: number
  config: Record<string, string | number>
  inputs: Record<string, string>
}

export type ManifestCheckResult = {
  manifest: PluginManifest | null
  problems: string[]
}

export type RunSnippetResult = {
  docker: string
  compose: string
  note: string | null
}

export type CatalogTrust = 'chinh-thuc' | 'da-kiem' | 'cong-dong'

export type CatalogEntry = {
  id: string
  version: string
  title: string
  description?: string
  author: { name: string }
  license: string
  trust: CatalogTrust
  manifest: string
  sha256: string
  publishedAt: string
}

export type CatalogRevocation = {
  id: string
  versions: string[]
  reason: string
  at: string
}

export type CatalogIndex = {
  schema: 1
  name: string
  generatedAt: string
  expires: string
  plugins: CatalogEntry[]
  revoked: CatalogRevocation[]
  bundleManifests?: Record<string, string>
}

export type CatalogRow = {
  url: string
  name: string
  index: CatalogIndex
  key_id: string
  generated_at: string
  fetched_at: string
  etag: string | null
  error: string | null
}

export type CatalogSummary = {
  url: string
  name: string | null
  keyId: string | null
  generatedAt: string | null
  fetchedAt: string | null
  error: string | null
}

export type CatalogEntryState = 'bi-thu-hoi' | 'chua-cai' | 'nguon-khac' | 'da-cai' | 'co-ban-moi' | 'cu-hon'

export type CatalogListedEntry = {
  id: string
  version: string
  title: string
  description?: string
  license?: string
  author?: PluginAuthor
  trust: CatalogTrust | null
  manifest?: string
  sha256?: string
  publishedAt?: string
  catalog: { url: string; name: string; keyId: string }
  state: CatalogEntryState
  reason: string | null
  installedVersion: string | null
  installedSource: string | null
}

export type CatalogRefreshResult = {
  url: string
  ok: boolean
  error?: string
}

export type CatalogBundleImportResult = {
  url: string
  name: string
  keyId: string
  plugins: number
  disabled: string[]
}

export type CatalogManifestFetch = {
  json: unknown
  source: PluginSource
  catalog?: { name: string; keyId: string; sha256: string }
}

export type GuardedResponseStream = {
  statusCode?: number
  headers?: { etag?: string }
  resume: () => void
  on: (event: string, listener: (...args: unknown[]) => void) => unknown
}

export type GuardedRequestHandle = {
  on: (event: string, listener: (...args: unknown[]) => void) => unknown
  end: () => unknown
  destroy: () => unknown
}

export type GuardedRequestFn = (
  url: URL,
  opts: {
    method: string
    headers: Record<string, string>
    lookup: unknown
    signal: AbortSignal
  },
  cb: (res: GuardedResponseStream) => void,
) => GuardedRequestHandle

export type GuardedLookupFn = (
  hostname: string,
  options: dns.LookupAllOptions,
  cb: (err: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void,
) => void

export type GuardedGetOptions = {
  etag?: string | null
  max?: number
  httpHosts?: string[]
  request?: GuardedRequestFn | null
  lookup?: GuardedLookupFn | typeof dns.lookup
}

export type GuardedGetResponse = {
  status: number
  body: Buffer | null
  etag: string | null
}

export type CatalogGetFn = (url: string, opts: { etag?: string | null; max: number; httpHosts?: string[] }) => Promise<GuardedGetResponse>

export type CreateCatalogOptions = {
  db: PluginDb
  env?: NodeJS.ProcessEnv
  log?: PluginLog
  now?: () => number
  get?: CatalogGetFn | null
}

export type PluginCatalogService = {
  revokedReason: (id: string, version: string, sourceUrl?: string | null) => Promise<string | null>
  revokedVersions: (id: string, sourceUrl?: string | null, rows?: CatalogRow[] | null) => Promise<string[]>
  indexes: () => Promise<CatalogRow[]>
  refresh: (url: string) => Promise<CatalogRefreshResult>
  refreshAll: (opts?: { force?: boolean }) => Promise<CatalogRefreshResult[]>
  importBundle: (b: unknown) => Promise<CatalogBundleImportResult>
  catalogs: () => Promise<CatalogSummary[]>
  entries: () => Promise<CatalogListedEntry[]>
  manifestFor: (id: string, version: string, catalogUrl?: string | null) => Promise<CatalogManifestFetch>
  manifestAt: (url: string) => Promise<CatalogManifestFetch>
  start: () => void
  urls: () => string[]
}

export type PluginKeycloakClients = {
  ensure: (id: string) => Promise<{ clientId: string; secret: string | null | undefined; created: boolean }>
  remove: (id: string) => Promise<{ removed: boolean }>
  regenerate: (id: string) => Promise<{ clientId: string; secret: string | undefined }>
}

export type PluginUsedProcess = {
  key: string
  name: string | null
}

export type PluginRevokedRuns = {
  count: number
  truncated: boolean
  requestIds: string[]
  versions: string[]
}

export type PluginPreviewResponse = {
  manifest: PluginManifest | null
  problems: string[]
  warnings: string[]
  upgrade: { from: string; major: boolean } | null
  catalog?: { name: string; keyId: string; sha256: string }
}

export type PluginInstallResponse = {
  plugin: PluginRow
  clientId: string
  secret: string | null | undefined
  replaceContainer?: true
  message?: string
  run?: RunSnippetResult
}

export type PluginCatalogResponse = {
  catalogs: CatalogSummary[]
  entries: CatalogListedEntry[]
}

export type PluginCatalogRefreshResponse = {
  results: CatalogRefreshResult[]
  catalogs: CatalogSummary[]
  entries: CatalogListedEntry[]
}

export type PluginCatalogImportResponse = {
  catalog: CatalogBundleImportResult
}

export type PluginToggleResponse = {
  plugin: PluginRow
  usedBy: PluginUsedProcess[]
}

export type PluginSecretResponse = {
  clientId: string
  secret: string | undefined
  run: RunSnippetResult
}

export type PluginRemoveResponse = {
  id: string
  removed: true
}

export type PluginListItem = PluginRow & {
  usedBy: PluginUsedProcess[]
  runs: PluginRunRow[]
  revokedRuns: PluginRevokedRuns | null
  connected: boolean // its service asked for work in the last minute and a half
}

export type PluginsListResponse = PluginListItem[]

export type PluginJobOkResponse = {
  ok: true
}

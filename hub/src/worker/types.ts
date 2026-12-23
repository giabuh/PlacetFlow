// SPDX-License-Identifier: Apache-2.0
import type { D1Database, D1PreparedStatement, Fetcher } from '@cloudflare/workers-types'
import type { PluginManifest } from '../../../app/server/plugins/types.ts'
import type { FlowGraphJson } from '../../../app/server/workflow/types.ts'

export type CatalogEnv = {
  HUB_SIGNING_KEY: string
  HUB_KEY_ID: string
  HUB_NAME: string
}

export type HubEnv = CatalogEnv & {
  DB: D1Database
  SESSION_SECRET: string
  HUB_MAINTAINERS?: string
  HUB_TEST_LOGIN?: string
  GITHUB_CLIENT_ID: string
  GITHUB_CLIENT_SECRET: string
  ASSETS?: Fetcher
}

export type EntryKind = 'plugin' | 'pack'
export type EntryStatus = 'pending' | 'approved' | 'rejected' | 'revoked'
export type ReviewAction = 'approve' | 'reject' | 'revoke'

export type Tag = {
  id: string
  label: string
}

export type PackFile = {
  name: string
  content: string
}

export type PackNeed = {
  id: string
  minVersion: string
}

export type PackGraph = {
  key: string
  name: string
  graph: FlowGraphJson
}

export type SessionUser = {
  id: number
  login: string
}

export type UpsertUserInput = {
  id: number
  login: string
  name?: string | null
  avatar_url?: string | null
}

export type MeUser = {
  id: number
  login: string
  maintainer: boolean
}

export type SigningKey = {
  priv: CryptoKey
  keyId: string
  publicKey: string
}

export type EntryDbRow = {
  id: string
  kind: EntryKind
  slug: string
  version: string
  title: string
  description: string
  tags: string | null
  search: string
  content: string
  sha256: string
  needs: string | null
  graphs: string | null
  status: EntryStatus
  reason: string | null
  uploader_id: number
  created_at: string
  decided_at: string | null
  decided_by: number | null
}

export type EntryListDbRow = {
  resource: import('../resources.ts').ResourceKind
  id: string
  kind: EntryKind
  slug: string
  version: string
  title: string
  description: string
  tags: string | null
  needs: string | null
  status: EntryStatus
  reason: string | null
  uploader_id: number
  created_at: string
  decided_at: string | null
  search: string
  author: string | null
  image: string | null // plugins: what lets a business run it
  repository: string | null
  processes: string | null // packs: the names of the processes inside
}

export type EntryRow = Omit<EntryDbRow, 'tags' | 'needs' | 'graphs'> & {
  tags: string[]
  needs: PackNeed[] | null
  graphs: PackGraph[] | null
}

export type EntryListRow = Omit<EntryListDbRow, 'tags' | 'needs'> & {
  tags: string[]
  needs: PackNeed[] | null
  graphs: PackGraph[] | null
}

export type VersionRow = {
  id: string
  version: string
  status: EntryStatus
}

export type InsertEntryInput = {
  id: string
  kind: EntryKind
  slug: string
  version: string
  title: string
  description?: string
  tags?: string[]
  search: string
  content: string
  sha256: string
  needs?: PackNeed[] | null
  graphs?: PackGraph[] | null
  uploader_id: number
}

export type ApprovedPluginRow = {
  slug: string
  version: string
  content: string
  sha256: string
  decided_at: string
  status: 'approved' | 'revoked'
  reason: string | null
}

export type CatalogDbRow = {
  index_text: string
  sig: string
  generated_at: string
}

export type CatalogGuard = {
  id: string
  status: EntryStatus
  at: string
}

export type DecideInput = {
  id: string
  status: EntryStatus
  reason?: string | null
  actorId: number
  at: string
  action: ReviewAction
}

export type DeleteOwnEntryInput = {
  id: string
  uploaderId: number
  kind: EntryKind
  slug: string
  at: string
}

export type ListEntriesFilter = {
  status?: EntryStatus | null
  kind?: string | null
  uploaderId?: number | null
}

export type BuildIndexInput = {
  rows: ApprovedPluginRow[]
  name: string
  prevGeneratedAt: string | null
  now: number
}

export type BuildIndexResult = {
  text: string
  generatedAt: string | null
  problems: string[]
}

export type SignedCatalogOptions = {
  extraRows?: ApprovedPluginRow[]
  guard?: CatalogGuard | null
}

export type SignedCatalogResult = {
  statement: D1PreparedStatement
  text: string
  sig: string
  generatedAt: string
  prevGeneratedAt: string | null
}

export type PublishResult = {
  generatedAt: string | null
  changed: number
}

export type OfflineBundle = {
  index: string
  signature: string
  manifests: Record<string, string | undefined>
}

export type PluginCheckResult = {
  problems: string[]
  warnings: string[]
  manifest: PluginManifest | null
}

export type PackCheckResult = {
  problems: string[]
  warnings: string[]
  title: string
  description: string
  needs: PackNeed[] | null
  graphs: PackGraph[]
  content: string
}

export type CheckPackInput = {
  slug?: unknown
  version?: unknown
  files?: unknown
}

export type VersionRuleInput = {
  uploaderId: number
  owner: number | null
  versions: Pick<VersionRow, 'version' | 'status'>[]
  version: string
}

export type TrustResponse = {
  url: string
  keyId: string
  publicKey: string
  name: string
}

export type TagsResponse = Tag[]

export type ItemSummary = {
  resource: import('../resources.ts').ResourceKind
  kind: EntryKind
  slug: string
  version: string
  title: string
  description: string
  tags: string[]
  author: string
  ready: boolean // can be put to use today: a plugin that can run, or a pack whose plugins all can
}

export type ItemVersionInfo = {
  version: string
  decided_at: string | null
}

export type PluginDetailResponse = {
  kind: 'plugin'
  slug: string
  author: string // who uploaded it
  version: string
  title: string
  description: string
  tags: string[]
  versions: ItemVersionInfo[]
  manifest: PluginManifest
  usedBy: { slug: string; title: string }[]
}

export type PackNeedInfo = PackNeed & {
  onHub: boolean
  ready: boolean
  title?: string
}

export type PackDetailResponse = {
  resource: import('../resources.ts').ResourceKind
  kind: 'pack'
  slug: string
  author: string
  version: string
  title: string
  description: string
  tags: string[]
  versions: ItemVersionInfo[]
  files: string[]
  graphs: PackGraph[] | null
  needs: PackNeedInfo[]
  application: ApplicationView | null
  layout: import('../../../app/server/studio/app.ts').ResolvedBlock[] | null // blocks of a shared page layout
}

export type ApplicationView = {
  pages: (Pick<import('../../../app/server/studio/app.ts').ResolvedPage, 'id' | 'kind' | 'title' | 'audience' | 'generated'> & { blocks: OutlineBlock[] })[]
  slots: (Pick<import('../../../app/server/studio/effects.ts').Review['slots'][number], 'id' | 'label' | 'uses'> & { more: number })[]
  effects: Omit<import('../../../app/server/studio/effects.ts').Effect, 'key'>[]
  registers: import('../../../app/server/studio/package.ts').PackageRegister[]
  links: import('../../../app/server/studio/package.ts').LinkRequirement[]
  cut: boolean // the package has more than is shown
}
// What the outline of a page shows of a block. more: fields left out.
export type OutlineBlock = Pick<import('../../../app/server/studio/app.ts').ResolvedBlock, 'id' | 'type' | 'title' | 'text' | 'view' | 'register'> & { fields?: { name: string; required: boolean }[]; more?: number; children?: OutlineBlock[] }

export type MeResponse = {
  user: MeUser | null
}

export type MyEntry = Omit<EntryListRow, 'search' | 'image' | 'repository' | 'processes'>

export type UploadCheckResponse = {
  ok: boolean
  problems: string[]
  warnings: string[]
  title: string
}

export type UploadResponse = {
  id: string
}

export type ReviewQueueResponse = {
  pending: MyEntry[]
  decided: MyEntry[]
}

export type ReviewDetailResponse = Omit<EntryRow, 'search'> & {
  problems: string[]
  warnings: string[]
}

export type OkResponse = {
  ok: true
}

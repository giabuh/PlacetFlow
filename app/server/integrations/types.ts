// SPDX-License-Identifier: Apache-2.0
import type { GwOptions, IdpOptions, gw as platformGw } from '../infra/platform.ts'
import type { FlowableVariable } from '../workflow/types.ts'
import type { ImpactLevel } from '../ekg/types.ts'

export type AppIcon = 'workspace' | 'chat' | 'account' | 'app'
export type AppNeed = 'chat' | 'mcp'

export type AppEntry = {
  id: string
  name: string
  description: string
  url: string
  icon?: string
  external?: boolean
  needs?: AppNeed
  roles: string[]
}

export type PortalApp = {
  id: string
  name: string
  description: string
  url: string
  icon: AppIcon
  external: boolean
}

export type AppsResponse = {
  apps: PortalApp[]
}

export type RunningServices = Partial<Record<AppNeed, boolean>>

export type GitlabUserInput = {
  id?: string
  username?: string
  firstName?: string
  lastName?: string
  name?: string
  email?: string
}

export type ChatUserResponse = {
  id: number
  username: string
  email: string
  name: string
}

export type WorkTask = {
  id: string
  name: string
  processInstanceId: string
  processDefinitionId: string
  taskDefinitionKey: string
  assignee?: string | null
  createTime?: string
  variables?: FlowableVariable[]
}

export type ChatTask = {
  id: string
  name: string
  processInstanceId: string
  processDefinitionId?: string
  taskDefinitionKey?: string
  assignee?: string | null
  groups?: string[]
  variables?: FlowableVariable[]
}

export type ChatEndedInstance = {
  id: string
  processDefinitionId?: string
  processDefinitionKey?: string
  endActivityId?: string | null
  deleteReason?: string | null
  variables?: FlowableVariable[]
}

export type ChatOutboxRow = {
  key: string
  target: string
  case_id: string | null
  message: string
  attempts?: number
  status?: string
  next_try?: string
  last_error?: string | null
}

export type ChatDeliverRow = {
  target: string
  case_id?: string | null
  message: string
}

export type ChatThreadRow = {
  case_id: string
  channel: string
  post_id: string
}

export type MattermostClient = <T = unknown>(method: string, path: string, body?: unknown) => Promise<T | null>

export type MattermostUser = {
  id: string
  username?: string
  is_bot?: boolean
  roles?: string
}

export type MattermostChannel = {
  id: string
  name?: string
  display_name?: string
  delete_at?: number
}

export type MattermostMember = {
  user_id: string
}

export type ImpactLevelEntry = {
  level: ImpactLevel | null
  failed?: boolean
}

export type LevelsForFn = (
  user: { username: string; name?: string },
  tasks: (WorkTask & { groups: string[] })[],
) => Promise<Map<string, ImpactLevelEntry>>

export type ChatNotifier = {
  tick: () => Promise<void>
  collect: () => Promise<number>
  deliver: (row: ChatDeliverRow) => Promise<'sent' | 'skipped'>
  flush: () => Promise<number>
  sync: () => Promise<void>
  bulletin: (opts?: { run?: string }) => Promise<number>
}

export type WebhookActiveConfig = {
  url: string
  secret: string
  off?: undefined
}

export type WebhookOffConfig = {
  off: string
  url?: undefined
  secret?: undefined
}

export type WebhookConfig = WebhookActiveConfig | WebhookOffConfig

export type WebhookOutboxRow = {
  key: string
  event: string
  body: string
  attempts?: number
  status?: string
  next_try?: string
  sent_at?: string
  last_error?: string | null
}

export type WebhookStatusResponse = {
  on: boolean
  note?: string
  lastSent?: string | null
  pending?: number
  failed?: number
}

export type WebhookRunner = {
  tick: () => Promise<void>
  collect: () => Promise<number>
  bulletin: () => Promise<number>
  flush: () => Promise<number>
}

export type WebhookLogger = {
  warn: (a: unknown, b?: string) => void
}

export type IntegrationGw = typeof platformGw
export type IntegrationIdp = <T = unknown>(path: string, opts?: IdpOptions) => Promise<{ status: number; body: T; headers?: Headers }>
export type { GwOptions }

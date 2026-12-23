// SPDX-License-Identifier: Apache-2.0
import type { GwOptions, bffToken } from '../infra/platform.ts'
import type { HopDenStatus } from '../ekg/types.ts'
import type { WebhookStatusResponse } from '../integrations/types.ts'

export type { HopDenStatus }
export type WebhookStatus = WebhookStatusResponse

export type StatusGw = (token: string, path: string, opts?: GwOptions) => Promise<unknown>

export type ServiceId = 'identity' | 'gateway' | 'data' | 'workflow' | 'storage' | 'ai'

export type ServiceSpec = {
  id: ServiceId
  label: string
}

export type CheckResult = {
  ok?: boolean
  note?: string
  off?: true // switched off on purpose: neither healthy nor failing
}

export type CheckFn = (ctx: { signal: AbortSignal }) => Promise<CheckResult | void> | CheckResult | void

export type CheckSpec = {
  id: string
  label: string
  fn: CheckFn
}

export type ServiceStatus = {
  id: string
  label: string
  ok: boolean
  ms: number
  note?: string
  off?: true
}

export type SystemStatusResponse = {
  checkedAt: string
  services: ServiceStatus[]
  webhook: WebhookStatus
  hopDen: HopDenStatus
}

export type StatusFetchResponse = {
  status: number
  ok?: boolean
  json?: () => Promise<unknown>
}

export type StatusFetch = (url: string | URL | Request, init?: RequestInit) => Promise<StatusFetchResponse>

export type StatusDeps = {
  fetch?: StatusFetch
  gw?: StatusGw
  bffToken?: typeof bffToken
  env?: NodeJS.ProcessEnv
  timeoutMs?: number
  hopDenStatus?: () => Promise<HopDenStatus> | HopDenStatus
}

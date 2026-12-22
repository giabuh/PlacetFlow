// SPDX-License-Identifier: Apache-2.0
// The applications behind the everyday screens: a process that declares a workspace is one, any other keeps the plain screens.
import { computed, inject, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import type { Workspace } from '../../../../server/studio/workspace.ts'
import type { WorkspaceSummary } from '../../../../server/workspaces/types.ts'
import { t } from '../../core/terms.ts'
import { inline } from '../workspace/view.ts'

// open: the viewer may open it (GET /api/workspaces lists it).
export type Application = { key: string; name: string; subject: string; create: string; open: boolean }
export type Applications = Map<string, Application>
type Declared = { workspace?: Workspace }
type ProcessLike = Declared & { key: string; name?: string | null }
type TaskLike = Declared & { processKey?: string | null; process?: string | null }

export function applicationsOf(processes: ProcessLike[], tasks: TaskLike[], summaries: WorkspaceSummary[]): Applications {
  const listed = new Map(summaries.map((s) => [s.key, s]))
  const found: Applications = new Map()
  const add = (key: string | null | undefined, name: string | null | undefined, workspace: Workspace | undefined) => {
    if (!key || !workspace || found.has(key)) return
    const s = listed.get(key)
    found.set(key, { key, name: s?.name || name || key, subject: s?.subject || workspace.subject, create: s?.create || workspace.create || `Gửi ${t('deNghi')}`, open: !!s })
  }
  for (const p of processes) add(p.key, p.name, p.workspace)
  for (const row of tasks) add(row.processKey, row.process, row.workspace)
  return found
}

// App.vue provides them from its shared lists; a screen adds what its own rows declare. Someone who can start a process or
// holds one of its tasks may always open the application, so those rows need no list to be sure.
export const APPLICATIONS: InjectionKey<Ref<Applications>> = Symbol('applications')
export function useApplications(processes: () => ProcessLike[] = () => [], tasks: () => TaskLike[] = () => []): ComputedRef<Applications> {
  const shared = inject(APPLICATIONS, null)
  return computed(() => new Map([...[...applicationsOf(processes(), tasks(), []).values()].map((a): [string, Application] => [a.key, { ...a, open: true }]), ...shared?.value ?? []]))
}

// What a case is called inside a sentence: the application's subject, else the organization's own word.
export const nounOf = (app: Application | undefined, fallback: string): string => (app?.subject ? inline(app.subject) : fallback)

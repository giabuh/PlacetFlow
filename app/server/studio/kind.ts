// SPDX-License-Identifier: Apache-2.0
// The one place that tells an enrollment draft (no kind) from an application made from any workflow. Everything else asks
// the draft's Kind. Compiling needs the deployment code, so it sits beside it (release.ts prepare).
import { notFound } from './http.ts'
import { HttpError } from '../errors.ts'
import type { Draft } from './enrollment/application.ts'
import type { Finding } from './enrollment/impact.ts'
import { enrollment, fromManifest } from './enrollment/kind.ts'
import type { SentenceChange } from '../canvas/sentences.ts'
import { appGroups, changesOf, compareApp, describeApp, differsOf, readApp, reviewApp, selectApp, type AppDraft, type Env, type Finding as AppFinding, type MigrationPreview, type Scope } from './generic.ts'
import { solutionFromGraph } from './solution.ts'
import { studioKey } from './workspace.ts'

export type AnyDraft = Draft | AppDraft
export type KindName = 'enrollment' | 'app'
export type Kind<S> = {
  name: KindName
  // Whether its checks read sources, plugins and people besides the group list.
  wide: boolean
  // Refuses a malformed draft and drops what does not belong to one.
  read(input: unknown): S
  portable(source: S): unknown
  review(source: S, base: S | null, env: Env): { findings: (Finding | AppFinding)[]; blocked: boolean }
  select(draft: unknown, active: S | null, scope: unknown): { source: S; scope: Scope }
  describe(release: { revision: number; scope: Scope; source: S }): object
  groups(source: S): object
  // The steps that no longer read the same, in the sentences of the process. null: this kind has none.
  changes(before: S, after: S, env: Env): SentenceChange[] | null
  // The same between two releases, a few words each; null for the first one.
  differs(before: S | null, after: S): string[] | null
  compare(before: S, after: S, tasks: string[]): MigrationPreview
  // The definitions one deployment holds, the one cases start on first.
  definitions(id: string, source: S): string[]
}

const app: Kind<AppDraft> = {
  name: 'app',
  wide: true,
  read: readApp,
  portable: ({ graph, slug, version }) => {
    try { return solutionFromGraph(graph, slug, version) } catch (err) { throw new HttpError(400, (err as Error).message) }
  },
  review: reviewApp,
  select: (draft, active, scope) => selectApp(readApp(draft), active, scope),
  describe: describeApp,
  groups: (source) => appGroups(source.graph),
  changes: changesOf,
  differs: differsOf,
  compare: compareApp,
  definitions: (id) => [studioKey(id)],
}

export const isApp = (source: AnyDraft): source is AppDraft => 'kind' in source
// A draft keeps its kind for life, so the active release and the draft of one application always share a Kind.
export const kindOf = (source: AnyDraft) => (isApp(source) ? app : enrollment) as Kind<AnyDraft>
export const created = (input: Record<string, unknown>): AnyDraft => input.graph === undefined
  ? fromManifest(input.manifest)
  : app.read({ ...input, kind: 'app' })
// Reception, guest pages and their assistant exist for enrollment only.
export function enrollmentOnly(source: AnyDraft | null | undefined): Draft {
  if (!source || isApp(source)) throw notFound()
  return source
}

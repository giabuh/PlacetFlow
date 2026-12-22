// SPDX-License-Identifier: Apache-2.0
// The one place that tells an enrollment draft (no kind) from an application made from any workflow. Everything else asks
// the draft's Kind. Compiling needs the deployment code, so it sits beside it (release.ts prepare).
import { HttpError } from '../errors.ts'
import { imported, portable, readDraft, type Draft } from './application.ts'
import { appGroups, compareApp, describeApp, readApp, reviewApp, selectApp, type AppDraft, type Env, type Finding as AppFinding } from './generic.ts'
import { review, type Finding } from './impact.ts'
import { example } from './manifest.ts'
import { migrationPreview, type MigrationPreview } from './migration.ts'
import { audience, describeRelease, selection, type Scope } from './selection.ts'
import { solutionFromGraph } from './solution.ts'
import { studioKey } from './workspace.ts'

export type AnyDraft = Draft | AppDraft
export type KindName = 'enrollment' | 'app'
type Kind<S> = {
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
  compare(before: S, after: S, tasks: string[]): MigrationPreview
  // The definitions one deployment holds, the one cases start on first.
  definitions(id: string, source: S): string[]
}

const enrollment: Kind<Draft> = {
  name: 'enrollment',
  wide: false,
  read: readDraft,
  portable,
  review: (source, base, { roles, actor }) => review(source, base ?? imported(example()), roles, actor),
  select: selection,
  describe: describeRelease,
  groups: (source) => audience(source.graph),
  compare: migrationPreview,
  definitions: (id, source) => [studioKey(id), ...(source.payment?.child ? [studioKey(id).replace('pfapp-', 'pfsub-')] : [])],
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
  compare: compareApp,
  definitions: (id) => [studioKey(id)],
}

export const isApp = (source: AnyDraft): source is AppDraft => 'kind' in source
// A draft keeps its kind for life, so the active release and the draft of one application always share a Kind.
export const kindOf = (source: AnyDraft) => (isApp(source) ? app : enrollment) as Kind<AnyDraft>
export const created = (input: Record<string, unknown>): AnyDraft => input.graph === undefined
  ? imported(input.manifest === undefined ? example() : input.manifest)
  : app.read({ ...input, kind: 'app' })
// Reception, guest pages and their assistant exist for enrollment only.
export function enrollmentOnly(source: AnyDraft | null | undefined): Draft {
  if (!source || isApp(source)) throw new HttpError(404, 'Không tìm thấy ứng dụng hoặc bạn không có quyền mở.')
  return source
}

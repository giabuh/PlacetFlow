// SPDX-License-Identifier: Apache-2.0
// The adapter for the applications of the earlier Studio, whose drafts follow one fixed enrollment schema.
import type { Kind } from '../kind.ts'
import { studioKey } from '../workspace.ts'
import { imported, portable, readDraft, type Draft } from './application.ts'
import { review } from './impact.ts'
import { example } from './manifest.ts'
import { migrationPreview } from './migration.ts'
import { audience, describeRelease, selection } from './selection.ts'

export const fromManifest = (manifest: unknown): Draft => imported(manifest === undefined ? example() : manifest)
export const enrollment: Kind<Draft> = {
  name: 'enrollment',
  wide: false,
  read: readDraft,
  portable,
  review: (source, base, { roles, actor }) => review(source, base ?? imported(example()), roles, actor),
  select: selection,
  describe: describeRelease,
  groups: (source) => audience(source.graph),
  changes: () => null,
  differs: () => null,
  compare: migrationPreview,
  definitions: (id, source) => [studioKey(id), ...(source.payment?.child ? [studioKey(id).replace('pfapp-', 'pfsub-')] : [])],
}

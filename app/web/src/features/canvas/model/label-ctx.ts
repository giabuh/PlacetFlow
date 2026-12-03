// SPDX-License-Identifier: Apache-2.0
// The ctx model/labels.ts reads, built from the builder catalog and the current org's words.
import { words } from '../../../core/terms.ts'
import { labelsOf, sourceMap } from './labels.ts'
import type { CanvasCatalog, CanvasCatalogColumn, CanvasCatalogRole, CanvasCatalogSource, CanvasGraph, WordsLike } from './types.ts'

type StrictSource = Omit<CanvasCatalogSource, 'cot'> & { cot?: Record<string, CanvasCatalogColumn> }

// catalog: { sources: [{ view, nhan, cot }], roles: [{ ma, ten }] }. `w` defaults to the current org's words (core/terms.ts).
export const labelCtx = (catalog: CanvasCatalog | null | undefined, w: WordsLike = words): { sources: Record<string, StrictSource>; roles: CanvasCatalogRole[] | null; words: WordsLike } => ({ sources: sourceMap(catalog?.sources as StrictSource[] | undefined), roles: catalog?.roles ?? null, words: w })
// (name) => label for one graph and catalog.
export const labelsFor = (graph: CanvasGraph, catalog: CanvasCatalog | null | undefined, w: WordsLike = words): ((name: string) => string) => labelsOf(graph, labelCtx(catalog, w))

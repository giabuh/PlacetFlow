// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The ctx model/labels.js reads, built from the builder catalog and the current org's words.
import { words } from '../../../core/terms.ts'
import { labelsOf, sourceMap } from './labels.ts'

// catalog: { sources: [{ view, nhan, cot }], roles: [{ ma, ten }] }. `w` defaults to the current org's words (core/terms.ts).
export const labelCtx = (catalog, w = words) => ({ sources: sourceMap(catalog?.sources), roles: catalog?.roles ?? null, words: w })
// (name) => label for one graph and catalog.
export const labelsFor = (graph, catalog, w = words) => labelsOf(graph, labelCtx(catalog, w))

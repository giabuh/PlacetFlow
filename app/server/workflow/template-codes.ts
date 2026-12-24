// SPDX-License-Identifier: Apache-2.0
// The codes of the document templates without their names, for code that also runs in the browser: the names of the school's
// templates (templates.ts) have no place in the pages of a company (scripts/wording-guard.mts).
import type { TemplateCode } from './types.ts'

const CODES: Record<TemplateCode, true> = { 'giay-xac-nhan': true, 'phieu-xac-nhan-chung': true, 'ban-hanh-de-cuong': true, 'phieu-phe-duyet': true }
export const isTemplate = (code: unknown): boolean => Object.hasOwn(CODES, String(code))

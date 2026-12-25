// SPDX-License-Identifier: Apache-2.0
// The document templates, as data. `demo` marks those only a school can use: a clean deployment refuses a new upload of one.
// Labels and titles keep resolving for every code, because the ledger is append-only and a definition already deployed
// keeps running. The renderers themselves are in documents.ts.
import type { TemplateCode } from './types.ts'

// The package reader brings this file into the browser and the Hub, where there may be no process.
export const DEMO_DATA = globalThis.process?.env.DEMO_DATA !== 'false'

// number: how the paper names the line with the number of its holder, when it has one.
type TemplateEntry = { label: string; title: string; demo: boolean; number?: string }

const TEMPLATES: Record<TemplateCode, TemplateEntry> = {
  'giay-xac-nhan': { label: 'Giấy xác nhận sinh viên', title: 'GIẤY XÁC NHẬN SINH VIÊN', demo: true, number: 'Mã số sinh viên' },
  'phieu-xac-nhan-chung': { label: 'Phiếu xác nhận kết quả xử lý', title: 'PHIẾU XÁC NHẬN KẾT QUẢ XỬ LÝ', demo: false },
  'ban-hanh-de-cuong': { label: 'Phiếu ban hành đề cương học phần', title: 'PHIẾU BAN HÀNH ĐỀ CƯƠNG HỌC PHẦN', demo: true },
  'phieu-phe-duyet': { label: 'Phiếu phê duyệt', title: 'PHIẾU PHÊ DUYỆT', demo: false },
}

// Own keys only: a template named "constructor" must not resolve through the prototype.
const entry = (code: unknown): TemplateEntry | null => (Object.hasOwn(TEMPLATES, String(code)) ? TEMPLATES[code as TemplateCode] : null)

export const availableTemplates = (demo = DEMO_DATA): string[] => Object.keys(TEMPLATES).filter((code) => demo || !TEMPLATES[code as TemplateCode].demo)

export const templateLabel = (code: unknown): string | null => entry(code)?.label ?? null

export const templateNumber = (code: unknown): string | null => entry(code)?.number ?? null

export const templateTitle = (code: unknown): string | null => entry(code)?.title ?? null

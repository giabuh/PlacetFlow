// SPDX-License-Identifier: Apache-2.0
// The kinds of a revocation's reason, the only part the public page shows. The same words as server/documents/routes.ts
// LOAI_THU_HOI and api.revoke_kind (app/sql/003_ledger.sql); web code may not import server code.
export const LOAI_THU_HOI: readonly string[] = ['Cấp nhầm', 'Thông tin trên văn bản sai', 'Hết nhu cầu sử dụng', 'Lý do khác']

export { docCode } from '../../../../server/documents/code.ts'

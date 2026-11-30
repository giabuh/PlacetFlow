// SPDX-License-Identifier: Apache-2.0
// Did the reviewer follow the assistant's suggestion? Declared again here because web code does not import from server/;
// __tests__/theo-goi-y.test.ts holds it equal to server/tro-ly/goi-y.ts theoGoiY.
export function theoGoiY(muc: string | null | undefined, quyetDinh: string | null | undefined): boolean | null {
  if (muc === 'ok' || muc === 'luu-y') return quyetDinh === 'duyet'
  if (muc === 'chan') return quyetDinh === 'bo-sung' || quyetDinh === 'tu-choi'
  return null
}

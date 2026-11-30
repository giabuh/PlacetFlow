// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { docCode } from './thu-hoi.ts'

export const pdfFilename = (id, issuedAt) => `${docCode(id, issuedAt)}.pdf`

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body?.append?.(a)
  a.click()
  a.remove?.()
  setTimeout(() => URL.revokeObjectURL(url), 0)?.unref?.()
}

export function openBlob(blob, revokeAfterMs = 60_000) {
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), revokeAfterMs)?.unref?.()
}

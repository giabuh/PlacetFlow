// SPDX-License-Identifier: Apache-2.0
import { docCode } from './thu-hoi.ts'

export const pdfFilename = (id: string | null | undefined, issuedAt?: string | number | Date | null, revoked = false): string => `${docCode(id, issuedAt)}${revoked ? '-da-thu-hoi' : ''}.pdf`

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body?.append?.(a)
  a.click()
  a.remove?.()
  setTimeout(() => URL.revokeObjectURL(url), 0)?.unref?.()
}
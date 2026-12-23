// SPDX-License-Identifier: Apache-2.0
// Whether an uploaded file is what its sender says. A person opens it later by its name, so three things must agree: the declared
// type, the ending of the name and the first bytes. Only the start is read: a damaged file may still pass, another kind of file does not.
import { HttpError } from '../errors.ts'

type Kind = { word: string; endings: string[]; is: (body: Buffer) => boolean }
const starts = (...bytes: number[]) => (body: Buffer) => bytes.every((b, i) => body[i] === b)
const KINDS: Record<string, Kind> = {
  // Readers accept a PDF whose header comes a little later (a byte order mark, an empty line).
  'application/pdf': { word: 'PDF', endings: ['pdf'], is: (body) => body.subarray(0, 1024).includes('%PDF-') },
  'image/png': { word: 'ảnh PNG', endings: ['png'], is: starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) },
  'image/jpeg': { word: 'ảnh JPEG', endings: ['jpg', 'jpeg', 'jfif'], is: starts(0xff, 0xd8, 0xff) },
  'text/plain': { word: 'văn bản TXT', endings: ['txt'], is: () => true },
}
export const UPLOAD_TYPES = Object.keys(KINDS)

// The type to store: the one checked here, never what the sender wrote after it, which a browser may read as another type.
export function checkKind(body: Buffer, contentType: string, name: string): string {
  const type = contentType.split(';')[0]!.trim().toLowerCase(), kind = KINDS[type]
  if (!kind) throw new HttpError(400, 'Chỉ nhận PDF, PNG, JPEG hoặc TXT, tối đa 10 MB')
  // A name that ends with a dot has an empty ending: Windows drops that dot and opens what stands before it.
  if (name.includes('.') && !kind.endings.includes(name.slice(name.lastIndexOf('.') + 1).toLowerCase()))
    throw new HttpError(400, `Tệp được gửi là ${kind.word} nhưng đuôi tên không phải .${kind.endings[0]}. Hãy sửa lại tên tệp rồi chọn lại.`)
  if (!kind.is(body))
    throw new HttpError(400, `Nội dung tệp không phải là ${kind.word}, dù tên tệp ghi như vậy. Hãy mở tệp trên máy để kiểm tra, lưu lại đúng loại rồi chọn lại.`)
  return type
}

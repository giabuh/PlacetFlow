// SPDX-License-Identifier: Apache-2.0
// Helpers for the upload and listing pages. Limits and messages mirror the server (rules.js).
const MAX_FILES = 40, MAX_BYTES = 1024 * 1024

export async function readPicked(fileList) {
  const files = [...fileList]
  if (files.length > MAX_FILES) throw new Error(`Gói tối đa ${MAX_FILES} tệp`)
  if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) throw new Error('Gói vượt quá 1 MB')
  return Promise.all(files.map(async (f) => ({ name: f.name, content: await f.text() })))
}

const STATUS = {
  pending: { text: 'Chờ duyệt', tone: 'amber' },
  approved: { text: 'Đã duyệt', tone: 'green' },
  rejected: { text: 'Bị từ chối', tone: 'red' },
  revoked: { text: 'Đã thu hồi', tone: 'red' },
}
export const statusLabel = (status) => STATUS[status] ?? { text: status, tone: 'amber' }

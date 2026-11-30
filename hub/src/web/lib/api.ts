// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Thin fetch wrapper: JSON in, JSON out, errors carry the server's Vietnamese message.
async function call(method, path, body) {
  let res
  try {
    res = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.message || 'Có lỗi xảy ra, hãy thử lại.')
  return data
}

export const api = {
  get: (path) => call('GET', path),
  post: (path, body = {}) => call('POST', path, body),
  del: (path) => call('DELETE', path),
}

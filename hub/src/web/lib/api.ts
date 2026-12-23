// SPDX-License-Identifier: Apache-2.0
// Thin fetch wrapper: JSON in, JSON out, errors carry the server's Vietnamese message and its status.
export class ApiError extends Error {
  declare status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

async function call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method, credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.')
  }
  const data = await res.json().catch(() => null) as { message?: string } | null
  if (!res.ok) throw new ApiError(res.status, data?.message || 'Có lỗi xảy ra, hãy thử lại.')
  return data as T
}

export const api = {
  get: <T = unknown>(path: string): Promise<T> => call<T>('GET', path),
  post: <T = unknown>(path: string, body: unknown = {}): Promise<T> => call<T>('POST', path, body),
  del: <T = unknown>(path: string): Promise<T> => call<T>('DELETE', path),
}

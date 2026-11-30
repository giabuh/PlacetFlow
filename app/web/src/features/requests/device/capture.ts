// SPDX-License-Identifier: Apache-2.0
// Pure helpers for the device capture components (photo, signature, location, scan).
export type CapturedLocation = { lat: number; lng: number; acc?: number; at?: string }
export type LocationErrorLike = { insecure?: boolean; code?: number } | null | undefined

export const MAX_PHOTOS = 5
export const MAX_SIDE = 2560

export function fitSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

export function photoKeys(value: string | null | undefined): string[] {
  try {
    const list = JSON.parse(value!)
    return Array.isArray(list) ? list.filter((k) => typeof k === 'string' && k) as string[] : []
  } catch {
    return []
  }
}

// A task holder reads a request's file through the task; the uploader reads it bare (GET /api/files).
export const fileUrl = (key: string, task?: string): string => `/files/${key}${task ? `?task=${encodeURIComponent(task)}` : ''}`

export function parseLocation(text: string | null | undefined): CapturedLocation | null {
  try {
    const o = JSON.parse(text!) as CapturedLocation | null
    return Number.isFinite(o?.lat) && Number.isFinite(o?.lng) ? o : null
  } catch {
    return null
  }
}

export const canScanLive = (win: { isSecureContext?: boolean; BarcodeDetector?: unknown }): boolean => 'BarcodeDetector' in win && win.isSecureContext === true

// Google Maps in the Vietnam region (gl=vn): names Hoàng Sa / Trường Sa and Biển Đông; OpenStreetMap labels Hoàng Sa as 西沙区.
export const mapLink = (lat: number, lng: number): string => `https://www.google.com/maps?q=${lat},${lng}&hl=vi&gl=vn`

// GeolocationPositionError codes: 1 denied, 2 unavailable, 3 timeout. `insecure` is for a page without a secure context.
export function locationError(err: LocationErrorLike): string {
  if (err?.insecure) return 'Cần mở hệ thống bằng HTTPS để lấy vị trí.'
  if (err?.code === 1) return 'Bạn chưa cho phép lấy vị trí. Hãy bật quyền vị trí cho trang này trong phần cài đặt của trình duyệt rồi thử lại.'
  if (err?.code === 3) return 'Lấy vị trí quá lâu. Hãy ra nơi thoáng hơn rồi thử lại.'
  return 'Không xác định được vị trí. Hãy kiểm tra GPS hoặc kết nối mạng rồi thử lại.'
}

// Scanned text: control characters out, at most 500 chars.
export const cleanScan = (s: unknown): string => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').slice(0, 500)

export const DECODE_ERROR = 'Không đọc được ảnh này. Hãy chụp lại hoặc chọn ảnh JPG/PNG.'

// Re-encode an image file to JPEG (orientation applied, longest side capped). Throws DECODE_ERROR text on failure.
export async function toJpeg(file: ImageBitmapSource): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const { w, h } = fitSize(bmp.width, bmp.height)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const g = canvas.getContext('2d')!
    g.fillStyle = 'white' // transparent pixels would turn black in a JPEG; the stored photo must not depend on the theme
    g.fillRect(0, 0, w, h)
    g.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85))
    if (blob?.type !== 'image/jpeg') throw new Error('not jpeg')
    return blob
  } catch {
    throw new Error(DECODE_ERROR)
  }
}

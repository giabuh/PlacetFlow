// SPDX-License-Identifier: Apache-2.0
import { resource, type Resource } from '../../../../../server/studio/resource.ts'

export type Preset = Extract<Resource,{kind:'theme'|'component'}>
export const maxPresetBytes = 16*1024
export function parsePreset(text:string):Preset {
  if (new TextEncoder().encode(text).byteLength > maxPresetBytes) throw new Error('Tệp giao diện vượt quá 16 KB.')
  const item = resource(JSON.parse(text))
  if (item.kind!=='theme' && item.kind!=='component') throw new Error('Chọn chủ đề hoặc thành phần giao diện.')
  return item
}

type Reader = Pick<Worker,'onmessage'|'onerror'|'postMessage'|'terminate'>
export function checkPreset(text:string, create:()=>Reader, timeout=2500):Promise<Preset> {
  if (text.length > maxPresetBytes) return Promise.reject(new Error('Tệp giao diện vượt quá 16 KB.'))
  return new Promise((resolve,reject) => {
    const worker = create()
    const stop = () => { clearTimeout(timer); worker.terminate() }
    const timer = setTimeout(() => { stop(); reject(new Error('Hết thời gian kiểm tra mẫu.')) },timeout)
    worker.onerror = () => { stop(); reject(new Error('Không thể kiểm tra mẫu.')) }
    worker.onmessage = event => {
      stop()
      if (event.data?.error) return reject(new Error('Kiểm tra nội dung JSON và các thuộc tính được phép.'))
      try { resolve(parsePreset(JSON.stringify(event.data))) }
      catch(e) { reject(e) }
    }
    try { worker.postMessage(text) }
    catch(e) { stop(); reject(e) }
  })
}

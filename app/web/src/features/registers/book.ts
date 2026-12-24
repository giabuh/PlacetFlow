// SPDX-License-Identifier: Apache-2.0
// One register on screen: read, changed and read again. Every change names the revision the person saw.
import { inject, onMounted, ref, watch } from 'vue'
import type { Sheet } from '../../../../server/registers/model.ts'
import { api } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { RELOAD } from '../../core/run.ts'

export type Send = <T = unknown>(body: (sheet: Sheet) => Record<string, unknown>) => Promise<T>
export function useBook(id: string) {
  const sheet = ref<Sheet>()
  const failed = ref('') // why there is nothing to show
  const gone = ref(false) // it is not there, or not for this person: trying again does not help
  const busy = ref(false)
  let turn = 0
  async function load() {
    const mine = ++turn
    try {
      const found = await api<Sheet>('/registers/' + encodeURIComponent(id))
      if (mine === turn) { sheet.value = found; failed.value = ''; gone.value = false }
    } catch (e) {
      if (mine !== turn) return
      gone.value = [403, 404].includes((e as ApiError).status)
      if (gone.value) sheet.value = undefined
      failed.value = (e as Error).message
    }
  }
  const reload = inject(RELOAD, undefined)
  if (reload) watch(reload, load)
  onMounted(load)

  // body: made from the register as it is then. Someone else's change in between is read, and the body made and sent once more: it throws
  // itself when what the person asked for no longer fits.
  const send: Send = async <T>(body: Parameters<Send>[0]) => {
    if (busy.value || !sheet.value) throw new Error('Đang lưu thay đổi trước. Thử lại sau giây lát.')
    busy.value = true
    const post = () => api<T>('/registers/' + encodeURIComponent(id), { method: 'POST', body: { revision: sheet.value!.revision, ...body(sheet.value!) } })
    try {
      const answer = await post().catch(async (e: ApiError) => {
        if (e.status !== 409 || e.body?.code) throw e
        const seen = sheet.value!.revision
        await load()
        if (!sheet.value || sheet.value.revision === seen) throw e
        return post()
      })
      await load()
      return answer
    } catch (e) {
      if (!isNoAnswer(e)) throw e
      await load()
      throw new Error('Mất kết nối khi đang lưu. Kiểm tra lại sổ, rồi lưu lại nếu chưa thấy thay đổi.')
    } finally { busy.value = false }
  }
  return { sheet, failed, gone, busy, load, send }
}

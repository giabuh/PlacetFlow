<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The counter page: reads the user's lines every few seconds and sends each action of QuayGoi to the BFF. What came of an action is said
     in the page, by its number: a message in a corner would still be there when the next person stands at the counter. -->
<script setup lang="ts">
import { inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type PropType } from 'vue'
import QuayGoi, { type KetQua, type ViecGoi } from './QuayGoi.vue'
import { docQuay, ghiQuay } from './hang-cho.ts'
import { khoCuaTrang } from '../dich-vu/phieu-nho.ts'
import { theoDoi } from '../dich-vu/trang-thai.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { isNoAnswer } from '../../core/api-error.ts'
import { RUN } from '../../core/run.ts'
import { roleName, type RoleCatalogItem } from '../../layout/nav.ts'
import { t } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import type { DangGoi, HangCho } from '../../../../server/dich-vu/types.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ roles: { type: Array as PropType<RoleCatalogItem[] | null>, default: null }, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const emit = defineEmits<{ line: [hang: HangCho] }>() // each reading of the line, for the count in the menu
const run = inject(RUN)!
const e = encodeURIComponent

const kho = khoCuaTrang()
const quay = ref(docQuay(kho))
const hang = ref<HangCho | null>(null)
const loi = ref('') // why the line could not be read
const viec = ref<ViecGoi | null>(null)
const viecLoi = ref('')
const ketQua = ref<KetQua | null>(null)
let theo: { dung(): void } | null = null

const tai = async (): Promise<void> => { hang.value = await props.callApi<HangCho>('/hang-cho'); loi.value = '' }
const nghe = () => theoDoi(() => props.callApi<HangCho>('/hang-cho'), (kq) => { if ('duLieu' in kq) { hang.value = kq.duLieu; loi.value = '' } else loi.value = (kq.loi as Error).message }, { ms: 5_000, toiDa: 30_000 })
// A colleague calling from the same line changes it: ask again every 5 s, slower while the network is down.
onMounted(() => { theo = nghe() })
onBeforeUnmount(() => theo?.dung())

// The called number's own data and the fields this step fills in. Without them the number and its other actions still show.
async function docViec(): Promise<void> {
  const id = hang.value?.dangGoi?.taskId
  viec.value = null
  viecLoi.value = ''
  if (!id) return
  try {
    const v = await props.callApi<ViecGoi>(`/tasks/${e(id)}`)
    if (hang.value?.dangGoi?.taskId === id) viec.value = v
  } catch (loiDoc) { if (hang.value?.dangGoi?.taskId === id) viecLoi.value = (loiDoc as Error).message }
}
watch(() => hang.value?.dangGoi?.taskId, docViec)
watch(hang, (h) => { if (h) emit('line', h) })

const post = <T = unknown>(path: string, body: unknown = {}): Promise<T> => props.callApi<T>(path, { method: 'POST', body })
const cua = (duoi: string): string => `/hang-cho/${e(hang.value!.dangGoi!.taskId)}/${duoi}`
const ten = (g: { so: string | null; tieuDe: string }): string => g.so ?? `“${g.tieuDe}”`
// Every action ends by reading the line again, a refused one too: the number may no longer be at this counter.
async function lam(nhan: string, viecLam: () => Promise<string>): Promise<void> {
  const page = globalThis.document, tu = page?.activeElement as HTMLElement | null | undefined, truoc = hang.value?.dangGoi?.taskId
  await run(nhan, async () => {
    ketQua.value = null
    try { const cau = await viecLam(); ketQua.value = cau ? { cau } : null } catch (loiLam) { ketQua.value = { cau: (loiLam as Error).message, loi: true } }
    await tai().catch((loiDoc: Error) => { loi.value = loiDoc.message })
  })
  await nextTick()
  // The button pressed was off meanwhile, or is gone: the keyboard goes on at the number, or at the button that calls one.
  if (!page || page.activeElement !== page.body) return
  const cung = hang.value?.dangGoi?.taskId === truoc && tu?.isConnected && tu !== page.body
  ;(cung ? tu : page.getElementById('so-dang-goi') ?? page.getElementById('goi-so'))?.focus()
}

// The next number, and a word when a colleague was faster and it is not the one the button named.
async function goiSo(): Promise<string> {
  const mong = hang.value!.cho[0]
  const { task } = await post<{ task: DangGoi | null }>('/hang-cho/goi', { quay: quay.value })
  if (!task) return 'Chưa có ai chờ.'
  return mong && ten(mong) !== ten(task) ? `${ten(mong)} vừa được ${t('quay')} khác gọi, bạn đang gọi ${ten(task)}.` : ''
}
const xong = (values: Record<string, string>, tiep: boolean) => lam('Đang lưu…', async () => {
  const { taskId, ...g } = hang.value!.dangGoi!
  try { await post(`/tasks/${e(taskId)}`, { values }) } catch (loiGui) {
    // The answer was lost. Only the person who called a number can finish it, so when it has left the counter it arrived.
    if (!isNoAnswer(loiGui)) throw loiGui
    await tai()
    if (hang.value?.dangGoi?.taskId === taskId) throw loiGui
  }
  const cau = `Đã xong số ${ten(g)}.`
  if (!tiep) return cau
  return goiSo().then((them) => [cau, them].filter(Boolean).join(' '), (loiGoi: Error) => `${cau} Chưa gọi được số tiếp theo: ${loiGoi.message}`)
})
// Of the number at the counter: its name now, for the sentence after it has left.
const voiSo = (nhan: string, viecLam: () => Promise<unknown>, cau: (so: string) => string) => { const so = ten(hang.value!.dangGoi!); return lam(nhan, async () => { await viecLam(); return cau(so) }) }
</script>

<template>
  <UiAlert v-if="loi" tone="error" class="mb-4"><p>Chưa cập nhật được hàng chờ: {{ loi }}</p><template #action><UiButton size="sm" :disabled="!!busy" @click="lam('Đang tải…', async () => '')">Thử lại</UiButton></template></UiAlert>
  <QuayGoi v-if="hang" :hang="hang" :quay="quay" :viec="viec" :viec-loi="viecLoi" :ket-qua="ketQua" :roles="roles" :busy="busy"
    @dat-quay="quay = ghiQuay(kho, $event)" @goi="lam('Đang gọi…', goiSo)" @xong="xong" @tai-viec="docViec"
    @goi-lai="voiSo('Đang gọi lại…', () => post(cua('goi-lai')), (so) => `Đã gọi lại ${so}.`)"
    @vang="voiSo('Đang lưu…', () => post(cua('vang')), (so) => `Đã đóng số ${so} vì không đến.`)"
    @tra-ve="voiSo('Đang trả về hàng…', () => post(cua('tra-ve')), (so) => `Đã trả ${so} về hàng.`)"
    @chuyen="(nhom) => voiSo('Đang chuyển…', () => post(cua('chuyen'), { nhom }), (so) => `Đã chuyển ${so} sang ${roleName(nhom, roles)}.`)"
    @uu-tien="(lyDo) => voiSo('Đang lưu…', () => post(cua('uu-tien'), { lyDo }), (so) => `Đã đánh dấu ưu tiên cho ${so}.`)"
    @doi-chieu="(so) => lam('Đang đối chiếu…', async () => { await post(cua('doi-chieu'), { so }); return '' })" />
</template>

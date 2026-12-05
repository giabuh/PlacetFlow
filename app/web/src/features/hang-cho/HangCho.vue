<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The counter page: reads the user's lines every few seconds and sends each action of QuayGoi to the BFF. -->
<script setup lang="ts">
import { inject, onBeforeUnmount, onMounted, ref, watch, type PropType } from 'vue'
import QuayGoi, { type ViecGoi } from './QuayGoi.vue'
import { docQuay, ghiQuay } from './hang-cho.ts'
import { khoCuaTrang } from '../dich-vu/phieu-nho.ts'
import { theoDoi } from '../dich-vu/trang-thai.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import type { RoleCatalogItem } from '../../layout/nav.ts'
import type { DangGoi, HangCho } from '../../../../server/dich-vu/types.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ roles: { type: Array as PropType<RoleCatalogItem[] | null>, default: null }, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const run = inject(RUN)!
const e = encodeURIComponent

const kho = khoCuaTrang()
const quay = ref(docQuay(kho))
const hang = ref<HangCho | null>(null)
const viec = ref<ViecGoi | null>(null)
let theo: { dung(): void } | null = null

const tai = async (): Promise<void> => { hang.value = await props.callApi<HangCho>('/hang-cho') }
// A colleague calling from the same line changes it: ask again every 5 s, slower while the network is down.
onMounted(() => { theo = theoDoi(() => props.callApi<HangCho>('/hang-cho'), (kq) => { if ('duLieu' in kq) hang.value = kq.duLieu }, { ms: 5_000, toiDa: 30_000 }) })
onBeforeUnmount(() => theo?.dung())

// The called number's own data and the fields this step fills in. Without them the number and its actions still show.
watch(() => hang.value?.dangGoi?.taskId, async (id) => {
  viec.value = null
  if (!id) return
  try {
    const v = await props.callApi<ViecGoi>(`/tasks/${e(id)}`)
    if (hang.value?.dangGoi?.taskId === id) viec.value = v
  } catch { /* see above */ }
})

const post = <T = unknown>(path: string, body: unknown = {}): Promise<T> => props.callApi<T>(path, { method: 'POST', body })
const cua = (duoi: string): string => `/hang-cho/${e(hang.value!.dangGoi!.taskId)}/${duoi}`
// Every action ends by reading the line again; a refusal shows in the page's shared error line and leaves the screen as it was.
const lam = (nhan: string, viecLam: () => Promise<unknown>): Promise<void> => run(nhan, async () => { await viecLam(); await tai() })

const goi = () => lam('Đang gọi…', async () => { if (!(await post<{ task: DangGoi | null }>('/hang-cho/goi', { quay: quay.value })).task) toast({ title: 'Chưa có ai chờ' }) })
const xong = (values: Record<string, string>) => lam('Đang lưu…', () => post(`/tasks/${e(hang.value!.dangGoi!.taskId)}`, { values }))
const doiChieu = (so: string) => lam('Đang đối chiếu…', async () => {
  const { khop } = await post<{ khop: boolean }>(cua('doi-chieu'), { so })
  toast(khop ? { title: 'Căn cước khớp với người lấy số' } : { title: 'Căn cước không khớp với người lấy số', tone: 'bad' })
})
</script>

<template>
  <QuayGoi v-if="hang" :hang="hang" :quay="quay" :viec="viec" :roles="roles" :busy="busy"
    @dat-quay="quay = ghiQuay(kho, $event)" @goi="goi" @xong="xong" @goi-lai="lam('Đang gọi lại…', () => post(cua('goi-lai')))"
    @vang="lam('Đang lưu…', () => post(cua('vang')))" @tra-ve="lam('Đang trả về hàng…', () => post(cua('tra-ve')))"
    @chuyen="lam('Đang chuyển…', () => post(cua('chuyen'), { nhom: $event }))" @uu-tien="lam('Đang lưu…', () => post(cua('uu-tien'), { lyDo: $event }))" @doi-chieu="doiChieu" />
</template>

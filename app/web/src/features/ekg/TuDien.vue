<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The system administrator's data dictionary on the integration map (spec D2): per shared concept the sources that carry it,
     its master and the processes that read it, then the spent-budget check between the ledger and the graph. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { AdminLienThongNguonResponse } from '../../../../server/ekg/types.ts'
import { shortDateTime, number } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { sourceState } from './ban-do.ts'
import { tuDienView } from './tu-dien.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'

type TuDienData = NonNullable<AdminLienThongNguonResponse['tuDien']>

const props = defineProps({ tuDien: { type: Object as PropType<AdminLienThongNguonResponse['tuDien']>, default: null } })
const view = computed(() => tuDienView(props.tuDien))
const ns = computed(() => view.value.nganSach)

const columns = computed(() => [
  { key: 'nhan', label: 'Khái niệm', primary: true, class: 'min-w-48 max-w-72 wrap-anywhere' },
  { key: 'loaiNhan', label: 'Loại' },
  { key: 'goc', label: 'Nguồn gốc' },
  { key: 'nguon', label: 'Nguồn mang nó', class: 'w-full min-w-80' },
  { key: 'quyTrinh', label: `${T('quyTrinh')} đọc nó` },
])
const budgetColumns = computed(() => [
  { key: 'tenDonVi', label: T('donVi'), primary: true },
  { key: 'soGhi', label: 'Sổ ghi' },
  { key: 'doThi', label: 'Đồ thị' },
  { key: 'badge', label: 'So sánh' },
])
const figure = (n: number | null | undefined) => (n == null ? '—' : number(n, 0))
const state = (n: { trangThai?: string }) => sourceState({ trang_thai: n.trangThai })
</script>

<template>
  <UiPanel flush title="Từ điển dữ liệu" :description="`Mỗi khái niệm dùng chung: nguồn nào mang nó, nguồn nào là gốc và ${t('quyTrinh')} nào đọc nó.`">
    <p v-if="view.state === 'loi'" class="px-5 py-4 text-body text-fog">Chưa tải được từ điển dữ liệu.</p>
    <template v-else>
      <UiTable :columns="columns" :rows="view.rows" row-key="ma" :page-size="20">
        <template #cell-nhan="{ row }">
          <span class="block font-medium">{{ row.nhan }}</span>
          <span class="block font-mono text-micro text-fog">{{ row.ma }}</span>
          <UiBadge v-for="b in row.badges" :key="b" tone="wait" class="mt-1 mr-1">{{ b }}</UiBadge>
        </template>
        <template #cell-goc="{ row }">
          <span v-if="row.goc.length" class="whitespace-normal">{{ row.goc.map((g) => g.nhan).join(', ') }}</span>
          <span v-else class="text-fog">Không</span>
        </template>
        <template #cell-nguon="{ row }">
          <span v-if="!row.nguon.length" class="text-fog">Chưa nguồn nào</span>
          <div v-for="n in row.nguon" :key="n.view + n.cot" class="whitespace-normal">
            {{ n.nhan }} · <span class="font-mono text-micro">{{ n.cot }}</span><template v-if="n.nhanCot"> ({{ n.nhanCot }})</template>
            <UiBadge :tone="state(n).tone" class="ml-1">{{ state(n).label }}</UiBadge>
            <small v-if="n.docLuc" class="text-micro text-steel"> · đọc {{ shortDateTime(n.docLuc) }}</small>
          </div>
        </template>
        <template #cell-quyTrinh="{ row }">
          <span v-if="row.quyTrinh.length" class="whitespace-normal">{{ row.quyTrinh.map((q) => q.ten).join(', ') }}</span>
          <span v-else class="text-fog">Không</span>
        </template>
      </UiTable>

      <div class="border-t border-paper px-5 py-4">
        <h3 class="text-body font-semibold">Ngân sách đã dùng</h3>
        <p class="mt-1 text-body text-steel">{{ T('quyTrinh') }} đọc số của sổ ghi (phiếu phê duyệt chưa thu hồi trong năm cộng sổ chi cũ); bảng tác động và {{ t('hoSo') }} niêm phong đọc số của đồ thị (các {{ t('deNghi') }} đã duyệt). Hai số phải bằng nhau.</p>
        <p v-if="ns.state === 'loi'" class="mt-2 text-body text-fog">Chưa đọc được số ngân sách.</p>
        <p v-else-if="ns.state === 'chua-dong-bo'" class="mt-2 text-body text-fog">Đồ thị chưa đồng bộ lần nào, chưa so được.</p>
        <UiTable v-if="ns.state !== 'loi'" class="mt-2" :columns="budgetColumns" :rows="ns.rows" row-key="donVi" :page-size="20">
          <template #cell-soGhi="{ row }">{{ figure(row.soGhi) }}</template>
          <template #cell-doThi="{ row }">{{ figure(row.doThi) }}</template>
          <template #cell-badge="{ row }">
            <UiBadge v-if="row.badge" :tone="row.khop ? 'good' : 'bad'">{{ row.badge }}</UiBadge>
          </template>
        </UiTable>
        <template v-if="ns.coLech">
          <p class="mt-2 text-body text-steel">Lệch khi đồ thị chưa đồng bộ sau quyết định gần nhất, hoặc khi một {{ t('quyTrinh') }} duyệt khoản chi mà không cấp phiếu phê duyệt.</p>
          <p class="text-body text-steel">Đồ thị đồng bộ lúc {{ shortDateTime((tuDien as TuDienData).dongBoLuc) }}</p>
        </template>
      </div>
    </template>
  </UiPanel>
</template>

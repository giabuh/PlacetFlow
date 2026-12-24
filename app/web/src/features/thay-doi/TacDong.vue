<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a change of a process touches (spec 6, C4): steps, decision rows, regulation clauses, open requests and their units.
     The answer of GET /api/thay-doi/:key (two deployed versions) or POST /api/thay-doi/:key/nhap (a canvas draft); shown from the process
     list, sentences first and the tables under "Chi tiết", and in the canvas confirm, which says the sentences itself. canvasLink: offer
     the way to the process (its administrators). -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { ThayDoiImpactResponse } from '../../../../server/ekg/types.ts'
import { routeOf } from '../../core/router.ts'
import { T, t } from '../../core/terms.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiWordDiff from '../../ui/UiWordDiff.vue'
import SentenceChanges from '../canvas/components/SentenceChanges.vue'
import { summary, changeBadge, linkBadge, stepDetail } from './thay-doi.ts'

type VersionSide = { loai: 'phien-ban' | 'nhap'; phienBan?: number; baseVersion?: number; cu?: boolean }
type ThayDoiImpactView = Omit<ThayDoiImpactResponse, 'truoc' | 'sau'> & { truoc: VersionSide; sau: VersionSide }

// sentence: the summary and the changed sentences (off where the host already shows them, as the deploy confirm does).
const props = defineProps({ result: Object as PropType<ThayDoiImpactView | null>, canvasLink: Boolean, sentence: { type: Boolean, default: true } })
const line = computed(() => summary(props.result))
const afterNote = computed(() => (props.result?.sau.loai === 'nhap' ? `bản nháp (dựa trên phiên bản ${props.result.sau.baseVersion})` : `phiên bản ${props.result?.sau.phienBan}`))
const stepCols = [
  { key: 'ten', label: 'Bước', primary: true },
  { key: 'trangThai', label: 'Thay đổi' },
  { key: 'chiTiet', label: 'Chi tiết', class: 'min-w-60 whitespace-normal' },
  { key: 'dangCho', label: 'Đang chờ' },
]
const stepRows = computed(() => (props.result?.buoc ?? []).map((s) => ({ ...s, chiTiet: stepDetail(s) })))
const ruleCols = [
  { key: 'bang', label: 'Bảng quy tắc', primary: true },
  { key: 'trangThai', label: 'Thay đổi' },
  { key: 'truoc', label: 'Trước', class: 'min-w-60 whitespace-normal' },
  { key: 'sau', label: 'Sau', class: 'min-w-60 whitespace-normal' },
]
const ruleRows = computed(() => (props.result?.luat ?? []).flatMap((table) => table.dong.map((d, i) => ({ id: `${table.key}-${i}`, bang: table.ten, trangThai: d.trangThai, truoc: d.truoc?.text ?? '—', sau: d.sau?.text ?? '—' }))))
const linkCols = [
  { key: 'dieu', label: 'Điều', primary: true },
  { key: 'dich', label: 'Nơi thực thi', class: 'min-w-60 whitespace-normal' },
  { key: 'truoc', label: 'Trước' },
  { key: 'sau', label: 'Sau' },
  { key: 'ghiChu', label: 'Ghi chú', class: 'min-w-48 whitespace-normal' },
]
const linkRows = computed(() => (props.result?.quyChe.lienKet ?? []).map((l, i) => ({ ...l, id: i })))
const unitCols = [
  { key: 'ten', label: T('donVi'), primary: true },
  { key: 'so', label: 'Đang chạy' },
  { key: 'taiBuocDoi', label: 'Chờ ở bước đổi' },
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- The announcing region is always there (a region that appears with its text is often not read); the visible copy is hidden from readers. -->
    <template v-if="sentence">
      <p class="sr-only" aria-live="polite">{{ line }}</p>
      <p v-if="line" class="text-body font-medium" aria-hidden="true">{{ line }}</p>
    </template>

    <template v-if="result">
      <a v-if="canvasLink" class="self-start text-small font-medium text-blue-deep underline" :href="routeOf('canvasOpen', { key: result.key })">Mở {{ t('quyTrinh') }}</a>
      <SentenceChanges v-if="sentence && result.cau?.length" :changes="result.cau" />
      <UiAlert v-if="result.sau.cu" tone="wait">Bản nháp dựa trên phiên bản {{ result.sau.baseVersion }}, đã có phiên bản {{ result.truoc.phienBan }}</UiAlert>
      <UiAlert v-if="result.thayDoiKhac && !result.cau?.length">Còn thay đổi khác (biểu mẫu, điều kiện trên mũi tên, nguồn dữ liệu) mà trang này chưa liệt kê.</UiAlert>
      <UiAlert v-if="result.limited" tone="wait">Danh sách quá dài nên số liệu mới chỉ tính một phần.</UiAlert>

      <component :is="sentence ? UiDisclosure : 'div'" v-bind="sentence ? { summary: 'Chi tiết' } : {}">
      <div class="flex flex-col gap-4">
      <p class="text-small text-fog">{{ result.name }}: phiên bản {{ result.truoc.phienBan }} so với {{ afterNote }}</p>
      <UiPanel flush title="Bước">
        <UiTable :columns="stepCols" :rows="stepRows" row-key="id" :page-size="20" empty="Không có bước nào.">
          <template #cell-ten="{ row }"><span class="font-medium">{{ row.ten }}</span></template>
          <template #cell-trangThai="{ row }"><UiBadge :tone="changeBadge(row.trangThai).tone">{{ changeBadge(row.trangThai).text }}</UiBadge></template>
        </UiTable>
      </UiPanel>

      <UiPanel flush title="Quy tắc">
        <UiTable :columns="ruleCols" :rows="ruleRows" row-key="id" :page-size="20" empty="Không có quy tắc nào thay đổi.">
          <template v-for="side in (['truoc', 'sau'] as const)" :key="side" #[`cell-${side}`]="{ row }"><UiWordDiff v-if="row.trangThai === 'doi'" :side="side === 'truoc' ? 'before' : 'after'" :before="row.truoc" :after="row.sau" /><template v-else>{{ row[side] }}</template></template>
          <template #cell-trangThai="{ row }"><UiBadge :tone="changeBadge(row.trangThai).tone">{{ changeBadge(row.trangThai).text }}</UiBadge></template>
        </UiTable>
      </UiPanel>

      <UiPanel flush title="Quy chế">
        <UiTable :columns="linkCols" :rows="linkRows" row-key="id" :page-size="20" empty="Không có điều nào cần xem lại.">
          <template #cell-dieu="{ row }">
            <span class="block font-medium">{{ row.ref }} · {{ row.tieuDe }}</span>
            <a class="block text-small text-blue-deep underline" :href="routeOf('quyChe')">Mở Quy chế: {{ row.ten }}</a>
          </template>
          <template #cell-dich="{ row }">{{ row.nhan }}</template>
          <template #cell-truoc="{ row }"><UiBadge :tone="linkBadge(row.truoc).tone">{{ linkBadge(row.truoc).text }}</UiBadge></template>
          <template #cell-sau="{ row }"><UiBadge :tone="linkBadge(row.sau).tone">{{ linkBadge(row.sau).text }}</UiBadge></template>
          <template #cell-ghiChu="{ row }">{{ row.dichMoi ? `Có thể chuyển sang: ${row.dichMoi}` : '' }}</template>
        </UiTable>
        <div v-if="result.quyChe.chuaCoDieu.length" class="border-t border-ash px-4.5 py-3.5">
          <p class="text-small font-medium">Mới thêm, chưa có điều nào trong quy chế</p>
          <ul class="mt-1 list-disc pl-5 text-body">
            <li v-for="(c, i) in result.quyChe.chuaCoDieu" :key="i" class="wrap-anywhere">{{ c.nhan }}</li>
          </ul>
        </div>
      </UiPanel>

      <UiPanel title="Đang chạy" :description="`${T('hoSo')} mở của ${t('quyTrinh')} này không tự chuyển sang bản mới: mỗi ${t('hoSo')} giữ phiên bản lúc gửi.`">
        <p class="text-body">{{ result.dangChay.tong }} {{ t('hoSo') }} đang xử lý, {{ result.dangChay.taiBuocDoi }} đang chờ ở bước đổi.</p>
        <ul v-if="result.dangChay.theoPhienBan.length" class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-small text-fog">
          <li v-for="v in result.dangChay.theoPhienBan" :key="v.phienBan">Phiên bản {{ v.phienBan }}: {{ v.so }}</li>
        </ul>
        <UiTable v-if="result.donVi" class="mt-3" :columns="unitCols" :rows="result.donVi" row-key="ma" :page-size="10" :empty="`Không có ${t('donVi')} nào.`" />
        <p v-else class="mt-3 text-small text-fog">{{ T('quyTrinh') }} này không ghi {{ t('donVi') }} chịu chi phí nên không chia theo {{ t('donVi') }}.</p>
      </UiPanel>
      </div>
      </component>
    </template>
  </div>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The system administrator's data dictionary on the integration map (spec §7): per kind of record a closed disclosure listing
     each shared concept with the sources that carry it (the master marked) and the processes that read it. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { AdminLienThongNguonResponse } from '../../../../server/ekg/types.ts'
import { T } from '../../core/terms.ts'
import { nhomTuDien, tuDienView } from './tu-dien.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'

const props = defineProps({ tuDien: { type: Object as PropType<AdminLienThongNguonResponse['tuDien']>, default: null } })
const view = computed(() => tuDienView(props.tuDien))
const nhom = computed(() => nhomTuDien(view.value.rows))
</script>

<template>
  <UiPanel flush title="Từ điển dữ liệu">
    <p v-if="view.state === 'loi'" class="px-5 py-4 text-body text-fog">Chưa tải được từ điển dữ liệu.</p>
    <p v-else-if="!nhom.length" class="px-5 py-4 text-body text-fog">Chưa có mục nào.</p>
    <template v-else>
      <UiDisclosure v-for="g in nhom" :key="g.loaiNhan" class="border-t border-ash px-4.5 py-1 first:border-t-0">
        <template #summary><span class="flex flex-wrap items-center gap-x-2">{{ g.loaiNhan }} <span class="font-normal text-fog">({{ g.n }})</span>
          <UiBadge v-if="g.chuaCoGoc" tone="wait">{{ g.chuaCoGoc }} chưa có nguồn làm chuẩn</UiBadge>
          <UiBadge v-if="g.nhieuGoc" tone="wait">Nhiều nguồn cùng làm chuẩn</UiBadge></span></template>
        <div class="overflow-x-auto pb-3">
          <table class="w-full text-left text-body">
            <thead class="text-micro text-fog">
              <tr>
                <th scope="col" class="py-1 pr-4 font-normal">Thông tin</th>
                <th scope="col" class="py-1 pr-4 font-normal">Có ở nguồn</th>
                <th v-if="g.coQuyTrinh" scope="col" class="py-1 font-normal">{{ T('quyTrinh') }} dùng tới</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in g.rows" :key="r.ma" class="border-t border-paper align-top">
                <td class="py-2 pr-4 font-medium">{{ r.nhan }}</td>
                <td class="py-2 pr-4">
                  <span v-if="!r.nguon.length" class="text-fog">Chưa nguồn nào</span>
                  <template v-else>
                    <span v-for="(n, i) in r.nguon" :key="n.nhan">{{ i ? ', ' : '' }}{{ n.nhan }}<span v-if="n.goc" class="text-steel"> (làm chuẩn)</span></span>
                  </template>
                </td>
                <td v-if="g.coQuyTrinh" class="py-2">{{ r.quyTrinh || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </UiDisclosure>
    </template>
  </UiPanel>
</template>

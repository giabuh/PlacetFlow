<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The rows of a register the viewer may read. Editing stays on the register's own page. -->
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { showCell, type Entry, type Sheet } from '../../../../../server/registers/model.ts'
import type { ApiError } from '../../../core/api-error.ts'
import { routeOf } from '../../../core/router.ts'
import UiTable from '../../../ui/UiTable.vue'
import { usePage } from '../context.ts'
import BlockCard from './BlockCard.vue'
import BlockState from './BlockState.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const sheet = shallowRef<Sheet | null>(null)
const error = ref('')
const loading = ref(false)
let turn = 0
async function load() {
  const mine = ++turn
  error.value = ''
  if (!props.block.register) { sheet.value = null; return }
  loading.value = true
  try {
    const found = await page.value.data.register(props.block.register)
    if (mine === turn) sheet.value = found
  } catch (e) {
    if (mine === turn) { sheet.value = null; error.value = [403, 404].includes((e as ApiError)?.status) ? 'Bạn không có quyền xem sổ này, hoặc sổ không còn nữa.' : (e as Error)?.message || 'Lỗi không rõ' }
  } finally {
    if (mine === turn) loading.value = false
  }
}
watch([() => page.value.data, () => props.block.register], load, { immediate: true })
const columns = computed(() => [{ key: 'code', label: 'Mã', primary: page.value.device === 'phone' }, ...(sheet.value?.fields ?? []).flatMap((f, i) => (f.hidden ? [] : [{ key: 'c' + i, label: f.name }]))])
const rows = computed(() => (sheet.value?.rows ?? []).map((r: Entry) => ({ id: r.id, code: r.code, ...Object.fromEntries(r.fields.map((v, i) => ['c' + i, v === '' ? '—' : showCell(sheet.value!.fields[i]!, v, sheet.value!.teams)])) })))
</script>

<template>
  <BlockCard :block="block" :title="sheet?.name ?? 'Sổ dữ liệu'" flush>
    <template v-if="sheet" #actions><a :href="routeOf('register', { id: sheet.id })" class="text-body font-semibold text-blue-deep hover:underline">Mở {{ sheet.name }}</a></template>
    <p v-if="!block.register" class="p-4.5 text-body text-steel">Chưa chọn sổ dữ liệu.</p>
    <BlockState v-else :error="error" :loading="loading" :ready="!!sheet" :empty="!rows.length" empty-text="Sổ chưa có dòng nào." @retry="load">
      <UiTable :columns="columns" :rows="rows" :search="(r) => Object.values(r)" search-label="Tìm trong sổ" />
    </BlockState>
  </BlockCard>
</template>

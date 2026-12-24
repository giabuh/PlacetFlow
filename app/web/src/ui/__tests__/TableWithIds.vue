<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- For ui-table.test.ts: a table whose cells hold a button with an id. -->
<script setup lang="ts">
import UiTable from '../UiTable.vue'
</script>

<template>
  <UiTable :columns="[{ key: 'name', label: 'Tên', primary: true }]" :rows="[{ id: 'a', name: 'A' }]"><template #cell-name="{ row }"><button :id="`row-${row.id}`" type="button">{{ row.name }}</button></template></UiTable>
</template>

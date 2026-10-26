<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Renders any Flowable form definition: the app has no hard-coded forms. -->
<script setup>
defineProps({ fields: { type: Array, required: true } })
const values = defineModel({ type: Object, required: true })
const emit = defineEmits(['upload'])
</script>

<template>
  <div v-for="f in fields.filter((x) => x.writable)" :key="f.id" class="field" :class="{ wide: f.type === 'string' }">
    <label :for="`f-${f.id}`">{{ f.name }}<span v-if="f.required" class="req" aria-label="bắt buộc">*</span></label>
    <select v-if="f.type === 'enum'" :id="`f-${f.id}`" v-model="values[f.id]" :required="f.required">
      <option value="" disabled>Chọn…</option>
      <option v-for="o in f.enumValues" :key="o.id" :value="o.id">{{ o.name }}</option>
    </select>
    <template v-else-if="f.id === 'attachment'">
      <input :id="`f-${f.id}`" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt" @change="emit('upload', $event, f.id)" />
      <small v-if="values[f.id]" class="hint">Đã tải lên: {{ values[f.id].split('/').pop() }}</small>
    </template>
    <input
      v-else
      :id="`f-${f.id}`"
      v-model="values[f.id]"
      :type="f.type === 'long' ? 'number' : 'text'"
      :inputmode="f.type === 'long' ? 'numeric' : undefined"
      :required="f.required"
    />
  </div>
</template>

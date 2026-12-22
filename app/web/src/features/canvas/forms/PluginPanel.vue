<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The plugin block's Thiết lập tab: which plugin it is, its settings, the form field each read takes, and where the data goes. -->
<script setup lang="ts">
import { computed, nextTick } from 'vue'
import UiBadge from '../../../ui/UiBadge.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.ts'
import type { PluginNode } from '../model/types.ts'
import { formProps, type FocusTarget, type FormProps } from './form-props.ts'
import { manifestOf, pluginChoices } from './plugin-options.ts'

const props = defineProps(formProps as FormProps<PluginNode>)
const emit = defineEmits(['ops'])
const p = computed(() => props.node.props)
const m = computed(() => manifestOf(props.catalog, props.node))
const set = (path: string, value: unknown) => emit('ops', [{ op: 'setProps', id: props.node.id, path, value }])
// A cleared setting leaves the key out, so the server reads it as "not set".
const setConfig = (id: string, value: string | number | undefined) => {
  const { [id]: _, ...rest } = p.value.config
  set('props.config', value === '' || value === undefined ? rest : { ...rest, [id]: value })
}
const setNumber = (id: string, text: string) => setConfig(id, text.trim() === '' ? '' : Number(text))
const setInput = (id: string, value: string) => set('props.inputs', { ...p.value.inputs, [id]: value })
const egress = computed(() => (m.value?.egress ?? []))

// Focus the control a finding points at (its input or setting), else the first one.
async function openSetup(target: FocusTarget | null = null) {
  await nextTick()
  const id = target?.input ? `i-pl-in-${target.input}` : target?.config ? `i-pl-cf-${target.config}` : null
  const el: HTMLElement | null = (id && document.getElementById(id)) || document.querySelector<HTMLElement>('[id^="i-pl-"]')
  el?.scrollIntoView?.({ block: 'center' })
  el?.focus?.()
}
defineExpose({ openSetup })
</script>

<template>
  <div class="flex flex-col gap-4 [&_.text-silver]:text-steel">
    <div class="flex flex-col gap-1.5">
      <div class="text-body font-semibold">{{ m ? m.title : p.plugin }}</div>
      <div class="text-small text-steel wrap-anywhere">{{ m ? `${m.pluginTitle ?? m.id} · ${m.version}` : `${p.plugin} · ${p.version ?? p.major}` }}</div>
      <p v-if="m?.operation && m.description" class="text-small text-steel">{{ m.description }}</p>
      <UiBadge v-if="!m" tone="wait">{{ p.operation ? 'Thiếu thao tác hoặc sai phiên bản' : 'Plugin chưa cài hoặc đang tắt' }}</UiBadge>
    </div>
    <template v-if="m">
      <section v-if="m.config.length" class="flex flex-col gap-3" aria-label="Cấu hình">
        <h4 class="text-body font-semibold">Cấu hình</h4>
        <UiField v-for="c in m.config" :id="`i-pl-cf-${c.id}`" :key="c.id" :label="c.label" :required="c.required === true">
          <UiSelect v-if="c.type === 'enum'" :id="`i-pl-cf-${c.id}`" compact :model-value="p.config[c.id] ?? ''" placeholder="Chọn…" :options="c.options" @update:model-value="setConfig(c.id, $event)" />
          <input v-else-if="c.type === 'long'" :id="`i-pl-cf-${c.id}`" type="number" step="1" :class="control" :value="p.config[c.id] ?? ''" @change="setNumber(c.id, ($event.target as HTMLInputElement).value)" />
          <input v-else :id="`i-pl-cf-${c.id}`" type="text" :class="control" :value="p.config[c.id] ?? ''" @change="setConfig(c.id, ($event.target as HTMLInputElement).value)" />
        </UiField>
      </section>
      <section v-if="m.reads.length" class="flex flex-col gap-3" aria-label="Dữ liệu gửi đi">
        <h4 class="text-body font-semibold">Dữ liệu gửi đi</h4>
        <UiField v-for="r in m.reads" :id="`i-pl-in-${r.id}`" :key="r.id" :label="r.label" required>
          <UiSelect :id="`i-pl-in-${r.id}`" compact :model-value="p.inputs[r.id] ?? ''" placeholder="Chọn mục…" :options="pluginChoices(graph, r)" @update:model-value="setInput(r.id, $event)" />
        </UiField>
      </section>
      <section v-if="m.operation" aria-label="Kết quả" class="space-y-2 border-t border-ash pt-3 text-small">
        <h4 class="text-body font-semibold">Kết quả</h4>
        <p v-for="field in m.writes" :key="field.id">{{ field.label }} · {{ field.type === 'long' ? 'Số' : 'Chuỗi ký tự' }}</p>
        <p class="text-steel">Nhánh ra · {{ m.ports.map((port) => port.label).join(', ') }}</p>
      </section>
      <p class="text-small text-steel">{{ egress.length ? `Gửi dữ liệu tới: ${egress.join(', ')}` : 'Không gửi dữ liệu ra ngoài' }}</p>
    </template>
  </div>
</template>
